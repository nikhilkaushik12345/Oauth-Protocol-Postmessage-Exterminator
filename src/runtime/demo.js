'use strict';
// v6 — demo-flow driver: runs each synthetic OAuth flow (localhost only)
// through the universal tracer and the lifecycle tracer, and returns the
// timeline + lifecycle + exact counts. Used by `node src/index.js demo`
// and by tests/v6.test.js.
const path = require('path');
const { startDemoServer, DEMO_DIR } = require('./demo-oauth/server');
const { recordSession } = require('./tracer');
const { scanDirectory } = require('../scan');
const { traceLifecycle } = require('../lifecycle-trace');
const { detectRuntimeLeaks, stitchTaint } = require('../taint');

// Static-scan directory per flow, for per-flow taint attribution (the
// demo-dir scan covers all flows; leaks are filtered to the flow's dir).
const FLOW_DIRS = {
  popup: 'popup/',
  redirect: 'redirect/',
  iframe: 'iframe/',
  'taint-safe': 'taint/safe/',
  'taint-leak': 'taint/leak/',
  'dirty-safe': 'dirty/safe/',
  'dirty-leak': 'dirty/leak/',
  crosswindow: 'crosswindow/',
};

const FLOWS = {
  popup: {
    url: '/popup/parent.html',
    actions: async (page) => {
      await page.click('#start');
      await page.waitForTimeout(2500);
    },
    mcpSteps: [
      { evaluate: "document.getElementById('start').click()", waitMs: 2500 },
    ],
    finalEvaluate: 'window.__session === \'active\'',
    expected: { sends: 2, invokes: 2, listenersRegistered: 2, popups: 1, networkPosts: 1 },
  },
  redirect: {
    url: '/redirect/start.html',
    actions: async (page) => {
      await page.click('#login');
      await page.waitForTimeout(2500);
    },
    mcpSteps: [
      { evaluate: "document.getElementById('login').click()", waitMs: 2500 },
    ],
    finalEvaluate: 'sessionStorage.getItem(\'demo-session\') === \'active\'',
    expected: { sends: 0, invokes: 0, listenersRegistered: 0, networkPosts: 1 },
  },
  iframe: {
    url: '/iframe/parent.html',
    actions: async (page) => {
      await page.click('#start');
      await page.waitForTimeout(2200);
    },
    mcpSteps: [
      { evaluate: "document.getElementById('start').click()", waitMs: 2200 },
    ],
    finalEvaluate: 'window.__session === \'active\'',
    expected: { sends: 1, invokes: 1, listenersRegistered: 1, networkPosts: 0 },
  },
  'taint-safe': {
    url: '/taint/safe/parent.html',
    actions: async (page) => {
      await page.click('#start');
      await page.waitForTimeout(2200);
    },
    mcpSteps: [
      { evaluate: "document.getElementById('start').click()", waitMs: 2200 },
    ],
    finalEvaluate: 'window.__session === \'active\'',
    expected: { sends: 1, invokes: 1, listenersRegistered: 1, networkPosts: 0, staticLeaks: 0, runtimeLeaks: 0 },
  },
  'taint-leak': {
    url: '/taint/leak/parent.html',
    actions: async (page) => {
      await page.click('#start');
      await page.waitForTimeout(2200);
    },
    mcpSteps: [
      { evaluate: "document.getElementById('start').click()", waitMs: 2200 },
    ],
    finalEvaluate: 'window.__session === \'active\'',
    expected: { sends: 2, invokes: 2, listenersRegistered: 1, networkPosts: 0, staticLeaks: 4, runtimeLeaks: 5 },
  },
  'dirty-safe': {
    url: '/dirty/safe/attacker.html',
    actions: async (page) => {
      await page.click('#start');
      await page.waitForTimeout(2600);
    },
    mcpSteps: [
      { evaluate: "document.getElementById('start').click()", waitMs: 2600 },
    ],
    finalEvaluate: 'window.__checked === true && window.__leaked !== true',
    expected: { sends: 2, invokes: 2, listenersRegistered: 2, popups: 1, networkPosts: 0, staticLeaks: 0, runtimeLeaks: 0 },
  },
  'dirty-leak': {
    url: '/dirty/leak/attacker.html',
    actions: async (page) => {
      await page.click('#start');
      await page.waitForTimeout(2600);
    },
    mcpSteps: [
      { evaluate: "document.getElementById('start').click()", waitMs: 2600 },
    ],
    finalEvaluate: 'window.__session === \'active\'',
    expected: { sends: 2, invokes: 2, listenersRegistered: 2, popups: 1, networkPosts: 0, staticLeaks: 4, runtimeLeaks: 4 },
  },
  // v10: cross-window flow — window.name + storage round-trip + two
  // wildcard sends, all observable live in the taint timeline.
  crosswindow: {
    url: '/crosswindow/parent.html',
    actions: async (page) => {
      await page.click('#start');
      await page.waitForTimeout(2500);
    },
    mcpSteps: [
      { evaluate: "document.getElementById('start').click()", waitMs: 2500 },
    ],
    finalEvaluate: 'window.__session === \'active\'',
    expected: { sends: 2, invokes: 2, listenersRegistered: 1, popups: 1, networkPosts: 0 },
  },
};

