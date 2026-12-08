'use strict';
// v12 — synthetic whole-app generator for scale measurement.
//
// Builds a large synthetic multi-file app (default 600 files) with
// mixed patterns — guarded/unguarded listeners, wildcard/addressed
// senders, cross-file imports, shared helpers, allowlist configs,
// BroadcastChannel/storage hops, framework-style wrappers — so the
// scan + taint + graph pipeline can be timed end to end at scale.
// Deterministic: a seeded PRNG picks the pattern per file, so the
// same (count, seed) always builds the same app.
//
// Usage:
//   node scripts/generate-scale-app.js [--out /tmp/oauth-scale-app]
//   [--files 600] [--seed v12-scale]
const fs = require('fs');
const path = require('path');

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const VALIDATIONS = [
  (o) => `if (${o} !== 'https://app.example.com') return;`,
  (o) => `if (!ALLOWED.includes(${o})) return;`,
  (o) => `if (!/^https:\\/\\/app\\.example\\.com$/.test(${o})) return;`,
  (o) => `const host = new URL(${o}).hostname;\n  if (host !== 'app.example.com') return;`,
  (o) => `if (!${o}.startsWith('https://app.example')) return;`,
  () => '',
];

const SINKS = [
  (d) => `window.parent.postMessage(${d}, '*');`,
  (d) => `window.parent.postMessage(${d}, 'https://app.example.com');`,
  (d) => `fetch('/api/apply', { method: 'POST', body: JSON.stringify(${d}) });`,
  (d) => `document.body.innerHTML = ${d}.html;`,
  (d) => `localStorage.setItem('auth', JSON.stringify(${d}));`,
];

function fileSource(i, rnd) {
  const kind = rnd();
  const v = VALIDATIONS[Math.floor(rnd() * VALIDATIONS.length)];
  const s = SINKS[Math.floor(rnd() * SINKS.length)];
  const helper = rnd() < 0.3 ? `import { isTrustedOrigin } from './shared/helpers.js';\n` : '';
  const guard = helper
    ? 'if (!isTrustedOrigin(event.origin)) return;'
    : v('event.origin');
  const lines = [];
  if (helper) lines.push(helper.trim());
  if (rnd() < 0.2) lines.push(`const ALLOWED = ['https://app.example.com', 'https://partner.example.com'];`);
  if (rnd() < 0.15) lines.push(`import { bus } from './shared/bus.js';`);
  if (kind < 0.55) {
    // plain listener
    lines.push(`window.addEventListener('message', (event) => {`);
    if (guard) lines.push(`  ${guard}`);
    lines.push(`  ${s('event.data')}`);
    lines.push(`});`);
  } else if (kind < 0.75) {
    // aliased handler + sender
    lines.push(`function onMessage(event) {`);
    if (guard) lines.push(`  ${guard}`);
    lines.push(`  ${s('event.data')}`);
    lines.push(`}`);
    lines.push(`window.addEventListener('message', onMessage);`);
    lines.push(`window.opener.postMessage({ ping: 1 }, 'https://app.example.com');`);
  } else if (kind < 0.9) {
    // BroadcastChannel hop
    lines.push(`const bc = new BroadcastChannel('auth');`);
    lines.push(`window.addEventListener('message', (event) => {`);
    if (guard) lines.push(`  ${guard}`);
    lines.push(`  bc.postMessage({ code: event.data.code });`);
    lines.push(`});`);
    lines.push(`bc.onmessage = (event) => {`);
    lines.push(`  ${s('event.data')}`);
    lines.push(`};`);
  } else {
    // callback page
    lines.push(`const params = new URLSearchParams(window.location.search);`);
    lines.push(`const code = params.get('code');`);
    lines.push(`const state = params.get('state');`);
    lines.push(`if (code && state) {`);
    lines.push(`  ${s('{ code }')}`);
    lines.push(`}`);
  }
  return `// v12 scale-app file ${i} (synthetic, deterministic)\n${lines.join('\n')}\n`;
}

function generateScaleApp({ outDir, files = 600, seed = 'v12-scale' } = {}) {
  let seedNum = 0;
  for (const c of seed) seedNum = (seedNum * 31 + c.charCodeAt(0)) >>> 0;
  const rnd = mulberry32(seedNum);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(outDir, 'shared'), { recursive: true });
  fs.writeFileSync(path.join(outDir, 'shared', 'helpers.js'),
    `export function isTrustedOrigin(origin) {\n  return origin === 'https://app.example.com';\n}\n`);
  fs.writeFileSync(path.join(outDir, 'shared', 'bus.js'),
    `export const bus = {\n  emit(channel, data) { void channel; void data; },\n  on(channel, handler) { void channel; void handler; },\n};\n`);
  const perDir = Math.ceil(files / 6);
  const names = [];
  for (let i = 0; i < files; i++) {
    const dir = path.join(outDir, `mod${Math.floor(i / perDir)}`);
    fs.mkdirSync(dir, { recursive: true });
    const name = `file${String(i).padStart(4, '0')}.js`;
    fs.writeFileSync(path.join(dir, name), fileSource(i, rnd));
    names.push(path.join(`mod${Math.floor(i / perDir)}`, name));
  }
  // One HTML page with an inline callback script, for the inline path.
  fs.writeFileSync(path.join(outDir, 'index.html'),
    `<!DOCTYPE html>\n<html><head><meta charset="utf-8"></head><body>\n<script>\nconst params = new URLSearchParams(window.location.search);\nconst code = params.get('code');\nif (code) { window.parent.postMessage({ code }, '*'); }\n</script>\n</body></html>\n`);
  return { outDir, files: names.length + 3, jsFiles: files };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf('--out');
  const filesIdx = args.indexOf('--files');
  const seedIdx = args.indexOf('--seed');
  const outDir = outIdx >= 0 ? path.resolve(args[outIdx + 1]) : path.resolve('/tmp/oauth-scale-app');
  const files = filesIdx >= 0 ? parseInt(args[filesIdx + 1], 10) : 600;
  const seed = seedIdx >= 0 ? args[seedIdx + 1] : 'v12-scale';
  const r = generateScaleApp({ outDir, files, seed });
  console.log(`scale app: ${r.jsFiles} js files (+ shared helpers/bus, 1 html) in ${r.outDir}`);
}

module.exports = { generateScaleApp };
