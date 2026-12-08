# Harvest Round 2C — labs, cheat sheets, standards (FULL reads + verified snippets)

**Harvester:** Round 2C (labs, cheat sheets, standards). **Date:** 2026-12-08.
**Scope as assigned:** PortSwigger Academy postMessage / DOM XSS labs and writeups, OWASP
Cheat Sheets (postMessage, DOM XSS, HTML5 security), OWASP WSTG-CLNT-11, IETF
browser-based-apps / OAuth 2.1 draft-15 / SD-JWT / DPoP drafts, FedCM / Google One Tap
docs, and any new 2025–2026 postMessage guidance found.
**Method:** `browser.search` + `browser.open`, public pages only, no sign-in, no live
testing, no real credentials, defensive only. Patterns are paraphrased; short public
payload shapes are quoted only where they are the lab's own published solution.
**Verification levels:** `FULL` = read end to end via `browser.open`;
`PARTIAL` = a substantial leading portion read end to end, remainder not reached;
`SNIPPET` = search-result text only, full text NOT read — treat as unverified for
full-text claims; `UNVERIFIED` = could not be opened at all in this round (see
§ Unopened / unverified at the end).
**Rate-limit note:** the final `browser.open` batch (4 requests, 2026-12-08 ~07:40 UTC)
failed with upstream 429 after 3 attempts each; per runtime instruction those four
requests were NOT retried. The affected pages are listed as UNVERIFIED below, not
as read. Nothing in this file is invented to fill those gaps.
**Counts:** 6 FULL reads, 2 PARTIAL reads, 9 SNIPPET entries, 5 UNVERIFIED targets.
Proposed new knowledge items: 20 (P2C-01–P2C-20, § Proposed new knowledge items).
Do NOT edit `knowledge/knowledge.json` — parent merges.
**Companion files (do not overwrite):** `writeups-1.md`, `whitepapers-2.md`,
`broad-harvest-1.md`, `broad-harvest-2.md` in the same directory.

---

## Part A — FULL reads

### A1. PortSwigger Lab: DOM XSS using web messages and JSON.parse — FULL
- **Title:** Lab: DOM XSS using web messages and JSON.parse.
  **Author/org:** PortSwigger Web Security Academy. **Year:** undated (Academy lab,
  current catalogue). **URL:** https://portswigger.net/web-security/dom-based/controlling-the-web-message-source/lab-dom-xss-using-web-messages-and-json-parse
- **What it teaches:** A `message` listener that `JSON.parse()`s the incoming string
  and dispatches on a `type` field is still fully attacker-controlled: parsing is not
  validation, and a typed dispatch only constrains the *shape* of the attack, not
  whether the attacker can reach a sink.
- **Vulnerable pattern (paraphrased):** listener parses `e.data` as JSON, switches on
  `d.type`, and on `load-channel` assigns `d.url` straight to an iframe `src`.
- **Listener pattern:** `addEventListener('message', …)` → `JSON.parse(e.data)` →
  `switch (d.type) { case 'load-channel': ACMEplayer.element.src = d.url; }`.
- **Origin check:** none in the handler; sender uses targetOrigin `'*'`.
- **Sink:** iframe `src` attribute assigned a `javascript:` URL (`javascript:print()`),
  executed when the victim loads the page.
- **Fix:** exact-origin check before parsing/dispatch; allowlist the `url` value to
  `http:`/`https:` only (reject `javascript:`/`data:`); never assign message data to
  a URL sink without scheme validation.
- **PATTERN:** JSON.parse + typed dispatch is NOT a security boundary — the `type`
  field routes, the `url` field still reaches the sink.

### A2. OWASP HTML5 Security Cheat Sheet — Web Messaging section — FULL (258/275 lines; tail is Service Worker / Cache API continuation, postMessage sections complete)
- **Title:** HTML5 Security Cheat Sheet. **Author/org:** OWASP Cheat Sheet Series.
  **Year:** current series (Web SQL / AppCache removal notes are 2023–2025-era).
  **URL:** https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html
- **What it teaches:** The canonical OWASP web-messaging ruleset, plus the adjacent
  rules that matter to a postMessage detector: SSE and Web Worker messages follow
  the same data-not-code rule; localStorage/IndexedDB contents are XSS-readable and
  must be treated as untrusted on read; `window.open`/`target=_blank` needs
  `noopener noreferrer`; sandboxed iframes and `X-Frame-Options` bound framing.
- **Vulnerable pattern (paraphrased):** receiver that does not check `event.origin`
  and does not validate `event.data`; sender that posts with targetOrigin `'*'`;
  origin checked with a substring test such as
  `message.origin.indexOf(".owasp.org") != -1`, which `owasp.org.attacker.com` satisfies.
- **Listener pattern:** `addEventListener('message', …)` — receiver must always check
  `origin` and validate `data` format; sender must name the exact expected origin.
- **Origin check:** exact FQDN match required; substring/`indexOf` is explicitly
  called "very insecure".
- **Sink:** `eval()` on message data; `innerHTML` insertion of message data (DOM XSS);
  also `EventSource`/WebSocket/`XMLHttpRequest.open` URLs taken from unvalidated data.
- **Fix:** exact targetOrigin on send; exact origin check + input validation on
  receive; treat messages as data only; `element.textContent = data` instead of
  `element.innerHTML = data`; never assume control of `data` — one XSS in the sender
  lets an attacker send messages of any format.
- **PATTERN:** the substring origin check (`indexOf`/`includes` on a trusted suffix)
  is a named OWASP anti-pattern, distinct from a missing check — it looks like a
  check and passes review, but a lookalike domain satisfies it.

### A3. OWASP WSTG-CLNT-11: Testing Web Messaging — FULL
- **Title:** Testing Web Messaging (WSTG-CLNT-11). **Author/org:** OWASP Web Security
  Testing Guide (WSTG, latest / v4.2 lineage). **Year:** current guide.
  **URL:** https://owasp.github.io/www-project-web-security-testing-guide/latest/4-Web_Application_Security_Testing/11-Client-side/11-Web_Messaging
