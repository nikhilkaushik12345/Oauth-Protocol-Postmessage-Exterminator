# HARVEST ROUND 2 — PART C: browser-extension messaging + XS-Leaks + storage/privacy APIs

Harvester: subagent session `7f44e2a4-b67f-49c0-83d6-34370be9de2a` (HARVEST ROUND 2 — PART C).
Date: 2026-12-08 IST. Scope: (1) browser-extension messaging as the extension
analogue of `window.postMessage`; (2) the XS-Leaks taxonomy (xsleaks.dev / wiki);
(3) Storage Access API, CHIPS, Private State Tokens, Storage Partitioning,
First-Party Sets / Related Website Sets, and cross-site cookie partitioning as it
affects OAuth/token storage. Defensive research only — no live testing, no real
credentials, no exploit payloads reproduced beyond short already-public patterns.

**Verification levels used in this file (honest, per entry):**
- `FULL` — the source was opened and read end to end in this session (page/line
  counts given).
- `PARTIAL` — the source was opened but only part of it was read before the
  browser-fetch service rate-limited (`browser_open` 429) further reads in this
  session; claims are limited to the lines actually read plus search snippets.
  It is NOT claimed as read end to end.
- `SEARCH` — the source was found via search and verified through search results,
  abstracts, snippets and/or citations, but the full text was NOT opened end to
  end in this session. Claims are limited to what those results establish.
- `UNVERIFIED` — listed under "Remains unread"; not claimed as read.

**Counts in this file:** 20 entries.
**Fully read end to end:** 2 (CHIPS — Privacy Sandbox; MDN State Partitioning).
**Partially read (opened, incomplete):** 3 (Chrome Message passing, xsleaks wiki
Browser Side Channels, MDN Storage Access API).
**Search-verified:** 15.
**Unverified / could not be opened:** see §D (the two `browser_open` calls for
Private State Tokens and Related Website Sets returned 429 and were NOT retried,
per the runtime instruction not to repeat a failed request).
**Patterns proposed at the end:** K-340–K-359 (20 proposed IDs, NOT written into
`knowledge/knowledge.json` — the coordinator merges).

**How to read the mapping column in each entry:** extension messages are the
extension analogue of `postMessage` — same shape (untrusted sender → listener →
privileged sink), different identity field (`sender` / `MessageSender` instead of
`event.origin`, manifest allowlist instead of `targetOrigin`). XS-Leaks are the
observation dual of postMessage leaks: where a postMessage leak *pushes* a secret
out, an XS-Leak *pulls* one bit of state out through a browser-observable side
channel. Storage/partitioning entries change the taint model itself: a token
written to storage in one partition is a different value in another, so
"source = storage read" is partition-qualified.

---

## A. Browser-extension messaging — the postMessage analogue

### A1. Chrome for Developers — Message passing (Manifest V3)
- **Title:** Message passing
- **Authors:** Chrome for Developers / Chromium docs team (no named individual author on the page)
- **Year:** Living documentation; current text read 2026-12-08 (notes Chrome 146 error-propagation and Chrome 148 promise-response changes, so the page is current to late 2026)
- **URL:** https://developer.chrome.com/docs/extensions/develop/concepts/messaging
- **Verification:** `PARTIAL` — opened, lines 0–540 of 813 read; the remaining lines 541–813 (port lifetime tail, cross-extension messages, sending messages from web pages) were NOT read in this session because further `browser_open` calls returned 429. Do not cite the unread tail.
- **What it proves / defines:** The two extension message-passing APIs. (1) One-time
  requests: `runtime.sendMessage()` (content script → extension; also extension
  page → extension) and `tabs.sendMessage(tabId, …)` (extension → content script
  in a named tab). Both return a Promise resolving to the recipient's response.
  Messages are JSON-serializable only in Chrome (other browsers use structured
  clone); `undefined` coerces to `null`; max message size 64 MiB. (2) Long-lived
  connections: `runtime.connect({name})` / `tabs.connect(tabId, {name})`, each end
  getting a `runtime.Port` with `port.postMessage()` / `port.onMessage`; a named
  channel distinguishes connection kinds; `runtime.onConnect` fires once per frame
  for `tabs.connect()` and once per frame in the extension process for
  `runtime.connect()`. Listener: `runtime.onMessage.addListener((message, sender,
  sendResponse) => …)`. `sendResponse` is synchronous by default; async reply
  requires returning literal `true` (not merely truthy) or, from Chrome 148,
  returning a Promise. An `async` listener always returns a Promise, so an
  `async` listener that returns nothing implicitly resolves `undefined` → `null`
  is sent as the response. Only the FIRST listener to respond / reject / throw
  affects the sender; all other listeners still run but their results are ignored.
  From Chrome 146, a listener that throws (sync or via a rejecting Promise) rejects
  the sender's `sendMessage()` Promise with the error message; a non-serializable
  response (e.g. a function) is likewise treated as a throw.
- **Taint / source / sink / propagation model:** Communication model, not a formal
  taint model. Sources: any content script, extension page, service worker, or
  (via the external APIs, see A3) another extension / web page. Sinks: every
  registered `runtime.onMessage` listener in the extension (broadcast within the
  extension — `runtime.sendMessage` reaches every extension page and the service
  worker except the sending frame; it never reaches content scripts), and the
  content script(s) of the addressed tab for `tabs.sendMessage`. Propagation:
  JSON serialization (Chrome) — a copy, not a shared reference; functions and
  non-JSON values do not cross (or coerce). Ports are a persistent two-way channel
  whose `port.name` is the only in-band discriminator of intent.
- **Guard definitions:** The page itself defines NO sender validation — it defines
  the mechanism. The only guards it documents are structural: `tabs.sendMessage`
  needs the correct `tabId` (and optionally `frameId` / `documentId` from Chrome
  106 to target one frame); `port.name` checks in `onConnect` (`if (port.name !==
  "knockknock") return;`); returning `true` / a Promise to keep the channel open.
  There is no `targetOrigin` parameter at all — extension messaging has no
  origin-scoped delivery control equivalent to `postMessage(msg, targetOrigin)`.
  Identity, if checked, must come from the `sender` argument (see A3/A4).
- **Pattern taught (mapping to postMessage listener detection):**
  - `runtime.onMessage.addListener` IS a message listener: inventory it exactly
    as `addEventListener("message", …)` — same (message, sender, respond) triple,
    same need to check the sender before touching a sink. The receiver-side check
    is `sender.id` / `sender.origin` / `sender.tab`, not `event.origin`.
  - `tabs.sendMessage(tabId, …)` is a *targeted* sender: the tabId is the analogue
    of `targetOrigin` — a wrong / attacker-chosen tabId is a misdirected send.
    `runtime.sendMessage` with no extensionId is a *broadcast* sender within the
    extension (every listener hears it; only the first response counts).
  - `port.name` is a type discriminator, not an origin guard — checking only the
    port name is the extension analogue of checking only `event.data.type`
    (K-118 / K-223: WHAT ≠ WHO).
  - The first-responder-wins rule + the Chrome 146 throw→reject rule make
    listener *errors* observable to the sender — an error oracle (see K-346).
  - **Knowledge:** proposed K-340, K-341, K-342, K-346.

### A2. MDN — `runtime.sendMessage()`
- **Title:** `runtime.sendMessage()`
- **Authors:** MDN contributors (Mozilla)
- **Year:** Living documentation (page last updated ~11 days before the search crawl, i.e. late Nov 2026)
- **URL:** https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/runtime/sendMessage
- **Verification:** `SEARCH` — verified through search results/snippets only; the
  full MDN page was NOT opened in this session.
- **What it proves / defines:** Sends a single message to listeners within your
  extension, or to a different extension if `extensionId` is given. If
  `extensionId` is omitted the message goes to your own extension and
  `runtime.onMessage` fires in each page in your extension except the sending
  frame. If `extensionId` is given, `runtime.onMessageExternal` fires in the other
  extension. By default an extension can exchange messages with itself and any
  other extension (by ID); the `externally_connectable` manifest key can limit
  communication to specific extensions. Extensions cannot send messages to content
  scripts with this method — use `tabs.sendMessage`. The message is any value
  that can be structured-clone serialized. The `options.includeTlsChannelId`
  option (Chromium only) passes the TLS channel ID into
  `runtime.onMessageExternal`. Argument-count disambiguation rules are documented
  (1 arg = internal message; 2 args = (message, options) or (extensionId,
  message); 3 args = (extensionId, message, options)).
- **Taint / source / sink / propagation model:** Communication model. Source: any
  extension context calling `sendMessage`, optionally naming a foreign extension
  by ID. Sink: `onMessage` (internal) or `onMessageExternal` (cross-extension).
  Propagation: structured clone. The extensionId argument is the addressing
  primitive — a sender that takes the extensionId from untrusted input is the
  analogue of a postMessage sender taking `targetOrigin` from the URL (K-213).
- **Guard definitions:** `externally_connectable` (manifest) limits which extensions
  may message you; without it, any extension that knows your ID can message you.
  No per-message origin/targetOrigin parameter exists.
- **Pattern taught:**
  - Cross-extension `sendMessage(extensionId, …)` is a sender whose destination
    is an ID string — audit where that ID comes from exactly as you audit
    `targetOrigin` (K-213 analogue).
  - The internal/external split (`onMessage` vs `onMessageExternal`) is a
    topology fact a listener inventory must preserve: external traffic can never
    be mistaken for internal traffic *if* the two events are kept separate, and
    is silently conflated if a codebase funnels both into one handler.
  - **Knowledge:** proposed K-343 (with A3); duplicate note: the "URL chooses
    targetOrigin" shape is already K-213 — the extension-ID variant is the new
    part, not the shape itself.

### A3. `externally_connectable` + `onMessageExternal` — Chrome docs and MV3 guides
- **Title:** (a) Chrome MV2 "Stay secure" — Externally connectable; (b) MV3 Extension
  Dev Hub — "Protecting Extension Messages from Web Pages"; (c) MV3 Extension Dev
  Hub — "externally_connectable Matches and IDs"
- **Authors:** (a) Chrome for Developers; (b)/(c) MV3 Extension Dev Hub (community
  MV3 reference, no named author on the search snippet)
- **Year:** (a) MV2 doc, updated 2018-03-06 on the page; (b)/(c) current MV3 guides
  (last updated 67–81 days before the 2026-12-08 crawl)
- **URLs:** https://developer.chrome.google.cn/docs/extensions/mv2/security?hl=en&authuser=00 ;
  https://www.mv3-extension.com/manifest-v3-architecture-extension-lifecycle/extension-security-csp-hardening/protecting-extension-messages-from-web-pages/ ;
  https://www.mv3-extension.com/manifest-v3-architecture-extension-lifecycle/manifest-keys-reference/externally-connectable-matches-and-ids/
- **Verification:** `SEARCH` — verified through search results/snippets only; none
  of the three pages was opened end to end in this session.
