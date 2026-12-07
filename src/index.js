#!/usr/bin/env node
'use strict';
// CLI: node src/index.js analyze <file.js> [--json]
//      node src/index.js benchmark
const fs = require('fs');
const path = require('path');
const { analyzeFile } = require('./analyze');

async function main() {
  const [cmd, arg, ...rest] = process.argv.slice(2);
  if (cmd === 'project' && arg) {
    const { analyzeProject } = require('./project');
    const r = analyzeProject(arg);
    console.log(`Project: ${r.dir}  files=${r.files.length} listeners=${r.listeners.length} senders=${r.senders.length} correlations=${r.correlations.length} unresolvedSenders=${r.unresolvedCorrelations.length}`);
    for (const c of r.correlations) console.log(`  correlated: ${c.senderFile} -> ${c.listenerFile} shared origin ${c.sharedOrigin}`);
    for (const u of r.unresolvedCorrelations) console.log(`  uncorrelated: ${u.file} ${u.targetOrigin.classification} — ${u.reason}`);
    for (const cb of r.callbackPages) console.log(`  callback page ${cb.file}: params=${cb.params.map((p) => p.name).join(',')} paths=${JSON.stringify(cb.paths)}`);
    return;
  }
  if (cmd === 'rank') {
    require('./rank/evaluate').runRankEvaluation();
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
  if (cmd === 'benchmark') {
    require('../benchmark/run').runBenchmark();
    return;
  }
  console.log('Usage: node src/index.js analyze <file.js> [--json] | benchmark | project <dir> | rank | gap | devtools | runtime <url>');
  process.exitCode = 2;
}
if (require.main === module) main();
module.exports = { main };
