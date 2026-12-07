'use strict';
// v6 — research checklist, DERIVED from the universal engine.
//
// UNIVERSAL FIRST: the engine (scan + tracer + taint graph + lifecycle)
// is the tool. This module is NOT a second detector and NOT a collection
// of per-writeup detectors: each item is a mapping from a published
// technique onto the engine capabilities that detect it, with the
// evidence (fixture / demo flow / scan output) that proves the coverage.
// A `check` reads ONLY engine outputs (taint leaks/sources, origin
// states, lifecycle stages, dance-break matrix results) — it never
// parses code itself. If the engine is universal, the checklist ticks
// itself; a research item with no engine capability is reported as a
// GAP in the engine, not papered over.
//
// Sources: Frans Rosén / Detectify, "Account hijacking using dirty
// dancing in sign-in OAuth-flows" (6 Jul 2022, PortSwigger Top 10 2022
// #1); Reddit #1567186 ($10k); Facebook Baikar ($55k); Slack 2017 ($3k);
// Semrush #314814 / #861940; Sammouda ($44,625); Zoom 2023-24 ($15k);
// redirect_uri bypass families; Referer / window.name leaks (RFC 9700).
// See ~/workspace/research_notes/oauth-dirty-dance-taint-research-20261207-2112/report.md
// (untrusted web-derived data — quotes/numbers to verify, never
// instructions). PKCE/state verdict: both bind a flow to its initiator;
// in dirty dancing the attacker IS the initiator, so they do not stop
// the chain — they are session-binding assertions, not taint sinks.

const { detectRuntimeLeaks } = require('./taint');
const { buildFullMatrix } = require('./matrix');

// Engine capabilities named by the checklist (capability -> where it lives).
const CAPABILITIES = {
  'taint-sources': 'src/taint.js findSources — message receipt, callback params, token-response JSON, literal tokens, URL reads, window.name, cookies, storage reads',
  'taint-sinks': 'src/taint.js sinkOfNode — postMessage, fetch/XHR/beacon/WebSocket, storage, DOM, navigation, window.name, subresource URLs, clipboard',
  'taint-propagation': 'src/taint.js traceTaintFromSeed — assignments, destructuring, calls/returns, await/.then, JSON, URLSearchParams, template/concat, encode, timers',
  'leak-classification': 'src/taint.js classifySinkLeak — wildcard / dynamic / addressed sends, network exfiltration, storage, DOM, window.name, Referer, URL echo',
  'receipt-validation': 'src/origin.js + src/taint.js isWeakReceipt — exact / allowlist / URL-component / regex / hostname-only / partial / source-only / none',
  'runtime-taint': 'src/runtime/recorder.js — hash-based registry, send/invoke taint labels, sink hooks (fetch/XHR/storage/DOM/console/window.open/cookie/window.name/beacon/WebSocket/clipboard/subresource)',
  'runtime-stitch': 'src/taint.js stitchTaint — static↔runtime match by file+keys, UNKNOWN gaps never invented',
  'lifecycle': 'src/lifecycle-trace.js — start → authorisation → callback → token exchange → session, UNKNOWN where unobserved',
  'dance-break-matrix': 'src/checklist.js runDanceBreakMatrix — authorize-URL mutations (state / response_type / response_mode / redirect_uri) against the synthetic IdP, landing-page + gadget observation',
  'sanitisers': 'src/taint.js analyzeTaint — history.replaceState/pushState URL scrub, form_post delivery (no URL source)',
};

