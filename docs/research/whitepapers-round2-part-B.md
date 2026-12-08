# HARVEST ROUND 2 — PART B: standards and identity specs

Harvester: subagent session `27bd7c77` (HARVEST ROUND 2, PART B). Scope: the
standards and identity specifications named in the task — RFC 10017 (OAuth 2.0
for Browser-Based Applications, BCP 212), OAuth 2.1, WebAuthn Level 3, FedCM,
the HTML Sanitizer API — plus references followed out of them (OAuth Security
BCP update, GNAP, FAPI 2.0). Defensive research only — no exploit payloads
reproduced, no real credentials, no live OAuth logins, no live testing.

**Date of harvest:** 2026-12-08 IST.

## Method and honest verification levels

- `FULL` — the source was opened and read end to end, line by line, in this
  session. **Count this round: 0.** No source below reaches FULL, for the
  reason in the next paragraph. Nothing is labelled FULL that is not.
- `PARTIAL` — the source was opened; its front matter / table of contents and
  opening sections were read end to end, and the whole text was then mapped
  with exact-match extraction (`browser.find`) of every normative passage on
  the platform's topics (postMessage/origin rules, storage, sender-constrained
  tokens, verification checklists, security/privacy considerations), with line
  numbers recorded. The middle of the text was NOT read line by line. This is
  the level for the five core sources (B1–B5).
- `SEARCH` — verified through search results, abstracts, snippets and/or
  citations only; the full text was NOT opened in this session. Claims are
  limited to what those results establish. This is the level for the three
  follow-up references (B6–B8).
- `UNVERIFIED` — listed under "Remains unread / unverified"; not claimed as
  read. Draft-15 of OAuth 2.1 as a distinct revision is in this bucket (see
  correction C2 below).

**Why no FULL this round:** `browser.open` returned the first page of
RFC 10017 (lines 0–498 of 5,029) and then the paging request was refused with
an upstream 429 (`browser_open upstream unavailable`, rate limit). The runtime
instruction on that failure forbade repeating the request, including with
changed arguments, so the document could not be paged through line by line.
The recovery path used instead was `browser.find` on the already-crawled page
text (which the crawler had in full: 5,029 / 8,478 / 4,205 / 12,418 / 4,047
lines respectively), extracting every occurrence of each normative term with
its line number. All five core sources were therefore mapped exhaustively for
the platform's topics, but none was read end to end. Subsequent `browser.open`
calls for the other documents succeeded when paced ~75 s apart; the final
paced call (BCP-update datatracker page) failed with an upstream timeout and
was not retried, per the same instruction. That entry stays SEARCH.

**Corrections to the prior harvest (broad-harvest-1.md) found while reading:**

- **C1 — the RFC 10017 postMessage quotation is not verbatim.** broad-harvest-1.md
  §1 quotes: "both the initiating origin and receiving origin MUST be
  verified … Do not use `*` as an unrestricted destination for protocol
  messages containing authorization results, and do not accept messages
  without validating the sender origin expected for the transaction."
  Exact-match search of the RFC 10017 text as crawled finds ZERO occurrences
  of `targetOrigin`, `receiving origin`, `initiating origin`, and `Do not use`.
  The actual sentence (§6.3.3.3, L3161–L3166) is: "…both the initiator origin
  and receiver origin of a postMessage MUST be verified using the mechanisms
  inherently provided by the postMessage API (Section 9.3.2 in [HTML]…)".
  `postMessage` occurs exactly 3 times in the whole RFC, all in §6.3.3.3.
  The `*`-as-destination prohibition is RFC 9700 §4.17 territory, not
  RFC 10017 text. K-121's substance (two-sided verification) stands and is
  now confirmed in a second spec (OAuth 2.1 §9.3.3, B2 below); its quotation
  needs correcting to "initiator origin and receiver origin".
- **C2 — the live OAuth 2.1 draft is -17, not -15.** The datatracker serves
  `draft-ietf-oauth-v2-1-17` (31 October 2026, expires 4 May 2027); draft-15
  (2 March 2026) was not opened as a distinct revision and is UNVERIFIED.
  The -15→-17 changelog entries seen in the -17 text are clarifications plus
  "Added a reference to RFC 10017". Separately, the version-discovery
  mechanism cited in broad-harvest-1.md §2 (`oauth_versions_supported` in AS
  metadata, client `oauth_version: "2.1"`) has ZERO matches in the -17 text
  as read — it is not in this draft (it may live in a separate discovery
  proposal or in WG issue #120 discussion, not verified here).
- **C3 — FedCM has no web-exposed Login Status API in the editor's draft.**
  The draft contains no `navigator.login` surface and no "Login Status API"
  heading. Login status exists only as internal user-agent state ("get the
  login status", "Set the login status … to logged-in / logged-out", L883,
  L1121, L1141). Do not cite a web-exposed Login Status API from this draft.
- **C4 — the Sanitizer API moved.** The WICG draft (31 August 2026) now says
  "The Sanitizer API has been moved to WHATWG HTML" and "should no longer be
  consulted for implementations". The current text is WHATWG HTML §8.6, and
  its configuration model is RENAMED relative to the WICG draft (see B5):
  `allowElements` / `blockElements` / `dropElements` / `allowAttributes` /
  `dropAttributes` have ZERO matches in the WHATWG text.
- **C5 — WebAuthn Level 3 is a Recommendation.** Per search results, W3C
  published Web Authentication Level 3 as a W3C Recommendation on
  25 August 2026 (REC-webauthn-3-20260825), superseding Level 2 (8 April
  2021). It is no longer a draft at all. (Status/editors via SEARCH; the
  normative content below is from the TR text itself.)
- **C6 — the BCP update draft is -03, not -01.** `draft-ietf-oauth-security-topics-update-03`
  was published 6 July 2026 (expires 7 January 2027); -01 (March 2026)
  expired 3 September 2026. Authors: Würtele, Hosseyni, Luo, Fung.

**Entries below:** 8 (B1–B8). **PARTIAL:** 5. **SEARCH:** 3. **FULL:** 0.
**Patterns proposed:** 20 (K-320–K-339), plus 4 overflow candidates
unnumbered for the coordinator, plus duplicates noted against K-001–K-242.
`knowledge/knowledge.json` was NOT touched, per the task.

---

## B1. RFC 10017 — OAuth 2.0 for Browser-Based Applications (BCP 212)

- **Title:** OAuth 2.0 for Browser-Based Applications
- **Authors:** Aaron Parecki (Okta), Philippe De Ryck (Pragmatic Web Security),
  David Waite (Ping Identity)
- **Year:** August 2026 (RFC 10017, Best Current Practice, BCP 212)
- **URL:** https://www.rfc-editor.org/info/rfc10017 (text read at
  https://ftp.jaist.ac.jp/pub/RFC/rfc10017.txt)
- **Verification:** `PARTIAL` — lines 0–498 read end to end (abstract, status,
  TOC, §§1–4, §5 head); whole 5,029-line text mapped by exact-match
  extraction of every normative passage on postMessage, origins, storage,
  service workers, sender-constrained tokens, mix-up, rotation and cookies.
  Not read line by line.
- **What it proves / defines:** The browser companion to RFC 9700, and it
  "expands on and further restricts various recommendations given in [RFC9700]"
  (§1). Three architecture patterns in decreasing security order: (1) Backend
  for Frontend (BFF, §6.1) — tokens never reach the browser; (2)
  token-mediating backend (§6.2); (3) browser-based OAuth 2.0 client (§6.3) —
  weakest, "not recommended for business applications" (§6.3.4, L3489), and
  "not recommended for use in modern browser-based OAuth" applications in the
  §6.3.4 wording at L3514. Current best practice is Authorization Code +
  PKCE (§4), because CORS now permits the cross-origin POST to the token
  endpoint that the Implicit grant was invented to avoid. Discouraged /
  deprecated: single-domain apps not using OAuth (§7.1), Implicit grant
  (§7.2), ROPC (§7.3), handling the OAuth flow in a Service Worker (§7.4).
  Token storage taxonomy (§8): cookies (§8.1), Service Worker (§8.2), Web
  Worker (§8.3), in-memory (§8.4), persistent (§8.5), filesystem (§8.6).
  §9: reducing token authority (§9.1), sender-constrained tokens (§9.2),
  AS mix-up mitigation (§9.3), isolating applications using origins (§9.4).
- **Taint / source / sink / propagation model:** No formal taint model — a
  normative threat model. §5: "Malicious JavaScript poses a significant risk
  … malicious code is not isolated from the main application's code in any
  way" and can "steal data from the current page, interact with other
  same-origin browsing contexts, send requests to a backend from within the
  application's origin, steal data from origin-based storage mechanisms".
  Attack scenarios (§5.1): single-execution token theft, persistent token
  theft, acquisition and extraction of new tokens, proxying requests via the
  user's browser. Attack consequences (§5.2): exploiting stolen refresh
  tokens, stolen access tokens, client hijacking. Sources: any script running
  in the application's origin (XSS, compromised remote code file, malicious
  dependency). Sinks: browser storage, `window.opener` / frames, the token
  endpoint (via the victim's browser as proxy), and in-browser communication
  channels. Propagation: token in JS memory / storage → any same-origin
  script → exfiltration; a stolen refresh token yields fresh access tokens
  for as long as the browser is online.
- **Guard / sanitiser definitions:**
  - **postMessage (§6.3.3.3, L3139–L3178):** "both the initiator origin and
    receiver origin of a postMessage MUST be verified using the mechanisms
    inherently provided by the postMessage API (Section 9.3.2 in [HTML])".
    The section covers flows executed in a secondary window (pop-up or
    iframe) that must communicate the authorization result to the main window
    "using techniques like the postMessage API" (L3157). No `targetOrigin`
    string, no `*` rule, and no example code appear anywhere in the RFC.
  - **Redirect URIs (§6.3.3.2 Client Impersonation — v16 correction 2026-12-08: the MAY-accept sentence lives in §6.3.3.2, not §6.3.3.2.1; §6.3.3.2.1 is the redirect-URI registration rule that follows it — verified against knowledge/sources/rfc10017.txt):** if ASs "restrict redirect
    URIs to a fixed set of absolute HTTPS URIs that prevent the use of
    wildcard domains, wildcard paths, or wildcard query string components,
    this exact match of registered absolute HTTPS URIs MAY be accepted …
    as proof of identity of the client, for the purpose of deciding whether
    to automatically process an authorization request when a previous request
    for the `client_id` has already been approved".
  - **CORS (§6.3.3.4):** a wildcard CORS policy is called out (L3226) and the
    AS "can only verify the provided origin" at preflight but must compare
    the origin against "this specific client's list of pre-registered
    origins" on the actual request (L3255–L3265).
  - **Cookies (§8.1):** the `__Host-` prefix is recommended (L1634, L1652:
    "The __Host-Http- prefix prevents the cookie from being [set by a
    subdomain / without Secure …]" — sentence continues past the extracted
    fragment; the prefix's host-only + Secure + Path=/ binding is the point).
  - **Sender-constrained tokens (§9.2, L4556–L4588; §6.2.4.3.2, L2716–L2719;
    §6.3.4.2.2, L3377–L3405):** "Using sender-constrained access tokens is
    not trivial in this [token-mediating-backend] context"; in a
    browser-based client the private key material is itself exfiltratable —
    "allowing them to exfiltrate the sender-constrained tokens and use [them]"
    (L3405). "When using sender-constrained tokens, the OAuth client has to
    prove [possession …] token isn't usable by itself" (L4578–L4582), and
    "using sender-constrained tokens shifts the challenge of securely [storing
    the key]" (L4588).
  - **Mix-up (§9.3, L4635–L4642):** "Authorization server mix-up attacks mark
    a severe threat to every [OAuth deployment …]" — defers to RFC 9700 for
    details; the mitigation is issuer identification / distinct redirect
    URIs (cf. OAuth 2.1 §7.15, B2).
  - **Storage (§8.2, L4248–L4285):** a Service Worker "offers a fully
    isolated [context …]" for tokens, but "the Service Worker MUST NOT store
    tokens in any persistent [storage shared with the main window]" (L4270),
    because that storage "is not a suitable place for the Service Worker to
    persist data that should remain inaccessible to the main window"
    (L4276–L4280). **§8 (L4238):** "…JavaScript-based storage, this practice
    is NOT RECOMMENDED."
  - **Service Worker flow (§7.4, L3902–L4125):** the SW "becomes responsible
    for executing [the flow]" and "blocks the client application's code"
    (L3907–L3919), but an attacker who can run JS in the origin can
    unregister it: "One of the consequences of unregistering a Service Worker
    is that … the attacker first unregisters the Service Worker and then
    starts a new flow in a frame, there will be no Service Worker associated
    with [the flow]" (L4091–L4097). "In essence, the Service Worker fails to
    meet the second security requirement" (L4105); "this pattern is not
    [recommended]" (L4114). "The use of a Service Worker by itself does not
    increase the attack surface" (L4119) — it just does not deliver the
    isolation it appears to.
