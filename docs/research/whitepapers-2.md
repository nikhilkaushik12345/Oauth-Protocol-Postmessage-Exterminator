# HARVEST 2 of 3 — postMessage / OAuth whitepapers, academic papers, standards and tooling docs

Harvester: subagent session `1c9ff1b8` (HARVEST 2 of 3). Scope: whitepapers, academic
papers, standards and tooling documentation for postMessage / OAuth security.
Sibling harvesters cover bug-bounty writeups and OAuth-specific cases; this file does
NOT duplicate their scope. Defensive research only — no exploit payloads reproduced
beyond short already-public patterns, no real credentials, no live OAuth logins.

**Verification levels used in this file (honest, per entry):**
- `FULL` — the source was opened and read end to end in this session (page/line counts given).
- `SEARCH` — the source was found via search and verified through search results,
  abstracts, snippets and/or citations, but the full text was NOT opened end to end
  in this session. Claims are limited to what those results establish.
- `LOCAL-RUN` — the tool's behaviour was additionally verified by actually running it
  in this environment during the platform's v3–v5 cross-checks (see `docs/cross-check.md`).
- `UNVERIFIED` — listed under "Remains unread"; not claimed as read.

**Date of harvest:** 2026-12-07 / 2026-12-08 IST. **Total entries below:** 32.
**Fully read end to end:** 3 (RFC 9700, WHATWG web messaging, OAuth web_message draft).
**Search-verified:** 29. **Patterns harvested into `knowledge/knowledge.json`:** K-100–K-120 (21 items).

---

## A. Standards and specifications

### A1. RFC 9700 — OAuth 2.0 Security Best Current Practice
- **Title:** Best Current Practice for OAuth 2.0 Security
- **Authors:** Torsten Lodderstedt, John Bradley, Andrey Labunets, Daniel Fett
  (eds., with contributors); IETF OAuth Working Group
- **Year:** 2025 (RFC, January 2025; obsoletes RFC 6819 / RFC 8252 security guidance in part)
- **URL:** https://www.rfc-editor.org/rfc/rfc9700.html
- **Verification:** `FULL` — opened and read end to end, 3,147 lines, 2026-12-07.
  §4.17 (in-browser communication) read at lines 2729–2885.
- **What it proves / defines:** The normative security baseline for OAuth 2.0. §2.1
  mandates exact string matching of redirect URIs; §4.1 covers authorization-code
  leakage via open redirectors and insufficient redirect-URI validation; §4.2 covers
  Referer leakage of codes/tokens; §4.3 browser-history leakage; §4.7 CSRF; §4.10.1
  sender-constrained tokens; §4.11 open redirection; §4.17 is the dedicated
  in-browser-communication section (§4.17.1.1 insufficient limitation of receiver
  origins, §4.17.1.2 insufficient URI validation, §4.17.1.3 injection after
  insufficient validation of sender origin; §4.17.2 recommendations).
- **Taint / source / sink / propagation model:** No formal taint model — it is a
  normative threat model. Sources: authorization server (AS) issuing code/token;
  attacker-controlled windows/origins. Sinks: `window.opener.postMessage(...)`,
  `window.parent.postMessage(...)`. Propagation: the credential travels AS →
  postMessage payload (`{code, state}`) → opener/parent window → client handler.
  Leakage occurs when the receiver origin is `*` or attacker-supplied, or when the
  client accepts a message without checking `event.origin`.
- **Guard / sanitiser definitions:** (1) Sender side: `targetOrigin` MUST be the
  exact pre-registered client origin — `window.opener.postMessage({code, state},
  "https://client.example")`; wildcard `*` MUST NOT be used. (2) Receiver side:
  client MUST use exact string matching (`e.origin === "https://honest.as.example"`)
  against the AS origin before processing `e.data.code` / `e.data.state`.
  (3) Receiver-origin comparison on the AS MUST use exact string matching per §4.1.3.
  (4) All §2.1 authorization-response protections apply equally to postMessage
  flows — the transport change does not relax any rule. PKCE does NOT stop
  injection/leakage in these flows (attacker supplies own verifier).
- **Pattern taught (pattern recognition):**
  - `postMessage(payload-containing-code-or-token, "*")` on the AS side = WILDCARD
    sender leak, regardless of any receiver check.
  - `postMessage(payload, attacker-controlled-variable)` = RECEIVER-ORIGIN-FROM-ATTACKER.
  - `addEventListener("message", …)` with no `event.origin === <exact AS origin>`
    before touching `event.data.code/state/token` = INJECTION-READY receiver.
  - Any `indexOf` / prefix / suffix / regex test on the origin is NOT the exact
    matching RFC 9700 mandates — classify PARTIAL/REGEX, never EXACT.
  - **Knowledge:** K-100, K-101, K-102.

### A2. WHATWG HTML Standard — Web messaging (§9.3 cross-document messaging, §9.4 channel messaging)
- **Title:** HTML Standard — Web messaging (postMessage API, MessageChannel, MessagePort)
- **Authors:** WHATWG (Ian Hickson et al., living standard)
- **Year:** Living standard (current text read 2026-12-07)
- **URL:** https://html.spec.whatwg.org/multipage/web-messaging.html
- **Verification:** `FULL` — opened and read end to end, 1,446 lines, 2026-12-07.
- **What it proves / defines:** The authoritative definition of `window.postMessage(message, targetOrigin, [transfer])`,
  `MessageEvent` (`origin`, `source`, `data`, `ports`), `MessageChannel`/`MessagePort`,
  structured-clone serialisation of the message, and the browser's delivery rules.
  Key facts: `targetOrigin` may be `*` (deliver to any origin) or `/` (deliver only
  to same-origin-as-caller — the default when omitted); the event's `origin` is set
  by the browser from the sender's origin and cannot be forged by page script;
  `event.source` is the sending `WindowProxy`/`MessagePort`; ports are transferable
  and entangle two endpoints. The spec notes postMessage as a tracking vector and
  mentions rate-limiting considerations.
- **Taint / source / sink / propagation model:** Definitional, not a taint model.
  Source: any window that calls `postMessage`. Sink: any `message` event listener
  in any window that can be reached (opener, parent, iframe, popup, port peer).
  Propagation: structured clone — the payload is copied, not shared; functions and
  some objects cannot cross; `MessagePort` transfer moves a live channel.
- **Guard / sanitiser definitions:** The spec itself defines NO validation — it
  defines the mechanism and leaves origin checks to authors. The only
  spec-level guard is `targetOrigin`: an exact origin string restricts delivery;
  `*` removes restriction; `/` restricts to same origin. `event.origin` is the
  only trustworthy sender identity available to a receiver.
- **Pattern taught:**
  - `postMessage(data)` with no second argument defaults to `/` (same-origin only)
    — NOT a wildcard; distinguish from explicit `"*"`.
  - `event.origin` is browser-set and trustworthy; `event.data.origin` (or any
    field inside the payload) is attacker-controlled data — never a guard.
  - `MessageChannel`/`MessagePort` transfers create a second, port-based
    communication path that a listener-only inventory misses — track `port.postMessage`
    and `port.onmessage` as sender/listener pairs too.
  - **Knowledge:** K-103.

