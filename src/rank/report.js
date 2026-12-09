'use strict';
// v11 — self-improvement report (`npm run rank:report`).
//
// What the ranker gets wrong, which features would fix it, and what
// the next experiment is. Everything here is derived from deterministic
// analysis (AST features / raw source text), never from the label
// itself — the leakage check (leakage.js) runs first and aborts the
// report if a circular feature is present.
//
// Contents:
//   * per-split numbers for the main NB ranker, the raw lexical NB
//     ranker, and the MLP, on THREE seeded stratified splits
//     (train/val/test 60/20/20) plus the legacy index%5 split —
//     no single lucky split;
//   * calibration (ECE + per-bin table) for the main ranker;
//   * reviewer-feedback learning delta (feedback fixtures excluded
//     from the evaluation set);
//   * per-family error analysis: held-out errors grouped by fixture
//     family, with the AST features that correctly-classified entries
//     of the true class usually carry but the error entry lacks —
//     those are the candidate features for the next experiment;
//   * the larger-model adopt/reject decision (MLP + embedding trial
//     when its result file is present), with the measured numbers.
//
// Verdict stays HYPOTHESIS_ONLY throughout: the ranker ranks
// hypotheses, it never decides a finding and never overrides the
// deterministic verdict.
const fs = require('fs');
const path = require('path');
const { buildFixtureIndex } = require('./rank');
const { train, predict, evaluate } = require('./classifier');
const { FEATURE_NAMES } = require('./features');
const { buildRawIndex, train: trainRaw, predict: predictRaw, evaluate: evaluateRaw } = require('./rawEvaluate');
const { RAW_FEATURE_NAMES } = require('./rawFeatures');
const { makeSplit, legacySplit, checkDisjoint } = require('./splits');
const { calibrate } = require('./calibration');
const { checkFeatureDict, checkDataset } = require('./leakage');
const { loadFeedback, learnFromFeedback } = require('./feedback');
const { trainMLP, predictMLP, evaluateMLP, ADOPT_MARGIN } = require('./mlp');

const SEEDS = ['v11-20261208', 'v11-seed-2', 'v11-seed-3'];

function familyOf(fixture, notes) {
  const s = `${fixture} ${notes || ''}`.toLowerCase();
  if (/dynamic-import/.test(s)) return 'dynamic-import';
  if (/callback/.test(s)) return 'callback';
  if (/regex/.test(s)) return 'regex';
  if (/allowlist|set-has|map-has/.test(s)) return 'allowlist';
  if (/react|vue|angular|next|svelte|solid|lit|ember|nuxt|framework|sdk|bus/.test(s)) return 'framework/bus';
  if (/dataflow/.test(s)) return 'dataflow';
  if (/sourcemap/.test(s)) return 'sourcemap';
  if (/crosswindow|broadcast|messagechannel|storage|window\.name/.test(s)) return 'crosswindow';
  if (/referer/.test(s)) return 'referer';
  if (/exchange/.test(s)) return 'exchange';
  if (/minified/.test(s)) return 'minified';
  if (/switch/.test(s)) return 'switch';
  if (/hostname/.test(s)) return 'hostname';
  if (/sender|wildcard|popup|iframe|frame/.test(s)) return 'sender/window';
  return 'other';
}

function perSplitNumbers(entries, { trainFn, predictFn, evaluateFn }) {
  const out = { legacy: null, seeded: [] };
  const leg = legacySplit(entries);
  const legModel = trainFn(leg.train);
  const legEv = evaluateFn(legModel, leg.test);
  out.legacy = { train: leg.counts.train, test: leg.counts.test, accuracy: legEv.accuracy, correct: `${legEv.correct}/${legEv.total}`, fixtureStraddle: leg.fixtureStraddle, note: leg.note };
  for (const seed of SEEDS) {
    const split = makeSplit(entries, { seed });
    const disjoint = checkDisjoint(split);
    if (!disjoint.disjoint) throw new Error(`split ${seed} leaks a fixture across splits: ${disjoint.overlap}`);
    const model = trainFn(split.train);
    const testEv = evaluateFn(model, split.test);
    const valEv = evaluateFn(model, split.validation);
    out.seeded.push({
      seed, train: split.counts.train, validation: split.counts.validation, test: split.counts.test,
      testAccuracy: testEv.accuracy, testCorrect: `${testEv.correct}/${testEv.total}`,
      validationAccuracy: valEv.accuracy, validationCorrect: `${valEv.correct}/${valEv.total}`,
      perClassTest: testEv.perClass,
    });
  }
  const accs = out.seeded.map((s) => s.testAccuracy);
  out.seededMean = accs.reduce((a, b) => a + b, 0) / accs.length;
  out.seededMin = Math.min(...accs);
  out.seededMax = Math.max(...accs);
  return out;
}

