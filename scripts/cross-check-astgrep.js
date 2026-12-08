'use strict';
// v15 — ast-grep cross-check (tool-survey candidate #5).
//
// Runs the two custom ast-grep rules in scripts/cross-check/astgrep/
// (reconstructed from docs/research/tool-survey-measured-runs.md §4.5
// and re-measured in v15 — 5 findings on the 12-fixture trial set,
// identical to the survey's astgrep-trial.json) over a corpus and
// compares every finding against the deterministic analyser. The rules
// are LOCATORS, not verdicts:
//   * postmessage-wildcard fires on any `$OBJ.postMessage($_, '*')` —
//     compared against the platform's WILDCARD senders.
//   * postmessage-listener-innerhtml fires on `$_.innerHTML = $DATA`
//     lexically inside an inline `addEventListener('message', ...)`
//     callback — it misses innerHTML sinks inside NAMED-function
//     listeners (fixture 160's h1/h2), so platform-unguarded innerHTML
//     sinks with no finding are recorded as misses, and a finding
//     inside a guarded listener is a sink behind a validated listener,
//     not a platform disagreement.
//     v15 rule fix: the survey's rules wrote string literals
//     single-quoted, and ast-grep matches string literals
//     quote-sensitively — the rules missed every double-quoted
//     wildcard send and every double-quoted "message" registration,
//     i.e. all 3 wildcard senders in the minified proof-run bundles.
//     The committed rules list both quote styles explicitly; the
//     fixed rules find 339/339 wildcard senders (the as-surveyed
//     rules found 336/339).
// The survey measured ast-grep as the fastest second locator (8-9 ms
// on the trial set). The platform's OWN Semgrep pack has no innerHTML
// rule at all (0 findings on fixture 02), so ast-grep's innerHTML
// locator is a genuinely new signal for the platform's cross-check
// suite even though its coverage is partial (15/41 confirmed sinks);
// Bearer covers more (40/41) but takes ~3 min over the corpus.
// The innerHTML sink population is the platform's own dataflows —
// EVERY chain step {kind: 'sink', sink: 'innerHTML'}, split into
// confirmed (dataReachesSink) and possible (destructured event data,
// dataReachesSink false, resolution POSSIBLE — 4 generated fixtures
// the dataflow does not confirm). Counting only confirmed steps
// understated the population 37 -> 50 and hid that dataflow gap.
//
// Usage:
//   node scripts/cross-check-astgrep.js [dir] [--out <file>] [--trial]
//     dir defaults to fixtures/ (the whole 1489-fixture corpus);
//     --trial runs the 12-fixture survey trial set instead (built from
//     fixtures/ into a temp dir, so it never depends on /tmp).
//   ASTGREP_BIN overrides the binary location (default: `ast-grep` on
//   PATH; install: npm install -g @ast-grep/cli@0.51.3 — note /usr/bin/sg
//   is a system symlink to newgrp, so a global install collides there;
//   a local install + PATH entry works).
// Writes docs/cross-check-astgrep-v15.json by default.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync, execFileSync } = require('child_process');
const { analyzeFile, clearCache } = require('../src/analyze');

const ROOT = path.resolve(__dirname, '..');
const CONFIG = path.join(__dirname, 'cross-check', 'astgrep', 'sgconfig.yml');
const TRIAL_FILES = [
  '01-exact-origin.js', '02-no-origin.js', '04-regex-anchored.js',
  '07-indirect-helper.js', '08-partial-startswith.js',
  '16-false-positive-wrong-value.js', '160-listener-remove-reregister.js',
  '17-wildcard-sender.js', '42-two-listeners.js', '57-set-has-gap.js',
  '68-wildcard-no-check.js', '74-url-object-origin.js',
];
const UNGUARDED_STATES = new Set([
  'NO_ORIGIN_ACCESS_OBSERVED',
  'ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED',
]);

function resolveBinary() {
  return process.env.ASTGREP_BIN || 'ast-grep';
}

function astGrepVersion(bin) {
  return execFileSync(bin, ['--version'], { encoding: 'utf8' }).trim();
}

function runAstGrep(bin, dir) {
  const out = execSync(`"${bin}" scan --config "${CONFIG}" "${dir}" --json`, {
    cwd: ROOT, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 10 * 60 * 1000,
  });
  const parsed = JSON.parse(out);
  return Array.isArray(parsed) ? parsed : [];
}

