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

test('v15 knowledge: K-121 quotes RFC 10017 §6.3.3.3 verbatim (initiator/receiver origin) and attributes the * prohibition to RFC 9700 §4.17.2 (v16: sharpened from §4.17)', () => {
  const items = list();
  const k121 = items.find((i) => i.id === 'K-121');
  assert.ok(k121, 'K-121 must exist');
  assert.equal(k121.version, 3, 'K-121 was corrected in v15 (v2) and sharpened in v16 (v3: §4.17 -> §4.17.2)');
  assert.match(k121.pattern, /initiator origin/);
  assert.match(k121.pattern, /receiver origin/);
  assert.match(k121.pattern, /RFC 10017 §6\.3\.3\.3/);
  assert.match(k121.pattern, /RFC 9700 §4\.17\.2/);
  assert.ok(!/receiving origin/.test(k121.pattern), 'the old "receiving origin" phrasing must not survive as an RFC quote');
  assert.ok(!/initiating origin/.test(k121.pattern), 'the old "initiating origin" paraphrase must not survive');
  // Substance kept: both sides verified separately, which side is reported, never merged.
  assert.match(k121.pattern, /report which side is unverified/);
  assert.match(k121.pattern, /never merge/);
  assert.match(k121.reviewer, /v15 correction C1/);
  assert.match(k121.reviewer, /v16 correction C3/);
});

test('v15 knowledge: K-123 cites OAuth 2.1 draft-17 (31 Oct 2026), not draft-15', () => {
  const items = list();
  const k123 = items.find((i) => i.id === 'K-123');
  assert.ok(k123, 'K-123 must exist');
  assert.equal(k123.version, 2, 'K-123 was corrected in v15 — version must be 2');
  assert.match(k123.pattern, /draft-17/);
  assert.match(k123.pattern, /31 Oct 2026/);
  assert.ok(!/draft-15/.test(k123.pattern), 'the stale draft-15 reference must not survive');
  assert.ok(!/draft-ietf-oauth-v2-1-15/.test(k123.reviewer), 'the stale draft id must not survive in the reviewer line');
  assert.match(k123.reviewer, /draft-ietf-oauth-v2-1-17/);
  // Substance kept.
  assert.match(k123.pattern, /PKCE mandatory for ALL clients/);
  assert.match(k123.pattern, /Implicit and ROPC grants removed/);
});

test('v15 knowledge (verify-only): K-366 FedCM and K-358 WebAuthn L3 wordings stand; no other item claims a navigator.login surface; K-348 fixed in v16 (was untouched in v15)', () => {
  const items = list();
  const k366 = items.find((i) => i.id === 'K-366');
  assert.ok(k366, 'K-366 must exist');
  assert.match(k366.pattern, /internal UA state, not a web API/);
  assert.match(k366.pattern, /no `navigator\.login` surface/);
  assert.match(k366.pattern, /Do not cite a web-exposed Login Status API/);
  const loginClaimants = items.filter((i) => /navigator\.login/.test(i.pattern));
  assert.deepEqual(loginClaimants.map((i) => i.id), ['K-366'], 'only K-366 may mention navigator.login (to deny it)');
  const k358 = items.find((i) => i.id === 'K-358');
  assert.ok(k358, 'K-358 must exist');
  assert.match(k358.pattern, /\(WebAuthn Level 3, W3C Recommendation 25 Aug 2026\)/);
  // v16: the correction pass the v15 note anticipated — K-348 IS fixed
  // in v16 with the same RFC-verified method (exact-match search of the
  // local RFC text): its version is 2, the section is §6.3.3.2 (not
  // §6.3.3.2.1), the draft citation is §7.3.2 (not §7), and the pattern
  // quotes the RFC sentence verbatim.
  const k348 = items.find((i) => i.id === 'K-348');
  assert.ok(k348, 'K-348 must exist');
  assert.equal(k348.version, 2, 'K-348 corrected in v16 — version must be 2');
  assert.match(k348.pattern, /RFC 10017 §6\.3\.3\.2 /);
  assert.ok(!/RFC 10017 §6\.3\.3\.2\.1/.test(k348.pattern), 'the wrong §6.3.3.2.1 section must not survive');
  assert.match(k348.pattern, /§7\.3\.2/);
  assert.ok(!/OAuth 2\.1 §7/.test(k348.pattern), 'the bare "OAuth 2.1 §7" citation must not survive (sharpened to §7.3.2)');
  assert.match(k348.pattern, /this exact match of registered absolute HTTPS URIs MAY be accepted/);
  assert.match(k348.reviewer, /v16 correction/);
});