### A3. OAuth 2.0 Web Message Response Mode (draft-sakimura-oauth-wmrm-00)
- **Title:** OAuth 2.0 Web Message Response Mode
- **Authors:** Nat Sakimura (et al.)
- **Year:** Internet-Draft (draft-sakimura-oauth-wmrm-00)
- **URL:** https://www.ietf.org/archive/id/draft-sakimura-oauth-wmrm-00.xml
- **Verification:** `FULL` — opened and read end to end, 396 lines, 2026-12-07.
- **What it proves / defines:** A response mode (`response_mode=web_message`) in
  which the AS returns the authorization response by `postMessage` instead of an
  HTTP redirect. Two modes: **simple mode** (response posted to `window.opener` /
  the window that opened the AS) and **relay mode** (response posted to a
  `web_message_uri` — a page the client hosts — which relays it to the main window).
  Parameters: `web_message_uri` (where the relay page lives), `web_message_target`
  (which window receives it). Defines Main Window, Authenticated Window and
  Unauthenticated Window roles, and the `window.parent` vs `window.opener`
  distinction for delivery.
- **Taint / source / sink / propagation model:** Source: AS authorization endpoint.
  Sink: the client's `message` listener (simple mode: opener; relay mode: the relay
  page, then the main window). Propagation: code/token/state travel inside a
  `postMessage` payload across window boundaries; in relay mode there is an extra
  hop (AS → relay page → main window), and each hop is a separate trust boundary.
- **Guard / sanitiser definitions:** The draft requires the client to validate the
  sender origin of the received message and the AS to post only to the registered
  `web_message_uri`/target. The relay page must itself validate origin before
  forwarding — an unguarded relay is a confused deputy that re-broadcasts the
  credential to any parent.
- **Pattern taught:**
  - `response_mode=web_message` anywhere in code/config = the flow is postMessage-based;
    look for the receiver, not a redirect handler.
  - Relay mode doubles the attack surface: check BOTH the AS→relay hop and the
    relay→main-window hop; a guarded second hop does not fix an unguarded first hop.
  - `web_message_uri` / `web_message_target` values that are dynamic or
    attacker-influenced = receiver-origin-from-attacker (RFC 9700 §4.17.1.2).
  - **Knowledge:** K-104.

### A4. OpenID Connect Core 1.0 (incorporating errata set 2)
- **Title:** OpenID Connect Core 1.0
- **Authors:** Nat Sakimura, John Bradley, Mike Jones, Breno de Medeiros, Chuck Mortimore
- **Year:** 2014, errata set 2 (2023)
- **URL:** https://openid.net/specs/openid-connect-core-1_0.html
- **Verification:** `SEARCH` — cited as [OpenID.Core] in RFC 9700's bibliography
  (read in full, lines 2993–2996); OIDC text itself not re-opened end to end here.
- **What it proves / defines:** The identity layer on OAuth 2.0: `id_token` (JWT),
  `response_type` values including `code id_token` / `id_token token`, the
  `postmessage` usage in implicit/hybrid flows where the response lands in the
  fragment and is read by script, `check_session_iframe` / `session_state` via
  postMessage (`RP → OP iframe` messages), and `nonce`/`state` binding.
- **Taint / source / sink / propagation model:** Source: OP (IdP) issuing
  `id_token`/`code`. Sinks: fragment parsing (`location.hash`), postMessage
  listeners on the RP, and the session-management iframe channel. Propagation:
  token in URL fragment → script reads fragment → token used / posted onward.
- **Guard / sanitiser definitions:** `nonce` must be bound to the session and
  validated; `id_token` audience (`aud`) must equal the client id; `iss` must
  match the OP; `state` must be validated. Session iframe messages must be
  origin-checked on both sides.
- **Pattern taught:** `response_type` containing `id_token` or `token` (implicit /
  hybrid) puts credentials in the fragment, where any script on the page — and any
  postMessage gadget that echoes `location.href` — can read them. `check_session_iframe`
  postMessage handlers are listeners too: inventory them.
- **Knowledge:** K-104 (shared with A3), K-119 (formal-model context).

### A5. OWASP guidance — HTML5 Security Cheat Sheet, JavaScript/TypeScript Cheat Sheet, WSTG-CLNT-11 Web Messaging
- **Title:** OWASP Cheat Sheet Series — HTML5 Security; JavaScript and TypeScript
  Cheat Sheet; OWASP Testing Guide WSTG-CLNT-11 (Testing Web Messaging)
- **Authors:** OWASP Foundation / Cheat Sheet Series contributors
- **Year:** Living documents (current versions verified 2026-12-07 via search)
- **URLs:** https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html
  ; https://cheatsheetseries.owasp.org/cheatsheets/JavaScript_and_TypeScript_Cheat_Sheet.html
  ; https://owasp.org/www-project-web-security-testing-guide/latest/4-Web_Application_Security_Testing/11-Client-Side_Testing/11-Testing_Web_Messaging
- **Verification:** `SEARCH` — guidance content verified through search results and
  snippets; the cheat-sheet pages themselves were NOT opened end to end in this
  session (a batch open attempt failed on an upstream timeout — see "Remains unread").
- **What it proves / defines:** The practitioner baseline: always pass an explicit
  `targetOrigin` (never `*`); always check `event.origin` (exact match) and validate
  `event.data` (type/shape) before use; never `eval()` message data or assign it to
  `innerHTML`; `indexOf(".owasp.org")`-style substring checks are insecure (suffix /
  subdomain confusion). WSTG-CLNT-11 gives the test procedure: enumerate
  `postMessage` senders/listeners, inject crafted messages from a foreign origin,
  and observe whether the receiver acts on them.
- **Taint / source / sink / propagation model:** Practitioner model: source = any
  foreign origin that can reach the listener; sink = any use of `event.data`
  (DOM sink, `eval`, `fetch`, storage, further `postMessage`). Propagation is
  untyped — `event.data` is `any` until validated.
- **Guard / sanitiser definitions:** Exact-origin check (`event.origin === "https://…"`)
  + allowlist membership + `event.data` shape/type validation + explicit
  `targetOrigin`. Substring/regex/prefix checks are explicitly called out as
  insufficient.
- **Pattern taught:** `origin.indexOf("example.com")`, `origin.endsWith(...)`,
  `origin.includes(...)`, unanchored regex — all PARTIAL, never EXACT. A listener
  that checks `event.data.type` but not `event.origin` is guarded on shape only,
  not on sender — still injectable. **Knowledge:** K-118.

---

## B. Academic papers — dynamic taint tracking and DOM XSS

### B1. DEXTERJS — "Precise Dynamic Taint Analysis for JavaScript" (character-precise taint)
- **Title:** DEXTERJS (Parameshwaran et al.)
- **Authors:** I. Parameshwaran, E. Budianto, S. Shinde, H. Dang, A. Roychoudhury, P. Saxena
- **Year:** 2015 (ESEC/FSE 2015)
- **URL:** https://www.comp.nus.edu.sg/~tsunami/papers/fse15-tool.pdf
- **Verification:** `SEARCH` — paper located and verified through search results /
  abstract; the PDF was NOT opened end to end in this session.
