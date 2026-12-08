'use strict';
// v6 — taint tracking tests (static + runtime + ranker).
// Static: the 14 hand-labelled fixtures must match their manifest exactly.
// Runtime: the demo SAFE flow must show 0 leaks; the LEAK flow must show
// the full stitched source→send→receipt→sink path on both providers.
// Redaction: no SYNTHETIC_* token value may appear in any recorded event.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');
const test = require('node:test');
const { analyzeFile, clearCache } = require('../src/analyze');
const { scanDirectory } = require('../src/scan');
const { runFlow } = require('../src/runtime/demo');
const { runTaintEvaluation } = require('../src/rank/taint-evaluate');

const ROOT = path.join(__dirname, '..');
const TAINT_DIR = path.join(ROOT, 'fixtures', 'taint');
const manifest = JSON.parse(fs.readFileSync(path.join(TAINT_DIR, 'manifest.json'), 'utf8'));

function leakKinds(result) {
  return (result.taint.leaks || []).map((l) => l.kind).sort();
}

test('static taint: every fixture matches its hand-labelled leak kinds', () => {
  clearCache();
  for (const fx of manifest.fixtures) {
    const r = analyzeFile(path.join(TAINT_DIR, fx.file));
    assert.deepEqual(leakKinds(r), (fx.kinds || []).slice().sort(), `${fx.file}: expected ${JSON.stringify(fx.kinds)} got ${JSON.stringify(leakKinds(r))}`);
  }
});

test('static taint: scan of the fixture dir totals sources/sinks/leaks and ranks the ambiguous path first', () => {
  const s = scanDirectory(TAINT_DIR);
  // Sources dropped 63 -> 32 when the spurious-source fixes landed
  // (wholesale event.data over-firing, bare-location property reads, and
  // .origin sub-expressions each minted a duplicate source). The verdicts
  // did not move: sinks 22, leaks 20, same leak kinds per fixture.
  // v16: 32/22/20 -> 43/31/25 — nine new fixtures (26-34, guard-aware
  // sink classification): +9 sinks (one per fixture), +11 sources
  // (one receipt per fixture + a url-location source in 28 and 34),
  // +6 leaks (27/28/29x2/30/34) - 1 (fixture 05 reclassified to a
  // guarded-sink non-leak). Per-fixture kinds are asserted exactly by
  // the test above; these totals are the scan-level cross-check.
  assert.equal(s.totals.taintSources, 43);
  assert.equal(s.totals.taintSinks, 31);
  assert.equal(s.totals.taintLeaks, 25);
  assert.ok(s.taintReviewQueue.length >= 1, 'review queue must rank the ambiguous leaks');
  assert.ok(s.taintReviewQueue[0].file.includes('10-ambiguous-dynamic'), `first in review queue: ${s.taintReviewQueue[0].file}`);
  assert.ok(s.taintReviewQueue[0].pLeak > 0.9, `ambiguous leak P(leak)=${s.taintReviewQueue[0].pLeak}`);
});

test('static taint: demo SAFE dir has 0 leaks, LEAK dir has exactly the 4 expected leaks', () => {
  const safe = scanDirectory(path.join(ROOT, 'src', 'runtime', 'demo-oauth', 'taint', 'safe'));
  assert.equal(safe.totals.taintLeaks, 0, `safe leaks: ${JSON.stringify(safe.taintLeaks)}`);
  const leak = scanDirectory(path.join(ROOT, 'src', 'runtime', 'demo-oauth', 'taint', 'leak'));
  assert.equal(leak.totals.taintLeaks, 4);
  const kinds = leak.taintLeaks.map((l) => l.kind).sort();
  assert.deepEqual(kinds, ['storage', 'unguarded-listener-receipt', 'wildcard-send', 'wildcard-send']);
  assert.ok(leak.taintLeaks.some((l) => l.kind === 'wildcard-send' && (l.labels || []).includes('nonce')), 'widget wildcard-send carries id_token+nonce');
});

