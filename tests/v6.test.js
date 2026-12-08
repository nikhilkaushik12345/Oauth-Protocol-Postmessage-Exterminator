'use strict';
// v6 tests — universal scan, runtime tracer, demo OAuth flows, lifecycle.
// Synthetic / localhost only. No live sites, no real OAuth, no real tokens.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { scanDirectory, scanUrl, scanTarget } = require('../src/scan');
const { checkTargetAllowed, ScanRefusedError } = require('../src/allowlist');
const { extractScripts } = require('../src/html');
const { redactUrl } = require('../src/redact');
const { recordSession } = require('../src/runtime/tracer');
const { runFlow, DEMO_DIR } = require('../src/runtime/demo');
const { startDemoServer } = require('../src/runtime/demo-oauth/server');
const { traceLifecycle } = require('../src/lifecycle-trace');

const SCAN_APP = path.join(__dirname, 'fixtures', 'scan-app');

// ---- allowlist gate ----
test('v6 gate: localhost allowed, live host refused unless allowlisted', () => {
  assert.equal(checkTargetAllowed('http://127.0.0.1:3000/x').allowed, true);
  assert.equal(checkTargetAllowed('http://localhost:8080/x').allowed, true);
  assert.equal(checkTargetAllowed('https://example.com/').allowed, false);
  assert.equal(checkTargetAllowed('https://example.com/', { allowlist: ['example.com'] }).allowed, true);
  assert.throws(() => checkTargetAllowed('https://example.com/', { throwOnRefusal: true }), ScanRefusedError);
});

test('v6 gate: scanTarget refuses a non-localhost URL before any fetch', async () => {
  await assert.rejects(() => scanTarget('https://example.com/'), ScanRefusedError);
  await assert.rejects(() => scanTarget('http://evil.example/'), ScanRefusedError);
});

test('v6 gate: recordSession refuses a non-localhost URL without launching a browser', async () => {
  await assert.rejects(() => recordSession({ url: 'https://example.com/' }), ScanRefusedError);
});

// ---- redaction ----
test('v6 redactUrl keeps param names, drops values (query AND fragment)', () => {
  const u = redactUrl('http://127.0.0.1:3000/redirect/callback.html?code=SYNTHETIC_CODE_REDIRECT&state=abc');
  assert.ok(!u.includes('SYNTHETIC_CODE_REDIRECT'), `code value leaked: ${u}`);
  assert.ok(u.includes('code='), `code param name lost: ${u}`);
  assert.ok(!u.includes('state=abc'), `state value leaked: ${u}`);
  // Fragment params (Dirty Dance response_type switch) redact the same way.
  const f = redactUrl('http://127.0.0.1:3000/dirty/leak/error.html#code=SYNTHETIC_CODE&id_token=SYNTHETIC_ID_TOKEN&state=xyz');
  assert.ok(!f.includes('SYNTHETIC_CODE'), `fragment code leaked: ${f}`);
  assert.ok(!f.includes('SYNTHETIC_ID_TOKEN'), `fragment id_token leaked: ${f}`);
  assert.ok(f.includes('code=') && f.includes('id_token=') && f.includes('state='), `fragment param names lost: ${f}`);
  // A bare anchor (no '=') is kept — it carries no credential.
  const a = redactUrl('http://127.0.0.1:3000/page.html#section');
  assert.ok(a.endsWith('#section'), `bare anchor changed: ${a}`);
});

// ---- HTML extraction ----
test('v6 html: inline + external scripts extracted, JSON blocks skipped', () => {
  const html = '<script src="a.js"></script><script>var x = 1;</script><script type="application/json">{"a":1}</script>';
  const scripts = extractScripts(html, 'p.html');
  assert.equal(scripts.length, 2);
  assert.equal(scripts[0].kind, 'external');
  assert.equal(scripts[0].src, 'a.js');
  assert.equal(scripts[1].kind, 'inline');
  assert.match(scripts[1].content, /var x = 1/);
});

