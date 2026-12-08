'use strict';
// v11 — embedding-trial reproduction script (NOT a repo dependency).
//
// Re-runs the v11 embedding measurement exactly as recorded in
// src/rank/embedding-trial.json. It deliberately downloads NOTHING:
// the Xenova/all-MiniLM-L6-v2 weights must already be present (fetched
// with curl — the platform's Node fetch cannot download them through
// the sandbox proxy; two attempts failed with HeadersTimeoutError).
//
//   1. Fetch the six weight files with curl (proxy-aware):
//        for f in config.json tokenizer.json tokenizer_config.json vocab.txt onnx/model_quantized.onnx onnx/config.json; do
//          curl -sL -o "$f" "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/main/$f"
//        done
//      (run inside the directory you will pass as EMBEDDING_MODEL_DIR)
//   2. In a SCRATCH dir (never the repo): npm install @xenova/transformers@2.17.2
//   3. Copy this file there, or run it with NODE_PATH pointing at the
//      scratch dir's node_modules, then:
//        EMBEDDING_MODEL_DIR=<dir> node src/rank/embedding-eval.mjs
//
// Protocol (must match embedding-trial.json): 232 single-file labelled
// fixtures (same entry set as `npm run rank:raw`), mean-pooled,
// L2-normalised embeddings of the first 4000 chars of source, cosine
// 3-NN, label = first origin state. Reports leave-one-out 3-NN (v4
// protocol), index%5==0 held-out 3-NN, and 5-fold CV.
// This file is ESM (the trial used .mjs); run it with node directly,
// never through the repo's CommonJS test runner.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MODEL_DIR = process.env.EMBEDDING_MODEL_DIR;
if (!MODEL_DIR) {
  console.error('EMBEDDING_MODEL_DIR is not set — fetch the weights with curl first (see the header comment) and set it to that directory.');
  process.exit(2);
}
if (!fs.existsSync(path.join(MODEL_DIR, 'onnx', 'model_quantized.onnx'))) {
  console.error(`No weights at ${MODEL_DIR}/onnx/model_quantized.onnx — fetch them with curl first (see the header comment).`);
  process.exit(2);
}
const { pipeline, env } = await import('@xenova/transformers');
env.allowLocalModels = true;
env.allowRemoteModels = false;
env.localModelPath = path.dirname(path.resolve(MODEL_DIR));
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', 'manifest.json'), 'utf8'));
const entries = [];
for (const fx of manifest.fixtures) {
  if (fx.project) continue;
  if (!fx.listeners || !fx.originStates || !fx.originStates.length) continue;
  const content = fs.readFileSync(path.join(ROOT, 'fixtures', fx.file), 'utf8');
  entries.push({ fixture: fx.file, state: fx.originStates[0], content });
}
console.log('entries', entries.length);
const extractor = await pipeline('feature-extraction', path.basename(path.resolve(MODEL_DIR)));
console.log('model loaded (local)');
const vecs = [];
for (let i = 0; i < entries.length; i++) {
  const out = await extractor(entries[i].content.slice(0, 4000), { pooling: 'mean', normalize: true });
  vecs.push(Array.from(out.data));
  if ((i + 1) % 50 === 0) console.log('embedded', i + 1);
}
function cos(a, b) { let d = 0; for (let i = 0; i < a.length; i++) d += a[i] * b[i]; return d; }
function knnPredict(trainIdx, testIdx, k = 3) {
  const sims = trainIdx.map((j) => ({ j, s: cos(vecs[testIdx], vecs[j]) })).sort((a, b) => b.s - a.s).slice(0, k);
  const votes = {};
  for (const { j } of sims) votes[entries[j].state] = (votes[entries[j].state] || 0) + 1;
  return Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0];
}
let correct = 0;
for (let i = 0; i < entries.length; i++) {
  const trainIdx = entries.map((_, j) => j).filter((j) => j !== i);
  if (knnPredict(trainIdx, i) === entries[i].state) correct++;
}
console.log(`LOO 3-NN accuracy=${(correct / entries.length).toFixed(3)} (${correct}/${entries.length})`);
const held = entries.map((_, i) => i).filter((i) => i % 5 === 0);
const tr = entries.map((_, i) => i).filter((i) => i % 5 !== 0);
let hc = 0;
for (const i of held) if (knnPredict(tr, i) === entries[i].state) hc++;
console.log(`held-out 3-NN accuracy=${(hc / held.length).toFixed(3)} (${hc}/${held.length})`);
const folds = [];
for (let k = 0; k < 5; k++) {
  const te = entries.map((_, i) => i).filter((i) => i % 5 === k);
  const t2 = entries.map((_, i) => i).filter((i) => i % 5 !== k);
  let c = 0;
  for (const i of te) if (knnPredict(t2, i) === entries[i].state) c++;
  folds.push(c / te.length);
}
console.log(`5-fold CV mean=${(folds.reduce((a, b) => a + b, 0) / 5).toFixed(3)} folds=${folds.map((f) => f.toFixed(3)).join(',')}`);