- **Pattern taught (pattern recognition):**
  - The BCP's own §5 threat model names **listener override** as an attacker
    primitive: malicious JS can "override event listeners, modify the behavior
    of built-in functions (prototype pollution), and stop pages in frames from
    loading" (L589–L591). A detector that trusts a listener's registration or
    a built-in's behaviour at scan time is modelling a world the BCP says
    does not hold after XSS.
  - **Rotation is not containment:** "refresh token rotation [is] ineffective,
    since the attacker has a [live session / persistent foothold]" (L865);
    rotation helps only single-execution theft (§5.2.1, L674–L747: "For refresh
    tokens, the use of refresh token rotation … token rotation … for as long
    as the user's browser is online").
  - **Architecture is the finding:** BFF > mediating backend > browser-based
    client, and the browser-based client holding tokens in persistent JS
    storage is the worst combination the BCP describes (already K-122 — see
    Duplicates).
  - **Knowledge (proposed):** K-320, K-321, K-322, K-323, K-324.

---

## B2. OAuth 2.1 — The OAuth 2.1 Authorization Framework

- **Title:** The OAuth 2.1 Authorization Framework
- **Authors:** Dick Hardt (Hellō), Aaron Parecki (ed., Okta), Torsten
  Lodderstedt (SPRIND)
- **Year:** Internet-Draft, live revision -17 dated 31 October 2026 (expires
  4 May 2027); the task's target revision -15 was 2 March 2026 — see C2
- **URL:** https://datatracker.ietf.org/doc/draft-ietf-oauth-v2-1/ (serves -17)
- **Verification:** `PARTIAL` — lines 0–391 read end to end (abstract, TOC);
  whole 8,478-line -17 text mapped by exact-match extraction of PKCE,
  implicit/ROPC removal, bearer-in-URL, exact redirect matching, refresh
  rotation, mix-up, in-browser communication and RFC 10017 references.
  Draft-15 itself: `UNVERIFIED` as a distinct revision.
- **What it proves / defines:** Consolidates RFC 6749 + RFC 6750 + RFC 7636
  (PKCE) + RFC 8252 + RFC 9700 into one document, and "replaces and obsoletes
  the OAuth 2.0 Authorization Framework described in RFC 6749 and the Bearer
  Token Usage in RFC 6750" (abstract). §10 (Differences from OAuth 2.0):
  §10.1 removal of the Implicit grant ("The OAuth 2.0 Implicit grant is
  omitted from OAuth 2.1 as it was [insecure …]", L6944; "The intent of
  removing the Implicit grant is to no longer issue [access tokens in the
  front channel]", L6948); ROPC omitted (L6900); "Bearer Token usage omits
  the use of bearer tokens in the query [string]" (L6904); "The PKCE plain
  method is removed" (L6926). Only three grant types remain: authorization
  code (§4.1), client credentials (§4.2), refresh token (§4.3), plus extension
  grants (§4.4). §9 folds RFC 10017 in: BFF (§9.1), token-mediating backend
  (§9.2), browser-based OAuth clients (§9.3, incl. §9.3.3 in-browser
  communication, §9.3.4 cross-origin requests), token storage (§9.4) and
  browser security considerations (§9.5). §7 is the security-considerations
  core (§7.5 authorization-code security incl. §7.5.1 injection, §7.5.2 PKCE
  "plain", §7.5.3 code reuse, §7.5.4 307 redirects; §7.15 mix-up mitigation
  via issuer identification §7.15.1 or distinct redirect URIs §7.15.2).
- **Taint / source / sink / propagation model:** No formal taint model — a
  protocol specification with a threat model (§7). Sources: authorization
  endpoint (code), token endpoint (tokens), browser URL (code/state in query
  or fragment). Sinks: any party that can read the browser URL (history,
  Referer, logs, third-party subresources), any window that receives a
  postMessage, any holder of a bearer token. Propagation: code travels
  front-channel (query/fragment) → client → token endpoint; a bearer token
  travels in headers, and — the case the draft now forbids — in page URLs.
  The draft's structural move is to shrink the propagation surface: no
  front-channel tokens at all, PKCE binding code to the token request,
  single-use/rotating refresh tokens.
- **Guard / sanitiser definitions:**
  - **PKCE is mandatory, with teeth (§4.1):** "`code_challenge`: REQUIRED
    unless the specific requirements of [a carve-out]" (L2992);
    "`code_challenge_method`: REQUIRED" (L2998); "Authorization servers MUST
    support the code_challenge and [code_verifier]" (L3114); "Clients MUST use
    code_challenge and code_verifier, and authorization [servers MUST enforce
    them]" (L3118); "The authorization server MUST associate the
    code_challenge and code_challenge_method values with the issued
    authorization code" (L3260); "An authorization server MUST reject requests
    without a code_challenge" (L3324); token endpoint must "reject the token
    request if there was no code_challenge in the [authorization request]"
    (L3550). §7.5.1: "code_challenge and code_verifier is REQUIRED for
    clients" (L5022).
  - **Transaction binding (§7.5.1):** "The code_challenge or OpenID Connect
    nonce value MUST be transaction-[specific]" (L5040); "fresh values for
    code_challenge or nonce MUST be chosen" (L5046) per transaction.
  - **Bearer tokens (§5.1 / §7.1, L4732):** "Bearer tokens MUST NOT be passed
    in page URLs (for example, as query [strings])".
  - **Redirect URIs (§2.3.1, L1812–L1816):** "The redirect URI MAY include a
    query string component [but] the query string component MUST NOT include
    any [sensitive parameters — sentence continues past the extracted
    fragment]"; loopback redirect URIs require "an exact match" (L1832);
    §7 (L4940): where a client "uses an absolute https URI as a redirect URI,
    an exact match may be [accepted as proof of client identity]" — the same
    silent-approval rule as RFC 10017 §6.3.3.2 (v16 correction: was §6.3.3.2.1 — the sentence lives in §6.3.3.2 Client Impersonation).
  - **Refresh tokens (§4.3.1, L3678–L3862):** "or use refresh token rotation
    as described in Section 4.3.1"; rotation defined at L3774 ("_Refresh token
    rotation:_ the authorization server issues a new [refresh token with each
    use]"); "When refresh token rotation is used, a failure to deliver the
    refresh [token response must be handled — the draft addresses the
    lost-response case explicitly]" (L3862; remedy wording past the fragment
    not quoted).
  - **In-browser communication (§9.3.3, L6706–L6730):** repeats RFC 10017's
    rule in the same words — "both the initiator origin and the receiver
    origin of a postMessage MUST be verified using the mechanisms provided by
    the postMessage [API]" (L6722–L6724) — after noting flows use "browser
    communication techniques such as the postMessage API" (L6716). §9
    normatively references RFC 10017 (L7510; changelog L8074, L8082, L8110:
    "Added a reference to RFC 10017 for considerations on choosing a
    [browser architecture]").
  - **Mix-up (§7.15):** two sanctioned defences — issuer identification
    (§7.15.1, i.e. the `iss` response parameter, RFC 9207) or distinct
    redirect URIs per AS (§7.15.2).
- **Pattern taught:**
  - A flow using `response_type=token` / `id_token`, ROPC, bearer-in-query,
    or PKCE-`plain` is a **legacy flow by construction** under 2.1, not a
    configuration choice (already K-123 at headline level).
  - The detector's checkable hooks are now normative sentences, not
    guidance: absent `code_challenge` ⇒ AS MUST reject; absent association
    ⇒ token endpoint MUST reject. That makes "PKCE absent" a spec-violation
    finding with a cited MUST on both sides of the exchange.
  - **Knowledge (proposed):** K-325, K-326.

---

## B3. WebAuthn — Level 3 (W3C Recommendation)

- **Title:** Web Authentication: An API for accessing Public Key Credentials —
  Level 3
- **Authors:** Editors Tim Cappalli (Okta), Akshay Kumar (Microsoft), Emil
  Lundberg (Yubico), Matthew Miller (Cisco), Pascoe (Apple), Nina Satragno
  (Google) — per search results (see C5); contributor list runs to a further
  dozen names
- **Year:** W3C Recommendation 25 August 2026 (REC-webauthn-3-20260825),
  superseding Level 2 (8 April 2021); new features go to Level 4 (First
  Public Working Draft, 2026)
- **URL:** https://www.w3.org/TR/webauthn-3/ (also
  https://www.w3.org/TR/2026/CR-webauthn-3-20260113/ for the January 2026 CR
  snapshot)
- **Verification:** `PARTIAL` — lines 0–314 read end to end (§1 introduction,
  use cases, roadmap); whole 12,418-line TR text mapped by exact-match
  extraction of `topOrigin`, `relatedOrigins`, cross-origin iframes,
  conditional mediation, signal methods, the §7 RP verification steps and
  §13.4. Status/editors: `SEARCH`. Not read line by line.
- **What it proves / defines:** The API for creating and using strong,
  attested, scoped, public-key credentials (passkeys) to authenticate users.
  "A public key credential is created and stored by a WebAuthn Authenticator
  at the behest of a WebAuthn Relying Party … Subsequently, the public key
  credential can only be accessed by origins belonging to that Relying Party.
  This scoping is enforced jointly by conforming User Agents and
  authenticators" (§1). "Relying Parties are not able to detect any
  properties, or even the existence, of credentials scoped to other Relying
  Parties" (§1). Two ceremonies: Registration (`navigator.credentials.create()`)
  and Authentication (`navigator.credentials.get()`). The RP's normative
  duties are §7 (WebAuthn Relying Party Operations) — a numbered verification
  procedure for registration (§7.1) and authentication (§7.2) — plus §13.4
  (security considerations for RPs) and §14.6 (privacy for RPs). Level 3
  additions (revision history, L12343+): JSON (de)serialisation methods
  (`toJSON()`, `parseCreationOptionsFromJSON()`,
  `parseRequestOptionsFromJSON()`), create operations in cross-origin
  iframes, conditional mediation for create and for get, client-capability
  discovery (`getClientCapabilities()`), `hybrid` transport, the
  `PublicKeyCredential` signal methods, new client-data attribute `topOrigin`,
  User-agent Hints enumeration; deprecations: `rp.name`, Android SafetyNet
  attestation format, `tokenBinding` → RESERVED.
- **Taint / source / sink / propagation model:** No taint model — a
  cryptographic ceremony specification. The security primitive is origin
  scoping, not a secret in transit: the credential's private key never leaves
  the authenticator; what crosses the browser is a signature over
  `authenticatorData ‖ hash(clientDataJSON)`, where `clientDataJSON` binds
  `type`, `challenge`, `origin`, `crossOrigin` and (new in L3) `topOrigin`.
  Sources: the RP server (challenge, expected origin/RP ID), the authenticator
  (signature, attestation). Sinks: the RP's verification procedure (§7) —
  the only place trust is decided. Propagation: challenge → browser →
  authenticator → signed assertion → RP server → session. A credential bound
  to one RP ID cannot be replayed at another RP ID because `rpIdHash` is
  SHA-256 of the expected RP ID and the signature covers the origin-bound
  client data. There is no postMessage channel in the ceremony at all.
- **Guard / sanitiser definitions (the §7 RP verification checklist):**
  Registration (§7.1, from L6897): (7) "Verify that the value of `C.type` is
  `webauthn.create`"; (8) "Verify that the value of `C.challenge` equals
  [the issued challenge]"; (9) "Verify that the value of `C.origin` is an
  origin expected by the Relying Party"; (10–11, if `crossOrigin` is present)
  "verify that the Relying Party expects that this credential would have been
  created within an iframe [that is not same-origin with its ancestors]" and
  (11) "Verify that the value of `C.topOrigin` matches the origin of a page
  [the RP expects]"; (14) "Verify that the `rpIdHash` in `authData` is the
  SHA-256 hash of the RP ID expected by the Relying Party"; UP/UV flag bits;
  BE/BS consistency ("If the BE bit … is not set, verify that the BS bit is
  not set"); (20) "Verify that the 'alg' parameter … matches the `alg`
  attribute of one of the items in `pkOptions.pubKeyCredParams`";
  attestation verification per format, incl. "If no attestation was provided,
  verify that None attestation is acceptable under Relying Party policy";
  (25) "Verify that the `credentialId` is ≤ 1023 bytes"; (26) "Verify that
  the `credentialId` is not yet registered for any user". Authentication
  (§7.2, from L7175) repeats the same shape with `type` = `webauthn.get`,
  plus allowCredentials membership, user-handle binding, and "verify that
  `sig` is a valid signature over the binary concatenation of `authData` and
  `hash`".
  - **topOrigin (§5.8.1, §7, §13.4):** new `CollectedClientData` member
    (L4584, L4624); serialised as `,"topOrigin":` (L4701–L4705); the RP's
    verification takes "An optional string, `topOrigin`, that contains the
    expected `topOrigin` … if available" and a boolean `requireTopOrigin`
    "that is true if, and only if, the verification should fail if `topOrigin`
    is defined and the `topOrigin` attribute is not present in
    `clientDataJSON`" (L4771–L4775). §13.4 (L10401–L10421): "When `topOrigin`
    is present, the Relying Party MUST validate that its value is expected"
    (L10403); three sanctioned policies — "require `topOrigin` to exactly
    equal `origin`" (no embedding), "require `topOrigin` to exactly equal
    some element of a list of allowed origins", or "allow any value of
    `topOrigin`, or use a dynamic procedure".
  - **Cross-origin iframes (§5.1, L5215–L5221):** "The Web Authentication API
    is disabled by default in cross-origin `iframe`s"; to allow it, "specify
    the `allow` attribute on the `iframe` element and include the
    `publickey-credentials-create` or `publickey-credentials-get`
    feature-identifier token, respectively, in the `allow` attribute's value".
  - **Related Origin Requests (§5.1.6 / §6, L5289–L5300):** "WebAuthn Clients
    supporting this feature SHOULD include `relatedOrigins` in their response
    to `getClientCapabilities()`"; the client fetches "the `webauthn`
    well-known URL [RFC 8615] for the RP ID … (i.e.,
    `https://<rpId>/.well-known/webauthn`) without credentials, without a
    referrer and using the `https:` scheme" (L5299). Per search results, a
    supporting client must handle at least five registrable origin labels.
  - **Signals:** `PublicKeyCredential.signalAllAcceptedCredentials(options)`,
    `signalCurrentUserDetails`, `signalUnknownCredential` (§5.1.3/§5.1.4);
    "Authenticators might not be attached at the time
    `signalAllAcceptedCredentials(options)` is executed. Therefore, WebAuthn
    Relying Parties may choose to run `signalAllAcceptedCredentials(options)`
    periodically" (L3482–L3484). §13/§14 note the RP "SHOULD use the
    `signalUnknownCredential(options)` method instead of the
    `signalAllAcceptedCredentials(options)` method" where the latter would
    leak account existence (L10856).
- **Pattern taught:**
  - WebAuthn replaces the credential-in-transit problem with an
    origin-binding problem: the audit is a checklist (26 steps), not a
    taint flow. Each skipped step is a named finding (challenge, origin,
    topOrigin, rpIdHash, flags, alg, attestation, credentialId).
  - `origin` binds the calling frame; `topOrigin` binds the embedder.
    Checking one without the other leaves the cross-origin-iframe ceremony
    unauthenticated as to the embedder.
  - The `allow="publickey-credentials-…"` attribute is a security gate in
    markup, not code — an audit that only reads JS misses it.
  - **Knowledge (proposed):** K-334, K-335, K-336, K-337.

---

## B4. FedCM — Federated Credential Management API (editor's draft)

- **Title:** Federated Credential Management API
- **Authors:** Editor Nicolás Peña Moreno (Google Inc.); former editor Sam Goto
  (Google Inc.)
- **Year:** First Public Working Draft 20 August 2024 (W3C FedID WG);
  editor's draft is the living text read here
- **URL:** https://w3c-fedid.github.io/FedCM/ (editor's draft); published
  version https://www.w3.org/TR/fedcm/
- **Verification:** `PARTIAL` — lines 0–392 read end to end (§1 introduction,
  §2 head, §2.1 connected accounts set, §2.2 IdentityCredential); whole
  4,205-line editor's draft mapped by exact-match extraction of
  `Sec-Fetch-Dest`, the Origin check, `well-known/web-identity`, §§6–7,
  `postMessage` (×1), login status, `isAutoSelected`, `approved_clients`.
  Not read line by line.
- **What it proves / defines:** "The Federated Credential Management API aims
  to bridge the gap for the federated identity designs which relied on
  third-party cookies" (§1): "Access to cookies in a third-party context are
  one of those assumptions. While overall good for the web, the third-party
  cookie deprecation removes a fundamental building block used by certain
  designs of federated identity." The user agent becomes the mediator between
  RP and IdP: "This mediation requires user permission before allowing the RPs
  and IDPs to know about their connection to the user"; "The specification
  leans heavily on changes in the user agent and IDP and minimally on the RP."
  The RP calls `navigator.credentials.get({identity: {providers:
  [{configURL, clientId}]}})`; the browser shows a native account chooser,
  talks to the IdP, and returns an `IdentityCredential` whose `token` "can be
  any type of value" (string JWT or structured object, §1 example). "The RP
  makes no delineation between Sign-up and Sign-in, but rather calls the same
  API indistinguishably" (§2). No popup window, no postMessage channel, no
  third-party cookies in the mediated flow. §2.1 defines the connected
  accounts set; §2.2 the `IdentityCredential` interface (`token`,
  `isAutoSelected`, `configURL`, static `disconnect()`); §3 the IdP HTTP API
  (`.well-known/web-identity`, config, accounts, client metadata, identity
  assertion, disconnect endpoints); §6 security considerations; §7 privacy
  considerations; §10 open issues the WG considers critical before Candidate
  Recommendation.
- **Taint / source / sink / propagation model:** No taint model — a
  mediation model with an explicit trust statement: "The W3C draft names
  three untrusted parties, the RP, the IdP and trackers, and one trusted
  party, the user agent" (per the SEARCH guide summary; the draft text
  itself makes the UA the mediator throughout §2). Sources: the IdP's
  assertion endpoint (the token). Sinks: the RP's JavaScript (which receives
  the token) and then the RP backend (which must validate it). Propagation:
  IdP → browser-mediated chooser → `IdentityCredential.token` → RP JS →
  backend POST. The token is opaque to the UA: "The token content remains
  opaque to the user agent" (§6, L3404). "RP MUST check the type of the token
  before processing it" (§2.2, L334). The browser mediates what the RP can
  receive: "the RP cannot inspect the results from the fetches on its own
  (i.e., the browser mediates what the RP can receive)" (§2, L182–L188).
  State primitive: the connected accounts set — "quadruples of the form
  (embedder, rp, idp, account)" where embedder is the top-level traversable's
  origin, rp the RP origin, idp the IdP origin (§2.1, L192–L200); "If a user
  clears browsing data for an origin … the user agent MUST remove all
  quadruples in the connected accounts set where origin is same origin with
  rp, idp, or embedder" (L202–L203).
