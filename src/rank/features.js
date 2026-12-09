'use strict';
// Phase 2 — neural/ranking layer, feature extraction (local-first, zero-spend).
// Features are deterministic AST facts, never model guesses. The ranking
// layer ranks hypotheses and retrieves similar cases; it never decides a
// fact, location, or finding. Deterministic analysis stays the authority.
const FEATURE_NAMES = [
  'originRead', 'sourceRead', 'dataRead',
  'hasExact', 'hasAllowlist', 'hasRegex', 'regexAnchored', 'hasHostname',
  'hasIndirect', 'hasPartial', 'hasUrlComponent',
  'sinkPresent', 'guardedSink', 'unguardedSink',
  'conditional', 'asyncCtx', 'wrapper', 'bound', 'classMethod',
  'minified', 'dataflowHelper', 'callbackParams',
  // v4 features: Set/Map allowlist, switch-case validation, framework
  // wrappers, dynamic imports, deep (5-hop) dataflow, object/destructuring flow.
  'hasSetHas', 'hasSwitch', 'frameworkWrapper', 'dynamicImport', 'deepDataflow', 'objectFlow',
  // v12 features: bus-inherited validation (a subscriber whose gate is
  // the emitter's validation — see origin.js inheritedValidations) and
  // callback resolution (whether the callback identity was found at all:
  // an UNKNOWN-state listener has no callback node, a
  // NO_ORIGIN_ACCESS_OBSERVED listener has a resolved callback that
  // simply never reads origin — the two are different AST facts).
  'busInheritedValidation', 'callbackResolved',
  // v18: a dead-exact validation is a distinct deterministic AST fact —
  // without it the classifier cannot tell a dead guard from no
  // validation at all (both have hasExact=0 with an origin read).
  'hasDeadExact',
];

function featuresForListener({ listener, originAnalysis, dataflow, isMinified = false, callbackPage = null, dynamicImports = [] }) {
  const reads = new Set((listener.reads || []).map((r) => r.prop));
  // v12: inherited validations count as validation facts for the
  // subscriber (the emitter's gate is its gate), but they live in
  // `inheritedValidations`, never in `validations` — correlation reads
  // `validations` only and is unchanged by this.
  const vals = new Set([...(originAnalysis.validations || []), ...(originAnalysis.inheritedValidations || [])].map((v) => v.kind));
  const ops = originAnalysis.operations || [];
  const f = {};
  f.originRead = reads.has('origin') ? 1 : 0;
  f.sourceRead = reads.has('source') ? 1 : 0;
  f.dataRead = reads.has('data') ? 1 : 0;
  f.hasExact = vals.has('EXACT_ORIGIN_VALIDATION') ? 1 : 0;
  f.hasAllowlist = vals.has('ALLOWLIST_VALIDATION') ? 1 : 0;
  f.hasRegex = vals.has('REGEX_VALIDATION') ? 1 : 0;
  f.regexAnchored = (originAnalysis.regexes || []).some((r) => r.anchored) ? 1 : 0;
  f.hasHostname = vals.has('HOSTNAME_ONLY_VALIDATION') ? 1 : 0;
  f.hasIndirect = vals.has('INDIRECT_VALIDATION') ? 1 : 0;
  f.hasPartial = vals.has('PARTIAL_VALIDATION') ? 1 : 0;
  f.hasUrlComponent = vals.has('URL_COMPONENT_VALIDATION') ? 1 : 0;
  f.sinkPresent = ops.length > 0 ? 1 : 0;
  f.guardedSink = ops.some((o) => o.validationLinked) ? 1 : 0;
  f.unguardedSink = ops.some((o) => !o.validationLinked) ? 1 : 0;
  f.conditional = listener.context && listener.context.conditional ? 1 : 0;
  f.asyncCtx = listener.context && listener.context.async ? 1 : 0;
  f.wrapper = listener.registration && typeof listener.registration.via === 'string' && listener.registration.via.startsWith('wrapper:') ? 1 : 0;
  f.bound = listener.callback && listener.callback.kind === 'bound' ? 1 : 0;
  f.classMethod = listener.callback && listener.callback.fnKind === 'class-method' ? 1 : 0;
  f.minified = isMinified ? 1 : 0;
  f.dataflowHelper = (dataflow && dataflow.chain || []).some((c) => c.kind === 'helper-call') ? 1 : 0;
  f.callbackParams = callbackPage && callbackPage.isCallbackPage ? 1 : 0;
  // v4 features.
  f.hasSetHas = vals.size && (originAnalysis.validations || []).some((v) => v.operator === 'has') ? 1 : 0;
  f.hasSwitch = (originAnalysis.validations || []).some((v) => v.operator === 'switch-case') ? 1 : 0;
  f.frameworkWrapper = listener.registration && typeof listener.registration.via === 'string' && listener.registration.via.startsWith('wrapper:') ? 1 : 0;
  f.dynamicImport = (dynamicImports || []).length > 0 ? 1 : 0;
  const mh = (dataflow && dataflow.multiHop) || null;
  f.deepDataflow = mh && mh.maxDepth >= 4 ? 1 : 0;
  f.objectFlow = mh && (mh.hops || []).some((h) => h.kind === 'object-property' || h.kind === 'destructuring') ? 1 : 0;
  // v12 features.
  f.busInheritedValidation = (originAnalysis.inheritedValidations || []).length > 0 ? 1 : 0;
  f.callbackResolved = listener.callback && listener.callback.resolution && listener.callback.resolution !== 'UNKNOWN' ? 1 : 0;
  // v18: dead-exact validation present (kind DEAD_EXACT_ORIGIN_VALIDATION).
  f.hasDeadExact = vals.has('DEAD_EXACT_ORIGIN_VALIDATION') ? 1 : 0;
  return f;
}

function toVector(features) {
  return FEATURE_NAMES.map((n) => features[n] || 0);
}

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

module.exports = { FEATURE_NAMES, featuresForListener, toVector, cosine };
