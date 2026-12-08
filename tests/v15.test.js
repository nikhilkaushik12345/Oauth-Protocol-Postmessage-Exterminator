'use strict';
// v15 — final hardening: (1) disk-cache nested filePath relabel,
// (2) app-vs-library attribution in taint reporting, (3) receipt-leak
// locations, (4) cached source-map resolution. Every assertion is
// against real measured content — never the mere existence of a file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');

// Isolate the v15 disk-cache tests in their own cache dir so they
// never read or pollute the shared .cache (and never depend on what
// another test file cached first).
const V15_CACHE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'v15-disk-cache-'));
process.env.OAUTH_DISK_CACHE_DIR = V15_CACHE_DIR;

const { analyzeSource, clearCache, setDiskCacheEnabled } = require('../src/analyze');
const { scanDirectory, scanDirectoryParallel } = require('../src/scan');
const { classifyOriginalSource, attributeLocation, attributeLeaks } = require('../src/attribution');
const { resolveChainFromDir, createResolutionCache } = require('../src/sourcemap');

const TAINT_01 = fs.readFileSync(path.join(ROOT, 'fixtures', 'taint', '01-wildcard-send.js'), 'utf8');
// A different fixture for the disk-hit test, so its first analysis is
// fresh (the memory test above already wrote 01's disk entry).
const TAINT_02 = fs.readFileSync(path.join(ROOT, 'fixtures', 'taint', '02-storage.js'), 'utf8');

// The probe that found the bug (2026-12-08): two byte-identical files
// analysed in turn. Before v15 the second file's result carried 21
// nested references to the first file's path (taint.leaks[].file,
// lifecycle node ids, entities[].filePath, ...); only the top-level
// filePath was rewritten. Both the memory hit and the disk hit must
// now report the requested file's own paths everywhere.
function assertRelabelled(result, first, second) {
  const s = JSON.stringify(result);
  assert.ok(!s.includes(first), `no nested reference to the first-analysed file may survive: ${first}`);
  assert.ok(s.includes(second), `nested paths must name the requested file: ${second}`);
  assert.equal(result.filePath, second);
  assert.equal(result.taint.filePath, second);
  assert.equal(result.taint.leaks[0].file, second);
  assert.equal(result.exchange.filePath, second);
  assert.equal(result.sessionCookies.filePath, second);
  assert.equal(result.lifecycle.page, second);
  assert.equal(result.lifecycle.nodes[0].id, `page:${second}`);
  assert.equal(result.lifecycle.nodes[0].filePath, second);
  assert.equal(result.entities[0].filePath, second);
}

test('v15 disk cache: identical-content second file reports its own paths on a MEMORY hit', () => {
  try {
    setDiskCacheEnabled(true);
    clearCache();
    const a = analyzeSource({ content: TAINT_01, filePath: 'first-file.js' });
    assert.equal(a.cacheHit, false);
    const b = analyzeSource({ content: TAINT_01, filePath: 'second-file.js' });
    assert.equal(b.cacheHit, true);
    assert.equal(b.diskCacheHit, undefined, 'this hit must come from memory, not disk');
    assertRelabelled(b, 'first-file.js', 'second-file.js');
  } finally {
    setDiskCacheEnabled(true);
  }
});

test('v15 disk cache: identical-content second file reports its own paths on a DISK hit', () => {
  try {
    setDiskCacheEnabled(true);
    clearCache();
    const a = analyzeSource({ content: TAINT_02, filePath: 'first-file.js' });
    assert.equal(a.cacheHit, false);
    clearCache(); // drop the memory entry — the next hit must come from disk
    const b = analyzeSource({ content: TAINT_02, filePath: 'second-file.js' });
    assert.equal(b.cacheHit, true);
    assert.equal(b.diskCacheHit, true, 'this hit must come from the disk cache');
    assertRelabelled(b, 'first-file.js', 'second-file.js');
  } finally {
    setDiskCacheEnabled(true);
  }
});

