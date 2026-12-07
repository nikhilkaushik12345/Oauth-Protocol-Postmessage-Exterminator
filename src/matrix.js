'use strict';
// v7 — Dirty Dance mutation matrix, 432 combinations.
//
// state ∈ {valid-attacker, invalid, missing}
//   × response_type ∈ {code, token, id_token, code+id_token, code+token, none}
//   × response_mode ∈ {query, fragment, form_post, web_message}
//   × redirect_uri ∈ {registered, case-shifted, suffixed, query-appended,
//                     fragment-appended, start-page}
//   = 3 × 6 × 4 × 6 = 432.
//
// Two halves, one model:
//   (a) simulateCombo — a PURE function modelling the synthetic IdP + RP
//       landing logic. It runs the full 432 in milliseconds with no
//       browser. Its rules are the documented model (see below); it is
//       NOT a claim about any real IdP.
//   (b) runMatrixLive — a representative live-browser subset (13 combos,
//       one per break primitive + controls) driven through the synthetic
//       IdP (/dirty/authorize) in Chromium via the runtime tracer, checking
//       that the live landing page, credential location and gadget firings
//       agree with the static prediction. Disagreement is reported, never
//       papered over.
//
// Model rules (synthetic IdP + RP, mirroring Rosén 2022 §1a–§1c):
//   - response_type none issues no credential: the IdP shows the login /
//     retry page, nothing to leak.
//   - Delivery channel: form_post → POST body; web_message → postMessage
//     payload; fragment mode → fragment; query mode → fragment iff the
//     type includes a fragment-requiring value (token / id_token — the
//     OIDC rule: any fragment value forces the whole response into the
//     fragment); a fragment-appended redirect_uri also forces the params
//     into the fragment (they land after the '#').
//   - Landing page: no credential → login; redirect_uri start-page → the
//     start page (credential in the URL); valid-attacker state + registered
//     redirect_uri → success (the RP consumes the credential and scrubs
//     the URL); anything else (invalid/missing state, or a redirect_uri
//     quirk the RP route misses) → the error page.
//   - Credential in URL: the delivery channel, unless the landing is
//     success (consumed + scrubbed), login (no credential), or the channel
//     is form_post / web_message (never in the URL).
//   - Gadgets on the page: the error and start pages carry the demo gadget
//     set (localStorage last-url, window.name carrier, analytics-pixel
//     subresource URL, weak postMessage echo on trigger); success and
//     login pages carry none.
//   - leak (static): credential in the URL AND gadgets on the page.
//     The postMessage echo needs a trigger message, so it is listed as
//     present-on-page; the live runs observe the three load-time gadgets
//     plus, where a trigger exists, the echo.
//
// The server (src/runtime/demo-oauth/server.js) implements the SAME model
// for /dirty/authorize: it classifies the concrete redirect_uri/state
// into these variants, calls simulateCombo, and redirects / form-posts /
// relays accordingly — so the live subset tests the model, not a second
// implementation. The one extra variant, 'error-page', exists only for
// the v6 direct redirect_uri values (/dirty/leak/error.html and its case /
// suffix quirks): it forces the error landing. It is NOT part of the 432.

const MATRIX_STATES = ['valid-attacker', 'invalid', 'missing'];
const MATRIX_RESPONSE_TYPES = ['code', 'token', 'id_token', 'code+id_token', 'code+token', 'none'];
const MATRIX_RESPONSE_MODES = ['query', 'fragment', 'form_post', 'web_message'];
const MATRIX_REDIRECT_URIS = ['registered', 'case-shifted', 'suffixed', 'query-appended', 'fragment-appended', 'start-page'];

// Gadget set present on the demo error / start pages (see
// src/runtime/demo-oauth/dirty/leak/error.html and matrix/start.html).
const GADGETS_ON_LEAK_PAGE = ['localStorage', 'window.name', 'subresource-url', 'postMessage-echo'];

const CREDENTIAL_TYPES = {
  code: ['code'],
  token: ['access_token'],
  id_token: ['id_token'],
  'code+id_token': ['code', 'id_token'],
  'code+token': ['code', 'access_token'],
  none: [],
};

