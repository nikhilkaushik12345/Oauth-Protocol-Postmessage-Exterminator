# Writeups Round 2 — synthesis (2026-12-08)

Four parallel harvesters read the unread queue. This file is the synthesis; the
per-harvester detail lives in `writeups-round2a.md` (HackerOne primaries),
`writeups-round2b.md` (original blogs / big cases), `writeups-round2c.md`
(labs, cheat sheets, standards), `writeups-round2d.md` (new 2025–2026 writeups).

## Counts

| Harvester | File | Full end-to-end reads | Further entries (excerpt / snippet / secondary) |
|---|---|---|---|
| 2A HackerOne primaries | `writeups-round2a.md` (1,007 lines) | 7 | 6 detailed-excerpt + title-level entries |
| 2B Original blogs / big cases | `writeups-round2b.md` (338 lines) | 14 | 1 full-length secondary |
| 2C Labs / cheat sheets / standards | `writeups-round2c.md` (581 lines) | 6 | 2 partial + 9 snippet |
| 2D New 2025–2026 writeups | `writeups-round2d.md` (460 lines) | 8 | 18 snippet-verified (26 total) |
| **Total** | **2,386 lines** | **35** | **~36 more** |

Proposed patterns: 2A 20 + 2B 37 + 2C 20 + 2D 38 = **115 proposed**.
Added to the knowledge store: **81 new items, K-243–K-323** (store 131 → 212).
Skipped as duplicates of existing items: 33. Skipped as unverified: 1 (P2B-37).

## Headline finds

- **Sammouda's 2026 cluster** (2B): nine original posts read end to end, incl.
  Math.random() message-auth secret ($66,000, Jan 2026), self-XSS payments
  ($62,500), fbevents / Meta Pixel ($32,500) — PRNG-derived secrets, window.name
  as a PRNG side channel, login-CSRF upgrading self-XSS, device-login as a
  passwordless ATO primitive.
- **Baikar's Facebook $55,000** (2B): original blog no longer hosted; read via the
  contemporary CyberSecurityNews report + a Medium case study citing an archived
  copy. Framable IdP helper + loose redirect-path check + fragment token read
  by a static-domain script and postMessaged to `window.parent` with `*`.
- **Reddit #1567186** (2A, Frans Rosén, $10,000, 2022): response-mode switch +
  window.name fragment leak, full text via HexBrain mirror (live HackerOne page
  rendered only its nav shell).
- **Semrush #861940** (2A, Yassine Aboukir, $1,000, 2020): IDN homograph
  redirect_uri — Unicode confusables pass raw string checks.
- **New 2025–2026 classes** (2D): AI prompt injection as a postMessage channel
  (Source_To_Sink, Koi ShadowPrompt), Salt Labs MCP "Registered Is Not Trusted"
  (Dec 2026), Klue Salesforce OAuth breach (Jun 2026), Parameter Labs ChatGPT
  "Do the Math" takeover (Oct 2026, $5,000), Chess.com "Last Writer Wins"
  (sanitize-then-restore, 2026), CVE-2026-54007 Open WebUI postMessage bypass,
  CVE-2026-41886 locize in-data sender attestation.
- **Standards** (2C): RFC 10017 (BCP 212, Aug 2026), OAuth 2.1 draft-15/17,
  SD-JWT RFC 9901, DPoP RFC 9449, FedCM — FedCM has no postMessage listener at
  all, so absence of a listener must not be read as absence of a login flow.

## Knowledge items added (K-243–K-323)

### Round 2A (14)
- K-243 redirect-uri IDN homograph
- K-244 OAuth success/relay page wildcard postMessage
- K-245 Fragment strip before sandbox handoff
- K-246 Third-party SDK URL leak
- K-247 Unverified OAuth client registration
- K-248 Implicit grant on unverified redirect
- K-249 Dangerous redirect set
- K-250 Structured-clone escaper bypass
- K-251 Opener/referrer-check bypass
- K-252 Route-model HTML sink
- K-253 Bridge origin confusion
- K-254 redirect_uri userinfo non-ASCII flip
- K-255 postMessage action-dispatch CSRF
- K-256 postMessage method dispatch

### Round 2B (29)
- K-257 redirect-uri path-extension arbiter leak
- K-258 Framable OAuth flow, zero-click
- K-259 Client-built OAuth request trust
- K-260 redirect-uri bracket-param replacement
- K-261 Origin-undefined fallback to registered value
- K-262 Version-param path traversal
- K-263 Encrypted-param blob bypasses whitelist
- K-264 Fix-lock bypass by timing
- K-265 Reversed isSameOrigin null bypass
- K-266 MessageChannel port trust escalation
- K-267 State as callback-name confusion
- K-268 Migration drops fragment protection
- K-269 URI type-confusion scheme bypass
- K-270 SDK ships privileged code to all embedders
- K-271 Trusted-origin sender gadget
- K-272 Form-action scheme not checked
- K-273 Predictable secret as message auth (Math.random)
- K-274 PRNG output leak via window.name
- K-275 Dead X-Frame-Options ALLOW-FROM
- K-276 Compat param forces frame-ancestors
- K-277 Trusted third-party iframe DOM sink
- K-278 Login CSRF upgrades self-XSS
- K-279 Device-login after XSS
- K-280 Origin-only trust with attacker-controlled payload
- K-281 Cookie XSS via CSP nonce reflection
- K-282 Unconsumed code on state mismatch
- K-283 Permission inheritance after XSS
- K-284 Callback prefix-append unhappy path
- K-285 Missing postMessage is a clue

