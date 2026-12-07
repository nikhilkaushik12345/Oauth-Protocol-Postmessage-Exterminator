'use strict';
// v7 — canary tracer demo runner.
//
// Injects a unique synthetic credential (CANARY_<32 hex>) into the Dirty
// Dance demo OAuth flow (dirty-leak vs dirty-safe) and reports, per
// canary, which sinks it reached — with timestamps, character offsets
// and the window graph. The canary value itself never leaves the page:
// the report carries the canary id + sha-256 prefix only (see
// src/runtime/tracer.js canaryReport and src/runtime/recorder.js).
//
// Scope: localhost demo only, CDP provider (the DevTools MCP path has no
// addInitScript, so it cannot inject the canary into every frame).
const crypto = require('crypto');
const { startDemoServer } = require('./demo-oauth/server');
const { recordSession, canaryReport, formatCanary } = require('./tracer');

const CANARY_FLOWS = {
  'dirty-leak': {
    attackerPath: '/dirty/leak/attacker.html',
    finalEvaluate: 'window.__session === \'active\'',
    expected: { exfiltrationKinds: ['localStorage', 'window.name', 'subresource-url', 'postMessage-wildcard'], reachedWildcardSink: true },
  },
  'dirty-safe': {
    attackerPath: '/dirty/safe/attacker.html',
    finalEvaluate: 'window.__checked === true && window.__leaked !== true',
    expected: { exfiltrationKinds: [], reachedWildcardSink: false },
  },
};

function generateCanary() {
  const value = `CANARY_${crypto.randomBytes(16).toString('hex')}`;
  const id = `canary-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
  return { id, value, hash: crypto.createHash('sha256').update(value).digest('hex').slice(0, 16) };
}

async function runCanaryFlow({ flow = 'dirty-leak', canary = null, provider = 'cdp', server = null } = {}) {
  if (!CANARY_FLOWS[flow]) throw new Error(`unknown canary flow: ${flow} (known: ${Object.keys(CANARY_FLOWS).join(', ')})`);
  const cfg = CANARY_FLOWS[flow];
  const c = canary || generateCanary();
  const ownServer = !server;
  const srv = server || await startDemoServer(0);
  try {
    const url = `${srv.baseUrl}${cfg.attackerPath}?canary=${encodeURIComponent(c.value)}`;
    const session = await recordSession({
      url, provider,
      canary: { value: c.value, id: c.id },
      actions: async (page) => {
        await page.click('#start');
        await page.waitForTimeout(2600);
      },
      finalEvaluate: cfg.finalEvaluate,
    });
    const report = canaryReport({ timeline: session.timeline, summary: session.summary, canary: c });
    const exfiltrationKinds = [...new Set(report.exfiltration.map((e) => e.sinkKind))].sort();
    return {
      flow, provider: session.provider, baseUrl: srv.baseUrl,
      canary: { id: c.id, hash: c.hash, length: c.value.length },
      report,
      exfiltrationKinds,
      reachedWildcardSink: report.reachedWildcardSink,
      sessionObserved: session.sessionValue === true,
      expected: cfg.expected,
      timeline: session.timeline,
      summary: session.summary,
    };
  } finally {
    if (ownServer) srv.server.close();
  }
}

async function runAllCanaryFlows({ provider = 'cdp', server = null } = {}) {
  const out = {};
  for (const flow of Object.keys(CANARY_FLOWS)) out[flow] = await runCanaryFlow({ flow, provider, server });
  return out;
}

module.exports = { CANARY_FLOWS, generateCanary, runCanaryFlow, runAllCanaryFlows, canaryReport, formatCanary };
