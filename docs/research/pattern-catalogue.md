# Pattern catalogue — postMessage / OAuth / SSO / DOM XSS / taint (all three harvests)

Synthesis date: 2026-12-08. Sources synthesised:

- **Harvest 1** — `writeups-1.md` (general postMessage listener writeups,
  patterns P-01–P-36) + `broad-harvest-1.md` / `broad-harvest-2.md`
  (standards, DOM XSS, browser security, AST taxonomy).
- **Harvest 2** — `whitepapers-2.md` (standards, academic papers, tooling
  docs, vendor SSO docs).
- **Harvest 3** — `oauth-cases-3.md` (95 OAuth/postMessage case cards:
  §A Dirty Dance, §B redirect_uri/Referer/window.name/storage, §C
  MCP-agentic OAuth, §D SSO/OIDC/SAML/JWT, §E supply-chain OAuth, §G
  general postMessage beyond OAuth, §H detection tooling index),
  `harvest-oauth-bypasses.md` (9 named bypass cases), `harvest-tooling.md`
  (10 tools), `~/workspace/postmessage-harvest-3e.md` (3E full file),
  coordinator notes (`dirty-dance-coordinator-notes.md`,
  `sammouda-coordinator-notes.md`, `zoom-coordinator-notes.md`), and the
  deep-research report
  `~/workspace/research_notes/oauth-dirty-dance-taint-research-20261207-2112/report.md`.

## How to read this catalogue

- **Pattern IDs.** `P-01`–`P-36` are Harvest 1's index (see `writeups-1.md`
  §"Index of patterns harvested" for the one-line forms; they are mapped to
  engine capabilities in §7 below, not re-defined here). New patterns found
  by Harvest 3 are numbered by family:
  - `O-` — OAuth / OIDC / SSO flow patterns (from `oauth-cases-3.md` §A–§E).
  - `G-` — general postMessage / DOM patterns beyond OAuth (§G).
  - `T-` — detection / tooling patterns — what a detector must do, and what
    existing tools prove or fail (§H + `harvest-tooling.md`).
  - `S-` — standards / supply-chain / lifecycle patterns.
- **Provenance.** Every pattern names the writeups/papers that prove it.
  "Proved by" means a primary source was read (full or in part) or a
  secondary source corroborated it; the verification level of each underlying
  case is in `oauth-cases-3.md` — this catalogue does not upgrade a
  secondary-only case into a primary-verified pattern.
- **Engine capability.** Each pattern states which universal-engine
  capability detects it: **AST** (static analysis of code), **runtime**
  (live browser observation), **taint** (static + dynamic taint tracking),
  **graph** (event-breaker / tree-graph: listener ↔ sender ↔ sink stitching).
  Most patterns need more than one; the *deciding* capability is marked ★.
- **What this catalogue is not.** It is a derived checklist for the
  universal engine, not the engine. A pattern listed here is a hypothesis
  class the engine must test for — a finding still requires evidence from
  the target (static path + runtime observation agreeing, per the stitch
  rule). UNKNOWN is a valid result for any pattern on any target.

---

## §1 — Sources: where attacker-controlled or secret data enters

| ID | Pattern | Proved by | Detects |
|---|---|---|---|
| S1-01 | `event.data` is an untrusted source — via the listener argument, not a call site (Ichnaea indirect source) | 3H §15 (Ichnaea); 3E G3 (AppCheck paper: "postMessage is a tainted data source"); P-01–P-16 family | taint ★, AST |
| S1-02 | URL as secret: `code`/`token`/`id_token` in query or fragment on any dance page, incl. error pages | A1 Dirty Dance (full read); A2 Reddit; A4 Semrush; B2 pixiv; C6 Expo | taint ★, runtime, graph |
| S1-03 | `window.name` as a cross-origin credential carrier — survives navigation, readable by any origin | A2 Reddit (window.name carries parent URL); A10 Sammouda; P-27 | taint ★, runtime |
| S1-04 | `Referer` header carries the dance URL to every third-party subresource | B11 Rockstar; P-23; B1 Uber (Referer-driven hop) | AST ★ (header/subresource audit), runtime |
| S1-05 | Storage as a source/sink: localStorage/sessionStorage holding tokens; cross-domain storage via postMessage bridge | G5 xdLocalStorage; G7 feeder175 (localStorage serialised to opener); P-26 | taint ★, runtime |
| S1-06 | Cross-origin messages as a *named* source class (not just "user input") | 3H §17 DOMsday (sources explicitly include "cross-origin messages"); 3H §16 Lekies (14 sources) | taint ★ |
| S1-07 | `document.location` / hash / search / `document.referrer` / cookies as taint sources | 3H §16–§17; P-23 | taint |
| S1-08 | Third-party script on the page is a source *and* a receiver: any script (analytics, chat, tag manager, pixel) can read `location.href` and postMessage traffic | A1 gadget 3; A9 fbevents.js; B5 GTM; G22 DangerNeighbor (in-page listeners receive every message) | AST ★ (subresource inventory), runtime |
| S1-09 | Device-flow user code / OAuth device flow as a grant-completion surface (phishing completes the grant for the victim) | E6 GhostAction (device flow auto-authorization JS) | runtime, graph |
| S1-10 | Native bridge / hybrid WebView as a source with no origin field (`addJavascriptInterface`, `postWebMessage`) | G23 OSV; G24 Android WebView bridges | AST ★, taint |
| S1-11 | Extension web-accessible API / extension message handler as a source with a wildcard origin check | G18 ShadowPrompt (`*.claude.ai`); G27 Grammarly extension (related, not confirmed postMessage) | AST ★, runtime |
| S1-12 | Wallet iframe / key-management iframe as a high-value message target | G21 Web3Modal | AST, runtime |
| S1-13 | ID token / SAML assertion / JWT as an *identity* source — a valid signature proves who signed, not who the user is to you | D1 nOAuth; D4 Truffle domain re-registration; D8 SAML XSW; D13 JWT alg confusion; D12 Golden SAML; D3 Storm-0558 | AST ★ (claim checks), taint |
| S1-14 | Refresh token as a long-lived source (stolen standing tokens, 2–8 years old) | E2 Gainsight (285 tokens, oldest Oct 2017); E1 Drift; E4 Klue; E5 Heroku/Travis | taint (lifecycle) ★, graph |
| S1-15 | Fingerprinting-style multi-source aggregation: many low-sensitivity values combined into one exfiltration | 3H §20 FP-tracer (62 sources → sinks; postMessage as a sink) | taint ★ (label sets, not boolean) |

