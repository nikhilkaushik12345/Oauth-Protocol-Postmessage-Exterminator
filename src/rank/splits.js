'use strict';
// v11 — seeded, stratified train/validation/test split discipline.
//
// The old split (index % 5 === 0 held-out) is deterministic but NOT
// shuffled: fixtures are ordered in the manifest, so families cluster
// and one split can flatter or punish a model for ordering reasons.
// This module shuffles with a seeded PRNG (mulberry32 over a string
// seed), stratifies by label so each split keeps the class mix, and
// records the exact split (seed + per-entry assignment) so any run is
// reproducible from the seed alone.
//
// Leakage rules enforced here and asserted in tests:
//   * train / validation / test are disjoint BY FIXTURE (an entry's
//     fixture name appears in exactly one split — a listener entry and
//     a second listener from the same file never straddle the boundary);
//   * the split is a pure function of (entries, seed, ratios): same
//     inputs give the same split, every time;
//   * labels are never used to build features (see leakage.js).
function hashSeed(seed) {
  const s = String(seed);
  let h = 1779033703 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
}

function mulberry32(a) {
  let x = a >>> 0;
  return () => {
    x = (x + 0x6D2B79F5) >>> 0;
    let t = x;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Group entries by fixture so a fixture never straddles splits.
function groupByFixture(entries) {
  const groups = new Map();
  for (const e of entries) {
    const key = e.fixture || e.file || String(entries.indexOf(e));
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  return [...groups.entries()].map(([fixture, items]) => ({ fixture, items, label: items[0] && (items[0].state || items[0].label) }));
}

function makeSplit(entries, { seed = 'v11-20261208', trainRatio = 0.6, valRatio = 0.2, testRatio = 0.2 } = {}) {
  if (Math.abs(trainRatio + valRatio + testRatio - 1) > 1e-9) throw new Error('split ratios must sum to 1');
  const rng = mulberry32(hashSeed(seed));
  const groups = groupByFixture(entries);
  // Stratify: shuffle within each label, then deal groups round-robin
  // into train/val/test in ratio order, so each split keeps the mix.
  const byLabel = new Map();
  for (const g of groups) {
    const l = g.label || 'UNKNOWN';
    if (!byLabel.has(l)) byLabel.set(l, []);
    byLabel.get(l).push(g);
  }
  for (const list of byLabel.values()) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
  }
  const train = [], val = [], test = [];
  const assign = new Map(); // fixture -> split
  for (const list of byLabel.values()) {
    const nTrain = Math.round(list.length * trainRatio);
    const nVal = Math.round(list.length * valRatio);
    list.forEach((g, i) => {
      const split = i < nTrain ? 'train' : i < nTrain + nVal ? 'validation' : 'test';
      assign.set(g.fixture, split);
      (split === 'train' ? train : split === 'validation' ? val : test).push(...g.items);
    });
  }
  const counts = { train: train.length, validation: val.length, test: test.length };
  const labelCounts = {};
  for (const [split, items] of [['train', train], ['validation', val], ['test', test]]) {
    labelCounts[split] = {};
    for (const e of items) {
      const l = e.state || e.label;
      labelCounts[split][l] = (labelCounts[split][l] || 0) + 1;
    }
  }
  return {
    seed: String(seed), ratios: { train: trainRatio, validation: valRatio, test: testRatio },
    train, validation: val, test, counts, labelCounts,
    assignment: Object.fromEntries(assign),
  };
}

// Legacy split kept for continuity: index % 5 === 0 held-out.
// HONEST FLAW, recorded here (v11): this rule splits individual
// ENTRIES, not fixtures — a multi-listener fixture (e.g.
// 42-two-listeners.js, whose two listeners have different states)
// can straddle train/test, so the legacy number is NOT leakage-free.
// It is kept only so v11 numbers stay comparable with v4–v10; the
// seeded stratified splits in makeSplit are the leakage-free ones
// and are what the v11 report leads with. fixtureStraddle lists the
// fixtures the legacy rule straddles.
function legacySplit(entries) {
  const test = entries.filter((_, i) => i % 5 === 0);
  const train = entries.filter((_, i) => i % 5 !== 0);
  const fixtureOf = (e) => e.fixture || e.file;
  const inTrain = new Set(train.map(fixtureOf));
  const inTest = new Set(test.map(fixtureOf));
  const fixtureStraddle = [...inTrain].filter((f) => inTest.has(f)).sort();
  return {
    seed: 'legacy-index-mod-5', ratios: { train: 0.8, validation: 0, test: 0.2 },
    train, validation: [], test,
    counts: { train: train.length, validation: 0, test: test.length },
    fixtureStraddle,
    note: fixtureStraddle.length
      ? `legacy rule straddles ${fixtureStraddle.length} fixture(s) (${fixtureStraddle.join(', ')}) — entry-level split, not fixture-level; see makeSplit for the leakage-free split`
      : 'legacy rule straddles no fixture',
  };
}

function checkDisjoint(split) {
  const fixtureOf = (e) => e.fixture || e.file;
  const sets = ['train', 'validation', 'test'].map((s) => new Set(split[s].map(fixtureOf)));
  for (let i = 0; i < sets.length; i++) {
    for (let j = i + 1; j < sets.length; j++) {
      for (const f of sets[i]) if (sets[j].has(f)) return { disjoint: false, overlap: f };
    }
  }
  return { disjoint: true, overlap: null };
}

module.exports = { makeSplit, legacySplit, checkDisjoint, hashSeed, mulberry32 };
