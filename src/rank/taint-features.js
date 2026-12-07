'use strict';
// v6 — taint-path ranking features (HYPOTHESIS_ONLY, never a decider).
//
// Features are deterministic AST/taint facts — sink kinds, target-origin
// classes, validation states, hop kinds, source kinds — NEVER the
// deterministic leak verdict (no leak kinds, no leak counts: training on
// the decider's own output would be circular, cf. K-026). Labels are
// human ground truth from fixtures/taint/manifest.json (the fixture's
// intent). The ranker orders AMBIGUOUS paths for human review; the
// deterministic analyser decides every leak.
const TAINT_FEATURE_NAMES = [
  // sources
  'srcReceipt', 'srcCallbackParam', 'srcTokenResponse', 'srcLiteralToken',
  'srcUrl', 'srcWindowName', 'srcCookie', 'srcStorageRead',
  // sinks present (structural, not verdicts)
  'sinkPostMessage', 'sinkFetch', 'sinkFetchThirdParty', 'sinkStorage', 'sinkDom', 'sinkConsole',
  'sinkNavigation', 'sinkCookie', 'sinkXhr',
  'sinkWindowName', 'sinkBeacon', 'sinkWebSocket', 'sinkSubresource', 'sinkClipboard',
  // postMessage target-origin classes
  'targetWildcard', 'targetDynamic', 'targetStatic', 'targetSameOrigin',
  // receipt validation states
  'receiptNoValidation', 'receiptWeak', 'receiptGuarded', 'receiptIndirect',
  // hop kinds
  'hopJson', 'hopDestructuring', 'hopCall', 'hopReturn', 'hopAwait',
  'hopThen', 'hopTemplate', 'hopObject', 'hopUrlParams', 'hopEncode', 'hopTimer',
  // shape
  'hopCount2', 'hopCount4', 'crossFile', 'minified', 'unknownLink',
  // structural interactions (facts, not verdicts)
  'guardedCleanPath', 'unguardedOrWeak',
];

