'use strict';
// v13 tests: polarity-aware validation-to-operation linking (switch cases,
// short-circuit &&, ternary, column-aware positions), cross-file bus
// subscriber operation linking, and the 12 pinning fixtures (377-388).
// Plus the v13 cross-check record (Semgrep/CodeQL re-run on the 1475
// corpus) and the ranker error families after the analyser fixes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { analyzeFile, clearCache } = require('../src/analyze');
const { analyzeProject } = require('../src/project');
const { featuresForListener } = require('../src/rank/features');
const { buildFixtureIndex } = require('../src/rank/rank');
const { train, predict } = require('../src/rank/classifier');

const ROOT = path.resolve(__dirname, '..');
const FX = (p) => path.join(ROOT, 'fixtures', p);

// origin-analysis operations + control-flow operations for one file.
function opsOf(file) {
  const r = analyzeFile(FX(file));
  return {
    state: r.originAnalyses[0].state,
    originOps: r.originAnalyses[0].operations.map((o) => ({ guarded: o.validationLinked, guardKind: o.guardKind })),
    cfOps: r.dataflows[0].controlFlow.operations.map((o) => ({ guarded: o.validationLinked, guardKind: o.guardKind })),
  };
}
// The two guard models must agree on every pinning fixture: the origin
// analyser (benchmark/ranker features) and the control-flow analyser
// (graph view) are views of the same guard, never contradictions.
function assertModelsAgree(file, expected) {
  const { state, originOps, cfOps } = opsOf(file);
  assert.equal(state, 'EXACT_ORIGIN_VALIDATION', `${file} state`);
  assert.deepEqual(originOps.map((o) => o.guarded), expected, `${file} origin ops`);
  assert.deepEqual(cfOps.map((o) => o.guarded), expected, `${file} control-flow ops`);
}

test('v13 polarity: indexOf sentinel comparisons link correctly (58/76/168/174) — found by the rank:report re-run', () => {
  clearCache();
  // `indexOf(...) === -1` is a NEGATIVE check: the first polarity-aware
  // linker read `===` as positive and unlinked these return-guarded sinks
  // (a regression vs pre-v13, which linked every return-guard). Fixed by
  // the indexOf sentinel rule in polarityOf.
  for (const f of ['58-allowlist-indexof.js', '76-origin-indexof-gap.js', '168-allowlist-indexof-negated.js']) {
    const o = opsOf(f);
    assert.deepEqual(o.originOps, [{ guarded: true, guardKind: 'after-early-return-guard' }], f);
    assert.deepEqual(o.cfOps, [{ guarded: true, guardKind: 'after-early-return-guard' }], `${f} control-flow`);
  }
  // `!== 0` (prefix at 0) still links; the new boolean-literal and
  // present-check pins link too.
  for (const f of ['174-origin-indexof-zero.js', '389-boolean-false-guard.js', '390-indexof-present-guard.js']) {
    const o = opsOf(f);
    assert.deepEqual(o.originOps.map((x) => x.guarded), [true], `${f} origin ops`);
    assert.deepEqual(o.cfOps.map((x) => x.guarded), [true], `${f} control-flow ops`);
  }
});

test('v13 bundle: 182 minified return-guard links (sink starts exactly at the guard end column)', () => {
  clearCache();
  const r = analyzeProject(FX('182-sourcemap-vue-bundle'));
  assert.deepEqual(r.originAnalyses.map((o) => o.state), ['ALLOWLIST_VALIDATION', 'ALLOWLIST_VALIDATION']);
  for (const oa of r.originAnalyses) {
    assert.equal(oa.operations[0].validationLinked, true, 'minified `return;window...` sink is guarded');
    assert.equal(oa.operations[0].guardKind, 'after-early-return-guard');
  }
});

test('v13 switch: guarded case links, default stays unguarded (93/46/94)', () => {
  clearCache();
  let o = opsOf('93-switch-exact.js');
  assert.deepEqual(o.originOps, [{ guarded: true, guardKind: 'inside-switch-case' }]);
  assert.deepEqual(o.cfOps, [{ guarded: true, guardKind: 'inside-switch-case' }]);
  o = opsOf('46-switch-origin.js');
  assert.deepEqual(o.originOps, [{ guarded: true, guardKind: 'inside-switch-case' }]);
  o = opsOf('94-switch-default-unguarded.js');
  assert.deepEqual(o.originOps, [{ guarded: false, guardKind: null }]);
  assert.deepEqual(o.cfOps, [{ guarded: false, guardKind: 'unguarded' }]);
});