- **What it teaches:** The tester's procedure for web messaging: (1) examine origin
  security on both ends — receiver allowlist and sender targetOrigin; (2) examine
  input validation even for trusted-origin messages; (3) static code analysis of
  how the site restricts messages and handles data afterwards. Origin is
  scheme + hostname + port, no path/fragment — `https://example.com` differs from
  `http://example.com` and from the same host on another port.
- **Vulnerable pattern (paraphrased):** (a) no origin check at all — handler
  processes `e.data` unconditionally; (b) subdomain-intent check
  `e.origin.indexOf(".owasp.org") != -1`, bypassed by `www.owasp.org.attacker.com`;
  (c) exact origin check present BUT data still fed to `innerHTML`
  (`element.innerHTML = e.data` inside an `e.origin === "trusted.domain.com"` branch).
- **Listener pattern:** `window.addEventListener("message", callback, true)`; tester
  extracts the callback from `addEventListener` and analyses it.
- **Origin check:** must be verified *prior to data manipulation*; `'*'` as sender
  targetOrigin risks leaking confidential data to unknown hosts after a redirect
  or origin change.
- **Sink:** `eval()` and `innerHTML` on `event.data`.
- **Fix:** exact-origin allowlist before use; treat even trusted-origin data as
  externally sourced/untrusted; use `innerText`/`textContent` instead of `innerHTML`.
- **PATTERN:** WSTG's three-way taxonomy — missing check, weak (substring) check,
  and correct check with an unsafe sink — is the grading rubric: a correct origin
  check does NOT clear a finding if the sink is still dangerous.

### A4. Google — Migrate to FedCM (Google Identity Services) — FULL
- **Title:** Migrate to FedCM. **Author/org:** Google for Developers (Google Identity
  Services). **Year:** guide last updated 2026-02-10 UTC per secondary citation;
  FedCM beta for GIS launched Aug 2023; Chrome M121 reconfirmation change.
  **URL:** https://developers.google.com/identity/gsi/web/guides/fedcm-migration
- **What it teaches:** With FedCM the browser, not the IdP iframe, owns the prompt:
  no third-party cookies, IdP contacted only after explicit user consent, browser
  controls prompt size/position, One Tap shows the top-level domain name instead of
  the application name. Migration is 8 steps: enable `use_fedcm_for_button` /
  `data-use_fedcm_for_button`; remove `isDisplayMoment()` / `isDisplayed()` /
  `isNotDisplayed()` / `getNotDisplayedReason()` / `getSkippedReason()` (prompt
  callback no longer returns display-moment notifications; dismissed-moment methods
  unchanged); remove `position` styling / `data-prompt_parent_id` /
  `intermediate_iframes`; add `allow="identity-credentials-get"` to EVERY parent
  iframe in a cross-origin chain; add CSP directives if `connect-src`/`frame-src`/
  `script-src`/`style-src`/`default-src` are in use; remove AMP `amp-onetap-google`.
- **Vulnerable pattern (paraphrased):** N/A as a vulnerability writeup — the
  security-relevant pattern is the *anti-phishing* one: in a cross-origin iframe
  the prompt shows the top-level domain, not the iframe's, and tokens are still
  issued to the iframe's origin, so only same-site cross-origin iframes are a
  supported One Tap embedding; other cross-origin embeddings are unsupported.
- **Listener pattern:** N/A — no `postMessage` listener; the GIS SDK calls FedCM
  (`navigator.credentials.get({identity: …})`) behind the scenes. The observable
  surface for a detector changes: display-moment telemetry disappears, so a tool
  that inferred login state from `PromptMomentNotification` goes blind.
- **Origin check:** browser-mediated: IdP is contacted only after consent; the
  `identity-credentials-get` Permissions Policy gate replaces ad-hoc iframe checks.
- **Sink:** N/A — credential (ID token) returned to the RP callback / `login_uri`
  POST endpoint; verify it server-side as before.
- **Fix / migration rule:** add the `allow` attribute to every frame in the chain
  (missing it on one sub-iframe breaks the flow with `NotAllowedError`); do not
  build UX around prompt position; test with the One Tap cooldown period and the
  10-minute automatic-sign-in quiet period (cannot be reset) in mind.
- **PATTERN:** FedCM removes the postMessage/iframe login surface entirely — a
  detector must NOT expect a `message` listener on a FedCM One Tap flow, and must
  NOT treat "no listener found" as "no login flow"; the login signal moves to
  `navigator.credentials.get({identity})` + `allow="identity-credentials-get"`.

### A5. PortSwigger lab writeup — DOM XSS Using Web Messages (innerHTML sink) — FULL
- **Title:** DOM XSS Using Web Messages and Javascript URL
  (window.postMessage → innerHTML Sink). **Author:** Aditya Bhatt, InfoSec Write-ups
  (Medium). **Year:** 2025 (published 2025-12-27, updated 2025-12-29).
  **URL:** https://infosecwriteups.com/dom-xss-using-web-messages-and-javascript-url-window-postmessage-innerhtml-sink-e5db2a0f1bfe
- **What it teaches:** The simplest PortSwigger web-message lab, walked through
  end to end: find the listener in DevTools, build an exploit-server iframe that
  posts on `onload`, deliver to the victim. Emphasises why the bug survives WAFs —
  the payload exists only in the DOM, never in an HTTP request.
- **Vulnerable pattern (paraphrased):** listener assigns `e.data` directly to an
  element's `innerHTML`, no origin check, no sanitisation.
- **Listener pattern:** `window.addEventListener('message', function(e) {
  document.getElementById('ads').innerHTML = e.data; })`.
