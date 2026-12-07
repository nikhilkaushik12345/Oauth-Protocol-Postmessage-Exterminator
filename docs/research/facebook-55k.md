# Facebook JS SDK / xd_arbiter token leak — Amol Baikar ($55,000)

- **Source URL:** https://cybersecuritynews.com/facebook-account-take-over-vulnerability/ (secondary coverage; the original blog is no longer hosted at its original domain)
- **Researcher:** Amol Baikar
- **Year:** 2019–2020 (reported 2019-12-16; fixed January 2020; $55,000 — then the highest bounty for a client-side account-takeover vulnerability)
- **Read scope:** secondary article read in full (2026-12-07). The mechanism, dates and bounty below are as the secondary coverage reports them; the original writeup was not available to read.

## Flow

Iframe, **zero-click**. The JS SDK's `/connect/ping` endpoint issues a user
access token and redirects to `xd_arbiter`, a cross-domain helper
whitelisted by default for all apps; the SDK creates a proxy iframe and the
proxy returns token/code/status via `postMessage`. A malicious page loads
the flow in a hidden iframe — no popup, no click, no user interaction.

## Credential location

URL fragment (`#access_token=…`), read by a script on the static domain
(`staticxx.facebook.com`) and `postMessage`d to `window.parent` with
target `'*'`.

## Gadget

The `xd_arbiter` relay itself: a script on the static domain that reads
the fragment token and broadcasts it to any parent. The flaw had existed
~9–10 years.

## Missing validation

1. **No `X-Frame-Options`** — the whole flow was framable.
2. **`window.parent` as the message target** — no user interaction needed.
3. **Loose `redirect_uri` check on the `xd_arbiter` path** — the helper
   filename had to appear, but extra path segments were accepted, so the
   redirect could be steered to a *different* script on the same
   `staticxx.facebook.com` origin that read the fragment and broadcast it
   to any origin.

Facebook deprecated `/connect/ping` within hours and added a check to
`xd_arbiter`; Baikar bypassed the first fix via the core `/dialog/oauth/`
endpoint reached through a lightweight mobile subdomain redirect, and the
final fix required the exact helper file, blocked redirects to it, and
removed the script.

## Impact

Any Facebook / Instagram / Oculus account, plus any third-party site using
Login with Facebook. Leaked first-party GraphQL tokens allowed adding a
recovery phone number — full takeover even of "Only me" content. First-party
tokens were non-expirable and survived password changes.

## PKCE / state verdict

**Not applicable as a defence here.** This is an IdP-side redirect/relay
flaw, not a client code-exchange binding. The fixes are exact redirect
matching, an explicit (non-`*`) target origin, and framing denial.

## Engine mapping

Checklist DD-08; technique rows 8 / K-158. The engine models it as a
fragment-source → wildcard-send leak (fixtures `18-url-echo.js`,
`22-fragment-switch.js`; demo `dirty-leak`).
