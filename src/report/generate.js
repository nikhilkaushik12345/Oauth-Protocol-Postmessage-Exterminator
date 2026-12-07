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

  return { root, results, gap, knowledge, manifest, samples, eventGraph, eventGraphError, generatedAt: new Date().toISOString() };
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
<p class="note">Origin states: EXACT / ALLOWLIST / URL_COMPONENT / HOSTNAME_ONLY / REGEX / INDIRECT / PARTIAL / ORIGIN_ACCESSED_NO_VALIDATION / NO_ORIGIN_ACCESS / UNKNOWN. A regex state is never promoted to EXACT, however strict it looks.</p></section>`;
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
</style></head><body>
<h1>OAuth postMessage platform — analysis report</h1>
<p>Generated ${esc(data.generatedAt)} from real project data. Synthetic fixtures only; no live sites, no real tokens.</p>
${renderOverview(data)}
${renderCommunication(data)}
${renderEventGraph(data)}
${renderListeners(data)}
${renderOrigin(data)}
${renderResearch(data)}
${renderFindings(data)}
<footer><p class="note">Sources: benchmark/results.json, src/harness/gap-report.json, knowledge/knowledge.json, fixtures/manifest.json, live analyzeFile() on ${esc(SAMPLE_FIXTURES.join(', '))}, live event-breaker graph on ${esc(GRAPH_FIXTURE)}. Missing sources are shown as empty states, never as invented numbers.</p></footer>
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

module.exports = { generateReport, buildReportData, SAMPLE_FIXTURES };
