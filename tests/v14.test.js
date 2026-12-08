'use strict';
// v14 — HTML report v2 tests. Every assertion is against real generated
// content (live taint analysis, recorded tracer sessions, live checklist
// evaluation, cross-check numbers read from docs/cross-check-v13.json) —
// never the mere existence of the file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { analyzeFile } = require('../src/analyze');
const { scanDirectory } = require('../src/scan');
const { generateReport, buildTaintGraphModel, leakPathNodeIds } = require('../src/report/generate');

const ROOT = path.join(__dirname, '..');
const SESSIONS_FILE = path.join(ROOT, 'src', 'runtime', 'demo-sessions.json');

// ---- taint-graph model (unit level, no browser) ----
test('v14 taint graph model: wildcard-send leak path maps to hop + sink + leak nodes with file:line', () => {
  const r = analyzeFile(path.join(ROOT, 'fixtures', 'taint', '01-wildcard-send.js'));
  const m = buildTaintGraphModel(r.taint, '01-wildcard-send.js');
  assert.equal(m.summary.leaks, 1);
  assert.equal(m.leaks.length, 1);
  assert.equal(m.leaks[0].kind, 'wildcard-send');
  assert.deepEqual(m.leaks[0].labels, ['code']);
  assert.equal(m.leaks[0].loc, '01-wildcard-send.js:5:2');
  // Hop path: assignment @ 4:8, sink @ 5:2 (file:line per hop, real data).
  assert.equal(m.leaks[0].path.length, 2);
  assert.equal(m.leaks[0].path[0].kind, 'assignment');
  assert.equal(m.leaks[0].path[0].loc, '01-wildcard-send.js:4:8');
  assert.equal(m.leaks[0].path[1].kind, 'sink');
  assert.equal(m.leaks[0].path[1].loc, '01-wildcard-send.js:5:2');
  // Highlight mapping: both hops, the sink node and the leak node.
  const ids = m.leaks[0].pathNodeIds;
  assert.ok(ids.includes('taint-hop:0'), `hop 0 in path: ${ids}`);
  assert.ok(ids.includes('taint-hop:1'), `hop 1 (sink hop) in path: ${ids}`);
  assert.ok(ids.includes('taint-sink:0'), `sink node in path: ${ids}`);
  assert.ok(ids.includes('taint-leak:0'), `leak node in path: ${ids}`);
  // Graph edges are the analyser's recorded order, not invented.
  assert.ok(m.edges.some((e) => e.from === 'taint-source:0' && e.to === 'taint-hop:0'));
  assert.ok(m.edges.some((e) => e.from === 'taint-sink:0' && e.to === 'taint-leak:0' && e.kind === 'SINK_IS_LEAK'));
});

test('v14 taint graph model: receipt leak has an empty hop path and attaches to the source node', () => {
  const r = analyzeFile(path.join(ROOT, 'fixtures', 'taint', '03-unguarded-receipt.js'));
  const m = buildTaintGraphModel(r.taint, '03-unguarded-receipt.js');
  assert.equal(m.leaks.length, 1);
  assert.equal(m.leaks[0].kind, 'unguarded-listener-receipt');
  assert.deepEqual(m.leaks[0].path, []);
  assert.ok(m.leaks[0].pathNodeIds.includes('taint-source:0'), 'receipt leak highlights the source node');
  assert.ok(m.leaks[0].pathNodeIds.includes('taint-leak:0'), 'receipt leak highlights its leak node');
  assert.ok(m.edges.some((e) => e.from === 'taint-source:0' && e.to === 'taint-leak:0' && e.kind === 'RECEIPT_IS_LEAK'));
  // leakPathNodeIds is exported and agrees with the model.
  assert.deepEqual(leakPathNodeIds(r.taint, r.taint.leaks[0]).sort(), m.leaks[0].pathNodeIds.sort());
});