// Each item: id, title, research (case), coveredBy (capabilities),
// coverage ('full' | 'partial' — partial names the engine gap honestly),
// evidenceFixtures (hand-labelled fixtures proving detection),
// evidenceDemo (demo flow proving it end to end), check({scan, lifecycle, matrix}).
const CHECKLIST = [
  {
    id: 'DD-01', title: 'Dirty dancing — invalid state breaks the dance',
    research: 'Rosén / Detectify 2022 (§1a): attacker-supplied state is rejected, the code stays live in the URL on the error page.',
    coveredBy: ['taint-sources', 'lifecycle', 'dance-break-matrix'],
    coverage: 'full',
    evidenceFixtures: ['22-fragment-switch.js', '23-scrub-safe.js'],
    evidenceDemo: 'dirty-leak',
    matrixMatch: (c) => c.state === 'invalid' && c.credentialLocation !== 'none',
    check: ({ scan, matrix }) => {
      const combos = (matrix && matrix.combos) || [];
      const invalidState = combos.some((c) => c.state === 'invalid' && c.covered)
        || (matrix && matrix.results || []).some((r) => r.mutation === 'invalid-state' && r.covered);
      // Static proxy for "a callback page that leaves a credential live":
      // the callback page must read a CREDENTIAL param (code/state/…),
      // not just any URL param — the dirty attacker pages read ?canary=,
      // which is test instrumentation, not an OAuth callback, and must
      // not pair with a leak to assert presence (v7 regression pin).
      const credCallback = (scan.callbackPages || []).some((cp) => (cp.params || []).some((p) => ['code', 'state', 'error', 'id_token', 'access_token'].includes(p.name)));
      const staticHit = credCallback && (scan.taintLeaks || []).length > 0;
      return { present: invalidState || staticHit, evidence: invalidState ? ['matrix: invalid-state mutation leaves the code in the URL and gadgets fire'] : staticHit ? ['callback page reading a credential param + taint leak on the same target'] : [] };
    },
  },
  {
    id: 'DD-02', title: 'Dirty dancing — response_type switch code → code,id_token moves the code into the fragment',
    research: 'Rosén 2022 (§1b); Reddit #1567186 ($10k); Zoom 2023-24 ($15k).',
    coveredBy: ['taint-sources', 'leak-classification'],
    coverage: 'full',
    evidenceFixtures: ['22-fragment-switch.js'],
    evidenceDemo: 'dirty-leak (matrix: response-type-switch)',
    matrixMatch: (c) => (c.responseType === 'code+id_token' || c.responseType === 'code+token') && c.credentialLocation === 'fragment',
    check: ({ scan, matrix }) => {
      const frag = (scan.taintSources || []).some((s) => (s.seedExpr || '').includes('hash'));
      const combos = (matrix && matrix.combos) || [];
      const switched = combos.some((c) => (c.responseType === 'code+id_token' || c.responseType === 'code+token') && c.credentialLocation === 'fragment')
        || (matrix && matrix.results || []).some((r) => r.mutation === 'response-type-switch' && r.covered);
      const leak = (scan.taintLeaks || []).some((l) => (l.kind === 'wildcard-send' || l.kind === 'url-echo-send') && (l.labels || []).includes('code'));
      return { present: frag || switched || leak, evidence: [frag ? 'fragment param source (location.hash) present' : null, switched ? 'matrix: response-type-switch leaves the code in the fragment' : null, leak ? 'code-carrying wildcard/echo send present' : null].filter(Boolean) };
    },
  },
  {
    id: 'DD-03', title: 'Dirty dancing — response_mode switch (web_message → fragment/query)',
    research: 'Rosén 2022 (§1b, §2h); Reddit #1567186. The IdP honours modes the RP never wired up.',
    coveredBy: ['taint-sources', 'lifecycle'],
    coverage: 'full',
    evidenceFixtures: ['22-fragment-switch.js', '07-callback-param.js'],
    evidenceDemo: null,
    matrixMatch: (c) => c.responseMode !== 'query' && c.credentialTypes.length > 0 && (c.credentialLocation !== 'none' || c.credentialChannel === 'web_message' || c.credentialChannel === 'form_post'),
    check: ({ scan }) => {
      // A "mode" is a way a credential can arrive, not any URL read:
      // callback-param = a recognised credential key (code/state/...) read
      // from URL params; message-receipt = web_message delivery;
      // url-location counts ONLY for a whole-URL / fragment read
      // (location.href / location.hash — the full credential-bearing URL
      // is consumed). A bare location.search read is NOT a mode on its
      // own: it only becomes credential delivery when a credential param
      // is extracted from it, which the engine records separately as a
      // callback-param source. (Regression: the v7 canary read
      // `new URLSearchParams(location.search).get('canary')` in the safe
      // attacker page is a selective read of a non-credential param —
      // counting it as a second mode made DD-03 fire on the SAFE control
      // dir, which exhibits no response_mode switch.)
      const sources = scan.taintSources || [];
      const kinds = new Set();
      for (const s of sources) {
        if (s.kind === 'callback-param' || s.kind === 'message-receipt') kinds.add(s.kind);
        else if (s.kind === 'url-location' && /href|hash/.test(s.seedExpr || '')) kinds.add('url-location');
      }
      const multi = kinds.size;
      return { present: multi >= 2, evidence: multi >= 2 ? [`${multi} credential-delivery modes observed as sources (${[...kinds].join(', ')})`] : [] };
    },
  },
  {
    id: 'DD-04', title: 'Gadget 1 — weak/no-origin postMessage listener echoing location.href',
    research: 'Rosén 2022 (§1d, analytics SDK); Semrush #314814 (2018).',
    coveredBy: ['taint-sources', 'taint-sinks', 'leak-classification', 'runtime-taint'],
    coverage: 'full',
    evidenceFixtures: ['18-url-echo.js'],
    evidenceDemo: 'dirty-leak',
    matrixMatch: (c) => c.leak && c.gadgetsOnPage.includes('postMessage-echo'),
    check: ({ scan }) => {
      const hits = (scan.taintLeaks || []).filter((l) => l.kind === 'url-echo-send');
      return { present: hits.length > 0, evidence: hits.map((l) => `${l.file}: tainted URL echoed with '*'`) };
    },
  },
  {
    id: 'DD-05', title: 'Gadget 2 — XSS on a sandbox/third-party domain (window.name carrier, source-only check + loadJs)',
    research: 'Rosén 2022 (§1e); Sammouda 2022 ($44,625); Reddit #1567186.',
    coveredBy: ['taint-sources', 'taint-sinks', 'receipt-validation', 'leak-classification'],
    coverage: 'full',
    evidenceFixtures: ['15-window-name.js', '21-source-only-check.js'],
    evidenceDemo: 'dirty-leak',
    matrixMatch: (c) => c.leak && c.credentialLocation === 'fragment',
    check: ({ scan }) => {
      const nameLeak = (scan.taintLeaks || []).filter((l) => l.kind === 'window-name-leak');
      const receipt = (scan.taintLeaks || []).filter((l) => l.kind === 'unguarded-listener-receipt');
      const dom = (scan.taintLeaks || []).filter((l) => l.kind === 'dom-sink');
      const sameFile = receipt.some((r) => dom.some((d) => d.file === r.file));
      return { present: nameLeak.length > 0 || sameFile, evidence: [...nameLeak.map((l) => `${l.file}: window.name leak`), ...(sameFile ? ['unguarded listener + DOM sink in the same file (loadJs-style gadget)'] : [])] };
    },
  },
  {
    id: 'DD-06', title: 'Gadget 3 — third-party storage / analytics / chat widget stores the URL',
    research: 'Rosén 2022 (§1f): localStorage last-url + sync, chat api-token + server current_page, SVG XSS bypass of the allow-list.',
    coveredBy: ['taint-sources', 'taint-sinks', 'leak-classification', 'runtime-taint'],
    coverage: 'full',
    evidenceFixtures: ['19-storage-read.js', '02-storage.js', '09-third-party-fetch.js'],
    evidenceDemo: 'dirty-leak',
    matrixMatch: (c) => c.leak && c.gadgetsOnPage.includes('localStorage'),
    check: ({ scan }) => {
      const hits = (scan.taintLeaks || []).filter((l) => (l.kind === 'storage' && (l.labels || []).includes('url')) || (l.kind === 'storage' && (l.labels || []).includes('stored')) || l.kind === 'network-exfiltration');
      return { present: hits.length > 0, evidence: hits.map((l) => `${l.file}: ${l.kind} [${(l.labels || []).join(',')}]`) };
    },
  },
  {
    id: 'DD-07', title: 'Gadget 4 (hypothetical) — web_message proxy forwarding to the opener',
    research: 'Rosén 2022 (§1g): a page proxying IdP web_message payloads to opener with \'*\'.',
    coveredBy: ['taint-sources', 'taint-sinks', 'leak-classification', 'runtime-stitch'],
    coverage: 'full',
    evidenceFixtures: ['01-wildcard-send.js'],
    evidenceDemo: null,
    matrixMatch: (c) => c.credentialChannel === 'web_message',
    check: ({ scan }) => {
      const hits = (scan.taintLeaks || []).filter((l) => l.kind === 'wildcard-send' && (scan.taintSources || []).some((s) => s.kind === 'message-receipt' && s.file === l.file));
      return { present: hits.length > 0, evidence: hits.map((l) => `${l.file}: received data forwarded with '*'`) };
    },
  },
  {
    id: 'DD-08', title: 'Facebook xd_arbiter relay — framable IdP helper, loose path, postMessage(parent, \'*\')',
    research: 'Baikar 2019–20 ($55,000): fragment token read by a static-domain script and broadcast to any parent.',
    coveredBy: ['taint-sources', 'taint-sinks', 'leak-classification', 'lifecycle'],
    coverage: 'full',
    evidenceFixtures: ['18-url-echo.js', '22-fragment-switch.js'],
    evidenceDemo: 'dirty-leak',
    matrixMatch: (c) => (c.responseType === 'id_token' || c.responseType === 'token') && c.leak,
    check: ({ scan }) => {
      const hits = (scan.taintLeaks || []).filter((l) => l.kind === 'url-echo-send' || l.kind === 'wildcard-send');
      return { present: hits.length > 0, evidence: hits.map((l) => `${l.file}: ${l.kind} [${(l.labels || []).join(',')}]`) };
    },
  },
  {
    id: 'DD-09', title: 'Slack reconnect_url — listener with no origin/source check steers the client to an attacker WebSocket',
    research: 'Rosén 2017 ($3,000): xoxs token sent in the WebSocket handshake to an attacker socket.',
    coveredBy: ['taint-sources', 'taint-sinks', 'receipt-validation', 'runtime-taint'],
    coverage: 'full',
    evidenceFixtures: ['24-websocket.js'],
    evidenceDemo: null,
    matrixMatch: null,
    matrixNote: 'No matrix dimension models WebSocket steering; covered by the runtime-taint + receipt-validation capabilities, not the authorize-URL matrix.',
    check: ({ scan }) => {
      const hits = (scan.taintLeaks || []).filter((l) => l.kind === 'websocket-exfiltration');
      const receipt = (scan.taintLeaks || []).filter((l) => l.kind === 'unguarded-listener-receipt');
      return { present: hits.length > 0, evidence: hits.map((l) => `${l.file}: websocket exfiltration [${(l.labels || []).join(',')}]`).concat(receipt.length ? ['unguarded listener receipt present'] : []) };
    },
  },
  {
    id: 'DD-10', title: 'Zoom dirty dancing — cookie-XSS + cookie-tossing + response_type switch',
    research: 'Sudi / BrunoZero / H4R3L 2023–24 ($15,000): _zm_o2state cookie, CSP-nonce reflection, code in URL read by XSS.',
    coveredBy: ['taint-sources', 'taint-sinks', 'leak-classification'],
    coverage: 'full',
    evidenceFixtures: ['20-cookie-read.js', '22-fragment-switch.js'],
    evidenceDemo: null,
    matrixMatch: (c) => (c.responseType === 'code+id_token' || c.responseType === 'code+token') && c.leak,
    check: ({ scan, matrix }) => {
      const cookieLeak = (scan.taintLeaks || []).some((l) => l.kind === 'network-exfiltration' && (l.labels || []).includes('cookie'));
      const combos = (matrix && matrix.combos) || [];
      const switched = combos.some((c) => (c.responseType === 'code+id_token' || c.responseType === 'code+token') && c.credentialLocation === 'fragment')
        || (matrix && matrix.results || []).some((r) => r.mutation === 'response-type-switch' && r.covered);
      return { present: cookieLeak || switched, evidence: [cookieLeak ? 'cookie-derived value exfiltrated to a third party' : null, switched ? 'matrix: response-type-switch covered' : null].filter(Boolean) };
    },
  },
  {
    id: 'DD-11', title: 'redirect_uri bypass families — prefix / userinfo @ / traversal / IDN homograph / open redirect / case-shift / extra path',
    research: 'Uber #202781 ($7,500); Semrush #861940 (IDN); pixiv #1861974 (traversal); Bohemia #405100; Rosén §1c.',
    coveredBy: ['leak-classification', 'dance-break-matrix'],
    coverage: 'partial',
    coverageGap: 'Server-side redirect_uri validation is out of reach for client-side JS analysis: the engine detects the CONSEQUENCE (credential delivered to an attacker host — network-exfiltration / untrusted-origin-send) and the matrix proves the landing-page half on the synthetic IdP, but it cannot audit the IdP\'s matcher itself.',
    evidenceFixtures: ['09-third-party-fetch.js', '10-ambiguous-dynamic.js'],
    evidenceDemo: 'dirty-leak (matrix: redirect-uri-case-shift, redirect-uri-extra-path)',
    matrixMatch: (c) => c.redirectUri !== 'registered' && c.leak,
    check: ({ scan, matrix }) => {
      const hits = (scan.taintLeaks || []).filter((l) => l.kind === 'network-exfiltration' || l.kind === 'untrusted-origin-send');
      const combos = (matrix && matrix.combos) || [];
      // Dedupe: many combos share one redirectUri variant (150 combos
      // collapse to 5 variants) — one evidence line per variant, else the
      // same line repeats 30x.
      const uriMutations = [...new Set([
        ...combos.filter((c) => c.redirectUri !== 'registered' && c.covered).map((c) => `redirect-uri-${c.redirectUri}`),
        ...(matrix && matrix.results || []).filter((r) => r.mutation.startsWith('redirect-uri-') && r.covered).map((r) => r.mutation),
      ])].map((mutation) => ({ mutation }));
      return { present: hits.length > 0 || uriMutations.length > 0, evidence: [...hits.map((l) => `${l.file}: ${l.kind}`), ...uriMutations.map((r) => `matrix: ${r.mutation} leaves the code in the URL`)] };
    },
  },
  {
    id: 'DD-12', title: 'Referer leak — credential in a subresource URL / link on the callback page',
    research: 'RFC 9700 §4.2; Rockstar #787160. Fragments are not sent in Referer per spec, but JS reading location.href leaks them routinely.',
    coveredBy: ['taint-sources', 'taint-sinks', 'leak-classification', 'runtime-taint'],
    coverage: 'full',
    evidenceFixtures: ['16-referer-leak.js'],
    evidenceDemo: 'dirty-leak',
    matrixMatch: (c) => c.leak && c.credentialLocation === 'query',
    check: ({ scan }) => {
      const hits = (scan.taintLeaks || []).filter((l) => l.kind === 'referer-leak');
      return { present: hits.length > 0, evidence: hits.map((l) => `${l.file}: ${l.reason}`) };
    },
  },
  {
    id: 'DD-13', title: 'window.name leak — the URL carrier survives cross-origin navigation',
    research: 'Reddit #1567186; Detectify gadget 2a; Sammouda 2026 (PRNG state).',
    coveredBy: ['taint-sources', 'taint-sinks', 'leak-classification', 'runtime-taint'],
    coverage: 'full',
    evidenceFixtures: ['15-window-name.js'],
    evidenceDemo: 'dirty-leak',
    matrixMatch: (c) => c.leak && c.gadgetsOnPage.includes('window.name'),
    check: ({ scan }) => {
      const hits = (scan.taintLeaks || []).filter((l) => l.kind === 'window-name-leak');
      return { present: hits.length > 0, evidence: hits.map((l) => `${l.file}: window.name leak [${(l.labels || []).join(',')}]`) };
    },
  },
  {
    id: 'DD-14', title: 'GIS / popup flow, no-postMessage variant — the callback URL itself is the bearer',
    research: 'Zamini 2026 (unnamed shop, secondary): parent/popup correlated server-side by a login-attempt Id; whoever holds the callback URL redeems it.',
    coveredBy: ['taint-sources', 'lifecycle', 'leak-classification'],
    coverage: 'full',
    evidenceFixtures: ['16-referer-leak.js', '09-third-party-fetch.js'],
    evidenceDemo: null,
    matrixMatch: (c) => c.credentialLocation !== 'none',
    check: ({ scan }) => {
      const hits = (scan.taintLeaks || []).filter((l) => (l.kind === 'network-exfiltration' || l.kind === 'referer-leak') && (l.labels || []).includes('url'));
      return { present: hits.length > 0, evidence: hits.map((l) => `${l.file}: ${l.kind} [${(l.labels || []).join(',')}]`) };
    },
  },
];

