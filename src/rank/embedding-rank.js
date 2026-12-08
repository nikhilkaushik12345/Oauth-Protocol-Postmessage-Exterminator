'use strict';
// v12 — embedding ranker (Xenova/all-MiniLM-L6-v2, cosine 3-NN).
// v17 — adopted as the DEFAULT ranker (user-approved 2026-12-08).
// The old deterministic-feature ranker stays available as an opt-out:
// OAUTH_RANKER=deterministic (see src/rank/default-ranker.js).
//
// The weights are 23 MB, the runtime is ~255 MB, and
// @xenova/transformers is not a repo dependency. Provision once with
// `bash scripts/provision-embedding.sh` (public weights, free,
// fetched once and cached locally in local-model/ +
// embedding-runtime/, both gitignored), then the ranker is the
// default with no further step. Without weights, loadExtractor()
// returns { available: false } and the default ranker falls back to
// the deterministic-feature ranker — the platform still works, it
// just ranks with the old signal. The embedding signal is raw source
// text only (never a deterministic verdict), so its fair comparison
// is the raw NB — the ranker is HYPOTHESIS_ONLY, like every other
// ranker here.
//
// Protocol (identical to the v11 trial, src/rank/embedding-trial.json):
// mean-pooled, L2-normalised embeddings of the first 4000 chars of
// each single-file fixture source; cosine 3-NN; label = first origin
// state. Reports leave-one-out 3-NN, the legacy index%5==0 held-out
// 3-NN, and 5-fold CV. v11 measured on the 232 hand-written entries:
// LOO 0.858 (199/232), held-out 0.894 (42/47), CV 0.867.
// v17 re-measured on the current corpus (see src/rank/embedding-v12.json).
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const MODEL = 'Xenova/all-MiniLM-L6-v2';
const MODEL_DIR_ENV = 'OAUTH_EMBEDDING_MODEL_DIR';
const RUNTIME_DIR_ENV = 'OAUTH_EMBEDDING_RUNTIME_DIR';

function repoRoot() { return path.resolve(__dirname, '..', '..'); }
function defaultModelDir() { return process.env[MODEL_DIR_ENV] || path.join(repoRoot(), 'local-model'); }
function defaultRuntimeDir() { return process.env[RUNTIME_DIR_ENV] || path.join(repoRoot(), 'embedding-runtime'); }

function weightsPresent(modelDir) {
  return Boolean(modelDir) && fs.existsSync(path.join(modelDir, 'onnx', 'model_quantized.onnx'));
}

function runtimeEntry(runtimeDir) {
  return path.join(runtimeDir, 'node_modules', '@xenova', 'transformers', 'src', 'transformers.js');
}

function status({ modelDir, runtimeDir } = {}) {
  const md = modelDir || defaultModelDir();
  const rd = runtimeDir || defaultRuntimeDir();
  if (!weightsPresent(md)) {
    return { available: false, model: MODEL, modelDir: md, runtimeDir: rd, reason: `no weights at ${path.join(md, 'onnx', 'model_quantized.onnx')} — run: bash scripts/provision-embedding.sh` };
  }
  if (!fs.existsSync(runtimeEntry(rd))) {
    return { available: false, model: MODEL, modelDir: md, runtimeDir: rd, reason: `runtime not provisioned at ${runtimeEntry(rd)} — run: bash scripts/provision-embedding.sh` };
  }
  return { available: true, model: MODEL, modelDir: md, runtimeDir: rd };
}

// Load the extractor. Returns { available:false, reason } when not
// provisioned (never throws for a missing provisioning), or
// { available:true, extractor, model, modelDir, runtimeDir }.
async function loadExtractor({ modelDir, runtimeDir } = {}) {
  const st = status({ modelDir, runtimeDir });
  if (!st.available) return { ...st, extractor: null };
  const { pipeline, env } = await import(pathToFileURL(runtimeEntry(st.runtimeDir)).href);
  env.allowLocalModels = true;
  env.allowRemoteModels = false;
  env.localModelPath = path.dirname(path.resolve(st.modelDir));
  const extractor = await pipeline('feature-extraction', path.basename(path.resolve(st.modelDir)));
  return { ...st, extractor };
}

async function embedAll(extractor, texts) {
  const vecs = [];
  for (const text of texts) {
    const out = await extractor(String(text).slice(0, 4000), { pooling: 'mean', normalize: true });
    vecs.push(Array.from(out.data));
  }
  return vecs;
}

function cosine(a, b) {
  let d = 0;
  for (let i = 0; i < a.length; i++) d += a[i] * b[i];
  return d; // vectors are L2-normalised, so the dot product IS cosine
}

