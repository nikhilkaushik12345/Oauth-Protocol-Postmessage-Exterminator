'use strict';
// v10 tests: cross-window / storage / window.name / Referer taint,
// server round-trip correlation, and the v9 left-open resolutions
// (structural framework roles, graph wrapper call sites, bus-module
// keying, sourcemap chain-end distinction). Plus the cross-window
// runtime demo flow.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseSource } = require('../src/parser');
const { analyseFramework } = require('../src/framework');
const { analyzeFile, clearCache } = require('../src/analyze');
const { analyzeProject } = require('../src/project');
const { scanDirectory } = require('../src/scan');
const { resolveChainFromDir } = require('../src/sourcemap');
const { extractScripts, extractReferrerPolicy } = require('../src/html');
const { runFlow } = require('../src/runtime/demo');

const FX = (p) => path.join(__dirname, '..', 'fixtures', p);
const ROOT = path.resolve(__dirname, '..');

function leakKinds(result) {
  return (result.taint.leaks || []).map((l) => l.kind).sort();
}
function nonLeakKinds(result) {
  return (result.taint.nonLeaks || []).map((l) => l.kind).sort();
}
function frameworkOf(code) {
  const parsed = parseSource({ content: code, filePath: 'probe.js' });
  assert.equal(parsed.ok, true, `probe must parse: ${parsed.errors.map((e) => e.message).join('; ')}`);
  return analyseFramework({ ast: parsed.ast, content: code });
}
function xw(project) {
  const r = analyzeProject(FX(project));
  return r.crossWindow;
}
function xwKinds(project) {
  return xw(project).paths.map((p) => `${p.kind}:${p.verdict}`).sort();
}

// ---- taint: Referer ----
test('v10 taint: page URL carrying the code + clean third-party fetch is a referer-header leak', () => {
  const r = analyzeFile(FX('351-referer-leak.js'));
  assert.deepEqual(leakKinds(r), ['referer-leak']);
  const leak = r.taint.leaks[0];
  assert.equal(leak.via, 'referer-header');
  assert.ok((leak.labels || []).includes('code'));
});

test('v10 taint: fetch referrerPolicy no-referrer suppresses the Referer leak', () => {
  const r = analyzeFile(FX('352-referer-suppressed-no-referrer.js'));
  assert.deepEqual(leakKinds(r), []);
  assert.ok(nonLeakKinds(r).includes('referer-suppressed'));
  const nl = r.taint.nonLeaks.find((l) => l.kind === 'referer-suppressed');
  assert.equal(nl.referrerPolicy, 'no-referrer');
});

test('v10 taint: element referrerPolicy no-referrer suppresses the Referer leak', () => {
  const r = analyzeFile(FX('353-referer-suppressed-element-policy.js'));
  assert.deepEqual(leakKinds(r), []);
  assert.ok(nonLeakKinds(r).includes('referer-suppressed'));
});

test('v10 taint: same-origin relative fetch is not a Referer leak', () => {
  const r = analyzeFile(FX('354-referer-same-origin.js'));
  assert.deepEqual(leakKinds(r), []);
  assert.deepEqual(nonLeakKinds(r), []);
});

test('v10 taint: strict-origin-when-cross-origin suppresses the Referer leak', () => {
  const r = analyzeFile(FX('355-referer-suppressed-strict-origin.js'));
  assert.deepEqual(leakKinds(r), []);
  assert.ok(nonLeakKinds(r).includes('referer-suppressed'));
});

test('v10 taint: page-level Referer policy from HTML meta suppresses the leak', () => {
  const html = fs.readFileSync(FX('367-referer-meta-policy/index.html'), 'utf8');
  assert.equal(extractReferrerPolicy(html), 'no-referrer');
  const scripts = extractScripts(html, 'index.html');
  assert.equal(scripts.length, 1);
  const { analyzeSource } = require('../src/analyze');
  clearCache();
  const r = analyzeSource({ content: scripts[0].content, filePath: 'index.html#inline-1', referrerPolicy: 'no-referrer' });
  assert.deepEqual(leakKinds(r), []);
  assert.ok(nonLeakKinds(r).includes('referer-suppressed'));
  // The same scan reports 0 leaks end to end.
  const s = scanDirectory(FX('367-referer-meta-policy'));
  assert.equal(s.totals.taintLeaks, 0);
});

// ---- taint: sanitisers + channels ----
test('v10 taint: a sanitised value written to storage is not a leak', () => {
  const writer = analyzeFile(FX('342-crosswindow-storage-sanitised/writer.js'));
  assert.ok(!writer.taint.leaks.some((l) => l.kind === 'storage'), 'sanitised storage write must not leak');
  assert.deepEqual(xwKinds('342-crosswindow-storage-sanitised'), []);
});

