'use strict';
// v17 — (a) sound resolutions for 3 of the 5 gap fixtures (120, 195, 336),
// (b) guard-aware sink classification re-verified: no residual app FP on
// 337. Every assertion is against real measured content. The 2 remaining
// gaps (14, 331) stay UNKNOWN by design — their evidence is not in the
// file, and no answer is invented for them.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FX = (p) => path.join(ROOT, 'fixtures', p);

const { analyzeFile, analyzeSource } = require('../src/analyze');
const { scanDirectory } = require('../src/scan');

const states = (r) => r.originAnalyses.map((o) => o.state);

// ---- (a1) Function-constructor fixtures resolve from the literal body ----

test('v17 gap 120: Function-constructor body with an exact-origin guard resolves EXACT', () => {
  const r = analyzeFile(FX('120-function-constructor.js'));
  assert.equal(r.listeners.length, 1);
  assert.deepEqual(states(r), ['EXACT_ORIGIN_VALIDATION']);
  assert.equal(r.listeners[0].callback.kind, 'function-constructor');
  assert.equal(r.listeners[0].callback.resolution, 'EXACTLY_RESOLVED');
  // The sink snippet comes from the parsed body, not from a sliced file offset.
  assert.equal(r.listeners[0].sinks[0].snippet, 'document.body.innerHTML = event.data.html');
});

test('v17 gap 195: Function-constructor body with no origin access resolves NO_ORIGIN (data only)', () => {
  const r = analyzeFile(FX('195-function-constructor-unknown.js'));
  assert.equal(r.listeners.length, 1);
  assert.deepEqual(states(r), ['NO_ORIGIN_ACCESS_OBSERVED']);
  assert.equal(r.listeners[0].callback.kind, 'function-constructor');
  assert.equal(r.listeners[0].callback.resolution, 'EXACTLY_RESOLVED');
});

test('v17 Function constructor: inline new Function / bare Function() resolve; non-literal or unparseable stays UNKNOWN', () => {
  const guarded = "if (event.origin !== 'https://app.example.com') return; document.body.innerHTML = event.data.html;";
  const inline = analyzeSource({ content: `window.addEventListener('message', new Function('event', ${JSON.stringify(guarded)}));`, filePath: 't.js' });
  assert.deepEqual(states(inline), ['EXACT_ORIGIN_VALIDATION']);
  const bare = analyzeSource({ content: `window.addEventListener('message', Function('event', ${JSON.stringify(guarded)}));`, filePath: 't.js' });
  assert.deepEqual(states(bare), ['EXACT_ORIGIN_VALIDATION']);
  // Body from a variable, not a literal: the code is not in the file as a
  // literal, so there is nothing sound to parse — UNKNOWN, never guessed.
  const dynamic = analyzeSource({ content: `const body = ${JSON.stringify(guarded)}; const fn = new Function('event', body); window.addEventListener('message', fn);`, filePath: 't.js' });
  assert.deepEqual(states(dynamic), ['UNKNOWN']);
  // Unparseable body literal: a parse failure is not evidence for any state.
  const broken = analyzeSource({ content: `const fn = new Function('event', 'if (event.origin === '); window.addEventListener('message', fn);`, filePath: 't.js' });
  assert.deepEqual(states(broken), ['UNKNOWN']);
});

test('v17 Function constructor: alias and reassignment still resolve; a shadowed Function binding stays UNKNOWN', () => {
  const guarded = "if (event.origin !== 'https://app.example.com') return; document.body.innerHTML = event.data.html;";
  const aliased = analyzeSource({ content: `const fn = new Function('event', ${JSON.stringify(guarded)}); const h = fn; window.addEventListener('message', h);`, filePath: 't.js' });
  assert.deepEqual(states(aliased), ['EXACT_ORIGIN_VALIDATION']);
  const reassigned = analyzeSource({ content: `let fn; fn = new Function('event', ${JSON.stringify(guarded)}); window.addEventListener('message', fn);`, filePath: 't.js' });
  assert.deepEqual(states(reassigned), ['EXACT_ORIGIN_VALIDATION']);
  // A same-file function named Function shadows the global constructor —
  // the expression may not be the constructor at all, so UNKNOWN.
  const shadowed = analyzeSource({ content: `function Function() {} const fn = new Function('event', ${JSON.stringify(guarded)}); window.addEventListener('message', fn);`, filePath: 't.js' });
  assert.deepEqual(states(shadowed), ['UNKNOWN']);
});

// ---- (a2) Map.get with a call-site-bound key ----

