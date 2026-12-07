# Dirty dancing in sign-in OAuth flows — Frans Rosén / Detectify (2022)

- **Source URL:** https://labs.detectify.com/writeups/account-hijacking-using-dirty-dancing-in-sign-in-oauth-flows/
- **Researcher:** Frans Rosén (Detectify)
- **Year:** 2022 (published 2022-07-06, updated 2023-11-08; PortSwigger Top 10 Web Hacking Techniques of 2022 #1)
- **Read scope:** read in full (live, 2026-12-07; 1,330 lines). This file summarises that read; the full research record is `~/workspace/research_notes/oauth-dirty-dance-taint-research-20261207-2112/report.md` §1 and §3 rows 1–7.

## Flow

Popup / redirect. The attacker starts a sign-in OAuth flow with their own
`state` / `code_challenge`, then gets the victim to complete it; the
relying party (RP) fails to consume the issued credential on a non-happy
path, leaving it live in the URL on an error / start / login page, where a
low-impact "gadget" leaks `location.href` to the attacker. No XSS on the RP
itself is needed.

## Credential location

URL query (`?code=…` on the error page) or URL fragment
(`#code=…&id_token=…` after a response-type switch) on the non-happy-path
page; also postMessage payload (`response_mode=web_message`) and POST body
(`response_mode=form_post`).

## Break primitives (how the dance is broken)

1. **Invalid state.** Attacker-supplied `state` is rejected by the RP; the
   code is never consumed but stays valid and redeemable by whoever holds it.
2. **Response-type / response-mode switching.** `code` → `code,id_token`
   moves the code into the fragment (OIDC rule: any fragment-requiring value
   forces the whole response into the fragment), where the query-only handler
   never consumes it. Switching `response_mode` (e.g. `web_message` →
   `fragment`/`query`) has the same effect — the IdP honours modes the RP
   never wired up.
3. **redirect_uri quirks.** Case-shifting the path, extra path suffix, extra
   query/fragment inside `redirect_uri`, extra registered redirect URIs
   (of 125 Google sign-in flows catalogued, 5 also accepted the site start
   page). All violate exact-string matching (OAuth 2.0 Security BCP).

## Gadgets (how the URL leaks)

1. **Weak / no-origin postMessage listener echoing `location.href`**
   (e.g. an analytics SDK): trigger message → reply with the current URL
   to any opener with `'*'`.
2. **XSS on a sandbox / third-party domain:** (a) `window.name` carrier —
   the RP puts `JSON.stringify(window.location)` into an iframe's `name`,
   and XSS on the sandbox domain reads it; (b) `postMessage`-driven script
   load in a sandboxed iframe (`source`-only check + `loadJs`).
3. **Third-party storage / analytics / chat widget storing the URL:**
   localStorage `last-url` + `sync`/`storage` event; chat `api-token`
   announced to any parent + server-side `current_page` registration.
4. **(Hypothetical) web_message proxy:** a page proxying IdP
   `web_message` payloads to its opener with `'*'`.

## Missing validation

- The RP renders a page (with third-party code) while a live credential is
  still in the address bar — including on error pages.
- Listeners that do not check `event.origin` (or check it weakly) and reply
  with location-derived data; `'*'` target origin on replies.
- `window.name` used as a credential carrier; `source`-only checks;
  allow-lists empty or bypassable; CORS mistaken for authentication.
- IdP/RP accept response-type/mode combinations the client never wired up;
  `redirect_uri` not compared exactly.

## PKCE / state verdict

**Neither stops it.** PKCE binds code→redeemer, and the attacker *is* the
redeemer by construction (their own `code_challenge`/`code_verifier`).
`state` binds the flow to its initiator, and the attacker *is* the
initiator (their own valid `state`). Both are session-binding assertions,
not taint sinks. What stops it: exact `redirect_uri` matching, allow-listing
only the response types/modes actually used, scrubbing the credential from
the URL on any failure before rendering, and loading no third-party
resources/scripts on any page in the dance, including error pages
(RFC 9700 §4.2.4).

## Engine mapping

Checklist DD-01…DD-07; matrix combos (state × response_type ×
response_mode × redirect_uri); demo flows `dirty-leak` (leak) and
`dirty-safe` (scrubbed); canary tracer (leak reaches localStorage,
window.name, subresource-url, wildcard postMessage; safe reaches none).
