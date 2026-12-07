# Adaptive, Evidence-Driven OAuth Communication Security Research Platform

Phase 2 — synthetic fixtures + localhost runtime only. No live Gmail login,
no real OAuth consent, no real codes/tokens/cookies, no unauthorized
live-site testing. Secrets are redacted by default (keys / types / hashes only).

## What this is
Deterministic, evidence-first analysis of OAuth-related browser communication:
`window.postMessage` senders and `message` listeners, origin / regex validation,
validation-to-operation linking, interprocedural dataflow across modules,
cross-file sender↔receiver correlation (evidence-backed only), OAuth
callback-page reconstruction (success / error / cancellation / state),
source-map handling, a Playwright runtime recorder that captures every
postMessage on localhost test pages, a local ranking layer (hypothesis-only),
and a continuous-improvement harness (mutation generator, gap report,
versioned knowledge store, promotion gate).

## What it is not
- Not a Chrome DevTools MCP integration: no DevTools MCP server exists in
  this environment (see `docs/devtools-mcp-spike.md` for the checks).
  The runtime provider is Playwright + CDP (verified: protocol 1.3,
  Chrome/156.0.8078.4).
- Not an LLM decider. The ranking layer (`src/rank/`) is a small
  fixture-trained scorer (held-out accuracy 0.875 vs deterministic 1.000)
  and is kept HYPOTHESIS_ONLY — deterministic AST analysis is the authority.
- Not a safe/unsafe verdict engine. Origin states are reported as
  EXACT / ALLOWLIST / URL_COMPONENT / HOSTNAME_ONLY / REGEX / INDIRECT /
  PARTIAL / ORIGIN_ACCESSED_NO_VALIDATION / NO_ORIGIN_ACCESS / UNKNOWN,
  with guard linkage or UNKNOWN where unresolved.

## Run it
```bash
npm install
npm test            # 31 tests (incl. 4 Playwright runtime tests, ~13s)
npm run benchmark   # 42 synthetic fixtures
npm run rank        # ranking-layer held-out evaluation
npm run gap         # benchmark + gap report
node src/index.js analyze fixtures/01-exact-origin.js
node src/index.js analyze <file.js> --json
node src/index.js project fixtures/24-sender-receiver-pair
node src/index.js devtools   # DevTools MCP availability status
```

## Layout
- `src/parser.js` — @babel/parser
- `src/discovery.js` — listener + sender discovery (incl. wrappers, aliases, bracket notation)
- `src/origin.js` — origin / regex analysis, validation-to-operation linking, dataflow
- `src/modules.js`, `src/project.js` — import/export graph, cross-file helpers, correlation
- `src/callback.js` — OAuth callback-page reconstruction
- `src/sourcemap.js` — source-map validation + resolution (never fabricated)
- `src/evidence.js`, `src/ids.js`, `src/redact.js` — evidence model, stable IDs, redaction
- `src/analyze.js` — orchestrator + content-hash cache (context-aware in v2)
- `src/runtime/` — Playwright recorder, localhost server, test pages, DevTools MCP adapter
- `src/rank/` — AST-feature embeddings/similarity + fixture-trained classifier (hypothesis-only)
- `src/harness/` — mutation generator, gap report, generated fixtures
- `src/knowledge/` — versioned knowledge / feedback store (`knowledge/knowledge.json`)
- `fixtures/` — 42 synthetic fixtures + `manifest.json` (ground truth)
- `benchmark/run.js` — benchmark runner, promotion rule (no regression vs baseline)
- `tests/` — discovery, project, sourcemap, rank, harness, runtime tests
- `docs/devtools-mcp-spike.md` — DevTools MCP availability spike
- `PHASE_REPORT.md` — Phase 0+1 and Phase 2 reports with real commands and results

## Phase 6–8 (2026-12-07)

### Phase 6 — Verification (`src/verify.js`)
`verifyFinding(analysis, listenerId, { source, runtimeObservations })` searches for counter-evidence instead of re-asserting the static result: validation-after-sink (fixture 15), wrong-value-checked `event.data.origin` (fixture 16, needs the source re-scan), unresolved helper validation, early returns before a sink, and runtime/static disagreement. With no runtime observations it records `RUNTIME_NOT_OBSERVED` as a limitation — never assumes agreement. Finding states: `OBSERVED → UNDER_INVESTIGATION → EVIDENCE_SUPPORTED → INDEPENDENTLY_REVIEWED → VERIFIED`, plus `INCONCLUSIVE / REJECTED / DUPLICATE`. `VERIFIED` requires ≥2 supporting evidence records, zero unresolved counter-evidence, and an independent-review flag. Duplicate detection: same listener stable ID + same origin state collapses to the canonical record. Pure functions; no LLM calls.

### Phase 7 — Research orchestration (`src/orchestrator.js`)
`runInvestigation({ files, tasks })` runs bounded tasks (`listener-discovery`, `origin-analysis`, `regex-analysis`, `dataflow`, `runtime`, `review`). Analysis tasks call the real analyser (`analyzeFile`); runtime tasks are recorded `blocked` (not wired in this phase) with an explicit limitation. Evidence merges by canonical entity ID (dedupe by ID); contradictions (same entity, conflicting origin states) are detected; unresolved questions are collected and prioritised (HIGH first); each task carries a `budgetMs` and is marked `timeout` if it overruns (partial results kept). Tests: 17 new tests across `tests/verify.test.js`, `tests/orchestrator.test.js`, `tests/research.test.js`, all passing.