test('v15 classifyOriginalSource: node_modules / bundler runtime / node: are library, project paths are app, URLs and empty are unknown', () => {
  assert.equal(classifyOriginalSource('../../node_modules/react/cjs/react.production.js'), 'library');
  assert.equal(classifyOriginalSource('../../../node_modules/@vue/runtime-dom/dist/runtime-dom.esm-bundler.js'), 'library');
  assert.equal(classifyOriginalSource('node_modules/react/index.js'), 'library');
  assert.equal(classifyOriginalSource('webpack/runtime/compat get default'), 'library');
  assert.equal(classifyOriginalSource('webpack/bootstrap'), 'library');
  assert.equal(classifyOriginalSource('node:fs'), 'library');
  assert.equal(classifyOriginalSource('src/main.jsx'), 'app');
  assert.equal(classifyOriginalSource('../real-bundles-src/react-app/src/main.jsx'), 'app');
  assert.equal(classifyOriginalSource('src/index.js'), 'app');
  assert.equal(classifyOriginalSource('https://cdn.example.com/react.js'), 'unknown');
  assert.equal(classifyOriginalSource(''), 'unknown');
  assert.equal(classifyOriginalSource(null), 'unknown');
  assert.equal(classifyOriginalSource('<anonymous>'), 'unknown');
});

test('v15 attribution: 337 bundle separates 18 library leaks from 1 app leak (v14 reported 19 undifferentiated)', () => {
  const r = scanDirectory(path.join(ROOT, 'fixtures', '337-real-bundle-react'));
  assert.equal(r.totals.taintLeaks, 19, 'v14 baseline: 19 leaks on the 337 bundle');
  assert.deepEqual(
    { app: r.taintAttribution.app, library: r.taintAttribution.library, unknown: r.taintAttribution.unknown, total: r.taintAttribution.total },
    { app: 1, library: 18, unknown: 0, total: 19 },
  );
  const appLeaks = r.taintLeaks.filter((l) => l.origin === 'app');
  assert.equal(appLeaks.length, 1);
  assert.equal(appLeaks[0].kind, 'dom-sink');
  assert.ok(appLeaks[0].originSource.endsWith('real-bundles-src/react-app/src/main.jsx'), `the one app leak must map to the app source: ${appLeaks[0].originSource}`);
  // Every library leak must name a node_modules original — and the
  // true-leak kinds on the other bundles must stay app (checked in
  // the proof-run re-measurement, docs/proof-run-v15.md).
  for (const l of r.taintLeaks.filter((x) => x.origin === 'library')) {
    assert.ok(l.originSource.includes('node_modules'), `library leak must map into node_modules: ${l.originSource}`);
  }
  // The residual app leak is the guarded-receipt innerHTML sink in
  // main.jsx (exact-origin guard, event.data.html) — a taint-engine
  // precision nuance (sink classification does not consult the
  // receipt guard), NOT a framework-internal claim. Separation does
  // not hide it: it is still reported, as app code.
  assert.equal(r.taintAttribution.byKind['dom-sink'].app, 1);
  assert.equal(r.taintAttribution.byKind['dom-sink'].library, 2);
});

test('v15 attribution: plain-source dir is all app, nothing unknown', () => {
  const r = scanDirectory(path.join(ROOT, 'fixtures', 'taint'));
  assert.equal(r.taintAttribution.total, 20);
  assert.equal(r.taintAttribution.app, 20);
  assert.equal(r.taintAttribution.library, 0);
  assert.equal(r.taintAttribution.unknown, 0);
});

test('v15 receipt leaks carry a location and attribute to app (sdk-worker-channel)', () => {
  const r = scanDirectory(path.join(ROOT, 'fixtures', 'proof-run', 'sdk-worker-channel'));
  const receipts = r.taintLeaks.filter((l) => l.kind === 'unguarded-listener-receipt');
  assert.ok(receipts.length >= 2, `receipt leaks must exist: ${receipts.length}`);
  for (const l of receipts) {
    assert.ok(l.location && l.location.start, `receipt leak must carry a location (v15 taint.js fix): ${JSON.stringify(l)}`);
    assert.equal(l.origin, 'app', `receipt leak must attribute to app code: ${l.originSource}`);
  }
  assert.equal(r.taintAttribution.unknown, 0, 'no leak in this plain-SDK target may be unknown-origin');
  // The worker's own receipt anchors on its registration site.
  const workerReceipt = receipts.find((l) => l.file === 'worker.js');
  assert.ok(workerReceipt, 'worker.js receipt must be present');
  assert.deepEqual(workerReceipt.location.start, { line: 4, column: 0 });
});

