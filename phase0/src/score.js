'use strict';
// phase0 — deterministic confidence scoring for login-entry and SSO-button
// candidates.
//
// A candidate is a plain element descriptor (produced by collect.js in the
// browser, or built by hand in tests):
//   { tag, role, name, nameSource, text, href, id, className, dataProvider,
//     visible, inNav, inHeader, inFooter, inDialog, interactive, hasPasswordField,
//     frameUrl, shadowHost, imgAlt, svgTitle, onclick }
// Scoring is pure and deterministic: the same descriptor always scores the
// same. Every point is attached as evidence { signal, points, detail } so a
// finding can be audited. Ranking is hypothesis-only: the deterministic
// score is the authority; nothing here decides beyond its evidence.
//
// Verdicts (per candidate):
//   FOUND     confidence >= 0.60 — report it.
//   AMBIGUOUS 0.40 <= confidence < 0.60 — report as ambiguous, never as found.
//   REJECTED  confidence < 0.40 — not reported (kept in the raw list only).
//   UNKNOWN is a page-level verdict: no candidate reached AMBIGUOUS and
//   nothing was observed.

const {
  normalize, matchLoginPhrase, matchSignupPhrase, detectProvider,
  providerFromHref, providerFromFingerprint, isLoginPath,
} = require('./patterns');

const FOUND_THRESHOLD = 0.60;
const AMBIGUOUS_THRESHOLD = 0.40;

const INTERACTIVE_TAGS = new Set(['A', 'BUTTON', 'INPUT', 'SUMMARY']);
const INTERACTIVE_ROLES = new Set(['button', 'link', 'menuitem', 'tab']);

function isInteractive(el) {
  if (el.interactive === true) return true;
  if (el.interactive === false) return false;
  if (INTERACTIVE_TAGS.has((el.tag || '').toUpperCase())) return true;
  if (INTERACTIVE_ROLES.has((el.role || '').toLowerCase())) return true;
  if (el.href) return true;
  if (el.onclick) return true;
  return false;
}

function clamp01(v) { return Math.max(0, Math.min(1, v)); }

function verdictFor(confidence) {
  if (confidence >= FOUND_THRESHOLD) return 'FOUND';
  if (confidence >= AMBIGUOUS_THRESHOLD) return 'AMBIGUOUS';
  return 'REJECTED';
}

// ---- login-entry scoring ----
function scoreLoginCandidate(el) {
  const evidence = [];
  let score = 0;
  const name = normalize(el.name || el.text || '');
  const href = el.href || '';
  let pathname = '';
  try { pathname = href ? new URL(href, 'https://placeholder.invalid').pathname : ''; } catch { pathname = ''; }

  const loginMatch = matchLoginPhrase(name);
  if (loginMatch && loginMatch.kind === 'exact') {
    score += 0.45; evidence.push({ signal: 'login-phrase-exact', points: 0.45, detail: `${loginMatch.phrase} (${loginMatch.locale})` });
  } else if (loginMatch) {
    score += 0.32; evidence.push({ signal: 'login-phrase-partial', points: 0.32, detail: `${loginMatch.phrase} (${loginMatch.locale})` });
  }

  const signupMatch = matchSignupPhrase(name);
  if (signupMatch && !loginMatch) {
    score -= 0.35; evidence.push({ signal: 'signup-only', points: -0.35, detail: `${signupMatch.phrase} (${signupMatch.locale}) — registration, not login` });
  }

  if (pathname && isLoginPath(pathname)) {
    score += 0.30; evidence.push({ signal: 'href-login-path', points: 0.30, detail: pathname });
  }

  if (isInteractive(el)) {
    score += 0.08; evidence.push({ signal: 'interactive', points: 0.08, detail: `${el.tag || '?'}${el.role ? ` role=${el.role}` : ''}` });
  } else {
    evidence.push({ signal: 'not-interactive', points: 0, detail: 'no button/link role, href, or click handler' });
  }

  if (el.inNav || el.inHeader) {
    score += 0.08; evidence.push({ signal: 'in-nav-header', points: 0.08, detail: el.inNav ? 'nav' : 'header' });
  }
  if (el.inFooter) {
    score -= 0.05; evidence.push({ signal: 'in-footer', points: -0.05, detail: 'footer links are weaker login evidence' });
  }
  if (el.visible === false) {
    score -= 0.50; evidence.push({ signal: 'hidden', points: -0.50, detail: 'not visible — needs a reveal pass before it can count' });
  }
  if (el.nameSource === 'aria-label') {
    score += 0.05; evidence.push({ signal: 'aria-label', points: 0.05, detail: 'explicit accessible name' });
  }
  if (el.shadowHost) {
    evidence.push({ signal: 'shadow-dom', points: 0, detail: 'found inside an open shadow root' });
  }
  if (el.frameUrl) {
    evidence.push({ signal: 'iframe', points: 0, detail: `found in frame ${el.frameUrl}` });
  }

  const confidence = clamp01(score);
  return { kind: 'login-entry', confidence, verdict: verdictFor(confidence), evidence, name: el.name || el.text || '', href: el.href || null };
}