- **What it proves / defines:** By default a web page cannot send a message to an
  extension. Declaring `externally_connectable` in the manifest opens a door:
  `"matches"` lists the web origins that may call
  `chrome.runtime.sendMessage(extensionId, message)` / `connect(extensionId)`,
  and `"ids"` lists the extensions that may do so. Messages arrive on the
  separate events `runtime.onMessageExternal` / `onConnectExternal` — never on
  the internal `onMessage` — so external traffic cannot be mistaken for a message
  from the extension's own content scripts. Each message carries a `sender`
  (`MessageSender`) with the page's `url` and `origin` (or the sending
  extension's `id`). Chrome rejects `<all_urls>`, `*://*/*` and patterns such as
  `https://*.com/*` in `matches` (a specific second-level domain is required).
  Declaring the key at all removes the default "any extension may message me"
  behaviour — `ids` must then be listed explicitly. `chrome.runtime` exists on a
  web page only when at least one installed extension lists that page in
  `externally_connectable`. Chrome's own MV2 security doc says: register for
  `onMessageExternal` only if external communication is expected, and always
  validate that the sender matches a trusted source (`sender.id ===
  kFriendlyExtensionId`); even internal `onMessage` messages "should be
  scrutinized to ensure the MessageSender is not from a compromised content
  script", and all inputs should be sanitized "even from the extension itself
  and approved sources".
- **Taint / source / sink / propagation model:** Communication model with a
  manifest-level allowlist as the first hop. Sources: listed web origins and
  listed extension IDs. Sinks: `onMessageExternal` / `onConnectExternal`
  listeners in the service worker. Propagation: browser-enforced allowlist at
  delivery time, then the `sender` object (browser-set, not spoofable from the
  message body) into the handler. The manifest is a *static* guard; the handler
  check is a *dynamic* guard; the guides insist on both (defence in depth —
  the in-code check protects against a future manifest edit that broadens the
  list).
- **Guard definitions:** (1) Manifest: narrow `matches` (exact origins, never a
  broad wildcard) and explicit `ids` (never `"*"`). (2) Handler: exact-match
  `sender.origin` against an allowlist `Set` (`ALLOWED.has(sender.origin)`),
  or `sender.id` against a known extension ID; `sender.url` includes the path
  and is easy to match too loosely — prefer `sender.origin`, or compare
  `new URL(sender.url).origin`. (3) Message-shape: an explicit allowlist of
  message `type` verbs with validated fields; never expose operations such as
  "fetch this URL" or "run this in a tab" to external callers. A compromised or
  XSS-vulnerable page on an allowed origin can send anything the page can, so
  the origin check bounds *who*, not *what*.
- **Pattern taught:**
  - `externally_connectable` is the extension world's `targetOrigin` allowlist,
    but declared in the manifest (static, install-time) rather than per call.
    Audit it as a guard: broad `matches` / `"ids": ["*"]` is the analogue of
    `postMessage(msg, "*")`.
  - `sender.origin` / `sender.id` exact-match is the extension analogue of
    `event.origin === <exact>` (K-102 / K-119). `sender.url` prefix/substring
    matching is the analogue of `origin.indexOf/includes` PARTIAL checks
    (K-118, K-022) — same taxonomy, different field name.
  - Separate events for external traffic is a topology guard: a single handler
    serving both `onMessage` and `onMessageExternal` collapses the trust
    boundary. A detector must keep the two listener kinds distinct.
  - **Knowledge:** proposed K-343.

### A4. Content-script ↔ background messaging and the `window.postMessage` bridge (React/Vue devtools, Snyk 2023)
- **Title:** "Exploring WebExtension security vulnerabilities in React Developer
  Tools and Vue.js devtools" (Snyk, 2023); summarised in Safeguard, "React & Vue
  DevTools Browser Extension Vulnerabilities"
- **Authors:** Snyk security researchers (original); Safeguard summary (secondary)
- **Year:** 2023 (disclosed 19–23 Oct 2023; CVE-2023-5654 React, CVE-2023-5718 Vue)
- **URLs:** https://DEV.to/snyk/exploring-webextension-security-vulnerabilities-in-react-developer-tools-and-vuejs-devtools-38j4 ;
  https://safeguard.sh/resources/blog/webextension-vulnerabilities-in-react-devtools-and-vuejs-devtools
- **Verification:** `SEARCH` — verified through search results/snippets only.
- **What it proves / defines:** WebExtension architecture deliberately isolates
  privilege: only background pages have access to sensitive APIs and cannot
  directly access page content/DOM; content scripts can access page content but
  have limited API access; `manifest.json` defines components and permissions.
  The failure mode is the bridge between them. React Developer Tools (4M+
  Chrome users) registered `window.addEventListener('message', …)` in a content
  script that accepted a `fetch-file-with-cache` event from ANY web page and used
  the URL inside the message to trigger an unvalidated `fetch()` from the
  extension's privileged context — no origin verification, no URL sanitisation
  (CVE-2023-5654, CWE-862 Improper Authorization, CVSS ~6.5–7.0). Any visited
  website could post a crafted message and force arbitrary outbound requests
  (click-fraud / request-flood abuse). Fix in 4.28.4 removed the vulnerable
  branch entirely rather than sanitising it. Vue.js devtools (1M+ users) had the
  parallel flaw: its postMessage handler sent base64 screenshot data back to
  whichever listener had registered, without confirming the requester was the
  extension's own trusted UI — a malicious page embedding an iframe to a
  sensitive target (local file, internal admin panel, staging URL) could receive
  the screenshot (CVE-2023-5718, CVSS 4.3). Snyk's three research areas were:
  (1) unverified external messages, (2) forwarding unverified external messages
  to the background page (indirect privileged-API access), (3) unauthorized
  access to page-capture APIs.
- **Taint / source / sink / propagation model:** Taint model, two hops.
  Source: any web page / any frame on the page (for the `window.postMessage`
  bridge) — i.e. fully attacker-controlled. Hop 1: content script listener
  (`window.addEventListener('message')`) receives `event.data` with no
  `event.origin` check. Hop 2: content script forwards the payload via
  `chrome.runtime.sendMessage` to the background service worker. Sink: the
  privileged API in the background (`fetch()` of an attacker URL; `tabs.captureVisibleTab`-style screenshot return). The content script is the
  *confused deputy*: it is the extension's code, but the data it forwards came
  from a page the extension does not control. Chrome's own docs (see A1/A3)
  state content scripts are less trustworthy than the service worker for exactly
  this reason.
- **Guard definitions:** (1) In the content-script bridge: check `event.origin`
  against the expected origin (`e.origin !== EXPECTED_ORIGIN` return) AND an
  explicit allowlist of message verbs (`PAGE_ALLOWED.has(msg.type)`), and
  sanitise the payload before forwarding — the MV3 guide's bridge pattern
  (A3, source b). (2) In the background: check `sender` (`sender.id ===
  chrome.runtime.id`; `!!sender.tab` distinguishes a content-script sender from
  an extension-page sender) and require privileged operations to be reachable
  only from the extension's own pages, never from a content script on an
  arbitrary site. (3) Treat every message reaching the background as untrusted
  input, "the way a server treats a request body".
- **Pattern taught:**
  - A content script that relays `window.postMessage` into
    `chrome.runtime.sendMessage` is a PUBLIC API: nothing distinguishes the
    extension's own page script from any other script on that page. This is the
    extension instance of K-214 (postMessage has no confidentiality against
    in-page listeners) and of K-140 (an origin-trusted gadget that forwards
    attacker-controlled parameters is a relay) — but the *bridge* shape
    (web → content script → background → privileged API) is new as a
    two-hop taint chain with a trust-boundary crossing in the middle.
  - The fix shape matters: React removed the branch rather than sanitising the
    URL — a detector should treat "unvalidated URL from a bridged message
    reaches `fetch()`" as the finding, not ask whether a sanitiser exists.
  - **Knowledge:** proposed K-344, K-345. Duplicate note: the "forwarding
    gadget / relay" shape overlaps K-140; the new part is the
    content-script-bridge topology and the `sender.tab` discriminator.

### A5. SiderAI / MaxAI — "Spyder" / "MaXSS" content-script forwarding flaws (2026)
- **Title:** SiderAI and MaxAI Chrome Extension Flaws: Detection & IOCs
  (Threadlinqs Intelligence, TL-2026-0870)
- **Authors:** Threadlinqs Intelligence (vendor detection writeup)
- **Year:** 2026 (detection rules dated 2026-06-19)
- **URL:** https://intel.threadlinqs.com/threat/TL-2026-0870
- **Verification:** `SEARCH` — verified through search results/snippets only;
  vendor detection page, not a primary disclosure; treat the CVE/weakness
  mapping as the vendor's, not independently verified here.
