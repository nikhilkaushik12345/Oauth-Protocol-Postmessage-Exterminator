'use strict';
// v14 — semsec cross-check (integrated tool-survey candidate #3).
//
// Runs the semsec Semgrep rule pack (RobustaStudio/semsec, MIT — the
// survey's measured-runs top-3 candidate) over a corpus with the
// platform's own Semgrep install, and compares every finding against the
// deterministic analyser. The semsec rules are LOCATORS, not verdicts:
//   * robusta-vibe-postmessage-no-origin fires on every inline-function
//     listener, guarded or not (it does not resolve indirect/regex/
//     allowlist/helper/URL-wrapped validation) and misses named-function
//     listeners entirely — so each finding is classified against the
//     platform's per-listener verdict (unguarded = locator hit,
//     guarded = known locator FP), and platform-unguarded listeners
//     with no finding are recorded as semsec misses.
//   * robusta-vibe-postmessage-wildcard is compared against the
//     platform's WILDCARD senders; robusta-vibe-dom-innerhtml against
//     the platform's dom-sink taint leaks.
// The canonical rule files live in semgrep/rules-extra/ (the survey
// evidence copies stay in docs/research/tool-survey/).
//
// Usage:
//   node scripts/cross-check-semsec.js [dir] [--out <file>]
//     dir defaults to fixtures/ (the whole 1489-fixture corpus);
//     --trial runs the 12-fixture survey trial set instead.
// Writes docs/cross-check-semsec-v14.json by default.
// Semgrep needs the user-site PYTHONPATH/PATH quirk (root python does
// not put ~/.local/lib/.../site-packages on sys.path); the script sets
// both for its child process.
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { analyzeFile, clearCache } = require('../src/analyze');

const ROOT = path.resolve(__dirname, '..');
const RULES = [
  'semgrep/rules-extra/semsec-react-vue.yaml',
  'semgrep/rules-extra/semsec-js-taint.yaml',
];
const POSTMESSAGE_RULES = new Set([
  'robusta-vibe-postmessage-no-origin',
  'robusta-vibe-postmessage-wildcard',
  'robusta-vibe-dom-innerhtml',
]);
const UNGUARDED_STATES = new Set([
  'NO_ORIGIN_ACCESS_OBSERVED',
  'ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED',
]);

function ruleId(checkId) {
  return String(checkId || '').split('.').pop();
}

function runSemgrep(dir) {
  const configArgs = RULES.map((r) => `--config ${path.join(ROOT, r)}`).join(' ');
  const env = {
    ...process.env,
    PYTHONPATH: '/home/hatch/.local/lib/python3.12/site-packages',
    PATH: `${process.env.HOME}/.local/bin:${process.env.PATH}`,
  };
  const out = execSync(`semgrep ${configArgs} --json --quiet "${dir}"`, {
    cwd: ROOT, env, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 30 * 60 * 1000,
  });
  return JSON.parse(out);
}

