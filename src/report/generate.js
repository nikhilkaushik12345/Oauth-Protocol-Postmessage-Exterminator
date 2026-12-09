'use strict';
// Phase 9 — static HTML report generator.
// Reads ONLY real data at runtime: benchmark/results.json, src/harness/gap-report.json,
// knowledge/knowledge.json, fixtures/manifest.json, and live analyzeFile() output for
// four representative fixtures. It must work with 42 fixtures or 80+ — nothing about
// fixture counts is hard-coded. Missing inputs produce honest empty states, never
// invented numbers.
//
// Usage: node src/report/generate.js [--root <project-root>] [--out <path>]
// Default root: two levels up from this file. Default out: <root>/report.html
const fs = require('fs');
const path = require('path');
const { analyzeFile } = require('../analyze');

// Representative fixtures for the live-analysis views. If a fixture is absent
// (e.g. a future manifest change), that view reports the absence instead of failing.
const SAMPLE_FIXTURES = [
  '01-exact-origin.js',
  '02-no-origin.js',
  '15-false-positive-origin-after-sink.js',
  '27-callback-params.js',
];

// Event-breaker showcase: the two-listener fixture — the graph must attach
// each guard/sink/string to the right listener, not its neighbour.
const GRAPH_FIXTURE = '42-two-listeners.js';

// v14 — interactive taint graphs: hand-labelled taint fixtures with real
// leaks, analysed live at report time. Each graph is source -> hops ->
// sink -> leak, with file:line locations from the analyser.
const TAINT_FIXTURES = [
  '01-wildcard-send.js',
  '03-unguarded-receipt.js',
];

// v14 — recorded runtime tracer sessions (scripts/record-demo-sessions.js).
// The report never launches a browser; it reads the recorded file.
const DEMO_SESSIONS_FILE = path.join('src', 'runtime', 'demo-sessions.json');

// v14 — checklist target: the dirty-leak demo dir (same target the taint
// tests evaluate), so present/absent statuses are real scan evidence.
const CHECKLIST_DIR = path.join('src', 'runtime', 'demo-oauth', 'dirty', 'leak');

// v14 — cross-check numbers, read live from the file, never re-typed.
const CROSS_CHECK_FILE = path.join('docs', 'cross-check-v13.json');

function readJson(filePath) {
  try {
    return { ok: true, data: JSON.parse(fs.readFileSync(filePath, 'utf8')) };
  } catch (err) {
    return { ok: false, error: err.code === 'ENOENT' ? 'file not found' : String(err.message || err) };
  }
}

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmt(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
  return String(n);
}

function fmtPct(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '—';
  return n.toFixed(3);
}

// Build the report model from real inputs. Never throws on missing data.
function buildReportData(root) {
  const results = readJson(path.join(root, 'benchmark', 'results.json'));
  const gap = readJson(path.join(root, 'src', 'harness', 'gap-report.json'));
  const knowledge = readJson(path.join(root, 'knowledge', 'knowledge.json'));
  const manifest = readJson(path.join(root, 'fixtures', 'manifest.json'));

  const samples = SAMPLE_FIXTURES.map((file) => {
    const full = path.join(root, 'fixtures', file);
    if (!fs.existsSync(full)) return { file, ok: false, error: 'fixture file not found' };
    try {
      const r = analyzeFile(full);
      return { file, ok: true, result: r };
    } catch (err) {
      return { file, ok: false, error: String(err.message || err) };
    }
  });

  // Event-breaker graph for the two-listener fixture (live build, never a
  // drawn diagram). A failure leaves an honest empty state, not a gap.
  let eventGraph = null;
  let eventGraphError = null;
  try {
    const graphFull = path.join(root, 'fixtures', GRAPH_FIXTURE);
    if (fs.existsSync(graphFull)) {
      const { buildGraph } = require('../graph');
      eventGraph = buildGraph({ content: fs.readFileSync(graphFull, 'utf8'), filePath: GRAPH_FIXTURE });
    } else {
      eventGraphError = 'fixture file not found';
    }
  } catch (err) {
    eventGraphError = String(err.message || err);
  }

  // ---- v14: interactive taint graphs (live analyzeFile on taint fixtures)
  const taintFixtures = TAINT_FIXTURES.map((file) => {
    const full = path.join(root, 'fixtures', 'taint', file);
    if (!fs.existsSync(full)) return { file, ok: false, error: 'fixture file not found' };
    try {
      const r = analyzeFile(full);
      if (!r.taint || !r.taint.graph) return { file, ok: false, error: 'no taint graph in analysis result' };
      return { file, ok: true, model: buildTaintGraphModel(r.taint, file) };
    } catch (err) {
      return { file, ok: false, error: String(err.message || err) };
    }
  });

  // ---- v14: recorded runtime tracer sessions (real tracer output)
  const sessions = readJson(path.join(root, DEMO_SESSIONS_FILE));

  // ---- v14: derived research checklist on the dirty-leak demo dir
  let checklist = null;
  let checklistError = null;
  try {
    const { scanDirectory } = require('../scan');
    const { evaluateChecklist } = require('../checklist');
    const { buildFullMatrix } = require('../matrix');
    const scan = scanDirectory(path.join(root, CHECKLIST_DIR));
    checklist = evaluateChecklist({ scan, matrix: buildFullMatrix() });
  } catch (err) {
    checklistError = String(err.message || err);
  }

  // ---- v14: external-tool cross-check numbers (v13 file, read live)
  const crossCheck = readJson(path.join(root, CROSS_CHECK_FILE));

  return { root, results, gap, knowledge, manifest, samples, eventGraph, eventGraphError, generatedAt: new Date().toISOString(), taintFixtures, sessions, checklist, checklistError, crossCheck };
}

// ---- v14: taint-graph model (shared by the renderer and the tests) ----
// A leak's `path` entries carry `loc` (not `location`); hop nodes carry
// `location`. Match on kind + start line/column so a click on a leak can
// highlight exactly its hop path. Receipt leaks (unguarded-listener /
// weak-validation receipt) have an empty path and attach straight to the
// source node via the RECEIPT_IS_LEAK edge instead.
function locKey(loc) {
  if (!loc || !loc.start) return null;
  return `${loc.start.line}:${loc.start.column}`;
}

