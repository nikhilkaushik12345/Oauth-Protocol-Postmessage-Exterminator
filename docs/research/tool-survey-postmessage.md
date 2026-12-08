# Tool Survey: postMessage / OAuth-specific scanners and DOM XSS scanners

- **Survey date:** 2026-12-08
- **Method:** `browser.search` + `browser.open` on public pages only; no sign-in, nothing installed, nothing run.
- **Scope:** dedicated postMessage scanners, GitHub topics `postmessage` and `oauth-security`, DOM XSS scanners, OWASP tools, SAST tools with JavaScript equivalents in Python/Go/Rust that have postMessage analogues, and OAuth-specific scanners.
- **Honesty rule used throughout:** anything not seen in a fetched page or search result in this survey is marked **unverified** — never invented. Star counts and "last updated" dates are as reported by the source page on 2026-12-08 and will drift.
- **Context for verdicts:** the in-house platform (v13, 2026-12-08) is a universal postMessage/OAuth detector: AST + runtime taint from source through hops/landing pages to sinks, polarity-aware guard linking, 278/278 tests, 1,477/1,477 fixtures, and it already cross-checks Semgrep (426 findings) and CodeQL (775 findings) with platform-miss 0 on both. So a tool only earns **ADD** if it can add detection the platform does not already have, or a head-to-head comparator the platform has not yet been measured against. **REFERENCE** = worth reading / borrowing patterns from / using as a comparator. **SKIP** = no gain for this platform.

## Verdict tallies (authoritative — see §6 for the recount note)

| Verdict | Count |
|---|---|
| ADD | 5 |
| REFERENCE | 21 |
| SKIP (full entries) | 6, plus Nuclei and w3af as brief mentions |
| **Total full entries** | **32** |

ADD: FrogPost, DOMDig, Semgrep rules, CodeQL queries, authgent.

## Summary table

| # | Tool | Lang | Headless/CLI | Verdict |
|---|---|---|---|---|
| 1 | fransr/postMessage-tracker | JS | No (Chrome ext, MV2) | REFERENCE |
| 2 | Zeetaz/FancyTracker (+FF port) | JS | No (browser ext, MV3) | REFERENCE |
| 3 | thisis0xczar/FrogPost | JS (+Node server) | Partial (ext + URL-list bulk; no pure CLI) | **ADD** |
| 4 | benso-io/posta | JS | No (Chrome ext) | REFERENCE |
| 5 | opnsec/postMessage-logger | JS | No (Chrome ext) | SKIP |
| 6 | SixFiveMil/StateHunter | JS | No (Chrome MV3 DevTools ext) | REFERENCE |
| 7 | ACK-J/postMessage-tracker-firefox | JS | No (Firefox ext) | REFERENCE |
| 8 | Ounissi Zakaria userscript (gist) | JS | No (userscript) | SKIP |
| 9 | fcavallarin/domdig | JS (Node) | Yes — CLI, headless Chromium | **ADD** |
| 10 | fcavallarin/htcrawl | JS (Node) | Yes — library, headless Chrome | REFERENCE |
| 11 | mazen160/domxss-scanner | Python | Yes — CLI (claimed) | SKIP (unverifiable) |
| 12 | yaph/domxssscanner | Python | No (GAE web app) | SKIP |
| 13 | dwisiswant0/findom-xss | Shell | Yes — CLI | REFERENCE |
| 14 | grauwolf32/xss_scanner | Python | Yes — CLI, Selenium/Chromium | REFERENCE |
| 15 | siwecos/hshs-domxss-scanner | (Docker svc) | API, not CLI | SKIP |
| 16 | hahwul/dalfox | Go | Yes — CLI, pipeline/CI | REFERENCE |
| 17 | s0md3v/XSStrike | Python | Yes — CLI | REFERENCE |
| 18 | seamoonpandey/Xbow | TS + Python | Yes — CLI (per its docs) | REFERENCE |
| 19 | OWASP ZAP (DOM XSS rule 40026) | Java | Yes — CLI/API/Automation Framework | REFERENCE |
| 20 | Burp DOM Invader | (Java ext) | No — interactive, Burp browser only | REFERENCE |
| 21 | Semgrep + semgrep-rules (clientside-js) | Python/OCaml engine; YAML rules | Yes — CLI | **ADD** |
| 22 | GitHub CodeQL (js/missing-origin-check et al.) | QL | Yes — CLI | **ADD** |
| 23 | NodeSecure/js-x-ray | TS | Yes — library/CLI via npm | REFERENCE |
| 24 | Bearer/bearer | Go | Yes — CLI | REFERENCE |
| 25 | ajinabraham/njsscan | Python/JS | Yes — CLI | REFERENCE |
| 26 | eslint-plugin-security | JS | Yes — ESLint plugin | REFERENCE |
| 27 | RobustaStudio/semsec | YAML (Semgrep) | Yes — via Semgrep CLI | REFERENCE |
| 28 | authgent/authgent | Python | Yes — CLI (`authgent-server lint`) | **ADD** |
| 29 | LHMisme420/mcp-authscan | Python | Yes — CLI | REFERENCE |
| 30 | makalin/SecureMCP | Go | Yes — CLI | REFERENCE |
| — | OAuthLint/oauthlint | JS/TS | Yes — CLI (`npx oauthlint scan`) | REFERENCE |
| — | Nuclei (XSS templates) | Go | Yes — CLI | SKIP |
| — | w3af | Python | Yes — CLI | SKIP |

Note: the table above has 32 numbered entries plus 3 unnumbered rows (OAuthLint, Nuclei, w3af); §6 is authoritative for counts.

---

## 1. Dedicated postMessage tools

