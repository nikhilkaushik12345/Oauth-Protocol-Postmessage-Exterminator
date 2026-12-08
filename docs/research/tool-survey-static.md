# Static-analysis tool survey — postMessage / listener detection

Survey date: 2026-12-08 (IST). Method: public web search (`browser.search`)
and public page-text fetch (`browser.open`) only. No sign-in, no credentials,
no live browser, nothing installed, nothing run. Every claim below is either
sourced to a page actually read in this session or marked **unverified**.
Where a page did not state a fact, that is recorded as a gap, not filled in.

Context: the platform (v13, per MEMORY.md) already cross-checks against
Semgrep (426 findings) and CodeQL (775 findings) with platform-miss 0 on both,
already ships its own Semgrep rules in `semgrep/rules/postmessage.yml`
(`postmessage-wildcard-target-origin`,
`postmessage-missing-origin-check-before-innerhtml`), and already parses JS
with `@babel/parser` + `@babel/traverse` (see `package.json`, `src/parser.js`).
Verdicts below are relative to that baseline — "ADD" means worth integrating
or porting, not "unknown to the platform".

Verdict key: **ADD** = integrate / port / use as oracle. **REFERENCE** = keep
as a reference (rule logic, test corpus, or watchlist); do not integrate.
**SKIP** = no gain for this platform's purpose.

## Summary table

| # | Tool | Headless/CLI | Verdict | postMessage-listener gain |
|---|------|--------------|---------|---------------------------|
| 1 | CodeQL | Yes (documented) | ADD (cross-check oracle) | HIGH |
| 2 | Semgrep (+ registry) | Yes (documented) | ADD (already in use) | MEDIUM |
| 3 | eslint-plugin-browser-security | Yes, via `npx eslint` (documented) | ADD (port its 3 postMessage rules) | MEDIUM–HIGH |
| 4 | @babel/parser + @babel/traverse | Library, not a CLI | ADD (already in use — foundation) | FOUNDATIONAL |
| 5 | Acorn (+ acorn-walk) | Library, not a CLI | REFERENCE | NONE over Babel |
| 6 | eslint-plugin-no-unsanitized | Yes, via `npx eslint` (documented) | REFERENCE | LOW–MEDIUM (sink-side only) |
| 7 | Joern (+ joern-scan) | Yes (documented) | REFERENCE | UNVERIFIED / LOW as-is |
| 8 | SonarJS / SonarQube (S2819) | Scanner CLI + server (documented) | REFERENCE (rule logic only) | LOW–MEDIUM |
| 9 | GitHub topics (postmessage / dom-xss / taint-analysis) | n/a (discovery surface) | REFERENCE (watchlist) | LOW (discovery, not detection) |
| 10 | eslint-plugin-security | Yes, via `npx eslint` (documented) | SKIP (for postMessage) | NONE |
| 11 | @microsoft/eslint-plugin-sdl | Yes, via `npx eslint` (documented) | SKIP (archived) | LOW (sender-side only) |
| 12 | Esprima | Library, not a CLI | SKIP | NONE over Babel |
| 13 | Shift parser | Library, not a CLI | SKIP | NONE over Babel |

Counts: 13 entries surveyed. ADD 4, REFERENCE 5, SKIP 4.

---

## 1. CodeQL (GitHub)

- **Repo URL:** https://github.com/github/codeql (query library; engine is the
  CodeQL CLI bundle)
- **License:** Query library MIT (per secondary sources read); the CodeQL CLI
  itself is under the GitHub CodeQL Terms and Conditions, not an OSI licence —
  free for academic research and for analysing open-source code, paid GitHub
  Code Security / Advanced Security licence required for private code.
- **Language:** QL (query language) + extractors; JS/TS supported with no
  build step (`codeql database create --language=javascript`).