// ---- recorded tracer sessions (real tracer output, committed) ----
test('v14 recorded demo sessions: real tracer output for taint-leak and popup, redacted, time-ordered', () => {
  assert.ok(fs.existsSync(SESSIONS_FILE), 'demo-sessions.json must exist — run npm run record:demo');
  const sessions = JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8'));
  assert.ok(sessions.generatedAt, 'recording must carry generatedAt');
  for (const flow of ['taint-leak', 'popup']) {
    const f = sessions.flows[flow];
    assert.ok(f, `${flow} must be recorded`);
    assert.ok(Array.isArray(f.timeline) && f.timeline.length > 0, `${flow} timeline must be non-empty`);
    // Time-ordered, seq-numbered, localhost frames only.
    for (let i = 1; i < f.timeline.length; i++) {
      assert.ok(f.timeline[i].tMs >= f.timeline[i - 1].tMs, `${flow} timeline must be time-ordered`);
      assert.equal(f.timeline[i].seq, f.timeline[i - 1].seq + 1, `${flow} seq must be contiguous`);
    }
    for (const e of f.timeline) {
      const url = e.frameUrl || e.url || '';
      assert.ok(!url || url.includes('127.0.0.1') || url.includes('localhost'), `${flow} event frame must be localhost: ${url}`);
    }
    assert.ok(f.timeline.some((e) => e.kind === 'send'), `${flow} must have a send event`);
    assert.ok(f.timeline.some((e) => e.kind === 'invoke'), `${flow} must have an invoke event`);
    assert.equal(f.summary.sends, f.expected.sends, `${flow} sends must match the flow expectation`);
    assert.equal(f.summary.invokes, f.expected.invokes, `${flow} invokes must match the flow expectation`);
    assert.equal(f.sessionObserved, true, `${flow} session must have been observed`);
  }
  assert.equal(sessions.flows['taint-leak'].summary.sends, 2);
  assert.equal(sessions.flows.popup.summary.popups, 1);
  assert.equal(sessions.flows.popup.summary.networkPosts, 1);
  // Redaction: no synthetic credential value in the recorded output.
  const blob = fs.readFileSync(SESSIONS_FILE, 'utf8');
  for (const secret of ['SYNTHETIC_CODE', 'SYNTHETIC_ID_TOKEN', 'SYNTHETIC_ACCESS_TOKEN', 'SYNTHETIC_STATE']) {
    assert.ok(!blob.includes(secret), `recorded sessions must not contain ${secret}`);
  }
});