function knnPredict(vecs, labels, testIdx, trainIdx, k = 3) {
  const sims = trainIdx.map((j) => ({ j, s: cosine(vecs[testIdx], vecs[j]) })).sort((a, b) => b.s - a.s).slice(0, k);
  const votes = {};
  for (const { j } of sims) votes[labels[j]] = (votes[labels[j]] || 0) + 1;
  return Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0];
}

// The v11 protocol, as pure functions over (vecs, labels): LOO 3-NN,
// legacy index%5==0 held-out 3-NN, 5-fold CV (folds by index%5).
function evaluateKnn({ vecs, labels }) {
  const n = labels.length;
  const all = labels.map((_, i) => i);
  let looCorrect = 0;
  for (let i = 0; i < n; i++) {
    if (knnPredict(vecs, labels, i, all.filter((j) => j !== i)) === labels[i]) looCorrect++;
  }
  const held = all.filter((i) => i % 5 === 0);
  const heldTrain = all.filter((i) => i % 5 !== 0);
  let heldCorrect = 0;
  for (const i of held) if (knnPredict(vecs, labels, i, heldTrain) === labels[i]) heldCorrect++;
  const folds = [];
  for (let k = 0; k < 5; k++) {
    const te = all.filter((i) => i % 5 === k);
    const tr = all.filter((i) => i % 5 !== k);
    let c = 0;
    for (const i of te) if (knnPredict(vecs, labels, i, tr) === labels[i]) c++;
    folds.push(te.length ? c / te.length : 0);
  }
  const cvMean = folds.reduce((a, b) => a + b, 0) / folds.length;
  return {
    entries: n,
    looAccuracy: looCorrect / n, looCorrect: `${looCorrect}/${n}`,
    heldOutAccuracy: held.length ? heldCorrect / held.length : 0, heldOutCorrect: `${heldCorrect}/${held.length}`,
    cvMean, cvFolds: folds.map((f) => +f.toFixed(3)),
  };
}

// Entry set: single-file fixtures with a listener and an origin state.
// `generated: false` (default) uses hand-written fixtures only — the
// v11 entry set — so the v11 numbers can be reproduced exactly;
// `generated: true` uses the whole corpus.
function buildEmbeddingEntries({ generated = false } = {}) {
  const manifest = JSON.parse(fs.readFileSync(path.join(repoRoot(), 'fixtures', 'manifest.json'), 'utf8'));
  const entries = [];
  for (const fx of manifest.fixtures) {
    if (fx.project) continue;
    if (!fx.listeners || !fx.originStates || !fx.originStates.length) continue;
    if (!generated && (fx.file || '').startsWith('generated/')) continue;
    const content = fs.readFileSync(path.join(repoRoot(), 'fixtures', fx.file), 'utf8');
    entries.push({ fixture: fx.file, state: fx.originStates[0], content });
  }
  return entries;
}

async function evaluateEmbeddingRanker({ modelDir, runtimeDir, generated = false } = {}) {
  const loaded = await loadExtractor({ modelDir, runtimeDir });
  if (!loaded.available) return { ...loaded, entries: 0 };
  const entries = buildEmbeddingEntries({ generated });
  const vecs = await embedAll(loaded.extractor, entries.map((e) => e.content));
  const knn = evaluateKnn({ vecs, labels: entries.map((e) => e.state) });
  return {
    available: true, model: MODEL, modelDir: loaded.modelDir, runtimeDir: loaded.runtimeDir,
    generated, ...knn,
    note: 'HYPOTHESIS_ONLY — the embedding ranker ranks hypotheses from raw source text; it never decides a finding and never overrides the deterministic verdict.',
  };
}

// v17 — similarity retrieval through the default (embedding) ranker:
// embed the query text once, embed each entry's content (or reuse a
// precomputed `vec` on the entry), return the top-k entries by cosine
// similarity. Same signal as the 3-NN evaluation above; the ranking
// use, not the evaluation use. HYPOTHESIS_ONLY — suggestions only,
// never a label.
async function rankSimilarEmbedding({ extractor, entries, queryText, k = 5 } = {}) {
  const queryVec = (await embedAll(extractor, [queryText]))[0];
  const scored = [];
  for (const e of entries) {
    const vec = e.vec || (await embedAll(extractor, [e.content]))[0];
    scored.push({ fixture: e.fixture, state: e.state, similarity: cosine(queryVec, vec) });
  }
  return scored.sort((a, b) => b.similarity - a.similarity).slice(0, k);
}

module.exports = {
  MODEL, MODEL_DIR_ENV, RUNTIME_DIR_ENV,
  defaultModelDir, defaultRuntimeDir, weightsPresent, runtimeEntry, status,
  loadExtractor, embedAll, evaluateKnn, buildEmbeddingEntries, evaluateEmbeddingRanker,
  rankSimilarEmbedding,
};