- **What it detects (postMessage):**
  - `js/missing-origin-check` — "Missing origin verification in `postMessage`
    handler". Kind `problem`, security severity 5, severity `warning`,
    precision **medium**, CWE-20 / CWE-940, in
    `javascript-security-extended.qls` and `javascript-security-and-quality.qls`.
    Flags a `message` handler that uses `event.data` (documented example:
    `eval(event.data)`) without checking `event.origin`. A later change
    (commit `53b26eb`, "JS: promote the `js/missing-origin-verification`
    query") treats an equality test on `e.origin`/`e.source`, and inclusion
    tests, as sanitisers. CodeQL 2.26.1 (July 2025) extended coverage to
    Angular `@HostListener('window:message', …)` parameters as flow sources
    (per the platform's earlier harvest note in
    `docs/research/harvest-tooling.md` §6).
  - `js/cross-window-information-leak` — "Cross-window communication with
    unrestricted target origin". Kind `path-problem`, security severity 4.3,
    severity `error`, precision **high**, CWE-201 / CWE-359, in
    `javascript-code-scanning.qls` plus the security suites. Flags
    `window.postMessage(data, '*')` carrying sensitive data.
  - Docs read: https://codeql.github.com/codeql-query-help/javascript/js-missing-origin-check/
    and https://codeql.github.com/codeql-query-help/javascript/js-cross-window-information-leak/
- **How it works:** Compiles source into a relational database (structure,
  control flow, data flow), then runs declarative QL queries; signature
  capability is inter-file taint tracking, source → sink across module
  boundaries. SARIF output (`--format=sarif-latest`).
- **Headless/CLI:** YES — documented (`codeql database create`,
  `codeql database analyze`). Not run in this session (no install per task);
  status is documented-only, not verified by execution here.
- **Verdict: ADD** — as a cross-check oracle, not as an in-engine component.
  Reason: the two-query split (inbound listener vs outbound wildcard sender)
  is the right taxonomy and its sanitiser model is the closest existing
  analogue to the platform's guard-linking; the platform already cross-checks
  against it (775 findings, platform-miss 0 per v13 notes). Keep using it to
  validate the platform, and keep its known blind spot in mind: a check is
  treated as a sanitiser without judging whether it is *sound* (a helper
  like `isCompanyDomain(origin)` that ignores its argument and returns
  `true` passes the query — the Raz0r case; see harvest-tooling.md §6).
- **Expected detection gain for postMessage listeners:** HIGH as an oracle /
  second opinion on listener findings; MEDIUM precision on the listener query
  itself means its hits need the platform's own guard-soundness audit before
  they count as findings.

## 2. Semgrep (Semgrep, Inc. — Community Edition)

- **Repo URL:** https://github.com/semgrep/semgrep
- **License:** Engine LGPL-2.1. Registry rules under the separate Semgrep
  Rules License. Cross-file / cross-function analysis is a proprietary Pro
  engine (`semgrep install-semgrep-pro`, login required) — Community Edition
  is intraprocedural (single function / single file), so it misses
  cross-function taint flows.
- **Language:** Python + OCaml core; rules in YAML; 30+ languages incl.
  JavaScript / TypeScript / JSX / TSX.
- **What it detects (postMessage):** Registry pack `p/clientside-js`
  (https://semgrep.dev/p/clientside-js) contains, among 6 rules:
  - `javascript.browser.security.insufficient-postmessage-origin-validation`
    — "No validation of origin is done by the addEventListener API…
    Cross-Site Scripting (XSS)". Severity warning.
  - `javascript.browser.security.wildcard-postmessage-configuration` —
    `window.postMessage()` target origin `'*'`; information disclosure.
  - Plus `dom-based-xss` and `raw-html-concat` in the same pack.
  Community-authored variants (e.g. Bernardo de Araujo's 2021
  postMessage-origin-validation rule, https://bernardoamc.com/semgrep-post-message/)
  match inline and named handlers and treat `===`/`!==`/regex tests on
  `evt.origin` as safe; taint-mode rules can trace `event.data` to
  `chrome.runtime.sendMessage` and other sinks (Spaceraccoon extension work).
- **How it works:** Parses each file (mostly tree-sitter) into a syntax tree
  and matches YAML patterns with metavariables (`$X`, `...`); supports
  `pattern`, `pattern-either`, `pattern-not-inside`, `patterns`, and taint
  mode (`mode: taint`, `pattern-sources` / `pattern-sinks` /
  `pattern-sanitizers`). JSON and SARIF output.
- **Headless/CLI:** YES — documented (`semgrep scan --config auto`,
  `semgrep --config <ruleset> <path>`, `--json` / `--sarif`). Not run in this
  session; documented-only.
- **Verdict: ADD** — already in use. Reason: cheapest credible cross-check
  for the platform's listener findings; the platform already ships its own
  narrow rules in `semgrep/rules/postmessage.yml` and cross-checked 426
  findings at v13. The registry rules are a useful second locator set, but
  note the platform's own comment in that file: Semgrep cannot express "no
  origin check anywhere in the handler" as a pure negative pattern, so its
  rules are locators, not verdicts — every hit still needs the platform's
  validation-to-operation linking.
- **Expected detection gain for postMessage listeners:** MEDIUM. Finds
  listener registrations and wildcard sends cheaply at scale; cannot by
  itself judge guard soundness, and Community Edition misses flows that span
  functions/files (e.g. handler defined in one module, sink in another).

## 3. eslint-plugin-browser-security (Interlace / Ofri Peretz)

- **Repo URL:** https://github.com/ofri-peretz/eslint (monorepo; package
  `eslint-plugin-browser-security`) — repo URL as returned by search; the
  npm page is https://registry.npmjs.org/eslint-plugin-browser-security
  (v3.1.9 seen in search results; v3.0.2 / v1.2.6 in the cited runs).
- **License:** **Unverified** — no licence statement was read in the pages
  consulted this session. Do not assume.
- **Language:** JavaScript/TypeScript (ESLint plugin; ESLint 8/9/10, Node
  ≥ 18).
- **What it detects (postMessage):** 46 rules (v3.x; 45 at v1.2.6), all with
  CWE + mostly CVSS. The postMessage pair, plus a sink rule:
  - `browser-security/no-postmessage-wildcard-origin` — `postMessage(data,
    '*')`, CWE-346, CVSS 7.5 (also covers `{ targetOrigin: '*' }` options
    form). Documented limitation: origin stored in a variable
    (`const origin = '*'; postMessage(data, origin)`) is NOT detected.
  - `browser-security/require-postmessage-origin-check` — message listener
    without an origin check, CWE-346.
  - `browser-security/no-postmessage-innerhtml` — `event.data` reaching
    `innerHTML` from a message handler (with sibling rules for WebSocket /
    Worker / FileReader sources). A dedicated `postmessage` preset enables
    the wildcard + origin-check pair.
  - Docs: https://eslint.interlace.tools/docs/security/plugin-browser-security/rules/no-postmessage-wildcard-origin
- **How it works:** ESLint AST rules over the parsed file — pattern/shape
  matching on the AST, no data-flow/taint engine. Messages carry structured
  remediation guidance (CWE, OWASP mapping, fix). Also ships an Oxlint port
  (`oxlint-plugin-browser-security`, same rule IDs).
- **Headless/CLI:** YES — documented (`npx eslint .` with flat config
  `configs.recommended`). Not run in this session; documented-only.
- **Verdict: ADD** — port its three postMessage rules into the platform's
  fixture/checklist set (do not add the plugin as a runtime dependency).
  Reason: it is the only ESLint plugin found with a *listener-side*
  origin-check rule *and* a message-data-to-sink rule in one package, and
  its documented misses (variable-held `'*'`, computed origins) are exactly
  the cases the platform's data-flow layer is built to catch — a clean
  complementarity test: run its rules and the platform over the same
  fixtures and record where each wins.
- **Expected detection gain for postMessage listeners:** MEDIUM–HIGH as a
  reference rule set / fixture oracle. As a detector on its own it is
  pattern-only (no taint, no guard-soundness judgement), so its standalone
  gain over the platform is small; its value is as a labelled baseline.

## 4. @babel/parser + @babel/traverse (Babel)

- **Repo URL:** https://github.com/babel/babel (packages
  `@babel/parser`, `@babel/traverse`, `@babel/types`)
- **License:** MIT (verified via npm licence listings read this session).
- **Language:** JavaScript (parser written in JS; the platform already
  depends on it).
- **What it detects:** Nothing by itself — it is a parser, not a detector.
  Produces a full ESTree-compatible AST with locations, plus scope analysis
  via `@babel/traverse` (binding resolution, reference tracking).
- **How it works:** `@babel/parser` (`parse(code, { sourceType, plugins })`)
  turns source into an AST; `@babel/traverse` walks it with visitor keys,
  maintains scope/binding state, and can replace/remove nodes. Handles
  modern JS/TS/JSX via plugins — the reason it is the platform's parser.
- **Headless/CLI:** Library, not a CLI — no `babel-parser` command-line
  scanner exists. (A separate `@babel/cli` exists; **unverified** in this
  session whether it is a useful headless route — not needed: the platform
  calls the library directly.)
- **Verdict: ADD** — already in use; it is the platform's foundation
  parser (`package.json`: `@babel/parser ^7.26.0`, `@babel/traverse ^7.26.0`;
  used by `src/parser.js`). No change recommended.
- **Expected detection gain for postMessage listeners:** FOUNDATIONAL, not
  incremental. Every listener finding the platform makes is built on this
  AST; switching parsers would not add detections, only risk losing modern
  syntax coverage.

## 5. Acorn (+ acorn-walk)

- **Repo URL:** https://github.com/acornjs/acorn (acornjs org; also
  https://github.com/ternjs/acorn in older references)
- **License:** MIT (verified — README: "Acorn is open source software
  released under an MIT license").
- **Language:** JavaScript.
- **What it detects:** Nothing by itself — a tiny, fast JS parser producing
  an ESTree-spec AST (`acorn.parse(input, options)`), with `acorn-walk`
  for traversal and a plugin system. It is the parser underneath ESLint's
  espree and many tools.
- **How it works:** Pure parser + optional walker; no scope analysis, no
  taint, no rules. Plugin API allows syntax extensions (e.g. acorn-jsx).
- **Headless/CLI:** Library, not a CLI. (A `bin/` build script exists; no
  scanning CLI is documented.)
- **Verdict: REFERENCE.** Reason: a credible fallback parser if Babel ever
  becomes a liability, and the parser ESLint-based comparisons use — useful
  to know when reconciling ESLint-plugin findings with platform findings.
  No detection gain over Babel for this platform.
- **Expected detection gain for postMessage listeners:** NONE over Babel.
  Same AST information, less modern-syntax/plugin coverage out of the box.

## 6. eslint-plugin-no-unsanitized (Mozilla)

- **Repo URL:** https://github.com/mozilla/eslint-plugin-no-unsanitized
- **License:** MPL-2.0 (verified — npm registry metadata and multiple
  secondary sources).
- **Language:** JavaScript (ESLint plugin; v4.1.5, ESLint 9/10, Node
  ≥ 22.13 in `engines` per the Interlace comparison run 2026-11-19).
- **What it detects:** DOM XSS sinks only — two rules:
  - `no-unsanitized/property` — assignments to `innerHTML` / `outerHTML`.
  - `no-unsanitized/method` — `insertAdjacentHTML`, `createContextualFragment`,
    `setHTMLUnsafe`, `document.write`/`writeln`, `import()`.
  It recognises named escaping functions (`DOMPurify.sanitize`, `sanitize`,
  `escapeHTML`, …) and allows `.setHTML()`. It has **no postMessage rule
  and no origin-check rule**; a `message` handler writing `e.data` to
  `innerHTML` is reported only because it is an innerHTML write, with no
  statement about the origin check. Documented misses: computed keys
  (`el['innerHTML']`), `srcdoc`, `Object.assign` with an `innerHTML` key,
  jQuery `.html()`.
- **How it works:** ESLint AST rules with a small amount of local
  variable tracking (reports "Variable 'name' initialized with unsafe
  value"); no taint engine.
- **Headless/CLI:** YES — documented (`npx eslint .`,
  `nounsanitized.configs.recommended`). Not run in this session;
  documented-only.
- **Verdict: REFERENCE.** Reason: the narrowest trustworthy sink oracle —
  useful as a second opinion on the *sink* half of a listener finding
  (`event.data` → `innerHTML`), and Mozilla-maintained. It cannot say
  anything about the listener/origin half, so it never validates a
  postMessage finding on its own.
- **Expected detection gain for postMessage listeners:** LOW–MEDIUM, and
  only on the sink side. Zero gain on listener discovery or origin-check
  classification; the platform's `no-postmessage-innerhtml`-equivalent
  coverage (cf. browser-security §3) already subsumes it.

## 7. Joern (+ joern-scan)

- **Repo URL:** https://github.com/joernio/joern
- **License:** Apache-2.0 (verified — Awesome REA entry and docs: "Apache-2.0",
  ~3.7k stars, last commit 2026-12-05 as summarised).
- **Language:** Scala (platform); frontends in various languages; JS
  frontend built on GraalVM, maturity rated **High** in Joern docs.
- **What it detects:** A general code-property-graph (CPG) platform: AST +
  CFG + CDG unified, with a taint-analysis engine (explicit whole-program
  data-dependence graph) and `joern-scan`, a database of predefined queries
  run against the CPG. A 2025 paper (arXiv 2506.06247, "Scalable Language
  Agnostic Taint Tracking using Explicit Data Dependencies") contributes the
  taint engine to Joern and evaluates it on Java, Python and JavaScript,
  including a `securibench-micro.js` benchmark comparing Joern, JoernSEM,
  Semgrep and CodeQL. **No postMessage-specific query was found in the
  sources read this session** — whether `joern-scan` ships a
  missing-origin-check or wildcard-postMessage query is **unverified**;
  do not assume one exists.
- **How it works:** Parses code into a CPG held in a graph store, queried
  with a strongly-typed Scala-based (Gremlin-Scala) query language from an
  interactive shell, scripts, or server mode; taint queries specify sources
  and sinks and the engine computes flows on demand. Export to DOT/GraphML/
  GraphSON/Neo4j CSV. Requires JDK 21.
- **Headless/CLI:** YES — documented (`joern-cli` zips for Linux/macOS/
  Windows, Docker images `ghcr.io/joernio/joern`, non-interactive script
  mode, HTTP server API, `joern-scan`). Not run in this session;
  documented-only.
- **Verdict: REFERENCE.** Reason: the only surveyed engine whose CPG/taint
  model rivals CodeQL's in expressiveness and is fully open-source
  (Apache-2.0, no private-code licence restriction), so it is the natural
  second oracle if CodeQL's licence ever blocks a use. But with no
  postMessage query located, adopting it means writing the queries from
  scratch in Scala against a heavyweight JVM stack — a research project,
  not a drop-in gain.
- **Expected detection gain for postMessage listeners:** UNVERIFIED / LOW
  as-is. In principle HIGH once custom `event.data`-source /
  DOM-sink taint queries exist (it can express exactly the platform's
  source→guard→sink model); in practice zero until those queries are
  written and measured against the platform's fixtures.

## 8. SonarJS / SonarQube (SonarSource) — rule S2819

- **Repo URL:** https://github.com/SonarSource/SonarJS (analyser);
  platform at https://github.com/SonarSource/sonarqube
- **License:** SonarQube Community Build source LGPL-3.0; **the analysers
  bundled in it moved to the Sonar Source-Available License v1.0 (SSALv1)
  in December 2024** (SonarSource announcement 2024-11-19) — SSALv1 is
  source-available, not OSI open-source, and requires derivative works to
  be licensed under SSAL and released publicly. Taint analysis for JS/TS
  is a paid-edition (Developer+) feature, not in Community Build.
- **Language:** JavaScript/TypeScript (analyser in Java/JS); S2819 is the
  relevant rule.
- **What it detects (postMessage):** Rule **S2819, "Origins should be
  verified during cross-origin communications"** — a Security Hotspot
  (review prompt, not a vulnerability verdict): flags a `message` event
  listener that does not verify `event.origin`. SonarSource's own write-up
  ("Who are you? The importance of verifying message origins",
  sonarsource.com blog) shows it catching a missing origin check in
  Squidex (CVE-2023-46252, XSS via a message listener, chained with
  CVE-2023-46253 to RCE). Known false-positive class: it has fired on
  non-`message` events (e.g. `pageshow`) — GitHub issue #2666, "S2819
  should only raise on the message type of event". Note: S2077 is SQL
  formatting, not postMessage — the task's "S2077" association is a
  mislabel; S5122 is CORS, also not postMessage. S2819 is the postMessage
  rule.
- **How it works:** SonarJS analyser (symbolic execution + data/control
  flow) inside SonarQube Server / SonarQube for IDE / SonarQube Cloud;
  Security Hotspots are triaged manually in the UI and do not count in the
  Quality Gate. Full taint tracking (source→sink with flow explanation)
  needs a paid edition.
- **Headless/CLI:** PARTIAL — a SonarScanner CLI exists and CI integration
  is documented, but analysis runs through a SonarQube server/Cloud
  instance; there is **no verified standalone headless SonarJS CLI** that
  scans a directory of JS bundles and prints S2819 hits without a server.
  Status: documented-only for the scanner; standalone-CLI existence
  **unverified**.
- **Verdict: REFERENCE** (rule logic only). Reason: S2819's definition and
  its documented FP class are useful calibration for the platform's own
  listener rule (in particular: only fire on `message`-type listeners),
  and the Squidex case is a citable real-world exploit chain. Do not
  integrate: server-weight deployment, SSALv1 analyser licence, no
  standalone CLI verified, and taint-gated behind paid editions.
- **Expected detection gain for postMessage listeners:** LOW–MEDIUM.
  S2819 finds unguarded listeners, but as a Hotspot it asserts nothing
  about exploitability, and the platform already exceeds it (guard
  soundness, sink linkage). Its value is calibration, not detection.

## 9. GitHub topic search — postmessage / dom-xss / taint-analysis

- **Topic pages (opened 2026-12-08):**
  - https://github.com/topics/postmessage — **162 public repositories**.
    Mostly postMessage *libraries* (Penpal, iframe RPC bridges, promise
    wrappers) and a few tools; the only detector visible on the first page
    was FrogPost (already covered in `docs/research/harvest-tooling.md` §2).
    Not a detection corpus — a library catalogue.
  - https://github.com/topics/dom-xss — **38 public repositories**. Mostly
    scanners, labs and vulnerable demo apps. Notable: EyalSec's
    `vulnerable-javascript` (deliberately vulnerable dashboard, 21 DOM-XSS
    flows across 8 sources and 18 sinks — a *test target*, not a detector)
    and `es-chromium` (dynamic taint-tracking browser; dynamic, out of
    scope for this static survey — see harvest-tooling.md for the dynamic
    side). No new static postMessage detector identified on the page read.
  - https://github.com/topics/taint-analysis — **309 public repositories**.
    Dominated by binary analysis, PHP/Java/Python tools; very few JS
    entries on the page read. Too broad to be a useful watchlist by itself.
- **Notable repo found via search (not via topic pages):**
  RobustaStudio/semsec (https://github.com/RobustaStudio/semsec, created
  2026-11-25) — "146 taint-tracking and secret detection rules" for
  Python/JavaScript/Java/PHP as Semgrep rules, incl. a
  `javascript-web-taint.yaml` (8 JS rules) and
  `react-vue-client-security.yaml`. **Whether any of its JS rules cover
  postMessage listeners is unverified** (rule contents not read this
  session); licence also **unverified**.
- **Verdict: REFERENCE** (watchlist). Reason: topic pages are a discovery
  surface, not a tool. Re-check `postmessage` and `dom-xss` topics
  periodically for new detectors; treat `vulnerable-javascript` as a
  candidate external test target for the platform's dynamic side, not as a
  static tool.
- **Expected detection gain for postMessage listeners:** LOW (discovery
  only). No static detector found here that the platform does not already
  subsume via CodeQL/Semgrep cross-checks.

## 10. eslint-plugin-security (eslint-community)

- **Repo URL:** https://github.com/eslint-community/eslint-plugin-security
  (npm: `eslint-plugin-security`, current major line 4.x)
- **License:** **Unverified** — no licence statement was read in the pages
  consulted this session. Do not assume.
- **Language:** JavaScript (ESLint plugin; Node.js-focused).
- **What it detects:** ~14 rules, all in `recommended`, aimed at Node.js
  hotspots: `detect-child-process`, `detect-non-literal-fs-filename`,
  `detect-non-literal-regexp` / `detect-unsafe-regex`,
  `detect-eval-with-expression`, `detect-object-injection` (flags
  `obj[userKey]`; famously noisy — fires on safe loop indexing),
  `detect-bidi-characters`, timing attacks. **It has no postMessage rule,
  no origin-check rule, and no DOM-sink rule.** An independent benchmark
  (Interlace corpus) scored it 10 TP / 7 FP / 59 FN (F1 23.3%) on CWE
  fixtures, and a separate ESLint 10 run found it reported *none* of the
  DOM XSS rows.
- **How it works:** ESLint AST rules — heuristic shape matching, no
  data-flow engine. README warns it produces many false positives needing
  human triage.
- **Headless/CLI:** YES — documented (`npx eslint .`,
  `security.configs.recommended`). Not run in this session; documented-only.
- **Verdict: SKIP** (for postMessage). Reason: despite the name, it covers
  the Node backend surface, not the browser/postMessage surface. Nothing
  in it detects a listener, an origin check, or a wildcard send. Keep it
  out of the platform's comparisons — citing it would only add noise.
- **Expected detection gain for postMessage listeners:** NONE.

## 11. @microsoft/eslint-plugin-sdl (Microsoft) — archived

- **Repo URL:** https://github.com/microsoft/eslint-plugin-sdl (npm:
  `@microsoft/eslint-plugin-sdl`, v1.1.0)
- **License:** **Unverified** — no licence statement was read in the pages
  consulted this session.
- **Language:** JavaScript/TypeScript (ESLint plugin).
- **What it detects (postMessage):** One sender-side rule only:
  `no-postmessage-star-origin` — always provide a specific target origin,
  not `'*'`, when sending data via `postMessage`. No listener-side /
  origin-check rule. The other 14–16 own rules cover Angular/AngularJS
  sanitiser bypasses, Electron, WinJS/MSApp, `innerHTML`,
  `document.write`, cookies, insecure URLs. On a Node-backend fixture it
  caught 5 of 51 findings (Interlace benchmark, 2026-05-31) — it is a
  frontend-hardening plugin, not a vulnerability finder.
- **How it works:** ESLint AST rules encoding Microsoft SDL guidance.
- **Headless/CLI:** YES — documented (`npx eslint .`). Not run in this
  session; documented-only.
- **Verdict: SKIP.** Reason: **archived by the owner on 2026-08-13 and
  read-only; README states it is no longer actively maintained**
  (per the ESLint Security Plugins Guide, checked Nov 2026). Its single
  postMessage rule is sender-side only and is subsumed by
  `browser-security/no-postmessage-wildcard-origin` (§3), which is
  maintained. A community fork, `eslint-plugin-sdl-2`, adds
  `no-postmessage-without-origin-allowlist` (listener-side) — **its
  maintenance, licence and rule quality are unverified** in this session;
  do not adopt on this evidence alone.
- **Expected detection gain for postMessage listeners:** LOW (sender-side
  only, and only the wildcard case). Zero listener-side gain.

## 12. Esprima

- **Repo URL:** https://github.com/jquery/esprima
- **License:** BSD-2-Clause (verified — npm licence listings read this
  session list esprima 4.0.1 as BSD-2-Clause).
- **Language:** JavaScript.
- **What it detects:** Nothing by itself — "ECMAScript parsing
  infrastructure for multipurpose analysis": a parser producing an
  ESTree AST, historically the reference JS parser (used by early ESLint,
  jscodeshift-era tooling).
- **How it works:** Pure parser library; no traversal, scope analysis,
  rules, or taint.
- **Headless/CLI:** Library, not a CLI.
- **Verdict: SKIP.** Reason: superseded for this platform by Babel
  (§4), which the platform already uses and which covers modern syntax
  and TS/JSX via plugins. Esprima adds no AST information Babel lacks.
  (Whether Esprima lags Babel on the newest syntax is **unverified** in
  this session — the verdict rests on redundancy, not on a version
  comparison.)
- **Expected detection gain for postMessage listeners:** NONE over Babel.

## 13. Shift parser (Shape Security)

- **Repo URL:** https://github.com/shapesecurity/shift-parser-js
  (npm: `shift-parser`, latest seen 7.0.1)
- **License:** Apache-2.0 (verified — npm registry metadata for versions
  4.1.0 through 7.0.1).
- **Language:** JavaScript.
- **What it detects:** Nothing by itself — "ECMAScript parser that
  produces a Shift format AST": a parser with its own AST format (Shift,
  not ESTree), plus `shift-reducer` / `shift-codegen` companions.
- **How it works:** Parses to Shift AST; tooling must be written against
  the Shift node types rather than ESTree.
- **Headless/CLI:** Library, not a CLI.
- **Verdict: SKIP.** Reason: a different AST dialect from everything else
  in this survey and in the platform. Adopting it would mean rewriting the
  platform's AST layer for no detection gain; its ecosystem (reducers,
  codegen) is aimed at code transformation, not security analysis.
- **Expected detection gain for postMessage listeners:** NONE over Babel.

---

## Cross-cutting notes

1. **No static tool surveyed judges guard soundness.** CodeQL treats an
   origin/source equality or inclusion test as a sanitiser; Semgrep and the
   ESLint plugins match the *shape* of a check; SonarJS raises a review
   Hotspot. None of them asks whether the check is sound (helper ignores
   its argument, unanchored regex, `indexOf`/`startsWith`/`endsWith`,
   `event.source`-only validation, allowlist that includes attacker
   domains). That gap is the platform's core claim (v13: polarity-aware
   guard linking; 5 gap fixtures stay UNKNOWN by design) — do not dilute
   it by importing any of these tools' verdicts wholesale.
