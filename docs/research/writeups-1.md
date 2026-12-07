# Harvest 1 of 3 — postMessage listener vulnerability writeups, end to end (BROADENED)

**Harvester:** Harvest 1 (postMessage listeners). **Date:** 2026-12-07/08.
**Scope as assigned:** postMessage listener writeups, full reads where possible.
**Scope as corrected by the user 2026-12-08 03:39 IST:** do NOT limit to listener writeups —
harvest ALL information on the internet, mostly everything: OAuth, SSO, postMessage, DOM XSS,
taint, AST, browser security, web_message, GIS, MCP OAuth, redirect_uri, Referer, window.name,
storage, third-party scripts. This file therefore has Part A (listener writeups, the original
scope) and Part B (broadened topics). Part B is a harvest, not a claim of full reads for every
item — verification level is marked per entry.
**Method:** `browser.search` + `browser.open`, public pages only, no sign-in, no live testing,
no real credentials, defensive only. Patterns are paraphrased, short; no exploit payloads
reproduced beyond short already-public patterns. Verification levels:
`FULL` = article read end to end; `SNIPPET` = search-result text only, treat as unverified
full text; `SECONDARY` = reported via a secondary summary, primary not read.
**Counts:** 8 FULL reads, ~20 SNIPPET/SECONDARY entries, 15 new knowledge items K-136–K-150
(added after the v6/coordinator agents had concurrently filled K-027–K-038 and K-100–K-135;
checked for overlap — K-136–K-150 are the distinct writeup patterns not already in the store).
**Companion files (other harvesters, do not overwrite):** `whitepapers-2.md`,
`dirty-dance-coordinator-notes.md`, `sammouda-coordinator-notes.md`, `zoom-coordinator-notes.md`
in the same directory. Prior Dirty Dance deep research lives at
`~/workspace/research_notes/oauth-dirty-dance-taint-research-20261207-2112/report.md`.

---

## Part A — postMessage listener writeups (original scope)

### A1. Alibaba postMessage chains — 7 critical one-click ATOs — FULL
- **Title:** Alibaba postMessage Account Takeovers. **Researcher:** Jackson Mittag / seraph1m,
  Zypher Research. **Year:** 2026 (9 Jul). **URL:** https://zypher.sh/research/alibaba-postmessage-account-takeovers/
- **Flow:** iframe / cross-window, `*.alibaba.com`.
- **Vulnerable pattern (paraphrased):** listeners with missing or weak origin checks —
  `startsWith` / `includes` / `indexOf` / unescaped-dot regex on origin.
- **Listener pattern:** `addEventListener('message')` dispatching on `event.data` type without
  exact-origin validation.
- **Origin check:** missing or weak (substring/regex).
- **Sink reached:** (Chain 1) self-XSS in AI chatbot → postMessage with no origin check →
  stored XSS in victim context; (Chain 2) `window.location = event.data` → `javascript:` URI →
  `about:blank` inheriting origin → cookie exfiltration.
- **Impact:** 7 critical one-click account takeovers; apex cookie scope `.alibaba.com` multiplies impact.
- **Fix:** exact-origin allowlist (`event.origin === 'https://…'`) before any dispatch; never
  assign message data to `location`; scope cookies narrowly.
- **PATTERN:** weak-origin substring/regex check + location sink = javascript:-URI ATO; apex-cookie scope is an impact multiplier.

### A2. Microsoft MSRC — "postmessaged-and-compromised" — FULL
- **Title:** postmessaged-and-compromised. **Researcher:** Jhilakshi Sharma, MSRC.
  **Year:** 2025 (25 Aug). **URL:** https://www.microsoft.com/en-us/msrc/blog/2025/08/postmessaged-and-compromised
- **Flow:** iframe / embedded widgets (Bing Travel, Azure Marketplace, Teams, Power Virtual Agents).
- **Vulnerable pattern:** sender posts `{accessToken: userAuthJwt}` with targetOrigin `'*'`;
  `web.kusto.windows.net` posts a `user_impersonation` token with `'*'` to an Azure Marketplace iframe.
- **Listener pattern:** source-only check `event.source === trustedIframeWindow` (no origin check);
  loose `*.domain.com` `validDomains` lists; Teams `isFullTrust` + `validDomains`.
- **Origin check:** absent or source-only or wildcard-domain.
- **Sink reached:** token delivered to any window that can embed/frame the sender; Power Virtual
  Agents 0-click XSS.
- **Impact:** token theft / impersonation; CVE-2024-49038, CVSS 9.3/8.1.
- **Fix:** exact origin on both sides; sender targetOrigin must be a single exact origin, never `'*'`
  for secrets; receiver must check `event.origin`, not only `event.source`.
- **PATTERN:** source-only check is NOT an origin check; wildcard sender + framable page = token broadcast. CodeQL queries for wildcard + missing origin validation are the static counterpart.

### A3. Spaceraccoon — "Solving DOM XSS Puzzles" — FULL
- **Title:** Solving DOM XSS Puzzles. **Researcher:** Spaceraccoon.
  **URL:** https://spaceraccoon.dev/solving-dom-xss-puzzles/