- **What it proves / defines:** Character-precise dynamic taint tracking for
  JavaScript by source-to-source instrumentation. On the Alexa top 1000 it found
  **820 zero-day DOM-XSS vulnerabilities** across 228,541 URLs and 777,082 dynamic
  code-evaluation instances. The central result: byte/character precision matters —
  coarse (whole-string) taint over-taints and drowns analysts in false positives,
  while character-precise taint pinpoints exactly which substring of a sink value
  came from the source.
- **Taint / source / sink / propagation model:** Sources: URL, `location.hash`,
  `location.search`, `document.cookie`, `window.name`, `postMessage` data,
  `localStorage`/`sessionStorage`, `document.referrer`. Sinks: `eval`, `Function`,
  `innerHTML`/`outerHTML`, `document.write`, `setTimeout(string)`, `insertAdjacentHTML`,
  jQuery `.html()`. Propagation: taint is carried **per character** through string
  operations (concat, substring, replace, encode/decode); implicit flows through
  control dependencies are tracked selectively; taint survives `JSON.parse` /
  `JSON.stringify` round-trips at character granularity.
- **Guard / sanitiser definitions:** Encoders are modelled as taint *transformers*,
  not removers: `encodeURIComponent`, `encodeURI`, HTML-entity encoding change the
  encoding label of the tainted characters but the characters remain tainted for
  the wrong sink (e.g. URL-encoding does not sanitise an HTML sink). A value is
  only "clean" for a sink when the encoding matches that sink's context.
- **Pattern taught:** For the platform's runtime tracer, record taint at
  substring granularity where feasible; a sink is a leak only if the *tainted
  characters* reach it in a dangerous context — encoding-aware sink matching.
  `JSON.parse(event.data)` then `innerHTML = parsed.html` is a full taint path, not
  two unrelated events. **Knowledge:** K-105.

### B2. Jalangi — selective record-replay and shadow values
- **Title:** Jalangi: A Selective Record-Replay and Dynamic Analysis Framework for JavaScript
- **Authors:** Koushik Sen, Swaroop Kalasapur, Tasneem G. Brutch, Simon Gibbs
- **Year:** 2013 (ESEC/FSE 2013)
- **URL:** https://people.eecs.berkeley.edu/~ksen/papers/jalangi.pdf
- **Verification:** `SEARCH` — verified through search results / abstract; PDF not
  opened end to end in this session.
- **What it proves / defines:** A dynamic-analysis framework that records a
  JavaScript execution selectively and replays it deterministically, attaching
  **shadow values** to every concrete value. Shadow execution lets an analysis
  (taint, concolic testing, null/undefined-origin tracking) run alongside the real
  execution without rewriting program semantics. Reported costs: ~26× recording
  slowdown, ~30× replay slowdown — the price of full shadow execution.
- **Taint / source / sink / propagation model:** Generic shadow-value model: every
  value carries a shadow (taint label, symbolic expression, or provenance). Sources
  and sinks are analysis-defined; propagation follows the shadow through all
  operations, including through event-listener arguments (the event object itself
  can carry a tainted shadow). Concolic testing uses shadows to generate new inputs.
- **Guard / sanitiser definitions:** None intrinsic — Jalangi is a framework; guards
  are whatever the hosted analysis defines (e.g. a taint analysis treats a
  validated origin check as a branch that kills taint on the guarded path).
- **Pattern taught:** The platform's runtime tracer should treat the `MessageEvent`
  object as a shadow carrier: `event.origin`, `event.source` and `event.data` each
  carry their own provenance; a guard on `event.origin` kills the taint of
  `event.data` only on the guarded branch — the unguarded branch keeps it.
  **Knowledge:** K-106.

### B3. Ichnaea — platform-independent dynamic taint via instrumentation-as-instructions
- **Title:** Ichnaea: A Platform-Independent Dynamic Taint Tracking System
  (IEEE Transactions on Software Engineering, 2020)