2. **Listener discovery vs listener verdict.** The static tools are good at
   *finding* listeners (`addEventListener('message', …)`) and at flagging
   the two crude shapes (no check at all; `'*'` send). The platform's
   incremental value is everything after that: guard extraction, guard
   soundness, validation-to-operation linking, and sink attribution.
   Cross-checks should therefore compare *locators* (did both find the
   same listeners?) separately from *verdicts* (did both judge the guard
   the same way?) — the platform's Semgrep cross-check already does this
   (locator rule + guarded/unguarded table).
3. **Licence traps for any future integration:** CodeQL CLI is free only
   for OSS/research (private code needs a paid licence); Semgrep Pro
   cross-file analysis is proprietary; SonarJS analysers are SSALv1
   (source-available, not OSI open-source) since Dec 2024. The platform's
   own code should not depend at runtime on any of the three.
4. **Unverified items carried forward (do not treat as established):**
   - Whether joern-scan ships any postMessage query.
   - Licences of eslint-plugin-browser-security, eslint-plugin-security,
     @microsoft/eslint-plugin-sdl, and RobustaStudio/semsec.
   - Whether any semsec JS rule covers postMessage listeners.
   - Whether a standalone headless SonarJS CLI exists without a
     SonarQube server.
   - Maintenance / quality of the `eslint-plugin-sdl-2` fork.
   - Esprima vs Babel syntax-coverage comparison.
   - All "documented-only" CLI claims — no tool in this survey was
     installed or executed (per task constraints).

