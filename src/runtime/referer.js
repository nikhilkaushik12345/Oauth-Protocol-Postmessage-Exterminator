'use strict';
// v11 — runtime Referer observation (localhost only).
//
// The static analysis says a credential-bearing callback page that
// loads a clean third-party subresource leaks the credential in the
// Referer header (fixture 351), and that a suppressing Referrer-Policy
// stops it (fixtures 352/353/355). Until v11 that was static only.
// This module CONFIRMS it live on localhost: a real Chromium loads a
// callback page whose URL carries a synthetic code, the page fetches a
// subresource, and the local server records what Referer header
// actually arrived.
//
// Redaction: the server never stores the Referer value. It stores
// only booleans and param NAMES: whether a Referer arrived, whether
// it carried a `code` param, whether (after redacting every query
// value) it equals the redacted page URL — i.e. the full URL, code
// included, was sent. The synthetic code value never leaves the page
// / server memory as a string in any returned object or log.
const http = require('http');
const { chromium } = require('playwright-core');
const { findChromiumExecutable } = require('./recorder');

function redactUrl(u) {
  try {
    const parsed = new URL(u);
    const names = [];
    parsed.searchParams.forEach((v, k) => { names.push(k); parsed.searchParams.set(k, '<redacted>'); });
    return { redacted: parsed.toString(), paramNames: names };
  } catch {
    return { redacted: String(u).replace(/=[^&]*/g, '=<redacted>'), paramNames: [] };
  }
}

function startRefererServer() {
  return new Promise((resolve, reject) => {
    const seen = []; // [{ path, refererPresent, refererParamNames, refererCarriedCodeParam, refererWasFullPageUrl }]
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname === '/ping') {
        const rawReferer = req.headers.referer || null;
        const pageUrl = seen.pageUrl || '';
        const red = rawReferer ? redactUrl(rawReferer) : null;
        const pageRed = pageUrl ? redactUrl(pageUrl).redacted : '';
        seen.push({
          path: '/ping',
          refererPresent: rawReferer != null && rawReferer !== '',
          refererParamNames: red ? red.paramNames : [],
          refererCarriedCodeParam: red ? red.paramNames.includes('code') : false,
          refererWasFullPageUrl: red ? red.redacted === pageRed : false,
        });
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('ok');
        return;
      }
      if (url.pathname === '/callback.html' || url.pathname === '/callback-noref.html') {
        const suppress = url.pathname === '/callback-noref.html';
        const meta = suppress ? '<meta name="referrer" content="no-referrer">' : '';
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(`<!doctype html><html><head>${meta}</head><body><script>fetch('/ping').catch(()=>{});</script></body></html>`);
        return;
      }
      res.writeHead(404);
      res.end('not found');
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port, seen });
    });
    server.on('error', reject);
  });
}

// Load a callback page (URL carries ?code=<synthetic>) that fetches
// /ping, and report what Referer the server actually saw.
// opts.suppress: serve the no-referrer meta variant instead.
async function observeReferer({ suppress = false } = {}) {
  const { server, port, seen } = await startRefererServer();
  const executablePath = findChromiumExecutable();
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const pageUrl = `http://127.0.0.1:${port}/${suppress ? 'callback-noref' : 'callback'}.html?code=SYNTHETIC_CODE_11&state=SYNTHETIC_STATE_11`;
    seen.pageUrl = pageUrl;
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 8000 });
    await page.waitForTimeout(800);
    const hit = seen.find((s) => s.path === '/ping') || null;
    return {
      suppress,
      pingObserved: !!hit,
      refererPresent: hit ? hit.refererPresent : false,
      refererParamNames: hit ? hit.refererParamNames : [],
      refererCarriedCodeParam: hit ? hit.refererCarriedCodeParam : false,
      refererWasFullPageUrl: hit ? hit.refererWasFullPageUrl : false,
      note: hit
        ? (hit.refererCarriedCodeParam
          ? 'live confirmation: the full callback URL (code param included) arrived as the Referer header on the subresource request'
          : 'no code param in the Referer header that arrived')
        : 'the subresource request was never observed',
    };
  } finally {
    await browser.close();
    server.close();
  }
}

module.exports = { observeReferer, redactUrl };