// ---- SSO-button scoring ----
function scoreSsoCandidate(el) {
  const evidence = [];
  let score = 0;
  const name = normalize(el.name || el.text || '');
  const href = el.href || '';

  const detected = detectProvider(name);
  let provider = detected ? detected.provider : null;
  if (detected && detected.validity === 'HIGH') {
    score += 0.50; evidence.push({ signal: 'provider-phrase-high', points: 0.50, detail: `${detected.phrase} (${detected.locale || 'any'}) -> ${detected.provider}` });
  } else if (detected) {
    // 0.32: on an interactive control (+0.08) this reaches exactly 0.40 —
    // AMBIGUOUS, so the button gets a click observation instead of being
    // silently dropped. As bare text (non-interactive) it stays capped.
    score += 0.32; evidence.push({ signal: 'provider-name-low', points: 0.32, detail: `bare provider word "${detected.phrase}" -> ${detected.provider}` });
  }

  // data-provider attribute names the provider outright.
  if (el.dataProvider) {
    const dp = normalize(el.dataProvider);
    if (Object.prototype.hasOwnProperty.call(require('./patterns').PROVIDERS, dp)) {
      if (!provider) provider = dp;
      score += 0.25; evidence.push({ signal: 'data-provider', points: 0.25, detail: dp });
    }
  }

  const hrefHit = providerFromHref(href);
  if (hrefHit && hrefHit.provider) {
    if (!provider) provider = hrefHit.provider;
    score += 0.40; evidence.push({ signal: 'href-idp-authorize', points: 0.40, detail: hrefHit.reason });
  } else if (hrefHit) {
    score += 0.25; evidence.push({ signal: 'href-auth-path', points: 0.25, detail: hrefHit.reason });
  }

  const fp = providerFromFingerprint(`${el.className || ''} ${el.id || ''} ${el.dataProvider || ''}`);
  if (fp) {
    if (!provider) provider = fp.provider;
    score += 0.30; evidence.push({ signal: 'sdk-fingerprint', points: 0.30, detail: fp.reason });
  }

  if (isInteractive(el)) {
    score += 0.08; evidence.push({ signal: 'interactive', points: 0.08, detail: `${el.tag || '?'}${el.role ? ` role=${el.role}` : ''}` });
  }

  if (el.nameSource === 'aria-label') {
    score += 0.05; evidence.push({ signal: 'aria-label', points: 0.05, detail: 'explicit accessible name (icon-only button)' });
  }
  if (el.nameSource === 'img-alt' || el.nameSource === 'svg-title') {
    score += 0.10; evidence.push({ signal: 'icon-label', points: 0.10, detail: `provider named by ${el.nameSource}` });
  }
  if (el.visible === false) {
    score -= 0.50; evidence.push({ signal: 'hidden', points: -0.50, detail: 'not visible — needs a reveal pass before it can count' });
  }
  if (el.inFooter) {
    score -= 0.05; evidence.push({ signal: 'in-footer', points: -0.05, detail: 'footer mention is weaker SSO evidence' });
  }
  if (el.shadowHost) {
    evidence.push({ signal: 'shadow-dom', points: 0, detail: 'found inside an open shadow root' });
  }
  if (el.frameUrl) {
    evidence.push({ signal: 'iframe', points: 0, detail: `found in frame ${el.frameUrl}` });
  }

  let confidence = clamp01(score);
  // A non-interactive element (plain text, no role/handler/href) can never
  // be a button, however provider-flavoured its words are. Cap it.
  if (!isInteractive(el)) {
    if (confidence > 0.35) {
      evidence.push({ signal: 'non-interactive-cap', points: 0, detail: `capped at 0.35: "${name}" is text, not a control` });
    }
    confidence = Math.min(confidence, 0.35);
  }

  return {
    kind: 'sso-button', provider: provider || 'unknown',
    confidence, verdict: verdictFor(confidence), evidence,
    name: el.name || el.text || '', href: el.href || null,
  };
}

