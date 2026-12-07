# Zoom session takeover — coordinator's direct reading notes

Source: Sudi, BrunoZero, H4R3L, "Zoom Session Takeover — Cookie Tossing
Payloads, OAuth Dirty Dancing, Browser Permissions Hijacking, and WAF abuse",
https://nokline.github.io/bugbounty/2024/06/07/Zoom-ATO.html
Published 2024-06-07. Reported to Zoom 2023-10-02, $15,000 bounty,
fully patched and verified 2024-01-01.
Read directly by the night-shift coordinator 2026-12-08, all 672 lines.

## Chain (in order)
1. **Cookie XSS** in the `_zm_csp_script_nonce` cookie: the value is
   reflected unsanitised into CSP headers (`script-src 'nonce-test<>'`)
   and into `<script nonce="...">` attributes on ~40 scripts per page,
   on almost every page and almost every subdomain (subdomains are
   clones of `zoom.us`). Escaping required cookie-string parsing:
   the value is parsed like a quoted string, so `\"` inside a quoted
   value reflects; the CSP header uses single quotes while the attribute
   uses double quotes, so the payload overwrites the nonce to match.
2. **Cookie tossing**: `document.cookie = "...; domain=.zoom.us"`
   sets cookies across origins sharing the registrable domain. This
   upgrades an XSS on any neglected subdomain to an XSS on `zoom.us`.
3. **Post-based XSS** on a neglected `redacted.zoom.us` subdomain:
   POST parameter reflected as `"><script>alert(document.domain)</script>`.
   The entry payload tosses the malicious `_zm_csp_script_nonce` cookie
   (with a more specific `path=/webinar` so it wins) and redirects to
   `https://zoom.us/webinar/register`, activating the cookie XSS.
4. **OAuth Dirty Dancing**: Zoom's "Sign In with Google" is
   `GET https://zoom.us/google_OAuth_signin` → 302 to
   `accounts.google.com/o/oauth2/v2/auth?response_type=code...&redirect_uri=https%3A%2F%2Fzoom.us%2Fgoogle%2FOAuth&state=...`.
   `state` is bound to the `_zm_o2state` cookie: base64-decoding the
   `state` gives `<cookie-value>,google_signin`. The flow needs the
   cookies from the `Set-Cookie` headers of that first response to
   convert a leaked code into a session (three subsequent requests).
5. **Response-type switch attempted**: `code` → `code,id_token` first
   failed with Google's "Nonce required for response_type id_token";
   adding `&nonce=shirley` (any value) fixed it, and Google then
   returned the code in the URL **fragment** instead of the query, so
   the server never consumed it (fragment is not sent to the server).
   Later finding: the switch was NOT even needed — the code in the
   query still worked, because the state mismatch made the flow fail
   and the code unconsumed. Removing `&prompt=select_account` also
   removed the account-chooser step (interaction-less).
6. **Code theft via same-origin window relationship**: winA (XSS on
   `zoom.us`) and winB (the OAuth callback window,
   `https://zoom.us/google/oauth?state=...&code=...`) are same-origin,
   so winA reads `window.opener.document.location` after a 7-second
   wait and exfiltrates it. The attacker then sets the captured
   cookies, opens the leaked URL, and logs in as the victim.
7. **Persistence**: cookie XSS is client-side stored XSS — the cookie
   is sent on every request, so the XSS lives as long as the cookie
   lives, on almost every page. A self-healing exploit can replay the
   attack whenever the session expires.
8. **Browser permission hijacking**: `app.zoom.us` is a clone of
   `zoom.us`, so the exploit runs there too. `navigator.permissions.query`
   enumerates camera/mic; if already granted (user once used web Zoom),
   `getUserMedia` turns the camera/mic on silently and the stream can
   be sent to a C2 server over WebRTC/websockets.
9. **WAF frame-up (DoS)**: tossing an intentionally malicious cookie to
   every Zoom subdomain makes the WAF treat the victim as an attacker
   and deny access; the `path` flag can target specific pages.

## Corrections to secondary summaries (important)
- Several "hunt-oauth" skill compilations describe this case as
  `response_type=code&response_mode=web_message` with a window listener
  accepting any `*.zoom.us` origin. That detail is NOT in the primary
  writeup (all 672 lines read). The actual code theft is same-origin
  XSS reading `window.opener.document.location`. Treat the web_message
  version as secondary-only / unverified.
- Zoom initially rated the exploit "medium" (their ATO definition
  required password reset); the researchers call it session takeover.

## What the engine must model (derived checklist)
- Cookie as a taint source AND sink: cookie values reflected into CSP
  headers / HTML attributes (cookie XSS); `document.cookie` writes
  with `domain=` / `path=` flags (cookie tossing across subdomains).
- `state` bound by cookie: the engine must model state→cookie binding
  (here `_zm_o2state` = first part of base64-decoded `state`), and
  that a state mismatch leaves the code unconsumed in the URL.
- Response-type switching with the nonce requirement: `code,id_token`
  needs a `nonce` param (any value) or Google errors; the code then
  lands in the fragment, unconsumed.
- Same-origin window reading: `window.opener.document.location` as a
  sink when the opener is same-origin and holds a credential URL —
  the leak needs NO postMessage at all.
- Persistence: cookie-stored XSS re-fires on every request; the
  tracer should flag cookie-carried payloads as persistent.
- Privileged origins: `navigator.permissions.query` + `getUserMedia`
  as high-impact sinks after XSS (camera/mic).
- PKCE/state verdict: state did not stop it — the flow failed on
  state mismatch, which is exactly what left the code unconsumed and
  stealable. PKCE is not mentioned in the writeup (Google flow here
  uses no PKCE); the code was redeemed with the attacker's captured
  session cookies, not a victim verifier.