### 1. fransr/postMessage-tracker
- **Repo:** https://github.com/fransr/postMessage-tracker
- **License:** MIT (per search-result metadata; also stated on the repo).
- **Language:** JavaScript.
- **Stars / activity:** ~1,338–1,341 stars (sources disagree slightly). Last push reported as 2026-01-26 in one index and 2024-01-26 in another — **unverified which is current**; treat as lightly maintained at best. Created May 2020 by Frans Rosén; presented at OWASP AppSec Europe 2018.
- **What it detects:** nothing verdict-like — it *tracks*. Counts `message` listeners per window (including subframes and short-lived/interaction-enabled listeners), logs URL/domain/stack via CORS, shows an extension-icon indicator. Supports Raven, New Relic, Rollbar, Bugsnag and jQuery wrappers.
- **How it works:** Chrome extension content script hooks listener registration; visual indicator + console logging.
- **Headless/CLI:** No — interactive browser extension (Manifest V2, so increasingly unusable in current Chrome).
- **Verdict: REFERENCE.** The canonical original; the platform's runtime listener-hooking idea descends from it. No detection gain — it finds listeners but judges nothing (no origin-check analysis, no taint, no sink tracing). Read it for the listener-enumeration edge cases (short-lived listeners, wrappers), not as a comparator.
- **Expected detection gain for postMessage listeners:** none beyond what the platform already does.

### 2. Zeetaz/FancyTracker (and Firefox port FancyTracker-FF)
- **Repo:** https://github.com/Zeetaz/FancyTracker
- **License:** unverified (not seen in any fetched page in this survey).
- **Language:** JavaScript.
- **Stars / activity:** ~124–133 stars, 17–18 forks; updated 2026-09-12 (per GitHub starred-listing). Firefox port `FancyTracker-FF` on addons.mozilla.org, ~143–150 users, last updated 2026-09-12. A separate Firefox adaptation, `Fransyfox` (GangGreenTemperTatum), was updated 2026-12-02.
- **What it detects:** passive monitoring/logging of all postMessage activity and listeners (source URL, target origin, data).
- **How it works:** Chrome extension, Manifest V3 support; self-described as "a fancier postMessage tracker … inspired by Frans Rosens postmessage tracker". The original author's own MV3 fork README points users at FancyTracker instead.
- **Headless/CLI:** No — browser extension.
- **Verdict: REFERENCE.** The maintained MV3 successor to #1 and the tool named in current bug-bounty write-ups (e.g. BSidesKC 2026 talk "A Series Of Unfortunate Event (Listeners)"). No analysis beyond logging; no taint, no guard extraction.
- **Expected detection gain:** none for detection; useful only as a manual recon aid and as a check that the platform's listener enumeration matches what a human sees in the browser.

### 3. thisis0xczar/FrogPost — TOP CANDIDATE
- **Repo:** https://github.com/thisis0xczar/FrogPost
- **License:** MIT (LICENSE file on repo; confirmed on repo page 2026-12-08).
- **Language:** JavaScript (Chrome extension + Node.js server + dashboard; `fuzzer/`, `server/`, `dom_injection_agent.js`).
- **Stars / activity:** 110 stars, 7 forks, 116 commits, 15 releases; created 2025-03-21; current version v3.0.3; last updated 2026-12-04 (per GitHub topics page). Presented at Black Hat Arsenal Europe 2025 ("Ghosts in the DOM: Hunting and Exploiting Hidden postMessage Listeners Using FrogPost Extension", Lidor Ben Shitrit & Assaf Levkovich).
- **What it detects:** missing origin validation in message handlers; unsafe DOM sinks (innerHTML, eval, etc.) reached from handlers; prototype pollution; XSS injection points in postMessage handlers; iframe-communication misconfigurations. Also "zombie handler" detection — registered listeners that have never received a message.
- **How it works:** Chrome extension combining (a) live interception/monitoring of postMessage traffic between iframes, (b) runtime handler discovery and analysis, (c) AST-based static analysis to track data taint and extract the conditional logic (guard conditions, e.g. `if (event.data.type === 'chat')`) guarding sinks, (d) payload fuzzing against handlers, (e) optional LLM analysis via a local server (OpenAI/Anthropic/Gemini, API key required), (f) Auto Pilot mode (auto-scan new endpoints as they appear) and URL-list upload for bulk endpoint testing.
- **Headless/CLI:** Partial — extension-driven, not a pure CLI; but Auto Pilot + URL-list upload give bulk, hands-free operation. No documented headless/CI mode. **(Verified from README: "Basic features work without the server, but AI analysis requires it".)**
- **Verdict: ADD.** The single closest existing tool to the platform's own design: AST + runtime + taint + guard-condition extraction is exactly the platform's core, independently built. Two concrete gains: (1) it is the only open-source head-to-head comparator for the platform's postMessage detection — run both over the same fixture/live corpus and compare; the platform's own notes already flag "not yet proven … head-to-head against Burp DOM Invader, FrogPost, or FancyTracker", and FrogPost is the feasible open-source leg of that comparison; (2) its guard-condition extraction and "zombie handler" concept are ideas to cross-check against the platform's polarity-aware guard linking (v13's key fix) — if FrogPost extracts guards the platform misses, that is a gap; if the reverse, that is evidence. The LLM-analysis layer is optional and not needed.
- **Expected detection gain for postMessage listeners:** medium-high as a *comparator and gap-finder*, not as a component to embed — the platform already implements the same pipeline; the gain is measured proof and any guard/taint cases FrogPost catches that the platform does not.

### 4. benso-io/posta
- **Repo:** https://github.com/benso-io/posta
- **License:** MIT (confirmed on repo page).
- **Language:** JavaScript.
- **Stars / activity:** 308 stars, 38 forks, 83 commits; created 2021-01-24; last updated 2023-05-22 (per GitHub topics page). Authors: Chen Gour Arie, Barak Tawily, Gal Nagli, Omer Yaron (enso.security).
- **What it detects:** cross-document messaging issues, by inspection — it tracks, explores and exploits postMessage vulnerabilities; shows the listener code handling each message.
- **How it works:** Chrome extension + dev environment. Tabs view (origin + iframes), Messages view (all postMessage traffic, with the handler/listener source shown), Console (modify and replay tampered messages), Exploit view (host the origin as an iframe, or `window.open`, then send crafted cross-origin messages — "Simulate exploit").
- **Headless/CLI:** No — interactive extension; dev mode is `npm start` + a local test site.
- **Verdict: REFERENCE.** Best-in-class manual replay/exploit workflow (message tampering + cross-origin simulation), but no static analysis, no taint, no automated verdicts, and unmaintained since 2023.
- **Expected detection gain:** low for detection; moderate as a source of replay/exploit-workflow ideas if the platform ever adds live exploitation proof.