function leakPathNodeIds(taint, leak) {
  const ids = new Set();
  const nodes = (taint.graph && taint.graph.nodes) || [];
  const hops = nodes.filter((n) => n.kind === 'hop');
  for (const step of leak.path || []) {
    const key = locKey(step.loc || step.location);
    const hop = hops.find((h) => h.hopKind === step.kind && locKey(h.location) === key);
    if (hop) ids.add(hop.id);
  }
  // The sink node shares the leak's location for sink leaks.
  const leakKey = locKey(leak.location);
  const sink = nodes.find((n) => n.kind === 'sink' && locKey(n.location) === leakKey);
  if (sink) ids.add(sink.id);
  // Receipt leaks attach to the source node (RECEIPT_IS_LEAK edge).
  if ((leak.path || []).length === 0 && nodes.length) ids.add(nodes[0].id);
  // The leak node itself.
  const leakNode = nodes.find((n) => n.kind === 'leak' && n.leakKind === leak.kind && locKey(n.location) === leakKey);
  if (leakNode) ids.add(leakNode.id);
  else {
    const anyLeak = nodes.find((n) => n.kind === 'leak' && n.leakKind === leak.kind);
    if (anyLeak) ids.add(anyLeak.id);
  }
  return [...ids];
}

function fmtLoc(file, loc) {
  if (!loc || !loc.start) return `${file}:?:?`;
  return `${file}:${loc.start.line}:${loc.start.column}`;
}

// Build the renderable model for one analysed taint fixture: graph nodes
// and edges straight from analyzeTaint, plus per-leak hop paths with
// file:line per hop (rendered server-side, so the path is in the static
// HTML as well as in the interactive SVG).
function buildTaintGraphModel(taint, file) {
  const leaks = (taint.leaks || []).map((l) => {
    const pathSteps = (l.path || []).map((step) => ({
      kind: step.kind,
      var: step.var || null,
      loc: fmtLoc(file, step.loc || step.location),
    }));
    return {
      kind: l.kind,
      labels: l.labels || [],
      loc: fmtLoc(file, l.location),
      path: pathSteps,
      pathNodeIds: leakPathNodeIds(taint, l),
    };
  });
  return {
    file,
    summary: taint.summary || { sources: 0, hops: 0, sinks: 0, leaks: 0 },
    nodes: taint.graph.nodes,
    edges: taint.graph.edges,
    leaks,
    hops: (taint.hops || []).map((h) => ({
      kind: h.kind, var: h.var || null, labels: h.labels || [],
      from: h.from || null, loc: fmtLoc(file, h.location),
    })),
    sources: (taint.sources || []).map((s) => ({
      kind: s.kind, label: s.label, detail: s.detail || null, loc: fmtLoc(file, s.location),
    })),
    sinks: (taint.sinks || []).map((s) => ({
      sink: s.sink, labels: s.labels || [], snippet: s.snippet || null, loc: fmtLoc(file, s.location),
    })),
  };
}

// One real communication path: fixture 01's sender -> parent window -> listener ->
// validation -> guarded operation. Falls back to any sample that has both a sender
// and a listener with a validation, else reports that no complete path exists.
function pickCommunicationPath(samples) {
  for (const s of samples) {
    if (!s.ok) continue;
    const r = s.result;
    const sender = (r.senders || [])[0];
    const listener = (r.listeners || [])[0];
    const oa = listener && (r.originAnalyses || []).find((o) => o.listenerId === listener.id);
    if (sender && listener && oa) {
      return { file: s.file, sender, listener, originAnalysis: oa, parseOk: r.parseOk };
    }
  }
  return null;
}

function stateCounts(rows) {
  const counts = {};
  for (const row of rows || []) {
    for (const st of row.gotStates || []) counts[st] = (counts[st] || 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1]);
}

function renderOverview(data) {
  const res = data.results;
  if (!res.ok) {
    return `<section><h2>Application overview</h2>
<p class="empty">Benchmark results not available — <code>benchmark/results.json</code> is missing (${esc(res.error)}). Run <code>npm run benchmark</code> to generate it. No benchmark numbers are shown because none exist.</p></section>`;
  }
  const r = res.data;
  const manifestCount = data.manifest.ok && Array.isArray(data.manifest.data.fixtures)
    ? data.manifest.data.fixtures.length : null;
  return `<section><h2>Application overview</h2>
<table>
<tr><th>Metric</th><th>Value</th><th>Source</th></tr>
<tr><td>Fixtures in manifest</td><td>${manifestCount == null ? 'manifest unreadable' : fmt(manifestCount)}</td><td>fixtures/manifest.json</td></tr>
<tr><td>Fixtures benchmarked</td><td>${fmt(r.fixtures)}</td><td>benchmark/results.json</td></tr>
<tr><td>Passed</td><td>${fmt(r.passed)} / ${fmt(r.fixtures)}</td><td>benchmark/results.json</td></tr>
<tr><td>Failed</td><td>${(r.failed || []).length ? esc(r.failed.join(', ')) : 'none'}</td><td>benchmark/results.json</td></tr>
<tr><td>Listener precision</td><td>${fmtPct(r.listener && r.listener.precision)} (tp=${fmt(r.listener && r.listener.tp)} fp=${fmt(r.listener && r.listener.fp)} fn=${fmt(r.listener && r.listener.fn)})</td><td>benchmark/results.json</td></tr>
<tr><td>Listener recall</td><td>${fmtPct(r.listener && r.listener.recall)}</td><td>benchmark/results.json</td></tr>
<tr><td>Sender precision</td><td>${fmtPct(r.sender && r.sender.precision)} (tp=${fmt(r.sender && r.sender.tp)} fp=${fmt(r.sender && r.sender.fp)} fn=${fmt(r.sender && r.sender.fn)})</td><td>benchmark/results.json</td></tr>
<tr><td>Sender recall</td><td>${fmtPct(r.sender && r.sender.recall)}</td><td>benchmark/results.json</td></tr>
<tr><td>Origin classification accuracy</td><td>${fmtPct(r.originClassificationAccuracy)}</td><td>benchmark/results.json</td></tr>
<tr><td>Origin resolution rate</td><td>${fmtPct(r.originResolutionRate)}</td><td>benchmark/results.json</td></tr>
<tr><td>Promotion vs baseline</td><td>${esc(r.promotion || 'unknown')}</td><td>benchmark/results.json</td></tr>
</table>
<p class="note">Scope: synthetic fixtures only. These numbers are not a claim about arbitrary real-world code.</p></section>`;
}

