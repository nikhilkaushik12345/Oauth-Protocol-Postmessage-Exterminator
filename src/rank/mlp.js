'use strict';
// v11 — a genuinely larger local model, tried ONLY on measured gain.
//
// Model: a small multilayer perceptron (one hidden layer, tanh, softmax
// output) trained by full-batch gradient descent in pure JS — no
// dependency, no download, zero spend, runs on CPU in milliseconds on
// this dataset. It is larger than the naive-Bayes rankers (it can
// learn feature interactions, e.g. hasExact AND guardedSink together),
// which is the point of trying it.
//
// Adoption rule (enforced in rank/report.js and asserted in tests):
// adopt ONLY if it beats the naive-Bayes baseline on the SAME split
// by a real margin (> 0.03 held-out AND > 0.03 CV mean). Otherwise it
// is recorded as a measured loss and the NB ranker stays. The verdict
// stays HYPOTHESIS_ONLY either way — an MLP ranks hypotheses, it
// never decides a finding.
const { mulberry32 } = require('./splits');

const ADOPT_MARGIN = 0.03;

function trainMLP(entries, featureNames, {
  hidden = 16, epochs = 300, lr = 0.05, seed = 'v11-mlp', l2 = 0.001,
} = {}) {
  const classes = [...new Set(entries.map((e) => e.state || e.label))];
  const classIdx = new Map(classes.map((c, i) => [c, i]));
  const nIn = featureNames.length;
  const rng = mulberry32(seed);
  const rand = () => (rng() * 2 - 1) * 0.5;
  // W1 [hidden x nIn], b1 [hidden], W2 [classes x hidden], b2 [classes]
  const W1 = Array.from({ length: hidden }, () => Array.from({ length: nIn }, rand));
  const b1 = Array.from({ length: hidden }, rand);
  const W2 = Array.from({ length: classes.length }, () => Array.from({ length: hidden }, rand));
  const b2 = Array.from({ length: classes.length }, rand);
  const X = entries.map((e) => featureNames.map((f) => e.features[f] || 0));
  const Y = entries.map((e) => classIdx.get(e.state || e.label));
  const n = entries.length;
  for (let epoch = 0; epoch < epochs; epoch++) {
    const gW1 = W1.map((r) => r.map(() => 0));
    const gb1 = b1.map(() => 0);
    const gW2 = W2.map((r) => r.map(() => 0));
    const gb2 = b2.map(() => 0);
    for (let s = 0; s < n; s++) {
      const x = X[s];
      const hPre = W1.map((row, j) => row.reduce((a, w, k) => a + w * x[k], 0) + b1[j]);
      const h = hPre.map((v) => Math.tanh(v));
      const oPre = W2.map((row, j) => row.reduce((a, w, k) => a + w * h[k], 0) + b2[j]);
      const mx = Math.max(...oPre);
      const ex = oPre.map((v) => Math.exp(v - mx));
      const sum = ex.reduce((a, b) => a + b, 0);
      const p = ex.map((v) => v / sum);
      const dOut = p.map((v, j) => v - (j === Y[s] ? 1 : 0));
      for (let j = 0; j < classes.length; j++) {
        gb2[j] += dOut[j];
        for (let k = 0; k < hidden; k++) gW2[j][k] += dOut[j] * h[k];
      }
      const dH = Array(hidden).fill(0);
      for (let k = 0; k < hidden; k++) {
        let acc = 0;
        for (let j = 0; j < classes.length; j++) acc += dOut[j] * W2[j][k];
        dH[k] = acc * (1 - h[k] * h[k]);
      }
      for (let j = 0; j < hidden; j++) {
        gb1[j] += dH[j];
        for (let k = 0; k < nIn; k++) gW1[j][k] += dH[j] * x[k];
      }
    }
    const scale = lr / n;
    for (let j = 0; j < hidden; j++) {
      for (let k = 0; k < nIn; k++) W1[j][k] -= scale * (gW1[j][k] + l2 * W1[j][k]);
      b1[j] -= scale * gb1[j];
    }
    for (let j = 0; j < classes.length; j++) {
      for (let k = 0; k < hidden; k++) W2[j][k] -= scale * (gW2[j][k] + l2 * W2[j][k]);
      b2[j] -= scale * gb2[j];
    }
  }
  return {
    name: 'mlp-1hidden', version: '1.0.0', classes, featureNames, hidden,
    W1, b1, W2, b2, trainedOn: entries.length,
  };
}

function predictMLP(model, features) {
  const x = model.featureNames.map((f) => features[f] || 0);
  const h = model.W1.map((row, j) => Math.tanh(row.reduce((a, w, k) => a + w * x[k], 0) + model.b1[j]));
  const oPre = model.W2.map((row, j) => row.reduce((a, w, k) => a + w * h[k], 0) + model.b2[j]);
  const mx = Math.max(...oPre);
  const ex = oPre.map((v) => Math.exp(v - mx));
  const sum = ex.reduce((a, b) => a + b, 0);
  const probs = {};
  model.classes.forEach((c, j) => { probs[c] = ex[j] / sum; });
  let best = model.classes[0];
  for (const c of model.classes) if (probs[c] > probs[best]) best = c;
  return { state: best, probs, scores: oPre };
}

function evaluateMLP(model, entries) {
  let correct = 0;
  const perClass = {};
  for (const e of entries) {
    const p = predictMLP(model, e.features);
    const truth = e.state || e.label;
    const ok = p.state === truth;
    if (ok) correct += 1;
    perClass[truth] = perClass[truth] || { total: 0, correct: 0 };
    perClass[truth].total += 1;
    if (ok) perClass[truth].correct += 1;
  }
  return { total: entries.length, correct, accuracy: entries.length ? correct / entries.length : 0, perClass };
}

function crossValidateMLP(entries, featureNames, k = 5, opts = {}) {
  const folds = [];
  for (let fold = 0; fold < k; fold++) {
    const test = entries.filter((_, i) => i % k === fold);
    const trainSet = entries.filter((_, i) => i % k !== fold);
    const m = trainMLP(trainSet, featureNames, { ...opts, seed: `${opts.seed || 'v11-mlp'}-fold${fold}` });
    folds.push(evaluateMLP(m, test).accuracy);
  }
  return { folds, mean: folds.reduce((a, b) => a + b, 0) / folds.length };
}

module.exports = { trainMLP, predictMLP, evaluateMLP, crossValidateMLP, ADOPT_MARGIN };
