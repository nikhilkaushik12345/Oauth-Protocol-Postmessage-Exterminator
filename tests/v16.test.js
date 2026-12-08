'use strict';
// v16 — (1) guard-aware sink classification, (2) path-neutral disk/memory
// cache, (3) webcrack pre-stage on an obfuscated target (measured gain,
// integrated). Every assertion is against real measured content.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');

// Isolate the v16 cache tests in their own cache dir so they never read
// or pollute the shared .cache (and never depend on what another test
// file cached first).
const V16_CACHE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'v16-disk-cache-'));
process.env.OAUTH_DISK_CACHE_DIR = V16_CACHE_DIR;

const { analyzeFile, analyzeSource, clearCache, _cache, setDiskCacheEnabled } = require('../src/analyze');
const { CACHE_PATH_SENTINEL } = require('../src/cache');

const TAINT = path.join(ROOT, 'fixtures', 'taint');

function taintKinds(result) {
  return (result.taint.leaks || []).map((l) => l.kind).sort();
}
function nonLeakKinds(result) {
  return (result.taint.nonLeaks || []).map((l) => l.kind).sort();
}

// ---- (1) guard-aware sink classification ----
test('v16 guard-aware: guarded receipt DOM sinks are guarded-sink non-leaks (26/31/32/33), with the guard cited', () => {
  for (const f of ['26-guarded-dom-sink.js', '31-guarded-dom-sink-destructured.js', '32-guarded-eval.js', '33-guarded-document-write.js']) {
    const r = analyzeFile(path.join(TAINT, f));
    assert.deepEqual(taintKinds(r), [], `${f}: no leak may remain`);
    const gs = (r.taint.nonLeaks || []).filter((l) => l.kind === 'guarded-sink');
    assert.equal(gs.length, 1, `${f}: exactly one guarded-sink non-leak`);
    assert.equal(gs[0].validationLinked, true, `${f}: the guarded sink must be validation-linked`);
    assert.equal(gs[0].resolution, 'CONFIRMED', `${f}: guarded-sink is CONFIRMED, not a guess`);
    assert.match(gs[0].reason, /EXACT_ORIGIN_VALIDATION/, `${f}: the reason must cite the receipt validation`);
    assert.ok(nonLeakKinds(r).includes('guarded-receipt'), `${f}: the receipt itself stays a guarded-receipt non-leak`);
  }
});

test('v16 guard-aware: traps stay leaks — guard after sink (27), URL-derived value (28), weak guard (29), wildcard send (30), mixed taint (34)', () => {
  const expected = {
    '27-guarded-dom-sink-after-guard.js': ['dom-sink'],
    '28-guarded-dom-sink-url-taint.js': ['dom-sink'],
    '29-guarded-dom-sink-weak-hostname.js': ['dom-sink', 'weak-validation-receipt'],
    '30-guarded-wildcard-send.js': ['wildcard-send'],
    '34-guarded-dom-sink-mixed-taint.js': ['dom-sink'],
  };
  for (const [f, kinds] of Object.entries(expected)) {
    const r = analyzeFile(path.join(TAINT, f));
    assert.deepEqual(taintKinds(r), kinds.slice().sort(), `${f}: expected ${JSON.stringify(kinds)}`);
    assert.ok(!(r.taint.nonLeaks || []).some((l) => l.kind === 'guarded-sink'), `${f}: no guarded-sink non-leak may appear`);
  }
});

test('v16 guard-aware: fixture 05 reclassifies (v6 LEAK label predates guard-aware classification)', () => {
  const r = analyzeFile(path.join(TAINT, '05-dom-sink.js'));
  assert.deepEqual(taintKinds(r), [], '05: the guarded receipt + innerHTML is a guarded-sink non-leak now, not a dom-sink leak');
  const gs = (r.taint.nonLeaks || []).filter((l) => l.kind === 'guarded-sink');
  assert.equal(gs.length, 1);
  assert.equal(gs[0].sink, 'innerHTML');
  assert.match(gs[0].reason, /EXACT_ORIGIN_VALIDATION/);
});

