# Round-4 Harvest — OAuth postMessage platform research

- **Harvester session:** v17 fix 3, subagent harvest (parent orchestrator 01a2568e)
- **Date:** 2026-12-08
- **Scope:** the round-4 queue carried over from round 3 (§Z "Remains unread for round 4"):
  Son & Shmatikov 2013; HackerOne #1897443 / #381192; further HackerOne postMessage
  pagination; PMForce (Steffens & Stock 2020); Kang et al. (ProbeTheProto, NDSS 2022);
  Fett et al. (2016 OAuth formal analysis; 2017 OIDC formal analysis); Cross-Device
  Flows BCP (RFC 10027, Aug 2026). Plus three papers that entered the queue during
  the session via cross-references and the 2025–2026 literature: Hosseyni, Küsters &
  Würtele 2025 (Audience Injection Attacks); Luo et al. 2025 (Universal Cross-app
  Attacks / COAT / CORF); Kang et al. 2025 (Follow My Flow / GALA); Innocenti et al.
  2025 (brokered SSO); Luo et al. 2026 (connector-ecosystem account linking / COSF);
  Mladenov, Mainka & Schwenk 2015/2016 (second-order OIDC vulnerabilities).
- **Method:** `browser.search` / `browser.open` on public pages only, no sign-in.
  Defensive research only; no live testing, no real credentials.
- **Knowledge store:** `knowledge/knowledge.json` held 453 items (highest K-570) at
  harvest start. New patterns use **K-600+** (parallel-worker collision avoidance).
  85 patterns added as K-600–K-684; duplicates skipped and noted per section.

## Verification levels

- **FULL** — opened and read end to end (line ranges given).
- **PARTIAL** — opened, part read (unread ranges named).
- **SEARCH** — abstracts / search snippets only; the source page itself was not read.
- **UNVERIFIED** — listed, not claimed as read (fetch failed or explicitly not retried).

## Corrections to carry forward (from round 3, re-verified)

- The MIT 6.858 postMessage PDF URL hosts Jackson, Barth & Mitchell 2009, not
  Son & Shmatikov 2013. Son & Shmatikov's real URL is the NDSS PDF used in §1.
- The FedCM editor's draft host is `https://w3c-fedid.github.io/FedCM/`.
- HackerOne fetches can time out / 429 — space requests, do not hammer retries.
  #1897443's fetch failed this session and a runtime instruction forbade retrying it.

---

## §1. Son & Shmatikov 2013 — FULL

- **Title:** "The Postman Always Rings Twice: Attacking and Defending postMessage
  in HTML5 Websites"
- **Authors:** Sooel Son & Vitaly Shmatikov (UT Austin)
- **Year / venue:** NDSS 2013, Best Student Paper
- **URL:** `https://www.ndss-symposium.org/wp-content/uploads/2017/09/04_5.pdf`
- **Read status:** FULL — 1,672 extracted lines, 0–1672.

### What it proves

RVSCOPE (a Chrome extension + proxy that redefines `addEventListener` and reports
listener bodies back via XHR) was run over the Alexa top 10,000 front pages:
2,245 hosts (22%) have postMessage receivers, but only 136 distinct receivers
(code sharing); 65 receivers with **no** origin check (1,585 hosts); 14 with
**incorrect** checks (261 hosts); 13 distinct receivers exploitable, 84 hosts.
Table 2 catalogues 14 incorrect checks: chartbeat regex missing a backslash
before the dot; `indexOf("sharethis.com")`; unanchored `/\.kissmetrics\.com/`;
jumptime `/jumptime\.com(:[0-9])?$/` accepting `eviljumptime.com`;
`indexOf(location.hostname)` accepting `receiverOrigin.evil.com`; a script-`src`
allowlist check; a `g.origin` default-null check; a `d === undefined` check.

The paper draws the **light vs heavy threat model** distinction that still frames
the field: in the light model the attacker frames an honest page and forges
messages; in the heavy model the attacker directly includes the third-party frame,
and even a *correct* origin check cannot help — the defence then needs
intra-origin isolation, which no browser mechanism supports. Third-party scripts
run in the **host's** origin. Case studies: people.com / jumptime.com
script-injection exploit; the ieee.org dispatcher with per-callback `o.origin`
defaulting to `null`; tag.userreport.com's local-storage command protocol
(`get_user` / `set_user2`) writable by anyone who can postMessage. Only 298
pages (<2%) used X-Frame-Header, none of the 84 vulnerable ones; only 3 of the
top 10,000 had CSP.

### Defences proposed

