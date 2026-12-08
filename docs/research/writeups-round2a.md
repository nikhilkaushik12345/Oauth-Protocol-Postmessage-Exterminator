# Harvest Round 2A — HackerOne primaries (postMessage / OAuth)

Harvest date: 2026-12-08. Method: `browser.search` + `browser.open` on public
pages only, no sign-in. Defensive research only; no live testing, no real
credentials. All vulnerable patterns below are paraphrased from the public
reports; PoC payloads are summarised, not reproduced in runnable form.

Read-status key used per entry:
- **FULL** — the complete report body was read end to end (HackerOne page or a
  full-text mirror of the disclosed report).
- **DETAILED-EXCERPT** — a long indexed excerpt of the HackerOne report body
  (repro steps / PoC / impact) plus a secondary analysis was read; the live
  HackerOne page itself was not fully rendered in this session.
- **SUMMARY-ONLY** — only the title, programme metadata and a short summary /
  secondary analysis were available; mechanism detail is partial.
- **UNVERIFIED** — the report as tasked could not be confirmed to exist or its
  body could not be opened at all; nothing is invented for it.

Coverage: 7 FULL, 6 DETAILED-EXCERPT / SUMMARY-ONLY with mechanism detail,
4 SUMMARY-ONLY (title/metadata level), 2 UNVERIFIED. 17 writeup entries total
(9 tasked + 8 found by paginating HackerOne postMessage searches and following
links inside reports).

---

## 1. Semrush — OAuth `redirect_uri` bypass using IDN homograph attack resulting in user's access token leakage

- **Report:** HackerOne #861940
- **Researcher:** Yassine Aboukir
- **Year:** 2020 (disclosed 18 Jun 2020)
- **Severity / bounty:** Medium; $1,000; 265 votes
- **Source URL:** https://hackerone.com/reports/861940
- **Read status:** FULL (HackerOne page, complete body)

### Flow
1. Victim is logged in to Semrush and visits the attacker's authorisation URL:
   `oauth.semrush.com/oauth2/authorize?response_type=code&scope=user.info,projects.info,siteaudit.info&client_id=seoquake&redirect_uri=https://oauth.šemrush.com/oauth2/success`
   (the `redirect_uri` host uses a Latin `š`, not ASCII `s`).
2. Victim approves the SEOquake application.
3. The authorisation code is sent to `oauth.šemrush.com`, which the browser
   resolves as punycode `oauth.xn--emrush-9jb.com` — a domain the attacker
   registered.
4. Attacker exchanges the code for the victim's access token.

### Vulnerable pattern (paraphrased)
The OAuth server validates the `redirect_uri` host by string comparison
against an allowlist, but compares the raw Unicode string instead of the
normalised / punycode form. Any Unicode confusable of `semrush.com`
(`sémrush.com`, `sêmrush.com`, `sèmrûsh.com`, `šemrush.com`, …) passes the
check, while DNS and the browser treat it as a different, attacker-owned host.

### Listener pattern
No `postMessage` listener is involved in this report itself — the leak is a
server-side `redirect_uri` validation failure. (Its sibling Semrush report
#314814, entry 10 below, is the `postMessage` version of the same endpoint
family.)

### Origin check
Server-side allowlist string-equality on the `redirect_uri` host, with no
IDNA / Unicode normalisation before comparison.

### Sink
The authorisation code delivered to the attacker-controlled redirect host,
then the token endpoint (`POST /oauth2/access_token`).

### Impact
Victim's OAuth code leaks to an attacker domain; exchange yields unauthorised
access to the victim's Semrush account properties and data (user info,
projects, site-audit data).

