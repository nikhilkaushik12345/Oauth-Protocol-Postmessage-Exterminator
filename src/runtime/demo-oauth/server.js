'use strict';
// v6 — localhost-only demo server for the synthetic OAuth flows.
// Serves files under src/runtime/demo-oauth/ and a SIMULATED token
// endpoint: POST /token returns a synthetic token JSON. No real OAuth,
// no real credentials, no external network. The token endpoint never
// logs request bodies; the tracer records POST metadata only.
const http = require('http');
const fs = require('fs');
const path = require('path');

const DEMO_DIR = __dirname;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' };
const { simulateCombo, classifyState, classifyRedirectUri, concreteLandingPath, normaliseResponseType } = require('../../matrix');

// Credential parameter values for the synthetic IdP. Synthetic only;
// the tracer redacts them from every log (see src/redact.js).
function credentialParams(responseType) {
  const params = [];
  if (responseType === 'code') params.push(['code', 'SYNTHETIC_CODE']);
  else if (responseType === 'token') params.push(['access_token', 'SYNTHETIC_ACCESS_TOKEN']);
  else if (responseType === 'id_token') params.push(['id_token', 'SYNTHETIC_ID_TOKEN']);
  else if (responseType === 'code+id_token') { params.push(['code', 'SYNTHETIC_CODE']); params.push(['id_token', 'SYNTHETIC_ID_TOKEN']); }
  else if (responseType === 'code+token') { params.push(['code', 'SYNTHETIC_CODE']); params.push(['access_token', 'SYNTHETIC_ACCESS_TOKEN']); }
  return params;
}

function serveFile(rel, res) {
  const fp = path.join(DEMO_DIR, rel);
  if (!fp.startsWith(DEMO_DIR) || !fs.existsSync(fp) || !fs.statSync(fp).isFile()) {
    res.writeHead(404); res.end('not found'); return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'text/plain' });
  fs.createReadStream(fp).pipe(res);
}

function startDemoServer(port = 0) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0]);
      if (req.method === 'POST' && urlPath === '/token') {
        // Simulated token exchange: consume the body, never log it.
        // Sets the synthetic session cookie with all three flags
        // (HttpOnly + Secure + SameSite=Lax) so the v10 exchange
        // correlation can observe the session defence live. Secure is
        // meaningful here because the demo runs on http://127.0.0.1,
        // which browsers treat as a secure context. The cookie value
        // is synthetic and is never logged anywhere.
        req.resume(); req.on('end', () => {
          const body = JSON.stringify({ access_token: 'SYNTHETIC_ACCESS_TOKEN', token_type: 'Bearer', expires_in: 3600 });
          res.writeHead(200, {
            'Content-Type': 'application/json',
            'Set-Cookie': 'demo-session=SYNTHETIC_SESSION; HttpOnly; Secure; SameSite=Lax; Path=/',
          });
          res.end(body);
        });
        return;
      }
      // Simulated IdP authorize endpoint for the dance-break matrix (v7):
      // /dirty/authorize?response_type=code[,id_token]&response_mode=query|fragment|form_post|web_message&redirect_uri=...&state=...
      // It honours the requested type/mode (the dirty-dancing premise:
      // the IdP does not restrict them to what the RP wired up) and
      // delivers the credential per the matrix model in src/matrix.js —
      // the server classifies the concrete redirect_uri/state into the
      // matrix variants and calls simulateCombo, so the live subset tests
      // the model rather than a second implementation. redirect_uri is
      // accepted loosely on purpose — the matrix tests the consequence.
      if (req.method === 'GET' && urlPath === '/dirty/authorize') {
        const q = new URL(req.url, 'http://127.0.0.1').searchParams;
        const responseType = normaliseResponseType(q.get('response_type') || 'code');
        const responseMode = q.get('response_mode') || 'query';
        const redirectUri = q.get('redirect_uri') || '/dirty/leak/error.html';
        const state = q.get('state');
        if (!redirectUri.startsWith('/dirty/')) { res.writeHead(400); res.end('redirect_uri must stay under /dirty/ (synthetic IdP)'); return; }
        const sim = simulateCombo({
          state: classifyState(state),
          responseType,
          responseMode,
          redirectUri: classifyRedirectUri(redirectUri),
        });
        const landing = concreteLandingPath(sim.landingPage, sim.credentialChannel);
        const params = credentialParams(responseType);
        if (state !== null && state !== '') params.push(['state', state]);
        const encoded = params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
        if (sim.credentialChannel === 'form_post') {
          // Auto-submit form POSTs the credential to the landing page:
          // it is in the POST body, never in the URL.
          const inputs = params.map(([k, v]) => `<input type="hidden" name="${k}" value="${v}">`).join('');
          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end(`<!doctype html><html><body><form id="f" action="${landing}" method="post">${inputs}</form><script>document.getElementById('f').submit();</script></body></html>`);
          return;
        }
        if (sim.credentialChannel === 'web_message') {
          // Relay page: opens the landing page in a popup and postMessages
          // the credential to it (response_mode=web_message delivery).
          // The credential is in the message payload, never in the URL.
          const payload = JSON.stringify(Object.fromEntries(params));
          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end(`<!doctype html><html><body><script>var w = window.open('${landing}', 'oauth', 'width=500,height=600'); setTimeout(function () { if (w) w.postMessage(${payload}, '*'); }, 500);</script></body></html>`);
          return;
        }
        if (sim.credentialChannel === 'none') {
          res.writeHead(302, { Location: landing });
          res.end();
          return;
        }
        // query / fragment delivery: the credential rides in the URL.
        let loc = landing;
        if (classifyRedirectUri(redirectUri) === 'query-appended') loc += '?x=1';
        if (sim.credentialChannel === 'fragment') {
          loc += `#${encoded}`;
          if (classifyRedirectUri(redirectUri) === 'fragment-appended') loc += '&frag=appended';
        } else {
          loc += (loc.includes('?') ? '&' : '?') + encoded;
        }
        res.writeHead(302, { Location: loc });
        res.end();
        return;
      }
      // form_post landing: the auto-submit form POSTs to the landing page.
      // Serve the page; the body (credential) is consumed, never logged.
      if (req.method === 'POST' && urlPath.endsWith('.html')) {
        req.resume();
        req.on('end', () => {
          let rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
          if (/^dirty\/leak\/error\.html/i.test(rel)) rel = 'dirty/leak/error.html';
          serveFile(rel, res);
        });
        return;
      }
      if (req.method !== 'GET') { res.writeHead(405); res.end('method not allowed'); return; }
      // redirect_uri quirks (simulated RP route behaviour): a case-shifted
      // or path-suffixed error-page URL still serves the error page — the
      // route misses it, the credential stays in the URL.
      let rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      if (/^dirty\/leak\/error\.html/i.test(rel)) rel = 'dirty/leak/error.html';
      serveFile(rel, res);
    });
    server.listen(port, '127.0.0.1', () => {
      resolve({ server, port: server.address().port, baseUrl: `http://127.0.0.1:${server.address().port}` });
    });
    server.on('error', reject);
  });
}

module.exports = { startDemoServer, DEMO_DIR };