function renderCommunication(data) {
  const p = pickCommunicationPath(data.samples);
  if (!p) {
    return `<section><h2>Communication explorer</h2>
<p class="empty">No complete sender → listener path could be built from the live-analysed sample fixtures (${esc(SAMPLE_FIXTURES.join(', '))}). Either a fixture file is missing or none of the samples contains both a sender and a listener with an origin analysis. Run <code>npm run benchmark</code> and re-check the fixtures.</p></section>`;
  }
  const oa = p.originAnalysis;
  const senderTarget = p.sender.targetOrigin || {};
  const validation = (oa.validations || [])[0];
  const operation = (oa.operations || [])[0];
  return `<section><h2>Communication explorer</h2>
<p>One real path, taken live from fixture <code>${esc(p.file)}</code> via <code>analyzeFile()</code> — not a diagram drawn from the manifest.</p>
<ol class="path">
<li><strong>Sender</strong> — <code>${esc(p.sender.id || 'sender')}</code> posts a message with targetOrigin <code>${esc(senderTarget.expression || senderTarget.value || '?')}</code> (classification: <code>${esc(senderTarget.classification || 'unknown')}</code>)</li>
<li><strong>Target window</strong> — the receiving window's <code>message</code> event (target window is the window the sender posts to; the analyser records the sender's targetOrigin, not a runtime window handle)</li>
<li><strong>Receiver / listener</strong> — <code>${esc(p.listener.id || 'listener')}</code>, callback <code>${esc(p.listener.callback && p.listener.callback.name)}</code> (${esc(p.listener.callback && p.listener.callback.resolution)}), reads: <code>${esc((p.listener.reads || []).map((x) => x.prop).join(', ') || 'none')}</code></li>
<li><strong>Validation</strong> — ${validation ? `origin state <code>${esc(oa.state)}</code>; validation <code>${esc(validation.expression || validation.kind)}</code>` : `origin state <code>${esc(oa.state)}</code>; no validation expression recorded`}</li>
<li><strong>Operation</strong> — ${operation ? `<code>${esc(operation.snippet || operation.kind)}</code> — guarded: <code>${esc(String(operation.validationLinked))}</code>${operation.guardedBy ? ` (guardedBy ${esc(operation.guardedBy)})` : ''}` : 'no operation recorded for this listener'}</li>
</ol>
<p class="note">Limitation: this is static analysis of a synthetic fixture. The analyser cannot observe the runtime window graph; the "target window" step is the sender's declared targetOrigin, not a verified live receiver.</p></section>`;
}

function renderEventGraph(data) {
  if (!data.eventGraph) {
    return `<section><h2>Event-breaker graph</h2>
<p class="empty">Event graph unavailable — ${esc(data.eventGraphError || 'no graph built')}. The graph is built live from ${esc(GRAPH_FIXTURE)} at report time; a build failure is shown here, never as an invented tree.</p></section>`;
  }
  const { renderGraphHtml } = require('../graph');
  return `<section><h2>Event-breaker graph</h2>
<p>Listener → handler → guards → sinks, built live from fixture <code>${esc(GRAPH_FIXTURE)}</code> by the graph engine — two listeners in one file, so the tree proves each guard, string and sink is attached to the right listener. Expand a listener to walk its tree; unresolvable links are explicit UNKNOWN nodes.</p>
${renderGraphHtml(data.eventGraph, null)}
<p class="note">Full graph JSON: <code>node src/index.js graph fixtures/${esc(GRAPH_FIXTURE)} --json</code>; one listener: <code>--listener 0</code> or <code>--listener 1</code>; one sender: <code>--sender 0</code>.</p></section>`;
}

function renderListeners(data) {
  const rows = [];
  for (const s of data.samples) {
    if (!s.ok) {
      rows.push(`<tr><td>${esc(s.file)}</td><td colspan="4" class="empty">analysis failed: ${esc(s.error)}</td></tr>`);
      continue;
    }
    const r = s.result;
    if (!r.listeners || r.listeners.length === 0) {
      rows.push(`<tr><td>${esc(s.file)}</td><td colspan="4">no listeners (senders: ${fmt((r.senders || []).length)})</td></tr>`);
      continue;
    }
    for (const l of r.listeners) {
      const oa = (r.originAnalyses || []).find((o) => o.listenerId === l.id);
      rows.push(`<tr><td>${esc(s.file)}</td><td>${esc(l.id)}</td><td>${esc(l.callback && l.callback.name)} (${esc(l.callback && l.callback.resolution)})</td><td>${esc((l.reads || []).map((x) => x.prop).join(', ') || 'none')}</td><td>${oa ? esc(oa.state) : 'no origin analysis'}</td></tr>`);
    }
  }
  return `<section><h2>Listener explorer</h2>
<p>Listeners found by live <code>analyzeFile()</code> on the sample fixtures. Full per-fixture listener/sender counts are in the benchmark table below.</p>
<table><tr><th>Fixture</th><th>Listener ID</th><th>Callback (resolution)</th><th>Reads</th><th>Origin state</th></tr>${rows.join('')}</table>
${data.results.ok ? `<h3>All fixtures (benchmark)</h3><table><tr><th>Fixture</th><th>Listeners expected / got</th><th>Senders expected / got</th><th>States</th><th>Pass</th></tr>${(data.results.data.rows || []).map((row) => `<tr><td>${esc(row.file)}</td><td>${fmt(row.expectedListeners)} / ${fmt(row.gotListeners)}</td><td>${fmt(row.expectedSenders)} / ${fmt(row.gotSenders)}</td><td>${esc((row.gotStates || []).join(', ') || '—')}</td><td>${row.pass ? 'pass' : 'FAIL'}</td></tr>`).join('')}</table>` : '<p class="empty">Benchmark table unavailable — benchmark/results.json is missing.</p>'}
</section>`;
}

function renderOrigin(data) {
  const counts = data.results.ok ? stateCounts(data.results.data.rows) : [];
  const regexRows = [];
  for (const s of data.samples) {
    if (!s.ok) continue;
    for (const oa of s.result.originAnalyses || []) {
      for (const rx of oa.regexes || []) {
        regexRows.push(`<tr><td>${esc(s.file)}</td><td>${esc(rx.pattern || rx.source || JSON.stringify(rx))}</td><td>${esc(oa.state)}</td></tr>`);
      }
    }
  }
  return `<section><h2>Origin / regex explorer</h2>
${counts.length ? `<h3>Origin-state distribution (benchmark rows)</h3><table><tr><th>Origin state</th><th>Fixtures</th></tr>${counts.map(([st, n]) => `<tr><td>${esc(st)}</td><td>${fmt(n)}</td></tr>`).join('')}</table>` : '<p class="empty">No origin-state distribution available — benchmark/results.json is missing.</p>'}
<h3>Regexes observed in live-analysed samples</h3>
${regexRows.length ? `<table><tr><th>Fixture</th><th>Regex</th><th>Origin state</th></tr>${regexRows.join('')}</table>` : '<p class="empty">No regex validations were observed in the live-analysed sample fixtures. This is a real empty result for these samples, not a missing-data error — regex fixtures (e.g. 04/05/25/26/38) are covered by the benchmark table above.</p>'}
<p class="note">Origin states: EXACT / ALLOWLIST / URL_COMPONENT / HOSTNAME_ONLY / REGEX / INDIRECT / PARTIAL / DEAD_EXACT (v18 — an exact comparison against a literal no serialized origin can ever equal, e.g. :443 or a trailing slash; it guards nothing) / ORIGIN_ACCESSED_NO_VALIDATION / NO_ORIGIN_ACCESS / UNKNOWN. A regex state is never promoted to EXACT, however strict it looks.</p></section>`;
}