- **Flow:** iframe/parent, OAuth confirmation page.
- **Vulnerable pattern:** Puzzle A — ChatSettings listener, no origin check → `window.settingsSync`
  → region string concatenation → POST to attacker domain → `eval` sink; then a parent listener
  with an exact origin check that replies with `credentialConfig`/`sessionToken` via `'*'`.
  Puzzle B — OAuth confirmation page, `domain` param → GET; CSP bypass via
  `storage.googleapis.com` + open redirect with newline `%0A`.
- **Origin check:** none (A, first listener); exact on receive but `'*'` on reply (A, second listener).
- **Sink reached:** `eval`, exfiltration POST, credential reply to any opener.
- **Impact:** token/credential disclosure, DOM XSS.
- **Fix:** exact-origin check on receive AND exact targetOrigin on reply; never reply with secrets
  to `'*'` even if the inbound check was exact.
- **PATTERN:** exact inbound check does not excuse a wildcard reply — the reply is a second, independent sender decision.

### A4. Synack — postMessage Account Takeover to RCE — FULL
- **Title:** postMessage Account Takeover to RCE. **Researcher:** Mustafa Sanlı, Synack.
  **Year:** 2026 (24 Nov). **URL:** https://www.synack.com/exploits-explained/postmessage-account-takeover-rce/
- **Flow:** popup/opener (`window.opener`).
- **Vulnerable pattern:** retired page `feeder175.html` posts full `localStorage` (including auth
  token) to its opener with `'*'` on load, with no opener check.
- **Origin check:** none on the sender side (wildcard targetOrigin, no opener validation).
- **Sink reached:** attacker page opened as opener receives the token; session replay to admin
  console; Remote Diagnostics RCE as root.
- **Impact:** ATO → RCE as root.
- **Fix:** never post secrets to `'*'`; validate `window.opener` / target origin; retire or gate
  legacy relay pages; rotate tokens.
- **PATTERN:** legacy/retired relay page posting localStorage to opener `'*'` — audit dead pages, not just live ones.

### A5. postMessage race (TOCTOU) — 52-HRTZ — FULL
- **Title:** postMessage race writeup. **Researcher:** 52-HRTZ (based on Youssef Sammouda Meta work /
  Critical Thinking Ep. 58). **URL:** https://github.com/52-HRTZ/security-writeups/blob/main/postmessage-race-writeup-en.md
- **Flow:** popup/iframe, async allowlist/OAuth gap.
- **Vulnerable pattern:** checked value `5000` vs destination `k` re-read at send time; mutable via
  a `register` message during the async gap; payload-supplied origin trusted instead of `event.origin`.
- **Origin check:** payload-supplied origin trusted; check and use are not atomic.
- **Sink reached:** postMessage to attacker-controlled destination.
- **Impact:** token/message delivery to attacker origin.
- **Fix:** synchronous check on `event.origin` + a locally stored destination; never trust an
  origin value carried in the message payload; check-and-send atomically.
- **PATTERN:** TOCTOU on postMessage destination — re-reading the destination after validation, or trusting payload-supplied origin, voids the check.

### A6. Sammouda — leaking fbevents → Instagram ATO ($32,500) — FULL
- **Title:** Leaking fbevents ATO. **Researcher:** Youssef Sammouda. **Year:** 2026 (16 Jan; reported
  16 Oct 2024, fixed 24 Oct 2024). **URL:** https://ysamm.com/uncategorized/2026/01/16/leaking-fbevents-ato.html
- **Flow:** iframe/script gadget, Facebook → Instagram.
- **Vulnerable pattern:** `fbevents.js` trusts `facebook.com` origin only; a misconfigured
  facebook.com endpoint forwards attacker params via postMessage to an attacker-specified Facebook
  domain; an invalid nonce lands on an error page that still loads `fbevents.js`.
- **Origin check:** origin-only trust, no validation of the message content / destination domain.
- **Sink reached:** attacker Graph Explorer token used to issue Graph requests embedding
  `location.href` / `document.referrer`; code exchanged for a first-party Instagram token.
- **Impact:** Instagram ATO, $32,500 bounty.
- **Fix:** validate the full message (destination, nonce, payload), not only origin; error pages
  must not load sensitive SDKs/gadgets; bind the flow to the nonce.
- **PATTERN:** origin-trusted gadget that forwards attacker-controlled parameters = a relay; error pages are dance pages too.

### A7. Automattic / Jetpack Likes — HackerOne #2371019 — FULL
- **Title:** HackerOne report #2371019 (Jetpack Likes). **Researcher:** via HackerOne (Automattic).
  **URL:** https://hackerone.com/reports/2371019
- **Flow:** iframe preview (`widgets.wp.com` sharing-buttons-preview).
- **Vulnerable pattern:** XSS via `name` param; listener had an exact origin check for
  `widgets.wp.com`, but `avatar_URL` received via postMessage was used unencoded in `innerHTML`.
- **Origin check:** exact on the listener — but the *data* was still unsafe for the sink.
- **Sink reached:** `innerHTML` XSS, 100k+ sites, High severity.
- **Impact:** XSS on WordPress.com widget preview.
- **Fix:** encode/escape message data for its sink context even after an exact origin check;
  origin validation ≠ input sanitisation.