### 5. opnsec/postMessage-logger
- **Repo:** https://github.com/opnsec/postMessage-logger
- **License:** MIT (per search-result metadata).
- **Language:** JavaScript.
- **What it detects:** nothing — logs messages received by a page to the console (F12).
- **How it works:** simple Chrome extension; message logger only.
- **Headless/CLI:** No.
- **Verdict: SKIP.** Strict subset of #1/#2 with no analysis at all.
- **Expected detection gain:** none.

### 6. SixFiveMil/StateHunter
- **Repo:** https://github.com/SixFiveMil/statehunter (URL from the author's portfolio page; repo contents not opened in this survey — details below are from that page, so treat depth as unverified).
- **License:** unverified.
- **Language:** JavaScript (Chrome Manifest V3 DevTools extension, per author page).
- **What it detects:** hidden SPA routes, runtime postMessage sinks, in-memory secrets; hooks `window.addEventListener("message")` to detect dangerous DOM sinks; scans `window.*` globals and localStorage for leaked keys/JWTs; exports scope YAML.
- **How it works:** DevTools extension doing real-time client-side runtime JS analysis; de-obfuscates Next.js/Nuxt/Remix chunk manifests; audits and replays postMessage handlers.
- **Headless/CLI:** No — interactive DevTools extension.
- **Verdict: REFERENCE.** The postMessage-handler replay + sink-audit combination overlaps the platform's runtime lane; worth one read for its replay approach. Single-author portfolio project; maturity unverified.
- **Expected detection gain:** low; possible replay-technique ideas only.

### 7. ACK-J/postMessage-tracker-firefox
- **Repo:** https://github.com/ACK-J/postMessage-tracker-firefox (per addons.mozilla.org listing for `postmessage-tracker-f`).
- **License:** unverified. **Language:** JavaScript (Firefox add-on).
- **What it detects:** same as #1 — listener tracking for Firefox.
- **Headless/CLI:** No.
- **Verdict: REFERENCE.** Firefox counterpart of #1; relevant only if the platform ever needs a Firefox runtime lane.
- **Expected detection gain:** none.

### 8. Ounissi Zakaria postMessage userscript (gist)
- **Repo:** https://gist.github.com/ounissi-zakaria/043ccfeb35e248aabe779581feb9d174
- **License:** unverified (gist, no license seen). **Language:** JavaScript (Violentmonkey userscript, `@run-at document-start`).
- **What it detects:** wraps `addEventListener` for `message`, adds a menu command per listener, logs handler via Proxy/`console.trace`.
- **Headless/CLI:** No.
- **Verdict: SKIP.** Toy re-implementation of #1's core hook in ~40 lines; no analysis.
- **Expected detection gain:** none.

---

## 2. DOM XSS scanners

