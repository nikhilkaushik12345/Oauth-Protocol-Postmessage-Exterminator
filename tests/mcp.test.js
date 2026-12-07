'use strict';
// Phase 5 — chrome-devtools-mcp tests (localhost synthetic pages only).
// (a) The installed MCP server launches over stdio and tools/list includes
//     evaluate_script + navigate_page. If the server cannot launch in this
//     environment the test SKIPS with a clear message — it never fakes a pass.
// (b) mcp-client can evaluate 1+1 on a localhost page and list network
//     requests, redacted. If MCP is unavailable the observation falls back
//     to the CDP provider and the test asserts the fallback ran honestly
//     (provider === 'cdp-fallback' with an mcpError recorded), not that
//     MCP ran.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer } = require('../src/runtime/server');
const { McpClient, observe, resolveServerEntry, REQUIRED_TOOLS } = require('../src/runtime/mcp-client');
const { getDevToolsMcpStatus } = require('../src/runtime/devtools-mcp-adapter');

let srv;
test.before(async () => { srv = await startServer(0); });
test.after(async () => { if (srv) srv.server.close(); });

test('MCP server launches over stdio; tools/list includes evaluate_script + navigate_page', { timeout: 90000 }, async (t) => {
  if (!resolveServerEntry()) {
    t.skip('chrome-devtools-mcp is not installed (require.resolve failed) — run npm install');
    return;
  }
  const client = new McpClient();
  let hello;
  try {
    hello = await client.start();
  } catch (e) {
    t.skip(`MCP server could not launch in this environment: ${e.message}`);
    return;
  }
  try {
    assert.equal(client.serverInfo && client.serverInfo.name, 'chrome_devtools', `serverInfo.name is chrome_devtools, got ${JSON.stringify(client.serverInfo)}`);
    assert.ok(hello.toolCount >= 30, `server exposes a full tool set, got ${hello.toolCount} tools`);
    for (const name of REQUIRED_TOOLS) {
      assert.ok(client.hasTool(name), `tools/list includes ${name}; tools were: ${client.toolNames().join(', ')}`);
    }
    // No tool name is asserted that was not in the server's own list.
    assert.ok(client.hasTool('list_console_messages'), 'tools/list includes list_console_messages');
    assert.ok(client.hasTool('take_snapshot'), 'tools/list includes take_snapshot');
  } finally {
    client.close();
  }
});

test('mcp-client evaluates 1+1 on a localhost page and lists network requests (redacted)', { timeout: 120000 }, async () => {
  const url = `${srv.baseUrl}/rt1-parent.html`;
  const obs = await observe({ url, expression: '1+1' });
  // The provider actually used is recorded per run — never assumed.
  assert.ok(obs.provider === 'mcp' || obs.provider === 'cdp-fallback', `provider recorded, got ${obs.provider}`);
  if (obs.provider === 'cdp-fallback') {
    assert.ok(typeof obs.mcpError === 'string' && obs.mcpError.length > 0, 'CDP fallback records the MCP failure that caused it');
  } else {
    assert.ok(obs.toolCount >= 30, `MCP run reports toolCount, got ${obs.toolCount}`);
    assert.ok(Number.isInteger(obs.pageId), `MCP run reports a pageId, got ${obs.pageId}`);
  }
  assert.equal(obs.evaluateResult, 2, `evaluate 1+1 returns 2 via ${obs.provider}, got ${JSON.stringify(obs.evaluateResult)}`);
  assert.ok(Array.isArray(obs.networkRequests) && obs.networkRequests.length >= 1,
    `network requests listed via ${obs.provider}, got ${JSON.stringify(obs.networkRequests)}`);
  assert.ok(obs.networkRequests.some((r) => r.url === url && r.method === 'GET' && r.status === 200),
    `page document request recorded, got ${JSON.stringify(obs.networkRequests)}`);
  // Redaction: entries carry metadata only — no headers, no bodies.
  for (const r of obs.networkRequests) {
    assert.deepEqual(Object.keys(r).sort(), ['method', 'resourceType', 'status', 'url'],
      `network entry is metadata-only, got keys ${Object.keys(r).join(',')}`);
  }
  assert.ok(!JSON.stringify(obs.networkRequests).includes('SYNTHETIC_CODE'), 'no raw token values in network observations');
});

test('adapter status reports INSTALLED with the installed version', { timeout: 10000 }, async () => {
  const status = getDevToolsMcpStatus();
  assert.equal(status.mcp, 'INSTALLED', `adapter reports INSTALLED, got ${JSON.stringify(status)}`);
  assert.equal(status.version, '1.15.0', `adapter reports installed version 1.15.0, got ${status.version}`);
});

test('observe() rejects non-localhost URLs (scope guard)', { timeout: 10000 }, async () => {
  await assert.rejects(
    observe({ url: 'https://example.com/', expression: '1+1' }),
    /only localhost URLs are allowed/,
    'non-localhost URL is refused before any browser launches',
  );
});
