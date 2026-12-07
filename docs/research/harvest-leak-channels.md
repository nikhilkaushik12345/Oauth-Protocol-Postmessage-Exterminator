# Night Shift Harvester 3 — Leak Channels Beyond postMessage

Scope: public information only. No sign-in, no credentials. Every claim below
is tied to a source in the Sources list at the end; nothing was invented
beyond what was read. Where sources disagree or a behaviour is
browser-dependent, that is recorded as such rather than resolved by guessing.

Date harvested: 2026-12-08 (IST). RFC 9700 cited as published January 2025,
BCP 240. The OAuth 2.0 Web Message Response Mode text cited is
draft-sakimura-oauth-wmrm-01 (IETF Internet-Draft, November 2023, expired
11 May 2024 — a draft, not a final RFC); the Form Post text cited is the
OpenID Connect draft 03 (25 February 2014).

## How to read each channel entry

Each channel records five fields:

- **Mechanism** — how the credential moves.
- **Source URL** — the public page the claim was read from.
- **Where the credential sits** — query, fragment, body, JS variable, storage
  key, message object, or window property.
- **Gadget / observer that reads it** — the code, page, server, or browser
  behaviour that can observe it.
- **Engine must track** — source / sink / propagation for the universal
  taint engine.

Credential vocabulary used throughout: `code` (authorization code),
`access_token`, `id_token` (JWT), `state`, `nonce`, `code_verifier` /
`code_challenge` (PKCE). A leaked `code` alone is less directly usable when
PKCE or confidential-client authentication binds the exchange; a leaked
`access_token` / `id_token` in an authorization response is directly usable
until expiry, per RFC 9700 §2.1 (lines 325–349 of the RFC text as read).

---

## 1. window.name

### Mechanism (as read)

`window.name` gets/sets the name of the window's browsing context, a string,
used primarily for setting targets for hyperlinks and forms
(MDN, `Window.name`). Historically it was exempt from the same-origin policy
and persisted across page loads and cross-origin navigations in the same tab:
a page at `https://example.com/` setting `window.name` to a value would have
that value still readable after navigating to `https://malicious.com/`
(Mozilla Security Blog, Firefox 88). The 2016 W3C discussion quoted in the
search results states the same historical facts: it is a DOMString (arbitrary
Unicode), there is "no length restriction on it. Not by spec and not in
implementations except for inherent restrictions on DOMStrings", and "it does
not get reset on cross-origin navigations". Older write-ups put the practical
capacity at ~2 MB (Alibaba Cloud / SitePoint summaries in search results).
Because it is only a string, structured data must be serialised (e.g. JSON)
into it.

The classic cross-domain transport trick (Alibaba Cloud summary): load the
remote page in a hidden iframe, let that page set the iframe's
`contentWindow.name`, then navigate the iframe back to a same-origin proxy
page (`proxy.html`); the name value survives the navigation, and the
same-origin parent can now read `iframe.contentWindow.name`. The same-origin
policy still bars reading the name of a cross-origin iframe directly — the
navigation-back-to-same-origin step is what makes it readable.

A 2026 write-up (buaq.net, via infosecwriteups) shows the same property used
as an XSS payload carrier: `window.name` survives navigation, and a sink such
as `setTimeout(window.name)` / `top["setTimeout"](window.name)` evaluates it
as code, so the payload never has to appear in a URL that a WAF inspects.
That chain ended in a signed JWT and live AWS STS credentials — i.e. the
property carried code, and the code then handed over credentials.

### Modern mitigation (as read — browser-dependent, do not assume the leak)

MDN (current page as read): "Modern browsers will reset `Window.name` to an
empty string if a tab loads a page from a different domain, and restore the
name if the original page is reloaded (e.g., by selecting the 'back'
button)." Mozilla (Firefox 88, April 2021): Firefox clears `window.name`
when navigating between websites, except when the link opens a pop-up window,
and restores the previous value on back-navigation — confining the data to
the website that created it. The same post notes Safari was also clearing it
and Chromium-based browsers were planning to do so. GeeksforGeeks (search
result) summarises the current position as: historically retained across
cross-origin navigations; modern browsers may clear it; behaviour varies by
browser and navigation context.

### OAuth relevance (as read)