// ---- generated report: real content in each v2 view ----
test('v14 report v2: interactive taint graph carries the real leak path with file:line', () => {
  const { out } = generateReport({ root: ROOT });
  const html = fs.readFileSync(out, 'utf8');
  assert.ok(html.includes('Taint graph (interactive)'), 'missing taint graph section');
  assert.ok(html.includes('wildcard-send'), 'wildcard-send leak missing from report');
  assert.ok(html.includes('unguarded-listener-receipt'), 'receipt leak missing from report');
  // Hop path with file:line per hop, in the static HTML (not JS-only).
  assert.ok(html.includes('01-wildcard-send.js:4:8'), 'hop file:line 4:8 missing');
  assert.ok(html.includes('01-wildcard-send.js:5:2'), 'hop file:line 5:2 missing');
  // Interactive machinery: embedded analyser JSON + reset control.
  assert.ok(html.includes('class="taint-data"'), 'embedded taint JSON missing');
  assert.ok(html.includes('Reset highlight'), 'graph reset control missing');
  // No external dependencies: no CDN, font or script src.
  assert.ok(!/src="https?:/.test(html), 'report must not load external scripts');
  assert.ok(!/href="https?:/.test(html), 'report must not load external stylesheets/fonts');
});

test('v14 report v2: timeline view carries real recorded tracer events', () => {
  const sessions = JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8'));
  const { out } = generateReport({ root: ROOT });
  const html = fs.readFileSync(out, 'utf8');
  assert.ok(html.includes('Timeline (runtime tracer)'), 'missing timeline section');
  assert.ok(html.includes('Flow: taint-leak'), 'taint-leak flow missing from timeline');
  assert.ok(html.includes('Flow: popup'), 'popup flow missing from timeline');
  // A real send entry from the recorded taint-leak flow (targetOrigin +
  // taint labels), not a placeholder.
  const send = sessions.flows['taint-leak'].timeline.find((e) => e.kind === 'send');
  assert.ok(send, 'recorded taint-leak flow must have a send');
  assert.ok(html.includes(`targetOrigin ${send.targetOrigin}`), 'recorded send targetOrigin missing from timeline');
  assert.ok(html.includes('data-filter="taint-sink"'), 'timeline kind filter missing');
  // Summary counts from the recording, rendered.
  assert.ok(html.includes(`sends ${sessions.flows.popup.summary.sends}`), 'popup send count missing');
});

test('v14 report v2: checklist view carries all DD-01..DD-14 with status, evidence and matrix citations', () => {
  const { out } = generateReport({ root: ROOT });
  const html = fs.readFileSync(out, 'utf8');
  assert.ok(html.includes('Research checklist (Dirty Dance, DD-01..DD-14)'), 'missing checklist section');
  for (let i = 1; i <= 14; i++) {
    const id = `DD-${String(i).padStart(2, '0')}`;
    assert.ok(html.includes(id), `${id} missing from checklist`);
  }
  // Filterable by status.
  assert.ok(html.includes('data-filter="present"'), 'present filter missing');
  assert.ok(html.includes('data-filter="absent"'), 'absent filter missing');
  assert.ok(html.includes('data-filter="partial"'), 'partial-coverage filter missing');
  // Real statuses from the live evaluation on the dirty-leak dir:
  // the gadget items are present, DD-11 is partial coverage.
  assert.ok(html.includes('data-status="present"'), 'no present item rendered');
  assert.ok(html.includes('DD-04'), 'DD-04 missing');
  assert.ok(html.includes('data-coverage="partial"'), 'no partial-coverage item rendered');
  // Matrix citations: 432-combo matrix, with per-item counts.
  assert.ok(html.includes('432 combos'), 'matrix total missing from checklist');
  assert.ok(html.includes('matrix:'), 'matrix citation missing');
  assert.ok(html.includes('PKCE/state:'), 'PKCE/state verdict missing');
});

test('v14 report v2: cross-check view carries the real v13 numbers from docs/cross-check-v13.json', () => {
  const cc = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'cross-check-v13.json'), 'utf8'));
  const { out } = generateReport({ root: ROOT });
  const html = fs.readFileSync(out, 'utf8');
  assert.ok(html.includes('Cross-check (external tools)'), 'missing cross-check section');
  assert.ok(html.includes(String(cc.codeql.findings)), 'CodeQL findings number missing');
  assert.ok(html.includes(String(cc.codeql.missingOriginCheck)), 'CodeQL MissingOriginCheck number missing');
  assert.ok(html.includes(String(cc.semgrep.findings)), 'Semgrep findings number missing');
  assert.ok(html.includes('docs/cross-check-v13.json'), 'cross-check source file must be cited');
});

test('v14 report v2: existing factual content is kept (superset, not replacement)', () => {
  const { out } = generateReport({ root: ROOT });
  const html = fs.readFileSync(out, 'utf8');
  for (const section of ['Application overview', 'Communication explorer', 'Listener explorer', 'Origin / regex explorer', 'Research activity', 'Finding detail']) {
    assert.ok(html.includes(section), `v2 dropped existing section: ${section}`);
  }
  const knowledge = JSON.parse(fs.readFileSync(path.join(ROOT, 'knowledge', 'knowledge.json'), 'utf8'));
  assert.ok(html.includes(knowledge.items[0].id), 'knowledge store missing from v2 report');
});

test('v14 report v2: empty root shows honest empty states for every new view', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'report-v14-empty-'));
  const { out } = generateReport({ root: tmp, outPath: path.join(tmp, 'report.html') });
  const html = fs.readFileSync(out, 'utf8');
  assert.ok(html.includes('Taint graph unavailable'), 'empty taint graph state missing');
  assert.ok(html.includes('No recorded tracer sessions'), 'empty timeline state missing');
  assert.ok(html.includes('Checklist unavailable'), 'empty checklist state missing');
  assert.ok(html.includes('Cross-check numbers unavailable'), 'empty cross-check state missing');
  // No real findings leak into the empty report. (Fixture *filenames*
  // such as 01-wildcard-send.js are labels in the section intro/footer,
  // so assert on the rendered leak-kind markup, not the bare word.)
  assert.ok(!html.includes('<strong>wildcard-send</strong>'), 'empty report must not show real leak kinds');
  assert.ok(!html.includes('<strong>unguarded-listener-receipt</strong>'), 'empty report must not show real leak kinds');
  assert.ok(!html.includes('Flow: taint-leak'), 'empty report must not show recorded flow names');
  assert.ok(!html.includes('432 combos'), 'empty report must not show matrix numbers');
  assert.ok(!html.includes('775'), 'empty report must not show cross-check numbers');
});