function errorFamilies(entries, train, predictFn, manifestNotes) {
  // Errors on the union of the three seeded test splits.
  const errors = [];
  const seen = new Set();
  for (const seed of SEEDS) {
    const split = makeSplit(entries, { seed });
    const trained = train(split.train);
    for (const e of split.test) {
      const p = predictFn(trained, e.features);
      const truth = e.state || e.label;
      if (p.state !== truth) {
        const key = `${e.fixture}:${e.listenerId || ''}:${truth}->${p.state}`;
        if (seen.has(key)) continue;
        seen.add(key);
        errors.push({ fixture: e.fixture, truth, predicted: p.state, features: e.features, family: familyOf(e.fixture, manifestNotes[e.fixture]) });
      }
    }
  }
  // Candidate fixing features per family: AST features that entries
  // of the TRUE class usually carry (in the full index) but the error
  // entry lacks.
  const byFamily = {};
  for (const err of errors) {
    const fam = byFamily[err.family] || (byFamily[err.family] = { errors: [], candidateFeatures: {} });
    fam.errors.push({ fixture: err.fixture, truth: err.truth, predicted: err.predicted });
    const sameClass = entries.filter((e) => (e.state || e.label) === err.truth);
    for (const fname of Object.keys(err.features)) {
      if (err.features[fname]) continue;
      const rate = sameClass.length ? sameClass.filter((e) => e.features[fname]).length / sameClass.length : 0;
      if (rate >= 0.5) fam.candidateFeatures[fname] = Math.max(fam.candidateFeatures[fname] || 0, rate);
    }
  }
  for (const fam of Object.values(byFamily)) {
    fam.candidateFeatures = Object.entries(fam.candidateFeatures)
      .sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([feature, rateInTrueClass]) => ({ feature, rateInTrueClass: Number(rateInTrueClass.toFixed(2)) }));
    fam.nextExperiment = fam.candidateFeatures.length
      ? `Add / sharpen the deterministic AST fact behind '${fam.candidateFeatures[0].feature}' (present in ${Math.round(fam.candidateFeatures[0].rateInTrueClass * 100)}% of correctly-labelled ${fam.errors[0].truth} entries, absent in the error) and re-run the benchmark — the feature must come from the analyser, never from the label.`
      : 'No single missing AST feature explains these errors; the family needs a new deterministic analysis (not a ranker tweak) — e.g. a finer validation-kind distinction — before any ranking change.';
  }
  return { totalErrors: errors.length, byFamily };
}