The OAuth field guide (Gill-Singh-A) states the rule of thumb directly:
"Fragments (`#token=...`) never reach the server but *do* survive
cross-host redirects and sit in `window.name`/`Referer`." That is, a token
that arrives in a URL can be copied into `window.name` by script on the
callback page (or by an attacker page that receives the redirect), and then
carried into the next origin the tab visits. The engine therefore cannot
treat `window.name` as a dead end just because the modern default clears it
on cross-origin top-level navigation: iframe/proxy flows, pop-up navigations
(Firefox's stated exception), same-origin hops, and older browsers keep it
live, and the property is still a string-typed, unbounded, SOP-exempt
(in the historical sense) carrier.

- **Source URL:** https://developer.mozilla.org/en-US/docs/Web/API/Window/name
  and https://blog.mozilla.org/security/2021/04/19/firefox-88-combats-window-name-privacy-abuses/
  and https://buaq.net/go-427526.html
- **Where the credential sits:** `window.name` — a plain string on the
  browsing context; in OAuth flows, a copy of the redirect URL, fragment,
  token, or code serialised into that string.
- **Gadget / observer:** any page the tab next navigates to (historical
  behaviour); an iframe parent after the iframe is navigated back to a
  same-origin proxy page; a DOM sink that evaluates `window.name`
  (`setTimeout`, `eval`, `Function`, `location.assign` with a
  `javascript:` URL built from it).
- **Engine must track:** SOURCE: assignments to `window.name`
  (`window.name = …`, `otherTab.name = …`), and any read of
  `location.href` / `location.hash` / `location.search` that is then
  assigned to it. PROPAGATION: `window.name` survives navigation —
  model it as a taint carrier across navigations of the same browsing
  context (top-level and iframe), including the iframe → proxy-page
  re-navigation pattern; treat the value as a string, so JSON
  serialisation/deserialisation (`JSON.stringify` → `window.name` →
  `JSON.parse`) must preserve taint through the string round-trip.
  SINK: reads of `window.name` in any origin after a navigation, and any
  code-evaluation sink fed by it. Also track the modern clearing rule as
  a *conditional* sanitiser: record browser + navigation type
  (top-level link vs pop-up vs iframe) before treating a cross-origin
  navigation as clearing the taint — never assume clearing.

---

## 2. Referer (query credentials; fragment behaviour)

### Mechanism (as read)

The `Referer` request header identifies the address of the resource from
which the current request originated. Depending on policy it may contain
the full URL, only the origin, or nothing. The URL fragment (the part
after `#`) is never sent in an HTTP request and is not included in the
`Referer` header — stated in MDN Referrer-Policy material, in the
hectal.in implicit-flow write-up ("A `Referer` header never carries a
fragment (the Referrer Policy specification strips it)"), and in the
http.dev Referer guide ("Fragment identifiers and credentials are never
included in the value"). Paths and query strings *can* be sent under
policies that permit a full URL.

RFC 9700 §4.2 (read at lines 1021–1135 of the RFC text) is the normative
version: "The contents of the authorization request URI or the
authorization response URI can unintentionally be disclosed to attackers
through the `Referer` HTTP header … Most importantly, authorization codes
or `state` values can be disclosed in this way." It adds the fragment
caveat explicitly: "Although specified otherwise in [RFC9110], the same
may happen to access tokens conveyed in URI fragments due to browser
implementation issues, as illustrated by a (now fixed) issue in the
Chromium project." So: query `code`/`state` leak by specification;
fragment `access_token` leaks only via browser bugs (one Chromium bug,
now fixed, is cited) — the engine must not treat "fragment never leaks
via Referer" as an absolute guarantee for historical traffic, and must
not treat it as a live leak either.

Leakage from the client requires the callback page to contain links to
attacker-controlled pages (and a user click) or to include third-party
content (advertisements in iframes, images, etc.), e.g. a page with
user-generated content (RFC 9700 §4.2). "As soon as the browser navigates
to the attacker's page or loads the third-party content, the attacker
receives the authorization response URL and can extract `code` or `state`
(and potentially `access_token`)." Symmetrically, `state` can leak from
the authorization endpoint if that page contains links or third-party
content. Manning (OAuth 2 in Action, ch. 7) gives the concrete
subdirectory variant: if `redirect_uri` allows subdirectories, an attacker
hosts a page under the client's domain as the callback; when the user
lands there with `?code=…`, that page loads an attacker-controlled
resource and the browser sends a `Referer` containing the full URL and
the code. The tyrusrc leak-vectors page states the same: a callback
loading `https://analytics.thirdparty/px.gif` hands the third party a
`Referer` including the token-bearing path, and notes that "Fragments are
not sent in Referer by spec, but server-side logs and JavaScript-driven
`fetch` calls reading `location.href` regularly leak them."

### Referrer-Policy (as read)

MDN "Referrer policy configuration": `Referrer-Policy` limits what the
`Referer` header carries or stops it altogether. Directives in decreasing
strictness: `no-referrer` (never send), `same-origin` (only same-origin),
`strict-origin` (origin only), `strict-origin-when-cross-origin`
(full URL same-origin, origin only cross-origin) — the last is the
default. It can be set as a response header, a
`<meta http-equiv="Referrer-Policy">` element, a `referrerpolicy`
attribute on individual elements, or `Request.referrerPolicy` on fetch.
RFC 9700 §4.2 recommends exactly this: suppress the `Referer` header
with an appropriate Referrer Policy, e.g. `Referrer-Policy: no-referrer`
"completely suppresses the `Referer` header in all requests originating
from the resulting document". It also recommends: use authorization code
instead of response types issuing tokens at the authorization endpoint;
bind the code to a confidential client or PKCE; invalidate codes after
first use (and revoke tokens issued from a twice-redeemed code); invalidate
`state` after first use at the redirection endpoint; use `form_post`
instead of a redirect for the authorization response.

Note the default-policy history (centralcsp / MDN search results): the
current default `strict-origin-when-cross-origin` only arrived in
2020–2021; before that the default was `no-referrer-when-downgrade`,
which sent the full URL to every cross-origin destination. Historical
traffic therefore leaks more than current-default traffic.

- **Source URL:** https://www.rfc-editor.org/rfc/rfc9700.html (§4.2,
  lines 1021–1135 as read) and
  https://developer.mozilla.org/en-US/docs/Web/Security/Practical_implementation_guides/Referrer_policy
  and https://www.manning.com/preview/oauth-2-in-action/chapter-7
- **Where the credential sits:** the query string of the callback URL
  (`?code=…&state=…`); the fragment (`#access_token=…`) only via the
  browser-bug exception or via JS re-reading `location.href`. Also the
  authorization-request URL (`?state=…`, `client_id`, `redirect_uri`)
  when the leak is from the authorization server's page.
- **Gadget / observer:** any third-party subresource on the callback /
  authorization page (image, script, iframe, analytics beacon); any
  external link the user clicks; any server that receives the `Referer`
  header; server-side logs and JS `fetch` calls that copy
  `location.href` (which does include the fragment) into a request.
- **Engine must track:** SOURCE: the authorization-response URL
  (`location.href`, `location.search`, `location.hash`) at the callback,
  and the authorization-request URL at the authorization endpoint.
  PROPAGATION: any navigation or subresource load originating from a
  document whose URL carries a credential — the `Referer` header of that
  request is a taint carrier; model `Referrer-Policy` (header, meta,
  per-element `referrerpolicy`, `Request.referrerPolicy`) and the
  browser default as the gate that decides whether the full URL, the
  origin only, or nothing is carried. Treat fragment taint as NOT
  carried by `Referer` per spec, but DO carry it through any
  `location.href` / `location.hash` read on the page (analytics,
  `fetch`, `sendBeacon`, `XMLHttpRequest` URL construction) and through
  history (see §9 below). SINK: any cross-origin request (subresource,
  navigation, fetch) whose `Referer` can contain a credential-bearing
  URL; any server-side log / analytics endpoint receiving it.

---

## 3. Storage — localStorage / sessionStorage / IndexedDB (cross-tab leaks)

### Mechanism (as read)

MDN Web Storage API: `sessionStorage` is partitioned by browser tabs and
by origin; closing the tab destroys it. `localStorage` is partitioned by
origin only; all documents with the same origin share the same area and it
persists even when the browser is closed and reopened. Both are synchronous
string key/value stores accessed via `Window.localStorage` /
`Window.sessionStorage`, returning a `Storage` object (`setItem` /
`getItem` / `removeItem`). "Each origin has its own storage" for both web
storage and IndexedDB. A `<script>` injected into a page runs in the
embedder's browsing context and therefore writes to the embedder's
storage; code in an `<iframe>` writes to the iframe's origin's storage.

The decisive security fact, stated identically across the sources read:
there is no `HttpOnly` equivalent for storage. zeroo-day (HTML5 Storage
Risks): "`localStorage`, `sessionStorage` and IndexedDB give a web
application megabytes of persistent client-side storage with no equivalent
of the `HttpOnly` cookie flag, which means anything an application keeps
there is readable by any script that ever runs in that origin." And:
"A cookie can be made unreadable by JavaScript. A storage entry cannot."
Session identifiers, JWTs, OAuth access and refresh tokens, API keys and
cached PII "all end up in `localStorage`". nhimg.org and browser-storage.com
agree: "No browser storage is safe from your own origin's JavaScript";
"for a raw bearer token, neither [localStorage nor IndexedDB] is safe,
because both are readable by any JavaScript running on your origin";
moving a token from `localStorage` to IndexedDB "changes the API you
call, not the attacker's ability to steal the credential". IndexedDB is
the asynchronous, structured, much larger version of the same idea
(MDN: "Asynchronous alternatives, such as IndexedDB, may be more suitable
for scenarios when performance is a concern or when dealing with larger
datasets"); it is origin-scoped, shared across all tabs and workers of
that origin, and readable asynchronously by page script (nhimg.org
comparison table). Storage is also shared across the whole origin with no
path restrictions, so two apps on one origin share `localStorage` and
IndexedDB (nhimg.org).

### Cross-tab sync — the `storage` event (as read)

MDN: a `storage` event "is fired on a document's `Window` object when a
storage area changes". The handbook / interviewlane summaries state the
precise semantics: a `localStorage` write fires a `storage` event in the
*other* tabs of the same origin; it does not fire in the tab that made
the change. `sessionStorage` does not fire across tabs (it is tab-scoped).
The dev.to piece on `localStorage.clear()` records the exact spec step:
`clear()` broadcasts one event with `key`, `oldValue` and `newValue`
all `null` ("Broadcast this with null, null, and null"), so a handler
keyed on `e.key === 'auth.token'` never fires for a `clear()` — the other
tab keeps running with the token it read into memory. A `storage` event
carries `key`, `oldValue`, `newValue`, `url`, and `storageArea`, so a
listener in another tab receives the new token value itself when a single
key is written.

That is the cross-tab leak channel in its benign form (theme sync, "log
out in every tab at once") and in its hostile form: any same-origin page —
including a page opened by stored XSS in a different part of the
application, or any tab the user opens on that origin — that registers a
`storage` listener receives credential values written by the OAuth
callback tab, without needing to read storage directly. Conversely, a
token written to `localStorage` by the callback is readable by
`getItem` from every other tab of that origin, for as long as it persists
(and across browser restarts), and by any script that ever runs on that
origin — reflected, stored, or DOM XSS, or an unaudited third-party script
(zeroo-day).

`sessionStorage` is not the escape hatch the name suggests for this
channel: it is per-tab, so it does not broadcast to other tabs, but it is
still JS-readable by any script in that tab, and (per the dev.to piece)
it introduces subtler cross-tab disagreement problems. Private browsing
treats `localStorage` like `sessionStorage` (MDN). Browsers now partition
storage by top-level site in some cases (salmanrahman handbook note), so
the same origin embedded in two different parent sites may see two
different stores — another browser-dependent conditional for the engine.

- **Source URL:** https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API
  and https://github.com/zeroo-day/offensive-web-application-security/blob/HEAD/Crypto-and-Configuration/HTML5-Storage-Risks.md
  and https://www.salmanrahman.com/handbook/book/part-2/storage-apis
  and https://dev.to/session_replay/localstorageclear-tells-your-other-tabs-nothing-they-are-listening-for-499l
  and https://nhimg.org/browser-token-storage-guide
- **Where the credential sits:** a `localStorage` / `sessionStorage` key
  (string value, e.g. `auth.token`, `session`, `access_token`) or an
  IndexedDB object store record (structured value) — all origin-scoped,
  all JS-readable; `localStorage`/IndexedDB persist across tab close and
  browser restart, `sessionStorage` dies with the tab.
- **Gadget / observer:** any script running on the same origin (own code,
  third-party widget, XSS payload); any *other tab* of the same origin
  via `getItem` / IndexedDB reads or via a `storage` event listener
  (which receives `newValue` directly); browser extensions with page
  access and infostealers (nhimg.org / dev.to threat model).
- **Engine must track:** SOURCE: `localStorage.setItem` /
  `sessionStorage.setItem` / IndexedDB `put`/`add` calls whose value
  derives from a credential (URL fragment/query, `postMessage` data,
  token-endpoint response, GIS callback). PROPAGATION: `localStorage`
  writes propagate to *other tabs of the same origin* via `storage`
  events — model `window.addEventListener('storage', …)` as a sink that
  receives `e.newValue` (and `e.oldValue`, `e.key`) as tainted data, and
  model `clear()` as broadcasting a null-key event (a handler that
  checks a specific key will *miss* it — a false-negative trap for
  logout, and a propagation edge the engine must not assume fires
  per-key). `sessionStorage` does NOT propagate cross-tab; IndexedDB has
  no built-in cross-tab event — propagation there is via direct reads
  from other tabs/workers, which the engine must model as a shared
  origin-scoped store, not a per-tab store. SINK: `getItem`, IndexedDB
  `get`/`getAll`/cursor reads, `storage` event handlers, and any
  `fetch`/`XMLHttpRequest`/`sendBeacon`/`WebSocket` exfiltration fed by
  a storage read. Also track key names as taint labels: a generic key
  such as `session` (seen in a GIS code-model example storing the token
  response in `localStorage`, blog.maffin.io) must be treated as
  credential-bearing when its value is tainted, not only keys literally
  named `token`.

---

## 4. BroadcastChannel / MessageChannel

### BroadcastChannel — mechanism (as read)

MDN: "The `BroadcastChannel` interface represents a named channel that
any browsing context of a given origin can subscribe to. It allows
communication between different documents (in different windows, tabs,
frames or iframes) of the same origin. Messages are broadcasted via a
`message` event fired at all `BroadcastChannel` objects listening to the
channel, except the object that sent the message." `new BroadcastChannel(name)`
joins the channel; `postMessage(message)` sends to every other subscriber;
`close()` leaves it. It is available in Web Workers too.

The security properties that matter were read in the SkillAudit analysis
and the MDN definition together: creating a channel takes a single string
— the channel name — and any browsing context (tab, iframe, worker,
shared worker, service worker) on the exact same origin that constructs
a `BroadcastChannel` with the same name joins the same logical channel.
"There is no registration step, no capability token, no authentication
handshake, and no way to configure a channel so that only specific tabs
receive its messages. The channel name is therefore the entire access
control mechanism." If the name is static and predictable (the example
given is the literal `'tool-results'`), any same-origin code that knows
or guesses it is a full participant: it can receive all messages and post
messages of its own that the client will receive "without any indication
that they did not come from the expected source". Crucially:
"BroadcastChannel has no message authentication and no sender identity.
The `MessageEvent` delivered to an `onmessage` handler has no `origin`
property, no `source` window reference, and no signature."

The krzton.com summary states the contrast with `postMessage` plainly:
"`postMessage` = point-to-point across origins; BroadcastChannel =
same-origin pub/sub", and "it does not utilize publish subscribe pattern,
only direct messages (and one needs target window handle)". The tooldune
table makes the same point: `postMessage` is point-to-point across
origins; BroadcastChannel is same-origin pub/sub.

### MessageChannel / MessagePort — mechanism (as read)

MDN Channel Messaging API: "The Channel Messaging API allows two separate
scripts running in different browsing contexts attached to the same
document (e.g., two IFrames, or the main document and an IFrame, two
documents via a `SharedWorker`, or two workers) to communicate directly,
passing messages between one another through two-way channels (or pipes)
with a port at each end." `new MessageChannel()` creates `port1` and
`port2`; the creating app keeps one port and transfers the other to the
other browsing context using `window.postMessage` with the port in the
transfer list. "When these transferable objects are transferred, they are
no longer usable on the context they previously belonged to." The other
context listens with `onmessage` and replies with `MessagePort.postMessage`.
MDN `MessagePort.postMessage`: "sends a message from the port, and
optionally, transfers ownership of objects to other browsing contexts";
transferable objects given to the destination "are no longer usable on
the sending side". The MDN agent-communication guide adds that a port
itself can be transferred, and that messages are structured-clone copies
(except transferred objects, which are detached at the source).

Unlike `window.postMessage`, a `MessagePort` carries no `targetOrigin`
and no `origin` check of its own — the security of the channel is exactly
the security of the `postMessage` that delivered the port. The Chromium
bug report read (issues.chromium.org 517150523, Chrome Custom Tabs)
shows the failure mode concretely: a lifecycle flaw let a stale
`WebContents` receive a wildcard-target `MessagePort` intended for a
different origin after a cross-document navigation — i.e. a port delivered
to the wrong document is a live channel to that document.

- **Source URL:** https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel
  and https://developer.mozilla.org/en-US/docs/web/API/Channel_Messaging_API
  and https://developer.mozilla.org/en-US/docs/Web/API/MessagePort/postMessage
  and https://www.skillaudit.dev/seo/mcp-server-broadcast-channel-security.html
- **Where the credential sits:** the `data` of a `BroadcastChannel`
  message (any structured-cloneable object — strings, objects, arrays);
  the `data` of a `MessagePort` message; the transferred `MessagePort`
  object itself in a `postMessage` transfer list.
- **Gadget / observer:** for BroadcastChannel — *every* same-origin
  browsing context that constructs a channel with the same name,
  including a stored-XSS payload in another part of the app, a service
  worker, or a shared worker; there is no sender identity to distinguish
  them. For MessageChannel — whoever holds the other port; whoever
  receives the port via the (possibly wildcard, possibly misdirected)
  `postMessage` that transferred it.
- **Engine must track:** SOURCE: `new BroadcastChannel(name)` +
  `postMessage(tainted)` — the channel *name string itself* is a taint
  label: the engine must record literal/predictable names and treat any
  same-origin construction with that name as a subscriber. PROPAGATION:
  BroadcastChannel delivery is fan-out to all same-origin subscribers
  except the sender; model `onmessage` / `addEventListener('message')`
  on a `BroadcastChannel` as receiving tainted `event.data` with NO
  `event.origin` / `event.source` to validate — an origin check on a
  BroadcastChannel message is a no-op / false sense of security and must
  be flagged, not treated as a sanitiser. MessageChannel propagation is
  point-to-point through the port: track `new MessageChannel()`,
  `port1`/`port2` identity, and the `postMessage(msg, transfer=[port])`
  that hands a port over — after transfer, the sender's port is detached
  (taint no longer flows from the sender side) and the recipient's port
  is the live channel. SINK: `BroadcastChannel.onmessage` handlers and
  `MessagePort.onmessage` handlers that read credential fields, and any
  exfiltration fed by them; also `postMessage` calls that *forward* a
  BroadcastChannel/ MessagePort message onward (relay). A `postMessage`
  with `'*'` that transfers a port is a wildcard port leak (see §5).

---

## 5. postMessage (baseline, for contrast) and the GIS popup

This harvester covers postMessage only as the baseline the other channels
are measured against, and for the Google Identity Services (GIS) popup,
which is a postMessage flow with its own failure modes. The main
postMessage harvest is a separate deliverable; only GIS-specific facts
read here are recorded.

### GIS — two libraries, two credential shapes (as read)

Google's current library is Google Identity Services (GIS); the older
Google Sign-In platform library (`gapi.auth2`) is deprecated/retired
(Google migration guide, search result). GIS separates authentication
(ID token) from authorization (access token / authorization code).

- **Sign in with Google** (`google.accounts.id`): `initialize` with
  `client_id` and a `callback` that "handles ID tokens. Google One Tap
  and the Sign In With Google button `popup` UX mode use this attribute"
  (Google GIS JS reference, `IdConfiguration`). `ux_mode` is `"popup"`
  (default) or `"redirect"`; `login_uri` is the login endpoint used by
  `redirect` mode and "must exactly match one of the authorized redirect
  URIs", and the login endpoint "must handle POST requests containing a
  `credential` parameter with an ID token value in the body". The
  credential response passed to the `callback` "includes a base64-encoded
  JWT ID token in the `credential` field and information on how the user
  signed in in the `select_by` field". `use_fedcm_for_prompt` /
  `use_fedcm_for_button` let the browser (FedCM) mediate the prompt.
- **Authorization** (`google.accounts.oauth2`): `initCodeClient` (code
  flow) and `initTokenClient` (token/implicit flow). For `initCodeClient`,
  `redirect_uri` is "Required for redirect UX… When `ux_mode: 'popup'`
  is used this parameter is ignored and `redirect_uri` defaults to the
  origin of the page that calls `initCodeClient`." `callback` is
  "Required for popup UX. The JavaScript function that handles returned
  code response." `ux_mode` is `popup` (default) or `redirect`.
  `CodeResponse` carries `code`, `scope`, `state`, `error`,
  `error_description`, `error_uri`. `TokenResponse` carries
  `access_token`, `expires_in`, `token_type`, `scope`, `state`, `error`.
  `error_callback` handles non-OAuth errors: `popup_failed_to_open`
  ("The popup window is failed to open"), `popup_closed` ("The popup
  window is closed before an OAuth response is returned"), `unknown`.

The GIS popup code flow's server-side exchange uses the literal
`redirect_uri` value `"postmessage"` — read in three independent
sources (dev.to Google Drive integration; blog.maffin.io code model;
tradesmentechnologies calendar API docs): the backend POSTs to
`https://oauth2.googleapis.com/token` with `redirect_uri: 'postmessage'`
because the code was obtained via the popup and "you've already sent the
message". A mismatch here produces `redirect_uri_mismatch` (exchangetuts
search result). The dev.to example also shows the common follow-on
mistake of storing the exchanged session in `localStorage`
(`localStorage.setItem('session', JSON.stringify(resp))`) — a storage
leak (see §3) immediately downstream of the GIS flow.

### GIS popup mechanics — the `gsi/transform` hop (as read)

The chrome-use write-up (blog.leeguoo.com) describes the three windows
behind "Sign in with Google" on a real site: (1) the Google button is a
cross-origin iframe from `accounts.google.com`; (2) clicking it opens a
popup where the user chooses an account; (3) after choosing, "Google does
not write the token into the URL. Instead, it redirects the popup to an
intermediate page: `accounts.google.com/gsi/transform`"; (4)
"`gsi/transform` does exactly one thing: it uses `window.opener` to
**postMessage the id_token back** to the original login page, the opener,
and then closes itself"; (5) the opener receives the token and the site
considers login successful. The generic popup pattern is the same in
non-Google flows (beingidea.com): the callback page must message the
opener — `window.opener.postMessage({type: 'oauth:done'}, 'https://yourapp.com')`
then `window.close()` — and the parent must check
`event.origin !== 'https://yourapp.com'` before trusting it, because
"Without this check, any site that opened your page can forge the
message." The same guide's rule is explicit: "Never pass tokens through
`postMessage`. Signal completion only; the session lives in an `HttpOnly`
cookie your server set during the exchange." The Gemini Enterprise
guide (techbytes.app) describes the same relay shape for third-party
connectors: the provider redirects to a relay page "which relays the
authorization code and state back to [the UI] through browser postMessage
before closing the popup".

### GIS / popup failure modes (as read)

- **Opener destroyed / relationship broken.** chrome-use: "The key is
  step 4: the token is shouted back from the popup **across windows** to
  the opener, relying on the `window.opener` relationship. Once that
  relationship breaks, the token is shouted into the void. The popup sits
  dumbly on `gsi/transform` without closing, [the site] never receives
  anything, and a few seconds later it bounces back to the login selection
  page." The fix in that write-up was to attach to the popup as soon as
  it was created, not destroy the opener, and let `gsi/transform`
  postMessage by itself. For the engine: a `gsi/transform` (or any relay)
  page that never closes and a parent that never receives a message is
  the observable signature of a broken-opener failure, not of "no token
  was issued".
- **Popup blocked / failed to open; user closes early.** GIS
  `error_callback` types `popup_failed_to_open` and `popup_closed`
  (Google oauth2 JS reference). The older `gapi.auth2` reference lists
  the same `popup_closed_by_user` outcome. AuthHero notes the
  popup-blocker variant for enterprise connections: a popup opened after
  a network round trip (not directly from the user click) "a strict
  blocker may refuse it" and the frame falls back to navigating to the
  provider, which a framing-denying provider leaves blank.
- **Popup vs redirect choice.** beingidea.com: "A full-page redirect is
  simpler and more reliable: no popup blockers, no cross-window
  messaging, and it works everywhere. Prefer it." A popup is chosen to
  preserve unsaved page state. GIS defaults to popup for both the button
  and the code/token clients.
- **No token in the URL (GIS sign-in).** Unlike the redirect code flow,
  the GIS sign-in popup does not put the token in the URL — it arrives
  via the `postMessage` from `gsi/transform` (or via the `callback`
  object). An engine that only watches URLs will miss the credential
  entirely; it must watch `message` events whose `origin` is
  `https://accounts.google.com` and whose data carries `credential` /
  `code` / `access_token`.
- **Cross-origin iframe + FedCM.** The button is a cross-origin iframe;
  One Tap can run in an intermediate-iframe mode (`allowed_parent_origin`
  lists the origins allowed to embed the intermediate iframe) and, on
  Chrome M125+ / Android M128+, via FedCM (`use_fedcm_for_prompt` /
  `use_fedcm_for_button`). These change which window/frame the message
  comes from — the engine must not assume the sender is always a popup
  `window.opener`.

- **Source URL:** https://developers.google.com/identity/gsi/web/reference/js-reference
  and https://developers.google.com/identity/oauth2/web/reference/js-reference
  and https://blog.leeguoo.com/en/posts/chrome-use-oauth-popup-login/
  and https://dev.to/tapan-7/google-drive-integration-from-oauth-setup-to-background-sync-4119
  and https://www.beingidea.com/blog/an-oauth-social-login-popup-system-with-facebook-google-and-twitter
- **Where the credential sits:** the `credential` field (base64 JWT
  `id_token`) of the GIS `CredentialResponse` passed to the JS
  `callback`; the `code` field of a GIS `CodeResponse`; the
  `access_token` field of a GIS `TokenResponse`; transiently, in the
  `gsi/transform` popup page's JS before it `postMessage`s it to
  `window.opener`. In redirect mode, the `credential` POST body field
  to `login_uri`. At the token endpoint, the exchange is keyed by
  `redirect_uri=postmessage` (a sentinel string, not a URL).
- **Gadget / observer:** the opener page's `callback` / `message`
  listener; any script on the opener origin (the token is delivered to
  page JS, so XSS on the opener reads it); the `gsi/transform` page
  itself; the backend token endpoint receiving `code` +
  `redirect_uri=postmessage`.
- **Engine must track:** SOURCE: GIS entry points —
  `google.accounts.id.initialize` (`callback`, `ux_mode`, `login_uri`),
  `google.accounts.oauth2.initCodeClient` / `initTokenClient`
  (`callback`, `ux_mode`, `redirect_uri`), `requestCode()` /
  `requestAccessToken()`, the `accounts.google.com/gsi/client` script
  load, and the `gsi/transform` navigation. PROPAGATION: the
  popup → opener `postMessage` hop (sender origin
  `https://accounts.google.com`, receiver = `window.opener`); the
  `callback(response)` invocation with `response.credential` /
  `response.code` / `response.access_token` as tainted fields; the
  `redirect_uri: 'postmessage'` sentinel at the token exchange — track
  it as a marker that the code came from a popup, not as a real URL
  (never resolve it as a redirect target). SINK: the `callback`
  function body, any `localStorage.setItem` / `fetch` fed by the
  callback argument, and the token-endpoint POST. FAILURE-MODE
  SIGNATURES to record as findings, not as "no leak": `popup_closed` /
  `popup_failed_to_open` errors, a `gsi/transform` page that stays open
  without a following `message` event on the opener, and a popup that
  navigates back to account selection. Also track `window.opener`
  nulling (`rel="noopener"`, `window.opener = null`) as a propagation
  break — a page that nulls its own opener cannot receive the GIS
  relay, and a page that is opened with `noopener` cannot be reached by
  it.

---

## 6. web_message response mode

### Mechanism (as read)

The IETF draft (draft-sakimura-oauth-wmrm-01): "This specification defines
a new response mode for RFC6749 that uses HTML5 Web Messaging (a.k.a
window.postMessage()) instead of the redirect for the Authorization
Response from the Authorization Endpoint. It defines two modes: simple
mode and relay mode." Simple mode "returns the Authorization Response
directly to the client web page"; relay mode "does not return the
Authorization Response directly to the client web page but returns it to
a child frame created by the client web page via the client web page"
and "can be used to protect the access token in the implicit grant case
by confining it within the origins of authorization server or resource
server and preventing it from being read by the client."

Simple mode, authenticated window (iframe): the Main Window creates an
iframe, sets the authorization-request URI as the iframe `src`, the
authorization server renders HTML/JS that sends the authorization
response as a web message to the Main Window. Simple mode, unauthenticated
window (popup): `window.open()`, the user may interact, and the response
is posted to `window.opener` instead of `window.parent` — "The
relationship of the window that accesses the Authorization Endpoint and
the Main Window is different. i.e., `window.parent` v.s. `window.opener`."
Relay mode adds a Message Target Window (an iframe created by the Main
Window): the unauthenticated window sends a Relay Request to the Main
Window, the Main Window returns a Relay Response, and the unauthenticated
window obtains the Message Target Window's window object from the
`MessageEvent` and sends the Authorization Response to it as a web
message — so the token never passes through the Main Window's JS.

Request parameters (draft §5): `response_mode` REQUIRED, ASCII string
`"web_message"`; `redirect_uri` REQUIRED — "The origin URI of the URI
of the Main Window. If `web_message_uri` is not specified, Authorization
Response will be sent to the origin specified by the `redirect_uri`."
`web_message_uri` OPTIONAL — "The origin URI that Message Target Window
references. When it is specified, Authorization Response will not be
returned to the `redirect_uri` but Relay Request/Responses are used."
`web_message_target` — "The DOM id value that points to the Message
Target Window. REQUIRED if `web_message_uri` is used." The draft's example
registers a `message` listener *before* sending the request, checks
`evt.origin != "https://as.example.com"` and returns, switches on
`evt.data.type === "authorization_response"`, closes `evt.source`, and
removes the listener.

### Delivery to "any path on a valid domain" — what the sources actually say

The sources do **not** say the response is delivered to a specific path.
They say it is delivered to an **origin** derived from the
`redirect_uri`, and that is precisely why "any path" matters:

- M7 response-modes docs: "The provider uses the validated full redirect
  URI as the `postMessage` target; the browser derives the receiving
  origin. The redirect remains a registered security boundary even though
  the provider does not navigate the secondary window to it." Its three
  modes are `web_message.opener` (postMessage to the opening window),
  `web_message.parent` (to the embedding parent), and `web_message`
  (opener when present, otherwise the embedding parent).
- AuthHero embedded login: "Messages are posted only to the origin of
  the login session's `redirect_uri`, which must be a registered
  callback." And: "The `redirect_uri` must be on the origin that owns
  the iframe: that origin is where the messages are posted."
- Auth0's `loginWithPopup` "requests `response_mode=web_message` and
  resolves when an `authorization_response` message arrives" (AuthHero);
  Okta's `okta_post_message` is "an adaptation of the Web Message
  Response Mode… for a single-page app to perform a sign-in flow in a
  pop-up window or an iFrame and receive the ID token, access token,
  and/or authorization code back in the parent page" (Okta `/authorize`
  docs, search result).

Consequence, stated as a deduction from the above and labelled as such:
because `postMessage` delivery is origin-scoped, **any page on that
origin that has a `message` listener can receive the response** — the
callback path in `redirect_uri` is not the delivery address, the origin
is. A listener on an unrelated path of the same origin (an error page, a
marketing page, a page with third-party scripts or XSS) is a valid
receiver. The `redirect_uri` path still matters as the *registered*
boundary (exact-match validation, RFC 9700 §4.1), but it does not confine
receipt. The engine must therefore treat the receiver as "any
`message` listener on the `redirect_uri` origin", not "the callback
page". Relay mode is the draft's answer to this: the token goes to a
designated child frame (the Message Target Window) instead of the Main
Window, so Main-Window JS never sees it.

Other facts read: AuthHero's embedded flow posts two message types from
the frame — `authhero:resize` and `authorization_response` — and the
listener must check both `event.origin` and `event.source`
(`event.source !== frame.contentWindow` → return); `response` "carries
the same fields the redirect would have carried: `code` and `state` on
success, `error` and `error_description` on failure". The frame is only
frameable by origins in `web_origins`; every other response carries
`Content-Security-Policy: frame-ancestors 'none'`. Social logins inside
an embedded frame open the provider in a popup and relay back through
the frame. `response_mode=form_post` cannot be embedded — "Use
`web_message`" (AuthHero).

- **Source URL:** https://www.ietf.org/archive/id/draft-sakimura-oauth-wmrm-01.html
  and https://docs.authhero.net/customization/embedded-login
  and https://www.m7.org/docs/api/sso.user.m7.org/response-modes.md
- **Where the credential sits:** the `data` object of the
  `authorization_response` `postMessage` — fields `code`, `state`
  (success) or `error`, `error_description` (failure), plus `iss` in
  some implementations (M7); in relay mode, the same object delivered
  to the Message Target Window instead of the Main Window. It never
  appears in a URL in this mode.
- **Gadget / observer:** any `message` listener on the
  `redirect_uri` origin (any path); the Message Target Window iframe in
  relay mode; the Main Window's listener in simple mode; any script on
  the receiving origin (the code is delivered to browser JS, so a public
  client with PKCE must bind it — AuthHero: "The authorization code
  reaches your JavaScript, as it does after a redirect for a public
  client. PKCE binds it to your page, and you must compare `state`").
- **Engine must track:** SOURCE: authorization requests with
  `response_mode=web_message` (and vendor variants
  `web_message.opener`, `web_message.parent`, `okta_post_message`),
  plus `web_message_uri` / `web_message_target` parameters.
  PROPAGATION: the `postMessage` from the authorization-server origin
  to the receiver — record `targetOrigin` as the *origin derived from
  `redirect_uri`* (not the full URI), record whether the receiver is
  `window.opener`, `window.parent`, or a named Message Target Window,
  and record the relay handshake (Relay Request → Relay Response →
  Authorization Response) as a three-hop propagation chain. SINK: every
  `message` listener on the `redirect_uri` origin, regardless of path —
  the engine must enumerate listeners per origin, not per callback
  path, and flag any listener on a non-callback path as a receiver.
  Also track the listener's validation: `event.origin` exact check,
  `event.source` identity check, `data.type === "authorization_response"`
  dispatch, and `state` comparison — absence of any of these is a
  finding, not a sanitiser. Track `web_origins` / `frame-ancestors`
  allowlists as the framing gate, not as a message gate.

---

## 7. form_post response mode

### Mechanism (as read)

OpenID Connect, OAuth 2.0 Form Post Response Mode (draft 03): "In this
mode, Authorization Response parameters are encoded as HTML form values
that are auto-submitted in the User Agent, and thus are transmitted via
the HTTP POST method to the Client, with the result parameters being
encoded in the body using the `application/x-www-form-urlencoded`
format. The action attribute of the form MUST be the Client's Redirection
URI. The method of the form attribute MUST be POST." Any user-agent
technique MAY cause submission (submit control, client-side script), but
"The Client MUST be able to process the message without regard for the
mechanism by which the form submission was initiated." The worked example
(Appendix A): the authorization server returns `200 OK`,
`Content-Type: text/html`, `Cache-Control: no-store`, `Pragma: no-cache`,
an HTML page with `<body onload="javascript:document.forms[0].submit()">`
and a form whose `action` is the client callback and whose hidden inputs
are `state` and `id_token`; the browser then POSTs
`application/x-www-form-urlencoded` to the client. The security
considerations (§4) state the point: "there are security implications to
encoding response values in the query string and in the fragment value.
Some of these concerns can be addressed by using the Form Post Response
Mode. In particular, it is safe to return Authorization Response
parameters whose default Response Modes are the query encoding or the
fragment encoding using the form_post Response Mode."

FusionAuth (search result) states the operational consequences: the
client receives the parameters in the POST body "rather than in the URL",
which keeps them "out of browser history, referrer headers, and server
access logs"; the redirect URI "must accept `POST` requests when using
`form_post`. If your endpoint only handles `GET` requests, the form
submission will fail." It works with both the authorization-code grant
and the implicit grant. Okta (search result) notes the same for its
`/authorize` endpoint and that the `Referrer-Policy: no-referrer` header
is automatically included when fragment or query modes are used — i.e.
the provider treats `form_post` as the mode that does not need that
workaround. RFC 9700 §4.2 and §4.3 both recommend `form_post` as a
countermeasure (see §§8–9 below). AuthHero notes the embedding limit:
"`response_mode=form_post` cannot be embedded. Use `web_message`."

### What form_post does and does not fix (as read)

It removes the credential from the URL, so it removes the Referer leak
(§2), the browser-history leak (§9), and server access-log exposure of
the URL. It does **not** remove the credential from the HTTP request
itself: it sits in the POST body, so a server that logs request bodies,
a proxy that records them, or a callback endpoint that reflects the body
into a page (or into a subsequent redirect URL) can still expose it.
The auto-submit page is itself HTML/JS served by the authorization
server with `Cache-Control: no-store` — a script on that intermediate
page, or a script on the callback page that reads the POSTed values out
of the DOM / server response, is still in the trust path. The engine
must therefore not treat `form_post` as "credential never touches the
browser" — it touches the browser as form fields, just not as a URL.

- **Source URL:** https://www.openid.net/specs/oauth-v2-form-post-response-mode-1_0-03.html
  and https://fusionauth.io/docs/authentication/oauth/response-modes
- **Where the credential sits:** hidden `<input>` fields in an
  auto-submitted HTML form served by the authorization server, then the
  `application/x-www-form-urlencoded` POST body to the `redirect_uri`
  (`code` / `id_token` / `access_token` / `state`, per `response_type`).
  Never in the URL.
- **Gadget / observer:** the auto-submit page's JS (`document.forms[0].submit()`);
  the callback endpoint's server-side handler (which must accept POST);
  anything that logs or reflects POST bodies; any script on the callback
  page that the server renders with the values.
- **Engine must track:** SOURCE: authorization requests with
  `response_mode=form_post`. PROPAGATION: authorization-server HTML
  response → form fields (name/value pairs are the taint carriers) →
  POST body to `redirect_uri` → server handler → any rendering of those
  values into a response page. Track the `action` attribute (must equal
  the registered `redirect_uri`) and the `method="POST"` attribute as
  the mode's invariants. SINK: the POST handler, body-logging, and any
  DOM sink on the callback page fed by the POSTed values. Note the
  negative: do NOT create Referer/history sinks for a `form_post`
  response (the URL carries nothing), but DO create a sink if the
  handler redirects (302/303) with the values re-encoded into the new
  URL — that re-introduces §2/§9. Also record the failure mode: a
  callback endpoint that only handles GET fails the flow (observable
  as a failed submission, not a leak).

---

## 8. RFC 9700 — §4.1 Insufficient Redirection URI Validation

### What was read

RFC 9700 §2.1 (lines 197–205 as read): "When comparing client
redirection URIs against pre-registered URIs, authorization servers MUST
utilize exact string matching except for port numbers in `localhost`
redirection URIs of native apps (see Section 4.1.3). This measure
contributes to the prevention of leakage of authorization codes and
access tokens (see Section 4.1)." §4.1.3 (lines 972–983): "The complexity
of implementing and managing pattern matching correctly obviously causes
security issues. This document therefore advises simplifying the required
logic and configuration by using exact redirection URI matching. This
means the authorization server MUST ensure that the two URIs are equal;
see Section 6.2.1 of [RFC3986], Simple String Comparison, for details.
The only exception is native apps using a `localhost` URI: In this case,
the authorization server MUST allow variable port numbers as described
in Section 7.3 of [RFC8252]."

The attacks §4.1 documents (lines 750–1019 as read):

- **Wildcard-as-any-character.** Pattern `https://*.somesite.example/*`
  intended to mean "any subdomain" is implemented as "any character", so
  `https://attacker.example/.somesite.example` matches, and the code is
  "issued and immediately sent to the attacker's domain". For a public
  client the attacker then exchanges the code; for a confidential client
  the attacker uses code injection (§4.5).
- **Subdomain takeover.** Even a correctly implemented wildcard fails if
  an attacker establishes a host/subdomain in the allowed domain, e.g.
  via an outdated CNAME pointing at a dangling external name.
- **Open-redirect + fragment reattachment (implicit / `response_mode=fragment`).**
  A registered pattern such as `https://client.somesite.example/cb?*`
  combined with a client open redirector (`redirect_to` parameter, 303
  redirect) lets the attacker have the authorization server issue
  `#access_token=…` to the legitimate callback, have the callback's
  open redirector 303 to `https://attacker.example/` with a `Location`
  header containing no fragment, and have the browser reattach the
  original fragment: the user lands on
  `https://attacker.example/#access_token=…` and "The attacker's page
  at `attacker.example` can then access the fragment and obtain the
  access token." The RFC notes browsers reattach fragments "only if the
  URL in the Location header does not already contain a fragment", so
  servers "MAY prevent browsers from reattaching fragments to redirection
  URLs by attaching an arbitrary fragment identifier, for example `#_`,
  to URLs in Location headers."
- **Additional recommendations (§4.1.3):** web servers hosting
  redirection URIs "MUST NOT expose open redirectors (see Section
  4.11)"; clients "SHOULD use the authorization code response type
  instead of response types that cause access token issuance at the
  authorization endpoint"; if the origin and integrity of the request
  can be verified (e.g. RFC 9101 / RFC 9126 with client authentication),
  the server "MAY trust the redirection URI without further checks".

§4.11 (open redirection, summarised in the privileged.id table as
"Open redirectors on client or AS — §4.11 — MUST NOT expose") and §2.1
("Clients and authorization servers MUST NOT expose URLs that forward
the user's browser to arbitrary URIs obtained from a query parameter")
are the companion rules: an open redirector anywhere on the redirect
host is an OAuth vulnerability, because it is the second hop that
carries the credential to the attacker.

- **Source URL:** https://www.rfc-editor.org/rfc/rfc9700.html (§2.1,
  §4.1 / §4.1.3, §4.11)
- **Where the credential sits:** the authorization response delivered
  to the (attacker-controlled or open-redirector) `redirect_uri` — in
  the query (`?code=…`) for the code flow, in the fragment
  (`#access_token=…`) for implicit / `response_mode=fragment`.
- **Gadget / observer:** the authorization server's pattern-matching
  validator; the attacker's host/subdomain; the client's open
  redirector endpoint (`?redirect_to=…`); the browser's fragment
  reattachment on 303 redirects with a fragment-less `Location`.
- **Engine must track:** SOURCE: the `redirect_uri` parameter of every
  authorization request and the registered `redirect_uri` set for the
  client. PROPAGATION: the authorization server's comparison — model
  exact-string comparison as the only safe gate; flag prefix, wildcard,
  pattern, and "host-only" matching as taint-passing (the credential
  is delivered to the matched URI). Track open redirectors on the
  redirect host as propagation edges: a redirect URI containing a
  redirect parameter (`redirect_to`, `to`, `next`, `url`, etc.) whose
  value is attacker-controlled is a tainted hop. Track fragment
  reattachment: a 303/302 `Location` without a fragment carries the
  *previous* URL's fragment forward — model the fragment as surviving
  every redirect in the chain unless the `Location` already contains a
  fragment (e.g. `#_`). SINK: any host that is not the exact registered
  `redirect_uri` host+path receiving a `code` or `access_token`, and any
  open-redirector hop in the chain.

---

## 9. RFC 9700 — §4.2 Credential Leakage via Referer Headers; §4.3 Credential Leakage via Browser History

§4.2 is covered in full in §2 above (mechanism, sources, engine
tracking). This section records §4.3 and the §4.2/§4.3 relationship.

### §4.3 Browser history (as read, RFC lines 1137–1184)

"Authorization codes and access tokens can end up in the browser's
history of visited URLs, enabling the attacks described in the
following." The code case: "When a browser navigates to
`client.example/redirection_endpoint?code=abcd` as a result of a
redirect from a provider's authorization endpoint, the URL including the
authorization code may end up in the browser's history. An attacker with
access to the device could obtain the code and try to replay it."
Countermeasures: authorization-code replay prevention (RFC 6819
§4.4.1.1 and RFC 9700 §4.5), and "Use the form post response mode
instead of redirect for the authorization response (see [OAuth.Post])."
The token case: "An access token may end up in the browser history if a
client or a website that already has a token deliberately navigates to a
page like `provider.com/get_user_profile?access_token=…` … but in
practice websites often pass access tokens in query parameters." And for
implicit grant: a URL like
`client.example/redirection_endpoint#access_token=…` ends up "in the
browser history as a result of a redirect from a provider's
authorization endpoint." Countermeasure: "Clients MUST NOT pass access
tokens in a URI query parameter in the way described in Section 2.3 of
[RFC6750]. The authorization code grant or alternative OAuth response
modes like the form post response mode [OAuth.Post] can be used to this
end."

The hectal.in write-up adds the JS-side history leak for the implicit
flow: the analytics call in its example sends the full address including
`#access_token=…` because "Any code on the page can read `location.href`",
and deleting a `history.replaceState(…)` call leaves the token in the
address bar/history. The Manning ch. 7 FAQ states the same rule in one
line: "Putting tokens in query parameters leaks them via logs, browser
history, `Referer` headers, and copy/paste. Use the HTTP Authorization
header: `Authorization: Bearer …`."

### §4.2 + §4.3 together (as read)

Both sections recommend `form_post` as the response mode that removes
the credential from the URL entirely. Both are mitigated, not eliminated,
by single-use/short-lived codes and by PKCE binding: RFC 9700 §4.2
states the race explicitly — invalidating a code after first use "does
not mitigate the attack if the attacker manages to exchange the code for
a token before the legitimate client does so", which is why RFC 6749
further recommends revoking all tokens issued from a twice-redeemed code.

- **Source URL:** https://www.rfc-editor.org/rfc/rfc9700.html (§4.2,
  lines 1021–1135; §4.3, lines 1137–1184 as read)
  and https://www.hectal.in/auth/topic/phase-9/why-implicit-died
- **Where the credential sits:** the browser history entry for the
  callback URL — query (`?code=…`) or fragment (`#access_token=…`);
  also any URL the client itself constructs with `?access_token=…`.
- **Gadget / observer:** anyone with access to the device / browser
  profile (history, and — per the sources — extensions and scripts that
  can read `location.href` / history state); server access logs and
  analytics endpoints that receive the full URL.
- **Engine must track:** SOURCE: any navigation whose URL carries a
  credential in query or fragment. PROPAGATION: the history entry itself
  is a persistent taint store — model `history.pushState` /
  `history.replaceState` as the sanitiser that removes the credential
  from the visible URL (and flag its absence after a fragment/query
  callback as a leak: the credential remains in history and in
  `location.href`); model `location.href` reads as re-exposing history
  taint to JS. SINK: history reads, `location.href` copies into fetch /
  analytics / logs, and any navigation to a URL built as
  `…?access_token=…` (RFC 6750 §2.3 pattern — a MUST NOT in RFC 9700
  §4.3). Cross-reference with §2: a history entry and a `Referer`
  header are two different sinks fed by the same URL source; the engine
  must not conflate them (fragment reaches history but, per spec, not
  `Referer`).

---

## 10. RFC 9700 — §2.1.2 Implicit flow deprecation (and §2.1.1 code flow)

### What was read

RFC 9700 §2.1 (lines 325–365 as read): "The implicit grant (response
type `token`) and other response types causing the authorization server
to issue access tokens in the authorization response are vulnerable to
access token leakage and access token replay as described in Sections
4.1, 4.2, 4.3, and 4.6." "Moreover, no standardized method for
sender-constraining exists to bind access tokens to a specific client
(as recommended in Section 2.2) when the access tokens are issued in the
authorization response. This means that an attacker can use the leaked or
stolen access token at a resource endpoint." The normative conclusion:
"In order to avoid these issues, clients SHOULD NOT use the implicit
grant (response type `token`) or other response types issuing access
tokens in the authorization response, unless access token injection in
the authorization response is prevented and the aforementioned token
leakage vectors are mitigated." "Clients SHOULD instead use the response
type `code` (i.e., authorization code grant type) as specified in
Section 2.1.1 or any other response type that causes the authorization
server to issue access tokens in the token response, such as the
`code id_token` response type." The code flow "allows the authorization
server to detect replay attempts by attackers and generally reduces the
attack surface since access tokens are not exposed in URLs. It also
allows the authorization server to sender-constrain the issued tokens
(see Section 2.2)."