test('v13 switch: fall-through between URL cases stays guarded; break-less default poisons; break\'d default does not (383/384/388)', () => {
  clearCache();
  assertModelsAgree('383-switch-fallthrough-guarded.js', [true]);
  assertModelsAgree('384-switch-default-fallthrough.js', [false, false]);
  assertModelsAgree('388-switch-default-break-guarded.js', [true]);
});

test('v13 polarity: sinks that run for UNTRUSTED origins are unguarded (381/382) — pre-v13 both were wrongly guarded', () => {
  clearCache();
  assertModelsAgree('381-positive-return-unguarded.js', [false]);
  assertModelsAgree('382-negative-if-unguarded.js', [false]);
  // The correct polarity of the same shapes still links.
  assertModelsAgree('387-negated-guard-return.js', [true]);
  assertModelsAgree('386-or-guard.js', [true]);
});

test('v13 short-circuit and ternary guards link; negated && does not (377/378/379/380)', () => {
  clearCache();
  assertModelsAgree('377-logical-and-guard.js', [true]);
  assert.equal(opsOf('377-logical-and-guard.js').originOps[0].guardKind, 'inside-logical-and-guard');
  assertModelsAgree('378-logical-and-negated.js', [false]);
  assertModelsAgree('379-ternary-guard.js', [true]);
  assert.equal(opsOf('379-ternary-guard.js').originOps[0].guardKind, 'inside-ternary-consequent');
  assertModelsAgree('380-ternary-negated-alternate.js', [true]);
  assert.equal(opsOf('380-ternary-negated-alternate.js').originOps[0].guardKind, 'inside-ternary-alternate');
});

test('v13 minified one-line early return links (column-aware, 385)', () => {
  clearCache();
  const o = opsOf('385-minified-one-line-return.js');
  assert.deepEqual(o.originOps, [{ guarded: true, guardKind: 'after-early-return-guard' }]);
  assert.deepEqual(o.cfOps, [{ guarded: true, guardKind: 'after-early-return-guard' }]);
});

test('v13 bus: cross-file subscriber sink links to the emitter gate (318); mismatched bus stays unguarded (364)', () => {
  clearCache();
  const r318 = analyzeProject(FX('318-sdk-bus-project'));
  assert.deepEqual(r318.originAnalyses.map((o) => o.state), ['EXACT_ORIGIN_VALIDATION', 'EXACT_ORIGIN_VALIDATION']);
  const sub = r318.originAnalyses[1];
  assert.equal(sub.operations.length, 1);
  assert.equal(sub.operations[0].validationLinked, true, 'subscriber sink is guarded by the emitter validation');
  assert.equal(sub.operations[0].guardKind, 'bus-emitter-validation');
  assert.equal((sub.inheritedValidations || []).length, 1);
  const r364 = analyzeProject(FX('364-bus-module-collision'));
  assert.deepEqual(r364.originAnalyses.map((o) => o.state),
    ['EXACT_ORIGIN_VALIDATION', 'NO_ORIGIN_ACCESS_OBSERVED', 'EXACT_ORIGIN_VALIDATION', 'NO_ORIGIN_ACCESS_OBSERVED']);
  // The busB subscriber (index 3) inherits nothing and stays unguarded.
  assert.equal(r364.originAnalyses[3].operations[0].validationLinked, false);
  // The busA subscriber (index 2) is guarded by its emitter.
  assert.equal(r364.originAnalyses[2].operations[0].validationLinked, true);
  assert.equal(r364.originAnalyses[2].operations[0].guardKind, 'bus-emitter-validation');
});

test('v13 bundle: 337 app listener links through the minified && guard in both models', () => {
  clearCache();
  const r = analyzeProject(FX('337-real-bundle-react'));
  assert.deepEqual(r.originAnalyses.map((o) => o.state), ['NO_ORIGIN_ACCESS_OBSERVED', 'EXACT_ORIGIN_VALIDATION']);
  assert.equal(r.originAnalyses[1].operations[0].validationLinked, true);
  assert.equal(r.originAnalyses[1].operations[0].guardKind, 'inside-logical-and-guard');
  assert.equal(r.dataflows[1].controlFlow.operations[0].validationLinked, true);
  assert.equal(r.dataflows[1].controlFlow.operations[0].guardKind, 'inside-logical-and-guard');
  // The scheduler listener genuinely reads nothing: still NO_ORIGIN, still
  // unguarded (no operation to link) — the analyser is right, the ranker
  // miss below is a classifier artifact, not an analyser gap.
  assert.equal(r.originAnalyses[0].operations.length, 0);
});