### Fix
Normalise the `redirect_uri` host before validation: IDNA/punycode-encode,
apply Unicode confusable (UTS #39) checks, and compare the canonical ASCII
form against the allowlist; reject non-ASCII hosts outright where the
allowlist is ASCII-only.

### PATTERN it teaches
**redirect-uri-idn-homograph** — a `redirect_uri` allowlist that compares
Unicode strings without IDNA normalisation is bypassable by registering the
punycode twin of a lookalike domain.

---

## 2. Reddit — One-click account hijack for anyone using Apple sign-in with Reddit, due to response-type switch + leaking href to XSS on www.redditmedia.com

- **Report:** HackerOne #1567186
- **Researcher:** Frans Rosén (@fransrosen)
- **Year:** 2022 (reported 12 May 2022, disclosed 2 Aug 2022)
- **Severity / bounty:** Critical; $10,000; 509 votes
- **Source URL:** https://hackerone.com/reports/1567186
- **Read status:** FULL via full-text mirror (https://hexbrainai.com/report/1567186);
  the live HackerOne page in this session rendered only its navigation shell,
  so the mirror — which reproduces the disclosed report body verbatim — was
  used. Also known as Frans Rosén's "Dirty Dancing" Reddit case.

### Flow
1. Attacker extracts a `state` parameter from their own Apple sign-in flow
   with Reddit.
2. Attacker page embeds `www.redditmedia.com/gtm/jail?id=GTM-N3HH8D6&state=<attacker-state>`
   in an iframe. That page is an intentional JS sandbox, but it passes the
   parent window's current URL — fragment included — into the sandbox via
   `window.name`.
3. The sandboxed script builds an Apple sign-in link tainted with the
   attacker's `state`, and switches `response_type` from `code` to
   `code+id_token` and `response_mode` from `web_message` to `fragment`.
4. Victim clicks once and completes Apple sign-in. The main window URL
   becomes `https://reddit.com/#state=xxx&code=xxx&access_token=xxx`.
5. The sandboxed script (same origin as the iframe) reads the iframe's
   `window.name` — which now carries the token-bearing URL — and
   `postMessage`s it back to the attacker's page.
6. Attacker replays the stolen code/id_token by posting the `oauthDone`
   `postMessage` from an Apple-ID popup, signing in as the victim.

### Vulnerable pattern (paraphrased)
Three defects compose: (a) the relying party only *expects* tokens via
`response_mode=web_message` (a `postMessage` from the popup) but never
disables the IdP's other response modes, so an attacker can force
`response_mode=fragment` and land the code + access token in the main-window
URL fragment; (b) a same-origin sandbox page forwards the parent window's
full URL, fragment included, into `window.name` where sandboxed script can
read it; (c) the attacker's own `state` is smuggled through the victim's
flow, binding the stolen code to the attacker's session so it can be replayed.

### Listener pattern
Two listeners matter: the attacker's top-level page listens for
`postMessage`s containing `code`/`id_token` from the sandboxed iframe, and
the sandboxed GTM script installs `parent.window.onmessage` to catch the
token-bearing payload and re-broadcast it with `top.postMessage(e.data, '*')`.
Reddit's own legitimate listener expects `{method:'oauthDone', data:
{authorization:{code, id_token, state}}}` via `postMessage` from the Apple
popup — and accepts it from any opener that can present the right `state`.

### Origin check
Reddit's `web_message` flow trusts any `postMessage` arriving at
`reddit.com` carrying the expected shape; the fragment-delivery path has no
check at all, because Reddit never expected tokens to arrive that way.
`redirect_uri` is pinned to `https://reddit.com` / `https://www.reddit.com`
at Apple, which does not help: the token lands on the real Reddit origin,
where the sandbox gadget reads it.

### Sink
The URL fragment of `reddit.com` (code + access_token + id_token), read via
`window.name` of the redditmedia iframe; then Reddit's own OAuth-completion
`postMessage` handler, which logs the attacker in as the victim.

### Impact
One-click full account takeover of any Reddit user with Apple sign-in linked;
only one victim click required.

### Fix (researcher's own mitigation notes)
1. Strip the fragment before sending the location to `www.redditmedia.com`
   or any other party.
2. Restrict the Apple-ID `redirect_uri` to a page that cannot run attacker
   JavaScript. (Generalised: pin the allowed `response_type` /
   `response_mode` pairs at the IdP client and reject tokens arriving by an
   unexpected mode.)

### PATTERN it teaches
**response-mode-switch + fragment-to-sandbox-leak** — if the RP assumes
tokens only arrive via `web_message` but the IdP still honours
`response_mode=fragment`, the credential lands in the URL fragment, where
any same-origin script gadget (here: a `window.name` URL forwarder in a
sandbox) can harvest it; attacker-supplied `state` makes the stolen code
replayable.

---

## 3. TikTok — TikTok's pixel/sdk.js leaks current URL from websites using postMessage

- **Report:** HackerOne #1598749
- **Researcher:** Frans Rosén (@fransrosen)
- **Year:** 2022 (reported 13 Jun 2022, disclosed 30 Aug 2022)
- **Severity / bounty:** Medium (5.9; initially triaged High 7.1, lowered
  16 Jun 2022); $0; 79 votes
- **Source URL:** https://hackerone.com/reports/1598749
- **Read status:** SUMMARY-ONLY — the disclosed HackerOne page in this
  session renders only TikTok's summary and the timeline; the researcher's
  body text is not published on the page. Mechanism detail beyond the summary
  could not be verified from a primary source in this session.

### Flow (as far as the published summary establishes)
1. A website embeds the TikTok Pixel (`pixel/sdk.js`).
2. The SDK's `postMessage` handling leaks the embedding page's current URL
   to a party that should not receive it.
3. Where that URL carries an OAuth token (fragment or query), the token leaks
   with it.

### Vulnerable pattern (paraphrased)
Per TikTok's own published summary: "A vulnerability was found where an
oauth token could have been leaked due to an origin check bypass in the
TikTok Pixel SDK." The SDK running in third-party pages used `postMessage`
without a sufficient origin check, so the current page URL — the very thing
that can carry an OAuth code/token after a redirect — was exposed
cross-origin.

### Listener pattern
The Pixel SDK's `postMessage` listener/handler in `sdk.js` (exact handler
shape not published on the disclosed page).

### Origin check
Bypassable / insufficient origin check in the Pixel SDK — the precise check
is not in the published text, so no exact predicate is recorded here.

### Sink
The embedding page's current URL (including any OAuth token in fragment or
query), delivered cross-origin via `postMessage`.

### Impact
OAuth token leakage from any site embedding the TikTok Pixel, where the
landing URL carries a token.

### Fix
Not stated in the published summary. The class-level fix is: the SDK must
validate `event.origin` exactly before responding, and must never include
the full page URL (fragment included) in a cross-origin message.

### PATTERN it teaches
**third-party-sdk-url-leak** — a widely embedded third-party SDK that
`postMessage`s the host page's URL turns every OAuth callback landing on an
embedding site into a token leak; SDK `postMessage` handlers need the same
exact-origin discipline as first-party relay pages.

---

## 4. Basecamp — launchpad.37signals.com OAuth AS issues victim-bound credential to unverified attacker redirect → full CIA triad on Basecamp API

- **Report:** HackerOne #3955956
- **Researcher:** rootaccessxvv
- **Year:** 2026 (reported 20 Aug 2026, disclosed 30 Oct 2026)
- **Severity / bounty:** High on HackerOne (researcher-proposed CVSS 3.1
  `AV:N/AC:L/PR:L/UI:R/S:C/C:H/I:H/A:H` = 9.1 Critical); bounty not awarded;
  49 votes
- **Source URL:** https://hackerone.com/reports/3955956
- **Read status:** FULL (HackerOne page, all 338 lines)

### Flow
1. Any authenticated Basecamp user registers an OAuth2 client via
   `POST /integrations` with a self-chosen `redirect_uri`. No ownership
   proof, approval, or scheme/structure validation is performed.
2. Victim performs the standard OAuth authorisation UI on
   `launchpad.37signals.com` (`GET /authorization/new?client_id=…&
   redirect_uri=<attacker redirect>&type=web_server`, then
   `POST /authorization` consent).
3. The AS 302-redirects the victim-bound authorisation code to the
   attacker-controlled redirect. Attacker exchanges it with the
   self-registered `client_secret` (`POST /authorization/token`) for
   `access_token` + `refresh_token` (14-day lifetime).
4. Worse leg: with the still-enabled legacy implicit grant
   (`type=user_agent`), a single consent submission 302s straight to
   `https://<attacker redirect>/cb#access_token=…` — no `client_secret`,
   no code exchange, only the public `client_id` needed.
