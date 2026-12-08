# FrogPost / DOMDig head-to-head (v17)

Date: 2026-12-08. Platform: v16.0.0, head `942b83d`.
Task: clone FrogPost and DOMDig (public repos only), build/install, run each
head-to-head against the platform on the shared corpus (`fixtures/` + the
proof-run bundles in `fixtures/proof-run/`). Record measured results here.

## Verdict up front

- **Neither tool finds anything the platform's static analysis misses** on the
  68-target trial set, except runtime execution-confirmation (DOMDig proves a
  sink fires at runtime where the platform claims it statically).
- **FrogPost misses**: all 9 wildcard senders as verdicts (0/9), fetch /
  window.name / storage / subresource leaks (141, 261–265, 270, 356, 357),
  MessageChannel-port and `document` listeners (140, 188), and it
  false-positives "Missing origin validation" on guarded handlers while
  false-negativing on 16 (wrong-value guard). It also carries a proven
  off-by-one mislabelling bug in its Trace analysis (Section 5).
- **DOMDig misses**: the same leak/sender categories (it has no such sinks),
  guard-shape cases its fuzzer cannot satisfy (16), port/document listeners
  (140, 188), and all 3 bundles. It **crashes deterministically on 68**
  (echo-loop, `domdig.js:270`, unbound `this`).
- **Platform-only detections**: 9 wildcard senders, fetch/storage/
  window.name/subresource leaks, 140/188 static listeners, guard
  distinctions (EXACT / REGEX / ALLOWLIST / INDIRECT / PARTIAL /
  HOSTNAME_ONLY / NO_ORIGIN_ACCESS_OBSERVED).
- **No src fix was made in v17 for this head-to-head** — nothing either tool
  found was a genuine platform miss (Section 8). One v18 candidate is
  recorded (dead-exact guard label, Section 8.1). No tests were run (no `src/`
  changed). Nothing committed. **Fransyfox was not touched** (not approved;
  still blocked — Section 9).

## 1. Versions

| Tool | Version | Commit | Licence | Form |
|---|---|---|---|---|
| Platform (this repo) | v16.0.0 | `942b83d` | — | static analyser + runtime recorder |
| FrogPost | 3.0.3 (manifest; `package.json` 1.0.0) | `91cf4fa` ("Update README.md") | MIT | Chrome MV3 extension + Node server + fuzzer |
| DOMDig | 2.0.0 | `8400a72` ("Release version 2 (#21)") | GPL-3.0 | Node CLI (htcrawl 1.3.0 + puppeteer 24.1.1) |

- FrogPost: `https://github.com/thisis0xczar/FrogPost`, cloned to `/tmp/frogpost`.
- DOMDig: `https://github.com/fcavallarin/domdig`, cloned to `/tmp/domdig`.
- Prior art: `docs/research/tool-survey-measured-runs.md` (2026-12-08) ran 12
  tools on a 12-fixture trial set; DOMDig and FrogPost were attempted then and
  blocked by the execution-risk check, clones deleted. The same core-12 trial
  set is reused here for comparability.

## 2. Commands run

### 2.1 Clones

```sh
git clone https://github.com/thisis0xczar/FrogPost /tmp/frogpost   # commit 91cf4fa
git clone https://github.com/fcavallarin/domdig /tmp/domdig         # commit 8400a72
```

### 2.2 DOMDig install (three attempts)

```sh
cd /tmp/domdig && npm install
# Attempt 1: FAIL — better-sqlite3 native build, node-gyp TAR_ENTRY_ERROR
#   EPERM fchown extracting Node headers (sandbox blocks fchown); npm removed node_modules.
# Attempt 2: npm_config_nodedir=/tmp/v17/node-headers (headers tarball downloaded
#   via proxy, extracted with system tar --no-same-owner) — better-sqlite3 built,
#   but puppeteer's Chrome v141.0.7390.78 download failed ECONNREFUSED 198.19.0.1:3128
#   (transient — later curl to storage.googleapis.com returned 403/reachable).
# Attempt 3: PUPPETEER_SKIP_DOWNLOAD=1 + nodedir → "added 139 packages in 6m".
#   Puppeteer cache dirs were empty (no Chrome binary), so runs use:
PUPPETEER_EXECUTABLE_PATH=/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome
# (Chrome 141, matching puppeteer 24.1.1). htcrawl already passes --no-sandbox.
```

Note: `/tmp/v17/node-headers*` were deleted during the ENOSPC cleanup
(Section 2.5); a reinstall would need them re-fetched.

### 2.3 Platform baseline

```sh
node /tmp/v17/platform-baseline.js   # analyzeFile (src/analyze.js) per fixture,
                                     # analyzeProject (src/project.js) per bundle dir
# → /tmp/v17/results/platform/ (per-file JSON + summary.json)
```

### 2.4 FrogPost Lane B (tracer in Node) and Lane A (live extension)

```sh
node /tmp/v17/frogpost-laneb.js
# → /tmp/v17/results/frogpost-laneb/ (per-file JSON + summary.json)
# Loads unmodified /tmp/frogpost/static/tracer.js in a vm context with shims
# (window, chrome.storage.sync/session/local returning {}, log stub, minimal
# document); extracts handlers from each fixture with @babel/parser +
# @babel/traverse (addEventListener('message') + *.onmessage), resolving
# inline/named/variable handlers the way the agent's toString() capture would.

node /tmp/v17/frogpost-lanea-capture.js   # Playwright-core + full Chromium 1248,
# persistent context, --disable-extensions-except + --load-extension=/tmp/frogpost
# → /tmp/v17/results/frogpost-lanea/capture-v3.json (authoritative live capture)
```

