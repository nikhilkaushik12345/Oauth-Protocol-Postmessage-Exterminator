# Zoom OAuth dirty dancing chained account takeover — Sudi / BrunoZero / H4R3L ($15,000)

- **Source URL:** https://nokline.github.io/bugbounty/2024/06/07/Zoom-ATO.html
- **Researcher:** Sudi, BrunoZero, H4R3L (team effort)
- **Year:** 2023–2024 (reported 2023-10-02; $15,000; fixed and verified 2024-01-01)
- **Read scope:** primary writeup read in part — lines 0–278 of 672
  (2026-12-07). The remainder (lines 279–672) was not read. Details below
  are only those verified in the excerpt read; anything else is flagged
  secondary-only.

## Flow

Redirect / popup — "Sign In with Google"
(`GET https://zoom.us/google_OAuth_signin` →
`accounts.google.com/o/oauth2/v2/auth?response_type=code…&redirect_uri=https://zoom.us/google/OAuth&state=…`);
`state` is bound to the `_zm_o2state` cookie (base64 of the state value +
`,google_signin`).

## Credential location

Google authorization `code` (and, in the attempted switch, `id_token`) in
the query/fragment of the `zoom.us` callback URL.

## Gadget — the chain (as verified in the primary text read)

1. **Cookie-XSS** in the `_zm_csp_script_nonce` cookie — reflected
   unsanitised into CSP headers and `<script nonce>` attributes on ~40
   scripts/page, hence almost every `zoom.us` page/subdomain.
2. **Cookie-tossing** (`domain=.zoom.us`) to upgrade a POST-XSS on a
   neglected `redacted.zoom.us` subdomain into XSS on `zoom.us` itself.
3. **OAuth dirty dancing** — switching `response_type=code` →
   `code,id_token` was attempted; Google returned "Nonce required for
   response_type id_token", so that switch was blocked at the IdP.
4. **Browser-permission hijack** (webcam/mic) — beyond the excerpt's
   dirty-dancing section.

The XSS gives the attacker script execution from which the code in the URL
can be read directly.

## Missing validation (verified in the excerpt)

- CSP-nonce cookie reflected without sanitisation.
- Cookie `domain` tossing allowed a subdomain XSS to set cookies on
  `.zoom.us`.
- `state` bound only by a cookie (`_zm_o2state`).

**Secondary-only, NOT verified in the excerpt read:** several
"hunt-oauth" skill compilations describe this case as
`response_type=code&response_mode=web_message` with a window listener
accepting any `*.zoom.us` origin. That detail was not present in the
primary lines read; treat it as secondary-only until the remainder of the
writeup is read.

## PKCE / state verdict

**No.** The cookie-bound `state` (`_zm_o2state`) is a CSRF defence for a
victim-initiated flow; it does not help once the attacker has XSS on the
origin (script reads the code from the URL directly) — and, per the general
dirty-dancing argument, an attacker-initiated flow carries attacker-chosen
PKCE/state anyway.

## Engine mapping

Checklist DD-10; technique row 10 / K-160. The engine models it as a
cookie source + response-type switch + URL-credential read (fixtures
`20-cookie-read.js`, `22-fragment-switch.js`; matrix combos with
`responseType=code+id_token`).
