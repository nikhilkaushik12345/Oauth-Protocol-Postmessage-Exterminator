'use strict';
// v11 — reviewer-feedback learning, done honestly.
//
// The feedback store (src/knowledge/store.js proposals + the
// reviewer decisions in src/rank/feedback.json) becomes training
// signal for the RANKER only, with provenance on every learned weight:
//
//   * each feedback entry cites the decision it came from
//     (knowledge id, reviewer, fixture, correct state);
//   * a decision never silently rewrites detection logic — it
//     PROPOSES: it adds weighted copies of an already-labelled
//     fixture entry to the ranker's training set, and the learning
//     report records the disposition of every entry (applied /
//     rejected + reason). Detection logic lives in src/*.js and
//     changes only by a human code edit + benchmark re-run;
//   * the before/after delta is measured on a held-out set that
//     EXCLUDES every feedback fixture, so feedback can never leak
//     into its own evaluation;
//   * entries with missing reviewer, missing source, or a state that
//     does not match the fixture's manifest label are REJECTED, not
//     applied.
//
// trainFn(entries) -> model; predictFn(model, features) -> { state }.
// evaluateFn(model, entries) -> { accuracy, correct, total }.
const fs = require('fs');
const path = require('path');

const DEFAULT_PATH = path.join(__dirname, 'feedback.json');

function loadFeedback(storePath = DEFAULT_PATH) {
  const data = JSON.parse(fs.readFileSync(storePath, 'utf8'));
  return Array.isArray(data.entries) ? data.entries : data;
}

// v12 — bulk feedback loader: reviewer decisions in bulk from a file,
// each with provenance (reviewer, date, fixture, state, reason).
// The bulk file ships with the existing 6 real entries only —
// decisions are NEVER fabricated. An entry missing any provenance
// field is REJECTED (recorded, not applied) by validateFeedbackEntry;
// a malformed file (unreadable / invalid JSON / no entries array)
// throws, because that is a file error, not a decision.
// Returns { entries, rejected } — `entries` are the valid ones,
// `rejected` are { entry, reasons } for the dropped ones.
function validateFeedbackEntry(entry) {
  const reasons = [];
  if (!entry || typeof entry !== 'object') return { ok: false, reasons: ['entry is not an object'] };
  if (!entry.reviewer) reasons.push('missing reviewer');
  if (!entry.date) reasons.push('missing date');
  else if (Number.isNaN(Date.parse(entry.date))) reasons.push(`date '${entry.date}' is not a parseable date`);
  if (!entry.fixture) reasons.push('missing fixture');
  if (!entry.correctState) reasons.push('missing correctState');
  if (!entry.source) reasons.push('missing source (knowledge item / benchmark reference)');
  if (!entry.id) reasons.push('missing id');
  return { ok: reasons.length === 0, reasons };
}

function loadFeedbackBulk(storePath) {
  const data = JSON.parse(fs.readFileSync(storePath, 'utf8'));
  const raw = Array.isArray(data) ? data : data.entries;
  if (!Array.isArray(raw)) throw new Error(`feedback bulk file ${storePath}: no entries array (expected { entries: [...] } or a bare array)`);
  const entries = [];
  const rejected = [];
  for (const entry of raw) {
    const check = validateFeedbackEntry(entry);
    if (check.ok) entries.push(entry);
    else rejected.push({ entry: entry && entry.id ? { id: entry.id, fixture: entry.fixture || null } : entry, reasons: check.reasons });
  }
  return { entries, rejected, total: raw.length };
}

// Find the labelled index entry for a feedback fixture (first listener
// entry for that fixture file).
function entryForFixture(index, fixture) {
  return index.find((e) => e.fixture === fixture) || null;
}

