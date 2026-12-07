# Facebook account takeover via Gmail OAuth chain — Youssef Sammouda ($44,625)

- **Source URL:** https://ysamm.com/uncategorized/2022/05/14/bug-chain-to-achieve-facebook-account-takeover-of-users-signed-up-with-gmail-accounts.html
- **Researcher:** Youssef Sammouda
- **Year:** 2022 (reported 2022-02-16; acknowledged 2022-02-22; fixed 2022-03-21; $44,625 awarded 2022-05-14, incl. $7,000 Diamond League bonus and $2,625 bounty-delay bonus)
- **Read scope:** primary writeup read in full (2026-12-07).

## Flow

Redirect. Targets Facebook users who signed up with a Gmail account:
Gmail sends back the OAuth code/token to `www.facebook.com`, and the
attacker steals it and uses it to log in to the victim's Facebook account
linked to that Gmail account.

## Credential location

Gmail OAuth `id_token` / `code` for Facebook login, in the query of
`/eg_oauth_callback_endpoint?code=…` (and, after a Checkpoint redirect, in
a `?next=<url-with-code>` parameter).

## Gadget (chain of three bugs)

1. **Facebook Checkpoint leaked any visited `facebook.com` URL to the
   sandbox domain `fbsbx.com`** — the reCAPTCHA iframe URL carried the
   current URL as a `referer=` parameter, and a Checkpoint redirect
   re-emitted it as `?next=<url-with-code>`. Any visited endpoint and its
   parameters could be leaked to `fbsbx.com`.
2. **Intended-by-design XSS on `fbsbx.com`** — developers could upload
   custom HTML files to that domain (via the playable-preview tool), giving
   script execution on the sandbox origin. Same-origin access then allowed
   reading the iframe's `location.href` (the URL with the code) via
   `opener.frames[0].location.href`. (COOP was being applied across
   Facebook but apparently not on the callback/Checkpoint endpoints.)
3. **Logout CSRF + login CSRF** to force the victim out of their own
   session and into the attacker's Checkpointed session, then through
   Google OAuth — so the Gmail code flows to a URL the attacker can read.

## Missing validation

- Sensitive URL shared with a sandbox origin by design (`referer=`,
  `next=` parameters).
- Sandbox allowed arbitrary uploaded HTML (XSS by design).
- Logout/login CSRF.

## PKCE / state verdict

**No.** The code is exfiltrated after issuance, before consumption; the
attacker redeems it in their own session. PKCE/state bind the flow to its
initiator — here the attacker initiates the Google OAuth step with their
own values, and the theft happens after the IdP issues the code.

## Engine mapping

Checklist DD-05 (gadget 2 — sandbox XSS + `window.name`/frame access),
DD-12 (Referer leak), DD-13; technique row 5 / K-155. The engine models it
as a URL-parameter carrier (`referer=`/`next=`) + sandbox-origin read +
postMessage/fetch exfiltration (fixtures `15-window-name.js`,
`16-referer-leak.js`, `21-source-only-check.js`).
