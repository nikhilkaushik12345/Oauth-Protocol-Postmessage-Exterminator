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

test('v15 attribution: 337 bundle separates 18 library leaks from 1 app leak (v14 reported 19 undifferentiated) — updated by v16 to 18 library / 0 app: guard-aware sink classification kills the 1 residual app FP (the guarded-receipt innerHTML sink in main.jsx) and touches no library leak', () => {
  const r = scanDirectory(path.join(ROOT, 'fixtures', '337-real-bundle-react'));
  assert.equal(r.totals.taintLeaks, 18, 'v16: 19 - 1 guarded app sink = 18');
  assert.deepEqual(
    { app: r.taintAttribution.app, library: r.taintAttribution.library, unknown: r.taintAttribution.unknown, total: r.taintAttribution.total },
    { app: 0, library: 18, unknown: 0, total: 18 },
  );
  const appLeaks = r.taintLeaks.filter((l) => l.origin === 'app');
  assert.equal(appLeaks.length, 0);
  // The former residual app leak is still visible as a guarded-sink
  // NON-LEAK on the app file (it is reclassified, never dropped): the
  // bundle analysis must carry it in nonLeaks with the guard cited.
  const a = require('../src/analyze').analyzeFile(path.join(ROOT, 'fixtures', '337-real-bundle-react', 'bundle.js'));
  const guarded = (a.taint.nonLeaks || []).filter((l) => l.kind === 'guarded-sink');
  assert.ok(guarded.length >= 1, 'the 337 app innerHTML sink must survive as a guarded-sink non-leak');
  assert.ok(guarded.some((l) => (l.snippet || '').includes('innerHTML')), 'the guarded-sink non-leak must be the innerHTML sink');
  assert.ok(guarded.every((l) => l.validationLinked === true), 'guarded-sink non-leaks must be validation-linked');
  // Every library leak must name a node_modules original — and the
  // true-leak kinds on the other bundles must stay app (checked in
  // the proof-run re-measurement, docs/proof-run-v15.md).
  for (const l of r.taintLeaks.filter((x) => x.origin === 'library')) {
    assert.ok(l.originSource.includes('node_modules'), `library leak must map into node_modules: ${l.originSource}`);
  }
  // v16: the residual app leak is gone — the guarded-receipt innerHTML
  // sink in main.jsx (exact-origin guard, event.data.html) is now a
  // guarded-sink non-leak, not a dom-sink leak. Separation does not
  // hide it: it is still reported, as app code, in nonLeaks.
  assert.equal(r.taintAttribution.byKind['dom-sink'].app, 0);
  assert.equal(r.taintAttribution.byKind['dom-sink'].library, 2);
});