- **What it proves / defines:** The same bridge primitive as A4, in 2026 MV3
  extensions: a Manifest V3 content script accepts a `window.postMessage` /
  page-injected DOM message from an untrusted web origin and forwards it to
  the privileged background service worker via `chrome.runtime.sendMessage`
  with no sender/origin validation (CWE-20, CWE-346, CWE-940, CWE-863 in the
  vendor's mapping). Detection keys on a content-script forward event marked
  `validated=false`, or a message origin that is an arbitrary web page rather
  than the extension's own context; tuning advice is to scope to the two
  known-vulnerable extension IDs first, then expand to any extension
  forwarding unvalidated messages. Further vendor-listed post-exploitation
  behaviours (synthetic click/keystroke injection, hidden tabs to authenticated
  services, AI conversation memory / session-token exfiltration) are listed
  on the page but were not verified in this harvest.
- **Taint / source / sink / propagation model:** Same two-hop model as A4:
  web page → content script (unvalidated) → `runtime.sendMessage` →
  background service worker → privileged action, with no validation at either
  hop. The vendor's detection primitive is itself instructive: the *absence*
  of a validation event on the forward is the signal.
- **Guard definitions:** As A4: validate sender/origin at the bridge, validate
  at the background (`sender` check), allowlist verbs. The vendor's tuning
  note is a guard in the negative: extensions that legitimately relay
  same-origin in-page widget messages can emit `validated=false` through
  incomplete instrumentation — i.e. "forward exists" alone is not the
  finding; "forward of an unvalidated cross-origin message to a privileged
  sink" is.
- **Pattern taught:**
  - The A4 bridge flaw is not a 2023 one-off: the same primitive recurs in
    2026 MV3 extensions, so a detector must treat the bridge as a standing
    pattern class, not a CVE list.
  - Detection heuristic worth encoding: a `runtime.sendMessage` call site
    inside a content script whose message object is derived from a
    `window` `message` event with no intervening origin/type check is a
    candidate relay — the taint hop is content-script-local, the sink is
    the background listener it reaches.
  - **Knowledge:** proposed K-344 (shared with A4); no separate ID — A5 is
    corroboration of K-344, not a distinct pattern.

### A6. OpenAI Atlas — overly permissive extension origin allowlist (CVE-2026-11326)
- **Title:** CVE-2026-11326 (OpenAI Atlas) — Valters IT Hub assessment
- **Authors:** Valters IT Hub (secondary aggregator; CNA is the primary source,
  not read here)
- **Year:** 2026 (assessment fixed 2026-06-05; CVE year 2026)
- **URL:** http://valtersit.com/cve/CVE-2026-11326/
- **Verification:** `SEARCH` — verified through search results/snippets only,
  from a secondary aggregator; patch confidence is the aggregator's own
  "2/4 (claimed by the CNA, not independently verified)". Treat all specifics
  as aggregator-reported, not primary-verified.
- **What it proves / defines:** OpenAI Atlas (a browser extension layer)
  exposed privileged browser APIs (`chrome.history`, `chrome.tabs`) to web
  content, intended for `*.chatgpt.com`. The flaw was an overly permissive
  origin allowlist: the extension registered the APIs against `*.openai.com`,
  a wildcard that includes subdomains hosting untrusted user-generated
  content, notably `forum.openai.com` (CWE-284 Improper Access Control, CVSS
  6.0 Medium in the aggregator's report). An attacker achieving XSS on
  `forum.openai.com` could invoke the exposed APIs via the extension's
  content-script bridge / injected messaging interface to read browsing
  history and open/close tabs. Fix (1.2025.288.15) narrows the scope from
  `*.openai.com` to `*.chatgpt.com`.
- **Taint / source / sink / propagation model:** Allowlist model, not a message
  taint model. Source: XSS on a subdomain inside a wildcard allowlist.
  Propagation: the allowlist check (`host_permissions` / origin-matching regex
  accepting any subdomain terminating in `.openai.com`) admits the hostile
  subdomain as "trusted". Sink: privileged extension APIs.
- **Guard definitions:** Exact-origin allowlists, never a registrable-domain
  wildcard, for privileged-API exposure. The fix is a narrowing, not a new
  check — the guard *shape* was present, its *scope* was wrong.
- **Pattern taught:**
  - A wildcard subdomain allowlist (`*.example.com`) is the extension analogue
    of the unanchored-regex / hostname-only origin checks (K-005, K-001):
    a subdomain that hosts user-generated content is attacker-controlled
    content on a "trusted" origin (cf. K-216 trusted-origin-hostile-content).
  - For a detector: an `externally_connectable` `matches` entry or a
    host-permission / origin-regex containing `*.` over a domain that also
    hosts UGC is a finding even when the check itself is exact-match-shaped.
  - **Knowledge:** proposed K-345 is the message-shape side; the allowlist
    scope here is folded into K-343's guard note, not a separate ID.
    Duplicate note: the underlying shape (wildcard ≈ unanchored) is K-005;
    the new part is the extension-allowlist + UGC-subdomain instance.

---

## B. XS-Leaks — the xsleaks.dev taxonomy (observation channels)

### B1. XS-Leaks Wiki — Browser Side Channels (xsleaks/xsleaks wiki)
- **Title:** Browser Side Channels (XS-Leaks Wiki)
- **Authors:** XS-Leaks project contributors (community wiki; no single named author)
- **Year:** Living wiki (refreshed articles point to the new wiki at xsleaks.dev;
  content spans the original 2020-era wiki to the refresh)
- **URL:** https://github.com/xsleaks/xsleaks/wiki/Browser-Side-Channels
- **Verification:** `PARTIAL` — opened, lines 0–431 of 599 read; lines 432–599
  (location-hash navigations tail, and any sections after it) were NOT read in
  this session (further `browser_open` calls returned 429). The refreshed
  xsleaks.dev articles linked from this page were not opened either.
- **What it proves / defines:** The canonical statement that the same-origin
  policy blocks *reading* cross-origin responses but leaves a set of
  cross-origin-observable behaviours open, each yielding (typically) one bit
  of victim state per probe. Well-known DOM APIs: **Frame Count** —
  `window.length` / `win.frames.length` is readable across origins for any
  window reference (iframe, opener, `window.open()`); pages render different
  frame counts in different states, and continuously recording the count over
  time can reveal loading milestones / anomalies even when two states share
  the same final count. **History Length** — `history.length` reveals whether
  a cross-origin page performed navigations (`pushState` or normal
  navigations / javascript: / meta-refresh redirects); useful where a page
  cannot be iframed (if it can, counting `onload` firings is the equivalent).
  **Error Events** — most elements loading subresources fire `onerror` on
  response errors (500/404) and parse errors; abused (1) to check whether a
  user has access to a specific resource, (2) to check whether a user loaded
  a resource in the past (force an HTTP error unless the resource is cached).
  **Cache and Error Events** — force an error on a non-cached fetch (WAF false
  positive, or an overlong `Referer` via `history.replaceState(1,1,Array(16e3))`
  exceeding the server's request-size limit); if the subresource loads without
  error it *must* have come from cache, otherwise from the network. **CSP
  Violation Events** — the `securitypolicyviolation` event object includes
  `blockedURI`; a CSP on the attacker page can learn which domain a
  cross-origin page redirects to. **Media Size** — images/videos/audio expose
  size (images) and duration (video/audio). **Timing** — two factors: a
  consequence to observe in another window/origin, and a mechanism to measure
  time (`performance.now()`, `SharedArrayBuffer`, others); browsers limit
  cross-origin information and timer accuracy as mitigations. Request timing
  (`fetch` + `performance.now()` around it) is mitigated by SameSite=Strict
  cookies for GET and Lax for POST, but Lax is bypassable by timing navigation
  requests. Cross-document request timing (Chrome): the number of HTTP
  requests made by another window can be computed from the network/socket
  pool — exhaust all sockets but one with 255 slow fetches, redirect
  `window.opener` to the target, and time a looped `fetch('//attacker.com')`.
  Frame timing: wait for all subresources; `onload`/`onerror` counts reveal
  how many navigations happened inside the iframe (X-Frame-Options pages
  only expose the network request). Cross-window timing: `postMessage('','*')`
  ping-pong plus a same-origin probe (`w.document.cookie` in try/catch) to
  detect when a cross-origin window finishes loading; COOP is the future
  mitigation. JavaScript execution timing: single-threaded browsers leak
  cross-origin JS run time through the shared event loop; Chrome's
  per-site processes require a service-worker navigation-timing trick instead.
  **Size** — response size via the Cache API + quota (browsers add random
  noise: Firefox up to 100 kB, accuracy to 20 kB; Chrome up to ~14,431 kB),
  cache timing (time `cache.put` of a cloned response), and historically Flash.
  **XSS Filters** — triggering and detecting an XSS-filter false positive in
  blocking mode reveals the presence of specific elements (page + subresources
  blocked, making all side channels more obvious); location-hash navigations
  are one detection method.
- **Taint / source / sink / propagation model:** Leak / oracle model, not a
  taint model. Source: the victim's private state on the target origin
  (logged-in or not, search results or not, resource exists or not, resource
  cached or not). Inclusion: the attacker page causes the browser to request
  the target with the victim's cookies (embed as `<script>`/`<img>`/`<iframe>`,
  open as a window, navigate to it). Observable (sink): a browser-exposed
  cross-origin value — `window.length`, `history.length`, `load` vs `error`,
  `securitypolicyviolation.blockedURI`, media `naturalWidth`/`duration`,
  elapsed time, cache-quota delta. Propagation: one bit per probe; chaining
  probes (e.g. one per character, XS-Search) exfiltrates strings. No response
  body is ever read.
- **Guard definitions:** Per family, as documented in the wiki and the
  defences table: SameSite cookies (Strict for GET timing, Lax insufficient
  for navigation timing); COOP (`same-origin` severs the opener reference
  used by cross-window timing / frame counting on popups); Framing
  Protections (`X-Frame-Options` / CSP `frame-ancestors`) against iframing;
  CORB/CORP against size/error channels; cache partitioning (per-origin
  cache storage) against cache probing; `Cache-Control: no-store` and
  unguessable per-user resource URLs against cache/error oracles. No single
  header closes every family.
- **Pattern taught (mapping to postMessage listener detection):**
  - Every XS-Leak is a *receiver-side* observation channel: the attacker never
    needs a listener on the victim — the browser delivers the bit. A
    postMessage audit that only inventories listeners misses these: the
    complementary inventory is "which cross-origin-observable values does
    this page expose, and does the value depend on auth state?".
  - The oracle triple — state-dependent difference + cross-site inclusion +
    observable channel — is a reusable detection template: any endpoint whose
    response (status / frame count / timing / redirect) varies with the
    victim's session is a candidate oracle, whatever the channel.
  - `window.open()` + `win.length` and `history.length` are the window-handle
    analogues of a postMessage `event.source` reference: retaining a window
    reference is retaining an observation channel. COOP severs it, as
    `targetOrigin` restricts a send.
  - **Knowledge:** proposed K-347, K-348, K-349, K-350, K-351, K-352.
    Duplicate note: COOP-severs-opener is already K-133 (headers as
    environmental controls) — K-352 cites it, does not re-propose it.

### B2. XS-Leaks Wiki (xsleaks.dev) — ID Attribute
- **Title:** ID Attribute (XS-Leaks Wiki)
- **Authors:** XS-Leaks project contributors
- **Year:** 2020-10-01 (article date on the page)
- **URL:** https://xsleaks.dev/docs/attacks/id-attribute/
- **Verification:** `SEARCH` — verified through search results/snippets only;
  the xsleaks.dev page itself was NOT opened in this session.
- **What it proves / defines:** Cross-origin sites can determine whether a
  given `id` is set anywhere on a page by leveraging the `focus` event and
  URL fragments. Loading `https://example.com/foo#bar` makes the browser
  attempt to scroll to the element with `id="bar"`; if such a focusable
  element exists, the `focus` event fires, detectable cross-origin by loading
  the URL in an iframe and watching the parent's `onblur` (focus lost ⇒ a
  focusable element with that ID exists). `blur` is the same signal. Case
  scenarios: a bank that used a short numeric OTP as the `id` of a button
  showing the PIN (brute-forceable per digit/option, then account compromise);
  a web app using predefined `id`s for premium status / gender, leaking
  account information by ID presence. Defences table (as of the page):
  Document Policies, SameSite (Lax), COOP, Framing Protections, Isolation
  Policies — with COOP marked not effective for this family and Framing
  Protections effective. Note on the page: the technique "doesn't seem to
  work in Firefox".
- **Taint / source / sink / propagation model:** Leak model. Source: the
  presence (and value) of an `id` attribute on the victim page, which may
  itself encode a secret (OTP) or a state (premium). Inclusion: iframe load
  with a `#fragment`. Observable: parent-window `blur`/`focus` events.
  Propagation: one bit per guessed ID; brute-forcing the ID space
  exfiltrates the value.
- **Guard definitions:** Framing Protections (prevent the iframe load);
  SameSite cookies (Lax) so the framed page does not render the
  authenticated state; never put secrets or state in `id` attributes of
  focusable elements; Document Policies / isolation policies as listed.
- **Pattern taught:**
  - Fragment navigation is an oracle: any browser behaviour that reacts to
    `#fragment` (scroll, focus) converts "element exists" into an
    observable event. For an OAuth auditor: a callback / login page that
    renders state-dependent focusable IDs (or, by extension, state-dependent
    scroll targets) leaks that state to any site that can frame it.
  - The OTP-as-ID case is the cleanest "identifier is the secret" instance:
    the leak needs no timing and no error — the DOM itself is the oracle.
  - **Knowledge:** proposed K-353 (with B5 scroll variants).

### B3. XS-Leaks guides — secondary syntheses (NHI Mgmt Group; Safeguard; Kayssel)
- **Title:** (a) "XS-Leaks Guide: Cross-Site Leaks and Browser Defences"
  (nhimg.org); (b) "XS-Leaks Explained: Techniques and Defenses"
  (safeguard.sh); (c) "XS-Leaks: Turning the Browser Into a Side Channel"
  (kayssel.com, issue 62)
- **Authors:** (a) NHI Mgmt Group, ed. Lalit Choda; (b) Safeguard; (c) Kayssel
- **Year:** 2026 (all three crawled/updated in 2026; (a) updated 27 Oct 2026)
- **URLs:** https://nhimg.org/xs-leaks-guide ;
  https://safeguard.sh/resources/blog/xs-leaks-explained-and-defenses ;
  https://www.kayssel.com/newsletter/issue-62/
- **Verification:** `SEARCH` — verified through search results/snippets only.
- **What it proves / defines:** All three agree on the same three-ingredient
  model (see B1) and the same family table: error events (load vs error ⇒
  logged-in state / whether a user ID or private URL exists; defences: Fetch
  Metadata resource isolation, SameSite cookies, CORP, unguessable tokens in
  sensitive URLs); frame counting (`window.length` on a framed/opened page ⇒
  whether a search returned results / page state; defences: COOP
  `same-origin`, `frame-ancestors`, X-Frame-Options); cache probing (load
  time / cache state of a resource only some users fetch ⇒ visited pages,
  role-specific assets; defences: per-user unguessable URLs,
  `Cache-Control: no-store`, browser cache partitioning); timing (request /
  render duration ⇒ size or existence of search results; defences: resource
  isolation, constant-shape responses for sensitive queries). XS-Search is
  named as the search-feature specialisation, and CAPEC-462 (Cross-Domain
  Search Timing) is cited. The guides stress the distinctions: XS-Leaks differ
  from XSS (no script executes in the victim origin) and from CSRF (no state
  change — observation only). XSinator (RUB-NDS) is cited as the browser test
  suite and AutoLeak as the DOM-graph-diffing finder. The Kayssel piece adds
  the socket-pool timer and the Google cache-probe case as its worked examples.
- **Taint / source / sink / propagation model:** Same oracle model as B1.
  The guides' contribution is the *defence-to-family mapping* (which header /
  cookie attribute closes which door) and the severity framing: XS-Search
  enumerating private documents and timing oracles inferring email/ID are
  High (7–8); frame-count login-state and error-event user-existence are
  Medium (4–6) in the Tessl/XS-Leaks severity table surfaced in search.
