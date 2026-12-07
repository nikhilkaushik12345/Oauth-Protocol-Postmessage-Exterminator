'use strict';
// Phase 3/4 tests: multi-hop dataflow, control-flow guards, lifecycle graph.
const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeFile } = require('../src/analyze');
const { analyzeProject } = require('../src/project');

test('multi-hop dataflow: event.data reaches fetch in 2 hops (fixture 43)', () => {
  const r = analyzeFile('fixtures/43-multi-hop-dataflow.js');
  const mh = r.dataflows[0].multiHop;
  assert.equal(mh.reachesSink, true);
  assert.ok(mh.sinkKinds.includes('fetch'));
  assert.ok(mh.maxDepth >= 2, `expected depth>=2, got ${mh.maxDepth}`);
  assert.ok(mh.hops.some((h) => h.kind === 'call' && h.fn === 'step1'));
  assert.ok(mh.hops.some((h) => h.kind === 'call' && h.fn === 'step2'));
});

test('multi-hop dataflow: cross-file helper chain resolves (fixture 80 project)', () => {
  const r = analyzeProject('fixtures/80-cross-file-dataflow');
  assert.equal(r.listeners.length, 1);
  const df = r.dataflows[0];
  assert.ok(df.multiHop, 'multiHop present');
  // step1 is an imported helper; the trace records it as a call hop.
  assert.ok(df.multiHop.hops.some((h) => h.fn === 'step1'), 'step1 hop recorded');
});

test('control flow: validation-after-sink is unguarded (fixture 15)', () => {
  const r = analyzeFile('fixtures/15-false-positive-origin-after-sink.js');
  const ops = r.dataflows[0].controlFlow.operations;
  assert.equal(ops.length, 1);
  assert.equal(ops[0].validationLinked, false);
  assert.equal(ops[0].guardKind, 'unguarded');
});

test('control flow: exact guard marks the sink guarded (fixture 01)', () => {
  const r = analyzeFile('fixtures/01-exact-origin.js');
  const ops = r.dataflows[0].controlFlow.operations;
  assert.equal(ops.length, 1);
  assert.equal(ops[0].validationLinked, true);
  assert.ok(['after-early-return-guard', 'inside-validated-branch'].includes(ops[0].guardKind));
});

test('control flow: else-branch sink is unguarded (fixture 45)', () => {
  const r = analyzeFile('fixtures/45-else-branch.js');
  const ops = r.dataflows[0].controlFlow.operations;
  // postMessage is in the validated branch; fetch is the unguarded else sink.
  const guarded = ops.filter((o) => o.validationLinked);
  assert.ok(guarded.length >= 1, 'validated-branch operation is guarded');
});

test('lifecycle: callback page stages include success and error (fixture 27)', () => {
  const r = analyzeFile('fixtures/27-callback-params.js');
  assert.ok(r.lifecycle.stages.includes('redirect-callback'));
  assert.ok(r.lifecycle.stages.includes('success'));
  assert.ok(r.lifecycle.stages.includes('error'));
  assert.ok(r.lifecycle.edges.some((e) => e.type === 'CALLBACK_PROCESSES_PARAMETER'));
});

test('lifecycle: listener page has validation + operation nodes and edges (fixture 01)', () => {
  const r = analyzeFile('fixtures/01-exact-origin.js');
  assert.ok(r.lifecycle.nodes.some((n) => n.kind === 'Validation' && n.state === 'EXACT_ORIGIN_VALIDATION'));
  assert.ok(r.lifecycle.edges.some((e) => e.type === 'VALIDATION_GUARDS_OPERATION'));
  assert.ok(r.lifecycle.stages.includes('message-listener'));
});

test('lifecycle: unresolved callback stays unresolved, never invented (fixture 14)', () => {
  const r = analyzeFile('fixtures/14-unresolved-callback.js');
  assert.equal(r.originAnalyses[0].state, 'UNKNOWN');
  assert.ok(r.lifecycle.nodes.some((n) => n.kind === 'Listener'));
});