- **Guard / sanitiser definitions:**
  - **IdP Origin check (§3.5, L2942):** "An IDP MUST check the `Origin` header
    to ensure that a malicious RP does not receive an ID token corresponding
    to another RP… As the clientId are IDP-specific, the user agent cannot
    perform this check" (second half per the SEARCH guide's quotation of the
    same sentence). This is an IdP-side duty, not a browser guarantee.
  - **Fetch-dest gating (§3):** every credentialed IdP endpoint is fetched
    "(b) with the `Sec-Fetch-Dest` header set to `webidentity`" (L2461,
    L2505, L2669, L2823, L2881, L3028) — e.g. `Sec-Fetch-Dest: webidentity`
    (L2475). §6 (L3390): "the mandatory use of the `Sec-Fetch-Dest:
    webidentity` header"; §7 (L3498): "the FedCM API introduces a new value
    for the `Sec-Fetch-Dest` header, a forbidden request-header. The requests
    initiated by the FedCM API have a `webidentity` value"; servers "cannot
    ignore CORS" (L3526).
  - **Well-known (§3):** `GET /.well-known/web-identity HTTP/1.1` (L2469).
  - **Auto-reauthentication (§2.1, L221–L238):** an account is eligible for
    auto reauthentication only if (1) its `approved_clients` contains the
    provider's `clientId`, and (2) the connected-accounts tuple exists — or,
    failing that, `approved_clients` contains the clientId AND third-party
    cookies are available for the IdP origin on the RP origin. `isAutoSelected`
    (§2.2, L336–L342) records "whether the user's identity credential was
    automatically selected when going through the UI flow".
  - **Disconnect (§2.2.1, L362–L392):** `IdentityCredential.disconnect()`
    rejects unless the config URL is a potentially trustworthy origin, the
    FedCM API is enabled, no other disconnect is pending, and the CSP
    `connect-src` check on the config URL passes.
  - **postMessage:** exactly ONE occurrence in the whole draft (L3856, §7):
    "mitigations are implemented against 'bounce tracking' using link
    decoration or postMessage" — FedCM itself defines no postMessage channel.
- **Pattern taught:**
  - The audit shifts: no `message` listener exists to check, so the
    checkable properties are (a) the IdP's Origin check, (b) the
    `Sec-Fetch-Dest: webidentity` + credentialed-CORS enforcement on IdP
    endpoints, (c) server-side JWT validation of the returned token, and
    (d) the popup fallback, if one exists (already K-127 at headline level).
  - The connected-accounts quadruple is the state to audit — a flow that
    auto-reauthenticates without an `approved_clients` + tuple check is
    re-authenticating on a weaker condition than the spec allows.
  - **Knowledge (proposed):** K-330, K-331, K-332, K-333.

---

## B5. HTML Sanitizer API — WHATWG HTML §8.6 (ex-WICG)

- **Title:** HTML Standard, §8.6 HTML sanitization (the Sanitizer API)
- **Authors:** WHATWG (living standard); the WICG draft it supersedes was a
  Draft Community Group Report, 31 August 2026 (see C4)
- **Year:** Living standard, text read 2026-12-08; WICG draft status notice
  31 August 2026; browsers: Chrome/Edge 146 (March 2026), Firefox 148
  (February 2026); Safari does not ship it (baseline blocked, per search
  results)
- **URL:** https://html.spec.whatwg.org/multipage/dynamic-markup-insertion.html#html-sanitization
  (WICG draft, now do-not-consult: https://wicg.github.io/sanitizer-api/)
- **Verification:** `PARTIAL` — lines 0–386 read end to end (TOC, §8.4 head);
  the 4,047-line page mapped by exact-match extraction of §8.6 in full
  (§8.6.1 intro L2285, §8.6.2 interface L2321, §8.6.3 configuration L2913,
  §8.6.4 algorithms L3146, §8.6.5 constants L3586, §8.6.6 security
  considerations L3938–L4047). WICG status / browser support: `SEARCH`.
  Not read line by line.
- **What it proves / defines:** A browser-native mechanism "for safely
  parsing and sanitizing HTML strings" (§8.6.1, L2295): "By using the user
  agent's own HTML parser, they ensure the sanitized output accurately
  reflects [the input's parsed meaning]". "These APIs offer functionality to
  parse a string containing HTML into a DOM tree, sanitizing the markup as it
  is parsed" (L2303). Safe methods: `Element.setHTML()`,
  `ShadowRoot.setHTML()`, `Document.parseHTML()`, plus `appendHTML()`,
  `prependHTML()`, `beforeHTML()`, `afterHTML()`, `replaceWithHTML()`,
  `streamHTML()` / `streamAppendHTML()` / `streamPrependHTML()`; each has an
  `Unsafe` counterpart (`setHTMLUnsafe()`, `parseHTMLUnsafe()`,
  `streamHTMLUnsafe()`…). `document.write()` "performs no sanitization to
  remove potentially-dangerous elements and attributes like `script` or event
  handler content attributes" (§8.4.3, L341–L343) and its use "is strongly
  discouraged" (L326–L329). §8.5.2 (HTML parsing and insertion methods) makes
  the insertion methods context-aware: "The HTML insertion methods are
  `setHTML()`, `appendHTML()`, `prependHTML()`, `beforeHTML()`, `afterHTML()`,
  and `replaceWithHTML()`" (L1124).
- **Taint / source / sink / propagation model:** No taint model — a
  parse-time sanitisation model. Source: an untrusted HTML string (or DOM
  tree). Sink: a DOM insertion point (`setHTML` target element,
  `parseHTML` document, `innerHTML`/`outerHTML`/`insertAdjacentHTML` legacy
  sinks). Propagation: string → HTML parser (in the target element's context)
  → sanitizer filter (element/attribute allow-remove lists applied during
  parsing) → DOM tree. The parser context is part of the operation: the same
  string parses differently in a `<div>` vs a `<textarea>` vs a `<table>`
  (WICG rationale, SEARCH), and the WHATWG methods "use the element they're
  called [on as the parsing context]" (L4028). The model is explicitly
  two-parser: the sanitizer's parse must agree with the sink's later parse —
  §8.6.6.4.
- **Guard / sanitiser definitions (the WHATWG model, renamed from WICG):**
  - **Interface (§8.6.2, L2321–L2411):** `new Sanitizer(configuration =
    "default")`; `get()` returns a copy of the configuration; modifier
    methods `allowElement()`, `removeElement()`,
    `replaceElementWithChildren()`, `allowProcessingInstruction()`,
    `removeProcessingInstruction()`, `allowAttribute()`, `removeAttribute()`,
    `setComments()`, `setDataAttributes()`, `setJavascriptURLs()`,
    `removeUnsafe()`. "A `Sanitizer` object has an associated configuration,
    which is a SanitizerConfig" (L2411).
  - **Configuration (§8.6.3, L2957–L2997):** `SanitizerConfig` dictionary
    members are `elements`, `removeElements`, `replaceWithChildrenElements`,
    `processingInstructions`, `removeProcessingInstructions`, `attributes`,
    `removeAttributes` (L2959–L2971). **There is no `allowElements`,
    `blockElements`, `dropElements`, `allowAttributes` or `dropAttributes`
    in the WHATWG text (zero exact matches)** — those were WICG names.
    "An empty configuration allows everything (when called with the 'unsafe'
    methods like `setHTMLUnsafe()`). A configuration '*default*' contains a
    built-in safe default configuration" (L2996–L2997). "The returned
    SanitizerConfig is a fresh copy, so removing unsafe items from it never
    affects a `Sanitizer` object or SanitizerConfig dictionary that script
    can [still hold]" (L3203).
  - **Safe vs unsafe (§8.6.1.1, L2307–L2311; §8.6.4, L3197):** the "safe"
    methods remove script-capable markup "regardless of the [configuration]"
    (L3944); "If `safe` is true, then remove unsafe from `configuration`"
    (L3197). Unsafe methods and legacy sinks "only sanitize when a [sanitizer
    is passed]" (L3951); "passes options through without a sanitizer will
    leave `innerHTML`, `streamHTMLUnsafe()`, and related sinks unsanitized"
    (L3957); "enabling `runScripts` in `createParserOptions` will cause
    scripts inserted via `streamHTMLUnsafe()`, `innerHTML`, `outerHTML`, and
    `insertAdjacentHTML()` to execute" (L3961).
  - **Constants (§8.6.5, L3586–L3613):** an element's sanitization category
    is Default / Unsafe / neither. "The element is included in the default
    `SanitizerConfig`" (Default, L3590); "The element can result in XSS.
    (Such elements are preserved by `setHTMLUnsafe()` or `parseHTMLUnsafe()`,
    and removed by `setHTML()`, `parseHTML()`, and `removeUnsafe()`.)"
    (Unsafe, L3594–L3596). "The *built-in safe baseline configuration* …
    Its `removeElements` list consists of all HTML [elements normatively
    marked Unsafe]" (L3602–L3604). "Event handler content attributes are
    automatically removed by the remove unsafe algorithm during safe
    sanitization" (L3609).
  - **Security considerations (§8.6.6, L3938–L4047):** §8.6.6.1 server-side
    reflected and stored XSS; §8.6.6.2 DOM clobbering — "DOM clobbering
    describes an attack in which malicious HTML confuses an application by
    using `id` or `name` attributes such that DOM [elements shadow globals]"
    (L3982); "The Sanitizer API does not protect against DOM clobbering
    attacks by default, but can be [configured to]" (L3988, sentence
    continues past the fragment); §8.6.6.3 XSS with script gadgets —
    "Script gadgets are a technique in which an attacker uses existing
    application code from popular [libraries …]" (L3996); §8.6.6.4 Mutation
    XSS — "Mutation XSS or mXSS describes an attack that exploits cases where
    the parsed DOM structure is [changed on re-serialization/re-parse]"
    (L4018); the sanitized tree "is not directly affected by mutation XSS"
    (L4037); "If a developer were to retrieve a sanitized node tree as a
    string, e.g. via `innerHTML`, and to then parse it again then mutation XSS
    can [occur]" (L4039).
- **Pattern taught:**
  - A sanitizer is a **parse-time, context-bound** control, not a string
    filter: the same input string, the same config, different target element
    ⇒ different DOM. A scanner that treats `setHTML(x)` like `innerHTML =
    sanitize(x)` misses the context dimension entirely.
  - Safe/unsafe is asymmetric: safe methods sanitize by default; unsafe
    methods and legacy sinks sanitize only if a sanitizer is passed, and an
    empty config via an unsafe method allows everything. `setHTMLUnsafe()`
    with no options is `innerHTML` with extra steps.
  - The spec itself bounds the control: no DOM-clobbering protection by
    default, script gadgets out of scope of the default list, mXSS only via
    the serialize-then-reparse shape. A "uses the Sanitizer API" claim is
    not a proof of safety on any of those three axes.
  - **Knowledge (proposed):** K-338, K-339 (see also overflow candidates
    O1–O2, which refine K-130/K-131 with the spec's own wording).

---

## B6. Updates to OAuth 2.0 Security Best Current Practice (BCP update draft)

- **Title:** Updates to OAuth 2.0 Security Best Current Practice
- **Authors:** Tim Würtele, Pedram Hosseyni, Kaixuan Luo, Adonis Fung
  (IETF OAuth Working Group)
- **Year:** Internet-Draft -03, 6 July 2026 (expires 7 January 2027); -01 was
  March 2026 — see C6
- **URL:** https://datatracker.ietf.org/doc/draft-ietf-oauth-security-topics-update/
  (draft text also at
  https://www.ietf.org/archive/id/draft-ietf-oauth-security-topics-update-01.html
  for -01)
- **Verification:** `SEARCH` — verified through the IETF 125 (Shenzhen,
  March 2026) slide deck, the -01 HTML text as returned by search, and a
  secondary reference confirming -03 status. The datatracker open for the
  -03 text failed with an upstream timeout and was not retried. Claims are
  limited to what those results establish.
- **What it proves / defines:** An extension to RFC 9700 (BCP 240), "to be
  read in conjunction with it", covering "new threats that have been
  discovered since the former documents have been published". Explicitly
  "Not meant to replace RFC9700"; it "Can collect multiple Security Best
  Current Practice RFCs under BCP 240" and, "As best 'current' practice,
  need not hold until all new attacks come out; keep a small focused doc to
  publish" (IETF 125 slides). §2.1 Audience Injection attacks: when
  signature-based client authentication (`private_key_jwt`, RFC 7523) is
  used, "a malicious authorization server may be able to obtain and use a
  client's authentication credential, enabling them to impersonate a client
  towards another honest authorization server" (-01 text). The attack needs
  a valid client authentication assertion, obtained at endpoints the draft
  enumerates; countermeasures: "Single audience value", "Issuer identifier",
  "Exact URI of the target endpoint", "correct audience of as", "signed with
  key registered by c" (slides). §2.2 Cross-toolkit OAuth Account Takeover
  (COAT): a centralized OAuth client (e.g. an agentic AI service) connecting
  one user to multiple toolkits / OAuth providers; the draft models the
  common deployment scenarios, gives generalized attack descriptions under
  the name COAT, and proposes "a handy countermeasure an OAuth Client can
  readily apply": "A client-assigned identifier (available and trusted) for
  each integration / connector / toolkit, that uniquely identifies each AS
  instance, rather than the issuer".
- **Taint / source / sink / propagation model:** No formal taint model — a
  threat-model extension to RFC 9700. Audience injection: source is the
  honest AS the client authenticated to (its signed assertion is the
  credential); the malicious AS is the sink that captures it and the second
  honest AS is the victim sink where it is replayed. Propagation: assertion
  minted for AS-A → presented to malicious AS-B → replayed at honest AS-C.
  COAT: source is a shared client identity / shared issuer binding across
  toolkits; sink is any toolkit whose account the attacker can bind to the
  victim's session. Both attacks are identity-binding failures, not
  transport leaks: the credential is valid, it is the binding that is wrong.
- **Guard / sanitiser definitions:**
  - Audience injection: the client assertion's `aud` must be a single value
    equal to the exact URI of the target token endpoint, and the AS must
    check that the assertion was signed with the key registered by that
    client for that endpoint; the issuer identifier must match. A
    multi-audience or issuer-only audience is the vulnerable shape.
  - COAT: the client must carry a client-assigned, trusted identifier per
    integration/toolkit that uniquely identifies each AS *instance* — issuer
    alone is not enough, because distinct AS instances can share an issuer.
- **Pattern taught:**
  - Mix-up has a second generation: K-228 covers the classic code-to-wrong-AS
    mix-up; audience injection is the same confusion one layer down
    (client assertions instead of authorization codes), and COAT is the same
    confusion in multi-toolkit broker deployments. The detector's binding
    checks must cover assertions and per-instance identifiers, not just
    `iss` on the authorization response.
  - **Knowledge (proposed):** K-327, K-328.

---

## B7. FAPI 2.0 Security Profile (OpenID Foundation, Final)

- **Title:** FAPI 2.0 Security Profile (with FAPI 2.0 Attacker Model and
  FAPI 2.0 Message Signing as companion Finals)
- **Authors:** OpenID Foundation, FAPI Working Group
- **Year:** Final, 22 February 2025 (Security Profile + Attacker Model);
  Message Signing Final, 25 September 2025
- **URL:** https://openid.net/specs/fapi-2_0-security-02.html (the
  openid.net page as returned by search is the November 2022 draft-02 text;
  Final status is established by the secondary guides below, not by that page)
- **Verification:** `SEARCH` — Final status, mandates and numeric limits
  verified through implementation guides and summaries (NHI Mgmt Group
  guides, API Evangelist standards page, oneauth FAPI notes). The
  openid.net Final text itself was not opened end to end. Claims are limited
  to what those results establish.
- **What it proves / defines:** A *profile* of OAuth 2.0, not a new protocol:
  it fixes the choices plain OAuth leaves open, "proved by formal analysis
  to meet the stated attacker model" (draft-02 text). Mandatory: PAR
  (RFC 9126) — "Authorization requests go through Pushed Authorization
  Requests. The authorization server rejects any that don't, and the front
  channel carries only `client_id` and `request_uri`"; PKCE with S256 only
  (`plain` banned) — "PKCE replaces `state` as the CSRF defense, and the
  client generates a fresh challenge for every request"; sender-constrained
  access tokens only — mTLS (RFC 8705) or DPoP (RFC 9449); strong client
  auth — `private_key_jwt` or mTLS, "Shared secrets and public clients are
  out" (confidential clients only; "We are not currently aware of any
  mechanisms that would allow public clients to be secured to the same
  degree"); `response_type=code` only — "ID tokens move to the back channel.
  The authorization server must return `iss` in the authorization response
  (RFC 9207) to stop mix-up attacks"; AS requirements from the draft-02
  text: "shall distribute discovery metadata via the metadata document",
  "shall support confidential clients", "shall only issue sender-constrained
  access tokens". Attacker model: web attacker (A1), malicious AS in the
  ecosystem (A1a), readers of authorization requests (A3a), readers of
  resource requests incl. TLS-intercepting proxy logs (A5); goals are
  authorization, authentication and session integrity. JAR (RFC 9101) and
  JARM signed responses moved to the separate FAPI 2.0 Message Signing
  profile (Final, September 2025).
- **Taint / source / sink / propagation model:** No taint model — a
  deployment profile with a formal attacker model. The propagation it
  removes is the point: PAR takes authorization parameters off the browser
  (front channel carries only `client_id` + short-lived `request_uri`),
  `code`-only responses take ID tokens off the front channel, and
  sender-constrained tokens make a stolen token unusable without the key.
  Residual propagation the profile still worries about: authorization-request
  readers (A3a) and resource-request readers (A5).
- **Guard / sanitiser definitions (the numeric envelope — all checkable):**
  authorization codes single-use with a maximum lifetime of 60 seconds; PAR
  `request_uri` values expire in under 600 seconds (`expires_in` below 600);
  credentials carry at least 128 bits of entropy; TLS 1.2 or later; JWTs
  signed with PS256, ES256 or EdDSA (Ed25519), never `none`; RSA keys at
  least 2048 bits; "client assertions accept only the issuer identifier as a
  string in `aud`" (cf. B6 audience injection); resource servers "refuse
  tokens in query strings and verify the sender constraint on every call".
- **Pattern taught:**
  - FAPI 2.0 is a "strict mode" checklist of checkable properties (already
    K-125 at headline level). The new granular content is the numbers:
    60 s codes, <600 s `request_uri`, ≥128-bit entropy, `code`-only,
    `iss` mandatory. A flow that passes plain OAuth 2.0 checks but misses
    any one number fails the profile.
  - PAR changes where `redirect_uri` lives: it travels in the pushed
    request over the authenticated back channel instead of being
    pre-registered — a flow whose `redirect_uri` appears in the browser URL
    is not a PAR flow, whatever it calls itself.
  - **Knowledge (proposed):** K-329.

---

## B8. GNAP — RFC 9635 (Grant Negotiation and Authorization Protocol)

- **Title:** Grant Negotiation and Authorization Protocol (GNAP)
- **Authors:** Justin Richer, Fabien Imbault
- **Year:** October 2024 (RFC 9635, Proposed Standard); RFC 9767 (GNAP
  Resource Server Connections), April 2025; GNAP Working Group concluded
  after completing the two RFCs
- **URL:** https://www.rfc-editor.org/info/rfc9635 (text mirrored at
  https://ftp.kaist.ac.kr/rfc/rfc9635.html)
- **Verification:** `SEARCH` — verified through the RFC 9635 HTML as
  returned by search plus secondary analyses (IAMDevBox, AI Stack Current,
  IC Consult tech radar). The RFC text was not opened end to end. Claims are
  limited to what those results establish.
- **What it proves / defines:** A new delegation protocol, NOT
  backwards-compatible with OAuth 2.0: "The Grant Negotiation and
  Authorization Protocol (GNAP) defines a mechanism for delegating
  authorization to a piece of software and conveying the results and artifacts
  of that delegation to the software." Five roles: client (instance),
  authorization server, resource server, resource owner, end user. One JSON
  grant request to one endpoint (the grant endpoint, which is also the AS's
  identifier) replaces per-grant endpoints; structured `access` objects
  replace `scope` strings; the client instance presents a key (`client.key`,
  proofs `httpsig` / `mtls` / `jwsd` / `jws`) instead of `client_id` + secret;
  interaction modes `redirect` / `app` / `user_code` / `user_code_uri`, finish
  methods `redirect` (browser callback with `interact_ref`) and `push` (AS
  POSTs to the client); continuation via a `continue` URI + access token,
  subsequent calls signed with the `GNAP` authorization scheme. "Key-bound
  tokens are the default — proof-of-possession is built in, not an add-on."
  Appendix A names six differences from OAuth 2.0. No mainstream IdP was
  shipping it at last check (2026); "Production advice remains 'harden OAuth
  with PKCE + DPoP'".
- **Taint / source / sink / propagation model:** No taint model — a
  different protocol family with a different trust shape. The credential is
  not a bearer secret: every request and every token is bound to a key the
  client instance holds, so interception of a token or a grant response does
  not yield a usable credential without the key. The remaining browser
  delivery point is `interact.finish: redirect` — the AS sends the user back
  to the client's finish URI with an `interact_ref`, and the client closes
  the transaction with a signed continuation request. That callback is still
  a browser delivery point and still needs origin/binding checks, but there
  is no `redirect_uri` to exact-match and no bearer token to steal.
- **Guard / sanitiser definitions:** Key proof is the guard: the client
  instance proves possession of its key on the grant request and on every
  continuation request (`httpsig`, `mtls`, `jwsd`, `jws`); access tokens are
  bound to that key by default. Interaction is negotiated, not assumed: the
  AS returns the interaction mode and finish method, and the client must
  honour the returned `interact_ref` binding.
- **Pattern taught:**
  - Classify the protocol family first: OAuth 2.0 assumptions (redirect-URI
    exact matching, bearer leakage, PKCE) do not transfer to GNAP (already
    K-124 at headline level). A GNAP `interact.finish: redirect` callback is
    still a browser delivery point — the platform's flow classifier must
    recognise it as such rather than skipping the flow as "not OAuth".
  - **Knowledge (proposed):** none new beyond K-124 (see Duplicates).

---

## Duplicates — patterns already covered in K-001–K-242

These were taught by the Part B sources but are already in the platform's
knowledge; they are NOT re-proposed below.

- **Two-sided postMessage verification → K-121.** RFC 10017 §6.3.3.3 and
  OAuth 2.1 §9.3.3 state the same rule in the same words ("initiator origin
  and receiver origin … MUST be verified"). The OAuth 2.1 occurrence
  strengthens K-121; it does not add a new item. (Quotation correction C1
  applies to K-121's stored wording.)
- **Architecture ranking BFF > mediating backend > browser-based client;
  tokens in browser storage + `*` sender as worst combination → K-122.**
- **OAuth 2.1 headline (PKCE mandatory for all clients; Implicit and ROPC
  removed; no bearer tokens in query strings; exact redirect-URI matching;
  refresh tokens one-time-use or sender-constrained) → K-123.**
- **GNAP headline (key-bound by default, structured access objects, one JSON
  grant request, OAuth 2.0 assumptions do not transfer) → K-124.**
- **FAPI 2.0 headline (PAR + PKCE S256 + DPoP/mTLS + private_key_jwt/mTLS;
  JARM in the separate Message Signing profile) → K-125. PAR headline
  (parameters off the browser) → K-126.**
- **FedCM headline (browser-mediated dialog replaces cookies + iframes +
  postMessage; audit shifts to server-side JWT validation and to the popup
  fallback) → K-127.**
- **mXSS general (serialize-parse roundtrip is not identity) → K-130.**
  Overflow candidate O2 refines it with the WHATWG wording.
- **DOM clobbering general (id/name become globals) → K-131.** Overflow
  candidate O1 refines it with the WHATWG "not protected by default" wording.
- **Referer / token-bearing-URL leakage → K-144** (and K-123 for the
  bearer-in-query rule). **Mix-up general → K-228** (refined by K-326–K-328).
  **PKCE downgrade (supported but not required) → K-148 / K-203** (refined by
  K-325). **Wildcard postMessage sender → K-004 / K-100** (note: the `*`
  prohibition is RFC 9700 §4.17, not RFC 10017 — see C1). **Trusted Types
  (sink-time) → K-129** — adjacent to, not the same as, the Sanitizer API
  (parse-time); no duplicate claimed.

---

## Proposed new patterns (for the coordinator to merge — NOT written to knowledge.json)

| ID | Pattern (one line) | Source |
|----|--------------------|--------|
| K-320 | RFC 10017 §5 threat model names listener override as an attacker primitive: malicious JS can override event listeners, modify built-ins (prototype pollution), and stop framed pages loading. A detector must not trust listener registration or built-in behaviour at scan time after XSS. | B1 |
| K-321 | RFC 10017 §5.2.1: refresh-token rotation is ineffective against persistent token theft — the attacker keeps refreshing for as long as the browser is online. Rotation helps only single-execution theft; it is not containment. | B1 |
| K-322 | RFC 10017 §7.4: the Service Worker OAuth pattern fails its own second security requirement — same-origin JS can unregister the SW and start a fresh flow with no SW attached. Pattern not recommended; SW isolation is not a boundary against JS that can unregister it. | B1 |
| K-323 | RFC 10017 §8: JavaScript-based persistent token storage is NOT RECOMMENDED; a Service Worker MUST NOT store tokens in persistent storage shared with the main window (Cache/IndexedDB), because that storage is accessible to the main context and defeats the isolation. Storage location is a finding, not just token presence. | B1 |
| K-348 | RFC 10017 §6.3.3.2 / OAuth 2.1 draft-17 §7.3.2: exact match of registered absolute HTTPS redirect URIs MAY be accepted as proof of client identity for silently auto-processing a request after a previous client_id approval. A loose match breaks both code delivery AND silent re-approval. (v16 correction: was labelled K-324 in this harvest table and cited §6.3.3.2.1 / §7 — the store's K-324 is the DEXTERJS item from part A; the sentence lives in §6.3.3.2 Client Impersonation and the draft-17 parallel in §7.3.2.) | B1/B2 |
| K-325 | OAuth 2.1 -17 §4.1: PKCE is mandatory with normative hooks on both sides — `code_challenge` and `code_challenge_method` REQUIRED, AS MUST support them, clients MUST use them, AS MUST associate the challenge with the code, AS MUST reject requests without a challenge, token endpoint MUST reject when none was associated; `plain` removed. Absent `code_challenge` in a 2.1 flow is a spec violation, not a softening. Transaction binding folded in: challenge/nonce MUST be transaction-specific with fresh values per transaction (§7.5.1). | B2 |
| K-326 | OAuth 2.1 -17 §7.15: AS mix-up has two sanctioned defences — issuer identification (`iss` response parameter, RFC 9207) OR distinct redirect URIs per AS. A client using neither is mix-up-exposed even with exact redirect-URI matching. | B2 |
| K-327 | BCP update §2.1 Audience Injection: a malicious AS can obtain a client's `private_key_jwt` assertion (signed for an honest AS) and replay it at another AS to impersonate the client. Countermeasures: single audience value, issuer identifier, exact URI of the target endpoint as `aud`, key registered by the client. Client assertions must be audience-bound to one exact endpoint. | B6 |
| K-328 | BCP update §2.2 COAT: a centralized OAuth client (agentic service / multi-toolkit broker) connecting one user to many ASs is a distinct attack surface. Countermeasure: a client-assigned, trusted identifier per integration/toolkit uniquely identifying each AS *instance* — issuer alone is not enough, because distinct AS instances can share an issuer. | B6 |
| K-329 | FAPI 2.0 numeric envelope: authorization codes single-use, ≤60 s; PAR `request_uri` expires in <600 s; credentials ≥128 bits entropy; `response_type=code` only; `iss` in the authorization response; confidential clients only. Each number is a checkable property — missing any one fails the profile. PAR placement folded in: `redirect_uri` travels in the pushed back-channel request, so a `redirect_uri` in the browser URL means it is not a PAR flow. | B7 |
| K-330 | FedCM: the IdP MUST check the `Origin` header (the UA cannot, because clientIds are IdP-specific), every credentialed IdP endpoint is fetched with `Sec-Fetch-Dest: webidentity`, and credentialed CORS is required. The Origin check is an IdP duty, not a browser guarantee — audit the IdP, not the RP's JS. | B4 |
| K-331 | FedCM: the connected-accounts set is a quadruple (embedder, rp, idp, account); clearing browsing data for an origin MUST remove its quadruples; auto-reauthentication requires `approved_clients` to contain the clientId AND a connected tuple (or third-party cookies available). A flow auto-reauthenticating on a weaker condition violates the spec's eligibility rule. | B4 |
| K-332 | FedCM: the token is opaque to the UA and IdP-defined (string JWT or structured object); the RP MUST check the type of the token before processing it; `isAutoSelected` flags silent auto-selection. A FedCM token handled without a type check, or without distinguishing auto-selected from user-selected, is a validation gap. | B4 |
| K-333 | FedCM: `postMessage` occurs exactly once in the editor's draft (§7, bounce tracking via link decoration or postMessage) — FedCM defines no postMessage channel. A pure FedCM flow must yield an EMPTY postMessage inventory; a non-empty result means a fallback or hybrid is present and must be audited as one. | B4 |
| K-334 | WebAuthn L3 §7: the RP verification procedure is a 26-step checklist (type, challenge equality, expected origin, crossOrigin/topOrigin iframe expectation, topOrigin match, rpIdHash = SHA-256(RP ID), UP/UV flags, BE/BS consistency, alg match, per-format attestation verification, credentialId ≤1023 bytes and not already registered, signature over authData‖hash). Any skipped step is a named finding. | B3 |
| K-335 | WebAuthn L3 topOrigin: when present, the RP MUST validate that its value is expected; three sanctioned policies — require topOrigin == origin (no embedding), require it to equal an element of an allow-list, or allow any value / dynamic procedure. `origin` binds the calling frame; `topOrigin` binds the embedder — checking one without the other leaves the cross-origin-iframe ceremony unauthenticated as to the embedder. | B3 |
| K-336 | WebAuthn L3 Related Origin Requests: the RP ID's `https://<rpId>/.well-known/webauthn` JSON (fetched without credentials and without referrer) lists related origins; clients SHOULD advertise the `relatedOrigins` capability; one passkey then spans related origins with no cross-origin messaging. A related-origins list is a trust expansion — audit its contents like an allow-list. | B3 |
| K-337 | WebAuthn L3 cross-origin iframes: the WebAuthn API is disabled by default in cross-origin iframes; enabling requires `allow="publickey-credentials-create"` / `allow="publickey-credentials-get"` on the iframe. The `allow` attribute is a security gate in markup, not code — an audit that only reads JS misses it, and its presence on an attacker-embeddable iframe is the finding. | B3 |
| K-338 | WHATWG Sanitizer API: the configuration model is renamed from WICG — `elements` / `removeElements` / `replaceWithChildrenElements` / `attributes` / `removeAttributes`, plus modifier methods (`allowElement`, `removeElement`, `replaceElementWithChildren`, `setJavascriptURLs`, `removeUnsafe`). `allowElements` / `blockElements` / `dropElements` / `allowAttributes` / `dropAttributes` do not exist in the WHATWG text. A scanner matching only WICG names misses the live API. | B5 |
| K-339 | WHATWG Sanitizer API safe/unsafe asymmetry: safe methods (`setHTML`, `parseHTML`, …) remove script-capable markup regardless of configuration; unsafe methods (`setHTMLUnsafe`, `parseHTMLUnsafe`, …) and legacy sinks (`innerHTML`, `outerHTML`, `insertAdjacentHTML`) sanitize ONLY when a sanitizer is passed; an empty configuration allows everything via unsafe methods; enabling `runScripts` in `createParserOptions` makes scripts execute via unsafe sinks. `setHTMLUnsafe()` with no options is `innerHTML` with extra steps. | B5 |

