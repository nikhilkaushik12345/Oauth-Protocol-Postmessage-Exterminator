'use strict';
// v6 — universal runtime tracer.
//
// Records ALL postMessages in a live browser session and produces a
// TIMELINE: ordered events from OAuth start to end (registrations,
// sends, listener invocations, popups, frames, navigations, network
// POST metadata). Provider order: DevTools MCP 1.15.0 (primary) with a
// Playwright + CDP fallback. Which provider actually ran is recorded
// on every result — never claimed, always observed.
//
// Redaction: data is recorded as keys / types / length / hash — never
// raw token/code values (see src/runtime/recorder.js INIT_SCRIPT and
// src/redact.js). Network entries keep URL + method + status only.
//
// Scope: localhost synthetic pages only (allowlist gate). No live
// Gmail, no real OAuth, no real tokens.
const { chromium } = require('playwright-core');
const { findChromiumExecutable, INIT_SCRIPT } = require('./recorder');
const { McpClient } = require('./mcp-client');
const { checkTargetAllowed } = require('../allowlist');
const { redactSnippet, redactUrl } = require('../redact');

// ---- validation outcomes (runtime origin vs static origin analysis) ----
// For each invoke event, the static scan (when supplied) says what the
// receiving listener validates. Outcome:
//   passed      — runtime origin is in the validated set
//   failed      — runtime origin is NOT in the validated set
//   unvalidated — the listener performs no origin validation at all
//   unknown     — no static listener / no resolvable validation for this frame
function expectedOriginsForListener(listenerId, staticScan, frameUrl) {
  if (!staticScan || !listenerId) return null;
  const oa = (staticScan.originAnalyses || []).find((o) => o.listenerId === listenerId);
  if (!oa) return null;
  const frameOrigin = (() => { try { return new URL(frameUrl).origin; } catch { return null; } })();
  const expected = new Set();
  for (const v of oa.validations || []) {
    const cv = String(v.checkedValue || '');
    if (/location\.origin/.test(cv) && frameOrigin) expected.add(frameOrigin);
    const quoted = cv.match(/['"](https?:\/\/[^'"]+)['"]/);
    if (quoted) expected.add(quoted[1]);
    if (v.kind === 'ALLOWLIST_VALIDATION') {
      const ident = cv.split(/[^A-Za-z0-9_$]/).find((t) => /ALLOWED|ALLOWLIST|TRUSTED/i.test(t));
      const entry = (staticScan.configValues || []).find((c) => c.name === ident);
      if (entry && Array.isArray(entry.value)) for (const o of entry.value) expected.add(o);
      // Direct allowlist literal in the expression, e.g. ['https://a'].includes
      const lits = cv.match(/'(https?:\/\/[^']+)'/g) || [];
      for (const l of lits) expected.add(l.replace(/'/g, ''));
    }
  }
  return { expected: [...expected], state: oa.state };
}

function findStaticListener(frameUrl, staticScan) {
  if (!staticScan) return null;
  let pathname = '';
  try { pathname = new URL(frameUrl).pathname; } catch { return null; }
  const file = pathname.replace(/^\/+/, '');
  const listeners = (staticScan.listeners || []).filter((l) => {
    const lf = String(l.file || '').split('#')[0];
    return lf === file || lf.endsWith(`/${file}`) || file.endsWith(lf);
  });
  return listeners.length ? listeners[0] : null;
}

function validationOutcomeForInvoke(ev, staticScan) {
  if (!staticScan) return { outcome: 'unknown', reason: 'no static scan supplied — validation outcome UNKNOWN, not invented' };
  const listener = findStaticListener(ev.frameUrl || ev.url, staticScan);
  if (!listener) return { outcome: 'unknown', reason: 'no static listener found for this frame' };
  const info = expectedOriginsForListener(listener.id, staticScan, ev.frameUrl || ev.url);
  if (!info) return { outcome: 'unknown', reason: 'no origin analysis for the matched listener' };
  if (info.state === 'NO_ORIGIN_ACCESS_OBSERVED') return { outcome: 'unvalidated', reason: 'listener never reads event.origin' };
  if (info.state === 'ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED') return { outcome: 'unvalidated', reason: 'listener reads event.origin but performs no validation' };
  if (!info.expected.length) return { outcome: 'unknown', reason: `listener origin state ${info.state} has no resolvable expected origin` };
  if (ev.origin && info.expected.includes(ev.origin)) return { outcome: 'passed', reason: `origin ${ev.origin} is in the validated set (${info.expected.join(', ')})` };
  return { outcome: 'failed', reason: `origin ${ev.origin || 'null'} is NOT in the validated set (${info.expected.join(', ')})` };
}

// ---- timeline: merge every raw observation into one ordered timeline ----
function buildTimeline({ events = [], popups = [], frames = [], navigations = [], networkPosts = [], staticScan = null, startedAt = null }) {
  const t0 = startedAt || Math.min(
    ...[...events, ...popups, ...navigations].map((e) => e.at || Infinity).filter(Number.isFinite),
    Date.now(),
  );
  const items = [];
  for (const p of popups) items.push({ kind: 'popup', at: p.at, url: p.url, openerUrl: p.openerUrl });
  for (const f of frames) items.push({ kind: 'frame', at: f.at || t0, url: f.url, name: f.name, parentUrl: f.parentUrl });
  for (const n of navigations) items.push({ kind: 'navigation', at: n.at, url: n.url, frameName: n.name || null });
  for (const np of networkPosts) items.push({ kind: 'network-post', at: np.at || t0, url: np.url, method: np.method || 'POST', status: np.status != null ? np.status : null, setCookie: np.setCookie || null });
  for (const e of events) {
    const item = { ...e, at: e.at || t0 };
    // TAINT TIMELINE: every event says which taint labels it carried
    // (possibly none). Sends/invokes/sinks carry labels from the runtime
    // recorder; all other events get an explicit empty list.
    item.taint = Array.isArray(e.taint) ? [...e.taint] : [];
    // For a send, the event's own url is the CALLER's URL (a popup calls
    // opener.postMessage — the opener's patched method, in the opener's
    // log). The caller is the true sender frame; use it for attribution.
    if (e.kind === 'send' && e.url) item.frameUrl = e.url;
    if (e.kind === 'invoke') {
      const v = validationOutcomeForInvoke(e, staticScan);
      item.validation = v.outcome;
      item.validationReason = v.reason;
    }
    if (e.kind === 'send') item.targetOriginWildcard = e.targetOrigin === '*';
    items.push(item);
  }
  items.sort((a, b) => (a.at - b.at) || 0);
  const timeline = items.map((e, i) => ({ seq: i + 1, tMs: e.at - t0, ...e }));
  const sends = timeline.filter((e) => e.kind === 'send');
  const invokes = timeline.filter((e) => e.kind === 'invoke');
  const taintSinks = timeline.filter((e) => e.kind === 'taint-sink');
  const taintedEvents = timeline.filter((e) => (e.taint || []).length);
  const taintLabels = [...new Set(taintedEvents.flatMap((e) => e.taint || []))].sort();
  // ---- v7 canary summary ----
  // Every timeline event that carried the canary (taint label 'canary'
  // and/or canary character offsets), grouped by what it proves: sinks
  // the canary reached, sends that carried it, receipts that received
  // it, and the windows involved (the window graph). Values never appear
  // here — offsets and hashes only (see src/runtime/recorder.js).
  const canaryEvents = timeline.filter((e) => e.canary === true || (e.taint || []).includes('canary'));
  const canarySinks = canaryEvents.filter((e) => e.kind === 'taint-sink');
  const canarySends = canaryEvents.filter((e) => e.kind === 'send');
  const canaryReceipts = canaryEvents.filter((e) => e.kind === 'invoke');
  const canaryWindows = [...new Set(canaryEvents.map((e) => e.frameUrl || e.url).filter(Boolean))].sort();
  const canarySummary = {
    observed: canaryEvents.length > 0,
    events: canaryEvents.length,
    sinkKinds: [...new Set(canarySinks.map((e) => e.sinkKind))].sort(),
    sinks: canarySinks.map((e) => ({ sinkKind: e.sinkKind, tMs: e.tMs, frameUrl: e.frameUrl || e.url, offsets: e.canaryOffsets || [] })),
    sends: canarySends.map((e) => ({ targetOrigin: e.targetOrigin, wildcard: e.targetOrigin === '*', tMs: e.tMs, frameUrl: e.frameUrl || e.url, offsets: e.canaryOffsets || [] })),
    receipts: canaryReceipts.map((e) => ({ origin: e.origin, tMs: e.tMs, frameUrl: e.frameUrl || e.url, offsets: e.canaryOffsets || [] })),
    windows: canaryWindows,
    firstHitMs: canaryEvents.length ? canaryEvents[0].tMs : null,
    lastHitMs: canaryEvents.length ? canaryEvents[canaryEvents.length - 1].tMs : null,
  };
  const summary = {
    sends: sends.length,
    invokes: invokes.length,
    listenersRegistered: timeline.filter((e) => e.kind === 'register').length,
    wildcardSends: sends.filter((e) => e.targetOriginWildcard).length,
    popups: timeline.filter((e) => e.kind === 'popup').length,
    frames: timeline.filter((e) => e.kind === 'frame').length,
    navigations: timeline.filter((e) => e.kind === 'navigation').length,
    networkPosts: timeline.filter((e) => e.kind === 'network-post').length,
    canary: canarySummary,
    taint: {
      labels: taintLabels,
      events: taintedEvents.length,
      sinks: taintSinks.length,
      taintedSends: sends.filter((e) => (e.taint || []).length).length,
      taintedInvokes: invokes.filter((e) => (e.taint || []).length).length,
    },
    originChecks: {
      passed: invokes.filter((e) => e.validation === 'passed').length,
      failed: invokes.filter((e) => e.validation === 'failed').length,
      unvalidated: invokes.filter((e) => e.validation === 'unvalidated').length,
      unknown: invokes.filter((e) => e.validation === 'unknown').length,
    },
    durationMs: timeline.length ? timeline[timeline.length - 1].tMs : 0,
  };
  return { timeline, summary, startedAt: t0 };
}

function formatTimeline(timeline) {
  return timeline.map((e) => {
    const t = `+${String(e.tMs).padStart(5)}ms #${e.seq}`;
    const taint = (e.taint && e.taint.length) ? ` taint=${e.taint.join(',')}` : '';
    if (e.kind === 'send') return `${t} SEND       -> ${e.targetOrigin}${e.targetOriginWildcard ? ' (WILDCARD)' : ''} keys=${(e.data && e.data.keys || []).join(',')} frame=${e.frameUrl || e.url}${taint}`;
    if (e.kind === 'invoke') return `${t} INVOKE     origin=${e.origin} validation=${e.validation || 'unknown'} keys=${(e.data && e.data.keys || []).join(',')} frame=${e.frameUrl || e.url}${taint}`;
    if (e.kind === 'register') return `${t} REGISTER   message listener${e.via ? ` via ${e.via}` : ''} frame=${e.frameUrl || e.url}`;
    if (e.kind === 'taint-sink') return `${t} TAINT-SINK ${e.sinkKind}${e.thirdParty ? ' (third-party)' : ''} frame=${e.frameUrl || e.url}${taint}`;
    if (e.kind === 'popup') return `${t} POPUP      ${e.url} (opener ${e.openerUrl})`;
    if (e.kind === 'frame') return `${t} FRAME      ${e.url}${e.name ? ` name=${e.name}` : ''}`;
    if (e.kind === 'navigation') return `${t} NAVIGATE   ${e.url}`;
    if (e.kind === 'network-post') return `${t} POST       ${e.method} ${e.url}${e.status != null ? ` [${e.status}]` : ''}${e.setCookie ? ` set-cookie: ${e.setCookie}` : ''}`;
    return `${t} ${e.kind}`;
  }).join('\n');
}

// ---- CDP provider (Playwright + CDP, verified fallback) ----
// canary: { value, id } — a unique synthetic credential injected into
// every frame via a second init script (runs after INIT_SCRIPT, so
// window.__pmSetCanary exists). CDP-only: the DevTools MCP path has no
// addInitScript, so a canary run always takes the CDP path.
async function recordSessionCdp({ url, actions = null, timeoutMs = 30000, staticScan = null, finalEvaluate = null, canary = null, browser = null }) {
  const executablePath = findChromiumExecutable();
  // v7: a caller driving many short sessions (matrix live runs) may
  // supply one shared browser; each session still gets a FRESH context
  // (fresh cookies/storage/init scripts), so combos stay isolated while
  // the ~10-20 s per-launch cost is paid once instead of per combo.
  // Without a supplied browser the old behaviour is unchanged: launch
  // one, close it at the end.
  const ownBrowser = !browser;
  browser = browser || await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-popup-blocking'] });
  const startedAt = Date.now();
  const events = [];
  const popups = [];
  const frames = [];
  const networkPosts = [];
  const navigations = [];
  let sessionValue = null;
  let context = null;
  try {
    context = await browser.newContext();
    await context.addInitScript(INIT_SCRIPT);
    if (canary && canary.value) {
      const inject = `if (typeof window.__pmSetCanary === 'function') window.__pmSetCanary(${JSON.stringify(canary.value)}, ${JSON.stringify(canary.id || null)});`;
      await context.addInitScript(inject);
    }
    const hookPage = (p, isMain) => {
      p.on('popup', (child) => {
        // child.url() is empty/about:blank until the popup commits its
        // first navigation — fill in the real URL when it lands.
        const rec = { url: redactUrl(child.url()), openerUrl: redactUrl(p.url()), at: Date.now() };
        popups.push(rec);
        const update = (f) => {
          if (f.url() && f.url() !== 'about:blank') { rec.url = redactUrl(f.url()); child.off('framenavigated', update); }
        };
        child.on('framenavigated', update);
      });
      p.on('framenavigated', (f) => {
        if (f.url() === 'about:blank') return; // iframe's initial blank document — noise
        navigations.push({ url: redactUrl(f.url()), name: f.name(), at: Date.now() });
        if (f.parentFrame()) frames.push({ url: redactUrl(f.url()), name: f.name(), parentUrl: redactUrl(f.parentFrame().url()), at: Date.now() });
      });
      p.on('request', (req) => {
        if (req.method() === 'POST') networkPosts.push({ url: redactUrl(req.url()), method: 'POST', resourceType: req.resourceType(), at: Date.now() });
      });
      p.on('response', (res) => {
        const hit = networkPosts.find((r) => r.url === res.url() && r.status == null);
        if (hit) {
          hit.status = res.status();
          // v10: capture the Set-Cookie response header (flags only are
          // ever reported — the session value is synthetic and is never
          // logged). Used by the exchange correlation's session defence.
          try {
            const headers = res.headers();
            if (headers['set-cookie']) hit.setCookie = headers['set-cookie'];
          } catch { /* header read failed — setCookie stays null */ }
        }
      });
    };
    context.on('page', (p) => hookPage(p, false));
    const page = await context.newPage();
    // v7: domcontentloaded, NOT 'load'. The demo leak pages intentionally
    // fire a third-party tracker pixel to an unresolvable .invalid host;
    // that pending subresource stalls the load event ~30 s (DNS hang),
    // so 'load' cost ~30 s per session for nothing. The tracer observes
    // scripts / postMessage / taint, which run at parse time; the 600 ms
    // post-action wait below plus each flow's own settle cover late
    // events. Verified: domcontentloaded fires in ~0.2 s on the same page
    // where load took ~30 s.
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
    if (actions) await actions(page, context);
    await page.waitForTimeout(600);
    const pages = context.pages();
    for (const p of pages) {
      for (const f of p.frames()) {
        try {
          const log = await f.evaluate(() => window.__pmLog || []);
          for (const e of log) events.push({ ...e, frameUrl: redactUrl(f.url()), pageUrl: redactUrl(p.url()) });
        } catch { /* frame gone / cross-origin: gap, not a crash */ }
      }
    }
    if (finalEvaluate) {
      try { sessionValue = await page.evaluate(finalEvaluate); } catch { sessionValue = null; }
    }
    const built = buildTimeline({ events, popups, frames, navigations, networkPosts, staticScan, startedAt });
    return { provider: 'cdp', fallbackReason: null, ...built, sessionValue, raw: { events, popups, frames, navigations, networkPosts },
      // JS patching of postMessage makes MessageEvent.source the target
      // window itself (incumbent-realm rule) — page code replying via
      // event.source.postMessage replies to itself under instrumentation.
      // Delivery is unaffected. See recorder.js.
      instrumentationGaps: ['JS postMessage patch distorts MessageEvent.source (becomes the target window); event.source.postMessage replies go to the sender itself'] };
  } finally {
    // Fresh context per session: close it so a shared browser does not
    // accumulate contexts (and so combo state never leaks sideways).
    try { if (context) await context.close(); } catch {}
    if (ownBrowser) await browser.close();
  }
}

// evaluate_script's `function` argument must evaluate to a function —
// bare expressions fail with "fn is not a function" (verified against
// 1.15.0). Wrap every expression as an arrow before passing it through.
const asFn = (expr) => `() => (${expr})`;
// MCP has no addInitScript: the recorder is injected via evaluate_script
// as soon as each page appears in list_pages, and demo pages delay their
// first postMessage (setTimeout 400ms) so injection wins the race. If
// injection or any MCP step fails, the caller falls back to CDP.
async function recordSessionMcp({ url, mcpSteps = [], timeoutMs = 60000, staticScan = null, finalEvaluate = null }) {
  const client = new McpClient({ timeoutMs, chromeArgs: ['--disable-popup-blocking'] });
  const startedAt = Date.now();
  const events = [];
  const popups = [];
  const frames = [];
  const networkPosts = [];
  const navigations = [];
  const injected = new Set();
  const seenUrls = new Map(); // pageId -> url (navigation detection)
  let sessionValue = null;
  try {
    const hello = await client.start();
    const missing = ['evaluate_script', 'navigate_page', 'list_network_requests', 'list_pages'].filter((t) => !client.hasTool(t));
    if (missing.length) throw new Error(`MCP server missing tools: ${missing.join(', ')} (got ${hello.toolCount})`);
    const page = await client.newPage(url);
    const mainPageId = page.pageId;
    // The entry navigation itself is not observed by polling (the page is
    // already there when polling starts) — record it explicitly.
    navigations.push({ url: redactUrl(url), name: null, at: Date.now() });
    const inject = async (pageId) => {
      if (injected.has(pageId)) return;
      // evaluate_script evaluates the `function` string and CALLS the
      // result, so it must evaluate to a function (an IIFE string would
      // evaluate to its return value — undefined — and fail with
      // "fn is not a function"). Pass an arrow whose BODY is the init
      // script. (client.evaluate passes its argument straight through,
      // so callTool is used here to keep the function-string construction
      // explicit at the one place it matters.)
      await client.callTool('evaluate_script', { pageId, function: `() => { ${INIT_SCRIPT} }` });
      injected.add(pageId); // mark only on success — a failed inject retries next poll
    };
    await inject(mainPageId);
    seenUrls.set(mainPageId, url);
    // list_network_requests is per-document on this server: requests from
    // a document that already navigated away are gone. Poll the network
    // list on every iteration and ACCUMULATE posts (deduped by method+url),
    // so a POST from a transient callback document is still captured.
    const seenPosts = new Set();
    const pollNetwork = async () => {
      try {
        const net = await client.listNetworkRequests(mainPageId);
        for (const n of net) {
          if (n.method !== 'POST') continue;
          const key = `POST ${n.url}`;
          if (seenPosts.has(key)) continue;
          seenPosts.add(key);
          networkPosts.push({ url: redactUrl(n.url), method: 'POST', status: n.status, at: Date.now() });
        }
      } catch { /* network list unavailable this poll: gap, not a crash */ }
    };
    // v14 flake fix (2026-12-08): the dirty-safe MCP flow flaked 1/3
    // full-suite runs with sends=1 instead of 2. Root cause: a popup
    // can send within ~1.2 s of opening, and a send from an unpatched
    // page is unobservable — the old poll ran the network sweep first
    // and then injected into each page SEQUENTIALLY, so under full-suite
    // load (1.5 shared CPUs) one iteration could exceed the window and
    // the popup's ack was missed. Injection is now the critical path:
    // new pages are injected BEFORE the network sweep, and per-page
    // inject+patch runs in parallel, so the critical path is listPages
    // + one inject instead of a sequential chain. The network sweep
    // still runs every iteration (transient POSTs), just not first.
    const pollPages = async () => {
      const pages = await client.listPages();
      for (const p of pages) {
        if (!seenUrls.has(p.pageId)) {
          seenUrls.set(p.pageId, p.url);
          if (p.url && p.url !== 'about:blank') {
            popups.push({ url: redactUrl(p.url), openerUrl: redactUrl(url), at: Date.now() });
            navigations.push({ url: redactUrl(p.url), name: null, at: Date.now() });
          }
        } else if (seenUrls.get(p.pageId) !== p.url) {
          seenUrls.set(p.pageId, p.url);
          navigations.push({ url: redactUrl(p.url), name: null, at: Date.now() });
        }
      }
      const patchPage = async (p) => {
        if (!p.url || !p.url.startsWith('http')) return;
        try { await inject(p.pageId); } catch { /* page gone */ }
        try { await client.evaluate(p.pageId, asFn('window.__pmPatchFrames ? window.__pmPatchFrames() : 0')); } catch { /* page gone / no frames */ }
      };
      await Promise.all([pollNetwork(), ...pages.map(patchPage)]);
      return pages;
    };
    for (const step of mcpSteps) {
      if (step.evaluate) await client.evaluate(mainPageId, asFn(step.evaluate));
      if (step.waitMs) {
        const deadline = Date.now() + step.waitMs;
        while (Date.now() < deadline) {
          await pollPages();
          await new Promise((r) => setTimeout(r, 50));
        }
      } else {
        await pollPages();
      }
    }
    await new Promise((r) => setTimeout(r, 800));
    const pages = await pollPages();
    for (const p of pages) {
      if (!p.url || !p.url.startsWith('http')) continue;
      try {
        const log = await client.evaluate(p.pageId, asFn('window.__pmLog || []'));
        const arr = Array.isArray(log) ? log : [];
        for (const e of arr) events.push({ ...e, frameUrl: redactUrl(e.url || p.url), pageUrl: redactUrl(p.url) });
      } catch { /* page gone */ }
    }
    await pollNetwork(); // final sweep (deduped against earlier polls)
    if (finalEvaluate) {
      try {
        const v = await client.evaluate(mainPageId, asFn(finalEvaluate));
        sessionValue = typeof v === 'string' ? redactSnippet(v) : v;
      } catch { sessionValue = null; }
    }
    const built = buildTimeline({ events, popups, frames, navigations, networkPosts, staticScan, startedAt });
    return {
      provider: 'mcp', fallbackReason: null, ...built, sessionValue,
      raw: { events, popups, frames, navigations, networkPosts },
      // Honest MCP limits (verified against 1.15.0's 33 tools — no
      // addInitScript / CDP passthrough): injection runs after page load,
      // so listeners registered at page load are NOT observed, and only
      // same-origin iframes can be patched from the parent. Demo flows
      // register listeners at flow start, so their counts are complete
      // on both providers; arbitrary pages may show fewer registers.
      instrumentationGaps: [
        'MCP injection runs after page load: listeners registered at page load are not observed',
        'only same-origin iframes can be patched from the parent page (cross-origin frames are skipped)',
        'JS postMessage patch distorts MessageEvent.source (becomes the target window); event.source.postMessage replies go to the sender itself',
      ],
    };
  } finally {
    client.close();
  }
}

// ---- entry: MCP primary, CDP fallback; provider is always recorded ----
// canary (CDP-only) forces the CDP path: the MCP server has no
// addInitScript, so it cannot inject the canary into every frame.
async function recordSession({ url, actions = null, mcpSteps = null, provider = 'auto', timeoutMs = 60000, staticScan = null, finalEvaluate = null, allowlist = [], canary = null, browser = null } = {}) {
  const gate = checkTargetAllowed(url, { allowlist, throwOnRefusal: true });
  if (canary) {
    const cdp = await recordSessionCdp({ url, actions, timeoutMs, staticScan, finalEvaluate, canary, browser });
    return { ...cdp, provider: 'cdp', fallbackReason: 'canary tracking is CDP-only (MCP has no addInitScript); ran on CDP', gate };
  }
  if ((provider === 'auto' || provider === 'mcp') && mcpSteps) {
    try {
      return await recordSessionMcp({ url, mcpSteps, timeoutMs, staticScan, finalEvaluate });
    } catch (err) {
      const mcpError = err.message;
      const cdp = await recordSessionCdp({ url, actions, timeoutMs, staticScan, finalEvaluate, browser });
      return { ...cdp, provider: 'cdp-fallback', fallbackReason: `MCP failed (${mcpError}); fell back to Playwright + CDP`, mcpError, gate };
    }
  }
  const reason = provider === 'cdp' ? 'provider cdp requested'
    : 'no MCP steps supplied (Playwright actions require CDP)';
  const cdp = await recordSessionCdp({ url, actions, timeoutMs, staticScan, finalEvaluate, browser });
  return { ...cdp, provider: 'cdp', fallbackReason: reason, gate };
}

// ---- v7 canary report ----
// Classifies what the canary reached in a session timeline:
//   exfiltration — taint sinks (storage / window.name / subresource /
//     fetch / …) and WILDCARD postMessage sends carrying the canary.
//   delivery — window.open carrying the canary to the popup (the flow
//     legitimately moving the credential to the landing page, not a leak).
//   receipts — message-listener invocations that received the canary.
// The value never appears in the report: id + sha-256 prefix only.
function canaryReport({ timeline, summary, canary }) {
  const c = (summary && summary.canary) || { observed: false, events: 0, sinks: [], sends: [], receipts: [], windows: [], sinkKinds: [] };
  const exfiltration = [
    ...c.sinks.filter((s) => s.sinkKind !== 'window.open').map((s) => ({ kind: 'taint-sink', ...s })),
    ...c.sends.filter((s) => s.wildcard).map((s) => ({ kind: 'send', sinkKind: 'postMessage-wildcard', ...s })),
  ];
  const delivery = [
    ...c.sinks.filter((s) => s.sinkKind === 'window.open').map((s) => ({ kind: 'taint-sink', ...s })),
    ...c.sends.filter((s) => !s.wildcard).map((s) => ({ kind: 'send', sinkKind: 'postMessage-addressed', ...s })),
  ];
  // Window graph: which windows saw the canary, and the popup/opener
  // edges between them (from the timeline's popup + send events).
  const popups = (timeline || []).filter((e) => e.kind === 'popup');
  const edges = [];
  for (const s of c.sends) edges.push({ from: s.frameUrl, to: s.wildcard ? '(any origin — wildcard)' : s.targetOrigin, kind: 'postMessage', tMs: s.tMs });
  for (const p of popups) edges.push({ from: p.openerUrl, to: p.url, kind: 'popup', tMs: p.tMs });
  return {
    canary: canary ? { id: canary.id, hash: canary.hash, length: canary.value ? canary.value.length : null } : null,
    observed: c.observed,
    events: c.events,
    exfiltration,
    delivery,
    receipts: c.receipts,
    windows: c.windows,
    edges,
    sinkKinds: c.sinkKinds,
    reachedWildcardSink: exfiltration.some((e) => e.kind === 'send' && e.wildcard),
    firstHitMs: c.firstHitMs,
    lastHitMs: c.lastHitMs,
  };
}

function formatCanary(report) {
  const lines = [`Canary ${report.canary ? report.canary.id : '(none)'} (sha256 ${report.canary ? report.canary.hash : '?'}, length ${report.canary ? report.canary.length : '?'}): observed=${report.observed} events=${report.events} exfiltration=${report.exfiltration.length} delivery=${report.delivery.length} receipts=${report.receipts.length}`];
  for (const e of report.exfiltration) lines.push(`  EXFIL ${e.sinkKind || e.kind} +${e.tMs}ms frame=${e.frameUrl} offsets=${JSON.stringify(e.offsets || [])}`);
  for (const e of report.delivery) lines.push(`  delivery ${e.sinkKind || e.kind} +${e.tMs}ms frame=${e.frameUrl}`);
  for (const r of report.receipts) lines.push(`  receipt +${r.tMs}ms origin=${r.origin} frame=${r.frameUrl}`);
  for (const w of report.windows) lines.push(`  window saw canary: ${w}`);
  for (const e of report.edges) lines.push(`  edge ${e.kind}: ${e.from} -> ${e.to}`);
  return lines.join('\n');
}

module.exports = {
  buildTimeline, formatTimeline, validationOutcomeForInvoke, expectedOriginsForListener,
  recordSession, recordSessionCdp, recordSessionMcp, canaryReport, formatCanary,
};
