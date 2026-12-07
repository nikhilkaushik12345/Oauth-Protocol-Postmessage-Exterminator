# Adaptive, Evidence-Driven OAuth Communication Security Research Platform

**v5.0.0** — synthetic fixtures + localhost runtime only. No live Gmail login,
no real OAuth consent, no real codes/tokens/cookies, no unauthorized
live-site testing. Secrets are redacted by default (keys / types / hashes only).

Verified 2026-12-07: `npm test` 95/95, benchmark 200/200 fixtures,
listener/sender precision/recall 1.000, origin accuracy 1.000,
resolution 0.982. See `PHASE_REPORT.md` for the v5 section.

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
- Not a Chrome DevTools MCP *claim*: the server is installed and used for
  real — `chrome-devtools-mcp` 1.15.0, stdio transport, 33 tools, verified
  against localhost pages (see "Phase 5" below and
  `docs/devtools-mcp-spike.md`). Playwright + CDP remains the fallback
  provider and is recorded per run.
- Not an LLM decider. The ranking layer (`src/rank/`) is a small
  fixture-trained scorer (v4: held-out accuracy 1.000, tying deterministic
  1.000; 5-fold CV mean 0.937) and is kept HYPOTHESIS_ONLY — its features
  are deterministic AST facts, so a tie proves the mapping is learnable,
  not independent evidence. Deterministic AST analysis is the authority.
- Not a safe/unsafe verdict engine. Origin states are reported as
  EXACT / ALLOWLIST / URL_COMPONENT / HOSTNAME_ONLY / REGEX / INDIRECT /
  PARTIAL / ORIGIN_ACCESSED_NO_VALIDATION / NO_ORIGIN_ACCESS / UNKNOWN,
  with guard linkage or UNKNOWN where unresolved.
- Not a claim about real-world code. Every 1.000 score is on synthetic
  labelled fixtures only. The raw lexical ranker (`npm run rank:raw`)
  is independent of the deterministic analyser but only scores 0.767
  held-out on 200 fixtures — it tracks surface text, not validation
  semantics, and stays HYPOTHESIS_ONLY.