test('v13 ranker: the v12 error families close under fixture-held-out training — except the 337 scheduler', () => {
  const idx = buildFixtureIndex();
  const heldOut = (fixture) => {
    const mine = idx.filter((e) => e.fixture === fixture);
    const model = train(idx.filter((e) => e.fixture !== fixture));
    return mine.map((e) => ({ truth: e.state, pred: predict(model, e.features).state }));
  };
  // Switch family (93, 46): guardedSink now 1 — both predict EXACT.
  for (const fx of ['93-switch-exact.js', '46-switch-origin.js']) {
    const res = heldOut(fx);
    assert.equal(res.length, 1);
    assert.equal(res[0].pred, 'EXACT_ORIGIN_VALIDATION', `${fx} held-out prediction`);
  }
  // Bus family: 318 subscriber (guardedSink 1, busInherited 1) and the 337
  // app listener (guardedSink 1) now predict EXACT.
  assert.deepEqual(heldOut('318-sdk-bus-project').map((r) => r.pred), ['EXACT_ORIGIN_VALIDATION', 'EXACT_ORIGIN_VALIDATION']);
  assert.deepEqual(heldOut('337-real-bundle-react').map((r) => r.pred), ['UNKNOWN', 'EXACT_ORIGIN_VALIDATION']);
  // The 337 scheduler entry still predicts UNKNOWN: its feature vector is
  // all-zero except callbackResolved (the handler is resolved but reads
  // nothing) and the NB's absent-feature product swamps that one fact.
  // That is a classifier limitation on a 5-example UNKNOWN class, not an
  // analyser gap — the deterministic state is NO_ORIGIN and is correct.
  // No conjunction feature is added to game the NB (ranker tuning is out
  // of scope; the deterministic verdicts are 1.000 regardless).
  const sched = idx.find((e) => e.fixture === '337-real-bundle-react' && e.state === 'NO_ORIGIN_ACCESS_OBSERVED');
  assert.equal(sched.features.callbackResolved, 1, 'scheduler callback is resolved');
  assert.equal(sched.features.originRead, 0);
  assert.equal(sched.features.dataRead, 0);
  assert.equal(sched.features.sinkPresent, 0);
});

test('v13 manifest: 1477 fixtures at 13.0.0 (1463 + 14 pinning fixtures) — updated by v14 to 1489 at 14.0.0, by v18 to 1499 at 18.0.0', () => {
  const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', 'manifest.json'), 'utf8'));
  assert.equal(man.version, '18.0.0');
  assert.equal(man.fixtures.length, 1499, `manifest total must be 1499, got ${man.fixtures.length}`);
  const ids = man.fixtures.map((fx) => fx.file || fx.project);
  assert.equal(new Set(ids).size, 1499, 'fixture ids must be unique');
  for (let i = 377; i <= 390; i++) {
    const fx = man.fixtures.find((x) => (x.file || '').startsWith(`${i}-`));
    assert.ok(fx, `fixture ${i} in manifest`);
    assert.ok(['EXACT_ORIGIN_VALIDATION', 'ALLOWLIST_VALIDATION'].includes(fx.originStates[0]), `${fx.file} state`);
    assert.equal(fx.listeners, 1);
    assert.equal(fx.senders, 0);
  }
  const genEntries = man.fixtures.filter((fx) => (fx.file || '').startsWith('generated/'));
  assert.equal(genEntries.length, 1088, 'generated corpus unchanged by v13');
  assert.equal(man.fixtures.filter((fx) => (fx.file || '').startsWith('389-') || (fx.file || '').startsWith('390-')).length, 2);
});