function featuresForTaint({ taint, originAnalyses = [], minified = false, crossFile = false } = {}) {
  const f = {};
  const sources = (taint && taint.sources) || [];
  const sinks = (taint && taint.sinks) || [];
  const hops = (taint && taint.hops) || [];
  const nonLeaks = (taint && taint.nonLeaks) || [];
  const srcKinds = new Set(sources.map((s) => s.kind));
  f.srcReceipt = srcKinds.has('message-receipt') ? 1 : 0;
  f.srcCallbackParam = srcKinds.has('callback-param') ? 1 : 0;
  f.srcTokenResponse = srcKinds.has('token-response') ? 1 : 0;
  f.srcLiteralToken = srcKinds.has('literal-token') ? 1 : 0;
  f.srcUrl = srcKinds.has('url-location') ? 1 : 0;
  f.srcWindowName = srcKinds.has('window-name-read') ? 1 : 0;
  f.srcCookie = srcKinds.has('cookie-read') ? 1 : 0;
  f.srcStorageRead = srcKinds.has('storage-read') ? 1 : 0;
  const sinkKinds = new Set(sinks.map((s) => s.sink));
  f.sinkPostMessage = sinkKinds.has('postMessage') ? 1 : 0;
  f.sinkWindowName = sinkKinds.has('window.name') ? 1 : 0;
  f.sinkBeacon = sinkKinds.has('sendBeacon') ? 1 : 0;
  f.sinkWebSocket = sinkKinds.has('websocket') ? 1 : 0;
  f.sinkSubresource = sinkKinds.has('subresource-url') ? 1 : 0;
  f.sinkClipboard = sinkKinds.has('clipboard') ? 1 : 0;
  // fetch: distinguish a third-party absolute URL (leak-shaped) from a
  // relative / location.origin URL (same-origin post, not a leak).
  const fetchSinks = sinks.filter((s) => s.sink === 'fetch' || s.sink === 'xhr-send');
  f.sinkFetch = fetchSinks.length ? 1 : 0;
  f.sinkFetchThirdParty = fetchSinks.some((s) => /(?:https?|wss?):\/\//.test(s.snippet || '') && !/location\.origin/.test(s.snippet || '')) ? 1 : 0;
  f.sinkStorage = sinkKinds.has('localStorage') || sinkKinds.has('sessionStorage') ? 1 : 0;
  f.sinkDom = sinkKinds.has('innerHTML') || sinkKinds.has('document.write') || sinkKinds.has('eval') ? 1 : 0;
  f.sinkConsole = sinkKinds.has('console') ? 1 : 0;
  f.sinkNavigation = sinkKinds.has('window.open') || sinkKinds.has('navigation') ? 1 : 0;
  f.sinkCookie = sinkKinds.has('document.cookie') ? 1 : 0;
  f.sinkXhr = sinkKinds.has('xhr-send') ? 1 : 0;
  const targets = sinks.filter((s) => s.sink === 'postMessage').map((s) => (s.targetOrigin && s.targetOrigin.classification) || '');
  f.targetWildcard = targets.includes('WILDCARD') ? 1 : 0;
  f.targetDynamic = targets.includes('DYNAMIC') ? 1 : 0;
  f.targetStatic = targets.includes('STATIC') ? 1 : 0;
  f.targetSameOrigin = targets.includes('SAME_ORIGIN_EXPR') || targets.includes('ECHO_ORIGIN') ? 1 : 0;
  const states = new Set((originAnalyses || []).map((o) => o.state));
  const receiptSources = sources.some((s) => s.kind === 'message-receipt');
  f.receiptNoValidation = receiptSources && (states.has('NO_ORIGIN_ACCESS_OBSERVED') || states.has('ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED')) ? 1 : 0;
  f.receiptWeak = receiptSources && (states.has('PARTIAL_VALIDATION') || states.has('HOSTNAME_ONLY_VALIDATION') || states.has('REGEX_VALIDATION')) ? 1 : 0;
  f.receiptGuarded = receiptSources && (states.has('EXACT_ORIGIN_VALIDATION') || states.has('ALLOWLIST_VALIDATION') || states.has('URL_COMPONENT_VALIDATION')) ? 1 : 0;
  f.receiptIndirect = receiptSources && states.has('INDIRECT_VALIDATION') ? 1 : 0;
  const hopKinds = new Set(hops.map((h) => h.kind));
  f.hopJson = hopKinds.has('json-parse') || hopKinds.has('json-stringify') ? 1 : 0;
  f.hopDestructuring = hopKinds.has('destructuring') ? 1 : 0;
  f.hopCall = hopKinds.has('call') || hopKinds.has('call-external') ? 1 : 0;
  f.hopReturn = hopKinds.has('return') ? 1 : 0;
  f.hopAwait = hopKinds.has('await') ? 1 : 0;
  f.hopThen = hopKinds.has('promise-then') ? 1 : 0;
  f.hopTemplate = hopKinds.has('template') ? 1 : 0;
  f.hopObject = hopKinds.has('object-property') ? 1 : 0;
  f.hopUrlParams = hopKinds.has('url-params') || hopKinds.has('url-parse') ? 1 : 0;
  f.hopEncode = hopKinds.has('encode') ? 1 : 0;
  f.hopTimer = hopKinds.has('timer-callback') ? 1 : 0;
  f.hopCount2 = hops.length >= 2 ? 1 : 0;
  f.hopCount4 = hops.length >= 4 ? 1 : 0;
  f.crossFile = crossFile ? 1 : 0;
  f.minified = minified ? 1 : 0;
  f.unknownLink = hops.some((h) => h.resolution === 'PARTIALLY_RESOLVED') || (taint && taint.resolution === 'PARTIALLY_RESOLVED') ? 1 : 0;
  // Structural interactions: a guarded receipt (or no receipt at all,
  // e.g. a callback-param flow) whose sinks are all addressed/same-origin
  // — no wildcard/dynamic target, no storage/dom/console/nav/cookie, no
  // third-party fetch — vs a weak/unguarded receipt combined with a
  // wildcard/dynamic target or a dangerous sink.
  const hasDangerousSink = f.targetWildcard || f.targetDynamic || f.sinkStorage || f.sinkDom || f.sinkConsole || f.sinkNavigation || f.sinkCookie || f.sinkFetchThirdParty;
  f.guardedCleanPath = ((f.receiptGuarded || !receiptSources) && !hasDangerousSink) ? 1 : 0;
  f.unguardedOrWeak = ((f.receiptNoValidation || f.receiptWeak) && (f.targetWildcard || f.targetDynamic || f.sinkStorage || f.sinkDom)) ? 1 : 0;
  return f;
}

function toVector(features) {
  return TAINT_FEATURE_NAMES.map((n) => features[n] || 0);
}

module.exports = { TAINT_FEATURE_NAMES, featuresForTaint, toVector };
