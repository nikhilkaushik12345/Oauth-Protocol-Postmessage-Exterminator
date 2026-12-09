'use strict';
// phase0 — multi-signal login-entry + SSO-button finder.
//
// Pipeline (deterministic analysis is the authority; ranking is
// hypothesis-only; UNKNOWN is a valid result):
//   1. Route discovery  — common login paths, sitemap/robots (routes.js).
//   2. Collection       — DOM + ARIA roles/names, per frame, piercing open
//                          shadow roots (collect.js).
//   3. Scoring          — weighted evidence per candidate (score.js).
//   4. Reveal passes    — click hamburger / "more options" / tabs and
//                          re-collect; hidden controls only count once seen.
//   5. Runtime observation — click top candidates in fresh pages and record
//                          what actually happened (navigation, popup, modal,
//                          password field, IdP request). Observation can
//                          demote a decoy or promote a modal trigger.
//   6. Login surface    — the page where SSO buttons live (navigated-to,
//                          modal, route-probed, or the homepage itself).
//   7. SSO discovery    — same collect/score/reveal/observe loop on the
//                          login surface.
//
// Safety: localhost targets are always allowed; any other host is refused
// unless explicitly allowlisted (same rule as the Detector Part,
// src/allowlist.js). No real logins, no credentials, no tokens. Clicking
// stops at the SSO-start signal (an IdP navigation/popup/request); the
// finder never fills a form and never completes consent. Request URLs are
// recorded with query VALUES redacted (param names kept).

const { chromium } = require('playwright-core');
const { checkTargetAllowed, ScanRefusedError } = require('../../src/allowlist');
const { findChromiumExecutable } = require('../../src/runtime/recorder');
const { collectAllFrames } = require('./collect');
const { scoreLoginCandidate, scoreSsoCandidate, applyObservation, dedupeCandidates } = require('./score');
const { normalize, isLoginPath, IDP_HOSTS } = require('./patterns');
const { probeCommonPaths, discoverFromSitemap } = require('./routes');

const IDP_HOST_SET = new Set(Object.keys(IDP_HOSTS));

// Redact a URL for the evidence record: keep host + path + param NAMES,
// drop query/fragment VALUES (they can carry codes/tokens).
function redactUrl(raw) {
  try {
    const u = new URL(raw);
    const params = [...u.searchParams.keys()].map((k) => `${k}=…`).join('&');
    return `${u.protocol}//${u.host}${u.pathname}${params ? `?${params}` : ''}`;
  } catch { return String(raw || '').slice(0, 200); }
}

function urlLooksLikeIdp(raw) {
  try {
    const u = new URL(raw);
    if (IDP_HOST_SET.has(u.hostname.toLowerCase())) return true;
    if (/\/(oauth|auth|sso|saml)(\/|$)/.test(u.pathname)) return true;
    return false;
  } catch { return false; }
}

async function launchBrowser() {
  return chromium.launch({
    executablePath: findChromiumExecutable(),
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-popup-blocking'],
  });
}

// --- reveal pass: click hamburger / "more options" / expander controls ---
const REVEAL_SCRIPT = `(() => {
  const norm = (s) => String(s || '').replace(/\\s+/g, ' ').trim().toLowerCase();
  const re = /^(more options|show more|other options|more ways to sign in|see all options|all sign-in options|more sign-in options|menu|open menu)$|more options|show more sign|other sign-in options/;
  const els = [...document.querySelectorAll('button, a, [role="button"], summary, [aria-label]')];
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (!r || r.width === 0 || r.height === 0) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const label = norm(el.getAttribute('aria-label') || '') || norm(el.textContent);
    if (re.test(label) || label === '☰' || label === '≡' || norm(el.textContent) === '☰') {
      el.click();
      return { clicked: true, label };
    }
  }
  return { clicked: false };
})()`;