function renderResearch(data) {
  const items = data.knowledge.ok && Array.isArray(data.knowledge.data.items) ? data.knowledge.data.items : null;
  const gap = data.gap.ok ? data.gap.data : null;
  return `<section><h2>Research activity</h2>
<h3>Knowledge store (knowledge/knowledge.json)</h3>
${items ? `<table><tr><th>ID</th><th>Category</th><th>Pattern</th><th>Status</th><th>Reviewer</th></tr>${items.map((it) => `<tr><td>${esc(it.id)}</td><td>${esc(it.category)}</td><td>${esc(it.pattern)}</td><td>${esc(it.status)}</td><td>${esc(it.reviewer || '')}</td></tr>`).join('')}</table>` : `<p class="empty">Knowledge store unreadable (${esc(data.knowledge.error)}). No research items shown.</p>`}
<h3>Gap report (src/harness/gap-report.json)</h3>
${gap ? `<p>Generated ${esc(gap.generatedAt || 'unknown')} — benchmark ${fmt(gap.benchmark && gap.benchmark.fixtures)} fixtures, ${fmt(gap.benchmark && gap.benchmark.passed)} passed, promotion ${esc(gap.benchmark && gap.benchmark.promotion)}.</p>
${(gap.perStateAccuracy || []).length ? `<table><tr><th>Origin state</th><th>Accuracy</th><th>Fixtures</th></tr>${gap.perStateAccuracy.map((s) => `<tr><td>${esc(s.state)}</td><td>${fmtPct(s.accuracy)}</td><td>${fmt(s.total)}</td></tr>`).join('')}</table>` : ''}
${(gap.unresolvedQuestions || []).length ? `<h4>Unresolved questions</h4><ul>${gap.unresolvedQuestions.map((q) => `<li>${esc(q.file)}: ${esc(q.reason)}</li>`).join('')}</ul>` : '<p>No unresolved questions recorded.</p>'}
${(gap.recommendedNextSteps || []).length ? `<h4>Recommended next steps</h4><ul>${gap.recommendedNextSteps.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}`
    : `<p class="empty">Gap report unreadable (${esc(data.gap.error)}). Run <code>npm run gap</code> to generate it.</p>`}
</section>`;
}

function renderFindings(data) {
  const blocks = [];
  const benchByFile = {};
  if (data.results.ok) {
    for (const row of data.results.data.rows || []) benchByFile[row.file] = row;
  }
  for (const s of data.samples) {
    const bench = benchByFile[s.file];
    let body;
    if (!s.ok) {
      body = `<p class="empty">Live analysis failed: ${esc(s.error)}. No evidence is shown for this fixture because none was produced.</p>`;
    } else {
      const r = s.result;
      const ev = [];
      for (const l of r.listeners || []) {
        const oa = (r.originAnalyses || []).find((o) => o.listenerId === l.id);
        ev.push(`<li>Listener <code>${esc(l.id)}</code> — callback ${esc(l.callback && l.callback.name)} (${esc(l.callback && l.callback.resolution)}); reads ${esc((l.reads || []).map((x) => x.prop).join(', ') || 'none')}; origin state <code>${esc(oa ? oa.state : 'none')}</code>${oa && oa.reason ? ` — ${esc(oa.reason)}` : ''}</li>`);
        for (const v of (oa && oa.validations) || []) ev.push(`<li>Validation: <code>${esc(v.expression || v.kind)}</code> at line ${fmt(v.location && v.location.start && v.location.start.line)}</li>`);
        for (const op of (oa && oa.operations) || []) ev.push(`<li>Operation: <code>${esc(op.snippet || op.kind)}</code> — guarded=${esc(String(op.validationLinked))}${op.guardKind ? ` (${esc(op.guardKind)})` : ''}</li>`);
      }
      for (const snd of r.senders || []) {
        ev.push(`<li>Sender <code>${esc(snd.id)}</code> — targetOrigin <code>${esc((snd.targetOrigin && (snd.targetOrigin.expression || snd.targetOrigin.value)) || '?')}</code> (${esc(snd.targetOrigin && snd.targetOrigin.classification)})</li>`);
      }
      // Counter-evidence: the analyser's own abstentions / traps.
      const counter = [];
      if (r.parseOk === false) counter.push('Parse failed — findings are incomplete, not absent.');
      if ((r.originAnalyses || []).some((o) => o.state === 'UNKNOWN')) counter.push('At least one listener resolved to UNKNOWN — the analyser abstained rather than guessing.');
      if ((r.originAnalyses || []).some((o) => (o.operations || []).some((op) => !op.validationLinked))) counter.push('At least one operation is unguarded (validationLinked=false) — a validation existing elsewhere in the handler does not protect it.');
      if (s.file.startsWith('15-')) counter.push('Known trap fixture: the origin check exists but runs AFTER the sink, so the operation is unguarded.');
      if (s.file.startsWith('02-')) counter.push('Counter-evidence to any "no listener" claim: the listener exists and sinks event.data to innerHTML with no origin access at all.');
      body = `<ul>${ev.length ? ev.join('') : '<li>No listeners or senders found by the analyser.</li>'}</ul>
<h4>Counter-evidence / limitations</h4><ul>${counter.length ? counter.map((c) => `<li>${esc(c)}</li>`).join('') : '<li>None recorded for this fixture — absence of counter-evidence is not proof of safety.</li>'}</ul>
<p class="note">Benchmark ground truth for this fixture: ${bench ? `listeners ${fmt(bench.expectedListeners)}, senders ${fmt(bench.expectedSenders)}, states ${esc((bench.expectedStates || []).join(', '))}, notes: ${esc(bench.notes || '')}, pass=${bench.pass}` : 'not present in benchmark/results.json (fixture may be newer than the last benchmark run).'}</p>`;
    }
    blocks.push(`<article><h3>${esc(s.file)}</h3>${body}</article>`);
  }
  return `<section><h2>Finding detail (live analysis)</h2>${blocks.join('')}</section>`;
}

// ---- v14: interactive taint graph ----
// The SVG is built client-side from the embedded analyser output (no
// external JS, no CDN). The leak hop path is ALSO rendered server-side
// below the graph, so the file:line path is in the static HTML.
function renderTaintGraph(data) {
  const blocks = [];
  for (const tf of data.taintFixtures) {
    if (!tf.ok) {
      blocks.push(`<article><h3>${esc(tf.file)}</h3><p class="empty">Taint graph unavailable — ${esc(tf.error)}. No graph is drawn from missing data.</p></article>`);
      continue;
    }
    const m = tf.model;
    const json = JSON.stringify(m).replace(/</g, '\\u003c');
    const leakList = m.leaks.length
      ? `<h4>Leaks — click a leak node in the graph to highlight its hop path</h4><ul>${m.leaks.map((l, i) => `<li><strong>${esc(l.kind)}</strong> [${esc(l.labels.join(', '))}] at <code>${esc(l.loc)}</code>${l.path.length ? `<br>hop path: ${l.path.map((s) => `${esc(s.kind)}${s.var ? ` ${esc(s.var)}` : ''} @ <code>${esc(s.loc)}</code>`).join(' → ')}` : '<br>hop path: (receipt leak — attaches straight to the source node, no hops)'}</li>`).join('')}</ul>`
      : '<p>No leaks in this fixture.</p>';
    blocks.push(`<article><h3>${esc(tf.file)}</h3>
<p>Sources ${fmt(m.summary.sources)}, hops ${fmt(m.summary.hops)}, sinks ${fmt(m.summary.sinks)}, leaks ${fmt(m.summary.leaks)} — live <code>analyzeFile()</code> output, not a drawn diagram.</p>
<div class="taint-graph" data-fixture="${esc(tf.file)}">
<div class="graph-toolbar"><button type="button" class="graph-reset">Reset highlight</button><span class="graph-detail">Click a node for detail; click a leak to highlight its full hop path.</span></div>
<svg class="taint-svg" role="img" aria-label="Taint graph for ${esc(tf.file)}"></svg>
<script type="application/json" class="taint-data">${json}</script>
</div>
${leakList}</article>`);
  }
  return `<section><h2>Taint graph (interactive)</h2>
<p>Nodes are sources, hops, sinks and leaks from the live taint analysis; edges are the analyser's recorded flow order. Clicking a leak highlights its full hop path, with file:line per hop.</p>
${blocks.join('')}</section>`;
}

// ---- v14: runtime tracer timeline ----
function timelineDetail(e) {
  if (e.kind === 'send') return `targetOrigin ${e.targetOrigin || '?'}${e.targetOriginWildcard ? ' (WILDCARD)' : ''} keys=${((e.data && e.data.keys) || []).join(',') || 'none'}`;
  if (e.kind === 'invoke') return `origin=${e.origin || '?'} validation=${e.validation || 'unknown'} keys=${((e.data && e.data.keys) || []).join(',') || 'none'}`;
  if (e.kind === 'register') return `message listener${e.via ? ` via ${e.via}` : ''}`;
  if (e.kind === 'taint-sink') return `${e.sinkKind || 'sink'}${e.thirdParty ? ' (third-party)' : ''}`;
  if (e.kind === 'popup') return `${e.url || ''} (opener ${e.openerUrl || ''})`;
  if (e.kind === 'frame') return `${e.url || ''}${e.name ? ` name=${e.name}` : ''}`;
  if (e.kind === 'navigation') return `${e.url || ''}`;
  if (e.kind === 'network-post') return `${e.method || 'POST'} ${e.url || ''}${e.status != null ? ` [${e.status}]` : ''}`;
  return e.kind;
}

function renderTimeline(data) {
  const s = data.sessions;
  if (!s.ok) {
    return `<section><h2>Timeline (runtime tracer)</h2>
<p class="empty">No recorded tracer sessions — <code>src/runtime/demo-sessions.json</code> is missing (${esc(s.error)}). Run <code>npm run record:demo</code> to record the demo flows through the live tracer. No timeline is shown because none was recorded.</p></section>`;
  }
  const flows = s.data.flows || {};
  const names = Object.keys(flows);
  if (!names.length) {
    return `<section><h2>Timeline (runtime tracer)</h2><p class="empty">Recorded sessions file exists but holds no flows (${esc(s.data.generatedAt || 'unknown date')}). Run <code>npm run record:demo</code> to re-record.</p></section>`;
  }
  const kinds = ['send', 'invoke', 'register', 'taint-sink', 'popup', 'frame', 'navigation', 'network-post'];
  const blocks = names.map((name) => {
    const f = flows[name];
    const sum = f.summary || {};
    const rows = (f.timeline || []).map((e) => `<tr data-kind="${esc(e.kind)}"><td>${fmt(e.seq)}</td><td>+${fmt(e.tMs)}ms</td><td>${esc(e.kind)}</td><td>${esc(timelineDetail(e))}</td><td>${esc((e.taint || []).join(', '))}</td><td>${esc(e.frameUrl || e.url || '')}</td></tr>`).join('');
    return `<article><h3>Flow: ${esc(name)}</h3>
<p>Recorded ${esc(s.data.generatedAt || 'unknown')} via ${esc(f.provider || 'cdp')} — sends ${fmt(sum.sends)}, invokes ${fmt(sum.invokes)}, listeners ${fmt(sum.listenersRegistered)}, popups ${fmt(sum.popups)}, network posts ${fmt(sum.networkPosts)}, session observed: ${f.sessionObserved ? 'yes' : 'no'}.</p>
<div class="filter-bar" data-filter-group="timeline-${esc(name)}"><button type="button" data-filter="all" class="filter-btn active">All</button>${kinds.map((k) => `<button type="button" data-filter="${k}" class="filter-btn">${k}</button>`).join('')}</div>
<table class="timeline-table"><tr><th>#</th><th>Time</th><th>Event</th><th>Detail</th><th>Taint labels</th><th>Frame / URL</th></tr>${rows}</table></article>`;
  });
  return `<section><h2>Timeline (runtime tracer)</h2>
<p>Runtime tracer events in order (sends, listener invocations, registrations, navigations, popups, network posts) from real recorded tracer output on the demo flows — localhost only, synthetic credentials, values redacted at record time. Use the filter buttons to isolate one event kind.</p>
${blocks.join('')}</section>`;
}