The privileged.id summary table (search result) records the same
requirement as: "Using the implicit grant — 2.1.2 — SHOULD NOT". The
hectal.in write-up states the underlying reason in one line: "The
implicit flow put the access token in the address bar's fragment, where
history, scripts and extensions can read it and nothing proves who it
was issued to. RFC 9700 says not to use it, and says never to use the
password grant." It also notes the historical reason the flow existed
(2012: a script on one origin could not call another origin's token
endpoint because CORS was not yet common) and that the reason is gone.
The Manning ch. 9 FAQ and the tyrusrc page both record the operational
rule: "Mandate Authorization Code + PKCE; deprecate implicit and hybrid
flows entirely."

Note on section numbering: the task brief cites "2.1.2 (implicit flow
deprecation)". In the RFC text as read, the implicit-grant paragraph
sits in §2.1 (Protecting Redirect-Based Flows) and the summary tables
cite it as §2.1.2; the authorization-code grant it recommends is §2.1.1.
The content, not the number, is what was verified against the text.

- **Source URL:** https://www.rfc-editor.org/rfc/rfc9700.html (§2.1,
  lines 325–365 as read) and https://www.hectal.in/auth/topic/phase-9/why-implicit-died
  and https://privileged.id/protocols/oauth-security-mistakes/