- **Origin check:** none — "message events accept data from any origin".
- **Sink:** `innerHTML` with an `<img src=1 onerror=print()>` payload (`<script>`
  does not execute via `innerHTML`, so an event-handler tag is required).
- **Fix:** exact origin check (`if (e.origin !== "https://trusted.com") return;`);
  use `textContent` or safe DOM APIs; sanitise with DOMPurify if HTML must be
  rendered; strict CSP disallowing inline JS.
- **PATTERN:** the canonical minimal gadget — no-check listener + `innerHTML` +
  event-handler payload — is the baseline every detector must catch before any
  subtler variant matters; its real-world impact list (session theft, phishing
  redirects, ATO, stored-XSS chains via message relays) is the impact vocabulary.

### A6. PortSwigger labs roundup — DOM-Based Vulnerabilities Part 2 (5 labs) — FULL
- **Title:** Mastering DOM-Based Vulnerabilities: A Deep Dive into PortSwigger Labs
  (Part 2). **Author:** LVB, ybugs.me. **Year:** 2025 (2025-12-28).
  **URL:** https://ybugs.me/2025/12/28/dom-xss-part-2.html
- **What it teaches:** Five labs in one triage sheet, showing how the same
  source→sink idea mutates: web-message `innerHTML`, web-message `javascript:` URL,
  web-message `JSON.parse` → iframe `src`, DOM open redirect from a URL parameter,
  and cookie poisoning (`location` → `document.cookie` → reflected `innerHTML`).
  Includes a fast-triage table mapping attack vector → immediate signal → critical move.
- **Vulnerable pattern (paraphrased):** Lab 1: `e.data` → `innerHTML`, no origin
  check. Lab 2: message → `location.href`, validated only by
  `url.indexOf('http:') > -1 || url.indexOf('https:') > -1` (contains, not
  starts-with). Lab 3: `JSON.parse(e.data)`, `load-channel` case assigns `d.url`
  to iframe `src` with no scheme check. Lab 4 (non-postMessage): `returnURL =
  /url=https?:\/\/.+)/.exec(location)` → redirect, no domain validation. Lab 5
  (non-postMessage): current URL saved into `lastViewedProduct` cookie, later
  rendered via `innerHTML`/`href` — stored DOM XSS via client-side cookie.
- **Listener pattern:** Labs 1–3 share `addEventListener('message', …)`; Labs 4–5
  use `location` / `document.cookie` as the source instead — a detector that only
  watches `message` misses them.
- **Origin check:** none in Labs 1–3.
- **Sink:** `innerHTML`; `location.href` (`javascript:print()//http:` — the
  trailing `//http:` satisfies the `indexOf` check while the browser executes the
  `javascript:` scheme); iframe `src`; `document.cookie` as a persistence hop.
- **Fix:** exact origin check; scheme allowlist (`http:`/`https:` only, anchored
  `startsWith` / URL-parse check, never `indexOf`); validate redirect targets
  against an allowlist; never store the raw URL in a cookie and re-render it.
- **PATTERN:** `indexOf('http:')` as a URL validator is a distinct, named
  bypass class — "contains, not starts-with" — and the `javascript:…//http:`
  payload is its canonical exploit; cookie-as-persistence-hop turns a reflected
  DOM XSS into a stored one without any server storage.

---

## Part B — PARTIAL reads (leading portion read end to end)

### B1. OWASP DOM based XSS Prevention Cheat Sheet — PARTIAL (lines 0–379 of 843 read; Rules 1–7 start covered, remainder not reached in this round)
- **Title:** DOM based XSS Prevention Cheat Sheet. **Author/org:** OWASP Cheat Sheet
  Series. **Year:** current series. **URL:** https://cheatsheetseries.owasp.org/cheatsheets/DOM_based_XSS_Prevention_Cheat_Sheet.html
- **What it teaches (portion read):** DOM XSS is a client-side injection issue —
  stored/reflected describe how a payload *reaches* a victim, server/client describe
  where untrusted data is handled unsafely; both stored and reflected XSS can occur
  on the client. Rendering contexts (HTML, HTML attribute, URL, CSS) become
  *subcontexts* inside the JavaScript execution context, each reachable via DOM
  methods. Rules 1–7 (as read): Rule 1 — HTML-escape then JS-escape before
  `innerHTML`/`outerHTML`/`document.write(ln)`; Rule 2 — JS-escape only (not HTML-
  attribute escape) for non-code HTML attributes via `setAttribute`, else
  double-encoding breaks display; Rule 3 — never put untrusted data in event-handler
  / JS-code subcontexts: JS encoding does NOT stop execution there
  (`setAttribute("onclick", "\u0061\u006c…")` still executes; `onclick` property
  assignment of a string sets it to null — assign a trusted function instead);
  Rule 4 — CSS subcontext: URL-encode data in `url()`; Rule 5 — URL-escape then
  JS-escape for URL attributes (breaks fully-qualified URLs by encoding the colon,
  by design); Rule 6 — populate the DOM with safe properties, `textContent`;
  Rule 7 — fix by choosing the right sink (`innerText`/`textContent`, never
  `innerHTML` for user input; never use user input in `eval`).
- **Vulnerable pattern (paraphrased):** `d.innerHTML = x` where `x` is a tainted
  variable interpolated into a `<script>` block; `setAttribute` on an event-handler
  attribute implicitly coerces the value to code.
