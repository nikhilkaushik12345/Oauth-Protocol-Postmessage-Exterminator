'use strict';
// Small scorer trained ONLY on our labelled fixtures (Phase 2).
// Model: per-class feature counts with Laplace smoothing (naive-Bayes-style
// log-scores). It ranks ambiguous origin-validation cases; it never
// overrides the deterministic analyser. Training data = fixtures only.
// Model name/version: fixture-nb-1.1.0 (v4: 6 new features — Set.has, switch-case, framework wrapper, dynamic import, deep/object dataflow).
const { FEATURE_NAMES, toVector } = require('./features');

const MODEL = { name: 'fixture-nb', version: '1.1.0', trainedOn: 'fixtures/manifest.json (labelled synthetic fixtures only)', features: FEATURE_NAMES };

function train(entries) {
  // entries: [{ features, state }]
  const classes = [...new Set(entries.map((e) => e.state))];
  const counts = {}; // class -> { feature -> count, total, n }
  for (const c of classes) counts[c] = { n: 0, feat: Object.fromEntries(FEATURE_NAMES.map((f) => [f, 0])) };
  for (const e of entries) {
    const c = counts[e.state];
    c.n += 1;
    for (const f of FEATURE_NAMES) if (e.features[f]) c.feat[f] += 1;
  }
  return { ...MODEL, classes, counts, total: entries.length };
}

function predict(model, features) {
  const v = toVector(features);
  const scores = {};
  for (const c of model.classes) {
    const cc = model.counts[c];
    const prior = Math.log((cc.n + 1) / (model.total + model.classes.length));
    let score = prior;
    FEATURE_NAMES.forEach((f, i) => {
      if (v[i]) score += Math.log((cc.feat[f] + 1) / (cc.n + 2));
      else score += Math.log(1 - (cc.feat[f] + 1) / (cc.n + 2) + 1e-9);
    });
    scores[c] = score;
  }
  // v11: normalised probabilities (softmax over log-scores) for
  // calibration — a 0.9 must mean 0.9. Probabilities are a reporting
  // aid only; the argmax is the same prediction as before.
  const max = Math.max(...Object.values(scores));
  let sum = 0;
  const probs = {};
  for (const c of Object.keys(scores)) { probs[c] = Math.exp(scores[c] - max); sum += probs[c]; }
  for (const c of Object.keys(probs)) probs[c] /= sum;
  let best = null;
  for (const c of model.classes) {
    if (!best || scores[c] > best.score) best = { state: c, score: scores[c] };
  }
  return { ...best, scores, probs };
}

function evaluate(model, entries) {
  let correct = 0;
  const perClass = {};
  for (const e of entries) {
    const p = predict(model, e.features);
    const ok = p.state === e.state;
    if (ok) correct += 1;
    perClass[e.state] = perClass[e.state] || { total: 0, correct: 0 };
    perClass[e.state].total += 1;
    if (ok) perClass[e.state].correct += 1;
  }
  return {
    total: entries.length, correct,
    accuracy: entries.length ? correct / entries.length : 0,
    perClass,
  };
}

module.exports = { MODEL, train, predict, evaluate };