- **Where the credential sits:** the fragment of the authorization
  response URL (`#access_token=…&token_type=bearer&expires_in=…&state=…`)
  — in the address bar, in browser history, readable by any script on
  the callback page via `location.hash` / `location.href`, and by
  extensions.
- **Gadget / observer:** any script or extension on the callback page;
  browser history; any open redirector that reattaches the fragment (§8);
  any analytics/fetch call that copies `location.href`.
- **Engine must track:** SOURCE: authorization requests with
  `response_type=token`, `token id_token`, `id_token token`, or any
  hybrid response type, and any `response_mode=fragment` (which puts
  even a `code` response's values in the fragment position — the
  fragment-reattachment attack in §8 applies to those too). PROPAGATION:
  fragment taint must be tracked as URL taint that is *not* sent to the
  server and *not* (per spec) sent in `Referer`, but *is* readable by
  page JS, *is* stored in history, and *is* reattached across redirects
  whose `Location` lacks a fragment. SINK: `location.hash` /
  `location.href` reads on the callback page, history, open-redirector
  hops, and any token use at a resource server without sender
  constraint (no DPoP / mTLS binding — RFC 9700 §2.2, §4.10.1 — means a
  leaked token is directly replayable). Flag every implicit/hybrid flow
  as a finding in itself (SHOULD NOT), regardless of whether a concrete
  leak sink is also found.