test('v10 taint: BroadcastChannel postMessage is a leak sink; MessageChannel port post is an addressed hop', () => {
  const bc = analyzeFile(FX('345-crosswindow-broadcastchannel/sender.js'));
  assert.ok(bc.taint.leaks.some((l) => l.sink === 'broadcast-channel' && l.kind === 'broadcast-channel-send'));
  // The MessageChannel port is IMPORTED in fixture 348, so its
  // addressed-hop classification needs the project module context:
  // channel.js's port facts resolved under the local name port1.
  const { analyzeSource } = require('../src/analyze');
  const { collectChannelCtx } = require('../src/taint');
  const channelParsed = parseSource({ content: fs.readFileSync(FX('348-crosswindow-messagechannel/channel.js'), 'utf8'), filePath: 'channel.js' });
  assert.equal(channelParsed.ok, true);
  const mc = analyzeSource({
    content: fs.readFileSync(FX('348-crosswindow-messagechannel/sender.js'), 'utf8'),
    filePath: 'sender.js',
    moduleContext: {
      channelCtxByFile: new Map([['channel.js', collectChannelCtx(channelParsed.ast, 'channel.js')]]),
      importsByFile: new Map([['sender.js', new Map([['port1', { fromFile: 'channel.js', exportedName: 'port1' }]])]]),
    },
  });
  assert.ok(!mc.taint.leaks.some((l) => l.sink === 'messagechannel'));
  assert.ok(mc.taint.nonLeaks.some((l) => l.kind === 'addressed-channel-send'));
});

// ---- exchange: static detection + correlation ----
test('v10 exchange: code in the POST body is a token-exchange sink', () => {
  const r = analyzeFile(FX('356-exchange-body.js'));
  assert.equal(r.exchange.exchangeCount, 1);
  const ex = r.exchange.exchanges[0];
  assert.equal(ex.codeIn, 'body');
  assert.equal(ex.carriesCode, true);
  assert.equal(ex.method, 'POST');
  assert.equal(r.exchangeCorrelation.verdict, 'unverified');
});

test('v10 exchange: wildcard send before the exchange compromises it', () => {
  const r = analyzeFile(FX('357-exchange-compromised.js'));
  assert.equal(r.exchange.exchangeCount, 1);
  assert.equal(r.exchangeCorrelation.verdict, 'compromised');
  const f = r.exchangeCorrelation.findings.find((x) => x.kind === 'exchange-compromised');
  assert.ok(f, 'compromised finding present');
  assert.ok(f.reason.includes('before'), `ordering in reason: ${f.reason}`);
  assert.equal(f.leaksBefore[0].kind, 'wildcard-send');
});

test('v10 exchange: code in the POST query is a token-exchange sink', () => {
  const r = analyzeFile(FX('358-exchange-query.js'));
  assert.equal(r.exchange.exchangeCount, 1);
  assert.equal(r.exchange.exchanges[0].codeIn, 'query');
});

test('v10 exchange: code exchanged twice is unverified (not single-use)', () => {
  const r = analyzeFile(FX('359-exchange-reused.js'));
  assert.equal(r.exchange.exchangeCount, 2);
  assert.equal(r.exchangeCorrelation.verdict, 'unverified');
  const f = r.exchangeCorrelation.findings.find((x) => x.kind === 'exchange-unverified');
  assert.ok(f && f.reason.includes('2 exchanges'));
});

test('v10 exchange: single exchange + fully-flagged session cookie is defended', () => {
  const r = analyzeProject(FX('360-exchange-defended'));
  assert.equal(r.exchangeCorrelation.verdict, 'defended');
  const f = r.exchangeCorrelation.findings.find((x) => x.kind === 'exchange-defended');
  assert.ok(f, 'defended finding present');
  assert.deepEqual([f.sessionCookie.httpOnly, f.sessionCookie.secure, f.sessionCookie.sameSite], [true, true, 'Lax']);
});

// ---- cross-window stitching ----
test('v10 crosswindow: storage round-trip, same key — one leak path', () => {
  const paths = xw('340-crosswindow-storage-leak').paths;
  assert.equal(paths.length, 1);
  assert.equal(paths[0].kind, 'cross-file-storage-leak');
  assert.equal(paths[0].verdict, 'leak');
  assert.equal(paths[0].hops[0].storage, 'localStorage');
  assert.equal(paths[0].hops[0].key, 'oauth-code');
  assert.ok(paths[0].hops.some((h) => h.kind === 'storage-write'));
  assert.ok(paths[0].hops.some((h) => h.kind === 'storage-read'));
});

test('v10 crosswindow: storage round-trip, different keys — checked, no path', () => {
  const r = xw('341-crosswindow-storage-key-mismatch');
  assert.deepEqual(r.paths, []);
  assert.equal(r.checkedNoPath.length, 1);
  assert.equal(r.checkedNoPath[0].kind, 'storage-key-mismatch');
});

