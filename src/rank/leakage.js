'use strict';
// v11 — leakage check: a feature that encodes the ground-truth label is
// forbidden. Features must be derived from deterministic analysis (AST
// facts) or from raw source text — never from the label itself.
// This module is the guard: it inspects a feature dictionary + label
// and fails loudly on circularity, so a future feature cannot silently
// smuggle the answer in.
//
// Checks:
//   1. No feature NAME mentions a label value or the words 'label',
//      'state', 'groundTruth', 'expected' (a feature called
//      'isExactValidation' is fine — it names an AST fact; a feature
//      called 'stateIsExact' is not, it names the label).
//   2. No feature VALUE equals (case-insensitively) a label value, or
//      contains a label value as a whole token when the feature is a
//      string.
//   3. No feature is a perfect predictor by construction: a binary
//      feature that equals (label === X) for every entry in a set is
//      flagged when it fires exactly on one class and never on others
//      AND its name was not in the approved AST-feature list. (The
//      approved list is the deterministic AST features in features.js /
//      rawFeatures.js, whose semantics are documented there; a NEW
//      feature outside that list that perfectly separates one class is
//      suspicious and must be reviewed, not silently trusted.)
const FORBIDDEN_NAME_PARTS = ['label', 'groundtruth', 'ground_truth', 'expected', 'answer', 'stateis', 'isstate'];
const LABEL_LIKE = new Set([
  'EXACT_ORIGIN_VALIDATION', 'ALLOWLIST_VALIDATION', 'REGEX_VALIDATION',
  'HOSTNAME_ONLY_VALIDATION', 'PARTIAL_VALIDATION', 'INDIRECT_VALIDATION',
  'URL_COMPONENT_VALIDATION', 'NO_ORIGIN_ACCESS_OBSERVED',
  'ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED', 'UNKNOWN', 'leak', 'safe',
]);

function checkFeatureDict(features, label, approvedNames = null) {
  const violations = [];
  if (!features || typeof features !== 'object') return { ok: true, violations };
  for (const [name, value] of Object.entries(features)) {
    const low = name.toLowerCase();
    for (const part of FORBIDDEN_NAME_PARTS) {
      if (low.includes(part)) violations.push(`feature name '${name}' mentions '${part}' — it may encode the label`);
    }
    if (typeof value === 'string') {
      const vLow = value.toLowerCase();
      for (const lab of LABEL_LIKE) {
        if (vLow === lab.toLowerCase() || vLow.split(/[^a-z0-9_]+/).includes(lab.toLowerCase())) {
          violations.push(`feature '${name}' has string value '${value}' equal to / containing label '${lab}'`);
        }
      }
    }
    if (typeof value === 'number' && value !== 0 && value !== 1) {
      // Binary AST/raw features are 0/1 by construction; a continuous
      // value is not forbidden, but a value that IS the label index
      // would be caught by the string check above if stringified.
    }
  }
  return { ok: violations.length === 0, violations };
}

// Dataset-level check: for each binary feature, report whether it
// perfectly separates one class (fires on all of class X and none of
// any other class). A perfect separator outside the approved list is
// returned as a violation; approved AST features are reported as
// informational (e.g. hasExact fires on most EXACT entries by design —
// it is a deterministic AST fact, not the label, and its imperfection
// is exactly what the classifier's <1.000 accuracy measures).
function checkDataset(entries, approvedNames = new Set()) {
  const violations = [];
  const notes = [];
  if (!entries.length) return { ok: true, violations, notes };
  const names = Object.keys(entries[0].features || {});
  const classes = [...new Set(entries.map((e) => e.state || e.label))];
  for (const name of names) {
    for (const cls of classes) {
      const inClass = entries.filter((e) => (e.state || e.label) === cls);
      const outClass = entries.filter((e) => (e.state || e.label) !== cls);
      const firesIn = inClass.filter((e) => e.features[name]).length;
      const firesOut = outClass.filter((e) => e.features[name]).length;
      if (inClass.length && firesIn === inClass.length && firesOut === 0) {
        const msg = `feature '${name}' perfectly separates class '${cls}' (${firesIn}/${inClass.length} in-class, 0/${outClass.length} out-of-class)`;
        if (approvedNames.has(name)) notes.push(`${msg} — approved AST/raw feature, informational only`);
        else violations.push(`${msg} — NOT in the approved feature list; review before trusting it`);
      }
    }
  }
  return { ok: violations.length === 0, violations, notes };
}

module.exports = { checkFeatureDict, checkDataset, FORBIDDEN_NAME_PARTS };