test('runtime taint: SAFE flow (CDP) — 1 send, 1 invoke, 0 leaks, fully stitched', { timeout: 120000 }, async () => {
  const r = await runFlow('taint-safe', { provider: 'cdp' });
  assert.equal(r.provider, 'cdp');
  assert.equal(r.summary.sends, 1);
  assert.equal(r.summary.invokes, 1);
  assert.equal(r.summary.listenersRegistered, 1);
  assert.equal(r.taint.summary.staticLeaks, 0);
  assert.equal(r.taint.summary.runtimeLeaks, 0);
  assert.equal(r.taint.summary.stitchedSends, 1);
  assert.equal(r.taint.summary.stitchedReceipts, 1);
  assert.equal(r.taint.summary.gaps, 0);
  assert.deepEqual(r.summary.taint.labels.sort(), ['id_token', 'nonce']);
  assert.equal(r.summary.taint.events, 2);
  assert.equal(r.sessionObserved, true);
  const blob = JSON.stringify(r.timeline) + JSON.stringify(r.lifecycle);
  for (const secret of ['SYNTHETIC_CODE', 'SYNTHETIC_ID_TOKEN', 'SYNTHETIC_ACCESS_TOKEN', 'SYNTHETIC_STATE']) {
    assert.ok(!blob.includes(secret), `redaction: timeline/lifecycle must not contain ${secret}`);
  }
});

test('runtime taint: LEAK flow (CDP) — 2 sends, 2 invokes, 4 static + 5 runtime leaks, stitched path', { timeout: 120000 }, async () => {
  const r = await runFlow('taint-leak', { provider: 'cdp' });
  assert.equal(r.provider, 'cdp');
  assert.equal(r.summary.sends, 2);
  assert.equal(r.summary.invokes, 2);
  assert.equal(r.summary.listenersRegistered, 1);
  assert.equal(r.taint.summary.staticLeaks, 4);
  assert.equal(r.taint.summary.runtimeLeaks, 5);
  assert.equal(r.taint.summary.stitchedSends, 2);
  assert.equal(r.taint.summary.stitchedReceipts, 2);
  assert.equal(r.taint.summary.gaps, 0);
  const rk = r.taint.runtimeLeaks.map((l) => l.kind).sort();
  assert.deepEqual(rk, ['localStorage', 'unguarded-listener-receipt', 'unguarded-listener-receipt', 'wildcard-send', 'wildcard-send']);
  // Stitched path: the widget send is matched to a static sender, the
  // receipt to a static listener, and the storage sink follows it.
  const widgetSend = r.taint.stitched.nodes.find((n) => n.kind === 'stitched-send' && String(n.file || '').includes('widget.html'));
  assert.ok(widgetSend, 'widget send must stitch to a static sender');
  assert.deepEqual((widgetSend.labels || []).sort(), ['id_token', 'nonce']);
  assert.ok(r.taint.stitched.nodes.some((n) => n.kind === 'stitched-receipt'), 'at least one receipt stitches to a static listener');
  assert.ok(r.summary.taint.sinks >= 1, 'at least one runtime taint sink observed');
  assert.equal(r.sessionObserved, true);
  const blob = JSON.stringify(r.timeline) + JSON.stringify(r.lifecycle);
  for (const secret of ['SYNTHETIC_CODE', 'SYNTHETIC_ID_TOKEN', 'SYNTHETIC_ACCESS_TOKEN', 'SYNTHETIC_STATE']) {
    assert.ok(!blob.includes(secret), `redaction: timeline/lifecycle must not contain ${secret}`);
  }
});

test('runtime taint: LEAK flow (MCP) — same leak counts as CDP', { timeout: 180000 }, async () => {
  const r = await runFlow('taint-leak', { provider: 'mcp' });
  assert.equal(r.provider, 'mcp');
  assert.equal(r.summary.sends, 2);
  assert.equal(r.summary.invokes, 2);
  assert.equal(r.taint.summary.staticLeaks, 4);
  assert.equal(r.taint.summary.runtimeLeaks, 5);
  assert.equal(r.sessionObserved, true);
});

