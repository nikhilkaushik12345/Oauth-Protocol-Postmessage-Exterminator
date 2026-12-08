'use strict';
// Benchmark lab: runs the analyser over every fixture, compares to ground
// truth in fixtures/manifest.json, reports precision/recall/FP/FN,
// listener/sender coverage, origin resolution rate, per-fixture pass/fail.
// Promotion rule: a run only counts as an improvement if it does not regress
// vs benchmark/baseline.json (if present); otherwise it is a regression.
const fs = require('fs');
const path = require('path');
const { analyzeFile, clearCache } = require('../src/analyze');
const { analyzeProject } = require('../src/project');

// The per-fixture scoring loop, shared by the serial benchmark and
// the parallel one — identical inputs, identical rows.
function scoreFixture(fx, r) {
  const gotL = r.listeners.length, gotS = r.senders.length;
  const gotStates = r.originAnalyses.map((o) => o.state);
  const gotOrigins = r.senders.map((s) => s.targetOrigin.classification);
  let stateOk = JSON.stringify(gotStates) === JSON.stringify(fx.originStates);
  let senderOk = JSON.stringify(gotOrigins) === JSON.stringify(fx.senderTargetOrigins);
  let extraOk = true;
  if (fx.expectedCorrelations !== undefined) {
    const gotCorr = (r.correlations || []).length;
    extraOk = gotCorr === fx.expectedCorrelations;
    if (!extraOk) console.log(`  CORR ${fx.project || fx.file}: correlations ${gotCorr}/${fx.expectedCorrelations}`);
  }
  if (fx.expectedCallbackPaths) {
    const cbPages = r.callbackPages || (r.callbackPage ? [r.callbackPage] : []);
    const cb = cbPages[0];
    const gotPaths = cb ? cb.paths : {};
    extraOk = extraOk && fx.expectedCallbackPaths.every((p) => gotPaths[p] === true);
  }
  if (fx.expectedDynamicImports) {
    const gotDyn = (r.dynamicImports || []).map((d) => d.resolution);
    const dynOk = JSON.stringify(gotDyn) === JSON.stringify(fx.expectedDynamicImports);
    if (!dynOk) console.log(`  DYN ${fx.file}: dynamic imports ${JSON.stringify(gotDyn)} expected ${JSON.stringify(fx.expectedDynamicImports)}`);
    extraOk = extraOk && dynOk;
  }
  const pass = gotL === fx.listeners && gotS === fx.senders && stateOk && senderOk && extraOk;
  return {
    file: fx.file || fx.project, pass,
    expectedListeners: fx.listeners, gotListeners: gotL,
    expectedSenders: fx.senders, gotSenders: gotS,
    expectedStates: fx.originStates, gotStates,
    expectedSenderOrigins: fx.senderTargetOrigins, gotSenderOrigins: gotOrigins,
    notes: fx.notes, correlations: (r.correlations || []).length,
    counts: { gotL, gotS, fxL: fx.listeners, fxS: fx.senders, originStates: fx.originStates, gotStates },
  };
}

function summarize(rows, manifest) {
  let tpL = 0, fpL = 0, fnL = 0, tpS = 0, fpS = 0, fnS = 0, originCorrect = 0, originTotal = 0, originResolved = 0;
  for (const row of rows) {
    const fx = manifest.fixtures.find((f) => (f.file || f.project) === row.file);
    tpL += Math.min(row.gotListeners, row.expectedListeners); fpL += Math.max(0, row.gotListeners - row.expectedListeners); fnL += Math.max(0, row.expectedListeners - row.gotListeners);
    tpS += Math.min(row.gotSenders, row.expectedSenders); fpS += Math.max(0, row.gotSenders - row.expectedSenders); fnS += Math.max(0, row.expectedSenders - row.gotSenders);
    originTotal += row.expectedStates.length;
    row.expectedStates.forEach((exp, i) => { if (row.gotStates[i] === exp) originCorrect += 1; });
    originResolved += row.gotStates.filter((s) => s !== 'UNKNOWN').length;
  }
  const prec = (tp, fp) => tp + fp === 0 ? 1 : tp / (tp + fp);
  const rec = (tp, fn) => tp + fn === 0 ? 1 : tp / (tp + fn);
  const summary = {
    fixtures: rows.length,
    passed: rows.filter((r) => r.pass).length,
    failed: rows.filter((r) => !r.pass).map((r) => r.file),
    listener: { tp: tpL, fp: fpL, fn: fnL, precision: prec(tpL, fpL), recall: rec(tpL, fnL) },
    sender: { tp: tpS, fp: fpS, fn: fnS, precision: prec(tpS, fpS), recall: rec(tpS, fnS) },
    originClassificationAccuracy: originTotal ? originCorrect / originTotal : 1,
    originResolutionRate: originTotal ? originResolved / Math.max(1, rows.reduce((a, r) => a + r.gotStates.length, 0)) : 1,
    rows: rows.map(({ counts, ...rest }) => rest),
  };
  let baseline = null; let regressed = false;
  const basePath = path.join(__dirname, 'baseline.json');
  if (fs.existsSync(basePath)) {
    baseline = JSON.parse(fs.readFileSync(basePath, 'utf8'));
    regressed = summary.passed < baseline.passed ||
      summary.listener.precision < baseline.listener.precision ||
      summary.originClassificationAccuracy < baseline.originClassificationAccuracy;
  }
  summary.baseline = baseline ? { passed: baseline.passed, listenerPrecision: baseline.listener.precision, originAccuracy: baseline.originClassificationAccuracy } : null;
  summary.regressedVsBaseline = regressed;
  summary.promotion = regressed ? 'REGRESSION - do not promote' : 'NO_REGRESSION';
  return summary;
}