// ---- scoped taint (v14) ----
const { analyzeScopedTaint } = require('../src/scoped-taint');
const SCOPED_MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', 'scoped', 'manifest.json'), 'utf8'));

function scopedTarget(fx) {
  return fx.project
    ? analyzeScopedTaint({ dir: path.join(ROOT, 'fixtures', fx.project) })
    : analyzeScopedTaint({ file: path.join(ROOT, 'fixtures', fx.file) });
}

test('v14 scoped taint: every scoped fixture reports its manifest transitions, blocked/contained as labelled', () => {
  assert.equal(SCOPED_MANIFEST.version, '14.0.0');
  for (const fx of SCOPED_MANIFEST.fixtures) {
    const r = scopedTarget(fx);
    const got = r.hops.map((h) => `${h.mechanism}->${h.toScope}`);
    for (const t of fx.transitions) {
      assert.ok(got.includes(`${t.mechanism}->${t.toScope}`),
        `${fx.file || fx.project}: missing transition ${t.mechanism}->${t.toScope} (got ${got.join(', ')})`);
    }
    assert.equal(r.hops.filter((h) => h.blocked).length, fx.blocked,
      `${fx.file || fx.project}: blocked hop count`);
    assert.equal(r.contained, fx.contained,
      `${fx.file || fx.project}: contained flag`);
    assert.equal(r.gaps.filter((g) => g.kind === 'callee-unresolved').length, 0,
      `${fx.file || fx.project}: spurious callee-unresolved gaps: ${JSON.stringify(r.gaps)}`);
  }
});

test('v14 scoped taint: one concrete per-scope hop example — function call carries the code to the popup', () => {
  const r = analyzeScopedTaint({ file: path.join(ROOT, 'fixtures', '391-scoped-function-call.js') });
  const callHop = r.hops.find((h) => h.mechanism === 'call-arg');
  assert.ok(callHop, 'call-arg hop missing');
  assert.equal(callHop.fromScope, 'function:<anonymous>');
  assert.equal(callHop.toScope, 'function:forward');
  assert.deepEqual(callHop.labels, ['code']);
  assert.equal(callHop.loc, '391-scoped-function-call.js:6:2');
  const pmHop = r.hops.find((h) => h.mechanism === 'postMessage');
  assert.ok(pmHop, 'postMessage hop missing');
  assert.equal(pmHop.fromScope, 'function:forward');
  assert.equal(pmHop.toScope, 'popup');
  assert.equal(pmHop.loc, '391-scoped-function-call.js:9:2');
  // Listener attachment map: the listener is attached in module scope,
  // receives the code, is unvalidated, and the code reaches a sink.
  assert.equal(r.listenerMap.length, 1);
  const lm = r.listenerMap[0];
  assert.equal(lm.scope, 'module:391-scoped-function-call.js');
  assert.deepEqual(lm.labels, ['code']);
  assert.equal(lm.validationState, 'NO_ORIGIN_ACCESS_OBSERVED');
  assert.equal(lm.reachesSink, true);
  assert.deepEqual(lm.sinkKinds, ['postMessage']);
  // Graph output: scope nodes for both ends of each hop + edges.
  assert.ok(r.graph.nodes.some((n) => n.kind === 'scope' && n.scope === 'function:forward'));
  assert.ok(r.graph.nodes.some((n) => n.kind === 'scope' && n.scope === 'popup'));
  assert.ok(r.graph.edges.some((e) => e.mechanism === 'call-arg'));
  assert.ok(r.graph.edges.some((e) => e.mechanism === 'postMessage'));
});

test('v14 scoped taint: negatives — validated boundary is BLOCKED, local-only is CONTAINED', () => {
  const blocked = analyzeScopedTaint({ file: path.join(ROOT, 'fixtures', '396-scoped-validated-boundary.js') });
  assert.equal(blocked.hops.length, 1);
  assert.equal(blocked.hops[0].blocked, true);
  assert.equal(blocked.hops[0].toScope, 'window:parent');
  assert.match(blocked.hops[0].reason, /EXACT_ORIGIN_VALIDATION/);
  const contained = analyzeScopedTaint({ file: path.join(ROOT, 'fixtures', '397-scoped-local-only.js') });
  assert.equal(contained.hops.length, 0);
  assert.equal(contained.contained, true);
  assert.equal(contained.listenerMap[0].reachesSink, false);
});

