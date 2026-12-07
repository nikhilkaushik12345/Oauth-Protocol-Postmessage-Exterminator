'use strict';
// v9: build the real bundled-app fixtures with esbuild (production build
// + external source maps). Synthetic OAuth code only; no live sites, no
// credentials, no real tokens. Re-run after editing
// fixtures/real-bundles-src/*:
//   node scripts/build-real-bundles.js
// Outputs (committed as fixtures):
//   fixtures/337-real-bundle-react/bundle.js (+ bundle.js.map)
//   fixtures/338-real-bundle-vue/bundle.js (+ bundle.js.map)
//   fixtures/339-real-bundle-sdk/bundle.js (+ bundle.js.map)
const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const APPS = [
  { name: 'react', entry: 'fixtures/real-bundles-src/react-app/src/main.jsx', out: 'fixtures/337-real-bundle-react/bundle.js' },
  { name: 'vue', entry: 'fixtures/real-bundles-src/vue-app/src/main.js', out: 'fixtures/338-real-bundle-vue/bundle.js' },
  { name: 'sdk', entry: 'fixtures/real-bundles-src/sdk-app/src/index.js', out: 'fixtures/339-real-bundle-sdk/bundle.js' },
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
      // The map records original paths but does not embed sources: the
      // originals live in fixtures/real-bundles-src/ (committed), so the
      // chain still resolves to files on disk and the maps stay small
      // (the React map drops from ~1.6 MB to ~0.2 MB).
      sourcesContent: false,
      platform: 'browser',
      target: 'es2020',
      outfile: out,
      logLevel: 'warning',
    });
    const size = fs.statSync(out).size;
    const mapSize = fs.statSync(`${out}.map`).size;
    console.log(`${app.name}: ${path.relative(ROOT, out)} (${size} bytes, map ${mapSize} bytes)`);
  }
  return APPS.map((a) => a.out);
}
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { main, APPS };