test('v15 attribution: plain-source dir is all app, nothing unknown', () => {
  const r = scanDirectory(path.join(ROOT, 'fixtures', 'taint'));
  // v16: 20 -> 25 (nine new fixtures 26-34: +6 leaks - 1 reclassified 05).
  assert.equal(r.taintAttribution.total, 25);
  assert.equal(r.taintAttribution.app, 25);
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
  // uncached resolver on the app sink's position. v16: the app sink
  // is no longer a LEAK (guard-aware classification makes it a
  // guarded-sink non-leak), so its position comes from the
  // analyzeFile nonLeaks instead of the scan's leak list.
  const aFile = require('../src/analyze').analyzeFile(path.join(dir, 'bundle.js'));
  const appSink = (aFile.taint.nonLeaks || []).find((l) => l.kind === 'guarded-sink');
  assert.ok(appSink, 'the app guarded-sink non-leak must exist');
  const a = attributeLocation({ dir, file: 'bundle.js', line: appSink.location.start.line, column: appSink.location.start.column, isMinified: true, cache });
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

// v15 cross-check legs: ast-grep + Bearer (tool-survey candidates #5/#6).
// Both were re-measured in v15 on the 12-fixture survey trial set and
// reproduce the survey exactly (ast-grep 5 findings, Bearer 18), then
// run over the full 1582-file corpus with the accounting closed.
// The live smoke tests skip gracefully when the optional binary is not
// installed (these legs are optional tools, not hard dependencies);
// the committed-record tests below pin the measured numbers and never
// skip.
function binaryAvailable(bin, args) {
  try {
    require('child_process').execFileSync(bin, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return true;
  } catch { return false; }
}
const ASTGREP_OK = () => binaryAvailable(process.env.ASTGREP_BIN || 'ast-grep', ['--version']);
// v17: resolve via the script's resolveBinary(), which falls back to
// the known install locations when `bearer` is not on PATH (bare exec
// shells here lack ~/.local/bin) — the old `|| 'bearer'` made the live
// tests skip as "not installed" on a machine where Bearer was present.
const { resolveBinary: resolveBearerBin } = require('../scripts/cross-check-bearer');
const BEARER_OK = () => binaryAvailable(resolveBearerBin(), ['version', '--disable-version-check']);

test('v15 cross-check: ast-grep rules run and behave as locators, incl. the double-quote fix', (t) => {
  const { runAstGrep } = require('../scripts/cross-check-astgrep');
  const bin = process.env.ASTGREP_BIN || 'ast-grep';
  if (!ASTGREP_OK()) { t.skip('ast-grep not installed (optional cross-check leg)'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v15-astgrep-'));
  try {
    for (const f of ['01-exact-origin.js', '02-no-origin.js', '17-wildcard-sender.js']) {
      fs.copyFileSync(path.join(ROOT, 'fixtures', f), path.join(dir, f));
    }
    // Double-quoted wildcard send: the survey's rule wrote '*' and
    // ast-grep matches string literals quote-sensitively, so the
    // as-surveyed rule missed it. The v15 rules list both quote styles.
    fs.writeFileSync(path.join(dir, 'dq-wildcard.js'),
      'window.opener.postMessage({type: "code", code: t}, "*");\n');
    const findings = runAstGrep(bin, dir);
    const byRule = {};
    for (const f of findings) (byRule[f.ruleId] = byRule[f.ruleId] || []).push(f.file.split('/').pop());
    assert.deepEqual((byRule['postmessage-wildcard'] || []).sort(), ['17-wildcard-sender.js', 'dq-wildcard.js']);
    assert.deepEqual(byRule['postmessage-listener-innerhtml'] || [], ['02-no-origin.js']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('v15 cross-check: Bearer rules run and behave as locators/inventory, not verdicts', (t) => {
  const { runBearer } = require('../scripts/cross-check-bearer');
  const bin = resolveBearerBin();
  if (!BEARER_OK()) { t.skip('Bearer not installed (optional cross-check leg)'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v15-bearer-'));
  try {
    for (const f of ['01-exact-origin.js', '02-no-origin.js', '17-wildcard-sender.js']) {
      fs.copyFileSync(path.join(ROOT, 'fixtures', f), path.join(dir, f));
    }
    let findings;
    try {
      findings = runBearer(bin, dir);
    } catch (e) {
      // The scan could not run to completion (the runtime gates
      // Bearer's api.cycode.com version check on a user approval; under
      // load the gated scan comes back empty — runBearer already
      // retried once). That is an environment gate, not a platform
      // result: skip with the reason. The committed record
      // (docs/cross-check-bearer-v15.json) pins the measured behaviour
      // and is asserted by the record test below, which never skips.
      t.skip(`Bearer scan could not run to completion (${e.message})`);
      return;
    }
    const byId = {};
    for (const f of findings) (byId[f.id] = byId[f.id] || []).push(f.filename);
    // Origin rule fires on the GUARDED listener too (inventory, not verdict).
    assert.deepEqual((byId['javascript_lang_message_handler_origin'] || []).sort(), ['01-exact-origin.js', '02-no-origin.js']);
    assert.deepEqual(byId['javascript_lang_post_message_origin'] || [], ['17-wildcard-sender.js']);
    assert.deepEqual(byId['javascript_lang_dangerous_insert_html'] || [], ['02-no-origin.js']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('v15 cross-check: ast-grep --trial run reproduces the survey exactly (5 findings)', (t) => {
  const ast = require('../scripts/cross-check-astgrep');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v15-trial-'));
  if (!ASTGREP_OK()) { t.skip('ast-grep not installed (optional cross-check leg)'); return; }
  try {
    const rec = ast.main(['--trial', '--out', path.join(dir, 'a.json')]);
    assert.equal(rec.totals.findings, 5);
    assert.deepEqual(rec.totals.byRule, { 'postmessage-listener-innerhtml': 3, 'postmessage-wildcard': 2 });
    assert.equal(rec.comparison.wildcard.platformWildcardSendersCovered, 2);
    assert.equal(rec.comparison.innerHtml.hitsOnUnguardedListeners, 3);
    assert.equal(rec.comparison.innerHtml.platformUnguardedSinksMissed.length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('v15 cross-check: Bearer --trial run reproduces the survey exactly (18 findings)', (t) => {
  const bea = require('../scripts/cross-check-bearer');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v15-trial-'));
  if (!BEARER_OK()) { t.skip('Bearer not installed (optional cross-check leg)'); return; }
  try {
    let rec;
    try {
      rec = bea.main(['--trial', '--out', path.join(dir, 'b.json')]);
    } catch (e) {
      // Same gate note as the smoke test above: the scan could not run
      // to completion under load (runBearer already retried once).
      t.skip(`Bearer scan could not run to completion (${e.message})`);
      return;
    }
    assert.equal(rec.totals.findings, 18);
    assert.deepEqual(rec.totals.byRule, {
      javascript_lang_dangerous_insert_html: 5,
      javascript_lang_message_handler_origin: 11,
      javascript_lang_post_message_origin: 2,
    });
    assert.equal(rec.comparison.listenerInventory.platformListenersCovered, 11);
    assert.equal(rec.comparison.listenerInventory.platformListeners, 13);
    assert.equal(rec.comparison.innerHtml.hitsOnUnguardedListeners, 4);
    assert.equal(rec.comparison.innerHtml.onGuardedListeners, 1);
    assert.equal(rec.comparison.innerHtml.platformUnguardedSinksMissed.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('v15 cross-check: committed ast-grep record is read and compared, with the accounting closed', () => {
  const rec = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'cross-check-astgrep-v15.json'), 'utf8'));
  assert.equal(rec.version, '15.0.0');
  assert.equal(rec.astGrepVersion, 'ast-grep 0.51.3');
  assert.equal(rec.corpus.filesWalked, 1582);
  assert.deepEqual(rec.platformTotals, { files: 1582, listeners: 1453, unguardedListeners: 216, wildcardSenders: 339, unguardedInnerHtmlSinks: 50, unguardedInnerHtmlSinksConfirmed: 37 });
  assert.equal(rec.totals.findings, 514);
  assert.deepEqual(rec.totals.byRule, { 'postmessage-listener-innerhtml': 175, 'postmessage-wildcard': 339 });
  const c = rec.comparison;
  assert.ok(c.note.includes('LOCATORS, not verdicts'));
  // Wildcard: the v15 quote fix takes coverage 336/339 -> 339/339.
  assert.equal(c.wildcard.agreedWithPlatform, 339);
  assert.equal(c.wildcard.platformWildcardSendersCovered, 339);
  assert.deepEqual(c.wildcard.platformWildcardSendersUncovered, []);
  // innerHTML: 19 findings in unguarded listeners, 31 sinks missed,
  // and the accounting closes on the 50-sink population (37 confirmed
  // + 13 possible/destructured).
  assert.equal(c.innerHtml.hitsOnUnguardedListeners, 19);
  assert.equal(c.innerHtml.onGuardedListeners, 156);
  assert.equal(c.innerHtml.platformUnguardedSinksMissed.length, 31);
  assert.equal(c.innerHtml.hitsOnUnguardedListeners + c.innerHtml.platformUnguardedSinksMissed.length, c.innerHtml.platformUnguardedSinks);
});

test('v15 cross-check: committed Bearer record is read and compared, with the accounting closed', () => {
  const rec = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'cross-check-bearer-v15.json'), 'utf8'));
  assert.equal(rec.version, '15.0.0');
  assert.match(rec.bearerVersion, /2\.1\.3/);
  assert.equal(rec.corpus.filesWalked, 1582);
  assert.deepEqual(rec.platformTotals, { files: 1582, listeners: 1453, unguardedListeners: 216, wildcardSenders: 339, unguardedInnerHtmlSinks: 50, unguardedInnerHtmlSinksConfirmed: 37 });
  assert.equal(rec.totals.findings, 1369);
  assert.deepEqual(rec.totals.byRule, {
    javascript_lang_dangerous_insert_html: 420,
    javascript_lang_message_handler_origin: 612,
    javascript_lang_post_message_origin: 336,
    javascript_lang_logger_leak: 1,
  });
  const c = rec.comparison;
  assert.ok(c.note.includes('LOCATORS / INVENTORY, not verdicts'));
  // Wildcard: 336/339 — the 3 missed are all in the minified
  // proof-run bundles, where Bearer finds nothing at all.
  assert.equal(c.wildcard.agreedWithPlatform, 336);
  assert.equal(c.wildcard.platformWildcardSendersCovered, 336);
  assert.equal(c.wildcard.platformWildcardSendersUncovered.length, 3);
  assert.ok(c.wildcard.platformWildcardSendersUncovered.every((u) => u.file.includes('proof-run')));
  // Listener inventory: only plain addEventListener registrations.
  assert.equal(c.listenerInventory.platformListenersCovered, 612);
  assert.equal(c.listenerInventory.platformListenersMissed.length, 841);
  assert.equal(c.listenerInventory.platformListenersCovered + c.listenerInventory.platformListenersMissed.length, c.listenerInventory.platformListeners);
  // innerHTML: 49 findings in unguarded listeners, 1 sink missed
  // (the minified Vue bundle), accounting closes on 50 sinks.
  assert.equal(c.innerHtml.hitsOnUnguardedListeners, 49);
  assert.equal(c.innerHtml.onGuardedListeners, 368);
  assert.equal(c.innerHtml.platformUnguardedSinksMissed.length, 1);
  assert.equal(c.innerHtml.platformUnguardedSinksMissed[0].file, 'fixtures/proof-run/vue-iframe-storage/bundle.js');
  assert.equal(c.innerHtml.hitsOnUnguardedListeners + c.innerHtml.platformUnguardedSinksMissed.length, c.innerHtml.platformUnguardedSinks);
});
