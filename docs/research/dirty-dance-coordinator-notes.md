# Dirty Dance — coordinator's direct reading notes

Source: Frans Rosén, "Account hijacking using 'dirty dancing' in sign-in OAuth-flows",
Detectify Labs, 2022-07-06 (updated 2023-11-08).
URL: https://labs.detectify.com/writeups/account-hijacking-using-dirty-dancing-in-sign-in-oauth-flows/
Read directly by the night-shift coordinator 2026-12-08, lines 0–1095 of 1330.
The remaining lines 1095–1330 (gadget 4 web_message proxy, PKCE verdict,
countermeasures) were read in full live by the deep-research agent 2026-12-07
and are recorded in ~/workspace/research_notes/oauth-dirty-dance-taint-research-20261207-2112/report.md.
This file records only what the coordinator personally read; the tail is
sourced from that verified research report, not re-claimed as directly read.

## The theory (lines 97–109)
Rosén built a Chrome extension logging all postMessage listeners in every
window/tab. Weak/no-origin-check listeners are common; the question was
whether a live OAuth credential could be made to land on a page carrying
one. Theory: listeners with weak or no origin checks leak `location.href`
directly or indirectly. On a start page that is low impact; on an OAuth
error page with a live code/token in the URL, it is account takeover
without any XSS.

## Response types and modes (lines 44–94)
- Types: `code` + `state` (single-use, needs client secret server-side);
  `id_token` (signed JWT); `token` (multi-use access token).
- Modes: query (`?code=xxx&state=yyy`, Apple `response_mode=query`,
  Google/Facebook `response_type=code`); fragment (`#access_token=...`,
  client-side only, never in server logs; Apple/Microsoft
  `response_mode=fragment`; Google/Facebook/Atlassian for id_token/token);
  web_message (IdP postMessages result to a fixed origin — Apple
  `response_mode=web_message`, Google `redirect_uri=storagerelay://...`,
  Facebook `redirect_uri=https://staticxx.facebook.com/.../connect/xd_arbiter/...`);
  form_post (Apple `response_mode=form_post`; Google GSI
  `ux_mode=redirect&login_uri=...`). GSI is a wrapper: token by form-POST
  or postMessage.
- Happy dance removes the token from the URL. The attack needs a
  non-happy path where it is not.

## Break primitive 1 — break `state` intentionally (lines 165–184)
Invalid `state` means the RP never consumes the code (it must validate
state before the server-side token call), but the code stays valid and
redeemable by whoever holds it. Chain: attacker starts a flow, keeps
their own valid `state`, crafts a victim link with the attacker's state,
victim signs in, RP rejects the state → error page, gadget leaks the
code, attacker redeems it with their own state.

## Break primitive 2 — response-type / response-mode switching (lines 186–291)
No IdP Rosén saw lets a client restrict which response types/modes it
supports. OIDC rule: if any requested value needs the fragment, the
whole response goes in the fragment. So `response_type=code` →
`?code=xxx&state=yyy`, but `response_type=code,id_token` →
`#code=xxx&state=yyy&id_token=...`. Same for Apple with
`response_mode=fragment`. The RP, expecting query, does not consume it.

## Break primitive 3 — redirect_uri quirks (lines 293–381)
Spec requires exact string matching (except localhost ports). Observed
violations: case-shifting (`/callback` → `/CaLlBaCk`, fragment intact);
extra path (`/callbackxxx`); extra query/fragment inside redirect_uri
(`/callback%3fcode=xxx%26` → `?code=xxx&code=<real-code>`,
`/callback%23id_token=...` → `#id_token=...`); extra registered
redirect URIs (5 of 125 Google flows also accepted the start page
`https://example.com[/]`, `https://www.example.com[/]`).
Limiter: for `response_type=code` the token-exchange step re-validates
`redirect_uri`, so a quirk alone cannot mint a token; for `token` /
`id_token` there is no last-step validation.
Non-happy outcomes: (1) error page; (2) start page; (3) login page,
(3.1) with parameters kept or (3.2) stripped; (4) redirect back to the
IdP retrying (safe). Rosén focused on 1, 2, 3.1.

## Gadget 1 — weak/no-origin postMessage listener echoing the URL (lines 425–466)
Analytics SDK listener: sending `{"type":"sdk-load-embed"}` from another
origin made it reply with `location.href`. Attack: attacker link → victim
clicks → non-happy path with code/token in URL and the listener loaded →
attacker tab postMessages the trigger → listener replies with the URL →
attacker extracts code/token and signs in as the victim. First chain
found in the wild reported 12 May 2022.

