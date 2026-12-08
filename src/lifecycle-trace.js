'use strict';
// v6 — OAuth lifecycle tracer.
//
// Reconstructs the full OAuth flow from static + runtime evidence only:
//   start → authorisation request → callback (code/error/state/nonce/PKCE)
//   → token exchange (network POST metadata only, redacted) → session.
// Per stage: messages in/out, listeners hit, validations, gaps. A stage
// with no evidence is UNKNOWN — never invented, never back-filled from
// what "usually" happens. Deterministic AST is the authority; the
// timeline is the observation; this module only joins the two.
const FLOW_ENTRY = {
  popup: /popup\/parent\.html$/,
  redirect: /redirect\/start\.html$/,
  iframe: /iframe\/parent\.html$/,
  'taint-safe': /taint\/safe\/parent\.html$/,
  'taint-leak': /taint\/leak\/parent\.html$/,
  'dirty-safe': /dirty\/safe\/attacker\.html$/,
  'dirty-leak': /dirty\/leak\/attacker\.html$/,
  crosswindow: /crosswindow\/parent\.html$/,
};

function keysOf(ev) {
  return (ev && ev.data && Array.isArray(ev.data.keys)) ? ev.data.keys : [];
}

function stageBase(stage) {
  return {
    stage, status: 'UNKNOWN',
    messagesIn: 0, messagesOut: 0, listenersHit: 0,
    validations: { passed: 0, failed: 0, unvalidated: 0, unknown: 0 },
    evidence: [], gaps: [],
  };
}

