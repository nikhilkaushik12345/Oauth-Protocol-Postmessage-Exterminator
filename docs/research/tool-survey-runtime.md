# Runtime & Taint Tool Survey — postMessage / Listener Detection

- Date: 2026-12-08
- Method: `browser.search` + `browser.open` on public pages only. No sign-in, nothing installed, nothing run.
- Scope: open-source runtime and taint tools for postMessage/listener detection, as tasked. Proprietary tools are included only where the task named them (Burp DOM Invader) or where they are the de-facto reference (es-chromium).
- Rule applied throughout: anything not confirmed in a returned search result / fetched page is marked **unverified**. No license, version, star count or headless claim is asserted without a source in hand.
- How to read the verdicts: **ADD** = worth borrowing code or design from / integrating as a harness or cross-check; **REFERENCE** = cite and compare against, do not integrate; **SKIP** = not suitable for this platform (wrong layer, dead, proprietary, or no postMessage gain).
- "Expected detection gain for postMessage listeners" is judged narrowly: does this tool find *more listeners*, find them *more reliably* (short-lived / wrapped / late-registered), or prove *listener → sink* flows the platform would otherwise miss? A tool can be excellent at DOM XSS generally and still score Low here if it never enumerates listeners.

## Summary counts

- Tools surveyed in full entries below: **25**
- Verdicts: **ADD 7** · **REFERENCE 11** · **SKIP 7**
- Headless / CLI confirmed (verified or documented in a source consulted): **9** — Jalangi2, Playwright, Puppeteer, CDP (raw), chrome-devtools-mcp, Playwright MCP, Augur, NodeProf, interactsh. All others are browser-extension / interactive / paper-only / unverified.
- Top candidates (see § Top candidates at the end): FrogPost, fransr/postMessage-tracker + FancyTracker, PMHook (pattern), Playwright/Puppeteer/CDP + chrome-devtools-mcp (harness), Burp DOM Invader (reference gold standard), PMForce (reference design).

---

## 1. postMessage-specific tools (listener-first)

### 1.1 FrogPost
- Repo: https://github.com/thisis0xczar/FrogPost
- License: MIT (stated in README excerpt returned by search: "MIT License - see LICENSE for details")
- Language: JavaScript
- What it detects: postMessage handlers / listeners, live postMessage traffic between iframes, "zombie" handlers (registered but never yet messaged), origin-validation flaws, sinks reached from handlers (eval, innerHTML named in Black Hat Arsenal description).
- How it works: Chrome extension. Runtime interception + AST-based static analysis + optional AI assistance. Dynamically discovers event handlers, tracks data taint to sinks, and extracts the conditional/guard logic (e.g. `if (event.data.type === 'chat')`) guarding sinks. Active fuzzing: generates and sends test payloads to a target iframe/window, incl. origin spoofing. Presented at Black Hat Arsenal Europe 2025 ("Ghosts in the DOM: Hunting and Exploiting Hidden postMessage Listeners Using FrogPost Extension", Lidor Ben Shitrit / Assaf Levkovich).
- Headless/CLI: **No — documented-only.** Extension loaded via `chrome://extensions/`; a secondary write-up describes a "FrogPost CLI" installed via `pip3 install -r requirements.txt`, but that conflicts with the repo's own extension description and was **not verified** against the repo itself. Treat CLI existence as unverified.
- Version / activity (from search results): v3.0.3, created 2025-03-21, ~110 stars / 7 forks (GitHubHelp snapshot, Dec 2025 update noted).
- Verdict: **ADD**
- Reason: the closest existing tool to this platform's goal — listener discovery + guard extraction + sink tracing in one tool, and the only one here that explicitly targets hidden/zombie listeners. Guard-condition extraction is directly comparable to the platform's polarity-aware guard linking (v13).
- Expected detection gain for postMessage listeners: **High.** Zombie-handler detection and AST guard extraction cover listeners the platform's static pass may classify UNKNOWN; runtime interception covers dynamically registered handlers. Gain is in *coverage of hidden listeners* and *guard shape*, not in raw listener counting on plain pages.

### 1.2 fransr/postMessage-tracker (Frans Rosén — the original)
- Repo: https://github.com/fransr/postMessage-tracker
- License: **Unverified** — no license statement appeared in the sources consulted.
- Language: JavaScript (Chrome extension)
- What it detects: postMessage listeners in the current window and all subframes, including short-lived listeners and listeners enabled upon interaction; listener functions and their source locations; inter-window communication paths usable to replay a message (`diffwin` sender/receiver).
- How it works: Chrome extension, content script injected at page load. Monitors `addEventListener('message', …)` registrations, shows a badge count of listeners, logs listener functions/locations to a configurable Log URL (CORS endpoint) for later review. Unpacks wrappers for Raven, New Relic, Rollbar, Bugsnag and jQuery; handles anonymous functions (shown as `bound …`). Presented in "Attacking modern web technologies" (OWASP AppSec Europe 2018), released May 2020.
- Headless/CLI: **No.** Interactive extension; the Log-URL feature is the only machine-readable output path, and it requires a self-hosted logging endpoint. No CLI documented in sources consulted.
- Verdict: **ADD (as design reference + cross-check corpus, not as a dependency)**
- Reason: the canonical listener-enumeration design — subframe + short-lived + interaction-enabled listeners, wrapper unpacking, and listener-function logging are all behaviours the platform should reproduce and test against. Code is small and readable; borrowing its hooking order (inject before app code) matters more than importing it.
- Expected detection gain: **High.** Directly raises listener recall: short-lived and interaction-gated listeners are the classic static-analysis blind spot. The Log-URL idea is also a ready-made ground-truth collector for a real-world corpus.

### 1.3 FancyTracker (Zeetaz fork lineage)
- Repo: https://github.com/Zeetaz/FancyTracker (canonical fork in search results; also `gprime31/FancyTracker`, `Magn4/Smart_FancyTracker`, `santaonbeach/FancyTracker`, `nvroot/FancyTracker` forks with identical descriptions)
- License: **Unverified** — no license statement appeared in the sources consulted.
- Language: JavaScript
- What it detects: postMessage traffic and listeners — source URL, target origin, data sent — passively, while browsing.
- How it works: Browser extension, Chrome Manifest V3, "inspired by Frans Rosén's postMessage tracker" with "a few additional features". Passive monitor/logger. Firefox port exists as FancyTracker-FF (addons.mozilla.org, ~143–150 users, v1.1.0, package last updated 12 Sep 2025; its own description notes "a LOT of vibing" in the port).
- Headless/CLI: **No.** Extension only; load unpacked via `chrome://extensions` developer mode / `about:debugging` in Firefox.
- Verdict: **REFERENCE**
- Reason: useful as a second opinion on listener/traffic logging and as the MV3 successor to Frans Rosén's MV2-era tracker, but it adds little over §1.2 except MV3 compatibility, and its fork soup (multiple repos, same description) makes provenance murky. Do not depend on it; compare against it.
- Expected detection gain: **Medium.** Same listener-visibility gain as §1.2 in principle; discounted because it is passive-only (no zombie-handler or guard analysis) and its exact feature delta over the original is unverified.

