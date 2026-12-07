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

test('held-out evaluation is honest: classifier does not beat deterministic', () => {
  const s = runRankEvaluation();
  assert.ok(s.classifierHeldOutAccuracy >= 0.5, `classifier accuracy ${s.classifierHeldOutAccuracy}`);
  assert.ok(s.classifierHeldOutAccuracy < s.deterministicHeldOutAccuracy, 'classifier below deterministic — HYPOTHESIS_ONLY');
  assert.equal(s.verdict.startsWith('HYPOTHESIS_ONLY'), true);
});