---

## 11. Cross-channel summary — what the universal taint engine must track

| Channel | Credential location | Primary observer | Engine source | Engine sink | Key propagation rule |
|---|---|---|---|---|---|
| window.name (§1) | `window.name` string | Next origin the tab visits; iframe parent after proxy re-navigation; `setTimeout`/`eval` sinks | Assignments to `window.name`; URL → `window.name` copies | Reads of `window.name` after navigation; code-evaluation sinks | Survives navigation (historical); modern browsers clear on cross-origin top-level navigation — conditional, browser-dependent |
| Referer (§2, RFC 9700 §4.2) | Callback URL query (`?code=&state=`); fragment only via browser bug | Third-party subresource / external link target; server logs | Callback / authorize URL (`location.href/search/hash`) | Cross-origin subresource loads and navigations from a credential URL | `Referer` carries query, never fragment (per spec); `Referrer-Policy` / default `strict-origin-when-cross-origin` gates full-URL vs origin-only vs none |
| Storage (§3) | `localStorage` / `sessionStorage` key; IndexedDB record | Any same-origin script; other tabs via `getItem` or `storage` event | `setItem` / IndexedDB `put` with tainted value | `getItem` / IndexedDB reads; `storage` event handlers (`e.newValue`); exfiltration fed by a storage read | `localStorage` → other tabs via `storage` events (not the writer tab); `clear()` broadcasts null key/old/new; `sessionStorage` is per-tab; IndexedDB is origin-shared, no built-in event |
| BroadcastChannel (§4) | `BroadcastChannel` message `data` | Every same-origin context with the same channel name | `new BroadcastChannel(name)` + `postMessage(tainted)` | `onmessage` handlers on that channel | Fan-out to all same-origin subscribers except sender; no `origin`/`source`/signature on the event — no origin check is possible |
| MessageChannel (§4) | `MessagePort` message `data`; the port itself | Holder of the other port | `new MessageChannel()`; `postMessage(msg, transfer=[port])` | `MessagePort.onmessage` | Point-to-point; port transfer detaches it from the sender; security = security of the `postMessage` that delivered the port |
| GIS popup (§5) | `CredentialResponse.credential` (JWT); `CodeResponse.code`; `TokenResponse.access_token`; `gsi/transform` page JS | Opener `callback` / `message` listener; any opener-origin script; token endpoint (`redirect_uri=postmessage`) | `google.accounts.id.initialize`, `initCodeClient`, `initTokenClient`, `gsi/client` load, `gsi/transform` navigation | `callback` body; `localStorage`/fetch fed by callback; token-endpoint POST | Popup → opener `postMessage` via `window.opener`; broken opener = token "shouted into the void", popup stays on `gsi/transform`; `popup_closed` / `popup_failed_to_open` are failure signatures |
| web_message (§6) | `authorization_response` message `data` (`code`/`state` or `error`) | Any `message` listener on the `redirect_uri` origin (any path); Message Target Window in relay mode | `response_mode=web_message` (+ `.opener` / `.parent`, `okta_post_message`); `web_message_uri` / `web_message_target` | Every `message` listener on that origin, regardless of path | Delivery is origin-scoped, not path-scoped; relay mode routes to a designated child frame so Main-Window JS never sees the token |
| form_post (§7) | Hidden form fields; POST body (`application/x-www-form-urlencoded`) | Auto-submit page JS; POST handler; body loggers | `response_mode=form_post` | POST handler; body logging; DOM sinks fed by POSTed values | Form fields → POST body → handler; removes URL/Referer/history sinks; re-introduced if the handler redirects with values in the URL |
| Redirect URI (§8, RFC 9700 §4.1) | Response delivered to the matched `redirect_uri` (query or fragment) | Attacker host/subdomain; open redirector | `redirect_uri` request parameter + registered set | Any non-exact-registered host receiving `code`/`token`; open-redirector hops | Exact-string match is the only safe gate; fragment reattaches across fragment-less `Location` redirects |
| Browser history (§9, RFC 9700 §4.3) | History entry for callback URL (query or fragment); `?access_token=` URLs | Device/profile access; scripts reading `location.href` | Any navigation to a credential-bearing URL | History reads; `location.href` copies into fetch/analytics/logs; `?access_token=` constructions | `history.replaceState` removes the credential from the visible URL — flag its absence; fragment reaches history but (per spec) not `Referer` |
| Implicit flow (§10, RFC 9700 §2.1.2) | Fragment `#access_token=…` | Page scripts, extensions, history, open redirectors | `response_type=token` / hybrid; `response_mode=fragment` | `location.hash`/`href` reads; history; redirector hops; resource-server use without sender constraint | Fragment taint: not sent to server, not in `Referer` (per spec), but readable by JS, stored in history, reattached across redirects |

