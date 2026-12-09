'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { generate } = require('../src/harness/mutate');
const { analyzeSource, clearCache } = require('../src/analyze');
const { buildGapReport } = require('../src/harness/gap-report');
const store = require('../src/knowledge/store');

test('mutation generator produces labelled variants the analyser agrees with', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mut-'));
  const { entries } = generate({ outDir: tmp, templates: ['exact'] });
  assert.ok(entries.length >= 7, `generated ${entries.length} mutations`);
  for (const e of entries) {
    clearCache();
    const content = fs.readFileSync(path.join(tmp, e.file), 'utf8');
    const r = analyzeSource({ content, filePath: e.file });
    assert.equal(r.listeners.length, 1, `${e.file}: listeners`);
    assert.equal(r.originAnalyses[0].state, e.originStates[0], `${e.file}: expected ${e.originStates[0]}, got ${r.originAnalyses[0].state}`);
    assert.equal(r.senders.length, e.senders, `${e.file}: senders`);
    // v18: also check the sender target origins — the old senderToWildcard
    // transform replaced the guard's origin instead of the sender's, so
    // its WILDCARD label never matched the content and nothing caught it.
    assert.deepEqual(r.senders.map((s) => s.targetOrigin.classification), e.senderTargetOrigins, `${e.file}: sender origins`);
  }
});

test('gap report runs on the real benchmark and lists per-state accuracy', () => {
  const report = buildGapReport();
  // Count-agnostic: the manifest grows as fixtures are added (42 in v2,
  // 82 in v3). Assert all fixtures pass, not a hard-coded count.
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'manifest.json'), 'utf8'));
  assert.equal(report.benchmark.fixtures, manifest.fixtures.length);
  assert.equal(report.benchmark.passed, manifest.fixtures.length);
  assert.equal(report.benchmark.promotion, 'NO_REGRESSION');
  assert.ok(Array.isArray(report.perStateAccuracy));
  assert.ok(report.perStateAccuracy.length > 0);
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'src', 'harness', 'gap-report.json')));
});

test('knowledge store: seed loads, feedback versions an item', () => {
  const tmp = path.join(os.tmpdir(), `knowledge-${Date.now()}.json`);
  const items = store.list(tmp);
  assert.ok(items.length >= 6, `seed has ${items.length} items`);
  const updated = store.feedback('K-001', 'CONFIRMED', 'harness-test', tmp);
  assert.equal(updated.version, 2);
  const added = store.add({ category: 'test', pattern: 'test pattern', status: 'NEEDS_MORE_EVIDENCE' }, tmp);
  assert.ok(added.id.startsWith('K-'));
  assert.equal(store.list(tmp).length, items.length + 1);
});