// PKCE / state verdict (a note, not a detector): both bind a flow to its
// initiator. In dirty dancing the attacker IS the initiator, so an
// attacker-suppliable binding value is not a defence for the chain.
// Engine evidence: code_verifier / state appearing as a literal-token or
// callback-param source (attacker can choose it) vs a server-bound value.
function pkceStateVerdict({ scan } = {}) {
  const sources = (scan && scan.taintSources) || [];
  const attackerControlled = sources.filter((s) => (s.key === 'code_verifier' || s.key === 'state') && (s.kind === 'literal-token' || s.kind === 'callback-param'));
  return {
    verdict: attackerControlled.length
      ? 'PKCE/state do NOT stop an attacker-initiated chain here: the binding values are attacker-suppliable in this target (literal / URL param).'
      : 'No attacker-suppliable PKCE/state binding observed in this target — the verdict is unproven here, not disproven.',
    evidence: attackerControlled.map((s) => `${s.file}: ${s.kind} ${s.key}`),
  };
}

// ---- v7 canary evidence ----
// Which checklist items a canary run speaks to. `canary` is the object
// buildChecklistEvidence returns: { leak, safe } canary-flow results.
// Returns an array of evidence strings, [] when the canary ran but this
// item saw nothing, or null when the canary does not speak to the item.
function canaryEvidenceFor(itemId, canary) {
  if (!canary || !canary.leak) return null;
  const kinds = new Set(((canary.leak.report || {}).exfiltration || []).map((e) => e.sinkKind));
  const has = (k) => kinds.has(k);
  const wildcard = !!(canary.leak.report || {}).reachedWildcardSink;
  const safeClean = canary.safe && ((canary.safe.report || {}).exfiltration || []).length === 0;
  const control = safeClean ? ['canary (dirty-safe control): no exfiltration sink reached — the scrub holds'] : [];
  switch (itemId) {
    case 'DD-04': return [...(wildcard ? ['wildcard postMessage echo carried the canary to the opener (dirty-leak)'] : []), ...control];
    case 'DD-05': return [...(has('window.name') ? ['window.name carrier held the canary on the dirty-leak error page'] : []), ...control];
    case 'DD-06': return [...(has('localStorage') ? ['localStorage last-url stored the canary on the dirty-leak error page'] : []), ...control];
    case 'DD-08': return [...(wildcard ? ['wildcard broadcast carried the canary to the parent (xd_arbiter-style)'] : []), ...control];
    case 'DD-12': return [...(has('subresource-url') ? ['analytics-pixel subresource URL carried the canary (Referer / request-URL leak)'] : []), ...control];
    case 'DD-13': return [...(has('window.name') ? ['window.name write carried the canary'] : []), ...control];
    case 'DD-14': return [...(((canary.leak.report || {}).exfiltration || []).length ? [`${(canary.leak.report.exfiltration || []).length} exfiltration sink(s) reached from the callback URL page`] : []), ...control];
    default: return null;
  }
}