- **PATTERN:** exact origin check does not sanitise the payload — sink-context encoding is still required.

### A8. Voorivex — DOM XSS to ATO: Not-So-Dirty Dancing in GIS SDK — FULL
- **Title:** DOM XSS to Account Takeover: Not-So-Dirty Dancing in GIS SDK. **Researcher:** Voorivex team.
  **Year:** 2025 (search crawl 2026-12-07). **URL:** https://blog.voorivex.team/not-so-dirty-dancing-in-gis-sdk
- **Flow:** popup + Google Identity Services (GIS), `google.accounts.id` / One Tap.
- **Vulnerable pattern:** `rUrl` query param → `location.href` sink; a custom WAF blocked
  `javascript:` while a separate `replace` stripped `/<>'"\./` — the two uncoordinated controls
  combined into a bypass (`ja.va.sc.ri.pt.:al.er.t(or.ig.in)//…` → `javascript:` after stripping).
  Then: session cookie was HttpOnly/SameSite=Lax (safe), but a non-HttpOnly browser-detection cookie
  `dd` was exfiltratable; GIS was re-initialised from XSS with a malicious callback +
  `auto_select: true`, and `window.open` was hooked to inject `prompt=none&authuser=0` into the
  Google popup URL, making the OAuth flow silent/automatic.
- **Listener/flow pattern:** GIS uses `https://accounts.google.com/gsi/oauth?redirect_uri=gis_transform`
  (Google-controlled); after auth, gis/transform posts the JWT credential back to the parent via
  postMessage or redirect; the app callback `handleCredentialResponse(response)` receives
  `response.credential`. The `google` object and callbacks live in global window scope.
- **Origin check:** n/a at the app layer — the weakness is XSS + global-scope SDK + auto_select.
- **Sink reached:** `location.href` DOM XSS → `dd` cookie + fresh GIS JWT exfiltrated → ATO, bypassing email 2FA.
- **Impact:** fully automated ATO, no user interaction beyond the initial click.
- **Fix:** one consistent sanitisation/validation point (no "match then replace" split controls);
  HttpOnly on all auth-relevant cookies including device-detection cookies; never re-initialise GIS
  from untrusted code; treat GIS callbacks as taint sources.
- **PATTERN:** fragmented security controls compose into a bypass; GIS `auto_select` + `window.open` hooking turns XSS into a silent OAuth re-login; device-fingerprint cookies are auth material.

### A9–A18. Search-snippet / secondary entries (SNIPPET/SECONDARY — full text NOT verified)
- **A9. Shopify H1 #231053 (SNIPPET; HackerOne page failed to open, "something went wrong"):**
  structured-clone bypass of HTML escaping in a postMessage listener on `/:id/digital_wallets/dialog`.
  PATTERN: structured-clone / object payloads can bypass string-level escaping — validate the object shape, not just its string form.
- **A10. OpenCloud file picker (SNIPPET, dev.to, zerox80):** Copy/Move/Save-as pickers accepted
  postMessage from any window; fixed PR #4289, releases 8.2.2 / 7.1.6 / 4.2.3.
  PATTERN: file-picker / action pickers are sensitive receivers — they need origin checks like any auth handler.
- **A11. CleverTap Web SDK ≤1.15.2 (SNIPPET, GitHub issue #442; CVE-2026-26861 / CVE-2026-26862,
  CVSS 8.3; reporter Mr-Neutr0n, Jun 2025):** `event.origin.includes(...)` bypass via
  `dashboard.clevertap.com.attacker.com`; `display.details[0].html` → innerHTML,
  `selector.values.html` → outerHTML. PATTERN: `includes()` on origin is a substring check — an attacker domain containing the trusted string passes.
- **A12. Riot.im / Matrix (SNIPPET, gist by rugk):** download-button listener with no origin check;
  integrations check reversed: `url.startsWith(event.origin)` — bypassable with `scalar.ve` /
  `scalar.ch` domains. PATTERN: reversed check (`url.startsWith(origin)`) validates the wrong direction.
- **A13. CTBB Challenge "One Strange XSS" (SNIPPET, lab.ctbb.show):** no-origin listener, lodash
  get/set hydration from `event.target`, `JSON.stringify` toJSON → eval.
  PATTERN: message data reaching lodash set / prototype paths = prototype-pollution-to-XSS.
- **A14. Foxit CVE-2025-66500 (SNIPPET, Novee Security):** `webplugins.foxit.com` calculator
  `initEnvironment` handler; payload-supplied origin string checked instead of `event.origin`;
  `externalPath` → script-tag creation; discovered with FrogPost.
  PATTERN: checking a string *inside* the message instead of `event.origin` is no check at all.
- **A15. Semrush H1 #314814, 2018 (SECONDARY):** `/oauth2/success` posts
  `{type:'semrush:oauth:success', url: location.href}` to opener with `'*'`, no opener check;
  code exchanged for access+refresh tokens. PATTERN: OAuth success page posting `location.href` to opener `'*'`.
- **A16. Facebook Baikar, $55k, 2019–20 (SECONDARY):** `/connect/ping` → `xd_arbiter` loose path
  check, framable, fragment token posted to parent with `'*'`; first fix bypassed via
  `/dialog/oauth/` through a mobile subdomain. PATTERN: loose path check on a relay + framable page; fixes must cover all entry points.