function traceLifecycle({ flow = 'unknown', timeline = [], summary = {}, sessionValue = null, staticScan = null, staticExchanges = null, runtimeLeaks = null, sessionCookies = null } = {}) {
  const events = Array.isArray(timeline) ? timeline : [];
  const sends = events.filter((e) => e.kind === 'send');
  const invokes = events.filter((e) => e.kind === 'invoke');
  const navs = events.filter((e) => e.kind === 'navigation');
  const popups = events.filter((e) => e.kind === 'popup');
  const frames = events.filter((e) => e.kind === 'frame');
  const posts = events.filter((e) => e.kind === 'network-post');
  const codeSends = sends.filter((e) => keysOf(e).includes('code'));
  const codeInvokes = invokes.filter((e) => keysOf(e).includes('code'));
  const tokenInvokes = invokes.filter((e) => keysOf(e).includes('id_token') || keysOf(e).includes('token'));
  const tokenPosts = posts.filter((e) => /\/token/.test(e.url || ''));
  const callbackNavs = navs.filter((e) => /[?&]code=/.test(e.url || '') || /callback/.test(e.url || ''));

  const stages = [];

  // start — the flow entry page loaded.
  const start = stageBase('start');
  const entryRe = FLOW_ENTRY[flow];
  const entryNav = entryRe ? navs.find((n) => entryRe.test(n.url || '')) : navs[0];
  if (entryNav) {
    start.status = 'OBSERVED';
    start.evidence.push(`entry page loaded: ${entryNav.url}`);
  } else if (navs.length) {
    start.status = 'OBSERVED';
    start.evidence.push(`first navigation observed: ${navs[0].url}`);
  } else {
    start.gaps.push('no navigation to the flow entry page was observed');
  }
  stages.push(start);

  // authorisation-request — popup opened / callback navigation / widget frame.
  const authz = stageBase('authorisation-request');
  if (flow === 'popup' && popups.length) {
    authz.status = 'OBSERVED';
    authz.evidence.push(`popup opened: ${popups[0].url}`);
  } else if (flow === 'redirect' && callbackNavs.length) {
    authz.status = 'OBSERVED';
    authz.evidence.push(`redirect to callback page observed: ${callbackNavs[0].url}`);
  } else if (flow === 'iframe' && frames.length) {
    authz.status = 'OBSERVED';
    authz.evidence.push(`identity widget frame attached: ${frames[0].url}`);
  } else if (flow === 'iframe' || flow === 'taint-safe' || flow === 'taint-leak') {
    // No frame channel on some providers (DevTools MCP lists pages, not
    // frames) — but a message whose frameUrl is NOT the entry page is
    // direct evidence that a sub-frame exists and communicated.
    const entryUrl = entryNav ? entryNav.url : null;
    const subFrameComms = [...sends, ...invokes].filter((e) => e.frameUrl && entryUrl && e.frameUrl !== entryUrl);
    if (subFrameComms.length) {
      authz.status = 'OBSERVED';
      authz.evidence.push(`widget sub-frame communicated via postMessage from ${subFrameComms[0].frameUrl} (no frame-attach channel on this provider — inferred from the message origin, not from a frame event)`);
    } else if (frames.length) {
      authz.status = 'OBSERVED';
      authz.evidence.push(`identity widget frame attached: ${frames[0].url}`);
    } else {
      authz.gaps.push('no widget frame or sub-frame communication was observed');
    }
  } else if (popups.length || callbackNavs.length || frames.length) {
    authz.status = 'OBSERVED';
    authz.evidence.push('authorisation surface observed (popup / callback navigation / frame)');
  } else {
    authz.gaps.push('no popup, callback navigation, or widget frame was observed');
  }
  stages.push(authz);

  // callback — code/error/state/nonce carried by postMessage or URL.
  const cb = stageBase('callback');
  cb.messagesOut = codeSends.length;
  cb.messagesIn = codeInvokes.length;
  cb.listenersHit = codeInvokes.length;
  for (const inv of codeInvokes) {
    if (inv.validation) cb.validations[inv.validation] = (cb.validations[inv.validation] || 0) + 1;
  }
  if (codeSends.length || codeInvokes.length) {
    cb.status = 'OBSERVED';
    cb.evidence.push(`${codeSends.length} postMessage send(s) carrying a code key, ${codeInvokes.length} listener invocation(s) with a code key`);
  }
  if (callbackNavs.some((n) => /[?&]code=/.test(n.url || ''))) {
    cb.status = 'OBSERVED';
    cb.evidence.push('callback navigation carried a code query parameter (value redacted)');
  }
  const staticCb = ((staticScan && staticScan.callbackPages) || [])
    // A flow's lifecycle cites only that flow's own callback pages, not
    // the whole scanned directory's (the demo scan covers all 3 flows).
    .filter((c) => c.file.includes(`/${flow}/`) || c.file.startsWith(`${flow}/`));
  if (staticCb.length) {
    cb.evidence.push(`static callback page(s): ${staticCb.map((c) => `${c.file} (params ${((c.params || []).map((p) => p.name)).join(',')})`).join('; ')}`);
  }
  if (cb.status !== 'OBSERVED') {
    cb.gaps.push('no code-carrying message or callback navigation was observed');
    if (flow === 'iframe') cb.gaps.push('iframe flow carries an id_token, not a code — callback stage is not applicable, recorded UNKNOWN rather than assumed');
  }
  stages.push(cb);

  // token-exchange — network POST metadata only (URL + method + status).
  const tok = stageBase('token-exchange');
  if (tokenPosts.length) {
    tok.status = 'OBSERVED';
    tok.evidence.push(`${tokenPosts.length} POST(s) to a token endpoint: ${tokenPosts.map((p) => `${p.url}${p.status != null ? ` [${p.status}]` : ''}`).join(', ')} (metadata only — no bodies)`);
  } else {
    tok.gaps.push('no POST to a token endpoint was observed');
  }
  // v10: static exchange evidence for this flow's own files.
  const flowExchanges = (staticExchanges || []).filter((ex) => {
    const f = String(ex.file || '');
    return f.includes(`/${flow}/`) || f.startsWith(`${flow}/`);
  });
  for (const ex of flowExchanges) {
    tok.evidence.push(`static exchange in ${ex.file}:${ex.location ? ex.location.start.line : '?'} — POST ${ex.url} (code in ${ex.codeIn}, ${ex.transport})`);
  }
  stages.push(tok);

  // session — id_token delivery or a session marker in page state.
  const sess = stageBase('session');
  sess.messagesIn = tokenInvokes.length;
  sess.listenersHit = tokenInvokes.length;
  for (const inv of tokenInvokes) {
    if (inv.validation) sess.validations[inv.validation] = (sess.validations[inv.validation] || 0) + 1;
  }
  if (tokenInvokes.length) {
    sess.status = 'OBSERVED';
    sess.evidence.push(`${tokenInvokes.length} listener invocation(s) carrying an id_token/token key`);
  }
  if (sessionValue === true) {
    sess.status = 'OBSERVED';
    sess.evidence.push('session marker observed in page state after the flow (boolean only — no token value read)');
  }
  if (sess.status !== 'OBSERVED') {
    sess.gaps.push('no id_token delivery and no session marker were observed');
  }
  stages.push(sess);

  const gaps = stages.filter((s) => s.status === 'UNKNOWN').map((s) => `${s.stage}: ${s.gaps.join('; ') || 'unobserved'}`);
  // v10: exchange correlation — one verdict for the whole flow.
  // compromised: a code leak is observed BEFORE the token POST (by
  // timeline order). defended: exactly one token POST, no code leak
  // before it, and the session cookie carries HttpOnly + Secure +
  // SameSite (runtime response headers). Anything else is unverified
  // with the reason named.
  const correlation = { verdict: 'unverified', evidence: [], reasons: [] };
  const codeRuntimeLeaks = (runtimeLeaks || []).filter((l) => (l.labels || []).includes('code'));
  const firstPostAt = tokenPosts.length ? Math.min(...tokenPosts.map((p) => p.at || Infinity)) : null;
  const leakBefore = codeRuntimeLeaks.filter((l) => firstPostAt != null && l.at != null && l.at < firstPostAt);
  const cookie = sessionCookies && sessionCookies.sessionCookie;
  const cookieComplete = cookie && cookie.httpOnly === true && cookie.secure === true && !!cookie.sameSite;
  if (leakBefore.length) {
    correlation.verdict = 'compromised';
    correlation.evidence.push(`${leakBefore.length} code leak(s) observed before the token POST: ${leakBefore.map((l) => l.kind).join(', ')}`);
    correlation.reasons.push('the code leaked before the exchange completed, so the exchange is compromised');
  } else if (tokenPosts.length === 1 && codeRuntimeLeaks.length === 0 && cookieComplete) {
    correlation.verdict = 'defended';
    correlation.evidence.push(`exactly one token POST (${tokenPosts[0].url}), no code leak observed, session cookie '${cookie.name}' carries HttpOnly + Secure + SameSite=${cookie.sameSite}`);
  } else {
    if (tokenPosts.length === 0) correlation.reasons.push('no token POST was observed');
    else if (tokenPosts.length > 1) correlation.reasons.push(`${tokenPosts.length} token POSTs observed — the code is not consumed exactly once`);
    if (codeRuntimeLeaks.length) correlation.reasons.push(`${codeRuntimeLeaks.length} code leak(s) observed (not before the exchange, so ordering is unverified, not compromised)`);
    if (!cookie) correlation.reasons.push('no session cookie observed in token responses');
    else if (!cookieComplete) {
      const missing = [];
      if (!cookie.httpOnly) missing.push('HttpOnly');
      if (!cookie.secure) missing.push('Secure');
      if (!cookie.sameSite) missing.push('SameSite');
      correlation.reasons.push(`session cookie '${cookie.name || '?'}' is missing ${missing.join(', ')}`);
    }
    if (!correlation.reasons.length) correlation.reasons.push('no evidence either way');
  }
  return {
    flow,
    stages,
    gaps,
    correlation,
    summary: {
      sends: summary.sends || 0,
      invokes: summary.invokes || 0,
      listenersRegistered: summary.listenersRegistered || 0,
      networkPosts: summary.networkPosts || 0,
      stagesObserved: stages.filter((s) => s.status === 'OBSERVED').length,
      stagesTotal: stages.length,
    },
  };
}

function formatLifecycle(trace) {
  const lines = [`Lifecycle: ${trace.flow} — ${trace.summary.stagesObserved}/${trace.summary.stagesTotal} stages observed`];
  for (const s of trace.stages) {
    lines.push(`  [${s.status}] ${s.stage}: in=${s.messagesIn} out=${s.messagesOut} listenersHit=${s.listenersHit} validations passed=${s.validations.passed} failed=${s.validations.failed} unvalidated=${s.validations.unvalidated} unknown=${s.validations.unknown}`);
    for (const e of s.evidence) lines.push(`    evidence: ${e}`);
    for (const g of s.gaps) lines.push(`    gap: ${g}`);
  }
  if (trace.correlation) {
    lines.push(`  exchange correlation: ${trace.correlation.verdict}`);
    for (const e of trace.correlation.evidence || []) lines.push(`    evidence: ${e}`);
    for (const r of trace.correlation.reasons || []) lines.push(`    reason: ${r}`);
  }
  return lines.join('\n');
}

module.exports = { traceLifecycle, formatLifecycle, FLOW_ENTRY };
