'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { analyzeFile, clearCache } = require('../src/analyze');
const { generateQuestions } = require('../src/research');
const { proposeFeedback, listProposals, list, FEEDBACK_DECISIONS } = require('../src/knowledge/store');

const FIX = (f) => path.join(__dirname, '..', 'fixtures', f);
function analysed(file) {
  clearCache();
  return analyzeFile(FIX(file));
}

test('Phase 8: research questions are generated for the UNKNOWN fixture (14)', () => {
  const r = analysed('14-unresolved-callback.js');
  const qs = generateQuestions(r);
  assert.ok(qs.length >= 1);
  assert.ok(qs.some((q) => q.priority === 'HIGH' && /unresolved callback/i.test(q.text)));
  const q = qs.find((q) => /unresolved callback/i.test(q.text));
  assert.deepEqual(q.relatedEntities, [r.listeners[0].id]);
  assert.ok(q.missingEvidence.length >= 1);
  assert.ok(q.suggestedMethods.length >= 1);
  assert.equal(q.status, 'open');
  assert.ok(q.existingEvidence.length >= 1, 'the question must cite the evidence it came from');
});

test('Phase 8: no questions are invented for a fully-resolved fixture (01)', () => {
  const r = analysed('01-exact-origin.js');
  const qs = generateQuestions(r);
  assert.deepEqual(qs, [], `fully-resolved fixture 01 must yield zero questions, got ${JSON.stringify(qs)}`);
});

test('Phase 8: unguarded-operation question for fixture 15, scoped to the right listener in fixture 42', () => {
  const r15 = analysed('15-false-positive-origin-after-sink.js');
  const qs15 = generateQuestions(r15);
  assert.ok(qs15.some((q) => /before the origin check/i.test(q.text) && q.priority === 'HIGH'));
  assert.ok(qs15.every((q) => q.relatedEntities.includes(r15.listeners[0].id)));

  const r42 = analysed('42-two-listeners.js');
  const qs42 = generateQuestions(r42);
  assert.ok(qs42.length >= 1);
  // Only the second listener (NO_ORIGIN_ACCESS_OBSERVED, unguarded innerHTML) raises a question.
  const guardedId = r42.listeners[0].id;
  const unguardedId = r42.listeners[1].id;
  assert.ok(qs42.some((q) => q.relatedEntities.includes(unguardedId)));
  assert.ok(!qs42.some((q) => q.relatedEntities.includes(guardedId)), 'the guarded listener must not raise a question');
  assert.ok(qs42.some((q) => /event\.origin ever checked/i.test(q.text)));
});

test('Phase 8: wildcard senders raise a question; runtime/static disagreement raises one only when observed', () => {
  const r17 = analysed('17-wildcard-sender.js');
  const qs17 = generateQuestions(r17);
  assert.ok(qs17.some((q) => /WILDCARD/i.test(q.text) && q.priority === 'HIGH'));

  const r01 = analysed('01-exact-origin.js');
  assert.deepEqual(generateQuestions(r01), []);
  const qsDisagree = generateQuestions(r01, { runtimeObservations: [{ listenerId: r01.listeners[0].id, observedState: 'UNKNOWN' }] });
  assert.equal(qsDisagree.length, 1);
  assert.match(qsDisagree[0].text, /runtime observe state UNKNOWN/);
  // Agreeing runtime observations raise nothing.
  assert.deepEqual(generateQuestions(r01, { runtimeObservations: [{ listenerId: r01.listeners[0].id, observedState: 'EXACT_ORIGIN_VALIDATION' }] }), []);
});

test('Phase 8: proposeFeedback creates an auditable proposal and does NOT change the item or any detection logic', () => {
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'kb-')), 'knowledge.json');
  fs.writeFileSync(tmp, JSON.stringify({ version: 1, items: [{ id: 'K-001', category: 'validation-pattern', pattern: 'test pattern', evidenceIds: [], status: 'CONFIRMED', version: 1, reviewer: 'x', createdAt: '2026-12-07' }] }, null, 2));
  const before = list(tmp)[0];
  const p = proposeFeedback('K-001', 'INCORRECT_VALIDATION_ANALYSIS', 'reviewer-a', 'helper check was missed', tmp);
  assert.equal(p.itemId, 'K-001');
  assert.equal(p.decision, 'INCORRECT_VALIDATION_ANALYSIS');
  assert.equal(p.status, 'PROPOSED');
  assert.equal(p.applied, false);
  assert.equal(p.id, 'P-001');
  const after = list(tmp)[0];
  assert.deepEqual(after, before, 'the knowledge item itself must be untouched by a proposal');
  assert.equal(listProposals(tmp).length, 1);
  // Invalid decisions and unknown items are refused, not recorded.
  assert.throws(() => proposeFeedback('K-001', 'WRONG', null, null, tmp), /unknown feedback decision/);
  assert.throws(() => proposeFeedback('K-999', 'CONFIRMED', null, null, tmp), /unknown knowledge id/);
  assert.equal(listProposals(tmp).length, 1);
  assert.ok(FEEDBACK_DECISIONS.includes('INCORRECT_DATAFLOW'));
});

test('Phase 8: knowledge base now holds K-007..K-012 from real fixture behaviours', () => {
  const items = list();
  const ids = items.map((i) => i.id);
  for (const id of ['K-001', 'K-002', 'K-003', 'K-004', 'K-005', 'K-006', 'K-007', 'K-008', 'K-009', 'K-010', 'K-011', 'K-012']) {
    assert.ok(ids.includes(id), `missing ${id}`);
  }
  const k007 = items.find((i) => i.id === 'K-007');
  assert.ok(k007.evidenceIds.some((e) => e.includes('42-two-listeners')));
  const k010 = items.find((i) => i.id === 'K-010');
  assert.ok(k010.evidenceIds.some((e) => e.includes('40-dataflow-helper')));
  // Existing items are untouched.
  assert.equal(items.find((i) => i.id === 'K-001').version, 1);
  assert.equal(items.find((i) => i.id === 'K-001').status, 'CONFIRMED');
});
