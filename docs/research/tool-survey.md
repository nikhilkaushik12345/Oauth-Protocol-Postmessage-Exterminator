# Open-Source Tool Survey — postMessage / Listener Detection

Date: 2026-12-08. Platform baseline: v13 (278/278 tests, 1,477/1,477 fixtures,
precision/recall 1.000, resolution 0.996; Semgrep 426 / CodeQL 775 cross-checks,
platform-miss 0 on both). A tool earns ADD only if it adds detection the
platform does not already have, or a head-to-head comparator it has not yet
been measured against. REFERENCE = cite / compare / borrow patterns from.
SKIP = no gain for this platform.

Method: four parallel survey agents + coordinator spot-checks, using
`browser.search` / `browser.open` on public pages only, no sign-in, nothing
installed or run (installability below is documented-only unless stated).
Unverified items are marked unverified; nothing invented.

Parts (full entries, per-tool verdicts):
- [tool-survey-static.md](sandbox://workspace/oauth-postmessage-platform/docs/research/tool-survey-static.md) — 13 tools
- [tool-survey-runtime.md](sandbox://workspace/oauth-postmessage-platform/docs/research/tool-survey-runtime.md) — 25 tools
- [tool-survey-postmessage.md](sandbox://workspace/oauth-postmessage-platform/docs/research/tool-survey-postmessage.md) — 32 tools
- [tool-survey-bundle-scope.md](sandbox://workspace/oauth-postmessage-platform/docs/research/tool-survey-bundle-scope.md) — 35 tools

Total surveyed: ~105 tool entries (some overlap across parts, e.g. FrogPost,
Semgrep, CodeQL appear in several). Unique tools: ~85.

## Top 10 ADD candidates — ranked by detection gain for postMessage listeners

### 1. FrogPost — ADD (head-to-head comparator + guard extraction)
- Repo: https://github.com/thisis0xczar/FrogPost — MIT, JavaScript, v3.0.3,
  Black Hat Arsenal Europe 2025 (Ben Shitrit & Levkovich), ~110 stars.
- What: Chrome extension combining live postMessage monitoring, AST-based
  static analysis, dynamic testing, guard-condition extraction, sink taint,
  "zombie handler" detection, URL-list bulk mode, optional AI layer.
- Why #1: the single closest existing tool to the platform's own design,
  independently built — and the only open-source head-to-head comparator
  available. Run both over the same fixture/live corpus and diff:
  guard extraction vs v13 polarity-aware guard linking; zombie-handler
  recall vs the platform's listener enumeration.
- How to add: do NOT vendor it (extension-bound, no pure CLI). Run it as an
  oracle on a shared corpus; port any guard shape it extracts that the
  platform misses into a fixture. Skip its LLM layer.
- Gain: high — the only comparator that can falsify the platform's claims.

### 2. fransr/postMessage-tracker — ADD (runtime hook design + ground truth)
- Repo: https://github.com/fransr/postMessage-tracker (per survey; licence
  unverified). Frans Rosén's tracker.
- What: canonical listener enumeration — short-lived, interaction-gated,
  subframe listeners, wrapper unpacking (jQuery/Raven/Rollbar/Bugsnag/
  New Relic), anonymous/bound handlers.
- How to add: use as the ground-truth design for the runtime hook and as a
  manual cross-check corpus. Its hook shape (wrap `addEventListener` before
  app code runs, wrap each `message` handler) is the canonical primitive.
- Gain: high — listener recall is the foundation; a missed listener is a
  missed everything.

### 3. PMHook pattern — ADD (the pattern, not code)
- No public repo found (licence unverified); pattern from AppCheck/Sec-1.
- What: minimal `addEventListener` + handler wrap, portable to Playwright
  `addInitScript` / CDP `Page.addScriptToEvaluateOnNewDocument`.
- How to add: implement in the platform tracer via `addInitScript`; handle
  the cases these tools call out: short-lived listeners, interaction-gated
  listeners, wrapper libraries, anonymous/bound functions.
- Gain: high — converges with Posta's `agent.js` and Rosén's tracker on the
  same primitive; three independent tools agreeing is the signal.

### 4. webcrack — ADD (bundle first stage)
- Repo: webcrack (MIT, TypeScript, CLI + library, v2.16.0 per survey).
- What: deobfuscates obfuscator.io, unminifies, unpacks webpack/browserify,
  scope-aware transforms.
- How to add: first stage on any bundle before the platform's AST pass.
- Gain: high — real-world bundles are where static detection dies; this
  recovers the code the analyser needs to see.

### 5. wakaru — ADD (bundler coverage webcrack lacks)
- Repo: wakaru (Apache-2.0, Rust/SWC, CLI).
- What: unpacks webpack / esbuild / Bun / Browserify / Metro, recovers
  modern syntax.
- How to add: second deobfuscation stage, complementary to webcrack.
- Gain: high — covers the bundlers webcrack doesn't.

### 6. coleleavitt/jsbeautify — ADD, trial first (broadest unpacker + scope export)
- Repo: coleleavitt/jsbeautify (MIT, Rust/Oxc). Pin exact repo/commit before
  adopting (0xdevalias listing vs coleleavitt repo needs disambiguating —
  unverified).
- What: broadest unpacker (webpack/Turbopack/Next.js/esbuild/Bun/Angular),
  rebuilds source trees from source maps, project-mode cross-chunk naming,
  uniquely exports Oxc's scope/symbol table as JSON (`jsbeautify scope`).
- How to add: trial on the platform's bundled fixtures; if the scope export
  holds, feed it to the scope engine (see #9).
- Gain: high if the scope export verifies, medium otherwise.

### 7. DOMDig — ADD (dynamic cross-check)
- Repo: DOMDig (GPL-3.0, Node, headless Chromium CLI).
- What: only headless/CLI dynamic DOM XSS scanner with SPA crawling and
  execution-confirmed sinks. Drives the page; finds sinks by execution,
  not by reading code. Does NOT model postMessage as a source.
- How to add: cross-run both over the same live corpus; DOMDig finds what
  driving finds, the platform finds what reading finds — the diff is the gap.
- Gain: medium-high — the dynamic complement; also ships as a Burp extension.

### 8. authgent — ADD (server-side OAuth bracket)
- Repo: https://github.com/authgent/authgent (Python CLI,
  `authgent-server lint`).
- What: only live OAuth-server auditor found: 15 RFC-mapped checks incl. a
  PKCE advertise-drift heuristic. Audits server behaviour, not source code.
- How to add: run its cheap metadata probes as a pre-filter/classifier over
  the same MCP domain lists; together with the platform's client-side
  analysis it brackets the whole OAuth flow.
- Gain: medium — server side the platform doesn't cover at all.

### 9. One scope engine: @babel/traverse OR eslint-scope OR oxc_semantic — ADD (pick exactly one)
- @babel/traverse (MIT, JS) — already the platform's foundation parser;
  eslint-scope (BSD-2-Clause, JS) — smallest; oxc_semantic (MIT, Rust) —
  fastest. Do NOT adopt two.
- What: lexical scope / symbol resolution — the base the scoped-taint
  question (below) is built on.
- How to add: @babel/traverse is already in use; the decision is whether
  oxc_semantic's speed is worth a second engine. Default: stay with Babel.
- Gain: medium — foundation, not a new detection by itself.

### 10. mozilla/source-map + source-map-js — ADD (behind one adapter)
- Both BSD-3-Clause. The canonical source-map libraries.
- What: map every minified position back to its original file/line.
- How to add: check for a shipped `.map` before heavy deobfuscation; one
  adapter over both libraries (prefer source-map-js where sync is needed).
- Gain: medium — taint paths are only trustworthy if their locations are.

### Already in use (ADD, keep as regression oracles)
- **CodeQL** (`js/missing-origin-check`, medium precision;
  `js/cross-window-information-leak`, high precision) — 775 findings,
  platform-miss 0. Keep as oracle, not in-engine. Blind spot: treats any
  origin/source equality test as a sanitiser without judging soundness
  (e.g. always-true validators). CLI free for OSS/research only.
- **Semgrep** (LGPL-2.1 engine; registry `p/clientside-js`:
  `insufficient-postmessage-origin-validation`,
  `wildcard-postmessage-configuration`) — 426 findings, platform-miss 0.
  Community Edition is intraprocedural only; its rules are locators, not
  verdicts. Platform ships its own rules in `semgrep/rules/postmessage.yml`.
- **Playwright + Puppeteer + raw CDP** (Apache-2.0) — headless harness stack;
  the tracer is injected via `addInitScript` / `evaluateOnNewDocument`.
- **chrome-devtools-mcp / Playwright MCP** (Apache-2.0) — agent-operable
  runtime driving; pick one.
- **eslint-plugin-browser-security** (Interlace, 46 rules, licence
  unverified) — ADD as a rule set to port: the only ESLint plugin found
  with both a listener-side origin-check rule and a message-data→`innerHTML`
  rule. Misses variable-held `'*'`, which the platform's data-flow layer
  is built to catch.
- **REstringer** (MIT) — string-reconstruction specialist; cross-check vs
  webcrack. **ast-grep** (MIT) — pattern finder only (its own FAQ: no
  scope/type/taint). **js-beautify** (MIT) — formatting pre-step only.

## REFERENCE (cite / compare / borrow patterns — do not integrate)
- **Burp DOM Invader** — proprietary, interactive, no headless; the
  head-to-head the platform hasn't run yet. Its canary + auto-mutate +
  resend loop is the confirmation mechanism to emulate.
- **FancyTracker** — passive postMessage monitor (Firefox/Chrome extension).
- **Posta** — `agent.js` at `document_start` hooks `addEventListener`;
  converges with PMHook on the hook primitive.
- **PMForce** — forced execution + lightweight taint + Z3 exploit generation;
  paper only, no repo found; 252 flows / 111 auto-exploitable on top-100k.
- **Ichnaea + Augur** — listener arguments as first-class taint sources;
  Ichnaea has no confirmed repo; Augur is Node-only (`nuprl/augur`).
- **DEXTERJS** — character-precise dynamic taint, 820 zero-day DOM-XSS on
  Alexa top 1000; paper + cloud proxy only, no confirmed public repo.
  Its character-precision model is the taint bar to match.
- **Jalangi2** — selective record-replay dynamic analysis framework; the
  engine behind NodeTaintProxy / many taint prototypes.
- **Joern** (Apache-2.0) — code-property-graph / taint rival to CodeQL; no
  postMessage query found (unverified).
- **SonarJS S2819** — Hotspot rule for postMessage origin checks; known
  false positives on non-`message` events; no standalone CLI verified.
- **Synchrony** — REFERENCE only (GPL-3.0 copyleft bars vendoring).
- **javascript-obfuscator** — REFERENCE as a fixture generator.
- **StateHunter, htcrawl, findom-xss, dalfox, XSStrike, Xbow, OWASP ZAP
  rule 40026** — DOM XSS scanners; ZAP 40026 is documented to have missed
  Juice Shop's built-in SPA DOM XSS (Dec 2025) — a case the platform
  should demonstrably catch.
- **mcp-authscan, SecureMCP, OAuthLint** — MCP/OAuth scanners; no dedicated
  OAuth-implementation scanner found in the `oauth-security` topic
  (11 repos, checked live).

## SKIP (with reason)
- eslint-plugin-security — no postMessage rule at all despite the name.
- @microsoft/eslint-plugin-sdl — archived 2026-08-13, sender-side
  wildcard rule only.
- Esprima / Shift — redundant parsers (Shift is a different AST dialect).
- jsTaint (GPLv3, 2011), npm `taint` 0.0.1 stub, DynamicTaintJS — no
  verifiable substance; the real Node taint answer is Jalangi2/Ichnaea/
  Augur/NodeProf.
- de4js — archived 2021. humanify — LLM-based, non-deterministic.
- vite-bundle-visualizer — its own README says use rollup-plugin-visualizer.
- Statoscope — entirely unverified. mazen160/domxss-scanner — repo 404 on
  2026-12-08. postMessage-logger, a userscript gist, yaph/domxssscanner,
  siwecos HSHS scanner — no gain.

## The scoped-taint question — scope, token flow, listener attachment

The user's question: does the universal approach also use scope — the
addition through which the code or access token passes — and the
postMessage listeners attached to it?

### What scope means here (5 rungs)
1. **Lexical scope** — closure / function / block: where a variable is
   visible, where a handler closes over a token.
2. **Module scope** — file / bundle chunk: which module a listener lives in,
   which chunk a token crosses.
3. **Realm / window scope** — which `window` (opener, popup, iframe) a
   listener is registered on and a token lives in.
4. **Frame tree** — parent/child/opener relations: who can `postMessage`
   to whom, and with what `targetOrigin`.
5. **Worker scope** — dedicated/shared/service workers, `MessageChannel`
   ports: a separate realm with its own listeners.

### Which tools model scope — and how far
- **Rungs 1–2 are modelled well.** eslint-scope, @babel/traverse and
  oxc_semantic give lexical scope and symbol tables; webcrack / wakaru /
  jsbeautify recover module boundaries from bundles (jsbeautify's
  cross-file naming is an unverified vendor claim).
- **Rungs 3–5 are modelled by no surveyed static tool.** No static tool
  attributes a listener to a specific window/frame/worker, resolves a
  `postMessage` target window or a variable-held `targetOrigin`, unwraps
  framework wrappers statically, or tracks a token across a postMessage hop.
- **Only runtime tools do per-frame attribution:** Fransyfox / Rosén's
  tracker (per-frame listener enumeration), DOM Invader (frame-graph
  attribution), FrogPost (listener discovery incl. zombie handlers).
- **Token-tracking ceiling off the shelf** is Semgrep CE's intraprocedural
  taint (cross-file is paid Pro). Cross-frame/worker taint, dynamic
  registration, worker-scope labelling, source-map-aware taint, and
  polarity-aware guard→listener linking are gaps no tool covers.

### What the platform already does (v13)
- Taint sources (synthetic `code` / `id_token` / `access_token`, `state`,
  `nonce`, `code_verifier`, profile fields) propagate statically and at
  runtime through assignments, objects/arrays, calls/returns,
  `await`/`.then`, JSON, URL parsing, templates, storage and postMessage —
  every hop with file/line evidence — into one unified static+runtime+
  cross-window taint graph, with a taint timeline per event.
- Leak = tainted value reaches a sink / untrusted window / wildcard /
  unguarded listener, with the full path.
- Guard linking is polarity-aware (v13): a sink after
  `if (origin === X) return;` is unguarded, not guarded.
- The event-breaker graph (`src/graph/`) answers, for one listener: its
  registration site, handler, every `event.origin`/`source`/`data` read,
  every string/template/regex/allowlist touched, every branch/guard, every
  sink with guarded true/false, upstream senders and downstream receivers.

### What no tool does — and the platform must add (the gap)
1. **Scoped taint labels on every hop.** Each taint hop must carry its
   scope rung: lexical (closure/module), realm (`window` identity),
   frame-tree position, worker/port. A token that crosses a postMessage
   hop changes realm — that hop must be labelled as a realm crossing,
   not just a data-flow edge.
2. **Listener attachment per scope.** Every listener record must carry:
   which window/frame/worker it is attached to, whether it was registered
   dynamically (after load, after interaction, inside a callback), and
   whether it is a zombie (registered, never removed, handler replaced).
   FrogPost's zombie concept + Rosén's short-lived/interaction-gated
   enumeration are the checklist.
3. **Target-window / targetOrigin resolution per sender.** For each sender:
   resolve the target window variable to a frame-tree node and the
   `targetOrigin` expression to a value or PARTIALLY_RESOLVED/UNKNOWN —
   never guessed. A variable-held `'*'` is the case every surveyed
   ESLint/Semgrep rule misses.
4. **Cross-realm taint stitching rule.** A leak is confirmed only when the
   static scoped path and the runtime canary observation agree *in the
   same scope* — same window, same frame, same listener. Static-only =
   candidate gadget; dynamic-only = unexplained leak.
5. **Worker / MessageChannel scope.** Dedicated/shared/service workers and
   `MessageChannel` ports are separate realms with their own listeners;
   CodeQL misses them (6 missed detections in v13: BroadcastChannel/
   MessageChannel receivers). The platform must label worker scope
   explicitly and treat a port transfer as a realm crossing.

## What remains unverified
- Licences for eslint-plugin-browser-security, postMessage-tracker,
  PMHook, and ~17 licences in the postMessage part (§7 of that file).
- Whether jsbeautify's cross-file naming / scope export holds in practice
  (trial first; pin exact repo/commit).
- Joern postMessage query (none found — unverified, not "does not exist").
- DEXTERJS / Ichnaea / PMForce / AFFOGATO / Gelato repos — none confirmed;
  papers only. Do not plan integrations around them.
- DOM Invader / FrogPost / FancyTracker head-to-head runs — not yet run;
  FrogPost is the feasible open-source leg, DOM Invader the manual oracle.
- Installability: nothing was installed in this survey; "headless/CLI"
  claims are documented-only unless a part file says verified.