// Click a collected element by signature (tag + normalised name + href).
// Tries the main frame first, then each child frame (iframe SSO buttons
// live in their own document). Returns true when an element was clicked.
const CLICK_BY_SIGNATURE_FN = (s) => {
  const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const wanted = norm(s.name);
  const els = [...document.querySelectorAll('a, button, input[type="submit"], input[type="button"], [role="button"], [role="link"], [onclick], [data-provider], summary')];
  const all = [...els];
  for (const host of document.querySelectorAll('*')) {
    if (host.shadowRoot) all.push(...host.shadowRoot.querySelectorAll('a, button, [role="button"], [role="link"], [onclick], [data-provider]'));
  }
  for (const el of all) {
    if (s.tag && el.tagName !== s.tag) continue;
    const label = norm(el.getAttribute('aria-label') || '') || norm(el.textContent) || norm((el.querySelector('img') || {}).alt || '');
    if (wanted && label !== wanted && !label.includes(wanted) && !wanted.includes(label)) continue;
    if (s.href) {
      const href = el.getAttribute('href') || '';
      try {
        if (new URL(href, location.href).href !== new URL(s.href, location.href).href) continue;
      } catch { /* ignore */ }
    }
    const r = el.getBoundingClientRect();
    if (!r || r.width === 0 || r.height === 0) continue;
    el.click();
    return true;
  }
  return false;
};

async function clickBySignature(page, sig) {
  const arg = { tag: sig.tag, name: sig.name, href: sig.href || null };
  for (const frame of page.frames()) {
    try {
      if (await frame.evaluate(CLICK_BY_SIGNATURE_FN, arg)) return true;
    } catch { /* frame gone / not ready — try the next */ }
  }
  return false;
}

async function revealPass(page, maxClicks = 4) {
  const clicked = [];
  for (let i = 0; i < maxClicks; i++) {
    let r;
    try { r = await page.evaluate(REVEAL_SCRIPT); } catch { break; }
    if (!r || !r.clicked) break;
    clicked.push(r.label);
    await page.waitForTimeout(400);
  }
  return clicked;
}