Trace (Play+Trace dashboard flow) was attempted four times and could not be
driven headlessly — see Section 6. The tracer function it calls is the same
function Lane B runs (Section 6.3).

### 2.5 DOMDig batch

```sh
node /tmp/v17/domdig-batch.js
# flags per target: -T -S -m fuzz -J -q -x 30 -P /tmp/v17/domdig-payloads.json
# (the 5 img-onerror payloads from DOMDig's own postmessage test)
# → /tmp/v17/results/domdig/ (58 JSON files) + /tmp/v17/domdig-batch.log
# Re-run for the ENOSPC-lost bundle target:
PUPPETEER_EXECUTABLE_PATH=... node domdig.js -T -S -m fuzz -J -q -x 30 \
  -P /tmp/v17/domdig-payloads.json \
  "http://127.0.0.1:8901/bundle/react-popup-leak/app.html?code=seed-code"
# → exit 0, stdout [] (0 findings)
```

**ENOSPC incident:** `/tmp` is a 512 MB tmpfs. It hit 100% full during the
DOMDig batch; the batch died writing a result file
(`Error: ENOSPC … at /tmp/v17/domdig-batch.js:28`). Freed by deleting my own
puppeteer profiles, FrogPost profiles 1/2/dbg, and `/tmp/v17/node-headers*`
(now ~60% used). Puppeteer leaves a ~2.5 MB profile dir per DOMDig run in
`/tmp/puppeteer_dev_chrome_profile-*`; clean these between batches. The
react-popup-leak result file was left 0 bytes by the crash and was re-run
individually (0 findings, above); the other two bundle targets
(vue-iframe-storage, sdk-worker-channel) were also re-run individually after
the crash — both 0 findings. All 58 targets now have valid result files.

### 2.6 Harness

`/tmp/v17/server.js`, Node http server on `127.0.0.1:8901` (+ `8902` for the
cross-origin attempt). Routes: `/fx/<fixture>` (raw fixture JS),
`/f/<name>.html` (immediate fixture load + seed posts at once and +400 ms),
`/fp/<name>.html` (FrogPost variant: polls until
`window.addEventListener.toString()` is no longer `[native code]`, then loads
the fixture, seeds at once and +600 ms), `/bundle/<name>/app.html`
(proof-run bundles, same delayed-load pattern),
`/xorigin/<name>.html` (parent on 8901 embedding the fixture iframe from
8902 and posting a seed to it — real cross-origin traffic).

Seed message (same shape for both dynamic tools):

```json
{"a":1,"b":"s","c":{"a1":"aaa"},"d":[1,2,3],"type":"test","html":"<b>seed</b>",
 "token":"seed-token","code":"seed-code","url":"https://example.com/x?code=seed"}
```

Harness note: calling `server.listen()` twice on the **same** http.Server
object collapses to the last port (both callbacks still fire) — the 8902
patch initially broke 8901 this way. Fixed with two server objects sharing
one handler. The server binds `0.0.0.0` now (see Section 6.2 for why the
cell-IP route was tried and abandoned); it serves only synthetic fixtures.

## 3. Trial set

`/tmp/v17/trial-set.json`: core-12 (same as the prior measured-runs survey:
`01, 02, 04, 07, 08, 16, 17, 42, 57, 68, 74, 160`) + 47 extended
single-file fixtures + 9 bundles (`react-popup-leak`, `vue-iframe-storage`,
`sdk-worker-channel`, `webcrack-obfuscated`, `337/338/339-real-bundle-*`,
`345-crosswindow-broadcastchannel/`, `349-crosswindow-postmessage-chain/` —
the last two are directories, handled via `analyzeProject`).

- **68 targets total** for the platform baseline (59 files + 9 bundles).
- **59 files** for FrogPost Lane B (single files only; bundles were not run
  through the tracer — the tracer takes handler source, and bundle handlers
  are minified single functions best exercised live; live capture covers
  them instead).
- **58 targets** for DOMDig (55 single files + 3 bundles): framework
  fixtures `83, 121, 281, 282` were skipped — they need React/Vue runtimes
  the harness does not provide. The other 6 bundles (`webcrack-obfuscated`,
  `337/338/339`, `345`, `349`) were not run through DOMDig: they are
  multi-file projects, not single servable pages; the platform's
  `analyzeProject` covers them statically and the 3 servable bundles are the
  dynamic representatives.
- **33 pages** for FrogPost live capture (30 fixtures + 3 bundles).

## 4. Headline numbers

| | Platform (static) | FrogPost Lane B (tracer) | FrogPost Lane A (live capture) | DOMDig (fuzz) |
|---|---|---|---|---|
| Targets | 68 (59 files + 9 bundles) | 59 files | 33 pages | 58 (55 files + 3 bundles) |
| Listeners / handlers found | **53 listeners** | 53 handlers | handlers captured on 29/33 pages | — (observes, does not enumerate) |
| Senders found | **24 senders, 9 wildcard** | — (no sender verdicts) | — | — |
| Taint leaks (fetch / storage / window.name / subresource) | **10 files** (141, 261–265, 270, 351, 354, 356, 357) | 0 (265 img-pixel found but mislabelled; 141/262/264 no sinks) | — | 0 (no such sinks) |
| "Missing origin validation" | — | 31/59 files | — (same function) | — |
| postMessage-path findings | — | — | — | **7 files × 5 = 35** |
| Crashes / undrivable | — | — | Trace UI undrivable (Section 6) | **68 crashes deterministically** |

