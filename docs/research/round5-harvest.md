# Round-5 Harvest — OAuth postMessage platform research

- **Harvester session:** v18 round 5, subagent harvest (parent orchestrator 01a2596d)
- **Date:** 2026-12-09
- **Scope:** the round-5 queue carried over from round 4 (§Z "Remains unread for round 5"):
  Fett et al. 2016 tails (§6, §7, refs, appendices B–G); Fett et al. 2017 tails
  (§IV–VII, appendices); Luo et al. 2026 §§2–3.3 + references head; RFC 10027
  tails (§5 protocol-list tail, references tail); HackerOne #1897443 (NOT
  retried), #129873, #231053, #2371019, #499030, CleverTap #424; further
  HackerOne/Hacktivity postMessage/OAuth pagination. Plus sources that entered
  the queue during the session via cross-references and 2025–2026 literature:
  draft-ietf-oauth-security-topics-update-01 (Mar 2026, the COSF/COAT/audience-
  injection BCP update); Fett's blog on cross-device session fixation and the
  DC API (Mar 2025); and new 2026 writeups — Ahmed Ali Abdallah (GitHub token
  oracle, Oct 2026), deniz.in / dev.to (OAuth SDK forged logins, Aug 2026),
  XENOPS Chess.com (Sep 2026), foorw1nner (Sep 2026), Sammouda $62,500 Facebook
  self-XSS (Jan 2026), Proctorio extension (Hackrate, CVE-2026-2345),
  DocsGPT CVE-2026-91201, CleverTap Web SDK (Snyk).
- **Method:** `browser.search` / `browser.open` on public pages only, no sign-in.
  Defensive research only; no live testing, no real credentials.
- **Knowledge store:** `knowledge/knowledge.json` held 538 items (highest K-684)
  at harvest start. New patterns use **K-700+** (parallel-worker collision
  avoidance). **33 patterns added as K-700–K-732**; duplicates skipped and
  noted per section.
- **Note on the store's existing -03 patterns:** the store already contains
  K-351/K-352, K-556–K-567, K-624–K-627 citing
  `security-topics-update-03` — i.e. a later (-03) revision of the BCP update
  draft was already harvested in an earlier round. The -01 draft read this
  session therefore mostly *confirms* those items; only genuinely new details
  from -01 are added (none — see §5 duplicates list). Round 6 should check
  for a -04/-05 revision.

## Verification levels

- **FULL** — opened and read end to end (line ranges given).
- **FULL\*** — opened and read end to end except a named small tail.
- **FULL (as extracted)** — the full text the host exposes was read; the host
  is a secondary summary/analysis page, not the primary report.
- **PARTIAL** — opened, part read (unread ranges named).
- **SEARCH** — abstracts / search snippets only; the source page itself was not read.
- **UNVERIFIED** — listed, not claimed as read (fetch failed or explicitly not retried).

---

## §1. Fett, Küsters & Schmitz 2016 — PARTIAL (conference paper FULL; tech-report appendices partial)

- **Title:** "A Comprehensive Formal Security Analysis of OAuth 2.0"
- **Authors:** Daniel Fett, Ralf Küsters, Guido Schmitz (University of Trier)
- **Year / venue:** CCS 2016 (conference paper); arXiv:1601.01229 (technical report)
- **URLs:** `https://publ.sec.uni-stuttgart.de/fettkuestersschmitz-ccs-2016.pdf`
  (conference paper, 1,699 lines); `https://arxiv.org/html/1601.01229v1`
  (tech report, 8,212 lines). The arxiv PDF extraction truncates at 1,335
  lines, which is why round 4 stopped at §6 — the Stuttgart PDF and the arXiv
  HTML version both carry the full text.
- **Read status:** PARTIAL — conference paper FULL (Stuttgart 0–1699; round 4
  read the arxiv PDF 0–1335, this session Stuttgart 0–289, 1335–1699).
  Tech report: Appendix A FULL (HTML 2849–3247), Appendix E intro FULL
  (5356–5728), Appendix F FULL (6955–7008), Appendix G intro + Lemmas 1–3
  FULL (7008–7341). **Unread:** Appendix B (3247–3753, generic web model),
  Appendix C (3753–4166, message/data formats), Appendix D (4166–5356,
  browser model), Appendix E tail (5728–6955, RP/IdP algorithms + scripts),
  Appendix G tail (7341–8212, proof). These are formal machinery; the
  pattern-yielding prose is covered.

### What it proves (tails)

- **§5.2–§5.3 (session integrity, main theorem).** Session integrity is
  defined in two halves: (a) a completed flow means the user started one;
  (b) with an honest IdP, the flow completed for the *same identity* the user
  started it for. The properties are proven **only against web attackers**,
  not the network attacker — because a network attacker can always force a
  login under his own account by setting cookies from non-secure to secure
  origins (Zheng et al., "Cookies Lack Integrity", USENIX Security 2015),
  defeating `state` and every other CSRF defence. The paper notes more robust
  session integrity is conceivable using JavaScript + HTML5 features such as
  web messaging and web storage, but proprietary approaches do not conform to
  the OAuth standard. Theorem 1: OWS_n secure w.r.t. authorization and
  authentication; OWS_w secure w.r.t. session integrity for both.
- **§6 related work.** The closest prior work, Bansal et al. (WebSpi /
  ProVerif), is less expressive: its model is *monotonic* (cookies can only
  be added, never deleted or modified), has a fixed bounded number of cookies
  per request, no precise handling of windows/documents/iframes, **no web
  messaging**, and omits headers such as `Origin`. Its OAuth models cover
  only two modes, one IdP per RP, all IdPs honest. Empirical studies cited:
  Sun & Beznosov (3 IdPs, 96 RPs), Li & Mitchell (10 IdPs, 60 RPs, China),
  Yang et al. (4 IdPs, 500 RPs), Shernan et al. (CSRF in deployments), Chen
  et al. (mobile). Mladenov et al.'s second-order OIDC attacks are cited as
  related to the malicious-endpoint attack.
- **§7 conclusion.** Four attacks found, verified on real implementations,
  reported to the working groups and confirmed; the IdP mix-up fix already in
  a draft RFC (draft-ietf-oauth-mix-up-mitigation-01, Jul 2016). Security
  holds only with the fixes *and* the recommendations/best practices in
  place; otherwise "the security of OAuth cannot be guaranteed".
- **Appendix A (OIDC + the attacks).** The hybrid-mode mix-up in full: the
  attacker-controlled OIDC configuration can state that the authorization
  endpoint is at HIdP while all other endpoints are at the attacker, **and
  can state that no id token is delivered in the redirect and no signatures
  are supported — so no signatures need checking and key retrieval is
  skipped**. The attacker issues the *same client_id* the RP has at HIdP
  (client ids are public). The RP sends the authorization code to the
  attacker; if the RP has no client secret at HIdP the attacker redeems it
  himself. The RP then holds **two access tokens** (honest + attacker-faked);
  the standard "explicitly allows this situation, but fails to state which
  access token has to be used" — mod_auth_openidc was observed sending the
  *honest* token to the attacker (A.3.1). If the attacker token is selected
  instead (A.3.2), the code is still unredeemed at HIdP, so the attacker
  starts a new login flow, presents the stolen code + an invalid access token
  + his own fresh state, the RP redeems it at HIdP and logs the attacker in
  as the honest user. The 307 attack applies identically to OIDC (credentials
  POSTed to the IdP, 307 redirect hands them to the RP).
- **Appendix E intro (formal OAuth model).** The OAuth web system has three
  scripts only: `script_rp_index`, `script_rp_implicit`
  (fragment-extraction), `script_idp_form`, plus the attacker script.
  Identities are `<name, domain>` pairs; `governor(id)` is the process owning
  the identity's domain — and the governor *can be the attacker*. RP secrets
  may be blank (⊥); protected resources are keyed by (IdP, RP, user), so
  different RPs get different resources for the same user. RPs manage two
  session kinds (login sessions vs service sessions / service tokens); RPs
  accept HTTPS only. Corruption is a `CORRUPT` message after which a party
  emits everything derivable from its state.
- **Appendix F (formal properties).** Authorization: if the attacker can
  derive a protected resource `resourceOf(i,r,u)`, then either the IdP is
  corrupted, or the browser owning `u` is fully corrupted, or some
  `trustedRPs(secretOfID(u))` is corrupted. Authentication: if the attacker
  can derive an RP service token `<n, <u,g>>`, one of the same three parties
  is corrupted.
- **Appendix G intro (proof).** Definitions that matter for detection: a
  process *leaks* a term if it emits a message from which the term is
  derivable; a browser *accepted* a message iff it decrypted it and called
  `PROCESSRESPONSE`; a script *initiated* a request iff its command was
  HREF/IFRAME/FORM/XMLHTTPREQUEST. Lemma 1 (RP messages protected by HTTPS):
  the symmetric key is a fresh nonce stored only in `pendingRequests`, never
  extracted elsewhere — so an honest RP never leaks it. Lemma 2: pending
  requests are immutable (append/remove only, never modified). Lemma 3: an
  honest RP never sends an HTTP request to any RP (including itself).