// ---- (1b) const-bound origin guards resolve to EXACT (v16) ----
function originStateOfInline(content) {
  clearCache();
  const r = analyzeSource({ content, filePath: 'inline-const-origin.js' });
  return (r.originAnalyses || []).map((o) => o.state);
}

test('v16 const-origin: a module-scope const holding the trusted origin makes the guard EXACT', () => {
  const states = originStateOfInline(
    'const TRUSTED = \'https://app.example.com\';\n' +
    'window.addEventListener(\'message\', (e) => {\n' +
    '  if (e.origin !== TRUSTED) return;\n' +
    '  document.body.innerHTML = e.data.code;\n' +
    '});\n',
  );
  assert.deepEqual(states, ['EXACT_ORIGIN_VALIDATION']);
  clearCache();
  const r = analyzeSource({
    content: 'const TRUSTED = \'https://app.example.com\';\nwindow.addEventListener(\'message\', (e) => { if (e.origin !== TRUSTED) return; document.body.innerHTML = e.data.code; });\n',
    filePath: 'inline-const-origin.js',
  });
  assert.deepEqual(taintKinds(r), [], 'the const-guarded innerHTML sink is a guarded-sink non-leak, not a dom-sink leak');
  assert.ok((r.taint.nonLeaks || []).some((l) => l.kind === 'guarded-sink'));
});

test('v16 const-origin: template-literal const resolves; unresolvable and shadowed names stay PARTIAL (never guessed)', () => {
  assert.deepEqual(originStateOfInline(
    'const TRUSTED = `https://app.example.com`;\n' +
    'window.addEventListener(\'message\', (e) => { if (e.origin !== TRUSTED) return; });\n',
  ), ['EXACT_ORIGIN_VALIDATION'], 'single-quasi template const resolves');
  assert.deepEqual(originStateOfInline(
    'window.addEventListener(\'message\', (e) => { if (e.origin !== getTrusted()) return; });\n',
  ), ['PARTIAL_VALIDATION'], 'a call result is unresolvable');
  assert.deepEqual(originStateOfInline(
    'const TRUSTED = \'https://app.example.com\';\n' +
    'window.addEventListener(\'message\', (e, TRUSTED) => { if (e.origin !== TRUSTED) return; });\n',
  ), ['PARTIAL_VALIDATION'], 'a parameter shadowing the module const is not resolved through it');
  assert.deepEqual(originStateOfInline(
    'window.addEventListener(\'message\', (e) => { if (e.origin !== TRUSTED) return; });\n',
  ), ['PARTIAL_VALIDATION'], 'an undeclared identifier is unresolvable');
});

// ---- (2) path-neutral cache: the fix is in the cache itself ----
const V16_CONTENT = fs.readFileSync(path.join(TAINT, '01-wildcard-send.js'), 'utf8');

test('v16 cache: the MEMORY entry for identical content is path-neutral, yet each file reads back its own paths', () => {
  try {
    setDiskCacheEnabled(false);
    clearCache();
    const a = analyzeSource({ content: V16_CONTENT, filePath: 'v16-first-file.js' });
    assert.equal(a.cacheHit, false);
    assert.equal(a.filePath, 'v16-first-file.js');
    // The stored memory entry must name no real file: its filePath is
    // the sentinel, and no nested field may mention the first file.
    assert.equal(_cache.size, 1, 'one shared entry for the shared content');
    const stored = [..._cache.values()][0];
    assert.equal(stored.filePath, CACHE_PATH_SENTINEL, 'stored filePath must be the sentinel, not the first-analysed file');
    assert.ok(!JSON.stringify(stored).includes('v16-first-file.js'), 'no nested reference to the first file may be stored');
    assert.ok(JSON.stringify(stored).includes('oauth-cache-file'), 'the sentinel must be what is stored');
    // A second identical-content file hits the same entry and reads
    // back under its own name everywhere (v15 behaviour, kept).
    const b = analyzeSource({ content: V16_CONTENT, filePath: 'v16-second-file.js' });
    assert.equal(b.cacheHit, true);
    assert.equal(b.diskCacheHit, undefined, 'this hit must come from memory, not disk');
    assert.equal(b.filePath, 'v16-second-file.js');
    assert.equal(b.taint.filePath, 'v16-second-file.js');
    assert.ok(!JSON.stringify(b).includes('v16-first-file.js'), 'the hit must not leak the first file anywhere');
    assert.equal(_cache.size, 1, 'still one shared entry');
  } finally {
    setDiskCacheEnabled(true);
  }
});