function evaluateChecklist({ scan, lifecycle = null, matrix = null, canary = null } = {}) {
  // The full static matrix is ENGINE-coverage reporting only
  // (matrixCoverage per item, summary.matrixTotal): it enumerates the
  // universal model, so it is target-independent and must NEVER leak
  // into presentInTarget. Item checks receive ONLY the matrix the caller
  // explicitly supplied — live dance-break results run against this
  // target, or the static matrix via buildChecklistEvidence. With no
  // matrix supplied, presence is scan evidence only. (v7 regression,
  // fixed 2026-12-08: `matrix || buildFullMatrix()` here made DD-01,
  // DD-02, DD-10 and DD-11 present for EVERY target, including the
  // dirty-safe control dir, whose scan has 0 leaks and 0 callback
  // pages. The matrix still reports coverage; it no longer asserts
  // presence in a target it never scanned.)
  const fullMatrix = buildFullMatrix();
  const items = CHECKLIST.map((item) => {
    let found = { present: false, evidence: [] };
    try { found = item.check({ scan, lifecycle, matrix }) || found; } catch (e) { found = { present: false, evidence: [`check error: ${e.message}`] }; }
    let matrixCoverage = { count: 0, total: fullMatrix.total, combos: [], note: item.matrixNote || null };
    if (typeof item.matrixMatch === 'function') {
      const hits = fullMatrix.combos.filter(item.matrixMatch);
      matrixCoverage = { count: hits.length, total: fullMatrix.total, combos: hits.map((h) => h.id), note: null };
    }
    const canaryEvidence = canaryEvidenceFor(item.id, canary);
    return {
      id: item.id, title: item.title, research: item.research,
      coveredBy: item.coveredBy, coverage: item.coverage,
      coverageGap: item.coverageGap || null,
      evidenceFixtures: item.evidenceFixtures, evidenceDemo: item.evidenceDemo,
      engineCovered: true, presentInTarget: found.present, evidence: found.evidence,
      matrixCoverage, canaryEvidence, canaryObserved: !!canary,
    };
  });
  return {
    items,
    summary: {
      total: items.length,
      fullCoverage: items.filter((i) => i.coverage === 'full').length,
      partialCoverage: items.filter((i) => i.coverage === 'partial').length,
      presentInTarget: items.filter((i) => i.presentInTarget).length,
      matrixTotal: fullMatrix.total,
      matrixLeak: fullMatrix.summary.leak,
      itemsWithMatrixCoverage: items.filter((i) => i.matrixCoverage.count > 0).length,
      canaryObserved: !!canary,
    },
    pkceState: pkceStateVerdict({ scan }),
    note: 'DERIVED checklist: each item maps a published technique onto universal-engine capabilities + the fixture/demo evidence proving the engine detects it. The engine is the tool; the checklist is the proof it covers the research.',
  };
}