### Patterns proposed

- **K-700** — Network attacker defeats session integrity via cookie
  injection: a network attacker can set cookies from non-secure to secure
  origins, so `state`/CSRF defences fail and session integrity is provable
  only against web attackers; robust session integrity needs JS/web-messaging/
  web-storage binding, not cookies alone. (Fett et al. 2016 §5.2; Zheng et
  al. 2015.)
- **K-701** — Formal-model abstraction gaps hide attacks: a web model that is
  monotonic on cookies, bounds cookie counts, lacks precise window/iframe
  handling, omits web messaging, or omits the `Origin` header cannot prove
  security — and a detection tool with the same abstractions misses the same
  attacks. (Fett et al. 2016 §6, WebSpi vs FKS.)
- **K-702** — Attacker-controlled OIDC configuration can downgrade security:
  the malicious IdP's discovery document may claim "no id token in the
  redirect" and "no signatures supported", so the RP skips key retrieval and
  signature verification entirely. Treat every security-relevant claim in a
  discovery document as attacker-controlled. (Fett et al. 2016 App. A.3.)
- **K-703** — Two-access-token ambiguity: OIDC lets an RP hold an honest and
  an attacker access token with no rule for which to use; observed
  (mod_auth_openidc) the RP sent the honest token to the attacker. An RP
  must track token provenance per token, not just hold a set of tokens.
  (Fett et al. 2016 App. A.3.)
- **K-704** — Attacker IdP issues the victim RP's honest client_id: client
  ids are public, so a malicious IdP can issue the exact client_id the RP
  holds at the honest IdP, letting the honest IdP's redirect-URI check pass
  and the code be redeemed. Client_id equality across IdPs proves nothing.
  (Fett et al. 2016 App. A.3.)
- **K-705** — Mix-up code replay in a fresh flow: an authorization code the
  attacker learned (and never redeemed) stays valid, so the attacker starts
  a new login flow, presents the stolen code with his own state, and the RP
  redeems it at the honest IdP and logs the attacker in as the victim. A code
  must be bound to the session/flow that obtained it, not merely single-use.
  (Fett et al. 2016 App. A.3.2.)
- **K-706** — RP cache integrity (issuer/config/JWKS/registration): the RP's
  `issuerCache`, `oidcConfigCache`, `jwksCache`, `clientCredentialsCache`
  must contain only values from honest IdPs under their own control, and an
  attacker must be unable to alter them in transit or at rest — a poisoned
  cache entry is a persistent mix-up. (Fett et al. 2017 §V-C; Fett et al.
  2016 App. E/F.)
- **K-707** — Mix-up Variant 2 (identifier interception): the attacker
  intercepts the initial identifier/email POST — often unencrypted — and
  swaps the honest IdP for the attacker IdP, so the user chose the honest
  IdP yet the RP uses the attacker one, with no user-visible anomaly.
  (Fett et al. 2017 App. A.)
- **K-708** — Service sessions bind the `<issuer, identity>` pair, not the
  identity alone: the RP records the issuer used in the flow together with
  the user identity ("global user identifier"); an identity (email) without
  its issuer is ambiguous across IdPs and is the confusion mix-up exploits.
  (Fett et al. 2017 §V-B.)

### Duplicates skipped

- 307 redirect → K-531; IdP mix-up + `iss` defences → K-228 / K-350 / K-534 /
  K-535 / K-543 / K-563; FKS web model → K-119 (all round 4).

---

## §2. Fett, Küsters & Schmitz 2017 — PARTIAL (main body FULL; appendices partial)

- **Title:** "The Web SSO Standard OpenID Connect: In-Depth Formal Security
  Analysis and Security Guidelines"
- **Authors:** Daniel Fett, Ralf Küsters, Guido Schmitz
- **Year / venue:** IEEE CSF 2017
- **URL:** `https://arxiv.org/pdf/1704.08539` (7,104 lines)
- **Read status:** PARTIAL — main body FULL: round 4 read 0–791 (§I–III);
  this session 791–1467 (§IV FKS recap, §V analysis/properties/theorem,
  §VI related work, §VII conclusion) and refs head 1470–1610. Appendix A
  FULL (1794–2210); Appendix F sampled (4573–4993: outline, scripts, RP
  state, Algorithms 16–17). **Unread:** refs tail 1610–1794; Appendix B
  (2210–~3000, FKS model), C, D, E, Appendix F tail (4993–5884,
  Algorithms 18–23), Appendices G–I (web-attacker model, property
  definitions, proof). Formal machinery; pattern-yielding prose covered.

### What it proves (tails)

- **§IV FKS recap.** Dolev-Yao processes communicating via event pools;
  scripts as processes that output a command (navigate, XHR, postMessage,
  form, cookie/storage set, iframe creation) — postMessage is a first-class
  script command in the model. Browsers hold windows/documents/iframes,
  cookies, localStorage/sessionStorage; user credentials live in the browser's
  initial state and are handed to selected pages. Corrupted browsers behave
  as attacker processes. Two attacker classes: network attacker (listens to
  and spoofs all addresses) vs web attackers (own addresses only).
- **§V properties.** Authentication = the network attacker can never derive
  a service session id issued by an honest RP for an honest user's identity
  at an honest IdP (Def. 2). Authorization = the attacker can never derive an
  access token from an honest IdP's records for an honest user/RP (Def. 3).
  Session integrity (web attackers only — cookies have no integrity under a
  network attacker, §V-B) = a logged-in user must have started the flow, and
  with an honest IdP must have authenticated at that IdP under the same
  identity (Def. 4/5). **Secondary properties** (used as proof lemmas, each
  independently checkable): integrity of the issuer cache (RP receives only
  an origin belonging to the IdP), of the OIDC configuration cache (honest
  IdPs use only endpoints under their control; the cache cannot be altered),
  of the JWKS cache (only correct signing keys), of client registration (RPs
  register only HTTPS redirect URIs pointing to themselves); third parties do
  not learn passwords, id tokens, or `state`. Theorem 1: OIDC secure w.r.t.
  authentication + authorization (network attacker) and session integrity
  (web attackers). **§V-E comparison with OAuth 2016:** the OIDC proof had
  to be done from scratch — dynamic discovery/registration lets RPs be made
  to store attacker-influenced configuration (fixed/correct in OAuth);
  hybrid mode; new endpoints/parameters (`nonce`, `request_uri`, id token);
  authentication can happen multiple times in one flow. Model limits stated:
  no notion of time (tokens never expire — overapproximation), no browser
  plugins, no phishing/clickjacking. **§V-F discussion:** many RPs want
  third-party resources (ads/tracking) on their origins — not following the
  guidelines "can lead to severe attacks".
- **§VI–VII.** Only prior OIDC works were Mainka et al. (Google Sign-In
  implementation errors) and the mix-up variant paper (SSRF at RPs). The
  conclusion restates: first formal analysis of OIDC, solid guarantees for a
  widely deployed SSO system, guidelines documented for implementers.
- **Appendix A (mix-up, FULL).** Two hybrid-mode variants. Variant 1: user
  selects the malicious IdP; a vigilant user could notice the redirect to
  HIdP. Variant 2: user selects the honest IdP, the attacker intercepts and
  replaces the email/identifier in the (often unencrypted) first request —
  no visible anomaly. The attacker sets the authorization endpoint to HIdP
  in the config he serves, issues the same client_id, and the RP redeems the
  code at the *attacker's* token endpoint; the attacker answers with mock
  access/id tokens (which he can mint — he controls the security settings),
  and the RP may then use the *honest* access token to fetch user data from
  the attacker (mod_auth_openidc did exactly this). Since the code was never
  redeemed at HIdP, the attacker replays it in a second login flow and is
  logged in as the victim; without a client secret at HIdP he can redeem it
  himself and get an access token for the victim's account.
- **Appendix F sampled (Algorithms 16–17).** RP state carries
  `issuerCache`, `oidcConfigCache`, `jwksCache`,
  `clientCredentialsCache`, `sessions`. Concrete checks a detector can look
  for: WebFinger response — `wf[subject]` must equal the identity and
  `wf[links][rel]` must equal `OIDC_issuer`, else stop (Alg. 16);
  configuration `oidcc[issuer]` must equal the cached issuer, else stop;
  redirect `iss` parameter must equal the cached issuer (Alg. 17);
  `/startLogin` must carry an `Origin` header equal to the RP's own host
  (CSRF check, Alg. 17 line 7); RP index page sets
  `ReferrerPolicy: origin`; hybrid/implicit modes serve
  `script_rp_get_fragment`, which extracts code/state/tokens from the URI
  fragment and POSTs them to the RP; `state` is checked against the session
  before any token use. Placeholders: ν1 login session id, ν4 service
  session id, ν6 state, ν7 nonce (implicit flow).

