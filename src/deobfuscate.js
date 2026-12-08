'use strict';
// v16 — webcrack pre-stage (MEASURED, not assumed).
//
// The v14 survey measured webcrack 2.16.0 on the 6 proof-run bundles
// (esbuild-minified, NOT obfuscated) and found detection gain 0 on
// every target — it was NOT integrated and the dependency was
// uninstalled. v16 re-measures on a genuinely obfuscated target
// (fixtures/proof-run/webcrack-obfuscated/, built with
// javascript-obfuscator 4.1.0: string-array + base64 + control-flow
// flattening + hex identifiers): the platform finds NOTHING on the
// obfuscated bundle directly (0 listeners / 0 senders / 0 leaks vs
// ground truth 2 / 2 / 4), and webcrack recovers the full ground
// truth (2 listeners, 2 senders, 4 leaks, identical to the analysis
// of the original bundle). Detection gain +2/+2/+4 — so webcrack IS
// integrated here, as an OPT-IN pre-stage: it never runs by default,
// never changes a verdict on plain code, and the scan records exactly
// which files were deobfuscated and how.
//
// Shape of the integration:
//   * looksObfuscated(content) — heuristic detector for
//     obfuscator.io-style output (string-array decoder + base64
//     alphabet + hex identifiers). Conservative by construction:
//     webcrack's own output still carries hex identifiers, but the
//     decoder and the alphabet are gone, so it does NOT re-trigger.
//   * runWebcrack(inputFile, outDir) — spawns the webcrack binary
//     (WEBCRACK_BIN, else `webcrack` on PATH, else `npx -y
//     webcrack@2.16.0` — the npx fallback downloads once, then uses
//     the npx cache). Throws a clear error when nothing is available.
//   * deobfuscateContent({ content, fileName }) — the scan hook:
//     writes the content to a temp file, runs webcrack when the
//     content looks obfuscated, reads the main output back. Returns
//     { deobfuscated, content, outputFile, via, reason, signals }.
//   * scanFile / scanDirectory honour { deobfuscate: true } (serial
//     only — the parallel scan ignores the flag; the CLI warns).
//     The analysed filePath stays the ORIGINAL path; the report
//     carries report.deobfuscations + report.deobfuscatedFiles, and
//     attribution marks deobfuscated-file leaks origin 'unknown'
//     (the original bundle's source map does not apply to
//     deobfuscated positions — never guessed).
//
// webcrack is an external binary, never a package dependency: the
// default scan works without it, and every live test below skips
// when it is absent (the committed record docs/webcrack-v16.json
// pins the measured numbers and never skips).
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const WEBCRACK_VERSION = '2.16.0';
const WEBCRACK_PACKAGE = `webcrack@${WEBCRACK_VERSION}`;

// The base64 alphabet literal inside an obfuscator.io string-array
// decoder (the decoder rebuilds strings with String.fromCharCode).
const BASE64_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/=';
const HEX_ID_RE = /\b_0x[a-f0-9]{3,}\b/g;
// A string-array decoder defined as a function with TWO hex-
// identifier parameters: `function _0x...(a, b) { ... }` or
// `_0x... = function (a, b) { ... }`. The two-param shape is the
// discriminator: a plain handler renamed by webcrack
// (`function _0x4c353b(event) { ... }`, one param) must NOT fire —
// v16 caught this false positive on webcrack's own output, where
// every handler keeps a mangled _0x name.
const STRING_ARRAY_FN_RE = /(?:function\s+_0x[a-f0-9]+\s*\(\s*_0x[a-f0-9]+\s*,\s*_0x[a-f0-9]+\s*\)|_0x[a-f0-9]+\s*=\s*function\s*\(\s*_0x[a-f0-9]+\s*,\s*_0x[a-f0-9]+\s*\))/;
// A rotator call: `_0x...( _0x..., _0x... )` — the decoder invoked
// with two hex-identifier arguments.
const ROTATOR_CALL_RE = /_0x[a-f0-9]+\s*\(\s*_0x[a-f0-9]+\s*,\s*_0x[a-f0-9]+\s*\)/;

// Heuristic detector for obfuscator.io-style output. Returns
// { obfuscated, signals } — signals name every rule that fired, so a
// false positive can be diagnosed from the record instead of guessed.
// The rules are conjunctive on purpose: hex identifiers alone are
// NOT enough (webcrack's own output keeps mangled _0x names, and
// minified code is full of short identifiers) — a decoder artefact
// must be present as well.
function looksObfuscated(content) {
  const signals = [];
  if (typeof content !== 'string' || !content) return { obfuscated: false, signals };
  const hexIds = new Set(content.match(HEX_ID_RE) || []);
  const hasB64 = content.includes(BASE64_ALPHABET);
  const hasStrArrFn = STRING_ARRAY_FN_RE.test(content);
  const hasRotator = ROTATOR_CALL_RE.test(content);
  if (hasB64 && hexIds.size >= 3) signals.push(`base64-alphabet+${hexIds.size}-hex-identifiers`);
  if (hasStrArrFn && hexIds.size >= 3) signals.push('string-array-function');
  if (hasRotator && hexIds.size >= 5) signals.push('string-array-rotator-call');
  return { obfuscated: signals.length > 0, signals };
}