test('ranker (hypothesis-only): CV + held-out measured, ambiguous leak tops the review queue', () => {
  const res = runTaintEvaluation();
  // v16: 27 -> 36 entries — the 9 new guard-aware fixtures 26–34
  // (05 reclassified leak -> safe in the same change; the dataset
  // grows by the 9 new files, not by relabelling).
  assert.equal(res.entries, 36);
  assert.ok(res.cvMean >= 0.6, `CV mean ${res.cvMean}`);
  assert.ok(res.heldOut.accuracy >= 0.5, `held-out ${res.heldOut.accuracy}`);
  assert.ok(res.reviewQueue.length >= 1);
  assert.ok(res.reviewQueue[0].file.includes('10-ambiguous-dynamic'));
  assert.ok(res.reviewQueue[0].pLeak > 0.9);
  const leakMean = res.rankedAll.filter((e) => e.label === 'leak').reduce((a, e) => a + e.pLeak, 0) / res.rankedAll.filter((e) => e.label === 'leak').length;
  const safeMean = res.rankedAll.filter((e) => e.label === 'safe').reduce((a, e) => a + e.pLeak, 0) / res.rankedAll.filter((e) => e.label === 'safe').length;
  assert.ok(leakMean > safeMean, `leak mean P ${leakMean.toFixed(3)} must exceed safe mean P ${safeMean.toFixed(3)}`);
});

test('CLI: taint command lists leaks with hop paths and no synthetic values', () => {
  const out = execSync('node src/index.js taint fixtures/taint', { cwd: ROOT, encoding: 'utf8' });
  assert.ok(out.includes('LEAK wildcard-send [code] 01-wildcard-send.js'));
  assert.ok(out.includes('LEAK storage [id_token] 02-storage.js'));
  assert.ok(out.includes('review queue'));
  assert.ok(!out.includes('SYNTHETIC_CODE') && !out.includes('SYNTHETIC_ID_TOKEN'), 'taint report must not print synthetic token values');
});

// ---- Dirty Dance demo flows (static + runtime, both providers) ----
test('static taint: dirty LEAK dir has exactly the 4 gadget leaks, SAFE dir has 0 + 1 scrub', () => {
  const leak = scanDirectory(path.join(ROOT, 'src', 'runtime', 'demo-oauth', 'dirty', 'leak'));
  assert.equal(leak.totals.taintLeaks, 4);
  assert.deepEqual(leak.taintLeaks.map((l) => l.kind).sort(), ['referer-leak', 'storage', 'url-echo-send', 'window-name-leak']);
  assert.ok(leak.taintLeaks.every((l) => (l.labels || []).includes('url')), 'all dirty leaks carry the url label');
  const safe = scanDirectory(path.join(ROOT, 'src', 'runtime', 'demo-oauth', 'dirty', 'safe'));
  assert.equal(safe.totals.taintLeaks, 0, `safe leaks: ${JSON.stringify(safe.taintLeaks)}`);
  assert.equal(safe.totals.taintSanitisers, 1, 'safe error page scrubs the URL (history.replaceState)');
});

test('runtime dirty: LEAK flow (CDP) — 2 sends, 2 invokes, 4 static + 4 runtime leaks, session leaked', { timeout: 120000 }, async () => {
  const r = await runFlow('dirty-leak', { provider: 'cdp' });
  assert.equal(r.provider, 'cdp');
  assert.equal(r.summary.sends, 2);
  assert.equal(r.summary.invokes, 2);
  assert.equal(r.summary.listenersRegistered, 2);
  assert.equal(r.summary.popups, 1);
  assert.equal(r.taint.summary.staticLeaks, 4);
  assert.equal(r.taint.summary.runtimeLeaks, 4);
  assert.deepEqual(r.taint.runtimeLeaks.map((l) => l.kind).sort(), ['localStorage', 'referer-leak', 'url-echo-send', 'window-name-leak']);
  assert.equal(r.taint.summary.stitchedSends, 2);
  assert.equal(r.taint.summary.stitchedReceipts, 2);
  assert.equal(r.taint.summary.gaps, 0);
  assert.equal(r.summary.taint.sinks, 3);
  assert.deepEqual(r.summary.taint.labels.sort(), ['code', 'state', 'url']);
  assert.equal(r.sessionObserved, true);
  // Dirty flows have no token exchange: 4/5 stages, the gap is honest.
  assert.equal(r.lifecycle.summary.stagesObserved, 4);
  const blob = JSON.stringify(r.timeline) + JSON.stringify(r.lifecycle);
  for (const secret of ['SYNTHETIC_CODE', 'SYNTHETIC_ID_TOKEN', 'SYNTHETIC_STATE']) {
    assert.ok(!blob.includes(secret), `redaction: timeline/lifecycle must not contain ${secret}`);
  }
});