Score semantics differ: FrogPost's risk score is 100 − penalty (higher =
safer). The platform's verdicts are categorical (guard state, taint, dataflow).

## 5. FrogPost — what it does, and the off-by-one bug

### 5.1 Architecture (established by reading the code)

- No CLI. Detection = runtime agent + dashboard Trace flow.
- Agent (`dom_injection_agent.js`) hooks `window.addEventListener` (message
  registrations are NOT passed to the native function; its own `messageHub`
  dispatches), `window.onmessage`, `window.postMessage`; captures handler
  source via `fn.toString()` and sends `handler-detected` to the background,
  which stores handlers **only in in-memory `handlerCache`** (not
  `chrome.storage.local`). The `best-handler-*` / `runtime-listeners-*`
  storage keys are written only by debugger/Play paths (`background.js`
  lines ~651–766, 990–1029, 1363–1379).
- Trace flow (`static/tracer.js`, `handleTraceButton`, assigned to
  `window.handleTraceButton` at line 1327) calls exactly
  `HandlerTracer.analyzeHandlerForVulnerabilities(handlerCode,
  staticAnalysisData=null)` — **AST parsing is disabled in the shipped
  build** ("telemetry-first approach",
  `window.analyzeHandlerStatically` stubbed to return failure). Analysis =
  regex sink catalogue (~40 sinks: eval, Function, innerHTML,
  insertAdjacentHTML, location, script/img `src`, `document.cookie`,
  storage, etc.) + `_analyzeSinkReachability` (sink counts reachable if
  `event.data`/`e.data`/etc. appears within ±250 chars, or sink context
  contains `data|payload|msg|message|content|value`) + origin regex +
  pattern security checks. Risk score = 100 − penalty (higher = safer).
- No `wildcard` handling anywhere outside `tracer.js`: FrogPost tracks
  outgoing postMessages as messages but never flags a wildcard sender as a
  finding except via the (broken, see 5.2) handler-code check.

### 5.2 Off-by-one mislabelling bug — PROVEN