## Sources (pages actually read this session)

- CodeQL query help: `js/missing-origin-check`,
  `js/cross-window-information-leak`, CWE coverage page (codeql.github.com).
- Semgrep registry: `p/clientside-js` (semgrep.dev); Semgrep engine
  licence/CLI (github.com/semgrep/semgrep; safet2ship.com; balazscsorba.com).
- Bernardo de Araujo, "Ensuring postMessage Origin Validation with Semgrep"
  (bernardoamc.com); Spaceraccoon extension taint rule (spaceraccoon.dev).
- eslint-plugin-browser-security npm page + rule doc
  `no-postmessage-wildcard-origin` (eslint.interlace.tools); Interlace
  flat-config XSS comparison, 2026-11-19 (eslint.interlace.tools).
- eslint-plugin-security guide (safeguard.sh; nhimg.org).
- @microsoft/eslint-plugin-sdl: Socket, unpkg README, Interlace benchmark,
  ESLint Security Plugins Guide (nhimg.org) — archived 2026-08-13.
- eslint-plugin-no-unsanitized: npm metadata (MPL-2.0, v4.1.5), Interlace
  comparison, nhimg.org guide.
- Acorn README (MIT); Shift parser npm registry metadata (Apache-2.0,
  v4.1.0–7.0.1); Esprima licence via licenses.dev listing (BSD-2-Clause).
- Joern docs (docs.joern.io), arXiv 2506.06247, Awesome REA entry
  (Apache-2.0, JS maturity High, JDK 21).
- SonarJS/SonarQube: S2819 rule page + FP thread (community.sonarsource.com),
  SonarSource postMessage blog (Squidex CVE-2023-46252), SSALv1 announcement
  2024-11-19, SonarQube pricing/licence summaries.
- GitHub topics, opened 2026-12-08: `/topics/postmessage` (162 repos),
  `/topics/dom-xss` (38 repos), `/topics/taint-analysis` (309 repos).
- Platform-local grounding (not web sources): `package.json`
  (`@babel/parser`, `@babel/traverse`), `src/parser.js`,
  `semgrep/rules/postmessage.yml`, `docs/research/harvest-tooling.md` §6.
