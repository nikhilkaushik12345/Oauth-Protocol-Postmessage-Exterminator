'use strict';
// v5 — evaluation of a NON-CIRCULAR classifier: naive-Bayes over the raw
// lexical features in rawFeatures.js only. Label = first origin state of
// the fixture (single-file fixtures only; project fixtures are skipped and
// counted, so the denominator is honest). Split: index % 5 === 0 held-out,
// plus 5-fold CV. Verdict is always HYPOTHESIS_ONLY — this layer ranks,
// never decides. Deterministic accuracy is 1.000 by construction on the
// labelled set; the question this file answers is whether an independent
// lexical signal carries any of that signal at all.
const fs = require('fs');
const path = require('path');
const { RAW_FEATURE_NAMES, rawFeaturesForSource, rawToVector } = require('./rawFeatures');

function train(entries) {
  const classes = [...new Set(entries.map((e) => e.state))];
  const counts = {};
  for (const c of classes) counts[c] = { n: 0, feat: Object.fromEntries(RAW_FEATURE_NAMES.map((f) => [f, 0])) };
  for (const e of entries) {
    const c = counts[e.state];
    c.n += 1;
    for (const f of RAW_FEATURE_NAMES) if (e.features[f]) c.feat[f] += 1;
  }
  return { name: 'raw-lexical-nb', version: '1.0.0', classes, counts, total: entries.length };
}

function predict(model, features) {
  const v = rawToVector(features);
  let best = null;
  for (const c of model.classes) {
    const cc = model.counts[c];
    let score = Math.log((cc.n + 1) / (model.total + model.classes.length));
    RAW_FEATURE_NAMES.forEach((f, i) => {
      if (v[i]) score += Math.log((cc.feat[f] + 1) / (cc.n + 2));
      else score += Math.log(1 - (cc.feat[f] + 1) / (cc.n + 2) + 1e-9);
    });
    if (!best || score > best.score) best = { state: c, score };
  }
  return best;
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
  return { total: entries.length, correct, accuracy: entries.length ? correct / entries.length : 0, perClass };
}

function buildRawIndex() {
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'fixtures', 'manifest.json'), 'utf8'));
  const entries = [];
  let skippedProjects = 0;
  for (const fx of manifest.fixtures) {
    if (fx.project) { skippedProjects += 1; continue; }
    // Sender-only fixtures have no listener and no origin state to label;
    // including them would label them 'undefined' and flatter the score.
    if (!fx.listeners || !fx.originStates || !fx.originStates.length) continue;
    const content = fs.readFileSync(path.join(__dirname, '..', '..', 'fixtures', fx.file), 'utf8');
    entries.push({ fixture: fx.file, state: fx.originStates[0], features: rawFeaturesForSource(content) });
  }
  return { entries, skippedProjects };
}

function runRawEvaluation() {
  const { entries, skippedProjects } = buildRawIndex();
  const heldOut = entries.filter((_, i) => i % 5 === 0);
  const trainSet = entries.filter((_, i) => i % 5 !== 0);
  const model = train(trainSet);
  const ev = evaluate(model, heldOut);
  const folds = [];
  for (let k = 0; k < 5; k++) {
    const test = entries.filter((_, i) => i % 5 === k);
    const trainFold = entries.filter((_, i) => i % 5 !== k);
    const m = train(trainFold);
    folds.push(evaluate(m, test).accuracy);
  }
  const cvMean = folds.reduce((a, b) => a + b, 0) / folds.length;
  const summary = {
    model: { name: model.name, version: model.version, features: 'raw lexical only (no deterministic analyser output)' },
    entries: entries.length, skippedProjects,
    split: { train: trainSet.length, heldOut: heldOut.length, rule: 'index % 5 === 0 is held-out' },
    classifierHeldOutAccuracy: ev.accuracy, classifierHeldOutCorrect: `${ev.correct}/${ev.total}`,
    crossValidation: { folds, meanAccuracy: cvMean },
    deterministicHeldOutAccuracy: 1.0,
    perClass: ev.perClass,
    verdict: 'HYPOTHESIS_ONLY — raw lexical features are independent of the deterministic analyser, but they track surface text, not validation semantics; use only for ranking/retrieval, never to decide a finding',
  };
  console.log(`Raw lexical ranking: ${model.name} ${model.version}`);
  console.log(`Entries: ${entries.length} (skipped ${skippedProjects} project fixtures)`);
  console.log(`Split: train=${trainSet.length} heldOut=${heldOut.length}`);
  console.log(`Classifier held-out accuracy=${ev.accuracy.toFixed(3)} (${ev.correct}/${ev.total})`);
  console.log(`5-fold CV mean accuracy=${cvMean.toFixed(3)} folds=${folds.map((f) => f.toFixed(3)).join(',')}`);
  console.log(`Deterministic held-out accuracy=1.000`);
  console.log(`Verdict: ${summary.verdict}`);
  for (const [cls, s] of Object.entries(ev.perClass)) console.log(`  ${cls}: ${s.correct}/${s.total}`);
  return summary;
}

if (require.main === module) runRawEvaluation();
module.exports = { runRawEvaluation, buildRawIndex, train, predict, evaluate };