### 9. fcavallarin/domdig (DOMDig) — TOP CANDIDATE
- **Repo:** https://github.com/fcavallarin/domdig
- **License:** GPL-3.0 (per ecosyste.ms record).
- **Language:** JavaScript (Node.js).
- **Stars / activity:** last pushed 2024-07-16; created 2019-10-16. Listed in awesome-bugbounty-tools under XSS Injection.
- **What it detects:** DOM XSS, stored DOM XSS, and template injection in single-page applications.
- **How it works:** runs inside a real Chromium browser; recursive DOM crawling engine that tracks DOM modifications and XHR/fetch/websocket requests; simulates real user interaction by firing events; can crawl web apps including authenticated ones (e.g. Gmail). Built on htcrawl (#10). Three check modes: `domscan` (crawl the DOM for injectable places such as text boxes) and `fuzz`, plus stored-DOM-XSS and template-injection checks. Custom payloads via JSON (`-P`), with `window.___xssSink({0})` as the execution marker instead of `alert(1)`. CLI: `node domdig/domdig.js`, e.g. `node domdig.js -c 'foo=bar' -p http:127.0.0.1:8080 <url>`.
- **Headless/CLI:** Yes — CLI, headless Chromium. **(Verified from README.)**
- **Verdict: ADD.** The only open-source dynamic DOM XSS scanner that is (a) headless/CLI, (b) SPA-aware, (c) sink-execution-confirmed rather than pattern-only. Its crawl-and-fuzz model is the dynamic complement to the platform's static+runtime taint: domdig finds sinks by *driving* the page, the platform finds them by *reading* the code. Cross-running both over the same live corpus is the most direct way to find listener/sink cases either side misses. Also ships as a Burp extension (`burp-dom-scanner`) for the same engine.
- **Expected detection gain for postMessage listeners:** medium. domdig does not model postMessage listeners as a source (its sources are DOM/URL inputs), so it will not directly add postMessage findings — but its interaction-fuzzing reaches handlers the platform's static pass may not trigger, and its sink catalogue is a useful cross-check for the platform's sink list. The gain is coverage-comparison, not postMessage-specific detection.

### 10. fcavallarin/htcrawl
- **Repo:** https://github.com/fcavallarin/htcrawl
- **License:** GPL-2.0 (per README: "GNU General Public License … either version 2 … (or at your option) any later version").
- **Language:** JavaScript (Node.js module).
- **What it detects:** nothing by itself — a recursive SPA crawling library. The README demonstrates a DOM XSS scanner in under 60 lines of JS on top of it.
- **How it works:** launches headless Chrome, crawls SPAs recursively, exposes page functions, lets the caller set sinks (`window.___xssSink`) and fuzz.
- **Headless/CLI:** Yes — library; `headlessChrome: true` option.
- **Verdict: REFERENCE.** The engine under domdig (#9). If the platform ever builds its own crawl-and-drive lane, htcrawl is the proven library to build on rather than writing a crawler from scratch.
- **Expected detection gain:** none directly; enabling for a future dynamic lane.

### 11. mazen160/domxss-scanner
- **Repo:** https://github.com/mazen160/domxss-scanner (URL as cited in multiple guides).
- **License / language / activity:** unverified — **the repo page returned HTTP 404 when opened on 2026-12-08** (repo deleted, renamed, or made private). Do not rely on it.
- **What it (reportedly) did:** Python CLI (`python3 scanner.py -u <url> -p payloads.txt`), per the RootShell guide; cited in several write-ups as an open-source DOM XSS scanner.
- **Headless/CLI:** claimed CLI in secondary sources; **unverified** (could not fetch the repo).
- **Verdict: SKIP (unverifiable).** A 404'd repo cannot be audited, borrowed from, or used as a comparator. If it reappears under a new name, re-evaluate.
- **Expected detection gain:** unknown — none claimable.

### 12. yaph/domxssscanner (DOMXSS Scanner)
- **Repo:** https://github.com/yaph/domxssscanner
- **License:** unverified. **Language:** Python (Google App Engine app).
- **What it detects:** DOM-based XSS in HTML/JavaScript/CSS *source code* — a static source-code review aid, with a hosted online version.
- **How it works:** paste/upload source; it flags DOM XSS sources/sinks. Install requires the Google App Engine SDK for Python and `dev_appserver.py` — a dead stack.
- **Headless/CLI:** No — web app on localhost:8080.
- **Verdict: SKIP.** Static source-pattern matching with a 2010s-era deployment story; superseded by Semgrep/CodeQL rules (#21/#22) and by the platform itself.
- **Expected detection gain:** none.

### 13. dwisiswant0/findom-xss (FinDOM-XSS)
- **Repo:** https://github.com/dwisiswant0/findom-xss
- **License:** Apache-2.0 (per GitPlanet record and Trickest listing).
- **Language:** Shell script (+ LinkFinder dependency).
- **What it detects:** *candidate* DOM XSS — pages whose client-side code contains source/sink patterns suggesting DOM XSS. Explicitly returns candidates, not confirmed exploits.
- **How it works:** takes a URL or URL list (`./findom-xss.sh urls.txt`), fetches JS (via LinkFinder), greps for DOM source/sink patterns.
- **Headless/CLI:** Yes — CLI, file-of-URLs input, suited to bulk triage.
- **Verdict: REFERENCE.** Useful only as a cheap first-pass triage over a large URL list before a heavier scanner; Trickest's own page warns "a hit is a shortlist item, not proof of exploitability" and says to confirm with dalfox or manual review. Upstream is archived (per Trickest). Its source/sink pattern list is the borrowable part.
- **Expected detection gain:** low for postMessage listeners (pattern grep cannot resolve listeners, guards, or taint); low-medium as a bulk-triage pattern source.

### 14. grauwolf32/xss_scanner
- **Repo:** https://github.com/grauwolf32/xss_scanner
- **License:** unverified. **Language:** Python (Selenium + Flask + requests + lxml; needs Chromium Driver).
- **What it detects:** reflected XSS in GET/POST parameters (looks for `alert(1)`); with untrusted-types it can monitor for DOM XSS; can extract variable names from page JavaScript.
- **How it works:** Chromium-based scanner; notable here because it has an explicit `--pm` mode — "send postMessage to the current window with the DOM XSS keyword" — plus `--domxss` for additional DOM checks and `--all` (GET + POST + postMessage). Manual login/cookie support (`--cookie --visible`); POST support via a local `post-proxy.py`.
- **Headless/CLI:** Yes — CLI.
- **Verdict: REFERENCE.** The only scanner found with an explicit "send a postMessage at the page" mode — i.e. it treats postMessage as a *delivery channel* for a DOM XSS payload, which is the dynamic-proof half the platform's runtime lane also needs. Crude (single keyword payload, alert-based), small and old, but the idea is directly relevant.
- **Expected detection gain:** low-medium. Its `--pm` delivery trick is a pattern the platform's runtime prover could adopt/extend (send crafted messages at a registered listener and observe the sink); the tool itself adds no detection logic.

### 15. siwecos/hshs-domxss-scanner
- **Repo:** Docker image `siwecos/hshs-domxss-scanner` (source repo not verified in this survey).
- **License:** unverified. **Language:** unverified (service exposing an HTTP API).
- **What it detects:** DOM XSS sources (`SOURCES`) and sinks (`SINKS`) for a given URL, via `POST /api/v1/domxss` with `url` and `callbackurls`.
- **How it works:** Docker container (`docker run --rm -p 8000:2015 siwecos/hshs-domxss-scanner`); also bundles an HTTP Secure Header Scanner.
- **Headless/CLI:** API service, not a CLI.
- **Verdict: SKIP.** Narrow, service-shaped, and apparently unmaintained (SIWECOS project); its sources/sinks taxonomy is the only thing of interest and is generic.
- **Expected detection gain:** none.

### 16. hahwul/dalfox
- **Repo:** https://github.com/hahwul/dalfox
- **License:** unverified in this survey. **Language:** Go.
- **What it detects:** reflected, stored and DOM XSS; parameter analysis (reflected params, injection points by context: inHTML/inJS/inATTR), parameter mining (dictionary + DOM), blind XSS, WAF evasion.
- **How it works:** Go/DOM-parser-based scanner with headless-browser verification; `--dom` / `--deep-domxss` modes test DOM XSS with more payloads on headless Chrome (documented as slow); `--skip-headless` disables it. Modes: `url`, `file`, `pipe`, `server`, `sxss`, `payload` — pipeline- and CI-friendly (`cat urls.txt | dalfox pipe`, JSON output).
- **Headless/CLI:** Yes — CLI, the most pipeline-friendly of the dynamic scanners here. **(Verified from pkg.go.dev docs.)**
- **Verdict: REFERENCE.** Best general-purpose XSS CLI and the standard "confirm it in a headless browser" step after triage tools. It has no postMessage-listener model — its DOM XSS is URL-parameter driven — so it complements rather than competes with the platform.
- **Expected detection gain:** low for postMessage listeners specifically; medium as a general DOM XSS cross-check / confirmation step.

### 17. s0md3v/XSStrike
- **Repo:** https://github.com/s0md3v/XSStrike
- **License:** unverified in this survey. **Language:** Python.
- **What it detects:** reflected, stored and DOM XSS (`--dom` mode); context-aware fuzzing, WAF fingerprinting, crawl mode.
- **How it works:** Python CLI; `python3 xsstrike.py -u <url> --dom`; fuzzer mode; custom payloads; request-file input (`-r`).
- **Headless/CLI:** Yes — CLI.
- **Verdict: REFERENCE.** The established "advanced" XSS fuzzer; DOM mode is payload/context driven, not listener driven.
- **Expected detection gain:** low for postMessage listeners; low-medium as a fuzzing/payload corpus source.

### 18. seamoonpandey/Xbow
- **Repo:** https://github.com/seamoonpandey/xbow (URL from its own research doc; repo contents not opened — treat depth as unverified).
- **License:** unverified. **Language:** TypeScript + Python (per its research doc: `core/src/...` TS services, `modules/fuzzer-module/dom_xss_scanner.py`).
- **What it detects:** DOM XSS including a `postMessage` sink: `dom_xss_scanner.py` detects `.postMessage()` calls, recognises `addEventListener('message', …)` and `onmessage =` as handlers, and tracks `e.data`/`event.data`/`.origin` as tainted data flowing into DOM sinks.
- **How it works:** scanner pipeline (crawler → queue/scan processor → fuzzer → browser verifier with Playwright). Its own research doc (2026-03-13) states the key limitation honestly: detection is **read-only** — it identifies that a page *has* a postMessage-based XSS path but cannot confirm execution because there is no mechanism to actually *send* a message to the page.
- **Headless/CLI:** Yes — CLI/scanner service (per its docs; not re-verified by opening the repo).
- **Verdict: REFERENCE.** Valuable as independent confirmation of the exact gap the platform fills (read-only detection vs. send-and-observe proof), and as a second opinion on the `postMessage`-as-source/sink taxonomy. It is a 2026 project, so its pattern list may be fresher than older scanners'.
- **Expected detection gain:** low — it detects strictly less than the platform on the postMessage axis (no send/proof, no guard analysis documented).

---

## 3. OWASP tools and the commercial reference

### 19. OWASP ZAP — DOM XSS active scan rule (40026)
- **Repo/site:** https://www.zaproxy.org/ (docs: https://www.zaproxy.org/docs/alerts/40026/)
- **License:** unverified in this survey (ZAP is conventionally Apache-2.0; not re-verified from a page here).
- **Language:** Java.
- **What it detects:** "Cross Site Scripting (DOM Based)", alert id 40026, Active, release status, High risk, CWE-79, OWASP 2021 A03 / 2025 A05, WSTG-V42-CLNT-01. Implementation: `org/zaproxy/zap/extension/domxss/DomXssScanRule.java`.
- **How it works:** active scan rule that injects payloads into a page rendered in a browser (Ajax/client spider) and watches for execution; driven via the desktop UI, the Automation Framework (YAML plans), `zap-full-scan.py` / `zap-baseline.py` Docker scripts, or the API.
- **Headless/CLI:** Yes — Docker + Automation Framework YAML + API. **(Verified from zaproxy.org docs and third-party guides.)**
- **Verdict: REFERENCE.** The OWASP-standard dynamic DOM XSS check and a legitimate bulk comparator. Caveat, documented in a Dec 2025 ZAP user-group report: the rule ran clean (0 messages, 0 alerts) against OWASP Juice Shop's built-in DOM XSS in `#/search` even with the client spider and HIGH strength/threshold — so ZAP 40026 is known to miss SPA/hash-routed DOM XSS. That miss is itself useful: it is a case the platform should demonstrably catch.
- **Expected detection gain:** low for postMessage listeners (rule 40026 is payload-injection driven, not listener driven); medium as a baseline comparator for general DOM XSS.

### 20. Burp Suite — DOM Invader (commercial, not open source)
- **Site/docs:** https://portswigger.net/burp/documentation/desktop/tools/dom-invader
- **License:** proprietary (Burp Suite Community/Professional). **Language:** Java (Burp) + JS instrumentation.
- **What it detects:** DOM XSS and other client-side issues — prototype pollution, DOM clobbering — via instrumented sources/sinks; web-message (postMessage) handling is a first-class feature.
- **How it works:** extension preinstalled in Burp's built-in Chromium browser. Instruments JS sources/sinks ("Augmented DOM" tree view); injects canary values into sources and watches them reach sinks; Messages sub-tab logs every `window.postMessage()` call (origin, source, data usage), lets the tester modify and resend messages (Repeater-like) and auto-mutate/auto-fuzz them with canary payloads, including origin spoofing. Prototype-pollution gadget→sink chain scanning with PoC generation.
- **Headless/CLI:** No — interactive, embedded-browser only; "a headless Docker deployment is not the normal operating model" (third-party guide).
- **Verdict: REFERENCE.** The gold-standard dynamic comparator for postMessage work — canary taint + message resend/auto-mutation is the closest commercial analogue to the platform's runtime lane, and the platform's own notes already name it as a not-yet-run head-to-head. Not open source, not headless, so it cannot be embedded or run at scale; use it for manual spot-comparison on a small live corpus.
- **Expected detection gain:** high as a *validation oracle* on a small sample (if DOM Invader finds a listener-flow the platform misses, that is a real gap); zero as an embeddable component.

---

## 4. SAST tools with JavaScript equivalents (Python / Go / Rust / TS)

These are static-analysis tools whose rule sets contain postMessage analogues. None of them does runtime listener observation; their value is rule patterns and cross-check baselines.

### 21. Semgrep + semgrep-rules (clientside-js ruleset) — ADD (already a cross-check baseline)
- **Repo:** https://github.com/semgrep/semgrep ; rules: https://semgrep.dev/p/clientside-js
- **License:** engine LGPL-2.1 (per inspect.software record); rules under Semgrep Rules License v1.0 (per Semgrep Playground page).
- **Language:** Python/OCaml engine; YAML rules.
- **What it detects (postMessage):** `javascript.browser.security.insufficient-postmessage-origin-validation` — "No validation of origin is done by the addEventListener API"; `javascript.browser.security.wildcard-postmessage-configuration` — `postMessage(…, '*')` target origin. Plus `dom-based-xss`, `eval-detected`, `raw-html-concat` in the same 6-rule clientside-js pack.
- **How it works:** semantic pattern matching with metavariable patterns and `pattern-not` exclusions; the canonical community rule (Bernardo de Araujo, 2021, PR'd into semgrep-rules) matches inline and named handlers and excludes handlers containing an origin comparison (`==`/`===`/`!=`/regex test, etc.).
- **Headless/CLI:** Yes — `semgrep --config …` CLI, SARIF/JSON output, CI-ready. **(Verified.)**
- **Verdict: ADD.** Already the platform's SAST cross-check baseline (426 findings, platform-miss 0, per platform notes) — keep it as the standing regression comparator, and mine the `pattern-not` safe-pattern list as a test corpus for the platform's guard-polarity logic. Its known weakness is exactly what the platform fixes: it treats `startsWith`/`includes` origin checks and always-true validators as safe (Mercari's CodeQL write-up makes the same point for CodeQL's stock query), and it has no taint to sinks.
- **Expected detection gain for postMessage listeners:** low as new detection (platform already beats it); high as a *regression oracle* — any Semgrep postMessage finding the platform misses is a bug, and any platform finding Semgrep misses is the documented delta.

### 22. GitHub CodeQL (JS queries) — ADD (already a cross-check baseline)
- **Repo/docs:** https://codeql.github.com/codeql-query-help/javascript/js-missing-origin-check/ ; queries in https://github.com/github/codeql
- **License:** unverified in this survey (CodeQL CLI is free for research; query-pack licence not verified from a page here).
- **Language:** QL (queries over a JS/TS database).
- **What it detects (postMessage):** `js/missing-origin-check` — "Missing origin verification in postMessage handler" (severity warning, security severity 5, precision medium, CWE-20/940, in `javascript-security-extended` and `javascript-security-and-quality` suites); `js/cross-window-communication-with-unrestricted-target-origin` — wildcard `postMessage` target origin (CWE-201/359). Also `js/incorrect-suffix-check`, relevant to weak origin validation.
- **How it works:** taint/data-flow analysis over a CodeQL database built from source (including downloaded JS bundles — Raz0r's write-up shows the bundle → database → `codeql database analyze … --format=sarif` workflow for scanning live sites' JS). Microsoft's MSRC 2025 write-up publishes example queries for wildcard-targetOrigin and missing-origin handlers and recommends CodeQL + dynamic analysis together.
- **Headless/CLI:** Yes — CodeQL CLI, SARIF output, CI-ready. **(Verified from docs.)**
- **Verdict: ADD.** Same standing as Semgrep: already the platform's cross-check baseline (775 findings, platform-miss 0). Keep as regression oracle. Known weakness documented by Mercari (2023): the stock query treats `startsWith`/`includes` origin checks as secure, and ignores always-true validator functions — both are cases the platform's polarity-aware guard linking is designed to catch; those Mercari examples are ready-made fixtures.
- **Expected detection gain:** low as new detection; high as regression oracle and fixture source (Mercari's refactored query, MSRC's example queries).

### 23. NodeSecure/js-x-ray
- **Repo:** https://github.com/NodeSecure/js-x-ray
- **License:** MIT (confirmed via repo/API record). **Language:** TypeScript.
- **What it detects:** malicious/vulnerable JS patterns via AST (not regex): `eval()`, `Function()`, SQLi, ReDoS, unsafe shell commands, weak crypto, obfuscation (jsfuck, jjencode, obfuscator.io), data exfiltration, `process.env` serialisation; variable tracing and dynamic-import resolution.
- **How it works:** parses JS/TS to AST; extensible probe system; conservative/aggressive sensitivity; npm package `@nodesecure/js-x-ray`, `AstAnalyser().analyseFile()`.
- **Headless/CLI:** Yes — library/CLI via npm.
- **Verdict: REFERENCE.** The best-documented AST-first (not regex) JS SAST analogue to the platform's own AST lane — but it has **no documented postMessage probe**. Worth reading for AST analysis technique (variable tracing, import resolution) and as a supply-chain scanner; not a postMessage source.
- **Expected detection gain:** none for postMessage listeners; low-medium for AST technique borrowing.

### 24. Bearer/bearer
- **Repo:** https://github.com/Bearer/bearer
- **License:** "custom license" per inspect.software record — detail unverified in this survey (do not assume OSS-compatible; verify before embedding).
- **Language:** Go.
- **What it detects:** security and privacy risks in code (SAST, OWASP Top 10), across JS/TS and other languages; data-flow aware.
- **How it works:** CLI scan of a codebase with rule packs; SARIF/JSON output.
- **Headless/CLI:** Yes — CLI.
- **Verdict: REFERENCE.** General-purpose SAST; no postMessage-specific rule was documented in the sources fetched. Useful as a broad baseline only.
- **Expected detection gain:** none documented for postMessage listeners.

### 25. ajinabraham/njsscan (NodeJsScan)
- **Repo:** https://github.com/ajinabraham/njsscan
- **License:** LGPL-3.0 (per inspect.software record). **Language:** Python + JavaScript.
- **What it detects:** insecure code patterns in Node.js applications (semantic-aware SAST); neat UI pointing at the issue and fix.
- **How it works:** static scanner; per the awesome-nodejs-security list, uses Semgrep as its engine.
- **Headless/CLI:** Yes — CLI (per its docs; not re-opened here).
- **Verdict: REFERENCE.** Node-focused SAST; effectively a Semgrep wrapper for Node, so its postMessage value is inherited from #21, not additional.
- **Expected detection gain:** none beyond Semgrep's.

### 26. eslint-plugin-security
- **Repo:** https://github.com/eslint-community/eslint-plugin-security (canonical home; not re-opened in this survey)
- **License:** unverified in this survey. **Language:** JavaScript (ESLint plugin).
- **What it detects:** Node security hotspots (e.g. `detect-object-injection`, `detect-non-literal-regexp`, `detect-eval-with-expression`); per awesome-nodejs-security, "finds a lot of false positives which need triage by a human".
- **How it works:** ESLint rules run over source at lint time.
- **Headless/CLI:** Yes — via ESLint.
- **Verdict: REFERENCE.** Lint-time only, noisy, and no postMessage rule documented. Included for completeness of the JS-SAST sweep.
- **Expected detection gain:** none for postMessage listeners.

### 27. RobustaStudio/semsec
- **Repo:** https://github.com/RobustaStudio/semsec
- **License:** unverified in this survey. **Language:** YAML (Semgrep rule pack).
- **What it detects:** 146 taint-tracking + secret-detection Semgrep rules for Python, JavaScript, Java, PHP. Its `react-vue-client-security.yaml` (20 rules) explicitly lists **postMessage: missing origin validation, wildcard `"*"` target**; `javascript-web-taint.yaml` covers taint flows.
- **How it works:** `semgrep --config semsec/ …` (per-file config URLs; whole-repo URL loads 0 rules — a documented gotcha).
- **Headless/CLI:** Yes — via Semgrep CLI.
- **Verdict: REFERENCE.** A rule-pack to mine: its postMessage rules plus its taint rules are a ready-made pattern catalogue to diff against the platform's own pattern catalogue (174 patterns). No runtime component.
- **Expected detection gain:** low; possible new pattern variants for the platform's catalogue if a diff turns any up.

### 28. Vulnesis rule VNX-NODE-024 (docs only)
- **Docs:** https://docs.vulnes.is/sast/rules/vnx-node-024/
- **What it is:** a SAST rule *document* — "postMessage without origin validation (CSWSH/XSS)", CWE-345, flags `window.addEventListener('message', …)` handlers that never read `event.origin`/`event.source`, plus `postMessage(…, '*')` senders; explicitly excludes Workers, same-window `window.postMessage(…, '*')`, and named handlers defined in another file.
- **Verdict: SKIP.** A rule description, not a tool. Its exclusion list is a useful edge-case note for the platform's own guard logic (worker vs window, cross-file handlers) — recorded here so it is not lost.
- **Expected detection gain:** none as a tool; the exclusion list is a fixture-design note.

---

## 5. OAuth-specific scanners

### 29. authgent/authgent — ADD
- **Repo:** https://github.com/authgent/authgent
- **License:** unverified in this survey. **Language:** Python (`pip install authgent-server`; also a GitHub Action and hosted scanner at authgent.dev).
- **What it detects:** MCP-server OAuth implementation flaws against 15 RFC-mapped checks: RFC 9728 Protected Resource Metadata, RFC 8414 Authorization Server Metadata, RFC 7636 PKCE enforcement (including an "advertise-drift" heuristic — servers advertising S256-only in discovery but accepting `plain` at `/authorize`), RFC 8707 Resource Indicators (confused deputy), RFC 9207 Authorization Server Issuer ID, RFC 9449 DPoP, MCP 2025-11-25 authorization spec, EMA (ID-JAG) readiness. Grades A–F; public registry of graded servers.
- **How it works:** live probing — fetches `/.well-known/oauth-protected-resource`, probes AS metadata, tests PKCE enforcement heuristically without client registration; outputs human/JSON/GitHub-workflow annotations. Author's self-run over 30 production MCP servers: only 1 earned an A; 29/30 missing RFC 8707; 3 of 7 EMA launch partners shipped broken PKCE; 80% missing RFC 9728.
- **Headless/CLI:** Yes — `authgent-server lint <url>`. **(Verified from the author's Show HN post.)**
- **Verdict: ADD.** The only tool found that audits *live OAuth server behaviour* (not source code) against the exact RFCs the platform's MCP/OAuth work cares about. It covers the server side of the OAuth lifecycle; the platform covers the client/postMessage side. Together they bracket the flow. Directly relevant to the platform's stated scale (tens of thousands of MCP domains): authgent's checks are cheap metadata fetches, so they can run as a pre-filter/classifier over the same domain lists. Also the reference implementation for `draft-ietf-oauth-identity-chaining` and transaction tokens.
- **Expected detection gain for postMessage listeners:** none directly — different axis (server metadata vs client listeners). Gain is on the OAuth side: PKCE-drift and resource-indicator findings the platform's client-side analysis cannot see.

### 30. LHMisme420/mcp-authscan
- **Repo:** https://github.com/LHMisme420/mcp-authscan (PyPI: `mcp-authscan` 0.9.2)
- **License:** unverified in this survey. **Language:** Python (stdlib only, zero dependencies).
- **What it detects:** classic web-auth failures in MCP servers/gateways/OAuth clients, seeded from live-reproduced vulnerabilities: authorize handler reading `client_id`/`redirect_uri` without allowlist validation (A1), hardcoded default admin credentials (A2), token validated but no role/tenant/scope enforcement (A3), PKCE skip flags (B1), authorization codes never invalidated after redemption (B2), issuer-binding gaps, etc. Emits a SHA-256 over findings (blockchain-anchorable receipt); SARIF/JSON output.
- **How it works:** static scan of a repo path: `python3 mcp-authscan/mcp_authscan.py <path-to-repo>`.
- **Headless/CLI:** Yes — CLI.
- **Verdict: REFERENCE.** Source-side complement to authgent's live probing; rule ideas (PKCE-skip flags, code-replay) are worth diffing against the platform's OAuth checks. Young project (0.9.x), single-author, claims seeded from CVEs (e.g. CVE-2026-60085) — verify any borrowed rule against the cited CVE before trusting it.
- **Expected detection gain:** low for postMessage listeners; low-medium for OAuth server-side rule ideas.

### 31. makalin/SecureMCP
- **Repo:** https://github.com/makalin/SecureMCP
- **License:** MIT (per repo record). **Language:** Go 1.21+.
- **What it detects:** MCP misconfigurations — OAuth token scanner (format validation, expiration/scope analysis, storage security, token-endpoint validation, JWT analysis), prompt-injection tester, rogue-server and tool-poisoning checks, authentication checks.
- **How it works:** CLI (`./securemcp scan --target <url> [--scan-oauth --scan-prompt-injection …]`), Docker image available, HTML/JSON reports, library use via `internal/scanner`.
- **Headless/CLI:** Yes — CLI. **(Verified from README.)**
- **Verdict: REFERENCE.** Broad MCP scanner; its OAuth-token checks overlap the platform's token-handling interests but at a shallow, checklist level. Worth one run over a sample of MCP servers to compare token findings.
- **Expected detection gain:** low for postMessage listeners; low for OAuth (checklist depth only).

### 32. OAuthLint/oauthlint
- **Repo:** https://github.com/OAuthLint/oauthlint (docs: oauthlint.dev)
- **License:** MIT (per Skillget listing). **Language:** JavaScript/TypeScript CLI (`npx oauthlint scan ./src`).
- **What it detects:** OAuth/OIDC/JWT/MCP bugs "AI coding assistants ship on repeat" across ten languages: JWT `alg: none`, hard-coded `client_secret`, `redirect_uri` wildcard allowlists, tokens in `localStorage` (XSS-readable), flows without `state`/PKCE, plaintext passwords, `Math.random()` CSRF tokens, open-redirect/SSRF via taint analysis, MCP token pass-through (confused deputy), missing RFC 8707 audience/resource binding, unauthenticated MCP transports.
- **How it works:** self-contained CLI; bundles a rule pack and downloads/verifies a pinned scan engine (~41 MB, one time); reuses installed `opengrep` or `semgrep` if present (`OAUTHLINT_ENGINE` override). Rules validated against real auth libraries (jose, NextAuth, PyJWT, Authlib, golang/oauth2, oauth2-rs, Spring); every finding links to a fix page with CWE/OWASP mappings.
- **Headless/CLI:** Yes — CLI, CI/editor use.
- **Verdict: REFERENCE.** The most directly OAuth-focused *source* linter found, and its rule catalogue (especially token-in-localStorage, MCP confused deputy, missing resource binding) overlaps the platform's OAuth/token interests. It is source-side, not runtime, and not postMessage-specific — so it complements rather than duplicates. Worth mining its rule catalogue and running it over the platform's own fixture corpus as a sanity check.
- **Expected detection gain:** low for postMessage listeners; low-medium for OAuth-side rule ideas (token storage, confused deputy).

### GitHub topic `oauth-security` — sweep result
- **Page:** https://github.com/topics/oauth-security — **11 public repositories** (checked 2026-12-08). No dedicated OAuth-implementation scanner was identifiable among them: the visible entries are an OAuth-permission-change browser extension, a Python OAuth-request interception/analysis tool, Entra/SaaS posture and shadow-IT tooling, an OAuth redirect-abuse detection lab, and write-ups/simulators. Repository names were not shown in the fetched page text, so none are listed by name here — **unverified beyond the descriptions above**. Nothing in the topic competes with authgent (#29) for live OAuth auditing.

### GitHub topic `postmessage` — sweep result
- **Page:** https://github.com/topics/postmessage — **162 public repositories** (checked 2026-12-08). Overwhelmingly *libraries* that use postMessage (promise wrappers, RPC frameworks, iframe bridges — e.g. Penpal), not security tools. The only security tools surfaced in the topic are FrogPost (#3) and posta (#4). No other dedicated postMessage scanner exists in the topic as of this survey.

---

## 6. Recount and top candidates

Final count of tools given a full entry: **32 entries** (numbered #1–#32, with #28 the Vulnesis rule doc). Nuclei and w3af are named SKIP mentions without a full entry, bringing the total touched to 34.

| Verdict | Count | Tools |
|---|---|---|
| **ADD** | 5 | FrogPost (#3), DOMDig (#9), Semgrep rules (#21), CodeQL queries (#22), authgent (#29) |
| **REFERENCE** | 21 | postMessage-tracker (#1), FancyTracker (#2), posta (#4), StateHunter (#6), postMessage-tracker-firefox (#7), htcrawl (#10), findom-xss (#13), grauwolf32/xss_scanner (#14), dalfox (#16), XSStrike (#17), Xbow (#18), OWASP ZAP 40026 (#19), Burp DOM Invader (#20), js-x-ray (#23), Bearer (#24), njsscan (#25), eslint-plugin-security (#26), semsec (#27), mcp-authscan (#30), SecureMCP (#31), OAuthLint (#32) |
| **SKIP** | 6 full entries (+ 2 mentions) | postMessage-logger (#5), userscript gist (#8), mazen160/domxss-scanner (#11, 404), yaph/domxssscanner (#12), siwecos HSHS (#15), Vulnesis rule doc (#28, docs-only); plus Nuclei and w3af as brief mentions |

### Top candidates (in priority order)

1. **FrogPost** — the only open-source tool that independently implements AST + runtime + taint + guard extraction for postMessage handlers. Use as the head-to-head comparator for the platform's postMessage detection; diff its guard extraction against v13's polarity-aware guard linking; check its "zombie handler" concept against the platform's listener enumeration.
2. **DOMDig** — the only headless/CLI dynamic DOM XSS scanner with SPA crawling and execution-confirmed sinks. Use as the dynamic cross-check: run both over the same live corpus and compare sink coverage.
3. **authgent** — the only live OAuth-server auditor (15 RFC-mapped checks, PKCE-drift heuristic). Use as the server-side complement: cheap metadata probes over the platform's MCP domain lists.
4. **Semgrep + CodeQL rules** — already the platform's cross-check baselines (426 / 775 findings, platform-miss 0). Keep as regression oracles; mine their safe-pattern lists and the Mercari/MSRC critiques for fixtures (e.g. `startsWith`/`includes` origin checks, always-true validators).
5. **Burp DOM Invader** — not open source and not headless, but the strongest manual validation oracle for postMessage flows on a small sample.

### Gaps no existing tool fills (why the platform still matters)
- No open-source tool combines AST + runtime taint + guard-polarity analysis + *sending* crafted messages to prove a listener-to-sink flow. FrogPost comes closest but is extension-bound with no pure CLI; Xbow's own docs admit read-only detection; domdig/dalfox/XSStrike never model postMessage as a source; Semgrep/CodeQL stop at the origin check with no sink taint.
- No tool in either GitHub topic does headless, bulk postMessage-listener detection at the scale the platform targets.

## 7. Unverified / could-not-confirm list
- mazen160/domxss-scanner: repo 404 on 2026-12-08; all claims about it are second-hand.
- Licences not verified from a fetched page in this survey: FancyTracker, StateHunter, postMessage-tracker-firefox, userscript gist, grauwolf32/xss_scanner, siwecos HSHS, dalfox, XSStrike, Xbow, OWASP ZAP, CodeQL CLI/pack, Bearer (reported "custom" by a third-party index), semsec, authgent, mcp-authscan, eslint-plugin-security, yaph/domxssscanner.
- Star counts / last-push dates for postMessage-tracker conflict between sources (2024-01-26 vs 2026-09-15); FancyTracker star count varies 124–133 between listings.
- StateHunter, Xbow and SecureMCP details rest on secondary pages (author portfolio / research doc / README summary), not on a full repo read.
- `oauth-security` topic repo names were not shown in the fetched page text; only descriptions are recorded.
- Nothing in this survey was installed or executed; all "how it works" claims are from documentation, not from running the tool.