// ---- universal scan: multi-file directory ----
test('v6 scan: multi-file app aggregates match manual counts', () => {
  const r = scanDirectory(SCAN_APP);
  assert.equal(r.totals.listeners, 2, `listeners=${r.totals.listeners}`);
  assert.equal(r.totals.senders, 2, `senders=${r.totals.senders}`);
  assert.equal(r.totals.inlineScripts, 1);
  assert.equal(r.totals.parseFailures, 0);
  assert.equal(r.originStateDistribution.ALLOWLIST_VALIDATION, 1);
  assert.equal(r.originStateDistribution.NO_ORIGIN_ACCESS_OBSERVED, 1);
  const byFile = Object.fromEntries(r.perFile.map((f) => [f.file, f]));
  assert.deepEqual([byFile['main.js'].listeners, byFile['main.js'].senders], [1, 0]);
  assert.deepEqual([byFile['worker.js'].listeners, byFile['worker.js'].senders], [0, 1]);
  assert.deepEqual([byFile['bundle.min.js'].listeners, byFile['bundle.min.js'].senders], [0, 1]);
  assert.equal(byFile['bundle.min.js'].isMinified, true, 'bundled file flagged minified');
  assert.deepEqual([byFile['page.html#script1'].listeners, byFile['page.html#script1'].senders], [1, 0]);
  // Cross-file correlation: static sender origin == allowlisted listener origin.
  assert.equal(r.correlations.length, 1);
  assert.equal(r.correlations[0].senderFile, 'worker.js');
  assert.equal(r.correlations[0].listenerFile, 'main.js');
  assert.equal(r.correlations[0].sharedOrigin, 'https://app.example.local');
  assert.equal(r.unresolvedCorrelations.length, 1);
  assert.equal(r.unresolvedCorrelations[0].file, 'bundle.min.js');
  // Import graph: static import + dynamic import(), both resolved.
  const edges = r.importGraph;
  assert.ok(edges.some((e) => e.from === 'main.js' && e.kind === 'static-import' && e.resolved === 'config.js' && e.resolution === 'STATIC_RESOLVED'), `static import edge missing: ${JSON.stringify(edges)}`);
  assert.ok(edges.some((e) => e.from === 'main.js' && e.kind === 'dynamic-import' && e.resolved === 'worker.js' && e.resolution === 'STATIC_RESOLVED'), `dynamic import edge missing: ${JSON.stringify(edges)}`);
  // External script link recorded and resolved.
  assert.ok(r.externalScripts.some((e) => e.htmlFile === 'page.html' && e.src === 'worker.js' && e.resolved === 'worker.js'), `external script link missing: ${JSON.stringify(r.externalScripts)}`);
});