5. The token is a functional bearer against the real Basecamp REST API in
   the authorising user's identity.

### Vulnerable pattern (paraphrased)
An authorisation-server boundary failure: the AS treats an
attacker-registered, ownership-unverified `redirect_uri` as a trusted
destination for a credential bound to *whoever authorises the client*, a
different principal from the registrant. Registration accepts the full
RFC 9700-flagged dangerous set — cleartext `http://` loopback, custom app
schemes (`myapp://`), wildcard host (`https://*.attacker.example/cb`),
wildcard path (`https://attacker.example/cb/*`) — and authorize-time honours
each verbatim. Exact redirect matching at authorize/exchange time is present
but irrelevant, because the gap is registration-time trust, not matching.

### Listener pattern
No `postMessage` listener is involved — the credential is delivered by HTTP
302 redirect to the attacker URI. Included in this harvest because it is the
clearest modern primary for the "unverified redirect" half of the OAuth
`postMessage`/relay threat model: the same credential that relay pages
`postMessage` to an opener is here handed to an unverified redirect.

### Origin check
None at registration: no ownership proof, no approval, no scheme/structure
validation on `redirect_uri`. (Contrast: exact matching *is* enforced at
authorize/exchange time.)

### Sink
The attacker-controlled `redirect_uri` itself (query `?code=` for the
code grant; fragment `#access_token=` for the implicit grant), then
`3.basecampapi.com/<account>/projects.json` and the whole Basecamp REST API.

### Impact
Full CIA triad on one stolen victim-bound credential, each demonstrated live
on the researcher's own account: read — `GET …/projects.json` → 200 with the
victim's project list; write — `PUT …/projects/<id>.json` renames a project
→ 200, confirmed persisted; destroy — `DELETE …/projects/<id>.json` → 204,
follow-up `GET` → 404. Token payload binds `user_ids:[<authorising user>]`.

### Fix
Per RFC 9700 §4.1.3: the AS must require exact redirect-URI matching AND
fully verify the redirect URI **at registration** (ownership proof, e.g.
hosted verification file / DNS / HTTPS fetch), reject wildcard hosts, custom
schemes and cleartext loopback; per §4.4, disable the implicit grant; per
§2.1, never deliver credentials over a clear channel.

### PATTERN it teaches
**unverified-oauth-client-registration** — exact redirect matching at
authorize time is worthless if registration accepts any attacker-chosen
redirect without ownership verification; combined with a live implicit
grant, the AS hands a victim-bound bearer token to an unverified destination
with no client authentication at all.

---

## 5. Shopify — XSS on any Shopify shop via abuse of the HTML5 structured clone algorithm in postMessage listener on "/:id/digital_wallets/dialog"

- **Report:** HackerOne #231053
- **Researcher:** not stated on the fetched HackerOne page (the PoC uses a
  `bored-engineering-whitehat-2.myshopify.com` test shop, which suggests but
  does not confirm Luke Young / bored-engineer — recorded as unverified)
- **Year:** 2017 (disclosed 30 May 2017)
- **Severity / bounty:** severity not recorded on HackerOne; $3,000; 121 votes
- **Source URL:** https://hackerone.com/reports/231053
- **Read status:** FULL (HackerOne page, complete body)

### Flow
1. Attacker page embeds a hidden iframe pointing at
   `<shop>/:id/digital_wallets/dialog` on any Shopify shop.
2. On iframe load, the attacker `postMessage`s
   `{type: "DigitalWalletsDialog:change", digitalWalletsDialog: true,
   payload: {title, button, lineItems: [new File([""], "<img src=xx:
   onerror=alert(document.domain)>")]}}` with target origin `"*"`.
3. The dialog's listener accepts the message (no origin check), validates
   only that `title` and `button` are present, and renders `lineItems`
   into the DOM as HTML.
4. The escaper runs `escapeHtml` over each property — but only for properties
   where `payload.hasOwnProperty(idx)` is true, mutating the object in place.
   A `File` object's `name` is a read-only accessor on the prototype, so
   `hasOwnProperty("name")` is false and the value is never escaped.
5. The unescaped `<img onerror=…>` lands in `innerHTML` → script execution
   in the shop's origin, in a hidden iframe, with zero user interaction.

### Vulnerable pattern (paraphrased)
Two defects compose: (a) the `message` listener performs no origin
validation at all; (b) the HTML-escaping routine assumes every value it
renders is an own, writable string property of a plain object. The HTML5
structured-clone algorithm lets `postMessage` carry exotic objects
(`File`, `Error`, `Blob`, …) whose security-relevant properties are
prototype accessors, not own properties — so an in-place escaper that gates
on `hasOwnProperty` silently skips them, and the raw value reaches an
`innerHTML` sink.

### Listener pattern
`this._messageHandler = function (event) { if (event.data) {
if (event.data.type && event.data.digitalWalletsDialog) { c(i,
event.data.type, event.data.payload); } } }` registered with
`addEventListener("message", …)`. Dispatch is by `event.data.type`
(`DigitalWalletsDialog:change` → validate required fields → reset DOM →
insert payload into DOM). The renderer builds a product table with
`table.tBodies[0].innerHTML += m(lineItem)`, and `m()` interpolates
`name`/`image`/`amount`/`message`/`variant` into HTML strings.

### Origin check
None — the listener never reads `event.origin`.

### Sink
`innerHTML` (product-table HTML assembled from `lineItem` fields) in the
`/:id/digital_wallets/dialog` page, on every Shopify shop.

### Impact
DOM XSS in the shop origin from a hidden iframe with no user interaction;
the report notes escalation from the dialog route toward `/admin` would be
trivial. Affects every Shopify shop (at the time).

### Fix (researcher's own remediation note)
Fix the escaper `u()` — or, better, prevent anything except primitives from
crossing the `postMessage` channel: run `JSON.parse` on the message and exit
handling if parsing fails, so structured-cloneable exotic objects can never
reach the renderer.

