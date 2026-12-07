# Sammouda Facebook/Gmail chain — coordinator's direct reading notes

Source: Youssef Sammouda (sam0), "Multiple bugs chained to takeover
Facebook Accounts which uses Gmail",
https://ysamm.com/uncategorized/2022/05/14/bug-chain-to-achieve-facebook-account-takeover-of-users-signed-up-with-gmail-accounts.html
Published 2022-05-14. Reported 2022-02-16, acknowledged 2022-02-22,
fixed 2022-03-21, $44,625 awarded 2022-05-14 (7,000 Diamond League
bonus + 2,625 Bounty Delay bonus).
Read directly by the night-shift coordinator 2026-12-08, all 129 lines.

## Chain (in order)
1. **Facebook Checkpoint leaks any visited URL to the sandbox domain.**
   Checkpoint loads Google reCAPTCHA in an iframe on `www.fbsbx.com`
   (to avoid third-party Google code on the main domain) and, for
   unknown reasons (possibly logging), shares the current URL with the
   sandbox as a `referer=` parameter:
   `https://www.fbsbx.com/captcha/recaptcha/iframe/?referer=<facebook-URL>`.
   Worse: any URL visited on `www.facebook.com` while checkpointed
   redirects to the checkpoint with the previous URL in a `next=`
   parameter, so the OAuth callback URL leaks too:
   visited `https://www.facebook.com/eg_oauth_callback_endpoint?code=code`
   → checkpoint `?next=https://www.facebook.com/eg_oauth_callback_endpoint%3Fcode%3Dcode`
   → iframe `?referer=<checkpoint-URL-with-next>`.
2. **XSS in `www.fbsbx.com`, intended by design.** Facebook lets
   developers upload HTML files (playable preview tool,
   developers.facebook.com/tools/playable-preview/), hosted on
   `www.fbsbx.com`. Sammouda notes it was kept even after the report
   because it is by design; the lesson he draws is to use a separate
   sandbox subdomain per feature and never set `document.domain` to
   the top-level domain on sandbox domains.
3. **Logout CSRF + Login CSRF.** The victim is normally not in
   Checkpoint, so the attacker logs the victim out and logs them into
   the attacker's own (checkpointed) Facebook account. The takeover
   then targets a third-party OAuth provider Facebook uses: Gmail.
4. **SOP & COOP window relationship.** The XSS page (window 2, on
   `fbsbx.com`) accesses `opener.frames[0].location.href` — the opener
   is window 1 (facebook.com checkpoint page), `frames[0]` is the
   reCAPTCHA iframe on `fbsbx.com`, same-origin with window 2, so its
   `location.href` (containing the stolen code) is readable. The only
   protection that could have prevented this was COOP
   (Cross-Origin-Opener-Policy), which Facebook was applying broadly
   but apparently not on the callback/checkpoint endpoints.
5. **Attack steps.** Uploaded script on `fbsbx.com` does: (1) logout
   CSRF, (2) login CSRF, (3) `window.open` Google OAuth
   (`redirect_uri=https://www.facebook.com/oauth2/redirect/`,
   `response_type=permission code id_token`, scope email profile
   openid) — redirects to checkpoint `?next=<URL_WITH_CODE>` where
   URL_WITH_CODE is `www.facebook.com/oauth2/redirect/?code=Gmail_Code`;
   (4) wait, read `TARGET.frames[0].location.href`, extract Google
   OAuth code and id_token. Then: extract the email from the id_token,
   start password recovery on facebook.com (to set the right `sfui`
   cookie), choose Gmail connect, and visit
   `https://www.facebook.com/oauth2/redirect/?state=STATE&code=CODE`
   using the state from the earlier redirect — the response contains a
   link (with a nonce in `/recover/password/`) to access the victim
   account.

## What the engine must model (derived checklist)
- URL parameters as taint carriers: `referer=` and `next=` parameters
  that embed a full sensitive URL — the engine must treat a URL
  embedded inside another URL's parameter as tainted, recursively.
- Sandbox domains: any iframe whose src carries a sensitive URL as a
  parameter is a sink; XSS-by-design on a sandbox domain (uploadable
  HTML) turns it into a same-origin reader.
- Cross-window reads: `opener.frames[i].location.href` as a sink when
  the reader is same-origin with the frame — no postMessage needed.
- COOP as a guard: absence of Cross-Origin-Opener-Policy on
  callback/checkpoint endpoints is a missing validation the engine
  should flag (header inventory per page in the dance).
- Login/logout CSRF as chain enablers: the engine's lifecycle tracer
  should note CSRF-able session transitions that put the victim into
  an attacker-controlled account state.
- PKCE/state verdict: the stolen `state` from the earlier redirect
  was REUSED by the attacker to construct the final redemption URL —
  state is not a defence when the attacker can observe it. PKCE is
  not mentioned in the writeup.
