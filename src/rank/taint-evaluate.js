'use strict';
// v6 — taint ranker evaluation (HYPOTHESIS_ONLY).
// Trains the naive-Bayes taint ranker on the hand-labelled dataset,
// reports 5-fold CV + held-out accuracy, and prints the REVIEW QUEUE:
// ambiguous paths (PARTIALLY_RESOLVED / UNKNOWN links) ranked by
// predicted leak probability for human review. The queue is a reading
// order, not a verdict — the deterministic analyser decides every leak.
//
// Usage: node src/rank/taint-evaluate.js [--json]
const { buildDataset } = require('./taint-dataset');
const { train, predict, evaluate, crossValidate, scoreLeak } = require('./taint-rank');

function runTaintEvaluation({ json = false } = {}) {
  const entries = buildDataset();
  const cv = crossValidate(entries, 5);
  // Held-out: every 4th entry (deterministic split), trained on the rest.
  const heldOut = entries.filter((_, i) => i % 4 === 3);
  const trainSet = entries.filter((_, i) => i % 4 !== 3);
  const model = train(trainSet);
  const held = evaluate(model, heldOut);
  const fullModel = train(entries);
  // Review queue: ambiguous entries, ranked by P(leak).
  const queue = entries
    .filter((e) => e.ambiguous)
    .map((e) => ({ file: e.file, label: e.label, pLeak: scoreLeak(fullModel, e.features).probs.leak || 0 }))
    .sort((a, b) => b.pLeak - a.pLeak);
  // Also rank ALL entries by P(leak) so a human can sanity-check the order.
  const rankedAll = entries
    .map((e) => ({ file: e.file, label: e.label, pLeak: scoreLeak(fullModel, e.features).probs.leak || 0, predicted: predict(fullModel, e.features) }))
    .sort((a, b) => b.pLeak - a.pLeak);
  const result = {
    model: fullModel.name, version: fullModel.version,
    entries: entries.length,
    cvMean: cv.mean,
    cvFolds: cv.folds.map((f) => ({ total: f.total, correct: f.correct, accuracy: f.accuracy })),
    heldOut: { total: held.total, correct: held.correct, accuracy: held.accuracy, perClass: held.perClass },
    reviewQueue: queue,
    rankedAll,
    note: 'HYPOTHESIS_ONLY — ranks ambiguous paths for human review; never decides a leak, never invents a taint path.',
  };
  if (json) console.log(JSON.stringify(result, null, 2));
  else {
    console.log(`Taint ranker ${result.model} ${result.version}: ${entries.length} labelled entries`);
    console.log(`  5-fold CV mean accuracy: ${cv.mean.toFixed(3)}`);
    console.log(`  held-out accuracy: ${held.accuracy.toFixed(3)} (${held.correct}/${held.total})`);
    console.log('  review queue (ambiguous paths, by P(leak)):');
    for (const q of queue) console.log(`    ${q.file} label=${q.label} P(leak)=${q.pLeak.toFixed(3)}`);
    console.log('  all entries by P(leak):');
    for (const q of rankedAll) console.log(`    ${q.file} label=${q.label} predicted=${q.predicted} P(leak)=${q.pLeak.toFixed(3)}`);
  }
  return result;
}

if (require.main === module) runTaintEvaluation({ json: process.argv.includes('--json') });
module.exports = { runTaintEvaluation };