test('v10 crosswindow: window.name write -> read -> wildcard forward is a leak', () => {
  const paths = xw('343-crosswindow-window-name').paths;
  assert.equal(paths.length, 1);
  assert.equal(paths[0].kind, 'cross-file-window-name-leak');
  assert.equal(paths[0].verdict, 'leak');
  assert.ok(paths[0].hops.some((h) => h.kind === 'window-name-write'));
  assert.ok(paths[0].hops.some((h) => h.kind === 'window-name-read'));
});

test('v10 crosswindow: window.name read but never sunk is a no-leak path', () => {
  assert.deepEqual(xwKinds('344-crosswindow-window-name-no-sink'), ['cross-file-window-name:no-leak']);
});

test('v10 crosswindow: BroadcastChannel same channel — leak; different channel — no path', () => {
  assert.deepEqual(xwKinds('345-crosswindow-broadcastchannel'), ['cross-file-broadcast-channel-leak:leak']);
  const bc = xw('345-crosswindow-broadcastchannel').paths[0];
  assert.equal(bc.hops[0].channel, 'auth');
  assert.ok(bc.hops.some((h) => h.kind === 'broadcast-channel-send'));
  const mismatch = xw('346-crosswindow-broadcastchannel-mismatch');
  assert.deepEqual(mismatch.paths, []);
  assert.equal(mismatch.checkedNoPath[0].kind, 'broadcast-channel-mismatch');
});

test('v10 crosswindow: BroadcastChannel guarded receiver blocks the chain', () => {
  assert.deepEqual(xwKinds('347-crosswindow-broadcastchannel-guarded'), ['cross-file-broadcast-channel:blocked']);
});

test('v10 crosswindow: MessageChannel paired ports stitch sender to receiver', () => {
  const paths = xw('348-crosswindow-messagechannel').paths;
  assert.equal(paths.length, 1);
  assert.equal(paths[0].kind, 'cross-file-messagechannel-leak');
  assert.equal(paths[0].verdict, 'leak');
  assert.ok(paths[0].hops[0].channel.startsWith('MessageChannel@'));
});

test('v10 crosswindow: postMessage chain leaks when the popup is unguarded, blocks when guarded', () => {
  const leak = xw('349-crosswindow-postmessage-chain').paths;
  assert.equal(leak.length, 1);
  assert.equal(leak[0].kind, 'cross-window-chain');
  assert.equal(leak[0].verdict, 'leak');
  assert.ok(leak[0].hops.some((h) => h.kind === 'window' && h.window === 'variable-popup-or-window'));
  assert.deepEqual(xwKinds('350-crosswindow-postmessage-chain-blocked'), ['cross-window-chain:blocked']);
});

// ---- v9 left-opens: structural framework roles ----
test('v10 framework: minified loader is found structurally (name stripped)', () => {
  const r = analyzeFile(FX('361-minified-loader-structural.js'));
  assert.equal(r.framework.loaders.length, 1);
  assert.equal(r.framework.loaders[0].kind, 'loader');
  assert.equal(r.framework.loaders[0].basis, 'structural');
  assert.deepEqual(r.framework.loaders[0].params, ['code', 'state']);
});

test('v10 framework: anonymous default-export server action is found by directive', () => {
  const r = analyzeFile(FX('362-minified-server-action-structural.js'));
  assert.equal(r.framework.serverActions.length, 1);
  assert.equal(r.framework.serverActions[0].basis, 'directive');
  assert.equal(r.framework.serverActions[0].directive, 'function-level');
});

test('v10 framework: minified route handler is found structurally (redirect with code)', () => {
  const r = analyzeFile(FX('363-minified-route-handler-structural.js'));
  assert.equal(r.framework.routeHandlers.length, 1);
  assert.equal(r.framework.routeHandlers[0].basis, 'structural');
});

test('v10 framework: real React bundle loader DT is labelled loader/structural', () => {
  const r = analyzeFile(FX('337-real-bundle-react/bundle.js'));
  const loaders = (r.framework.loaders || []).filter((l) => l.kind === 'loader');
  assert.ok(loaders.length >= 1, 'at least one loader');
  assert.ok(loaders.some((l) => l.basis === 'structural' && (l.params || []).includes('code')));
});