test('v16 cache: the DISK entry for identical content is path-neutral on disk, one shared entry, each file reads back its own paths', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v16-disk-neutral-'));
  process.env.OAUTH_DISK_CACHE_DIR = dir;
  try {
    setDiskCacheEnabled(true);
    clearCache();
    const a = analyzeSource({ content: V16_CONTENT, filePath: 'v16-first-file.js' });
    assert.equal(a.cacheHit, false);
    clearCache(); // drop the memory entry — the next hit must come from disk
    const b = analyzeSource({ content: V16_CONTENT, filePath: 'v16-second-file.js' });
    assert.equal(b.cacheHit, true);
    assert.equal(b.diskCacheHit, true, 'this hit must come from the disk cache');
    assert.equal(b.filePath, 'v16-second-file.js');
    assert.ok(!JSON.stringify(b).includes('v16-first-file.js'), 'the disk hit must not leak the first file anywhere');
    // The raw entry on disk: one file, sentinel inside, no real path.
    const files = fs.readdirSync(dir).filter((n) => n.endsWith('.json'));
    assert.equal(files.length, 1, `identical content must share one disk entry, found ${files.length}`);
    const raw = fs.readFileSync(path.join(dir, files[0]), 'utf8');
    assert.ok(!raw.includes('v16-first-file.js'), 'the raw disk entry must not name the first file');
    assert.ok(!raw.includes('v16-second-file.js'), 'the raw disk entry must not name the second file either');
    assert.ok(raw.includes('oauth-cache-file'), 'the raw disk entry must carry the sentinel');
    const entry = JSON.parse(raw);
    assert.equal(entry.result.filePath, CACHE_PATH_SENTINEL, 'the stored result filePath must be the sentinel');
    assert.ok(!JSON.stringify(entry.result).includes('v16-first-file.js'), 'no nested stored reference to the first file');
  } finally {
    process.env.OAUTH_DISK_CACHE_DIR = V16_CACHE_DIR;
    setDiskCacheEnabled(true);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('v16 cache: a legacy real-path entry still reads back correctly (backward compatibility)', () => {
  // A pre-v16 entry stored the first file's real paths. relabel from
  // whatever the entry stores — the read path must not depend on the
  // entry being sentinel-neutral.
  const { relabelCachedResult } = require('../src/cache');
  const legacy = { filePath: 'legacy-first.js', taint: { filePath: 'legacy-first.js', leaks: [{ file: 'legacy-first.js' }], nonLeaks: [] }, lifecycle: { page: 'legacy-first.js', nodes: [{ id: 'page:legacy-first.js', filePath: 'legacy-first.js' }], edges: [] } };
  const out = relabelCachedResult(legacy, 'legacy-second.js');
  assert.equal(out.filePath, 'legacy-second.js');
  assert.equal(out.taint.filePath, 'legacy-second.js');
  assert.equal(out.taint.leaks[0].file, 'legacy-second.js');
  assert.equal(out.lifecycle.page, 'legacy-second.js');
  assert.equal(out.lifecycle.nodes[0].id, 'page:legacy-second.js');
});

// ---------------------------------------------------------------------------
// (3) Webcrack pre-stage — measured on a genuinely obfuscated target.
// ---------------------------------------------------------------------------

const WEBCRACK_DIR = path.join(ROOT, 'fixtures', 'proof-run', 'webcrack-obfuscated');
const WEBCRACK_OBFUSCATED = path.join(WEBCRACK_DIR, 'bundle.obfuscated.js');
const WEBCRACK_GROUND_TRUTH = {
  listeners: 2, senders: 2,
  leakKinds: ['unguarded-listener-receipt', 'dom-sink', 'storage', 'wildcard-send'],
  originStates: ['EXACT_ORIGIN_VALIDATION', 'NO_ORIGIN_ACCESS_OBSERVED'],
  nonLeakKinds: ['guarded-receipt', 'guarded-sink'],
};

test('v16 webcrack: looksObfuscated fires on the obfuscated bundle only', () => {
  const { looksObfuscated } = require('../src/deobfuscate');
  const read = (f) => fs.readFileSync(f, 'utf8');
  const ob = looksObfuscated(read(WEBCRACK_OBFUSCATED));
  assert.equal(ob.obfuscated, true, 'the obfuscated bundle must trigger');
  assert.deepEqual(ob.signals, [
    'base64-alphabet+69-hex-identifiers', 'string-array-function', 'string-array-rotator-call',
  ]);
  // The plain bundle, the source, a plain fixture, and — critically —
  // webcrack's OWN output must not trigger (its handlers keep mangled
  // _0x names, but the decoder and the alphabet are gone; a one-param
  // `function _0x...(event)` is not a decoder — v16 caught this FP).
  for (const f of [
    path.join(WEBCRACK_DIR, 'bundle.js'),
    path.join(WEBCRACK_DIR, 'deobfuscated', 'deobfuscated.js'),
    path.join(WEBCRACK_DIR, 'src', 'app.js'),
    path.join(ROOT, 'fixtures', 'taint', '26-guarded-dom-sink.js'),
    path.join(ROOT, 'fixtures', '337-real-bundle-react', 'bundle.js'),
  ]) {
    const d = looksObfuscated(read(f));
    assert.equal(d.obfuscated, false, `${path.relative(ROOT, f)} must not look obfuscated (signals: ${d.signals.join(', ')})`);
  }
});

test('v16 webcrack: no other fixture in the corpus looks obfuscated', () => {
  const { looksObfuscated } = require('../src/deobfuscate');
  const walk = (d, out) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, out);
      else if (e.isFile() && (p.endsWith('.js') || p.endsWith('.jsx'))) out.push(p);
    }
  };
  const files = [];
  walk(path.join(ROOT, 'fixtures'), files);
  assert.ok(files.length > 1000, `expected a large corpus, found ${files.length}`);
  const hits = files.filter((f) => looksObfuscated(fs.readFileSync(f, 'utf8')).obfuscated);
  assert.deepEqual(hits, [WEBCRACK_OBFUSCATED], 'the only obfuscated file in the corpus must be the webcrack target');
});