### Engine implications (synthesis — each point is grounded in a section above)

1. **The URL is not one source; it is three.** Query, fragment, and
   whole-URL (`location.href`) have different propagation rules:
   query goes to the server, into logs, into `Referer`, and into
   history; fragment goes to none of those *by specification* but goes
   to page JS, history, and fragment-reattaching redirects; the whole
   URL goes wherever JS copies it. The engine needs three distinct
   taint labels (`url.query`, `url.fragment`, `url.full`), not one
   `url` label.
2. **Receivers are origins, not pages.** `web_message` delivery,
   `BroadcastChannel` subscription, and storage are all origin-scoped.
   Enumerate listeners/stores per origin; a listener on an unrelated
   path of the callback origin is a live receiver.
3. **The `message` event is not uniform.** `window.postMessage` events
   carry `origin` and `source` (validatable); `BroadcastChannel` events
   carry neither; `MessagePort` events carry neither and their trust
   comes from the port-delivery hop. A single "message listener" sink
   type will produce false sanitisers — the engine must distinguish
   the three.
4. **Navigation is a propagation step, not a reset.** `window.name`
   survives it (historically), fragments reattach across it, history
   records it, and `Referer` is emitted by it. Model navigation as a
   taint-carrying edge with browser-conditional clearing (window.name)
   and fragment rules, not as a clean boundary.
