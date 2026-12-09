'use strict';
// v18 — dead-exact guard refinement + scanDirectory taint.nonLeaks
// aggregation.
//
// A guard that compares event.origin against a literal no serialized
// origin can ever equal (default port :443/:80, trailing slash, path,
// userinfo, non-lowercase scheme/host) never passes in reality. It is
// labelled DEAD_EXACT_ORIGIN_VALIDATION — not EXACT-in-form — and its
// sink is NOT treated as guarded, in either guard linker (origin.js
// and dataflow.js controlFlow) or in taint (weak receipt state).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { analyzeFile, analyzeSource, clearCache } = require('../src/analyze');
const { deadExactReason } = require('../src/origin');
const { scanDirectory, scanDirectoryParallel } = require('../src/scan');

const ROOT = path.join(__dirname, '..');
const FX = (f) => path.join(ROOT, 'fixtures', f);

function fixture(file) {
  clearCache();
  return analyzeFile(FX(file));
}

// ---- deadExactReason: the WHATWG round-trip rule ----
test('v18 dead-exact: every dead shape is named, every live value returns null', () => {
  const dead = {
    'https://app.example.com:443': /default port/,
    'https://app.example.com:443/': /default port/,
    'http://app.example.com:80': /default port/,
    'https://app.example.com/': /trailing slash/,
    'https://app.example.com/callback': /path/,
    'https://app.example.com/?a=1': /path/,
    'https://app.example.com/#frag': /path/,
    'https://APP.EXAMPLE.COM': /lowercase/,
    'https://user@app.example.com': /userinfo/,
    'app.example.com': /not a valid absolute URL/,
    'file:///etc/passwd': /opaque origin/,
  };
  for (const [value, re] of Object.entries(dead)) {
    const reason = deadExactReason(value);
    assert.ok(typeof reason === 'string' && re.test(reason), `${value}: expected a dead reason matching ${re}, got ${JSON.stringify(reason)}`);
  }
  for (const live of [
    'https://app.example.com',
    'https://app.example.com:8443',
    'http://app.example.com:8080',
    'https://app.example.com:4430',
    'null', // opaque-origin senders really do report 'null'
  ]) {
    assert.equal(deadExactReason(live), null, `${live} must be live`);
  }
  assert.equal(deadExactReason(null), null, 'non-string input is not dead');
});

// ---- pinning fixtures 403-412 ----
const DEAD = {
  '403-dead-exact-port-443-guard.js': 'DEAD_EXACT_ORIGIN_VALIDATION',
  '404-dead-exact-trailing-slash-guard.js': 'DEAD_EXACT_ORIGIN_VALIDATION',
  '405-dead-exact-port-80-guard.js': 'DEAD_EXACT_ORIGIN_VALIDATION',
  '406-dead-exact-path-guard.js': 'DEAD_EXACT_ORIGIN_VALIDATION',
  '407-dead-exact-uppercase-guard.js': 'DEAD_EXACT_ORIGIN_VALIDATION',
  '408-dead-exact-userinfo-guard.js': 'DEAD_EXACT_ORIGIN_VALIDATION',
  '409-live-exact-nondefault-port-guard.js': 'EXACT_ORIGIN_VALIDATION',
  '410-live-exact-guard.js': 'EXACT_ORIGIN_VALIDATION',
  '411-dead-exact-switch-case.js': 'DEAD_EXACT_ORIGIN_VALIDATION',
  '412-dead-exact-const-guard.js': 'DEAD_EXACT_ORIGIN_VALIDATION',
};

test('v18 dead-exact pinning fixtures: state labels match the manifest', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', 'manifest.json'), 'utf8'));
  const byFile = new Map(manifest.fixtures.map((fx) => [fx.file, fx]));
  for (const [file, state] of Object.entries(DEAD)) {
    assert.deepEqual(byFile.get(file).originStates, [state], `${file} manifest label`);
    assert.equal(fixture(file).originAnalyses[0].state, state, `${file} analyser state`);
  }
});

test('v18 dead-exact pinning fixtures: dead guards link no sink, live controls still guard (both linkers agree)', () => {
  for (const [file, state] of Object.entries(DEAD)) {
    const r = fixture(file);
    const oa = r.originAnalyses[0];
    const cf = r.dataflows[0].controlFlow;
    const guarded = state === 'EXACT_ORIGIN_VALIDATION';
    assert.equal(oa.operations.length, 1, `${file}: one sink`);
    assert.equal(oa.operations[0].validationLinked, guarded, `${file}: origin linker validationLinked`);
    assert.equal(cf.operations[0].validationLinked, guarded, `${file}: controlFlow linker validationLinked`);
    if (!guarded) {
      const v = oa.validations[0];
      assert.equal(v.kind, 'DEAD_EXACT_ORIGIN_VALIDATION', `${file}: validation kind`);
      assert.equal(v.deadExact, true, `${file}: deadExact flag`);
      assert.ok(typeof v.deadReason === 'string' && v.deadReason.length > 0, `${file}: deadReason recorded`);
    } else {
      assert.equal(oa.validations[0].deadExact, undefined, `${file}: live guard carries no deadExact flag`);
    }
  }
});

