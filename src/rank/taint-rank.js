'use strict';
// v6 — taint-path ranker (HYPOTHESIS_ONLY, never a decider).
// Naive-Bayes-style scorer over taint-path features, trained ONLY on the
// hand-labelled taint fixtures + demo flows. Same math as the origin
// classifier (src/rank/classifier.js), parameterised by taint features.
// It RANKS ambiguous paths for human review; it never decides a leak,
// never invents a taint path, and never overrides the deterministic
// analyser. Model: taint-nb-1.0.0.
const { TAINT_FEATURE_NAMES, toVector } = require('./taint-features');

const MODEL = { name: 'taint-nb', version: '1.0.0', trainedOn: 'fixtures/taint/manifest.json + demo taint flows (hand-labelled only)', features: TAINT_FEATURE_NAMES };

function train(entries) {
  const classes = [...new Set(entries.map((e) => e.label))];
  const counts = {};
  for (const c of classes) counts[c] = { n: 0, feat: Object.fromEntries(TAINT_FEATURE_NAMES.map((f) => [f, 0])) };
  for (const e of entries) {
    const c = counts[e.label];
    c.n += 1;
    for (const f of TAINT_FEATURE_NAMES) if (e.features[f]) c.feat[f] += 1;
  }
  return { ...MODEL, classes, counts, total: entries.length };
}

function scoreLeak(model, features) {
  const v = toVector(features);
  const scores = {};
  for (const c of model.classes) {
    const cc = model.counts[c];
    let score = Math.log((cc.n + 1) / (model.total + model.classes.length));
    TAINT_FEATURE_NAMES.forEach((f, i) => {
      if (v[i]) score += Math.log((cc.feat[f] + 1) / (cc.n + 2));
      else score += Math.log(1 - (cc.feat[f] + 1) / (cc.n + 2) + 1e-9);
    });
    scores[c] = score;
  }
  // Normalised leak probability (two-class softmax over log-scores).
  const labels = Object.keys(scores);
  const max = Math.max(...labels.map((l) => scores[l]));
  const exps = {};
  let sum = 0;
  for (const l of labels) { exps[l] = Math.exp(scores[l] - max); sum += exps[l]; }
  const probs = {};
  for (const l of labels) probs[l] = exps[l] / sum;
  return { scores, probs, predicted: labels.reduce((a, b) => (scores[a] >= scores[b] ? a : b)) };
}

function predict(model, features) {
  return scoreLeak(model, features).predicted;
}

function evaluate(model, entries) {
  let correct = 0;
  const perClass = {};
  for (const e of entries) {
    const p = predict(model, e.features);
    const ok = p === e.label;
    if (ok) correct += 1;
    perClass[e.label] = perClass[e.label] || { total: 0, correct: 0 };
    perClass[e.label].total += 1;
    if (ok) perClass[e.label].correct += 1;
  }
  return { total: entries.length, correct, accuracy: entries.length ? correct / entries.length : 0, perClass };
}

// Deterministic k-fold cross-validation (round-robin folds by index).
function crossValidate(entries, k = 5) {
  const folds = Array.from({ length: k }, () => []);
  entries.forEach((e, i) => folds[i % k].push(e));
  const results = [];
  for (let i = 0; i < k; i++) {
    const held = folds[i];
    const trainSet = folds.filter((_, j) => j !== i).flat();
    if (!held.length || !trainSet.length) continue;
    const model = train(trainSet);
    results.push(evaluate(model, held));
  }
  const mean = results.length ? results.reduce((a, r) => a + r.accuracy, 0) / results.length : 0;
  return { folds: results, mean };
}

module.exports = { MODEL, train, predict, scoreLeak, evaluate, crossValidate };