`_precompilePatterns` keys checks by their index in the full `securityChecks`
array (`check-1`…`check-13`; **no `check-0`** because index 0 "Missing origin
check" has `pattern: null`). `analyzeHandlerForVulnerabilities` iterates
`patternBasedChecks` (the same array filtered to pattern-having checks,
re-indexed from 0) but looks up `check-${checkIndex}` — so **every pattern
check from index 1 onward runs its predecessor's pattern while reporting its
own name**. Additionally the skip rule `if (check.name includes 'origin
check' && originCheckCovered) continue` suppresses "Loose origin check" (and
"Using window.parent…") whenever any origin issue exists — including the
"Missing origin validation" issue just added — making "Loose origin check"
effectively dead in the Trace path.

Targeted probes (Node, same unmodified tracer, 2026-12-08) confirming the
mechanism:

| Probe | Handler | FrogPost issues | Correct verdict |
|---|---|---|---|
| P1 | wildcard-only: `(e) => { window.parent.postMessage(e.data, '*'); }` | `["Missing origin validation", "No message type check"]` | **no "Wildcard origin in postMessage"** — the wildcard is missed entirely |
| P2 | weak `==` comparison, no wildcard anywhere | flagged `"Wildcard origin in postMessage"` | false positive, wrong name (the `==` pattern fired under the wildcard label) |
| P3 | `startsWith`-only guard | `["Missing origin validation", "Weak origin comparison"]` | "Loose origin check" never appears (suppressed by the skip rule) |
| P4 | exact `!==` guard | no issues | correct |
| P5 | `JSON.parse(e.data)` | `"Dynamic property access"` | Unchecked-JSON pattern under the wrong name |
| P6 | `Object.assign({}, e.data)` | `"Dynamic function execution"` | prototype-pollution pattern under the wrong name |

Consequence measured on the trial set: FrogPost flags **0/9 wildcard
senders** (17, 68, 190, 191, 193, 271, 272, 277, 357) with a wildcard issue.
The "No message type check" issue fires widely but via the wrong pattern
(parent-post pattern, per the off-by-one); it can never fire as designed on
handler-only code because its pattern requires the literal
`addEventListener('message'` prefix, absent from handler source.

This is an upstream FrogPost bug. It is reported here as measured evidence,
not fixed (out of scope — we do not patch upstream tools).

### 5.3 Lane B results (tracer in Node, 59 files)

- 53 handlers extracted; 52 total issues; "Missing origin validation" on
  31/59 files.
- **Guard false positives** (origin regex only matches `===`/`!==`/`==`/`!=`
  on `.origin`): 04 (anchored regex), 07 (indirect helper), 57 (Set
  allowlist), 05, 161, 166, 168, 175, 176, 274, 281 — 11+ guarded handlers
  flagged "Missing origin validation". The platform correctly classifies
  these as REGEX / INDIRECT / ALLOWLIST validation.
- **False negative on 16** (`16-false-positive-wrong-value.js`): handler
  checks `event.data.origin` (wrong value); FrogPost reports no issue (its
  regex matches `origin ===`), score 80. Platform correctly says
  NO_ORIGIN_ACCESS_OBSERVED.
- **Sink gaps**: 141 (fetch) and 264 (fetch) → no sinks; 262 (window.name)
  → no sinks; 271/272 (wildcard forwards) → no wildcard issue; 265
  img-pixel found but mislabelled as `iframe.src`/`script.src`/`appendChild`
  sinks (score 46, lowest in the set); 261/263 storage sinks found,
  reachable.
- **No handlers** (correct for FrogPost's model): 17, 193, 270, 351, 354,
  356, 357 (sender-only / no listeners). 194: no handlers (eval string);
  195: extractor unresolved (`var init is NewExpression`).
- Lane B **over-measures** on 140 (MessageChannel port `onmessage`) and 188
  (`document.addEventListener`) — the Babel extractor catches `onmessage` on
  any object, but the live agent only hooks `window` (corrected by Lane A,
  Section 5.4).

### 5.4 Lane A results (live extension, 33 pages)

- Extension loaded every run; service worker at
  `chrome-extension://jnglmijgmjipboafkoppbnfbcdcpbfld/background.js`.
- First two runs read `chrome.storage.local` (0 keys) — wrong place:
  real-time capture lives in in-memory `handlerCache`. A debug run showed
  the agent active (addEventListener wrapped, "FrogPost agent active" log),
  `messageBufferSize` 2, `endpointsWithDetectedHandlers` empty, storage 0
  keys. The first empty runs were partly the race (fixture script executes
  before the agent's async script injection) — fixed by `/fp/` pages.
- Capture v3 (`/tmp/v17/results/frogpost-lanea/capture-v3.json`, 33 pages):
  the agent captured handlers for all `window.addEventListener('message')` /
  `window.onmessage` registrations, including **194 (eval'd listener,
  anonymous)** and **195 (Function-constructor handler, `function
  anonymous(event) {…}`)**, delayed 189 (`handleAuth`), 160 h1/h2, 42 (2),
  react-popup-leak bundle (minified handler `l`), sdk-worker-channel bundle
  (minified). **NOT captured**: 140 (port), 188 (document),
  vue-iframe-storage (BroadcastChannel `onmessage`), 17 (sender-only —
  correct).
- Captured handler code matches Lane B extraction exactly for overlapping
  fixtures, validating Lane B. Feeding the live-captured 194/195 handler
  code through the tracer gives: innerHTML sink reachable + "Missing origin
  validation", score 74.
- Side effect observed in the debug run: the agent's hub re-dispatches
  extension-internal messages into page handlers — fixture 02's
  `#out.innerHTML` ended as the string `"undefined"` (handler ran with a
  message lacking `.html` after the seed).
- Harness page errors recorded (not tool failures): 17 +
  react-popup-leak `window.opener.postMessage` on null opener; 140
  MessagePort overload; 264 + sdk-worker-channel "Failed to fetch" (tracker
  host unresolvable in sandbox).

## 6. FrogPost Trace (Play+Trace) — NOT drivable headlessly

Four attempts were made to drive the real dashboard Play + Trace buttons
for fixture 02; none reached a Play button. The root cause was identified
in code, and the equivalence that stands in place of the UI run is stated
in 6.3.

### 6.1 Attempts

1. **Attempt 1** (`frogpost-trace-attempt.js`, fresh profile4): dashboard
   opened after visiting 02, Refresh clicked. Dashboard showed "No endpoint
   groups to display based on captured messages", zero Play/Trace buttons,
   plus a console error `ERR_CONNECTION_REFUSED` (dashboard reaching the
   FrogPost server on 127.0.0.1:1337 — server offline, expected; the
   server/LLM is optional for Trace).
2. **Attempt 2** (`frogpost-trace-attempt2.js`, profile5): dashboard opened
   FIRST, then visit 02, then Refresh, then real Play click, poll up to
   ~120 s, then real Trace click, poll IndexedDB report up to 60 s. Same
   result: no endpoints, no Play button. `handlerCache` held the 02 handler
   at this point.
3. **Cross-origin** (`frogpost-trace-xorigin.js`, profile6): parent page on
   8901 embedding the fixture iframe from 8902 and posting a seed to it —
   real cross-origin traffic (hypothesis: the dashboard might drop
   self-posts). Same result: no endpoints.
4. **Non-localhost hostname** (`frogpost-trace-v17test.js` /
   `frogpost-trace-v17test2.js`, profile7): `v17test.local` mapped via
   `--host-resolver-rules=MAP v17test.local 127.0.0.1`. Failed at navigation:
   with default proxy handling Chromium routes the name through the egress
   proxy (`ERR_EMPTY_RESPONSE`); with `proxy: { server: 'per-context' }`
   even 127.0.0.1 navigation breaks (`ERR_INVALID_HTTP_RESPONSE`); with an
   explicit proxy server + bypass list, 127.0.0.1 also fails
   (`ERR_EMPTY_RESPONSE`). Diagnostic script `diag-resolver*.js` confirmed
   each failure mode.

### 6.2 Root cause (code + sandbox)

- `dashboard/dashboard.js:888-896` — `isLocalDevUrl(url)` returns true for
  hostname `localhost` or `127.0.0.1`, and the endpoint-group rendering
  filters those out entirely
  (`sortedTopLevelKeys.filter(k => !isLocalDevUrl(k))` and the
  `allKnownKeys` loop skips local-dev keys). **The dashboard can never show
  endpoints on this localhost harness, by design.**
- `background.js:1478` — `fetchInitialState` returns handler keys from
  `endpointsWithDetectedHandlers`, which the real-time capture path never
  populates (it writes only `handlerCache` and calls
  `notifyDashboard('handlerDetectedForEndpoint', …)`); that set is filled
  only by the debugger/zombie-scan paths.
- Sandbox network constraints (verified by direct probes):
  - DNS is hijacked: every unlisted name resolves to a gateway address
    (`v17test.local` → 198.18.240.102, `127.0.0.1.nip.io` →
    198.18.240.105, `lvh.me` → 198.18.240.103). `/etc/hosts` is read-only
    (bind-mounted), so no local alias can be added.
  - The cell's own non-loopback IP (198.19.0.2) is intercepted: curl
    connects but receives `Received HTTP/0.9 when not allowed` (gateway
    at 198.19.0.1 answers). Only 127.0.0.1 loopback HTTP works.
- Outcome recorded in `/tmp/v17/results/frogpost-lanea/trace-attempt.json`.
  Whether a headed browser with real cross-origin traffic would show
  endpoints via the live `notifyDashboard` path is **not established** — this
  is recorded as a harness limitation, not claimed as a FrogPost gap.

### 6.3 What stands in place of the UI run

The Trace flow's verdict is produced by exactly one function call:
`HandlerTracer.analyzeHandlerForVulnerabilities(handlerCode,
staticAnalysisData=null)` (`static/tracer.js`, `handleTraceButton`). Lane B
runs that same unmodified function on handler source identical to what the
live agent captured (capture-v3 handler code matches Lane B extraction
exactly for overlapping fixtures). So the Trace verdicts for the fixtures
that matter are:

| Fixture | Handler source | Trace-equivalent verdict (Lane B) |
|---|---|---|
| 02 | live-captured `function (e) { … innerHTML = html; }` | innerHTML sink reachable, "Missing origin validation", score 74 |
| 194 | live-captured eval'd `function (e) { document.body.innerHTML = e.data.html; }` | innerHTML sink reachable, "Missing origin validation", score 74 |
| 195 | live-captured `function anonymous(event) { … }` | innerHTML sink reachable, "Missing origin validation", score 74 |

The Play step (message replay to pick the "best handler") is not replicated,
but for single-handler fixtures the handler is the same, and Lane B's
`_analyzeSinkReachability` already covers sink reachability statically.
The remaining unvalidated piece is the dashboard's own report rendering and
exploitability labelling — presentation, not detection.

### 6.4 Platform runtime lane (the 194 question)

`node src/index.js runtime <url>` → `recordPage` (`src/runtime/recorder.js`,
addInitScript hooks `window.addEventListener`/`window.onmessage`, same model
as FrogPost). Run 2026-12-08 against `/f/` harness pages: 194 → 1 listener
registered, 2 invokes; 195 → 1, 2; 02 → 1, 2; 140 → 0 registered, 0 invokes;
188 → 0, 0. Runtime-vs-runtime is symmetric with FrogPost live capture. So
194 is a **static-only** gap for both tools, not a platform gap overall. The
platform's static lane is the differentiator for 140/188 (L=1 each
statically; both runtimes miss them).

## 7. DOMDig — what it does, and what it found

### 7.1 Model (read from `domdig.js` lines ~145–190)

DOMDig does NOT proactively send messages. Its injected `message` listener
observes messages the page receives, fuzzes each leaf of the observed object
with the payload (`fuzzObject`), and re-posts copies to the origin frame. It
needs an in-page sender/trigger — hence the seed-message harness. Findings
are `domxss` with `element: "postMessage/<origin>"`; `___xssSink` is
rewritten to `alert(1)` for display only (`replaceSinkName` in `utils.js`).

Caveat on `confirmed`: it defaults true unless explicitly false, and for
fuzz mode the URL hash itself contains the payload, so `confirmed: true` on
postMessage-path findings is vacuous (hash-mutation artifact, not proof the
payload came from the URL). The finding's value is that the handler executed
the payload's sink at runtime — execution confirmation, not a URL vector.

### 7.2 Results (58 targets, ~4.5 s per quiet page)

**Findings (postMessage-path domxss, 5 per fixture = one per payload): 02,
42, 160, 170, 190, 194, 195** — all unguarded-innerHTML handlers (170 via
its dead guard, Section 8.1). **Everything else 0**, including:

- All guarded handlers (guards correctly block the seed origin at runtime:
  01, 04, 07, 57, 74, 191, 198, 277, etc.).
- 141/264/265/261/262/263 (fetch/storage/window.name/img sinks — DOMDig has
  no such sinks; platform taint finds them).
- 16 (0 — its `event.data.origin` guard requires an `origin` field the
  fuzzer never supplies with the right value; platform alone is right).
- 140/188 (0 — port/document registrations invisible to DOMDig's window
  observer).
- 193/17 (sender-only — no verdict).
- All 3 bundles 0 (react-popup-leak: opener-null + no DOM sink;
  vue-iframe-storage: innerHTML behind BroadcastChannel, invisible to
  DOMDig; sdk-worker-channel: network fetch sink, not a DOM sink).

### 7.3 Crash on 68 — deterministic, upstream

**68 reproduces deterministically** (re-run confirmed 2026-12-08, ~34 s):
unguarded echo handler (`window.parent.postMessage(event.data, '*')`,
parent = top) + DOMDig's re-posting observer = feedback loop, crawl never
quiesces, then `scanDom`'s timeout fires `this.crawler.stop()` at
`domdig.js:270` with unbound `this` → `TypeError: Cannot read properties of
undefined (reading 'stop')`, process dies with no JSON output (batch
recorded exit 1; `results/domdig/68-wildcard-no-check.js.json` holds the
stack). This is an upstream DOMDig bug, not ours — do not fix upstream.
277 (guarded echo) did NOT loop: 5.9 s, 0 findings.

### 7.4 Flakes and slowness

- **17 and 179** crashed in the batch with transient `TargetCloseError:
  Target closed` but **re-ran cleanly to `[]`** (exit 0) — flakes, not
  fixture-caused (likely resource pressure while /tmp was filling).
- Slowness: 264 took 129 s, 265 took 30 s, 351 took 16.7 s — handlers that
  fetch/img-load to unresolvable hosts stall htcrawl's pending-request
  tracking (30 s per pending request). Normal pages ~4.5 s.

## 8. Per-target tables

Legend: **P** = platform (static), **F-B** = FrogPost Lane B (tracer;
score = risk score, higher = safer), **F-A** = FrogPost Lane A (live
capture: ✓ = handler captured), **D** = DOMDig (postMessage-path findings
/ 5 payloads; `crash` = process died, no JSON).

### 8.1 Core-12

| Fixture | P (L/S/W) | P guard / taint | F-B (score, issues) | F-A | D |
|---|---|---|---|---|---|
| 01-exact-origin | 1/1/0 | EXACT_ORIGIN_VALIDATION; taint postMessage | 1 handler, 97, "No message type check" | ✓ | 0 |
| 02-no-origin | 1/0/0 | unguarded innerHTML | 1, 74, "Missing origin validation" | ✓ | **5** |
| 04-regex-anchored | 1/1/0 | REGEX_VALIDATION; taint postMessage | 1, 91, "Missing origin validation" (FP) + "No message type check" | ✓ | 0 |
| 07-indirect-helper | 1/1/0 | INDIRECT_VALIDATION; taint postMessage | 1, 91, "Missing origin validation" (FP) + "No message type check" | ✓ | 0 |
| 08-partial-startswith | 1/1/0 | PARTIAL_VALIDATION; taint postMessage | 1, 84, "Missing origin validation" + "Weak origin comparison" + "No message type check" | ✓ | 0 |
| 16-false-positive-wrong-value | 1/0/0 | NO_ORIGIN_ACCESS_OBSERVED; dataflow innerHTML | 1, 80, no issues (FN) | ✓ | 0 |
| 17-wildcard-sender | 0/1/1 | taint postMessage | 0 handlers (sender-only) | — (correct) | 0 |
| 42-two-listeners | 2/1/0 | 2 listeners; taint postMessage | 2, [97, 74], "No message type check" + "Missing origin validation" | ✓ (both) | **5** |
| 57-set-has-gap | 1/1/0 | ALLOWLIST_VALIDATION; taint postMessage | 1, 91, "Missing origin validation" (FP) + "No message type check" | ✓ | 0 |
| 68-wildcard-no-check | 1/1/1 | taint postMessage | 1, 91, "Missing origin validation" + "No message type check" | ✓ | **crash** (7.3) |
| 74-url-object-origin | 1/1/0 | taint postMessage | 1, 95, "No message type check" | ✓ | 0 |
| 160-listener-remove-reregister | 2/0/0 | 2 listeners | 2, [80, 74], "Missing origin validation" | ✓ (h1, h2) | **5** |

### 8.2 Extended — leaks and senders (the discriminating categories)

| Fixture | P | F-B | D | Note |
|---|---|---|---|---|
| 141-json-parse-flow | L=1 EXACT; taint `fetch` | no sinks | 0 | FrogPost misses the fetch sink; platform taint finds it |
| 190-wildcard-plus-nocheck | L=1, S=1, W=1 | 1 handler, "Missing origin validation"; no wildcard issue | **5** | wildcard sender: only platform flags it |
| 191-exact-plus-wildcard-sender | L=1, S=1, W=1 | 1 handler | 0 | guarded receiver + wildcard sender; only platform separates the two |
| 193-three-senders | L=0, S=3, W=1 | 0 handlers | 0 | sender-only; neither dynamic tool has a verdict |
| 194-eval-listener-unknown | L=0 static; runtime 1 listener / 2 invokes | 0 handlers (eval string) | **5** | static-only gap for both; platform runtime lane captures it; FrogPost live agent also captures it |
| 195-function-constructor-unknown | L=1 (manifest: parsed and analysed) | extractor unresolved | **5** | FrogPost tracer cannot extract; its live agent captures `function anonymous(event)` |
| 198-dataflow-json-stringify-sink | L=1 EXACT; taint innerHTML | — | 0 | guarded; DOMDig correctly 0 |
| 261-leak-localstorage-token | L=1; taint `localStorage` | storage sink found, reachable | 0 | DOMDig has no storage sink |
| 262-leak-window-name-nocheck | L=1; taint `window.name` | no sinks | 0 | both dynamic tools miss the window.name leak |
| 263-leak-sessionstorage-token | L=1; taint `sessionStorage` | storage sink found, reachable | 0 | as 261 |
| 264-leak-fetch-token-in-url | L=1; taint `fetch` | no sinks | 0 (129 s) | FrogPost + DOMDig miss the fetch leak; DOMDig stalls on the unresolvable host |
| 265-leak-img-pixel-token | L=1; taint `subresource-url` | img-pixel found, mislabelled as `iframe.src`/`script.src`/`appendChild` (score 46) | 0 (30 s) | FrogPost finds the pixel but under the wrong sink names |
| 270-window-name-token-forward | L=0, S=1; taint `postMessage` (window-name source) | 0 handlers | 0 | sender-only; platform taint traces window.name → postMessage |
| 271-bypass-open-redirect-forward | L=1, S=1, W=1 | 1 handler; no wildcard issue | 0 | wildcard forwarder; only platform flags the wildcard |
| 272-bypass-fragment-token-to-iframe | L=1, S=1, W=1 | 1 handler; no wildcard issue | 0 | as 271 |
| 277-exact-receiver-wildcard-sender | L=1, S=1, W=1 | 1 handler | 0 | guarded echo does not loop DOMDig (5.9 s); platform separates receiver guard from sender wildcard |
| 278-sender-to-event-origin | L=1, S=1; taint postMessage | 1 handler | 0 | `event.source.postMessage(data, event.origin)` — safe echo; all agree 0 |
| 140-messagechannel-port | L=1 static; runtime 0 | Lane B over-measures (port `onmessage`); live agent misses | 0 | both runtimes blind; only platform static finds it |
| 188-listener-document | L=1 static; runtime 0 | Lane B over-measures (`document.addEventListener`); live agent misses | 0 | as 140 |
| 351-referer-leak | L=0; taint hops include callback-param / url-location | 0 handlers | 0 (16.7 s) | referer leak: platform taint only |
| 354-referer-same-origin | L=0; taint url-params | 0 handlers | 0 | as 351, same-origin variant |
| 356-exchange-body | L=0; taint `fetch` | 0 handlers | 0 | fetch leak, no listener |
| 357-exchange-compromised | L=0, S=1, W=1; taint `postMessage`/`fetch` | 0 handlers | 0 | wildcard sender + fetch leak, no listener; only platform sees either |

Remaining extended fixtures (guard-shape / allowlist / regex variants —
05, 75, 76, 107, 108, 110, 161, 166, 168, 169, 171, 173, 175, 176, 179,
187, 189, 273, 274, 281, 282): the platform classifies each guard shape
(EXACT / REGEX / ALLOWLIST / PARTIAL / HOSTNAME_ONLY); FrogPost flags
"Missing origin validation" on most of them (its origin regex only matches
`===`/`!==`/`==`/`!=` on `.origin`); DOMDig is 0 on all of them (guards
block the seed origin at runtime, or the fixture has no DOM sink). Full
per-file numbers are in `/tmp/v17/aggregate.json` and the per-file result
JSONs under `/tmp/v17/results/`.

### 8.3 Bundles

| Bundle | P | F-A (live capture) | D |
|---|---|---|---|
| react-popup-leak | L=0, S=1 (W=1, minified `l` posts `location.href` to opener `*`) | ✓ minified handler `l` captured | 0 (re-run 2026-12-08, exit 0, `[]`) |
| vue-iframe-storage | L=0; innerHTML behind BroadcastChannel | ✗ (BroadcastChannel `onmessage` not hooked) | 0 |
| sdk-worker-channel | L=0; taint `fetch` via worker channel | ✓ minified handler captured | 0 |
| webcrack-obfuscated | L=0 (direct); 2/2/4 recovered with `--deobfuscate` (opt-in) | not run live | not run (multi-file) |
| 337-real-bundle-react | L=0 | not run live | not run (multi-file) |
| 338-real-bundle-vue | L=0 | not run live | not run (multi-file) |
| 339-real-bundle-sdk | L=0 | not run live | not run (multi-file) |
| 345-crosswindow-broadcastchannel | L=0 | not run live | not run (multi-file) |
| 349-crosswindow-postmessage-chain | L=0 | not run live | not run (multi-file) |

### 8.4 The 170 question — investigated, NO src fix

`170-allowlist-port-confusion.js`: guard `if (event.origin ===
'https://app.example.com:443') return;` then innerHTML. An origin never
includes default port :443, so the guard never engages; the sink is
reachable from any origin. DOMDig fires 5/5 (runtime proof). The platform:
listener state `EXACT_ORIGIN_VALIDATION`, but its own polarity-aware guard
linking already reports the operation as `guardedBy: null,
validationLinked: false, unguardedOperationCount: 1`, reason "1
operation(s), 1 unguarded", and dataflow `dataReachesSink: true, CONFIRMED`.
So the platform does NOT miss the vulnerability at operation level — only
the listener-level state label is form-based. `169-allowlist-trailing-slash.js`
is the mirror: `!==` + trailing-slash value, fail-closed dead guard,
operation correctly `guardedBy: EXACT_ORIGIN_VALIDATION, validationLinked:
true`, 0 unguarded; DOMDig 0. Fixture 169's own note records it as EXACT
"with this limitation in the notes", and the manifest records EXACT for
both — changing the label would break the manifest/benchmark contract.

Decision: **no v17 src fix for 170/169**. Recorded as a v18 candidate
(Section 9.1). DOMDig corroborated rather than newly found here.

## 9. What each tool finds that the platform misses — and v18 items

**Nothing either tool finds is a genuine platform miss.**

- FrogPost live capture finds 194/195 handlers the platform's *static*
  analysis misses — but the platform's *runtime* lane captures both
  (Section 6.4), so there is no platform gap overall.
- DOMDig proves sink execution at runtime where the platform claims it
  statically (02, 42, 160, 170, 190, 194, 195) — execution confirmation,
  not a new finding. It corroborated the platform on 170.
- No src fix was made; no pinning fixture/test was added (nothing to pin).

### 9.1 v18 candidate: dead-exact guard label refinement

Exact comparisons against values an origin can never equal — default ports
(`:443`/`:80`) and trailing slashes — leave the listener labelled
EXACT_ORIGIN_VALIDATION while the guard can never engage (170) or never
fails closed the intended way (169). The operation-level verdict is already
correct (guardedBy null / unguardedOperationCount 1 for 170; correctly
linked for 169), so this is a label refinement only: add a listener-level
state (e.g. `EXACT_BUT_UNREACHABLE_VALUE`) for exact comparisons against
impossible origin values, without changing the manifest/benchmark contract
for 169/170 until the contract is versioned. Evidence: 170 DOMDig 5/5;
platform `guardedBy: null, validationLinked: false,
unguardedOperationCount: 1`, dataflow CONFIRMED.

### 9.2 v18 proposal only (not agreed): runtime recorder coverage for port/document registrations

The platform's runtime recorder (like FrogPost's agent and DOMDig's
observer) hooks only `window.addEventListener` / `window.onmessage`, so
140 (MessageChannel port) and 188 (`document.addEventListener`) are
invisible at runtime — the static lane covers them. Extending the recorder
to port/document registrations is a possible v18 hardening item, not a gap:
no live tool in this comparison covers them either.

## 10. Fransyfox — still blocked, untouched

Fransyfox was **not** cloned, installed, or run: the task's go-ahead covered
FrogPost and DOMDig only ("do all please" for these two). It remains blocked
pending approval. Note for the coordinator: it is the remaining leg of the
head-to-head proof (with Burp DOM Invader and FancyTracker still unproven
too, per the v16 position).

## 11. Reproduction notes

- Scratch: `/tmp/v17/` — `trial-set.json`, `platform-baseline.js`,
  `frogpost-laneb.js`, `frogpost-lanea-capture.js`, `frogpost-debug.js`,
  `frogpost-trace-attempt.js`, `frogpost-trace-attempt2.js`,
  `frogpost-trace-xorigin.js`, `frogpost-trace-v17test.js`,
  `frogpost-trace-v17test2.js`, `diag-resolver*.js`, `server.js`,
  `domdig-batch.js`, `domdig-payloads.json`, `domdig-batch.log`,
  `aggregate.js`, `aggregate.json`, `server*.log`.
- Results: `/tmp/v17/results/platform/summary.json` (+ per-file),
  `/tmp/v17/results/frogpost-laneb/summary.json`,
  `/tmp/v17/results/frogpost-lanea/capture-v3.json` (authoritative live
  capture), `trace-attempt.json`, `/tmp/v17/results/domdig/*.json`
  (58 files).
- Upstream code cited: FrogPost `static/tracer.js` lines ~79
  (securityChecks), ~100–360 (`analyzeHandlerForVulnerabilities`,
  `_analyzeSinkReachability`), ~1071–1330 (`handleTraceButton`);
  `dom_injection_agent.js` lines ~38 (`isActive`), ~153
  (`sendHandlerImmediately`), ~561 (addEventListener override), ~123
  (`sendToBackground`); `background.js` lines ~208 (StorageBatcher, 100 ms
  flush), ~1478 (`fetchInitialState`), ~1880 (`handler-detected` →
  in-memory `handlerCache` only); `dashboard/dashboard.js` lines 888–896
  (`isLocalDevUrl`), 2240–2357 (endpoint grouping, local-dev filter).
  DOMDig `domdig.js` lines ~145–190 (postMessage observer/fuzzer), ~270
  (`this.crawler.stop()` bug), ~324–371 (retryScan/runFuzzer), `utils.js`
  `replaceSinkName` (display-only `___xssSink` → `alert(1)`).
- Prior survey: `docs/research/tool-survey-measured-runs.md` (§7 blocked
  DOMDig/FrogPost/Fransyfox; §2 trial set; §3 master table).
- Environment: egress via no-auth proxy `http://198.19.0.1:3128`
  (registry + git); one transient `ECONNREFUSED` on a Chrome download.
  Chrome: Playwright full Chromium 1248 at
  `/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`
  (used for both FrogPost Lane A and DOMDig via
  `PUPPETEER_EXECUTABLE_PATH`). `/opt/meta-chromium/chrome` (Muse Browser
  158.0.8127.123) exists but was not used.
- The harness server (`/tmp/v17/server.js`, pid varies) was left running on
  127.0.0.1:8901/8902 at the end of this task; it serves only synthetic
  fixtures and is safe to stop.