test('v6 scan: demo-oauth directory — 12 listeners, 14 senders, callback pages, 21 taint leaks (v10 adds the crosswindow flow)', () => {
  const r = scanDirectory(DEMO_DIR);
  // 3 original flows (popup/redirect/iframe) + 2 taint flows + 2 dirty
  // flows + 2 matrix gadget pages (matrix/callback.html, matrix/start.html
  // — same gadget set as dirty/leak/error.html, by design: the error
  // branch of the callback page and the start-page redirect_uri).
  // matrix/login.html and matrix/success.html carry no gadgets
  // (response_type=none / credential consumed, never in the URL).
  // v10 adds the crosswindow flow: +1 listener (parent.html), +2 senders
  // (popup post, reader post), +1 callback page (popup.html reads code).
  assert.equal(r.totals.listeners, 12, `listeners=${r.totals.listeners}`);
  // 3 original senders + safe widget + leak widget + leak forward + 2 dirty triggers + dirty echo + dirty ack
  // + matrix callback gadget + matrix start gadget + 2 crosswindow sends.
  assert.equal(r.totals.senders, 14, `senders=${r.totals.senders}`);
  assert.equal(r.totals.callbackPages, 6);
  const cb = r.callbackPages.find((c) => c.file.includes('redirect/callback.html'));
  assert.ok(cb, 'redirect callback page must be among the callback pages');
  assert.deepEqual(cb.params.map((p) => p.name).sort(), ['code', 'state']);
  // The second callback page is the demo server itself: its synthetic
  // /dirty/authorize endpoint reads response_type/response_mode/
  // redirect_uri/state — the detector is correct to count it.
  const srv = r.callbackPages.find((c) => c.file === 'server.js');
  assert.ok(srv, 'demo server authorize endpoint must be counted as a callback page');
  assert.deepEqual(srv.params.map((p) => p.name).sort(), ['redirect_uri', 'response_mode', 'response_type', 'state']);
  // The third callback page is the matrix callback page: it reads `state`
  // from the query or the fragment (fragment delivery after a
  // response_type switch) — the detector is correct to count it.
  const mcb = r.callbackPages.find((c) => c.file.includes('matrix/callback.html'));
  assert.ok(mcb, 'matrix callback page must be among the callback pages');
  assert.deepEqual(mcb.params.map((p) => p.name).sort(), ['state']);
  // The fourth and fifth are the dirty attacker pages: they read the
  // canary from their own query string (?canary=…) via an inline
  // `new URLSearchParams(location.search).get('canary')` — v7 fixed the
  // detector to recognise that inline form (it previously counted only
  // by accident, via a null === null comparison in the old single-variable
  // tracking; see src/callback.js).
  for (const f of ['dirty/leak/attacker.html', 'dirty/safe/attacker.html']) {
    const a = r.callbackPages.find((c) => c.file.includes(f));
    assert.ok(a, `${f} must be among the callback pages`);
    assert.deepEqual(a.params.map((p) => p.name).sort(), ['canary']);
  }
  // The sixth is the v10 crosswindow popup page: it reads `code` from
  // its own query string via URLSearchParams.
  const xw = r.callbackPages.find((c) => c.file.includes('crosswindow/popup.html'));
  assert.ok(xw, 'crosswindow popup page must be among the callback pages');
  assert.deepEqual(xw.params.map((p) => p.name).sort(), ['code']);
  // Demo taint leaks: 4 in the taint/leak flow + 4 in the dirty/leak flow
  // + 4 in matrix/callback.html (error branch) + 4 in matrix/start.html
  // (start-page redirect_uri) — the same 4 gadget kinds each time
  // (storage, window-name-leak, referer-leak, url-echo-send) — + 5 in the
  // v10 crosswindow flow (unguarded-listener-receipt, window-name-leak,
  // storage, wildcard-send x2).
  assert.equal(r.totals.taintLeaks, 21);
  assert.ok(r.taintLeaks.every((l) => l.file.includes('/leak/') || l.file.includes('matrix/callback.html') || l.file.includes('matrix/start.html') || l.file.includes('crosswindow/')), 'all demo leaks are in leak flows, matrix gadget pages, or the crosswindow flow');
  assert.equal(r.taintLeaks.filter((l) => l.file.includes('taint/leak/')).length, 4);
  assert.equal(r.taintLeaks.filter((l) => l.file.includes('dirty/leak/')).length, 4);
  assert.equal(r.taintLeaks.filter((l) => l.file.includes('matrix/callback.html')).length, 4);
  assert.equal(r.taintLeaks.filter((l) => l.file.includes('matrix/start.html')).length, 4);
  assert.equal(r.taintLeaks.filter((l) => l.file.includes('crosswindow/')).length, 5);
  // The safe dirty error page scrubs the URL before any gadget can run;
  // the matrix callback page scrubs it on the VALID_STATE branch.
  assert.equal(r.totals.taintSanitisers, 2);
  // All demo senders use dynamic origins (location.origin / event.origin)
  // or wildcard: no static correlation is claimed — unresolved, not invented.
  assert.equal(r.correlations.length, 0);
  assert.equal(r.unresolvedCorrelations.length, 14);
});