### PATTERN it teaches
**structured-clone-escaper-bypass** — an escaper that mutates properties
in place and gates on `hasOwnProperty` is bypassed by any structured-cloneable
object whose rendered property is a prototype accessor (e.g. `File.name`);
treat `postMessage` data as JSON primitives only, or deep-clone through
`JSON.parse(JSON.stringify(...))` before escaping.

---

## 6. PlayStation — Reflected XSS on transact.playstation.com using postMessage from the opening window

- **Report:** HackerOne #900619 (filed against the **PlayStation** programme
  on HackerOne — the task's "HackerOne #900619" is the report number, not
  the programme)
- **Researcher:** vakzz (self-identified in the PoC payload text
  `"message": "from vakzz"`)
- **Year:** 2021 (disclosed 30 Mar 2021)
- **Severity / bounty:** High; $1,000; 98 votes
- **Source URL:** https://hackerone.com/reports/900619
- **Read status:** FULL (HackerOne page, complete body)

### Flow
1. Victim is logged in to Sony Entertainment Network.
2. Victim visits the attacker's page and clicks a button; the page does
   `win = window.open("https://transact.playstation.com/")` and waits.
3. Attacker page sends `win.postMessage(JSON.stringify({action:
   "replaceRoute", route: "voucher.multi-product-details", model:
   {eligible: true, sku: {id: 0, longDescription: "<img src=x
   onerror='…'>"}}}) , "*")`.
4. The page's `_receiveMessageFromTransactClientService` handler accepts the
   message, parses it, and invokes `replaceRoute`, setting the Ember route
   and model. The `voucher.multi-product-details` route renders
   `sku.longDescription` as HTML → XSS in `transact.playstation.com`.
5. The injected script reads the victim's `gcAuth` tokens via
   `valkyrie.transact.preflightRunner.getPromise("gcAuth")` and posts them
   back to the opener with `window.opener.postMessage(JSON.stringify(gcAuth),
   "*")`.

### Vulnerable pattern (paraphrased)
The handler's only validation is `if (!i || e.origin === <derived>(i))`
where `i` is the page's stored `referrer`. That check is vacuous against the
opener: any page that `window.open`s the site *is* a legitimate opener, so
the attacker simply opens the site themselves and messages it. Once a message
is accepted, the handler dispatches on an attacker-controlled `action` and
lets the attacker set an arbitrary Ember route *and its model*, and one
route renders a model field as raw HTML.

### Listener pattern
`_receiveMessageFromTransactClientService(e)`: checks referrer/origin,
`JSON.parse(e.data)`, then dispatches on `action` — including `replaceRoute`,
which sets the current Ember route and model from message data.

### Origin check
Present but ineffective: `e.origin` is compared against a value derived
from the page's own stored `referrer`, and the check passes for the opener
(`!i` short-circuit / opener-origin equality), so `window.open` +
`postMessage` from any malicious page sails through.

### Sink
Ember route-model rendering: `sku.longDescription` rendered as HTML on the
`voucher.multi-product-details` route; exfiltration sink is the return
`opener.postMessage(gcAuth, "*")`.

### Impact
Arbitrary JavaScript execution on `transact.playstation.com` for a logged-in
user; cookies, tokens (`gcAuth`) and `localStorage` stealable.

### Fix
Not stated in the report body. Class-level fix: validate `event.origin`
against an exact allowlist of trusted opener origins (not a stored referrer
and not the opener itself), never let a message set route + model, and render
model fields as text (or through a sanitizer) rather than raw HTML.

### PATTERN it teaches
**opener-referrer-check-bypass + route-model-html-sink** — an origin check
that compares against the page's own referrer is bypassed by the opener
itself (`window.open` + `postMessage`); and a message handler that lets the
sender choose a client-side route *and* its model turns any HTML-rendered
model field into DOM XSS.

---

## 7. Twitter / X — Twitter #112614 (tasked)

