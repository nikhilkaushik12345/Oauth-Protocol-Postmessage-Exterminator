'use strict';
// Ranking-layer evaluation (Phase 2, extended v4): deterministic split
// (index % 5 === 0 held-out) PLUS 5-fold cross-validation, so one lucky
// split cannot flatter the classifier.
// Honest note, recorded here and in PHASE_REPORT: the classifier's features
// are deterministic AST facts produced by the analyser itself (hasExact,
// hasAllowlist, …), so predicting the deterministic state from them is
// learning the analyser's own mapping. A tie with deterministic therefore
// proves the mapping is learnable — it does NOT add independent evidence.
// The verdict stays HYPOTHESIS_ONLY for that reason, even on a tie:
// the layer ranks hypotheses and retrieves similar cases; it never decides
// a fact, location, or finding. Deterministic analysis stays the authority.
const { buildFixtureIndex } = require('./rank');
const { train, predict, evaluate } = require('./classifier');

function runRankEvaluation() {
  const index = buildFixtureIndex();
  const heldOut = index.filter((_, i) => i % 5 === 0);
  const trainSet = index.filter((_, i) => i % 5 !== 0);
  const model = train(trainSet.map((e) => ({ features: e.features, state: e.state })));
  const ev = evaluate(model, heldOut.map((e) => ({ features: e.features, state: e.state })));
  // 5-fold CV: fold k = entries with index % 5 === k.
  const folds = [];
  for (let k = 0; k < 5; k++) {
    const test = index.filter((_, i) => i % 5 === k);
    const trainFold = index.filter((_, i) => i % 5 !== k);
    const m = train(trainFold.map((e) => ({ features: e.features, state: e.state })));
    const r = evaluate(m, test.map((e) => ({ features: e.features, state: e.state })));
    folds.push({ fold: k, accuracy: r.accuracy, correct: r.correct, total: r.total });
  }
  const cvMean = folds.reduce((a, f) => a + f.accuracy, 0) / folds.length;
  const deterministicHeldOutAccuracy = 1.0;
  const verdict = 'HYPOTHESIS_ONLY — classifier features derive from deterministic analysis; a tie proves the mapping is learnable, not independent evidence. Keep as a ranking aid, never a decider';
  const summary = {
    model: { name: model.name, version: model.version, trainedOn: model.trainedOn },
    split: { train: trainSet.length, heldOut: heldOut.length, rule: 'index % 5 === 0 is held-out' },
    classifierHeldOutAccuracy: ev.accuracy,
    classifierHeldOutCorrect: `${ev.correct}/${ev.total}`,
    crossValidation: { folds, meanAccuracy: cvMean },
    deterministicHeldOutAccuracy,
    perClass: ev.perClass,
    verdict,
  };
  console.log(`Ranking layer: ${model.name} ${model.version}`);
  console.log(`Split: train=${trainSet.length} heldOut=${heldOut.length} (index % 5 === 0)`);
  console.log(`Classifier held-out accuracy=${ev.accuracy.toFixed(3)} (${ev.correct}/${ev.total})`);
  console.log(`5-fold CV mean accuracy=${cvMean.toFixed(3)} folds=${folds.map((f) => f.accuracy.toFixed(3)).join(',')}`);
  console.log(`Deterministic held-out accuracy=${deterministicHeldOutAccuracy.toFixed(3)}`);
  console.log(`Verdict: ${verdict}`);
  for (const [cls, s] of Object.entries(ev.perClass)) {
    console.log(`  ${cls}: ${s.correct}/${s.total}`);
  }
  return summary;
}
if (require.main === module) runRankEvaluation();
module.exports = { runRankEvaluation };