### 1.4 Posta (benso-io/posta)
- Repo: https://github.com/benso-io/posta
- License: **Unverified** — no license statement appeared in the sources consulted.
- Language: JavaScript (extension + Express dev server; UI in EJS per DeepWiki file list)
- What it detects: cross-document `postMessage` traffic, listeners, frames/origins in a session; supports replaying tampered messages and cross-origin exploit simulation (host a target origin as an iframe and initiate messaging).
- How it works: two modes — (a) Chrome/Chromium extension: content script (`agent.js`) injected at `document_start` intercepts `postMessage` before app code runs, background script (`background.js`) is the central data hub; (b) development environment: local Express server serving extension files + test pages. Tabs view groups frames per origin; Messages view inspects traffic per frame; Console view edits and replays messages; Exploit view hosts the origin as an iframe.
- Headless/CLI: **No (extension); dev-mode server is CLI-launched but still browser-driven.** `npm install` + local server, then a browser. No headless/CI mode documented in sources consulted. Last update noted 2023-05-22 (Kitploit).
- Verdict: **REFERENCE**
- Reason: the replay + exploit-simulation workflow is the best-documented of the extension tools, and its `document_start` injection + `$$listeners` tracking is a clean pattern to copy. But it is unmaintained since 2023 (per sources) and extension-only, so it cannot drive the platform's headless scale.
- Expected detection gain: **Medium.** Listener enumeration plus *exploit confirmation* (replay with tampered data proves a handler is reachable). No taint/guard analysis, so it does not add sink-flow gain beyond what FrogPost/DOM Invader already cover.

