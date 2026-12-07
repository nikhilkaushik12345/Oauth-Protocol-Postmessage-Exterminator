# Chrome DevTools MCP spike — Phase 2 verdict + Phase 5 install (2026-12-07)

## Question
Does a Chrome DevTools MCP server exist in this environment, with real
tools/schemas we can build an adapter on? The master prompt requires:
inspect the ACTUAL installed tools first, never invent tool names.

## Phase 2 checks (2026-12-07, preinstalled search)
- `find /opt /usr/local -iname "*devtools*mcp*" -o -iname "*chrome-devtools*"` —
  no matches outside Playwright's own bundled `crDevTools.js` (an internal
  Playwright file, not an MCP server).
- `grep -ri "chrome-devtools-mcp|devtools-mcp" /opt/hatch/connectors/ ~/workspace`
  (md/json/yaml) — no matches.
- `ls /opt/hatch/connectors/ | grep -i chrome|devtools|browser|playwright` —
  no matches. `ls /opt/hatch/bin` — no devtools-mcp binary.
- No `~/.claude.json`, no MCP config file referencing a DevTools server
  was found in this environment.

## Phase 2 verdict (superseded by Phase 5)
**No Chrome DevTools MCP server, binary, or config existed as a
preinstalled component. Status at the time: UNAVAILABLE (gap, not a
failure of the platform).** No MCP tool name, argument, or capability
was claimed in this project.

## Phase 5 verdict — INSTALLED VIA NPM (2026-12-07)
**`chrome-devtools-mcp` 1.15.0 is now installed as a devDependency**
(`npm install --save-dev chrome-devtools-mcp`, Node v24.22.1, npm 10.9.4;
`package.json` devDependencies: `"chrome-devtools-mcp": "^1.15.0"`).
Entry point verified on disk:
`node_modules/chrome-devtools-mcp/out/Default/gen/src/bin/chrome-devtools-mcp.js`
(also exposed as `node_modules/.bin/chrome-devtools-mcp`).
`npx -y chrome-devtools-mcp@latest --help` exits 0. There is still NO
stable Chrome at `/opt/google/chrome/chrome`; the server is launched
against the Playwright Chromium binary
`~/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`
(chrome-linux64, NOT chrome-linux).

## Phase 5 launch evidence (stdio — works)
Spawned as a stdio MCP server and driven with newline-delimited
JSON-RPC 2.0 (`initialize` → `notifications/initialized` →
`tools/list` → `tools/call`):
- `initialize` returned
  `serverInfo: { name: "chrome_devtools", title: "Chrome DevTools MCP server", version: "1.15.0" }`,
  protocol `2024-11-05`, capabilities `{ logging: {}, tools: { listChanged: true } }`.
- `tools/list` returned **33 tools** (verbatim, in server order):
  `click, close_page, drag, emulate, evaluate_script, fill, fill_form,
  get_console_message, get_css_styles, get_network_request, handle_dialog,
  hover, lighthouse_audit, list_console_messages, list_network_requests,
  list_pages, navigate_page, new_page, performance_analyze_insight,
  performance_start_trace, performance_stop_trace, press_key, resize_page,
  screencast_start, screencast_stop, select_page, set_logpoints,
  take_heapsnapshot, take_screenshot, take_snapshot, type_text,
  upload_file, wait_for`.
  No tool name in this project is asserted beyond this list.
- Full flow verified against a localhost synthetic page
  (`src/runtime/server.js` rt1-parent.html): `new_page` navigated to it,
  `evaluate_script` with `() => 1+1` returned `2`, `evaluate_script`
  with `() => document.title` returned `""`, `list_network_requests`
  returned the page + iframe + favicon requests, `list_console_messages`
  returned the favicon 404. All through the MCP server, no CDP fallback.
- Response formats observed from the real server (1.15.0), not assumed:
  - `list_pages` / `new_page` return human-readable text, not JSON:
    `## Pages\n1: about:blank\n2: http://127.0.0.1:PORT/rt1-parent.html [selected]`.
    pageId is the leading number.
  - `evaluate_script` returns text wrapping the value in a fenced block:
    `Script ran on page and returned:\n```json\n2\n```\n`.
  - `list_network_requests` returns a text table:
    `## Network requests\nShowing 1-3 of 3 (Page 1 of 1).\nreqid=1 GET http://127.0.0.1:PORT/rt1-parent.html [200]`.
  - Argument schemas verified from the server's own `inputSchema`:
    every page-scoped tool requires `pageId` (pageIdRouting defaults
    on); `evaluate_script` takes `function` (JS function source) or
    `sourcePath` + `format` (`function`|`script`); `navigate_page`
    takes `{ pageId, type: "url"|"back"|"forward"|"reload", url }`;
    `new_page` takes `{ url }`; `list_network_requests` takes
    `{ pageId, pageSize?, resourceTypes? }`.