test('v16 webcrack: the committed record pins the measured gain', () => {
  // Never skips: the record is the measurement, and it must stay true
  // even on a machine without webcrack installed.
  const record = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'webcrack-v16.json'), 'utf8'));
  assert.equal(record.version, 16);
  assert.deepEqual(record.groundTruth, WEBCRACK_GROUND_TRUTH);
  assert.deepEqual(record.platformOnObfuscated, {
    listeners: 0, senders: 0, leaks: [], leakCount: 0, nonLeaks: [], originStates: [],
  });
  assert.equal(record.platformOnWebcrack.listeners, 2);
  assert.equal(record.platformOnWebcrack.senders, 2);
  assert.deepEqual(record.platformOnWebcrack.leaks, WEBCRACK_GROUND_TRUTH.leakKinds);
  assert.deepEqual(record.platformOnWebcrack.originStates, WEBCRACK_GROUND_TRUTH.originStates);
  assert.deepEqual(record.platformOnWebcrack.nonLeaks, WEBCRACK_GROUND_TRUTH.nonLeakKinds);
  assert.deepEqual(record.platformOnOriginalBundle.leaks, WEBCRACK_GROUND_TRUTH.leakKinds);
  assert.deepEqual(record.gain, { listeners: 2, senders: 2, leaks: 4 });
  assert.equal(record.integrated, true);
  assert.equal(record.scanIntegration.withFlag.listeners, 2);
  assert.equal(record.scanIntegration.withFlag.leaks, 4);
  assert.equal(record.scanIntegration.withoutFlag.listeners, 0);
});