// ---- universal scan: localhost URL ----
test('v6 scan: localhost URL is fetched and analysed', { timeout: 60000 }, async () => {
  const srv = await startDemoServer(0);
  try {
    const r = await scanUrl(`${srv.baseUrl}/popup/parent.html`);
    assert.equal(r.target.kind, 'url');
    assert.equal(r.totals.listeners, 1);
    assert.equal(r.totals.senders, 1);
  } finally {
    srv.server.close();
  }
});

// ---- lifecycle tracer (no browser) ----
test('v6 lifecycle: stages from evidence only, UNKNOWN where unobserved', () => {
  const now = Date.now();
  const trace = traceLifecycle({
    flow: 'iframe',
    timeline: [
      { seq: 1, tMs: 0, kind: 'navigation', at: now, url: 'http://127.0.0.1:1/iframe/parent.html' },
      { seq: 2, tMs: 10, kind: 'send', at: now + 10, frameUrl: 'http://127.0.0.1:1/iframe/widget.html', data: { keys: ['type', 'token', 'nonce'] } },
      { seq: 3, tMs: 11, kind: 'invoke', at: now + 11, origin: 'http://127.0.0.1:1', validation: 'passed', frameUrl: 'http://127.0.0.1:1/iframe/parent.html', data: { keys: ['type', 'token', 'nonce'] } },
    ],
    summary: { sends: 1, invokes: 1, listenersRegistered: 1, networkPosts: 0 },
    sessionValue: true,
  });
  const byStage = Object.fromEntries(trace.stages.map((s) => [s.stage, s]));
  assert.equal(byStage.start.status, 'OBSERVED');
  assert.equal(byStage['authorisation-request'].status, 'OBSERVED');
  assert.equal(byStage.callback.status, 'UNKNOWN');
  assert.ok(byStage.callback.gaps.length >= 1, 'callback gap recorded, not invented');
  assert.equal(byStage['token-exchange'].status, 'UNKNOWN');
  assert.equal(byStage.session.status, 'OBSERVED');
  assert.equal(byStage.session.listenersHit, 1);
  assert.equal(byStage.session.validations.passed, 1);
  assert.equal(trace.summary.stagesObserved, 3);
});

// ---- demo flows (live browser) ----
function assertNoSecrets(obj, label) {
  const s = JSON.stringify(obj);
  for (const secret of ['SYNTHETIC_CODE', 'SYNTHETIC_ID_TOKEN', 'SYNTHETIC_ACCESS_TOKEN', 'SYNTHETIC_NONCE', 'SYNTHETIC_STATE']) {
    assert.ok(!s.includes(secret), `${label}: redaction failed — ${secret} present`);
  }
}

test('v6 demo: popup flow exact counts (CDP)', { timeout: 120000 }, async () => {
  const r = await runFlow('popup', { provider: 'cdp' });
  assert.equal(r.provider, 'cdp');
  assert.equal(r.summary.sends, 2, `sends=${r.summary.sends}`);
  assert.equal(r.summary.invokes, 2, `invokes=${r.summary.invokes}`);
  assert.equal(r.summary.listenersRegistered, 2, `listeners=${r.summary.listenersRegistered}`);
  assert.equal(r.summary.popups, 1);
  assert.equal(r.summary.networkPosts, 1);
  assert.equal(r.summary.originChecks.passed, 2);
  assert.equal(r.summary.originChecks.failed, 0);
  assert.equal(r.sessionObserved, true);
  assert.equal(r.lifecycle.summary.stagesObserved, 5);
  assertNoSecrets({ timeline: r.timeline, lifecycle: r.lifecycle, raw: r.session.raw }, 'popup/cdp');
});