### Round 2C (13)
- K-286 JSON-parse typed dispatch is not a boundary
- K-287 Contains-not-startsWith URL validation
- K-288 Partial origin enforcement per-type gap
- K-289 Action sink without XSS
- K-290 Third-party library listener supply chain
- K-291 Token-in-DOM amplifier
- K-292 Cookie as persistence hop
- K-293 JS-encoding is not a defence in a code subcontext
- K-294 Context-correct encoding per subcontext
- K-295 FedCM no-listener login signal
- K-296 FedCM IdP origin-check analogue
- K-297 DPoP / SD-JWT binding as severity modifier
- K-298 Display-moment telemetry blindness

### Round 2D (25)
- K-299 Sanitize-then-restore last-writer-wins
- K-300 Object-assign state injection
- K-301 Flag-gated fix is not a fix
- K-302 Wildcard subdomain trust
- K-303 Prompt as privileged channel
- K-304 Name-tag is not identity
- K-305 Check event.source by identity
- K-306 Registration is not trust
- K-307 Consent must be bound to client
- K-308 Server and browser must parse the same URL
- K-309 Silent flow amplifies redirect bugs
- K-310 Predictable correlator plus no origin check
- K-311 window.name as window reference
- K-312 postMessage action dispatch with raw URL
- K-313 parentOrigin as a parameter is not a check
- K-314 Webview messages are untrusted input
- K-315 Electron XSS is RCE
- K-316 postMessage as oracle
- K-317 iframe isolation is only as strong as its message check
- K-318 Integration-app tokens are standing credentials
- K-319 Undead credentials
- K-320 OAuth authorization can be proxied
- K-321 Extension listeners are privileged listeners
- K-322 OAuth plus XSS chaining
- K-323 Prompt injection as render trigger

## Dedup notes (proposed but NOT added — already covered)

- 2A: response-mode-switch fragment leak (K-231/K-202), window.name fragment
  carrier (K-241), attacker-state-binding replay (K-204), regex dot-wildcard
  (K-005/K-112), indexOf prefix origin check (K-022/K-118),
  oauth-whitelist-host-bypass (provisional — see unverified).
- 2B: mutable-destination race (K-139), regex-origin missing dot (K-005),
  code-exchange cross-app (K-210), response-type-switch fragment leak (K-230),
  IdP signs caller-chosen identity (K-207), pre-auth id is redemption token
  (K-242), redirect-uri shape-match chain (K-201/K-239).
- 2C: substring origin check (K-118/K-022), correct-origin-check unsafe sink
  (K-141), in-data sender attestation (K-003), token-storage-is-a-sink
  (K-120/K-122), redirect-uri exact-match analogue (K-201/K-123),
  sender-targetOrigin star leak (K-100/K-004), trusted-origin data still
  untrusted (K-216).
- 2D: third-party listener in trusted page (merged into K-290),
  checked-value-must-equal-used-value TOCTOU (K-139),
  payload-origin-is-not-event-origin (K-003), includes-is-not-equality
  (K-118), dead-page broadcast (K-224), trusted-origin XSS voids the check
  (K-216), postMessage is broadcast within a window (K-214),
  target-origin-must-not-be-an-input (K-213), prefix-match is not origin
  validation (K-118), both-directions wildcard (K-004/K-100),
  targetOrigin does not authenticate sender (K-119), oauth-token-verification
  must be exact (K-210), wildcard trusted-origin set incl. user content
  (variant of K-302).

## Unverified / still unread (recorded, nothing invented)

- **P2B-37 OAuth code race (Anmol, $8,500 P1, Apr 2025)** — original article
  returned HTTP 429, not retried; mechanism/bounty rest on search summaries
  only. NOT merged as a knowledge item.
- **Twitter #112614** — no matching report found after multiple targeted
  searches; closest confirmed Twitter postMessage primaries are #129873 /
  #110467 / #108113 — likely a misremembered number.
- **GitLab postMessage case** — no number supplied and no GitLab postMessage
  report identified; closest pointers #922456 / #1148364.
- **TikTok #1598749** — disclosed page publishes only TikTok's summary +
  timeline; no researcher body. Mechanism partial.
- **Mail.ru #875938** — now "No longer public"; live fetch hit HTTP 429, not
  retried. Summary-level only.
- **HackerOne rate limiting** — fetches began returning HTTP 429 mid-session
  in 2A/2B; several entries rely on indexed excerpts/mirrors/secondary
  analyses, each entry stating its read status.
- **2C final batch** (RFC 10017 full text, OAuth 2.1 draft-15 full text, DPoP
  grant draft-02, DOM XSS cheat-sheet continuation) — upstream 429, not
  retried. W3C FedCM §§3–10, RFC 9901/9449 full texts still unread.
- **2D final batch** (Koi, VS Code GHSA, Salt press release, Asturhackers) —
  429, not retried; snippet-level only. Parameter Labs original article URL
  never retrieved verbatim — no guessed URL cited. Web3Modal and Toggl
  CVE-2026-82811 flagged low-evidence.
- **Follow-up candidates** (2B): 2025–2026 HackerOne postMessage token-leak
  reports PSN #826394, #821896, #1897443 — found only via CyberSIXT summaries,
  not read end to end. Also: full texts of the 2D snippet entries, Baikar /
  Sammouda primary blogs where the original host is gone, and further HackerOne
  postMessage pagination.