test('v17 gap 336: Map.get(key) bound at pick(\'message\') resolves EXACT', () => {
  const r = analyzeFile(FX('336-map-get-unknown-key.js'));
  assert.equal(r.listeners.length, 1);
  assert.deepEqual(states(r), ['EXACT_ORIGIN_VALIDATION']);
  assert.equal(r.listeners[0].callback.kind, 'map-get-callsite');
  assert.equal(r.listeners[0].callback.resolution, 'EXACTLY_RESOLVED');
});

test('v17 Map.get call-site: same key at every site resolves; different keys give one candidate listener each', () => {
  const table = `const handlers = new Map([
    ['a', (event) => { if (event.origin !== 'https://app.example.com') return; document.body.innerHTML = event.data.html; }],
    ['b', (event) => { document.body.innerHTML = event.data.html; }]
  ]);
  function pick(key) { window.addEventListener('message', handlers.get(key)); }`;
  const same = analyzeSource({ content: `${table}\npick('a');\npick('a');`, filePath: 't.js' });
  assert.equal(same.listeners.length, 1);
  assert.deepEqual(states(same), ['EXACT_ORIGIN_VALIDATION']);
  const split = analyzeSource({ content: `${table}\npick('a');\npick('b');`, filePath: 't.js' });
  assert.equal(split.listeners.length, 2);
  assert.deepEqual(states(split).sort(), ['EXACT_ORIGIN_VALIDATION', 'NO_ORIGIN_ACCESS_OBSERVED']);
  assert.ok(split.listeners.every((l) => l.callback.resolution === 'PARTIALLY_RESOLVED'), 'distinct handlers are candidates, not collapsed');
});

test('v17 Map.get call-site: non-literal arg, missing key, no call site, reassigned param, and default param', () => {
  const table = `const handlers = new Map([
    ['message', (event) => { if (event.origin !== 'https://app.example.com') return; document.body.innerHTML = event.data.html; }]
  ]);
  function pick(key) { window.addEventListener('message', handlers.get(key)); }`;
  const dynamic = analyzeSource({ content: `${table}\nconst k = 'message';\npick(k);`, filePath: 't.js' });
  assert.deepEqual(states(dynamic), ['UNKNOWN'], 'a variable key is not a literal — never guessed');
  const missing = analyzeSource({ content: `${table}\npick('nope');`, filePath: 't.js' });
  assert.deepEqual(states(missing), ['UNKNOWN'], 'a key with no table entry resolves to nothing');
  const neverCalled = analyzeSource({ content: table, filePath: 't.js' });
  assert.deepEqual(states(neverCalled), ['UNKNOWN'], 'no call site means no binding to read');
  const reassigned = analyzeSource({ content: `const handlers = new Map([
    ['message', (event) => { if (event.origin !== 'https://app.example.com') return; document.body.innerHTML = event.data.html; }]
  ]);
  function pick2(key) { key = 'message'; window.addEventListener('message', handlers.get(key)); }\npick2('nope');`, filePath: 't.js' });
  assert.deepEqual(states(reassigned), ['UNKNOWN'], 'a reassigned parameter voids the call-site value');
  const withDefault = analyzeSource({ content: `const handlers2 = new Map([
    ['message', (event) => { if (event.origin !== 'https://app.example.com') return; document.body.innerHTML = event.data.html; }]
  ]);
  function pickD(key = 'message') { window.addEventListener('message', handlers2.get(key)); }\npickD();`, filePath: 't.js' });
  assert.deepEqual(states(withDefault), ['EXACT_ORIGIN_VALIDATION'], 'a literal default supplies the missing argument');
});

// ---- (a3) The 2 remaining gaps stay UNKNOWN — no evidence in the file ----

test('v17 remaining gaps: 14 (undefined callback) and 331 (factory returns an undefined call) stay UNKNOWN', () => {
  for (const f of ['14-unresolved-callback.js', '331-factory-call-unknown.js']) {
    const r = analyzeFile(FX(f));
    assert.equal(r.listeners.length, 1, `${f}: the registration itself is real`);
    assert.ok(r.originAnalyses.some((o) => o.state === 'UNKNOWN'), `${f} keeps an UNKNOWN origin state`);
    assert.equal(r.listeners[0].callback.resolution, 'UNKNOWN');
  }
});

// ---- (b) Guard-aware sink classification: no residual FP on 337 ----