test('v16 webcrack: live run recovers the full ground truth (skips without webcrack)', (t) => {
  const { isWebcrackAvailable, runWebcrack } = require('../src/deobfuscate');
  if (!isWebcrackAvailable()) { t.skip('webcrack is not available (optional pre-stage)'); return; }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'v16-webcrack-'));
  try {
    const run = runWebcrack(WEBCRACK_OBFUSCATED, path.join(tmp, 'out'));
    assert.ok(run.files.length >= 1, 'webcrack must produce output');
    const out = fs.readFileSync(run.files[0], 'utf8');
    const after = analyzeSource({ content: out, filePath: 'bundle.obfuscated.js' });
    assert.equal(after.listeners.length, WEBCRACK_GROUND_TRUTH.listeners);
    assert.equal(after.senders.length, WEBCRACK_GROUND_TRUTH.senders);
    assert.deepEqual((after.taint.leaks || []).map((l) => l.kind), WEBCRACK_GROUND_TRUTH.leakKinds);
    assert.deepEqual((after.taint.nonLeaks || []).map((l) => l.kind), WEBCRACK_GROUND_TRUTH.nonLeakKinds);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('v16 webcrack: scanFile --deobfuscate recovers ground truth, without it finds nothing (skips without webcrack)', (t) => {
  const { isWebcrackAvailable } = require('../src/deobfuscate');
  if (!isWebcrackAvailable()) { t.skip('webcrack is not available (optional pre-stage)'); return; }
  const { scanFile } = require('../src/scan');
  const withFlag = scanFile(WEBCRACK_OBFUSCATED, { deobfuscate: true });
  assert.equal(withFlag.totals.listeners, WEBCRACK_GROUND_TRUTH.listeners);
  assert.equal(withFlag.totals.senders, WEBCRACK_GROUND_TRUTH.senders);
  assert.equal(withFlag.totals.taintLeaks, WEBCRACK_GROUND_TRUTH.leakCount || 4);
  assert.deepEqual(withFlag.deobfuscatedFiles, ['bundle.obfuscated.js']);
  assert.ok((withFlag.deobfuscations || []).length >= 1, 'the scan must record the deobfuscation');
  // Attribution is 'unknown' for a deobfuscated file by design: the
  // original bundle's source map does not apply to deobfuscated
  // positions, so resolving through it would misattribute.
  assert.equal(withFlag.taintAttribution.app, 0);
  assert.equal(withFlag.taintAttribution.library, 0);
  assert.equal(withFlag.taintAttribution.unknown, 4);
  for (const l of withFlag.taintLeaks) assert.equal(l.origin, 'unknown');
  const withoutFlag = scanFile(WEBCRACK_OBFUSCATED, {});
  assert.equal(withoutFlag.totals.listeners, 0);
  assert.equal(withoutFlag.totals.senders, 0);
  assert.equal(withoutFlag.totals.taintLeaks, 0);
  assert.equal((withoutFlag.deobfuscations || []).length, 0);
});

// ---------------------------------------------------------------------------
// (4) Feedback learning — reviewer set 6 -> 15 (recorded reviews only).
// ---------------------------------------------------------------------------

test('v16 feedback: 15 real decisions, provenance on every one, labels match the manifest', () => {
  const { loadFeedbackBulk } = require('../src/rank/feedback');
  const single = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'rank', 'feedback.json'), 'utf8'));
  const { entries: bulk, rejected, total } = loadFeedbackBulk(path.join(ROOT, 'src', 'rank', 'feedback-bulk.json'));
  assert.equal(single.entries.length, 15);
  assert.equal(total, 15);
  assert.equal(bulk.length, 15);
  assert.equal(rejected.length, 0);
  // The two files carry the same decisions (bulk adds date + reason).
  assert.deepEqual(
    bulk.map((e) => e.id).sort(),
    single.entries.map((e) => e.id).sort(),
  );
  assert.deepEqual(
    single.entries.map((e) => e.id),
    ['FB-001', 'FB-002', 'FB-003', 'FB-004', 'FB-005', 'FB-006', 'FB-007', 'FB-008', 'FB-009', 'FB-010', 'FB-011', 'FB-012', 'FB-013', 'FB-014', 'FB-015'],
  );
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', 'manifest.json'), 'utf8'));
  const byFile = new Map(manifest.fixtures.map((fx) => [fx.file || fx.project, fx]));
  for (const e of bulk) {
    assert.ok(e.reviewer && e.source && e.date && e.fixture && e.correctState, `FB ${e.id} carries provenance`);
    const fx = byFile.get(e.fixture);
    assert.ok(fx, `FB ${e.id} fixture ${e.fixture} is in the manifest`);
    // The decision must agree with the fixture's own label — a
    // conflicting entry is rejected by learnFromFeedback, never applied.
    assert.deepEqual(fx.originStates, [e.correctState], `FB ${e.id} correctState must match the manifest label for ${e.fixture}`);
  }
  // The v16 additions and what they cite — each is a recorded review,
  // not a fabricated decision.
  const byId = new Map(bulk.map((e) => [e.id, e]));
  assert.equal(byId.get('FB-007').source, 'rank:report v14 (PHASE_REPORT.md v14)');
  assert.equal(byId.get('FB-008').source, 'K-013');
  assert.equal(byId.get('FB-009').source, 'K-013');
  assert.equal(byId.get('FB-010').source, 'K-014');
  for (const id of ['FB-011', 'FB-014']) {
    assert.equal(byId.get(id).source, 'K-038');
    assert.equal(byId.get(id).correctState, 'UNKNOWN');
  }
  // v17: FB-012/013/015 were re-reviewed — their evidence is in the
  // file (string-literal constructor bodies, call-site-bound key), so
  // the decisions changed; the source is still the K-038 gap review.
  for (const id of ['FB-012', 'FB-013', 'FB-015']) {
    assert.equal(byId.get(id).source, 'K-038');
    assert.ok(byId.get(id).reviewer.startsWith('v17 re-review'), `FB ${id} records the v17 re-review`);
  }
  assert.equal(byId.get('FB-012').correctState, 'EXACT_ORIGIN_VALIDATION');
  assert.equal(byId.get('FB-013').correctState, 'NO_ORIGIN_ACCESS_OBSERVED');
  assert.equal(byId.get('FB-015').correctState, 'EXACT_ORIGIN_VALIDATION');
});

