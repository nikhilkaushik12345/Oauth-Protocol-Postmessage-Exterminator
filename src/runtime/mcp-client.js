'use strict';
// Phase 5 — chrome-devtools-mcp client (stdio JSON-RPC) + CDP fallback.
//
// The server is the installed devDependency `chrome-devtools-mcp` 1.15.0
// (see docs/devtools-mcp-spike.md for the verified install + tool list).
// It is driven over stdio with newline-delimited JSON-RPC 2.0. Tool names
// and argument shapes are taken ONLY from the installed server's own
// tools/list output (verified 2026-12-07); nothing is invented.
//
// Environment facts that shape this client (all verified, not assumed):
// - No stable Chrome exists in this VM; the Playwright Chromium binary at
//   ~/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome is used via
//   --executablePath.
// - The agent runs as root and Chrome refuses to start as root unless
//   --no-sandbox is passed. The server forwards extra Chrome args only via
//   the `--chromeArg=<arg>` (equals) form — the space-separated form
//   `--chromeArg --no-sandbox` was verified NOT to take effect (same
//   "Chrome failed to start ... running as root" error). So the client
//   always passes `--chromeArg=--no-sandbox` (plus --disable-dev-shm-usage).
// - list_pages / new_page return human-readable text ("## Pages\n1: ..."),
//   not JSON — pageId is parsed from that text.
// - If the MCP server cannot launch (or any step fails), the client falls
//   back to the verified Playwright + CDP provider (src/runtime/
//   devtools-mcp-adapter.js createCdpProvider + recorder.findChromiumExecutable)
//   and records which provider was actually used per run.
//
// Scope: localhost synthetic pages ONLY (src/runtime/server.js pages).
// observe() rejects any URL that is not http://127.0.0.1:* or
// http://localhost:*. No live sites, no Gmail, no real tokens.
// Observations are redacted: network entries keep url + method + status +
// resourceType only — never headers or bodies. evaluate() results are
// passed through redactSnippet (long token-like strings are replaced by
// a hash marker).
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { redactSnippet } = require('../redact');
const { findChromiumExecutable } = require('./recorder');
const { createCdpProvider } = require('./devtools-mcp-adapter');

const MCP_PACKAGE = 'chrome-devtools-mcp';
const MCP_VERSION = '1.15.0'; // installed devDependency; re-check with npm ls
const REQUIRED_TOOLS = ['evaluate_script', 'navigate_page', 'list_network_requests'];
const LOCALHOST_RE = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//;

function resolveServerEntry() {
  try {
    const pkgPath = require.resolve(`${MCP_PACKAGE}/package.json`);
    const bin = path.join(path.dirname(pkgPath), 'out/Default/gen/src/bin/chrome-devtools-mcp.js');
    return fs.existsSync(bin) ? bin : null;
  } catch {
    return null;
  }
}

function parsePagesText(text) {
  // Format observed from the real server (1.15.0):
  //   ## Pages\n1: about:blank\n2: http://127.0.0.1:PORT/rt1-parent.html [selected]
  // A page whose URL changed after navigation (e.g. history.replaceState
  // scrubbing a credential off the URL — the Dirty Dance safe case) is
  // shown as a truncated display URL plus the CURRENT url in parens:
  //   2: 127.0.0.1:PORT/dirty/safe/error.html?code=SYNT... (http://127.0.0.1:PORT/dirty/safe/error.html) [selected]
  // The parenthesised url is the page's actual location.href — use it.
  // (Before this fix the regex required the line to end with the url, so
  // every replaceState'd page was silently dropped from the list: the
  // safe dirty-dance popup was invisible to the MCP tracer while the leak
  // popup — same shape, no replaceState — was listed.)
  const pages = [];
  for (const line of String(text || '').split('\n')) {
    const m = line.match(/^(\d+):\s+(\S+)(?:\s+\((https?:\/\/[^)]+)\))?(?:\s+\[selected\])?\s*$/);
    if (!m) continue;
    let url = m[3] || m[2];
    if (!/^https?:\/\//.test(url) && /^[\w.-]+:\d+\//.test(url)) url = `http://${url}`;
    pages.push({ pageId: Number(m[1]), url, selected: line.includes('[selected]') });
  }
  return pages;
}

function toolText(result) {
  const content = (result && result.content) || [];
  return content.filter((c) => c.type === 'text').map((c) => c.text || '').join('\n');
}

function parseToolJson(text) {
  const t = String(text || '').trim();
  // evaluate_script wraps the value in a fenced block (observed 1.15.0):
  //   Script ran on page and returned:\n```json\n2\n```
  const fence = t.match(/```json\s*([\s\S]*?)```/);
  const body = (fence ? fence[1] : t).trim();
  try { return JSON.parse(body); } catch { return body; }
}