- **A17. Reddit #1567186, $10k, 2022 (SECONDARY; disclosed text says window.name + redditmedia XSS):**
  response_type/mode switching, fragment, window.name + redditmedia XSS. PATTERN: response-mode switching relocates the credential into a readable channel.
- **A18. TikTok pixel/sdk.js H1 #1598749, 2022 (SNIPPET, Medium):** leaks current URL via postMessage.
  PATTERN: analytics/pixel SDKs that post the current URL are URL-leak gadgets on dance pages.
- **A19. Meta Canvas Apps, $62,500 (SECONDARY, rs0n knowledge-base summary):** missing
  cross-window-message origin validation, full Facebook ATO. PATTERN: canvas/app-platform message handlers are auth handlers.
- **A20. Pwn2win 2021 "Small Talk" (SNIPPET, lemonslab):** no-origin listener, shvl
  prototype-pollution bypass → Popper.js XSS. PATTERN: prototype pollution via message data → gadget library XSS.
- **A21. naaaash — "How a Single @ Symbol Turned Into a 1-Click ATO" (SNIPPET):**
  https://naaaash.github.io/posts/oauth-redirect-bypass.html — OAuth server did string matching on
  `redirect_uri`; `https://app.example.com@attacker.com` passed the string check (userinfo per
  RFC 3986) while the browser resolved the host as `attacker.com`; the server then delivered the
  token via `postMessage(…, "https://app.example.com@attacker.com")` and the browser parsed the
  target origin correctly as `attacker.com`. PATTERN: string-match redirect_uri validation vs
  URL parsing — userinfo `@` confusion; the postMessage targetOrigin is parsed by the browser, not by the server's string check.
- **A22. Renwa — iframe sandbox / drag-drop / postMessage / cookie bomb (SNIPPET, Medium, Mar 2026):**
  https://medium.com/@renwa/iframe-sandbox-bypass-cross-origin-drag-drop-unvalidated-postmessage-origin-cookie-bomb-to-21357a4d94f5 —
  unsandboxed iframe inheriting origin via `document.write`, cross-origin drag-drop injecting a
  payload into an editor, unvalidated postMessage origin, cookie bomb → OAuth token theft.
  PATTERN: sandbox inheritance + drag-drop + postMessage chain; a chain is only as strong as its weakest gadget.
- **A23. xalgorix postMessage skill (SNIPPET, GitHub):**
  https://github.com/xalgorix/xalgorix/blob/HEAD/internal/tools/skills/data/web-application-security/exploiting-postmessage-vulnerabilities/SKILL.md —
  enumerates wildcard-sender leak, missing-origin receiver, weak-origin bypasses, trusted-origin
  relay / parameter-pollution bridges, SOP bypass via null-origin sandboxed iframes
  (allow-popups without allow-popups-to-escape-sandbox → popup origin `null`).
  PATTERN: null-origin sandboxed popups and trusted-origin relays are first-class bypass families, not edge cases.