- **Authors:** Karim et al. (incl. Koushik Sen)
- **Year:** 2020 (IEEE TSE)
- **URL:** https://people.eecs.berkeley.edu/~ksen/papers/jtaint.pdf
  (also http://www.franktip.org/pubs/tse2020.pdf)
- **Verification:** `SEARCH` — verified through search results / abstract; PDF not
  opened end to end in this session.
- **What it proves / defines:** Dynamic taint tracking without wrapper objects:
  taint is encoded as abstract-machine instructions injected by instrumentation,
  so the analysis is platform-independent and avoids the object-identity breakage
  of wrapper-based taint. Found 4 previously unknown vulnerabilities across 22 NPM
  modules; overhead 3.17×–38.42× depending on instrumentation density.
- **Taint / source / sink / propagation model:** Sources include **indirect taint
  sources via event-listener arguments** — i.e. values that arrive through a
  callback/event parameter are first-class sources, which is exactly the
  `message`-event case. Propagation is instruction-level: every operation that
  moves data moves its taint label with it, through objects, arrays and closures.
- **Guard / sanitiser definitions:** Sanitiser = an operation the analysis
  recognises as removing taint for a given sink class; guards are branch
  conditions on tainted values that the analysis can use to prune paths.
- **Pattern taught:** Treat `addEventListener("message", e => …)` parameters as
  indirect taint sources by definition — `e.data` is tainted at entry, and the
  analysis question is only ever "does a guard kill it before the sink", never
  "is it tainted". **Knowledge:** K-107.

### B4. Lekies / Stock / Johns — "25 Million Flows Later" (byte-level taint in Chromium/V8)
- **Title:** 25 Million Flows Later: Large-Scale Detection of DOM-based XSS
- **Authors:** Sebastian Lekies, Ben Stock, Martin Johns
- **Year:** 2013 (ACM CCS 2013)
- **URL:** https://hlextend.cysec1.de/papers/lekies2013flows.pdf
- **Verification:** `SEARCH` — verified through search results / abstract; PDF not
  opened end to end in this session.
- **What it proves / defines:** Byte-level dynamic taint tracking implemented
  inside Chromium/V8 at scale: **14 taint sources**, **3 encoding functions**,
  1 byte of taint metadata per character (source + encoding). Found **6,167 unique
  DOM-XSS vulnerabilities over 480 domains**; 9.6% of the Alexa top 5000 were
  affected. The scale result: DOM XSS is systemic, not rare, and byte-level
  precision is what makes large-scale detection tractable.
- **Taint / source / sink / propagation model:** Sources: `location.*`, `document.URL`,
  `document.referrer`, `window.name`, `postMessage` data, `localStorage`,
  cookies, `document.documentURI`. Sinks: the DOM-XSS sink set (`innerHTML`,
  `document.write`, `eval`, `location` assignment, etc.). Propagation: per-byte
  taint through V8 string operations; each tainted byte records its source AND
  the encodings applied to it, so the analysis knows whether the value is still
  dangerous for a given sink.
- **Guard / sanitiser definitions:** Encodings are tracked, not trusted: a value
  URL-encoded is safe for a URL sink but still dangerous for an HTML sink.
  Validation routines (e.g. allowlist checks) are not modelled as sanitisers
  unless the analysis recognises them.
- **Pattern taught:** Source inventory for the platform: the 14-source list is a
  checklist for the static scanner (every `location.*`, `window.name`,
  `document.referrer`, storage read is a potential source); encoding-aware sink
  matching is the difference between a precise tool and a noisy one.
  **Knowledge:** K-108.

### B5. DISTINCT — "Identity Theft using In-Browser Communications in Dual-Window Single Sign-On"
- **Title:** DISTINCT: Identity Theft using In-Browser Communications in Dual-Window Single Sign-On
- **Authors:** Louis Jannett, Vladislav Mladenov, Christian Mainka, Jörg Schwenk
- **Year:** 2022 (ACM CCS 2022)
- **URL:** https://dl.acm.org/doi/pdf/10.1145/3548606.3560692
- **Verification:** `SEARCH` — verified through search results / abstract; also
  cited as [research.rub] in RFC 9700 (read in full in the RFC bibliography).
  PDF not opened end to end in this session.
- **What it proves / defines:** In dual-window SSO (popup/redirect + postMessage
  back-channel), **56% of the Tranco top 1,000 support dual-window SSO** and **28%
  self-implement it without official SDKs**; identity theft and XSS were found in
  **31% of the self-implemented ones**. The in-browser communication channel itself
  is the vulnerability surface: the RP's `message` listener is the trust boundary,
  and most self-implemented receivers validate it weakly or not at all. This is the
  paper RFC 9700 §4.17 cites as its evidence base for the postMessage attack
  pseudocode.
- **Taint / source / sink / propagation model:** Source: IdP popup/iframe posting
  the authorization response. Sink: RP `message` listener consuming `code` /
  `id_token` / `access_token` and creating a session. Propagation: token crosses
  window boundary via postMessage; a second hop (relay/forwarding) is common in
  self-implemented flows.
- **Guard / sanitiser definitions:** A secure receiver checks `event.origin`
  (exact), `event.source` (the expected window), and binds `state`/`nonce` to the
  session. Checking only one of the three leaves the other two attackable.
- **Pattern taught:** Dual-window SSO = postMessage receiver audit, always. A
  receiver that checks origin but not `event.source` can be fed by a different
  window of the same (or a nested) origin; a receiver that checks `state` but not
  origin can be fed a valid-state message from an attacker window. All three
  checks are one guard, not three interchangeable ones. **Knowledge:** K-109.

### B6. Jannett — "Security and Privacy of Social Logins" (master's thesis, RUB 2020)
- **Title:** Security and Privacy of Social Logins
- **Authors:** Louis Jannett (supervised at Ruhr-Universität Bochum, NDS)
- **Year:** 2020-10-15 (master's thesis)
- **URL:** https://www.nds.rub.de/media/ei/arbeiten/2020/10/15/thesis.pdf (RUB NDS thesis archive)
- **Verification:** `SEARCH` — verified through search results / thesis record;
  full PDF not opened end to end in this session.
- **What it proves / defines:** A systematic study of Apple/Google/Facebook SSO
  as actually deployed: postMessage security across providers, DOM-XSS on
  myaccount.nytimes.com, account takeover on cbsnews.com / cnet.com / zdnet.com,
  and analysis of SAP Customer Data Cloud / GIGYA. Shows that provider SDKs and
  RP integrations diverge — the SDK may be safe while the RP's own glue code is not.
- **Taint / source / sink / propagation model:** Same dual-window model as DISTINCT
  (Jannett is first author of both): IdP → postMessage → RP listener → session.
  Adds the SDK-vs-glue-code split: the taint path runs through RP code the SDK
  author never reviewed.
- **Guard / sanitiser definitions:** As DISTINCT: exact origin + source + state/nonce.
- **Pattern taught:** Audit the RP's glue code, not just the SDK: `gapi`/`FB`/`AppleID`
  calls are usually fine; the `window.addEventListener("message", …)` the RP wrote
  around them is where the flaw lives. **Knowledge:** K-109 (shared).

### B7. Guan et al. — DangerNeighbor / "Your Neighbors are Listening"
- **Title:** DangerNeighbor: Malicious receiver eavesdropping on postMessage;
  "Your Neighbors are Listening: On the Security and Privacy of postMessage in Web Pages"
- **Authors:** Guan et al.
- **Year:** 2019 (DangerNeighbor, Computers & Security 80:291–305); 2017 (Your
  Neighbors are Listening, IEEE PAC 2017, DOI 10.1109/pac.2017.30)
- **URL:** DOI 10.1109/pac.2017.30 (PAC 2017 paper)
- **Verification:** `SEARCH` — verified through search results / abstracts; full
  texts not opened end to end in this session.
- **What it proves / defines:** The **malicious-receiver** side of postMessage:
  any page/window can listen for messages not meant for it when senders use `*`
  or a broad targetOrigin. Measured: **39.61% of Facebook-OAuth sites and 23.38%
  of Google-OAuth sites in the Alexa top 2000 were vulnerable**, and 11 sites were
  log-in-able with a stolen token. The sender side is as dangerous as the receiver
  side — most tooling only audits receivers.
- **Taint / source / sink / propagation model:** Source: RP/IdP posting tokens
  with `*` or over-broad targetOrigin. Sink: any attacker window that registers a
  `message` listener (including an attacker iframe nested in the victim page, or
  an attacker popup that is the opener). Propagation: token → postMessage → any
  listener in the window tree.
- **Guard / sanitiser definitions:** Sender-side guard only: exact `targetOrigin`.
  There is no receiver-side fix for a wildcard send — once posted with `*`, any
  window in the tree can read it.
- **Pattern taught:** The platform must audit senders with the same weight as
  receivers: `postMessage(token, "*")` is a finding even if every known receiver
  is perfectly guarded, because the receiver set is not enumerable at analysis
  time (any future iframe/popup can listen). **Knowledge:** K-110.

### B8. "Privacy Breach by Exploiting postMessage in HTML5" (AsiaCCS 2016)
- **Title:** Privacy Breach by Exploiting postMessage in HTML5
- **Authors:** (AsiaCCS 2016 paper)
- **Year:** 2016 (ACM AsiaCCS 2016)
- **URL:** ACM Digital Library (AsiaCCS 2016 proceedings)
- **Verification:** `SEARCH` — verified through search results; full text not
  opened end to end in this session.
- **What it proves / defines:** postMessage can leak private data (not just tokens)
  when pages broadcast sensitive state to `*` or accept messages that trigger
  disclosure — e.g. widgets/iframes that answer `message` queries with user data.
- **Taint / source / sink / propagation model:** Source: page state / user data held
  by a widget. Sink: `postMessage` to `*` or to an unvalidated requester.
  Propagation: request message in → sensitive data out, both over postMessage.
- **Guard / sanitiser definitions:** Validate the requester's origin before answering
  any data query; never broadcast state with `*`.
- **Pattern taught:** A listener that *responds* with data is a sender too: trace
  the reply `postMessage` back to the request's origin check. An unguarded
  request handler + a `*` reply = data disclosure even with no token involved.
  **Knowledge:** K-110 (shared).

### B9. Wang et al. — "The Achilles' Heel of OAuth" (ACSAC 2016) and Sun/Beznosov — "The Devil is in the (Implementation) Details" (CCS 2012)
- **Title:** The Achilles' Heel of OAuth (Wang et al.); The Devil is in the
  (Implementation) Details: An Empirical Analysis of OAuth SSO Systems (Sun & Beznosov)
- **Authors:** Wang et al. (ACSAC 2016); San-Tsai Sun, Konstantin Beznosov (CCS 2012)
- **Year:** 2016; 2012
- **URL:** https://css.csail.mit.edu/6.858/2012/readings/oauth-sso.pdf (Sun & Beznosov)
- **Verification:** `SEARCH` — verified through search results / abstracts; Sun &
  Beznosov PDF cited as [research.ubc] in RFC 9700 (read in the RFC bibliography).
  Full texts not opened end to end in this session.
- **What it proves / defines:** Empirical measurement of OAuth SSO as deployed:
  Sun & Beznosov studied 96 Facebook RPs; Wang et al. found 32.9% / 47.1% / 41.6%
  vulnerable across web / Android / iOS relying parties. The dominant failure class
  is implementation detail — missing `state`, missing origin/binding checks,
  token confusion — not protocol design.
- **Taint / source / sink / propagation model:** Source: IdP-issued token/code.
  Sink: RP session creation. Propagation: token → (redirect / postMessage / SDK
  callback) → RP handler → session. The papers' contribution is the measurement
  that the handler step is where validation is skipped.
- **Guard / sanitiser definitions:** `state` binding, token-to-session binding,
  origin validation on in-browser delivery, `appsecret_proof`-style binding where
  applicable.
- **Pattern taught:** The platform's finding taxonomy should weight "missing
  validation at the consumption point" above "exotic protocol flaw": in the wild,
  the common bug is the absent check, and the detector's recall on absent checks
  matters more than its precision on exotic ones. **Knowledge:** K-119 (context).

---

## C. Formal analyses of OAuth / OIDC

### C1. Fett / Küsters / Schmitz — "A Comprehensive Formal Security Analysis of OAuth 2.0"
- **Title:** A Comprehensive Formal Security Analysis of OAuth 2.0
- **Authors:** Daniel Fett, Ralf Küsters, Guido Schmitz
- **Year:** 2016 (arXiv:1601.01229; IEEE S&P 2016)
- **URL:** https://arxiv.org/abs/1601.01229
- **Verification:** `SEARCH` — cited as [arXiv.1601.01229] in RFC 9700 (read in the
  RFC bibliography); arXiv page itself not opened end to end in this session.
- **What it proves / defines:** A formal web model (based on the Web Infrastructure
  Model) in which browsers, windows, documents, scripts, postMessage, cookies and
  network attackers are modelled precisely, and OAuth 2.0 is proven secure under
  stated assumptions — and, crucially, the proof identifies exactly which
  assumptions are load-bearing (exact redirect-URI matching, `state`, origin checks
  on postMessage delivery). Break an assumption, get a concrete attack.
- **Taint / source / sink / propagation model:** Formal model, not taint: messages
  are terms; the attacker controls the network and any malicious origin's scripts;
  postMessage delivery is modelled as a term sent to a window with an origin label.
- **Guard / sanitiser definitions:** Formal: a postMessage is secure only if the
  sender's targetOrigin equals the intended receiver origin AND the receiver checks
  the sender origin against the expected AS origin. Both directions are required;
  either alone is insufficient in the model.
- **Pattern taught:** The platform's two-sided model (sender targetOrigin AND
  receiver origin check, tracked separately) is exactly the formal requirement —
  never merge them into one "origin handling" score. **Knowledge:** K-119.

### C2. Fett / Küsters / Schmitz — "The Web SSO Standard OpenID Connect: In-Depth Formal Security Analysis and Security Guidelines"
- **Title:** The Web SSO Standard OpenID Connect: In-Depth Formal Security Analysis and Security Guidelines
- **Authors:** Daniel Fett, Ralf Küsters, Guido Schmitz
- **Year:** 2017 (arXiv:1704.08539)
- **URL:** https://arxiv.org/abs/1704.08539
- **Verification:** `SEARCH` — cited as [arXiv.1704.08539] in RFC 9700 (read in the
  RFC bibliography); not opened end to end in this session.
- **What it proves / defines:** Extends the formal web model to OpenID Connect,
  including implicit/hybrid flows and the `postmessage` fragment flows; derives
  security guidelines that became the basis for later BCP text.
- **Pattern taught:** Fragment-delivered tokens (`id_token` in `location.hash`) and
  postMessage-delivered tokens are the same threat class — the detector should
  treat "token read from fragment" and "token read from message event" as sibling
  sources. **Knowledge:** K-119 (shared).

### C3. Mladenov / Mainka / Schwenk — "On the security of modern Single Sign-On Protocols: Second-Order Vulnerabilities in OpenID Connect"
- **Title:** On the security of modern Single Sign-On Protocols: Second-Order Vulnerabilities in OpenID Connect
- **Authors:** Vladislav Mladenov, Christian Mainka, Jörg Schwenk
- **Year:** 2016 (arXiv:1508.04324v2)
- **URL:** https://arxiv.org/abs/1508.04324v2
- **Verification:** `SEARCH` — cited as [arXiv.1508.04324v2] in RFC 9700 (read in the
  RFC bibliography); not opened end to end in this session.
- **What it proves / defines:** Second-order vulnerabilities: a value that is safe
  at first use becomes dangerous when stored and re-used later (e.g. `id_token` /
  userinfo stored and later reflected, or a `state` value re-used across sessions).
- **Pattern taught:** Taint must survive storage: a token written to
  `localStorage` / `sessionStorage` / `window.name` and read back later is still
  tainted — the platform's dataflow must cross storage boundaries, not stop at them.
  **Knowledge:** K-120.

### C4. Cao et al. — protecting SSO against RP impersonation (RAID 2014); Chen et al. — "OAuth Demystified" (CCS 2014); Bansal et al. — formal website-authorization analysis (JCS 2014)
- **Title:** (Cao) Protecting Web Single Sign-On against Relying-Party Impersonation
  (RAID 2014, ProVerif model); (Chen) OAuth Demystified for Mobile Application
  Developers (CCS 2014); (Bansal) Discovering concrete attacks on website
  authorization by formal analysis (Journal of Computer Security 22(4), 2014)
- **Authors:** Cao et al.; Eric Chen, Yutong Pei, Shuo Chen, Yuan Tian, Robert
  Kotcher, Patrick Tague; Chetan Bansal, Karthikeyan Bhargavan, Antoine
  Delignat-Lavaud, Sergio Maffeis
- **Year:** 2014; 2014; 2014
- **URL:** ProVerif-based analysis (Cao); https://www.microsoft.com/en-us/research/wp-content/uploads/2016/02/OAuthDemystified.pdf (Chen);
  https://www.doc.ic.ac.uk/~maffeis/papers/jcs14.pdf (Bansal)
- **Verification:** `SEARCH` — Chen and Bansal cited as [research.cmu] and
  [research.jcs_14] in RFC 9700 (read in the RFC bibliography); Cao verified
  through search results. None opened end to end in this session.
- **What they prove / define:** Cao: RP impersonation is stopped only by a
  bi-directional authenticated channel between RP and IdP — one-sided checks fail.
  Chen: mobile OAuth fails in practice through custom-scheme / WebView interception
  (the mobile analogue of the postMessage receiver problem). Bansal: formal analysis
  of real websites finds concrete authorization attacks, including confused-deputy
  flows where one party's message is accepted by another.
- **Pattern taught:** One-sided validation is the recurring root cause across web,
  mobile and formal models alike. The platform's guard model must always record
  *which direction* a check protects (sender vs receiver) and never credit a
  sender-side check to the receiver or vice versa. **Knowledge:** K-119 (shared).

---

## D. Tooling documentation

### D1. CodeQL — `js/missing-origin-check` (CWE-20/940) and `js/cross-window-information-leak` (CWE-201/359)
- **Title:** CodeQL queries: Missing origin check; Cross-window information leak
- **Authors:** GitHub CodeQL team
- **Year:** Current (queries in `javascript-security-extended.qls`; CodeQL CLI 2.27.6 used locally)
- **URL:** https://codeql.github.com/codeql-query-help/javascript/js-missing-origin-check/ ;
  https://codeql.github.com/codeql-query-help/javascript/js-cross-window-information-leak/
- **Verification:** `SEARCH` + `LOCAL-RUN` — query help verified through search
  results; both queries were actually executed against the platform's fixture
  corpus in the v3–v5 cross-checks (`docs/cross-check.md`): v3 `missing-origin-check`
  20 findings (5 agreed with the platform, 15 were validations its
  exact-comparison-oriented model missed, incl. a false positive on fixture 74);
  `cross-window-information-leak` 0 findings; v5: 48 findings, all
  `js/missing-origin-check`, 0 PostMessageStar; fixture 57 (`Set.has` allowlist)
  missed by both CodeQL and the platform in v3, closed on the platform side in v4.
- **What it proves / defines:** `missing-origin-check`: a `message` event listener
  that uses `event.data` without an origin check is flagged (medium precision,
  severity 5, query kind problem, in `javascript-security-extended.qls`).
  `cross-window-information-leak`: a path-problem query tracking sensitive data
  from a source to a `postMessage` with a wildcard/broad targetOrigin (high
  precision, severity 4.3, CWE-201/359). CodeQL 2.26.1 added Angular
  `@HostListener('window:message')` support.
- **Taint / source / sink / propagation model:** CodeQL taint tracking:
  source = `MessageEvent.data` (and `event` itself) in a `message` listener;
  sink = security-sensitive use of that data (DOM sink, `eval`, network, etc.) for
  `missing-origin-check`; for the leak query, source = sensitive value, sink =
  `postMessage` call with non-exact targetOrigin. Propagation is CodeQL's
  dataflow graph (interprocedural, through calls/returns/fields). Guards are
  recognised as *sanitisers/barriers* only when they match CodeQL's models —
  which is why `Set.has`/`Map.has` allowlists, `switch (event.origin)` and
  `.some`/`.find` predicates were missed: they are not in its guard model.
- **Guard / sanitiser definitions:** CodeQL recognises exact `===`/`!==` comparisons
  of `event.origin` against a constant as a barrier. Anything else (allowlist
  membership, switch, regex test, helper-function validation) is not a barrier in
  its default model — hence its false positives (fixture 74) and false negatives.
- **Pattern taught:** A guard model must be *extensible by pattern*, not fixed to
  one syntactic shape: allowlist membership (`Set/Map.has`, `.includes`, `.some`,
  `.find`), `switch` on origin, and imported/aliased validators are all real
  guards the platform resolves (v4–v5) that CodeQL's model misses. Cross-checking
  against CodeQL is a recall probe for the platform, not ground truth.
  **Knowledge:** K-111.

### D2. Semgrep — `wildcard-postmessage-configuration` and `insufficient-postmessage-origin-validation`
- **Title:** Semgrep rules: javascript.browser.security.wildcard-postmessage-configuration;
  javascript.browser.security.insufficient-postmessage-origin-validation
- **Authors:** Semgrep team; Bernardo de Araujo (2021 postMessage rule contribution);
  Spaceraccoon (taint-mode extension rule)
- **Year:** Current rules (Semgrep 1.187.0 / 1.188.0 used locally)
- **URL:** https://semgrep.dev/r/javascript.browser.security.wildcard-postmessage-configuration.wildcard-postmessage-configuration ;
  https://semgrep.dev/r/javascript.browser.security.insufficient-postmessage-origin-validation.insufficient-postmessage-origin-validation
- **Verification:** `SEARCH` + `LOCAL-RUN` — rule pages verified through search
  results; both rules were actually executed against the fixture corpus in v3–v5
  cross-checks: v3 Semgrep 1.187.0, two custom postMessage rules, 6 findings
  (agreed on wildcard senders and unguarded `innerHTML`; missed fixture 02 and a
  guard-ordering trap); v5 Semgrep 1.188.0, 51 findings (wildcard rule 6/6,
  innerHTML locator 45 hits).
- **What it proves / defines:** The wildcard rule flags `postMessage(…, "*")`.
  The insufficient-validation rule flags `message` listeners whose origin check is
  absent or weak. De Araujo's 2021 rule uses `pattern-not` for `==`/`===`/`!=`/`!==`
  and regex `.test(origin)` — i.e. it *excludes* exact comparisons and regex tests
  from flagging. Spaceraccoon's taint-mode extension traces a postMessage handler
  to `chrome.runtime.sendMessage` / `port.postMessage` (extension message passing).
- **Taint / source / sink / propagation model:** Semgrep pattern matching (AST
  patterns, not full dataflow) for the two stock rules; taint mode adds
  source→sink tracking for the extension rule. Propagation is syntactic: the rule
  fires when the pattern matches in the same function scope.
- **Guard / sanitiser definitions:** Exact comparison operators and regex `.test`
  are treated as "has a check" by the `pattern-not` clauses — which is why regex
  tests (often weak/unanchored) are *exempted* by the rule: a known blind spot.
  The platform must do better: classify the regex (anchored? exact? partial?)
  rather than exempting it.
- **Pattern taught:** Pattern-not exemptions are blind spots: any rule that
  exempts "has a regex test" will miss unanchored-regex bypasses. The platform's
  origin classifier (EXACT / REGEX / PARTIAL / ALLOWLIST / HOSTNAME_ONLY) exists
  precisely to grade the check instead of exempting it. **Knowledge:** K-112.

### D3. Burp Suite — DOM Invader
- **Title:** Burp Suite Professional: DOM Invader
- **Authors:** PortSwigger
- **Year:** Current (DOM Invader is a built-in Burp tool; canary-taint approach)
- **URL:** https://portswigger.net/burp/documentation/desktop/tools/dom-invader
- **Verification:** `SEARCH` — verified through search results and documentation
  summaries; the docs page itself was NOT opened end to end in this session (batch
  open failed on an upstream timeout — see "Remains unread").
- **What it proves / defines:** DOM Invader instruments a page in the browser,
  injects a **canary string** into sources, and watches where the canary reaches
  sinks. Its Messages tab logs every `postMessage`, lets the analyst edit and
  resend messages, and **auto-mutates** them; it also covers prototype pollution
  and DOM clobbering.
- **Taint / source / sink / propagation model:** Canary taint: a unique marker
  string is placed at a source (e.g. in `location.hash` or a crafted message);
  sinks are instrumented so that if the canary string (or a substring of it)
  arrives, the flow is reported with the exact sink location. Propagation is
  dynamic and string-based — the canary survives string operations and is
  detectable at the sink even after encoding, if the encoding is reversible in
  the instrumentation.
- **Guard / sanitiser definitions:** None intrinsic — DOM Invader reports flows;
  the analyst decides whether a validation on the path is a real guard. Its
  auto-mutate feature *tests* guards by sending mutated messages and observing
  whether the sink still fires.
- **Pattern taught:** Canary tracing is the runtime complement to static dataflow:
  the platform's runtime tracer should support a canary mode (send a tagged
  synthetic message, watch which sinks receive the tag) — this is the v7 "canary
  tracer" in the night-shift plan, and it converts "possible flow" into "observed
  flow". **Knowledge:** K-113.