**Overflow candidates (distinct, but the K-320–K-339 range is full — for the
coordinator to number as K-340+ if accepted):**

- **O1 — Sanitizer does not stop DOM clobbering by default (WHATWG §8.6.6.2).**
  "The Sanitizer API does not protect against DOM clobbering attacks by
  default, but can be [configured to]." Refines K-131 with the spec's own
  bound: a "uses the Sanitizer API" claim is not a clobbering defence.
- **O2 — mXSS is a serialize-then-reparse shape (WHATWG §8.6.6.4).** The
  sanitized DOM tree "is not directly affected by mutation XSS"; the hole
  opens only when the tree is serialized (`innerHTML`) and parsed again.
  Sanitize→DOM is safe; sanitize→string→reparse is the vulnerable shape.
  Refines K-130.
- **O3 — FedCM login status is internal UA state, not a web API.** The
  editor's draft has no `navigator.login` surface; "get/set the login status"
  are internal algorithms. Do not cite a web-exposed Login Status API from
  this draft, and do not audit for a `navigator.login` call site that the
  spec does not define. (Records correction C3 as a pattern.)
- **O4 — `oauth_versions_supported` is not in OAuth 2.1 -17.** The
  version-discovery mechanism cited in broad-harvest-1.md §2 has zero
  matches in the -17 text. Do not assert it as a 2.1 property until it is
  found in a draft that contains it. (Records correction C2 as a pattern.)