### Unverified / not fully read (gap — do NOT retry the same failed browser.open calls)
Five `browser.open` calls failed with an upstream timeout ("connector background eligibility
timed out", deadline elapsed) and must not be repeated as the same requests: OpenCloud dev.to
article, Amr Elsagaei `https://amrelsagaei.com/client-side-01-postmessage-bugs`, Riot.im gist,
CTBB "Strange XSS" page, Novee Foxit article. Their content above is SNIPPET-level only.
HackerOne #231053 (Shopify) page itself failed to open. These remain gaps for a later harvester
using different retrieval routes.

---

## Part B — Broadened harvest (user correction 2026-12-08): OAuth / SSO / DOM XSS / taint / AST / browser security / web_message / GIS / MCP OAuth / redirect_uri / Referer / window.name / storage / third-party scripts

### B1. RFC 9700 — OAuth 2.0 Security Best Current Practice (BCP 240, Jan 2025) — SNIPPET
- **Sources:** https://angelforce.eu/blog/oauth-rfc-9700-redirect-uris-pkce-checklist/ ;
  https://www.scalekit.com/blog/oauth-2-0-best-practices-rfc9700 ;
  https://namju.kim/en/posts/oauth2-1-rfc9700-pkce-s256-implicit-ropc/
- **Normative core:** redirect-URI comparison MUST be exact string matching (only localhost-port
  exception for native apps); open redirectors MUST NOT be exposed by clients or ASes; CSRF
  protection MUST use PKCE / nonce / one-time `state`; PKCE MUST for public clients, RECOMMENDED
  for confidential clients, `code_verifier` enforced whenever a `code_challenge` was sent, S256
  SHOULD (only method that does not expose the verifier); implicit grant (`response_type=token`)
  SHOULD NOT — tokens in fragments leak via history/Referer/logs and cannot be sender-constrained;
  sender-constrained tokens SHOULD (mTLS/DPoP); refresh tokens for public clients MUST be
  sender-constrained or rotated; mix-up defence REQUIRED (`iss` parameter, distinct redirect URIs).
  OAuth 2.1 (`draft-ietf-oauth-v2-1-17`, still a draft Dec 2026) folds RFC 6749/6750/7636/9700
  together, drops implicit + ROPC, requires PKCE S256 for all code clients.
- **PATTERN:** exact-match redirect_uri + PKCE S256 + no implicit flow is the baseline; anything
  weaker is a checklist failure, not a judgement call. RFC 9700 §4.2 names token leakage via the
  Referer header; §4.2.4 (per Dirty Dance research) — no third-party resources on any dance page,
  including error pages.
- **Detection mapping:** redirect_uri validation shape (exact vs prefix/wildcard/userinfo),
  response_type set, PKCE presence/enforcement, state/nonce handling, Referrer-Policy on callback
  pages, third-party resources on dance pages — all are static + runtime checkable.

### B2. MCP OAuth — protected-resource metadata, CIMD replaces DCR — SNIPPET
- **Sources:** https://workos.com/blog/how-mcp-clients-find-your-auth-server-without-you-telling-them ;
  https://scalar.com/learn/mcp/mcp-oauth ; https://botoi.com/blog/mcp-oauth-2-1-pkce-authorization-guide/ ;
  https://ibm.github.io/mcp-context-forge/architecture/rfc9728-compliance/
- **Flow:** MCP server = OAuth 2.1 resource server; client discovers the AS via
  `/.well-known/oauth-protected-resource` (RFC 9728: `resource`, `authorization_servers`,
  `bearer_methods_supported`, `scopes_supported`), signalled by a 401 + `WWW-Authenticate` header
  pointing at the metadata; AS metadata at `/.well-known/oauth-authorization-server`
  (RFC 8414) gives authorize/token endpoints + JWKS; code flow with PKCE S256; RFC 8707 resource
  indicators pin the token audience (`aud`) to the MCP resource.
- **History:** Mar 2025 spec added OAuth + Dynamic Client Registration (RFC 7591); Jun 2025 added
  protected-resource metadata; Nov 2025 added CIMD (Client ID Metadata Document — `client_id` IS
  a URL the client hosts; AS fetches it, no registration endpoint, no credential exchange);
  2026-07-28 revision deprecated DCR in favour of CIMD and added issuer validation of
  authorization responses (RFC 9207).
- **Risks harvested:** open DCR `/register` endpoint abuse; SSRF by design via client-supplied
  `logo_uri` / `jwks_uri` / `sector_identifier_uri` fetched by the AS; token replay across APIs
  sharing an issuer when the RFC 8707 `resource` parameter is missing; missing `code_challenge_methods_supported: [S256]`, missing `registration_endpoint`, missing grant types breaking clients.
- **PATTERN:** metadata-driven discovery is itself an attack surface — validate the AS metadata
  document, the CIMD document, and the resource indicator; a token without a pinned audience is replayable.
- **MCP CVEs (SNIPPET, via hunt-oauth summary):** CVE-2025-4143 (Cloudflare workers-oauth-provider,
  missing redirect_uri validation), CVE-2025-4144 (PKCE downgrade, same library),
  CVE-2025-6514 (mcp-remote OS command exec via crafted `authorization_endpoint` URL),
  CVE-2025-49596 (Anthropic MCP Inspector unauthenticated RCE), Obsidian/Square MCP one-click ATO
  (Jul–Sep 2025, anonymous-cookie injection + IdP consent caching). PATTERN: MCP OAuth bugs are
  classic OAuth bugs in a new wrapper — redirect_uri, PKCE, consent caching.

### B3. GIS / Google Identity Services — architecture and attack surface — FULL (A8) + SNIPPET
- **Sources:** A8 (Voorivex, FULL); https://github.com/google/skills/blob/main/skills/identity/sign-in-with-google-web/SKILL.md ;
  https://dev.to/tapan-7/google-drive-integration-from-oauth-setup-to-background-sync-4119
- **Architecture:** SDK at `https://accounts.google.com/gsi/client`; `google.accounts.id.initialize`
  (client_id, callback, ux_mode popup/redirect, `login_uri`, `nonce`, `auto_select`,
  `allowed_parent_origin`, `state_cookie_domain`); `google.accounts.oauth2.initCodeClient`
  (ux_mode popup, callback receives `code`, backend exchanges it with
  `redirect_uri: 'postmessage'`); One Tap / FedCM; Intermediate Iframe API
  (`https://accounts.google.com/gsi/intermediate`).
- **Delivery:** GIS uses its own intermediate endpoint
  `https://accounts.google.com/gsi/oauth?redirect_uri=gis_transform`; gis/transform generates the
  JWT credential and posts it back to the parent via postMessage or redirect; the app callback
  receives `response.credential`. No client-controlled redirect_uri — but the app-side callback,
  the global `google` object, and token storage are all in page scope.
- **Secure patterns (Google skill):** BFF (Backend For Frontend) or TMB (Token-Mediating Backend /
  redirect mode) first; tokens never in browser JS; backend validates the ID token and issues an
  HttpOnly session cookie; `hd` domain restriction; WebCrypto nonces / encrypted IndexedDB only as
  fallback; CSP, COOP, Permissions-Policy `identity-credentials-get`.
- **PATTERN:** GIS removes the redirect_uri attack surface but moves the trust boundary to the
  page's JS scope — XSS can re-initialise GIS with a malicious callback, hook `window.open`, and
  use `auto_select`/`prompt=none` for a silent re-login (A8). Detection must treat GIS callback
  registration and `window.open` hooking as taint sources/sinks.

### B4. Referer / Referrer-Policy token leaks — SNIPPET
- **Sources:** https://vibe-eval.com/patterns/cookie-tls-oauth-pkce-gaps/ ;
  https://tyrusrc.github.io/learnfromscratch/learn/topics/web/oauth-token-leak-vectors/ ;
  https://dev.to/rxkov/the-oauth-implicit-flow-is-deprecated-but-your-access-tokens-are-still-leaking-eac ;
  https://ashishsrivastav.com/blog/security-identity-tokens-url-parameters ;
  https://aquilax.ai/blog/oauth2-security-vulnerabilities
- **Mechanism:** implicit-flow tokens live in the URL fragment; any cross-origin subresource
  (analytics, fonts, CDN, GTM, beacons) loaded on the callback page receives the full URL —
  including the fragment — in the `Referer` header (RFC 9700 §4.2). Query-string codes leak the
  same way on the next navigation/click. Fragments also survive cross-host redirects (302 preserves
  the fragment), so an open redirect on the callback host hands the token on.
- **Cases:** Rockstar Games H1 #787160 (open redirect on socialclub.rockstargames.com + Facebook
  implicit flow → Referer leak → ATO, paid); Voorivex `Link: <attacker>; rel=prefetch` variant;
  SAML assertion in URL (`?SAMLResponse=…`) leaked to Google Analytics via Referer.