test('v17 guard-aware sink: 337 bundle still reports 0 app leaks (18 library) and the guarded app sink survives as a non-leak', () => {
  const scan = scanDirectory(FX('337-real-bundle-react'));
  assert.equal(scan.totals.taintLeaks, 18);
  assert.equal(scan.taintAttribution.app, 0, 'no residual app-code FP leak');
  assert.equal(scan.taintAttribution.library, 18);
  assert.equal(scan.taintAttribution.unknown, 0);
  // Per-file analysis: the app listener's innerHTML sink is a guarded-sink
  // non-leak, still visible with its guard evidence — never dropped.
  const bundle = analyzeFile(FX('337-real-bundle-react/bundle.js'));
  const guarded = (bundle.taint.nonLeaks || []).filter((n) => n.kind === 'guarded-sink');
  assert.equal(guarded.length, 1);
  assert.match(guarded[0].reason, /EXACT_ORIGIN_VALIDATION/);
  // The readable source agrees: exact-origin listener, zero leaks.
  const src = analyzeFile(FX('real-bundles-src/react-app/src/main.jsx'));
  assert.deepEqual(states(src), ['EXACT_ORIGIN_VALIDATION']);
  assert.equal((src.taint.leaks || []).length, 0);
});

// ---- (c) Embedding ranker adopted as the DEFAULT ranker ----
// User-approved 2026-12-08. The old deterministic-feature ranker stays
// available as an opt-out (OAUTH_RANKER=deterministic) and as the
// fallback when the weights are not provisioned. HYPOTHESIS_ONLY:
// the default ranker ranks, never decides a finding.
const fs = require('node:fs');
const os = require('node:os');
const embRank = require('../src/rank/embedding-rank');
const { rankSimilar } = require('../src/rank/rank');
const {
  RANKER_ENV, RANKER_EMBEDDING, RANKER_DETERMINISTIC,
  resolveDefaultRanker, rankSimilarDefault,
} = require('../src/rank/default-ranker');

const provisioned = embRank.weightsPresent(embRank.defaultModelDir()) &&
  fs.existsSync(embRank.runtimeEntry(embRank.defaultRuntimeDir()));