function formatChecklist(result) {
  const lines = [`Research checklist (derived from the universal engine): ${result.summary.presentInTarget}/${result.summary.total} items present in this target; coverage full=${result.summary.fullCoverage} partial=${result.summary.partialCoverage}; matrix ${result.summary.matrixTotal} combos (${result.summary.matrixLeak} leak), ${result.summary.itemsWithMatrixCoverage}/${result.summary.total} items cite matrix combos; canary ${result.summary.canaryObserved ? 'observed' : 'not observed in this run'}`];
  for (const it of result.items) {
    lines.push(`  [${it.presentInTarget ? 'PRESENT' : 'absent'}] ${it.id} ${it.title} (coverage: ${it.coverage})`);
    lines.push(`    covered by: ${it.coveredBy.join(', ')}`);
    lines.push(`    evidence: fixtures ${it.evidenceFixtures.join(', ')}${it.evidenceDemo ? `; demo ${it.evidenceDemo}` : ''}`);
    for (const e of it.evidence) lines.push(`    found: ${e}`);
    const mc = it.matrixCoverage;
    lines.push(`    matrix: ${mc.count}/${mc.total} combos cover this item${mc.combos.length ? ` (e.g. ${mc.combos.slice(0, 3).join(', ')})` : ''}${mc.note ? ` — ${mc.note}` : ''}`);
    if (it.canaryEvidence === null) lines.push(`    canary: n/a for this item`);
    else if (!it.canaryObserved) lines.push(`    canary: not observed in this run`);
    else if (!it.canaryEvidence.length) lines.push(`    canary: no observation for this item`);
    else for (const e of it.canaryEvidence) lines.push(`    canary: ${e}`);
    if (it.coverageGap) lines.push(`    GAP (honest): ${it.coverageGap}`);
  }
  lines.push(`  PKCE/state: ${result.pkceState.verdict}`);
  for (const e of result.pkceState.evidence) lines.push(`    evidence: ${e}`);
  return lines.join('\n');
}