// ---- v9 left-opens: graph wrapper call sites ----
test('v10 graph: wrapper call site matches message type and registers the handler', () => {
  const { buildCallGraph } = require('../src/graph/callgraph');
  const { collectConsts } = require('../src/graph/strings');
  const code = `
function ensureListeningTo(target, type, handler) { target.addEventListener(type, handler); }
function onAuth(e) { document.body.innerHTML = e.data.html; }
ensureListeningTo(window, 'message', onAuth);
ensureListeningTo(window, 'click', onAuth);
`;
  const parsed = parseSource({ content: code, filePath: 'probe.js' });
  assert.equal(parsed.ok, true);
  const g = buildCallGraph(parsed.ast, code, parsed.hash, collectConsts(parsed.ast));
  const msg = g.callSites.find((s) => s.snippet.includes("'message'"));
  assert.ok(msg, 'message call site present');
  assert.equal(msg.wrapper.typeMatched, true);
  assert.equal(msg.wrapper.callbackParam, 'handler');
  assert.equal(msg.wrapper.callbackIndex, 2);
  const click = g.callSites.find((s) => s.snippet.includes("'click'"));
  assert.ok(click, 'click call site present');
  assert.equal(click.wrapper.typeMatched, false);
  assert.ok(g.edges.some((e) => e.kind === 'registers' && e.to.endsWith(':onAuth:95')));
  assert.ok(!g.edges.some((e) => e.kind === 'registers' && e.from === click.id));
  // Both call sites still get plain 'calls' edges to the wrapper.
  assert.equal(g.edges.filter((e) => e.kind === 'calls').length, 2);
});

// ---- v9 left-opens: bus-module collision ----
test('v10 bus: two buses sharing name+channel are attributed by module', () => {
  const r = analyzeProject(FX('364-bus-module-collision'));
  assert.equal(r.listeners.length, 4);
  // File order: busA, busB, emitterA, emitterB, subA, subB — subA
  // inherits emitterA's EXACT, subB inherits emitterB's NO_ORIGIN.
  assert.deepEqual(r.originAnalyses.map((o) => o.state), [
    'EXACT_ORIGIN_VALIDATION', 'NO_ORIGIN_ACCESS_OBSERVED',
    'EXACT_ORIGIN_VALIDATION', 'NO_ORIGIN_ACCESS_OBSERVED',
  ]);
  assert.equal(r.busAttributionRejected.length, 0);
});

// ---- v9 left-opens: sourcemap chainEnd ----
test('v10 sourcemap: absent intermediate WITH a sibling map is distinguishable', () => {
  const chain = resolveChainFromDir({ dir: FX('365-sourcemap-chain-absent-with-map'), bundleFile: 'bundle.js', generatedLine: 1, generatedColumn: 0 });
  assert.equal(chain.chainEnd, 'source-absent-with-sibling-map');
  assert.equal(chain.linkConfirmed, false);
  assert.ok(chain.candidateMap, 'candidate map path recorded');
});

test('v10 sourcemap: absent intermediate with NO sibling map ends source-absent', () => {
  const chain = resolveChainFromDir({ dir: FX('366-sourcemap-chain-absent-no-map'), bundleFile: 'bundle.js', generatedLine: 1, generatedColumn: 0 });
  assert.equal(chain.chainEnd, 'source-absent');
  assert.equal(chain.linkConfirmed, false);
});

// ---- runtime: cross-window demo flow ----
test('runtime crosswindow flow (CDP) — window.name + storage + two wildcard sends, session observed', { timeout: 120000 }, async () => {
  const r = await runFlow('crosswindow', { provider: 'cdp' });
  assert.equal(r.provider, 'cdp');
  assert.equal(r.summary.sends, 2);
  assert.equal(r.summary.invokes, 2);
  assert.equal(r.summary.listenersRegistered, 1);
  assert.equal(r.summary.popups, 1);
  assert.equal(r.summary.networkPosts, 0);
  assert.equal(r.sessionObserved, true);
  assert.equal(r.taint.summary.runtimeLeaks, 6);
  assert.equal(r.taint.summary.staticLeaks, 5);
  assert.equal(r.taint.summary.stitchedSends, 2);
  assert.equal(r.taint.summary.stitchedReceipts, 2);
  const runtimeKinds = (r.taint.runtimeLeaks || []).map((l) => l.kind);
  assert.ok(runtimeKinds.includes('window-name-leak'), `runtime kinds: ${runtimeKinds}`);
  assert.ok(runtimeKinds.includes('localStorage'), `runtime kinds: ${runtimeKinds}`);
  assert.ok(runtimeKinds.includes('wildcard-send'), `runtime kinds: ${runtimeKinds}`);
  assert.ok(runtimeKinds.includes('unguarded-listener-receipt'), `runtime kinds: ${runtimeKinds}`);
  const blob = JSON.stringify(r.timeline) + JSON.stringify(r.lifecycle);
  for (const secret of ['SYNTHETIC_CODE', 'SYNTHETIC_ID_TOKEN', 'SYNTHETIC_ACCESS_TOKEN', 'SYNTHETIC_STATE']) {
    assert.ok(!blob.includes(secret), `redaction: timeline/lifecycle must not contain ${secret}`);
  }
});