- **Also:** tokens in URLs persist in browser history and server access logs (Nginx/Apache/IIS log
  the full request line by default); log-aggregation compromise = token compromise.
- **Fix:** never put tokens in URLs (code + PKCE, `response_mode=form_post`); `Referrer-Policy:
  no-referrer` on callback pages; consume and clear the code immediately before rendering anything;
  load no third-party scripts on dance/callback pages.
- **PATTERN:** the Referer header is a taint sink for any token-bearing URL — detection = token in
  URL × third-party subresource on the same page × Referrer-Policy. PKCE downgrade (server supports
  PKCE but does not require it) makes a leaked code redeemable without a verifier.

### B5. window.name / storage / token-storage hazards — SNIPPET
- **Sources:** https://Gill-Singh-A.github.io/field-guide/attack-surface/oauth.html ;
  https://www.appsecatlas.com/docs/web-and-api/frontend-security/client-side-auth-and-storage ;
  https://www.cybersrely.com/oauth-misconfiguration-in-react-js/
- **window.name:** persists across navigations and origins; fragments survive redirects and sit in
  `window.name`/`Referer`; a page can set `window.name = JSON.stringify(location)` and any later
  origin can read it. Reddit #1567186 used window.name + redditmedia XSS (per disclosed text).
- **Storage matrix:** `localStorage` / `sessionStorage` / `IndexedDB` are all JS-readable — XSS
  exfiltrates every key in one line; in-memory JS state is medium (lost on refresh, readable while
  live); Web Worker memory is low (main-thread XSS cannot read it directly); HttpOnly cookies are
  the only storage JS cannot read. Storing raw JWTs/refresh tokens in localStorage turns any XSS
  into full ATO.
- **Fix:** HttpOnly, Secure, SameSite cookies for tokens; BFF pattern; short-lived access tokens;
  rotate refresh tokens; never store tokens in localStorage/sessionStorage.
- **PATTERN:** storage choice is a taint-sink decision — `localStorage.setItem('access_token', …)`
  is a leak primitive, and `window.name` is a cross-origin persistence channel for URL credentials.

### B6. DOM XSS — sources, sinks, detection tooling — SNIPPET
- **Sources:** https://breachvex.com/learn/xss ; https://www.securecodinghub.com/blog/dom-based-cross-site-scripting-xss-developer-guide ;
  https://secops.cosmicbyt123.workers.dev/w20/ ; https://netsec.expert/posts/automating-dom-xss/
- **Taxonomy:** sources — `location.hash/search/href`, `document.referrer`, `postMessage` data,
  `localStorage`, `window.name`; sinks — `innerHTML`, `outerHTML`, `document.write`,
  `insertAdjacentHTML`, `eval`, `Function`, `setTimeout(string)`, `location`, `window.open`,
  `fetch` with a variable URL, jQuery `.html()`, `dangerouslySetInnerHTML`, `bypassSecurityTrust*`.
  DOM XSS never appears in the server response — the page is static, the JS executes the payload.
- **Detection:** Burp DOM Invader (instruments Chromium, taints strings from sources through string
  ops/JSON parsing to sinks, flags postMessage handlers without `event.origin` checks, generates
  context-aware PoCs); CodeQL `javascript/ql/src/Security/CWE-079` (full cross-function taint);
  Semgrep `p/javascript` / `p/xss` (taint in Pro); ESLint `no-unsanitized/*`; ast-grep (tree-sitter
  structural patterns, e.g. `$EL.innerHTML = $VAR`); DevTools Coverage panel (which JS actually ran);
  Dalfox (parameter + blind XSS, DOM analysis); XSS Hunter / Burp Collaborator / Interactsh (OOB tokens).
  Static tools miss minified bundles and runtime-generated code — complement with headless-browser DAST.
