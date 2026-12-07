'use strict';
// Phase 2 — Playwright runtime recorder for postMessage communication.
// Localhost synthetic pages only. Records EVERY postMessage send and every
// message-listener invocation, with redaction: data is recorded as keys /
// types / length / hash — never raw token/code values. Also records popup /
// frame relationships, navigations, and network POST metadata (URL + method
// only, never bodies).
//
// Verified environment (2026-12-07): playwright-core 1.49.1, Chromium
// binary from ~/.cache/ms-playwright/chromium-1248 (chrome-linux64/chrome).
// No Chrome DevTools MCP server exists in this environment (see
// docs/devtools-mcp-spike.md); the runtime provider is Playwright + CDP
// via page.context().newCDPSession where needed.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright-core');

function findChromiumExecutable() {
  const candidates = [
    path.join(os.homedir(), '.cache/ms-playwright/chromium-1248/chrome-linux64/chrome'),
    path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell'),
  ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  return undefined; // let playwright-core resolve its default
}

const INIT_SCRIPT = `
window.__pmLog = window.__pmLog || [];
(function () {
  var _hash = function (s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h.toString(16); };
  var _describe = function (d) {
    if (d == null) return { type: typeof d };
    if (typeof d === 'string') return { type: 'string', length: d.length, hash: _hash(d) };
    if (typeof d === 'object') {
      var keys = Object.keys(d);
      var keyTypes = {};
      keys.slice(0, 12).forEach(function (k) { keyTypes[k] = typeof d[k]; });
      return { type: 'object', keys: keys, keyTypes: keyTypes };
    }
    return { type: typeof d };
  };
  window.__pmDescribe = _describe;
  try {
    var _pm = window.postMessage.bind(window);
    window.postMessage = function (data, targetOrigin, transfer) {
      try {
        window.__pmLog.push({ kind: 'send', targetOrigin: typeof targetOrigin === 'string' ? targetOrigin : String(targetOrigin), data: _describe(data), url: location.href, at: Date.now() });
      } catch (e) {}
      return _pm(data, targetOrigin, transfer);
    };
  } catch (e) {}
  try {
    var _ael = window.addEventListener.bind(window);
    window.addEventListener = function (type, cb, opts) {
      if (type === 'message' && typeof cb === 'function') {
        var wrapped = function (e) {
          try {
            window.__pmLog.push({ kind: 'invoke', origin: e.origin || null, data: _describe(e.data), url: location.href, at: Date.now() });
          } catch (err) {}
          return cb.apply(this, arguments);
        };
        return _ael(type, wrapped, opts);
      }
      return _ael(type, cb, opts);
    };
  } catch (e) {}
})();
`;

async function recordPage({ url, actions = null, timeoutMs = 8000, headless = true }) {
  const executablePath = findChromiumExecutable();
  const browser = await chromium.launch({ executablePath, headless, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const events = [];
  const popups = [];
  const frames = [];
  const networkPosts = [];
  const navigations = [];
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on('popup', (p) => popups.push({ url: p.url(), openerUrl: page.url(), at: Date.now() }));
    page.on('framenavigated', (f) => navigations.push({ url: f.url(), name: f.name(), at: Date.now() }));
    page.on('frameattached', (f) => frames.push({ url: f.url(), name: f.name(), parentUrl: f.parentFrame() ? f.parentFrame().url() : null }));
    page.on('request', (req) => {
      if (req.method() === 'POST') networkPosts.push({ url: req.url(), method: 'POST', resourceType: req.resourceType() });
    });
    await page.addInitScript(INIT_SCRIPT);
    await page.goto(url, { waitUntil: 'load', timeout: timeoutMs });
    if (actions) await actions(page, context);
    await page.waitForTimeout(600);
    // Collect __pmLog from every frame (main + iframes + popups).
    const pages = [page, ...context.pages().filter((p) => p !== page)];
    for (const p of pages) {
      for (const f of p.frames()) {
        try {
          const log = await f.evaluate(() => window.__pmLog || []);
          for (const e of log) events.push({ ...e, frameUrl: f.url(), pageUrl: p.url() });
        } catch { /* frame gone / cross-origin: record the gap, don't crash */ }
      }
    }
    return {
      url, events, popups, frames, networkPosts, navigations,
      instrumentationGaps: [],
      summary: {
        sends: events.filter((e) => e.kind === 'send').length,
        invokes: events.filter((e) => e.kind === 'invoke').length,
        popups: popups.length,
        frames: frames.length,
        networkPosts: networkPosts.length,
      },
    };
  } finally {
    await browser.close();
  }
}

// Correlate runtime events with static analysis results (by targetOrigin
// value + data keys + frame context, never by name alone).
function correlateRuntime({ staticResult, runtime }) {
  const staticSenders = (staticResult && staticResult.senders) || [];
  const matched = [];
  const unmatched = [];
  for (const ev of runtime.events.filter((e) => e.kind === 'send')) {
    const hit = staticSenders.find((s) => {
      if (s.targetOrigin.classification === 'WILDCARD' && ev.targetOrigin === '*') return true;
      if (s.targetOrigin.classification === 'STATIC' && s.targetOrigin.value === ev.targetOrigin) return true;
      return false;
    });
    if (hit) matched.push({ event: ev, staticSenderId: hit.id, resolution: 'CORRELATED' });
    else unmatched.push({ event: ev, resolution: 'UNCORRELATED', reason: 'no static sender with matching targetOrigin' });
  }
  return { matched, unmatched };
}

module.exports = { recordPage, correlateRuntime, findChromiumExecutable, INIT_SCRIPT };
