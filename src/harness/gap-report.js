'use strict';
// Phase 2 — continuous-improvement loop: run the benchmark, then report
// the gaps it exposes (unresolved questions, lowest-coverage patterns).
// Output: harness/gap-report.json + printed summary. No finding is
// promoted by this script; promotion is decided by the benchmark's
// NO_REGRESSION gate.
const fs = require('fs');
const path = require('path');
const { runBenchmark } = require('../../benchmark/run');

function buildGapReport() {
  const summary = runBenchmark({ writeResults: true });
  const perState = {};
  const unresolved = [];
  for (const row of summary.rows) {
    for (const s of row.gotStates) {
      perState[s] = perState[s] || { total: 0, correct: 0 };
      perState[s].total += 1;
      if (row.expectedStates.includes(s)) perState[s].correct += 1;
      if (s === 'UNKNOWN') unresolved.push({ file: row.file, reason: 'origin state UNKNOWN — callback or validation unresolved' });
    }
    if (!row.pass) unresolved.push({ file: row.file, reason: `benchmark FAIL: listeners ${row.gotListeners}/${row.expectedListeners}, senders ${row.gotSenders}/${row.expectedSenders}` });
  }
  const lowestCoverage = Object.entries(perState)
    .map(([state, s]) => ({ state, accuracy: s.total ? s.correct / s.total : 0, total: s.total }))
    .sort((a, b) => a.accuracy - b.accuracy || a.total - b.total);
  const report = {
    generatedAt: new Date().toISOString(),
    analysisVersion: '2.0.0',
    benchmark: {
      fixtures: summary.fixtures, passed: summary.passed, failed: summary.failed,
      listener: summary.listener, sender: summary.sender,
      originClassificationAccuracy: summary.originClassificationAccuracy,
      originResolutionRate: summary.originResolutionRate,
      promotion: summary.promotion,
    },
    perStateAccuracy: lowestCoverage,
    unresolvedQuestions: unresolved,
    recommendedNextSteps: unresolved.length
      ? unresolved.slice(0, 5).map((u) => `Investigate ${u.file}: ${u.reason}`)
      : ['No unresolved benchmark questions — add harder fixtures (new listener forms, new regex tricks) to keep the harness honest.'],
  };
  const outPath = path.join(__dirname, 'gap-report.json');
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(`Gap report: ${summary.passed}/${summary.fixtures} passed, promotion=${summary.promotion}`);
  console.log(`Unresolved questions: ${unresolved.length}`);
  for (const u of unresolved.slice(0, 10)) console.log(`  - ${u.file}: ${u.reason}`);
  console.log('Lowest-coverage origin states:');
  for (const s of lowestCoverage.slice(0, 5)) console.log(`  ${s.state}: accuracy=${s.accuracy.toFixed(3)} (n=${s.total})`);
  console.log(`Wrote ${outPath}`);
  return report;
}
if (require.main === module) buildGapReport();
module.exports = { buildGapReport };