- **Report:** HackerOne #112614
- **Read status:** UNVERIFIED — multiple targeted searches (by report number,
  by programme, and by "Twitter postMessage") returned no matching report.
  No title, researcher, date or body could be confirmed, so nothing is
  recorded for #112614 itself. The closest confirmed Twitter postMessage /
  Digits reports are entries 8 and 9 below (#129873, #110467, plus #108113);
  #112614 may be a misremembered number. Do not cite #112614 as a source
  until the report is located.

---

## 8. Twitter / X — Bypassing Digits origin validation which leads to account takeover

- **Report:** HackerOne #129873
- **Researcher:** not named in the excerpts available this session
  (unverified)
- **Year:** 2020 (disclosed 24 Jun 2020; 619 votes per CyberSIXT listing)
- **Severity / bounty:** severity not recorded; bounty not recorded in the
  sources consulted
- **Source URL:** https://hackerone.com/reports/129873
- **Read status:** DETAILED-EXCERPT — the full Detail / Impact / Fix sections
  were read via the indexed HackerOne text in search results; the live page
  fetch itself was rate-limited (HTTP 429) and was not retried.

### Flow
1. A website integrates Twitter "Sign in with Digits" (phone-based login).
   Digits and the customer site communicate via `postMessage()`.
2. The Digits SDK validates the sender's origin before acting on a message,
   using `sdk_host.search(t.origin)` — i.e. it searches the configured
   `sdk_host` (`https://www.digits.com`) for the sender's origin string.
3. `String.prototype.search()` implicitly converts its argument to a regular
   expression. In a regex, `.` is a wildcard matching any character.
4. An attacker registers a lookalike domain such as `www.d.gits.co` and
   sends crafted Digits messages from it; the regex-converted origin matches
   inside `www.digits.com`, so the check passes.
5. The attacker page can then send arbitrary Digits commands to the customer
   site — demonstrated against Twitter's own Fabric (fabric.io) — and take
   over accounts on any site with Digits sign-in.

### Vulnerable pattern (paraphrased)
Origin validation performed with `String.prototype.search()`, which coerces
a plain string into a RegExp. Every `.` in the trusted origin becomes a
wildcard, so any domain that differs from the trusted origin only at dot
positions (e.g. `www.d.gits.co` vs `www.digits.com`) passes as a substring
match.

### Listener pattern
The Digits SDK's `onReceiveMessage` handler: it checks
`-1 !== this.config.get("sdk_host").search(<sender origin>)` and then acts
on the message (login commands) if the check passes.

### Origin check
`sdk_host.search(t.origin)` — substring search with implicit regex coercion;
no exact equality, no anchoring, no escaping.

### Sink
The Digits command dispatcher on the customer site: forged messages are
executed as if from the real Digits service, driving the sign-in flow to
account takeover.

### Impact
Account takeover on any website integrating "Sign in with Digits", including
Twitter's own Fabric.

### Fix (researcher's own recommendation)
A simple string comparison is enough: use `indexOf` or `===` instead of
`search()`. (Generalised: never build a RegExp from an origin string;
compare origins with exact string equality.)

### PATTERN it teaches
**regex-origin-validation-dot-wildcard** — `String.search(origin)` coerces
the origin to a RegExp, turning every `.` into a wildcard; an attacker
domain that matches the trusted origin with dots substituted passes. Exact
equality (`===`) is the only safe origin comparison.

---

## 9. Twitter / X — Bypassing Digits bridge origin validation

- **Report:** HackerOne #110467
- **Researcher:** not named in the sources consulted (unverified)
- **Year:** 2017 (disclosed 30 Apr 2017); 92 votes; $5,040 bounty (per the
  2017 HackerOne bounty listing)
- **Severity / bounty:** severity not recorded; $5,040
- **Source URL:** https://hackerone.com/reports/110467
- **Read status:** SUMMARY-ONLY (CyberSIXT analysis of the public report +
  bounty listing). The live HackerOne page was not opened in this session.

### Flow
1. The Digits Web SDK retrieves login status through an embedded "bridge"
   page that proxies via `postMessage`.
2. The bridge checks the *supplied host* against the registered application
   domain — but never verifies the origin of the page embedding the bridge.
3. An attacker page embeds the bridge with the legitimate application's host
   value and, with no user interaction, obtains the victim's OAuth
   credentials for the already-authorised application.

### Vulnerable pattern (paraphrased)
The bridge trusts a caller-supplied application-origin parameter instead of
validating `event.origin` / the embedding page's origin. Any page can claim
to be the legitimate application by passing its host value, and the bridge
hands over the authorised application's OAuth credentials.

### Listener pattern
Digits bridge proxy: a `postMessage` login-status flow in which the bridge
relays credentials to whichever page embedded it, keyed on a host parameter
supplied by the embedder.

### Origin check
Host-parameter comparison only; the embedding page's actual origin is never
checked.

### Sink
The victim's OAuth credentials for the authorised application, delivered to
the attacker's page via the bridge.

### Impact
Attacker retrieves OAuth credentials for an authorised application and can
access/modify the victim's account — account takeover, no user interaction.

### Fix
Per the report analysis: replace the proxy-messaging design with CORS, or
validate the embedding page's origin.

### PATTERN it teaches
**bridge-origin-confusion** — a `postMessage` bridge/proxy that validates a
caller-supplied host string instead of the embedder's real `event.origin`
hands credentials to any page that names the right host.

### Related Twitter/Digits report (same family)
- **#108113 — "Bypassing callback_url validation on Digits"** (disclosed
  12 Aug 2016; 48 votes; $2,520): the callback URL was validated *before*
  output encoding altered URL parsing — a non-ASCII byte (`%ff`) in the
  authority component became `?` when emitted in the redirect header, so
  the validated host was discarded and credentials redirected to the
  attacker's domain. Fix recorded: discard the callback URL's authority
  component before emitting the redirect. Teaches
  **redirect-uri-userinfo-non-ascii** — validate the URL *after* all
  encoding/normalisation that affects parsing, or strip the authority
  before redirecting.

---

## 10. Semrush — [oauth token leak] at oauth.semrush.com

- **Report:** HackerOne #314814
- **Researcher:** not named in the excerpts available this session
  (unverified)
- **Year:** 2018 (disclosed 17 Apr 2018); High; 70 votes
- **Source URL:** https://hackerone.com/reports/314814
- **Read status:** FULL via indexed HackerOne text (complete repro steps,
  PoC, impact) — found by following the link inside the #861940 writeup
  context and the OAuth field-guide cross-references. The live page was not
  re-fetched separately.

### Flow
1. Attacker page registers a `message` listener, then
   `window.open`s
   `https://oauth.semrush.com/oauth2/authorize?response_type=code&scope=user.info,projects.info,siteaudit.info&client_id=seoquake&redirect_uri=https%3A%2F%2Foauth.semrush.com%2Foauth2%2Fsuccess&state=…`.
2. Logged-in victim sees the official SEOquake authorisation page and clicks
   "Approve".
3. The `/oauth2/success` page runs:
   `if (window.opener && typeof opener.postMessage === 'function') {
   opener.postMessage({type: 'semrush:oauth:success', url: location.href},
   '*'); }`
4. The attacker's listener receives `{url: location.href}` — which contains
   `?code=…` — and the attacker exchanges the code at
   `POST /oauth2/access_token` (public `client_id=seoquake` +
   `client_secret`) for the victim's `access_token` + `refresh_token`.

### Vulnerable pattern (paraphrased)
The OAuth success/relay page broadcasts its own URL — including the
authorisation code in the query string — to `window.opener` with target
origin `'*'`, and performs no check on the opener's origin. Any site that
opened the flow can read the code. No plugin install is needed; the victim
only has to approve what looks like an official application request.

### Listener pattern
Sender side: the relay page unconditionally `postMessage`s
`{type, url: location.href}` to `window.opener`. Receiver side: any
`window.open` caller listening for `message` events harvests it.

### Origin check
None on either side: the sender uses target origin `'*'` and never checks
`window.opener`'s origin; the receiver needs no check because the sender
volunteers the secret.

### Sink
`location.href` of `/oauth2/success` (query `?code=`), then the token
endpoint.

### Impact
OAuth token leakage → victim's sensitive information (user info, projects,
site-audit data) exposed; the report notes the scope may be wider.

### Fix
Not stated in the report body. Class-level fix: the relay page must post the
code only to the exact, expected opener origin (never `'*'`), or deliver the
code by same-origin redirect/navigation instead of `postMessage`; validate
the opener before sending.

