# Semrush OAuth postMessage code leak — HackerOne #314814 (2018) and IDN-homograph redirect bypass #861940 (2020)

- **Source URL:** https://cybersixt.com/bounty/reports/314814 (CyberSIXT summary of the public report)
- **Researcher:** not named in the sources read (the CyberSIXT summary does not name the reporter; the HackerOne report pages were not opened directly)
- **Year:** 2018 (#314814, disclosed 17 Apr 2018); 2020 (#861940, researcher Yassine Aboukir, per secondary sources)
- **Read scope:** CyberSIXT summary read in full (2026-12-07). Bounty amounts for these two were not established in the sources read. Treat the #861940 attribution (Yassine Aboukir, 2020) as secondary-only.

## Flow (#314814)

Popup. Attacker page `window.open`s `oauth2/authorize` (public client
`seoquake`); the victim approves.

## Credential location (#314814)

Authorization `code` in the query of the success-page URL
(`/oauth2/success?code=…`).

## Gadget (#314814)

The success page ran `opener.postMessage({url: location.href}, '*')` with
no opener-origin check; any opener could read the code and exchange it
(public client_id/secret) for access + refresh tokens, giving access to
user info, projects and site-audit data. This is the purest instance of the
analyser's target pattern: sensitive URL → `postMessage` → `'*'`.

## Missing validation (#314814)

No validation of the opener's origin on the success page; wildcard target
origin on the postMessage.

## Flow (#861940)

Redirect — `redirect_uri=https://oauth.šemrush.com/cb` (punycode
`xn--emrush-9jb.com`) passed a Latin-only string check on the validator.

## Missing validation (#861940)

No Unicode→punycode normalisation before comparison (IDN homograph).

## PKCE / state verdict

**No for #314814.** The attacker opens the flow themselves, so any PKCE
challenge/verifier and `state` are attacker-chosen; the leak is
post-redemption exposure, not code interception from a victim-initiated
flow. For #861940, PKCE stops *redemption* of a victim-initiated code but
does not stop the code/token being *delivered* to the attacker host, and
is useless for `token`/`id_token` (delivered directly, no exchange).

## Engine mapping

Checklist DD-04 (gadget 1), DD-11 (redirect_uri bypass families);
technique rows 4, 11 / K-154, K-161. The engine models #314814 as a
URL-echo wildcard send (fixture `18-url-echo.js`) and #861940 as a
non-exact `redirect_uri` match (matrix `redirectUri` dimension).