test('v14 scoped taint: worker and service-worker scopes resolve to their script files', () => {
  const worker = analyzeScopedTaint({ dir: path.join(ROOT, 'fixtures', '401-scoped-worker') });
  assert.ok(worker.hops.some((h) => h.mechanism === 'worker-postMessage' && h.toScope === 'worker:worker.js'));
  assert.ok(worker.listenerMap.some((l) => l.scope === 'worker:worker.js' && l.reachesSink === true && l.sinkKinds.includes('fetch')));
  const sw = analyzeScopedTaint({ dir: path.join(ROOT, 'fixtures', '402-scoped-service-worker') });
  assert.ok(sw.hops.some((h) => h.mechanism === 'service-worker-postMessage' && h.toScope === 'service-worker:sw.js'));
  assert.ok(sw.listenerMap.some((l) => l.scope === 'service-worker:sw.js' && l.reachesSink === true));
  const mod = analyzeScopedTaint({ dir: path.join(ROOT, 'fixtures', '400-scoped-module') });
  const onward = mod.hops.find((h) => h.mechanism === 'postMessage' && h.file === 'code.js');
  assert.ok(onward, 'imported callee onward postMessage hop missing');
  assert.equal(onward.resolution, 'PARTIALLY_RESOLVED', 'cross-file param flow must not claim CONFIRMED');
  assert.equal(onward.toScope, 'popup');
});

test('v14 scoped taint: CLI prints the scoped trace and JSON', () => {
  const { execSync } = require('node:child_process');
  const out = execSync('node src/index.js scoped-taint fixtures/395-scoped-window-parent.js', { cwd: ROOT, encoding: 'utf8' });
  assert.ok(out.includes('window:parent'), 'CLI text output must show the window:parent hop');
  assert.ok(out.includes('Listener attachment map'), 'CLI text output must show the listener map');
  const json = JSON.parse(execSync('node src/index.js scoped-taint fixtures/395-scoped-window-parent.js --json', { cwd: ROOT, encoding: 'utf8' }));
  assert.equal(json.hops.length, 1);
  assert.equal(json.hops[0].toScope, 'window:parent');
  assert.equal(json.summary.hops, 1);
});

test('v14 scoped taint: scope helpers — closure is a scope, module is the default', () => {
  const { collectFunctionRanges, scopeAt } = require('../src/scoped-taint');
  const { parseSource } = require('../src/parser');
  const { ast } = parseSource({ content: fs.readFileSync(path.join(ROOT, 'fixtures', '392-scoped-closure-capture.js'), 'utf8'), filePath: '392.js' });
  const ranges = collectFunctionRanges(ast);
  assert.ok(ranges.some((r) => r.kind === 'closure'), 'nested setTimeout callback must be a closure range');
  assert.ok(ranges.some((r) => r.kind === 'function'), 'listener callback must be a function range');
  assert.equal(scopeAt(ranges, { start: { line: 1, column: 0 } }), 'module');
});

// v14 proof-run fix: the scanner only collected .js/.mjs/.cjs, so the
// React .jsx sources were invisible (0 files) while Semgrep found the
// wildcard sends. The Babel parser already enables jsx + typescript;
// only file collection excluded the extensions. These tests pin the fix
// on the real proof-run sources (not benchmark fixtures).
test('v14 proof run: .jsx source is scanned — react-popup-leak', () => {
  const s = scanDirectory('fixtures/proof-run/react-popup-leak/src');
  assert.equal(s.totals.files, 1, 'the .jsx source file must be collected');
  assert.equal(s.totals.listeners, 1, 'one unguarded listener in the source');
  assert.equal(s.totals.senders, 2, 'two wildcard sends in the source');
  const kinds = (s.taintLeaks || []).map((l) => l.kind);
  assert.ok(kinds.includes('wildcard-send'), 'wildcard-send leak must be found in source');
  assert.ok(kinds.includes('url-echo-send'), 'url-echo-send leak must be found in source');
});