// ---- v14: derived research checklist ----
function renderChecklist(data) {
  if (!data.checklist) {
    return `<section><h2>Research checklist (Dirty Dance, DD-01..DD-14)</h2>
<p class="empty">Checklist unavailable — ${esc(data.checklistError || 'no checklist computed')}. The checklist is derived live from the engine (scan of ${esc(CHECKLIST_DIR)} + the static dance-break matrix); a failed scan is shown here, never as invented statuses.</p></section>`;
  }
  const c = data.checklist;
  const present = c.items.filter((i) => i.presentInTarget).length;
  const absent = c.items.length - present;
  const partial = c.items.filter((i) => i.coverage === 'partial').length;
  const rows = c.items.map((it) => {
    const status = it.presentInTarget ? 'present' : 'absent';
    const evidence = [
      `fixtures: ${it.evidenceFixtures.join(', ') || 'none'}`,
      it.evidenceDemo ? `demo: ${it.evidenceDemo}` : null,
      ...(it.evidence || []),
      `matrix: ${it.matrixCoverage.count}/${it.matrixCoverage.total} combos${it.matrixCoverage.combos.length ? ` (e.g. ${it.matrixCoverage.combos.slice(0, 3).join(', ')})` : ''}${it.matrixCoverage.note ? ` — ${it.matrixCoverage.note}` : ''}`,
      it.canaryEvidence === null ? 'canary: n/a for this item'
        : !c.summary.canaryObserved ? 'canary: not observed in this run'
        : (it.canaryEvidence || []).length ? `canary: ${it.canaryEvidence.join('; ')}` : 'canary: no observation for this item',
    ].filter(Boolean);
    return `<tr data-status="${status}" data-coverage="${esc(it.coverage)}"><td>${esc(it.id)}</td><td>${esc(it.title)}<br><span class="muted">${esc(it.research)}</span></td><td>${status}</td><td>${esc(it.coverage)}${it.coverageGap ? `<br><span class="muted">GAP: ${esc(it.coverageGap)}</span>` : ''}</td><td><ul>${evidence.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></td></tr>`;
  }).join('');
  return `<section><h2>Research checklist (Dirty Dance, DD-01..DD-14)</h2>
<p>${fmt(present)}/${fmt(c.items.length)} items present in the dirty-leak demo target; coverage full=${fmt(c.summary.fullCoverage)} partial=${fmt(c.summary.partialCoverage)}; matrix ${fmt(c.summary.matrixTotal)} combos (${fmt(c.summary.matrixLeak)} leak), ${fmt(c.summary.itemsWithMatrixCoverage)}/${fmt(c.items.length)} items cite matrix combos; canary ${c.summary.canaryObserved ? 'observed' : 'not observed in this run'}. Each item maps a published technique onto universal-engine capabilities — the engine is the tool, the checklist is the proof it covers the research.</p>
<div class="filter-bar" data-filter-group="checklist"><button type="button" data-filter="all" class="filter-btn active">All (${fmt(c.items.length)})</button><button type="button" data-filter="present" class="filter-btn">Present (${fmt(present)})</button><button type="button" data-filter="absent" class="filter-btn">Absent (${fmt(absent)})</button><button type="button" data-filter="partial" class="filter-btn">Partial coverage (${fmt(partial)})</button></div>
<table class="checklist-table"><tr><th>ID</th><th>Technique</th><th>Status in target</th><th>Coverage</th><th>Evidence and matrix / canary citations</th></tr>${rows}</table>
<p class="note">PKCE/state: ${esc(c.pkceState.verdict)} — ${esc((c.pkceState.evidence || []).join('; '))}</p></section>`;
}