5. **Storage is a persistent, fan-out store.** `localStorage` and
   IndexedDB outlive the tab and the browser restart; `localStorage`
   writes fan out to other tabs via `storage` events carrying the new
   value. The engine must model storage as a shared origin store with
   cross-tab edges, and must handle the `clear()` null-broadcast trap.
6. **Failure modes are findings.** A GIS popup stuck on
   `gsi/transform`, a `popup_closed` error, a `form_post` to a
   GET-only endpoint, and a `storage` listener that misses `clear()`
   are all observable signatures — record them as engine findings,
   not as "no credential observed".
7. **Response mode changes the sink set.** `query` → Referer/history;
   `fragment` → history/JS/redirect-reattachment;
   `form_post` → POST-body/handler; `web_message` → origin-wide
   `message` listeners. The engine must select sinks from the
   `response_mode` actually requested, and flag implicit/hybrid
   (`response_type=token`) as a SHOULD NOT finding per RFC 9700 §2.1.2
   even when no sink fires.

### Gaps / not verified (read, not assumed)

- Whether a given live site actually uses `response_mode=web_message`,
  `form_post`, or a GIS popup was **not** checked here — this harvest
  records the mechanisms and the public documentation, not per-site
  deployment. Per-site detection belongs to the scanner, using the
  source/sink signatures in §§1–10.