// Same method as scripts/cross-check-semsec.js listenerAtLine:
// prefer the callback span, then the nearest registration at or
// before the line, else the first registration.
function listenerAtLine(listeners, line) {
  if (!listeners.length || line == null) return null;
  const inCallback = listeners.filter((l) => {
    const loc = l.callback && l.callback.location;
    return loc && line >= loc.start.line && line <= loc.end.line;
  });
  if (inCallback.length) return inCallback[0];
  const byLine = listeners
    .map((l) => ({ l, line: l.registration && l.registration.location ? l.registration.location.start.line : null }))
    .filter((x) => x.line !== null);
  const exact = byLine.find((x) => x.line === line);
  if (exact) return exact.l;
  const before = byLine.filter((x) => x.line <= line).sort((a, b) => b.line - a.line);
  if (before.length) return before[0].l;
  return byLine.sort((a, b) => a.line - b.line)[0].l;
}

function stateOf(listener, analysis) {
  const entry = (analysis.originAnalyses || []).find((o) => o.listenerId === listener.id);
  return entry ? entry.state : 'UNKNOWN';
}

function buildTrialDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v15-astgrep-trial-'));
  for (const f of TRIAL_FILES) fs.copyFileSync(path.join(ROOT, 'fixtures', f), path.join(dir, f));
  return dir;
}