function commandExists(cmd) {
  try {
    execFileSync(cmd, ['--version'], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 20000 });
    return true;
  } catch { return false; }
}

// Resolve the webcrack invocation: [argv..., via]. WEBCRACK_BIN wins
// (like ASTGREP_BIN / BEARER_BIN), then `webcrack` on PATH, then the
// npx fallback (downloads once, then uses the npx cache). Returns
// null when nothing can run it.
function resolveWebcrack() {
  if (process.env.WEBCRACK_BIN) return { argv: [process.env.WEBCRACK_BIN], via: 'env:WEBCRACK_BIN' };
  if (commandExists('webcrack')) return { argv: ['webcrack'], via: 'path' };
  if (commandExists('npx')) return { argv: ['npx', '-y', WEBCRACK_PACKAGE], via: `npx:${WEBCRACK_PACKAGE}` };
  return null;
}

function isWebcrackAvailable() {
  return resolveWebcrack() !== null;
}

function webcrackVersion() {
  const resolved = resolveWebcrack();
  if (!resolved) return null;
  try {
    const out = execFileSync(resolved.argv[0], [...resolved.argv.slice(1), '--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000 });
    return String(out || '').trim() || null;
  } catch { return null; }
}

// Run webcrack on one input file into outDir (created). Returns
// { outDir, files, via } with files the .js outputs found, largest
// first. Throws a clear error when webcrack is unavailable, fails to
// launch, exits non-zero, or produces no output.
function runWebcrack(inputFile, outDir) {
  const resolved = resolveWebcrack();
  if (!resolved) throw new Error('webcrack is not available (no WEBCRACK_BIN, no webcrack on PATH, no npx)');
  fs.mkdirSync(outDir, { recursive: true });
  const argv = [...resolved.argv, inputFile, '-o', outDir, '--force'];
  const r = spawnSync(argv[0], argv.slice(1), { encoding: 'utf8', timeout: 180000 });
  if (r.error) throw new Error(`webcrack failed to launch (${resolved.via}): ${r.error.message}`);
  if (r.status !== 0) throw new Error(`webcrack exited ${r.status} (${resolved.via}): ${(r.stderr || r.stdout || '').slice(0, 500)}`);
  const files = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && p.endsWith('.js')) files.push(p);
    }
  };
  walk(outDir);
  if (!files.length) throw new Error(`webcrack produced no .js output in ${outDir}`);
  files.sort((a, b) => fs.statSync(b).size - fs.statSync(a).size);
  return { outDir, files, via: resolved.via, version: WEBCRACK_VERSION };
}

// Scan hook: deobfuscate one file's content when it looks obfuscated.
// Returns { deobfuscated: true, content, outputFile, via, signals }
// on success, or { deobfuscated: false, reason, signals } when the
// content is not obfuscated, webcrack is unavailable, or the run
// fails (the caller then analyses the original content — a failed
// pre-stage never blocks the scan, and the reason is recorded).
function deobfuscateContent({ content, fileName = 'input.js' } = {}) {
  const { obfuscated, signals } = looksObfuscated(content);
  if (!obfuscated) return { deobfuscated: false, reason: 'not obfuscated (no decoder signals)', signals };
  if (!isWebcrackAvailable()) return { deobfuscated: false, reason: 'webcrack is not available (no WEBCRACK_BIN, no webcrack on PATH, no npx)', signals };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'webcrack-'));
  try {
    const inputFile = path.join(tmp, path.basename(fileName));
    fs.writeFileSync(inputFile, content, 'utf8');
    const outDir = path.join(tmp, 'out');
    const run = runWebcrack(inputFile, outDir);
    const main = run.files[0];
    const out = fs.readFileSync(main, 'utf8');
    return {
      deobfuscated: true, content: out, outputFile: main, via: run.via, version: run.version, signals,
      note: run.files.length > 1 ? `webcrack unpacked ${run.files.length} files; analysed the largest (${path.basename(main)})` : null,
      extraFiles: run.files.slice(1),
      tmpDir: tmp,
    };
  } catch (e) {
    return { deobfuscated: false, reason: `webcrack run failed: ${e.message}`, signals };
  }
}

module.exports = {
  WEBCRACK_VERSION, WEBCRACK_PACKAGE, looksObfuscated, resolveWebcrack,
  isWebcrackAvailable, webcrackVersion, runWebcrack, deobfuscateContent,
};
