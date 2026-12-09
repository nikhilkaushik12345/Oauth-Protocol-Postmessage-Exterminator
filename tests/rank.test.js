'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildFixtureIndex, rankSimilar } = require('../src/rank/rank');
const { train, predict, evaluate } = require('../src/rank/classifier');
const { runRankEvaluation } = require('../src/rank/evaluate');
const { FEATURE_NAMES } = require('../src/rank/features');

test('similarity retrieval: an exact-origin listener retrieves EXACT fixtures first', () => {
  const index = buildFixtureIndex();
  assert.ok(index.length >= 30, `fixture index has ${index.length} listeners`);
  const exact = index.find((e) => e.state === 'EXACT_ORIGIN_VALIDATION');
  const top = rankSimilar({ features: exact.features, index, k: 3 });
  assert.ok(top[0].similarity > 0.999, `self-similarity ${top[0].similarity}`);
  assert.equal(top[0].state, 'EXACT_ORIGIN_VALIDATION');
});

test('feature vectors have the documented length', () => {
  const index = buildFixtureIndex();
  const { toVector } = require('../src/rank/features');
  assert.equal(toVector(index[0].features).length, FEATURE_NAMES.length);
});

test('classifier trains on fixtures and predicts the exact class for an exact listener', () => {
  const index = buildFixtureIndex();
  const model = train(index.map((e) => ({ features: e.features, state: e.state })));
  const exact = index.find((e) => e.state === 'EXACT_ORIGIN_VALIDATION');
  const p = predict(model, exact.features);
  assert.equal(p.state, 'EXACT_ORIGIN_VALIDATION');
});

test('held-out evaluation is honest: classifier never decides, even on a tie', () => {
  const s = runRankEvaluation();
  assert.ok(s.classifierHeldOutAccuracy >= 0.5, `classifier accuracy ${s.classifierHeldOutAccuracy}`);
  // v4: with 120 fixtures the classifier ties deterministic at 1.000 on the
  // single split. That is not a promotion — its features ARE the deterministic
  // analysis, so a tie proves the mapping is learnable, not independent
  // evidence. The verdict must stay HYPOTHESIS_ONLY.
  assert.ok(s.classifierHeldOutAccuracy <= s.deterministicHeldOutAccuracy, 'classifier never beats deterministic');
  assert.equal(s.verdict.startsWith('HYPOTHESIS_ONLY'), true);
  // 5-fold CV must be reported, so one lucky split cannot flatter it.
  assert.ok(s.crossValidation && s.crossValidation.folds.length === 5, '5-fold CV present');
  assert.ok(s.crossValidation.meanAccuracy >= 0.5, `CV mean ${s.crossValidation.meanAccuracy}`);
});

test('v4 features: Set.has, switch-case, framework and dynamic-import features exist', () => {
  const { FEATURE_NAMES } = require('../src/rank/features');
  for (const f of ['hasSetHas', 'hasSwitch', 'frameworkWrapper', 'dynamicImport', 'deepDataflow', 'objectFlow']) {
    assert.ok(FEATURE_NAMES.includes(f), `feature ${f} present`);
  }
  // v12: expectation updated because the feature set grew (same
  // disclosed pattern as v8–v11): +2 v12 features
  // (busInheritedValidation, callbackResolved) — no behaviour weakened.
  assert.equal(FEATURE_NAMES.length, 31, `feature count is 31, got ${FEATURE_NAMES.length}`); // v18: + hasDeadExact
});