## Phase 5 launch quirk — root + `--chromeArg` form (verified)
- The agent runs as root. Chrome refuses to start as root, so the first
  `new_page` call failed with: `Chrome failed to start: Protocol error
  (Target.setDiscoverTargets): Target closed / chrome-devtools-mcp is
  running as root and Chrome does not start as root (https://crbug.com/638180)`.
- Fix: pass `--chromeArg=--no-sandbox` (plus `--chromeArg=--disable-dev-shm-usage`).
  **The equals form is REQUIRED.** The space-separated form
  `--chromeArg --no-sandbox` was verified NOT to take effect (identical
  root error). With the equals form, Chrome launches and the full flow
  above works.
- The server also warns on stderr that the connecting client did not
  negotiate the MCP roots capability (filesystem tools restricted to the
  OS temp directory) — irrelevant here; no filesystem tools are used.

## HTTP mode — NOT supported by the installed version
`--http --headless --port 9223` was tested: the server prints
`Unknown arguments: --http,--port` and nothing listens on port 9223.
chrome-devtools-mcp 1.15.0 exposes stdio only (at least via this CLI).
Stdio works, so HTTP mode is not needed; do not claim an HTTP endpoint.

## Verified alternative: CDP via Playwright (the actual DevTools protocol)
Playwright-core 1.49.1 + cached Chromium 1248, launched with
`executablePath` — verified 2026-12-07:
- `context.newCDPSession(page)` works; `Browser.getVersion` returned
  protocol `1.3`, product `Chrome/156.0.8078.4`.
- `Runtime.evaluate` works (`1+1` → `2`).
- This remains the **fallback provider** when the MCP server cannot
  launch (see adapter design below).

## Limits of both providers
- Either provider drives a Chromium instance this project launches; it
  cannot attach to the user's own logged-in Chrome (no CDP port is
  exposed by the cloud browser, and attaching to a personal browser
  would need the user's explicit launch with `--remote-debugging-port`).
- CDP sees Runtime/Network/Page events for pages it launches; it cannot
  see into a popup/GIS flow that happens in a different browser profile.
- Frame/source attribution is by URL + execution context id, not by
  MCP tool output — correlation still goes through
  `correlateRuntime()` (targetOrigin + data keys + frame context).

## Adapter design (Phase 5)
- `src/runtime/mcp-client.js` — stdio JSON-RPC client. `McpClient`
  spawns the installed server binary directly with `node` (not `npx`,
  so it never re-downloads), sends `initialize` + `tools/list`, and
  exposes `newPage(url)`, `navigate(pageId, url)`,
  `evaluate(pageId, fnSource)`, `listNetworkRequests(pageId)`,
  `listConsoleMessages(pageId)`. `observe({ url, expression })` is the
  high-level entry: it navigates a **localhost-only** URL (any other
  host is rejected before a browser launches), evaluates the expression,
  lists network requests, and returns `{ provider: 'mcp', ... }`.
  If the MCP server cannot launch or a required tool is missing,
  `observe()` falls back to the CDP provider and returns
  `{ provider: 'cdp-fallback', mcpError, ... }` — the provider actually
  used is recorded per run, never assumed.
- Redaction (same rules as `src/redact.js`): network entries keep
  `url + method + status + resourceType` only — never headers or
  bodies; evaluate results pass through `redactSnippet`.
- `src/runtime/devtools-mcp-adapter.js` — `getDevToolsMcpStatus()`
  now returns `{ mcp: 'INSTALLED', version: '1.15.0', ... }` when the
  package resolves (and the old `UNAVAILABLE` shape when it does not);
  `createCdpProvider(page)` is unchanged and remains the fallback.
  `node src/index.js devtools` prints the status.
- Tests: `tests/mcp.test.js` — 4 tests, all passing 2026-12-07
  (server launch + tools/list incl. `evaluate_script`/`navigate_page`;
  `observe()` evaluates `1+1` → `2` on rt1-parent and lists its network
  requests redacted; adapter reports INSTALLED/1.15.0; `observe()`
  rejects non-localhost URLs). The launch test skips honestly with a
  message if the server cannot launch in the environment — it never
  fakes a pass. `package.json`'s `test` script does not yet list
  `tests/mcp.test.js`; run it explicitly with
  `node --test tests/mcp.test.js`.