- **Canonical chains:** DOMPurify mXSS (CVE-2018-20483, CVE-2020-26970); 2021 Cryptee and 2022
  Polygon wallet hacks via postMessage origin bypass.
- **PATTERN:** source→sink taint is the universal frame — postMessage listeners are just one source
  family; the same graph (AST + runtime canary) covers hash, referrer, storage, and window.name.

### B7. Taint / AST / static-analysis tooling — SNIPPET
- **CodeQL:** `js/missing-origin-check` (CWE-20/940) and `js/cross-window-information-leak`
  (CWE-201, path-problem, high precision); customisable (Mercari, MSRC Bing Travel). In platform
  cross-checks (v3–v5) CodeQL missed Set/Map `.has` allowlists, switch-case validation, and
  wrapper-resolved origins, and flagged a false positive on fixture 74.
- **Semgrep:** wildcard-postmessage and insufficient-origin-validation rules; taint-mode template;
  `semgrep --config p/javascript`. In platform cross-checks Semgrep found 6 → 18 → 51 findings
  across v3–v5 as rules improved, but missed guard-ordering traps and fixture 02.
- **Runtime / dynamic:** Burp DOM Invader (canary taint, Messages tab, auto-mutate); FancyTracker;
  FrogPost v3.0.3 (AST taint + guard extraction + fuzzing — closest prior art to this platform);
  Posta; PMHook (`addEventListener` instrumentation).
- **Academic:** DEXTERJS (character-precise taint, 820 zero-days); Jalangi (shadow values);
  Ichnaea (event-listener-argument sources).