### Phase 8 — Adaptive research + knowledge (`src/research.js`, `src/knowledge/store.js`)
`generateQuestions(analysis)` derives questions only from real unresolved evidence (UNKNOWN states, PARTIALLY_RESOLVED helper hops, unguarded operations, non-static senders, source-mapping failures in evidence, runtime/static disagreement). Fully-resolved analyses yield zero questions — fixture 01 produces none. Knowledge base extended to K-007–K-012 from real fixture behaviours (two-listener independence, wrapper resolution, dynamic-regex construction, helper-call dataflow, dangling sourceMappingURL, hostname-only linking vs strength). `proposeFeedback(itemId, decision)` in the knowledge store creates an auditable proposal record (`PROPOSED`, `applied: false`); it never mutates the item and never changes detection logic — applying a proposal is a separate explicit human decision.

### Running the new tests
`node --test tests/verify.test.js tests/orchestrator.test.js tests/research.test.js` — 17 tests, all passing. Note: `package.json`'s `test` script does not yet list the three new files (not edited in this phase); run them explicitly or add them to the script.

### Known limitation (pre-existing, not from this phase)
`tests/harness.test.js` — "gap report runs on the real benchmark" — fails: it hard-codes 42 fixtures, but the benchmark now runs 82 (42 manifest + generated mutation fixtures present in `src/harness/generated/`). The benchmark itself passes 82/82; the test's expectation is stale. Untouched here because `benchmark/run.js`, `fixtures/manifest.json` and the harness test were out of scope.

## Phase 5 — Runtime integration: chrome-devtools-mcp, actually used (2026-12-07)

### Installed
`npm install --save-dev chrome-devtools-mcp` → **1.15.0** (Node v24.22.1, npm 10.9.4). `node src/index.js devtools` now reports `{ mcp: 'INSTALLED', version: '1.15.0' }`. No stable Chrome in this VM; the server runs against the Playwright Chromium binary (`~/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`).

### Used, for real
`src/runtime/mcp-client.js` spawns the server over stdio (JSON-RPC 2.0), runs `initialize` + `tools/list` (33 tools, verbatim list in `docs/devtools-mcp-spike.md` — including `evaluate_script`, `navigate_page`, `list_network_requests`), then against localhost synthetic pages only: `new_page` → `evaluate_script(() => 1+1)` → `2`; `list_network_requests` returns the page/iframe/favicon requests, redacted to url + method + status + resourceType. If the MCP server cannot launch, `observe()` falls back to the verified Playwright + CDP provider and records `provider: 'cdp-fallback'` + the MCP error — the provider used is recorded per run, never assumed.

### Two verified quirks
- Running as root, Chrome refuses to start unless `--no-sandbox` is passed — and only the **equals form** `--chromeArg=--no-sandbox` reaches Chrome; the space-separated form was verified not to take effect (identical root error).
- `--http --port 9223` is **not supported** by 1.15.0 (`Unknown arguments: --http,--port`); stdio is the only transport. Response formats are parsed from the real server: `list_pages` returns text (`## Pages\n1: about:blank\n2: <url> [selected]`), `evaluate_script` wraps values in a ```json fenced block, `list_network_requests` returns a `reqid=` text table.

### Tests
`node --test tests/mcp.test.js` — 4 tests, all passing (launch + tools/list, `observe()` evaluates `1+1` and lists redacted network requests on rt1-parent, adapter reports INSTALLED/1.15.0, `observe()` rejects non-localhost URLs). Note: `package.json`'s `test` script does not yet list `tests/mcp.test.js` (not edited in this phase); run it explicitly or add it to the script. Final full-suite re-runs in this phase (after parallel work fixed the stale-42 harness failure count-agnostic): `npm test` → 56 tests, 56 pass, 0 fail; `node --test tests/*.test.js` → 64 tests, 64 pass, 0 fail.

## Phase 9 — HTML report

```bash
npm run report   # writes report.html at the project root
```

Static, dependency-free HTML built only from real project data:
`benchmark/results.json`, `src/harness/gap-report.json`,
`knowledge/knowledge.json`, `fixtures/manifest.json`, plus live
`analyzeFile()` output for fixtures 01, 02, 15, 27. Views: application
overview (fixture counts, pass/fail, precision/recall, resolution),
communication explorer (one real sender → target window → receiver →
listener → validation → operation path), listener explorer, origin/regex
explorer, research activity, and per-fixture finding detail with evidence,
counter-evidence, and limitations. Missing inputs render honest empty
states, never invented numbers. Tests: `tests/report.test.js` (4 tests).

## Phase 10 — performance + promotion gate + cross-checks

```bash
npm run perf      # writes benchmark/perf.json (per-fixture cold/warm timings, cache hit rate, benchmark wall time)
npm run promote   # copies results.json to baseline.json ONLY if promotion is NO_REGRESSION; keeps the previous baseline as baseline.prev.json
```

Release/rollback procedure: `docs/release.md`. External cross-checks
(Semgrep rules in `semgrep/rules/postmessage.yml`, CodeQL CLI): see
`docs/cross-check.md` — install status and findings are recorded there,
including failures; nothing is invented when a tool cannot run.