test('v18 dead-exact: 169/170 relabelled, and the dead guard no longer guards 169 in either linker', () => {
  for (const file of ['169-allowlist-trailing-slash.js', '170-allowlist-port-confusion.js']) {
    const r = fixture(file);
    assert.equal(r.originAnalyses[0].state, 'DEAD_EXACT_ORIGIN_VALIDATION', file);
    assert.equal(r.originAnalyses[0].validations[0].deadExact, true, `${file}: deadExact flag`);
  }
  const r169 = fixture('169-allowlist-trailing-slash.js');
  assert.equal(r169.originAnalyses[0].operations[0].validationLinked, false, '169 origin linker');
  assert.equal(r169.dataflows[0].controlFlow.operations[0].validationLinked, false, '169 controlFlow linker');
});

// ---- the dead guard flows into taint verdicts ----
test('v18 dead-exact: a tainted sink under a dead guard leaks; under a live guard it is a guarded-sink non-leak', () => {
  const dead = `window.addEventListener('message', (event) => {
    if (event.origin !== 'https://app.example.com:443') return;
    document.body.innerHTML = event.data.access_token;
  });`;
  const live = `window.addEventListener('message', (event) => {
    if (event.origin !== 'https://app.example.com') return;
    document.body.innerHTML = event.data.access_token;
  });`;
  const rd = analyzeSource({ content: dead, filePath: 'dead-guard.js' });
  assert.equal(rd.originAnalyses[0].state, 'DEAD_EXACT_ORIGIN_VALIDATION');
  assert.deepEqual((rd.taint.leaks || []).map((l) => l.kind).sort(), ['dom-sink', 'unguarded-listener-receipt']);
  assert.deepEqual(rd.taint.nonLeaks || [], []);
  const rl = analyzeSource({ content: live, filePath: 'live-guard.js' });
  assert.equal(rl.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
  assert.deepEqual(rl.taint.leaks || [], []);
  assert.deepEqual((rl.taint.nonLeaks || []).map((l) => l.kind).sort(), ['guarded-receipt', 'guarded-sink']);
});

// ---- scanDirectory aggregates taint.nonLeaks (v17 left-open) ----
test('v18 scan: scanDirectory aggregates taint.nonLeaks at scan level, per file, and in the summary line', () => {
  const s = scanDirectory(path.join(ROOT, 'fixtures', 'taint'));
  assert.equal(s.totals.taintNonLeaks, 28, `scan totals nonLeaks=${s.totals.taintNonLeaks}`);
  assert.equal(s.taintNonLeaks.length, s.totals.taintNonLeaks, 'scan-level list length matches the total');
  assert.equal(s.perFile.reduce((a, f) => a + (f.taintNonLeaks || 0), 0), s.totals.taintNonLeaks, 'per-file counts sum to the scan total');
  assert.equal(s.taint.nonLeaks, 28, 'taint summary object carries nonLeaks');
  // Leaks are unchanged by the aggregation fix.
  assert.equal(s.totals.taintLeaks, 25);
  assert.equal(s.totals.taintSources, 43);
  assert.equal(s.totals.taintSinks, 31);
  const byFile = Object.fromEntries(s.perFile.map((f) => [f.file, f]));
  assert.ok((byFile['05-dom-sink.js'] || {}).taintNonLeaks >= 1, 'guarded fixture 05 contributes a non-leak');
  for (const nl of s.taintNonLeaks) assert.ok(nl.file, 'every aggregated non-leak carries its file');
});

test('v18 scan: scanDirectoryParallel aggregates the same nonLeaks as the serial scan', async () => {
  const serial = scanDirectory(path.join(ROOT, 'fixtures', 'taint'));
  const parallel = await scanDirectoryParallel(path.join(ROOT, 'fixtures', 'taint'), { workers: 2 });
  assert.equal(parallel.totals.taintNonLeaks, serial.totals.taintNonLeaks);
  assert.equal(parallel.taintNonLeaks.length, serial.taintNonLeaks.length);
  assert.deepEqual(
    parallel.taintNonLeaks.map((l) => `${l.file}:${l.kind}`).sort(),
    serial.taintNonLeaks.map((l) => `${l.file}:${l.kind}`).sort(),
  );
});