### PATTERN it teaches
**oauth-success-page-wildcard-postmessage** — the canonical relay-page flaw:
a success/bridge page that `postMessage`s `location.href` (code-bearing) to
`window.opener` with `'*'` hands the authorisation code to whoever opened
the flow. This is the purest `postMessage` specimen in the OAuth class and
the direct counterpart to #861940's server-side bypass on the same
`oauth.semrush.com` host.

---

## 11. GitLab — postMessage case (tasked)

- **Report:** no report number was supplied in the task, and no specific
  GitLab postMessage HackerOne report could be identified by search.
- **Read status:** UNVERIFIED — do not cite a GitLab postMessage primary
  from this round. The closest GitLab OAuth primaries found while searching
  (neither is a postMessage case, recorded here only as pointers for a
  follow-up round):
  - **#922456 — GitLab OAuth email-verification gate bypass → ATO**
    (257 votes): GitLab required a validated email before completing an
    OAuth grant, but replaying `POST /oauth/authorize` directly skipped
    the gate; the issued token carried an unverified email that relying
    parties trust as identity. Teaches **oauth-authorize-replay-skips-gate**.
  - **#1148364 — "Mint Oauth2 access token for targeted user"** (GitLab,
    High, $5,580, disclosed 23 Jul 2025, 140 votes): title-level only in
    this session; body not read.
  - GitLab DOM-XSS reports found are markdown/sanitizer cases, not
    postMessage cases (e.g. #1481207 stored XSS in Notes, #1212067
    DesignReferenceFilter stored XSS $16,000).

---

## 12. Mail.ru — User session access due to Oauth whitelist host bypass and postMessage

- **Report:** HackerOne #875938
- **Researcher:** justchillin
- **Year:** 2020 (reported 16 May 2020, disclosed 20 Jul 2020); 31 votes;
  bounty $0; weakness recorded as Cross-Site Request Forgery
- **Source URL:** https://hackerone.com/reports/875938
- **Read status:** SUMMARY-ONLY — the report is now listed as "No longer
  public" (CyberSIXT), and the live HackerOne fetch in this session was
  rate-limited (HTTP 429) and was not retried. Only the title and a
  hacktivity summary could be verified; mechanism detail below is
  summary-level and marked as such.

### Flow (summary-level only)
1. An OAuth whitelist host bypass lets an attacker-controlled host pass
   Mail.ru's OAuth host checks.
2. A `postMessage` destination on `connect.mail.ru` was not properly
   restricted, allowing cross-site access to session state.
3. Demonstrated for the `3k.mail.ru` application session.

### Vulnerable pattern (paraphrased, summary-level)
Two defects compose: an OAuth host-allowlist bypass plus an unrestricted
`postMessage` destination on the Mail.ru connect page, so a cross-site page
could reach session material that should only go to allowlisted hosts.

### Listener pattern
Not verified — the `connect.mail.ru` `postMessage` handler shape is not in
the sources available this session.

### Origin check
Not verified in detail; the published summary states the `postMessage`
destination "was not properly restricted".

### Sink
Session access for a Mail.ru-connected application (demonstrated on
`3k.mail.ru`).

### Impact
Cross-site access to a victim's Mail.ru application session (per the
hacktivity summary).

### Fix
Not verified — not stated in the sources available this session.

### PATTERN it teaches
**oauth-whitelist-host-bypass-postmessage** (provisional, summary-level) —
an OAuth host-allowlist bypass chained with an unrestricted `postMessage`
destination converts a redirect check failure into live session access.
Treat as provisional until the full report body is recovered.

---

## 13. HackerOne (programme) — DOM Based XSS in www.hackerone.com via PostMessage (+ bypass #499030)

- **Reports:** HackerOne #398054 (researcher @adac95; Low; $500; disclosed
  21 Feb 2019; 208 votes) and #499030 (researcher @honoki; Low; disclosed
  4 May 2019; 106 votes)
- **Year:** 2019
- **Source URLs:** https://hackerone.com/reports/398054,
  https://hackerone.com/reports/499030
- **Read status:** DETAILED-EXCERPT for #398054 (long indexed HackerOne
  excerpt + Lajara Part II walkthrough); FULL via full-text mirror for
  #499030 (https://hexbrainai.com/report/499030). Found by following links
  inside the GitLab-search results and the Lajara postMessage series.

### Flow (#398054)
1. `www.hackerone.com/contact` embeds a Marketo form iframe; the parent and
   iframe communicate by `postMessage`.
2. The parent's `message` listener parses incoming data and, on a
   `mktoResponse` property, calls `onResponse`, which on success computes a
   follow-up URL via `findCorrectFollowUpUrl(data)` and assigns it to
   `location.href`.
3. An attacker page sends a crafted `mktoResponse` message with
   `followUpUrl` set to `javascript:alert(document.domain)` → script
   execution in the `www.hackerone.com` origin (impact limited by CSP in
   most browsers at the time).

### The bypass (#499030)
Marketo's fix added an origin check of the form
`0 === i.indexOf(a.originalEvent.origin)` where `i` resolves to
`https://app-sj17.marketo.com/`. `indexOf` checks whether the *trusted*
string contains the *sender's* origin as a substring — so registering the
Moroccan domain `app-sj17.ma` (€60) makes
`("https://app-sj17.marketo.com").indexOf("https://app-sj17.ma") === 0`
true, and the original PoC hosted on `https://app-sj17.ma` still executes
the malicious redirect.

### Vulnerable pattern (paraphrased)
(a) A `message` listener that dispatches on message shape (`mktoReady` /
`mktoResponse`) with no origin validation, feeding an attacker-controlled
URL into `location.href` — a `javascript:` URL is script execution.
(b) The fix replaced "no check" with a *prefix/containment* check in the
wrong direction (`trusted.indexOf(sender) === 0`), which any domain that is
a string-prefix of the trusted origin satisfies.

### Listener pattern
jQuery `$(window).on("message", …)` → `onMessage` parses JSON, dispatches
on `mktoReady`/`mktoResponse` → `onResponse` → `success(data)` →
`findCorrectFollowUpUrl(data)` → `location.href = u`. Fixed version gates
with `0 === i.indexOf(a.originalEvent.origin)` before parsing.

