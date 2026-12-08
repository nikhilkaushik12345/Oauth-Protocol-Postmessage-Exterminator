'use strict';
// v15 proof run: head-to-head measurement on held-out real bundles,
// re-measured with app-vs-library attribution.
// Targets: the real esbuild bundles 337-339 PLUS three new locally built
// demo apps (fixtures/proof-run/*). Every tool is evaluated on the
// MINIFIED BUNDLE (the shipped artifact), never on the readable source —
// no home advantage. Ground truth (fixtures/proof-run/ground-truth.json)
// was hand-labelled from the readable sources before any tool ran.
//
// v15 changes over the v14 script:
//   * the bundle's sibling .map files are staged too, so the platform's
//     app-vs-library attribution can resolve each leak through the
//     source map (a bundle staged without its map would attribute
//     everything UNKNOWN-origin — the v14 numbers are kept as the
//     before-baseline, read from docs/proof-run-v14.json);
//   * platformOn reports leaksApp / leaksLibrary / leaksUnknown (+ the
//     per-kind attribution split) alongside the v14 leak totals, so the
//     before/after FP-leak counts are measured, not asserted;
//   * --platform-only skips the Semgrep leg (Semgrep is not installed
//     in CI) — the CI proof-run step uses it; the full run still
//     re-measures Semgrep.
//   * writes docs/proof-run-v15.json by default (the v14 file is a
//     historical record and is left untouched). --out <file> overrides
//     the output path: the CI / gate re-run MUST use it (a --platform-
//     only run writes null Semgrep findings, and writing to the
//     default path would clobber the full run's Semgrep numbers in
//     the committed record — that happened once in v15 and the record
//     had to be restored with git checkout).
//
// Usage: node scripts/proof-run.js [--stage-only] [--platform-only] [--out <file>]
//   stages bundle-only + source-only dirs under /tmp/proof-run-v15/,
//   runs the platform over both, runs Semgrep (repo rules) over both,
//   and writes docs/proof-run-v15.json (or --out). CodeQL runs separately
//   (scripts/proof-run-codeql.sh) because database creation is slow.
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { analyzeProject } = require('../src/project');
const { scanDirectory } = require('../src/scan');

const ROOT = path.resolve(__dirname, '..');
const STAGE = '/tmp/proof-run-v15';
const VERSION = '15.0.0';
const PLATFORM_ONLY = process.argv.includes('--platform-only');
const OUT_IDX = process.argv.indexOf('--out');
const OUT_FILE = OUT_IDX >= 0 ? process.argv[OUT_IDX + 1] : path.join(ROOT, 'docs', 'proof-run-v15.json');
const TARGETS = [
  { name: '337-real-bundle-react', bundleDir: 'fixtures/337-real-bundle-react', srcDir: 'fixtures/real-bundles-src/react-app/src', bundleFiles: ['bundle.js'] },
  { name: '338-real-bundle-vue', bundleDir: 'fixtures/338-real-bundle-vue', srcDir: 'fixtures/real-bundles-src/vue-app/src', bundleFiles: ['bundle.js'] },
  { name: '339-real-bundle-sdk', bundleDir: 'fixtures/339-real-bundle-sdk', srcDir: 'fixtures/real-bundles-src/sdk-app/src', bundleFiles: ['bundle.js'] },
  { name: 'react-popup-leak', bundleDir: 'fixtures/proof-run/react-popup-leak', srcDir: 'fixtures/proof-run/react-popup-leak/src', bundleFiles: ['bundle.js'] },
  { name: 'vue-iframe-storage', bundleDir: 'fixtures/proof-run/vue-iframe-storage', srcDir: 'fixtures/proof-run/vue-iframe-storage/src', bundleFiles: ['bundle.js'] },
  { name: 'sdk-worker-channel', bundleDir: 'fixtures/proof-run/sdk-worker-channel', srcDir: 'fixtures/proof-run/sdk-worker-channel/src', bundleFiles: ['bundle.js', 'worker.js'] },
];

function stage() {
  fs.rmSync(STAGE, { recursive: true, force: true });
  for (const t of TARGETS) {
    const bdir = path.join(STAGE, 'bundles', t.name);
    fs.mkdirSync(bdir, { recursive: true });
    for (const f of t.bundleFiles) {
      fs.copyFileSync(path.join(ROOT, t.bundleDir, f), path.join(bdir, f));
      // v15: stage the sibling source map too — without it the
      // platform's app-vs-library attribution has nothing to resolve
      // through and every bundle leak is UNKNOWN-origin. The map is
      // part of the shipped artifact (esbuild emits it alongside the
      // bundle); the .map files are collected by no analyser pass.
      const map = `${f}.map`;
      const mapSrc = path.join(ROOT, t.bundleDir, map);
      if (fs.existsSync(mapSrc)) fs.copyFileSync(mapSrc, path.join(bdir, map));
    }
    const sdir = path.join(STAGE, 'sources', t.name);
    fs.mkdirSync(sdir, { recursive: true });
    fs.cpSync(path.join(ROOT, t.srcDir), sdir, { recursive: true });
  }
  console.log(`staged ${TARGETS.length} targets under ${STAGE}`);
}