## Gadget 2 — XSS on a sandbox / third-party domain (lines 468–709)
Sammouda's 14 May 2022 Facebook/Gmail chain is the parallel discovery
(sandbox iframe URL carries the sensitive URL as a parameter; XSS on the
sandbox domain reads it).
Variant (a) `window.name` carrier: RP page loads an iframe whose `name`
is `JSON.stringify(window.location)` (old cross-domain data-passing
technique); sandbox domain has trivial XSS
(`/embed_iframe?src=javascript:...`). Attacker embeds the sandbox iframe
with XSS loading attacker script; script opens the victim OAuth flow in
a new window, polls every 500 ms for the victim window's iframe, reads
its `window.name` (same-origin with the attacker's own sandbox iframe)
and postMessages it back with `'*'`.
Variant (b) source-only check + `loadJs`: iframe checks only
`e.source === window.parent` (not origin) and honours `loadJs` (load
arbitrary script URL) and `initConfig` (receives config incl.
`location.href`). Attacker page, as the iframe's parent, sends `loadJs`
with attacker script; injected script installs a forwarder
(`onmessage` → `top.opener.postMessage(e.data, '*')`) and triggers
`initConfig`, so the victim URL flows: victim page → sandbox iframe →
attacker script → attacker opener.

## Gadget 3 — third-party storage / analytics / chat (lines 711–1095)
Variant (a) analytics storage iframe: main window postMessages
`{type:'put', key:'last-url', value: location.href}` (including
`?code=...#access_token=...`) to a storage iframe that persists it in
the analytics origin's localStorage. Listener has configurable
block-list / allow-list + `parent`-only check; on the vulnerable site
no allow-list was configured, so any parent could register `{type:'sync'}`
and receive every storage change by postMessage. Attack: attacker iframes
`storage.html`, sends sync, opens the victim OAuth link; when the victim
lands on the non-happy path the storage updates and the attacker's
listener receives the victim URL.
Bypass of a properly configured allow-list: the same CDN served
customer-uploaded images/SVGs; an SVG with an XSS payload served from
the customer subdomain, combined with an S3 quirk (URL-encoded slash
`img%2f...` still resolves but drops the `Content-Security-Policy:
default-src 'self'` header), gave script execution on the storage
origin with an empty allow-list. Reported to the analytics provider.
Variant (b) chat widget: present on all pages including error pages.
One listener with no origin check only starts the chat popup; a second,
strict-origin listener receives the chat `api-token` and `init`. The
widget announces its `api-token` to its parent by postMessage and
stores it in its own origin's localStorage; the parent then calls the
chat API (CORS-restricted to the configured site origin) sending
`location.href` as `current_page`, and gets back websocket tokens.
Attacker: iframe the chat widget, harvest the `api-token` via
postMessage (reloading until a token exists), remotely trigger
`launch-chat` on the victim window by postMessage, then call the chat
API server-side with a forged `Origin` header (CORS is browser-only)
and poll `api_data.current_url` until it contains the victim's
`access_token`.

## Tail (from the verified research report, not directly re-read here)
- Gadget 4 (hypothetical): `web_message` proxy — IdP delivers the token
  by postMessage to any URL on a valid domain (origin-level, no path
  validation); a page that proxies messages to its opener routes the
  token to the attacker via double `window.open`.
- PKCE does NOT stop it: the attacker supplies their own
  `code_challenge`/`code_verifier` when crafting the victim's link.
- Defences (Rosén): the page rendered as a result of the authorization
  response — including error pages — SHOULD NOT include third-party
  resources (OAuth 2.0 Security BCP §4.2.1, miscategorised under
  "Credential Leakage via Referer Headers" — no Referer is involved);
  clients should enable only the response types/modes they support;
  inventory every page in the dance including exception/error pages;
  no third-party scripts on those pages, including anything added later
  via Google Tag Manager. Some weak listeners were first-party code.

## What the engine must model (derived checklist)
- Dance-break matrix: state × response_type × response_mode ×
  redirect_uri → landing page + credential location (query/fragment/
  postMessage/form-body/none).
- Gadget inventory per landing page (incl. error pages): every
  postMessage listener + its origin guard + what it emits; every
  third-party script/iframe origin; every `window.name` write/read;
  every storage put/get/sync; every server round-trip carrying the URL.
- Taint: `location.href` (query + fragment) as a source; sinks are
  wildcard postMessage, storage put, `window.name` write, Referer
  subresource, and server API calls carrying `current_page`.
- Stitching: a leak is confirmed only when the static path and a
  dynamic canary observation agree on source, sink, landing page,
  mutation.