test('runtime dirty: SAFE flow (CDP) — 2 sends, 2 invokes, 0 leaks, session checked', { timeout: 120000 }, async () => {
  const r = await runFlow('dirty-safe', { provider: 'cdp' });
  assert.equal(r.provider, 'cdp');
  assert.equal(r.summary.sends, 2);
  assert.equal(r.summary.invokes, 2);
  assert.equal(r.summary.listenersRegistered, 2);
  assert.equal(r.summary.popups, 1);
  assert.equal(r.taint.summary.staticLeaks, 0);
  assert.equal(r.taint.summary.runtimeLeaks, 0);
  assert.equal(r.taint.summary.stitchedSends, 2);
  assert.equal(r.taint.summary.stitchedReceipts, 2);
  assert.equal(r.taint.summary.gaps, 0);
  assert.equal(r.summary.originChecks.passed, 2);
  assert.equal(r.sessionObserved, true);
  assert.equal(r.lifecycle.summary.stagesObserved, 4);
  const blob = JSON.stringify(r.timeline) + JSON.stringify(r.lifecycle);
  for (const secret of ['SYNTHETIC_CODE', 'SYNTHETIC_ID_TOKEN', 'SYNTHETIC_STATE']) {
    assert.ok(!blob.includes(secret), `redaction: timeline/lifecycle must not contain ${secret}`);
  }
});

test('runtime dirty: LEAK flow (MCP) — sends observed, load-time listener/sinks unobserved (documented gap)', { timeout: 180000 }, async () => {
  const r = await runFlow('dirty-leak', { provider: 'mcp' });
  assert.equal(r.provider, 'mcp');
  assert.equal(r.summary.sends, 2);
  // MCP injects after page load: the error page's load-time listener and
  // load-time gadgets are unobserved — only the attacker's flow-start
  // listener (the echo receipt) is recorded.
  assert.equal(r.summary.invokes, 1);
  assert.equal(r.summary.listenersRegistered, 1);
  assert.equal(r.summary.popups, 1);
  assert.equal(r.taint.summary.staticLeaks, 4);
  assert.equal(r.taint.summary.runtimeLeaks, 1);
  assert.equal(r.taint.runtimeLeaks[0].kind, 'url-echo-send');
  assert.equal(r.sessionObserved, true);
  assert.equal(r.lifecycle.summary.stagesObserved, 4);
  assert.ok(r.session.instrumentationGaps.some((g) => g.includes('listeners registered at page load are not observed')), 'MCP load-time gap is recorded');
});

test('runtime dirty: SAFE flow (MCP) — popup visible after the page-list fix, 0 leaks', { timeout: 180000 }, async () => {
  const r = await runFlow('dirty-safe', { provider: 'mcp' });
  assert.equal(r.provider, 'mcp');
  assert.equal(r.summary.sends, 2);
  assert.equal(r.summary.invokes, 1);
  assert.equal(r.summary.listenersRegistered, 1);
  // The popup IS listed now (the parser handles the server's truncated
  // display + parenthesised canonical URL for replaceState'd pages).
  assert.equal(r.summary.popups, 1);
  assert.equal(r.summary.navigations, 2);
  assert.equal(r.taint.summary.staticLeaks, 0);
  assert.equal(r.taint.summary.runtimeLeaks, 0);
  assert.equal(r.sessionObserved, true);
  // The callback stage is UNKNOWN on MCP: the URL was scrubbed before the
  // first poll saw the popup, so the code-carrying form was never observed.
  assert.equal(r.lifecycle.summary.stagesObserved, 3);
});