### Patterns proposed

- **K-709** — Discovery/redirect check triple (Algorithm 16/17): an RP must
  verify WebFinger `subject == identity` AND `links.rel == OIDC_issuer`,
  configuration `issuer == cached issuer`, and redirect `iss == cached
  issuer` — each is a separate stop-condition; missing any one reopens
  mix-up. (Fett et al. 2017 App. F, Alg. 16–17.)
- **K-710** — Login-initiation CSRF check on the Origin header: the RP's
  `/startLogin` handler must require `Origin` equal to its own host before
  creating a login session; the session record stores the initiating request
  itself (`startRequest`) so the flow can be tied back to it. (Fett et al.
  2017 App. F, Alg. 17.)

### Duplicates skipped

- Mix-up / 307 / Referrer-Policy / bracket-param pollution → K-228 / K-531 /
  K-133 / K-260 (round 4). FKS model → K-119.

---

## §3. Luo et al. 2026 — FULL

- **Title:** "Demystifying the (In)Security of OAuth-based Account Linking in
  Connector Ecosystems"
- **Authors:** Kaixuan Luo, Xianbo Wang, P. H. A. Fung (Adonis Fung), Wing
  Cheong Lau, Julien Lecomte (CUHK MobiTeC)
- **Year / venue:** IEEE Symposium on Security and Privacy 2026
- **URLs:** PDF `https://mobitec.ie.cuhk.edu.hk/osw2026/paper.pdf` (3,295
  lines); project page `https://mobitec.ie.cuhk.edu.hk/connector-oauth-security/`
- **Read status:** FULL — round 4 read 0–423, 850–2675, 2800–3295; this
  session 423–850 (§2 OAuth background, §3.1–§3.3), 2675–2960 (references
  head + Appendix A start), 2960–3295 (Appendix A tail, B, C). All 3,295
  lines now read.

### What it proves (the unread ranges)

- **§2 textbook OAuth.** Authorization code grant as "three-legged"
  (client / user-agent / AS). Client registration: confidential clients
  (backend, can hold secrets) vs public clients (native apps, cannot).
  OAuth session integrity defined (after Fett et al.) as initiator ==
  completer; CSRF via `state` is the textbook threat, `state` bound to the
  UA session per RFC 6749 §10.12 / RFC 9700 §5.3.5.
- **§3.1–§3.3 architectural patterns.** Terminology mapping (AS+RS =
  connector; application = connector-equipped app / integration platform /
  agent; OAuth client = backend component or OaaS "Token Vault"; resource
  owner = connector account; app account = end-user identity). **First-order
  vs second-order OAuth:** RFC 6749 specifies only first-order OAuth (an
  application obtains tokens from an end-user); account linking is
  second-order (an application's *own user* needs tokens from the same user)
  — textbook OAuth overlooks the distinction because it assumes a
  same-origin, same-UA deployment where the UA naturally preserves the user
  session at the callback. **Three decoupled challenges:** (1) cross-origin
  session tracking — origin A initiates, origin B handles the callback, and
  SOP/site isolation at eTLD+1 means B cannot see A's session (common in
  microservices splits); (2) cross-UA session tracking — a native app
  (RFC 8252 external browser) cannot share its session with the browser by
  process isolation, so a session gap opens at the callback; (3) outsourced
  OAuth in OaaS — the Token Vault is the confidential client, agents are
  tenants' code in their own trust domains, and heterogeneous publishing
  channels (web/native apps, WhatsApp/Telegram IM bots) add a further gap
  between the agent backend and its channel UA. **OAuth connection** =
  `<user, tenant, connector>` tuple; one user may hold several connections
  per connector (e.g. multiple Gmail accounts), keyed by a connection ID.
  **§3.5 common (flawed) designs:** the OAuth session id is carried either
  as a standalone URL parameter (an extra pre-authorization request,
  e.g. `/pre_authorize?sessionID=…`, sets it via cookie or keeps it in the
  URL) or embedded in `state` — both let the session be fixated within any
  UA, exposed to any origin, and propagated into the callback.
- **§3.6 threat model.** Two models on the web-attacker base: untrusted user
  (three cross-user attacks, §4) and untrusted tenant (two cross-tenant
  attacks, §5). No active victim app session is required; an existing
  connector-side session increases stealth.
- **§4.1 (re-read in the 828–1160 window).** COSF one-click attacks: GitHub,
  Dropbox, Outlook Calendar, OneDrive support silent/automatic authorization
  — with prior consent, no re-consent is needed, so a victim clicking the
  attacker's link completes the attacker's flow. "Practical consent
  phishing": where consent is required, the consent screen presents the
  *trusted app itself* (e.g. Amazon Alexa) as the token recipient, making it
  more convincing than conventional consent phishing. COSF vs classical
  session fixation: the attacker fixates an OAuth session *derived from* the
  app session to hijack connector access, not the user session itself.
- **References head (2675–2800) + Appendix A (2898–3140).** Engagement with
  the IETF OAuth WG produced
  `draft-ietf-oauth-security-topics-update-01` (see §5). **Post-redirect
  defense (A.1):** in OaaS the Token Vault redirects the browser to the
  agent's post-callback endpoint with an OAuth-session-bound nonce; the agent
  extracts the user ID from its own session and forwards it with the nonce;
  the Vault validates the session–user binding before code exchange.
  Alternatively the callback may consume the authorization data and emit a
  fresh nonce for later validation, so apps never handle raw credentials.
  **Common pitfalls (A.2):** do not set the app's full user session during
  linking (Login CSRF); OAuth session IDs must have sufficient entropy
  (predictable ids invite brute force); do not treat a native app as a public
  client that obtains a token on-device and ships it to the backend (token
  exposure, Harvest case study §7.3). **Ineffective defenses:** PKCE, short-
  lived pre-auth URLs, completion steps on attacker-known data (all already
  in the store). **Open-redirect caveat:** the post-redirect URL must be
  preconfigured at the OAuth client and exact-matched with no wildcards and
  ideally no frontend-supplied values at all; Microsoft's Token Vault
  validated post-redirect URLs only to the root domain, leaving subdomains
  and paths as wildcards — attacker-reachable XSS/postMessage pages on
  Microsoft domains could then exfiltrate codes. **Appendix B (OASIS):**
  Phase I token/API endpoint table for Dropbox/OneDrive/Outlook Calendar;
  Phase II screening rules — an Android app handles OAuth callbacks if it
  parses `code` + `state` and NOT `id_token`: Java
  `getQueryParameter("code") AND getQueryParameter("state") AND NOT
  getQueryParameter("id_token")`; JS/TS `URL.searchParams` / `URLSearchParams`
  with `.code AND .state AND NOT .id_token`; hybrid `.get("code") AND
  .get("state") AND NOT .get("id_token")`. **Appendix C (meta-review):** 40
  vendors confirmed susceptible to COSF, 8 OaaS providers to cross-tenant
  attacks; OASIS is Android-only, static heuristics, needs manual
  confirmation. Other cited leads: DISTINCT 2022 (Jannett et al., dual-window
  SSO in-browser communications), Jannett et al. 2024 SoK SSO-MONITOR,
  Bisegna et al. 2024 "CSRFing the SSO waves", Fett's DC-API blog [63],
  Arcade COAT blog [66], n8n PR #11593, MCP SEP-1036 URL-mode elicitation.

### Patterns proposed

