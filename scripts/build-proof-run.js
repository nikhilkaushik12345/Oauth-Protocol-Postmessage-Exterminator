'use strict';
// v14 proof run: build the NEW held-out demo apps with esbuild
// (production build + external source maps, same settings as
// scripts/build-real-bundles.js). Synthetic OAuth code only; no live
// sites, no credentials, no real tokens. Outputs are proof-run targets,
// NOT benchmark fixtures (they are not in fixtures/manifest.json).
//   node scripts/build-proof-run.js
const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const APPS = [
  { name: 'react-popup-leak', entry: 'fixtures/proof-run/react-popup-leak/src/main.jsx', out: 'fixtures/proof-run/react-popup-leak/bundle.js' },
  { name: 'vue-iframe-storage', entry: 'fixtures/proof-run/vue-iframe-storage/src/main.js', out: 'fixtures/proof-run/vue-iframe-storage/bundle.js' },
  { name: 'sdk-worker-channel', entry: 'fixtures/proof-run/sdk-worker-channel/src/index.js', out: 'fixtures/proof-run/sdk-worker-channel/bundle.js' },
];

async function main() {
  for (const app of APPS) {
    const entry = path.join(ROOT, app.entry);
    const out = path.join(ROOT, app.out);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await esbuild.build({
      entryPoints: [entry],
      bundle: true,
      minify: true,
      sourcemap: true,
      sourcesContent: false,
      platform: 'browser',
      target: 'es2020',
      outfile: out,
      logLevel: 'warning',
    });
    console.log(`${app.name}: ${path.relative(ROOT, out)} (${fs.statSync(out).size} bytes, map ${fs.statSync(`${out}.map`).size} bytes)`);
    // The SDK worker is loaded by relative URL at runtime, not bundled:
    // ship the worker script next to the bundle so the project dir is
    // self-contained (and rebuilds reproduce it).
    if (app.name === 'sdk-worker-channel') {
      fs.copyFileSync(path.join(ROOT, 'fixtures/proof-run/sdk-worker-channel/src/worker.js'), path.join(path.dirname(out), 'worker.js'));
    }
  }
  return APPS.map((a) => a.out);
}
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { main, APPS };