function listenerAtLine(listeners, line) {
  if (!listeners.length || line == null) return null;
  // Prefer the callback span: a finding inside a named-function body
  // (e.g. an innerHTML assignment at the function's line) belongs to
  // that function even when registration happens later in the file
  // (fixture 160 registers h1/h2 at lines 9/11, bodies at 2-5/6-8).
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

function main() {
  const args = process.argv.slice(2);
  const trial = args.includes('--trial');
  const outIdx = args.indexOf('--out');
  const outFile = outIdx >= 0 ? args[outIdx + 1] : path.join(ROOT, 'docs', 'cross-check-semsec-v14.json');
  const dir = trial ? '/tmp/tool-survey/trial' : (args.find((a) => !a.startsWith('--')) || path.join(ROOT, 'fixtures'));
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', 'manifest.json'), 'utf8'));

  const semgrepVersion = execSync('semgrep --version', {
    env: { ...process.env, PYTHONPATH: '/home/hatch/.local/lib/python3.12/site-packages', PATH: `${process.env.HOME}/.local/bin:${process.env.PATH}` },
    encoding: 'utf8',
  }).trim();
  const data = runSemgrep(dir);
  const results = data.results || [];

  const byRule = {};
  for (const r of results) {
    const id = ruleId(r.check_id);
    byRule[id] = (byRule[id] || 0) + 1;
  }

  clearCache();
  // ONE file set for the whole comparison: every source file Semgrep
  // scanned under the corpus dir (same extensions as src/scan.js), so
  // the platform denominators and the semsec counts share a population
  // — manifest project dirs, proof-run bundles and .jsx sources included.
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
  const platformTotals = { files: corpusFiles.length, listeners: 0, unguardedListeners: 0, wildcardSenders: 0 };
  for (const abs of corpusFiles) {
    try {
      const a = analyzeFile(abs);
      analyses.set(abs, a);
      platformTotals.listeners += (a.listeners || []).length;
      for (const l of a.listeners || []) {
        if (UNGUARDED_STATES.has(stateOf(l, a))) platformTotals.unguardedListeners += 1;
      }
      platformTotals.wildcardSenders += (a.senders || []).filter((s) => s.targetOrigin && s.targetOrigin.classification === 'WILDCARD').length;
    } catch { analyses.set(abs, null); }
  }
  const filesWithFindings = [...new Set(results.map((r) => path.resolve(r.path)))].sort();

  const noOrigin = { findings: byRule['robusta-vibe-postmessage-no-origin'] || 0, locatorHitsUnguarded: 0, locatorFalsePositivesGuarded: 0, unmatched: 0, guardedFlaggedFiles: {} };
  const wildcard = { findings: byRule['robusta-vibe-postmessage-wildcard'] || 0, agreedWithPlatform: 0, platformWildcardSenders: platformTotals.wildcardSenders, platformWildcardSendersCovered: 0, platformWildcardSendersUncovered: [] };
  // innerHTML: semsec's rule is a generic XSS locator (any event-data ->
  // innerHTML); the platform's dom-sink leak is credential-taint only
  // (TAINT_KEYS: code/token/state/... — `html` is not a taint key), so
  // agreement is measured per LISTENER, not per taint leak: a finding
  // inside an unguarded listener is a locator hit, inside a guarded one
  // it is a sink behind a validated listener.
  const innerHtml = { findings: byRule['robusta-vibe-dom-innerhtml'] || 0, hitsOnUnguardedListeners: 0, onGuardedListeners: 0, unmatched: 0 };
  const semsecMisses = []; // platform-unguarded listeners with no semsec finding

  for (const r of results) {
    const id = ruleId(r.check_id);
    if (!POSTMESSAGE_RULES.has(id)) continue;
    const abs = path.resolve(r.path);
    const a = analyses.get(abs);
    if (!a) { noOrigin.unmatched += (id === 'robusta-vibe-postmessage-no-origin' ? 1 : 0); continue; }
    if (id === 'robusta-vibe-postmessage-no-origin') {
      const line = r.start && r.start.line;
      const l = listenerAtLine(a.listeners || [], line);
      if (!l) { noOrigin.unmatched += 1; continue; }
      const st = stateOf(l, a);
      if (UNGUARDED_STATES.has(st)) noOrigin.locatorHitsUnguarded += 1;
      else {
        noOrigin.locatorFalsePositivesGuarded += 1;
        const rel = abs.startsWith(ROOT) ? path.relative(ROOT, abs) : abs;
        noOrigin.guardedFlaggedFiles[rel] = noOrigin.guardedFlaggedFiles[rel] || { state: st, findings: 0 };
        noOrigin.guardedFlaggedFiles[rel].findings += 1;
      }
    } else if (id === 'robusta-vibe-postmessage-wildcard') {
      const wild = (a.senders || []).filter((s) => s.targetOrigin && s.targetOrigin.classification === 'WILDCARD');
      if (wild.length) wildcard.agreedWithPlatform += 1;
    } else if (id === 'robusta-vibe-dom-innerhtml') {
      const l = listenerAtLine(a.listeners || [], r.start && r.start.line);
      if (!l) { innerHtml.unmatched += 1; continue; }
      const st = stateOf(l, a);
      if (UNGUARDED_STATES.has(st)) innerHtml.hitsOnUnguardedListeners += 1;
      else innerHtml.onGuardedListeners += 1;
    }
  }

  // Platform-unguarded listeners the semsec locator never fired on
  // (named-function listeners, and listeners outside the rule's reach),
  // and platform WILDCARD senders with no semsec finding at the same
  // line — both measured over the whole walked corpus.
  for (const abs of corpusFiles) {
    const a = analyses.get(abs);
    if (!a) continue;
    const rel = abs.startsWith(ROOT) ? path.relative(ROOT, abs) : abs;
    const semsecNoOriginLines = new Set(results.filter((r) => path.resolve(r.path) === abs && ruleId(r.check_id) === 'robusta-vibe-postmessage-no-origin').map((r) => r.start && r.start.line));
    for (const l of a.listeners || []) {
      const st = stateOf(l, a);
      if (!UNGUARDED_STATES.has(st)) continue;
      const line = l.registration && l.registration.location ? l.registration.location.start.line : null;
      if (line === null || !semsecNoOriginLines.has(line)) {
        const matched = [...semsecNoOriginLines].some((sl) => listenerAtLine(a.listeners, sl) === l);
        if (!matched) semsecMisses.push({ file: rel, line, state: st });
      }
    }
    const semsecWildLines = new Set(results.filter((r) => path.resolve(r.path) === abs && ruleId(r.check_id) === 'robusta-vibe-postmessage-wildcard').map((r) => r.start && r.start.line));
    for (const s of a.senders || []) {
      if (!s.targetOrigin || s.targetOrigin.classification !== 'WILDCARD') continue;
      const line = s.location ? s.location.start.line : null;
      if (line === null || !semsecWildLines.has(line)) {
        wildcard.platformWildcardSendersUncovered.push({ file: rel, line });
      } else wildcard.platformWildcardSendersCovered += 1;
    }
  }

  const record = {
    version: '14.0.0',
    generatedAt: new Date().toISOString(),
    tool: 'semsec (RobustaStudio/semsec, MIT) via Semgrep',
    semgrepVersion,
    configs: RULES,
    corpus: { dir: trial ? dir : path.relative(ROOT, dir), fixtures: manifest.fixtures.length, filesWalked: platformTotals.files, filesWithFindings: filesWithFindings.length },
    platformTotals,
    totals: { findings: results.length, byRule },
    comparison: {
      note: 'semsec rules are LOCATORS, not verdicts. The no-origin rule fires on every inline-function listener (guarded or not) and misses named-function listeners; agreement is measured per listener against the deterministic analyser, never assumed.',
      nondeterminismNote: 'Semgrep results on this corpus vary run to run ONLY inside fixtures/337-real-bundle-react/bundle.js (minified React): four runs measured 1341/1345/1358/1371 findings; no-origin was stable at 569 in all four, localstorage at 3; wildcard 337-339, innerHTML 424-429, eval-usage 8-18. Under CPU contention Semgrep finds fewer matches in the minified bundle. The numbers in this record are one measured run; the test pins the stable counts exactly and the volatile ones as ranges.',
      noOrigin,
      wildcard,
      innerHtml,
      semsecMisses,
    },
  };
  fs.writeFileSync(outFile, JSON.stringify(record, null, 2));
  console.log(`semsec cross-check: ${results.length} findings (${JSON.stringify(byRule)}) over ${filesWithFindings.length} files`);
  console.log(`  no-origin locator: ${noOrigin.locatorHitsUnguarded} hits on unguarded listeners, ${noOrigin.locatorFalsePositivesGuarded} FPs on guarded listeners, ${semsecMisses.length} unguarded listeners missed`);
  console.log(`  wildcard: ${wildcard.agreedWithPlatform}/${wildcard.findings} findings agree with platform WILDCARD senders; platform senders covered ${wildcard.platformWildcardSendersCovered}/${wildcard.platformWildcardSenders}`);
  console.log(`  innerHTML: ${innerHtml.hitsOnUnguardedListeners} findings inside unguarded listeners, ${innerHtml.onGuardedListeners} inside guarded listeners, ${innerHtml.unmatched} unmatched (semsec innerHTML is a generic XSS locator; the platform's dom-sink leak is credential-taint only)`);
  console.log(`wrote ${outFile}`);
  return record;
}

if (require.main === module) main();
module.exports = { main, ruleId, runSemgrep, POSTMESSAGE_RULES };