// ---------------------------------------------------------------------------
// (5) Quote discipline — every quote verbatim with section numbers.
// ---------------------------------------------------------------------------

test('v16 quotes: the audit script passes on the committed tree (0 failures)', () => {
  const { audit } = require('../scripts/quote-audit');
  const record = audit();
  assert.equal(record.failed.length, 0, `quote audit must have 0 failures, got ${JSON.stringify(record.failed.slice(0, 3))}`);
  assert.ok(record.counts.verified >= 60, `expected a real verified set, got ${record.counts.verified}`);
  // UNVERIFIED spans exist by design (sources with no local text) —
  // they are listed, never failed. A zero unverified count would mean
  // the audit was not looking.
  assert.ok(record.counts.unverified > 0, 'unverified spans must be listed, not hidden');
  // The committed record agrees with a fresh run.
  const committed = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'quote-audit-v16.json'), 'utf8'));
  assert.equal(committed.counts.failed, 0);
  assert.equal(committed.counts.verified, record.counts.verified);
  assert.equal(committed.counts.unverified, record.counts.unverified);
});

test('v16 quotes: K-121 and K-348 quote the RFCs verbatim, with correct sections, against the local source texts', () => {
  const norm = (s) => s.replace(/\u00a0/g, ' ').replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim();
  const k = JSON.parse(fs.readFileSync(path.join(ROOT, 'knowledge', 'knowledge.json'), 'utf8'));
  const items = Array.isArray(k) ? k : k.items || k.knowledge || [];
  const rfc10017 = norm(fs.readFileSync(path.join(ROOT, 'knowledge', 'sources', 'rfc10017.txt'), 'utf8'));
  const rfc9700 = norm(fs.readFileSync(path.join(ROOT, 'knowledge', 'sources', 'rfc9700.txt'), 'utf8'));
  const k121 = items.find((i) => i.id === 'K-121');
  assert.equal(k121.version, 3);
  assert.ok(rfc10017.includes('both the initiator origin and receiver origin of a postMessage MUST be verified'), 'K-121 quote 1 must be verbatim in RFC 10017');
  assert.ok(rfc10017.includes('6.3.3.3. Security of In-Browser Communication Flows'), 'the quote must sit in §6.3.3.3');
  assert.ok(!rfc10017.includes('targetOrigin') && !rfc10017.includes('receiving origin'), 'RFC 10017 contains neither word (v15 C1)');
  assert.ok(rfc9700.includes('Wildcard origins like "*" in postMessage MUST NOT be used'), 'K-121 quote 2 must be verbatim in RFC 9700');
  assert.match(k121.pattern, /RFC 9700 §4\.17\.2/);
  const k348 = items.find((i) => i.id === 'K-348');
  assert.equal(k348.version, 2);
  const q = k348.pattern.match(/\u2018([^\u2019]+)\u2019/)[1];
  assert.ok(rfc10017.includes(norm(q)), 'K-348 must quote the RFC 10017 sentence verbatim');
  assert.ok(rfc10017.includes('6.3.3.2. Client Impersonation'), 'the sentence must sit in §6.3.3.2, not §6.3.3.2.1');
  assert.ok(!/§6\.3\.3\.2\.1/.test(k348.pattern), 'the wrong section must not survive');
  // The draft-17 parallel is in §7.3.2, not §7 (verified by hand in
  // v16 — the audit lists bare parenthetical refs as unverified).
  // The draft sentence is line-wrapped mid-word ("browser-\nbased"),
  // so check it ellipsis-aware via the audit's own verbatimIn.
  const { verbatimIn } = require('../scripts/quote-audit');
  const draft = norm(fs.readFileSync(path.join(ROOT, 'knowledge', 'sources', 'draft-ietf-oauth-v2-1-17.txt'), 'utf8'));
  assert.ok(draft.includes('7.3.2. Impersonation of Browser-Based Applications'), 'draft-17 §7.3.2 must exist');
  assert.ok(verbatimIn('an exact match may be accepted by authorization servers as proof of identity of a browser-\u2026based application for the purpose of deciding whether to process an authorization request automatically when a previous request for the same client_id has already been approved', draft).ok, 'the draft parallel sentence must exist in §7.3.2');
});

test('v16 quotes: K-123 dates verified against the draft header; K-516 no longer presents harvester phrasing as a quote', () => {
  const k = JSON.parse(fs.readFileSync(path.join(ROOT, 'knowledge', 'knowledge.json'), 'utf8'));
  const items = Array.isArray(k) ? k : k.items || k.knowledge || [];
  const k123 = items.find((i) => i.id === 'K-123');
  assert.equal(k123.version, 2);
  const header = fs.readFileSync(path.join(ROOT, 'knowledge', 'sources', 'draft-ietf-oauth-v2-1-17.txt'), 'utf8').split('\n').slice(0, 15).join('\n');
  assert.ok(/31 October 2026/.test(header), 'draft-17 header must be dated 31 October 2026');
  assert.ok(/Expires: 4 May 2027/.test(header), 'draft-17 must expire 4 May 2027');
  const k516 = items.find((i) => i.id === 'K-516');
  assert.equal(k516.version, 2);
  assert.ok(!/["\u201c]no KB-JWT was offered["\u201d]/.test(k516.pattern), 'the harvester phrasing must not be in quotation marks');
  assert.match(k516.pattern, /RFC 9901 §§7\.3, 9\.5/);
});