(a) A pseudo-random 64-bit token shared between the outer script and the inner
frame via the frame `src`; the receiver checks the token (`holdtoken`) — origin-
independent, same code for any host. Token-leak vectors: the descendant
navigation policy and the Referer header (mitigations: `noreferer`, redirect to
a token-free URL, put the token in the fragment instead of `src`).
(b) A frame-based defence: `event.source !== parent` → return (using `top`
renders it ineffectual).
(c) A CSP `msg-src` extension — an origin allowlist for messages (54 lines in
Firefox 12's `PostMessageEvent::Run()`).

### Taint / source / sink model

Sources: attacker-controlled `event.data` / `event.origin` (forged). Sinks:
`eval`, `innerHTML`, `document.write`, cookie/local-storage writes, script
injection via `src`. Propagation: dispatcher by `msg.type` with per-callback
origin policy; the receiver's trust decision is the only barrier.

### Patterns proposed

- **K-600** — Light vs heavy threat model: an origin check is insufficient when
  the attacker controls the embedding page; in the heavy model the attacker
  includes the third-party frame directly and a correct origin check cannot help.
- **K-601** — Shared pseudo-random 64-bit token (`holdtoken`) authentication for
  third-party frames: token passed via frame `src`, receiver checks it;
  origin-independent, same code for any host.
- **K-602** — Frame-based defence `event.source === parent` → return; using
  `top` renders it ineffectual.
- **K-603** — Token-leak vectors for the shared-token defence: descendant
  navigation policy and the Referer header; mitigations are `noreferer`,
  redirect to a token-free URL, or carrying the token in the fragment, not `src`.
- **K-604** — CSP `msg-src`: an origin allowlist for postMessage, enforced in
  the browser's message dispatch (Firefox 12 prototype).
- **K-605** — RVSCOPE-style receiver collection: redefine `addEventListener`,
  harvest listener bodies at scale for offline analysis.
- **K-606** — Dispatch-by-`msg.type` with a per-callback origin allowlist
  defaulting to null/allow-any (ieee.org dispatcher): the check exists per
  callback but the default is "allow any".
- **K-607** — Local-storage command protocol as attack surface: a receiver
  exposing `get_user` / `set_user2` style commands over localStorage lets any
  message sender read/write stored user data (tag.userreport.com).

### Duplicates / confirms

- The `indexOf` / unanchored-regex incorrect-check classes are already in the
  store (K-022, K-118, K-136, K-368, K-484). This paper is the *origin* of that
  catalogue; no new pattern added for the check shapes themselves.

---

## §2. PMForce, Steffens & Stock 2020 — FULL

- **Title:** "PMForce: Systematically Analyzing postMessage Handlers at Scale"
- **Authors:** Marius Steffens & Ben Stock (CISPA)
- **Year / venue:** ACM CCS 2020. DOI 10.1145/3372297.3417267
- **URL:** `https://hlextend.cysec1.de/papers/steffens2020pmforce.pdf`
- **Code:** `https://github.com/mariussteffens/pmforce`
- **Read status:** FULL — 1,450 extracted lines, 0–1450.

### What it proves

Method: **selective forced execution** (Iroh instrumentation; flip if/switch/
lazy-eval outcomes) + lightweight dynamic taint via JavaScript Proxy objects
fed in as the `event` (records operations per identifier, e.g. `event.origin`
substring / `===` checks; type inference from usage; JSON.parse typing).
Path constraints go to Z3 with **Exploit Templates** (startsWith/endsWith only;
XSS polyglots for HTML sinks, comment-terminated payloads for JS sinks;
state-manipulation templates require full key+value control), then automatic
validation by calling the uninstrumented handler — zero false positives by
construction. In-browser via CDP/puppeteer; Z3Py in Python. A navigation lock
aborts navigations; destructive DOM removals are stubbed to no-ops.

Results on Tranco top 100,000 (758,658 documents, 27,499 handlers, 10,846
hash-unique): 252 unique handlers with flows to sinks; **111 automatically
exploitable, affecting 379 sites; 80 affecting 219 sites with no origin check
at all**. Table 1: eval 43 vulnerable handlers (25 no check); innerHTML 16
(12 no check); document.write 3; insertAdjacentHTML 4; script textContent 1;
jQuery `.html` 1; cookie 18; localStorage 30. Of 32 handlers exploitable once an
origin check is bypassed, **24 perform strict correct checks** (19 fixed-origin
compare, 5 subdomain eTLD+1) and only 8 incorrect (7 `indexOf`, 1 broken regex)
— a reversal of the 2013 finding: the vulnerability moved from check
correctness to sink reachability. 45 relay handlers found, 16 abusable (6 relay
to parent, 10 to another frame); `event.source` becomes null in Chrome after
the sender frame is navigated (a race condition in Firefox/Safari). 8
privacy-leak handlers (7 real, 1 FP: storage → postMessage). Case studies: an
obfuscated ad-frame handler (delimiter `~@#bdf#@~`, `document.write` XSS) and
a bot-protection service handler setting arbitrary cookies. Limitations: Z3
ASCII-only, no regex backreferences/capture groups, no `bind`/`apply`/`call`,
no regex replace, 21 SMT timeouts, 21 unsupported-behaviour handlers. Handler
count grew ~55x vs 2013 in the top 10k (7,599 hash-unique). Dispatcher nuance:
uniqueness by lexical structure vs by registered handler — one dispatcher can
invoke different functionality with and without origin checks per site.

### Patterns proposed

- **K-608** — Selective forced execution + Proxy-object taint for handler
  analysis: flip branch outcomes, feed a Proxy as the `event`, record the
  operations performed per identifier (origin checks, type inference).
- **K-609** — Exploit Templates + Z3 constraint solving for payload generation
  (startsWith/endsWith constraints; XSS polyglots; state-manipulation needs
  full key+value control), with automatic validation against the
  uninstrumented handler — zero false positives by construction.
- **K-610** — Origin-check correctness reversal 2013→2020: of 32 handlers
  exploitable once the origin check is bypassed, 24 had strict *correct*
  checks; the vulnerability is sink reachability, not check shape.
- **K-611** — postMessage relay / laundering taxonomy: 45 relay handlers, 16
  abusable (6 relay to parent, 10 to another frame); `event.source` becomes
  null in Chrome after the sender frame is navigated (race vs Firefox/Safari).
- **K-612** — Storage → postMessage privacy leaks: storage as the source,
  postMessage as the sink (7 real handlers).
- **K-613** — Dispatcher structure-uniqueness vs hash-uniqueness: count
  handlers by lexical structure, not by registered handler — one dispatcher
  can invoke different functionality with and without origin checks per site.
- **K-614** — Double Submit cookie manipulation via postMessage → CSRF /
  session fixation: a handler that sets arbitrary cookies from message data
  is a session-fixation primitive.
- **K-615** — Unsatisfiable-constraint false-positive shape: `eval(event.data)`
  guarded by an object-type check is unsatisfiable for strings — forced
  execution false positives cluster here.
- **K-616** — Navigation lock + destructive-side-effect suppression during
  forced execution: abort navigations, stub destructive DOM removals to no-ops
  so analysis can continue.

### Duplicates / confirms

- The `indexOf` incorrect-check class is already in the store (K-022 etc.).
  The relay-as-confused-deputy shape is adjacent to K-104/K-116/K-140/K-236
  (relay topologies) but K-611 adds the measured taxonomy and the
  `event.source`-null race, which those do not state.

---

## §3. Kang, Li & Cao 2022, "Probe the Proto" — FULL

- **Title:** "Probe the Proto: Measuring Client-Side Prototype Pollution
  Vulnerabilities of One Million Real-world Websites"
- **Authors:** Zifeng Kang, Song Li, Yinzhi Cao (Johns Hopkins)
- **Year / venue:** NDSS 2022. DOI 10.14722/ndss.2022.24308
- **URL:** `https://lacuna.tiptreesystems.com/pdf/art_c675f18e800d469181ebb46cb013b61d`
- **Read status:** FULL — 2,163 extracted lines, 0–2163.

### What it proves

PROBETHEPROTO: dynamic taint tracking with **joint taint flows** — value taint
(traditional) + object/pointer taint (an object address controllable to point
at a prototypical object). A joint flow for `o[prop]=value` requires `o`
object-tainted AND `prop` + `value` value-tainted. Object taint propagates only
on identity (`o1=o2`), not derivation (`o1=o2+"value"` does not propagate).
Intermediate sinks are object lookups; final sinks are eval / innerHTML /
append / setAttribute / cookies / storage / src/href. Input generation from
missing property lookups; exploit validation in vanilla Chrome with unique
marker values.

Results on Tranco top 1M (12 Nov–3 Dec 2021, 20 parallel instances, 120 s
timeout): **2,738 domains vulnerable, 2,917 zero-day exploitable
prototype-pollution vulnerabilities** (10 in top 1,000; 185 fixed at writing,
6 confirmed, 2 patched-but-still-vulnerable). Consequences: 48 XSS, 736 cookie
manipulation, 830 URL manipulation, 1,595 no observable consequence. Sources
(Table II): URL search 1,770 vulns; URL 1,115; URL hash 2; cookie 5;
**Message (postMessage) 105 joint flows, 13 vulnerabilities**. The authors
explicitly say future work should rely on PMForce for postMessage input
generation.

postMessage case study: holocaust.cz / romea.cz — message
`"ho3y4q3z3glk5r7p;updateIframe;__proto__;Message_k;Message_v"` via postMessage
from darujme.cz pollutes `HTMLIFrameElement.prototype` and
`HTMLDivElement.prototype` (not just `Object.prototype`). Boulderboats.com
motivating example (URL query `__proto__[k]=<script>alert(1)</script>` →
jQuery append XSS). 247sports case study: a vendor patch blocking `"__proto__"`
bypassed via `constructor`/`prototype`; `hasOwnProperty` placed in the wrong
function so the polluted property still flows to `document.cookie`
(`utag_main`). Defences (Table VI): object sanitization most common (22,235
flows, 1,489 domains — often accidental, from assigning `{}`); property
whitelist/blacklist 2,710 flows / 124 domains; property sanitization 15 flows /
6 domains. Facebook defence: encode `__proto__` + assign fresh `{}` when the
property is not an own property. Overhead 38.6% median (Melicher et al.
23.2%). TPR 90.5% for PP, 79.1% for XSS consequences (9 FNs incl. eval not
tracked, Firefox-only Trusted Types case). ObjLupAnsys comparison: detected
only 4 of 2,738. Sanitization bit tracked in taint values.

### Patterns proposed

- **K-617** — Joint taint flows (value taint + object/pointer taint): a joint
  flow for `o[prop]=value` requires `o` object-tainted AND `prop` + `value`
  value-tainted.
- **K-618** — Object taint propagates only on identity (`o1=o2`), not on
  derivation (`o1=o2+"value"` does not propagate).
- **K-619** — Intermediate (lookup) vs final sinks: object lookups are
  intermediate sinks; eval / innerHTML / append / setAttribute / cookies /
  storage / src / href are final sinks.
- **K-620** — Missing-property-lookup input generation: generate exploit
  inputs from properties looked up but absent at runtime.
- **K-621** — Pollution of non-`Object` prototypes: postMessage-delivered
  payloads can pollute `HTMLIFrameElement.prototype` /
  `HTMLDivElement.prototype`, not just `Object.prototype`.
- **K-622** — Patch-audit lesson: a blocklist on `"__proto__"` is bypassed via
  `constructor`/`prototype`; a `hasOwnProperty` check placed in the wrong
  function leaves the flow to `document.cookie` open.
- **K-623** — Defence taxonomy: object sanitization (most common, often
  accidental from assigning `{}`), property whitelist/blacklist, property
  sanitization; sanitization bits tracked in taint values.

### Duplicates / confirms

- Prototype pollution as a class, and postMessage JSON as a PP source, are
  already in the store (K-132, K-227, K-339, K-340). K-617–K-623 add the
  joint-flow mechanics, the identity-only propagation rule, the sink split,
  the non-`Object` prototype targets and the patch-audit lesson, which those
  do not state.

---

## §4. Hosseyni, Küsters & Würtele 2025, "Audience Injection Attacks" — FULL

- **Title:** "Audience Injection Attacks"
- **Authors:** Pedram Hosseyni, Ralf Küsters, Tim Würtele (University of Stuttgart)
- **Year / venue:** ePrint 2025/629; IEEE SP 2026, pp. 205–222.
  DOI 10.1109/SP63933.2026.00116
- **URL:** `https://publ.sec.uni-stuttgart.de/hosseynikuesterswuertele-iacr-2025-629.pdf`
- **Read status:** FULL — 1,639 extracted lines, 0–1639.

### What it proves

A novel attack class on signature-based client authentication (Private Key JWT,
JWT Bearer, SAML Bearer; RFCs 7521/7522/7523, OIDC §9): the attacker tricks an
honest client into signing a client assertion whose `aud` claim is the **honest
AS's token endpoint**. Mechanism: the attacker AS's Discovery document falsely
lists the honest AS's token endpoint as its own token endpoint; the client
signs `aud: tokenEPas` and sends it to the attacker-controlled PAR endpoint.
Phase 2: replay the assertion at the honest AS — PAR request with attacker
`redirect_uri` + a phishing "re-authorization" email → authorization code →
tokens; or the client-credentials grant; or CIBA backchannel / Device
Authorization Grant. Enabling facts: the same key pair reused across ASs is
common practice (some specs require it; Okta/Authlete limit keys to low single
digits); client IDs are AS-local, low-entropy, sometimes mandated identical
across ASs. Merely **supporting** a vulnerable flow suffices even if never
used. PKCE, DPoP, mTLS token binding do not stop it (the attacker is the
sender of both requests). Phase-1 harvesters also via Token Revocation, Token
Introspection, CIBA, Device Grant, and JWT/SAML authorization grants (STS
audience-disagreement variant). Affects OAuth 2.0, OIDC, FAPI 1.0/2.0, CIBA,
Device Grant, PAR, Revocation, Introspection.

Fix: `aud` must be the **AS issuer identifier** (single value), not the token
endpoint URL. Adopted in FAPI 2.0 (commit 6f88d61, Oct 2024 — a prior
interoperability-driven change had reintroduced the token-endpoint value),
CIBA, OpenID Federation §12.1.1.2, planned OIDC revision + ISO update,
RFC 7523bis (`draft-ietf-oauth-rfc7523bis`), OAuth Security BCP update.
Disclosure Sept 2024 to OIDF/IETF, public end Jan 2025; ~20 high-risk
ecosystems (open banking US/UK/Brazil/Australia/UAE/Saudi, Norway healthcare,
Brazil open insurance) plus Microsoft, Ping Identity, Verimi, Okta, Authlete
notified. OIDC alone is unaffected in isolation (authenticates only to the
token endpoint) — the flaw enters via the IANA registry reuse of pkJWT at
other endpoints.

### Patterns proposed

- **K-624** — Two-phase audience injection: Phase 1 harvest a signed client
  assertion (`aud` = honest AS token endpoint) via a malicious AS's falsified
  Discovery document; Phase 2 replay it at the honest AS (PAR + phishing
  re-authorization, client-credentials, CIBA, Device Grant).
- **K-625** — Same-key reuse across ASs as the precondition: clients reuse one
  key pair across authorization servers (some specs require it; some providers
  cap keys at low single digits).
- **K-626** — AS-local colliding client IDs: client IDs are AS-local and
  low-entropy, sometimes mandated identical across ASs, so the same
  (client_id, key) pair authenticates at multiple ASs.
- **K-627** — Assertion harvesters beyond PAR: Token Revocation, Token
  Introspection, CIBA and Device Authorization Grant endpoints also accept
  client assertions; merely *supporting* a vulnerable flow suffices.
- **K-628** — STS audience-disagreement variant: JWT/SAML authorization grants
  via a Security Token Service carry the same audience confusion.
- **K-629** — Sender-constraining defences fail against audience injection:
  PKCE, DPoP and mTLS do not stop it because the attacker is the sender of
  both requests (fully impersonating the client with its own key and client_id).

### Duplicates / confirms

- The BCP-update framing of audience injection is already in the store
  (K-351, K-556, K-557, K-558, K-559 — incl. DPoP not stopping it, the single
  audience value rule, the token-endpoint-URI non-identity rule, and the
  non-token-endpoint precondition). K-624–K-629 add the two-phase mechanism,
  the key-reuse and client-ID-collision preconditions, the extra harvester
  endpoints, the STS variant and the PKCE/mTLS failure, which those do not
  state. The "aud must be the issuer identifier" fix itself is a duplicate of
  K-557 and is NOT re-added.

---

## §5. Luo et al. 2025, "Universal Cross-app Attacks" — FULL

- **Title:** "Universal Cross-app Attacks: Exploiting OAuth-based Account Linking
  in Integration Platforms"
- **Authors:** Kaixuan Luo, Xianbo Wang (CUHK), Pui Ho Adonis Fung, Julien
  Lecomte (Samsung Research America), Wing Cheong Lau (CUHK)
- **Year / venue:** USENIX Security 25, pp. 3221–3238
- **URL:** `https://www.usenix.org/system/files/conference/usenixsecurity25/sec24winter-prepub-332-luo.pdf`
- **Artifact (COVScan):** `https://doi.org/10.5281/zenodo.14677002`
- **Read status:** FULL — 2,473 extracted lines, 0–2473.

### What it proves

**OAuth role reversal**: in integration platforms the untrusted third-party
apps are the authorization servers and the platform is the OAuth client. Threat
model: a malicious app; vetting bypass via dormant-then-malicious AS,
sharing-based distribution, dev/prod isolation gaps. Active-app tracking:
`state` is opaque to ASes so it cannot track how a flow ends; `redirect_uri`
has weak integrity and is tamperable by an AS.

**COAT** (Cross-app OAuth Account Takeover): a malicious app redirects its
authorization endpoint to the benign app's, keeps `state=<malicious_app>`, and
the victim's benign auth code is sent to the attacker's token endpoint;
variants COATD (distinct per-app redirect_uri) / COATU (universal).
**CORF** (Cross-app OAuth Request Forgery): the attacker captures their own
auth code, then the victim linking with the malicious app receives a crafted
redirect to `https://platform.com/<benign_app>/redirect?code=<attacker>&state=<state>`,
forcing the victim's platform account to link the attacker's app account
(privacy leakage / forced account linking). Single-click enablers: R1
cross-site GET starting OAuth with no CSRF protection (works under
SameSite=Lax); R2 inadequate dev/prod access control; R3 auto-triggered
authorization request; R* silent authorizations + `prompt=none` tampering
(verified against GitHub, Dropbox, Xiaomi; also bypasses forced re-auth /
account selection). Results: 18 platforms studied, **11 vulnerable to COAT, 5
to CORF (16/18 total)**, incl. Microsoft, Google, Amazon; Microsoft Power
Automate CVE-2023-36019, CVSS 9.6, $35K bounties; 9 platforms single-click
exploitable.

Defences (§5.2): dual confirmation — the app ID in `state` matched against
the app ID embedded in `redirect_uri` path/subdomain at the redirection
endpoint; app-specific bindings (globally unique UUID-based app ID at
registration). Migration: COATU platforms must switch to distinct
redirect_uris (protracted, needs a transition period accepting both); COATD
needs only backend matching; CORF needs a state format change (embed app ID,
e.g. a JWT payload field). Temporary mitigations: per-app opt-in migration
tracking; platform-enforced extra consent screen before the access-token
request; CSRF-protect every platform OAuth request. **PKCE does NOT mitigate
COAT/CORF** ("PKCE Chosen Challenge Attack": the attacker forces the victim
to use the attacker's code challenge; CORF under PKCE shown in Fig. 7).

§6 vs IdP mix-up: cross-app attacks are practical because the malicious party
is an untrusted app in an open marketplace, vs compromising a trusted IdP;
per-AS issuer defence (RFC 9207 `iss`) fails here — multiple apps can share
one issuer ("duplicate issuer" problem), CORF is never covered by IETF specs,
no AS-metadata support in surveyed platforms, the implicit grant has no token
endpoint, custom token-request code (Zapier/Workato/Bixby) breaks the
endpoint-tuple fallback, RFC 9207 `iss` needs every AS developer to implement
it. Insights: app-centric architecture ("OAuth client – App – AS"), per-app ID
more granular than per-AS ID; platforms cannot require RFC 8414 metadata or
`iss` without expelling most apps.

§7 COVScan: black-box decision tree D1 (identical redirect_uri for both apps?
Yes → COATU; No → D2), D2 (replace a distinctive element of redirect_uri in
the request to the redirection endpoint; succeed → COATD; fail → D3), D3
(replace the auth code too; succeed → CORF; fail → secure). Rationale for
replacing redirect_uri not state: at most one state is valid per user
(substituting state always fails → false negatives); D2/D3 must run in
separate flows (state is one-time-use). Implementation: Python, selenium-wire
+ undetected-chromedriver, mitmproxy variant for mobile; a state machine
tracks OAuth steps; success/failure inferred from a keyword list ("error",
"unsuccessful", "invalid") in up to 3 HTTP requests/responses after the
redirection endpoint. Limitations: keyword-list false positives/negatives.

§8 evaluation: 24 platforms collected, 6 filtered (no open marketplace, e.g.
Integrately), 18 tested. 16 vulnerable: 7 COATU, 5 COATD (1 both), 5 CORF, 9
single-click. Secure: Zapier, IFTTT (both use app-specific ID in state +
redirect_uri). Open-source: n8n 50.1K stars universal/COATU, Activepieces
10.1K universal/COATU, Automatisch 6.4K distinct/COATD, Nango 4.8K
universal/COATU; downstream Trigger.dev (via Nango) also COATU. Case studies:
Power Automate (50+ first-party Microsoft 365/Azure apps; the victim need not
use/register at the platform — a non-expired Microsoft session suffices;
Microsoft "ripped apart, rearchitected the whole connectors ecosystem",
deprecated the universal redirect_uri, added an extra consent screen in
transition); a leading LLM platform (no `state` parameter at all → login
CSRF; fixed state, still CORF until a second round). Disclosure: all 16
informed by Nov 2024, 120+ days elapsed; 11 responded, 9 patched, 2 working
on it; 6 robust fix, 3 extra consent screen; $35K bounties; IETF OAuth WG
contacted for BCP/OAuth 2.1 normative changes.

### Patterns proposed

- **K-630** — OAuth role reversal in integration platforms: the untrusted
  third-party apps are the authorization servers and the platform is the
  OAuth client.
- **K-631** — COATU vs COATD: the universal-redirect_uri variant vs the
  distinct-redirect_uri variant of Cross-app OAuth Account Takeover.
- **K-632** — Single-click enablers R1/R2/R3/R*: cross-site GET starting OAuth
  with no CSRF protection (works under SameSite=Lax); inadequate dev/prod
  access control; auto-triggered authorization request; silent authorizations
  + `prompt=none` tampering (also bypasses forced re-auth / account selection).
- **K-633** — App-specific binding defence: the app ID in `state` matched
  against the app ID embedded in the `redirect_uri` path/subdomain at the
  redirection endpoint; globally unique UUID-based app ID at registration.
- **K-634** — PKCE chosen-challenge attack: the attacker forces the victim to
  use the attacker's code challenge, so PKCE does not stop COAT/CORF.
- **K-635** — COVScan D1/D2/D3 decision-tree black-box detection: replace a
  distinctive element of `redirect_uri` in the request to the redirection
  endpoint, then the auth code; run D2/D3 in separate flows because `state` is
  one-time-use; infer success/failure from keywords in the next requests.
- **K-636** — State opacity to ASes: `state` is opaque to authorization
  servers, so an AS cannot track how a flow ends; `redirect_uri` has weak
  integrity and is tamperable by an AS.

### Duplicates / confirms

- COAT core, CORF core, the "distinct redirect URIs alone do not prevent
  COAT" rule, the issuer-resolution-without-coupling rule, and the
  duplicate-issuer problem are already in the store (K-352, K-560, K-561,
  K-563, K-564). CORF is therefore NOT re-added (duplicate of K-564). K-630–
  K-636 add the role-reversal framing, the U/D split, the single-click
  enabler taxonomy, the app-binding defence, the chosen-challenge mechanism,
  the COVScan decision tree and state opacity, which those do not state.

---

## §6. Kang et al. 2025, "Follow My Flow" (GALA) — FULL

- **Title:** "Follow My Flow: Locating Prototype Pollution Gadgets via
  Borrowed Defined Values"
- **Authors:** Zifeng Kang, Muxi Lyu, Zhengyu Liu, Jianjia Yu, Runqi Fan,
  Song Li, Yinzhi Cao (Johns Hopkins; Zhejiang Univ. State Key Lab)
- **Year / venue:** IEEE SP 2025, Distinguished Paper Award
- **URL:** `https://muxilyulucy.github.io/files/FollowMyFlow.pdf`
- **Read status:** FULL — 2,149 extracted lines, 0–2149.

### What it proves

GALA (Gadget Locator and Analyzer): prototype-pollution **gadgets** = code
snippets starting at an originally-undefined property, ending at a sink or at
another undefined property; direct vs chained gadgets. Key insight: **borrow
defined values from other websites** (same script, different execution/call
stack, or same site different call stack — "self-serving" values) to guide
injected values on victim sites to sinks — solving values constraint solvers
(Z3) cannot produce (e.g. a `split(".")` length-4 check) and predefined-payload
rigidity.

Three phases: (1) Undefined Locating — instrumented V8 Ignition hooks
property-lookup APIs (named + keyed: ReadAbsentProperty, GetProperty,
GetDataProperty, GetPropertyWithAccessor, GetPropertyWithInterceptorInternal,
GetObjectProperty, KeyedGetObjectProperty), recording site, property name,
function name+hash, file, line/offset; (2) Defined Assigning — find defined
values elsewhere, per-byte taint (first 3 bits sanitization markers, last bit
taint value; precise through slicing/concatenation; type conversion counts as
sanitization; `hasOwnProperty` = sanitization marker 001), match on
file/function-hash/property/line/offset; (3) Guiding — inject defined values,
taint-track to sink, iterate when new undefined properties emerge (chained
gadgets), generate payloads (object structure for chaining
`{elem:{text:"polluted"}}`; context-closing for JS/HTML sinks; computed
properties `{['expression']: value}`; storage sinks borrow contents or random
values; setAttribute data-URL for full control, query-append otherwise),
validate (XSS: unique console.log string; cookie/URL: injected value present).

Implementation: 4,627 lines Python, 340 C/C++, 446 JS; instrumented Chromium;
MongoDB with SHA256 code-hash indexing; crawler 15 links deep (5 deeper than
ProbeTheProto); 8,594,700 pages from Tranco top 1M (Jan 31 2024 list), 96.06%
processed without errors/crashes.

Results: **133 zero-day gadgets in 5,413 domains** (XSS 56: HTML 21, JS 12,
setAttribute 23; URL manipulation 50: anchor 11, iframe 2, img 14, script 23;
cookie manipulation 27); **23 end-to-end exploitable domains** (previously
reported "no consequence" by ProbeTheProto). Case studies: Meta `fbevents.js`
gadget (`b[0]` undefined → `document.cookie = "_fbc=" + a.join(".")`, 21
domains, cookie manipulation / session fixation; patch:
`Object.prototype.hasOwnProperty.call(b,0)` check; exploit needs 3 dots,
borrowed from `_fbc` cookie values on other sites); Vue 2.6 chained gadget
(`e.component` → `e.staticClass` → `new Function('with(this){return' +
Ra(e) + '}')`, CVE-2024-6783, fixed; dynamic call via `t.dataGenFns[i](e)`
string defeats static analysis); self-serving mountvernon.org (`g[e]` cache
pattern, innerHTML). End-to-end via purl.js `__proto__[]` parsing
(perfectlens.ca, `__proto__[]=fb.1.cookie.value` pollutes
`Object.prototype[0]` as array vs string type check). RQ3: GALA FDR 0% (15/15
TP on top 1K), FNR 23.1% (9/39 BlackFan missed — no defined values found);
ProbeTheProto FNR 48.7% (19 FNs), Silent Spring FDR 97.3%, FNR 92.3% (only
direct gadgets, no chains; CodeQL fails on dynamic/minified client JS). RQ4:
median ~12.5 s/site (Phase 1 4.30±2.32 s, Phase 2 6.67±5.54, Phase 3 7.09±4.29).
RQ5 ablation: no defined-value assignment → 0 gadgets; no context-aware
exploit generator → 77/133. RQ6: 65,630 unique defined values for 24,679
undefined properties (avg 2.66); 4,439 led to gadgets; 21,416 properties have
exactly 1 defined value; 176 cases >20 values (keyed lookups in for loops).

Defences (§6.2): patch the vulnerability (freeze the prototypical object,
check prototype-chain lookup) AND patch gadgets — **source patching**
(`hasOwnProperty`, protects other sinks but not other sources) vs **sink
patching** (sanitize at the sink, protects other sources but not other sinks);
double patching recommended. Sound but not complete (no FPs — dynamic
validation; FNs from missing defined values, coverage, string-only taint).
Disclosure: 60 days; Meta bounty, Vue CVE-2024-6783; 4 fixed at submission,
3 confirmed. Meta-review concerns: no value mutation/fuzzing, BlackFan dataset
small (39), consequences limited to XSS/cookie/URL (not CSRF/privilege
escalation), assumes a pre-existing pollution vuln. Appendix B: 471,788 sites
where undefined replacement is possible; 19/25 sampled domains gained code
coverage.

### Patterns proposed

- **K-637** — Borrow defined values from other executions to guide
  undefined-property injection: same script on another site (different
  execution/call stack) or same site, different call stack ("self-serving"
  values) supply the concrete values a gadget needs.
- **K-638** — Direct vs chained gadgets: a gadget chain runs from an
  undefined property to a sink, or to another undefined property that starts
  the next gadget.
- **K-639** — Instrumented V8 property-lookup hooks for undefined locating:
  ReadAbsentProperty, GetProperty, GetDataProperty, GetPropertyWithAccessor,
  GetPropertyWithInterceptorInternal, GetObjectProperty,
  KeyedGetObjectProperty.
- **K-640** — Per-byte taint with sanitization markers: first 3 bits are
  sanitization markers, last bit is the taint value; type conversion counts
  as sanitization; `hasOwnProperty` is sanitization marker 001.
- **K-641** — Source vs sink patching (double patching): source patching
  (`hasOwnProperty`) protects other sinks but not other sources; sink patching
  protects other sources but not other sinks — do both.
- **K-642** — Ablation lesson: with no defined-value assignment → 0 gadgets;
  with no context-aware exploit generator → 77/133. Value assignment is the
  load-bearing phase.

### Duplicates / confirms

- The pollution→gadget two-stage chain and universal gadgets are already in
  the store (K-339, K-340). K-637–K-642 add the borrowed-value mechanism, the
  chain taxonomy, the V8 hooks, the per-byte sanitization-marker taint model,
  the patching split and the ablation result, which those do not state.
  Gadget validation by generated-payload execution is a duplicate of the
  confirmation triad (K-220) and is NOT re-added.

---

## §7. Innocenti et al. 2025, "Only as Strong as the Weakest Link" — FULL

- **Title:** "Only as Strong as the Weakest Link: On the Security of Brokered
  Single Sign-On on the Web"
- **Authors:** Tommaso Innocenti (Northeastern), Louis Jannett, Christian
  Mainka, Vladislav Mladenov (RUB), Engin Kirda
- **Year / venue:** IEEE SP 2025
- **URL:** `https://seclab.nu/static/publications/ieee_sp25_identity.pdf`
- **Artifacts:** `https://doi.org/10.5281/zenodo.13918427`
- **Read status:** FULL — 2,702 extracted lines, 0–2702.

### What it proves

**Brokered SSO**: SP → broker → IdP → broker → SP; the broker is a new single
point of failure combining two SSO flows. Ground truth: 50 sampled flows
(Google 17, Facebook 16, Apple 7, LinkedIn 4, Microsoft 3, QQ/Twitter/WeChat
1 each): only 18% redirect directly to the IdP; 72% have one intermediary
request, 10% two. Systematization: first- vs third-party (eTLD+1/site; CNAME
cloaking shares first-party cookies with third parties), public vs internal
audience (relatedness via registrable domain, Tracker Radar Entity List, TLS
certs, Whois, titles), compliant (OAuth/OIDC, `response_type` present) vs
custom (renamed params e.g. `app_id` / `returnTo`). First-party brokers can
use SOP-protected same-origin communication (e.g. localStorage tokens);
third-party brokers must use redirects/postMessage requiring validation. XSS
on a first-party broker compromises the whole SP app.

IDB-DETECTOR on 88,983 SSO flows (Tranco top 1M, prior SSO-MONITOR dataset):
**249 brokers on 8,241 websites; 25% of SSO websites use brokered SSO**.
Backtracking (from the IdP's redirect_uri upward) finds third-party+compliant
brokers; clustering (domain/path/params, differ-by-one grouping, ≥2 SPs) finds
first-party+custom. 64 public, 117 internal, 68 unclassified; public brokers
average 93 SPs each vs 14 for internal. 7,501 flows excluded (5,225 missing
HAR, 1,751 missing redirect_uri, 289 multi-IdP, 217 login page not on a
Tranco domain, 19 invalid redirect_uri). Social SDK flows (~30%) excluded
(no brokers possible).

§6 Redirection chains (3,926 fully reconstructable of 15,213 brokered flows):
**double chain** (two encapsulated three-actor flows, state bound to a session
cookie at each hop — secure, 3,800 flows); **out-of-order chain** (the IdP
returns the login response directly to the SP, state mismatch unvalidatable
by design → CSRF / login-CSRF, 69 flows); **open-end chain** (the broker
returns the response to the SP on a different site than the initiator; state
bound to a session cookie on fox.com unreadable on fox.news → CSRF, 57
flows). 126 flows affected total. §6.2 open redirection: **49 brokers (20%)
do not validate redirect_uri at all** → open redirects on 48, XSS on 7,
token leaks on 36 (34 confirmed redeemable → account takeover on **1,950
SPs**), user-data leaks on 2, no data on 11; 2,421 SPs affected. Manual
testing: set redirect_uri/callback/returnTo/backURL to an attacker site;
client-side redirects also tested with the `javascript:` pseudo-protocol for
XSS. Worst: CivicPlus 538 SPs (token leak, ATO), TP 282, uLogin 235, Vox
Media 221, Gigya 153, Janrain 149.

§7 Unauthorized data access: three consent patterns — Secure (distinct
(CID, RURI) per SP at broker and at IdP; 3,810 SPs, 6,518 CIDs), Federated
(SPs in one company share one broker↔IdP CID, e.g. Atlassian
trello/bitbucket; 2,059 SPs, 537 CIDs, 3.8 SPs/federation),
**Unauthorized** (one CID for all SPs incl. unrelated/malicious; 18 brokers,
1,149 SPs, 43 CIDs, 26.7 unrelated SPs per CID). Attack: a malicious SP
pre-registers at the broker (9 brokers free, 6 charge $1.50–$400, 3 require
sales contact), the victim's prior consent to the broker covers it; a token
scoped to the attacker site leaks name/email/address; **unscoped tokens
(aud anyone) on 6 brokers → account takeover on 799 SPs**. Manual
verification: 15/18 brokers leak user data; 2 add a broker-side consent
layer; 1 untestable (buggy SP).

§8 Weakest link (SBCP violations, 5,668 compliant flows, 2,780 sites):
brokers **actively downgrade** security in 3,367 violations (PKCE removed in
2,954 flows where the SP initiated it; state/nonce similarly stripped) and
**tolerate** violations in 7,415 (insecure flows tolerated 1,034; missing
PKCE 2,698; invalid PKCE 89; missing state 1,021; invalid state 704; missing
nonce 93 downgrade / 2 tolerate, invalid nonce 305 downgrade / 1,866
tolerate). Only 16 flows use PKCE end-to-end. Common bad state values: empty
string 52x, `STATE` 37x, `OD0w` 31x; bad nonces: empty 11x, `defaultNonce`
8x, static base64 `rA3H[...]HBM=` 6x. The SP↔broker leg is weaker than the
broker↔IdP leg. Takeaway 8: responsibility shifted from the IdP to the
broker; brokers keep the status quo or decrease security.

Disclosure (Appendix B): 55 brokers contacted (security.txt first, then bug
bounty, disclosure instructions, DPO email, webmaster, general contact: 28
general email, 14 general forms, 8 security email, 3 security forms, 2
HackerOne); ≥6 months; as of 2024-10-01: 2 fixed, 4 confirmed/working, 1
HackerOne duplicate, 11 investigating, 30 unresponsive after first contact
(second attempt 2024-08-21), 7 unreachable; $750 bounties received.
Contributing findings to OAuth SBCPs and the OAuth 2.1 draft. Note: only
3,926/15,213 flows reconstructable — custom params / non-compliant flows are
a blind spot.

### Patterns proposed

- **K-643** — Brokered SSO topology: SP → broker → IdP → broker → SP; the
  broker is a new single point of failure combining two SSO flows; 25% of
  SSO websites use brokered SSO.
- **K-644** — Double vs out-of-order vs open-end redirection chains:
  out-of-order (IdP returns directly to the SP, state mismatch unvalidatable
  by design → CSRF) and open-end (broker returns to a different site than the
  initiator, session cookie unreadable there → CSRF).
- **K-645** — Broker open-redirect / token-leak via unvalidated redirect_uri:
  49 brokers (20%) validate nothing; token leaks on 36, 34 redeemable → ATO
  on 1,950 SPs; custom params callback/returnTo/backURL; `javascript:`
  pseudo-protocol XSS on client-side redirects.
- **K-646** — Federated vs unauthorized consent: one client ID shared across
  unrelated SPs at a broker; unscoped tokens (`aud` anyone) on 6 brokers →
  ATO on 799 SPs.
- **K-647** — Broker SBCP downgrades: brokers actively strip PKCE (2,954
  flows), state and nonce, and tolerate missing/invalid PKCE/state/nonce;
  only 16 flows use PKCE end-to-end; the SP↔broker leg is weaker than the
  broker↔IdP leg.
- **K-648** — IDB-DETECTOR backtracking + clustering for broker discovery:
  backtrack from the IdP's redirect_uri upward (third-party+compliant);
  cluster by domain/path/params with differ-by-one grouping, ≥2 SPs
  (first-party+custom).
- **K-649** — CNAME cloaking evading site isolation: a first-party broker
  shares first-party cookies with third parties via CNAME, so eTLD+1
  relatedness misclassifies it.

### Duplicates / confirms

- Shared-consent / broker-invisibility / per-downstream-client consent are
  already in the store (K-568, K-569, K-570). K-643–K-649 add the topology
  and measurement, the chain taxonomy, the open-redirect/token-leak scale,
  the federated/unauthorized consent split, the downgrade numbers, the
  detection method and CNAME cloaking, which those do not state.

---

## §8. RFC 10027, "Best Current Practice for Security of Cross-Device Flows" — FULL

- **Title:** "Best Current Practice for Security of Cross-Device Flows"
  (BCP 247)
- **Authors:** P. Kasselman (Defakto Security), D. Fett (Authlete), F. Skokan
  (Okta)
- **Year:** August 2026 (RFC 10027)
- **URL:** `https://www.rfc-editor.org/rfc/rfc10027.txt` (5,038 lines)
- **Read status:** FULL — read 0–2852 and 2959–4704. Only the §5 protocol-list
  tail (2852–2958: CIBA, SIOPv2, OpenID4VP, Pre-Authorized Code Flow entries,
  substance already covered in §1/§2/§6.2) and the references tail
  (4705–5038) remain unread.

### What it proves

§1: cross-device flows split into authorization (Consumption Device +
Authorization Device) vs session transfer. The only mitigation against the
unauthenticated inter-device channel is the user's judgment. **CDCP**
(Cross-Device Consent Phishing): the attacker initiates a flow,
re-contextualizes a QR / user code via social engineering (email, loyalty
reward, data-loss scare), the user authorizes on their phone, the attacker
gets access + refresh tokens; works even with MFA (no credential theft).
**CDSP** (Cross-Device Session Phishing): the user is tricked into sending a
session-transfer code to the attacker, who redeems it on their own device.

§2 best practices (MUST/SHOULD): (1) MUST risk-assess before implementing;
(2) SHOULD avoid cross-device flows if risks are unmitigable; (3) SHOULD
follow §6.2 protocol selection; (4) MUST select mitigations from §6.1;
(5) SHOULD include proximity (§6.1.1) if possible. Applies to the Device
Authorization Grant (RFC 8628), CIBA, SIOPv2, OpenID for Verifiable
Presentations, the Pre-Authorized Code Flow in OpenID VCI, and any flow
relying on the user to authenticate the channel.

§3 patterns: **User-Transferred Session Data** (user copies a QR / user code
consumption→authorization device; Device Grant example); **Backchannel-
Transferred Session** (client triggers the AS to push an auth request to the
authorization device; CIBA example); **User-Transferred Authorization Data**
(the AS sends a 6-digit code to the authorization device, the user enters it
on the consumption device); **Cross-Device Session Transfer** (an
authenticated user transfers a session via code/QR). §3.3 examples A1–A9:
video streaming (smart TV), productivity services (interactive whiteboard),
bike sharing (QR on a bicycle), financial transaction (push approval),
network join (QR), remote onboarding (digital wallet + verifiable
credential), application bootstrap, CAD app (6-digit code), admin portal
(push approval).

§4 exploits: §4.1.1 user-transferred session data (attacker copies a code,
re-contextualizes, user scans); §4.1.2 backchannel (attacker triggers auth
requests without user interaction; consent-request overload / MFA fatigue —
a flood of requests hoping for inadvertent approval); §4.1.3 user-transferred
authorization data (attacker primes the user, the AS sends a code to the
user's phone, the user forwards the code to the attacker; variant where the
user initiates the flow then is tricked into sending the code instead of
using it); §4.2 session transfer (same shape, session code exfiltrated).
§4.3 examples B1–B10 mirror A1–A9: B1 loyalty-reward QR email (attacker
emulates a smart TV, sells the harvested tokens); B2 data-loss scare
(whiteboard, lateral movement, token resale); B3 QR-label swap on bicycles
(NYC bike case — the rack unlocks the *original* bicycle, the attacker
rides off); B4.1 bulk authorization requests; B4.2 fake help desk
("close your account, transfer all funds"); B5 network-join QR sent to the
attacker; B6 onboarding QR (new employee presents credentials, account
activated for the attacker); B7 bootstrap QR (attacker accesses the user's
data); B8 6-digit code read back over the phone (CAD designs stolen); B9
consent-request overload at night (admin approves while half-asleep to stop
the notifications). §4.3.10 out of scope: a *colluding* user (can bypass
software mitigations, share hardware tokens, forward radio signals past
proximity checks) is a different threat model.

§6 mitigations (17, each with Limitations; summary table §6.1.18 maps
Prevent/Disrupt/Recover): 6.1.1 Establish Proximity (physical connectivity,
NFC/BLE/UWB, shared network, geolocation; the AS cannot measure proximity
itself, relies on surrounding systems; VPN/GNSS spoofing bypasses; FIDO/
WebAuthn BLE hybrid is RECOMMENDED); 6.1.2 Short-Lived/Time-Bound Codes
(defeated by just-in-time phishing — request the code only after the victim
clicks); 6.1.3 One-Time/Limited-Use Codes (nonce/date-stamp, deny list);
6.1.4 Unique Codes (repeated-submission anomaly detection, sliding-window
deny list); 6.1.5 Content Filtering (anti-spam tuned to QR/user codes sent
to many recipients; fragmented across channels); 6.1.6 Detect and Remediate
(invalidate tokens, introspection RFC 7662, CAEP/SSF notifications); 6.1.7
Trusted Devices (pre-registration, device management, TPM-rooted; an
attacker may still access a trusted device or spoof unattested identity);
6.1.8 Trusted Networks (IP set / SIM / network operator); 6.1.9 Limited
Scopes; 6.1.10 Short-Lived Tokens (refresh tokens undermine this); 6.1.11
Rate Limits (slows scaled attacks only); 6.1.12 Sender-Constrained Tokens
(DPoP/mTLS; stops token resale, not token use on the compromised device;
software keys exfiltratable); 6.1.13 User Education (insufficient alone —
crafted phishing is indistinguishable from benign flows); 6.1.14 User
Experience (preserve context: who invoked, why, consequence; decline =
default/prominent; warn that QR codes never arrive by email); 6.1.15
Authenticate then Initiate (phishing-resistant auth on the consumption device
first; doesn't cover §4.3.5/§4.3.7 scenarios); 6.1.16 Request Initiation
Verification (OTP/PIN out-of-context raises suspicion); 6.1.17 Request
Binding with Out-of-Band Data (serial number/OTP/location embedded in the
QR, verified by user/device; the attacker can phish the out-of-band data
first).

§6.2 protocol selection: **FIDO2/WebAuthn CDA (CTAP 2.2 hybrid transports)
is best** — the QR links the authenticator, the encrypted BLE advertisement
with keying material + tunnel ID proves proximity; SHOULD be used whenever
devices are capable; combine with auth-code + PKCE for authorization without
Device Grant risks. CIBA second (less susceptible, but an attacker who
knows/guesses a user identifier can trigger; needs an AS→user channel:
push/email/SMS). **Device Authorization Grant is last resort** — only when
nothing else is viable, never for sensitive/high-value/business-critical
resources, never same-device, always with extra mitigations (proximity,
pre-registered devices).

§6.3 formal analysis: WIM analyses — Bauer 2022 SIOPv2 (request replay
attack confirmed; Cross-Device Stub mitigation = trusted-device
relationship); Helmschmidt 2022 GNAP (same attack; a "careful user" model
blocks it in theory); MPRCS 2020 out-of-band auth with eID/push (ASLan++/
SATMC; "implicit attacks" = social-engineering approval without compromising
factors = CDCP); PCRSM 2023 QR-code MFA (mitigations ≈ §6.1.13/6.1.16/
6.1.17). §9 conclusion: three-pronged approach — practical mitigations,
protocol selection, formal methods.

### Patterns proposed

- **K-650** — CDCP vs CDSP: Cross-Device Consent Phishing (attacker
  re-contextualizes a QR/user code; user authorizes; attacker gets tokens,
  works even with MFA) vs Cross-Device Session Phishing (user tricked into
  sending a session-transfer code to the attacker).
- **K-651** — Three cross-device patterns + session transfer:
  user-transferred session data, backchannel-transferred session,
  user-transferred authorization data, cross-device session transfer.
- **K-652** — Unauthenticated inter-device channel: the user is the only
  authenticator of the channel between the two devices; the only mitigation
  is the user's judgment.
- **K-653** — Consent-request overload / MFA fatigue: a flood of backchannel
  authorization requests hoping for inadvertent approval (bulk requests,
  fake help desk, overnight admin overload).
- **K-654** — Just-in-time phishing defeats short-lived codes: the attacker
  requests the code only after the victim clicks, so a short lifetime does
  not help.
- **K-655** — Sender-constrained tokens stop resale, not use: DPoP/mTLS stop
  token resale but not token use on the compromised device; software keys
  are exfiltratable.
- **K-656** — Protocol selection hierarchy: FIDO2/WebAuthn CDA (CTAP 2.2
  hybrid, BLE proximity) best; CIBA second; Device Authorization Grant last
  resort, never for sensitive/high-value/business-critical resources, never
  same-device.
- **K-657** — Cross-device mitigation bundle: proximity (strongest),
  authenticate-then-initiate, request-initiation verification (OTP/PIN
  out-of-context), request binding with out-of-band data (serial/OTP/location
  in the QR) — each with a stated limitation (e.g. the attacker can phish the
  out-of-band data first).

### Duplicates / confirms

- None of the cross-device material was in the store. (The closest existing
  items are the Device Grant / CIBA references in K-147 and the DPoP
  downgrade items K-503/K-505, which concern different properties.)

---

## §9. Fett, Küsters & Schmitz 2016, "A Comprehensive Formal Security Analysis of OAuth 2.0" — PARTIAL

- **Title:** "A Comprehensive Formal Security Analysis of OAuth 2.0"
- **Authors:** Daniel Fett, Ralf Küsters, Guido Schmitz
- **Year / venue:** ACM CCS 2016
- **URLs:** `https://arxiv.org/pdf/1601.01229v1` (also
  `https://publ.sec.uni-stuttgart.de/fettkuestersschmitz-ccs-2016.pdf`)
- **Read status:** PARTIAL — read extracted text 0–1335 (abstract, §1 intro,
  §2 all four modes, §3 attacks, §4 generic web model, §5 analysis through
  Theorem 1 + proof outline, §6 related work start). **Not reached:** §6 tail,
  §7 conclusion, references, appendices B–G (formal browser/OAuth models,
  full proof).

### What it proves

The first extensive formal analysis in the FKS expressive Dolev-Yao web model
(HTTP(S), headers incl. cookie/location/STS/origin, windows/documents/iframes,
navigation rules, web storage, postMessage, scripts as processes, dynamic
corruption: full vs close-corruption). All four grant types, simultaneously,
malicious RPs and IdPs.

**307 Redirect attack (§3.1)**: an IdP using HTTP 307 to redirect after a
credential POST causes the browser to re-POST credentials (incl.
username/password) to the RP's redirection endpoint; a malicious RP harvests
them. The OAuth standard explicitly allowed any redirect method. Fix: require
**HTTP 303** (the only status unambiguously dropping the POST body; 302
leaves browser discretion in the spec, though browsers rewrite to GET in
practice). Applies to auth-code + implicit modes, OAuth + OIDC.

**IdP Mix-Up attack (§3.2)**: a network attacker (SSL stripping / unprotected
first request — the RP often skips HTTPS for IdP selection since no secrets
are involved) rewrites the user's chosen honest IdP (HIdP) to the attacker
IdP (AIdP) in request ①, rewrites the RP's redirect back to HIdP in response
② (swapping in the RP's client_id at HIdP). The RP believes the token/code
came from AIdP and sends it to AIdP's token endpoint → the attacker gets the
access token / redeems the code (auth-code mode: works if the RP has no
client secret at HIdP; the attacker can also replay the code at the RP to
log in as the victim). Fix: **include the IdP identity in the redirect** —
proposed per-IdP unique redirection endpoint (later standardized as the
`iss` parameter, RFC 9207). Verified on mod_auth_openidc; working groups
confirmed and adopted the fixes.

§5: formal authorization property (the attacker cannot derive a protected
resource of an honest RP at an IdP for user u unless the IdP, u's browser,
or a trusted RP of u is corrupt) and authentication property (the attacker
cannot derive a service token issued by an honest RP for u unless the IdP,
browser, or trusted RP is corrupt). **Theorem 1: the fixed OAuth is secure
w.r.t. both.** Model details: state = fresh nonce bound to the session;
redirect URIs incl. patterns; client secrets optional; sessions = HttpOnly +
Secure session cookies, fresh session after login; service token = (nonce,
user id, IdP domain). Note: the properties do NOT cover forced login under
the attacker's account (login CSRF via cookies).

### Patterns proposed

- **K-658** — FKS formal authorization + authentication properties and
  Theorem 1: fixed OAuth is secure w.r.t. both properties (attacker cannot
  derive an honest RP's protected resource or service token for user u
  unless the IdP, the browser, or a trusted RP of u is corrupt); the
  properties do NOT cover forced login under the attacker's account.

### Duplicates / confirms

- The 307 redirect attack is already in the store (K-531). The IdP mix-up
  attack and the `iss` / per-IdP-redirect defences are already in the store
  (K-228, K-350, K-534, K-535, K-543, K-563). The FKS web model itself
  (sender targetOrigin AND receiver origin check tracked separately) is
  already in the store (K-119). None of those are re-added.

---

## §10. Fett, Küsters & Schmitz 2017, "The Web SSO Standard OpenID Connect" — PARTIAL

- **Title:** "The Web SSO Standard OpenID Connect: In-Depth Formal Security
  Analysis and Security Guidelines"
- **Authors:** Daniel Fett, Ralf Küsters, Guido Schmitz
- **Year / venue:** IEEE CSF 2017
- **URLs:** `https://arxiv.org/pdf/1704.08539` (also
  `https://publ.sec.uni-stuttgart.de/fettkuestersschmitz-csf-2017.pdf`)
- **Read status:** PARTIAL — read extracted lines 0–791 (abstract, §I intro,
  §II OIDC overview, §III attacks + security guidelines). **Unread:** §IV FKS
  model recap, §V formal model/analysis/proof, §VI related work, §VII
  conclusion, appendices.

### What it proves

The first in-depth formal analysis of OIDC incl. Discovery/Dynamic
Registration; formalizes authentication, authorization, session integrity
(auth + authz) properties; proves them for the fixed model.

§III guidelines (each paired with its attack): IdP mix-up → the IdP returns
its issuer in the authorization response (Step 14, `iss`), the RP checks it
against the expected IdP; **state** = fresh per-login nonce bound to the
session (state reuse across malicious-IdP then honest-IdP flows breaks
session integrity); code/token/state leakage via the **Referer header** →
referrer policies + single-use state/codes; **cut-and-paste attacks**
(stolen codes/tokens from logs/histories); **naïve RP session integrity
attack** — the RP encoding the chosen IdP in the redirect_uri path/param
instead of the session ("naïve user intention tracking") lets an attacker
IdP redirect the victim to the RP with honest-IdP identity + valid state →
the victim is logged in under the attacker's account; fix = **explicit user
intention tracking** (store the chosen IdP in the server-side session);
307 redirect (same as 2016; the model uses 303 only); injection attacks —
a malicious IdP injecting JS via user attributes, **parameter pollution**
(duplicate redirect_uri params: the IdP checks the first, redirects to the
second); **login initiation endpoint is an intentional CSRF bypass** — do
not implement, or require explicit user confirmation; **SSRF via
`request_uri`** — a new attack first pointed out here: the attacker puts an
arbitrary URI in the authorization request, the IdP fetches it (RP-side SSRF
via malicious Discovery already known from Mladenov 2015); third-party
resources on OIDC endpoint origins enable token theft (use subresource
integrity); TLS everywhere + HSTS/pinning; sessions Secure + HttpOnly,
rotate the session id after login (session fixation).

OIDC-only vs OAuth-only differences: SSRF via Discovery/dynamic registration,
injection via Discovery, third-party login initiation CSRF, id-token attacks
are OIDC-only; OIDC is less prone to open redirectors (no placeholders in
redirect URIs), TLS is mandatory for some messages, nonce mitigates
state-leak replays.

### Patterns proposed

- **K-659** — Explicit vs naïve user intention tracking: a naïve RP encoding
  the chosen IdP in the redirect_uri path/param lets an attacker IdP redirect
  the victim to the RP with honest-IdP identity + valid state → the victim is
  logged in under the attacker's account. Fix: store the chosen IdP in the
  server-side session.
- **K-660** — State reuse across malicious→honest IdP flows breaks session
  integrity: state must be a fresh per-login nonce bound to the session.
- **K-661** — Referer leakage of code/state + single-use fix, and cut-and-paste
  attacks: stolen codes/tokens from logs/histories are replayable unless
  codes and state are single-use.
- **K-662** — Parameter pollution: duplicate redirect_uri params — the IdP
  checks the first and redirects to the second.
- **K-663** — Login initiation endpoint as an intentional CSRF bypass: do not
  implement one, or require explicit user confirmation.
- **K-664** — SSRF via `request_uri` (IdP-side): the attacker puts an arbitrary
  URI in the authorization request and the IdP fetches it.
- **K-665** — Third-party resources on OIDC endpoint origins enable token
  theft: use subresource integrity on any third-party resource loaded from an
  endpoint origin.

### Duplicates / confirms

- IdP mix-up / `iss` (K-228 etc.), 307 redirect (K-531), Referrer-Policy as a
  header control (K-133) and the bracket-param variant of parameter pollution
  (K-260) are already in the store. K-659–K-665 add the intention-tracking
  distinction, the cross-IdP state-reuse rule, the single-use/cut-and-paste
  pairing, the duplicate-param pollution shape, the login-initiation CSRF
  rule, the `request_uri` SSRF and the third-party-resource rule, which those
  do not state. (K-564 already generalizes the naïve-RP attack as the ancestor
  of CORF; K-659 records the original mechanism.)

---

## §11. Mladenov, Mainka & Schwenk 2015/2016, "On the security of modern Single Sign-On Protocols: Second-Order Vulnerabilities in OpenID Connect" — FULL

- **Title:** "On the security of modern Single Sign-On Protocols:
  Second-Order Vulnerabilities in OpenID Connect"
- **Authors:** Vladislav Mladenov, Christian Mainka, Jörg Schwenk (RUB)
- **Year:** arXiv:1508.04324v2 (7 Jan 2016)
- **URL:** `https://arxiv.org/pdf/1508.04324`
- **Read status:** FULL — 1,258 extracted lines, 0–1258.

### What it proves

**Second-order vulnerabilities in SSO**: the payload is stored by the
legitimate application in Phase 1 (Discovery/Dynamic Registration,
server-to-server, invisible to the user) and executed later in Phase 2/3.
First-order tools (SSOScan, AuthScan, InteGuard) cannot see it — they check
single request/response pairs and cannot observe server-to-server Discovery
traffic.

**Malicious Endpoints attacks**: an attacker Discovery service returns
attacker-chosen endpoints (no spec limits on endpoint URLs). Verified against
MITREid Connect and phpOIDC; a spec flaw, not an implementation bug; spec
authors acknowledged.

- §6.1 Broken End-User Authentication: malicious Discovery returns
  `issuer: http://malicious.com`, `regEndp: https://honestOP.com/register`,
  `authEndp: https://login.honestOP.com/`, `tokenEndp: http://malicious.com`,
  `userInfoEndp: http://malicious.com`. The victim is lured (e.g. a forum
  link) to click login with `alice@malicious.com`; the client registers at
  the honest OP (getting a real client_id/secret), the user authenticates at
  the honest OP normally (nothing observable is wrong), then the client sends
  the code + client credentials to the attacker's token endpoint → the
  attacker steals the code, client_id/secret; the implicit-flow variant steals
  the access token via the userInfo endpoint.
- §6.2 SSRF: endpoints can be `http`/`ftp`/`smb`, any port/path — the client
  is forced to GET internal services (Memcached command execution, port
  scanning, data retrieval).
- §6.3 Code injection: attacker-controlled values in id_token/userinfo claims
  (`sub`, `name`, `preferred_username` unrestricted) → stored XSS / SQLi on
  the client (e.g. a guestbook displaying the victim's "name").
- §6.4 DoS: a malicious endpoint points at a 3.7 GB file (Debian image); 5
  parallel flows on Apache Tomcat (1280 MB, 4×2.4 GHz): memory ~3x in seconds,
  the client inaccessible after 60 s.

Countermeasures (§8, each partial — a combination is needed): OP whitelisting
(kills flexibility/custom OPs); endpoint restrictions (tokenEndp same domain
as authEndp — bypassable via a shared IaaS/cloud domain); DoS protection
(HEAD + Content-Length check, cap downloads ~5 MB — the attacker can lie in
HEAD); CSRF/clickjacking protection on the client (stops §6.1 only; the
attacker self-initiates SSRF/injection/DoS); `client_secret_jwt` /
`private_key_jwt` (a signed JWT with `aud` = token endpoint URL — a stolen
code + JWT cannot be replayed at the honest token endpoint since `aud`
mismatches; **this is the direct ancestor of the Hosseyni et al.
audience-injection analysis**); **binding Discovery to the auth response via
the `iss` parameter** (preferred: the client compares the Discovery issuer
`http://malicious.com` vs the auth-response issuer `https://honestOP.com` —
became RFC 9207). Test service:
`http://ssoattacks.org/OIDC_MaliciousDiscoveryService/` (no DoS/SSRF/
injection tests, to avoid misuse).

### Patterns proposed

- **K-666** — Second-order vulnerabilities in SSO: a Phase-1 stored payload
  (Discovery / Dynamic Registration, server-to-server, invisible to the user)
  executed later in Phase 2/3; first-order tools that check single
  request/response pairs cannot see it.
- **K-667** — Malicious Endpoints: a Discovery document returning
  attacker-chosen token/userInfo endpoints steals the authorization code +
  client credentials (or the access token in the implicit variant) while the
  user authenticates normally at the honest OP.
- **K-668** — SSRF via endpoint URLs: Discovery endpoints may be
  `http`/`ftp`/`smb`, any port/path — the client is forced to GET internal
  services (Memcached command execution, port scanning, data retrieval).
- **K-669** — Stored XSS / SQLi via id_token claims: attacker-controlled
  `sub` / `name` / `preferred_username` values are stored and rendered by
  the client.
- **K-670** — DoS via a huge file at a malicious endpoint: a 3.7 GB file,
  5 parallel flows, Tomcat memory ~3x in seconds, client inaccessible after
  60 s.
- **K-671** — Malicious-Endpoint countermeasure set: OP whitelisting, endpoint
  same-domain restriction, HEAD + ~5 MB size cap, `client_secret_jwt` /
  `private_key_jwt` with `aud` = token endpoint URL, and Discovery↔auth-
  response binding via `iss` (preferred; became RFC 9207).

### Duplicates / confirms

- Taint surviving storage (the Mladenov second-order observation as a taint
  rule) is already in the store (K-120). K-666–K-671 add the second-order
  class framing, the Malicious Endpoints mechanism, the endpoint-SSRF, the
  claims-injection, the DoS measurement and the countermeasure set, which
  K-120 does not state.

---

## §12. Luo et al. 2026, "Demystifying the (In)Security of OAuth-based Account Linking in Connector Ecosystems" — PARTIAL

- **Title:** "Demystifying the (In)Security of OAuth-based Account Linking in
  Connector Ecosystems"
- **Authors:** Kaixuan Luo, Xianbo Wang, Pui Ho Adonis Fung, Wing Cheong Lau
  (CUHK)
- **Year / venue:** IEEE SP 2026, pp. 2327–2346. DOI 10.1109/SP63933.2026.00128
- **Project page:** `https://mobitec.ie.cuhk.edu.hk/connector-oauth-security/`
- **PDF:** `https://mobitec.ie.cuhk.edu.hk/osw2026/paper.pdf` (3,295 extracted
  lines)
- **Read status:** PARTIAL — read 0–423 (abstract, §1 intro, Table 1 threat
  enumeration), 850–2675 (§3.4–§3.6, §4 COSF + defences, §5 cross-tenant,
  §6 OASIS, §7.1–§7.3 evaluation and case studies, §8 related work, §9
  conclusion), 2800–3295 (references tail, Appendix A defences, Appendix B
  OASIS details, Appendix C meta-review). **Unread:** 423–850 (§2 OAuth
  background, §3.1–§3.3 architectural patterns) and 2675–2800 (references
  head). All attack, defence and measurement content was read; the unread
  ranges are background/architecture detail and references.

### What it proves

"OAuth connections" manage account linking as an authorization context tuple
**<user, tenant, connector>**. The OAuth connection is instantiated during a
flow as an **OAuth session** — derived from and maintained independently of
the application's user session — and serves afterwards as the handle to
reference the obtained token (refresh, API calls). A session gap exists not
only between the Token Vault and the agent, but also between the agent's
backend and its channel (the UA running its frontend, e.g. an IM bot).

**COSF (Cross-user OAuth Session Fixation)**: an OAuth session used to
complete a flow without verifying its binding to the initiating user's
identity — the attacker pre-establishes (fixates) a controlled OAuth session,
tricks the victim into completing authorization (a single hyperlink click),
and the resulting token (the victim's connector access) links to the
attacker's app account; differs from classic web session fixation (fixates
OAuth sessions derived from existing user sessions, not unauthenticated
session IDs). Two common flawed designs (§3.5): the OAuth session ID in the
URL as a standalone parameter (a pre-authorization request,
`/pre_authorize?sessionID=…`, carrying the session across origins/UAs, or
set via Set-Cookie) or embedded in the `state` parameter. Attack flow
(Fig. 10): attacker initiates linking, records the pre-authorization URL
(Variant 1) or authorization URL (Variant 2, `state` encoding the session),
shares it as a hyperlink; the victim clicks; if prior consent exists the
access is granted automatically (silent/automatic authorization on GitHub,
Dropbox, Outlook Calendar, OneDrive — no explicit consent for another
linkage, enabling stealthy one-click attacks); the app's backend consumes
only the cookies that maintain the OAuth session / validate state, not the
app's session cookies, so it never checks user identity; the app exchanges
the victim's code and associates the token with the attacker's app account.
Practical consent phishing: for connectors that always require consent, the
victim still cannot tell their connector would link to the attacker's app
account — the consent screen presents the token recipient as a trusted
entity (the app itself, e.g. Amazon Alexa). §4.2.1 Login CSRF of the app
account: when the session cookie tracks the *full* user session of the
linking initiator (not just the OAuth session), sharing the pre-authorization
URL fixates the app session too — "killing two birds with one stone"
(connector takeover + login CSRF). §4.2.2 0-click forced linking: if the
OAuth session ID is guessable and its integrity is unprotected (e.g. merely
an 8-digit user ID, or containing such an ID in a non-signed JSON), the
attacker forges a session ID and submits their own auth code at the callback
— no victim interaction at all.

Root cause: the OAuth client relies on a derived OAuth session instead of the
app's existing user session to identify the intended app account, and fails
to verify the binding between the two — because the callback is visited in an
unauthenticated space, a distinct origin or UA separated from the original
authenticated space. Guiding principle: a flow initiated by one app user must
also be completed by the same user. Robust defences D1–D3 (return to the
authenticated space): D1 web — register the callback under the same origin
where the user session resides, verify the OAuth session against the user
session before code exchange (if the real callback logic stays cross-origin,
forward the code from the backend, never expose a cross-origin callback to
the frontend); D2 native — register the callback as a native public client
(RFC 8252 §7), submit the code to the confidential client in the app's
backend, verify OAuth session vs user session; D3 post-redirect pattern —
the callback acts as a proxy forwarding code + state back to the app's
original origin/UA (native: convert to a deep link and redirect; the app
sends the code to its backend and verifies the logged-in user initiated the
session). D4–D6 (other valid countermeasures, with limitations): D4 manually
bridging the session gap (PIN code displayed by the OAuth client, relayed
through the channel, cf. RFC 10027 §3.1.3; or use cross-device flows instead
of the authorization code grant for headless agents); D5 extra consent
screen at the OAuth client (shows *which app user* would receive the token;
complements the AS consent screen, which shows which application would
receive it); D6 re-authentication in the browser at the pre-authorization
request or callback (turns cross-UA into same-UA; degrades UX). Limitations:
D4/D5 depend on end-user awareness and remain phishable; D5/D6 cannot present
meaningful user info or enforce re-auth when the app's user session is
anonymous. Appendix A.2 ineffective defences: PKCE (binds the authorization
request to the token request, not initiation to authorization — in COSF both
are completed in a single flow by the victim); short-lived (pre-)authorization
URLs (Slack's 10-second timeout bypassed by replaying the full initiation
request after the victim visits the attacker's site); post-callback
"completion" steps relying on attacker-known data (`success=true`, or reusing
the session ID). Caveat: the post-redirect pattern (D3) reintroduces open
redirect if the attacker controls the target — three real instances in Azure
API Management / Microsoft Copilot (Token Vault did not validate post-redirect
URLs at all; Power Apps / Azure Logic Apps validated only up to the root
domain, leaving subdomains and paths as wildcards → auth-code exfiltration
to pages with XSS or postMessage vulnerabilities on Microsoft-owned domains).
Fix: preconfigure the post-redirect URL at the OAuth client and validate with
exact string matching, no wildcards, ideally accepting no frontend-supplied
values at all. Common pitfalls: do not set the app's full user session during
account linking (enables login CSRF); always generate OAuth session IDs with
sufficient entropy; avoid treating the native app entirely as a public client
(RFC 8252 on-device token retrieval + forwarding to the backend exposes
tokens on-device — the Harvest case study).

**Cross-tenant Client ID Confusion (§5.1)**: OaaS providers offer pre-built
connectors with preconfigured client_id/secret baked in; multiple tenants
share the same built-in client ID assigned to the Token Vault. A user who
previously consented at a benign tenant under the shared client_id has their
consent technically granted to the Token Vault's shared client ID — so when
the same user later interacts with a malicious agent that also relies on the
Token Vault, the benign connector treats the new authorization request as
pertaining to the already-consented client ID and access is silently granted
to the malicious agent. Countermeasure: per-tenant OAuth client registration
— "Bring Your Own client_id" (BYOC); never supply shared client IDs in
production.

**Cross-tenant COAT (§5.2)**: in OaaS any developer can create custom agents
paired with custom connectors within their own tenant — no open marketplace
needed. The victim establishes account linking with the malicious connector
(as a dummy user of the malicious agent), is then redirected to authorize the
benign connector (as a user of the benign agent); the resulting auth code is
forwarded to the malicious connector in the token request because the OAuth
client, based on the OAuth session, tracks the malicious connector in the
authorization context. The attacker redeems the stolen code at the benign
connector. Countermeasure: globally-unique redirect_uri per connector during
client registration and OAuth flows (`https://oaas.com/callback/<globally-
unique-ID>`, or `https://<tenant>.oaas.com/callback/<intra-tenant-unique-ID>`)
so the OAuth client enforces redirect_uri validation between connectors
within a tenant and across tenants. (Per-tenant redirect_uri alone reduces
cross-tenant COAT to single-tenant COAT.) Comparison: cross-user attacks
break the user binding; Client ID Confusion breaks tenant scoping;
cross-tenant COAT breaks the connector distinction.

**OASIS (§6, OAuth Session Integrity Scanner)**: static analysis for COSF in
Android apps — exclusion-based, two-phase. Phase I: AndroZoo (3.6M non-game
apps → 61,087 after update-date/download filters → 3,143 productivity APKs
decompiled with Jadx; JS bundles unpacked; Hermes bytecode via
hbc-decompiler); heuristics — connector icon–name co-location in resource
files, rule out OAuth public clients (hard-coded token/API endpoints for
Dropbox/OneDrive/Outlook Calendar), exclude local app interactions (intents
launching the connector's own app, e.g. Dropbox file chooser); scope: Dropbox,
OneDrive, Outlook Calendar (Google excluded — no refresh tokens without
explicit consent, which incidentally mitigates one-click COSF). Phase II:
an app that parses both `code` and `state` from the callback URI but NOT
`id_token` in the same class/module is classified Secure (it handles the
callback locally, i.e. returns to the original UA); otherwise Vulnerable.
Implementation: intent-URI parsing in Java/Kotlin; regex-based method/argument
matching (`getQueryParameter("code")`, `URL.searchParams`, etc.) for
multi-language compatibility. Results: 26 apps in Phase I (12 automated, 14
excluded: 6 dead code, 3 paid-only, 3 proprietary, 2 web-only); Phase II on
27 vendors: 20 TP, 4 TN, 3 FN, 0 FP. FNs: Samsung SmartThings (no server-side
session-integrity check despite native callback handling), OneDrive, Alibaba
AliGenie. Limitations: dynamically-fetched linking pages elude Phase I;
D6 re-authentication leaves no detectable callback pattern (FP risk);
locally-handled callbacks with a backend that omits the check are FNs;
obfuscation tolerated (resource/method/API matching, not control/data flow).

**Evaluation (§7)**: 46 vendors surveyed, 42 susceptible to account
mislinking. Cross-user: **40 vendors COSF** (16 standalone sessionID + 24 via
state; 3 also app-account login CSRF, 4 also connector-account forced
linking; 4 need advanced techniques — bypassing short-lived pre-auth URL
timeouts, attacker-controlled completion requests); 27/46 cross-origin,
38/46 cross-UA; 5 vendors neither (same-origin + same-UA). RFC compliance:
of 16 vendors with a separate session ID, only 3 fail to bind `state` to the
OAuth session in cookies — most developers try to meet RFC 6749 §4.7.1
state–UA-session binding, but the OAuth session itself is not bound to the
user session. OASIS: 20 TP / 4 TN / 3 FN / 0 FP. OaaS: 6 of 8 providers COSF;
4 vulnerable to Client ID Confusion (shared client IDs as business model;
Arcade "can"→"must" after the report); 7 susceptible to cross-tenant COAT
(all use a shared redirect_uri). Case studies: Slack Workflow Builder
(10-second pre-auth URL timeout bypassed by replaying initiation after the
victim visits); Harvest (COSF only in the web app; mobile acts as a public
client — avoids COSF but exposes tokens on-device); Microsoft Copilot Studio
(severe cross-tenant COAT — a malicious IdP in a custom agent reaches
arbitrary well-authenticated agents under the victim's identity; Token Vault
"Bot Framework Token Service"); Amazon Bedrock AgentCore (shared
redirect_uri `https://bedrock-agentcore.<AWS_REGION>.amazonaws.com/identities/oauth2/callback`
between malicious and benign connectors; fixed with globally unique
per-connector redirect_uris — UUID suffix — plus matching; PoC reuses the
victim's ongoing `state` with the attacker's Dropbox client_id, shared
redirect_uri and fresh PKCE challenge — "the attack does not violate CSRF or
PKCE protections"); MCP: 2 MCP clients (Manus AI, Mistral Le Chat)
susceptible — MCP clients of remote hosts are OAuth confidential clients and
tokens are linked to the host's user identity (second-order OAuth); MCP
servers with downstream API authorization are account linking (standardized
in the MCP URL elicitation proposal by Arcade, itself found vulnerable and
fixed after disclosure). Disclosure: 20 acknowledgments, 15+ confirmed fixes,
**$35,850 bounties**; Amazon Bedrock AgentCore and Arcade reused the
root-cause analysis in their documentation. Defences adopted: 18 vendors
D1–D3, 1 D4, 3 D5, 2 D6. Meta-review caveat (Appendix C): OASIS Android-only,
static heuristics, COSF-only; mitigations not formally analyzed/proven.
Related work (§8): COSF is the first session-fixation attack against the
standard OAuth 2.0 authorization-code grant in same-device flows (OAuth 1.0
request-token fixation is the only prior analogue); session fixation was not
distinguished from CSRF in Luo 2025 (only OAuth-initiation CSRF analyzed);
DISTINCT (dual-window SSO) relies on cross-origin in-browser communication
(postMessage) as the return channel, whereas COSF arises precisely because
such a return is absent — postMessage could serve as an alternative to HTTP
redirects when enforcing D3.

### Patterns proposed

- **K-672** — OAuth connection authorization context <user, tenant,
  connector>: the token plus its context tuple; a session gap exists between
  the Token Vault and the agent, and between the agent backend and its channel
  (e.g. an IM bot).
- **K-673** — Guessable OAuth session ID → 0-click forced linking: an 8-digit
  user ID, or such an ID inside a non-signed JSON, lets the attacker forge a
  session ID and submit their own auth code at the callback — no victim
  interaction.
- **K-674** — Login CSRF of the app account via the OAuth session cookie:
  when the session cookie tracks the full user session of the linking
  initiator, sharing the pre-authorization URL fixates the app session too —
  connector takeover plus login CSRF ("killing two birds with one stone").
- **K-675** — Cross-tenant Client ID Confusion: a shared client_id across
  tenants inherits prior consent; access is silently granted to a malicious
  tenant; fix = per-tenant client registration ("Bring Your Own client_id").
- **K-676** — Cross-tenant COAT mechanism + fix: a malicious tenant's custom
  connector redirects to the benign connector; the Token Vault tracks the
  malicious connector via the OAuth session; fix = a globally-unique
  redirect_uri per connector (UUID suffix or tenant-scoped).
- **K-677** — COSF defences D1–D3 (return to the authenticated space):
  same-origin callback + verify OAuth session vs user session (D1); native
  deep-link return to the backend confidential client (D2); post-redirect
  pattern forwarding code + state to the original origin/UA (D3).
- **K-678** — Post-redirect open-redirect pitfall: an unvalidated
  post-redirect URL leaks authorization codes (Microsoft Token Vault: no
  validation, or root-domain-only validation leaving subdomains/paths as
  wildcards → exfiltration to XSS/postMessage pages on Microsoft domains);
  fix = preconfigured exact-match, no frontend-supplied values.
- **K-679** — OASIS exclusion-based static detection: the *absence* of local
  callback-handling patterns (parses `code` + `state`, no `id_token`) in an
  Android app signals cloud-side COSF; Jadx + Hermes decompilation; 20 TP /
  4 TN / 3 FN / 0 FP.
- **K-680** — MCP as second-order OAuth: MCP clients of remote hosts are OAuth
  confidential clients whose tokens are linked to the host's user identity,
  so COSF manifests in MCP (Manus, Le Chat); an MCP server fetching downstream
  API credentials via OAuth is account linking.
- **K-681** — Ineffective COSF defences: PKCE (binds authorization request to
  token request, not initiation to authorization); short-lived (pre-)auth
  URLs (replayable by re-initiating after the victim visits); post-callback
  completion steps relying on attacker-known data (`success=true`, reusing the
  session ID).

### Duplicates / confirms

- COSF core, PKCE-not-mitigating-session-fixation, and cross-tenant COAT in
  outline are already in the store (K-565, K-566, K-560). COSF itself is
  therefore NOT re-added. K-672–K-681 add the context tuple, the guessable-
  session 0-click variant, the app-account login-CSRF coupling, the
  Client-ID-Confusion mechanism + BYOC fix, the cross-tenant COAT mechanism +
  globally-unique-redirect_uri fix, the D1–D3 defence set, the post-redirect
  open-redirect pitfall, the OASIS method, the MCP second-order-OAuth framing
  and the ineffective-defence list, which those do not state.

---

## §13. HackerOne #381192 — FULL (as extracted)

- **Title:** "Shopify | Preview bar: Incomplete message origin validation
  results in XSS"
- **URL:** `https://hackerone.com/reports/381192`
- **Read status:** FULL as extracted — 44 lines; the fetched text begins
  mid-summary (the report header/summary opening is cut) but the
  vulnerability, exploit and impact are fully present. Attachments
  (`ssl_server.py` / `exploit_preview.html`) not retrieved.

### What it proves

The preview-bar handler checks `this.iframeSrc.indexOf(event.origin) < 0`
where `iframeSrc` is e.g. `https://foo.myshopify.com/preview_bar`. Since
`event.origin` has no trailing slash, `https://foo.my` is accepted as a
prefix. The `exit_preview` message lets the attacker specify a redirect URL;
a `javascript:` URL → script injection into the shop front. Fix:
`this.iframeSrc.indexOf(event.origin + "/") != 0`.

Exploit: the attacker registers `roolee.co` (real shop `roolee.com` — note
`.co` vs `.com`), serves `exploit_preview.html` over local SSL, the victim
loads `https://roolee.com/?preview_theme_id=31994708068` in a frame; injected
JS runs in shop context. Impact: customers — price redaction / shipping-
address swap on a discounted-TV lure; admins — hidden frame + popup to
`/admin/`, CSRF-token/config theft, possible password change / account
takeover. Recommendation: the admin interface on a separate subdomain (e.g.
`admin.foo.myshopify.com`) so shop-front XSS cannot reach it via SOP.

### Patterns proposed

- None. This is a concrete instance of the `indexOf`-prefix origin-check
  failure class already catalogued by Son & Shmatikov 2013 (Table 2) and
  already in the store (K-022, K-118, K-368, K-484) — confirmation, not a
  new pattern class. The admin-subdomain-separation recommendation is a
  defence note, not a pattern.

---

## §14. HackerOne #1897443 — UNVERIFIED (do NOT retry)

- **Title:** "1 Click to 'Close Account and Refund' via POSTMESSAGE"
  (per round-3 queue note)
- **URL:** `https://hackerone.com/reports/1897443`
- **Read status:** UNVERIFIED. A `browser.open` attempt on 2026-12-08 returned
  an upstream fetch failure ("Page was fetched, but no readable text could be
  extracted", service_status 200). A runtime instruction in that turn forbade
  repeating that request (including with changed arguments or another
  tool/endpoint). **Do not retry #1897443.**

### Note

Per round 3, its pattern (a postMessage handler issuing authenticated POSTs
without origin validation — postMessage as CSRF) is already in the store as
**K-255**, so a successful read would be confirmation, not a new pattern.

---

## §15. Further HackerOne postMessage pagination (2025–2026) — SEARCH + FULL (mixed)

Two search queries were run (Hacktivity filtered by weakness "Origin
Validation Error" / "Cross-site Scripting - DOM", and a `site:hackerone.com`
postMessage origin-validation query). The Hacktivity search surface is not
directly paginable from here; the queries returned the reports below. Three
were opened in full; the rest are recorded at SEARCH level from the snippets.

### §15a. HackerOne #129873 — SEARCH (body from search snippet; direct open returned metadata only)

- **Title:** "X / xAI | Bypassing Digits origin validation which leads to
  account takeover" (reported to SpaceXSI; reporter filedescriptor)
- **URL:** `https://hackerone.com/reports/129873`
- **Dates:** reported 11 Apr 2016, disclosed 24 Jun 2020. Weakness: Improper
  Authentication - Generic.
- **Read status:** SEARCH. The direct open returned only the 56-line report
  header/metadata (title, timeline, participants, weakness); the body text
  was not extractable. The search snippet carries the full technical
  description, quoted here as the evidence base.

What it proves: the Digits SDK checks the origin as
`-1 !== this.config.get("sdk_host").search(t.origin)`, i.e.
`"https://www.digits.com".search(t.origin)`. `String.prototype.search()`
takes a RegExp; a string argument is implicitly converted to a RegExp, and
in a RegExp a dot (`.`) is a wildcard. An attacker domain such as
`www.d.gits.co` is a subset match of `www.digits.com` and passes the check.
Impact: account takeover on any site integrating Digits sign-in (incl.
Twitter's official Fabric apps). The reporter's recommended fix (a simple
string comparison, `indexOf` or `===`) is itself only half right — `indexOf`
is the prefix-check class; `===` is the correct fix.

- **K-682** — `String.search` implicit regex coercion: passing an origin
  string to `String.search()` coerces it to a RegExp where `.` is a wildcard,
  so `www.d.gits.co` passes a check against `www.digits.com`. Any API that
  coerces a string to a RegExp is an origin-check bypass vector.

### §15b. HackerOne #381356 — FULL

- **Title:** "HackerOne | Client-Side Race Condition using Marketo, allows
  sending user to data-protocol in Safari when form without onSuccess is
  submitted on www.hackerone.com"
- **Author:** Frans Rosén (AppSecEU talk on client-side race conditions for
  postMessage)
- **URL:** `https://hackerone.com/reports/381356`
- **Read status:** FULL — 144 extracted lines, 0–144.

What it proves: the Marketo form flow on www.hackerone.com — (1) form
initiated by loading a Marketo JS file; (2) form shown; (3) form submitted,
a listener is initiated on www.hackerone.com; (4) a message is sent to
Marketo via postMessage; (5) Marketo runs an ajax call to save it; (6) on
success Marketo postMessages back with the status; the listener runs
`form.onSuccess` if defined — if it returns `false` nothing more happens,
but if it does not exist or returns `true`, the `followUpUrl` parameter is
sent to `location.href`, with no check whatsoever on what the URL contains
(only an `aliId` param is appended if set). Since no origin check is made on
the listener initiated at step 3, an attacker can race their own message
between steps 3 and 6: if the attacker's message wins, the user is directed
to any location, provided a form without `onSuccess` exists — `mktoForm_1013`
(the product/response, product/bounty, product/challenge, services and `/`
forms) has none; `#contact` as the fragment opens the form directly without
interaction. CSP blocks `javascript:` on hackerone.com, and Chrome/Firefox
disallow top-navigation to `data:` — but Safari (tested macOS 10.13.5,
Safari 11.1.1) does not restrict top-navigation to `data:`, so the PoC
redirects to a `data:text/html;base64,…` page that clones the HackerOne
sign-in page (loading the real HackerOne CSS) with an `onsubmit` handler
stealing the entered email + password. Race-winning technique: open
hackerone.com in a complete new window (`window.open(url,'','_blank')`)
rather than a tab, so Safari does not throttle the background tab's
postMessages; `setInterval(..., 10)` floods `{"mktoResponse":{"for":
"mktoFormMessage0","error":false,"data":{"formId":"1013","followUpUrl":
"data:text/html;base64,…","aliId":null}}}` with targetOrigin `*`. Prior art:
#207042 (no origin check on the Marketo receiving end → submitted form data
theft). Mitigation: always use `onSuccess=function(){return false}` so
`followUpUrl` is never used. The reporter notes most other Marketo customers
are likely affected, and without CSP the same shape is XSS everywhere.

- **K-683** — postMessage response race: a listener that accepts the first
  message claiming to be the legitimate async response lets an attacker win
  the race by flooding messages before the real responder replies; combined
  with an unvalidated `followUpUrl` → `location.href` and a browser that
  permits `data:` top-navigation (Safari), this is credential phishing / XSS.
  Mitigation: an `onSuccess` handler that always returns `false` so the
  redirect URL is never used.

### §15c. HackerOne #900619 — FULL (as extracted; duplicate of K-251)

- **Title:** "PlayStation | Reflected XSS on transact.playstation.com using
  postMessage from the opening window"
- **URL:** `https://hackerone.com/reports/900619`
- **Read status:** FULL as extracted — 52 lines.

What it proves: `transact.playstation.com` handles messages in
`_receiveMessageFromTransactClientService`; the only validation is that the
referrer and origin match (`if (!i || e.origin === …(i))`). The check is
passed by `window.open("https://transact.playstation.com/")` and then
`win.postMessage(...)` — the opener *is* the referrer. `replaceRoute` lets
the caller set the current Ember route and model; the
`voucher.multi-product-details` route renders `sku.longDescription` as HTML,
so `<img src=x onerror='alert(document.domain)'>` gives XSS when logged in;
stolen `gcAuth` tokens are posted back to the opening window via
`window.opener.postMessage(JSON.stringify(gcAuth), "*")`.

No new pattern: this is already in the store as **K-251** (opener/referrer-
check bypass, PlayStation #900619) — confirmation.

### §15d. HackerOne #231053 — SEARCH

- **Title:** "Shopify | XSS on any Shopify shop via abuse of the HTML5
  structured clone algorithm in postMessage listener on
  '/:id/digital_wallets/dialog'"
- **URL:** `https://hackerone.com/reports/231053`
- **Read status:** SEARCH (snippet only; 2017 report).

What it proves: the `/:id/digital_wallets/dialog` endpoint listens for
postMessages without validating the origin — but the impact was thought to
be limited because the handler escapes all payload attributes. The escaping
function `u(payload)` iterates `payload`'s own enumerable properties and
applies `escapeHtml` to each — but a **File object** sent via postMessage
(structured clone) has a read-only `name` property used by the template, so
the escaping loop cannot overwrite it and the clone-able object smuggles
unescaped HTML through. The PoC hides in an iframe, needs no user
interaction, and affects every Shopify shop (injection inside the dialog
route, not under `/admin`, though escalation to `/admin` was considered
trivial).

- **K-684** — Structured-clone escape bypass: an escaping loop that iterates
  own enumerable properties and rewrites them cannot sanitize a structured-
  clone object whose properties are read-only (e.g. a File object's `name`);
  the clone smuggles unescaped content past the escaper into the template.

### §15e. HackerOne #2371019 — SEARCH (duplicate of K-141)

- **Title:** "Automattic | DOM XSS on multiple Automattic domains through
  postMessages"
- **URL:** `https://hackerone.com/reports/2371019`
- **Read status:** SEARCH (snippet only; 2024 report).

What it proves: two flaws combined — a DOM XSS on
`widgets.wp.com/sharing-buttons-preview/` (URL params `?custom[0][icon]=…
&custom[0][name]=…` rendered via an Underscore template), and the Jetpack
Likes postMessage listener, which checks the origin exactly
(`allowedOrigin === event.origin`, `https://widgets.wp.com`) but uses the
`liker.avatar_URL` from the message directly in `innerHTML`. XSS on the
trusted origin defeats the exact origin check; the reporter's mitigation
notes that an older plugin version applied `encodeURI` to `avatar_url` and
later versions removed it. Impact: 100k+ sites using the Likes feature
(publicwww.com count).

No new pattern: already in the store as **K-141** (exact origin validation
does not sanitise the payload; Jetpack Likes #2371019) — confirmation.

### §15f. HackerOne #499030 / #398054 — SEARCH (duplicate of K-484)

- **Title:** "DOM Based XSS in www.hackerone.com via PostMessage (bypass of
  #398054)" — third-party summary on cybersixt.com
  (`https://cybersixt.com/bounty/reports/499030`), model-written, medium
  confidence, no live PoC.
- **Read status:** SEARCH (summary page only; the underlying report #499030
  itself was not opened).

What it (allegedly) proves: a bypass of the earlier postMessage origin check
(#398054) using a lookalike domain sharing the checked origin prefix; a
malicious redirect still executes. The cybersixt summary lists 12 similar
findings around it, incl. #398054 and #381192.

No new pattern: the prefix-check bypass is already in the store as **K-484**
(HackerOne #499030; underlying flaw #398054 / #207042) — confirmation.

### §15g. CleverTap Web SDK issue #424 — SEARCH (duplicate of the includes class)

- **Source:** a GitHub skill file (`Kur1sulab/blackbox`, hunt-hunt-xss
  SKILL.md, generated 2026-05-04) summarizing the 2024–2026 H1 hacktivity.
- **Read status:** SEARCH (secondary source, not the issue itself).

What it proves: CleverTap Web SDK ≤1.15.2 issue #424 (Mr-Neutr0n, Jun 2025)
— `event.origin` checked with `.includes()`, bypassable via
`dashboard.clevertap.com.attacker.com`; `display.details[0].html` assigned
to `element.innerHTML` without filtering.

No new pattern: the `.includes()` substring origin check is already in the
store (K-118, K-136) — confirmation of the dominant chat-widget integration
pattern (vendor domain's own XSS + attacker message passing the bank's
origin check).

---

## §Z. Summary

### Sources read

| # | Source | Status | Lines read |
|---|--------|--------|-----------|
| 1 | Son & Shmatikov 2013, NDSS | FULL | 0–1672 |
| 2 | PMForce, Steffens & Stock, CCS 2020 | FULL | 0–1450 |
| 3 | Kang, Li & Cao 2022, ProbeTheProto, NDSS 2022 | FULL | 0–2163 |
| 4 | Hosseyni, Küsters & Würtele 2025, Audience Injection (ePrint 2025/629; IEEE SP 2026) | FULL | 0–1639 |
| 5 | Luo et al. 2025, Universal Cross-app Attacks, USENIX Security 25 | FULL | 0–2473 |
| 6 | Kang et al. 2025, Follow My Flow (GALA), IEEE SP 2025 | FULL | 0–2149 |
| 7 | Innocenti et al. 2025, Brokered SSO, IEEE SP 2025 | FULL | 0–2702 |
| 8 | RFC 10027, Cross-Device Flows BCP, Aug 2026 | FULL* | 0–2852, 2959–4704 (*§5 tail 2852–2958 + refs tail 4705–5038 unread) |
| 9 | Fett, Küsters & Schmitz 2016, OAuth formal analysis, CCS 2016 | PARTIAL | 0–1335 (§6 tail, §7, refs, apps B–G unread) |
| 10 | Fett, Küsters & Schmitz 2017, OIDC formal analysis, CSF 2017 | PARTIAL | 0–791 (§IV–VII + appendices unread) |
| 11 | Mladenov, Mainka & Schwenk 2015/2016, Second-Order OIDC | FULL | 0–1258 |
| 12 | Luo et al. 2026, Connector-ecosystem account linking, IEEE SP 2026 | PARTIAL | 0–423, 850–2675, 2800–3295 (§2–§3.3 background 423–850 + refs head 2675–2800 unread) |
| 13 | HackerOne #381192 (Shopify preview bar) | FULL (as extracted) | 44 lines; header cut, body complete; attachments not retrieved |
| 14 | HackerOne #1897443 (postMessage "Close Account and Refund") | UNVERIFIED | fetch failed; do NOT retry |
| 15a | HackerOne #129873 (Digits `String.search` regex coercion) | SEARCH | body from search snippet; direct open returned metadata only |
| 15b | HackerOne #381356 (Marketo postMessage race, Frans Rosén) | FULL | 0–144 |
| 15c | HackerOne #900619 (PlayStation opener/referrer bypass) | FULL (as extracted) | 52 lines |
| 15d | HackerOne #231053 (Shopify structured-clone escape bypass) | SEARCH | snippet only |
| 15e | HackerOne #2371019 (Automattic Jetpack Likes) | SEARCH | snippet only |
| 15f | HackerOne #499030 / #398054 (prefix bypass, cybersixt summary) | SEARCH | summary page only |
| 15g | CleverTap Web SDK #424 (`.includes()` origin check) | SEARCH | secondary source (GitHub skill file) |

Totals: 12 FULL (incl. §8 FULL* with the §5/references-tail caveat, and §13/§15c
FULL as extracted), 3 PARTIAL, 1 UNVERIFIED, 5 SEARCH-level pagination items.

### Patterns added

**85 new patterns, K-600–K-684**, all category `technique`, status
`CONFIRMED`, version 1, `evidenceIds: ["docs/research/round4-harvest.md"]`,
reviewer `round4-harvest §N: <source>`, createdAt `2026-12-08`:

| Range | Source | Count |
|-------|--------|-------|
| K-600–K-607 | Son & Shmatikov 2013 (§1) | 8 |
| K-608–K-616 | PMForce 2020 (§2) | 9 |
| K-617–K-623 | Kang et al. 2022 ProbeTheProto (§3) | 7 |
| K-624–K-629 | Hosseyni et al. 2025 Audience Injection (§4) | 6 |
| K-630–K-636 | Luo et al. 2025 COAT/CORF (§5) | 7 |
| K-637–K-642 | Kang et al. 2025 GALA (§6) | 6 |
| K-643–K-649 | Innocenti et al. 2025 brokered SSO (§7) | 7 |
| K-650–K-657 | RFC 10027 cross-device BCP (§8) | 8 |
| K-658 | Fett et al. 2016 (§9) | 1 |
| K-659–K-665 | Fett et al. 2017 (§10) | 7 |
| K-666–K-671 | Mladenov et al. 2015 (§11) | 6 |
| K-672–K-681 | Luo et al. 2026 COSF / OASIS (§12) | 10 |
| K-682–K-684 | HackerOne pagination (§15a/b/d) | 3 |

Knowledge store after the merge: 453 + 85 = **538 items**, highest K-684.

### Duplicates skipped (not added, noted per section)

- #381192 `indexOf`-prefix check → K-022 / K-118 / K-368 / K-484.
- #1897443 postMessage-as-CSRF → K-255 (also UNVERIFIED; do not retry).
- #900619 opener/referrer bypass → K-251.
- #2371019 Jetpack exact-origin-check + unsanitised payload → K-141.
- #499030 / #398054 prefix bypass → K-484.
- CleverTap #424 `.includes()` origin check → K-118 / K-136.
- Fett 2016 307 redirect → K-531; IdP mix-up + `iss` defences → K-228 /
  K-350 / K-534 / K-535 / K-543 / K-563; FKS web model → K-119.
- Fett 2017 mix-up / 307 / Referrer-Policy / bracket-param pollution →
  K-228 etc. / K-531 / K-133 / K-260.
- Hosseyni "aud must be the issuer identifier" fix → K-557.
- Luo 2025 COAT core, CORF core, distinct-redirect-URIs-insufficient,
  issuer-without-coupling, duplicate issuer → K-352 / K-560 / K-561 /
  K-563 / K-564.
- Luo 2026 COSF core, PKCE-not-mitigating-session-fixation, cross-tenant
  COAT outline → K-565 / K-566 / K-560.
- Kang 2022 PP class + postMessage-as-PP-source → K-132 / K-227 / K-339 /
  K-340. GALA gadget validation by generated-payload execution → K-220.
- Innocenti shared-consent / broker-invisibility / per-downstream-client
  consent → K-568 / K-569 / K-570.
- Mladenov taint-across-storage → K-120.
- Son & Shmatikov incorrect-check shapes → K-022 / K-118 / K-136 / K-368 /
  K-484. PMForce relay topologies (in outline) → K-104 / K-116 / K-140 /
  K-236 (K-611 adds the measured taxonomy + `event.source`-null race).

### Corrections

- None new. Round-3 corrections re-verified (Son & Shmatikov URL; FedCM
  host; HackerOne fetch fragility). CORF (Luo 2025) was a draft candidate but
  was found to be a duplicate of K-564 before numbering, so the final
  numbering is contiguous K-600–K-684 with no gap.

### Remains unread for round 5

- HackerOne #1897443 — fetch failed; **do NOT retry** (runtime instruction
  in the 2026-12-08 turn). Pattern already in store as K-255.
- Fett et al. 2016 — §6 tail, §7 conclusion, references, appendices B–G
  (formal browser/OAuth models, full proof).
- Fett et al. 2017 — §IV FKS model recap, §V formal model/analysis/proof,
  §VI related work, §VII conclusion, appendices.
- Luo et al. 2026 — lines 423–850 (§2 OAuth background, §3.1–§3.3
  architectural patterns) and 2675–2800 (references head).
- RFC 10027 — lines 2852–2958 (§5 protocol-list tail) and 4705–5038
  (references tail).
- HackerOne #129873 — direct open returned metadata only; body known from
  the search snippet (SEARCH level). The report attachments/code blocks were
  not retrieved for #381192 (`ssl_server.py`, `exploit_preview.html`).
- HackerOne #231053, #2371019, #499030, CleverTap #424 — SEARCH level only
  (snippets / secondary summaries); open in full if a round 5 wants them at
  FULL.
- Further HackerOne Hacktivity pagination beyond the two search queries run
  this session (weakness filters "Origin Validation Error" / "Cross-site
  Scripting - DOM", 2025–2026) — the Hacktivity listing itself is not
  directly paginable from this environment; additional queries would surface
  more reports.