test('v14 proof run: .jsx source is scanned — 337 react-app source', () => {
  const s = scanDirectory('fixtures/real-bundles-src/react-app/src');
  assert.equal(s.totals.files, 1, 'main.jsx must be collected');
  assert.equal(s.totals.listeners, 1, 'one exact-origin app listener');
  assert.equal(s.totals.senders, 1, 'one addressed opener send');
  assert.equal(s.totals.taintLeaks, 0, 'no leak in the guarded 337 source');
});

test('v14 proof run: .ts/.tsx files are collected and parsed', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v14-tsx-'));
  try {
    fs.writeFileSync(path.join(dir, 'a.ts'), "window.addEventListener('message', (e: MessageEvent) => { if (e.origin !== 'https://a.example') return; document.body.innerHTML = e.data.html; });\n");
    fs.writeFileSync(path.join(dir, 'b.tsx'), "export function Send() { const code = new URLSearchParams(window.location.search).get('code'); window.opener.postMessage({ code }, '*'); return <div/>; }\n");
    const s = scanDirectory(dir);
    assert.equal(s.totals.files, 2, 'both .ts and .tsx files must be collected');
    assert.equal(s.totals.listeners, 1, 'the .ts listener must be found');
    assert.equal(s.totals.senders, 1, 'the .tsx wildcard send must be found');
    const kinds = (s.taintLeaks || []).map((l) => l.kind);
    assert.ok(kinds.includes('wildcard-send'), 'wildcard-send leak must be found in .tsx');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// v14 gate fix: worker_threads do not inherit the caller's
// setDiskCacheEnabled(false), so the v12 serial-vs-parallel identity test
// failed in the full suite whenever another test file had first cached an
// identical-content file under a different path (the disk cache is keyed
// by content hash; fixture 38 and the generated mutation below share one).
// This test reproduces that collision deterministically: populate the
// cache via the generated file, then run the parallel analyser on
// fixture 38 with the disk cache disabled in the caller — without the
// fix the workers read the cache and the nested filePaths say
// gen-exact-guardToRegexPartial.js; with it they analyse fresh.
test('v14 parallel: workers honour a disabled disk cache (content-hash collision)', async () => {
  const { analyzeFilesParallel } = require('../src/parallel');
  const { setDiskCacheEnabled, clearCache } = require('../src/analyze');
  const gen = path.join(ROOT, 'src', 'harness', 'generated', 'gen-exact-guardToRegexPartial.js');
  const fix38 = path.join(ROOT, 'fixtures', '38-regex-subdomain-trap.js');
  assert.equal(fs.readFileSync(gen, 'utf8'), fs.readFileSync(fix38, 'utf8'), 'precondition: the two files must share content (else the collision does not exist)');
  try {
    setDiskCacheEnabled(true);
    clearCache();
    const { analyzeFile } = require('../src/analyze');
    analyzeFile(gen); // populate the disk-cache entry under the generated path
    clearCache();
    setDiskCacheEnabled(false);
    const out = await analyzeFilesParallel([{ absPath: fix38, filePath: '38-regex-subdomain-trap.js' }], { workers: 2 });
    assert.equal(out.filter((o) => o.error).length, 0, 'no worker errors');
    const s = JSON.stringify(out[0].result);
    assert.ok(!s.includes('gen-exact-guardToRegexPartial.js'), 'nested filePaths must not leak the cached generated-file path');
    assert.ok(s.includes('38-regex-subdomain-trap.js'), 'nested filePaths must name the analysed file');
  } finally {
    setDiskCacheEnabled(true);
  }
});

// v14 semsec integration: the survey's measured-runs top-3 candidate
// (RobustaStudio/semsec, MIT) is wired into the cross-check flow via
// semgrep/rules-extra/ + scripts/cross-check-semsec.js. The live smoke
// test runs the real rules on 3 fixtures and asserts the LOCATOR
// semantics: the no-origin rule fires on the guarded listener too
// (01-exact-origin) and on the unguarded one (02-no-origin) — it is a
// locator, not a verdict — while the wildcard rule fires only on the
// wildcard sender (17-wildcard-sender.js).
test('v14 semsec integration: canonical rules run and behave as locators, not verdicts', () => {
  const { runSemgrep, ruleId } = require('../scripts/cross-check-semsec');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v14-semsec-'));
  try {
    for (const f of ['01-exact-origin.js', '02-no-origin.js', '17-wildcard-sender.js']) {
      fs.copyFileSync(path.join(ROOT, 'fixtures', f), path.join(dir, f));
    }
    const data = runSemgrep(dir);
    const byRule = {};
    for (const r of data.results || []) {
      const id = ruleId(r.check_id);
      byRule[id] = byRule[id] || [];
      byRule[id].push(r.path.split('/').pop());
    }
    const noOrigin = byRule['robusta-vibe-postmessage-no-origin'] || [];
    assert.ok(noOrigin.includes('01-exact-origin.js'), 'no-origin locator must fire on the GUARDED listener too (locator, not verdict)');
    assert.ok(noOrigin.includes('02-no-origin.js'), 'no-origin locator must fire on the unguarded listener');
    const wild = byRule['robusta-vibe-postmessage-wildcard'] || [];
    assert.deepEqual(wild, ['17-wildcard-sender.js'], 'wildcard rule must fire only on the wildcard sender');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// v14 semsec integration: committed cross-check record
// (docs/cross-check-semsec-v14.json, written by
// node scripts/cross-check-semsec.js over the full corpus). Stable
// counts are pinned exactly; the rules whose findings inside the
// minified React bundle vary run to run (see the record's
// nondeterminismNote — four runs measured 1341/1345/1358/1371) are
// pinned as the observed ranges, never as a single invented number.
test('v14 semsec integration: committed record is read and compared, with the accounting closed', () => {
  const rec = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'cross-check-semsec-v14.json'), 'utf8'));
  assert.equal(rec.version, '14.0.0');
  assert.equal(rec.semgrepVersion, '1.188.0');
  assert.equal(rec.corpus.fixtures, 1489);
  assert.equal(rec.corpus.filesWalked, 1582);
  assert.deepEqual(rec.platformTotals, { files: 1582, listeners: 1453, unguardedListeners: 216, wildcardSenders: 339 });
  const c = rec.comparison;
  assert.ok(c.note.includes('LOCATORS, not verdicts'));
  // Stable counts (identical no-origin set in every measured run).
  assert.equal(rec.totals.byRule['robusta-vibe-postmessage-no-origin'], 569);
  assert.equal(rec.totals.byRule['robusta-vibe-localstorage-token'], 3);
  assert.equal(c.noOrigin.locatorHitsUnguarded, 77);
  assert.equal(c.noOrigin.locatorFalsePositivesGuarded, 492);
  assert.equal(c.semsecMisses.length, 139);
  // The accounting closes: every unguarded listener is either hit or missed.
  assert.equal(c.noOrigin.locatorHitsUnguarded + c.semsecMisses.length, rec.platformTotals.unguardedListeners);
  // Volatile counts (minified-bundle variation only): observed ranges.
  assert.ok(rec.totals.byRule['robusta-vibe-postmessage-wildcard'] >= 337 && rec.totals.byRule['robusta-vibe-postmessage-wildcard'] <= 339, `wildcard findings ${rec.totals.byRule['robusta-vibe-postmessage-wildcard']}`);
  assert.ok(rec.totals.byRule['robusta-vibe-dom-innerhtml'] >= 424 && rec.totals.byRule['robusta-vibe-dom-innerhtml'] <= 429, `innerHTML findings ${rec.totals.byRule['robusta-vibe-dom-innerhtml']}`);
  assert.ok(rec.totals.byRule['robusta-vibe-eval-usage'] >= 8 && rec.totals.byRule['robusta-vibe-eval-usage'] <= 18, `eval findings ${rec.totals.byRule['robusta-vibe-eval-usage']}`);
  assert.ok(rec.totals.findings >= 1341 && rec.totals.findings <= 1371, `total findings ${rec.totals.findings}`);
  // Wildcard agreement holds in every run: every finding agrees, every
  // platform sender is covered.
  assert.equal(c.wildcard.agreedWithPlatform, c.wildcard.findings);
  assert.equal(c.wildcard.platformWildcardSendersCovered, c.wildcard.platformWildcardSenders);
  assert.deepEqual(c.wildcard.platformWildcardSendersUncovered, []);
  assert.equal(c.innerHtml.hitsOnUnguardedListeners + c.innerHtml.onGuardedListeners + c.innerHtml.unmatched, c.innerHtml.findings);
});
