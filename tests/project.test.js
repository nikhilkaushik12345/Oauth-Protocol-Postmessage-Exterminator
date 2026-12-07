'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { analyzeProject } = require('../src/project');
const { analyzeFile, clearCache } = require('../src/analyze');

const FX = (p) => path.join(__dirname, '..', 'fixtures', p);

test('cross-module helper import resolves INDIRECT with helper kind', () => {
  const p = analyzeProject(FX('22-cross-module-helper'));
  assert.equal(p.listeners.length, 1);
  assert.equal(p.originAnalyses[0].state, 'INDIRECT_VALIDATION');
  const v = p.originAnalyses[0].validations[0];
  assert.equal(v.helperResolved, true);
  assert.equal(v.helperKind, 'EXACT_ORIGIN_VALIDATION');
});

test('cross-module allowlist from config resolves ALLOWLIST', () => {
  const p = analyzeProject(FX('23-cross-module-allowlist'));
  assert.equal(p.listeners.length, 1);
  assert.equal(p.originAnalyses[0].state, 'ALLOWLIST_VALIDATION');
});

test('cross-file sender/receiver correlate only on shared static origin', () => {
  const p = analyzeProject(FX('24-sender-receiver-pair'));
  assert.equal(p.correlations.length, 1);
  assert.equal(p.correlations[0].sharedOrigin, 'https://app.example.com');
  assert.equal(p.correlations[0].resolution, 'PARTIALLY_RESOLVED');
  assert.equal(p.unresolvedCorrelations.length, 0);
});

test('dynamic regex from string concat resolves REGEX', () => {
  clearCache();
  const r = analyzeFile(FX('25-dynamic-regex.js'));
  assert.equal(r.originAnalyses[0].state, 'REGEX_VALIDATION');
  assert.ok(r.originAnalyses[0].regexes.some((x) => x.pattern === '^https://app.example.com$' && x.anchored === true));
});

test('callback page exposes success/error/state paths', () => {
  clearCache();
  const r = analyzeFile(FX('27-callback-params.js'));
  assert.equal(r.callbackPage.isCallbackPage, true);
  assert.deepEqual(r.callbackPage.paths, { success: true, error: true, cancellation: false, stateCheck: true, pkceCheck: false });
  clearCache();
  const c = analyzeFile(FX('28-callback-cancel.js'));
  assert.equal(c.callbackPage.paths.cancellation, true);
});

test('dataflow across helper: event.data reaches a fetching helper', () => {
  clearCache();
  const r = analyzeFile(FX('40-dataflow-helper.js'));
  const hop = r.dataflows[0].chain.find((c) => c.kind === 'helper-call');
  assert.ok(hop, 'helper-call hop recorded');
  assert.equal(hop.fn, 'processData');
  assert.equal(hop.helperReachesSink, true);
  assert.equal(hop.resolution, 'CONFIRMED');
});

test('aliased postMessage and bracket notation are discovered', () => {
  clearCache();
  const a = analyzeFile(FX('31-aliased-sender.js'));
  assert.equal(a.senders.length, 1);
  assert.equal(a.senders[0].targetWindow.classification, 'parent');
  clearCache();
  const b = analyzeFile(FX('33-bracket-notation.js'));
  assert.equal(b.listeners.length, 1);
  assert.equal(b.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
});

test('eval-string listener is statically unresolvable (0 listeners, not invented)', () => {
  clearCache();
  const r = analyzeFile(FX('36-dynamic-eval.js'));
  assert.equal(r.listeners.length, 0);
  assert.equal(r.senders.length, 0);
});