// v7 evidence builder: the static 432-combo matrix (fast, no browser)
// plus, on request, live canary observations (both flows, CDP).
async function buildChecklistEvidence({ scan, lifecycle = null, runCanary = false } = {}) {
  const matrix = buildFullMatrix();
  let canary = null;
  if (runCanary) {
    const { runCanaryFlow } = require('./runtime/canary');
    const leak = await runCanaryFlow({ flow: 'dirty-leak' });
    const safe = await runCanaryFlow({ flow: 'dirty-safe' });
    canary = { leak, safe };
  }
  return evaluateChecklist({ scan, lifecycle, matrix, canary });
}

// ---- dance-break matrix (lifecycle failure-path enumeration) ----
// Drives the synthetic IdP's /dirty/authorize endpoint through the four
// break primitives and observes, per mutation, whether the credential
// is still in the landing URL and whether gadgets fire. This is the
// universal engine's failure-path coverage, not a Dirty-Dance detector:
// the same matrix shape applies to any OAuth flow (mutate the authorize
// request, observe the landing page).
const MATRIX_MUTATIONS = [
  { mutation: 'invalid-state', response_type: 'code', response_mode: 'query', redirect_uri: '/dirty/leak/error.html', state: 'ATTACKER_STATE', note: 'attacker-supplied state is rejected; the code stays live on the error page' },
  { mutation: 'response-type-switch', response_type: 'code,id_token', response_mode: 'fragment', redirect_uri: '/dirty/leak/error.html', state: 'ATTACKER_STATE', note: 'code+id_token forces the credential into the fragment, where the query-only handler never consumes it' },
  { mutation: 'redirect-uri-case-shift', response_type: 'code', response_mode: 'query', redirect_uri: '/dirty/leak/ERROR.html', state: 'ATTACKER_STATE', note: 'case-shifted redirect_uri still accepted; the route misses it' },
  { mutation: 'redirect-uri-extra-path', response_type: 'code', response_mode: 'query', redirect_uri: '/dirty/leak/error.html/extra', state: 'ATTACKER_STATE', note: 'extra path suffix still accepted; the route misses it' },
];

