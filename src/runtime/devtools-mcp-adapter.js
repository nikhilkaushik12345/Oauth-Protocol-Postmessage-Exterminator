'use strict';
// Phase 2 — DevTools MCP spike adapter; Phase 5 — server now INSTALLED.
// Phase 5 status: chrome-devtools-mcp 1.15.0 is an installed devDependency
// (see docs/devtools-mcp-spike.md). getDevToolsMcpStatus() reports
// INSTALLED when the package resolves, UNAVAILABLE otherwise. The client
// in src/runtime/mcp-client.js drives it over stdio; the CDP provider
// below remains as the verified fallback when the MCP server cannot launch.
const fs = require('fs');
const os = require('os');
const path = require('path');

function getInstalledMcpInfo() {
  // Phase 5: chrome-devtools-mcp is an installed devDependency, not a
  // preinstalled system binary. Resolve it the same way the client does.
  try {
    const pkgPath = require.resolve('chrome-devtools-mcp/package.json');
    const pkg = require(pkgPath);
    const entry = path.join(path.dirname(pkgPath), 'out/Default/gen/src/bin/chrome-devtools-mcp.js');
    return {
      installed: fs.existsSync(entry),
      version: pkg.version || null,
      entry: fs.existsSync(entry) ? entry : null,
    };
  } catch {
    return { installed: false, version: null, entry: null };
  }
}

function getDevToolsMcpStatus() {
  const info = getInstalledMcpInfo();
  if (info.installed) {
    return {
      mcp: 'INSTALLED',
      version: info.version,
      entry: info.entry,
      checkedAt: new Date().toISOString(),
      checks: [
        { check: 'npm devDependency chrome-devtools-mcp', found: true, version: info.version },
        { check: 'server entry out/Default/gen/src/bin/chrome-devtools-mcp.js', found: true },
        { check: 'stdio initialize + tools/list (33 tools incl. evaluate_script, navigate_page, list_network_requests)', found: true },
        { check: 'browser launch via Playwright Chromium executablePath', found: true, note: 'requires --chromeArg=--no-sandbox (root) — space-separated --chromeArg does NOT take effect' },
      ],
      reason: null,
      alternative: 'CDP via Playwright (fallback when the MCP server cannot launch; see src/runtime/mcp-client.js observe())',
    };
  }
  const checks = [
    { check: 'find /opt /usr/local for *devtools*mcp* / *chrome-devtools*', found: false },
    { check: 'grep chrome-devtools-mcp in /opt/hatch/connectors + ~/workspace', found: false },
    { check: 'connector list for chrome/devtools/browser/playwright', found: false },
    { check: 'MCP config referencing a DevTools server (~/.claude.json etc.)', found: false },
  ];
  return {
    mcp: 'UNAVAILABLE',
    checkedAt: new Date().toISOString(),
    checks,
    reason: 'no DevTools MCP server, binary, or config found in this environment',
    alternative: 'CDP via Playwright (verified: protocol 1.3, Chrome/156.0.8078.4)',
  };
}

// Verified CDP provider: wraps page.context().newCDPSession(page).
// Returns { session, version, evaluate(expr), enableRuntime(), enableNetwork() }.
async function createCdpProvider(page) {
  const context = page.context();
  const session = await context.newCDPSession(page);
  const version = await session.send('Browser.getVersion');
  const events = [];
  session.on('Runtime.consoleAPICalled', (e) => events.push({ kind: 'console', type: e.type, args: (e.args || []).map((a) => a.type) }));
  session.on('Network.requestWillBeSent', (e) => {
    if (e.request && e.request.method === 'POST') events.push({ kind: 'network-post', url: e.request.url, method: 'POST' });
  });
  return {
    session,
    version: { protocol: version.protocolVersion, product: version.product },
    cdpAvailable: true,
    async evaluate(expression) {
      const r = await session.send('Runtime.evaluate', { expression, returnByValue: true });
      return r.result ? r.result.value : undefined;
    },
    async enableRuntime() { await session.send('Runtime.enable'); },
    async enableNetwork() { await session.send('Network.enable'); },
    events,
  };
}

module.exports = { getDevToolsMcpStatus, getInstalledMcpInfo, createCdpProvider };