### D4. FrogPost — AST taint + guard extraction + fuzzing for postMessage
- **Title:** FrogPost (Black Hat Arsenal Europe 2025, v3.0.3)
- **Authors:** Lidor Ben Shitrit / thisis0xczar
- **Year:** 2025 (Black Hat Arsenal Europe 2025)
- **URL:** https://github.com/thisis0xczar/FrogPost
- **Verification:** `SEARCH` — verified through search results and repo summaries;
  the repo page itself was NOT opened end to end in this session (batch open failed
  on an upstream timeout — see "Remains unread").
- **What it proves / defines:** The closest prior art to this platform: dynamic
  handler discovery (including **zombie handlers** — listeners registered by code
  that is no longer reachable from the current DOM), AST-based taint tracking from
  message data to `eval`/`innerHTML`, **guard-conditional extraction** (e.g. it
  pulls out `if (event.data.type === 'chat')` as the guard shape), and a fuzzer
  that mutates messages to test the guards.
- **Taint / source / sink / propagation model:** Source: `message` event data.
  Sink: `eval`, `innerHTML`, and other DOM sinks. Propagation: AST-level taint
  from the handler parameter through assignments/calls to the sink. Zombie
  handlers are found by scanning all loaded scripts for listener registrations,
  not just by observing runtime events.