- **Listener pattern:** N/A in the portion read (postMessage is a source in the
  sheet's source list; the rules govern sinks, not listeners).
- **Origin check:** N/A in the portion read.
- **Sink:** `innerHTML`, `outerHTML`, `document.write/writeln`, `setAttribute`
  (event-handler / `href` / `style`), `setTimeout`/`setInterval`/`Function` with
  string arguments, `eval`.
- **Fix:** context-correct encoding per subcontext; prefer safe sinks; never put
  untrusted data in a code subcontext.
- **PATTERN:** encoding is context-relative and JS-encoding is NOT a defence in a
  code subcontext — a detector must flag untrusted data reaching an event-handler
  attribute or string-code sink even when an encoder call sits in between.
- **Gap:** lines 379–843 (rest of Rule 7, any further rules / sink tables /
  references) NOT read — see UNVERIFIED.

### B2. W3C Federated Credential Management API (FedCM) — PARTIAL (lines 0–424 of 3,314 read; §1 Introduction and §2 Browser API start, incl. Login Status API; §§3–10 not reached)
- **Title:** Federated Credential Management API. **Author/org:** W3C Federated
  Identity Working Group. **Year:** First Public Working Draft, 20 August 2024
  (still the current publication per secondary sources, Nov 2026).
  **URL:** https://www.w3.org/TR/fedcm/
- **What it teaches (portion read):** FedCM bridges federated identity designs that
  relied on third-party cookies by placing the user agent as mediator between RP
  and IdP; mediation requires user permission before RP and IdP learn of their
  connection; the spec "leans heavily on changes in the user agent and IDP and
  minimally on the RP". RP calls `navigator.credentials.get({identity: {providers:
  [{configURL, clientId, nonce}]}})` and receives an `IdentityCredential` whose
  token is an opaque string from the IdP; RP makes no delineation between sign-up
  and sign-in. Login Status API: a global persistent map keyed by IdP origin with
  values `unknown` / `logged-in` / `logged-out`, set via `Set-Login` response
  header or `navigator.login.setStatus()`; cleared when cookies/site data are
  cleared. Connected-accounts set is a triple (rp, idp, account), double-keyed by
  RP so a top-level page's state cannot be used/modified by an embedder; an
  account is eligible for auto-reauthentication only if its `approved_clients`
  contains the provider's `clientId` and the (rp, idp, account) triple is present.
- **Vulnerable pattern (paraphrased):** N/A as a vulnerability writeup — the
  threat model in the portion read is tracking / cross-origin state leakage via
  the connected-accounts set if it were not double-keyed.
- **Listener pattern:** N/A — browser API, not `postMessage`; `navigator.credentials.get`
  with an `identity` option is the call to detect.
- **Origin check:** IdP-side checks live in §3 (not read); in the portion read,
  the login-status `Set-Login` handling requires same-site-with-ancestors checks.
- **Sink:** `IdentityCredential.token` returned to the RP; nonce stored by the RP
  and checked against the token value.
- **Fix / design rule:** double-key connected-accounts state by RP; clear login
  status with cookie/site-data clearing; IdP must set login status explicitly.
- **PATTERN:** FedCM's "browser as mediator" pattern — the token never transits a
  page-controlled iframe or `postMessage`; a detector looking only for listeners
  will miss FedCM logins, and must instead watch `navigator.credentials.get`.
- **Gap:** §§3 (IdP HTTP API — the five endpoints, `Sec-Fetch-Dest: webidentity`,
  IdP `Origin` check), 4 (Permissions Policy), 7 (security/privacy), and the
  remainder NOT read — see UNVERIFIED.

---

## Part C — SNIPPET entries (search-result text only; full text NOT read)

### C1. PortSwigger lab writeup — DOM XSS using Web Messages and a JavaScript URL — SNIPPET
- **Title:** Write-Up: DOM XSS using Web Messages and a JavaScript URL — PortSwigger
  Web Security Academy. **Author:** 0xMiawChan, Medium. **Year:** 2026 (23 Sep).
  **URL:** https://medium.com/@0xMiawChan/write-up-dom-xss-using-web-messages-and-a-javascript-url-portswigger-web-security-academy-263994d9b379
- **What it teaches:** Apprentice lab; same Lab-2 shape as A6: message data used in
  a JavaScript-URL context, `javascript:print()//http:` bypasses the `http:`-contains
  validation, delivered via an exploit-server iframe with `postMessage(…, '*')`.
- **Vulnerable pattern:** message → `location.href`-style JS-URL sink with
  contains-check validation. **Listener pattern:** `addEventListener('message')`.
  **Origin check:** none stated. **Sink:** JavaScript URL (`location.href`).
  **Fix:** exact origin check + anchored scheme allowlist.
  **PATTERN:** corroborates A6 Lab 2 from an independent 2026 writeup — the
  `//http:` comment-suffix bypass is still the live teaching payload.
- **Verification:** SNIPPET only.

### C2. 2026 postMessage origin-bypass → DOM XSS, $250 bounty — SNIPPET
- **Title:** How a simple postMessage validation failure earned me a $250 reward for
  an XSS on the DOM. **Author:** foorw1nner, Medium. **Year:** 2026 (8 Sep).
  **URL:** https://medium.com/%40foorw1nner/how-a-simple-postmessage-validation-flaw-led-to-dom-xss-dc56d4b6acfe
- **What it teaches:** A real 2026 bounty: the allowlist check was
  `origin.hostname.includes(host)` — a substring test on the *hostname*, not the
  origin string — so an attacker-controlled `redacted.com.mydomain.com` passed
  because `redacted.com` appears inside it. Chained with a `REDIRECT` message type
  that assigned attacker data to `window.location.href = e.data.value.url`, giving
  DOM XSS.
- **Vulnerable pattern:** `parentHostNames.some(host => origin.hostname.includes(host))`.
  **Listener pattern:** `message` listener dispatching on `e.data` type (`REDIRECT`).
  **Origin check:** substring/`includes` on hostname — bypassable by suffix/prefix
  embedding. **Sink:** `window.location.href` (navigation sink, `javascript:`).
  **Fix:** exact origin equality (`event.origin === 'https://…'`) or exact hostname
  equality plus scheme check; never `includes`/`indexOf`/`startsWith` on origins.
  **PATTERN:** `hostname.includes(trusted)` is the 2026 live-bounty form of the
  OWASP substring anti-pattern (A2/A3) — and the dispatch-on-`type` + navigation
  sink chain shows why type-dispatch alone is not a boundary.
