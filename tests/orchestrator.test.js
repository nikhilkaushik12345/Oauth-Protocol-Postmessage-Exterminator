'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { runInvestigation, detectContradictions } = require('../src/orchestrator');
const { analyzeFile, clearCache } = require('../src/analyze');

const FIX = (f) => path.join(__dirname, '..', 'fixtures', f);

test('Phase 7: orchestrator calls the real analyser (fixture 42: two listeners, two states)', () => {
  clearCache();
  const inv = runInvestigation({
    files: [FIX('42-two-listeners.js')],
    tasks: [{ id: 't1', agent: 'discovery-agent', kind: 'listener-discovery', input: { file: FIX('42-two-listeners.js') } }],
  });
  assert.equal(inv.tasks[0].status, 'done');
  const obs = Object.fromEntries(inv.tasks[0].observations.map((o) => [o.kind, o.value]));
  assert.equal(obs.listeners, 2);
  assert.equal(obs.senders, 1);
  assert.deepEqual([...obs.originStates].sort(), ['EXACT_ORIGIN_VALIDATION', 'NO_ORIGIN_ACCESS_OBSERVED']);
  assert.equal(inv.summary.entities, 4); // script + 2 listeners + 1 sender
});

test('Phase 7: evidence merges by canonical ID without duplication across tasks', () => {
  clearCache();
  const single = analyzeFile(FIX('42-two-listeners.js'));
  clearCache();
  const inv = runInvestigation({
    files: [FIX('42-two-listeners.js')],
    tasks: [
      { id: 't1', agent: 'a', kind: 'listener-discovery', input: { file: FIX('42-two-listeners.js') } },
      { id: 't2', agent: 'b', kind: 'origin-analysis', input: { file: FIX('42-two-listeners.js') } },
      { id: 't3', agent: 'c', kind: 'dataflow', input: { file: FIX('42-two-listeners.js') } },
    ],
  });
  assert.ok(inv.tasks.every((t) => t.status === 'done'));
  assert.equal(inv.evidence.length, single.evidence.length, 'three tasks on one file must not duplicate evidence records');
  assert.equal(new Set(inv.evidence.map((e) => e.id)).size, inv.evidence.length);
  assert.equal(inv.summary.evidenceRecords, single.evidence.length);
});

test('Phase 7: contradictions are detected for the same entity with conflicting origin states', () => {
  const found = detectContradictions([
    { listenerId: 'listener:abc:123', state: 'EXACT_ORIGIN_VALIDATION', filePath: 'a.js' },
    { listenerId: 'listener:abc:123', state: 'UNKNOWN', filePath: 'b.js' },
    { listenerId: 'listener:other:999', state: 'UNKNOWN', filePath: 'b.js' },
  ]);
  assert.equal(found.length, 1);
  assert.equal(found[0].entityId, 'listener:abc:123');
  assert.deepEqual([...found[0].states].sort(), ['EXACT_ORIGIN_VALIDATION', 'UNKNOWN']);
  // No contradiction when states agree.
  assert.equal(detectContradictions([
    { listenerId: 'listener:abc:123', state: 'UNKNOWN', filePath: 'a.js' },
    { listenerId: 'listener:abc:123', state: 'UNKNOWN', filePath: 'b.js' },
  ]).length, 0);
  // Real runs over distinct files produce no contradictions.
  clearCache();
  const inv = runInvestigation({
    files: [FIX('01-exact-origin.js'), FIX('14-unresolved-callback.js')],
    tasks: [
      { id: 't1', agent: 'a', kind: 'origin-analysis', input: { file: FIX('01-exact-origin.js') } },
      { id: 't2', agent: 'a', kind: 'origin-analysis', input: { file: FIX('14-unresolved-callback.js') } },
    ],
  });
  assert.equal(inv.contradictions.length, 0);
});

test('Phase 7: unresolved questions are prioritised (UNKNOWN before resolved) and runtime tasks are blocked, not faked', () => {
  clearCache();
  const inv = runInvestigation({
    files: [FIX('01-exact-origin.js'), FIX('14-unresolved-callback.js')],
    tasks: [
      { id: 't1', agent: 'a', kind: 'origin-analysis', input: { file: FIX('01-exact-origin.js') } },
      { id: 't2', agent: 'b', kind: 'origin-analysis', input: { file: FIX('14-unresolved-callback.js') } },
      { id: 't3', agent: 'c', kind: 'runtime', input: { file: FIX('01-exact-origin.js') } },
    ],
  });
  assert.equal(inv.tasks[2].status, 'blocked');
  assert.ok(inv.tasks[2].limitations.some((l) => /not wired/.test(l)));
  assert.ok(inv.unresolvedQuestions.length >= 2);
  assert.equal(inv.unresolvedQuestions[0].priority, 'HIGH');
  assert.match(inv.unresolvedQuestions[0].text, /UNKNOWN/);
  // Review tasks collapse duplicates instead of re-counting them.
  clearCache();
  const r = analyzeFile(FIX('42-two-listeners.js'));
  const { verifyFinding } = require('../src/verify');
  const findings = r.listeners.map((l) => verifyFinding(r, l.id));
  const inv2 = runInvestigation({
    files: [], tasks: [{ id: 'rev', agent: 'reviewer', kind: 'review', input: { findings: [...findings, verifyFinding(r, r.listeners[0].id)] } }],
  });
  assert.equal(inv2.tasks[0].status, 'done');
  assert.equal(inv2.tasks[0].observations.find((o) => o.kind === 'duplicatesFound').value, 1);
});

test('Phase 7: per-task budget is enforced and unknown kinds / missing input fail cleanly', () => {
  clearCache();
  const inv = runInvestigation({
    files: [FIX('01-exact-origin.js')],
    tasks: [
      { id: 'slow', agent: 'a', kind: 'origin-analysis', input: { file: FIX('01-exact-origin.js') }, budgetMs: 0 },
      { id: 'bad-kind', agent: 'a', kind: 'teleport', input: {} },
      { id: 'no-file', agent: 'a', kind: 'origin-analysis', input: {} },
    ],
  });
  assert.equal(inv.tasks[0].status, 'timeout');
  assert.ok(inv.tasks[0].limitations.some((l) => /budget/.test(l)));
  assert.equal(inv.tasks[1].status, 'failed');
  assert.match(inv.tasks[1].error, /unknown task kind/);
  assert.equal(inv.tasks[2].status, 'failed');
  assert.match(inv.tasks[2].error, /requires input\.file/);
  assert.equal(inv.summary.tasksTimeout, 1);
  assert.equal(inv.summary.tasksFailed, 2);
});