async function runFlow(flow, { provider = 'auto', server = null } = {}) {
  if (!FLOWS[flow]) throw new Error(`unknown demo flow: ${flow} (known: ${Object.keys(FLOWS).join(', ')})`);
  const cfg = FLOWS[flow];
  const ownServer = !server;
  const srv = server || await startDemoServer(0);
  try {
    const staticScan = scanDirectory(DEMO_DIR);
    const session = await recordSession({
      url: `${srv.baseUrl}${cfg.url}`,
      actions: cfg.actions,
      mcpSteps: cfg.mcpSteps,
      provider,
      staticScan,
      finalEvaluate: cfg.finalEvaluate,
    });
    const flowDir = FLOW_DIRS[flow] || '';
    const lifecycle = traceLifecycle({
      flow, timeline: session.timeline, summary: session.summary,
      sessionValue: session.sessionValue, staticScan,
      staticExchanges: (staticScan.exchanges || []).filter((ex) => String(ex.file || '').includes(flowDir)),
      runtimeLeaks: detectRuntimeLeaks({ timeline: session.timeline, staticScan }),
      sessionCookies: require('../exchange').sessionFromRuntime({ timeline: session.timeline }),
    });
    // Taint: static leaks for this flow's directory + runtime leaks from
    // the taint timeline + the stitched static↔runtime graph.
    const staticLeaks = (staticScan.taintLeaks || []).filter((l) => String(l.file || '').includes(flowDir));
    const runtimeLeaks = detectRuntimeLeaks({ timeline: session.timeline, staticScan });
    const stitched = stitchTaint({ staticTaint: { leaks: staticLeaks, sinks: [] }, timeline: session.timeline, staticScan });
    const taint = {
      staticLeaks, runtimeLeaks, stitched,
      summary: {
        staticLeaks: staticLeaks.length, runtimeLeaks: runtimeLeaks.length,
        stitchedSends: stitched.summary.stitchedSends,
        stitchedReceipts: stitched.summary.stitchedReceipts,
        gaps: stitched.summary.gaps,
      },
    };
    return {
      flow, provider: session.provider, fallbackReason: session.fallbackReason || null,
      baseUrl: srv.baseUrl, staticScan, session,
      timeline: session.timeline, summary: session.summary,
      lifecycle, sessionObserved: session.sessionValue === true,
      taint,
      expected: cfg.expected,
    };
  } finally {
    if (ownServer) srv.server.close();
  }
}

async function runAllFlows({ provider = 'auto' } = {}) {
  const out = {};
  for (const flow of Object.keys(FLOWS)) out[flow] = await runFlow(flow, { provider });
  return out;
}

module.exports = { FLOWS, runFlow, runAllFlows, DEMO_DIR };