// Parse the text-table form of list_network_requests (observed 1.15.0):
//   ## Network requests\nShowing 1-3 of 3 (Page 1 of 1).\nreqid=1 GET http://127.0.0.1:PORT/rt1-parent.html [200]
function parseNetworkText(text) {
  const entries = [];
  for (const line of String(text || '').split('\n')) {
    const m = line.match(/^reqid=(\d+)\s+(\w+)\s+(\S+)\s+\[(\d+)\]/);
    if (m) entries.push({ reqid: Number(m[1]), method: m[2], url: m[3], status: Number(m[4]), resourceType: null });
  }
  return entries;
}

function redactNetworkRequests(entries) {
  // Keep metadata only: url + method + status + resourceType. Drop
  // headers, bodies, timing, and anything else the server returns.
  return (entries || []).map((e) => ({
    url: redactSnippet(String(e.url || '')),
    method: e.method || null,
    status: e.status != null ? e.status : null,
    resourceType: e.resourceType || null,
  }));
}

class McpLaunchError extends Error {
  constructor(message) { super(message); this.name = 'McpLaunchError'; }
}

// ---- stdio JSON-RPC client for one chrome-devtools-mcp server process ----
class McpClient {
  constructor(opts = {}) {
    this.timeoutMs = opts.timeoutMs || 60000;
    this.executablePath = opts.executablePath || findChromiumExecutable();
    this.serverEntry = opts.serverEntry || resolveServerEntry();
    // Extra Chrome flags, each passed as --chromeArg=<flag>. v6: the
    // tracer passes --disable-popup-blocking so a synthetic evaluate_script
    // click (no user activation) can still open the demo popup.
    this.chromeArgs = opts.chromeArgs || [];
    this.child = null;
    this.nextId = 1;
    this.pending = new Map();
    this.buf = '';
    this.serverInfo = null;
    this.tools = null;
    this.stderr = '';
  }