test('v6 demo: popup flow exact counts (DevTools MCP primary)', { timeout: 120000 }, async () => {
  const r = await runFlow('popup', { provider: 'auto' });
  assert.equal(r.provider, 'mcp', `provider=${r.provider} fallback=${r.fallbackReason}`);
  assert.equal(r.summary.sends, 2, `sends=${r.summary.sends}`);
  assert.equal(r.summary.invokes, 2, `invokes=${r.summary.invokes}`);
  assert.equal(r.summary.listenersRegistered, 2, `listeners=${r.summary.listenersRegistered}`);
  assert.equal(r.summary.popups, 1);
  assert.equal(r.summary.networkPosts, 1);
  assert.equal(r.summary.originChecks.passed, 2);
  assert.equal(r.sessionObserved, true);
  assert.equal(r.lifecycle.summary.stagesObserved, 5);
  assertNoSecrets({ timeline: r.timeline, lifecycle: r.lifecycle, raw: r.session.raw }, 'popup/mcp');
});

test('v6 demo: redirect flow exact counts (CDP)', { timeout: 120000 }, async () => {
  const r = await runFlow('redirect', { provider: 'cdp' });
  assert.equal(r.summary.sends, 0, `sends=${r.summary.sends}`);
  assert.equal(r.summary.invokes, 0);
  assert.equal(r.summary.listenersRegistered, 0);
  assert.equal(r.summary.networkPosts, 1);
  assert.ok(r.summary.navigations >= 3, `navigations=${r.summary.navigations}`);
  assert.equal(r.sessionObserved, true);
  assert.equal(r.lifecycle.summary.stagesObserved, 5);
  assertNoSecrets({ timeline: r.timeline, lifecycle: r.lifecycle, raw: r.session.raw }, 'redirect/cdp');
});

test('v6 demo: iframe flow exact counts (CDP)', { timeout: 120000 }, async () => {
  const r = await runFlow('iframe', { provider: 'cdp' });
  assert.equal(r.summary.sends, 1, `sends=${r.summary.sends}`);
  assert.equal(r.summary.invokes, 1, `invokes=${r.summary.invokes}`);
  assert.equal(r.summary.listenersRegistered, 1, `listeners=${r.summary.listenersRegistered}`);
  assert.ok(r.summary.frames >= 1, `frames=${r.summary.frames}`);
  assert.equal(r.summary.networkPosts, 0);
  assert.equal(r.summary.originChecks.passed, 1);
  assert.equal(r.sessionObserved, true);
  // Iframe flow has no code callback and no token POST: those stages stay
  // UNKNOWN with gaps — 3/5 observed is the honest result.
  assert.equal(r.lifecycle.summary.stagesObserved, 3);
  const byStage = Object.fromEntries(r.lifecycle.stages.map((s) => [s.stage, s]));
  assert.equal(byStage.callback.status, 'UNKNOWN');
  assert.equal(byStage['token-exchange'].status, 'UNKNOWN');
  assertNoSecrets({ timeline: r.timeline, lifecycle: r.lifecycle, raw: r.session.raw }, 'iframe/cdp');
});

test('v6 demo: iframe flow exact counts (DevTools MCP primary)', { timeout: 120000 }, async () => {
  const r = await runFlow('iframe', { provider: 'auto' });
  assert.equal(r.provider, 'mcp', `provider=${r.provider} fallback=${r.fallbackReason}`);
  assert.equal(r.summary.sends, 1, `sends=${r.summary.sends}`);
  assert.equal(r.summary.invokes, 1, `invokes=${r.summary.invokes}`);
  assert.equal(r.summary.listenersRegistered, 1, `listeners=${r.summary.listenersRegistered}`);
  assert.equal(r.summary.originChecks.passed, 1);
  assert.equal(r.sessionObserved, true);
  assert.equal(r.lifecycle.summary.stagesObserved, 3);
  assertNoSecrets({ timeline: r.timeline, lifecycle: r.lifecycle, raw: r.session.raw }, 'iframe/mcp');
});