function platformOn(dir) {
  const proj = analyzeProject(dir);
  const scan = scanDirectory(dir);
  const leaks = {};
  for (const l of scan.taintLeaks || []) leaks[l.kind] = (leaks[l.kind] || 0) + 1;
  // v15: app-vs-library attribution (scan.taintAttribution). The
  // headline FP-leak count for a bundle is now the APP count — the
  // library count is framework-internal sinks reported distinctly.
  const attr = scan.taintAttribution || { app: 0, library: 0, unknown: 0, total: 0, byKind: {} };
  return {
    listeners: proj.listeners.length,
    senders: proj.senders.length,
    states: proj.originAnalyses.map((o) => o.state),
    senderOrigins: proj.senders.map((s) => s.targetOrigin.classification),
    senderWindows: proj.senders.map((s) => (s.targetWindow || {}).classification),
    leaks,
    leakTotal: scan.totals.taintLeaks,
    leaksApp: attr.app,
    leaksLibrary: attr.library,
    leaksUnknown: attr.unknown,
    leaksByKindAttribution: attr.byKind,
    crossWindowLeaks: proj.crossWindow.summary.leaks,
  };
}

function semgrepOn(dir) {
  if (PLATFORM_ONLY) return { findings: null, byRule: {}, byFile: {}, version: '1.188.0', note: 'skipped (--platform-only): Semgrep is not installed in CI; the full run re-measures it' };
  const env = {
    ...process.env,
    PYTHONPATH: '/home/hatch/.local/lib/python3.12/site-packages',
    PATH: `${process.env.HOME}/.local/bin:${process.env.PATH}`,
  };
  try {
    const out = execSync(`semgrep --config semgrep/rules/postmessage.yml --json --quiet "${dir}"`, { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const data = JSON.parse(out);
    const byRule = {};
    const byFile = {};
    for (const r of data.results || []) {
      byRule[r.check_id] = (byRule[r.check_id] || 0) + 1;
      const f = path.relative(dir, r.path);
      byFile[f] = (byFile[f] || 0) + 1;
    }
    return { findings: (data.results || []).length, byRule, byFile, version: '1.188.0' };
  } catch (e) {
    const out = (e.stdout || '').toString();
    try {
      const data = JSON.parse(out);
      const byRule = {};
      for (const r of data.results || []) byRule[r.check_id] = (byRule[r.check_id] || 0) + 1;
      return { findings: (data.results || []).length, byRule, byFile: {}, version: '1.188.0', note: 'semgrep exited non-zero with parseable JSON output' };
    } catch {
      return { findings: null, byRule: {}, byFile: {}, error: String((e.message || e).slice(0, 300)) };
    }
  }
}

function main() {
  stage();
  const gt = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', 'proof-run', 'ground-truth.json'), 'utf8'));
  // v15: the v14 record is the before-baseline (leak totals measured
  // WITHOUT attribution — every leak undifferentiated). Read it, do
  // not recompute it; the v14 file stays the historical record.
  const v14 = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs', 'proof-run-v14.json'), 'utf8'));
  const out = { generatedAt: new Date().toISOString(), version: VERSION, platformOnly: PLATFORM_ONLY, method: 'each tool evaluated on the minified bundle; ground truth hand-labelled from readable source before any tool ran', v14BaselineNote: 'v14 leakTotal per target (no attribution — every leak undifferentiated) is embedded per target as v14LeakTotal; the v14 file is the historical record', targets: {} };
  for (const t of TARGETS) {
    const bdir = path.join(STAGE, 'bundles', t.name);
    const sdir = path.join(STAGE, 'sources', t.name);
    const truth = gt.targets.find((x) => x.dir === t.name);
    const bundle = platformOn(bdir);
    const source = platformOn(sdir);
    const semgrepBundle = semgrepOn(bdir);
    const semgrepSource = semgrepOn(sdir);
    out.targets[t.name] = { groundTruth: truth, v14LeakTotal: v14.targets[t.name].platformBundle.leakTotal, platformBundle: bundle, platformSource: source, semgrepBundle, semgrepSource };
    console.log(`\n=== ${t.name} ===`);
    console.log(`  truth: L=${truth.listeners} S=${truth.senders} leaks=${JSON.stringify(truth.leaks)}`);
    console.log(`  platform bundle: L=${bundle.listeners} S=${bundle.senders} states=${JSON.stringify(bundle.states)} origins=${JSON.stringify(bundle.senderOrigins)} leaks=${JSON.stringify(bundle.leaks)}`);
    console.log(`  platform bundle attribution: app=${bundle.leaksApp} library=${bundle.leaksLibrary} unknown=${bundle.leaksUnknown} (v14 total: ${v14.targets[t.name].platformBundle.leakTotal})`);
    console.log(`  platform source: L=${source.listeners} S=${source.senders} states=${JSON.stringify(source.states)} origins=${JSON.stringify(source.senderOrigins)} leaks=${JSON.stringify(source.leaks)}`);
    console.log(`  semgrep bundle: ${semgrepBundle.findings} findings ${JSON.stringify(semgrepBundle.byRule)}`);
    console.log(`  semgrep source: ${semgrepSource.findings} findings ${JSON.stringify(semgrepSource.byRule)}`);
  }
  fs.writeFileSync(OUT_FILE, JSON.stringify(out, null, 2));
  console.log(`\nwrote ${path.isAbsolute(OUT_FILE) ? OUT_FILE : path.relative(ROOT, OUT_FILE)}`);
}

if (require.main === module) main();
module.exports = { TARGETS, STAGE };