// ---- Dance-break matrix (CDP) ----
test('matrix: 4/4 dance-break mutations leave the credential in the URL with gadgets firing', { timeout: 300000 }, async () => {
  const { runDanceBreakMatrix } = require('../src/checklist');
  const m = await runDanceBreakMatrix({ provider: 'cdp' });
  assert.equal(m.mutations, 4);
  assert.equal(m.covered, 4);
  const byMutation = Object.fromEntries(m.results.map((r) => [r.mutation, r]));
  assert.equal(byMutation['invalid-state'].credentialLocation, 'query');
  assert.equal(byMutation['response-type-switch'].credentialLocation, 'fragment');
  assert.equal(byMutation['redirect-uri-case-shift'].credentialLocation, 'query');
  assert.equal(byMutation['redirect-uri-extra-path'].credentialLocation, 'query');
  for (const r of m.results) {
    assert.equal(r.covered, true, `${r.mutation} not covered`);
    assert.ok(r.gadgetsFired.includes('localStorage'), `${r.mutation}: localStorage gadget missing`);
    assert.ok(r.gadgetsFired.includes('window.name'), `${r.mutation}: window.name gadget missing`);
    assert.ok(r.gadgetsFired.includes('subresource-url'), `${r.mutation}: subresource gadget missing`);
    assert.ok(!JSON.stringify(r).includes('SYNTHETIC_CODE'), `${r.mutation}: synthetic code value leaked`);
  }
});

// ---- Derived research checklist ----
test('checklist: dirty LEAK dir presents the gadget items, SAFE dir presents none, DD-11 is partial', () => {
  const { evaluateChecklist } = require('../src/checklist');
  const leakScan = scanDirectory(path.join(ROOT, 'src', 'runtime', 'demo-oauth', 'dirty', 'leak'));
  const leak = evaluateChecklist({ scan: leakScan });
  const byId = Object.fromEntries(leak.items.map((i) => [i.id, i]));
  for (const id of ['DD-04', 'DD-05', 'DD-06', 'DD-08', 'DD-12', 'DD-13', 'DD-14']) {
    assert.equal(byId[id].presentInTarget, true, `${id} must be present in the leak dir`);
    assert.equal(byId[id].engineCovered, true, `${id} must be engine-covered`);
  }
  assert.equal(byId['DD-11'].coverage, 'partial');
  assert.match(byId['DD-11'].coverageGap || '', /Server-side redirect_uri validation is out of reach/);
  // Regression pin (2026-12-08): without an explicitly supplied matrix,
  // presence is scan evidence only — the static 432-combo matrix is
  // engine coverage, not presence in this target, so DD-01 is absent in
  // the leak dir too (no callback page + leak pair there) despite the
  // matrix covering it.
  assert.equal(byId['DD-01'].presentInTarget, false, 'DD-01 must be absent in leak dir without an explicit matrix');
  const safeScan = scanDirectory(path.join(ROOT, 'src', 'runtime', 'demo-oauth', 'dirty', 'safe'));
  const safe = evaluateChecklist({ scan: safeScan });
  assert.equal(safe.summary.presentInTarget, 0, `safe dir must present 0 items, got ${safe.summary.presentInTarget}`);
  // Regression pins (2026-12-08): each of the 5 items that fired on the
  // SAFE dir before the fix, and why each is absent now —
  // DD-01/02/10/11 fired only via the target-independent static matrix
  // (evaluateChecklist silently built it when none was passed); DD-03
  // fired because the v7 canary read (?canary=) in the safe attacker
  // page counted as a second credential-delivery mode alongside the
  // message listener, though it is a selective read of a non-credential
  // param, not a response_mode switch.
  const safeById = Object.fromEntries(safe.items.map((i) => [i.id, i]));
  for (const id of ['DD-01', 'DD-02', 'DD-03', 'DD-10', 'DD-11']) {
    assert.equal(safeById[id].presentInTarget, false, `${id} must be absent in the safe dir`);
  }
  assert.equal(safe.summary.fullCoverage, 13);
  assert.equal(safe.summary.partialCoverage, 1);
});