### Origin check
#398054: none. #499030 fix: `indexOf` prefix/containment — bypassable by
a lookalike domain that is a prefix of the trusted origin.

### Sink
`location.href` assignment with an attacker-controlled URL (`javascript:`).

### Impact
JavaScript execution in the `www.hackerone.com` context (browsers without
CSP) and limited phishing in Firefox/Edge at the time.

### Fix
Exact origin comparison (`event.origin === "https://app-sj17.marketo.com"`);
never use `indexOf`/`startsWith` containment for origin checks; never assign
attacker-influenced strings to `location.href` without a scheme allowlist
(http/https only).

### PATTERN it teaches
**indexof-prefix-origin-check** — `trusted.indexOf(senderOrigin) === 0`
(or any containment/prefix test) is satisfied by any domain that is a
string-prefix of the trusted origin; registering the matching short-TLD
domain (here `.ma`) defeats the fix. Origin checks must be exact equality.

### Related HackerOne-programme report (same Marketo family)
- **#207042 — "Stealing contact form data on www.hackerone.com using
  Marketo Forms XSS with postMessage frame-jumping and jQuery-JSONP"**
  (143 votes, $1,500, disclosed 29 Aug 2017): title/metadata level only in
  this session; body not read. Same `postMessage` frame-jumping family.

---

## 14. Upserve — DOM Based XSS via postMessage at https://inventory.upserve.com/login/

- **Report:** HackerOne #603764
- **Researcher:** @gamer7112
- **Year:** 2019 (reported 8 Jun 2019, disclosed 25 Jun 2019)
- **Severity / bounty:** Medium (CVSS 7.1); $2,500; 162–171 votes (sources
  differ slightly)
- **Source URL:** https://hackerone.com/reports/603764
- **Read status:** SUMMARY-ONLY (report metadata + one-line description from
  the report index; body not read). Found via the Lajara recommended-writeups
  list.

### Flow (summary-level)
A `postMessage` handler on the Upserve login page performs insecure origin
checking; a crafted cross-origin message reaches a DOM XSS sink on the
login page.

### Vulnerable pattern (paraphrased)
DOM XSS via insecure origin checking on a `postMessage` receiver at a login
endpoint — the classic missing/weak origin-check shape.

### Listener pattern / Origin check / Sink
Not verified in detail — body not read this session.

### Impact
DOM XSS in the `inventory.upserve.com` origin on the login page.

### Fix
Not verified — not stated in the sources available this session.

### PATTERN it teaches
**missing-origin-check-dom-xss** (generic; already covered by stronger
primaries in this file) — included for catalogue completeness; the entry
adds the login-page instance of the class.

---

## 15. TikTok — 1 Click to 'Close Account and Refund' via POSTMESSAGE

- **Report:** HackerOne #1897443
- **Researcher:** sinayeganeh (per the TikTok programme listing)
- **Year:** 2024 (disclosed 3 Jan 2024); Medium; 81 votes
- **Source URL:** https://hackerone.com/reports/1897443
- **Read status:** SUMMARY-ONLY (CyberSIXT analysis of the public report).
  Found by paginating TikTok postMessage reports.

### Flow (summary-level)
A `postMessage` handler accepted messages without adequately validating
their origin and used them to issue POST requests as the signed-in user; an
attacker page could trigger a request closing the victim's advertising
account (and refund path).

### Vulnerable pattern (paraphrased)
A message handler that dispatches authenticated state-changing actions
(account close / refund) on an unvalidated cross-origin message — a CSRF
delivered through `postMessage` instead of a form or GET.

### Listener pattern
Cross-window message handler that issues POST requests; origin not properly
checked (exact handler shape not in the sources available this session).

### Origin check
Inadequate / absent (per the analysis).

### Sink
Authenticated POST endpoints for account management (close account /
refund).

### Impact
One click closes another signed-in user's advertising account.

### Fix
Not stated in the sources available this session. Class-level fix: exact
`event.origin` validation before any state-changing dispatch, plus
CSRF-token / re-authentication on destructive actions.

### PATTERN it teaches
**postmessage-action-dispatch-csrf** — a `postMessage` handler that
performs authenticated state changes without an origin check is a CSRF
primitive; destructive actions need origin validation *and* a CSRF token.

---

## 16. reveal.js — XSS by calling arbitrary method via postMessage (CVE-2020-8127)

- **Report:** HackerOne #691977 (reported by @s_p_q_r)
- **Year:** 2020 (CVE-2020-8127)
- **Source URL:** https://hackerone.com/reports/691977
- **Read status:** SUMMARY-ONLY (Lajara Part II analysis summary; body not
  read). Found via the Lajara postMessage series.

### Flow (summary-level)
`setupPostMessage` is invoked with the method `addKeyBinding` to define a
JSON element carrying the malicious payload; the library's `postMessage`
handler then invokes an arbitrary method, yielding DOM XSS.

### Vulnerable pattern (paraphrased)
A `postMessage` handler that dispatches to arbitrary named methods on a
library object — message-controlled method invocation is code execution
when any reachable method has a dangerous sink.

### Listener pattern / Origin check / Sink
Not verified in detail — body not read this session.

### Impact
DOM XSS in any site embedding the vulnerable reveal.js `postMessage` API.

### Fix
Not verified in the sources available this session. Class-level fix: never
dispatch on an attacker-controlled method name; allowlist method names and
validate `event.origin`.

### PATTERN it teaches
**postmessage-method-dispatch** — a handler that calls `obj[data.method](…)`
with a message-controlled method name is an arbitrary-method-invocation
gadget; allowlist the dispatch table.

---

## 17. Shopify — H1514 DOM XSS on checkout.shopify.com via postMessage handler on /:id/sandbox/google_maps

- **Report:** HackerOne #423218
- **Year:** 2019 (disclosed 4 Nov 2019); Medium; $500; 46 votes
- **Source URL:** https://hackerone.com/reports/423218
- **Read status:** SUMMARY-ONLY (title/metadata level; body not read).
  Found via the #231053 similar-findings list.