- **Guard / sanitiser definitions:** Guards are extracted as the actual conditional
  expressions dominating the sink (origin checks, `event.data.type` checks,
  allowlist tests) and reported verbatim, so the analyst can judge them — rather
  than being reduced to safe/unsafe.
- **Pattern taught:** Report guards verbatim (the platform already does: the
  origin-state vocabulary, not a boolean). Hunt zombie handlers: a listener
  registered by a script that ran once (e.g. in a popup that closed, or a
  framework mount that unmounted) is still a live attack surface if the window
  lives on. **Knowledge:** K-114.

### D5. FancyTracker, Posta, PMHook — listener-instrumentation and replay tools
- **Title:** FancyTracker (Frans Rosén's postMessage tracker fork); Posta
  (postMessage hub / replay); PMHook (TamperMonkey listener wrapper)
- **Authors:** Frans Rosén (FancyTracker lineage); Posta contributors; PMHook author
- **Year:** 2017–2024 (tooling lineage; FancyTracker derives from Rosén's
  postMessage tracker used in the Dirty Dance research)
- **URL:** GitHub (FancyTracker / Posta / PMHook repositories — see research notes
  `~/workspace/research_notes/oauth-dirty-dance-taint-research-20261207-2112/report.md` §4)
- **Verification:** `SEARCH` — verified through the Dirty Dance research report's
  tooling section and search results; repos not opened end to end in this session.
  (Sibling harvester 1 covers the writeups that use these tools; this entry covers
  only their documented mechanics.)
- **What they prove / define:** FancyTracker: wraps `addEventListener` and
  `postMessage` to log every message with origin, source window and payload shape.
  Posta: a hub that captures, stores and replays postMessages, so a message seen
  once can be re-sent at will (replay testing). PMHook: a TamperMonkey userscript
  that wraps listeners in the live page to log and intercept messages.
- **Taint / source / sink / propagation model:** Observational, not taint: they
  record the message graph (who sent what to whom, in what order) and let the
  analyst replay it. No propagation model — the analyst infers flows from the log.
- **Guard / sanitiser definitions:** None — these are recorders, not judges.
- **Pattern taught:** The platform's runtime tracer is the principled version of
  these tools: same interception points (`addEventListener` wrap, `postMessage`
  wrap), plus structured provenance, redaction, and correlation with the static
  graph. Replay (Posta-style) is a testing primitive: a recorded message that
  still triggers a sink on replay, from a foreign origin, is a confirmed injection.
  **Knowledge:** K-113 (shared with D3), K-114 (shared with D4).

---

## E. Vendor SSO documentation — Google / Facebook / Apple

### E1. Google Identity Services (GIS) — popup / redirect, `redirect_uri: 'postmessage'`
- **Title:** Google Identity Services — Sign In with Google (web)
- **Authors:** Google Identity team
- **Year:** Current docs (GIS superseded the legacy Google Sign-In platform library)
- **URL:** https://developers.google.com/identity/gsi/web/guides/overview
- **Verification:** `SEARCH` — verified through search results and documentation
  summaries; docs pages not opened end to end in this session.
- **What it proves / defines:** Two UX modes: **popup** (`ux_mode: 'popup'`) —
  the IdP opens a popup, the user consents, and the response (authorization
  `code`) is delivered to the RP via a callback / postMessage from the popup to
  the opener; and **redirect** (`ux_mode: 'redirect'`). For server-side token
  exchange, GIS supports `redirect_uri: 'postmessage'` — a special value telling
  Google to deliver the code via postMessage to the opener instead of an HTTP
  redirect, so the RP's JavaScript receives the code and POSTs it to its own
  backend. One Tap is a variant of the same channel.
- **Taint / source / sink / propagation model:** Source: Google popup posting the
  code. Sink: RP callback handler receiving the code, then `fetch`/XHR to the RP
  backend for token exchange. Propagation: code crosses the popup→opener boundary
  once, then travels over HTTPS to the backend.
- **Guard / sanitiser definitions:** GIS itself origin-checks the popup channel
  (the library validates the sender); the RP's exposure is what it does with the
  code afterwards and whether it re-broadcasts it. The RP must still validate
  `state`/`nonce` where it manages them.
- **Pattern taught:** `redirect_uri: 'postmessage'` in code is a marker for a
  postMessage-based OAuth flow — the detector should treat the GIS callback
  handler as a `message`-listener-equivalent sink. A page that takes the GIS code
  and then `postMessage`s it onward (e.g. to an iframe) creates a second hop that
  GIS's own checks do not cover. **Knowledge:** K-115.

### E2. Facebook Login — JavaScript SDK and xd_arbiter proxy iframes
- **Title:** Facebook Login for the Web (JavaScript SDK); xd_arbiter cross-domain communicator
- **Authors:** Meta / Facebook
- **Year:** Current docs (SDK lineage since ~2011)
- **URL:** https://developers.facebook.com/docs/facebook-login/web/ ;
  `https://staticxx.facebook.com/connect/xd_arbiter/` (proxy iframe endpoint)
- **Verification:** `SEARCH` — verified through search results and documentation
  summaries; docs pages not opened end to end in this session.
- **What it proves / defines:** The FB JS SDK uses **proxy iframes** (`xd_arbiter`)
  hosted on `staticxx.facebook.com` to bridge the RP page and facebook.com.
  The arbiter sets `document.domain = 'facebook.com'` and relays messages:
  the login popup posts the `access_token` to the opener/parent via the arbiter
  channel. The channel is a deliberate, designed postMessage relay — and its
  security rests entirely on the arbiter's origin checks.
- **Taint / source / sink / propagation model:** Source: Facebook login dialog
  issuing the token. Sink: RP SDK callback. Propagation: token → popup →
  xd_arbiter iframe → RP page (two postMessage hops, one of them through a
  `document.domain`-relaxed iframe).
- **Guard / sanitiser definitions:** The arbiter validates origins of incoming
  messages against expected Facebook/RP origins; the RP SDK validates the
  response's provenance before exposing it to page code.
- **Pattern taught:** Proxy-iframe relays are a distinct topology: when the
  scanner sees an iframe whose `src` is a known communicator endpoint
  (`xd_arbiter`, and by analogy any `*-arbiter` / `*-proxy` / `*-relay` iframe),
  trace the message through the relay — a token that passes through a relay is
  only as safe as the relay's own origin checks, and `document.domain` relaxation
  widens the origin that can read the channel. **Knowledge:** K-116.

### E3. Sign in with Apple — Apple ID JS SDK (`AppleID.auth`, popup postMessage)
- **Title:** Sign in with Apple JS (AppleID.auth)
- **Authors:** Apple
- **Year:** Current docs (since 2019)
- **URL:** https://developer.apple.com/documentation/sign_in_with_apple/sign_in_with_apple_js
- **Verification:** `SEARCH` — verified through search results and documentation
  summaries; docs pages not opened end to end in this session.
- **What it proves / defines:** `AppleID.auth.init` / `AppleID.auth.signIn` with
  `usePopup: true` opens a popup; the response (`code` + `id_token`, `response_type
  = code id_token`) is delivered back to the RP page, in the popup flow via
  postMessage to the opener. `form_post` is the redirect-mode alternative.
  The `flutter_web_auth` pattern seen in the wild posts
  `{'flutter-web-auth': window.location.href}` via
  `window.opener.postMessage(…, window.location.origin)` — a framework-level
  variant of the same channel.
- **Taint / source / sink / propagation model:** Source: Apple popup. Sink: RP
  `AppleID.auth` callback / `message` listener. Propagation: code + id_token
  cross the popup→opener boundary, then to the RP backend.
- **Guard / sanitiser definitions:** The SDK validates the popup's origin before
  delivering the response; `response_mode=form_post` avoids the in-browser channel
  entirely. The `flutter_web_auth` variant uses `window.location.origin` as the
  targetOrigin — exact, but only as safe as the opener is trusted.
- **Pattern taught:** `usePopup: true` + `AppleID.auth` = postMessage-based
  delivery; audit the callback the same way as a raw listener. Framework wrappers
  (`flutter_web_auth`, and by extension any `window.opener.postMessage(X,
  window.location.origin)`) are still postMessage senders — the detector must not
  skip a send just because its targetOrigin is a same-origin expression; record it
  as EXACT-ORIGIN-SAME-ORIGIN and note that any script in that origin (including a
  compromised third-party script) can read it. **Knowledge:** K-117.

---

## F. What remains unread / unverified

The following were **not** opened or fully verified in this session and are listed
honestly as gaps, not as read sources. Nothing here is claimed as a finding.

1. **MDN Web Docs — `Window.postMessage`** (https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage)
   — open attempted 2026-12-07; the batch failed on an upstream connector timeout
   ("connector background eligibility timed out"). Content is substantially covered
   by the WHATWG spec read in full (A2), but MDN's examples/notes were not read.
2. **OWASP cheat-sheet pages** (A5) — full pages not opened end to end (same failed
   batch); guidance verified only via search snippets. Re-open for a FULL read.
3. **Burp DOM Invader docs** (D3) and **FrogPost repo** (D4) — full pages not opened
   end to end (same failed batch); mechanics verified via search summaries and the
   Dirty Dance research report. Re-open for a FULL read.
4. **All academic PDFs** (B1–B4, B9, C1–C4) — located and abstract-verified via
   search, but the PDFs themselves were not opened end to end in this session.
   Full reads are the obvious next depth pass.
5. **CodeQL query-help pages** (D1) and **Semgrep rule pages** (D2) — verified via
   search results plus LOCAL-RUN execution of the queries/rules themselves; the
   help pages were not opened end to end.
6. **Google / Facebook / Apple SSO docs** (E1–E3) — verified via search summaries
   only; full doc reads remain.
7. **OAuth 2.0 for Browser-Based Apps** (draft-ietf-oauth-browser-based-apps) —
   ~~not searched or opened in this session; it is the companion BCP to RFC 9700 for
   browser apps and should be harvested next (it covers `postMessage` delivery in
   browser-based flows directly).~~ **UPDATE 2026-12-08 (broadened harvest): now
   harvested — it was published as RFC 10017 (BCP 212, August 2026) with an explicit
   two-sided postMessage verification rule; see `broad-harvest-1.md` §1.**
8. **RFC 6819 (OAuth 2.0 Threat Model)** — superseded in part by RFC 9700; cited
   by it; not re-read here.
9. **FIDO2 / WebAuthn postMessage-adjacent flows, FedCM, and the Storage Access /
   cookie-related in-browser channels** — out of scope for HARVEST 2; candidates
   for the broadened harvest (see note below). **UPDATE 2026-12-08: FedCM/WebAuthn
   harvested in `broad-harvest-1.md` §6 (SEARCH level).**

---

## Harvest summary

- **Entries written:** 32 (A1–A5, B1–B9, C1–C4, D1–D5, E1–E3).
- **Read end to end (FULL):** 3 — RFC 9700 (3,147 lines), WHATWG web messaging
  (1,446 lines), OAuth web_message draft (396 lines). Total fully-read lines: 4,989.
- **Search-verified (SEARCH):** 29, with URLs, authors, years and claims limited to
  what search results / abstracts / citations establish.
- **Locally run (LOCAL-RUN):** 2 tool families — CodeQL 2.27.6 and Semgrep
  1.187.0/1.188.0, executed against the platform's fixture corpus in v3–v5
  cross-checks; results in `docs/cross-check.md`.
- **Patterns harvested:** 21 knowledge items, K-100–K-120, in
  `knowledge/knowledge.json` (categories: validation-pattern, sender-pattern,
  taint-model, tooling-pattern, sso-pattern, formal-model, limitation).
- **Files:** this file
  (`~/workspace/oauth-postmessage-platform/docs/research/whitepapers-2.md`); knowledge
  additions in `~/workspace/oauth-postmessage-platform/knowledge/knowledge.json`.
- **Not overwritten:** `docs/research/dirty-dance-coordinator-notes.md` (another
  harvester's/coordinator's file in the same directory) was left untouched.
- **Scope note (user correction 2026-12-08 03:39 IST):** the user broadened this
  harvest beyond whitepapers to ALL information on the internet on every related
  topic — OAuth, SSO, postMessage, DOM XSS, taint, AST, browser security, standards,
  tooling, everything — and asked for the work to continue without stopping. The
  broadened harvest continues in follow-up files in this same directory
  (see `broad-harvest-*.md`); this file remains the whitepapers/standards/tooling
  core. Nothing in this file was invented: every paper/tool named above was located
  by search or in RFC 9700's bibliography, and anything not opened is marked as such.
