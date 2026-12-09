'use strict';
// phase0 — benchmark: precision/recall against hand labels, login-entry
// and SSO-button discovery scored SEPARATELY.
//
// Usage: node phase0/benchmark/run.js [--fixtures <dir>] [--out <file>]
// Writes phase0/benchmark/results.json (default) and prints a table.
// A run is honest about what it measures: synthetic localhost fixtures
// only — these numbers are not a claim about the live web.

const fs = require('node:fs');
const path = require('node:path');
const { discoverTarget, launchBrowser } = require('../src/finder');
const { normalize } = require('../src/patterns');

const FIXTURES_DIR = path.join(__dirname, '..', 'fixtures');

function matchLoginEntry(predicted, expected) {
  return predicted.some((p) => {
    if (normalize(p.name) !== normalize(expected.name)) return false;
    if (expected.hrefEndsWith) {
      if (!p.href || !p.href.endsWith(expected.hrefEndsWith)) return false;
    }
    return true;
  });
}

function matchSso(predicted, expected) {
  return predicted.some((p) => p.provider === expected.provider);
}

// Precision/recall with the zero-expected convention: no expected items and
// none predicted is a perfect score; predicting any is precision 0.
function prf(expectedCount, predictedCount, tp) {
  const precision = predictedCount === 0 ? 1 : tp / predictedCount;
  const recall = expectedCount === 0 ? 1 : tp / expectedCount;
  const f1 = (precision + recall) === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { precision, recall, f1, tp, fp: predictedCount - tp, fn: expectedCount - tp };
}

async function run({ fixturesDir = FIXTURES_DIR } = {}) {
  const manifest = JSON.parse(fs.readFileSync(path.join(fixturesDir, 'manifest.json'), 'utf8'));
  const browser = await launchBrowser();
  const perFixture = [];
  let loginTp = 0, loginPred = 0, loginExp = 0;
  let ssoTp = 0, ssoPred = 0, ssoExp = 0;
  try {
    for (const fx of manifest.fixtures) {
      const report = await discoverTarget(path.join(fixturesDir, fx.dir), { browser });
      const loginPredicted = report.loginEntries.filter((c) => c.verdict === 'FOUND');
      const ssoPredicted = report.ssoButtons.filter((c) => c.verdict === 'FOUND');
      const loginHits = (fx.expectedLoginEntries || []).filter((e) => matchLoginEntry(loginPredicted, e)).length;
      const ssoHits = (fx.expectedSso || []).filter((e) => matchSso(ssoPredicted, e)).length;
      loginTp += loginHits; loginPred += loginPredicted.length; loginExp += (fx.expectedLoginEntries || []).length;
      ssoTp += ssoHits; ssoPred += ssoPredicted.length; ssoExp += (fx.expectedSso || []).length;
      const row = {
        fixture: fx.id,
        login: prf((fx.expectedLoginEntries || []).length, loginPredicted.length, loginHits),
        sso: prf((fx.expectedSso || []).length, ssoPredicted.length, ssoHits),
        loginVerdict: report.loginVerdict,
        ssoVerdict: report.ssoVerdict,
        surfaceVia: report.loginSurface ? report.loginSurface.via : null,
        expectedLoginVerdict: fx.expectedLoginVerdict || null,
        expectedSsoVerdict: fx.expectedSsoVerdict || null,
        expectedLoginSurfaceVia: fx.expectedLoginSurfaceVia || null,
        surfaceViaMatches: fx.expectedLoginSurfaceVia
          ? (report.loginSurface && report.loginSurface.via.startsWith(fx.expectedLoginSurfaceVia))
          : null,
        forbiddenLoginFound: (fx.forbiddenLoginNames || []).filter((n) => loginPredicted.some((p) => normalize(p.name) === normalize(n))),
        forbiddenSsoFound: (fx.forbiddenSsoProviders || []).filter((pv) => ssoPredicted.some((p) => p.provider === pv)),
        ms: report.timingsMs.totalMs,
      };
      perFixture.push(row);
      console.log(`${fx.id.padEnd(16)} login P=${row.login.precision.toFixed(2)} R=${row.login.recall.toFixed(2)} (${row.login.tp}/${(fx.expectedLoginEntries || []).length} exp, ${loginPredicted.length} pred)  sso P=${row.sso.precision.toFixed(2)} R=${row.sso.recall.toFixed(2)} (${row.sso.tp}/${(fx.expectedSso || []).length} exp, ${ssoPredicted.length} pred)  ${row.ms}ms`);
    }
  } finally {
    await browser.close();
  }
  const results = {
    version: 1,
    generatedAt: new Date().toISOString(),
    fixtures: manifest.fixtures.length,
    loginEntry: { ...prf(loginExp, loginPred, loginTp), expected: loginExp, predicted: loginPred },
    ssoButton: { ...prf(ssoExp, ssoPred, ssoTp), expected: ssoExp, predicted: ssoPred },
    perFixture,
  };
  return results;
}

async function main() {
  const args = process.argv.slice(2);
  let out = path.join(__dirname, 'results.json');
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out' && args[i + 1]) out = args[++i];
  }
  const results = await run();
  console.log(`\nLOGIN-ENTRY  P=${results.loginEntry.precision.toFixed(3)} R=${results.loginEntry.recall.toFixed(3)} F1=${results.loginEntry.f1.toFixed(3)} (tp=${results.loginEntry.tp} fp=${results.loginEntry.fp} fn=${results.loginEntry.fn})`);
  console.log(`SSO-BUTTON   P=${results.ssoButton.precision.toFixed(3)} R=${results.ssoButton.recall.toFixed(3)} F1=${results.ssoButton.f1.toFixed(3)} (tp=${results.ssoButton.tp} fp=${results.ssoButton.fp} fn=${results.ssoButton.fn})`);
  fs.writeFileSync(out, JSON.stringify(results, null, 2));
  console.log(`wrote ${out}`);
}

if (require.main === module) {
  main().catch((e) => { console.error(e); process.exitCode = 1; });
}

module.exports = { run, prf, matchLoginEntry, matchSso };
