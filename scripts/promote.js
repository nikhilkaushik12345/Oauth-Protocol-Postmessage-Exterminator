'use strict';
// Phase 10 — baseline promotion gate.
// Copies benchmark/results.json to benchmark/baseline.json ONLY when the current
// run is NO_REGRESSION. Otherwise refuses and exits non-zero, leaving the
// existing baseline untouched. Before overwriting, the previous baseline is
// preserved as benchmark/baseline.prev.json (rollback source).
// Usage: npm run promote   (or: node scripts/promote.js)
const fs = require('fs');
const path = require('path');

function promote({ root } = {}) {
  const projectRoot = root || path.resolve(__dirname, '..');
  const resultsPath = path.join(projectRoot, 'benchmark', 'results.json');
  const baselinePath = path.join(projectRoot, 'benchmark', 'baseline.json');
  const prevPath = path.join(projectRoot, 'benchmark', 'baseline.prev.json');

  if (!fs.existsSync(resultsPath)) {
    return { ok: false, reason: 'benchmark/results.json not found — run `npm run benchmark` first' };
  }
  let results;
  try {
    results = JSON.parse(fs.readFileSync(resultsPath, 'utf8'));
  } catch (err) {
    return { ok: false, reason: `benchmark/results.json is not valid JSON: ${err.message}` };
  }
  if (results.promotion !== 'NO_REGRESSION') {
    return {
      ok: false,
      reason: `promotion is "${results.promotion || 'unknown'}" (expected NO_REGRESSION) — refusing to promote; baseline left untouched`,
    };
  }
  if (fs.existsSync(baselinePath)) {
    fs.copyFileSync(baselinePath, prevPath);
  }
  fs.copyFileSync(resultsPath, baselinePath);
  return {
    ok: true,
    reason: `promoted: ${results.fixtures} fixtures, ${results.passed} passed, listener precision=${results.listener && results.listener.precision}, origin accuracy=${results.originClassificationAccuracy}`,
    prevKept: fs.existsSync(prevPath),
  };
}

if (require.main === module) {
  const r = promote();
  console.log(r.ok ? `PROMOTED — ${r.reason}` : `REFUSED — ${r.reason}`);
  if (r.ok && r.prevKept) console.log('Previous baseline kept at benchmark/baseline.prev.json (rollback source)');
  process.exit(r.ok ? 0 : 1);
}

module.exports = { promote };