function main(argv) {
  const args = argv || process.argv.slice(2);
  const trial = args.includes('--trial');
  const outIdx = args.indexOf('--out');
  const outFile = outIdx >= 0 ? args[outIdx + 1] : path.join(ROOT, 'docs', 'cross-check-astgrep-v15.json');
  const bin = resolveBinary();
  const version = astGrepVersion(bin);
  // Positional dir only: skip option flags AND their values (a --out
  // value in first position used to land in `dir` — the v7 argv
  // lesson: flags are parsed from [arg, ...rest], not assumed away).
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') { i++; continue; }
    if (args[i].startsWith('--')) continue;
    positional.push(args[i]);
  }
  const dir = trial ? buildTrialDir() : (positional[0] || path.join(ROOT, 'fixtures'));
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', 'manifest.json'), 'utf8'));

  const findings = runAstGrep(bin, dir);
  const byRule = {};
  for (const f of findings) byRule[f.ruleId] = (byRule[f.ruleId] || 0) + 1;

  clearCache();
  const JS_EXTS = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx']);
  const corpusFiles = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && JS_EXTS.has(path.extname(e.name).toLowerCase())) corpusFiles.push(p);
    }
  };
  walk(dir);
  corpusFiles.sort();
  const analyses = new Map();
  const platformTotals = { files: corpusFiles.length, listeners: 0, unguardedListeners: 0, wildcardSenders: 0, unguardedInnerHtmlSinks: 0, unguardedInnerHtmlSinksConfirmed: 0 };
  for (const abs of corpusFiles) {
    try {
      const a = analyzeFile(abs);
      analyses.set(abs, a);
      platformTotals.listeners += (a.listeners || []).length;
      for (const l of a.listeners || []) {
        if (UNGUARDED_STATES.has(stateOf(l, a))) platformTotals.unguardedListeners += 1;
      }
      platformTotals.wildcardSenders += (a.senders || []).filter((s) => s.targetOrigin && s.targetOrigin.classification === 'WILDCARD').length;
      // Unguarded innerHTML sinks, from the platform's own dataflows:
      // a chain step {kind: 'sink', sink: 'innerHTML',
      // dataReachesSink: true} whose listener is unguarded. (The
      // taint engine's dom-sink leak list is credential-taint only —
      // `html` is not a TAINT_KEY — so the dataflow sink steps are
      // the right population, not the leak list and not a lexical
      // `.innerHTML =` scan, which would count static assignments.)
      const stateByListener = new Map((a.originAnalyses || []).map((o) => [o.listenerId, o.state]));
      for (const df of a.dataflows || []) {
        if (!UNGUARDED_STATES.has(stateByListener.get(df.listenerId))) continue;
        for (const step of df.chain || []) {
          if (step.kind === 'sink' && step.sink === 'innerHTML') {
            platformTotals.unguardedInnerHtmlSinks += 1;
            if (step.dataReachesSink) platformTotals.unguardedInnerHtmlSinksConfirmed += 1;
          }
        }
      }
    } catch { analyses.set(abs, null); }
  }

  const wildcard = { findings: byRule['postmessage-wildcard'] || 0, agreedWithPlatform: 0, platformWildcardSenders: platformTotals.wildcardSenders, platformWildcardSendersCovered: 0, platformWildcardSendersUncovered: [] };
  const innerHtml = { findings: byRule['postmessage-listener-innerhtml'] || 0, hitsOnUnguardedListeners: 0, onGuardedListeners: 0, unmatched: 0, platformUnguardedSinks: platformTotals.unguardedInnerHtmlSinks, platformUnguardedSinksConfirmed: platformTotals.unguardedInnerHtmlSinksConfirmed, platformUnguardedSinksMissed: [] };

  for (const f of findings) {
    const abs = path.resolve(f.file);
    const a = analyses.get(abs);
    const line = f.range && f.range.start ? f.range.start.line + 1 : null; // ast-grep lines are 0-based
    if (!a) { if (f.ruleId === 'postmessage-listener-innerhtml') innerHtml.unmatched += 1; continue; }
    if (f.ruleId === 'postmessage-wildcard') {
      const wild = (a.senders || []).filter((s) => s.targetOrigin && s.targetOrigin.classification === 'WILDCARD');
      if (wild.length) wildcard.agreedWithPlatform += 1;
    } else if (f.ruleId === 'postmessage-listener-innerhtml') {
      const l = listenerAtLine(a.listeners || [], line);
      if (!l) { innerHtml.unmatched += 1; continue; }
      const st = stateOf(l, a);
      if (UNGUARDED_STATES.has(st)) innerHtml.hitsOnUnguardedListeners += 1;
      else innerHtml.onGuardedListeners += 1;
    }
  }

  // Platform WILDCARD senders and unguarded innerHTML sinks with no
  // ast-grep finding at the same line.
  for (const abs of corpusFiles) {
    const a = analyses.get(abs);
    if (!a) continue;
    const rel = abs.startsWith(ROOT) ? path.relative(ROOT, abs) : abs;
    const wildLines = new Set(findings.filter((f) => path.resolve(f.file) === abs && f.ruleId === 'postmessage-wildcard').map((f) => f.range.start.line + 1));
    for (const s of a.senders || []) {
      if (!s.targetOrigin || s.targetOrigin.classification !== 'WILDCARD') continue;
      const line = s.location ? s.location.start.line : null;
      if (line === null || !wildLines.has(line)) wildcard.platformWildcardSendersUncovered.push({ file: rel, line });
      else wildcard.platformWildcardSendersCovered += 1;
    }
    const htmlLines = new Set(findings.filter((f) => path.resolve(f.file) === abs && f.ruleId === 'postmessage-listener-innerhtml').map((f) => f.range.start.line + 1));
    const stateByListener = new Map((a.originAnalyses || []).map((o) => [o.listenerId, o.state]));
    for (const df of a.dataflows || []) {
      if (!UNGUARDED_STATES.has(stateByListener.get(df.listenerId))) continue;
      for (const step of df.chain || []) {
        if (step.kind === 'sink' && step.sink === 'innerHTML') {
          const ln = step.location && step.location.start ? step.location.start.line : null;
          if (ln !== null && !htmlLines.has(ln)) innerHtml.platformUnguardedSinksMissed.push({ file: rel, line: ln, dataReachesSink: !!step.dataReachesSink });
        }
      }
    }
  }

  const record = {
    version: '15.0.0',
    generatedAt: new Date().toISOString(),
    tool: 'ast-grep (@ast-grep/cli, npm) with the two custom rules in scripts/cross-check/astgrep/',
    astGrepVersion: version,
    config: 'scripts/cross-check/astgrep/sgconfig.yml',
    corpus: { dir: trial ? 'trial (12 fixtures)' : path.relative(ROOT, dir), fixtures: manifest.fixtures.length, filesWalked: platformTotals.files },
    platformTotals,
    totals: { findings: findings.length, byRule },
    comparison: {
      note: 'ast-grep rules are LOCATORS, not verdicts. The innerHTML rule fires only on assignments lexically inside an inline addEventListener callback, so it misses innerHTML sinks in named-function listeners; agreement is measured per listener against the deterministic analyser, never assumed.',
      wildcard,
      innerHtml,
    },
  };
  fs.writeFileSync(outFile, JSON.stringify(record, null, 2));
  console.log(`ast-grep cross-check: ${findings.length} findings (${JSON.stringify(byRule)}) over ${platformTotals.files} files`);
  console.log(`  wildcard: ${wildcard.agreedWithPlatform}/${wildcard.findings} findings agree with platform WILDCARD senders; platform senders covered ${wildcard.platformWildcardSendersCovered}/${wildcard.platformWildcardSenders}`);
  console.log(`  innerHTML: ${innerHtml.hitsOnUnguardedListeners} findings inside unguarded listeners, ${innerHtml.onGuardedListeners} inside guarded listeners, ${innerHtml.platformUnguardedSinksMissed.length} unguarded sinks missed`);
  console.log(`wrote ${outFile}`);
  if (trial) fs.rmSync(dir, { recursive: true, force: true });
  return record;
}

if (require.main === module) main();
module.exports = { main, runAstGrep, resolveBinary, astGrepVersion, TRIAL_FILES, listenerAtLine };