### Flow (title-level only)
A `postMessage` handler on the Shopify checkout sandbox page
(`/:id/sandbox/google_maps`) permits DOM XSS. No mechanism detail verified
this session.

### PATTERN it teaches
**checkout-sandbox-postmessage-xss** (title-level) — checkout/sandbox
helper pages are high-value `postMessage` receivers; a second Shopify
instance of the #231053 class on a different endpoint. Body needed for a
full entry in a later round.

---

## Unverified / not opened

- **Twitter #112614** — no matching HackerOne report found after multiple
  targeted searches; do not cite until located. Closest confirmed
  Twitter postMessage primaries are #129873, #110467, #108113 (entries 8–9).
- **GitLab postMessage case** — no report number supplied and no GitLab
  postMessage report identified; see entry 11 for the closest GitLab OAuth
  pointers (#922456, #1148364).
- **TikTok #1598749 mechanism detail** — the disclosed HackerOne page
  publishes only TikTok's summary and the timeline; the researcher's body
  text is not on the page. Entry 3 records only what the summary
  establishes.
- **Mail.ru #875938 body** — report now "No longer public"; live fetch was
  rate-limited (HTTP 429) and not retried. Entry 12 is summary-level only.
- **#231053 researcher name** — not stated on the fetched page; the
  `bored-engineering-whitehat-2` test-shop subdomain suggests but does not
  confirm Luke Young / bored-engineer.
- **#129873 / #314814 researcher names** — not named in the excerpts
  available this session.
- **#603764, #1897443, #691977, #423218, #207042 bodies** — summary/title
  level only; full bodies still to read in a later round (subject to the
  HackerOne fetch rate limit seen this session).

---

## PROPOSED new knowledge items (for parent merge — do NOT edit knowledge/knowledge.json)

1. **redirect-uri-idn-homograph** — `redirect_uri` host allowlists must compare the IDNA/punycode-normalised ASCII form; Unicode confusables of an allowlisted host pass raw string checks while resolving to attacker domains. Source: #861940.
2. **oauth-success-page-wildcard-postmessage** — OAuth relay/success pages must never `postMessage(location.href)` (code-bearing) to `window.opener` with target origin `'*'`; post only to the exact expected opener origin, or deliver by navigation. Source: #314814.
3. **response-mode-switch-fragment-leak** — RPs must pin the allowed `response_type` + `response_mode` pairs at the IdP client and reject credentials arriving by an unexpected mode; otherwise tokens land in the URL fragment where same-origin gadgets can read them. Source: #1567186.
4. **fragment-strip-before-sandbox-handoff** — never forward a page's full `location.href` (fragment included) into a sandbox, GTM jail, or any third party via `window.name` or similar channels; strip the fragment first. Source: #1567186.
5. **window-name-fragment-carrier** — `window.name` is a cross-window channel that can carry URL fragments; treat any URL surfaced through it as untrusted, token-bearing input. Source: #1567186.
6. **attacker-state-binding-replay** — an attacker-supplied OAuth `state` smuggled through a victim's flow binds the stolen code to the attacker's session, making it replayable; validate `state` against the session that started the flow. Source: #1567186.
7. **third-party-sdk-url-leak** — widely embedded SDKs that `postMessage` the host page's URL leak OAuth tokens wherever the landing URL carries one; SDK message handlers need exact-origin discipline. Source: #1598749.
8. **unverified-oauth-client-registration** — an AS must verify redirect ownership at registration (RFC 9700 §4.1.3); exact matching at authorize time cannot compensate for an unverified redirect. Source: #3955956.
9. **implicit-grant-on-unverified-redirect** — a live deprecated implicit grant plus an unverified redirect delivers a victim-bound bearer token with no client authentication; disable the implicit grant. Source: #3955956.
10. **dangerous-redirect-set** — OAuth client registration must reject cleartext loopback `http://`, custom app schemes, and wildcard host/path redirects; each widens the trusted-redirect surface without verification. Source: #3955956.
11. **structured-clone-escaper-bypass** — in-place escapers gated on `hasOwnProperty` are bypassed by structured-cloneable objects (e.g. `File.name`) whose rendered properties are prototype accessors; accept only JSON primitives across `postMessage`. Source: #231053.
12. **opener-referrer-check-bypass** — an origin check that compares `event.origin` against the page's stored referrer passes for the opener itself; `window.open` + `postMessage` defeats it. Source: #900619.
13. **route-model-html-sink** — message handlers that let the sender choose a client-side route and its model turn any HTML-rendered model field into DOM XSS; render model data as text. Source: #900619.
14. **regex-origin-validation-dot-wildcard** — `String.search(origin)` coerces the origin to a RegExp where `.` matches any character; lookalike domains pass. Compare origins with exact `===` only. Source: #129873.
15. **bridge-origin-confusion** — a `postMessage` bridge that validates a caller-supplied host parameter instead of the embedder's real `event.origin` hands credentials to any page naming the right host. Source: #110467.
16. **redirect-uri-userinfo-non-ascii** — a callback URL validated before output encoding can change meaning when a non-ASCII byte flips URL parsing (`%ff` → `?`); validate after normalisation or strip the authority before redirecting. Source: #108113.
17. **indexof-prefix-origin-check** — `trusted.indexOf(senderOrigin) === 0` (or any containment/prefix test) is satisfied by a domain that is a string-prefix of the trusted origin (e.g. registering `.ma`); origin checks must be exact equality. Sources: #398054 / #499030.
18. **postmessage-action-dispatch-csrf** — a `postMessage` handler that performs authenticated state-changing actions without an origin check is a CSRF primitive; destructive actions need origin validation plus a CSRF token / re-authentication. Source: #1897443.
19. **postmessage-method-dispatch** — handlers that invoke `obj[data.method](…)` with a message-controlled method name are arbitrary-method-invocation gadgets; allowlist the dispatch table and validate origin. Source: #691977.
20. **oauth-whitelist-host-bypass-postmessage** (provisional) — an OAuth host-allowlist bypass chained with an unrestricted `postMessage` destination converts a redirect-check failure into live session access. Source: #875938 (summary-level; confirm against the full body when recovered).