- **Guard definitions:** SameSite cookies; COOP; CORP; Fetch Metadata;
  `frame-ancestors` / X-Frame-Options; `Cache-Control: no-store`; unguessable
  tokens in sensitive URLs; constant-shape responses. "No single header closes
  every XS-Leak variant" (Safeguard, quoting xsleaks.dev defence docs).
- **Pattern taught:**
  - For the platform: the defence mapping is a *checklist* a detector can
    emit alongside a leak candidate — "oracle candidate + which defences are
    absent" is a stronger finding than the oracle alone.
  - XS-Search is the query-shaped XS-Leak: any search endpoint whose result
    set changes frame count / timing / error behaviour is an oracle keyed by
    the query string — the same shape as an OAuth `code`/`state` in a URL
    being observable through a side channel rather than read directly.
  - **Knowledge:** proposed K-347 (oracle triple, shared with B1). No
    separate ID — B3 is corroboration and the defence mapping, not a new
    leak family.

### B4. PayloadsAllTheThings — XS-Leak (known-oracles catalogue)
- **Title:** XS-Leak — Payloads All The Things
- **Authors:** Swissky and contributors (community catalogue, MIT)
- **Year:** Living catalogue (data as of 7 Dec 2026 in the mirror surfaced in search)
- **URL:** https://swisskyrepo.github.io/PayloadsAllTheThings/XS-Leak/
- **Verification:** `SEARCH` — verified through search results/snippets only.
- **What it proves / defines:** A catalogue of named oracles, each a
  (browser behaviour → leaked bit) pair. Attack primitives table: Timing →
  resource size/complexity; Frame count → content differences; Errors →
  access-control decisions; Cache → previous visits; Navigation → auth
  state; Rendering → text length. Known oracles listed (as surfaced): Cache
  Leak (CORS), Cache Leak (POST), ContentDocument X-Frame Leak, COOP Leak,
  CORB Leak, CORP Leak, CORS Error Leak (leak redirect target URL with CORS
  error), CSP Directive Leak, CSP Redirect Detection, CSP Violation Leak
  (leak cross-origin redirect target with CSP violation event), CSS Property
  Leak (leak CSS rules with `getComputedStyle`), Disk cache grooming, Event
  Handler Leak (Object / Script / Stylesheet), Frame Count Leak, Id
  Attribute Leak (onblur), MediaError Leak (status codes via MediaError
  message), Performance API Error Leak, Style Reload Error Leak, and others
  in the full list. Tools: RUB-NDS xsinator.com (browser test suite) and
  AutoLeak (find XS-Leaks by diffing DOM graphs in two states). Labs and
  references are linked on the page.
- **Taint / source / sink / propagation model:** Oracle catalogue — each
  entry is one (inclusion method, observable) pair over the same B1 model.
  The catalogue's value is coverage: it shows the leak surface is not five
  families but dozens of named behaviours, including header leaks (COOP /
  CORB / CORP / CSP directive presence is itself observable) and API leaks
  (Performance API, MediaError).
- **Guard definitions:** Per-oracle, as in B1/B3; the catalogue itself does
  not add a unified guard — its point is that each oracle needs its own
  closing header/policy.
- **Pattern taught:**
  - *Header presence is observable.* A detector should treat response
    headers (COOP, CORP, CORB, CSP directives) as leakable state, not just
    as defences: the absence/presence of a header on an auth-dependent
    endpoint is a bit.
  - *Error objects are oracles.* `MediaError.message`, Performance API error
    entries, and CORS error text can carry status/redirect information —
    any error surface that varies with auth state is a candidate, including
    ones no listener inventory would find.
  - AutoLeak's method (diff DOM graphs in two states) is a detection
    template for the platform: compare the cross-origin-observable surface
    of a page in logged-in vs logged-out state; any difference is a leak
    candidate.
  - **Knowledge:** proposed K-352 (header/error oracles folded in). No
    separate ID for the catalogue as a whole.

### B5. Scroll-into-view XS-Leak — tyage (2026, new variant)
- **Title:** "An XS-Leak to read cross-origin text through scroll-into-view"
- **Authors:** tyage (blog.tyage.net)
- **Year:** 2026 (post dated 2026-10-30 in the URL; challenge created for
  IERAE CTF 2026 FINAL)
- **URL:** https://blog.tyage.net/post/2026/2026-10-30-scroll-into-view-xs-leak/
- **Verification:** `SEARCH` — verified through search results/snippets only.
  The author states the technique is, to their knowledge, new; it was not
  independently verified here and is reported as the author's claim.
- **What it proves / defines:** A (claimed new) XS-Leak that measures the size
  of elements rendered inside a cross-origin iframe and ultimately recovers
  text rendered inside it, in Chrome 156.0.8078.80, for sites that can be
  embedded. Mechanism: when an off-screen element receives focus, Chrome
  scrolls the page to bring it into view (scroll-into-view), and that scroll
  *propagates across origins to the parent frame* — the attacker parent
  frame scrolls, and by reading its own `scrollY` the attacker learns where
  the focused element inside the child iframe is. The final scroll offset
  depends not only on the element's coordinates but on its height and width:
  already-visible ⇒ no scroll; partially visible and too tall ⇒ top edge
  aligned; partially visible and fits ⇒ bottom edge aligned
  (`scrollY = Y + H − V`); off-screen ⇒ centred (`scrollY = Y + (H − V)/2`).
  With a known Y and a small viewport V, the off-screen case makes `scrollY`
  a function of the element height H — recovering height, and (by the same
  argument) width, hence text length / content. Related fragment attacks in
  the same family: Scroll-to-Text Fragment (`#:~:text=`), detectable via
  `IntersectionObserver`, lazy-loaded images (cache probing), and focus
  events; the deepwiki summary of the xsleaks wiki's scroll/fragment pages
  is the secondary source for the STTF detection table.
- **Taint / source / sink / propagation model:** Leak model. Source: the
  rendered size (hence text) of an element in the victim iframe. Inclusion:
  iframe embed + focus of the target element. Observable: the *attacker's
  own* `scrollY` — the leak crosses the boundary by moving the observer's
  viewport, not by reading the victim. Propagation: one size measurement per
  probe; repeated probes recover text.
- **Guard definitions:** Framing Protections (prevent the embed) are the
  primary defence; the author's post is a disclosure of a behaviour, not a
  defence guide. By analogy with B2: SameSite cookies so the framed page
  does not render authenticated content, and avoiding state-dependent
  focusable/scrollable elements on framable pages.
- **Pattern taught:**
  - The observable need not be a property *of* the victim window — it can
    be a property of the *attacker's own* window that the victim's layout
    moves (scroll propagation). A detector that only looks for reads of
    cross-origin properties (`win.length`, `history.length`) misses
    self-observable channels.
  - Scroll-to-text fragment (`#:~:text=`) is a text-presence oracle:
    "does this page contain this string" is answerable without reading the
    page — the fragment analogue of XS-Search.
  - **Knowledge:** proposed K-353 (with B2). Note: this is the newest
    (2026-10-30) and least-verified entry in this file — mark it as such
    when citing; do not present it as established wiki taxonomy.

### B6. XSinator / AutoLeak — XS-Leak tooling (RUB-NDS)
- **Title:** XSinator.com — "From a Formal Model to the Automatic Evaluation
  of Cross-Site Leaks in Web Browsers"; AutoLeak — "Find XS-Leaks in the
  browser by diffing DOM-Graphs in two states"
- **Authors:** RUB-NDS (Ruhr University Bochum, Network and Data Security group)
- **Year:** XSinator paper / suite (cited across B1–B4; no year verified in
  this session — do not cite one)
- **URLs:** https://xsinator.com/ (tool; URL as cited in B4 — NOT opened or
  verified in this session); AutoLeak repository as cited in B4
  (RUB-NDS/AutoLeak — exact URL not verified, do not cite a constructed URL)
- **Verification:** `UNVERIFIED` as a standalone source — known only through
  citations in B1–B4 (PayloadsAllTheThings tools section, Safeguard, and the
  xsleaks wiki's tooling references). Listed here so the gap is explicit,
  not claimed as read.
- **What it proves / defines (as cited):** XSinator is a browser test suite
  built from a formal model of cross-site leaks, used to evaluate which
  leaks each browser version exhibits. AutoLeak finds XS-Leaks by diffing
  DOM graphs of a page in two states (e.g. logged-in vs logged-out).
- **Taint / source / sink / propagation model:** N/A as a tool entry — the
  model is B1's oracle model; the tools operationalise it (formal-model →
  test suite; two-state DOM diff → candidate leaks).
- **Guard definitions:** N/A — tooling, not a guard definition.
- **Pattern taught:**
  - Two-state diffing is the detection method to copy: a leak is a
    *difference* in the cross-origin-observable surface between two auth
    states. A single-state scan cannot see it.
  - A formal model + per-browser test matrix is the right shape for
    "which leaks does this browser version still exhibit" — version-gated
    findings, not timeless ones (cf. B5, Chrome 156).
  - **Knowledge:** no new ID — the method is folded into K-347's detection
    note. Recorded here as `UNVERIFIED` so the coordinator knows it was
    not read.

---

## C. Storage / privacy APIs — where the token lives now

### C1. MDN — Storage Access API
- **Title:** Storage Access API
- **Authors:** MDN contributors (Mozilla)
- **Year:** Living documentation (read 2026-12-08)
- **URL:** https://developer.mozilla.org/en-US/docs/Web/API/Storage_Access_API
- **Verification:** `PARTIAL` — opened, lines 0–224 of 373 read; lines
  225–373 (security considerations, browser-specific variations, and the
  remainder of the header-sequence diagrams) were NOT read in this session
  (further `browser_open` calls returned 429).