  async start() {
    if (!this.serverEntry) {
      throw new McpLaunchError(`${MCP_PACKAGE} is not installed (require.resolve failed); cannot spawn the MCP server`);
    }
    if (!this.executablePath || !fs.existsSync(this.executablePath)) {
      throw new McpLaunchError(`no Chromium executable found at ${this.executablePath}; MCP server cannot launch a browser`);
    }
    const args = [
      this.serverEntry,
      '--headless', '--isolated',
      '--executablePath', this.executablePath,
      '--no-usage-statistics',
      // Equals form is REQUIRED: space-separated --chromeArg did not reach Chrome (verified).
      '--chromeArg=--no-sandbox',
      '--chromeArg=--disable-dev-shm-usage',
      ...this.chromeArgs.map((a) => `--chromeArg=${a}`),
    ];
    this.child = spawn(process.execPath, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.stdout.on('data', (d) => this._onData(d));
    this.child.stderr.on('data', (d) => { this.stderr += d.toString(); });
    this.child.on('error', (err) => {
      for (const [, p] of this.pending) p.reject(new McpLaunchError(`MCP server process error: ${err.message}`));
      this.pending.clear();
    });
    this.child.on('exit', (code) => {
      for (const [, p] of this.pending) p.reject(new McpLaunchError(`MCP server exited (code ${code}) before replying; stderr tail: ${this.stderr.slice(-500)}`));
      this.pending.clear();
    });
    let init;
    try {
      init = await this._request('initialize', {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'oauth-postmessage-platform', version: '2.0.0' },
      });
    } catch (e) {
      this.close();
      throw new McpLaunchError(`MCP initialize failed: ${e.message}`);
    }
    this.serverInfo = (init.result && init.result.serverInfo) || null;
    this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    const list = await this._request('tools/list', {});
    this.tools = ((list.result && list.result.tools) || []).map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema }));
    return { serverInfo: this.serverInfo, toolCount: this.tools.length, toolNames: this.tools.map((t) => t.name) };
  }

  _onData(data) {
    this.buf += data.toString();
    let idx;
    while ((idx = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, idx).trim();
      this.buf = this.buf.slice(idx + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; } // skip non-JSON stdout lines
      if (msg.id != null && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(`MCP error ${msg.error.code}: ${msg.error.message}`));
        else p.resolve(msg);
      }
      // Notifications (no id) are ignored.
    }
  }

  _request(method, params) {
    if (!this.child || this.child.exitCode != null) return Promise.reject(new McpLaunchError('MCP server process is not running'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`timeout (${this.timeoutMs}ms) waiting for MCP ${method}`));
      }, this.timeoutMs);
      this.pending.set(id, {
        resolve: (m) => { clearTimeout(timer); resolve(m); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      this.child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }

  toolNames() { return (this.tools || []).map((t) => t.name); }

  hasTool(name) { return this.toolNames().includes(name); }

  async callTool(name, args) {
    const res = await this._request('tools/call', { name, arguments: args || {} });
    const result = res.result || {};
    if (result.isError) throw new Error(`tool ${name} returned isError: ${toolText(result).slice(0, 500)}`);
    return result;
  }

  async listPages() {
    const text = toolText(await this.callTool('list_pages', {}));
    return parsePagesText(text);
  }

  async newPage(url) {
    const text = toolText(await this.callTool('new_page', { url }));
    const pages = parsePagesText(text);
    const selected = pages.find((p) => p.selected) || pages[pages.length - 1];
    if (!selected) throw new Error(`new_page did not report a page id; server text: ${text.slice(0, 300)}`);
    return selected;
  }

  async navigate(pageId, url) {
    await this.callTool('navigate_page', { pageId, type: 'url', url });
    return { pageId, url };
  }

  async evaluate(pageId, fnSource) {
    const text = toolText(await this.callTool('evaluate_script', { pageId, function: fnSource }));
    return parseToolJson(redactSnippet(text));
  }

  async listNetworkRequests(pageId) {
    const text = toolText(await this.callTool('list_network_requests', { pageId }));
    // 1.15.0 returns a text table (see parseNetworkText); accept a JSON
    // array as well in case a later version changes the format.
    let entries = parseNetworkText(text);
    if (!entries.length) {
      const parsed = parseToolJson(text);
      if (Array.isArray(parsed)) entries = parsed;
      else if (parsed && Array.isArray(parsed.requests)) entries = parsed.requests;
    }
    return redactNetworkRequests(entries);
  }

  async listConsoleMessages(pageId) {
    const text = toolText(await this.callTool('list_console_messages', { pageId }));
    return redactSnippet(text);
  }

  close() {
    if (this.child && this.child.exitCode == null) {
      try { this.child.kill('SIGTERM'); } catch { /* already gone */ }
      setTimeout(() => { try { this.child.kill('SIGKILL'); } catch { /* gone */ } }, 3000).unref?.();
    }
    this.child = null;
  }
}

// ---- CDP fallback provider (same observation shape as the MCP path) ----
async function createCdpFallback({ url, expression }) {
  const { chromium } = require('playwright-core');
  const executablePath = findChromiumExecutable();
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const networkRequests = [];
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on('request', (req) => networkRequests.push({ url: req.url(), method: req.method(), status: null, resourceType: req.resourceType() }));
    page.on('response', (res) => {
      const hit = networkRequests.find((r) => r.url === res.url() && r.status == null);
      if (hit) hit.status = res.status();
    });
    // v7: domcontentloaded, not 'load' — see tracer.js: a pending
    // third-party subresource to an unresolvable host stalls load ~30 s.
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const cdp = await createCdpProvider(page);
    const raw = await cdp.evaluate(expression);
    return {
      provider: 'cdp-fallback',
      fallbackReason: 'MCP server unavailable; used Playwright + CDP',
      evaluateResult: typeof raw === 'string' ? redactSnippet(raw) : raw,
      networkRequests: redactNetworkRequests(networkRequests),
    };
  } finally {
    await browser.close();
  }
}

// ---- High-level observation: localhost only, MCP preferred, CDP fallback ----
async function observe({ url, expression = '1+1', timeoutMs = 60000 } = {}) {
  if (!LOCALHOST_RE.test(String(url || ''))) {
    throw new Error(`observe() scope: only localhost URLs are allowed, got ${url}`);
  }
  const client = new McpClient({ timeoutMs });
  try {
    const hello = await client.start();
    const missing = REQUIRED_TOOLS.filter((t) => !client.hasTool(t));
    if (missing.length) throw new Error(`MCP server is missing required tools: ${missing.join(', ')} (server returned ${hello.toolCount} tools)`);
    const page = await client.newPage(url);
    const evaluateResult = await client.evaluate(page.pageId, `() => (${expression})`);
    const networkRequests = await client.listNetworkRequests(page.pageId);
    return {
      provider: 'mcp',
      server: client.serverInfo,
      toolCount: hello.toolCount,
      pageId: page.pageId,
      url,
      evaluateResult,
      networkRequests,
    };
  } catch (err) {
    client.close();
    // Fall back to the verified CDP provider; record which provider ran.
    const fb = await createCdpFallback({ url, expression });
    fb.mcpError = err.message;
    return fb;
  } finally {
    client.close();
  }
}

module.exports = {
  McpClient, McpLaunchError, observe, createCdpFallback,
  parsePagesText, redactNetworkRequests, resolveServerEntry,
  MCP_PACKAGE, MCP_VERSION, REQUIRED_TOOLS,
};
