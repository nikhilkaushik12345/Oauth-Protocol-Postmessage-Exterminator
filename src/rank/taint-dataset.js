'use strict';
// v6 — taint ranker dataset: hand-labelled entries only.
// Sources: fixtures/taint/manifest.json (14 fixtures, human labels) +
// the demo taint flows (safe/leak, human labels). Features come from the
// deterministic taint analysis; labels come from human intent — never
// from the ranker, never from the leak verdict (that would be circular).
const fs = require('fs');
const path = require('path');
const { analyzeFile, analyzeSource, clearCache } = require('../analyze');
const { extractScripts } = require('../html');
const { featuresForTaint } = require('./taint-features');

function buildDataset({ root = path.join(__dirname, '..', '..') } = {}) {
  clearCache();
  const entries = [];
  const man = JSON.parse(fs.readFileSync(path.join(root, 'fixtures', 'taint', 'manifest.json'), 'utf8'));
  for (const fx of man.fixtures) {
    const r = analyzeFile(path.join(root, 'fixtures', 'taint', fx.file));
    entries.push({
      file: `fixtures/taint/${fx.file}`,
      label: fx.leak ? 'leak' : 'safe',
      ambiguous: Boolean(fx.ambiguous),
      features: featuresForTaint({ taint: r.taint, originAnalyses: r.originAnalyses, minified: r.isMinified }),
    });
  }
  // Demo flows: analyse each taint dir's inline scripts the same way
  // the scanner does (extractScripts + analyzeSource), one entry per
  // flow (label by intent). Empty analysis is NOT a clean path — a dir
  // with no taint evidence at all is skipped, never labelled safe.
  const demoRoot = path.join(root, 'src', 'runtime', 'demo-oauth', 'taint');
  for (const [dir, label] of [['safe', 'safe'], ['leak', 'leak']]) {
    const merged = { sources: [], sinks: [], hops: [], nonLeaks: [], leaks: [] };
    const originAnalyses = [];
    for (const name of fs.readdirSync(path.join(demoRoot, dir))) {
      if (!/\.html?$/.test(name)) continue;
      const html = fs.readFileSync(path.join(demoRoot, dir, name), 'utf8');
      for (const s of extractScripts(html, name)) {
        if (s.kind !== 'inline') continue;
        const r = analyzeSource({ content: s.content, filePath: s.virtualFile });
        if (r.taint) {
          merged.sources.push(...r.taint.sources);
          merged.sinks.push(...r.taint.sinks);
          merged.hops.push(...r.taint.hops);
          merged.nonLeaks.push(...r.taint.nonLeaks);
          merged.leaks.push(...r.taint.leaks);
        }
        originAnalyses.push(...(r.originAnalyses || []));
      }
    }
    if (!merged.sources.length && !merged.sinks.length) continue; // no evidence — do not label
    entries.push({
      file: `demo/taint/${dir}`,
      label,
      ambiguous: false,
      features: featuresForTaint({ taint: merged, originAnalyses }),
    });
  }
  return entries;
}

module.exports = { buildDataset };
