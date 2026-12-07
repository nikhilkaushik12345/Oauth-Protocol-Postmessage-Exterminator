'use strict';
// v6 — review queue: rank AMBIGUOUS taint paths for human review.
// A path is ambiguous when its deterministic resolution is
// PARTIALLY_RESOLVED (unresolved call, dynamic origin, external helper)
// or its stitch has UNKNOWN links. The ranker orders them by predicted
// leak probability; a human decides. Never a verdict, never a path
// invented — entries with no deterministic taint evidence are not queued.
const { buildDataset } = require('./taint-dataset');
const { train, scoreLeak } = require('./taint-rank');

let cachedModel = null;
function getModel() {
  if (!cachedModel) cachedModel = train(buildDataset());
  return cachedModel;
}

// items: [{id, file, features, resolution, detail}] — features from
// featuresForTaint. Returns the same items sorted by P(leak) desc, each
// with pLeak attached.
function rankReviewQueue(items) {
  const model = getModel();
  return items
    .map((it) => ({ ...it, pLeak: (scoreLeak(model, it.features).probs.leak || 0) }))
    .sort((a, b) => b.pLeak - a.pLeak);
}

module.exports = { rankReviewQueue, getModel };
