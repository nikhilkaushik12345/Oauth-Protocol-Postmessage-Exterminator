#!/usr/bin/env node
'use strict';
// CLI: node src/index.js analyze <file.js> [--json]
//      node src/index.js benchmark
//      node src/index.js scan <dir-or-url> [--json] [--out <file>] [--allow <hosts>] [--deobfuscate]
//      node src/index.js deobfuscate <file.js> [--out <dir>] [--json]
//      node src/index.js demo <popup|redirect|iframe|taint-safe|taint-leak|dirty-safe|dirty-leak|crosswindow|all> [--provider mcp|cdp|auto] [--json]
//      node src/index.js checklist [<dir-or-url>] [--json] [--allow <hosts>] [--canary]
//      node src/index.js matrix [--full] [--provider mcp|cdp|auto] [--json]
//      node src/index.js canary <dirty-leak|dirty-safe|all> [--json]
const fs = require('fs');
const path = require('path');
const { analyzeFile } = require('./analyze');
const { parseAllowlist } = require('./allowlist');

function parseFlags(rest) {
  const flags = { json: false, out: null, allow: [], provider: 'auto', listener: null, sender: null, html: null, full: false, canary: false, workers: 1, deobfuscate: false };
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--json') flags.json = true;
    else if (rest[i] === '--full') flags.full = true;
    else if (rest[i] === '--canary') flags.canary = true;
    else if (rest[i] === '--deobfuscate') flags.deobfuscate = true;
    else if (rest[i] === '--out') flags.out = rest[++i];
    else if (rest[i] === '--allow') flags.allow = parseAllowlist(rest[++i]);
    else if (rest[i] === '--provider') flags.provider = rest[++i];
    else if (rest[i] === '--listener') flags.listener = rest[++i];
    else if (rest[i] === '--sender') flags.sender = rest[++i];
    else if (rest[i] === '--html') flags.html = rest[++i];
    else if (rest[i] === '--workers') flags.workers = parseInt(rest[++i], 10) || 1;
  }
  return flags;
}

