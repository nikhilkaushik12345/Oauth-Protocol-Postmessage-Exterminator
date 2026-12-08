'use strict';
// v5 — NON-CIRCULAR ranking features: lexical / syntactic counts taken
// from the source text only. These deliberately do NOT use any output of
// the deterministic analyser (no validation kinds, no guard linkage, no
// origin state). A classifier trained on them is therefore an independent
// signal, not a re-learning of the analyser's own mapping — unlike the
// main fixture-nb classifier, whose features ARE deterministic AST facts
// (see src/rank/features.js and the HYPOTHESIS_ONLY verdict there).
// Expectation, stated up front: lexical features track surface text, not
// validation semantics, so accuracy here is expected to be well below the
// deterministic analyser. That is the honest measurement this file exists
// to produce.
const RAW_FEATURE_NAMES = [
  'originMentions', 'dataMentions', 'sourceMentions',
  'httpsLiterals', 'regexLiterals', 'addEventListenerCalls', 'postMessageCalls',
  'fetchCalls', 'innerHTMLUses', 'evalUses', 'functionCount', 'arrowCount',
  'ifCount', 'returnCount', 'tryCount', 'awaitCount', 'thenCalls',
  'destructuringCount', 'templateLiterals', 'callCount', 'stringLiterals',
  'lengthBucket', 'hasSwitch', 'hasSetOrMap', 'hasJson', 'hasUrlSearchParams',
  // v13: validation-construct surface, still source-text only (no analyser
  // output). The generated corpus shares identical boilerplate across
  // states, so the old flags could not separate EXACT / PARTIAL /
  // HOSTNAME / URL_COMPONENT / INDIRECT — every one of them is `if` +
  // `return` + an origin mention + an https literal. These flags name
  // the construct itself (includes / startsWith / indexOf / .test /
  // new URL + component / helper-call name), which DOES vary by kind.
  // Measured before/after on the seeded splits in rank:report; adopted
  // only if the raw NB seeded mean rises.
  'hasIncludes', 'hasStartsWith', 'hasIndexOf', 'hasEndsWith', 'hasSomeCall',
  'hasFindCall', 'hasTestCall', 'hasMatchCall', 'hasNewURL', 'hasHostnameProp',
  'hasProtocolProp', 'hasLocationOrigin', 'hasHelperCall', 'hasNotEqual',
];

function countRe(content, re) {
  const m = content.match(re);
  return m ? m.length : 0;
}

function rawFeaturesForSource(content) {
  const f = {};
  f.originMentions = countRe(content, /\.origin\b/g) > 0 ? 1 : 0;
  f.dataMentions = countRe(content, /\.data\b/g) > 0 ? 1 : 0;
  f.sourceMentions = countRe(content, /\.source\b/g) > 0 ? 1 : 0;
  f.httpsLiterals = countRe(content, /https?:\/\//g) > 0 ? 1 : 0;
  f.regexLiterals = countRe(content, /\/[^/\n]+\/[gimsuy]*/g) > 0 ? 1 : 0;
  f.addEventListenerCalls = countRe(content, /addEventListener\s*\(/g) > 0 ? 1 : 0;
  f.postMessageCalls = countRe(content, /postMessage\s*\(/g) > 0 ? 1 : 0;
  f.fetchCalls = countRe(content, /\bfetch\s*\(/g) > 0 ? 1 : 0;
  f.innerHTMLUses = countRe(content, /innerHTML/g) > 0 ? 1 : 0;
  f.evalUses = countRe(content, /\beval\s*\(/g) > 0 ? 1 : 0;
  f.functionCount = countRe(content, /\bfunction\b/g) > 0 ? 1 : 0;
  f.arrowCount = countRe(content, /=>/g) > 0 ? 1 : 0;
  f.ifCount = countRe(content, /\bif\s*\(/g) > 0 ? 1 : 0;
  f.returnCount = countRe(content, /\breturn\b/g) > 0 ? 1 : 0;
  f.tryCount = countRe(content, /\btry\s*\{/g) > 0 ? 1 : 0;
  f.awaitCount = countRe(content, /\bawait\b/g) > 0 ? 1 : 0;
  f.thenCalls = countRe(content, /\.then\s*\(/g) > 0 ? 1 : 0;
  f.destructuringCount = countRe(content, /const\s*\{/g) > 0 ? 1 : 0;
  f.templateLiterals = countRe(content, /`[^`]*\$\{/g) > 0 ? 1 : 0;
  f.callCount = countRe(content, /\w+\s*\(/g) > 10 ? 1 : 0;
  f.stringLiterals = countRe(content, /['"`]/g) > 10 ? 1 : 0;
  f.lengthBucket = content.length > 600 ? 1 : 0;
  f.hasSwitch = countRe(content, /\bswitch\s*\(/g) > 0 ? 1 : 0;
  f.hasSetOrMap = countRe(content, /\b(Set|Map)\b/g) > 0 ? 1 : 0;
  f.hasJson = countRe(content, /JSON\.(parse|stringify)/g) > 0 ? 1 : 0;
  f.hasUrlSearchParams = countRe(content, /URLSearchParams/g) > 0 ? 1 : 0;
  // v13 validation-construct flags (source text only).
  f.hasIncludes = countRe(content, /\.includes\s*\(/g) > 0 ? 1 : 0;
  f.hasStartsWith = countRe(content, /\.startsWith\s*\(/g) > 0 ? 1 : 0;
  f.hasIndexOf = countRe(content, /\.indexOf\s*\(/g) > 0 ? 1 : 0;
  f.hasEndsWith = countRe(content, /\.endsWith\s*\(/g) > 0 ? 1 : 0;
  f.hasSomeCall = countRe(content, /\.some\s*\(/g) > 0 ? 1 : 0;
  f.hasFindCall = countRe(content, /\.find\s*\(/g) > 0 ? 1 : 0;
  f.hasTestCall = countRe(content, /\.test\s*\(/g) > 0 ? 1 : 0;
  f.hasMatchCall = countRe(content, /\.match\s*\(/g) > 0 ? 1 : 0;
  f.hasNewURL = countRe(content, /new\s+URL\s*\(/g) > 0 ? 1 : 0;
  f.hasHostnameProp = countRe(content, /\.hostname\b/g) > 0 ? 1 : 0;
  f.hasProtocolProp = countRe(content, /\.protocol\b/g) > 0 ? 1 : 0;
  f.hasLocationOrigin = countRe(content, /location\.origin\b/g) > 0 ? 1 : 0;
  f.hasHelperCall = countRe(content, /\b(trust\w*|valid\w*|allow\w*|check\w*|is[A-Z]\w*)\s*\(/g) > 0 ? 1 : 0;
  f.hasNotEqual = countRe(content, /!==/g) > 0 ? 1 : 0;
  return f;
}

function rawToVector(features) {
  return RAW_FEATURE_NAMES.map((n) => features[n] || 0);
}

module.exports = { RAW_FEATURE_NAMES, rawFeaturesForSource, rawToVector };