- **PATTERN:** no single tool covers the space — static AST (structure), runtime canary (observed
  flow), and cross-tool agreement are complementary; a finding is confirmed only when static path
  + dynamic observation agree (the platform's stitch rule).

### B8. SSO / SAML — signature, parser-differential, and validation-bypass families — SNIPPET
- **Sources:** https://funcoding.ai/en/skills/h-mmer/pentest-agents/hunt-oauth/ ;
  https://ultrared.ai/blog/zero-click-saml-rail-telematics-exploit ;
  https://wpvanguard.com/blog/miniorange-authentication-bypass-cluster ;
  https://osv.dev/vulnerability/GHSA-62m9-f875-rqw6
- **Families harvested:**
  - **Signature stripping / exclusion:** SAML SP verifies a signature only if a `<Signature>`
    element is present — omit it and the assertion is trusted (rail-telematics, zero-click, 25+
    portals, forged session from a public-blog email). Same shape: gpustack GHSA-62m9-f875-rqw6 —
    callback Base64-decodes the XML, reads NameID, mints a session JWT, but never calls
    `process_response()` (no signature/issuer/audience/destination/time check); SAML need not even
    be configured; replay indefinite (IDs never consumed).
  - **Signature wrapping / parser differential:** ruby-saml CVE-2025-25291/25292 + CVE-2024-45409
    (REXML vs Nokogiri differential, GHSL-2024-329/330); passport-wsfed-saml2 CVE-2025-46572;
    samlify CVE-2025-47949; PortSwigger "SAML Roulette" (Mar 2025, GitLab Enterprise admin).
  - **JWT algorithm confusion (the SSO-adjacent regression class):** Hono CVE-2026-22817
    (RS256→HS256, CVSS 8.2) + CVE-2026-22818; cjwt CVE-2024-54150; Authlib CVE-2024-37568;
    python-jose CVE-2025-61152 (`alg=none` on `verify_signature: False` configs); nOAuth
    CVE-2024-21632 (omniauth-microsoft_graph).
  - **Post-auth profile-step rename:** miniOrange Social Login CVE-2026-12761 — after a legitimate
    OAuth login, the Profile Completion step accepts an `email_field` POST value never checked
    against the IdP-returned identity → account takeover as any user. miniOrange OTP
    CVE-2026-14245 and SAML CVE-2026-15013 (signature-algorithm confusion in
    `Mo_SAML_Utilities::mo_saml_cast_key()`), all CVSS 9.8, Jul 2026.
  - **Unbound assertions / domain-verification mismatch:** better-auth/sso EUVD-2026-51839 (HIGH 8.6)
    — SAML assertion not bound to the originating request, domain-verification parsing mismatch,
    orphaned SSO-linked accounts, reflected XSS on logout endpoints.
- **PATTERN:** SSO validation is conditional-execution-shaped — "verify only if present", "verify
  only if configured", "bind only if the step runs" — and every conditional is a bypass. The
  postMessage analogue: "check origin only if the handler runs / only if the message has a type".

### B9. Third-party scripts on dance pages — SNIPPET (cross-cutting)
- **Harvested across B1/B4/B6 and the Dirty Dance research:** storage iframes saving `last-url` to
  localStorage and syncing to any parent; SVG XSS on an analytics CDN bypassing a proper allow-list
  via an S3 `img%2f` CSP bypass; chat widgets announcing an api-token to any parent + a server-side
  API call registering `current_page` (CORS forged server-side); analytics/tag-manager/chat pixels
  receiving token-bearing Referers.
- **PATTERN:** any third-party script, iframe, pixel, or widget on a dance/callback/error page is
  a gadget — the fix is structural (no third-party resources on any dance page, RFC 9700 §4.2.4),
  not per-vendor allow-listing, because allow-lists are bypassed (S3 `img%2f`) and widgets announce
  tokens by design.

### B10. OAuth field-guide methodology (Gill-Singh-A) — SNIPPET
- **Source:** https://Gill-Singh-A.github.io/field-guide/attack-surface/oauth.html
- **Method harvested:** capture a baseline grant; fuzz `redirect_uri` through the full ladder and
  watch where the code/token actually ends up; probe `response_type`/`response_mode` (flip
  `code`→`token`, force `response_mode=fragment` when the client only wired `web_message`) to
  relocate the credential into a readable sink; grep every relay/callback page's JS for
  `postMessage(x,'*')` and `postMessage(x, valueFromURL)`; attack endpoints directly (replay the
  authorize POST, add `.json`/`.xml` suffix, drop `state`, replay a `code` twice at the token endpoint).
- **PATTERN:** every OAuth bug reduces to (1) steal the credential in transit (redirect it, leak it
  via Referer, broadcast it over postMessage) or (2) trick a stage into trusting a value it
  shouldn't (unenforced state, unverified email, a token minted for another app). Treat OAuth as
  an account-takeover primitive by default.

---

## Index of patterns harvested (for the platform's derived checklist)

| # | Pattern | Source |
|---|---------|--------|
| P-01 | Weak origin: startsWith/includes/indexOf/unescaped-dot regex | A1, A11 |
| P-02 | Source-only check (`event.source`, no origin) | A2 |
| P-03 | Wildcard sender `'*'` with secrets | A2, A4, A15 |
| P-04 | Exact inbound check, wildcard reply | A3 |
| P-05 | Payload-supplied origin trusted / origin string inside message checked | A5, A14 |
| P-06 | TOCTOU: destination re-read after validation | A5 |
| P-07 | Origin-trusted gadget forwards attacker params | A6 |
| P-08 | Error page still loads sensitive SDK/gadget | A6 |
| P-09 | Exact origin check, payload still unsafe for sink (no encoding) | A7 |
| P-10 | Legacy/retired relay page posts localStorage to opener `'*'` | A4 |
| P-11 | Location sink from message data → `javascript:` URI | A1 |
| P-12 | Structured-clone object bypasses string escaping | A9 |
| P-13 | Reversed check `url.startsWith(event.origin)` | A12 |
| P-14 | Message data → lodash set / prototype pollution → XSS | A13, A20 |
| P-15 | `location.href` posted to opener `'*'` on OAuth success page | A15 |
| P-16 | Loose path check on relay + framable page | A16 |
| P-17 | Response-mode switching relocates credential | A17, B10 |
| P-18 | Analytics/pixel SDK posts current URL | A18 |
| P-19 | Userinfo `@` confusion in redirect_uri string matching | A21 |
| P-20 | Null-origin sandboxed popup / trusted-origin relay | A23 |
| P-21 | Fragmented "match then replace" controls compose into bypass | A8 |
| P-22 | GIS re-init + `window.open` hook + `auto_select`/`prompt=none` silent re-login | A8, B3 |
| P-23 | Token in URL × third-party subresource × no Referrer-Policy | B4 |
| P-24 | Fragment survives 302 open redirect | B4 |
| P-25 | PKCE supported but not required (downgrade) | B4, B2 |
| P-26 | Token in localStorage/sessionStorage (XSS = ATO) | B5 |
| P-27 | `window.name` as cross-origin credential persistence | B5 |
| P-28 | SAML signature verified only if present / only if configured | B8 |
| P-29 | Parser-differential signature wrapping (SAML) | B8 |
| P-30 | JWT alg confusion / `alg=none` | B8 |
| P-31 | Post-OAuth profile step renames identity without IdP check | B8 |
| P-32 | DCR open registration / SSRF via client metadata URLs | B2 |
| P-33 | MCP token replay without RFC 8707 resource pinning | B2 |
| P-34 | Third-party gadget on dance page (storage/analytics/chat) | B9 |
| P-35 | Exact redirect_uri string match defeated by prefix/wildcard/traversal | B1, B10 |
| P-36 | Implicit/hybrid flow token in fragment | B1, B4 |

## What remains unread / gaps
- The five timed-out browser.open targets (see "Unverified" in Part A) — try different retrieval routes later.
- Full texts of A9–A23 SNIPPET entries, B1–B10 SNIPPET sources (only search-result text was used).
- Primary texts for Baikar, Semrush #861940, Reddit #1567186, Zoom, and the Meta Canvas Apps report.
- No standalone GIS token-leak writeup of equal standing to the Dirty Dance paper was found; the
  GIS variant in A8 is the strongest primary source so far.
- Further harvests (2 and 3) should cover: PortSwigger Web Security Academy postMessage/DOM XSS
  labs, OWASP Cheat Sheet Series (OAuth, DOM XSS, HTML5 Security), IETF drafts
  (browser-based apps, SD-JWT, DPoP), FedCM/One Tap, and the remaining HackerOne disclosed
  postMessage reports by search pagination.
