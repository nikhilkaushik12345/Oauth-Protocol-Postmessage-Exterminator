'use strict';
// v16 — webcrack re-measurement record.
//
// Measures the platform's detection gain from the webcrack pre-stage
// on the genuinely obfuscated target
// fixtures/proof-run/webcrack-obfuscated/ (built with
// javascript-obfuscator 4.1.0; ground truth verified on the source
// and on the plain bundle BEFORE obfuscation, so the expected counts
// are not taken from the obfuscated input itself).
//
// Usage: node scripts/webcrack-measure.js [--out <file>]
//   Default: docs/webcrack-v16.json. Skips (exit 0, no file written)
//   when webcrack is unavailable — the committed record is pinned by
//   a test that never skips, and this script is the tool that
//   regenerates it.
//
// Shape of the record (v16): version, generated, groundTruth,
// platformOnObfuscated (0/0/0 expected), webcrack, platformOnWebcrack
// (ground truth recovered), platformOnOriginalBundle (control),
// gain { listeners, senders, leaks } — the number that decides
// integration (gain > 0 in v16, unlike the v14 survey on
// minified-but-not-obfuscated bundles where it was 0).
const fs = require('fs');
const path = require('path');
const { analyzeSource } = require('../src/analyze');
const { scanFile } = require('../src/scan');
const { isWebcrackAvailable, runWebcrack, webcrackVersion, WEBCRACK_VERSION } = require('../src/deobfuscate');

const DIR = path.join(__dirname, '..', 'fixtures', 'proof-run', 'webcrack-obfuscated');
const DEFAULT_OUT = path.join(__dirname, '..', 'docs', 'webcrack-v16.json');

// Ground truth for the target, verified on src/app.js and on the
// plain bundle.js (2 listeners, 2 senders, 4 leaks) before the bundle
// was obfuscated.
const GROUND_TRUTH = {
  listeners: 2,
  senders: 2,
  leakKinds: ['unguarded-listener-receipt', 'dom-sink', 'storage', 'wildcard-send'],
  originStates: ['EXACT_ORIGIN_VALIDATION', 'NO_ORIGIN_ACCESS_OBSERVED'],
  nonLeakKinds: ['guarded-receipt', 'guarded-sink'],
};

function counts(analysis) {
  return {
    listeners: analysis.listeners.length,
    senders: analysis.senders.length,
    leaks: (analysis.taint.leaks || []).map((l) => l.kind),
    leakCount: (analysis.taint.leaks || []).length,
    nonLeaks: (analysis.taint.nonLeaks || []).map((l) => l.kind),
    // Origin states live in originAnalyses[].state (one per listener,
    // in listener order) — listeners themselves carry no state field.
    originStates: (analysis.originAnalyses || []).map((o) => o.state),
  };
}

function main() {
  const outIdx = process.argv.indexOf('--out');
  const out = outIdx >= 0 ? path.resolve(process.argv[outIdx + 1]) : DEFAULT_OUT;
  if (!isWebcrackAvailable()) {
    console.log('webcrack is not available — skipping (no record written)');
    return;
  }
  const obfuscatedFile = path.join(DIR, 'bundle.obfuscated.js');
  const originalFile = path.join(DIR, 'bundle.js');
  const obfuscatedContent = fs.readFileSync(obfuscatedFile, 'utf8');
  const originalContent = fs.readFileSync(originalFile, 'utf8');

  // 1. Platform on the obfuscated bundle directly (no pre-stage).
  const direct = analyzeSource({ content: obfuscatedContent, filePath: 'bundle.obfuscated.js' });
  const platformOnObfuscated = counts(direct);

  // 2. Webcrack, then the platform on the deobfuscated output.
  const outDir = path.join(DIR, 'deobfuscated');
  const run = runWebcrack(obfuscatedFile, outDir);
  const deobContent = fs.readFileSync(run.files[0], 'utf8');
  const after = analyzeSource({ content: deobContent, filePath: 'bundle.obfuscated.js' });
  const platformOnWebcrack = counts(after);

  // 3. Control: platform on the original (unobfuscated) bundle.
  const original = analyzeSource({ content: originalContent, filePath: 'bundle.js' });
  const platformOnOriginalBundle = counts(original);

  // 4. Scan integration: scanFile with { deobfuscate: true } recovers
  // the ground truth; without the flag it finds nothing. Attribution
  // is 'unknown' for the deobfuscated file by design (v16) — the
  // original bundle's map does not apply to deobfuscated positions.
  const scanned = scanFile(obfuscatedFile, { deobfuscate: true });
  const scannedDirect = scanFile(obfuscatedFile, {});
  const scanIntegration = {
    withFlag: {
      listeners: scanned.totals.listeners,
      senders: scanned.totals.senders,
      leaks: scanned.totals.taintLeaks,
      leakKinds: (scanned.taintLeaks || []).map((l) => l.kind),
      attribution: scanned.taintAttribution,
      deobfuscatedFiles: scanned.deobfuscatedFiles || [],
    },
    withoutFlag: {
      listeners: scannedDirect.totals.listeners,
      senders: scannedDirect.totals.senders,
      leaks: scannedDirect.totals.taintLeaks,
    },
  };

  const gain = {
    listeners: platformOnWebcrack.listeners - platformOnObfuscated.listeners,
    senders: platformOnWebcrack.senders - platformOnObfuscated.senders,
    leaks: platformOnWebcrack.leakCount - platformOnObfuscated.leakCount,
  };
  const record = {
    version: 16,
    generated: new Date().toISOString(),
    target: 'fixtures/proof-run/webcrack-obfuscated/bundle.obfuscated.js',
    obfuscator: 'javascript-obfuscator 4.1.0 (string-array + base64 + control-flow flattening + hex identifiers)',
    webcrack: { version: webcrackVersion() || WEBCRACK_VERSION, via: run.via, outputFile: run.files[0] },
    groundTruth: GROUND_TRUTH,
    platformOnObfuscated,
    platformOnWebcrack,
    platformOnOriginalBundle,
    scanIntegration,
    gain,
    integrated: gain.listeners > 0 || gain.senders > 0 || gain.leaks > 0,
    note: 'v16: gain +2 listeners / +2 senders / +4 leaks (0 -> full ground truth), so webcrack is integrated as an OPT-IN pre-stage (scan --deobfuscate / deobfuscate command). Contrast v14: gain 0 on the 6 minified-but-not-obfuscated proof-run bundles, not integrated. Attribution for the deobfuscated file is unknown by design (original bundle map does not apply to deobfuscated positions).',
  };
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(record, null, 2));
  console.log(`webcrack v16 record written to ${out}`);
  console.log(`  platform on obfuscated: ${platformOnObfuscated.listeners} listeners, ${platformOnObfuscated.senders} senders, ${platformOnObfuscated.leakCount} leaks`);
  console.log(`  platform on webcrack output: ${platformOnWebcrack.listeners} listeners, ${platformOnWebcrack.senders} senders, ${platformOnWebcrack.leakCount} leaks [${platformOnWebcrack.leaks.join(', ')}]`);
  console.log(`  platform on original bundle: ${platformOnOriginalBundle.listeners} listeners, ${platformOnOriginalBundle.senders} senders, ${platformOnOriginalBundle.leakCount} leaks`);
  console.log(`  gain: +${gain.listeners} listeners, +${gain.senders} senders, +${gain.leaks} leaks — integrated=${record.integrated}`);
}

main();