// Apply a runtime observation to a scored candidate. Observations are the
// only thing that can demote a statically strong candidate (decoy) or
// promote a statically weak one (modal trigger, icon-only button).
//   outcome: 'navigated-login' | 'modal-login' | 'navigated-other' |
//            'idp-navigation' | 'popup-idp' | 'no-effect' | 'error'
// Returns a new candidate object (input untouched).
function applyObservation(scored, outcome, detail) {
  const evidence = [...scored.evidence];
  let confidence = scored.confidence;
  if (outcome === 'navigated-login' || outcome === 'modal-login') {
    confidence = clamp01(confidence + 0.35);
    evidence.push({ signal: `observed-${outcome}`, points: 0.35, detail: detail || '' });
  } else if (outcome === 'idp-navigation' || outcome === 'popup-idp') {
    confidence = clamp01(confidence + 0.40);
    evidence.push({ signal: `observed-${outcome}`, points: 0.40, detail: detail || '' });
  } else if (outcome === 'navigated-other') {
    // Clicked it and landed somewhere that is not a login surface: a decoy.
    evidence.push({ signal: 'observed-decoy', points: 0, detail: detail || 'clicked, landed on a non-login page with no login surface' });
    confidence = Math.min(confidence, 0.30);
  } else if (outcome === 'no-effect') {
    evidence.push({ signal: 'observed-no-effect', points: 0, detail: detail || 'clicked, nothing happened (no navigation, popup, or modal)' });
    confidence = Math.min(confidence, 0.35);
  } else if (outcome === 'error') {
    evidence.push({ signal: 'observation-error', points: 0, detail: detail || 'click/observation failed; static score stands' });
  }
  return { ...scored, confidence, verdict: verdictFor(confidence), evidence, observed: outcome };
}

// Dedupe scored candidates: same kind + provider/name + href, keep the
// highest confidence and union the evidence signals.
function dedupeCandidates(candidates) {
  const byKey = new Map();
  for (const c of candidates) {
    const key = `${c.kind}|${c.provider || ''}|${normalize(c.name)}|${c.href || ''}`;
    const prev = byKey.get(key);
    if (!prev || c.confidence > prev.confidence) {
      const mergedEvidence = prev
        ? [...prev.evidence, ...c.evidence.filter((e) => !prev.evidence.some((p) => p.signal === e.signal))]
        : c.evidence;
      byKey.set(key, { ...c, confidence: Math.max(c.confidence, prev ? prev.confidence : 0), evidence: mergedEvidence });
    }
  }
  return [...byKey.values()].sort((a, b) => b.confidence - a.confidence);
}

module.exports = {
  FOUND_THRESHOLD, AMBIGUOUS_THRESHOLD, isInteractive, verdictFor,
  scoreLoginCandidate, scoreSsoCandidate, applyObservation, dedupeCandidates,
};