async function main() {
  const [cmd, arg, ...rest] = process.argv.slice(2);
  if (cmd === 'scan' && (arg || rest.length)) {
    // NOTE: argv is destructured as [cmd, arg, ...rest], so a flag in
    // the first position after the command ('scan --workers 4 <dir>')
    // lands in `arg`, not `rest`. Parse [arg, ...rest] together and
    // take the first non-flag token as the target.
    const flags = parseFlags([arg, ...rest].filter(Boolean));
    const target = (arg && !arg.startsWith('--')) ? arg : rest.find((x) => !x.startsWith('--') && x !== String(flags.workers));
    const { scanTarget, scanDirectoryParallel, formatScanSummary } = require('./scan');
    let result;
    const abs = target ? path.resolve(target) : '';
    if (flags.workers > 1 && abs && fs.existsSync(abs) && fs.statSync(abs).isDirectory()) {
      // v16: the parallel scan does not deobfuscate (serial only) —
      // say so instead of silently ignoring the flag.
      if (flags.deobfuscate) console.log('note: --deobfuscate is serial-only; the parallel scan analyses the original files (run without --workers to deobfuscate)');
      result = await scanDirectoryParallel(abs, { allowlist: flags.allow, workers: flags.workers });
    } else {
      result = await scanTarget(target, { allowlist: flags.allow, deobfuscate: flags.deobfuscate });
    }
    if (flags.out) fs.writeFileSync(flags.out, JSON.stringify(result, null, 2));
    if (flags.json) { console.log(JSON.stringify(result, null, 2)); return; }
    console.log(formatScanSummary(result));
    if (flags.out) console.log(`JSON written to ${flags.out}`);
    return;
  }
  if (cmd === 'deobfuscate' && arg) {
    // v16: one-off webcrack pre-stage — deobfuscate a file and show
    // what the platform sees before vs after. Never changes the
    // input file; the output goes to --out (default: <dir>/deobfuscated).
    const flags = parseFlags(rest);
    const { looksObfuscated, runWebcrack, isWebcrackAvailable, WEBCRACK_VERSION } = require('./deobfuscate');
    const abs = path.resolve(arg);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new Error(`deobfuscate: no such file: ${arg}`);
    const content = fs.readFileSync(abs, 'utf8');
    const { analyzeSource } = require('./analyze');
    const before = analyzeSource({ content, filePath: path.basename(abs) });
    const detected = looksObfuscated(content);
    const outDir = flags.out ? path.resolve(flags.out) : path.join(path.dirname(abs), 'deobfuscated');
    const out = {
      file: abs, webcrack: WEBCRACK_VERSION, looksObfuscated: detected.obfuscated, signals: detected.signals,
      before: { listeners: before.listeners.length, senders: before.senders.length, leaks: (before.taint.leaks || []).map((l) => l.kind) },
      deobfuscated: false, after: null, outputDir: null,
    };
    if (!detected.obfuscated) {
      out.reason = 'not obfuscated (no decoder signals) — nothing to deobfuscate';
    } else if (!isWebcrackAvailable()) {
      out.reason = 'webcrack is not available (no WEBCRACK_BIN, no webcrack on PATH, no npx)';
    } else {
      const run = runWebcrack(abs, outDir);
      const main = run.files[0];
      const afterContent = fs.readFileSync(main, 'utf8');
      const after = analyzeSource({ content: afterContent, filePath: path.basename(abs) });
      out.deobfuscated = true;
      out.outputDir = outDir;
      out.outputFile = main;
      out.via = run.via;
      out.extraFiles = run.files.slice(1);
      out.after = { listeners: after.listeners.length, senders: after.senders.length, leaks: (after.taint.leaks || []).map((l) => l.kind) };
      out.gain = {
        listeners: out.after.listeners - out.before.listeners,
        senders: out.after.senders - out.before.senders,
        leaks: out.after.leaks.length - out.before.leaks.length,
      };
    }
    if (flags.json) { console.log(JSON.stringify(out, null, 2)); return; }
    console.log(`Deobfuscate: ${abs} (webcrack ${WEBCRACK_VERSION})`);
    console.log(`  looks obfuscated: ${detected.obfuscated} (${detected.signals.join(', ') || 'no signals'})`);
    console.log(`  before: listeners=${out.before.listeners} senders=${out.before.senders} leaks=${out.before.leaks.length} [${out.before.leaks.join(', ')}]`);
    if (!out.deobfuscated) { console.log(`  not deobfuscated: ${out.reason}`); return; }
    console.log(`  output: ${out.outputFile} (via ${out.via})`);
    console.log(`  after: listeners=${out.after.listeners} senders=${out.after.senders} leaks=${out.after.leaks.length} [${out.after.leaks.join(', ')}]`);
    console.log(`  gain: listeners +${out.gain.listeners}, senders +${out.gain.senders}, leaks +${out.gain.leaks}`);
    return;
  }
  if (cmd === 'taint' && arg) {
    const flags = parseFlags(rest);
    const { scanTarget } = require('./scan');
    const result = await scanTarget(arg, { allowlist: flags.allow });
    if (flags.json) { console.log(JSON.stringify({ target: result.target, totals: result.totals, taint: result.taint, taintLeaks: result.taintLeaks }, null, 2)); return; }
    console.log(`Taint: ${result.target.kind === 'url' ? result.target.url : result.target.path}`);
    console.log(`  sources=${result.totals.taintSources} sinks=${result.totals.taintSinks} leaks=${result.totals.taintLeaks}`);
    if (!result.taintLeaks.length) { console.log('  no leaks — tainted values reach no sink in this target'); return; }
    for (const l of result.taintLeaks) {
      console.log(`  LEAK ${l.kind} [${(l.labels || []).join(',')}] ${l.file}:${l.location ? `${l.location.start.line}:${l.location.start.column}` : '?'}`);
      console.log(`    ${l.reason}`);
      if (l.validation) console.log(`    validation: state=${l.validation.state} (${l.validation.reason || ''})`);
      if (l.path && l.path.length) {
        for (const h of l.path.slice(0, 8)) console.log(`    hop ${h.kind} ${h.var || h.fn || h.sink || ''} [${(h.labels || []).join(',')}] line ${h.location ? h.location.start.line : '?'}`);
        if (l.path.length > 8) console.log(`    ... ${l.path.length - 8} more hop(s)`);
      }
    }
    if ((result.taintReviewQueue || []).length) {
      console.log('  review queue (ambiguous, ranked for human review — hypothesis only):');
      for (const q of result.taintReviewQueue) console.log(`    ${q.file} ${q.kind} [${(q.labels || []).join(',')}] P(leak)=${(q.pLeak || 0).toFixed(3)}`);
    }
    return;
  }
  if (cmd === 'checklist') {
    const flags = parseFlags(rest);
    const { scanTarget, scanDirectory } = require('./scan');
    const { evaluateChecklist, formatChecklist, buildChecklistEvidence } = require('./checklist');
    // No target: the demo dirty/leak app + the full static matrix + live
    // canary observations (both flows). With a target: scan it + the
    // static matrix; live canary only with --canary.
    let result;
    let evaluated;
    if (!arg) {
      const path = require('path');
      result = scanDirectory(path.join(__dirname, 'runtime', 'demo-oauth', 'dirty', 'leak'));
      evaluated = await buildChecklistEvidence({ scan: result, runCanary: true });
      console.log(`Checklist (derived from the universal engine) for: demo dirty/leak app (no target given — default)`);
    } else {
      result = await scanTarget(arg, { allowlist: flags.allow });
      evaluated = await buildChecklistEvidence({ scan: result, runCanary: flags.canary || rest.includes('--canary') });
      console.log(`Checklist (derived from the universal engine) for: ${result.target.kind === 'url' ? result.target.url : result.target.path}`);
    }
    if (flags.json) { console.log(JSON.stringify(evaluated, null, 2)); return; }
    console.log(formatChecklist(evaluated));
    return;
  }
  if (cmd === 'matrix') {
    // NOTE: argv is destructured as [cmd, arg, ...rest], so a flag in the
    // first position after the command ('matrix --full') lands in `arg`,
    // not `rest`. parseFlags must see it, or --full/--json are silently
    // dropped and the 4-mutation dance-break matrix runs instead.
    const flags = parseFlags([arg, ...rest].filter(Boolean));
    if (flags.full) {
      const { runFullMatrix, formatMatrixSummary } = require('./matrix');
      const result = await runFullMatrix({ provider: flags.provider });
      if (flags.json) { console.log(JSON.stringify(result, null, 2)); return; }
      console.log(formatMatrixSummary(result));
      return;
    }
    const { runDanceBreakMatrix } = require('./checklist');
    const result = await runDanceBreakMatrix({ provider: flags.provider });
    if (flags.json) { console.log(JSON.stringify(result, null, 2)); return; }
    console.log(`Dance-break matrix: ${result.covered}/${result.mutations} mutations leave the credential in the URL with gadgets firing`);
    for (const r of result.results) {
      console.log(`  ${r.covered ? 'COVERED' : 'not covered'} ${r.mutation}: landing credential=${r.credentialLocation} gadgets=[${r.gadgetsFired.join(',') || 'none'}] runtimeLeaks=[${r.runtimeLeaks.join(',') || 'none'}]`);
      console.log(`    ${r.note}`);
      if (r.landingUrl) console.log(`    landing: ${r.landingUrl}`);
    }
    return;
  }
  if (cmd === 'canary' && arg) {
    const flags = parseFlags(rest);
    const { runCanaryFlow, runAllCanaryFlows, formatCanary } = require('./runtime/canary');
    const flows = arg === 'all' ? Object.keys(require('./runtime/canary').CANARY_FLOWS) : [arg];
    const results = {};
    for (const flow of flows) {
      const r = await runCanaryFlow({ flow, provider: 'cdp' });
      results[flow] = { flow: r.flow, canary: r.canary, report: r.report, exfiltrationKinds: r.exfiltrationKinds, reachedWildcardSink: r.reachedWildcardSink, sessionObserved: r.sessionObserved };
      if (flags.json) continue;
      console.log(`\n=== canary flow: ${flow} (provider: ${r.provider}) ===`);
      console.log(`session observed: ${r.sessionObserved} (expected exfiltration: [${r.expected.exfiltrationKinds.join(', ') || 'none'}], wildcard=${r.expected.reachedWildcardSink})`);
      console.log(`observed exfiltration kinds: [${r.exfiltrationKinds.join(', ') || 'none'}], reached wildcard sink: ${r.reachedWildcardSink}`);
      console.log(formatCanary(r.report));
    }
    if (flags.json) console.log(JSON.stringify(results, null, 2));
    return;
  }
  if (cmd === 'demo' && arg) {
    const flags = parseFlags(rest);
    const { runFlow, runAllFlows } = require('./runtime/demo');
    const { formatTimeline } = require('./runtime/tracer');
    const { formatLifecycle } = require('./lifecycle-trace');
    const flows = arg === 'all' ? Object.keys(require('./runtime/demo').FLOWS) : [arg];
    const results = {};
    for (const flow of flows) {
      const r = await runFlow(flow, { provider: flags.provider });
      results[flow] = r;
      if (flags.json) continue;
      console.log(`\n=== demo flow: ${flow} (provider: ${r.provider}${r.fallbackReason ? ` — ${r.fallbackReason}` : ''}) ===`);
      console.log(`counts: sends=${r.summary.sends} invokes=${r.summary.invokes} listenersRegistered=${r.summary.listenersRegistered} popups=${r.summary.popups} frames=${r.summary.frames} navigations=${r.summary.navigations} networkPosts=${r.summary.networkPosts} originChecks passed=${r.summary.originChecks.passed} failed=${r.summary.originChecks.failed} unvalidated=${r.summary.originChecks.unvalidated} unknown=${r.summary.originChecks.unknown}`);
      console.log(`taint: labels=${(r.summary.taint.labels || []).join(',') || 'none'} taintedEvents=${r.summary.taint.events} taintSinks=${r.summary.taint.sinks} staticLeaks=${r.taint.summary.staticLeaks} runtimeLeaks=${r.taint.summary.runtimeLeaks} stitched=${r.taint.summary.stitchedSends} sends/${r.taint.summary.stitchedReceipts} receipts gaps=${r.taint.summary.gaps}`);
      for (const l of r.taint.staticLeaks) console.log(`  STATIC LEAK ${l.kind} [${(l.labels || []).join(',')}] ${l.file} — ${l.reason}`);
      for (const l of r.taint.runtimeLeaks) console.log(`  RUNTIME LEAK ${l.kind} [${(l.labels || []).join(',')}] seq#${l.seq} ${l.location || ''} — ${l.reason}`);
      for (const g of r.taint.stitched.gaps) console.log(`  stitch gap (${g.kind}): ${g.detail}`);
      console.log(`session observed: ${r.sessionObserved} (expected sends=${r.expected.sends} invokes=${r.expected.invokes} listeners=${r.expected.listenersRegistered})`);
      console.log(formatTimeline(r.timeline));
      console.log(formatLifecycle(r.lifecycle));
      if (r.session.instrumentationGaps && r.session.instrumentationGaps.length) {
        for (const g of r.session.instrumentationGaps) console.log(`instrumentation gap: ${g}`);
      }
    }
    if (flags.json) console.log(JSON.stringify(results, null, 2));
    return;
  }
  if (cmd === 'project' && arg) {
    const { analyzeProject } = require('./project');
    const r = analyzeProject(arg);
    console.log(`Project: ${r.dir}  files=${r.files.length} listeners=${r.listeners.length} senders=${r.senders.length} correlations=${r.correlations.length} unresolvedSenders=${r.unresolvedCorrelations.length}`);
    for (const c of r.correlations) console.log(`  correlated: ${c.senderFile} -> ${c.listenerFile} shared origin ${c.sharedOrigin}`);
    for (const u of r.unresolvedCorrelations) console.log(`  uncorrelated: ${u.file} ${u.targetOrigin.classification} — ${u.reason}`);
    for (const cb of r.callbackPages) console.log(`  callback page ${cb.file}: params=${cb.params.map((p) => p.name).join(',')} paths=${JSON.stringify(cb.paths)}`);
    if (r.crossWindow) {
      console.log(`  cross-window: paths=${r.crossWindow.summary.paths} leaks=${r.crossWindow.summary.leaks} blocked=${r.crossWindow.summary.blocked} no-leak=${r.crossWindow.summary.noLeak} checked-no-path=${r.crossWindow.summary.checkedNoPath}`);
      for (const p of r.crossWindow.paths) console.log(`  ${p.verdict.toUpperCase()} ${p.kind} [${(p.labels || []).join(',')}] ${p.files.join(' -> ')} — ${p.reason}`);
      for (const n of r.crossWindow.checkedNoPath) console.log(`  no-path ${n.kind}: ${n.reason}`);
    }
    return;
  }
  if (cmd === 'crosswindow' && arg) {
    const { analyzeCrossWindow } = require('./crosswindow');
    const r = analyzeCrossWindow({ dir: arg });
    console.log(`Cross-window taint: ${r.dir}  paths=${r.summary.paths} leaks=${r.summary.leaks} blocked=${r.summary.blocked} no-leak=${r.summary.noLeak} checked-no-path=${r.summary.checkedNoPath}`);
    for (const p of r.paths) {
      console.log(`  ${p.verdict.toUpperCase()} ${p.kind} [${(p.labels || []).join(',')}] ${p.files.join(' -> ')}`);
      console.log(`    ${p.reason}`);
      for (const h of p.hops || []) console.log(`    hop ${h.kind} ${h.file || ''}${h.channel ? ` channel=${h.channel}` : ''}${h.window ? ` window=${h.window}` : ''}${h.key ? ` key=${h.key}` : ''} [${(h.labels || []).join(',')}] line ${h.location ? h.location.start.line : '?'}`);
    }
    for (const n of r.checkedNoPath) console.log(`  no-path ${n.kind}: ${n.reason}`);
    return;
  }
  if (cmd === 'scoped-taint' && arg) {
    // NOTE (v7 lesson): parse [arg, ...rest] together — a flag in first
    // position after the command lands in `arg`, not `rest`.
    const flags = parseFlags([arg, ...rest].filter(Boolean));
    const target = (arg && !arg.startsWith('--')) ? arg : rest.find((x) => !x.startsWith('--'));
    const { analyzeScopedTaint, formatScopedTaint } = require('./scoped-taint');
    const abs = path.resolve(target);
    const result = fs.existsSync(abs) && fs.statSync(abs).isDirectory()
      ? analyzeScopedTaint({ dir: abs })
      : analyzeScopedTaint({ file: abs });
    if (flags.json) { console.log(JSON.stringify(result, null, 2)); return; }
    console.log(formatScopedTaint(result));
    return;
  }
  if (cmd === 'rank') {
    require('./rank/evaluate').runRankEvaluation();
    return;
  }
  if (cmd === 'rank:embedding') {
    // v17 — the embedding ranker is the DEFAULT ranker (user-approved
    // 2026-12-08). Enabled when provisioned (bash
    // scripts/provision-embedding.sh) + the env vars point at the
    // weights/runtime; otherwise it reports available:false and the
    // default ranker falls back to the deterministic-feature ranker
    // (OAUTH_RANKER=deterministic forces that fallback explicitly).
    const { evaluateEmbeddingRanker } = require('./rank/embedding-rank');
    const generated = rest.includes('--generated') || (arg && arg === '--generated');
    const r = await evaluateEmbeddingRanker({ generated });
    if (!r.available) {
      console.log(`Embedding ranker: NOT AVAILABLE — ${r.reason}`);
      console.log('Default ranker falls back to the deterministic-feature ranker. Provision with: bash scripts/provision-embedding.sh');
      return;
    }
    console.log(`Embedding ranker (${r.model}) — ${generated ? 'full corpus (incl. generated)' : 'hand-written fixtures only'} — HYPOTHESIS_ONLY`);
    console.log(`  entries=${r.entries} LOO 3-NN=${r.looAccuracy.toFixed(3)} (${r.looCorrect}) held-out=${r.heldOutAccuracy.toFixed(3)} (${r.heldOutCorrect}) CV mean=${r.cvMean.toFixed(3)} folds=[${r.cvFolds.join(', ')}]`);
    // Keep both subsets in one record file (hand-written is the
    // v11-comparable run; full is the v12 corpus run). A legacy flat
    // record (a single run written before the merge) is filed under
    // 'handwritten' — that is what the pre-merge runs were.
    const embPath = path.join(__dirname, 'rank', 'embedding-v12.json');
    let record = {};
    try {
      record = JSON.parse(fs.readFileSync(embPath, 'utf8'));
      if (record.entries !== undefined && !record.handwritten && !record.fullCorpus) {
        record = { handwritten: { ...record }, generatedAt: record.generatedAt || null };
        delete record.handwritten.generatedAt;
      }
    } catch { record = {}; }
    record[generated ? 'fullCorpus' : 'handwritten'] = r;
    record.generatedAt = new Date().toISOString();
    fs.writeFileSync(embPath, JSON.stringify(record, null, 2));
    console.log('  written to src/rank/embedding-v12.json');
    return;
  }
  if (cmd === 'gap') {
    require('./harness/gap-report').buildGapReport();
    return;
  }
  if (cmd === 'devtools') {
    console.log(JSON.stringify(require('./runtime/devtools-mcp-adapter').getDevToolsMcpStatus(), null, 2));
    return;
  }
  if (cmd === 'runtime' && arg) {
    const { recordPage } = require('./runtime/recorder');
    const r = await recordPage({ url: arg });
    console.log(JSON.stringify(r.summary, null, 2));
    for (const e of r.events) console.log(`  ${e.kind} ${e.targetOrigin || e.origin || ''} keys=${(e.data && e.data.keys || []).join(',')}`);
    return;
  }
  if (cmd === 'analyze' && arg) {
    const result = analyzeFile(arg);
    const asJson = rest.includes('--json');
    if (asJson) { console.log(JSON.stringify(result, null, 2)); return; }
    console.log(`File: ${result.filePath}  hash=${result.hash.slice(0, 12)}  parseOk=${result.parseOk}  minified=${result.isMinified}`);
    if (!result.parseOk) { console.log(`Parse errors: ${result.parseErrors.map((e) => e.message).join('; ')}`); return; }
    console.log(`Listeners: ${result.listeners.length}  Senders: ${result.senders.length}`);
    for (const l of result.listeners) {
      const oa = result.originAnalyses.find((o) => o.listenerId === l.id);
      console.log(`  [listener] ${l.callback.name} (${l.callback.resolution}) reads=${l.reads.map((r) => r.prop).join(',') || 'none'} origin=${oa ? oa.state : '?'}`);
      if (oa && oa.validations.length) for (const v of oa.validations) console.log(`    validation ${v.kind}: ${v.expression}`);
      if (oa && oa.operations.length) for (const o of oa.operations) console.log(`    operation ${o.kind} guarded=${o.validationLinked}`);
    }
    for (const s of result.senders) {
      console.log(`  [sender] ${s.targetWindow.expression} (${s.targetWindow.classification}) targetOrigin=${s.targetOrigin.classification} (${s.targetOrigin.expression}) data=${s.data.expression}`);
    }
    return;
  }
  if (cmd === 'graph' && arg) {
    const flags = parseFlags(rest);
    const { buildGraph, selectListener, selectSender, formatGraphSummary, renderGraphHtml } = require('./graph');
    const content = fs.readFileSync(arg, 'utf8');
    const graph = buildGraph({ content, filePath: path.basename(arg) });
    if (!graph.ok && graph.parseErrors) {
      console.error(`Graph: parse failed for ${arg}: ${graph.parseErrors.map((e) => e.message).join('; ')}`);
      process.exitCode = 1;
      return;
    }
    let selection = null;
    if (flags.listener !== null && flags.listener !== undefined) {
      selection = { kind: 'listener', entry: selectListener(graph, flags.listener) };
    } else if (flags.sender !== null && flags.sender !== undefined) {
      selection = { kind: 'sender', entry: selectSender(graph, flags.sender) };
    }
    if (flags.out) fs.writeFileSync(flags.out, JSON.stringify(graph, null, 2));
    if (flags.html) {
      const body = renderGraphHtml(graph, selection);
      const doc = `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>Event-breaker graph — ${arg}</title><style>body{font-family:system-ui,sans-serif;max-width:1000px;margin:2em auto;padding:0 1em}code{background:#f2f2f2;padding:0 .2em}.note{color:#555;font-size:.9em}.empty{color:#888}details{margin:.5em 0;border:1px solid #ccc;padding:.5em}summary{cursor:pointer;font-weight:600}</style></head><body><h1>Event-breaker graph — ${arg}</h1>${body}</body></html>`;
      fs.writeFileSync(flags.html, doc);
    }
    if (flags.json) { console.log(JSON.stringify(selection ? selection.entry : graph, null, 2)); return; }
    console.log(formatGraphSummary(graph, selection));
    if (flags.out) console.log(`Graph JSON written to ${flags.out}`);
    if (flags.html) console.log(`Graph HTML written to ${flags.html}`);
    return;
  }
  if (cmd === 'benchmark') {
    // v12: --workers N runs the single-file fixtures across worker
    // threads (identical summary — see runBenchmarkParallel). The
    // flag may sit in `arg` (argv destructuring, lesson (b)).
    const flags = parseFlags([arg, ...rest].filter(Boolean));
    if (flags.workers > 1) {
      await require('../benchmark/run').runBenchmarkParallel({ workers: flags.workers });
    } else {
      require('../benchmark/run').runBenchmark();
    }
    return;
  }
  console.log('Usage: node src/index.js analyze <file.js> [--json] | benchmark | project <dir> | rank | gap | devtools | runtime <url> | scan <dir-or-url> [--json] [--out <file>] [--allow <hosts>] [--deobfuscate] | deobfuscate <file.js> [--out <dir>] [--json] | demo <popup|redirect|iframe|taint-safe|taint-leak|dirty-safe|dirty-leak|crosswindow|all> [--provider mcp|cdp|auto] [--json] | taint <dir-or-url> [--json] [--allow <hosts>] | checklist [<dir-or-url>] [--json] [--allow <hosts>] [--canary] | matrix [--full] [--provider mcp|cdp|auto] [--json] | canary <dirty-leak|dirty-safe|all> [--json] | scoped-taint <dir-or-file> [--json] | graph <file.js> [--listener <id|index|name>] [--sender <id|index>] [--json] [--out <file>] [--html <file>]');
  process.exitCode = 2;
}
if (require.main === module) main();
module.exports = { main };