---

## Remains unread / unverified

- **OAuth 2.1 draft-15 as a distinct revision** — not opened; the datatracker
  serves -17. Any claim tied specifically to -15 (rather than to -17) is
  unverified.
- **OAuth Security BCP update -03 full text** — SEARCH only; the datatracker
  open failed with an upstream timeout and was not retried. §2.1/§2.2 content
  above rests on the IETF 125 slides and the -01 HTML as returned by search.
- **FAPI 2.0 Security Profile Final text (openid.net)** — SEARCH only; the
  openid.net page as returned by search is the November 2022 draft-02 text.
  Final status and numeric limits rest on secondary guides.
- **GNAP RFC 9635 full text** — SEARCH only (RFC HTML via search + secondary
  analyses). Line-level claims beyond the abstract/introduction are not made.
- **WICG Sanitizer API draft full text** — not opened; superseded by WHATWG
  HTML §8.6 per its own status notice (SEARCH). Its old config names are
  quoted from secondary sources, and their absence from the WHATWG text was
  verified by exact-match search (zero matches).
- **WebAuthn Level 4** — First Public Working Draft announced 2026 (per
  search); not in scope for this round, not opened.
- **Middle sections of the five PARTIAL sources** — mapped by TOC and
  exact-match extraction only; a line-by-line read would still be needed for
  a FULL claim (notably RFC 10017 §§5.1–6.2, 6.3.3.2–6.3.4, 7.1–7.3, 8.1–8.6,
  9.1–9.4; OAuth 2.1 §§2–6; FedCM §3 endpoint algorithms; WebAuthn §§5–6,
  8–10; WHATWG §8.5 insertion-method algorithms).