## Run it
```bash
npm install
npm test            # 95 tests (incl. 10 Playwright runtime tests)
npm run benchmark   # 200 synthetic fixtures
npm run rank        # ranking-layer held-out evaluation + 5-fold CV
npm run rank:raw    # raw lexical classifier (no deterministic features)
npm run gap         # benchmark + gap report
npm run report      # writes report.html
npm run perf        # cold/warm timings, cache hit rate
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
- `src/callback.js` — OAuth callback-page reconstruction (v4: nonce-mismatch / error-payload paths)
- `src/dynamicImport.js` — `import()` resolution: static / template-prefix / UNKNOWN
- `src/dataflow.js` — multi-hop dataflow, now depth 5, through objects, arrays, destructuring, closures
- `src/discovery.js` — listener + sender discovery, incl. framework wrappers (React/Vue/Angular, message-bus, event-emitter, SDK helpers)
- `src/sourcemap.js` — source-map validation + resolution (never fabricated)
- `src/evidence.js`, `src/ids.js`, `src/redact.js` — evidence model, stable IDs, redaction
- `src/analyze.js` — orchestrator + content-hash cache (context-aware in v2)
- `src/runtime/` — Playwright recorder, localhost server, test pages (rt1–rt6), DevTools MCP adapter
- `src/rank/` — AST-feature embeddings/similarity + fixture-trained classifier (hypothesis-only; 28 features in v4)
- `src/harness/` — mutation generator, gap report, generated fixtures
- `src/knowledge/` — versioned knowledge / feedback store (`knowledge/knowledge.json`, K-001–K-018)
- `fixtures/` — 120 synthetic fixtures + `manifest.json` (ground truth)
- `benchmark/run.js` — benchmark runner, promotion rule (no regression vs baseline)
- `tests/` — discovery, project, sourcemap, rank, harness, runtime, v4 tests
- `docs/devtools-mcp-spike.md` — DevTools MCP availability spike
- `docs/cross-check.md` — Semgrep + CodeQL cross-checks (v3 and v4 re-runs)
- `PHASE_REPORT.md` — Phase 0+1 through v4 reports with real commands and results

## Phase 6–8 (2026-12-07)

### Phase 6 — Verification (`src/verify.js`)
`verifyFinding(analysis, listenerId, { source, runtimeObservations })` searches for counter-evidence instead of re-asserting the static result: validation-after-sink (fixture 15), wrong-value-checked `event.data.origin` (fixture 16, needs the source re-scan), unresolved helper validation, early returns before a sink, and runtime/static disagreement. With no runtime observations it records `RUNTIME_NOT_OBSERVED` as a limitation — never assumes agreement. Finding states: `OBSERVED → UNDER_INVESTIGATION → EVIDENCE_SUPPORTED → INDEPENDENTLY_REVIEWED → VERIFIED`, plus `INCONCLUSIVE / REJECTED / DUPLICATE`. `VERIFIED` requires ≥2 supporting evidence records, zero unresolved counter-evidence, and an independent-review flag. Duplicate detection: same listener stable ID + same origin state collapses to the canonical record. Pure functions; no LLM calls.

### Phase 7 — Research orchestration (`src/orchestrator.js`)
`runInvestigation({ files, tasks })` runs bounded tasks (`listener-discovery`, `origin-analysis`, `regex-analysis`, `dataflow`, `runtime`, `review`). Analysis tasks call the real analyser (`analyzeFile`); runtime tasks are recorded `blocked` (not wired in this phase) with an explicit limitation. Evidence merges by canonical entity ID (dedupe by ID); contradictions (same entity, conflicting origin states) are detected; unresolved questions are collected and prioritised (HIGH first); each task carries a `budgetMs` and is marked `timeout` if it overruns (partial results kept). Tests: 17 new tests across `tests/verify.test.js`, `tests/orchestrator.test.js`, `tests/research.test.js`, all passing.

### Phase 8 — Adaptive research + knowledge (`src/research.js`, `src/knowledge/store.js`)
`generateQuestions(analysis)` derives questions only from real unresolved evidence (UNKNOWN states, PARTIALLY_RESOLVED helper hops, unguarded operations, non-static senders, source-mapping failures in evidence, runtime/static disagreement). Fully-resolved analyses yield zero questions — fixture 01 produces none. Knowledge base extended to K-007–K-012 from real fixture behaviours (two-listener independence, wrapper resolution, dynamic-regex construction, helper-call dataflow, dangling sourceMappingURL, hostname-only linking vs strength). `proposeFeedback(itemId, decision)` in the knowledge store creates an auditable proposal record (`PROPOSED`, `applied: false`); it never mutates the item and never changes detection logic — applying a proposal is a separate explicit human decision.

### Running the new tests
`node --test tests/verify.test.js tests/orchestrator.test.js tests/research.test.js` — 17 tests, all passing. All three files are in `package.json`'s `test` script.

## v5.0.0 — fixtures 120 → 200, framework + source-map depth (2026-12-07)

Fixtures 120 → 200 (80 new: 121–200), plus 4 new source-map projects
(181–184) and runtime pages rt7–rt9. What changed in the analyser:

- **Two-arg wrappers** (`src/discovery.js`): `bus.subscribe('message', fn)`
  / `emitter.addListener('message', fn)` — the wrapper's first argument
  may be a parameter of the enclosing function; the call site is checked
  for the literal `'message'`. `subscribe('click', …)` correctly yields
  0 listeners. This was a v5 bug found by probe, fixed, and covered by
  test (fixture 132).
- **React wrappers** (`src/discovery.js`): `const h = useCallback(fn, …)`
  / `memo` / `forwardRef` — the first argument is the handler; unwrap
  and register it under the variable name (fixture 122).
- **Aliased registration** (`src/discovery.js`): `const on =
  window.addEventListener`, destructured `{ addEventListener }` from
  window, `self` / `globalThis` registration, `postMessage.call(...)`
  senders (fixtures 135–139).
- **Allowlist predicates** (`src/origin.js`): `ALLOWED.some(o => o ===
  event.origin)` / `.find` → ALLOWLIST_VALIDATION (fixtures 166–167).
  `e.origin.indexOf(prefix) === 0` → PARTIAL_VALIDATION (fixture 174;
  closes the v4 gap recorded on fixture 76).
- **Dataflow hop kinds** (`src/dataflow.js`): `json-parse`,
  `json-stringify`, `url-params`, `url-parse` for assignments from
  `JSON.parse` / `JSON.stringify` / `new URLSearchParams` / `new URL`
  of a data value (fixtures 141–143, 198–200; six-hop chain reaches its
  sink, fixture 152).
- **Callback paths** (`src/callback.js`): `new URL(location.href)
  .searchParams` as a params source, `.get()` on a `.searchParams`
  member expression, and a new `pkceCheck` path (code_verifier / PKCE
  branch + `code` param). Edge cases covered: code from the URL hash
  (145), `error=access_denied` cancellation (148), null-opener guard
  (151), state + nonce both checked (159).
- **Inline source maps** (`src/sourcemap.js`): `data:application/json;base64,…`
  and `data:application/json;charset=utf-8,…` URIs decode
  before parsing; a malformed data URI is INVALID_MAP, never a
  fabricated location (fixture 184, tests in `tests/v5.test.js`).
- **Raw lexical ranker** (`src/rank/rawFeatures.js`,
  `src/rank/rawEvaluate.js`, `npm run rank:raw`): naive-Bayes over raw
  lexical counts from source text only — no deterministic analyser
  output, so it is non-circular. On 200 fixtures: held-out 0.767
  (23/30), 5-fold CV mean 0.657 (was 0.565 / 0.650 on 120 fixtures).
  Still HYPOTHESIS_ONLY — measurably better, still surface text.
  The deterministic-derived ranker: held-out 0.970 (32/33), CV 0.952.
- **Runtime** (`src/runtime/pages/`): rt7 framework-style page
  (useEffect + useCallback wrapper), rt8 bundled source-map page
  (minified bundle + `.map` resolving to `src/rt8-original.js`), rt9
  OAuth callback error page (popup posts `error=access_denied` to
  opener). All redacted — no `SYNTHETIC_CODE` in recorded events.
- **Cross-checks** (`docs/cross-check.md`, v5 re-run): Semgrep 1.188.0
  (reinstalled after a VM restart wiped the 1.187.0 module; pip pulled
  1.188.0) — 51 findings (was 18): wildcard rule 6/6, innerHTML
  locator 45 hits, of which 180/190 are genuinely unguarded and the
  rest are guarded listeners the syntactic locator cannot distinguish;
  160's unguarded second listener is a locator miss (named-function
  registration). CodeQL 2.27.6 — 48 findings (was 30), all
  `js/missing-origin-check`, 0 PostMessageStar. 18 new flags are
  validations CodeQL's exact-comparison model does not recognise
  (regex 161–165/175/176/179, hostname-only 144/171/172, partial
  173/174, Set allowlist 178, two-listener split 192).
- **Knowledge**: K-019–K-026 added (26 items total).
- **Perf**: cold 630.5 ms for 190 single files (mean 3.3 ms, max
  72.2 ms, 01-exact-origin.js), warm 13.7 ms, cache 190/190.
  Benchmark wall ~1.04 s. Baseline promoted to 200 fixtures; the
  120-fixture baseline is preserved at `benchmark/baseline.prev.json`.
- **Bug fixed in the suite itself**: `tests/project.test.js`
  ("callback page exposes success/error/state paths") asserted the
  pre-v5 paths object without the `pkceCheck` field added earlier in
  v5; updated to the current shape. `npm test` now lists
  `tests/v5.test.js` explicitly (it was silently omitted before).

## v4.0.0 — deeper iteration (2026-12-07)

Fixtures 82 → 120 (38 new: 83–120), plus the chained source-map project
(114). What changed in the analyser:

- **Set/Map allowlist + switch-case origin validation** (`src/origin.js`,
  `src/modules.js`): `ALLOWED.has(event.origin)` → ALLOWLIST_VALIDATION;
  `switch (event.origin)` with full-URL cases → EXACT_ORIGIN_VALIDATION.
  This closes the v3 shared gap (fixture 57, missed by our analyser and
  CodeQL); fixture 46's manifest state was corrected from
  ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED to EXACT on that evidence.
- **Framework abstractions** (`src/discovery.js`): class/object-method
  wrappers, `bus.subscribe` / `emitter.on('message', fn)` call-sites,
  message-bus publish senders — callback/sender resolved where statically
  resolvable, PARTIALLY_RESOLVED / UNKNOWN recorded where not.
- **Dynamic `import()`** (`src/dynamicImport.js`, new): static string →
  STATIC_RESOLVED; template literal with known prefix →
  PARTIALLY_RESOLVED; bare identifier → UNKNOWN, never guessed.
- **Deeper dataflow** (`src/dataflow.js`): max depth 3 → 5; through object
  properties, array destructuring, destructured `event.data`, closures.
- **Callback paths** (`src/callback.js`): a nonce-mismatch check and any
  branch sending an error payload now count as an error path.
- **Runtime** (`src/runtime/pages/`): rt4 nested-iframe chain, rt5
  popup → opener → ack chain, rt6 dynamic-import module page.
- **Ranking** (`src/rank/`): 6 new features (Set.has, switch, framework
  wrapper, dynamic import, deep dataflow, object flow — 28 total);
  classifier 1.1.0; evaluation now adds 5-fold CV (mean 0.937) to the
  single split. A larger local model was tried and **not** adopted: text
  embeddings (`@xenova/transformers`, all-MiniLM-L6-v2) scored 0.333
  leave-one-out 3-NN on 12 snippets vs 1.000 for AST features — they
  track surface text, not validation semantics. Documented in
  `PHASE_REPORT.md` (v4 section) and knowledge K-017; no model dependency
  was added to the project.
- **Cross-checks** (`docs/cross-check.md`, v4 re-run): Semgrep 18 findings
  (was 6), CodeQL 30 findings (was 20), all `js/missing-origin-check`,
  0 PostMessageStar. CodeQL still misses Set.has / Map.has / switch
  (46, 57, 91, 92, 93, 94) — our analyser now resolves all six.
- **Knowledge**: K-013–K-018 added (18 items total).
- **Perf**: cold ~356 ms for 114 single files, warm 2.2 ms, cache
  114/114. Baseline promoted to 120 fixtures; the 82-fixture baseline is
  preserved at `benchmark/baseline.prev.json`.

## Phase 5 — Runtime integration: chrome-devtools-mcp, actually used (2026-12-07)

### Installed
`npm install --save-dev chrome-devtools-mcp` → **1.15.0** (Node v24.22.1, npm 10.9.4). `node src/index.js devtools` now reports `{ mcp: 'INSTALLED', version: '1.15.0' }`. No stable Chrome in this VM; the server runs against the Playwright Chromium binary (`~/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`).

### Used, for real
`src/runtime/mcp-client.js` spawns the server over stdio (JSON-RPC 2.0), runs `initialize` + `tools/list` (33 tools, verbatim list in `docs/devtools-mcp-spike.md` — including `evaluate_script`, `navigate_page`, `list_network_requests`), then against localhost synthetic pages only: `new_page` → `evaluate_script(() => 1+1)` → `2`; `list_network_requests` returns the page/iframe/favicon requests, redacted to url + method + status + resourceType. If the MCP server cannot launch, `observe()` falls back to the verified Playwright + CDP provider and records `provider: 'cdp-fallback'` + the MCP error — the provider used is recorded per run, never assumed.

### Two verified quirks
- Running as root, Chrome refuses to start unless `--no-sandbox` is passed — and only the **equals form** `--chromeArg=--no-sandbox` reaches Chrome; the space-separated form was verified not to take effect (identical root error).
- `--http --port 9223` is **not supported** by 1.15.0 (`Unknown arguments: --http,--port`); stdio is the only transport. Response formats are parsed from the real server: `list_pages` returns text (`## Pages\n1: about:blank\n2: <url> [selected]`), `evaluate_script` wraps values in a ```json fenced block, `list_network_requests` returns a `reqid=` text table.

### Tests
`node --test tests/mcp.test.js` — 4 tests, all passing (launch + tools/list, `observe()` evaluates `1+1` and lists redacted network requests on rt1-parent, adapter reports INSTALLED/1.15.0, `observe()` rejects non-localhost URLs). `tests/mcp.test.js` is in `package.json`'s `test` script. v4 final: `npm test` → 80 tests, 80 pass, 0 fail.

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