- **What it proves / defines:** Embedded cross-site content can request
  unrestricted access to third-party (unpartitioned) cookies and unpartitioned
  state, frame by frame, via `Document.requestStorageAccess()`, and check
  whether it already has access via `Document.hasStorageAccess()`. The API
  is only needed for *unpartitioned* cookies — partitioned cookies (CHIPS)
  are sent by default and need no request. Flow: (1) `hasStorageAccess()`;
  (2) if not, `requestStorageAccess()` with transient activation (user
  gesture) to request the `storage-access` permission — Safari and Chrome
  prompt for embeds that have not previously received access; Firefox
  prompts only after an origin has requested access on more than a threshold
  number of sites; Chrome auto-grants (skips prompts) if embed and embedder
  are in the same Related Website Set; (3) grant/denial depends on security
  requirements (Permissions Policy `storage-access`, allowlists/blocklists,
  on-device classification, user settings, anti-clickjacking heuristics,
  user prompt). Once granted, a permission key is stored as
  `<top-level site, embedded site>` — e.g. embedder `embedder.com` + embed
  `locator.example.com` ⇒ key `<embedder.com, example.com>`, so any
  subdomain of `example.com` embedded in any page on `embedder.com` can
  then call `requestStorageAccess()` and have it fulfil automatically.
  (Older spec versions keyed by `<top-level site, embedded origin>`, so
  same-site cross-origin embeds did not match.) (4) Permission must be
  *activated* for each context: other tabs / other iframes on the page are
  blocked by default until they load and call `requestStorageAccess()`; if
  already granted, that call needs no transient activation and fulfils
  automatically. Exception: a same-origin navigation (reload) carries
  storage access over. (Older Safari per-page model: one embed's grant
  gave all same-site embeds access — noted as undesirable, since e.g.
  `shop.example.com` embedding `locator.users.com` would also expose
  `private.users.com` cookies.) (5) After activation the embed should
  reload itself; the browser re-requests with third-party cookies and the
  credentialed version loads. Third-party cookies are sent only with
  requests to the embed's exact origin; other origins in the same site must
  activate separately. Storage-access headers (`Sec-Fetch-Storage-Access`
  on requests; `Activate-Storage-Access: retry` / `load` on responses, with
  `Vary: Sec-Fetch-Storage-Access`) let the server activate an already-granted
  permission for a context (including passive resources such as images)
  without loading the resource first — but headers can never *grant* the
  permission; only `requestStorageAccess()` with transient activation can.
  `requestStorageAccess({types})` (newer shape, read in the
  `requestStorageAccess()` method page snippet) can request specific
  unpartitioned state — `cookies`, `sessionStorage`, `localStorage`,
  `indexedDB`, `locks` — returning a `StorageAccessHandle` when granted.
- **Taint / source / sink / propagation model:** Storage-access model, not a
  taint model. Source: the embed's unpartitioned cookies / storage (the
  first-party state it would have at top level). Gate: the permission key
  `<top-level site, embedded site>` + per-context activation. Sink: any
  `document.cookie` / storage read in the embed after activation, and any
  credentialed request the embed then makes. Propagation: grant ⇒ activate
  per context ⇒ reload ⇒ credentialed load. Without activation the embed
  sees an empty cookie jar — a *silent* empty read, not an error, so code
  must check `hasStorageAccess()` before trusting a cookie read.
- **Guard definitions:** Transient activation (user gesture) for the first
  grant; Permissions Policy `storage-access`; per-context activation (a
  grant is not a global switch); site-scoped (not origin-scoped) permission
  keys; the header flow cannot grant, only activate. Sandboxed iframes need
  `allow-storage-access-by-user-activation` (plus `allow-scripts` and
  `allow-same-origin`) for the API to succeed.
- **Pattern taught (mapping to postMessage listener detection):**
  - A token read from `document.cookie` / `localStorage` inside a
    cross-site iframe is *partition-qualified*: the same read returns the
    unpartitioned token, a partitioned token, or an empty jar depending on
    grant + activation state. A taint source "storage read" without the
    (top-level site, embedded site, activated?) triple is underspecified.
  - The SAA grant key is a *pair* — the same shape as CHIPS' double key
    (C2) and partitioning's double key (C6). Treat "which pair is this
    storage access under" as part of the source identity.
  - Silent empty reads are a correctness trap for detectors: "cookie read
    returned empty" is not "no token stored" — it may be "no grant".
  - **Knowledge:** proposed K-354. Duplicate note: storage taint surviving
    a write/read round-trip is already K-120 — K-354 is the *access-gate*
    on that round-trip, not the round-trip itself.

### C2. Privacy Sandbox — Cookies Having Independent Partitioned State (CHIPS)
- **Title:** Cookies Having Independent Partitioned State (CHIPS)
- **Authors:** Privacy Sandbox team (Google; no named individual author on the page)
- **Year:** Page updated 2023-12-15; feature supported by default in Chrome 114+ (origin trial Chrome 100–116)
- **URL:** https://privacysandbox.google.com/cookies/chips
- **Verification:** `FULL` — opened and read end to end, 310 lines, 2026-12-08.
- **What it proves / defines:** CHIPS lets a developer opt a cookie into
  partitioned storage with a separate cookie jar per top-level site, via a
  new `Partitioned` attribute: `Set-Cookie: __Host-name=value; Secure; Path=/;
  SameSite=None; Partitioned;`. A partitioned cookie is tied to the
  top-level site where it was set and cannot be accessed from elsewhere: site
  C embedded in site A sets a cookie in the jar for (C, A); embedded in site
  B it gets a different jar; visiting C as a top-level site, the partitioned
  cookie set under A is not sent either. CHIPS, the Storage Access API, and
  Related Website Sets are stated to be the only ways to read/write cookies
  from cross-site contexts (iframes) when third-party cookies are blocked.
  Cookies are historically keyed on the host key alone (`"support.chat.example"`);
  under CHIPS a partitioned cookie is double-keyed on host key + partition
  key, where the partition key is the site (scheme + registrable domain) of
  the top-level URL at the start of the request that set the cookie —
  key `{("support.chat.example"), ("https", "retail.example")}`. The browser
  sends a partitioned cookie only in requests whose partition key matches.
  Security: partitioned cookies must be set with `Secure`; `__Host-` prefix
  is recommended to bind to the hostname. Use cases: third-party chat/map/
  payment embeds, subresource CDN load balancing, headless CMS, sandbox
  domains serving untrusted user content (e.g. googleusercontent.com), CDNs
  gating assets on first-party auth state, front-end frameworks relying on
  remote APIs using cookies, embedded ads with per-publisher state. Why
  opt-in: Firefox partitioned all third-party cookies by default (ETP Strict
  / private browsing) and Safari tried heuristic partitioning then blocked
  them — both caused breakage/confusion because servers expected unpartitioned
  cookies; CHIPS' third-party opt-in avoids that. Alternatives: SAA + RWS
  where the *same* cookie must be available across multiple related sites;
  CHIPS where the service acts as an isolated component per site. RWS does
  not integrate with CHIPS partitioning.
- **Taint / source / sink / propagation model:** Double-key storage model.
  Source: a `Set-Cookie` with `Partitioned`. Storage key: (host key,
  partition key). Sink: any request / `document.cookie` read whose request
  partition key matches. Propagation: none across partitions — by design,
  the same cookie name under a different top-level site is a different
  cookie. A top-level visit to C sees the partitioned cookie set under C
  itself (partition key = C), not the one set under A.
- **Guard definitions:** `Partitioned` requires `Secure` (and in practice
  `SameSite=None` for cross-site sending); `__Host-` binds to the exact
  hostname. The guard is the keying itself — there is no per-read check for
  a developer to get wrong; the failure mode is *omitting* `Partitioned`
  (unpartitioned cookie, cross-site trackable / blocked) or *assuming* a
  partitioned cookie is shared (it is not — silent absence).
- **Pattern taught:**
  - "Cookie" is not one value: under CHIPS it is (name, host, partition).
    An OAuth session cookie set `Partitioned` in an IdP iframe embedded in
    RP-A is invisible to the same IdP iframe embedded in RP-B *and* to the
    IdP at top level. A detector that models cookies by (name, domain) only
    will conflate distinct sessions and miss "token present in partition A,
    absent in partition B" findings.
  - The opt-in shape matters: partitioning is not the default for cookies
    in Chrome — it is a per-cookie attribute. "Third-party cookies are
    partitioned" is false as a blanket claim; only `Partitioned` cookies are.
  - **Knowledge:** proposed K-355.

### C3. MDN — Cookies Having Independent Partitioned State (CHIPS)
- **Title:** Cookies Having Independent Partitioned State (CHIPS)
- **Authors:** MDN contributors (Mozilla)
- **Year:** Living documentation; Baseline 2025, "Newly available"
- **URL:** https://developer.mozilla.org/docs/Web/Privacy/Partitioned_cookies
- **Verification:** `SEARCH` — verified through search results/snippets only;
  the full MDN page was NOT opened in this session. (Note: the search result
  URL carried a `#browser_compatibility` fragment; the canonical page URL
  above is the same page without the fragment.)
- **What it proves / defines:** Same double-key definition as C2, with the
  MDN framing: without partitioning, a third-party cookie set when embedded
  in site A is readable when the same content is embedded in site B (host-key
  storage) — enabling cross-site tracking. With `Partitioned`, cookies are
  double-keyed by the setting origin *and* the top-level page origin, so they
  can only be read in the top-level-site context they were set on — blocking
  tracking while preserving legitimate per-site state (embedded maps, chat
  widgets, config for subresource CDN load balancing, headless CMS). Partition
  key is based on the site including scheme of the top-level URL. `Partitioned`
  requires `Secure`; `__Host-` prefix is recommended. Note on the page:
  CHIPS is similar to Firefox's state partitioning, which partitions cookie
  storage by default for third-party contexts.
- **Taint / source / sink / propagation model:** Same double-key model as C2.
- **Guard definitions:** Same as C2 (`Secure` required; `__Host-` recommended).
- **Pattern taught:** Corroborates C2 from an independent (Mozilla) source —
  the double-key definition is engine-independent, not a Chromeism. No
  separate pattern ID; C3 is corroboration of K-355.
- **Knowledge:** K-355 (shared with C2).

### C4. Privacy Sandbox — Private State Tokens
- **Title:** Private State Tokens
- **Authors:** Privacy Sandbox team (Google; no named individual author on the page)
- **Year:** Living documentation; origin trial Chrome 84–101 (now closed); page
  last updated ~407 days before the 2026-12-08 crawl