async function pageHasLoginSurface(page) {
  try {
    return await page.evaluate(() => {
      const pw = [...document.querySelectorAll('input[type="password"]')].some((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      const dialog = !!document.querySelector('[role="dialog"]:not([hidden]), dialog[open]');
      return { passwordField: pw, dialog };
    });
  } catch { return { passwordField: false, dialog: false }; }
}

// Observe one click in a fresh page. `kind` is 'login' or 'sso'.
// opts.trigger: a login-entry candidate to click first (modal surfaces —
// the SSO button only exists after the modal trigger is clicked).
// Returns { outcome, detail, finalUrl, popupUrl, requests, passwordField, dialog }.
async function observeClick(context, startUrl, candidate, kind, opts = {}) {
  const page = await context.newPage();
  const requests = [];
  let popupUrl = null;
  page.on('request', (req) => { try { requests.push(redactUrl(req.url())); } catch { /* ignore */ } });
  try {
    await page.goto(startUrl, { waitUntil: 'domcontentloaded', timeout: 10000 });
    await page.waitForTimeout(900);
    await revealPass(page, 2);
    if (opts.trigger) {
      await clickBySignature(page, opts.trigger);
      await page.waitForTimeout(800);
      await revealPass(page, 2);
    }
    const pagesBefore = new Set(context.pages());
    const sig = { tag: candidate.tag, name: candidate.name, href: candidate.href };
    const clicked = await clickBySignature(page, sig);
    if (!clicked) return { outcome: 'error', detail: 'candidate not found on a fresh load', finalUrl: page.url(), popupUrl, requests, passwordField: false, dialog: false };
    await page.waitForTimeout(900);
    const newPages = context.pages().filter((p) => !pagesBefore.has(p));
    if (newPages.length) { try { popupUrl = newPages[0].url(); await newPages[0].waitForTimeout(400); } catch { /* ignore */ } }
    const finalUrl = page.url();
    const surface = await pageHasLoginSurface(page);
    const idpRequest = requests.find((u) => urlLooksLikeIdp(u));
    const idpPopup = popupUrl && urlLooksLikeIdp(popupUrl);
    const idpNav = urlLooksLikeIdp(finalUrl);
    if (kind === 'sso') {
      if (idpRequest || idpNav || idpPopup) {
        return { outcome: idpPopup ? 'popup-idp' : 'idp-navigation', detail: idpRequest || popupUrl || finalUrl, finalUrl, popupUrl, requests, ...surface };
      }
      if (finalUrl !== startUrl) {
        return { outcome: 'navigated-other', detail: `navigated to ${redactUrl(finalUrl)} with no IdP signal`, finalUrl, popupUrl, requests, ...surface };
      }
      return { outcome: 'no-effect', detail: 'click produced no navigation, popup, or IdP request', finalUrl, popupUrl, requests, ...surface };
    }
    // kind === 'login'
    let finalPath = '';
    try { finalPath = new URL(finalUrl).pathname; } catch { /* ignore */ }
    if (surface.passwordField || surface.dialog || isLoginPath(finalPath)) {
      return { outcome: surface.dialog ? 'modal-login' : 'navigated-login', detail: `landed on ${redactUrl(finalUrl)}${surface.passwordField ? ' with a password field' : ''}${surface.dialog ? ' (dialog open)' : ''}`, finalUrl, popupUrl, requests, ...surface };
    }
    if (idpNav || idpPopup) {
      return { outcome: 'navigated-login', detail: `SSO start observed: ${idpRequest || popupUrl || finalUrl}`, finalUrl, popupUrl, requests, ...surface };
    }
    if (finalUrl !== startUrl || popupUrl) {
      return { outcome: 'navigated-other', detail: `landed on ${redactUrl(finalUrl)} with no login surface`, finalUrl, popupUrl, requests, ...surface };
    }
    return { outcome: 'no-effect', detail: 'click produced no navigation, popup, modal, or password field', finalUrl, popupUrl, requests, ...surface };
  } catch (e) {
    return { outcome: 'error', detail: String(e && e.message || e).slice(0, 300), finalUrl: page.url(), popupUrl, requests, passwordField: false, dialog: false };
  } finally {
    try { await page.close(); } catch { /* ignore */ }
  }
}

function scoreCollected(collected, kind) {
  const scored = collected.elements.map((el) => {
    const s = kind === 'login' ? scoreLoginCandidate(el) : scoreSsoCandidate(el);
    return { ...s, tag: el.tag, role: el.role, text: el.text, frameUrl: el.frameUrl, shadowHost: el.shadowHost, visible: el.visible };
  });
  return dedupeCandidates(scored);
}

function pageVerdict(candidates) {
  if (candidates.some((c) => c.verdict === 'FOUND')) return 'FOUND';
  if (candidates.some((c) => c.verdict === 'AMBIGUOUS')) return 'AMBIGUOUS';
  return 'UNKNOWN';
}

// Discover login entries + SSO buttons for one target.
// target: a URL string, or a path to a local directory (served on loopback).
// opts: { allowlist, allowlistFile, browser (shared instance), timeoutMs }
async function discoverTarget(target, opts = {}) {
  const { createFixtureServer } = require('./server');
  const fs = require('node:fs');
  let server = null;
  let baseUrl;
  let targetLabel = String(target);
  if (fs.existsSync(String(target)) && fs.statSync(String(target)).isDirectory()) {
    server = await createFixtureServer(String(target));
    baseUrl = server.baseUrl;
    targetLabel = `${target} (served at ${baseUrl})`;
  } else {
    baseUrl = String(target);
    if (!/^https?:\/\//i.test(baseUrl)) baseUrl = `https://${baseUrl}`;
  }
  // Allowlist gate: localhost always allowed; anything else needs an
  // explicit allowlist entry. Refusal is an error, never a silent skip.
  const allowlist = [...(opts.allowlist || [])];
  if (opts.allowlistFile) {
    try {
      const lines = fs.readFileSync(opts.allowlistFile, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
      allowlist.push(...lines);
    } catch (e) { throw new Error(`cannot read allowlist file: ${e.message}`); }
  }
  const gate = checkTargetAllowed(baseUrl, { allowlist });
  if (!gate.allowed) {
    if (server) await server.close();
    throw new ScanRefusedError(gate.reason, baseUrl);
  }

  const ownBrowser = !opts.browser;
  const browser = opts.browser || await launchBrowser();
  const report = {
    target: targetLabel, baseUrl, gate: gate.reason,
    loginEntries: [], loginVerdict: 'UNKNOWN', loginSurface: null,
    ssoButtons: [], ssoVerdict: 'UNKNOWN',
    routeCandidates: [], observations: [], unknownReasons: [],
    timingsMs: {},
  };
  const started = Date.now();
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    report.timingsMs.startedAt = started;
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 10000 });
    await page.waitForTimeout(1200); // let JS-injected controls appear
    const homeUrl = page.url();

    // --- login entries: static pass + reveal pass ---
    let collected = await collectAllFrames(page);
    let loginScored = scoreCollected(collected, 'login');
    const revealedHome = await revealPass(page, 4);
    if (revealedHome.length) {
      await page.waitForTimeout(400);
      const recollected = await collectAllFrames(page);
      loginScored = dedupeCandidates([...loginScored, ...scoreCollected(recollected, 'login')]);
      collected = recollected;
    }
    report.homepage = {
      url: homeUrl, title: collected.title, passwordFields: collected.passwordFields,
      shadowHosts: collected.shadowHosts, iframes: collected.iframes.length,
      revealedBy: revealedHome, frameErrors: collected.frameErrors,
    };

    // --- login entries: runtime observation (top 3 plausible candidates) ---
    const loginToObserve = loginScored.filter((c) => c.confidence >= 0.40).slice(0, 3);
    for (const cand of loginToObserve) {
      const obs = await observeClick(context, homeUrl, cand, 'login');
      const updated = applyObservation(cand, obs.outcome, obs.detail);
      report.observations.push({ kind: 'login', name: cand.name, href: cand.href, outcome: obs.outcome, detail: obs.detail, finalUrl: obs.finalUrl, dialog: !!obs.dialog, passwordField: !!obs.passwordField });
      loginScored = loginScored.map((c) => (c === cand ? updated : c));
    }
    loginScored = dedupeCandidates(loginScored);
    report.loginEntries = loginScored.filter((c) => c.verdict !== 'REJECTED');
    report.loginVerdict = pageVerdict(report.loginEntries);
    if (report.loginVerdict === 'UNKNOWN') report.unknownReasons.push('no login entry reached AMBIGUOUS on the homepage (static + observed)');

    // --- login surface: where do the SSO buttons live? ---
    let surfaceUrl = null;
    let surfaceVia = null;
    const navObs = report.observations.find((o) => o.kind === 'login' && (o.outcome === 'navigated-login'));
    const modalObs = report.observations.find((o) => o.kind === 'login' && o.outcome === 'modal-login');
    const topLogin = report.loginEntries[0];
    if (navObs) { surfaceUrl = navObs.finalUrl; surfaceVia = 'clicked-login-entry-navigated'; }
    else if (modalObs) { surfaceUrl = homeUrl; surfaceVia = 'clicked-login-entry-modal'; }
    if (!surfaceUrl && topLogin && topLogin.href) {
      try {
        const u = new URL(topLogin.href, homeUrl);
        if (u.origin === new URL(homeUrl).origin && isLoginPath(u.pathname)) { surfaceUrl = u.href; surfaceVia = 'login-entry-href'; }
      } catch { /* ignore */ }
    }
    if (!surfaceUrl) {
      // Route discovery: probe common paths + sitemap.
      const [paths, sitemap] = await Promise.all([
        probeCommonPaths(baseUrl).catch(() => []),
        discoverFromSitemap(baseUrl).catch(() => []),
      ]);
      report.routeCandidates = [...paths, ...sitemap];
      const withSurface = report.routeCandidates.find((r) => r.hasPasswordField || r.hasSsoText);
      if (withSurface) { surfaceUrl = withSurface.url; surfaceVia = `route-${withSurface.strategy}`; }
    }
    if (!surfaceUrl && (collected.passwordFields > 0 || scoreCollected(collected, 'sso').some((c) => c.verdict !== 'REJECTED'))) {
      surfaceUrl = homeUrl; surfaceVia = 'homepage-is-login-surface';
    }
    report.loginSurface = surfaceUrl ? { url: surfaceUrl, via: surfaceVia } : null;
    if (!surfaceUrl) report.unknownReasons.push('no login surface found (no navigation, modal, href, or route probe produced one)');

    // --- SSO buttons on the login surface ---
    if (surfaceUrl) {
      if (surfaceUrl !== homeUrl || modalObs) {
        if (modalObs && surfaceUrl === homeUrl) {
          // Re-open the modal on the main page, then collect.
          const trigger = report.loginEntries.find((c) => report.observations.some((o) => o.kind === 'login' && o.name === c.name && o.outcome === 'modal-login'));
          if (trigger) { await clickBySignature(page, trigger); await page.waitForTimeout(800); }
        } else {
          await page.goto(surfaceUrl, { waitUntil: 'domcontentloaded', timeout: 10000 });
          await page.waitForTimeout(1200);
        }
      }
      const surfaceCollected = await collectAllFrames(page);
      let ssoScored = scoreCollected(surfaceCollected, 'sso');
      const revealedSurface = await revealPass(page, 4);
      if (revealedSurface.length) {
        await page.waitForTimeout(400);
        const recollected = await collectAllFrames(page);
        ssoScored = dedupeCandidates([...ssoScored, ...scoreCollected(recollected, 'sso')]);
      }
      report.loginSurface.revealedBy = revealedSurface;
      report.loginSurface.passwordFields = surfaceCollected.passwordFields;
      report.loginSurface.shadowHosts = surfaceCollected.shadowHosts;

      const ssoToObserve = ssoScored.filter((c) => c.confidence >= 0.40).slice(0, 4);
      const surfaceStartUrl = page.url();
      // Modal surfaces need their trigger re-clicked on every fresh page.
      const modalTrigger = modalObs
        ? report.loginEntries.find((c) => report.observations.some((o) => o.kind === 'login' && o.name === c.name && o.outcome === 'modal-login'))
        : null;
      for (const cand of ssoToObserve) {
        const obs = await observeClick(context, surfaceStartUrl, cand, 'sso', modalTrigger ? { trigger: modalTrigger } : {});
        const updated = applyObservation(cand, obs.outcome, obs.detail);
        report.observations.push({ kind: 'sso', name: cand.name, href: cand.href, provider: cand.provider, outcome: obs.outcome, detail: obs.detail, finalUrl: obs.finalUrl });
        ssoScored = ssoScored.map((c) => (c === cand ? updated : c));
      }
      ssoScored = dedupeCandidates(ssoScored);
      report.ssoButtons = ssoScored.filter((c) => c.verdict !== 'REJECTED');
      report.ssoVerdict = pageVerdict(report.ssoButtons);
      if (report.ssoVerdict === 'UNKNOWN') report.unknownReasons.push('no SSO button reached AMBIGUOUS on the login surface (static + observed)');
    }

    report.timingsMs.totalMs = Date.now() - started;
    await context.close();
    return report;
  } finally {
    if (ownBrowser) { try { await browser.close(); } catch { /* ignore */ } }
    if (server) await server.close();
  }
}

module.exports = { discoverTarget, launchBrowser, redactUrl, urlLooksLikeIdp, revealPass, observeClick, collectAllFrames };