- Browser behaviour for `window.name` clearing and storage partitioning
  is version- and navigation-dependent (Firefox 88+ clears on
  cross-origin top-level navigation except pop-ups; Safari clears;
  Chromium was "planning to" at the time of the Mozilla post). The
  engine must record the browser/version it observed rather than
  hard-coding one behaviour.
- The Web Message Response Mode draft cited (draft-sakimura-oauth-wmrm-01)
  expired 11 May 2024 and is "work in progress"; vendor implementations
  (Auth0 `loginWithPopup`, Okta `okta_post_message`, M7
  `web_message.opener` / `.parent`) follow it with local variations —
  the engine must match on the parameter values actually seen, not
  assume strict draft compliance.

---

## Sources

Full pages opened with `browser.open` (10):

1. RFC 9700, Best Current Practice for OAuth 2.0 Security (BCP 240,
   January 2025) — https://www.rfc-editor.org/rfc/rfc9700.html
   (§2.1 lines 197–205 and 325–365; §4.1/§4.1.3 lines 750–1019;
   §4.2 lines 1021–1135; §4.3 lines 1137–1184, as read)
2. MDN, `Window.name` — https://developer.mozilla.org/en-US/docs/Web/API/Window/name
3. Mozilla Security Blog, "Firefox 88 combats window.name privacy
   abuses" — https://blog.mozilla.org/security/2021/04/19/firefox-88-combats-window-name-privacy-abuses/
4. IETF draft-sakimura-oauth-wmrm-01, OAuth 2.0 Web Message Response
   Mode — https://www.ietf.org/archive/id/draft-sakimura-oauth-wmrm-01.html
5. OpenID Connect, OAuth 2.0 Form Post Response Mode, draft 03 —
   https://www.openid.net/specs/oauth-v2-form-post-response-mode-1_0-03.html
6. AuthHero docs, "Embedded Login (iframe)" —
   https://docs.authhero.net/customization/embedded-login
7. MDN, BroadcastChannel — https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel
8. MDN, Web Storage API — https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API
9. Google for Developers, "Sign in with Google JavaScript API
   reference" — https://developers.google.com/identity/gsi/web/reference/js-reference
10. Google for Developers, "Google Account Authorization JavaScript API
    reference" — https://developers.google.com/identity/oauth2/web/reference/js-reference

Search-result pages read via `browser.search` (25 distinct sources;
snippets read, full pages not opened):

11. Manning, OAuth 2 in Action, ch. 7 (Common client vulnerabilities)
    — https://www.manning.com/preview/oauth-2-in-action/chapter-7
12. Manning, OAuth 2 in Action, ch. 9 (Common authorization server
    vulnerabilities) — https://www.manning.com/preview/oauth-2-in-action/chapter-9
13. tyrusrc, "OAuth Token Leak Vectors" —
    https://tyrusrc.github.io/learnfromscratch/learn/topics/web/oauth-token-leak-vectors/
14. hectal.in, "Why the Implicit Flow Died" —
    https://www.hectal.in/auth/topic/phase-9/why-implicit-died
15. Gill-Singh-A, OAuth 2.0 / OIDC field guide —
    https://Gill-Singh-A.github.io/field-guide/attack-surface/oauth.html
16. buaq.net / infosecwriteups, "Chaining a DOM XSS Sink, WAF Bypass,
    Cross-Origin Smuggling, and SDK Abuse into One Click Account [Takeover]"
    (window.name carrier) — https://buaq.net/go-427526.html
17. zeroo-day, "HTML5 Storage Risks" —
    https://github.com/zeroo-day/offensive-web-application-security/blob/HEAD/Crypto-and-Configuration/HTML5-Storage-Risks.md
18. Salman Rahman, The Senior Full Stack Handbook, "Web Storage and
    IndexedDB" — https://www.salmanrahman.com/handbook/book/part-2/storage-apis
19. DEV Community, "`localStorage.clear()` Tells Your Other Tabs Nothing
    They Are Listening For" —
    https://dev.to/session_replay/localstorageclear-tells-your-other-tabs-nothing-they-are-listening-for-499l
20. InterviewLane, "When should you use cookies, localStorage, or
    sessionStorage?" —
    https://www.interviewlane.com/questions/when-to-use-cookies-localstorage-or-sessionstorage
21. nhimg.org, "Browser Storage Security: localStorage, IndexedDB,
    Tokens" — https://nhimg.org/browser-token-storage-guide
22. browser-storage.com, "localStorage vs IndexedDB for Auth Tokens" —
    https://www.browser-storage.com/browser-storage-fundamentals-quotas/localstorage-vs-sessionstorage/localstorage-vs-indexeddb-for-auth-tokens/
23. SkillAudit, "MCP server BroadcastChannel security" —
    https://www.skillaudit.dev/seo/mcp-server-broadcast-channel-security.html
24. MDN, Channel Messaging API / MessagePort.postMessage —
    https://developer.mozilla.org/en-US/docs/web/API/Channel_Messaging_API
    and https://developer.mozilla.org/en-US/docs/Web/API/MessagePort/postMessage
25. MDN, "Referrer policy configuration" —
    https://developer.mozilla.org/en-US/docs/Web/Security/Practical_implementation_guides/Referrer_policy
26. M7 Docs, "Authorization response modes" —
    https://www.m7.org/docs/api/sso.user.m7.org/response-modes.md
27. FusionAuth docs, "OAuth Response Modes" —
    https://fusionauth.io/docs/authentication/oauth/response-modes
28. Okta docs, "/authorize" (`okta_post_message`, `form_post`) —
    http://developer.okta.com/docs/api/openapi/okta-oauth/oauth/orgas/authorizewithpost
29. DEV Community (Tapan Swain), "Google Drive Integration: From OAuth
    Setup to Background Sync" (GIS `initCodeClient`, `ux_mode: 'popup'`,
    `redirect_uri: 'postmessage'`) —
    https://dev.to/tapan-7/google-drive-integration-from-oauth-setup-to-background-sync-4119
30. Guo Li, "Letting an Agent Click Through 'Sign in with Google' by
    Itself" (`gsi/transform`, `window.opener` postMessage, broken-opener
    failure) — https://blog.leeguoo.com/en/posts/chrome-use-oauth-popup-login/
31. beingidea.com, "OAuth Social Login with Google, Facebook and X: A
    Secure Implementation Guide" (popup vs redirect, origin check, "Never
    pass tokens through postMessage") —
    https://www.beingidea.com/blog/an-oauth-social-login-popup-system-with-facebook-google-and-twitter
32. xjavascript.com, "How to Authenticate with Google via OAuth 2.0 in a
    Popup for Client-Side HTML5 Apps" (popup + PKCE + callback page
    postMessage) —
    https://www.xjavascript.com/blog/how-to-authenticate-with-google-via-oauth-2-0-in-a-popup/
33. privileged.id, "OAuth security mistakes: RFC 9700 in plain English" —
    https://privileged.id/protocols/oauth-security-mistakes/
34. Yesudeep Mangalapilly, "One Defect, Three Surfaces" (RFC 9700 §4.1.3
    exact matching) — https://yesudeep.com/blog/one-defect-three-surfaces/
35. blog.maffin.io, "Client side Google authorization code model"
    (`initCodeClient`, `redirect_uri: 'postmessage'`, `localStorage`
    session store) — https://blog.maffin.io/posts/client-side-google-authorization-code-model

Sources read: 35