const tmpdir = (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

test('v17 default ranker: embedding when provisioned and no opt-out', { skip: !provisioned }, () => {
  const r = resolveDefaultRanker({ env: {} });
  assert.equal(r.name, RANKER_EMBEDDING, 'default is the embedding ranker when provisioned');
  assert.equal(r.source, 'default');
  const explicit = resolveDefaultRanker({ env: { [RANKER_ENV]: 'embedding' } });
  assert.equal(explicit.name, RANKER_EMBEDDING);
  assert.equal(explicit.source, 'default');
});

test('v17 default ranker: OAUTH_RANKER=deterministic opts out, even when provisioned', () => {
  const r = resolveDefaultRanker({ env: { [RANKER_ENV]: 'deterministic' } });
  assert.equal(r.name, RANKER_DETERMINISTIC, 'opt-out selects the old deterministic-feature ranker');
  assert.equal(r.source, 'opt-out');
  assert.ok(r.reason.includes('OAUTH_RANKER=deterministic'), 'reason names the opt-out flag');
});

test('v17 default ranker: unprovisioned weights fall back to deterministic', () => {
  const empty = tmpdir('v17-emb-empty-');
  try {
    const r = resolveDefaultRanker({ env: {}, modelDir: empty, runtimeDir: empty });
    assert.equal(r.name, RANKER_DETERMINISTIC, 'no weights means the deterministic-feature ranker');
    assert.equal(r.source, 'fallback');
    assert.ok(r.reason.includes('provision-embedding.sh'), 'fallback reason names the provisioning step');
    // The opt-out still wins over the fallback (same ranker, opt-out source).
    const optOut = resolveDefaultRanker({ env: { [RANKER_ENV]: 'deterministic' }, modelDir: empty, runtimeDir: empty });
    assert.equal(optOut.source, 'opt-out');
  } finally {
    fs.rmSync(empty, { recursive: true, force: true });
  }
});

test('v17 default ranker: an unknown OAUTH_RANKER value throws, never silently changes the ranker', () => {
  assert.throws(() => resolveDefaultRanker({ env: { [RANKER_ENV]: 'minilm' } }), /not a known ranker/, 'typo in the flag must fail loudly');
  assert.throws(() => resolveDefaultRanker({ env: { [RANKER_ENV]: '' } }), /not a known ranker/);
});

test('v17 default ranker: dispatcher uses the deterministic ranker on opt-out', () => {
  const index = [
    { fixture: 'a.js', state: 'EXACT_ORIGIN_VALIDATION', features: { hasExact: 1, originRead: 1 } },
    { fixture: 'b.js', state: 'NO_ORIGIN_ACCESS_OBSERVED', features: { hasExact: 0, originRead: 0 } },
  ];
  return rankSimilarDefault({
    queryText: 'window.addEventListener("message", (e) => { if (e.origin === "https://a.example") {} });',
    features: { hasExact: 1, originRead: 1 }, index, embeddingEntries: [], k: 1,
    env: { [RANKER_ENV]: 'deterministic' },
  }).then(({ ranker, results }) => {
    assert.equal(ranker.name, RANKER_DETERMINISTIC);
    assert.equal(ranker.source, 'opt-out');
    assert.deepEqual(results, rankSimilar({ features: { hasExact: 1, originRead: 1 }, index, k: 1 }),
      'opt-out path returns exactly the old deterministic ranking');
  });
});

test('v17 default ranker: dispatcher uses the embedding ranker by default when provisioned', { skip: !provisioned }, async () => {
  const entries = [
    { fixture: 'exact.js', state: 'EXACT_ORIGIN_VALIDATION', content: 'window.addEventListener("message", (e) => { if (e.origin === "https://trusted.example") { handle(e.data); } });' },
    { fixture: 'none.js', state: 'NO_ORIGIN_ACCESS_OBSERVED', content: 'window.addEventListener("message", (e) => { console.log("hello world, no origin check at all"); });' },
    { fixture: 'wild.js', state: 'ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED', content: 'window.addEventListener("message", (e) => { document.body.innerHTML = e.data.html; });' },
  ];
  const { ranker, results } = await rankSimilarDefault({
    queryText: 'window.addEventListener("message", (e) => { if (e.origin === "https://trusted.example") { handle(e.data); } });',
    features: { hasExact: 1, originRead: 1 },
    index: [{ fixture: 'exact.js', state: 'EXACT_ORIGIN_VALIDATION', features: { hasExact: 1, originRead: 1 } }],
    embeddingEntries: entries, k: 3, env: {},
  });
  assert.equal(ranker.name, RANKER_EMBEDDING, 'default dispatcher uses the embedding ranker');
  assert.equal(ranker.source, 'default');
  assert.equal(results.length, 3, 'top-k returns k results');
  assert.equal(results[0].fixture, 'exact.js', 'the near-identical source ranks first by embedding similarity');
  assert.ok(results[0].similarity > results[1].similarity, 'results are sorted best-first');
  for (const r of results) assert.ok(r.similarity >= -1.000001 && r.similarity <= 1.000001, `cosine similarity in [-1, 1] (float epsilon allowed): ${r.similarity}`);
});

test('v17 default ranker: committed embedding record pins the fresh v17 re-measurement — updated by v18 to the fresh v18 re-measurement', () => {
  const record = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'rank', 'embedding-v12.json'), 'utf8'));
  // Filename is historical (v12); contents are the fresh v18 run:
  // npm run rank:embedding + npm run rank:embedding -- --generated.
  assert.equal(record.handwritten.entries, 266);
  assert.equal(record.handwritten.looCorrect, '227/266');
  assert.equal(record.handwritten.heldOutCorrect, '47/54');
  assert.ok(Math.abs(record.handwritten.cvMean - 0.857) < 0.005, `hand-written CV ${record.handwritten.cvMean}`);
  assert.equal(record.fullCorpus.entries, 1354);
  assert.equal(record.fullCorpus.looCorrect, '1183/1354');
  assert.equal(record.fullCorpus.heldOutCorrect, '249/271');
  assert.ok(Math.abs(record.fullCorpus.cvMean - 0.910) < 0.005, `full-corpus CV ${record.fullCorpus.cvMean}`);
  for (const subset of [record.handwritten, record.fullCorpus]) {
    assert.equal(subset.model, 'Xenova/all-MiniLM-L6-v2');
    assert.ok(subset.note.startsWith('HYPOTHESIS_ONLY'), 'ranker stays hypothesis-only');
  }
  const report = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'rank', 'report.json'), 'utf8'));
  assert.equal(report.version, '18.0.0');
  assert.equal(report.largerModelDecision.embeddingAdopted, true, 'report records the v17 adoption');
  assert.equal(report.largerModelDecision.embeddingDefault.handwritten.looCorrect, '227/266');
  assert.equal(report.largerModelDecision.embeddingDefault.fullCorpus.looCorrect, '1183/1354');
});