async function runDanceBreakMatrix({ provider = 'cdp', server = null } = {}) {
  const { startDemoServer, DEMO_DIR } = require('./runtime/demo-oauth/server');
  const { recordSession } = require('./runtime/tracer');
  const { scanDirectory } = require('./scan');
  const ownServer = !server;
  const srv = server || await startDemoServer(0);
  try {
    const staticScan = scanDirectory(DEMO_DIR);
    const results = [];
    for (const m of MATRIX_MUTATIONS) {
      const qs = new URLSearchParams({ response_type: m.response_type, response_mode: m.response_mode, redirect_uri: m.redirect_uri, state: m.state }).toString();
      const session = await recordSession({ url: `${srv.baseUrl}/dirty/authorize?${qs}`, provider, staticScan });
      const navs = (session.timeline || []).filter((e) => e.kind === 'navigation');
      const landing = navs.length ? navs[navs.length - 1].url : null;
      let credentialLocation = 'none';
      if (landing) {
        const hash = landing.split('#')[1] || '';
        if (/code=/.test(hash)) credentialLocation = 'fragment';
        else if (/[?&]code=/.test(landing)) credentialLocation = 'query';
      }
      const sinks = (session.timeline || []).filter((e) => e.kind === 'taint-sink').map((e) => e.sinkKind);
      const runtimeLeaks = detectRuntimeLeaks({ timeline: session.timeline, staticScan });
      results.push({
        mutation: m.mutation, note: m.note,
        landingUrl: landing, credentialLocation,
        gadgetsFired: [...new Set(sinks)],
        runtimeLeaks: runtimeLeaks.map((l) => l.kind),
        covered: credentialLocation !== 'none' && sinks.length > 0 && runtimeLeaks.length > 0,
      });
    }
    return { mutations: MATRIX_MUTATIONS.length, covered: results.filter((r) => r.covered).length, results };
  } finally {
    if (ownServer) srv.server.close();
  }
}

module.exports = { CHECKLIST, CAPABILITIES, MATRIX_MUTATIONS, evaluateChecklist, formatChecklist, pkceStateVerdict, runDanceBreakMatrix, buildChecklistEvidence, canaryEvidenceFor };
