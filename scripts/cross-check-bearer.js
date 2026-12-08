'use strict';
// v15 — Bearer cross-check (tool-survey candidate #6, strongest new
// cross-check in the survey's measured runs).
//
// Runs Bearer 2.1.3 (`bearer scan <dir> --format json`) over a corpus
// and compares its three postMessage finding classes against the
// deterministic analyser. The rules are LOCATORS / INVENTORY, not
// verdicts:
//   * javascript_lang_post_message_origin fires on wildcard senders —
//     compared against the platform's WILDCARD senders.
//   * javascript_lang_message_handler_origin fires on message-listener
//     registrations — compared against the platform's listener
//     inventory (it misses named-function registrations: fixture 160's
//     h1/h2 register by name, so Bearer finds 11/13 listeners on the
//     trial set; the misses are recorded, not hidden).
//   * javascript_lang_dangerous_insert_html fires on any unsanitised
//     innerHTML assignment — compared per listener against the
//     platform's verdict (a finding inside a guarded listener, e.g.
//     fixture 160's h1, is a sink behind a validated listener, i.e.
//     the survey's +1 FP; a finding inside an unguarded listener is a
//     locator hit). The sink population is the platform's own
//     dataflows (chain step {kind: 'sink', sink: 'innerHTML'} —
//     confirmed and possible/destructured alike; see
//     scripts/cross-check-astgrep.js for why the denominator is 50 (37 confirmed + 13 possible),
//     not 37).
// Measured v15 limits (full corpus, 1582 files): the listener
// inventory covers only plain addEventListener registrations —
// 612/1453 platform listeners, missing aliased/wrapper/class-method/
// emitter/named-function registrations — and Bearer finds ZERO
// findings in either minified proof-run bundle (67 KB Vue, 223 KB
// React): the 3 bundle wildcard senders and the bundle innerHTML
// sink are all missed there, while the same code unminified is found
// (verified on a mini control file). Bundle blindness is recorded as
// observed; the mechanism (size/minified-line filter) is not
// established.
// Bearer exits 1 when findings exist — that is normal, not a failure.
// Other Bearer rule classes (if any fire on the corpus) are counted in
// totals.byRule but not compared: only the three postMessage classes
// are in scope for this leg.
//
// Usage:
//   node scripts/cross-check-bearer.js [dir] [--out <file>] [--trial]
//     dir defaults to fixtures/ (the whole 1489-fixture corpus);
//     --trial runs the 12-fixture survey trial set instead (built from
//     fixtures/ into a temp dir, so it never depends on /tmp).
//   BEARER_BIN overrides the binary location (default: `bearer` on
//   PATH; install: download bearer_2.1.3_linux_amd64.tar.gz from
//   GitHub releases, Bearer/bearer — the extracted binary is ~73 MB
//   and needs no install step).
// Writes docs/cross-check-bearer-v15.json by default.
//
// Incident note (survey, §4.6): one exec turn running the Bearer
// scan returned userConfirmationRequired/timed_out AFTER the scan had
// completed and written its evidence file; it was not re-run. The v15
// re-measurement (2026-12-08) ran clean: exit 1 with findings, JSON
// written, 18 findings identical to the survey's bearer-trial.json.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { analyzeFile, clearCache } = require('../src/analyze');

const ROOT = path.resolve(__dirname, '..');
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
const POSTMESSAGE_RULES = new Set([
  'javascript_lang_post_message_origin',
  'javascript_lang_message_handler_origin',
  'javascript_lang_dangerous_insert_html',
]);

function binaryOnPath(name) {
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    const p = path.join(dir, name);
    try { fs.accessSync(p, fs.constants.X_OK); return p; } catch { /* not here */ }
  }
  return null;
}

function resolveBinary() {
  if (process.env.BEARER_BIN) return process.env.BEARER_BIN;
  // v17: `bearer` is NOT on PATH in a bare exec shell (the survey
  // installed it as ~/.local/bin/bearer -> ~/workspace/tool-survey-v15/
  // bearer-bin/bearer, and ~/.local/bin is not in PATH there), so the
  // live tests skipped as "not installed" even though the binary was
  // present. Fall back to the two known install locations before
  // giving up and returning the bare name.
  const onPath = binaryOnPath('bearer');
  if (onPath) return onPath;
  for (const cand of [
    path.join(os.homedir(), '.local', 'bin', 'bearer'),
    path.join(os.homedir(), 'workspace', 'tool-survey-v15', 'bearer-bin', 'bearer'),
  ]) {
    try { fs.accessSync(cand, fs.constants.X_OK); return cand; } catch { /* not here */ }
  }
  return 'bearer';
}

function bearerVersion(bin) {
  // `bearer version` writes its version line to STDERR, not stdout.
  // --disable-version-check: see runBearer (the version check phones
  // home to api.cycode.com and must not run in this leg at all).
  const res = spawnSync(bin, ['version', '--disable-version-check'], { encoding: 'utf8' });
  const text = ((res.stdout || '') + '\n' + (res.stderr || '')).trim();
  return text.split('\n')[0];
}