function printSummary(summary) {
  console.log(`Benchmark: ${summary.passed}/${summary.fixtures} fixtures passed`);
  console.log(`Listener  precision=${summary.listener.precision.toFixed(3)} recall=${summary.listener.recall.toFixed(3)} (tp=${summary.listener.tp} fp=${summary.listener.fp} fn=${summary.listener.fn})`);
  console.log(`Sender    precision=${summary.sender.precision.toFixed(3)} recall=${summary.sender.recall.toFixed(3)} (tp=${summary.sender.tp} fp=${summary.sender.fp} fn=${summary.sender.fn})`);
  console.log(`Origin classification accuracy=${summary.originClassificationAccuracy.toFixed(3)}  resolution rate=${summary.originResolutionRate.toFixed(3)}`);
  console.log(`Promotion: ${summary.promotion}`);
  for (const r of summary.rows) if (!r.pass) console.log(`  FAIL ${r.file}: listeners ${r.gotListeners}/${r.expectedListeners} senders ${r.gotSenders}/${r.expectedSenders} states ${JSON.stringify(r.gotStates)} expected ${JSON.stringify(r.expectedStates)} senderOrigins ${JSON.stringify(r.gotSenderOrigins)} expected ${JSON.stringify(r.expectedSenderOrigins)}`);
}

function runBenchmark({ writeResults = true } = {}) {
  clearCache();
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'manifest.json'), 'utf8'));
  const rows = [];
  for (const fx of manifest.fixtures) {
    let r;
    if (fx.project) {
      const proj = analyzeProject(path.join(__dirname, '..', 'fixtures', fx.project));
      r = { listeners: proj.listeners, senders: proj.senders, originAnalyses: proj.originAnalyses, correlations: proj.correlations, callbackPages: proj.callbackPages };
    } else {
      const fp = path.join(__dirname, '..', 'fixtures', fx.file);
      r = analyzeFile(fp);
    }
    rows.push(scoreFixture(fx, r));
  }
  const summary = summarize(rows, manifest);
  if (writeResults) fs.writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify(summary, null, 2));
  printSummary(summary);
  return summary;
}

// v12 — parallel benchmark: single-file fixtures run across worker
// threads; project fixtures still run serially in the main thread
// (they build a module graph first). Rows are re-assembled in
// manifest order, so the summary is identical to the serial run —
// the v12 identity test asserts deep equality of the two summaries.
async function runBenchmarkParallel({ writeResults = true, workers = 4 } = {}) {
  clearCache();
  const { analyzeFilesParallel } = require('../src/parallel');
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'manifest.json'), 'utf8'));
  const fixturesRoot = path.join(__dirname, '..', 'fixtures');
  const singleJobs = [];
  const singleIdx = [];
  manifest.fixtures.forEach((fx, i) => {
    if (!fx.project) {
      singleJobs.push({ absPath: path.join(fixturesRoot, fx.file), filePath: fx.file });
      singleIdx.push(i);
    }
  });
  const t0 = process.hrtime.bigint();
  const parallelOut = await analyzeFilesParallel(singleJobs, { workers });
  const t1 = process.hrtime.bigint();
  const singleResults = new Map();
  for (const o of parallelOut) {
    if (o.error) throw new Error(`parallel benchmark: ${singleJobs[o.index].filePath}: ${o.error}`);
    singleResults.set(singleIdx[o.index], o.result);
  }
  const rows = [];
  for (let i = 0; i < manifest.fixtures.length; i++) {
    const fx = manifest.fixtures[i];
    let r;
    if (fx.project) {
      const proj = analyzeProject(path.join(fixturesRoot, fx.project));
      r = { listeners: proj.listeners, senders: proj.senders, originAnalyses: proj.originAnalyses, correlations: proj.correlations, callbackPages: proj.callbackPages };
    } else {
      r = singleResults.get(i);
    }
    rows.push(scoreFixture(fx, r));
  }
  const summary = summarize(rows, manifest);
  summary.workers = workers;
  summary.parallelWallMs = Number(t1 - t0) / 1e6;
  if (writeResults) fs.writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify(summary, null, 2));
  printSummary(summary);
  console.log(`Parallel wall (single-file fixtures): ${summary.parallelWallMs.toFixed(1)}ms across ${workers} workers`);
  return summary;
}
if (require.main === module) runBenchmark();
module.exports = { runBenchmark, runBenchmarkParallel };
