'use strict';
// v17 — the DEFAULT ranker is the MiniLM embedding ranker.
//
// User-approved adoption (2026-12-08): Xenova/all-MiniLM-L6-v2,
// cosine 3-NN over raw source text, as re-measured in v17
// (see src/rank/embedding-v12.json — the record filename is
// historical; its contents are the fresh v17 run).
//
// Resolution, in order:
//   1. OAUTH_RANKER=deterministic  -> the old deterministic-feature
//      ranker (AST-feature cosine, src/rank/rank.js rankSimilar).
//      This is the opt-out. Any other explicit value is an error:
//      a typo must not silently change the ranker.
//   2. OAUTH_RANKER=embedding (or unset) + weights provisioned
//      -> the embedding ranker (the default).
//   3. OAUTH_RANKER=embedding (or unset) + weights NOT provisioned
//      -> deterministic fallback, with the reason naming the
//      provisioning step. The platform still works unprovisioned;
//      it just ranks with the old ranker.
//   4. OAUTH_RANKER=<anything else> -> throw.
//
// The ranker ranks hypotheses, never decides a finding —
// HYPOTHESIS_ONLY, like every other ranker here. Switching the
// default changes which similarity signal is used first; it does
// not change any deterministic verdict.
const { status } = require('./embedding-rank');
const { rankSimilar } = require('./rank');

const RANKER_ENV = 'OAUTH_RANKER';
const RANKER_EMBEDDING = 'embedding';
const RANKER_DETERMINISTIC = 'deterministic';

function resolveDefaultRanker({ env = process.env, modelDir, runtimeDir } = {}) {
  const requested = env[RANKER_ENV];
  if (requested !== undefined && requested !== RANKER_EMBEDDING && requested !== RANKER_DETERMINISTIC) {
    throw new Error(`OAUTH_RANKER=${requested} is not a known ranker (embedding | deterministic)`);
  }
  if (requested === RANKER_DETERMINISTIC) {
    return { name: RANKER_DETERMINISTIC, source: 'opt-out', reason: 'OAUTH_RANKER=deterministic — old deterministic-feature ranker (opt-out)' };
  }
  const st = status({ modelDir, runtimeDir });
  if (!st.available) {
    return { name: RANKER_DETERMINISTIC, source: 'fallback', reason: `embedding ranker not provisioned (${st.reason}) — deterministic-feature ranker as fallback` };
  }
  return { name: RANKER_EMBEDDING, source: 'default', reason: 'MiniLM embedding ranker (v17 default, 3-NN over raw source text)' };
}

// Similarity ranking through the default ranker.
//
// Embedding path: needs the query source text and embedding entries
// ({ fixture, state, content } — see buildEmbeddingEntries; entries
// may carry a precomputed `vec` to skip re-embedding). Deterministic
// path: needs AST features and the fixture index (buildFixtureIndex).
// Both paths return top-k [{ fixture, state, similarity }] sorted
// best-first. `loadExtractor` / `rankSimilarEmbedding` are required
// lazily so the deterministic path never touches the embedding runtime.
async function rankSimilarDefault({ queryText, features, index, embeddingEntries, k = 5, env = process.env, modelDir, runtimeDir } = {}) {
  const resolved = resolveDefaultRanker({ env, modelDir, runtimeDir });
  if (resolved.name === RANKER_DETERMINISTIC) {
    return { ranker: resolved, results: rankSimilar({ features, index, k }) };
  }
  const { loadExtractor, rankSimilarEmbedding } = require('./embedding-rank');
  const loaded = await loadExtractor({ modelDir, runtimeDir });
  if (!loaded.available) {
    // Provisioning vanished between resolve and load: fall back
    // rather than failing the ranking call.
    return {
      ranker: { name: RANKER_DETERMINISTIC, source: 'fallback', reason: `embedding ranker became unavailable (${loaded.reason}) — deterministic-feature ranker as fallback` },
      results: rankSimilar({ features, index, k }),
    };
  }
  const results = await rankSimilarEmbedding({ extractor: loaded.extractor, entries: embeddingEntries, queryText, k });
  return { ranker: resolved, results };
}

module.exports = {
  RANKER_ENV, RANKER_EMBEDDING, RANKER_DETERMINISTIC,
  resolveDefaultRanker, rankSimilarDefault,
};