- **Verification:** SNIPPET only.

### C3. CVE-2026-54007 — Open WebUI postMessage confirmation bypass — SNIPPET
- **Title:** CVE-2026-54007 (Open WebUI). **Author/org:** Wiz vulnerability database,
  citing GitHub / Open WebUI advisory; found by Aikido Security researchers et al.
  **Year:** 2026 (published 11 Jun 2026, fixed 0.9.6). **URL:** https://www.wiz.io/vulnerability-database/cve/cve-2026-54007
- **What it teaches:** The chat `window` message listener
  (`src/lib/components/chat/Chat.svelte`, ~lines 584–616) enforced same-origin
  restrictions on some message types but NOT on `input:prompt` (set prompt text)
  and `action:submit` (submit it) — chaining the two bypassed the confirmation
  gate entirely, letting a cross-origin page silently inject and submit a prompt
  in an authenticated victim session. CVSS v3.1 6.5, v4.0 7.1.
- **Vulnerable pattern:** per-type origin enforcement with gaps — two action types
  missing the check the others had. **Listener pattern:** `window` message listener
  dispatching on message type. **Origin check:** present for some types, absent for
  `input:prompt` / `action:submit`. **Sink:** `submitPrompt()` — an action sink, not
  a DOM sink; no script execution needed. **Fix:** upgrade to 0.9.6; enforce origin
  validation on EVERY message type before dispatch, not per-type.
  **PATTERN:** partial origin enforcement is a distinct failure mode — the check
  must be at the top of the handler, before type dispatch, or one unguarded type
  becomes the bypass; action sinks (submit, navigate, state-change) count even
  without XSS.
- **Verification:** SNIPPET only.

### C4. CVE-2026-41886 — locize SDK improper origin validation — SNIPPET
- **Title:** CVE-2026-41886: Improper Origin Validation in Cross-Window Messaging
  (locize client SDK). **Author/org:** CodeAnt vulnerability database, citing
  locize GHSA-w937-fg2h-xhq2 / release v4.0.21. **Year:** 2026.
  **URL:** https://codeant.ai/vulnerability-database/cve-2026-41886
- **What it teaches:** The SDK's `postMessage` handler dispatched powerful internal
  actions based on an attacker-controlled flag *inside* `event.data`
  (`sender === …`) instead of the browser-verified `event.origin`; any page that
  could embed or be embedded by a locize-enabled site could invoke internal
  handlers, leading to content manipulation / script injection. CWE-346.
- **Vulnerable pattern:** trusting `event.data.sender` as proof of origin.
  **Listener pattern:** `window.addEventListener("message", …)` dispatching on
  in-data sender flag. **Origin check:** none (in-data flag substituted for it).
  **Sink:** internal editor/integration action handlers. **Fix:** validate
  `event.origin` against a strict allowlist before dispatch; never trust a
  sender claim carried in `event.data`.
  **PATTERN:** in-data sender attestation (`data.sender` / `data.origin` /
  `data.source`) is a named anti-pattern — only `event.origin` (browser-set) is
  trustworthy; anything in `data` is attacker-controlled.
- **Verification:** SNIPPET only.

### C5. ChatGPT shared-conversation hijack via MathLive postMessage listener — SNIPPET
- **Title:** One Click Into Someone Else's ChatGPT: Cross-Frame Messaging Flaws.
  **Author/org:** Cloud Security Alliance Labs research note, reporting Parameter's
  disclosure. **Year:** 2026 (disclosed 28 Oct 2026; fixed 26 Oct 2026 across two
  frontend versions; severity raised P2 → P1). **URL:** https://labs.cloudsecurityalliance.org/research/csa-research-note-chatgpt-share-link-session-hijack-20261031/
- **What it teaches:** A publicly shared ChatGPT conversation could run
  attacker-supplied JS in the signed-in session of anyone who opened it. The HTML
  Preview sandbox held (isolated, separate-origin frame as designed); the escape
  came through a third-party math-input library (MathLive) loaded into the main
  `chatgpt.com` page, whose cross-frame message listener accepted instructions from
  any sender and wrote attacker HTML into the trusted page. Script on the
  `chatgpt.com` origin then read the session access token from a bootstrap element
  and called authenticated APIs — listing conversations, reading a private chat
  never shared, exfiltrating to an external server.