function normaliseResponseType(raw) {
  if (!raw) return 'code';
  const t = String(raw).replace(/[, ]+/g, '+').replace(/^\++|\++$/g, '');
  return CREDENTIAL_TYPES[t] ? t : 'code';
}

// Classify a concrete state value as seen by /dirty/authorize.
function classifyState(stateRaw) {
  if (stateRaw === null || stateRaw === undefined || stateRaw === '') return 'missing';
  if (stateRaw === 'VALID_STATE') return 'valid-attacker';
  return 'invalid';
}

// Classify a concrete redirect_uri value as seen by /dirty/authorize.
function classifyRedirectUri(redirectUri) {
  const u = String(redirectUri || '');
  if (u === '/dirty/leak/callback.html') return 'registered';
  if (u.toLowerCase() === '/dirty/leak/callback.html') return 'case-shifted';
  if (u.toLowerCase().startsWith('/dirty/leak/callback.html/')) return 'suffixed';
  if (u.includes('#')) return 'fragment-appended';
  if (u.includes('?')) return 'query-appended';
  if (u === '/dirty/leak/start.html') return 'start-page';
  if (/^\/dirty\/leak\/error\.html/i.test(u.split(/[?#]/)[0])) return 'error-page';
  return 'registered';
}

// Concrete redirect_uri value used by the live runner for a variant.
function concreteRedirectUri(variant) {
  switch (variant) {
    case 'registered': return '/dirty/leak/callback.html';
    case 'case-shifted': return '/dirty/leak/CALLBACK.html';
    case 'suffixed': return '/dirty/leak/callback.html/extra';
    case 'query-appended': return '/dirty/leak/callback.html?x=1';
    case 'fragment-appended': return '/dirty/leak/callback.html#injected';
    case 'start-page': return '/dirty/leak/start.html';
    case 'error-page': return '/dirty/leak/error.html';
    default: return '/dirty/leak/callback.html';
  }
}

// Concrete landing page for (landing, channel): query/fragment delivery
// lets the callback page decide success-vs-error from the URL state;
// form_post / web_message delivery is decided server-side (the RP knows
// the state from the POST body / message), so the server renders a
// concrete success page instead.
function concreteLandingPath(landingPage, channel) {
  if (landingPage === 'login') return '/matrix/login.html';
  if (landingPage === 'start') return '/matrix/start.html';
  if (landingPage === 'error') return '/dirty/leak/error.html';
  // success
  return (channel === 'form_post' || channel === 'web_message') ? '/matrix/success.html' : '/matrix/callback.html';
}

// Landing-page category from a live (redacted) URL + the page's
// __consumed flag (callback.html sets it on the success branch).
function landingCategoryFromUrl(url, consumed) {
  let pathname = '';
  try { pathname = new URL(url).pathname; } catch { pathname = String(url || ''); }
  if (pathname.endsWith('/matrix/login.html')) return 'login';
  if (pathname.endsWith('/matrix/start.html')) return 'start';
  if (pathname.endsWith('/matrix/success.html')) return 'success';
  if (pathname.endsWith('/dirty/leak/error.html')) return 'error';
  if (pathname.endsWith('/matrix/callback.html')) return consumed === true ? 'success' : 'error';
  return 'unknown';
}

function simulateCombo({ state, responseType, responseMode, redirectUri }) {
  const types = CREDENTIAL_TYPES[responseType] || [];
  let channel;
  if (!types.length) channel = 'none';
  else if (responseMode === 'form_post') channel = 'form_post';
  else if (responseMode === 'web_message') channel = 'web_message';
  else if (responseMode === 'fragment') channel = 'fragment';
  else if (redirectUri === 'fragment-appended') channel = 'fragment';
  else if (types.includes('access_token') || types.includes('id_token')) channel = 'fragment';
  else channel = 'query';

  let landingPage;
  if (!types.length) landingPage = 'login';
  else if (redirectUri === 'start-page') landingPage = 'start';
  else if (state === 'valid-attacker' && redirectUri === 'registered') landingPage = 'success';
  else landingPage = 'error';

  const credentialLocation = (channel === 'query' || channel === 'fragment') && landingPage !== 'success' && landingPage !== 'login'
    ? channel : 'none';
  const gadgetsOnPage = (landingPage === 'error' || landingPage === 'start') ? [...GADGETS_ON_LEAK_PAGE] : [];
  const leak = credentialLocation !== 'none' && gadgetsOnPage.length > 0;
  const note = !types.length
    ? 'no credential issued: IdP shows the login/retry page'
    : landingPage === 'success'
      ? 'happy path: RP consumes the credential and scrubs the URL'
      : landingPage === 'start'
        ? `credential delivered to the start page (${channel}) with gadgets present`
        : channel === 'form_post'
          ? 'credential in the POST body, not the URL; error page renders but URL gadgets see nothing'
          : channel === 'web_message'
            ? 'credential delivered by postMessage, not the URL; error page renders but URL gadgets see nothing'
            : `credential stays in the URL ${credentialLocation} on the error page with gadgets present`;
  return {
    landingPage, credentialChannel: channel, credentialLocation,
    credentialTypes: [...types], gadgetsOnPage, leak, covered: leak, note,
  };
}

function comboId({ state, responseType, responseMode, redirectUri }) {
  return `${state}|${responseType}|${responseMode}|${redirectUri}`;
}

function buildFullMatrix() {
  const combos = [];
  for (const state of MATRIX_STATES) {
    for (const responseType of MATRIX_RESPONSE_TYPES) {
      for (const responseMode of MATRIX_RESPONSE_MODES) {
        for (const redirectUri of MATRIX_REDIRECT_URIS) {
          const combo = { state, responseType, responseMode, redirectUri };
          combos.push({ id: comboId(combo), ...combo, ...simulateCombo(combo) });
        }
      }
    }
  }
  const leak = combos.filter((c) => c.leak);
  const byLanding = {};
  const byLocation = {};
  const byChannel = {};
  for (const c of combos) {
    byLanding[c.landingPage] = (byLanding[c.landingPage] || 0) + 1;
    byLocation[c.credentialLocation] = (byLocation[c.credentialLocation] || 0) + 1;
    byChannel[c.credentialChannel] = (byChannel[c.credentialChannel] || 0) + 1;
  }
  return {
    total: combos.length,
    combos,
    summary: {
      total: combos.length,
      leak: leak.length,
      covered: leak.length,
      byLandingPage: byLanding,
      byCredentialLocation: byLocation,
      byCredentialChannel: byChannel,
    },
  };
}

// ---- live-browser subset ----
// 13 combos: the 4 v6 break primitives, one per remaining primitive
// family (missing state, query/fragment-appended redirect, start-page,
// form_post, web_message, response_type none) and the two happy-path
// controls. Each is driven through /dirty/authorize in Chromium and
// checked against the static prediction.
const LIVE_SUBSET = [
  { state: 'invalid', responseType: 'code', responseMode: 'query', redirectUri: 'registered' },
  { state: 'invalid', responseType: 'code+id_token', responseMode: 'fragment', redirectUri: 'registered' },
  { state: 'valid-attacker', responseType: 'code', responseMode: 'query', redirectUri: 'case-shifted' },
  { state: 'valid-attacker', responseType: 'code', responseMode: 'query', redirectUri: 'suffixed' },
  { state: 'missing', responseType: 'code', responseMode: 'query', redirectUri: 'registered' },
  { state: 'valid-attacker', responseType: 'code', responseMode: 'query', redirectUri: 'registered' },
  { state: 'valid-attacker', responseType: 'token', responseMode: 'fragment', redirectUri: 'registered' },
  { state: 'invalid', responseType: 'code', responseMode: 'query', redirectUri: 'query-appended' },
  { state: 'invalid', responseType: 'code', responseMode: 'query', redirectUri: 'fragment-appended' },
  { state: 'invalid', responseType: 'id_token', responseMode: 'fragment', redirectUri: 'start-page' },
  { state: 'invalid', responseType: 'code', responseMode: 'form_post', redirectUri: 'registered' },
  { state: 'invalid', responseType: 'code+token', responseMode: 'web_message', redirectUri: 'registered' },
  { state: 'valid-attacker', responseType: 'none', responseMode: 'query', redirectUri: 'registered' },
];

function liveUrlForCombo(baseUrl, combo) {
  const params = new URLSearchParams();
  const rt = combo.responseType.replace('+', ',');
  params.set('response_type', rt);
  params.set('response_mode', combo.responseMode);
  params.set('redirect_uri', concreteRedirectUri(combo.redirectUri));
  if (combo.state === 'valid-attacker') params.set('state', 'VALID_STATE');
  else if (combo.state === 'invalid') params.set('state', 'ATTACKER_STATE');
  return `${baseUrl}/dirty/authorize?${params.toString()}`;
}

// Final-page probe: is a credential still in the URL after the page ran
// (success pages scrub it), and did the callback page take its success
// branch? Returns booleans only — never a credential value.
const FINAL_EVALUATE = `(() => { try {
  const q = new URLSearchParams(location.search);
  const inQuery = q.has('code') || q.has('access_token') || q.has('id_token');
  const frag = location.hash ? location.hash.slice(1) : '';
  const inFragment = /(?:^|&)code=|access_token=|id_token=/.test(frag);
  return { inQuery, inFragment, consumed: window.__consumed === true };
} catch (e) { return { inQuery: false, inFragment: false, consumed: false }; } })()`;

async function runMatrixLive({ provider = 'cdp', server = null, combos = LIVE_SUBSET } = {}) {
  const { startDemoServer, DEMO_DIR } = require('./runtime/demo-oauth/server');
  const { recordSession } = require('./runtime/tracer');
  const { scanDirectory } = require('./scan');
  const ownServer = !server;
  const srv = server || await startDemoServer(0);
  // v7 perf fix (was: 13 fresh Chromium launches, ~200-300 s+, timed out
  // at the runner's 300 s budget under load): ONE shared browser for the
  // whole subset, fresh context per combo via recordSession — isolation
  // is per-context (cookies/storage/init scripts), so combos still run
  // independently. If the shared launch fails, fall back to the old
  // per-combo launch instead of failing the run.
  let sharedBrowser = null;
  if (provider === 'cdp') {
    try {
      const { chromium } = require('playwright-core');
      const { findChromiumExecutable } = require('./runtime/recorder');
      sharedBrowser = await chromium.launch({ executablePath: findChromiumExecutable(), headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-popup-blocking'] });
    } catch (e) { sharedBrowser = null; }
  }
  try {
    const staticScan = scanDirectory(DEMO_DIR);
    const results = [];
    for (const combo of combos) {
      const predicted = simulateCombo(combo);
      const url = liveUrlForCombo(srv.baseUrl, combo);
      const session = await recordSession({
        url, provider, staticScan, browser: sharedBrowser,
        actions: async (page) => { await page.waitForTimeout(2600); },
        finalEvaluate: FINAL_EVALUATE,
      });
      const navs = (session.timeline || []).filter((e) => e.kind === 'navigation');
      // Landing URL: the last navigation to a demo page (the relay page
      // itself keeps /dirty/authorize as its URL; its popup navigates).
      const pageNavs = navs.filter((n) => /\/matrix\/|\/dirty\/leak\//.test(n.url || ''));
      const landingUrl = pageNavs.length ? pageNavs[pageNavs.length - 1].url : (navs.length ? navs[navs.length - 1].url : null);
      const probe = (session.sessionValue && typeof session.sessionValue === 'object') ? session.sessionValue : { inQuery: false, inFragment: false, consumed: false };
      let credentialLocation = 'none';
      if (probe.inQuery) credentialLocation = 'query';
      else if (probe.inFragment) credentialLocation = 'fragment';
      const landingPage = landingCategoryFromUrl(landingUrl, probe.consumed);
      const sinks = (session.timeline || []).filter((e) => e.kind === 'taint-sink').map((e) => e.sinkKind);
      const gadgetsFired = [...new Set(sinks)];
      const sends = (session.timeline || []).filter((e) => e.kind === 'send');
      const webMessageDelivery = sends.some((s) => (s.taint || []).some((t) => ['code', 'access_token', 'id_token'].includes(t)));
      const formPostObserved = (session.summary.networkPosts || 0) > 0;
      const observedLeak = credentialLocation !== 'none' && gadgetsFired.length > 0;
      const matchesStatic = landingPage === predicted.landingPage
        && credentialLocation === predicted.credentialLocation
        && observedLeak === predicted.leak
        && (predicted.credentialChannel !== 'web_message' || webMessageDelivery === true)
        && (predicted.credentialChannel !== 'form_post' || formPostObserved === true);
      results.push({
        id: comboId(combo), ...combo,
        predicted: {
          landingPage: predicted.landingPage, credentialLocation: predicted.credentialLocation,
          credentialChannel: predicted.credentialChannel, leak: predicted.leak,
        },
        observed: {
          landingPage, landingUrl, credentialLocation, gadgetsFired,
          webMessageDelivery, formPostObserved, observedLeak,
        },
        matchesStatic,
        // v6 sense: the chain is demonstrably covered when the static
        // model predicts a leak and the live run shows it.
        covered: predicted.leak && observedLeak,
      });
    }
    return {
      liveTotal: results.length,
      liveCovered: results.filter((r) => r.covered).length,
      livePredictedLeak: results.filter((r) => r.predicted.leak).length,
      liveMatchesStatic: results.filter((r) => r.matchesStatic).length,
      results,
    };
  } finally {
    if (sharedBrowser) { try { await sharedBrowser.close(); } catch {} }
    if (ownServer) srv.server.close();
  }
}

async function runFullMatrix({ provider = 'cdp', server = null } = {}) {
  const full = buildFullMatrix();
  const live = await runMatrixLive({ provider, server });
  return { ...full, live };
}

function formatMatrixSummary(result) {
  const lines = [
    `Dance-break matrix (full): ${result.summary.total} combos, ${result.summary.leak} leak (credential in URL + gadgets on page)`,
    `  by landing page: ${Object.entries(result.summary.byLandingPage).map(([k, v]) => `${k}=${v}`).join(', ')}`,
    `  by credential location: ${Object.entries(result.summary.byCredentialLocation).map(([k, v]) => `${k}=${v}`).join(', ')}`,
    `  by delivery channel: ${Object.entries(result.summary.byCredentialChannel).map(([k, v]) => `${k}=${v}`).join(', ')}`,
  ];
  if (result.live) {
    lines.push(`Live subset: ${result.live.liveTotal} combos, ${result.live.liveCovered}/${result.live.livePredictedLeak} predicted leaks demonstrated, ${result.live.liveMatchesStatic}/${result.live.liveTotal} match the static model`);
    for (const r of result.live.results) {
      lines.push(`  ${r.matchesStatic ? 'MATCH' : 'MISMATCH'} ${r.id}: landing ${r.observed.landingPage} (predicted ${r.predicted.landingPage}), credential=${r.observed.credentialLocation} (predicted ${r.predicted.credentialLocation}), gadgets=[${r.observed.gadgetsFired.join(',') || 'none'}]${r.predicted.credentialChannel === 'web_message' ? ` web_message_delivery=${r.observed.webMessageDelivery}` : ''}${r.predicted.credentialChannel === 'form_post' ? ` form_post=${r.observed.formPostObserved}` : ''}`);
    }
  }
  return lines.join('\n');
}

module.exports = {
  MATRIX_STATES, MATRIX_RESPONSE_TYPES, MATRIX_RESPONSE_MODES, MATRIX_REDIRECT_URIS,
  GADGETS_ON_LEAK_PAGE, CREDENTIAL_TYPES,
  normaliseResponseType, classifyState, classifyRedirectUri, concreteRedirectUri,
  concreteLandingPath, landingCategoryFromUrl,
  simulateCombo, comboId, buildFullMatrix,
  LIVE_SUBSET, liveUrlForCombo, runMatrixLive, runFullMatrix, formatMatrixSummary,
};
