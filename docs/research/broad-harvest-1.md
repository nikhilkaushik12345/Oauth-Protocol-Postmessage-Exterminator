# BROAD HARVEST 1 — OAuth / SSO standards expansion (beyond whitepapers-2.md)

Continuation of HARVEST 2 of 3 under the user's 2026-12-08 correction: harvest ALL
information on the internet on every related topic, not just whitepapers. This file
covers the OAuth/SSO standards landscape as of December 2026. Verification level
`SEARCH` throughout (search results / summaries; full texts not opened end to end
unless stated). Nothing here is invented; every spec named was located by search.

---

## 1. RFC 10017 — OAuth 2.0 for Browser-Based Applications (BCP 212) ★ NEW
- **Title:** OAuth 2.0 for Browser-Based Applications
- **Authors:** Aaron Parecki (Okta), Philippe De Ryck (Pragmatic Web Security), David Waite (Ping Identity), et al.
- **Year:** August 2026 — published as RFC 10017, IETF Best Current Practice, part of BCP 212
- **URL:** https://www.rfc-editor.org/info/rfc10017 (also https://ftp.jaist.ac.jp/pub/RFC/rfc10017.txt ; draft lineage draft-ietf-oauth-browser-based-apps-16, Feb 2024, through -23)
- **Verification:** `SEARCH` — draft and RFC texts verified through search results; RFC text not opened end to end here.
- **What it proves / defines:** The browser companion to RFC 9700. Three architecture
  patterns in decreasing security order: **(1) Backend for Frontend (BFF)** — tokens
  never reach the browser; **(2) token-mediating backend**; **(3) browser-based OAuth
  client** — weakest, not recommended for business/sensitive/personal-data apps.
  Core threat: malicious JavaScript in the browser (XSS, prototype pollution,
  listener removal/override) can steal anything the browser holds. Best practice:
  Authorization Code flow with PKCE. Recommends `__Host-` cookie prefixes.
  **postMessage rule (directly on this platform's scope):** "When `postMessage` is
  used between different origins, **both the initiating origin and receiving origin
  MUST be verified** with the browser's origin controls. Do not use `*` as an
  unrestricted destination for protocol messages containing authorization results,
  and do not accept messages without validating the sender origin expected for the
  transaction." Redirect URIs MUST be registered and exact-matched (RFC 9700 rules).
- **Taint / source / sink / propagation model:** Threat model, not taint: attacker
  JavaScript runs in the same origin (XSS) or a related window; tokens in browser
  storage / JS memory are readable by it. postMessage is one of the exfiltration
  channels; the BFF pattern removes the channel by removing the token from the browser.
- **Guard / sanitiser definitions:** Architecture is the guard (BFF > mediating
  backend > browser client). Where postMessage is used: two-sided origin verification.
- **Pattern taught:** The platform's two-sided origin model is now BCP text, not just
  RFC 9700: a finding must say WHICH side is unverified (initiating vs receiving).
  A browser-based client holding tokens in `localStorage` + a `*` postMessage sender
  is the worst combination the BCP describes — flag the combination, not just the parts.
- **Knowledge:** K-121, K-122.

## 2. OAuth 2.1 — draft-ietf-oauth-v2-1-15
- **Title:** The OAuth 2.1 Authorization Framework
- **Authors:** Dick Hardt, Aaron Parecki, Torsten Lodderstedt
- **Year:** Draft, latest revision -15 published 2 March 2026 (expires 3 Sep 2026); still an Internet-Draft, not yet an RFC
- **URL:** https://datatracker.ietf.org/doc/draft-ietf-oauth-v2-1/
- **Verification:** `SEARCH` — verified through search results and a May-2026 citation-backed reference.
- **What it proves / defines:** Consolidates RFC 6749 + RFC 6750 + RFC 7636 (PKCE) +
  RFC 8252 + the RFC 9700 BCP into one document. Changes vs OAuth 2.0: PKCE mandatory
  for **all** clients (not just public); Implicit and Resource Owner Password
  Credentials grants removed; no bearer tokens in the query string (URL); refresh
  tokens must be one-time-use or sender-constrained; exact redirect-URI matching
  required. Version discovery: AS metadata gains `oauth_versions_supported`
  (e.g. `["2.0","2.1"]`); clients signal `oauth_version: "2.1"` (oauth-wg issue #120).
- **Pattern taught:** Any flow the platform sees using implicit (`response_type=token` /
  `id_token`) or ROPC is a legacy flow under both RFC 9700 and OAuth 2.1 — classify
  the flow itself, not just its postMessage handling. `code_challenge` absence in a
  2.1 context is a missing-control finding.
- **Knowledge:** K-123.

## 3. GNAP — RFC 9635, "OAuth 3" (Grant Negotiation and Authorization Protocol)
- **Title:** Grant Negotiation and Authorization Protocol (GNAP)
- **Authors:** Justin Richer, Fabien Imbault
- **Year:** October 2024 (RFC 9635, Proposed Standard)
- **URL:** https://datatracker.ietf.org/doc/html/draft-ietf-gnap-core-protocol (draft); RFC 9635
- **Verification:** `SEARCH` — verified through search results / comparison articles.
- **What it proves / defines:** A new delegation protocol, NOT backwards-compatible
  with OAuth 2.0. One JSON grant request to one endpoint replaces per-grant endpoints;
  structured `access` objects replace `scope` strings; client presents a key
  (`client.key`, proofs `httpsig`/`mtls`/`jwsd`/`jws`) instead of `client_id`+secret;
  interaction modes `redirect` / `app` / `user_code` / `user_code_uri`, finish methods
  `redirect` (browser callback) and `push` (AS POSTs to client). Key-bound tokens are
  the default — proof-of-possession is built in, not an add-on. No mainstream IdP
  was shipping it at last check (2026); production advice remains "harden OAuth with
  PKCE + DPoP", but GNAP's ideas keep leaking into OAuth specs.
- **Pattern taught:** In GNAP-style flows there is no `redirect_uri` to exact-match and
  no bearer token to steal — the detector's OAuth-2.0 assumptions (redirect matching,
  bearer leakage) do not transfer. A GNAP `interact.finish: redirect` callback is
  still a browser delivery point and still needs origin/binding checks. Future-proof
  the platform's flow classifier: OAuth 2.0 vs GNAP are different protocol families.
- **Knowledge:** K-124.

## 4. FAPI 2.0 — Financial-grade API Security Profile (Final, 22 Feb 2025)
- **Title:** FAPI 2.0 Security Profile; FAPI 2.0 Message Signing (Final, 25 Sep 2025); FAPI 2.0 Attacker Model
- **Authors:** OpenID Foundation (FAPI Working Group)
- **Year:** 2025 (Final specifications)
- **URL:** OpenID Foundation FAPI 2.0 specifications (openid.net)
- **Verification:** `SEARCH` — verified through implementation guides and summaries.
- **What it proves / defines:** A *profile* of OAuth 2.0, not a new protocol: it fixes
  the choices plain OAuth leaves open. Mandatory: **PAR** (RFC 9126), **PKCE S256 only**
  (`plain` banned), sender-constrained tokens (**DPoP** RFC 9449 **or mTLS** RFC 8705),
  strong client auth (`private_key_jwt` or mTLS; client secrets not permitted),
  short-lived tokens, `nonce`, `iss` response parameter, no tokens in query strings,
  ES256/PS256/EdDSA algs only. Message Signing profile adds signed requests (JAR,
  RFC 9101) and signed responses (JARM) for non-repudiation. Attacker model: web
  attacker (A1), malicious AS in the ecosystem (A1a), readers of authorization
  requests (A3a); goals are authorization, authentication and session integrity.
- **Pattern taught:** FAPI 2.0 is the "strict mode" checklist for the platform: PAR
  presence, PKCE S256, DPoP/mTLS binding, `private_key_jwt` — each is a checkable
  property of a flow. A flow that delivers its code via postMessage to `*` fails
  FAPI 2.0 even if it passes plain OAuth 2.0 checks. **Knowledge:** K-125, K-126.

## 5. The extension RFCs that compose the modern baseline (PAR / JAR / JARM / RAR / DPoP / mTLS)
- **PAR — RFC 9126 (Pushed Authorization Requests):** client POSTs authorization
  parameters directly to the AS over an authenticated back channel; browser only
  carries a short-lived single-use `request_uri` (FAPI 2.0: <600s lifetime, typically
  60–90s). Effect: authorization parameters never appear in the browser URL, so
  Referer/history/postMessage-gadget leakage of parameters is structurally removed.
  Pattern: presence of a `/par` call + `request_uri` = parameters-off-browser.
- **JAR — RFC 9101 (JWT-Secured Authorization Request):** the authorization request
  itself is a signed JWT — integrity + non-repudiation of request parameters.
- **JARM (JWT Secured Authorization Response Mode):** the authorization *response*
  (code/state) is a signed JWT — tampering with a postMessage-delivered response is
  detectable even if the transport is attacked.
- **RAR — RFC 9396 (Rich Authorization Requests):** structured authorization details
  objects instead of flat `scope` strings — fine-grained consent.
- **DPoP — RFC 9449:** client generates an asymmetric key pair; every token request
  and API call carries a signed proof JWT (`htm`, `htu`, `iat`, `jti`, `ath` = access
  token hash); the token is bound to the public key (`cnf.jkt`). A stolen DPoP-bound
  token is useless without the key.
- **mTLS — RFC 8705:** token bound to client-certificate thumbprint (`cnf.x5t#S256`).
- **Pattern taught (shared):** sender-constrained tokens (DPoP/mTLS) and signed
  responses (JARM) are *mitigations* for a leaked/injected authorization response,
  not replacements for origin checks — RFC 9700 §4.17.1.3 says so explicitly, and the
  platform must record them as defence-in-depth, never as "therefore safe".
- **Knowledge:** K-125, K-126.

## 6. FedCM + WebAuthn/passkeys — the postMessage-replacing transport
- **Title:** Federated Credential Management API (FedCM, W3C FedID WG); WebAuthn / passkeys
- **Authors:** W3C Federated Identity Working Group; Google Identity Services team
- **Year:** FedCM shipped Chrome 108 (Nov 2022); First Public Working Draft 2024-08-20;
  Google completed migration to FedCM Oct 2024, mandatory for One Tap / Sign-In button Aug 2025
- **URL:** https://w3c-fedid.github.io/FedCM/ (editor's draft); https://developers.google.com/identity/fedcm
- **Verification:** `SEARCH` — verified through search results / implementation docs.
- **What it proves / defines:** FedCM replaces the *transport* of the federated
  handshake, not the OAuth/OIDC token exchange: instead of cookies + iframes +
  `window.postMessage`, the RP calls `navigator.credentials.get({identity: {providers:
  [{configURL, clientId}]}})`, the browser shows a native account chooser, talks to
  the IdP itself, and returns a JWT ID token to JavaScript, which POSTs it to the
  backend. No popup window, no postMessage channel, no third-party cookies. Chrome
  and Edge ship it; Safari and Firefox do not (fallback to popup). Passkeys (WebAuthn,
  Related Origin Requests) solve the multi-domain same-account problem without
  cross-origin messaging at all (Seznam case: 84.5% sign-in completion after
  consolidation; first-party redirects + FedCM + WebAuthn).
- **Pattern taught:** The platform must recognise FedCM call sites
  (`navigator.credentials.get` with an `identity` provider) as a *different* SSO
  transport: there is no `message` listener to audit, but the returned ID token is
  still a credential — the audit shifts to "is the JWT signature/claims validated
  server-side before a session is created" and "is there a popup fallback, and is
  THAT fallback's postMessage channel guarded". A FedCM flow with an unguarded popup
  fallback is only as safe as the fallback. **Knowledge:** K-127.

## 7. OAuth Security BCP update (draft-ietf-oauth-security-topics-update-01, Mar 2026)
- **Title:** Updates to OAuth 2.0 Security Best Current Practice
- **Authors:** IETF OAuth Working Group
- **Year:** March 2026 (Internet-Draft -01, in flight)
- **URL:** https://datatracker.ietf.org/doc/draft-ietf-oauth-security-topics-update/
- **Verification:** `SEARCH` — mentioned in a May-2026 citation-backed reference; draft not opened.
- **What it is:** The follow-up to RFC 9700 already in flight — the BCP is a living
  document. The platform's standards checklist must be re-harvested against it when
  it advances; do not treat RFC 9700 as the final word.
- **Knowledge:** (no new K-item; recorded as a watch item here)