function learnFromFeedback({ index, feedback, trainFn, evaluateFn, weight = 2, heldOut = null } = {}) {
  const decisions = [];
  const feedbackEntries = [];
  const feedbackFixtures = new Set();
  for (const fb of feedback || []) {
    const base = { id: fb.id || '?', fixture: fb.fixture, correctState: fb.correctState, reviewer: fb.reviewer || null, source: fb.source || null };
    if (!fb.reviewer || !fb.source) {
      decisions.push({ ...base, disposition: 'rejected', reason: 'missing reviewer or source provenance — a decision without provenance is not training signal' });
      continue;
    }
    const entry = entryForFixture(index, fb.fixture);
    if (!entry) {
      decisions.push({ ...base, disposition: 'rejected', reason: `no labelled index entry for fixture ${fb.fixture}` });
      continue;
    }
    if (entry.state !== fb.correctState) {
      decisions.push({ ...base, disposition: 'rejected', reason: `feedback state ${fb.correctState} disagrees with the fixture label ${entry.state} — a human must resolve the conflict first, the ranker does not pick a side` });
      continue;
    }
    feedbackFixtures.add(fb.fixture);
    for (let i = 0; i < weight; i++) feedbackEntries.push(entry);
    decisions.push({ ...base, disposition: 'applied-as-training-weight', reason: `added ${weight} weighted copies of the labelled entry to ranker training data; detection logic unchanged`, weight });
  }
  // Held-out for the delta: caller-supplied, else every index entry
  // whose fixture is NOT a feedback fixture.
  const evalSet = (heldOut || index.filter((e) => !feedbackFixtures.has(e.fixture)))
    .filter((e) => !feedbackFixtures.has(e.fixture));
  const trainSet = index.filter((e) => !feedbackFixtures.has(e.fixture));
  const baseModel = trainFn(trainSet.map((e) => ({ features: e.features, state: e.state })));
  const fbModel = trainFn([...trainSet, ...feedbackEntries].map((e) => ({ features: e.features, state: e.state })));
  const base = evaluateFn(baseModel, evalSet.map((e) => ({ features: e.features, state: e.state })));
  const withFeedback = evaluateFn(fbModel, evalSet.map((e) => ({ features: e.features, state: e.state })));
  return {
    decisions,
    applied: decisions.filter((d) => d.disposition === 'applied-as-training-weight').length,
    rejected: decisions.filter((d) => d.disposition === 'rejected').length,
    feedbackFixtures: [...feedbackFixtures],
    evalSetSize: evalSet.length,
    baseAccuracy: base.accuracy, baseCorrect: `${base.correct}/${base.total}`,
    feedbackAccuracy: withFeedback.accuracy, feedbackCorrect: `${withFeedback.correct}/${withFeedback.total}`,
    delta: withFeedback.accuracy - base.accuracy,
    note: 'HYPOTHESIS_ONLY — feedback changes ranker training weights only; it never changes a deterministic verdict, a fixture label, or detection logic.',
  };
}

module.exports = { loadFeedback, learnFromFeedback, entryForFixture, DEFAULT_PATH, validateFeedbackEntry, loadFeedbackBulk };

// v12 — CLI: node src/rank/feedback.js [bulk-file]
// Prints the learning report for a bulk decisions file (default:
// src/rank/feedback-bulk.json). Feedback fixtures are excluded from
// the evaluation set, so feedback can never leak into its own test.
if (require.main === module) {
  const { buildFixtureIndex } = require('./rank');
  const { train, evaluate } = require('./classifier');
  const bulkPath = process.argv[2] || path.join(__dirname, 'feedback-bulk.json');
  const { entries, rejected, total } = loadFeedbackBulk(bulkPath);
  console.log(`feedback bulk: ${bulkPath} — ${entries.length} valid / ${rejected.length} rejected of ${total}`);
  for (const r of rejected) console.log(`  rejected ${JSON.stringify(r.entry)}: ${r.reasons.join('; ')}`);
  const index = buildFixtureIndex();
  const report = learnFromFeedback({
    index, feedback: entries,
    trainFn: (es) => train(es),
    evaluateFn: (m, es) => evaluate(m, es),
  });
  console.log(`applied=${report.applied} rejected=${report.rejected}; base ${report.baseAccuracy.toFixed(3)} (${report.baseCorrect}) -> with feedback ${report.feedbackAccuracy.toFixed(3)} (${report.feedbackCorrect}); delta=${report.delta >= 0 ? '+' : ''}${report.delta.toFixed(3)} (eval n=${report.evalSetSize})`);
  for (const d of report.decisions) console.log(`  ${d.disposition} ${d.id} ${d.fixture}: ${d.reason}`);
}