### 1.5 PMHook (AppCheck / Sec-1)
- Repo: **No public repo found.** Source is the AppCheck/Sec-1 paper "Hunting HTML5 postMessage Vulnerabilities" (2016, https://appcheck-ng.com/hunting-html-5-postmessage-vulnerabilities/) — "Download Sample Code: sample code" link on that page; no GitHub URL surfaced in any search. **Repo URL: unverified / not found.**
- License: **Unverified** — sample code distributed with a commercial vendor's research paper; do not assume an open-source licence.
- Language: JavaScript (TamperMonkey userscript)
- What it detects: `message` event handlers as they are registered, and every message each handler receives (origin, data, handler identity); supports message replay and fuzzing, including dynamic hostnames on replay (e.g. replaying a message from `https://www.google.com` opens the replay tool at `https://www.google.com.sentinel.appcheckng.com/`).
- How it works: runs immediately at page load in TamperMonkey; wraps `EventTarget.addEventListener` and logs subsequent `message` handler registrations; wraps each handler function itself to log received messages. The paper documents the common validation flaws it is designed to expose: broken regex (unescaped dots, missing `$`), broken `indexOf` origin checks, wildcard `targetOrigin`.
- Headless/CLI: **No — documented-only.** TamperMonkey in Chrome; no CLI. However the *technique* is ~tens of lines and is trivially portable to a Playwright `addInitScript` / CDP `Page.addScriptToEvaluateOnNewDocument` hook.
- Verdict: **ADD (the pattern, not the code)**
- Reason: the smallest, most portable listener hook in this survey. The platform's runtime tracer should already do essentially this; PMHook is the prior art to cite and the minimal reference implementation to test equivalence against. Do not redistribute its sample code without verifying its licence.
- Expected detection gain: **Medium-High as a pattern, Low as a tool.** As a standalone tool it adds nothing the platform does not already plan; as a *design*, wrapping `addEventListener` + wrapping the handler is the highest-yield-per-line listener detector here, and it catches handlers registered after load, which static analysis cannot.

### 1.6 MessPostage (Sjord / Sjoerd Langkemper)
- Repo: https://github.com/Sjord/messpostage
- License: **Unverified** — no license statement appeared in the sources consulted.
- Language: JavaScript
- What it detects: whether a page uses `postMessage` at all, and its messages/event handlers — a notification, not an analysis.
- How it works: browser extension (Chrome/Firefox; Firefox Add-ons lists ~91 users, v0.0.8resigned1). Shows a red toolbar icon as soon as messaging is detected, to remind the tester to investigate. Author's own description: "a bit rough, but it works in notifying the user when messages are used."
- Headless/CLI: **No.**
- Verdict: **SKIP**
- Reason: a presence indicator only — no listener enumeration, no traffic log, no guard/sink analysis. Nothing to borrow beyond "notify on first message", which the platform already exceeds.
- Expected detection gain: **None.** It answers "does this page use postMessage?" and nothing else.

### 1.7 PMForce (Steffens & Stock, CCS 2020)
- Repo / code: **No public repo found in sources consulted.** Paper: https://hlextend.cysec1.de/papers/steffens2020pmforce.pdf (DOI 10.1145/3372297.3417267). **Repo URL: unverified / not found.**
- License: **Unverified / not applicable (paper only as found).**
- Language: JavaScript (in-browser framework; paper language, implementation language not stated in sources consulted — do not assume)
- What it detects: exploitable postMessage handlers at scale — handlers whose traces end in sinks allowing code execution or client-side state alteration/leakage. Empirical result reported in the paper: most comprehensive study of the top 100,000 sites at the time; potentially exploitable data flows in 252 unique handlers, 111 automatically exploitable.
- How it works: automated in-browser analysis framework combining **selective forced execution** with **lightweight dynamic taint tracking** to find traces in handlers ending in sinks; path constraints from traces are augmented with exploit templates and solved with **Z3** to generate postMessages that trigger the insecure behaviour; findings validated automatically at scale.
- Headless/CLI: **Unverified.** Described as an automated large-scale framework, which implies batch operation, but no CLI, repo, or headless claim was confirmed in sources consulted. Do not assert headless.
- Verdict: **REFERENCE**
- Reason: the strongest *methodological* prior art for this platform — forced execution + lightweight taint + SMT-generated exploit messages is exactly the "prove it, don't just flag it" loop the platform aspires to. It is the paper to beat on real-world recall, and the source of the 252/111 numbers to use as a calibration point. No code to integrate.
- Expected detection gain: **High (as a design).** Forced execution is the principled answer to guard-gated handlers that neither static analysis nor passive listening reaches; Z3-generated messages turn UNKNOWN guards into confirmed exploit/no-exploit verdicts. The gain is methodological, not something to install.

---

## 2. Browser / canary / DOM-XSS runtimes

### 2.1 Burp DOM Invader (PortSwigger)
- Repo: **None — proprietary, built into Burp Suite.** Docs: https://portswigger.net/burp/documentation/desktop/tools/dom-invader (settings/canary page cited in sources). No open repo.
- License: **Proprietary (PortSwigger).** DOM Invader itself works in Burp Suite Community and Professional; some auxiliary features are more useful paired with Pro-only tooling (per third-party summary — verify against PortSwigger docs before asserting which).
- Language: **Unverified** (embedded Chromium extension; implementation language not stated in sources consulted).
- What it detects: DOM XSS and DOM clobbering via source→sink tracing across URL, `location.hash`, `postMessage`, web storage, forms and more; dangerous sinks (`innerHTML`, `eval`, `document.write`, etc.); weak/missing `event.origin` validation on message handlers; prototype pollution and client-side path traversal (per PortSwigger-adjacent summaries).
- How it works: runs inside Burp's embedded Chromium browser (first released Burp 2021.7). Injects a random **canary** string into every recognised DOM XSS source and watches whether it reaches a dangerous sink unsanitised, reporting the exact source-to-sink path with stack trace and context (attribute/HTML/URL/JS, sanitisation applied). Messages sub-tab logs every `window.postMessage()` call (origin, source, data); messages can be edited and resent (Repeater-like), and auto-mutation can generate canary payloads and replay them to the handler. Custom canary supported since Burp 2024.12. Disabled by default per tab (canary injection can interfere with other testing).
- Headless/CLI: **No.** Interactive embedded-browser feature; one third-party guide states explicitly "a headless Docker deployment is not the normal operating model." No headless/CLI mode verified.
- Verdict: **REFERENCE**
- Reason: the de-facto gold standard for canary-based source→sink proof and the tool the platform's own memory notes say it is "not yet proven … head-to-head against". It is the benchmark to beat, not a component to integrate — it is proprietary, interactive, and cannot run at the platform's scale. Any claim of platform superiority must be a measured head-to-head against DOM Invader on a shared corpus, not an assertion.
- Expected detection gain for postMessage listeners: **High as a benchmark, nil as an integration.** Its canary + auto-mutate + resend loop is the best existing *confirmation* mechanism for a handler the platform flags; the platform's gain from studying it is the canary-injection idea applied to `event.data` (taint the message, watch the sink), which is directly portable to the platform's own runtime tracer.

### 2.2 XSS Hunter / XSS Hunter Express (mandatoryprogrammer)
- Repo: https://github.com/mandatoryprogrammer/xsshunter-express (canonical; a 2025 fork `avaloki108/xsshunter-express` also surfaced)
- License: **Unverified** — sources note only that the Vue front-end uses `vue-black-dashboard`, "Licensed under MIT"; no whole-project licence was confirmed in sources consulted. Do not assert MIT for the project.
- Language: JavaScript/Node (Express) + Vue front-end; Docker + PostgreSQL deployment.
- What it detects: **blind / stored XSS** — not postMessage listeners. A hosted payload (`<script src=//<id>.xss.ht>`) calls back when executed in a context the tester cannot see (admin panel, ticket viewer, log dashboard), collecting page context (URL, DOM, cookies, localStorage, screenshot per probe docs).
- How it works: **canary / OOB callback.** Self-hosted server (Docker Compose: `postgresdb` + `xsshunterexpress`, Let's Encrypt via Traefik); admin panel generates payload variants; a firing probe phones home and the fire is managed in the control panel. The original hosted service at xss.ht was deprecated and shut down 2023-02-01; Express is the self-hosted replacement. Setup needs a domain, DNS A record, Docker, ≥2 GB RAM.
- Headless/CLI: **Yes — documented-only (server/CLI deployment).** Docker Compose up; no browser needed to run the server, but payloads must be delivered into a target by some other means. Headless in the server sense, not in the "scan a site" sense.
- Verdict: **REFERENCE (narrowly) / SKIP as a listener tool**
- Reason: included because the task asked for "XSS Hunter style canary tools". The *canary-callback idea* generalises: a unique marker planted in a `postMessage` payload that phones home (or is watched at a sink) proves execution in an unseen context — e.g. a handler inside a third-party iframe the platform cannot instrument directly. As a tool it does not detect listeners at all.
- Expected detection gain for postMessage listeners: **Low.** Zero listener enumeration. The transferable gain is the *confirmation pattern* (unique per-handler canary + OOB/sink observation) for handlers in frames the tracer cannot reach — worth one design note, not an integration.

### 2.3 interactsh (ProjectDiscovery) — canary/OOB companion
- Repo: https://github.com/projectdiscovery/interactsh
- License: **Unverified** — no licence statement appeared in the sources consulted (do not assume MIT).
- Language: Go (client + server; `go install …/cmd/interactsh-client@latest`, requires Go 1.20+)
- What it detects: out-of-band interactions — DNS / HTTP(S) / SMTP(S) / LDAP (plus NTLM/SMB/FTP on self-hosted server). General OOB, not postMessage-specific.
- How it works: client registers a unique subdomain (`<id>.oast.pro` etc. on hosted servers, or a self-hosted domain); any DNS/HTTP interaction with that subdomain is logged with source IP and time. CLI, web, Burp, ZAP and Docker clients; self-hosted server needs a domain with custom nameservers + a VPS.
- Headless/CLI: **Yes — verified (documented).** Pure CLI; `interactsh-client -json` for machine-readable output.
- Verdict: **REFERENCE**
- Reason: the maintained, self-hostable OOB backend if the platform ever wants canary callbacks that do not depend on a third-party service (cf. §2.2). No listener detection of its own.
- Expected detection gain: **Low.** Same reasoning as XSS Hunter Express: confirmation infrastructure, not detection.

### 2.4 es-chromium (EyalSec) — taint-tracking browser (commercial delivery)
- Repo: **No public repo URL confirmed.** Referenced as `EyalSec/es-chromium` in the demo repo https://github.com/EyalSec/vulnerable-javascript; delivery is "through the EyalSec dashboard" per that repo's README. **Repo URL: unverified.**
- License: **Unverified / commercial delivery** — do not treat as open-source.
- Language: **Unverified** (Chromium-based browser; implementation language not stated in sources consulted).
- What it detects: DOM-XSS flows from attacker-controlled sources to DOM sinks, with source, sink and exact tainted characters (marked with U+E000/U+E001 sentinels in the `repr`). Demo target claims 21 flows across 8 sources and 18 sinks on a deliberately vulnerable retail dashboard.
- How it works: a taint-tracking Chromium build — every flow from a source to a sink is reported as it actually happens in a real page in a real browser, with no page changes. Test-sink mode via `ES2_CHROMIUM_TEST_SINK=1` prints detections (`ESEVENT where=Element.innerHTML origin=location.hash …`) to stdout/stderr.
- Headless/CLI: **Documented-only (CLI invocation shown).** `./run-eschromium.sh /path/to/es-chromium <url>` and direct `es-chromium '<url>#view=…'` invocations are shown in the demo README; headless vs headed was not stated in sources consulted.
- Verdict: **REFERENCE**
- Reason: the only taint-tracking *browser* in this survey — the closest thing to ground truth for "did tainted data actually reach a sink at runtime". Worth citing as the high-water mark for runtime taint fidelity, and its sentinel-character `repr` is a neat reporting trick. Not open-source as far as could be verified, so no integration.
- Expected detection gain: **Medium.** For postMessage specifically, a taint-tracking browser would settle listener→sink flows with zero instrumentation fragility — but the platform cannot rely on a commercial binary it does not have. The lesson to take is the *output contract* (source + sink + exact tainted span), not the tool.

---

## 3. Dynamic taint / shadow-value frameworks (JS)

### 3.1 Jalangi2 (Samsung)
- Repo: https://github.com/Samsung/jalangi2 (canonical; a fork `barrenszeppelin/jalangi2` also surfaced — use Samsung's)
- License: Apache-2.0 — verified via npm registry metadata (`license: Apache-2.0`, `git+https://github.com/Samsung/jalangi2.git`) and Open Hub.
- Language: JavaScript
- What it detects: nothing postMessage-specific out of the box. It is a *framework for writing* dynamic analyses — sample analyses cover NaN tracking, undefined-concatenation, DLint bad-practice checks, JIT-unfriendly code, memory profiling (MemInsight). Taint tracking is a *use* of the framework (shadow values / shadow execution), not a shipped detector.
- How it works: source-code instrumentation (on-the-fly in Node via `node src/js/commands/jalangi.js --inlineIID --inlineSource --analysis …`, or offline via `instrument.js` for browsers, incl. a Puppeteer-based web-app eval script). The analysis API hooks callbacks before/after almost every operation. Supports Node and browser targets. Requires Node (tested on LTS, historically v12; v18 reported working in a community guide). No record/replay (that was Jalangi1).
- Headless/CLI: **Yes — verified (documented).** CLI-driven Node analysis; browser mode via offline instrumentation + Puppeteer script.
- Activity: ~492–504 stars, 122–126 forks (snapshots differ by mirror date); last update Jan 10 2026 in one listing, but the npm release is 0.2.6 and the framework is effectively in maintenance — treat as mature/stale, not actively developed. ES5-era design; modern syntax (ES6+ modules, async) is a known friction point (this is why NodeProf/Augur exist).
- Verdict: **REFERENCE**
- Reason: the foundational shadow-value/taint framework — Ichnaea, AFFOGATO and the web-storage taint thesis in §3.3 are all built on it, and its analysis-callback API is the clearest model for "hook every operation". But it is not a postMessage tool, it is ES5-era and slow (3–38× overhead reported for Ichnaea-style analyses), and the platform already has its own AST + runtime. Borrow the *callback taxonomy*, not the dependency.
- Expected detection gain: **Low for listeners directly; Medium as taint infrastructure.** It would let the platform track `event.data` through arbitrary JS with shadow values, which static taint cannot do — but only on code paths actually executed, and at high overhead. The platform's own lightweight tracer + canary approach is the better trade for listener work.

### 3.2 Ichnaea (Karim, Tip, Sochurkova & Sen — IEEE TSE 2020)
- Repo: **No public repo found in sources consulted.** Paper: "Platform-Independent Dynamic Taint Analysis for JavaScript", IEEE Trans. Software Engineering 46(12), 2020, pp. 1364–1379, DOI 10.1109/tse.2018.2878020. **Repo URL: unverified / not found.**
- License: **Unverified / not applicable (paper only as found).**
- Language: JavaScript / Node.js (implementation and target, per the literature-review extract)
- What it detects: injection vulnerabilities (CWE-77, CWE-95 in the review extract) in NPM modules — 22 modules evaluated, incl. 4 previously undiscovered vulnerabilities; also a Tizen smartwatch privacy-leak case study.
- How it works: instrumentation encodes taint propagation as instructions for an **abstract machine** — platform-independent (runs on any JS engine), tracks taint on primitive values *without wrapper objects*, and explicitly supports **indirect taint sources: taint entering via arguments passed to dynamically registered event-listener functions**. Runtime overhead 3.17×–38.42× on the evaluated modules.
- Headless/CLI: **Unverified.** Node-targeted, so CLI operation is plausible, but no invocation, repo or headless claim was confirmed.
- Verdict: **REFERENCE**
- Reason: the single most relevant *taint* paper for this platform — it is the only one found that names dynamically registered event-listener arguments as a taint source class. That is precisely the `event` object in a `message` handler. Its abstract-machine encoding (no wrappers) is also the right answer to the wrapper-object fragility that DEXTERJS-style boxing suffers. No code to integrate, but the paper should be cited in the platform's taint design.
- Expected detection gain: **High (as a design).** Naming listener arguments as taint sources converts every `message` handler into a first-class source in the taint graph; the no-wrapper abstract-machine trick is what makes that tracking robust. Gain is in *taint-model completeness*, not in finding new listeners.

### 3.3 DEXTERJS (NUS — Parameshwaran et al., FSE 2015)
- Repo: **No public repo URL confirmed in sources consulted.** Papers at https://www.comp.nus.edu.sg/~tsunami/papers/fse15-tool.pdf and fse15-main.pdf; a cloud-hosted proxy at dexterjs.io is mentioned in the auto-patching follow-up paper. A third-party open-source list records "tainted DexterJS — Selenium/Mitmproxy — University of Singapore — 2015". **Repo URL: unverified / not found.**
- License: **Unverified.**
- Language: JavaScript (instrumentation + browser execution)
- What it detects: DOM-based XSS — 820 distinct zero-day DOM-XSS confirmed exploits on Alexa top 1000 (FSE 2015 paper claim); also auto-patching of DOM-XSS (follow-up paper).
- How it works: source-to-source rewriting for **character-precise** dynamic taint tracking, executed in the browser (browser-agnostic by design); taint labels attached to primitive values by wrapping (boxing) them; hardcoded models required for builtins / browser APIs / DOM functions that cannot be instrumented; exploit generator builds candidate exploits from logs and verifies them on the live site. Default sources/sinks table in the auto-patching paper (sources/sinks not fully extracted in sources consulted — do not assert a postMessage row).
- Headless/CLI: **Unverified.** Described as a cloud-hosted proxy + crawler's browser; no CLI or headless claim confirmed.
- Verdict: **REFERENCE**
- Reason: character-precise taint is the precision benchmark for `event.data` flows (knowing *which characters* of a message reach a sink matters for payload construction), and its exploit-verification loop is the model for "confirmed, not just flagged". But there is no confirmed public repo to integrate, boxing-based taint is fragile against builtins, and no postMessage-specific source was confirmed.
- Expected detection gain: **Medium.** Character precision would sharpen payload generation for a flagged handler, but it does not find listeners and its boxing approach is strictly weaker than Ichnaea's no-wrapper design for this platform's purposes.

### 3.4 Augur (NUPRL — Aldrich et al., ASE 2022)
- Repo: https://github.com/nuprl/augur (stated in the paper itself, footnote 1, and in the ASE 2022 tool-demonstration listing)
- License: **Unverified** — no licence statement appeared in the sources consulted.
- Language: JavaScript / TypeScript (runner CLI in `ts/runner/cli.js`; analyses in JS)
- What it detects: injection vulnerabilities in Node.js / ES7 JavaScript — default spec marks file contents and process arguments as sources, `exec`/`eval` as sinks; spec fully customisable.
- How it works: high-performance dynamic taint analysis via **VM-supported instrumentation** on NodeProf/GraalVM (see §3.5); builds on Ichnaea's abstract-machine approach, extended to async/await, native Promises, classes, `let`/`const`, arrow functions; taint tracked through native functions with built-in models for many popular functions. CLI example: `node ~/augur/ts/runner/cli.js --projectDir . --projectName weather --outputDir . --main weather.js`.
- Headless/CLI: **Yes — documented-only.** CLI invocation shown in the paper; Node-targeted.
- Verdict: **REFERENCE**
- Reason: the modern successor to Ichnaea — same abstract-machine lineage, but ES7 + async-aware, which is what real OAuth/postMessage code actually uses (Promises, async handlers). The async-taint handling is the part to study. Node-only, so it cannot run browser listeners directly; its value is the taint model, not a runtime.
- Expected detection gain: **Medium.** Async-aware taint closes the "taint lost across `await` / Promise" hole that would otherwise drop flows from a `message` handler through async code to a sink. No listener discovery of its own.

### 3.5 NodeProf (Haiyang Sun et al., CC 2018)
- Repo: https://github.com/Haiyang-Sun/nodeprof.js
- License: **Unverified** — no licence statement appeared in the sources consulted.
- Language: Java (Truffle instrumentation framework) + JavaScript (Jalangi-compatible analysis API)
- What it detects: nothing by itself — a dynamic-analysis *framework* for Node.js on Graal.js, supporting the same event set as Jalangi. Tools built on it include Augur (§3.4) and Dasty (prototype-pollution gadget detection), plus an Oracle-internal security taint tool.
- How it works: AST-level instrumentation via GraalVM/Truffle instead of source rewriting; analyses can be written in JavaScript (Jalangi-compatible) or Java (AST-level optimisation); instrumentation can be switched on/off at runtime with zero overhead when off; reported up to three orders of magnitude faster than Jalangi on the same analyses. Build via `mx` tool (`mx build`, `mx jalangi --analysis …`), or run on GraalVM with `--jvm --experimental-options --vm.Dtruffle.class.path.append=…/nodeprof.jar --nodeprof …`.
- Headless/CLI: **Yes — documented-only.** CLI via `mx jalangi` / GraalVM `node` invocation; Node-targeted.
- Verdict: **REFERENCE**
- Reason: the performance answer to Jalangi2 — if the platform ever needs heavyweight dynamic taint at scale on Node-side code, NodeProf is the framework to evaluate. But it needs GraalVM, is Node-only (no browser listeners), and is a framework, not a detector. Not a dependency for a browser-listener platform.
- Expected detection gain: **Low for listeners; Medium as infrastructure.** No listener discovery; its gain would be making a Node-side taint pass fast enough to run routinely, which matters only if the platform adds a Node-side taint stage.

### 3.6 AFFOGATO (Oracle Labs — Gauthier, Hassanshahi & Jordan, SOAP 2018)
- Repo: **No public repo found in sources consulted.** Described in Oracle Labs slides/paper; implementation used Jalangi2 with a planned move to NodeProf. **Repo URL: unverified / not found.**
- License: **Unverified / not applicable (paper only as found).**
- Language: JavaScript (Node.js target)
- What it detects: injection attacks in Node.js (Express/Koa/hapi/Restify/Fastify-class apps).
- How it works: **grey-box taint analysis** — non-intrusive instrumentation at selective "watchpoints" (values observed, never modified) + **black-box taint inference** between watchpoints using string similarity / edit distance to infer flows; white-box analysis at watchpoints handles string transformations, unpacking, sanitisers, and "dynamic request sensitivity" for Node's async nature. Design goal: <2× slowdown for test-time analysis, vs. heavyweight taint that "would never meet performance requirements" and crashed.
- Headless/CLI: **Unverified.** Node-targeted research tool; no invocation confirmed.
- Verdict: **REFERENCE**
- Reason: the pragmatic counterweight to full taint tracking — taint *inference* by string similarity is cheap, non-intrusive, and works where full instrumentation crashes. That is directly relevant to the platform's runtime tracer: when a handler's `event.data` is transformed (JSON.parse, decode, template interpolation), similarity-based inference can reconnect source and sink without instrumenting every operation. Cite it as the justification for a lightweight inference layer alongside precise taint.
- Expected detection gain: **Medium.** Does not find listeners; it *rescues* flows from handlers that precise taint would drop after string transformation — i.e. it converts UNKNOWN/LOST flows into candidate flows. The cost is unsoundness (similarity can false-positive), so it must rank, never decide.

### 3.7 Gelato (Oracle Labs — Hassanshahi, Lee & Krishnan, SANER 2022)
- Repo: **No public repo found in sources consulted.** Paper via Oracle Labs (einstein.oracle.com DOC_ID:2620). **Repo URL: unverified / not found.**
- License: **Unverified / not applicable (paper only as found).**
- Language: **Unverified** (client-side web analysis; implementation language not stated in sources consulted)
- What it detects: client-side vulnerabilities, DOM-based XSS as the example analysis; reported higher accuracy and significantly better coverage than existing tools on 12 applications (3 in production), incl. a zero-day in a MongoDB npm package.
- How it works: **feedback-driven, state-aware crawler** + lightweight client-side taint analysis requiring no browser modification. Crawler generates data inputs and event sequences, prioritises by coverage/security goals, generates inputs satisfying boolean guards, directs exploration toward specific locations, processes dynamically registered event handlers (feature F8), and supports modern frameworks (React, Knockout.js). MITM proxy intercepts/replays requests. Comparison table in the paper rates it against Crawljax, jAk, Feedex, WATEG, Artemis+SID, Artform, DexterJS, Kudzu and CTT.
- Headless/CLI: **Unverified.** Described as an automated crawler; no CLI/headless claim confirmed.
- Verdict: **REFERENCE**
- Reason: the crawler half of the platform's problem — *reaching* handlers is as important as analysing them, and Gelato's guard-satisfying input generation + dynamically-registered-handler processing (F8) is the closest published answer to "how do I trigger a listener that only fires after interaction X". No code to integrate, but the feature checklist (F1–F9 in the paper) is a useful requirements list for the platform's runtime driver.
- Expected detection gain: **Medium-High (as a design).** A Gelato-style driver would raise *executed* listener coverage — handlers that exist statically but never fire during a naive page load. The gain is in exercised listeners, not in static enumeration.

### 3.8 jsTaint / Taint.js / DynamicTaintJS (small Node/browser taint libraries)
- Repos found:
  - jsTaint: https://github.com/idkwim/jsTaint — "Dynamic Taint Analysis in JavaScript", homepage http://tarunchaudhry.com/jsTaint (2011, Tarun Chaudhry). License **GPL v3** (stated in its README excerpt).
  - npm `taint` 0.0.1: https://github.com/iainreid820/taint — `main: lib/taint.js`, Node ≥6. License **unverified** (npm metadata excerpt did not include a licence field in sources consulted). Effectively a stub (0.0.1).
  - DynamicTaintJS: `thisisadiyoga/DynamicTaintJS` — "Dynamic Taint Analysis using JavaScript Transformation" (GitHub profile listing only; no detail in sources consulted). License/repo currency **unverified**.
  - Note: `taint-tracked-tool-broker` (NovaVey, npm) is an LLM-agent tool-call taint gate, not a JS taint tracker — excluded from the verdict; mentioned here only to prevent confusion.
- Language: JavaScript (all three)
- What they detect: generic dynamic taint (jsTaint: form-element taint with `isTainted()` / `taint()` / `unTaint()` / validation + sync functions — a form-validation library, not a vulnerability detector).
- How they work: jsTaint wraps values from named form elements and tracks taint through explicit get/runValidation calls — manual, API-driven taint, not automatic propagation. The npm `taint` package is a 0.0.1 stub with no documented detection behaviour in sources consulted.
- Headless/CLI: **Unverified / not applicable.** Library code, not a tool.
- Verdict: **SKIP** (all three)
- Reason: jsTaint is a 2011 form-validation helper, not a vulnerability detector; the npm `taint` package is a version-0.0.1 stub; DynamicTaintJS has no verifiable substance in sources consulted. None tracks `event.data`, none handles listeners, none is maintained. The task's "Taint.js / Node taint trackers" heading is best answered by Jalangi2/Ichnaea/Augur/NodeProf above, not by these namesakes.
- Expected detection gain: **None.**

### 3.9 JAW (+ Foxhound) (Soheil Khodayari)
- Repo: https://github.com/SoheilKhodayari/JAW
- License: **Unverified** — no licence statement appeared in the sources consulted.
- Language: JavaScript (graph engine on Esprima; crawlers in Selenium/Puppeteer/Playwright)
- What it detects: client-side vulnerabilities via property-graph traversals — built-in traversals for client-side CSRF, DOM clobbering and request hijacking (postMessage is *not* listed as a built-in traversal in sources consulted).
- How it works: graph-based security analysis for client-side JS (Esprima parser, EsTree/SpiderMonkey spec); crawlers collect JS + page state at scale (Selenium v1, Puppeteer v2/v3, Playwright v3); a Playwright CLI with **Foxhound** (an instrumented Firefox) performs dynamic taint tracking while crawling (`node crawler-taint.js --seedurl=… --maxurls=100 --headless=true --foxhoundpath=…`).
- Headless/CLI: **Yes — documented-only.** `--headless=true` flags shown for both Puppeteer and Playwright/Foxhound crawlers.
- Verdict: **REFERENCE**
- Reason: the only surveyed tool combining a *crawler* with an instrumented-browser taint pass in one repo, and Foxhound (instrumented Firefox) is a genuinely different runtime from the Chromium-only tools — a useful diversity check. But its built-in traversals do not cover postMessage, and the graph layer is a large dependency for a narrow gain.
- Expected detection gain: **Low-Medium.** The Foxhound taint crawler could in principle surface listener→sink flows a Chromium-only tracer misses (different engine, different builtins); in practice the gain is speculative and the postMessage traversal would have to be written from scratch.

### 3.10 JTaint (whucs303/JTaint) — Jalangi2 for Chrome extensions
- Repo: https://github.com/whucs303/JTaint
- License: **Unverified** — no licence statement appeared in the sources consulted.
- Language: JavaScript (Node instrumentation) + Python (driver) + PHP (results writer)
- What it detects: privacy leakage in Chrome extensions — taint flows from extension sources to sinks, reported as HTML with a `sink` keyword to grep.
- How it works: modified Jalangi2 instruments extension JS (`instrument.js --analysis …/hytaint_idanalysis.js` per file); WebDriver + ChromeDriver drives the browser to install extensions and simulate operation; results written to a local web-server directory.
- Headless/CLI: **Documented-only (CLI driver `python start.py …`).** Headless operation was not stated in sources consulted.
- Verdict: **SKIP**
- Reason: Chrome-extension-only, privacy-leak-only, and built on a modified Jalangi2 of unknown vintage. The instrumentation pattern is already covered by Jalangi2 itself (§3.1). Nothing postMessage-specific.
- Expected detection gain: **None for listeners.** Extension background/page contexts are a different target from web-page `message` handlers.

### 3.11 Iroh.js — mentioned, not verified
- Name surfaced only in the `analysis-tools-dev/dynamic-analysis` curated list: "Iroh.js — A dynamic code analysis tool for JavaScript. Iroh allows to record your code flow in realtime, intercept runtime informations and manipulate program behaviour on the fly."
- Repo / license / language / headless: **all unverified** — no repo URL, licence, or runnable detail was returned in any search. Do not cite it beyond this note.
- Verdict: **SKIP (unverified)**
- Reason: insufficient evidence to evaluate; a code-flow recorder is not a taint or listener tool on the evidence available. Revisit only if a repo surfaces.
- Expected detection gain: **Unverified — assume none.**

### 3.12 DOMinator (Firefox, Lekies et al.) — mentioned, not verified in depth
- Surfaced in a thesis literature review: "DOMinator is a Firefox browser-based tool that utilizes dynamic taint tracking to identify DOM-based XSS vulnerabilities." No repo URL, licence, or current status was returned in sources consulted.
- Verdict: **SKIP (unverified / legacy)**
- Reason: Firefox-only, DOM-XSS-only, no postMessage focus evidenced, and no maintained artefact found. Historical interest only.
- Expected detection gain: **Unverified — assume none.**

---

## 4. Browser-driving harnesses (the runtime layer)

These do not detect anything by themselves. They are the *delivery vehicle* for the platform's runtime tracer — the difference between a tracer that works on one page in a headed browser and one that runs headless at scale.

### 4.1 Playwright (Microsoft)
- Repo: https://github.com/microsoft/playwright (library; MCP server is §4.4). Package `playwright`, npm.
- License: Apache-2.0 — verified via Playwright MCP secondary sources stating the library's licence; the library repo itself was not opened in this survey, so treat the licence as **documented-only** rather than directly verified.
- Language: TypeScript/JavaScript (+ official Python, .NET, Java bindings)
- What it detects: nothing — browser automation (Chromium, Firefox, WebKit).
- How it works: drives real browsers over CDP (Chromium) / Juggler (Firefox) / WebKit protocol; `page.evaluate`, routing/interception (`page.route` → CDP `Fetch.enable` + `Fetch.requestPaused`), console/network listeners, screenshots, tracing. The platform's tracer would be injected via `addInitScript` / `page.evaluateOnNewDocument` (runs before app code — the PMHook requirement) and observed via `page.on('console')` / exposed functions.
- Headless/CLI: **Yes — verified (documented).** Headless is the default in the Docker/MCP distributions; `--headless` flag; multi-engine.
- Verdict: **ADD**
- Reason: the harness the platform's runtime stage should standardise on — three engines (so a listener that only registers in Firefox/WebKit is not missed), first-class init-script injection, and the MCP wrapper (§4.4) for agent-driven runs. Already the implied harness in the platform's own design (Playwright DOM/accessibility indexing, Lane A).
- Expected detection gain: **High (as infrastructure).** Not a detector — but without it the runtime tracer cannot run headless at scale, and every listener that only registers after interaction, in a subframe, or in a non-Chromium engine stays invisible. The gain is *executed-listener coverage*.

### 4.2 Puppeteer (Chrome DevTools team, Google)
- Repo: https://github.com/puppeteer/puppeteer
- License: Apache-2.0 — **verified** (repo metadata in search results: "License: Apache License 2.0 (Apache-2.0)").
- Language: TypeScript (Node library)
- What it detects: nothing — browser automation for Chrome/Firefox over CDP or WebDriver BiDi.
- How it works: high-level Node API over CDP; `puppeteer.launch({ headless: false })` for headed, headless by default (new headless since v22; `chrome-headless-shell` via `headless: 'shell'` since Chrome 132). `puppeteer-core` connects to an already-installed browser without downloading one. v25.19.0 / Chrome for Testing 158 reported in Nov 2026 sources (version will have moved — do not pin).
- Headless/CLI: **Yes — verified (documented).** "Puppeteer runs headless by default."
- Verdict: **ADD (as the Chrome-only alternative / fallback)**
- Reason: the lightest Chrome-only harness; `puppeteer-core` + an existing Chrome is the lowest-dependency way to run the tracer. Prefer Playwright (§4.1) when multi-engine matters; prefer Puppeteer when the run is Chrome-only and dependency weight matters. Both speak CDP, so the tracer code is portable between them.
- Expected detection gain: **High (as infrastructure)** — same reasoning as Playwright, Chrome-only.

### 4.3 Chrome DevTools Protocol (CDP) — raw
- Repo/spec: protocol is Chrome's; no single repo. Documented at chromedevtools.github.io/devtools-protocol (not opened in this survey — URL from general knowledge, **unverified** in this session; do not cite as a fetched source).
- License: **Not applicable** (protocol, not a package).
- Language: JSON over WebSocket (any language; Node 22 has a global WebSocket, so a ~80-line client is feasible per a 2026 guide).
- What it detects: nothing by itself.
- How it works: WebSocket to Chrome's debugging port; domains `Page` (navigation), `Runtime` (JS evaluation, console), `Network`, `Fetch` (request interception), `Input`, etc. — 59 domains / 674 commands / 232 events in one 2026 measurement (Chrome 156, per the guide — version-specific, do not pin). `Target.createTarget` + `Target.attachToTarget` (flat mode) per page; `Runtime.enable` for console, `Page.addScriptToEvaluateOnNewDocument` for pre-load injection.
- Headless/CLI: **Yes — verified (documented).** Raw WebSocket client; no browser UI needed.
- Verdict: **ADD**
- Reason: the escape hatch under both Playwright and Puppeteer. When a harness hides a capability the tracer needs (e.g. a specific `Runtime`/`Debugger` event, or attaching to an already-running Chrome on port 9222 — the platform's own PC-package pattern), raw CDP is the way to get it. Also the zero-dependency option for minimal runners. The platform should keep a thin raw-CDP client alongside the Playwright harness, not instead of it.
- Expected detection gain: **High (as infrastructure).** Same as §4.1/§4.2, plus access to protocol features the high-level APIs do not expose (notably `Debugger` breakpoints on `addEventListener` registration and `Runtime` console APIs that can surface handler activity without page cooperation).

### 4.4 chrome-devtools-mcp (ChromeDevTools, Google)
- Repo: https://github.com/ChromeDevTools/chrome-devtools-mcp (canonical; forks `K3100690pdi/devtools-mcp`, `bubblydoo/chrome-devtools-mcp` also surfaced — use the ChromeDevTools org repo)
- License: Apache-2.0 — **documented-only** (a Sep 2026 review states "Apache-2.0, TypeScript"; the repo's own licence file was not opened in this survey).
- Language: TypeScript (Node)
- What it detects: nothing postMessage-specific — it exposes a live Chrome to an MCP client (58 tools per the Sep 2026 review: input automation, network inspection, performance tracing, heap snapshots, Lighthouse 13.4, extension debugging, PWA flows) plus an experimental CLI (`chrome-devtools <tool>`) over a Unix-socket daemon.
- How it works: MCP server over stdio (`npx chrome-devtools-mcp@latest`, Node ≥22 / LTS, current stable Chrome); launches or attaches to Chrome (`--browser-url=http://127.0.0.1:9222`); usage statistics collected by default, opt-out via `--no-usage-statistics`; `--slim` mode for basic browsing; `--no-javascript-evaluation` safety flag (v1.9.0, Sep 2026 per the review).
- Headless/CLI: **Yes — documented-only.** MCP server + CLI; headless operation is the normal server mode, but the headed/headless default was not confirmed in sources consulted — do not assert a default.
- Verdict: **ADD**
- Reason: the agent-native way to drive the runtime tracer — an MCP client can navigate, evaluate the tracer hook, read console/network output and take screenshots without hand-rolled CDP code, and the CLI gives the same tools to shell scripts/skills without loading MCP definitions into context. Directly relevant to the platform's agent-driven workflow. Caveat from the review: 52,000+ stars / ~1.5M weekly npm downloads (Sep 2026 figures, **reported, not independently verified** in this session) — popularity is not a detection claim.
- Expected detection gain: **Medium-High (as infrastructure).** It does not find listeners itself; it makes the tracer *operable by an agent* at the point of need (single-page investigation, OAuth-flow tracing), which is where the platform's runtime stage is most likely to be invoked. For bulk headless scanning, Playwright (§4.1) remains the better vehicle.

### 4.5 Playwright MCP (Microsoft)
- Repo: https://github.com/microsoft/playwright-mcp — package `@playwright/mcp`
- License: Apache-2.0 — **documented-only** (multiple secondary sources agree; repo licence file not opened in this survey).
- Language: TypeScript (Node; requires Node ≥18)
- What it detects: nothing — MCP server wrapping the Playwright library (§4.1).
- How it works: MCP tools (`browser_navigate`, `browser_snapshot` on the accessibility tree, `browser_click`, `browser_type`, `browser_evaluate`, `browser_console_messages`, `browser_network_requests`, `browser_tabs`, …) translated into Playwright calls; keeps a real browser hot between calls (Chromium default, Firefox/WebKit/Chrome/Edge via `--browser`); stdio, HTTP (`--port 8931`) and Docker transports; Docker image supports headless Chromium only.
- Headless/CLI: **Yes — verified (documented).** `--headless` flag; Docker runs headless Chromium only.
- Verdict: **ADD**
- Reason: the accessibility-tree snapshot is a genuinely better observation channel than screenshots for an agent (deterministic, token-efficient), and `browser_evaluate` is the injection point for the tracer hook. If the platform's runtime stage is ever agent-driven rather than batch-driven, this is the cleaner MCP surface than chrome-devtools-mcp (§4.4) for multi-engine runs. The two MCP servers overlap heavily — pick one per deployment, not both.
- Expected detection gain: **Medium-High (as infrastructure).** Same class of gain as §4.4, with the added benefit of the accessibility snapshot for locating the OAuth/login controls the platform's Lane A needs before the tracer runs.

---

## Cross-cutting notes

### The canary idea, generalised
Three independent tools converge on the same confirmation primitive: plant a unique marker in attacker-controlled data and watch for it at a sink — DOM Invader's canary (§2.1), XSS Hunter's callback payload (§2.2), interactsh's OOB subdomain (§2.3). For postMessage, the marker goes in `event.data` (or in a field of it), and the watchpoint is any sink the handler can reach. The platform's runtime tracer should implement this as a first-class mode: per-handler canary + sink observation. It is the cheapest way to convert a statically flagged handler into a *confirmed* flow without full taint tracking, and it works in frames the tracer cannot instrument (the marker is observed at the sink, not at the handler).

### The listener-hook idea, generalised
Two independent tools converge on wrapping `EventTarget.addEventListener` before app code runs and wrapping each registered `message` handler: PMHook (§1.5) and Posta's `agent.js` at `document_start` (§1.4); Frans Rosén's tracker (§1.2) is the same idea with logging. The platform's tracer should treat this as the canonical runtime hook, delivered via Playwright `addInitScript` / CDP `Page.addScriptToEvaluateOnNewDocument`, and should explicitly handle the cases these tools call out: short-lived listeners, interaction-gated listeners, wrapper libraries (jQuery / Raven / Rollbar / Bugsnag / New Relic), and anonymous/`bound` functions.

### What no surveyed tool does
- No tool in this survey enumerates listeners *statically* with guard-polarity linking, origin-accuracy scoring, or a 1,477-fixture regression corpus — that is the platform's own contribution, and the gap the survey confirms rather than closes.
- No open-source tool in this survey combines forced execution (PMForce §1.7) with character-precise taint (DEXTERJS §3.3) and canary confirmation (DOM Invader §2.1) in one headless pipeline. That combination is the platform's v14–v15 direction, not something to download.
- No surveyed taint framework runs in the browser on modern (ES6+ / async) code without either a custom browser build (es-chromium §2.4, commercial) or a GraalVM runtime (NodeProf/Augur, Node-only). The platform's lightweight tracer + canary + similarity-inference (AFFOGATO §3.6) stack is the pragmatic middle path, and should be presented as such.

### Verification limits (honest statement)
- Licences marked "unverified" were not confirmed because the search results returned did not include a licence field or file for that repo. This is absence of evidence in *this* session, not evidence of absence — re-check the repo's LICENSE file before redistributing or vendoring any of this code.
- Star counts, versions and "last updated" dates are snapshots from search-result metadata with inconsistent crawl dates; they are maintenance signals only, not quality ratings, and several differ between mirrors of the same repo.
- DEXTERJS, Ichnaea, PMForce, AFFOGATO and Gelato have **no confirmed public repo** in the sources consulted. They are papers (and, for DEXTERJS, a cloud proxy). Do not plan an integration around them; plan a citation and a design comparison.
- Nothing in this survey was installed or executed. Headless/CLI claims marked "verified" mean a source consulted *states* headless/CLI operation; "documented-only" means the claim comes from a secondary write-up or a paper excerpt rather than the tool's own README as returned here.

## Top candidates (ranked for this platform)

1. **FrogPost (§1.1) — ADD.** Only tool combining listener discovery (incl. zombie handlers), AST guard extraction, and sink taint. Cross-check the platform's guard linking and zombie-handler recall against it; borrow its guard-shape extraction.
2. **fransr/postMessage-tracker (§1.2) — ADD.** Canonical listener enumeration incl. short-lived / interaction-gated / subframe listeners and wrapper unpacking. Use as the ground-truth design for the runtime hook and as a manual cross-check corpus.
3. **PMHook pattern (§1.5) — ADD (pattern).** The minimal portable hook (`addEventListener` wrap + handler wrap). Implement it in the tracer via `addInitScript`; cite AppCheck/Sec-1.
4. **Playwright + Puppeteer + raw CDP (§4.1–4.3) — ADD.** The headless harness stack. Playwright for multi-engine batch runs, Puppeteer-core for Chrome-only lightness, raw CDP for protocol features the libraries hide.
5. **chrome-devtools-mcp / Playwright MCP (§4.4–4.5) — ADD (one of them).** Agent-operable runtime driving; pick per deployment (Playwright MCP for multi-engine + accessibility snapshots, chrome-devtools-mcp for Chrome DevTools-native tracing/Lighthouse).
6. **Burp DOM Invader (§2.1) — REFERENCE (benchmark).** The head-to-head the platform has not yet run. Its canary + auto-mutate + resend loop is the confirmation mechanism to emulate with the platform's own canary mode.
7. **PMForce (§1.7) — REFERENCE (design).** Forced execution + lightweight taint + Z3-generated exploit messages is the v14–v15 target architecture; cite it as the method to beat on real-world handler recall (252 flows / 111 auto-exploitable on top-100k).
8. **Ichnaea (§3.2) + Augur (§3.4) — REFERENCE (taint model).** Listener arguments as first-class taint sources; no-wrapper abstract-machine tracking; async-aware extension. Cite in the taint design; do not integrate (no confirmed repo for Ichnaea; Augur is Node-only).