- **URL:** https://privacysandbox.google.com/protections/private-state-tokens?authuser=0
- **Verification:** `SEARCH` — the `browser_open` call for this URL returned
  429 and was NOT retried; verified through search results/snippets only.
  The companion developer guide
  (https://privacysandbox.google.com/protections/private-state-tokens/developer-guide)
  is likewise `SEARCH`-only.
- **What it proves / defines:** Private State Tokens (PST, formerly Trust
  Tokens) convey trust in a user's authenticity from one context to another
  to combat fraud / distinguish bots from real humans — without passive
  tracking. Roles: an **issuer** website issues tokens to a browser that
  shows it is trustworthy (continued account usage, a transaction, an
  acceptable reCAPTCHA score); a **redeemer** website confirms the user is
  not fake by checking for tokens from an issuer it trusts and redeeming
  them. Tokens are encrypted / blind-signed, so it is not possible to
  identify an individual or connect trusted and untrusted instances to
  discover identity. Flow (three phases): issuing → redeeming → redemption
  record (RR) forwarding; the redeemer receives an RR with the coarse value
  contained in the token. Limits: each device can store up to 500 tokens per
  top-level website and issuer; a site checks one issuer at a time with
  `document.hasTrustToken()`; issuers hold up to six keys that act as labels;
  at most two issuers per top-level site; a third redemption per origin only
  after an implementation-defined period ("usually 48 hours"). PST data is
  stored internally by the browser on the device and can only be read through
  the API. The WICG specification (18 July 2024 Community Group Report, per
  the Safeguard summary in search) calls the API "a web platform
  implementation of a variant of Privacy Pass". Chrome DevTools surfaces PST
  in the Network and Application tabs. Google's 17 Oct 2025 Privacy Sandbox
  update says Chrome will "maintain Private State Tokens" while retiring
  several other APIs.
- **Taint / source / sink / propagation model:** Trust-conveyance model, not
  a taint model and not an identity model. Source: an issuer's trust signal
  about a browser. Carrier: a blind-signed token stored by the browser
  (unlinkable: the issuer cannot link issuance to redemption). Sink: a
  redeemer's redemption record — a *coarse* value (e.g. "likely human"), not
  an identity. Propagation: issuance and redemption are unlinkable by design;
  the token deliberately carries too little information to identify a person.
- **Guard definitions:** Blind signatures (unlinkability); per-(top-level
  site, issuer) caps (500 tokens); at most two issuers per top-level site;
  redemption rate limits (third redemption after ~48 h); coarse values only.
  The guards are *quantitative* (caps, coarse values), not a check a
  developer writes.
- **Pattern taught:**
  - A PST is a token that is *not* an identity credential: redeeming it
    proves "this browser was trusted by issuer X", not "this user is Y".
    Any code that treats a PST / redemption record as an authentication
    token (audience / subject binding) is a category error — the analogue
    of K-207 (a valid signature proves who signed, not who the user is to
    you), in a privacy-API shape.
  - For the platform: `document.hasTrustToken()` / redemption-record handling
    is a *token-adjacent* sink family to inventory alongside
    `id_token`/`access_token` handling, but with the opposite polarity — the
    finding is over-trust, not leakage.
  - **Knowledge:** proposed K-358. Duplicate note: the "signature ≠ identity"
    shape is K-207; K-358 is the PST-specific instance (blind-signed,
    unlinkable, coarse-valued), not a re-proposal of K-207.

### C5. Privacy Pass — RFC 9576, RFC 9577, RFC 9578 (the PST primitive)
- **Title:** Privacy Pass Explained: Anonymous Tokens and RFCs 9576 to 9578
  (Safeguard blog — secondary summary of the RFCs)
- **Authors:** Safeguard (summary); RFC authors: IETF Privacy Pass working group
- **Year:** RFCs published June 2024 (RFC 9576 architecture, Informational;
  RFC 9577 `PrivateToken` HTTP authentication scheme, Proposed Standard;
  RFC 9578 issuance protocols — VOPRF and RSA blind signatures, Proposed Standard)
- **URL:** https://safeguard.sh/resources/blog/privacy-pass-explained-anonymous-tokens-rfc-9576-to-9578-and-where-they-replace-captchas
- **Verification:** `SEARCH` — verified through search results/snippets only.
  The RFCs themselves (RFC 9576–9578) were NOT opened in this session; do
  not cite RFC section numbers from this entry.
- **What it proves / defines:** Privacy Pass lets a client prove it passed
  some check (solved CAPTCHA, genuine unlocked device, valid subscription)
  without telling the website who it is: a trusted issuer signs a blinded
  token, the client unblinds it, and the website verifies the signature but
  cannot link it back to the issuance. RFC 9577 adds the HTTP authentication
  scheme (`WWW-Authenticate: PrivateToken challenge="…"`). Apple's Private
  Access Tokens (iOS 16 / macOS Ventura, WWDC22) use the `PrivateToken`
  scheme with RSA blind signatures and an iCloud attester. Chrome's Private
  State Tokens are a separate JavaScript API that the WICG spec calls a web
  platform implementation of a *variant* of Privacy Pass (JS API +
  `Sec-Private-State-Token` headers, `PrivateStateTokenV1VOPRF`, up to six
  issuer keys, at most two issuers per top-level site). Draft work continues
  (public metadata, `extensions` parameter, token expiration; batched issuance
  rev. 09, 15 Oct 2026, in IETF Last Call until 29 Oct 2026 — as reported in
  the Safeguard summary).
- **Taint / source / sink / propagation model:** Same trust-conveyance model
  as C4, at the protocol layer: blind → sign → unblind → present → verify,
  with unlinkability between issuance and presentation as the defining
  property.
- **Guard definitions:** Blind signatures / VOPRF (issuer learns nothing about
  the token it signs that would link it to redemption); the `PrivateToken`
  challenge/response shape; attestation (Apple: iCloud attester checks the
  device) as the trust root.
- **Pattern taught:**
  - Unlinkability is a *designed* property, not a bug: a detector must not
    flag "token cannot be correlated across sites" as a finding for Privacy
    Pass / PST flows — it is the point. The finding is the reverse: code
    that *adds* linkability (e.g. pairing a PST redemption with a stable
    identifier) defeats the design.
  - The `PrivateToken` HTTP scheme is a new token-carrying surface to
    inventory (`Authorization: PrivateToken …`, `WWW-Authenticate:
    PrivateToken …`) alongside `Bearer` — same "token in a header" shape,
    different semantics (anonymous, single-use-ish, not a session).
  - **Knowledge:** K-358 (shared with C4 — C5 is the protocol grounding for
    the same pattern, not a second ID).

### C6. MDN — State Partitioning (Storage Partitioning)
- **Title:** State Partitioning
- **Authors:** MDN contributors (Mozilla)
- **Year:** Living documentation (read 2026-12-08)
- **URL:** https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/State_Partitioning
- **Verification:** `FULL` — opened and read end to end, 261 lines, 2026-12-08.
- **What it proves / defines:** Browsers traditionally key client-side state
  by the origin (or registrable domain) of the resource — so an iframe from
  `example.com` saw the same cookies / `localStorage` / caches whether
  top-level or embedded anywhere, and trackers stored an identifier in one
  place and read it in another. State Partitioning (Firefox's implementation)
  double-keys *all* client-side state by (resource origin, top-level site),
  where the top-level site is (in most instances) the scheme + registrable
  domain of the top-level page. `example.com` embedded in `A.example` and
  in `B.example` gets three distinct storage buckets (top-level + A + B);
  the tracker can still access storage, but the data under A differs from
  the data under B, so an identifier stored directly cannot be retrieved
  when embedded elsewhere. Partitioned (accessible) storage: `localStorage`,
  `sessionStorage`, DOM Cache, IndexedDB, Broadcast Channel, Shared Workers,
  Service Workers, cookies. Network state is *permanently* partitioned and
  cannot be relaxed by sites: HTTP cache, image cache, favicon cache,
  connection pooling, script/stylesheet caches, DNS, HTTP authentication,
  Alt-Svc, speculative connections, fonts/font cache, HSTS, OCSP,
  intermediate-CA cache, TLS client certificates, TLS session identifiers,
  prefetch, preconnect, CORS-preflight cache, WebRTC deviceID,
  backward/forward cache (bfcache). History: network partitioning default
  since Firefox 85; dynamic partitioning default since Firefox 103 (Strict
  since 86, private browsing since 90). The Privacy Community Group has a
  Work Item for Client-Side Storage Partitioning to standardise this across
  engines. Escape hatches: the Storage Access API (C1); automatic grants for
  federated login; storage-access heuristics — the *opener heuristic* (a
  partitioned third-party opens a popup with opener access and the user
  interacts with it ⇒ storage access to its embedder for 30 days) and the
  *navigation heuristic* (a.example → b.example with interaction → quick
  return to a.example ⇒ b.example gets storage access as a third-party on
  a.example for 30 days). Heuristics are explicitly transitional and "should
  not be relied upon". Once granted, the requester gains its *entire*
  first-party cookies. Warning on the page: when storage access is granted
  there may still be references to partitioned storage, and sites should not
  rely on using partitioned and unpartitioned cookies at the same time.
  Testing prefs are documented (`privacy.partition.network_state`,
  `network.cookie.cookieBehavior` values 5/4/0, skip-lists with `*`
  wildcards, per-heuristic prefs).
- **Taint / source / sink / propagation model:** Double-key storage model,
  generalised beyond cookies. Source identity: (resource origin, top-level
  site). Every storage read/write, every cache lookup, every network-state
  lookup is keyed by that pair. Propagation: none across top-level sites —
  the partition boundary is the propagation boundary. The two heuristics are
  *time-boxed* (30-day) unpartitioning grants keyed by (embedder, third-party)
  after user interaction in a popup / navigation flow.
- **Guard definitions:** The partitioning itself (no developer check);
  permanent network partitioning (no relaxation possible); the SAA as the
  only deliberate relaxation for accessible storage; heuristics as a
  transitional, interaction-gated, 30-day exception. A site cannot opt a
  third-party *out* of network partitioning at all.
- **Pattern taught:**
  - "Storage" is (origin, top-level site) — for *every* store, not just
    cookies. A token in `localStorage` / IndexedDB / Cache API / a service
    worker under RP-A is a different value under RP-B. Taint through
    storage (K-120) must be partition-qualified, or the platform will
    claim a token survives a hop it does not survive.
  - The heuristics are a *time-boxed, interaction-gated* unpartitioning:
    an OAuth popup flow (opener + user interaction) can *itself* grant the
    IdP storage access on the RP for 30 days. That means "popup OAuth works"
    and "embedded IdP iframe shares a session" can have different storage
    outcomes on the same (IdP, RP) pair depending on which flow ran — a
    flow-dependent source identity.
  - Network partitioning permanently closes several XS-Leak channels at the
    platform level (cache probing, connection-pool timing): a leak candidate
    whose channel is network state is version/engine-gated, not timeless.
  - **Knowledge:** proposed K-356. Duplicate note: storage taint surviving
    a round-trip is K-120; K-356 is the *partition key* on that round-trip.
    The cache-probing closure overlaps K-351 (same fact, storage side).

### C7. Related Website Sets (First-Party Sets)
- **Title:** Related Website Sets — the new name for First-Party Sets in
  Chrome 117 (Privacy Sandbox blog); plus the RWS developer guide and the
  Chrome 153 deprecation notice
- **Authors:** Privacy Sandbox team (Google) for the blog/guide; ChromeStatus
  / blink-dev for the deprecation (as reported second-hand, see below)
- **Year:** Blog/guide 2023 (Chrome 117 rename; associated-subset limit raised
  from 3 to 5 domains); deprecation reported for Chrome 153 (date not
  verified in this session)
- **URLs:** https://privacysandbox.google.com/blog/related-website-sets ;
  (developer guide — exact URL not verified, do not cite a constructed URL)
- **Verification:** `SEARCH` — the `browser_open` call for the blog URL
  returned 429 and was NOT retried; verified through search results/snippets
  only. The Chrome 153 deprecation is known only through a secondary
  aggregator page (gendn.paulkinlan-ea.deno.net, summarising ChromeStatus
  feature 5194473869017088) — treat the deprecation as `SEARCH`-grade and
  re-check against ChromeStatus before relying on it.
- **What it proves / defines:** Related Website Sets (RWS, formerly
  First-Party Sets, FPS) is a way for a company to declare relationships
  among sites so browsers allow limited third-party cookie access for
  specific purposes. Chrome uses the declared relationships to decide when
  to allow or deny a site access to its cookies in a third-party context.
  A set is declared in JSON (primary + associated + service domains),
  submitted via pull request to the canonical GitHub repository
  (GoogleChrome/related-website-sets), which Chrome consumes as the
  source of truth. Three subset kinds: ccTLD (e.g. `example.co.uk` login
  breakage), service domains (isolating sensitive functions such as an
  authentication flow), and associated domains (clearly affiliated, numeric
  limit — raised from 3 to 5 associated domains plus one primary in Chrome
  117). Use cases: shared identity across an organisation's domains (no
  re-login per domain), user-content separation (sandboxed domain accessing
  auth cookies). Integration: RWS works through the Storage Access API —
  in intra-RWS contexts Chrome auto-grants the `storage-access` permission
  (no user prompt); otherwise a prompt is shown. `requestStorageAccessFor()`
  (rSAFor) is the RWS-specific SAA call. RWS is not an ads solution.
  Deprecation (secondary report, unverified against ChromeStatus here):
  RWS is being deprecated/removed from Chrome 153 because, following
  Google's announcement that Chrome will maintain third-party cookies, RWS
  is no longer needed for its intended use case; sites should migrate to
  standard Storage Access API behaviour; the removal covers the set
  declarations, SAA cross-site access granted via RWS membership (falls back
  to the standard prompt flow), `requestStorageAccessFor()`, RWS enterprise
  policies, and the `chrome.privacy.relatedWebsiteSetsEnabled` extension API.
- **Taint / source / sink / propagation model:** Declared-relationship model.
  Source: a public, static declaration (JSON + GitHub PR) of affiliation.
  Gate: Chrome's consumption of the canonical list. Sink: the SAA
  auto-grant decision for an embed in an intra-RWS context. Propagation:
  membership ⇒ auto-grant ⇒ unpartitioned cookie access without a prompt.
- **Guard definitions:** The set itself is the guard's scope: only listed
  domains, only the declared subsets, at most 5 associated domains, and
  affiliations must be made clear to users for Chrome to accept the set.
  The guard is *administrative* (a public list + review), not a runtime
  check a page performs — and, if the deprecation report is correct, the
  guard is being removed, so its auto-grant disappears with it.
- **Pattern taught:**
  - "Same party" is a declared, list-based identity — not a technical
    property of the domains. An auditor must check the *list* (which
    domains are in the set, which subset) rather than inferring
    relatedness from DNS or naming. A domain that *looks* related but is
    not in the set gets no auto-grant.
  - The RWS auto-grant is a *silent* SAA grant: the same
    `requestStorageAccess()` call that prompts on an unrelated embedder
    auto-fulfils on an in-set embedder. A taint/source model that does not
    know the set membership cannot predict whether an IdP iframe on an RP
    gets unpartitioned cookies.
  - Deprecation risk: a flow that *depends* on the RWS auto-grant breaks
    (falls back to a prompt) when the list is removed. Record the RWS
    status as version-gated, not timeless.
  - **Knowledge:** proposed K-357. Flag: the Chrome 153 deprecation is
    `SEARCH`-grade from a secondary aggregator — the coordinator should
    re-verify against ChromeStatus before citing it as fact.

### C8. Cross-site cookie partitioning as it affects OAuth / token storage (synthesis over C1, C2, C6, C7)
- **Title:** (Synthesis — no single source; grounded in C1, C2, C6, C7 above
  and in K-120 / K-133 / K-144 / K-206 already in the platform's knowledge)
- **Authors:** N/A (synthesis by this harvester)
- **Year:** N/A
- **URL:** N/A — see the source URLs in C1, C2, C6, C7. No new URL is claimed.
- **Verification:** `SEARCH` — this entry synthesises the `SEARCH`/`FULL`/
  `PARTIAL` entries above; it introduces no new primary source.
- **What it proves / defines:** Four mutually exclusive ways an embedded
  IdP / SSO component can hold state cross-site, and they do not compose:
  (1) CHIPS partitioned cookie — state scoped to one (IdP, RP) pair, invisible
  elsewhere including at the IdP's own top level; (2) SAA unpartitioned access
  — the IdP's full first-party cookies, but only after a user-gesture grant
  keyed `<RP site, IdP site>` and a per-context activation + reload; (3) RWS
  auto-grant — the same SAA access without a prompt, only inside a declared
  set (and, per C7, possibly being removed); (4) partitioned storage generally
  (C6) — `localStorage` / IndexedDB / service workers double-keyed, with no
  CHIPS-style opt-in and no SAA relaxation for network state (permanent).
  The consequence for OAuth: a `code`/`id_token`/`access_token` delivered to
  an RP via `postMessage` (web_message, GIS, popup) and then written to
  storage lands in a *partition-qualified* store. The same write is
  retrievable by the same IdP iframe on the same RP, unretrievable on a
  different RP, and (for a CHIPS cookie) unretrievable at the IdP top level.
  Conversely, an SAA grant after a popup interaction (C6 opener heuristic,
  30 days) can *unpartition* the IdP on that RP for a month — so the
  storage outcome depends on which flow the user took, not just on which
  domains are involved. And the XS-Leak side: a token-bearing URL on a
  callback page is observable through frame-count / timing / cache channels
  (B1) even when the token itself is never read — the partition does not
  protect the *URL* (K-206: the URL is the secret; K-144/K-240: Referer).
- **Taint / source / sink / propagation model:** Partition-qualified taint.
  Sources: `document.cookie` reads (partition key = top-level site at set
  time), `localStorage` / `sessionStorage` / IndexedDB reads (partition key
  = (origin, top-level site)), SAA-granted reads (partition key = the grant
  pair). Sinks: the same stores' writes, credentialed fetches, and any
  `postMessage` that forwards a stored token. Propagation: a token survives
  a storage round-trip (K-120) *only within the same partition*; crossing a
  partition boundary is a taint kill (or, for the SAA grant, a taint
  *widening* to the grant pair for 30 days). The propagation graph must
  carry the partition key on every storage edge.
- **Guard definitions:** (1) Choose the storage mechanism by the sharing
  needed: CHIPS for per-RP isolation, SAA for shared IdP state, RWS for
  declared-set sharing — do not assume one mechanism's sharing for another's.
  (2) Never store a token in a store whose partition you have not modelled.
  (3) Keep token-bearing URLs free of third-party subresources (K-206) —
  partitioning the cookie does not partition the URL's observability.
- **Pattern taught:**
  - Model every storage edge with its partition key. "Token written to
    localStorage, read back later" (K-120) is true only if the read is in
    the same (origin, top-level site) partition; otherwise the read yields
    a different (empty) value and the taint chain is broken — a false
    positive if the platform claims the leak, a false negative if it claims
    the token is safe because it "stays in storage".
  - The SAA grant and the opener heuristic are *flow-dependent taint
    widenings*: the same code path can be partitioned or unpartitioned
    depending on user interaction history. A static-only detector must
    report this as conditional, not as a fixed fact.
  - **Knowledge:** proposed K-359 (synthesis) and K-354/K-355/K-356 (the
    components). Duplicate note: the round-trip itself is K-120; the URL
    secrecy is K-206; the Referer leak is K-144/K-240 — K-359 adds only the
    partition-qualification of those facts.

---

## D. Remains unread / could not be opened (UNVERIFIED)

- **Private State Tokens — Privacy Sandbox overview and developer guide:**
  `browser_open` returned 429; not retried. Covered above as C4 (`SEARCH` only).
- **Related Website Sets — Privacy Sandbox blog:**
  `browser_open` returned 429; not retried. Covered above as C7 (`SEARCH` only).
- **Chrome Message passing — lines 541–813** (port lifetime tail,
  cross-extension messages, sending messages from web pages): not read.
  Covered as A1 (`PARTIAL` only).
- **XS-Leaks Wiki — Browser Side Channels, lines 432–599:** not read.
  Covered as B1 (`PARTIAL` only). The refreshed xsleaks.dev articles linked
  from that page (frame counting, timing, cache probing, navigations,
  id-attribute, scroll-to-text-fragment) were not opened; the id-attribute
  and scroll/fragment material above (B2, B5) is `SEARCH`-only.
- **MDN Storage Access API — lines 225–373** (security considerations,
  browser-specific variations): not read. Covered as C1 (`PARTIAL` only).
- **MDN `runtime.sendMessage()` full page; Chrome "Stay secure" (MV2) full
  page; MV3 Extension Dev Hub guides (full pages); Snyk React/Vue devtools
  full post; Threadlinqs SiderAI/MaxAI full page; Valters IT Hub CVE-2026-11326
  full page; xsleaks.dev id-attribute full page; tyage scroll-into-view full
  post; PayloadsAllTheThings XS-Leak full page; NHI/Safeguard/Kayssel XS-Leaks
  guides (full pages); MDN CHIPS full page; Safeguard Privacy Pass full post;
  XSinator / AutoLeak (B6):** not opened end to end; all `SEARCH` (or
  `UNVERIFIED` for B6) as marked above. No claim in this file rests on the
  unread portions of these pages.
- **No other source was invented.** Every URL above is copied verbatim from a
  search result or a page actually opened in this session, except the two
  URLs explicitly flagged as not verified / not cited (AutoLeak repository
  URL; RWS developer-guide URL).

---

## E. Proposed new patterns (K-340–K-359) — NOT written into knowledge.json

The coordinator merges these. Each entry gives the proposed ID, a one-line
pattern, the source entry above, and a duplicate check against K-001–K-242
(the knowledge file as read in this session: 131 items, IDs K-001–K-038,
K-100–K-150, K-201–K-242).

- **K-340 — Extension `runtime.onMessage` is a message listener.**
  `runtime.onMessage.addListener((message, sender, sendResponse) => …)` must
  be inventoried exactly like `addEventListener("message", …)`; the sender
  identity is `sender` (`MessageSender`), not `event.origin`. Source: A1.
  Duplicate check: no K-item covers extension listeners (K-103 covers
  `MessageChannel`/`MessagePort` only). NEW.
- **K-341 — `tabs.sendMessage(tabId)` is a targeted sender; `runtime.sendMessage` is an in-extension broadcast.**
  A wrong/attacker-chosen `tabId` (or `frameId`/`documentId`) is a misdirected
  send; a `runtime.sendMessage` with no extensionId reaches every extension
  listener, and only the first response counts. Source: A1, A2.
  Duplicate check: K-004/K-100 cover wildcard `postMessage` sends; no item
  covers tab-addressed extension sends. NEW.
- **K-342 — Extension long-lived Ports (`runtime.connect` / `tabs.connect`, `port.name`, `onConnect`).**
  A named Port is a persistent two-way channel; `port.name` is a type
  discriminator, not an origin guard; `onConnect` fires once per frame.
  Source: A1. Duplicate check: K-103 covers web `MessageChannel`/`MessagePort`
  transfers — related but a different API and a different registration
  surface (`onConnect` + name). NEW (near-duplicate of K-103 noted; keep the
  extension Port as its own ID because the listener inventory differs).
- **K-343 — `externally_connectable` is the manifest allowlist; `onMessageExternal` + `sender.origin`/`sender.id` is the handler check.**
  Broad `matches` / `"ids": ["*"]` is the extension analogue of
  `postMessage(msg, "*")`; the handler must exact-match `sender.origin`
  (or `sender.id` for extensions) as defence in depth, and must never trust
  `sender.url` by prefix/substring. External traffic arrives only on
  `onMessageExternal`/`onConnectExternal`, never on internal `onMessage`.
  Source: A2, A3. Duplicate check: the "URL chooses targetOrigin" shape is
  K-213; the "prefix match is PARTIAL" taxonomy is K-022/K-118 — K-343 is
  the extension-allowlist + `sender.*` instance, NEW.
- **K-344 — Content-script `window.postMessage` bridge is a public API.**
  A content script relaying `window.postMessage` into
  `chrome.runtime.sendMessage` to the background exposes the privileged
  background to every script on the page; the content script is a confused
  deputy (its code is trusted, its input is the page's). CVE-2023-5654
  (React devtools `fetch-file-with-cache`), CVE-2023-5718 (Vue devtools
  screenshot return), Spyder/MaXSS (2026) are instances. Source: A4, A5.
  Duplicate check: overlaps K-140 (origin-trusted relay gadget) and K-214
  (postMessage broadcast to in-page listeners) — K-344 is the two-hop
  bridge topology (web → content script → background → privileged API),
  NEW.
- **K-345 — Extension listener that dispatches on `message.type` only, or exposes a privileged verb to a content-script sender, is unguarded.**
  Check `sender` (`sender.id === chrome.runtime.id`; `!!sender.tab`
  distinguishes a content-script sender) and restrict privileged operations
  to the extension's own pages; an allowlist of verbs with validated fields
  is required, and a wildcard subdomain allowlist (`*.example.com`) that
  includes a UGC subdomain admits attacker content as trusted (Atlas,
  CVE-2026-11326). Source: A3, A4, A6. Duplicate check: WHAT-vs-WHO is
  K-118/K-223 and trusted-origin-hostile-content is K-216 — K-345 is the
  extension-`sender` instance with the `sender.tab` discriminator, NEW.
- **K-346 — Extension listener errors are observable to the sender (error oracle).**
  Only the first listener to respond/reject/throw affects the sender; from
  Chrome 146 a throwing/rejecting listener rejects the sender's
  `sendMessage()` Promise with the error message, and a non-serializable
  response is treated as a throw; from Chrome 148 a returned Promise is a
  response, and an `async` listener that returns nothing implicitly sends
  `null`. Source: A1. Duplicate check: no K-item covers extension error
  propagation. NEW.
- **K-347 — XS-Leak oracle triple: state-dependent difference + cross-site inclusion + observable channel = one bit per probe.**
  The SOP blocks reading a cross-origin response body; it does not block
  observing `load`/`error`, frame counts, timings, history length, CSP
  violations, media size, or cache state. Chaining one-bit probes
  (XS-Search) exfiltrates strings. Detection template: compare the
  cross-origin-observable surface of a page in two auth states (AutoLeak
  two-state DOM diff); any difference is a leak candidate. Source: B1, B3,
  B4, B6. Duplicate check: no K-item states the XS-Leak oracle model.
  NEW.
- **K-348 — Frame counting (`window.length` / `win.frames.length`) is a cross-origin-readable oracle.**
  Any retained window reference (iframe, opener, `window.open()`) exposes
  the frame count; pages render different counts in different states, and
  recording the count over time reveals loading milestones even when final
  counts coincide. Closed by COOP `same-origin` + framing protections.
  Source: B1, B3. Duplicate check: K-133 lists COOP as an environmental
  control (cited, not re-proposed); no item covers frame counting. NEW.
- **K-349 — Error-event oracle (`onload` vs `onerror`).**
  Embedding a target as `<script>`/`<img>`/stylesheet splits on load vs
  error by status (200 vs 404/500), content type, or parse failure — leaking
  access decisions and resource existence without reading the body.
  Source: B1, B3. Duplicate check: none. NEW.
- **K-350 — Timing oracles (request, frame, cross-window, socket-pool, JS execution).**
  `performance.now()` around `fetch`/navigation, iframe `onload`/`onerror`
  counts and timing, cross-window `postMessage` ping-pong with a
  same-origin probe, Chrome socket-pool exhaustion (255 slow fetches, time
  a looped fetch), and single-threaded event-loop timing all convert
  response size / result existence / load completion into elapsed time.
  SameSite=Strict mitigates GET timing; Lax does not stop navigation timing.
  Source: B1, B3. Duplicate check: none. NEW.
- **K-351 — Cache probing (error + timing; cache partitioning closes it).**
  Force an error on a non-cached fetch (WAF false positive, overlong
  `Referer` via `history.replaceState`) — a load without error *must* be
  from cache; or time the load / time `cache.put` of a cloned response
  (Cache API quota noise: Firefox ≤100 kB / 20 kB accuracy, Chrome
  ≤~14,431 kB). Per-origin cache partitioning and `Cache-Control: no-store`
  close the channel. Source: B1, B3. Duplicate check: none (K-120 is
  storage taint, not cache probing). NEW.
- **K-352 — Navigation / redirect-target oracles (`history.length`, `onload` counts, CSP violation `blockedURI`, CORS/CORB/CORP/COOP header presence).**
  `history.length` reveals navigations on pages that cannot be iframed;
  counting iframe `onload` firings reveals navigations on pages that can;
  a `securitypolicyviolation` event's `blockedURI` reveals the redirect
  target domain; CORS errors can leak redirect targets; the *presence* of
  COOP/CORB/CORP/CSP headers is itself observable state. Source: B1, B4.
  Duplicate check: COOP-severs-opener is K-133 (cited); Referer leakage is
  K-144/K-240 (distinct channel — header, not navigation count). NEW.
- **K-353 — Fragment / focus / scroll oracles (ID attribute, scroll-to-text, scroll-into-view).**
  `#fragment` scroll/focus converts "element with this `id` exists" into a
  parent `blur`/`focus` event (OTP-as-ID is the cleanest case);
  `#:~:text=` converts "this page contains this string" into a scroll
  (detectable via `IntersectionObserver` / lazy images / focus); a focused
  element's scroll-into-view propagates to the parent frame, so the
  attacker's own `scrollY` reveals the victim element's size/position
  (tyage, Chrome 156, 2026-10-30 — newest and least verified in this file).
  Source: B2, B5. Duplicate check: none (window.name fragment carriage is
  K-241 — a different mechanism). NEW.
- **K-354 — Storage Access API: grant key `<top-level site, embedded site>`, per-context activation, reload to credential.**
  `hasStorageAccess()` → `requestStorageAccess()` (transient activation,
  user gesture; Chrome auto-grants inside an RWS, otherwise prompts) →
  per-context activation (other tabs/iframes blocked until they call it) →
  reload for the credentialed version; headers (`Sec-Fetch-Storage-Access` /
  `Activate-Storage-Access`) can activate a granted permission but never
  grant it; without activation a cookie read silently returns an empty jar.
  Source: C1. Duplicate check: storage round-trip taint is K-120 — K-354
  is the access-gate on that round-trip. NEW.
- **K-355 — CHIPS partitioned cookies are double-keyed (host key, partition key).**
  `Set-Cookie: …; Secure; SameSite=None; Partitioned;` stores the cookie
  under (setting origin, top-level site at set time); it is sent only when
  the request's partition key matches, is invisible on other top-level sites
  and at the setting origin's own top level, and requires `Secure`
  (`__Host-` recommended). Partitioning is opt-in per cookie, not a
  default. Source: C2, C3. Duplicate check: none. NEW.
- **K-356 — Storage partitioning double-keys all client-side state; network state is permanently partitioned.**
  (Resource origin, top-level site) keys `localStorage`, `sessionStorage`,
  DOM Cache, IndexedDB, Broadcast Channel, Shared/Shared Workers, Service
  Workers, and cookies; HTTP/image/favicon caches, connection pooling, DNS,
  HSTS, TLS session state, prefetch/preconnect, CORS-preflight cache, and
  bfcache are permanently partitioned and cannot be relaxed. Escape hatches:
  SAA, federated-login auto-grants, and the 30-day opener/navigation
  heuristics (interaction-gated, transitional). Source: C6.
  Duplicate check: K-120 (storage round-trip) is partition-unqualified —
  K-356 supplies the key. NEW.
- **K-357 — Related Website Sets: declared-set membership auto-grants SAA; the set is a public list, and the mechanism is being removed.**
  A JSON set (primary + ≤5 associated + service domains, via GitHub PR to
  the canonical list) makes Chrome auto-grant `storage-access` intra-set;
  outside the set the same call prompts. The guard is administrative
  (the list), not a runtime check — and per a secondary report (re-verify
  against ChromeStatus) RWS is deprecated/removed in Chrome 153, falling
  back to standard SAA prompt behaviour. Source: C7. Duplicate check:
  none. NEW — flag: deprecation is `SEARCH`-grade, re-verify before citing.
- **K-358 — Private State Tokens / Privacy Pass convey trust, not identity.**
  Blind-signed tokens (PST: issuer → browser → redeemer → redemption record;
  Privacy Pass RFC 9576–9578: blind → sign → unblind → present → verify,
  `PrivateToken` scheme) prove "this browser was trusted by issuer X" with
  unlinkability by design (500 tokens per (top-level site, issuer), ≤2
  issuers per top-level site, coarse values, redemption rate limits).
  Treating a redemption record as an authentication/identity token is a
  category error; adding linkability defeats the design. Source: C4, C5.
  Duplicate check: "signature ≠ identity" is K-207 — K-358 is the
  PST/Privacy-Pass instance (blind-signed, unlinkable, coarse-valued). NEW.
- **K-359 — OAuth/token storage is partition-qualified: model every storage edge with its partition key.**
  A token written to storage survives a read-back only in the same
  partition — (origin, top-level site) for `localStorage`/IndexedDB, (host,
  partition) for a CHIPS cookie, (grant pair) for SAA-unpartitioned access;
  crossing a partition is a taint kill, an SAA grant / opener-heuristic
  grant is a flow-dependent, time-boxed (30-day) taint widening. Partitioning
  the cookie does not partition the token-bearing URL (K-206, K-144/K-240).
  Source: C8 (synthesis over C1, C2, C6, C7). Duplicate check: the
  round-trip is K-120, URL secrecy is K-206, Referer is K-144/K-240 —
  K-359 adds only the partition-qualification. NEW.

### Duplicates / near-duplicates NOT proposed (already in K-001–K-242)

- Wildcard `postMessage(msg, "*")` sender — K-004 / K-100. Not re-proposed.
- `event.origin` exact-match requirement — K-102 / K-119. Not re-proposed
  (K-343 is the extension `sender.*` analogue, kept because the field differs).
- `event.data.type`-only dispatch (WHAT ≠ WHO) — K-118 / K-223. Not re-proposed
  as a web pattern (K-345 is the extension-`sender` instance, kept).
- `MessageChannel`/`MessagePort` as a second communication path — K-103.
  Not re-proposed (K-342 is the extension Port analogue, kept, and flagged).
- Unanchored-regex / hostname-only origin checks — K-005 / K-001. Not
  re-proposed (A6's wildcard allowlist is folded into K-343/K-345's notes).
- Storage taint surviving a write/read round-trip — K-120. Not re-proposed
  (K-354/K-356/K-359 qualify it by partition; the round-trip itself is K-120).
- `window.name` as a credential carrier — K-241. Not re-proposed.
- Referer leakage of token-bearing URLs — K-144 / K-240. Not re-proposed.
- COOP severs `window.opener` — K-133. Not re-proposed (cited in K-348/K-352).
- "A valid signature proves who signed, not who the user is" — K-207. Not
  re-proposed (K-358 is the PST instance, kept).
- Origin-trusted gadget forwarding attacker parameters (relay) — K-140.
  Not re-proposed (K-344 is the two-hop content-script bridge, kept).
- PostMessage broadcast to in-page listeners — K-214. Not re-proposed
  (K-344's bridge is the extension instance, kept).