- **RFC 10017 errata** — not checked; the info page
  (https://www.rfc-editor.org/info/rfc10017) was not opened.

---

## Harvest summary

- **Entries written:** 8 (B1–B8).
- **Read end to end (FULL):** 0 — paging was blocked by an upstream 429
  after the first page of RFC 10017 and the failed request could not be
  repeated; see Method note.
- **PARTIAL (front matter + TOC read end to end, whole text mapped by
  exact-match extraction with line numbers):** 5 — RFC 10017 (5,029 lines;
  0–498 read), OAuth 2.1 -17 (8,478 lines; 0–391 read), FedCM editor's draft
  (4,205 lines; 0–392 read), WebAuthn Level 3 TR (12,418 lines; 0–314 read),
  WHATWG HTML dynamic-markup-insertion incl. §8.6 (4,047 lines; 0–386 read).
- **SEARCH:** 3 — BCP update draft, FAPI 2.0, GNAP.
- **Patterns proposed:** 20 (K-320–K-339) + 4 overflow candidates (O1–O4)
  + duplicates noted against K-121–K-127, K-130, K-131, K-144, K-148, K-203,
  K-228, K-004/K-100.
- **Corrections to prior harvest:** C1 (RFC 10017 postMessage quotation),
  C2 (OAuth 2.1 -17 vs -15; `oauth_versions_supported` absent from -17),
  C3 (no web-exposed FedCM Login Status API in the editor's draft), C4
  (Sanitizer moved to WHATWG with renamed config), C5 (WebAuthn L3 is a
  Recommendation), C6 (BCP update is -03).
- **Files:** this file only
  (`~/workspace/oauth-postmessage-platform/docs/research/whitepapers-round2-part-B.md`).
  `knowledge/knowledge.json` untouched; no other files touched.
- **Nothing invented:** every quotation above is a short fragment from text
  returned by `browser.open` / `browser.find` / `browser.search` in this
  session; where a sentence continued past the extracted fragment, that is
  stated rather than completed from memory.