function flattenFindings(data) {
  const out = [];
  for (const sev of ['critical', 'high', 'medium', 'low']) {
    for (const f of data[sev] || []) out.push({ ...f, severity: sev });
  }
  return out;
}

// NOTE on --disable-version-check: it does NOT stop the version API
// call in Bearer 2.1.3 — a --debug run shows the GET to
// api.cycode.com still fires and times out (Client.Timeout). The flag
// is kept (it suppresses the update notice), but the phone-home call
// still happens and the runtime still gates it on a user approval
// (pending approval for api.cycode.com observed 2026-12-08). Under
// full-suite load that gate held the scan twice and it came back with
// 0 findings (full suite 315/317, both Bearer live tests empty at
// 46-65 s), and once more on a standalone full-corpus run; standalone
// and small-parallel runs return full findings. The mechanism is a
// load/gate race, not a rule or flag effect — the same script returns
// 1369 findings on a re-run. Mitigation, not a weakening: an empty
// result on a non-empty corpus is retried once, and if it is still
// empty the scan FAILS LOUDLY instead of writing an empty record
// (an earlier 0-findings run overwrote the good committed record and
// had to be restored with git checkout). The committed record
// (docs/cross-check-bearer-v15.json) is the pinned evidence; the live
// tests skip (with the reason) when the tool cannot run to
// completion, the same way they skip when it is not installed.
// v17 re-run (2026-12-08): the api.cycode.com approval LANDED
// (userConfirmationStatus: approved). The trial scan STILL returned 0
// findings on attempt 1 (the gate race is not fixed by the approval —
// it is a load race, and the retry is what saves it); the retry
// returned the exact 18. The full-corpus run needed no retry:
// 1394 findings over 1595 files. Record: docs/research/bearer-v17.json
// + docs/research/bearer-v17.md. The script still stamps version
// 15.0.0 (it is the v15 leg); the v17 record file carries the date.
function runBearer(bin, dir) {
  let lastError = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'v15-bearer-'));
    const outFile = path.join(tmp, 'bearer.json');
    try {
      const res = spawnSync(bin, ['scan', dir, '--format', 'json', '--output', outFile, '--quiet', '--disable-version-check'], {
        cwd: ROOT, encoding: 'utf8', timeout: 30 * 60 * 1000, maxBuffer: 512 * 1024 * 1024,
      });
      // Bearer exits 1 when findings exist; 0 when clean. Anything else
      // (or no output file) is a real failure.
      if (!fs.existsSync(outFile)) {
        lastError = new Error(`bearer scan produced no output (exit ${res.status}, stderr: ${(res.stderr || '').slice(0, 500)})`);
      } else if (res.status !== 0 && res.status !== 1) {
        lastError = new Error(`bearer scan exited ${res.status}: ${(res.stderr || '').slice(0, 500)}`);
      } else {
        const findings = flattenFindings(JSON.parse(fs.readFileSync(outFile, 'utf8')));
        if (findings.length > 0) return findings;
        lastError = new Error('bearer scan returned 0 findings on a non-empty corpus (load/gate race — see header note)');
      }
    } catch (e) {
      lastError = e;
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
    if (attempt === 1) console.error(`bearer scan attempt 1 failed (${lastError.message}); retrying once`);
  }
  throw lastError;
}


// Bearer reports full_filename relative to the scanned target when
// the target was given as a relative path, absolute otherwise; resolve
// against the scan dir as a fallback so findings always map to the
// walked corpus files.
function findingPath(f, dir) {
  const raw = f.full_filename || f.filename;
  const abs = path.resolve(raw);
  if (fs.existsSync(abs)) return abs;
  return path.resolve(dir, raw);
}

// Same method as scripts/cross-check-semsec.js listenerAtLine.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v15-bearer-trial-'));
  for (const f of TRIAL_FILES) fs.copyFileSync(path.join(ROOT, 'fixtures', f), path.join(dir, f));
  return dir;
}

