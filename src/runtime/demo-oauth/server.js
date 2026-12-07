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

function startDemoServer(port = 0) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0]);
      if (req.method === 'POST' && urlPath === '/token') {
        // Simulated token exchange: consume the body, never log it.
        req.resume(); req.on('end', () => {
          const body = JSON.stringify({ access_token: 'SYNTHETIC_ACCESS_TOKEN', token_type: 'Bearer', expires_in: 3600 });
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(body);
        });
        return;
      }
      // Simulated IdP authorize endpoint for the dance-break matrix:
      // /dirty/authorize?response_type=code[,id_token]&response_mode=query|fragment&redirect_uri=...&state=...
      // It honours the requested type/mode (the dirty-dancing premise:
      // the IdP does not restrict them to what the RP wired up) and
      // redirects to the given redirect_uri with the credential in the
      // query (code) or the fragment (code+id_token). redirect_uri is
      // accepted loosely on purpose — the matrix tests the consequence.
      if (req.method === 'GET' && urlPath === '/dirty/authorize') {
        const q = new URL(req.url, 'http://127.0.0.1').searchParams;
        const responseType = q.get('response_type') || 'code';
        const responseMode = q.get('response_mode') || 'query';
        const redirectUri = q.get('redirect_uri') || '/dirty/leak/error.html';
        const state = q.get('state') || 'ATTACKER_STATE';
        if (!redirectUri.startsWith('/dirty/')) { res.writeHead(400); res.end('redirect_uri must stay under /dirty/ (synthetic IdP)'); return; }
        const hasFragmentType = /id_token|token/.test(responseType);
        const useFragment = responseMode === 'fragment' || hasFragmentType;
        const params = useFragment
          ? `code=SYNTHETIC_CODE&id_token=SYNTHETIC_ID_TOKEN&state=${encodeURIComponent(state)}`
          : `code=SYNTHETIC_CODE&state=${encodeURIComponent(state)}`;
        const sep = useFragment ? '#' : (redirectUri.includes('?') ? '&' : '?');
        res.writeHead(302, { Location: `${redirectUri}${sep}${params}` });
        res.end();
        return;
      }
      if (req.method !== 'GET') { res.writeHead(405); res.end('method not allowed'); return; }
      // redirect_uri quirks (simulated RP route behaviour): a case-shifted
      // or path-suffixed error-page URL still serves the error page — the
      // route misses it, the credential stays in the URL.
      let rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      if (/^dirty\/leak\/error\.html/i.test(rel)) rel = 'dirty/leak/error.html';
      const fp = path.join(DEMO_DIR, rel);
      if (!fp.startsWith(DEMO_DIR) || !fs.existsSync(fp) || !fs.statSync(fp).isFile()) {
        res.writeHead(404); res.end('not found'); return;
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'text/plain' });
      fs.createReadStream(fp).pipe(res);
    });
    server.listen(port, '127.0.0.1', () => {
      resolve({ server, port: server.address().port, baseUrl: `http://127.0.0.1:${server.address().port}` });
    });
    server.on('error', reject);
  });
}

module.exports = { startDemoServer, DEMO_DIR };