---

## §2 — Propagation: how taint moves (and where it dies)

| ID | Pattern | Proved by | Detects |
|---|---|---|---|
| S2-01 | Listener-boundary crossing: taint enters via arguments to dynamically registered callbacks; a detector that only taints call-site arguments misses postMessage entirely | 3H §15 Ichnaea (indirect sources); 3H synthesis lesson 3 | taint ★, AST |
| S2-02 | Multi-hop dataflow through assignments, calls, returns, `await`, `.then`, catch branches, JSON parse/stringify, destructuring, template literals (up to 5–6 hops in the platform's analyser) | Platform v3–v5 (fixtures); 3H §6 Semgrep propagators (`push`, `forEach`, template literals, `.toString()`); 3H §3 CodeQL additional taint steps | taint ★, AST |
| S2-03 | JSON `parse`/`stringify` and object destructuring (`const {data} = event`) as propagators that kill naive string-taint | 3H §6; G11 (postMessage JSON as PP source); platform v5 (`json-parse`/`json-stringify` hop kinds) | taint ★ |
| S2-04 | Per-character / per-byte taint with an encoding bitmask: which characters are attacker-controlled and which encodings touched them decides exploitability at the sink | 3H §16 Lekies (7-bit per-char taint); 3H §13 DEXTERJS (character-precise + context parser); 3H synthesis lesson 4 | taint ★ |
| S2-05 | Label *sets* for multi-source aggregation: track the set of labels arriving at a sink, not a boolean flag | 3H §20 FP-tracer / JSFlow (label accumulation); S1-15 | taint ★ |
| S2-06 | Propagators must be learned, not hand-written: library wrappers (post-robot, OAuth SDKs, GIS, MSAL, Auth0) kill hand-authored taint at the first helper | 3H §19 Staicu (7,840 propagation summaries, 1,393 npm modules, 136 new alerts); 3H §6 (Semgrep propagators); platform v5 framework wrappers | taint ★, runtime (membrane observation) |
| S2-07 | Onward re-broadcast: a receiver that re-posts tainted data (`postMessage` onward, redirect with token, fetch with token) is a propagation step, not a new source | A1 gadget 1 (echoing listener); G7 (localStorage → opener); C2 (state carrying redirect_uri) | graph ★, taint |
| S2-08 | Control-flow / implicit flows: a value that only influences a branch (not a data assignment) can still leak (timing, code choice) | 3H §20 FP-tracer (explicit flows only — implicit flows unsupported, stated as a gap) | taint (known gap — record as UNKNOWN, never as safe) |
| S2-09 | Sanitiser as a *propagator of trust*: the sanitiser's correctness must be verified, not assumed — a named function (`DOMPurify.sanitize`, `encodeURI`, `$sanitize`) is not a proof | 3H synthesis lesson 5; G9 (DOMPurify itself as a PP gadget via `|| {}`); 3H §16 (encoding bitmask covers only 3 functions) | taint ★, AST (sanitiser verification) |
| S2-10 | Native higher-order functions need specs (`Array.prototype.reduce`, etc.) or taint dies | 3H §15 Ichnaea (native-function taint specs); 3H §3 CodeQL (unmodelled propagators) | taint |

---

## §3 — Guard weaknesses: validation that is absent, wrong, or bypassable

| ID | Pattern | Proved by | Detects |
|---|---|---|---|
| S3-01 | No origin check at all on a `message` listener | A6 Slack; G2 AddThis; G4 SAP Hybris; G12 Academy (`eval(e.data)`); P-02 | AST ★, runtime (spoof) |
| S3-02 | Substring guards: `startsWith` / `endsWith` / `includes` / `indexOf` on origin — bypassed by lookalike hosts (`www.normal-website.com.evil.net`, `www.malicious-websitenormal-website.com`, `evilexample.com`) | G12 Academy (canonical bypass table); 3H §4 Mercari (stock CodeQL treats these as secure — false sense of security); P-01; G16 (endsWith claim, imprecise — see note there) | AST ★ (predicate form), runtime (DOM Invader origin spoofing) |
| S3-03 | Unanchored / unescaped regex: missing `$`, unescaped `.` (`/^https:\/\/payments\.example\.com/` passes `payments.example.com.intigriti.io`; `/^www.google.com$/` passes `wwwRgoogle.com`) | G13 Intigriti guide; G14 Rhynorater braindump; 3H §11 AppCheck paper (`/https*:\/\/www.example.com/i`); P-01; C3 Authentik (unescaped-dot regex on redirect_uri) | AST ★, runtime (spoof) |
| S3-04 | Source-only check (`event.source`, no origin) | P-02; A1 gadget 2 (source-only-checked iframe with loadJs/initConfig) | AST ★, runtime |
| S3-05 | Reversed check (`url.startsWith(event.origin)`) | P-13 | AST ★ |
| S3-06 | Payload-supplied origin trusted / origin string inside the message checked instead of `event.origin` | P-05; C7 PlayStation (`targetOrigin` from URL); G19 VS Code webview (`parentOrigin` from query) | AST ★, graph |
| S3-07 | TOCTOU: destination re-read after validation (checked once, used later from a mutable location) | P-06; C4/C5 race conditions (check-then-consume without locking); G5 xdLocalStorage (race `receiveMessage` with forged `requestId`) | taint ★, runtime (race) |
| S3-08 | Guard in a helper whose result is not recognised / guard that only gates one branch while another branch uses `event.data` | 3H §5 Semgrep (helper guards missed; branch-gating missed); 3H §1 CodeQL (helper checks missed) | AST ★ (interprocedural guard resolution), graph |
| S3-09 | Shape/type-only validation (`kind` allowlisted, origin not checked) — validating WHAT ≠ WHO | G8 trace37 Unsigned Messages (`kind` allowlisted, `followUpUrl` javascript:); G4 (gatewayId/eventId checked, origin not) | AST ★, runtime |
| S3-10 | "Verify if present" / "if challenge present, verify it" — a check conditional on the attacker supplying the checked value is a bypass | D20 SAML signature-optional; C1 CVE-2025-4144 (PKCE downgrade); C3 sibling CVE-2024-23647 (PKCE downgrade by removing `code_challenge`); P-25 (PKCE supported but not required) | AST ★ |
| S3-11 | Exact inbound check, wildcard reply (listener validates, then posts back `'*'`) | P-04; A4 Semrush (success page posts location.href `'*'`) | AST ★, taint |
| S3-12 | Wildcard subdomain trust (`*.claude.ai` instead of exact `https://claude.ai`) | G18 ShadowPrompt; C3-adjacent (Authentik regex); P-01 | AST ★ |
| S3-13 | Exact origin check, payload still unsafe for the sink (no encoding — origin ≠ safety) | P-09; G30 NitroIDE ('trusted origin, hostile content' — attacker content in a valid-origin iframe); G6 ChatGPT/MathLive | AST ★, taint (sink-context) |
| S3-14 | Guard that compares the wrong operand / wrong variable (origin check on a different variable than the handler parameter) | 3H §5 Semgrep; 3H §1 CodeQL | AST ★ |
| S3-15 | `window.origin == event.origin` / `safeOrigin.includes(event.origin)` — five different predicates, five different bypasses; record the predicate *form*, never a boolean | 3H §4 Mercari (guard taxonomy); platform origin-classification vocabulary (exact / allowlist / URL-component / hostname-only / regex / indirect / partial / origin-accessed-without-validation / no-origin-access / unknown) | AST ★ |
| S3-16 | Self-referential expected origin: the "expected" value comes from attacker-controllable input (URL query, message field) | G19 VS Code webview; C7 PlayStation; D13 JWT `alg` from the token header (same shape) | AST ★, graph |
| S3-17 | `event.source` check is weaker than origin (a frame that can be embedded can be the source) — and `Referer` ≠ origin authentication | G26 HackerOne 900619 (origin+referrer check satisfiable from arbitrary origin); P-02 | AST ★ |

---

## §4 — Sinks: where tainted or secret data lands

| ID | Pattern | Proved by | Detects |
|---|---|---|---|
| S4-01 | `postMessage(payload, '*')` with sensitive payload (token, URL, localStorage, username) — the send-side leak; the sink is `postMessage(_, '*')`, not `postMessage` itself | 3H §2 CodeQL cross-window query (literal gate on 2nd arg); A4 Semrush; G7 feeder175; G10 DOM Invader cross-domain leaks; P-03, P-15 | AST ★ (2nd-arg resolution), taint |
| S4-02 | `innerHTML` / `outerHTML` / `document.write` / `insertAdjacentHTML` / jQuery `.html()` from message data | G6 ChatGPT/MathLive; G11 (gadget `html` → innerHTML); G30 NitroIDE; P-09 | taint ★, AST |
| S4-03 | `eval` / `Function` / dynamic script `src` / `localLoadScript` / `injectJS` from message data | G12 Academy (`eval(e.data)`); G2 AddThis (script src); G4 SAP Hybris (`injectJS`); G29 JSloadScript (`data:text/javascript`) | taint ★, AST |
| S4-04 | `location.href` / navigation sink from message data → `javascript:` URI | G8 (`javascript:` href, no scheme check); G13 (oauth_callback `return_url` javascript: → location.href); P-11 | taint ★, AST |
| S4-05 | `setAttribute` with attacker-controlled attribute name + a trigger (`focus()`) — multi-message arming/firing | G14 Rhynorater braindump | taint ★, runtime (multi-message) |
| S4-06 | Prototype pollution via postMessage JSON deep-merge (`__proto__` keys) → gadget → XSS | G11 (postMessage JSON as PP source); G9 (DOMPurify as PP gadget); P-14 (message data → lodash set → PP → XSS) | taint ★, AST (merge detection) |
| S4-07 | DOM clobbering: injected id/name markup shadows `window` globals, steering JS into a sink | G25 (Bentkowski Gmail; Heyes sanitizers); P-14-adjacent | AST ★, taint |
| S4-08 | Storage sink: cross-domain localStorage read/write via a postMessage bridge | G5 xdLocalStorage | taint ★, runtime |
| S4-09 | Network exfiltration sink: fetch/XHR/`sendBeacon`/redirect carrying tainted data (incl. OAuth tokens in URLs) | 3H §20 FP-tracer (25 sinks incl. XHR, sendBeacon); E1 Drift (SOQL/Bulk export); G6 (image exfil) | taint ★, runtime |
| S4-10 | `window.open` / redirect with a token in the URL (OAuth-specific send-side sink no generic tool models) | 3H synthesis lesson 7 (OAuth gap); B1 Uber (redirect chain); C6 Expo (proxy redirect) | taint ★ (typed OAuth sources), graph |
| S4-11 | Extension command sink: `chrome.runtime.sendMessage` / prompt execution from a message | G18 ShadowPrompt (`onboarding_task {prompt}`) | AST ★, taint |
| S4-12 | Native bridge sink: `require('child_process')` / native Java methods reachable from a renderer/WebView | G20 Electron (Notable/Discord); G24 Android bridges | AST ★, taint |
| S4-13 | Sanitizer as sink/gadget: a sanitizer that passes attacker-controlled markup (PP-polluted config, clobbering-permissive allowlist) | G9 DOMPurify; G25 (sanitizers allowing id/name) | AST ★, taint |
| S4-14 | Structured-clone object bypasses string escaping (object-shaped message data reaches a sink that only escaped strings) | P-12; G26 HackerOne 231053 (escaping bypassed by an object sendable via postMessage) | taint ★ |
| S4-15 | `MessageChannel` / `MessagePort` / `BroadcastChannel` — channels with no `targetOrigin` at all | 3H §1–§2 (CodeQL misses MessagePort/BroadcastChannel); 3H §12 (postMessage-tracker hooks MessagePort) | AST ★, runtime |

---

## §5 — Landing-page patterns: where the credential lands, and what lives there

| ID | Pattern | Proved by | Detects |
|---|---|---|---|
| S5-01 | Error / start / login page holds the credential in its URL — the non-happy path is the leak path | A1 Dirty Dance (break the dance so the credential stays in the URL on an error page); A7 Zoom; P-08 (error page still loads sensitive SDK/gadget) | AST ★ (page inventory incl. error pages), runtime, graph |
| S5-02 | Third-party gadget on a dance page: storage iframe, analytics CDN, chat widget, tag manager, pixel — each is a separate exfiltration channel for the same secret (the URL) | A1 gadget 3 (three channels); A9 fbevents.js; B5 GTM; B12 Detectify gadgets 1/3/4; A8 Sammouda (sandbox + XSS + CSRF) | AST ★ (subresource inventory per page), runtime |
| S5-03 | Sandbox / third-party domain that receives the URL: `window.name` carries the full parent URL incl. fragment; XSS on the sandbox reads it | A2 Reddit (redditmedia); A8 Sammouda (fbsbx.com); P-27 | AST ★, taint, runtime |
| S5-04 | Retired / legacy / dead pages still live and still leak: a retired relay posts localStorage to `'*'`; a retired page is unauthenticated and broadcasts storage | G7 feeder175 (retired page, unauthenticated, posts all localStorage); P-10 (legacy relay posts localStorage to opener `'*'`) | AST ★ (dead-page inventory), runtime |
| S5-05 | Success / callback page broadcasts `location.href` via postMessage `'*'` | A4 Semrush; P-15; C7 PlayStation (response.html) | AST ★, taint |
| S5-06 | Fragment survives a 302 open redirect — the credential rides the redirect chain | P-24; B1 Uber (four-redirect chain); B2 pixiv | taint ★, runtime |
| S5-07 | Token in URL × third-party subresource × no Referrer-Policy — the Referer leak needs all three | P-23; B11 Rockstar; A1 (RFC 9700 §4.2) | AST ★, runtime |
| S5-08 | `web_message` origin trust ≠ fragment safety: a flow that delivers via postMessage must also be audited on the URL channel, and vice versa | A2 Reddit (live flow used `web_message`, leak was via fragment); A11 GIS; P-17 | graph ★, runtime |
| S5-09 | Silent re-login / `prompt=none` / `auto_select` as an attack primitive (GIS re-init + `window.open` hook + silent re-login) | P-22; A11 GIS (Zamini no-postMessage variant) | runtime ★, graph |
| S5-10 | Allowlist hygiene: a stale/attacker-registrable third-party domain left in an allowlist is an attacker endpoint | B8 Streamlabs/CS Money (stale allowlist entry); B9 Khan Academy (regex allowlist) | AST ★ |
| S5-11 | Chat widget / analytics announcing tokens or `current_page` to any parent, with server-side API calls registering the page | A1 gadget 3 (chat widget api-token + `current_page`); A9 fbevents.js | AST ★, runtime |
| S5-12 | CSP bypass on a dance page via an allow-listed CDN (S3 `img%2f` bypass) or an allow-listed oEmbed/JSONP endpoint | A1 (SVG XSS on analytics CDN via S3 `img%2f` CSP bypass); G6 (YouTube oEmbed JSONP runs JS) | AST ★, runtime |

---

## §6 — Flow patterns: OAuth / OIDC / SAML / JWT / MCP / supply-chain

### 6a. redirect_uri and response relocation

| ID | Pattern | Proved by | Detects |
|---|---|---|---|
| O-01 | Exact-match `redirect_uri` is necessary but never sufficient: the second hop (open redirect / `next` / `result_uri` / `state` destination) on the registered host defeats it | E7 Booking.com (3 gaps); B4 GSA; B7 LINE; B1 Uber; P-35 | AST ★ (redirect-sink audit), taint, graph |
| O-02 | Prefix / wildcard / shape matching on `redirect_uri` (`https://auth.uber.com/login?*`, loose path check, framable page) | B1 Uber; A3 Facebook (prefix match on helper return address); P-16, P-35 | AST ★ |
| O-03 | Path traversal in `redirect_uri` (`callback/../attacker`) + no revalidation at the token endpoint (RFC 6749 §4.1.3 violation) | B2 pixiv | AST ★, taint |
| O-04 | Unescaped-dot / regex `redirect_uri` validation (`app0example.com` passes `app.example.com`); auto-save of the first received `redirect_uri` when none is configured | C3 Authentik CVE-2024-52289; B9 Khan Academy (regex allowlist, different layer) | AST ★ |
| O-05 | IDN homograph in `redirect_uri` string matching — compare after normalisation (punycode) or exact-match only | A5 Semrush #861940 | AST ★ |
| O-06 | Userinfo `@` confusion in `redirect_uri` string matching | P-19 | AST ★ |
| O-07 | Response-type / response-mode switch relocates the credential into a readable sink (fragment / `web_message` / query) — test every mode the IdP honours, not the one the client uses | A2 Reddit; A1 (response_type switching code→code,id_token; response_mode switching); P-17 | AST ★ (mode matrix), runtime (mutation matrix), graph |
| O-08 | `redirect_uri` checked only at token exchange, not at authorize — the authorize check is the important one | C1 CVE-2025-4143 | AST ★ |
| O-09 | Redirect *proxy* is a `redirect_uri`: any request-controlled final destination (`returnUrl` → cookie → JS redirect) is code/token theft; never store a return URL before explicit trust confirmation | C6 Expo CVE-2023-28131 | AST ★, taint |
| O-10 | 5-condition exploitability matrix: weak authorize validation + multi-use code + no token-endpoint revalidation + no PKCE + long code lifetime — exploitability needs ≥2 | B2 pixiv (DEV.to analysis); B3 Bohemia (multi-use); B4 GSA | AST ★, taint |

### 6b. PKCE and state — three failure modes each

| ID | Pattern | Proved by | Detects |
|---|---|---|---|
| O-11 | PKCE absent (stolen code exchangeable) | B4 GSA (decisive); B2 pixiv (condition 4) | AST ★ |
| O-12 | PKCE downgradable — "if challenge present, verify it" / challenge removable at authorize / verifier omittable at exchange | C1 CVE-2025-4144 (canonical 2025 PKCE-bypass CVE); C3 siblings CVE-2024-23647 / CVE-2023-48228 (secondary-only); S3-10 | AST ★ |
| O-13 | PKCE race-defeated — verifier check passes for two different verifiers against one code; PKCE ≠ single-use | C4 Anmol 2025 ($8,500, title-only); C5 Logto / Better-Auth / Supabase 2025–26 | AST ★ (atomic-consume audit), runtime (concurrency probe) |
| O-14 | Single-use is a security control, not bookkeeping: code consumption must be atomic (CAS / row-lock / `DELETE … WHERE consumed=false AND rowcount=1`); test replay *after* a legitimate exchange | B3 Bohemia (multi-use); C4/C5; D19 (refresh-token reuse detection as the same "detect the second use" control) | AST ★, runtime |
| O-15 | `state` attacker-supplied / replayed — no binding to the victim session | A2 Reddit; C4 (state manipulated in parallel flows) | AST ★, taint |
| O-16 | `state` as routing, not CSRF binding — `state` carrying `redirect_uri`, or bound to an anonymous cookie | C2 Obsidian MCP (central verdict); E7 Booking.com (state carrying the open-redirect destination) | AST ★, graph |
| O-17 | `state`/`next`/`result_uri` audited as redirect sinks (they are destinations, not opaque values, in the vulnerable flows) | E7 Booking.com; C2 Obsidian; O-01 | AST ★, taint |
| O-18 | PKCE does NOT stop a token already leaked in the URL — the attacker supplies their own challenge/verifier | A1 Dirty Dance; C6 Expo (PKCE present, irrelevant — the credential is delivered) | graph ★ (leak-before-exchange) |

### 6c. Identity and token trust

| ID | Pattern | Proved by | Detects |
|---|---|---|---|
| O-19 | Token belongs to *another* app: no `app_id` / audience check on `access_token` at `/me` (pass-the-token) | E3 Grammarly/Vidio/Bukalapak; A3 Facebook $55k (sibling flaw) | AST ★, taint |
| O-20 | Account keyed by mutable profile claim (`email`) instead of `iss`+`sub` / `tid`+`oid`; unverified email trusted as identifier | D1 nOAuth (≥15,000 apps est. vulnerable); D4 Truffle (recycled email); D6/D7 (Facebook/Oculus family) | AST ★ |
| O-21 | Issuer confusion / mix-up: RP does not bind the authorization response to the IdP it started with; MCP issuer confusion | D17 OAuth mix-up (classic); C13 MCP issuer confusion (index-only, hypothesis); D2 CVE-2025-55241 (actor token, snippet-only) | AST ★, graph |
| O-22 | Signature verified over the wrong node / only if present / only if configured (SAML XSW, signature-optional) | D8 SAML XSW 2012; D20 SAML signature-optional; D10 ruby-saml CVE-2025-25291/25292 | AST ★ |
| O-23 | JWT `alg` confusion / `alg=none` — never let the attacker choose the verification algorithm | D13 (classic + fast-jwt); S3-16 (same shape) | AST ★ |
| O-24 | IdP signing-key compromise = total identity forgery (Golden SAML, Storm-0558) — RP-side validation cannot detect a correctly-signed forgery | D12 Golden SAML; D3 Storm-0558 | graph (key-lifecycle, out of scope for code analysis — record as a limit) |
| O-25 | Implicit / hybrid flow token in fragment (token delivered in the URL by design) | P-36; C7 PlayStation (`response_type=token`); B10 ($15k chain, implicit flow) | AST ★, taint |

### 6d. MCP / agentic OAuth

| ID | Pattern | Proved by | Detects |
|---|---|---|---|
| O-26 | MCP confused deputy: one shared upstream `client_id` + cached consent + open DCR = one-click ATO for any previously authorized user | C2 Obsidian (Square/Wix/unnamed); C1 (workers-oauth-provider) | AST ★, graph, runtime |
| O-27 | DCR without `redirect_uri` restriction; fix applied only to newly registered clients leaves pre-existing clients vulnerable | C2 Obsidian (Square first fix) | AST ★ |
| O-28 | MCP token replay without RFC 8707 resource pinning | P-33; C2 (pass-through JWT with username+accessKey) | AST ★, taint |
| O-29 | DCR open registration / SSRF via client metadata URLs | P-32; C2 | AST ★ |
| O-30 | MCP consent bypass by approving consent yourself and sending the victim the captured AS URL (round 2) | C2 Obsidian round 2 | graph ★, runtime |
| O-31 | State–session binding bypassed by cookie injection (subdomain takeover / XSS / CRLF); anonymous session cookie; missing `__Host-` prefix | C2 Obsidian round 3 (Wix `wix_code_verifier`) | AST ★, taint |

### 6e. Supply-chain OAuth (token lifecycle, not protocol)

| ID | Pattern | Proved by | Detects |
|---|---|---|---|
| S6-01 | One vendor's token store = every customer's grant (Drift → Gainsight → Klue: same playbook, 12 months) | E1 Drift; E2 Gainsight; E4 Klue; E5 Heroku/Travis (archetype, 2022) | graph ★ (token-lifecycle model), taint |
| S6-02 | Token age is blast radius: refresh tokens that never expire are permanent keys (2–8 years old, still valid) | E2 Gainsight (oldest Oct 2017); E4 Klue (2022 prototype credential never revoked) | graph ★ |
| S6-03 | Dormant credentials (prototype integration creds) never revoked → entry to the token store | E4 Klue; E5 Heroku (machine-account token) | graph |
| S6-04 | Standing `repo`-scope / `full`-scope integration tokens; read-only API use is hard to detect (no mutation) | E5 Heroku/Travis; E1 Drift (`full` access, IP restrictions not enforced) | graph ★ |
| S6-05 | OAuth phishing moved from "steal password" to "complete the OAuth grant for the victim" (device-flow auto-authorization; reverse-proxy phishing) | E6 GhostAction; S1-09 | runtime ★, graph |
| S6-06 | Counting-method discrepancy is itself a signal (GTIG ">200 instances" vs Gainsight "a handful"; "700+" vs "760" vs "1.5B records") | E1/E2 | — (reporting discipline, not detection) |

---

## §7 — Capability mapping: Harvest 1 patterns P-01–P-36 → engine capability

Harvest 1's one-line index lives in `writeups-1.md`. This table adds the
detecting capability for each. ★ = deciding capability; others support.

| ID | Pattern (short) | Capability |
|---|---|---|
| P-01 | Weak origin: startsWith/includes/indexOf/unescaped-dot regex | AST ★, runtime (spoof) |
| P-02 | Source-only check (no origin) | AST ★, runtime |
| P-03 | Wildcard sender `'*'` with secrets | AST ★ (2nd arg), taint |
| P-04 | Exact inbound check, wildcard reply | AST ★, taint |
| P-05 | Payload-supplied origin trusted | AST ★, graph |
| P-06 | TOCTOU: destination re-read after validation | taint ★, runtime |
| P-07 | Origin-trusted gadget forwards attacker params | graph ★, taint |
| P-08 | Error page still loads sensitive SDK/gadget | AST ★ (page inventory), runtime |
| P-09 | Exact origin check, payload still unsafe for sink | taint ★ (sink context) |
| P-10 | Legacy/retired relay posts localStorage to opener `'*'` | AST ★, runtime |
| P-11 | Location sink from message data → `javascript:` URI | taint ★, AST |
| P-12 | Structured-clone object bypasses string escaping | taint ★ |
| P-13 | Reversed check `url.startsWith(event.origin)` | AST ★ |
| P-14 | Message data → lodash set / prototype pollution → XSS | taint ★, AST |
| P-15 | `location.href` posted to opener `'*'` on OAuth success page | AST ★, taint |
| P-16 | Loose path check on relay + framable page | AST ★ |
| P-17 | Response-mode switching relocates credential | AST ★ (mode matrix), runtime, graph |
| P-18 | Analytics/pixel SDK posts current URL | AST ★ (subresource inventory), runtime |
| P-19 | Userinfo `@` confusion in redirect_uri string matching | AST ★ |
| P-20 | Null-origin sandboxed popup / trusted-origin relay | AST ★, runtime |
| P-21 | Fragmented "match then replace" controls compose into bypass | AST ★, graph |
| P-22 | GIS re-init + `window.open` hook + silent re-login | runtime ★, graph |
| P-23 | Token in URL × third-party subresource × no Referrer-Policy | AST ★, runtime |
| P-24 | Fragment survives 302 open redirect | taint ★, runtime |
| P-25 | PKCE supported but not required (downgrade) | AST ★ |
| P-26 | Token in localStorage/sessionStorage (XSS = ATO) | taint ★, runtime |
| P-27 | `window.name` as cross-origin credential persistence | taint ★, runtime |
| P-28 | SAML signature verified only if present / only if configured | AST ★ |
| P-29 | Parser-differential signature wrapping (SAML) | AST ★ |
| P-30 | JWT alg confusion / `alg=none` | AST ★ |
| P-31 | Post-OAuth profile step renames identity without IdP check | AST ★, graph |
| P-32 | DCR open registration / SSRF via client metadata URLs | AST ★ |
| P-33 | MCP token replay without RFC 8707 resource pinning | AST ★, taint |
| P-34 | Third-party gadget on dance page (storage/analytics/chat) | AST ★, runtime |
| P-35 | Exact redirect_uri string match defeated by prefix/wildcard/traversal | AST ★ |
| P-36 | Implicit/hybrid flow token in fragment | AST ★, taint |

---

## §8 — Detection patterns: what a universal detector must do (3H synthesis)

These are not vulnerabilities; they are the detector-design patterns the
tooling harvest proves. Each names the tool/paper that demonstrates it and
the failure it guards against.

| ID | Pattern | Proved by | Applies to |
|---|---|---|---|
| T-01 | Guard ≠ presence of `event.origin`: extract the guard *predicate* (exact equality vs allow-list `includes` vs regex — anchored? escaped? scheme+host+port?) and the *branch it gates*; test it with spoofed origins | 3H synthesis lesson 1; 3H §4 Mercari; 3H §5 Semgrep (explicit operator lists over "variable referenced somewhere"); 3H §7 DOM Invader origin spoofing (fake origin starting *and* ending with the true domain) | AST (predicate extraction) ★, runtime (spoof) |
| T-02 | Two directions, two models: receive-side (`event.data` = untrusted source; guard = `event.origin`/`event.source`) vs send-side (`postMessage(payload, targetOrigin)` = sink; `'*'` + sensitive payload = leak). Do not collapse them | 3H synthesis lesson 2; 3H §1–§2 (CodeQL splits them into two queries for a reason); 3H §20 FP-tracer (postMessage as a sink) | AST, taint |
| T-03 | Taint must survive the listener boundary: model `addEventListener('message', h)` / `onmessage = h` as tainting `h`'s parameter at registration time (Ichnaea indirect sources) | 3H synthesis lesson 3; 3H §15 Ichnaea; S2-01 | taint ★ |
| T-04 | Character/byte precision + sink context decides exploitability: a flow to `innerHTML`/`eval` is only a finding when you know *which characters* are attacker-controlled and *which HTML/JS/attribute context* they land in | 3H synthesis lesson 4; 3H §13 DEXTERJS (820 zero-days, context parser + breakout); 3H §16 Lekies (byte-level + encoding bitmask); 3H §17 DOMsday (Method B: inject into the parameter the code actually reads); 3H §18 Melicher 2021 (95% recall, 26.7% precision without context) | taint ★ |
| T-05 | Sanitisers are the weakest modelled element everywhere: every system treats a named function as a sanitiser without verifying it; learn propagator/sanitiser summaries dynamically (membranes + access paths) instead of hand-writing them | 3H synthesis lesson 5; 3H §19 Staicu (146 sinks + 7,840 summaries from observing libraries); S2-09; G9 | taint ★, runtime |
| T-06 | Runtime confirmation beats static flow — and static enumeration beats runtime coverage: static/AST enumerates handlers + guards + sinks → runtime canary/spoof confirms → context-aware payload proves. Static alone over-flags; runtime alone under-covers | 3H synthesis lesson 6; 3H §7 DOM Invader (canary + auto-generated messages + auto-mutate/replay); 3H §13 DEXTERJS (beacon verification); 3H §21 SWIPE (fuzzing + DSE: 43% more vulns than taint alone) | runtime ★, AST, taint |
| T-07 | No existing tool is OAuth-aware: none models `id_token`/`code`/`access_token` as a *typed* sensitive source, `redirect_uri`/`state`/`nonce` validation, or popup-vs-redirect delivery. The OAuth layer must be designed, not harvested | 3H synthesis lesson 7; 3H §7 (only DOM Invader's "Detect cross-domain leaks" names OAuth tokens); 3H §2 (CodeQL cross-window names credentials/usernames) | taint (typed sources) ★, graph |
| T-08 | Canary + spoof + auto-message = the runtime triad: (a) a unique marker proves *this* input reached *that* sink; (b) a spoofed origin proves the guard is *string-weak*, not just absent; (c) shape-inferred auto-messages prove handlers normal traffic never triggers | 3H §7 DOM Invader; 3H §8 FrogPost (zombie handlers, fuzzer); 3H §10 Posta (cross-origin replay) | runtime ★ |
| T-09 | Zombie handlers are attack surface: enumerate *registered* listeners, not just *fired* ones — a handler that never received a message in normal use is still reachable by an attacker | 3H §8 FrogPost; G15 Langkemper (hidden API surface); 3H §12 postMessage-tracker (listener inventory with stack + source) | AST ★ (registration inventory), runtime |
| T-10 | Unwrap before you judge: real handlers hide behind error-monitoring and jQuery wrappers — `toString()`-based unwrapping reveals the true handler; record the *frame path*, not just the URL | 3H §12 postMessage-tracker (Sentry/Raven, New Relic, Rollbar, Bugsnag, jQuery unwrapping) | AST ★, runtime |
| T-11 | Intercept at `document_start` and keep the listener set: hooking registration (not just messages) gives you the handler *source* to read — the bridge between runtime observation and static guard analysis; replay must be *cross-origin* to be a proof | 3H §10 Posta (`$$$listeners` Set, `document_start` agent); 3H §11 PMHook (wrap registration + wrap handler — two hooks, not one) | runtime ★ |
| T-12 | Separate the model from the engine: sources, sinks, sanitiser, additional taint steps are four independent, auditable declarations — a wrong sanitiser can be fixed without touching the engine | 3H §3 CodeQL (`isSource`/`isSink`/`isSanitizer`/`isAdditionalTaintStep`); 3H §6 Semgrep (pattern-sources/sinks/sanitizers/propagators) | taint (architecture) |
| T-13 | Metavariable capture + negative patterns: capture the handler, then *subtract* safe shapes — prefer explicit operator lists over "variable is referenced somewhere", because reference ≠ validation; one semantic pattern covers `function` and arrow forms | 3H §5 Semgrep (Bernardo); 3H §1 CodeQL (dominance framing: does an origin comparison *dominate* the use of `event.data`?) | AST ★ |
| T-14 | Taint ID + context + breakout = proof: emit (flow-id, tainted spans, sink, context) as the core record — everything else is presentation; verify by beacon | 3H §13 DEXTERJS; 3H §16 Lekies | taint ★, runtime |
| T-15 | ML ranks, taint decides — never the reverse: the only defensible use of a learned model is to *order* the expensive precise analysis, with the taint/canary result as the verdict (DNN prefilter: 3.43× cheaper, 94.5% of vulns; standalone DNN precision 26.7%) | 3H §18 Melicher 2021; 3H §22 Context-Aware Hybrid (42-dim feature vector: 22 lexical + 20 contextual) | taint ★ (decider), neural (ranker only) |
| T-16 | Trigger the handler, then satisfy its constraints: simulate the interaction that registers/fires the handler; solve for inputs that pass its guards (DSE over the guard predicate, not random payloads); for postMessage, fuzz the *message shape* the handler expects | 3H §21 SWIPE (fuzzer + DSE, 43% more); 3H §7 DOM Invader (shape-inferred auto-messages); G14 (multi-message arming/firing) | runtime ★ |
| T-17 | Shadow values are the primitive; record-replay is what makes them sound: if you cannot instrument native code, do not execute it on shadowed values — record on the real platform, analyse on replay | 3H §14 Jalangi (26×/30× overhead; selective record-replay); 3H §15 Ichnaea (abstract-machine instructions, offline analysis) | taint (architecture) |
| T-18 | Learn the library model, don't hand-write it: membrane around the library, feed it messages, watch what reaches sinks (post-robot, OAuth SDKs, GIS, MSAL, Auth0) | 3H §19 Staicu; S2-06 | taint ★, runtime |
| T-19 | Sink context as features, not an afterthought: element type, attribute, execution capability, DOM state at the sink belong in the detector's record alongside the taint flow | 3H §22 Context-Aware Hybrid; 3H §13 DEXTERJS (context identifier) | taint ★ |
| T-20 | Passive traffic inventory first: before probing, log every message (sender, targetOrigin, payload shape) — the inventory tells you which handlers exist and what shapes they expect | 3H §9 FancyTracker (passive logging); 3H §12 postMessage-tracker; G16 (passive recon before active fuzzing) | runtime ★, AST |
| T-21 | Static tools miss ~90% of dynamically found DOM-XSS (Burp Pro, ScanJS, esflow vs DOMsday) — and dynamic-only misses untriggered handlers. Neither alone is a detector | 3H §17 DOMsday (static tools miss 90%); T-06 | AST + runtime (both required) |
| T-22 | Confirmation must happen *in the field the handler actually reads* (`event.data.<field>`), not the whole message — the postMessage analogue of DOMsday Method B | 3H §17 DOMsday; T-04 | runtime ★, taint |

---

## §9 — Standards and lifecycle patterns (S-series)

| ID | Pattern | Proved by | Detects |
|---|---|---|---|
| S-01 | RFC 9700 §4.2.4 / OAuth 2.1: no third-party resources on any dance page including error pages; scrub the credential on failure; restrict response types/modes; PKCE mandatory for code clients | A1 (RFC 9700 §4.2.4 cited in Dirty Dance fixes); D18 (RFC 9700 / OAuth 2.1); `broad-harvest-1.md` §2, §7 | AST ★ (checklist derived from the standard) |
| S-02 | RFC 10017 (BCP 212, Aug 2026): browser-based-apps BCP with an explicit two-sided postMessage verification rule | `broad-harvest-1.md` §1 (SEARCH level — full read queued) | AST ★ |
| S-03 | FAPI 2.0 (final, 22 Feb 2025) + PAR / JAR / JARM / RAR / DPoP / mTLS: the extension RFCs that compose the modern baseline; a flow that omits them is not "standard-compliant", it is legacy | `broad-harvest-1.md` §4–§5 | AST (baseline checklist) |
| S-04 | FedCM + WebAuthn/passkeys: the postMessage-replacing transport — a flow that still uses postMessage for identity where FedCM exists carries legacy risk | `broad-harvest-1.md` §6 | graph (migration signal) |
| S-05 | Trusted Types (W3C): the browser-native sink lockdown — a page without Trusted Types enforcement treats every sink as reachable | `broad-harvest-2.md` §2 | AST ★ |
| S-06 | Mutation XSS (mXSS): sanitizer output re-parsed into a different tree — a sink that looks safe after sanitisation is not | `broad-harvest-2.md` §3 (Heiderich et al., CCS 2013; DOMPurify CVEs) | taint ★, runtime |
| S-07 | Browser isolation headers as defence-in-depth: CSP, COOP/COEP/CORP, frame-ancestors, Referrer-Policy — their absence on a dance page is a finding, not a nit | `broad-harvest-2.md` §5; S5-07 | AST ★ |
| S-08 | GNAP (RFC 9635, "OAuth 3"): the grant-negotiation replacement — flows that cannot express their security requirements in OAuth 2.x terms are candidates for GNAP-shaped analysis | `broad-harvest-1.md` §3 | graph |
| S-09 | Token lifecycle as a pattern class: expiry, rotation, reuse detection, revocation of dormant credentials — the supply-chain cases are lifecycle failures, not protocol failures | §6e (S6-01–S6-06); D19 | graph ★ |
| S-10 | "Validation existed; the algorithm was wrong" — the meta-pattern: regex instead of exact match, substring instead of equality, prefix instead of full match, "if present" instead of "always" | C3 Authentik; B9 Khan Academy; S3-02/S3-03/S3-10; O-04 | AST ★ (predicate-form taxonomy) |

---

## §10 — Coverage, counts, and what this catalogue does not prove

### Counts

- **Harvest 1 patterns:** P-01–P-36 (36), mapped to capabilities in §7.
- **Harvest 3 OAuth/flow patterns:** O-01–O-31 (31).
- **Harvest 3 general postMessage/DOM patterns:** G-series is embedded in
  §1–§5 as S1/S2/S3/S4 entries with G-case provenance; the §G case file
  contributes 30 case cards, of which the distinct patterns are folded into
  §1–§5 (not double-counted as a separate ID block).
- **Source patterns:** S1-01–S1-15 (15). **Propagation:** S2-01–S2-10 (10).
  **Guard weaknesses:** S3-01–S3-17 (17). **Sinks:** S4-01–S4-15 (15).
  **Landing-page:** S5-01–S5-12 (12). **Flow:** O-01–O-31 (31) + S6-01–S6-06 (6).
  **Detection:** T-01–T-22 (22). **Standards/lifecycle:** S-01–S-10 (10).
- **Total distinct patterns in this catalogue:** 36 (P) + 15 + 10 + 17 + 15 +
  12 + 31 + 6 + 22 + 10 = **174**.
- **Underlying evidence:** 95 OAuth/postMessage case cards in
  `oauth-cases-3.md` (86 new substantive + 7 cross-references + 1 negative
  example + 1 related-not-a-case), 9 named bypass cases in
  `harvest-oauth-bypasses.md`, 30 cases in `~/workspace/postmessage-harvest-3e.md`,
  22 tooling entries in §H, plus Harvest 1's writeups and Harvest 2's
  whitepapers/standards. Full end-to-end primary reads across Harvest 3:
  20; full secondary/summary reads: 9; read-in-part: ~20; index/snippet-only:
  ~29 (see `oauth-cases-3.md` §F updated counts).

### What this catalogue does not prove

1. **No pattern here is a finding on any real target.** Each pattern is a
   hypothesis class the engine must test for with evidence (static path +
   runtime observation agreeing). A pattern with no evidence on a target is
   UNKNOWN, never safe.
2. **Secondary-only cases stay secondary.** Patterns proved only by
   CyberSIXT summaries, hunt-oauth compilations, or anonymous 2026 posts
   (e.g. B7 LINE, B10 $15k chain, E4 Klue year conflict, A10 Sammouda
   $62.5k vs $66k) are marked in `oauth-cases-3.md` and must not be cited
   as primary-verified.
3. **Disputed items stay disputed.** Firefox Bugzilla 2017775 (closed
   DUPLICATE, disputed reproduction); the G16 `endsWith('.example.com')`
   bypass example (imprecise in the source); the Adobe Connect postMessage
   link (G28, unverified); FrogPost's AST-taint claim (H8, no mechanism in
   the README read); FancyTracker's existence as a distinct tool (H9, no
   primary source found).
4. **The OAuth typed-source layer is still undesigned (T-07).** No harvested
   tool models `id_token`/`code`/`state`/`nonce`/popup-vs-redirect as a
   typed source/sink system. The catalogue states the requirement; the
   engine design is the next build step, not a harvested fact.
5. **Implicit flows are a known taint gap (S2-08).** FP-tracer states it
   explicitly; no harvested system handles them. Record as UNKNOWN.
6. **Full-text gaps remain** (see `oauth-cases-3.md` §F updated list):
   21 HackerOne primary pages, RFC 9700 full text, DEXTERJS/Ichnaea/Jalangi
   tails, Lekies/DOMsday/Melicher-2021/Staicu/FP-tracer/SWIPE full PDFs,
   FrogPost source, FancyTracker/PMHook primaries, CodeQL query sources,
   Mercari refactored query, Semgrep registry postMessage taint rule.