test('v13 lexical ranker: validation-construct flags lift raw NB 0.549 -> 0.963 (measured, not assumed)', () => {
  const { RAW_FEATURE_NAMES, rawFeaturesForSource } = require('../src/rank/rawFeatures');
  for (const f of ['hasIncludes', 'hasStartsWith', 'hasIndexOf', 'hasEndsWith', 'hasSomeCall', 'hasFindCall', 'hasTestCall', 'hasMatchCall', 'hasNewURL', 'hasHostnameProp', 'hasProtocolProp', 'hasLocationOrigin', 'hasHelperCall', 'hasNotEqual']) {
    assert.ok(RAW_FEATURE_NAMES.includes(f), `raw feature ${f} exists`);
  }
  // The flags are source-text only: they name the construct, never the
  // analyser's verdict. Spot-check the firing pattern on hand-written
  // fixtures whose kinds are known.
  const flags = (file) => rawFeaturesForSource(fs.readFileSync(FX(file), 'utf8'));
  assert.equal(flags('03-allowlist.js').hasIncludes, 1);
  assert.equal(flags('08-partial-startswith.js').hasStartsWith, 1);
  assert.equal(flags('58-allowlist-indexof.js').hasIndexOf, 1);
  assert.equal(flags('04-regex-anchored.js').hasTestCall, 1);
  assert.equal(flags('06-hostname-only.js').hasNewURL, 1);
  assert.equal(flags('06-hostname-only.js').hasHostnameProp, 1);
  assert.equal(flags('376-url-component-protocol.js').hasProtocolProp, 1);
  assert.equal(flags('07-indirect-helper.js').hasHelperCall, 1);
  assert.equal(flags('01-exact-origin.js').hasNotEqual, 1);
  // And the negative side: a no-origin fixture carries no construct flags.
  const no = flags('02-no-origin.js');
  assert.equal(no.hasIncludes, 0);
  assert.equal(no.hasTestCall, 0);
  assert.equal(no.hasNewURL, 0);
  // The measured result lives in the committed report.json: raw NB seeded
  // mean 0.549 (v12) -> 0.963 (v13), legacy held-out 0.558 -> 0.955.
  // Generator variety alone would NOT have done this — the raw features
  // are presence flags, insensitive to identifier spelling; only naming
  // the construct adds signal. MLP-raw follows (0.462 -> 0.831) but
  // still trails the raw NB, so it stays unadopted.
  const report = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'rank', 'report.json'), 'utf8'));
  assert.ok(report.rawNbLexical.seededMean > 0.9, `raw NB seeded mean ${report.rawNbLexical.seededMean}`);
  assert.ok(report.leakageCheck.ok, 'no new feature perfectly separates a class (leakage check still ok)');
});

test('v13 cross-check record: committed JSON matches the re-run counts', () => {
  const rec = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'cross-check-v13.json'), 'utf8'));
  assert.equal(rec.version, '13.0.0');
  assert.equal(rec.corpus.fixtures, 1477);
  // Semgrep 1.188.0 on the 1477 corpus.
  assert.equal(rec.semgrep.version, '1.188.0');
  assert.equal(rec.semgrep.findings, 426);
  assert.equal(rec.semgrep.wildcard.findings, 327);
  assert.equal(rec.semgrep.wildcard.agreeFixtures, 317);
  assert.equal(rec.semgrep.innerHTML.findings, 99);
  assert.equal(rec.semgrep.innerHTML.agreeGenuinelyUnguarded, 15);
  assert.equal(rec.semgrep.innerHTML.missedUnguarded, 41);
  // CodeQL 2.27.6 on the same corpus.
  assert.equal(rec.codeql.version, '2.27.6');
  assert.equal(rec.codeql.findings, 775);
  assert.equal(rec.codeql.missingOriginCheck, 773);
  assert.equal(rec.codeql.postMessageStar, 2);
  assert.equal(rec.codeql.agreeNoOrigin, 112);
  assert.equal(rec.codeql.toolMissValidated, 586);
  assert.equal(rec.codeql.missedUnguarded, 6);
  // Known history re-measured, not assumed.
  assert.equal(rec.codeql.knownHistory.fixture74FalsePositivePersists, true);
  assert.equal(rec.codeql.knownHistory.setMapSwitchStillMissed, true);
  assert.equal(rec.codeql.knownHistory.unknownAbstained, true);
  // DOM Invader et al were NOT run headlessly here — documented comparison.
  assert.equal(rec.extensions.runHeadlessly, false);
  assert.equal(rec.extensions.comparison, 'documented');
});
