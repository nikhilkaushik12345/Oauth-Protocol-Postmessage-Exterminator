'use strict';
// v14 proof run: head-to-head measurement on held-out real bundles.
// Targets: the real esbuild bundles 337-339 PLUS three new locally built
// demo apps (fixtures/proof-run/*). Every tool is evaluated on the
// MINIFIED BUNDLE (the shipped artifact), never on the readable source —
// no home advantage. Ground truth (fixtures/proof-run/ground-truth.json)
// was hand-labelled from the readable sources before any tool ran.
//
// Usage: node scripts/proof-run.js [--stage-only]
//   stages bundle-only + source-only dirs under /tmp/proof-run-v14/,
//   runs the platform over both, runs Semgrep (repo rules) over both,
//   and writes docs/proof-run-v14.json. CodeQL runs separately
//   (scripts/proof-run-codeql.sh) because database creation is slow.
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { analyzeProject } = require('../src/project');
const { scanDirectory } = require('../src/scan');

const ROOT = path.resolve(__dirname, '..');
const STAGE = '/tmp/proof-run-v14';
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
    for (const f of t.bundleFiles) fs.copyFileSync(path.join(ROOT, t.bundleDir, f), path.join(bdir, f));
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
  return {
    listeners: proj.listeners.length,
    senders: proj.senders.length,
    states: proj.originAnalyses.map((o) => o.state),
    senderOrigins: proj.senders.map((s) => s.targetOrigin.classification),
    senderWindows: proj.senders.map((s) => (s.targetWindow || {}).classification),
    leaks,
    leakTotal: scan.totals.taintLeaks,
    crossWindowLeaks: proj.crossWindow.summary.leaks,
  };
}

function semgrepOn(dir) {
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
  const out = { generatedAt: new Date().toISOString(), version: '14.0.0', method: 'each tool evaluated on the minified bundle; ground truth hand-labelled from readable source before any tool ran', targets: {} };
  for (const t of TARGETS) {
    const bdir = path.join(STAGE, 'bundles', t.name);
    const sdir = path.join(STAGE, 'sources', t.name);
    const truth = gt.targets.find((x) => x.dir === t.name);
    const bundle = platformOn(bdir);
    const source = platformOn(sdir);
    const semgrepBundle = semgrepOn(bdir);
    const semgrepSource = semgrepOn(sdir);
    out.targets[t.name] = { groundTruth: truth, platformBundle: bundle, platformSource: source, semgrepBundle, semgrepSource };
    console.log(`\n=== ${t.name} ===`);
    console.log(`  truth: L=${truth.listeners} S=${truth.senders} leaks=${JSON.stringify(truth.leaks)}`);
    console.log(`  platform bundle: L=${bundle.listeners} S=${bundle.senders} states=${JSON.stringify(bundle.states)} origins=${JSON.stringify(bundle.senderOrigins)} leaks=${JSON.stringify(bundle.leaks)}`);
    console.log(`  platform source: L=${source.listeners} S=${source.senders} states=${JSON.stringify(source.states)} origins=${JSON.stringify(source.senderOrigins)} leaks=${JSON.stringify(source.leaks)}`);
    console.log(`  semgrep bundle: ${semgrepBundle.findings} findings ${JSON.stringify(semgrepBundle.byRule)}`);
    console.log(`  semgrep source: ${semgrepSource.findings} findings ${JSON.stringify(semgrepSource.byRule)}`);
  }
  fs.writeFileSync(path.join(ROOT, 'docs', 'proof-run-v14.json'), JSON.stringify(out, null, 2));
  console.log('\nwrote docs/proof-run-v14.json');
}

if (require.main === module) main();
module.exports = { TARGETS, STAGE };