// ---- v14: external-tool cross-check (v13 numbers, read from the file) ----
function renderCrossCheck(data) {
  const cc = data.crossCheck;
  if (!cc.ok) {
    return `<section><h2>Cross-check (external tools)</h2>
<p class="empty">Cross-check numbers unavailable — <code>docs/cross-check-v13.json</code> is missing (${esc(cc.error)}). No external-tool numbers are shown because none were read.</p></section>`;
  }
  const d = cc.data;
  const cq = d.codeql || {};
  const sg = d.semgrep || {};
  const kh = cq.knownHistory || {};
  const notes = [];
  if (kh.fixture74Note) notes.push(kh.fixture74Note);
  if (kh.setMapSwitchNote) notes.push(kh.setMapSwitchNote);
  if (kh.unknownAbstainedNote) notes.push(`${kh.unknownAbstainedNote} (${(kh.unknownAbstainedFixtures || []).join(', ')})`);
  if (cq.missedUnguardedNote) notes.push(`${cq.missedUnguardedNote} (${(cq.missedUnguardedFixtures || []).join(', ')})`);
  if (cq.postMessageStarNote) notes.push(cq.postMessageStarNote);
  if (sg.innerHTML && sg.innerHTML.guardedOnlyNote) notes.push(`Semgrep innerHTML locator: ${sg.innerHTML.guardedOnlyNote}`);
  return `<section><h2>Cross-check (external tools)</h2>
<p>CodeQL and Semgrep run over the same synthetic corpus (v${esc(d.version || '?')}, ${esc(d.date || 'undated')}) — read live from <code>docs/cross-check-v13.json</code>, never re-typed. ${esc(d.scope || '')}</p>
<table>
<tr><th>Tool</th><th>Findings</th><th>Headline</th></tr>
<tr><td>CodeQL (MissingOriginCheck + PostMessageStar)</td><td>${fmt(cq.findings)}</td><td>MissingOriginCheck ${fmt(cq.missingOriginCheck)}, PostMessageStar ${fmt(cq.postMessageStar)}, origin-accessed-no-validation ${fmt(cq.originAccessedNoValidation)}, missed unguarded ${fmt(cq.missedUnguarded)}, agree-no-origin ${fmt(cq.agreeNoOrigin)}</td></tr>
<tr><td>Semgrep (postMessage rules)</td><td>${fmt(sg.findings)}</td><td>innerHTML locator findings ${fmt(sg.innerHTML && sg.innerHTML.findings)}, agreeing fixtures ${fmt(sg.innerHTML && sg.innerHTML.agreeFindings)}</td></tr>
</table>
${notes.length ? `<h4>Divergences, accounted</h4><ul>${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
<p class="note">Corpus at cross-check time: ${esc(d.corpus && d.corpus.analyser ? d.corpus.analyser : 'see docs/cross-check-v13.json')}.</p></section>`;
}

// ---- v14: the single inline script for all interactive widgets ----
// Plain JS, no external dependencies, must work from file://. Written
// with string concatenation only: this block sits inside a template
// literal in this file, so it must contain no backtick and no ${ sequence.
function renderInteractiveJs() {
  return '<script>\n'
    + '(function () {\n'
    + '  var NS = "http://www.w3.org/2000/svg";\n'
    + '  function el(tag, attrs) {\n'
    + '    var n = document.createElementNS(NS, tag);\n'
    + '    for (var k in attrs) n.setAttribute(k, attrs[k]);\n'
    + '    return n;\n'
    + '  }\n'
    + '  function nodeLabel(n) {\n'
    + '    if (n.kind === "source") return "SOURCE " + (n.label || "");\n'
    + '    if (n.kind === "hop") return "hop: " + (n.hopKind || "") + (n.labels && n.labels.length ? " [" + n.labels.join(",") + "]" : "");\n'
    + '    if (n.kind === "sink") return "SINK " + (n.sink || "");\n'
    + '    if (n.kind === "leak") return "LEAK " + (n.leakKind || "");\n'
    + '    return n.kind;\n'
    + '  }\n'
    + '  function nodeSub(n) {\n'
    + '    var loc = n.location;\n'
    + '    if (loc && loc.start) return "line " + loc.start.line + ":" + loc.start.column;\n'
    + '    return "";\n'
    + '  }\n'
    + '  function nodeFill(n) {\n'
    + '    if (n.kind === "source") return "#dbeafe";\n'
    + '    if (n.kind === "hop") return "#fef3c7";\n'
    + '    if (n.kind === "sink") return "#ede9fe";\n'
    + '    if (n.kind === "leak") return "#fecaca";\n'
    + '    return "#eee";\n'
    + '  }\n'
    + '  function renderGraph(box) {\n'
    + '    var dataEl = box.querySelector(".taint-data");\n'
    + '    if (!dataEl) return;\n'
    + '    var model = JSON.parse(dataEl.textContent);\n'
    + '    var svg = box.querySelector(".taint-svg");\n'
    + '    var cols = { source: 8, hop: 200, sink: 392, leak: 584 };\n'
    + '    var W = 172, H = 46, GAP = 12;\n'
    + '    var rows = { source: 0, hop: 0, sink: 0, leak: 0 };\n'
    + '    var pos = {};\n'
    + '    var maxY = 0;\n'
    + '    model.nodes.forEach(function (n) {\n'
    + '      var y = 8 + rows[n.kind] * (H + GAP);\n'
    + '      rows[n.kind]++;\n'
    + '      pos[n.id] = { x: cols[n.kind], y: y };\n'
    + '      if (y + H > maxY) maxY = y + H;\n'
    + '    });\n'
    + '    svg.setAttribute("viewBox", "0 0 764 " + (maxY + 8));\n'
    + '    svg.setAttribute("width", "100%");\n'
    + '    var edgeEls = {};\n'
    + '    model.edges.forEach(function (e, i) {\n'
    + '      var a = pos[e.from], b = pos[e.to];\n'
    + '      if (!a || !b) return;\n'
    + '      var line = el("line", { x1: a.x + W, y1: a.y + H / 2, x2: b.x, y2: b.y + H / 2, stroke: "#94a3b8", "stroke-width": "1.5" });\n'
    + '      line.setAttribute("data-edge", i);\n'
    + '      line.setAttribute("data-from", e.from);\n'
    + '      line.setAttribute("data-to", e.to);\n'
    + '      svg.appendChild(line);\n'
    + '      edgeEls[i] = line;\n'
    + '    });\n'
    + '    var nodeEls = {};\n'
    + '    model.nodes.forEach(function (n) {\n'
    + '      var p = pos[n.id];\n'
    + '      var g = el("g", { "class": "taint-node", "data-node": n.id, "data-kind": n.kind, tabindex: "0" });\n'
    + '      g.style.cursor = "pointer";\n'
    + '      var rect = el("rect", { x: p.x, y: p.y, width: W, height: H, rx: "6", fill: nodeFill(n), stroke: "#64748b", "stroke-width": "1.5" });\n'
    + '      g.appendChild(rect);\n'
    + '      var t1 = el("text", { x: p.x + 8, y: p.y + 19, "font-size": "12", "font-weight": "600", fill: "#111" });\n'
    + '      t1.textContent = nodeLabel(n).slice(0, 26);\n'
    + '      g.appendChild(t1);\n'
    + '      var t2 = el("text", { x: p.x + 8, y: p.y + 36, "font-size": "11", fill: "#475569" });\n'
    + '      t2.textContent = nodeSub(n);\n'
    + '      g.appendChild(t2);\n'
    + '      var title = document.createElementNS(NS, "title");\n'
    + '      title.textContent = nodeLabel(n) + " " + nodeSub(n);\n'
    + '      g.appendChild(title);\n'
    + '      g.addEventListener("click", function () { onNodeClick(box, model, n, nodeEls, edgeEls); });\n'
    + '      svg.appendChild(g);\n'
    + '      nodeEls[n.id] = g;\n'
    + '    });\n'
    + '    var reset = box.querySelector(".graph-reset");\n'
    + '    if (reset) reset.addEventListener("click", function () { clearHighlight(box, nodeEls, edgeEls); });\n'
    + '  }\n'
    + '  function clearHighlight(box, nodeEls, edgeEls) {\n'
    + '    Object.keys(nodeEls).forEach(function (id) { nodeEls[id].style.opacity = "1"; nodeEls[id].querySelector("rect").setAttribute("stroke-width", "1.5"); });\n'
    + '    Object.keys(edgeEls).forEach(function (i) { edgeEls[i].setAttribute("stroke", "#94a3b8"); edgeEls[i].setAttribute("stroke-width", "1.5"); });\n'
    + '    var d = box.querySelector(".graph-detail");\n'
    + '    if (d) d.textContent = "Click a node for detail; click a leak to highlight its full hop path.";\n'
    + '  }\n'
    + '  function onNodeClick(box, model, n, nodeEls, edgeEls) {\n'
    + '    var detail = box.querySelector(".graph-detail");\n'
    + '    if (n.kind === "leak") {\n'
    + '      var leak = null;\n'
    + '      model.leaks.forEach(function (l) { if (l.kind === n.leakKind) leak = l; });\n'
    + '      if (!leak) return;\n'
    + '      var keep = {};\n'
    + '      leak.pathNodeIds.forEach(function (id) { keep[id] = true; });\n'
    + '      Object.keys(nodeEls).forEach(function (id) {\n'
    + '        var on = !!keep[id];\n'
    + '        nodeEls[id].style.opacity = on ? "1" : "0.25";\n'
    + '        nodeEls[id].querySelector("rect").setAttribute("stroke-width", on ? "3" : "1.5");\n'
    + '      });\n'
    + '      Object.keys(edgeEls).forEach(function (i) {\n'
    + '        var e = edgeEls[i];\n'
    + '        var hot = keep[e.getAttribute("data-from")] && keep[e.getAttribute("data-to")];\n'
    + '        e.setAttribute("stroke", hot ? "#dc2626" : "#cbd5e1");\n'
    + '        e.setAttribute("stroke-width", hot ? "3" : "1.5");\n'
    + '      });\n'
    + '      var hops = leak.path.length ? leak.path.map(function (s) { return s.kind + (s.var ? " " + s.var : "") + " @ " + s.loc; }).join(" -> ") : "(receipt leak: source node itself is the leak)";\n'
    + '      if (detail) detail.textContent = "LEAK " + leak.kind + " [" + leak.labels.join(",") + "] at " + leak.loc + " — hop path: " + hops;\n'
    + '    } else {\n'
    + '      clearHighlight(box, nodeEls, edgeEls);\n'
    + '      if (detail) detail.textContent = nodeLabel(n) + " " + nodeSub(n);\n'
    + '    }\n'
    + '  }\n'
    + '  function initFilters() {\n'
    + '    document.querySelectorAll(".filter-bar").forEach(function (bar) {\n'
    + '      var group = bar.getAttribute("data-filter-group");\n'
    + '      bar.querySelectorAll(".filter-btn").forEach(function (btn) {\n'
    + '        btn.addEventListener("click", function () {\n'
    + '          bar.querySelectorAll(".filter-btn").forEach(function (b) { b.classList.remove("active"); });\n'
    + '          btn.classList.add("active");\n'
    + '          var f = btn.getAttribute("data-filter");\n'
    + '          var scope = bar.closest("section") || document;\n'
    + '          if (group && group.indexOf("timeline-") === 0) {\n'
    + '            var article = bar.closest("article");\n'
    + '            if (!article) return;\n'
    + '            article.querySelectorAll(".timeline-table tr[data-kind]").forEach(function (row) {\n'
    + '              row.style.display = (f === "all" || row.getAttribute("data-kind") === f) ? "" : "none";\n'
    + '            });\n'
    + '          } else {\n'
    + '            scope.querySelectorAll(".checklist-table tr[data-status]").forEach(function (row) {\n'
    + '              var show = f === "all" || row.getAttribute("data-status") === f || (f === "partial" && row.getAttribute("data-coverage") === "partial");\n'
    + '              row.style.display = show ? "" : "none";\n'
    + '            });\n'
    + '          }\n'
    + '        });\n'
    + '      });\n'
    + '    });\n'
    + '  }\n'
    + '  document.querySelectorAll(".taint-graph").forEach(renderGraph);\n'
    + '  initFilters();\n'
    + '})();\n'
    + '</script>';
}

function renderHtml(data) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>OAuth postMessage platform — report</title>
<style>
body{font-family:system-ui,sans-serif;max-width:1000px;margin:2em auto;padding:0 1em;color:#111}
h1{font-size:1.6em}h2{border-bottom:1px solid #ccc;padding-bottom:.2em}
table{border-collapse:collapse;margin:.5em 0}th,td{border:1px solid #ccc;padding:.3em .6em;text-align:left;vertical-align:top}
th{background:#eee}.empty{background:#fff3cd;padding:.5em}.note{color:#555;font-size:.9em}
.path li{margin:.4em 0}code{background:#f2f2f2;padding:0 .2em}
.event-graph details{margin:.5em 0;border:1px solid #ccc;padding:.5em}
.event-graph summary{cursor:pointer;font-weight:600}
.event-graph h4{margin:.8em 0 .2em}
.taint-graph{border:1px solid #ccc;padding:.5em;margin:.5em 0}
.taint-svg{display:block;background:#fff}
.taint-node:focus{outline:2px solid #2563eb}
.graph-toolbar{margin-bottom:.4em}
.graph-detail{display:block;font-size:.9em;color:#334155;margin:.4em 0}
.filter-bar{margin:.5em 0}
.filter-btn{margin-right:.4em;padding:.25em .7em;border:1px solid #94a3b8;background:#f1f5f9;cursor:pointer;border-radius:4px}
.filter-btn.active{background:#2563eb;color:#fff;border-color:#2563eb}
.muted{color:#555;font-size:.9em}
button{font:inherit}
</style></head><body>
<h1>OAuth postMessage platform — analysis report</h1>
<p>Generated ${esc(data.generatedAt)} from real project data. Synthetic fixtures only; no live sites, no real tokens.</p>
${renderOverview(data)}
${renderCommunication(data)}
${renderTaintGraph(data)}
${renderTimeline(data)}
${renderChecklist(data)}
${renderCrossCheck(data)}
${renderEventGraph(data)}
${renderListeners(data)}
${renderOrigin(data)}
${renderResearch(data)}
${renderFindings(data)}
${renderInteractiveJs()}
<footer><p class="note">Sources: benchmark/results.json, src/harness/gap-report.json, knowledge/knowledge.json, fixtures/manifest.json, live analyzeFile() on ${esc(SAMPLE_FIXTURES.join(', '))}, live event-breaker graph on ${esc(GRAPH_FIXTURE)}, live taint graphs on ${esc(TAINT_FIXTURES.join(', '))}, recorded tracer sessions in src/runtime/demo-sessions.json (scripts/record-demo-sessions.js), live derived checklist on ${esc(CHECKLIST_DIR)}, cross-check numbers from docs/cross-check-v13.json. Missing sources are shown as empty states, never as invented numbers.</p></footer>
</body></html>`;
}

function generateReport({ root, outPath } = {}) {
  const projectRoot = root || path.resolve(__dirname, '..', '..');
  const data = buildReportData(projectRoot);
  const html = renderHtml(data);
  const out = outPath || path.join(projectRoot, 'report.html');
  fs.writeFileSync(out, html, 'utf8');
  return { out, data };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const rootIdx = args.indexOf('--root');
  const outIdx = args.indexOf('--out');
  const { out, data } = generateReport({
    root: rootIdx >= 0 ? args[rootIdx + 1] : undefined,
    outPath: outIdx >= 0 ? args[outIdx + 1] : undefined,
  });
  const r = data.results;
  console.log(`Report written to ${out}`);
  console.log(r.ok
    ? `Benchmark: ${r.data.fixtures} fixtures, ${r.data.passed} passed, listener precision=${r.data.listener && r.data.listener.precision}, origin resolution=${r.data.originResolutionRate}`
    : `Benchmark results missing (${r.error}) — report shows an honest empty state`);
  console.log(`Live samples analysed: ${data.samples.filter((s) => s.ok).length}/${data.samples.length}`);
}

module.exports = { generateReport, buildReportData, SAMPLE_FIXTURES, TAINT_FIXTURES, buildTaintGraphModel, leakPathNodeIds };