- **Vulnerable pattern:** third-party library's `message` listener, no origin
  check, data → HTML sink in the host page. **Listener pattern:** library
  cross-frame listener (not the application's own code). **Origin check:** none.
  **Sink:** unsanitised HTML sink in the trusted page; then bearer token in the
  DOM as a second-stage sink. **Fix:** audit every message listener including
  third-party libraries; audit every component rendering model/user content;
  treat shareable conversations as untrusted input; do not leave bearer tokens
  in DOM bootstrap elements.
  **PATTERN:** the listener you did not write is the one that gets you — supply-chain
  postMessage: a third-party script's listener inherits the host origin's trust,
  so listener inventory must cover vendored/third-party code, not just first-party
  handlers; and a token in the DOM turns any XSS into authenticated account access.
- **Verification:** SNIPPET only.

### C6. IETF OAuth 2.1 — draft-15 (Mar 2026) / draft-17 (Oct 2026), now RFC — SNIPPET
- **Title:** OAuth 2.1. **Author/org:** Aaron Parecki, Dick Hardt, Torsten Lodderstedt
  (IETF OAuth WG); IETF 125 slides (Mar 2026, Shenzhen) and IETF 127 slides
  (Nov 2026, San Francisco). **Year:** 2026. **URL (datatracker):** https://datatracker.ietf.org/doc/draft-ietf-oauth-v2-1/
- **What it teaches:** OAuth 2.1 captures current best practice in a single name,
  defining no new behaviour: RFC 6749 + RFC 6750 + RFC 7636 (PKCE) + RFC 8252
  (Native Apps) + RFC 9207 (`iss` response parameter) + RFC 9700 (Security BCP) +
  RFC 10017 (Browser-Based Applications). Draft-15 (2 Mar 2026, submitted to IESG):
  PKCE mandatory for every client, S256 only (dropping `plain` removes a downgrade
  vector), implicit grant removed, resource-owner-password-credentials grant
  removed, AS MUST reject any `redirect_uri` that does not exactly match a
  registered URI, `redirect_uri` removed from the token request (§4.1.3 lists only
  code / code_verifier / client_id), `iss` response as mix-up mitigation, TLS 1.2+.
  Draft-17 (Oct 2026) incorporates the normative requirements from RFC 10017 and
  adds "Obsoletes: 6749, 6750". IETF 127 notes OAuth 2.1 was published as RFC 10017
  in the slide's "Current State" line — that line conflates the browser-apps BCP;
  the draft-17 header itself is the authority for obsoletion.
- **Vulnerable pattern:** N/A — normative consolidation; the threat it closes is
  implicit-flow token-in-URL / fragment leakage and PKCE downgrade.
  **Listener pattern:** N/A. **Origin check:** N/A (exact `redirect_uri` match is
  the redirect-side analogue of an exact-origin check). **Sink:** authorisation
  code / token endpoints; fragment-carried tokens removed with the implicit flow.
  **Fix / rule:** authorisation code + PKCE (S256) for every client; exact
  redirect-URI match; BFF for browser apps (see C7).
  **PATTERN:** exact-match beats contains-match at the protocol layer too —
  `redirect_uri` exact matching and `event.origin` exact matching are the same
  principle applied at different layers; a detector should flag both families.
- **Verification:** SNIPPET only (slides + secondary summaries); full draft text
  NOT read — see UNVERIFIED.

### C7. IETF RFC 10017 — OAuth 2.0 for Browser-Based Applications (BCP 212) — SNIPPET
- **Title:** OAuth 2.0 for Browser-Based Applications. **Author:** Aaron Parecki,
  Philippe De Ryck, David Waite (IETF OAuth WG). **Year:** 2026 (published Aug
  2026 as RFC 10017, BCP 212; draft-27 was the final draft, 2026-07-06).
  **URL:** https://www.rfc-editor.org/info/rfc10017/
- **What it teaches:** The threats, attack consequences, security considerations
  and best practices for OAuth in browser-executed applications. Architecture
  ranking, per secondary summaries: BFF (Backend-for-Frontend) > token-mediating
  backend > pure SPA OAuth client. BFF MUST act as a confidential client; the
  browser never sees an access/refresh token or client credential — only an
  HttpOnly session cookie. Token-storage hierarchy: no browser-side storage (BFF)
  best; HttpOnly + Secure cookies (opaque session IDs only); in-memory (regenerated
  on refresh); service workers with restrictions; `localStorage` / `sessionStorage`
  / `IndexedDB` — avoid, XSS-readable. Four patterns: Single Domain, BFF Proxy,
  Token Mediating Backend (newly added), Token Acquisition in Browser. CORS:
  authorisation endpoint should NOT allow CORS; token / metadata / PAR endpoints
  should support CORS for browser apps. CSRF defence on the redirect URI is a MUST.
- **Vulnerable pattern:** pure-SPA token acquisition in the browser with tokens in
  `localStorage` — any XSS (including a postMessage DOM XSS) reads the tokens.
  **Listener pattern:** N/A (architecture standard). **Origin check:** N/A.
  **Sink:** browser storage (`localStorage`/`sessionStorage`/`IndexedDB`) as a
  token sink; the browser itself as the token holder. **Fix:** BFF pattern;
  HttpOnly + Secure cookies; never store tokens in web storage.
  **PATTERN:** token storage is a sink decision — a postMessage XSS is only as
  bad as what the XSS can read, so "tokens in localStorage" multiplies every DOM
  XSS finding, and a detector should report storage + listener findings together.
- **Verification:** SNIPPET only (datatracker bibtex + secondary summaries);
  full RFC text NOT read — see UNVERIFIED.

### C8. SD-JWT (RFC 9901) and DPoP (RFC 9449), plus 2026 drafts — SNIPPET
- **Title (a):** Selective Disclosure for JSON Web Tokens (SD-JWT) — RFC 9901.
  **Title (b):** OAuth 2.0 Demonstrating Proof of Possession (DPoP) — RFC 9449.
  **Title (c):** OAuth 2.0 JWT Authorization Grant with DPoP Binding —
  draft-parecki-oauth-jwt-dpop-grant-02 (30 Oct 2026, expires 3 May 2027).
  **Title (d):** Selective Disclosure for JWT Access Tokens Without Changing the
  Token — draft-forten-oauth-sd-jwt-access-token-00 (Oct 2026, expires 6 Apr 2027).
  **Author/org:** IETF OAuth WG (Fett et al. for SD-JWT; Parecki for (c); Lee for (d)).
  **Year:** 2025–2026. **URLs:** https://www.ietf.org/archive/id/draft-parecki-oauth-jwt-dpop-grant-02.txt ;
  https://rsync.nic.funet.fi/pub/mirrors/ftp.ietf.org/internet-drafts/draft-forten-oauth-sd-jwt-access-token-00.html
- **What it teaches:** SD-JWT (RFC 9901): issuer replaces sensitive claims with an
  `_sd` array of salted SHA-256 digests; holder discloses only chosen
  `[salt, name, value]` tuples per verifier, with a Key Binding JWT (KB-JWT) signed
  over the verifier's `nonce` and `aud` to prevent replay. DPoP (RFC 9449) binds
  an access token to a cryptographic key so only the key holder can use it.
  Draft (c) extends proof-of-possession to the grant itself: new grant type
  `urn:ietf:params:oauth:grant-type:jwt-dpop`, assertion must carry a `cnf` claim
  with `jkt` identifying the bound key, and the client must present a DPoP proof
  for that key. Draft (d) adds selective disclosure to JWT access tokens (RFC 9068)
  without changing the `Authorization` header or token validation: the token carries
  only digests, disclosures + optional KB-JWT travel in two new HTTP fields (like
  the DPoP proof header); a non-implementing recipient ignores the fields and
  processes the token as an ordinary JWT.
- **Vulnerable pattern:** N/A — these are token-binding / minimisation standards;
  the threat they close is bearer-token replay / over-disclosure (a token stolen
  via a postMessage XSS is unusable without the bound key; a token presented to
  one resource server reveals nothing to another).
  **Listener pattern:** N/A. **Origin check:** KB-JWT `aud` + `nonce` binding is
  the analogue — a token bound to one audience/nonce cannot be replayed elsewhere.
  **Sink:** `Authorization` header / HTTP fields carrying disclosures and KB-JWT
  (visible to intermediaries — the profile protects the token, not the request).
  **Fix / rule:** bind tokens to keys (DPoP / KB-JWT); disclose minimally per
  request; verify `aud`/`nonce` on every presentation.
  **PATTERN:** key-binding turns a stolen token into a useless string — for the
  platform, "token is bearer" vs "token is DPoP/SD-JWT-bound" is a severity
  modifier on every token-leak finding, including postMessage token broadcasts.
- **Verification:** SNIPPET only (draft abstracts + secondary summaries); full
  RFC 9901 / RFC 9449 texts NOT read — see UNVERIFIED.

### C9. FedCM guides — NHI Mgmt Group guide and MojoAuth explainer — SNIPPET
- **Title:** FedCM Guide: Federated Credential Management API (NHI Mgmt Group,
  ed. Lalit Choda, updated 8 Nov 2026); FedCM: What Replaces the Third-Party
  Cookie in Social Login (MojoAuth). **Year:** 2026.
  **URLs:** https://nhimg.org/fedcm-federated-credential-management-guide ;
  https://mojoauth.com/blog/fedcm-third-party-cookies-social-login
- **What it teaches:** The RP calls `navigator.credentials.get()` with an `identity`
  option; the browser fetches the IdP's config/accounts, shows its own account
  chooser, returns a token. IdP must publish five endpoints (`.well-known/web-identity`,
  config, accounts, client metadata, identity assertion, plus disconnect if
  supported). Privacy design: config/well-known fetches carry no cookies; accounts
  request carries IdP cookies but no client ID or referrer; token request needs user
  interaction + CORS. IdP security checks (the part a detector cares about): every
  credentialed endpoint must require `Sec-Fetch-Dest: webidentity`, check `Origin`
  against the RP registered for the `client_id`, and return explicit credentialed
  CORS headers. OIDC stays underneath — FedCM replaces the transport, not the
  token; the IdP can still issue an OIDC ID token bound to client ID and nonce.
  Still a First Public Working Draft (20 Aug 2024); MDN marks the API experimental.
- **Vulnerable pattern:** IdP that does not check `Origin` against the registered
  RP for the `client_id` — "a malicious RP [could] receive an ID token
  corresponding to another RP" (W3C FedCM §3.5, quoted in MojoAuth).
  **Listener pattern:** N/A — browser API. **Origin check:** IdP-side `Origin`
  check against the `client_id` registration (server-side, not `event.origin`).
  **Sink:** identity assertion endpoint returning the token. **Fix:** enforce
  `Sec-Fetch-Dest: webidentity` + `Origin` allowlist + credentialed CORS on every
  IdP endpoint; keep redirect flows as fallback (limited browser support — Chrome/
  Edge ship it; Safari/Firefox do not, per secondary sources).
  **PATTERN:** FedCM moves the origin check server-side — the IdP's `Origin`
  check on `client_id` is the FedCM analogue of the receiver's `event.origin`
  check, and a FedCM IdP without it is the same class of bug in a new transport.
- **Verification:** SNIPPET only.

---

## Unopened / unverified (do NOT treat as read)

- PortSwigger official labs 1–2 (DOM XSS using web messages; DOM XSS using web
  messages and a JavaScript URL) — official lab pages not opened in this round;
  their content is covered only via the FULL writeups A5/A6 and SNIPPET C1.
  The PortSwigger "Controlling the web message source" topic page was likewise
  not opened.
- OWASP DOM based XSS Prevention Cheat Sheet, lines 379–843 (rest of Rule 7
  onward) — not read; the 429 batch prevented the continuation read.
- W3C FedCM specification §§3–10 (IdP HTTP API, Permissions Policy, security /
  privacy considerations) — not read; only §§1–2 start were reached.
- RFC 10017 full text (https://www.rfc-editor.org/info/rfc10017/) — open failed
  in the 429 batch; not retried. Content above is datatracker bibtex + secondary
  summaries only.
- OAuth 2.1 draft-15 full text (https://datatracker.ietf.org/doc/draft-ietf-oauth-v2-1/)
  — open failed in the 429 batch; not retried. Content above is IETF 125/127
  slides + secondary summaries only.
- DPoP grant draft-02 full text
  (https://www.ietf.org/archive/id/draft-parecki-oauth-jwt-dpop-grant-02.txt) —
  open failed in the 429 batch; not retried. Content above is its abstract +
  secondary summary only.
- RFC 9901 (SD-JWT) and RFC 9449 (DPoP) full texts — not opened in this round.
- Google Sign in with Google (GIS) skill / Sign-in-with-Google web skill
  (https://github.com/google/skills/blob/main/skills/identity/sign-in-with-google-web/SKILL.md)
  — search snippet only; it restates the BFF-first hierarchy (BFF > token-mediating
  backend > in-memory > WebCrypto-encrypted IndexedDB) and the GIS callback
  (`google.accounts.id.initialize({client_id, login_uri, callback:
  handleCredentialResponse})` forwarding the ID token to the backend), but was not
  opened end to end.
- OWASP HTML5 Cheat Sheet tail (lines 258–275) — not read; postMessage sections
  complete, tail is Service Worker / Cache API continuation.

---

## PROPOSED new knowledge items (parent merges — do NOT edit knowledge/knowledge.json)

- **P2C-01 — json-parse-typed-dispatch-not-a-boundary:** `JSON.parse(e.data)` + `switch(d.type)` does not validate anything; the dispatched field (`url`) still reaches the sink unchecked. Detect typed dispatch, then trace every field, not just `type`.
- **P2C-02 — substring-origin-check-indexOf-includes:** `origin.indexOf(trusted)`, `origin.includes(trusted)`, `hostname.includes(trusted)` are bypassable by lookalike domains (`trusted.attacker.com`, `trusted.mydomain.com`); require exact origin/hostname equality. Live 2026 bounty form: `hostname.includes(host)`.
- **P2C-03 — contains-not-startswith-url-validation:** `url.indexOf('http:') > -1` as a scheme check is bypassed by `javascript:…//http:`; require anchored `startsWith` or URL-parse + scheme allowlist.
- **P2C-04 — correct-origin-check-unsafe-sink-still-vulnerable:** an exact `event.origin` check does not clear a finding when `event.data` still flows to `innerHTML`/`eval` (WSTG-CLNT-11's third example); grade origin and sink independently.
- **P2C-05 — partial-origin-enforcement-per-type-gap:** origin checks applied per message type, with one type unguarded (`input:prompt` / `action:submit` in CVE-2026-54007), are bypassed by chaining the unguarded types; the check must sit above type dispatch.
- **P2C-06 — in-data-sender-attestation:** trusting `event.data.sender` / `data.origin` / `data.source` as proof of origin (locize, CVE-2026-41886) is not an origin check; only browser-set `event.origin` is trustworthy.
- **P2C-07 — action-sink-without-xss:** a postMessage handler can be exploitable with no script execution — navigation (`location.href`), prompt submission (`submitPrompt()`), and state-change actions are sinks in their own right.
- **P2C-08 — third-party-library-listener-supply-chain:** a vendored/third-party script's `message` listener inherits the host origin's trust (ChatGPT/MathLive, Oct 2026); listener inventory must cover third-party code, not just first-party handlers.
- **P2C-09 — token-in-dom-amplifier:** a bearer/session token present in a DOM bootstrap element turns any DOM XSS into authenticated account access; report token-in-DOM alongside listener findings.
- **P2C-10 — cookie-as-persistence-hop:** storing a raw URL in `document.cookie` and re-rendering it later turns reflected DOM XSS into stored DOM XSS with no server storage; trace `location` → cookie → sink.
- **P2C-11 — js-encoding-not-a-defence-in-code-subcontext:** JS-encoding untrusted data does not stop execution in event-handler / JS-code subcontexts (`setAttribute('onclick', '\u0061…')` still executes); flag code-subcontext sinks even when an encoder is present.
- **P2C-12 — context-correct-encoding-per-subcontext:** HTML, HTML-attribute, URL, and CSS subcontexts inside the JS execution context each need different encoding (OWASP DOM XSS Rules 1–5); a detector should name the subcontext, not just the sink.
- **P2C-13 — fedcm-no-listener-login-signal:** FedCM / Google One Tap with FedCM has no `postMessage` listener; the login signal is `navigator.credentials.get({identity})` + `allow="identity-credentials-get"` on every parent iframe. Absence of a listener must not be reported as absence of a login flow.
- **P2C-14 — fedcm-idp-origin-check-analogue:** a FedCM IdP must check `Origin` against the RP registered for the `client_id` (plus `Sec-Fetch-Dest: webidentity` and credentialed CORS) on every credentialed endpoint; without it a malicious RP can receive another RP's token.
- **P2C-15 — token-storage-is-a-sink-decision:** tokens in `localStorage`/`sessionStorage`/`IndexedDB` are XSS-readable (RFC 10017 hierarchy: BFF > token-mediating backend > in-memory > web storage); report storage + listener findings together as a combined severity.
- **P2C-16 — dpop-sdjwt-binding-severity-modifier:** DPoP-bound (RFC 9449) and SD-JWT+KB (RFC 9901) tokens are unusable without the bound key / correct `aud`+`nonce`; "bearer" vs "bound" is a severity modifier on every token-leak finding, including postMessage broadcasts.
- **P2C-17 — redirect-uri-exact-match-analogue:** OAuth 2.1's exact `redirect_uri` match and `event.origin` exact match are the same principle at different layers; flag contains/substring matching in both families.
- **P2C-18 — sender-targetOrigin-star-leak:** posting secrets with targetOrigin `'*'` leaks them to any window the target navigates to; sender-side `'*'` is a finding even when the receiver's origin check is exact (reply direction is independent).
- **P2C-19 — trusted-origin-data-still-untrusted:** even messages from a trusted origin must be validated as externally sourced data (OWASP HTML5 + WSTG-CLNT-11) — one XSS in the sender lets an attacker send messages of any format.
- **P2C-20 — display-moment-telemetry-blindness:** under FedCM the GIS prompt callback no longer returns display-moment notifications (`isDisplayMoment`/`isDisplayed`/`getNotDisplayedReason`/`getSkippedReason` removed); tools inferring login state from that telemetry go blind and must use the FedCM call itself.

---

*End of Round 2C harvest. 6 FULL, 2 PARTIAL, 9 SNIPPET, 5 UNVERIFIED targets
(7 items in the unverified list, counting the GIS skill and the two cheat-sheet/spec
tails). 20 proposed knowledge items P2C-01–P2C-20. No live testing, no credentials.*