function main(argv) {
  const args = argv || process.argv.slice(2);
  const trial = args.includes('--trial');
  const outIdx = args.indexOf('--out');
  const outFile = outIdx >= 0 ? args[outIdx + 1] : path.join(ROOT, 'docs', 'cross-check-bearer-v15.json');
  const bin = resolveBinary();
  const version = bearerVersion(bin);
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

  const findings = runBearer(bin, dir);
  const byRule = {};
  for (const f of findings) byRule[f.id] = (byRule[f.id] || 0) + 1;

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

  const wildcard = { findings: byRule['javascript_lang_post_message_origin'] || 0, agreedWithPlatform: 0, platformWildcardSenders: platformTotals.wildcardSenders, platformWildcardSendersCovered: 0, platformWildcardSendersUncovered: [] };
  const listenerInventory = { findings: byRule['javascript_lang_message_handler_origin'] || 0, platformListeners: platformTotals.listeners, platformListenersCovered: 0, platformListenersMissed: [] };
  const innerHtml = { findings: byRule['javascript_lang_dangerous_insert_html'] || 0, hitsOnUnguardedListeners: 0, onGuardedListeners: 0, unmatched: 0, platformUnguardedSinks: platformTotals.unguardedInnerHtmlSinks, platformUnguardedSinksConfirmed: platformTotals.unguardedInnerHtmlSinksConfirmed, platformUnguardedSinksMissed: [] };

  for (const f of findings) {
    if (!POSTMESSAGE_RULES.has(f.id)) continue;
    const abs = findingPath(f, dir);
    const a = analyses.get(abs);
    const line = f.line_number;
    if (!a) {
      if (f.id === 'javascript_lang_dangerous_insert_html') innerHtml.unmatched += 1;
      continue;
    }
    if (f.id === 'javascript_lang_post_message_origin') {
      const wild = (a.senders || []).filter((s) => s.targetOrigin && s.targetOrigin.classification === 'WILDCARD');
      if (wild.length) wildcard.agreedWithPlatform += 1;
    } else if (f.id === 'javascript_lang_message_handler_origin') {
      // A finding at a registration line covers that listener.
      const l = (a.listeners || []).find((x) => x.registration && x.registration.location && x.registration.location.start.line === line)
        || listenerAtLine(a.listeners || [], line);
      if (l) listenerInventory.platformListenersCovered += 1;
    } else if (f.id === 'javascript_lang_dangerous_insert_html') {
      const l = listenerAtLine(a.listeners || [], line);
      if (!l) { innerHtml.unmatched += 1; continue; }
      const st = stateOf(l, a);
      if (UNGUARDED_STATES.has(st)) innerHtml.hitsOnUnguardedListeners += 1;
      else innerHtml.onGuardedListeners += 1;
    }
  }

  // Platform-side misses: WILDCARD senders, listeners, and unguarded
  // innerHTML sinks with no Bearer finding at the same line.
  for (const abs of corpusFiles) {
    const a = analyses.get(abs);
    if (!a) continue;
    const rel = abs.startsWith(ROOT) ? path.relative(ROOT, abs) : abs;
    const wildLines = new Set(findings.filter((f) => f.id === 'javascript_lang_post_message_origin' && findingPath(f, dir) === abs).map((f) => f.line_number));
    for (const s of a.senders || []) {
      if (!s.targetOrigin || s.targetOrigin.classification !== 'WILDCARD') continue;
      const line = s.location ? s.location.start.line : null;
      if (line === null || !wildLines.has(line)) wildcard.platformWildcardSendersUncovered.push({ file: rel, line });
      else wildcard.platformWildcardSendersCovered += 1;
    }
    const handlerLines = new Set(findings.filter((f) => f.id === 'javascript_lang_message_handler_origin' && findingPath(f, dir) === abs).map((f) => f.line_number));
    for (const l of a.listeners || []) {
      const line = l.registration && l.registration.location ? l.registration.location.start.line : null;
      if (line === null || !handlerLines.has(line)) {
        listenerInventory.platformListenersMissed.push({ file: rel, line, state: stateOf(l, a) });
      }
    }
    const htmlLines = new Set(findings.filter((f) => f.id === 'javascript_lang_dangerous_insert_html' && findingPath(f, dir) === abs).map((f) => f.line_number));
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
    tool: 'Bearer 2.1.3 (Bearer/bearer, static binary ~73 MB, no install step)',
    bearerVersion: version,
    corpus: { dir: trial ? 'trial (12 fixtures)' : path.relative(ROOT, dir), fixtures: manifest.fixtures.length, filesWalked: platformTotals.files },
    platformTotals,
    totals: { findings: findings.length, byRule },
    comparison: {
      note: 'Bearer rules are LOCATORS / INVENTORY, not verdicts. The origin rule fires on every listener registration (guarded or not) and misses named-function registrations; the innerHTML rule fires on any unsanitised innerHTML assignment (guarded or not). Agreement is measured per listener/sender against the deterministic analyser, never assumed.',
      wildcard,
      listenerInventory,
      innerHtml,
    },
  };
  fs.writeFileSync(outFile, JSON.stringify(record, null, 2));
  console.log(`bearer cross-check: ${findings.length} findings (${JSON.stringify(byRule)}) over ${platformTotals.files} files`);
  console.log(`  wildcard: ${wildcard.agreedWithPlatform}/${wildcard.findings} findings agree with platform WILDCARD senders; platform senders covered ${wildcard.platformWildcardSendersCovered}/${wildcard.platformWildcardSenders}`);
  console.log(`  listener inventory: ${listenerInventory.findings} findings, platform listeners covered ${listenerInventory.platformListenersCovered}/${listenerInventory.platformListeners} (${listenerInventory.platformListenersMissed.length} missed)`);
  console.log(`  innerHTML: ${innerHtml.hitsOnUnguardedListeners} findings inside unguarded listeners, ${innerHtml.onGuardedListeners} inside guarded listeners, ${innerHtml.platformUnguardedSinksMissed.length} unguarded sinks missed`);
  console.log(`wrote ${outFile}`);
  if (trial) fs.rmSync(dir, { recursive: true, force: true });
  return record;
}

if (require.main === module) main();
module.exports = { main, runBearer, resolveBinary, bearerVersion, TRIAL_FILES, POSTMESSAGE_RULES, listenerAtLine };