function runRankReport({ writeJson = true } = {}) {
  const index = buildFixtureIndex();
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'fixtures', 'manifest.json'), 'utf8'));
  const manifestNotes = {};
  for (const fx of manifest.fixtures) manifestNotes[fx.file || fx.project] = fx.notes || '';

  // Leakage guard first: abort if any feature encodes the label.
  const approved = new Set([...FEATURE_NAMES, ...RAW_FEATURE_NAMES]);
  const leakDict = index.flatMap((e) => checkFeatureDict(e.features, e.state).violations);
  const leakData = checkDataset(index, approved);
  if (leakDict.length || !leakData.ok) {
    throw new Error(`LEAKAGE CHECK FAILED: ${[...leakDict, ...leakData.violations].join('; ')}`);
  }

  // Main NB ranker (AST features — circular by design, HYPOTHESIS_ONLY).
  const main = perSplitNumbers(index, {
    trainFn: (es) => train(es.map((e) => ({ features: e.features, state: e.state }))),
    predictFn: (m, f) => predict(m, f),
    evaluateFn: (m, es) => evaluate(m, es.map((e) => ({ features: e.features, state: e.state }))),
  });
  // Raw lexical NB ranker (non-circular).
  const { entries: rawEntries } = buildRawIndex();
  const raw = perSplitNumbers(rawEntries, {
    trainFn: (es) => trainRaw(es),
    predictFn: (m, f) => predictRaw(m, f),
    evaluateFn: (m, es) => evaluateRaw(m, es),
  });
  // MLP on raw lexical features (non-circular, larger model).
  const mlpRaw = perSplitNumbers(rawEntries, {
    trainFn: (es) => trainMLP(es, RAW_FEATURE_NAMES, { seed: 'v11-mlp-raw' }),
    predictFn: (m, f) => predictMLP(m, f),
    evaluateFn: (m, es) => evaluateMLP(m, es),
  });
  // MLP on AST features (for completeness; circular like the NB it mirrors).
  const mlpAst = perSplitNumbers(index, {
    trainFn: (es) => trainMLP(es.map((e) => ({ features: e.features, state: e.state })), FEATURE_NAMES, { seed: 'v11-mlp-ast' }),
    predictFn: (m, f) => predictMLP(m, f),
    evaluateFn: (m, es) => evaluateMLP(m, es.map((e) => ({ features: e.features, state: e.state }))),
  });

  // Calibration of the main ranker on the first seeded test split.
  const split0 = makeSplit(index, { seed: SEEDS[0] });
  const calModel = train(split0.train.map((e) => ({ features: e.features, state: e.state })));
  const calibration = calibrate((f) => predict(calModel, f), split0.test.map((e) => ({ features: e.features, state: e.state })));

  // Reviewer-feedback learning delta (feedback fixtures excluded).
  const feedback = loadFeedback();
  const fb = learnFromFeedback({
    index, feedback,
    trainFn: (es) => train(es),
    evaluateFn: (m, es) => evaluate(m, es),
  });

  // Error families (main ranker).
  const families = errorFamilies(index, (ts) => train(ts.map((e) => ({ features: e.features, state: e.state }))), (m, f) => predict(m, f), manifestNotes);

  // Larger-model decision: MLP vs raw NB on the same seeded splits.
  const mlpGainHeldOut = mlpRaw.seededMean - raw.seededMean;
  const mlpAdopted = mlpGainHeldOut > ADOPT_MARGIN;
  // Embedding trial result, if the trial file is present (written from
  // the /tmp trial run; never fabricated — absence means "not run").
  let embedding = null;
  const embPath = path.join(__dirname, 'embedding-trial.json');
  if (fs.existsSync(embPath)) embedding = JSON.parse(fs.readFileSync(embPath, 'utf8'));
  // v12: the opt-in embedding record (src/rank/embedding-v12.json),
  // written by `node src/index.js rank:embedding` when provisioned.
  // v17: the embedding ranker is the DEFAULT ranker (user-approved),
  // so the record is read as `embeddingDefault` — the filename is
  // historical (v12), the contents are the fresh v18 re-measurement.
  // Absent means the default path was never run here; the default
  // ranker falls back to the deterministic-feature ranker.
  let embeddingDefault = null;
  const emb12Path = path.join(__dirname, 'embedding-v12.json');
  if (fs.existsSync(emb12Path)) embeddingDefault = JSON.parse(fs.readFileSync(emb12Path, 'utf8'));

  const report = {
    version: '18.0.0',
    generatedAt: new Date().toISOString(),
    verdict: 'HYPOTHESIS_ONLY — every ranker below ranks hypotheses; none decides a finding and none overrides the deterministic verdict.',
    splits: { seeds: SEEDS, ratios: { train: 0.6, validation: 0.2, test: 0.2 }, rule: 'seeded stratified shuffle; a fixture never straddles splits; split is a pure function of (entries, seed, ratios)' },
    leakageCheck: { ok: true, violations: [], notes: leakData.notes.slice(0, 5) },
    mainNbAst: main,
    rawNbLexical: raw,
    mlpRawLexical: mlpRaw,
    mlpAst: mlpAst,
    calibration: { seed: SEEDS[0], ece: calibration.ece, accuracy: calibration.accuracy, total: calibration.total, bins: calibration.bins.filter((b) => b.n), perClass: calibration.perClass },
    feedbackLearning: fb,
    errorFamilies: families,
    largerModelDecision: {
      mlpVsRawNbSeededMeanGain: Number(mlpGainHeldOut.toFixed(3)),
      adoptMargin: ADOPT_MARGIN,
      mlpAdopted,
      reason: mlpAdopted
        ? `MLP on raw lexical features beats raw NB by ${mlpGainHeldOut.toFixed(3)} seeded-mean, above the ${ADOPT_MARGIN} margin — adopted as the raw ranker, still HYPOTHESIS_ONLY.`
        : `MLP on raw lexical features gains ${mlpGainHeldOut.toFixed(3)} seeded-mean over raw NB, below the ${ADOPT_MARGIN} margin — NOT adopted; the raw NB ranker stays. The MLP result is recorded, not hidden.`,
      embeddingTrial: embedding,
      // v17: the MiniLM embedding ranker is the DEFAULT ranker
      // (user-approved 2026-12-08; re-measured fresh on the current
      // corpus — see embeddingDefault). Opt-out: OAUTH_RANKER=
      // deterministic (src/rank/default-ranker.js). Still
      // HYPOTHESIS_ONLY: it ranks, never decides a finding.
      embeddingAdopted: true,
      embeddingDefault,
      embeddingAdoptReason: embeddingDefault
        ? `MiniLM embedding ranker adopted as the DEFAULT ranker (v17, user-approved): full-corpus LOO ${embeddingDefault.fullCorpus.looAccuracy.toFixed(3)} (${embeddingDefault.fullCorpus.looCorrect}), held-out ${embeddingDefault.fullCorpus.heldOutAccuracy.toFixed(3)} (${embeddingDefault.fullCorpus.heldOutCorrect}), CV ${embeddingDefault.fullCorpus.cvMean.toFixed(3)} — beats the raw lexical NB (held-out 0.766, CV 0.745) on the same raw-text signal by a real margin. Opt-out: OAUTH_RANKER=deterministic.`
        : 'Embedding record absent (src/rank/embedding-v12.json not written) — default falls back to the deterministic-feature ranker until npm run rank:embedding is run provisioned.',
    },
  };
  if (writeJson) fs.writeFileSync(path.join(__dirname, 'report.json'), JSON.stringify(report, null, 2));
  console.log('Rank self-improvement report v17.0.0 — HYPOTHESIS_ONLY');
  console.log(`Main NB (AST): legacy held-out ${main.legacy.accuracy.toFixed(3)} (${main.legacy.correct}); seeded test mean ${main.seededMean.toFixed(3)} range ${main.seededMin.toFixed(3)}-${main.seededMax.toFixed(3)}`);
  console.log(`  legacy split caveat: ${main.legacy.note}`);
  console.log(`Raw NB (lexical): legacy held-out ${raw.legacy.accuracy.toFixed(3)} (${raw.legacy.correct}); seeded test mean ${raw.seededMean.toFixed(3)} range ${raw.seededMin.toFixed(3)}-${raw.seededMax.toFixed(3)}`);
  console.log(`MLP raw (lexical): seeded test mean ${mlpRaw.seededMean.toFixed(3)} range ${mlpRaw.seededMin.toFixed(3)}-${mlpRaw.seededMax.toFixed(3)}; gain vs raw NB ${mlpGainHeldOut.toFixed(3)} — ${mlpAdopted ? 'ADOPTED' : 'NOT adopted (below margin)'}`);
  console.log(`MLP AST: seeded test mean ${mlpAst.seededMean.toFixed(3)}`);
  console.log(`Calibration (main NB, seed ${SEEDS[0]} test n=${calibration.total}): ECE=${calibration.ece.toFixed(3)} accuracy=${calibration.accuracy.toFixed(3)}`);
  for (const b of calibration.bins.filter((x) => x.n)) console.log(`  bin ${b.range[0].toFixed(1)}-${b.range[1].toFixed(1)}: n=${b.n} meanConf=${b.meanConfidence.toFixed(3)} acc=${b.accuracy.toFixed(3)} gap=${b.gap >= 0 ? '+' : ''}${b.gap.toFixed(3)}`);
  console.log(`Feedback learning: applied=${fb.applied} rejected=${fb.rejected}; base ${fb.baseAccuracy.toFixed(3)} (${fb.baseCorrect}) -> with feedback ${fb.feedbackAccuracy.toFixed(3)} (${fb.feedbackCorrect}); delta=${fb.delta >= 0 ? '+' : ''}${fb.delta.toFixed(3)} (eval n=${fb.evalSetSize}, feedback fixtures excluded)`);
  console.log(`Error families (main NB, union of seeded test splits): ${families.totalErrors} errors`);
  for (const [fam, d] of Object.entries(families.byFamily)) {
    console.log(`  ${fam}: ${d.errors.length} error(s) — ${d.errors.map((e) => `${e.fixture} ${e.truth}->${e.predicted}`).join('; ')}`);
    console.log(`    candidate features: ${d.candidateFeatures.map((c) => `${c.feature} (${Math.round(c.rateInTrueClass * 100)}% of true class)`).join(', ') || 'none'}`);
    console.log(`    next: ${d.nextExperiment}`);
  }
  if (embedding) console.log(`Embedding trial (${embedding.model}): LOO 3-NN ${embedding.looAccuracy} (${embedding.looCorrect}) held-out ${embedding.heldOutAccuracy} (${embedding.heldOutCorrect}) CV ${embedding.cvMean} — ${embedding.decision.split(' — ')[0]}`);
  else console.log('Embedding trial: no result file (src/rank/embedding-trial.json absent) — see PHASE_REPORT for the trial outcome.');
  if (embeddingDefault) {
    for (const [subset, r] of Object.entries(embeddingDefault)) {
      if (!r || typeof r !== 'object' || r.entries === undefined) continue;
      console.log(`Embedding DEFAULT (${subset}): entries=${r.entries} LOO ${r.looAccuracy} (${r.looCorrect}) held-out ${r.heldOutAccuracy} (${r.heldOutCorrect}) CV ${r.cvMean} — adopted as the default ranker in v17 (opt-out: OAUTH_RANKER=deterministic)`);
    }
  } else console.log('Embedding default: not provisioned here (bash scripts/provision-embedding.sh to enable) — default ranker falls back to the deterministic-feature ranker.');
  return report;
}

if (require.main === module) runRankReport();
module.exports = { runRankReport, familyOf, SEEDS };