- **K-711** — First-order vs second-order OAuth: RFC 6749 specifies only
  first-order OAuth (app obtains tokens from an end-user); account linking
  is second-order (the app's own user needs tokens from the same user), and
  textbook OAuth silently assumes same-origin/same-UA session continuity at
  the callback. Any detector that assumes the textbook deployment misses the
  whole connector-ecosystem class. (Luo et al. 2026 §3.2.)
- **K-712** — Three decoupled-OAuth challenges: cross-origin session tracking
  (SOP / eTLD+1 site isolation — origin B cannot see origin A's session),
  cross-UA session tracking (native app ↔ browser process isolation), and
  outsourced OAuth in OaaS (Token Vault as confidential client, tenants in
  separate trust domains, heterogeneous channels). Classify a deployment by
  which of the three gaps it has. (Luo et al. 2026 §3.3.)
- **K-713** — Flawed OAuth-session tracking designs: carrying the OAuth
  session id as a standalone URL parameter (e.g.
  `/pre_authorize?sessionID=…`, optionally Set-Cookie) or embedded in
  `state` makes it fixatable within any UA, visible to any origin, and
  propagated into the callback. A session id must never travel in a URL or
  in `state`. (Luo et al. 2026 §3.5.)
- **K-714** — Native app as confidential client (RFC 8252 gap): RFC 8252
  covers native apps only as public clients, yet account linking makes a
  native app behave as a user-agent fronting a backend confidential client —
  the spec gives no guidance for that shape, so deployments improvise a
  fixatable session. Flag any native-app flow whose token lands in a backend
  confidential client. (Luo et al. 2026 §3.3.)
- **K-715** — COSF one-click via silent authorization: connectors with prior
  consent (GitHub, Dropbox, Outlook Calendar, OneDrive) re-authorize
  without re-consent, so a single victim click on an attacker link completes
  the attacker's flow; where consent is shown, it names the trusted app
  itself as recipient, which is more convincing than ordinary consent
  phishing. (Luo et al. 2026 §4.1.)
- **K-716** — Post-redirect defense with session-bound nonce (OaaS): the
  Token Vault redirects to the agent's post-callback endpoint with an
  OAuth-session-bound nonce; the agent returns its own session's user ID
  with the nonce; the Vault validates the session–user binding *before*
  code exchange. Alternatively the callback consumes the authorization data
  and emits a fresh nonce so apps never handle raw credentials. (Luo et al.
  2026 App. A.1.)
- **K-717** — Native app must not ship an on-device token to the backend: a
  native app that obtains an access token on-device and sends it to the app
  backend for account linking exposes the token in transit/storage; the
  token must be obtained by the backend confidential client directly.
  (Luo et al. 2026 App. A.2, §7.3.)
- **K-718** — OASIS callback-screening signatures: an app handles OAuth
  callbacks iff it parses `code` + `state` and NOT `id_token` — Java
  `getQueryParameter`, JS/TS `URL.searchParams`/`URLSearchParams`, hybrid
  `.get()` — each within the same class/module. Use these as static
  detection rules for callback handling (and their absence as the COSF
  signal). (Luo et al. 2026 App. B, Table 7.)

### Duplicates skipped

- COSF core → K-565; PKCE-not-mitigating-session-fixation → K-566; COAT core
  → K-560; CORF core → K-564; distinct-redirect-URIs-insufficient → K-561;
  connection tuple `<user, tenant, connector>` → K-672; session gap
  agent↔channel → K-672; post-redirect open-redirect pitfall (Microsoft
  root-domain validation) → K-678; ineffective defenses (PKCE, short-lived
  pre-auth URL, attacker-known completion data) → K-681; guessable OAuth
  session ID → K-673; login CSRF via session cookie → K-674; cross-tenant
  COAT → K-675/K-676; D1–D3 defences → K-677; MCP as second-order OAuth →
  K-680; OASIS exclusion-based detection → K-679.

---

## §4. RFC 10027 — FULL

- **Title:** "Cross-Device Flows: Security Best Current Practice"
  (RFC 10027, BCP)
- **Authors:** Pieter Kasselman, Daniel Fett, Filip Skokan
- **Year:** August 2026
- **URL:** `https://www.rfc-editor.org/rfc/rfc10027.txt` (5,038 lines)
- **Read status:** FULL — round 4 read 0–2852 and 2959–4704 (§6 mitigations
  included); this session 2852–2958 (§5 protocol-list tail: CIBA push
  notification flow, OpenID for Verifiable Credentials issuance/presentation
  via QR, SIOPv2, same-device prohibition, NAT same-address caveat, W3C
  Digital Credentials API with BLE proximity) and 4705–5038 (references
  tail, contributors, authors' addresses).

### What it proves (tails)

- **§5 tail.** Cross-device protocols MUST NOT be used for same-device
  scenarios; an AS MAY block them when it detects same-device use — but NAT
  makes same-address inference unreliable (multiple devices, one address).
  The W3C Digital Credentials API can secure cross-device flows by proving
  proximity (e.g. BLE) and is the recommended path for credential
  presentation.
- **References tail.** The informative references are themselves a
  device-code-phishing corpus: Cooke, "The Art of the Device Code Phish"
  (2021); Secureworks, "OAuth's Device Code Flow Abused in Phishing Attacks"
  (2021); Min/Optiv, "Microsoft 365 OAuth Device Code Flow and Phishing"
  (2021); Syynimaa, "Introducing a new phishing technique for compromising
  Office 365 accounts" (AADInternals, 2020); Talebzadeh & Romsdahl,
  "SquarePhish" (QR codes + device code flow, 2022); Hwong, "New Phishing
  Attacks Exploiting OAuth Authentication Flows" (DEF CON 29, 2021). Also
  cited: GNAP (RFC 9635), OpenID Shared Signals Framework (Aug 2025),
  SIOPv2 / VCI / VP (2023–2025), DC API editor's draft (Jul 2026),
  Helmschmidt 2022 (GNAP analysis), Bauer 2022 (self-issued OPs),
  Pernpruner et al. 2020/2023 (out-of-band auth, MFA design).

### Patterns proposed

- **K-719** — Device-code phishing is the operational form of cross-device
  session fixation: QR codes / user codes / device-code links replayed to
  victims (Cooke 2021, Secureworks 2021, Optiv 2021, Syynimaa 2020,
  SquarePhish 2022, DEF CON 29 Hwong 2021) — the artifact is authentic, only
  its context is wrong, so detection must watch device-code grants initiated
  out-of-band and completed by a different party, not the code's validity.
  (RFC 10027 §10.2 informative references.)

### Duplicates skipped

- §6 mitigations (proximity, FIDO/WebAuthn, DC API, shared-network /
  geolocation checks and their VPN/GNSS-spoofing limits) → K-650–K-657
  (round 4).

---

## §5. Würtele, Hosseyni, Luo & Fung 2026 (BCP update draft -01) — FULL

- **Title:** "Updates to OAuth 2.0 Security Best Current Practice"
- **Authors:** Tim Würtele, Pedram Hosseyni, Kaixuan Luo, Adonis Fung
- **Year:** Internet-Draft draft-ietf-oauth-security-topics-update-01, 2 Mar 2026
  (WG-adopted; expires 3 Sep 2026)
- **URL:** `https://datatracker.ietf.org/doc/draft-ietf-oauth-security-topics-update/01/`
  (1,514 lines)
- **Read status:** FULL — 0–1514. This is the -01 revision of the draft whose
  -03 revision was already harvested (see header note).

### What it proves

- **§2.1 audience injection.** A malicious AS claims the honest AS's token
  endpoint in its metadata; the client signs an assertion with `aud` = the
  honest token endpoint and presents it to the attacker AS at a *non-token*
  endpoint — PAR (RFC 9126), token revocation (RFC 7009), CIBA backchannel,
  device authorization (RFC 8628) — and the attacker replays it at the honest
  AS. The token endpoint is "a mostly opaque value and does not uniquely
  identify an authorization server". Countermeasures: use the AS issuer
  identifier (RFC 8414 / OpenID Discovery) *or* the exact target endpoint URI
  as the **single** audience value — single because RFC 7519 §4.1.3 lets a
  receiver accept a JWT if it identifies with *any* element of an `aud`
  array. Affected methods: `private_key_jwt`, RFC 7521/7522 (incl. SAML),
  jwt-bearer grants (RFC 7523).
- **§2.2 COAT (cross-toolkit).** Worked example with distinct redirect URIs
  (`/honest-cb` vs `/attack-cb`) and exact redirect-URI matching at the ASs:
  the attacker redirects the victim's browser from the attacker AS to the
  honest AS, swapping in the freshly received `state`; the client, still
  believing the context is the attacker toolkit (session state verified!),
  redeems the honest code at the attacker token endpoint. COAT is a
  generalization of cross-app takeover and of the mix-up attack — confusion
  over the *connection context* (provider + toolkit + tenant), not just over
  two ASs. Variants: OaaS/malicious-tenant (incl. shared off-the-shelf
  toolkits), implicit grant (token leaks via userinfo/RS request to the
  attacker AS), CORF (context in the redirect URI instead of the session —
  generalizes the Naïve RP Session Integrity Attack, Fett 2016 §3.4), OIDC
  variants via Discovery misuse / token replay (Fett 2017 App. A;
  Mladenov §6). Countermeasures: never share completed client registrations
  across toolkits/tenants of different owners; build a connection-context
  identifier from *all* context variables — always the unique toolkit id,
  plus the provider id when a toolkit can use multiple providers, plus the
  tenant id when the toolkit id is not globally unique; issue per-context
  distinct redirect URIs incorporating the identifier; store the identifier
  in the user session at initiation and check URI-identifier == session-
  identifier at the callback, aborting on mismatch. Mix-up countermeasures
  (RFC 9700 §4.4) can substitute only if the implicit grant is dropped, the
  AS is identified by an abstract issuer identifier used in the redirect URI
  or returned via RFC 9207, and runtime resolution couples the issuer to the
  endpoints.
- **§2.3 COSF.** The session-fixation vector is the URL-encoded session id
  (in `state` or a pre-authorization URL, e.g.
  `GET /oauth?auth_session_id=<uuid>` → 303 + `Set-Cookie:
  auth_session_id=…`). PKCE cannot mitigate it: the whole flow is completed
  by the victim, so the PKCE binding is preserved. Countermeasure: validate
  the binding of the newly fixated authorization session to the existing user
  session *before* the token request; if the session is unreachable at the
  redirect endpoint, co-locate/re-authenticate or redirect back — and that
  further redirect's location must not be attacker-controllable (else open
  redirect, RFC 9700 §4.11). Cross-device variants point at RFC 10027 §4.
- **History (-01 changes).** Clarifies that a shared redirection URI is
  *not* a precondition of COAT, and that the COAT countermeasure must
  uniquely identify each configured AS instance.

### Patterns proposed

- None new — every normative rule in -01 is already in the store at the -03
  level (see duplicates list). The -01 read is recorded here as confirmation
  and as the provenance of the -03 items' earlier text.

### Duplicates skipped

- Audience injection + `aud` = issuer identifier / exact endpoint →
  K-557, K-351, K-624; single-audience rule (RFC 7519 §4.1.3 array hole) →
  K-556; non-token-endpoint authentication precondition → K-558; assertion
  harvesters beyond PAR → K-627; COAT → K-560; distinct-redirect-URIs
  insufficient → K-561; connection-context identifier composition → K-562;
  issuer-without-coupling → K-563; CORF → K-564; COSF → K-565; PKCE vs
  session fixation → K-566; fixated-session binding validated before token
  request → K-567; DPoP vs audience injection → K-559.

---

## §6. Fett 2025 — Cross-device session fixation and the DC API — FULL

- **Title:** "Cross-device session fixation and how the DC API solves it"
- **Author:** Daniel Fett
- **Year:** 2025-03-10 (blog)
- **URL:** `https://danielfett.de/2025/03/10/cross-device-session-fixation/`
  (156 lines; cited as Luo 2026 ref [63])
- **Read status:** FULL — 0–156.

### What it proves

- The attack is not about the *verifier's* identity: the wallet correctly
  shows the request comes from the real "Official E-Government Portal" and
  is signed by it — the user approves, and the presentation lands in the
  *attacker's* session with the real site. Verifier authentication and
  session context are **two separate properties**; the request is authentic,
  only its context is wrong. It is a replay in form but the name misses the
  point; it is not a MitM in the channel-breaking sense (all channels are
  properly encrypted/authenticated). It affects all redirect-based and
  cross-device protocols: SAML, OAuth, OIDC, OpenID4VP, ISO 23220-4.
- Same-device flows are a solved problem: the wallet jumps back into the
  *same browser*, which does not know the attacker's session, so the verifier
  rejects. Cross-device has no jump-back — a second QR would be interceptable.
- Mitigations that do **not** work, with reasons: one-time QR codes (already
  one-time); time-changing QR codes (replay is automatic, ~1s); short-lived
  QR codes (same); signed QR codes/links (authenticity is not the problem);
  website authentication / QWACs (users cannot reliably notice the *absence*
  of a QWAC on the phishing site, and the wallet still shows the right
  receiver); user domain comparison (never worked reliably); external
  verification codes (replayable); presentation-as-QR (capturable by any
  site). The only working mitigation is a browser/OS-mediated secure channel
  for cross-device session transfer: the W3C Digital Credentials API gives
  the wallet the **browser-verified origin of the caller website**, so the
  wallet can check the request signer == the caller origin, plus BLE
  proximity after the QR handshake so forwarding to a random remote user is
  infeasible. "Code provided by a website cannot be trusted to prove its own
  origin — it needs to be the browser who does that."

### Patterns proposed

- **K-720** — Verifier authentication ≠ session context: in cross-device
  session fixation the credential request is authentic and signed by the real
  verifier, and the wallet correctly displays the real verifier — the attack
  still succeeds because the presentation binds to the attacker's session.
  A detector must check *which session* a credential/code binds to, not
  merely that the request is authentic. (Fett 2025.)
- **K-721** — Only a browser/OS-verified caller origin stops cross-device
  session fixation: the W3C Digital Credentials API hands the wallet the
  browser-verified origin of the caller plus proximity (e.g. BLE), so the
  wallet can check signer == caller origin; website code cannot prove its own
  origin. (Fett 2025; RFC 10027 §6.2.3.)
- **K-722** — Ineffective cross-device mitigations (all fail because the
  artifact is authentic, only its context is wrong): one-time QR codes,
  time-changing QR codes, short-lived QR codes, signed QR codes/links, QWAC /
  website authentication, user domain comparison, external verification
  codes, presentation-as-QR. Do not credit any of these as a session-fixation
  defence. (Fett 2025.)

---

## §7. HackerOne / Hacktivity pagination

### §7a. HackerOne #129873 (Digits / X) — FULL

- **Title:** "Bypassing Digits origin validation which leads to account takeover"
- **Program:** X / xAI (Digits sign-in)
- **URL:** `https://hackerone.com/reports/129873`
- **Read status:** FULL — 0–51. (Round 4 had this at SEARCH; the direct open
  now returns the full body.)
- **What it proves:** Digits' SDK validated origin with
  `-1 !== "https://www.digits.com".search(t.origin)`. `String.search()`
  coerces a string argument to a RegExp, where `.` is a wildcard — so
  `www.d.gits.co` is a "subset" of `www.digits.com` and passes. PoC:
  `https://www.d.gits.co/fabric.html` silently associates a phone number
  with the victim's logged-in Fabric account, enabling password-reset
  account takeover with no user interaction. The report itself recommends
  `indexOf` or `===` — note `indexOf` is itself only a prefix check and is
  not a safe recommendation.
- **Pattern:** none new — **K-682** already covers it (round 4, from the
  search snippet); this session confirms K-682 against the full report text.

### §7b. HackerOne #231053 (Shopify) — FULL

- **Title:** "XSS on any Shopify shop via abuse of the HTML5 structured clone
  algorithm in postMessage listener on '/:id/digital_wallets/dialog'"
- **Program:** Shopify
- **URL:** `https://hackerone.com/reports/231053`
- **Read status:** FULL — 0–129. (Round 4 had this at SEARCH; the direct
  open now returns the full body.)
- **What it proves:** The dialog's postMessage listener has no origin check,
  but the payload is escaped by `u()`, which overwrites each *own enumerable*
  property with its escaped form. A structured-cloneable object with a
  *read-only* property (e.g. `File.name`) has `hasOwnProperty(name) ===
  false`, so the property is never escaped — yet the template reads it.
  Final PoC: an invisible iframe to
  `/:id/digital_wallets/dialog` + `postMessage({type:
  "DigitalWalletsDialog:change", payload: {lineItems: [new File([""],
  "<img src=xx: onerror=alert(document.domain)>")]}})`. No user
  interaction, affects every Shopify shop; the dialog route is not under
  `/admin` but escalation was considered trivial. Recommended fix: run
  `JSON.parse` on the message and reject anything that is not primitives.
- **Pattern:** none new — **K-684** already covers it (round 4); confirmed
  against the full report text.

### §7c. HackerOne #2371019 (Automattic Jetpack Likes) — FULL

- **Title:** "DOM XSS on multiple Automattic domains through postMessages"
- **Program:** Automattic
- **URL:** `https://hackerone.com/reports/2371019`
- **Read status:** FULL — 0–77. (Round 4 had this at SEARCH; the direct open
  now returns the full body.)
- **What it proves:** Two flaws chained: (1) DOM XSS on
  `widgets.wp.com/sharing-buttons-preview/` via `?custom[0][icon]=…&custom[0][name]=…`
  template injection; (2) the Jetpack Likes `postMessage` listener has an
  **exact** origin check (`allowedOrigin === 'https://widgets.wp.com'`) —
  bypassed because the attacker now has XSS *on that origin* — and then uses
  `liker.avatar_URL` from the message directly in `innerHTML` (with
  `profile_URL` passed through `encodeURI`). The report notes the older
  plugin version *did* apply `encodeURI` to `avatar_url` and a later version
  removed it. Impact: 100k+ sites via publicwww search; severity High.
- **Pattern:** the exact-check-plus-payload core is **K-141** (round 4
  already cited #2371019). One new pattern below for the regression.
- **K-726** — Output-encoding regression: an older version of the code
  encoded the value (`encodeURI` on `avatar_url`) and a later version
  removed the encoding, reopening the XSS. A detector must diff encoding
  behaviour across versions — the *removal* of an encoder is itself the
  vulnerability, and "this was encoded before" is not evidence it still is.
  (HackerOne #2371019, Jetpack Likes.)

### §7d. HackerOne #499030 (HackerOne, bypass of #398054) — FULL (as extracted)

- **Title:** "DOM Based XSS in www.hackerone.com via PostMessage (bypass of #398054)"
- **Program:** HackerOne
- **URL:** `https://cybersixt.com/bounty/reports/499030` (CyberSIXT secondary
  summary of the public report; the researcher's report is the source)
- **Read status:** FULL (as extracted) — 0–76. (Round 4 had this at SEARCH.)
- **What it proves:** The fix for #398054 used a string-prefix origin check;
  the reporter registered a lookalike domain satisfying the prefix and
  claimed a redirect executed — but the summary is explicit that **no live
  PoC or detailed confirmation steps were provided** (confidence: medium).
  The similar-findings table surfaces further pagination leads for round 6:
  #603764 (Upserve), #646505 / #662083 (Shopify.API), #423218 (Shopify
  checkout sandbox), #1758132 (Khan Academy), #475442 (Rockstar),
  #1004833 (Informatica).
- **Pattern:** none new — prefix bypass → **K-484** (round 4).

### §7e. HackerOne #826394 (PlayStation) — FULL (as extracted)

- **Title:** "Authorization Token on PlayStation Network Leaks via postMessage function"
- **Program:** PlayStation
- **URL:** `https://cybersixt.com/bounty/reports/826394` (CyberSIXT secondary
  summary; confidence: high)
- **Read status:** FULL (as extracted) — 0–81.
- **What it proves:** A token-return page accepted a **caller-controlled
  postMessage target origin** (from a request parameter) and could send an
  authenticated user's access token to an attacker-controlled opener; the
  report demonstrates it with a user-initiated popup and wildcard target
  origin, the token arriving in the opener while the victim was already
  authenticated. Similar-findings leads for round 6: #207170 (Slack
  xoxs-tokens), #387279 (Shopify app messaging hijack), #746186 (Bumble
  authorization-URL leak).
- **K-723** — Caller-controlled postMessage target origin: a token-return /
  OAuth response page that takes its `postMessage` target origin from a
  request parameter (or uses `*`) delivers the token to whoever opened it;
  the target origin must be a server-side allowlist value, never
  request-controlled. (HackerOne #826394, PlayStation.)

### §7f. HackerOne #207042 (HackerOne, Marketo Forms) — FULL (as extracted)

- **Title:** "Stealing contact form data on www.hackerone.com using Marketo
  Forms XSS with postMessage frame-jumping and jQuery-JSONP"
- **Program:** HackerOne
- **URL:** `https://cybersixt.com/bounty/reports/207042` (CyberSIXT secondary
  summary; confidence: high)
- **Read status:** FULL (as extracted) — 0–78.
- **What it proves:** A third-party marketing-form iframe accepted
  postMessage requests **without checking the sender's origin** and passed
  caller-controlled AJAX options to jQuery; choosing JSONP as the request
  type executed attacker-controlled script inside the iframe, which could
  then read submitted contact-form data (chained with the page's
  contact-form fragment). Distinct from #381356 (the Marketo postMessage
  *race*): this is JSONP-as-script-execution through an origin-less
  postMessage handler.
- **K-725** — JSONP-via-postMessage: a postMessage handler without an origin
  check that forwards caller-controlled options into a library AJAX call
  lets the attacker select JSONP and get script execution inside the
  receiving iframe — the `dataType`/request-type option is a sink, not a
  benign parameter. (HackerOne #207042, Marketo.)

### §7g. HackerOne #1897443 — UNVERIFIED (not retried)

- **Title:** "1 Click to 'Close Account and Refund' via POSTMESSAGE"
- **URL:** `https://hackerone.com/reports/1897443` (not opened this session)
- **Read status:** UNVERIFIED — **not retried**, per the standing runtime
  instruction from the 2026-12-08 turn (repeated in this task). A CyberSIXT
  summary snippet for it appeared in this session's search results (postMessage
  handler without an adequate origin check issuing authenticated POSTs that
  could close another party's advertising account) but was not opened and is
  not relied on here.
- **Pattern:** none new — postMessage-as-CSRF → **K-255** (round 4).

---

## §8. New 2026 writeups

### §8a. Ahmed Ali Abdallah 2026 — GitHub token oracle — FULL

- **Title:** "Account Takeover via postMessage: Stealing GitHub OAuth Tokens"
- **Author:** Ahmed Ali Abdallah
- **Year:** 2026-10-23 (Medium)
- **URL:** `https://medium.com/@ahmedaliabdallah/account-takeover-via-postmessage-stealing-github-oauth-tokens-cd2aedff0681`
- **Read status:** FULL — 0–133.
- **What it proves:** A CMS admin panel stored the GitHub OAuth token
  (`repo` + `user` scopes) in plaintext `localStorage` **and** exposed a
  postMessage handler that answered any `'get_token'` message with
  `event.source.postMessage(localStorage.getItem('github_oauth_token'),
  event.origin)` — no origin check, no source check. Attacker page:
  `window.open('https://www.examble.com/admin')`, wait 3s,
  `postMessage('get_token', '*')`, collect the token, exfiltrate. Ran 8/8;
  the `gho_…` token was verified externally with curl against
  `api.github.com/user` (read) and a commit push to a canary private repo
  (write). Zero privileges on the target side, 2FA bypassed, three-digit
  payout.
- **K-731** — Token-oracle postMessage handler: a listener that answers a
  bare command string (e.g. `'get_token'`) by returning a stored credential
  to `event.source` is a token vending machine — any opener/iframe can ask,
  and `event.origin` as the reply target only echoes the attacker's origin
  back. Detect: any handler whose reply payload is read from credential
  storage. (Abdallah 2026; storage aspect already K-120/K-550.)

### §8b. deniz.in / dev.to 2026 — OAuth SDK forged logins — FULL

- **Title:** "OAuth SDK accepted forged postMessage logins…"
- **Author:** Deniz Genc (summary of a dev.to write-up)
- **Year:** 2026-08-28
- **URL:** `https://deniz.in/oauth-sdk-accepted-forged-postmessage-logins-via-missing-origin-check-and-predic`
- **Read status:** FULL — 0–57. (Secondary summary; the underlying dev.to
  write-up and the SDK name are withheld pending vendor patch/advisory.)
- **What it proves:** A web3 project's OAuth SDK ("Sign in with Google"
  popup flow) processed postMessage logins with **no `event.origin` check**,
  and correlated requests with a `payloadId` from a module-level counter
  (7 → 8 → …) instead of a cryptographic random value. Any malicious page
  open in another tab could `window.opener.postMessage()` a forged login
  with the predicted next id as soon as the victim's popup opened. The same
  company had a sibling package that validated origins correctly — the
  pattern existed in-house and never reached the OAuth extension.
- **Pattern:** none new — predictable correlator + no origin check →
  **K-310**. The in-house inconsistency (correct check in a sibling package,
  missing in the OAuth extension) is noted as a detection heuristic: audit
  *all* packages in an SDK family, not one.

### §8c. XENOPS 2026 — Chess.com — FULL

- **Title:** "The Last Writer Wins: A Chess.com Account Takeover via
  postMessage XSS"
- **Author:** XENOPS
- **Year:** 2026-09-04 (reported 2026-04-27; fixed by 2026-07-31)
- **URL:** `https://xenops.ae/blog/the-last-writer-wins`
- **Read status:** FULL — 0–320.
- **What it proves:** (1) The handler took `SHOW_MESSAGE_MODAL` from any
  origin and ran `Object.assign(store().user, r.user)` — wholesale copy of
  the attacker's object into reactive modal state, with no check on origin,
  field types, or which keys the sender may set. (2) The modal's restricted
  branch renders `vr(notMessageableReasonCode, username)` via `innerHTML`;
  case 2 interpolates the username into `<strong>` — set
  `isMessageable: false, notMessageableReasonCode: 2` and the username is
  parsed as HTML. (3) The `xssFilter` extracts `<!--&-diagramtype:-->`
  comments to `__CHESS_DIAGRAM_PLACEHOLDER_n__` tokens, runs DOMPurify, then
  restores the *raw* comments over the tokens — the restore is the last
  writer, so DOMPurify's verdict is void; the payload smuggles a `"` inside
  the restored comment to break out of a `data-x` attribute
  (`<div data-x="__CHESS_DIAGRAM_PLACEHOLDER_0__">`). DOMPurify 3.2.5, not a
  DOMPurify bug. (4) Impact: the request runs in `https://www.chess.com`
  with the victim's cookies; accounts created via Google/Apple never set a
  password, so the settings flow sets a new password with **no current-
  password field** — full ATO via one RPC call. (5) The fix adds an origin
  check (`n.origin !== window.location.origin → return`) **gated behind a
  `postmessage_xss_hardening` feature flag** — flag off = still vulnerable;
  the sanitizer has the same shape (`xss_filter_strip_diagram_comments`
  flag). (6) Chess.com closed the report as a duplicate of the broader root
  cause (missing origin validation) while confirming the SHOW_MESSAGE_MODAL
  vector and the sanitizer bypass were distinct and previously unreported; no
  bounty, one month of Diamond membership.
- **Patterns proposed:**
  - **K-727** — postMessage mass assignment: `Object.assign(store, event.data.<obj>)`
    copies every attacker key into live application state with no origin,
    type, or field allowlist — the handler's *shape* check (`event ===
    SHOW_MESSAGE_MODAL`) is not a trust check. (XENOPS Chess.com 2026.)
  - **K-728** — OAuth-created accounts can set a password without the old
    one: accounts created via Google/Apple never had a password, so a
    password-set flow with no current-password field turns any same-origin
    XSS into full account takeover. (XENOPS Chess.com 2026.)
- **Duplicates skipped:** sanitizer extract-and-restore last-writer-wins →
  **K-299** (which already cites this write-up); feature-flag-gated fix →
  **K-301** (already cites this write-up).

### §8d. foorw1nner 2026 — hostname.includes() — FULL

- **Title:** "How a simple postMessage validation failure earned me a $250
  reward for an XSS on the DOM"
- **Author:** foorw1nner
- **Year:** 2026-09-08 (Medium; resolved 2026-03-03, $250, HackerOne)
- **URL:** `https://medium.com/%40foorw1nner/how-a-simple-postmessage-validation-flaw-led-to-dom-xss-dc56d4b6acfe`
- **Read status:** FULL — 0–384.
- **What it proves:** The handler allowlisted `["redacted.com",
  "global.com"]` but checked `origin.hostname.includes(host)` — a substring
  test, so `redacted.com.mydomain.com` (attacker-controlled) passed. A
  `REDIRECT` message type then flowed to `window.location.href =
  e.data.value.url` with no validation — weak check + unsafe sink = DOM XSS.
  The write-up's own framing is the detection lesson: `includes()` answers
  "does the hostname *contain* the string", not "is this hostname the
  trusted one or its legitimate subdomain".
- **Pattern:** none new — `includes()` origin check → K-118 / K-136;
  `location.href` as an action sink → K-289. Recorded as a 2026 confirmation
  of both.

### §8e. Sammouda 2026 — $62,500 Facebook self-XSS — FULL\*

- **Title:** "Self-XSS in Facebook payments flow leads to Instagram and
  Facebook account takeovers"
- **Author:** Youssef Sammouda (sam0)
- **Year:** 2026-01-15 (reported 2024-10-18; $62,500)
- **URL:** `https://ysamm.com/uncategorized/2026/01/15/self-xss-facebook-payments.html`
- **Read status:** FULL\* — 0–531 of 545 (tail 531–545 is the timeline only).
  (Not the 2022 Gmail-OAuth-chain write-up already in `sammouda.md`.)
- **What it proves:** Facebook's ACH Direct Debit page
  (`m.facebook.com/billing_interfaces/direct_debit_ach_initialization`)
  embeds `ThirdPartyPaymentProvider.com` in an iframe and accepts
  `ThirdPartyPaymentProvider.learnMore` messages with an **exact** origin
  check (`event.origin === "https://ThirdPartyPaymentProvider.com"`) — then
  injects the payload into the DOM unsanitized. The provider loads a remote
  config file via URL parameter, so the reporter injected
  `<img src="" onerror="onmessage=(e)=>{eval(e.data.cmd)};">`, turning the
  trusted iframe into a **message relay**; the parent then posts a
  `learnMore|<img …>|b|c|d` message through it and Facebook executes it.
  Self-XSS framing: the endpoint needs a server-side `nonce` + `user_id`,
  so the chain starts with a **login CSRF** forcing the victim into the
  *attacker's* account, letting the attacker reuse his own valid nonce.
  Escalation: Instagram OIDC code theft via the
  `business.facebook.com/business/loginpage/igoauth/callback/` redirect
  (JS in the facebook.com context reads `location.href`); then full Facebook
  ATO via "Save Login" device-switchable accounts (GraphQL query +
  `/login/device-based/login/` POST, no password/2FA) with the payload kept
  alive in a **Blob URL**, or via Google OAuth code capture
  (`window.open(accounts.google.com/…)` + `wnd.location.href` read after
  `document.domain = "facebook.com"`).
- **Patterns proposed:**
  - **K-729** — Eval-relay implant in a trusted iframe: a script injection
    in a trusted third-party frame that registers
    `onmessage=(e)=>{eval(e.data.cmd)}` turns the frame into a command relay
    — every later message the parent sends through it executes in the
    trusted origin. The relay, not just the initial XSS, is the primitive to
    detect. (Sammouda 2026.)
  - **K-730** — Login-CSRF nonce reuse for self-XSS: when an endpoint's
    anti-CSRF `nonce`/`user_id` preconditions can only be satisfied by the
    victim's own session, forcing the victim into the *attacker's* account
    (login CSRF) lets the attacker satisfy them with his own valid values —
    "self"-XSS is then fully attacker-driven. (Sammouda 2026.)
- **Duplicates skipped:** exact origin check defeated by XSS in the trusted
  origin → K-141 / K-277; unsanitized third-party payload into DOM → K-277.

### §8f. Proctorio Chrome Extension (Hackrate) — FULL

- **Title:** "Insufficient Origin Validation in Proctorio Chrome Extension
  postMessage Handlers"
- **Author:** @vcc3v
- **Year:** Disclosed 2026-02-11 (created 2025-10-14); CVE-2026-2345; €750
- **URL:** `https://www.hckrt.com/hacktivity/46b61f36-b685-4667-aebf-82a67ad69ad6`
- **Read status:** FULL — 0–90.
- **What it proves:** Multiple `window.addEventListener('message', …)`
  handlers in the extension did not validate origin; the internal messaging
  bridge accepted messages based solely on the presence of a `fromWebsite`
  property, so a malicious page could `window.open()` a page where the
  vulnerable script was injected and send crafted postMessages to the content
  script, which proxied them to the privileged background script. Impact was
  Low in practice — the code lived only on unpublished pages for an unreleased
  feature, and no payload disabling security features, exposing data, or
  manipulating exam state was demonstrated — but the report is explicit that
  it is a deviation from secure messaging practice (CWE-346).
- **Pattern:** none new — trusting a data property instead of `event.origin`
  → K-485 (which already covers the `fromWebsite` shape); content-script
  bridge as a public API to the background → K-374.

### §8g. DocsGPT CVE-2026-91201 — FULL (as extracted)

- **Title:** "CVE-2026-91201: DocsGPT OAuth Token Interception via Unsafe
  postMessage"
- **Year:** Published 2026-09-14 (NVD source, retrieved 2026-10-24)
- **URL:** `https://cyberattack.ai/vulnerabilities/cve-2026-91201`
  (cyberattack.ai AI-assisted analysis of the NVD entry; secondary source)
- **Read status:** FULL (as extracted) — 0–108.
- **What it proves:** DocsGPT ≤ 0.20.0: the callback-status endpoint posts
  OAuth session tokens and associated provider account identifiers to
  `window.opener` without validating the sender's origin. An attacker who
  tricks a user into opening DocsGPT inside a malicious parent window
  intercepts the tokens and can sever the victim's cloud-storage connections
  (Google Drive/Dropbox). CVSS 5.4 (network, low complexity, UI:R, C:L, I:N,
  A:L). The analysis stresses the tokens are DocsGPT-scoped, not cloud
  provider credentials — impact is disconnection/availability, not direct
  file access.
- **K-724** — OAuth callback page posts tokens to `window.opener` with no
  origin validation: a callback-status endpoint that `postMessage`s session
  tokens + provider account identifiers to its opener lets any malicious
  parent window intercept them. The fix is origin validation at the
  callback-status endpoint (and CSP `frame-ancestors` so untrusted pages
  cannot frame the flow at all). (CVE-2026-91201, DocsGPT ≤ 0.20.0.)

### §8h. CleverTap Web SDK (Snyk) — FULL (as extracted)

- **Title:** Snyk vulnerability listing for `clevertap-web-sdk`
- **Year:** Issue #424 by Mr-Neutr0n, Jun 2025; fixed 1.15.2 / 1.15.3
- **URL:** `https://security.snyk.io/package/npm/clevertap-web-sdk/1.11.12`
  (Snyk package page; secondary database source)
- **Read status:** FULL (as extracted) — 0–53.
- **What it proves:** Two distinct XSS flaws in one SDK, fixed in two
  separate releases: (1) `renderCustomHtml()` in
  `src/util/campaignRender/nativeDisplay.js` assigns
  `display.details[0].html` from an incoming postMessage to
  `element.innerHTML` without sanitization, and the handler accepts messages
  from any origin (wildcard `"*"` check) — fixed in 1.15.2; (2)
  `handleCustomHtmlPreviewPostMessageEvent` uses `.includes()` for origin
  validation, bypassable from a malicious subdomain — fixed in 1.15.3. The
  hunt-xss skill write-ups frame the chain: a bank embeds the vendor widget,
  the vendor SDK's origin check is bypassed, the payload executes in the
  bank's authenticated session. (Round 4 had this at SEARCH from the skill
  file; the Snyk page now pins the two flaws, versions, and fix releases.)
- **K-732** — Third-party widget SDK as confused deputy in the host session:
  an analytics/chat SDK loaded in the host origin that accepts postMessages
  (wildcard `"*"` or `.includes()` origin check) and assigns a message field
  to `innerHTML` executes attacker code in the *host's* authenticated session
  — the vendor's SDK bug is the host's session compromise. Audit embedded
  SDK listeners in the host origin, not just first-party code; and note when
  one SDK needs two releases to fix two independent flaws in the same
  handler family. (CleverTap Web SDK #424, ≤ 1.15.2 / < 1.15.3.)
- **Duplicates skipped:** `.includes()` origin check → K-118 / K-136.

---

## §Z. Summary

### Sources read

| # | Source | Status | Lines read |
|---|--------|--------|-----------|
| 1 | Fett et al. 2016, CCS 2016 (Stuttgart PDF) | FULL (conference paper) | 0–1699 |
| 1b | Fett et al. 2016, arXiv tech report (HTML) | PARTIAL | App. A 2849–3247; App. E intro 5356–5728; App. F 6955–7008; App. G intro 7008–7341 |
| 2 | Fett et al. 2017, CSF 2017 (arxiv PDF) | PARTIAL (main body FULL) | 791–1610 (§IV–VII, refs head); App. A 1794–2210; App. F sampled 4573–4993 |
| 3 | Luo et al. 2026, IEEE SP 2026 | FULL | 423–850, 2675–3295 (with round 4's 0–423, 850–2675, 2800–3295) |
| 4 | RFC 10027, Cross-Device Flows BCP, Aug 2026 | FULL | 2852–2958, 4705–5038 (with round 4's 0–2852, 2959–4704) |
| 5 | draft-ietf-oauth-security-topics-update-01, Mar 2026 | FULL | 0–1514 |
| 6 | Fett 2025, cross-device session fixation / DC API (blog) | FULL | 0–156 |
| 7a | HackerOne #129873 (Digits) | FULL | 0–51 |
| 7b | HackerOne #231053 (Shopify structured clone) | FULL | 0–129 |
| 7c | HackerOne #2371019 (Jetpack Likes) | FULL | 0–77 |
| 7d | HackerOne #499030 (CyberSIXT summary) | FULL (as extracted) | 0–76 |
| 7e | HackerOne #826394 (PlayStation, CyberSIXT summary) | FULL (as extracted) | 0–81 |
| 7f | HackerOne #207042 (Marketo, CyberSIXT summary) | FULL (as extracted) | 0–78 |
| 7g | HackerOne #1897443 | UNVERIFIED | not retried (standing instruction) |
| 8a | Abdallah 2026, GitHub token oracle (Medium) | FULL | 0–133 |
| 8b | deniz.in 2026, OAuth SDK forged logins | FULL | 0–57 |
| 8c | XENOPS 2026, Chess.com | FULL | 0–320 |
| 8d | foorw1nner 2026, hostname.includes() (Medium) | FULL | 0–384 |
| 8e | Sammouda 2026, Facebook self-XSS ($62,500) | FULL\* | 0–531 of 545 (timeline tail unread) |
| 8f | Proctorio extension, Hackrate (CVE-2026-2345) | FULL | 0–90 |
| 8g | DocsGPT CVE-2026-91201 (cyberattack.ai analysis) | FULL (as extracted) | 0–108 |
| 8h | CleverTap Web SDK (Snyk page) | FULL (as extracted) | 0–53 |

Totals: **13 FULL** (incl. §1 conference paper and §2 main body within their
PARTIAL parents), **5 FULL (as extracted)**, 1 FULL\*, 2 PARTIAL (the two Fett
appendix sets), 1 UNVERIFIED. No source was read at SEARCH level only this
session except the #1897443 snippet noted in §7g, which was not relied on.

### Patterns added

**33 new patterns, K-700–K-732**, all category `technique`, status
`CONFIRMED`, version 1, `evidenceIds: ["docs/research/round5-harvest.md"]`,
reviewer `round5-harvest §N: <source>`, createdAt `2026-12-09`:

| Range | Source | Count |
|-------|--------|-------|
| K-700–K-708 | Fett et al. 2016 (§1) | 9 |
| K-709–K-710 | Fett et al. 2017 (§2) | 2 |
| K-711–K-718 | Luo et al. 2026 (§3) | 8 |
| K-719 | RFC 10027 refs tail (§4) | 1 |
| K-720–K-722 | Fett 2025 DC-API blog (§6) | 3 |
| K-723 | PlayStation #826394 (§7e) | 1 |
| K-724 | DocsGPT CVE-2026-91201 (§8g) | 1 |
| K-725 | Marketo #207042 (§7f) | 1 |
| K-726 | Jetpack #2371019 (§7c) | 1 |
| K-727–K-728 | Chess.com XENOPS (§8c) | 2 |
| K-729–K-730 | Sammouda 2026 (§8e) | 2 |
| K-731 | Abdallah 2026 (§8a) | 1 |
| K-732 | CleverTap Web SDK (§8h) | 1 |

Knowledge store after the merge: 538 + 33 = **571 items**, highest K-732.

### Duplicates skipped (not added, noted per section)

- #129873 → K-682; #231053 → K-684; #499030 → K-484; #2371019 core →
  K-141; #381356 → K-683; #1897443 → K-255.
- foorw1nner `includes()` → K-118 / K-136; `location.href` sink → K-289.
- deniz.in sequential `payloadId` → K-310.
- Proctorio `fromWebsite` → K-485; extension content-script bridge → K-374.
- Chess.com sanitizer restore → K-299; flag-gated fix → K-301.
- Sammouda trusted-origin XSS / unsanitized third-party payload → K-141 / K-277.
- CleverTap `includes()` → K-118 / K-136.
- Draft -01 COAT/CORF/COSF/audience/single-aud/context-id/assertion-endpoints
  → K-351 / K-352 / K-556–K-567 / K-624 / K-627.
- Luo 2026 COSF/COAT/OASIS/connection-tuple/post-redirect-pitfall/ineffective-
  defences/guessable-ID/login-CSRF/cross-tenant/D1–D3/MCP → K-560 / K-565 /
  K-566 / K-672–K-681.
- Fett 2016 307 / mix-up / `iss` / FKS model → K-531 / K-228 / K-350 / K-534 /
  K-535 / K-543 / K-563 / K-119.
- Fett 2017 mix-up / 307 / Referrer-Policy / bracket-param → K-228 / K-531 /
  K-133 / K-260.
- RFC 10027 §6 mitigations → K-650–K-657.

### Corrections

- Round 4's note that the arxiv PDF of Fett 2016 truncates at 1,335 lines is
  confirmed — but the Stuttgart conference PDF (1,699 lines) and the arXiv
  HTML version (8,212 lines) both carry the full text, so the tails were
  readable after all. Future rounds: prefer the HTML version for long
  arXiv papers when the PDF extraction truncates.
- The store already contains -03-revision patterns for the BCP update draft
  (K-351/K-352, K-556–K-567, K-624–K-627); the -01 draft read here is an
  earlier revision of the same document, not a new source family.

### Remains unread for round 6

- HackerOne #1897443 — fetch failed in round 4; **do NOT retry** (standing
  runtime instruction). Pattern already in store as K-255.
- Fett et al. 2016 tech report — Appendix B (generic web model, HTML
  3247–3753), Appendix C (message/data formats, 3753–4166), Appendix D
  (browser model, 4166–5356), Appendix E tail (RP/IdP algorithms + scripts,
  5728–6955), Appendix G tail (proof, 7341–8212).
- Fett et al. 2017 — references tail 1610–1794; Appendix B (FKS model,
  2210–~3000), C, D, E, Appendix F tail (Algorithms 18–23, 4993–5884),
  Appendices G–I (web-attacker model, property definitions, proof).
- Sammouda 2026 — timeline tail, lines 531–545 (trivial).
- HackerOne pagination leads surfaced in similar-findings tables, not opened:
  #207170 (Slack xoxs-tokens), #387279 (Shopify app messaging hijack),
  #746186 (Bumble authorization-URL leak), #603764 (Upserve postMessage),
  #646505 / #662083 (Shopify.API remoteRedirect / pushState), #423218
  (Shopify checkout sandbox), #1758132 (Khan Academy), #475442 (Rockstar),
  #1004833 (Informatica); #398054 original report (only the #499030 bypass
  summary was read); #381192 attachments (`ssl_server.py`,
  `exploit_preview.html`).
- Cross-reference leads from Luo 2026 / the BCP draft, not opened: DISTINCT
  2022 (Jannett et al., dual-window SSO in-browser communications); Jannett
  et al. 2024 SoK SSO-MONITOR; Bisegna et al. 2024 "CSRFing the SSO waves";
  Luo et al. Black Hat USA 2024 "One Hack to Rule Them All" and Black Hat
  USA 2025 "Back to the Future"; Arcade COAT blog; n8n PR #11593;
  draft-ietf-oauth-cross-device-security-15; draft-ietf-oauth-rfc7523bis-05;
  draft-ietf-oauth-browser-based-apps; MCP SEP-1036 URL-mode elicitation.
- BCP update draft — check for a -04/-05 revision of
  draft-ietf-oauth-security-topics-update (store holds -03 items; this round
  read -01).
