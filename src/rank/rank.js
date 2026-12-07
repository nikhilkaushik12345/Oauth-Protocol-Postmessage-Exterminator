'use strict';
// Similarity retrieval over labelled fixtures: given a listener analysis,
// return the top-k most similar labelled listeners (cosine over AST
// features). Used to suggest similar cases / candidate explanations —
// never to label the listener itself.
const fs = require('fs');
const path = require('path');
const { analyzeFile, clearCache } = require('../analyze');
const { analyzeProject } = require('../project');
const { featuresForListener, toVector, cosine } = require('./features');

function buildFixtureIndex() {
  clearCache();
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'fixtures', 'manifest.json'), 'utf8'));
  const entries = [];
  for (const fx of manifest.fixtures) {
    let r;
    if (fx.project) r = analyzeProject(path.join(__dirname, '..', '..', 'fixtures', fx.project));
    else r = analyzeFile(path.join(__dirname, '..', '..', 'fixtures', fx.file));
    const listeners = r.listeners || [];
    listeners.forEach((l, i) => {
      const oa = (r.originAnalyses || [])[i] || { validations: [], operations: [], regexes: [] };
      const df = (r.dataflows || [])[i] || { chain: [] };
      entries.push({
        fixture: fx.file || fx.project,
        listenerId: l.id,
        state: oa.state,
        features: featuresForListener({ listener: l, originAnalysis: oa, dataflow: df, isMinified: r.isMinified, callbackPage: r.callbackPage || ((r.callbackPages || [])[0] || null), dynamicImports: r.dynamicImports || [] }),
      });
    });
  }
  return entries;
}

function rankSimilar({ features, index, k = 5 }) {
  const v = toVector(features);
  return index
    .map((e) => ({ fixture: e.fixture, state: e.state, similarity: cosine(v, toVector(e.features)) }))
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, k);
}

module.exports = { buildFixtureIndex, rankSimilar };