test('v15 attribution: minified bundle without a map is UNKNOWN-origin (never guessed); plain file without a map is app', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v15-nomap-'));
  try {
    // Minified by the parser's rule (average line length > 500): one
    // 3000-char line, no sourceMappingURL.
    const minified = `window.addEventListener("message",function(e){if(e.data.code){console.log(e.data.code)}});${' '.repeat(2900)}`;
    fs.writeFileSync(path.join(dir, 'bundle.js'), minified);
    fs.writeFileSync(path.join(dir, 'plain.js'), 'window.addEventListener("message", (e) => { console.log(e.data.code); });\n');
    const r = scanDirectory(dir);
    assert.ok(r.totals.taintLeaks >= 2, `both files must produce leaks: ${r.totals.taintLeaks}`);
    const bundleLeaks = r.taintLeaks.filter((l) => l.file === 'bundle.js');
    const plainLeaks = r.taintLeaks.filter((l) => l.file === 'plain.js');
    assert.ok(bundleLeaks.length >= 1, 'bundle must leak');
    assert.ok(plainLeaks.length >= 1, 'plain file must leak');
    for (const l of bundleLeaks) {
      assert.equal(l.origin, 'unknown', `minified bundle without a map must be unknown-origin, not guessed: ${l.origin}`);
      assert.match(l.originReason, /no source map/);
    }
    for (const l of plainLeaks) {
      assert.equal(l.origin, 'app', `plain source file without a map is app code: ${l.origin}`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('v15 attribution: a leak with no location at all is UNKNOWN-origin', () => {
  const report = { taintLeaks: [{ kind: 'console', labels: ['code'], file: 'x.js', location: null }], perFile: [{ file: 'x.js', isMinified: false }], listeners: [] };
  attributeLeaks(report, path.join(ROOT, 'fixtures', 'taint'));
  assert.equal(report.taintLeaks[0].origin, 'unknown');
  assert.equal(report.taintLeaks[0].originReason, 'no location recorded');
  assert.equal(report.taintAttribution.unknown, 1);
});

test('v15 sourcemap cache: cached and uncached chain resolution agree on the 337 bundle', () => {
  const dir = path.join(ROOT, 'fixtures', '337-real-bundle-react');
  const cache = createResolutionCache();
  // Leak + hop positions: the app sink and two library sinks.
  const positions = [
    { line: 1, column: 4927 }, // react.production.js console
    { line: 1, column: 1000 },
    { line: 1, column: 200000 },
  ];
  for (const p of positions) {
    const uncached = resolveChainFromDir({ dir, bundleFile: 'bundle.js', generatedLine: p.line, generatedColumn: p.column });
    const cached = resolveChainFromDir({ dir, bundleFile: 'bundle.js', generatedLine: p.line, generatedColumn: p.column, cache });
    assert.equal(cached.status, uncached.status, `status must agree at ${p.line}:${p.column}`);
    assert.equal(
      cached.original ? cached.original.source : null,
      uncached.original ? uncached.original.source : null,
      `original source must agree at ${p.line}:${p.column}`,
    );
  }
  // The cache must actually have been used (tracers built once).
  assert.ok(cache.tracerByPath.size >= 1, 'at least one TraceMap must have been cached');
  // attributeLocation through the shared cache agrees with the
  // uncached resolver on the app sink's position.
  const r = scanDirectory(dir);
  const appLeak = r.taintLeaks.find((l) => l.origin === 'app');
  assert.ok(appLeak, 'the app leak must exist');
  const a = attributeLocation({ dir, file: 'bundle.js', line: appLeak.location.start.line, column: appLeak.location.start.column, isMinified: true, cache });
  assert.equal(a.origin, 'app');
  assert.ok(a.originSource.endsWith('main.jsx'));
});

test('v15 parallel scan attribution matches the serial scan', async () => {
  const dir = path.join(ROOT, 'fixtures', 'proof-run', 'sdk-worker-channel');
  const serial = scanDirectory(dir);
  const parallel = await scanDirectoryParallel(dir, { workers: 2 });
  assert.deepEqual(parallel.taintAttribution, serial.taintAttribution);
  assert.equal(parallel.totals.taintLeaks, serial.totals.taintLeaks);
});
