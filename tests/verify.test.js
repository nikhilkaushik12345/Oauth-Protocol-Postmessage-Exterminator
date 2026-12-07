'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { analyzeFile, clearCache } = require('../src/analyze');
const { verifyFinding, transition, unresolvedCounterEvidence, resolveCounterEvidence, findDuplicates, markDuplicates } = require('../src/verify');

const FIX = (f) => path.join(__dirname, '..', 'fixtures', f);
function analysed(file) {
  clearCache();
  return analyzeFile(FIX(file));
}

test('Phase 6: counter-evidence found for fixture 15 (validation after sink)', () => {
  const r = analysed('15-false-positive-origin-after-sink.js');
  const f = verifyFinding(r, r.listeners[0].id);
  assert.equal(f.originState, 'EXACT_ORIGIN_VALIDATION');
  assert.equal(f.findingState, 'OBSERVED');
  const kinds = f.counterEvidence.map((c) => c.kind);
  assert.ok(kinds.includes('VALIDATION_AFTER_SINK'), `expected VALIDATION_AFTER_SINK, got ${kinds}`);
  assert.equal(unresolvedCounterEvidence(f).length, f.counterEvidence.length);
  // The static state looks strong but the sink is unguarded: VERIFIED must stay unreachable.
  const t = transition({ ...f, findingState: 'INDEPENDENTLY_REVIEWED' }, 'VERIFIED', { independentReview: true });
  assert.equal(t.ok, false, 'VERIFIED must be blocked while counter-evidence is unresolved');
  assert.match(t.reason, /unresolved counter-evidence/);
});

test('Phase 6: counter-evidence found for fixture 16 (wrong value checked) via source re-scan', () => {
  const r = analysed('16-false-positive-wrong-value.js');
  const source = fs.readFileSync(FIX('16-false-positive-wrong-value.js'), 'utf8');
  const f = verifyFinding(r, r.listeners[0].id, { source });
  assert.equal(f.originState, 'NO_ORIGIN_ACCESS_OBSERVED');
  const kinds = f.counterEvidence.map((c) => c.kind);
  assert.ok(kinds.includes('WRONG_VALUE_CHECKED'), `expected WRONG_VALUE_CHECKED, got ${kinds}`);
  // Without the source the same check cannot run — it must not be invented.
  const noSrc = verifyFinding(r, r.listeners[0].id);
  assert.ok(!noSrc.counterEvidence.map((c) => c.kind).includes('WRONG_VALUE_CHECKED'));
});

test('Phase 6: VERIFIED is not reachable without independent review, even with strong evidence', () => {
  const r = analysed('01-exact-origin.js');
  const f = verifyFinding(r, r.listeners[0].id);
  assert.ok(f.supportingEvidence.length >= 2, `fixture 01 should have >=2 supporting records, got ${f.supportingEvidence.length}`);
  assert.equal(f.counterEvidence.length, 0);
  // Direct jump and every shortcut are refused.
  assert.equal(transition(f, 'VERIFIED', { independentReview: true }).ok, false);
  const inv = transition(f, 'UNDER_INVESTIGATION');
  assert.equal(inv.ok, true);
  const sup = transition(inv.finding, 'EVIDENCE_SUPPORTED');
  assert.equal(sup.ok, true);
  assert.equal(transition(sup.finding, 'VERIFIED', { independentReview: true }).ok, false);
  assert.equal(transition(sup.finding, 'INDEPENDENTLY_REVIEWED', { independentReview: false }).ok, false);
  // The legal path, with the review flag, succeeds.
  const rev = transition(sup.finding, 'INDEPENDENTLY_REVIEWED', { independentReview: true });
  assert.equal(rev.ok, true);
  const ver = transition(rev.finding, 'VERIFIED', { independentReview: true });
  assert.equal(ver.ok, true);
  assert.equal(ver.finding.findingState, 'VERIFIED');
  // VERIFIED is terminal.
  assert.equal(transition(ver.finding, 'UNDER_INVESTIGATION').ok, false);
});

test('Phase 6: no runtime observation is recorded as RUNTIME_NOT_OBSERVED, never assumed', () => {
  const r = analysed('01-exact-origin.js');
  const f = verifyFinding(r, r.listeners[0].id);
  assert.ok(f.limitations.some((l) => l.startsWith('RUNTIME_NOT_OBSERVED')));
  // A contradicting runtime observation becomes counter-evidence.
  const withObs = verifyFinding(r, r.listeners[0].id, { runtimeObservations: [{ listenerId: r.listeners[0].id, observedState: 'UNKNOWN' }] });
  assert.ok(withObs.counterEvidence.map((c) => c.kind).includes('RUNTIME_STATIC_DISAGREEMENT'));
  assert.ok(!withObs.limitations.some((l) => l.startsWith('RUNTIME_NOT_OBSERVED')));
  // An agreeing observation supports the finding instead.
  const agree = verifyFinding(r, r.listeners[0].id, { runtimeObservations: [{ listenerId: r.listeners[0].id, observedState: 'EXACT_ORIGIN_VALIDATION' }] });
  assert.ok(agree.supportingEvidence.map((e) => e.kind).includes('RUNTIME_CONFIRMS_STATIC'));
});

test('Phase 6: duplicate detection — same listener + same state collapses to the canonical finding', () => {
  const r = analysed('42-two-listeners.js');
  const findings = r.listeners.map((l) => verifyFinding(r, l.id));
  const dup = verifyFinding(r, r.listeners[0].id); // same listener, same state, seen twice
  const groups = findDuplicates([...findings, dup]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].canonical.id, findings[0].id);
  assert.equal(groups[0].duplicates.length, 1);
  const marked = markDuplicates([...findings, dup]);
  const markedDup = marked.find((f) => f.id === dup.id && f.findingState === 'DUPLICATE');
  assert.ok(markedDup, 'the second record must be marked DUPLICATE');
  assert.equal(markedDup.duplicateOf, findings[0].id);
  // The two distinct listeners are NOT duplicates of each other.
  assert.equal(marked.filter((f) => f.findingState === 'DUPLICATE').length, 1);
});

test('Phase 6: resolving counter-evidence unblocks VERIFIED (fixture 15, reviewer-resolved)', () => {
  const r = analysed('15-false-positive-origin-after-sink.js');
  let f = verifyFinding(r, r.listeners[0].id);
  f = resolveCounterEvidence(f, 'VALIDATION_AFTER_SINK', 'reviewer confirmed the sink predates the check and the finding is re-scoped');
  assert.equal(unresolvedCounterEvidence(f).length, 0);
  const inv = transition(f, 'UNDER_INVESTIGATION').finding;
  const sup = transition(inv, 'EVIDENCE_SUPPORTED').finding;
  const rev = transition(sup, 'INDEPENDENTLY_REVIEWED', { independentReview: true }).finding;
  const ver = transition(rev, 'VERIFIED', { independentReview: true });
  assert.equal(ver.ok, true);
});
