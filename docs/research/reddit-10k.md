# Reddit — Sign in with Apple, one-click account takeover (HackerOne #1567186, $10,000)

- **Source URL:** https://gist.githubusercontent.com/JohnPeng47/46a0010aaf40f54c6ce4c36986af217e/raw/eb4989ed3c422abb21386328ad5cfb4d9d9cd456/gistfile1.txt (gist mirror of the disclosed HackerOne report text)
- **Researcher:** Frans Rosén
- **Year:** 2022 ($10,000)
- **Read scope:** disclosed report text read in full (2026-12-07). The
  InfoSec Write-ups summary (Roberto, Aug 2022) was opened but only its
  first 27 lines were retrievable; this file follows the disclosed report
  text, which is authoritative here.

## Flow

Popup / redirect hybrid. The attacker page embeds a `www.redditmedia.com`
iframe; the victim clicks a link that opens the Apple sign-in flow for
Reddit.

## Credential location

URL fragment of the main window after login:
`https://reddit.com/#state=xxx&code=xxx&access_token=xxx`.

## Gadget

`window.name` + XSS on the sandbox domain `www.redditmedia.com`. The
redditmedia iframe passes the main window's current URL (query + fragment)
via `window.name`; the sandbox page creates the Apple sign-in link tainted
with the attacker's `state`, with `response_type` switched `code` →
`code+id_token` and `response_mode` switched to `fragment` (Reddit live
uses `response_mode=web_message`; Apple/Reddit did not disable the other
modes). Reddit's Apple OAuth app only allows `redirect_uri=https://reddit.com`.
After login, the XSS on redditmedia — same origin as the attacker's iframe
— reads the `window.name` of the iframe in the victim's main window and
exfiltrates the fragment. The attacker then completes the sign-in as the
victim by posting the stolen payload from an Apple-ID popup.

## Missing validation

- RP/IdP accepted response type/mode combinations the client never wired up;
  no validation of the unexpected `response_type`.
- Sandbox XSS on `www.redditmedia.com` (a GTM "jail" iframe that could run
  attacker-controlled script).
- The fragment was passed to the sandbox via `window.name`.

**Caution:** several secondary summaries redescribe this as a third-party
`postMessage` gadget broadcasting `location.href`. The disclosed report
text describes `window.name` + redditmedia XSS; the postMessage version is
unverified and is not used here.

## PKCE / state verdict

**No.** Attacker-supplied `state` (prepared in the attacker's own browser)
is the *mechanism*, not a defence; PKCE is likewise attacker-controlled
(the attacker initiates the flow with their own challenge/verifier).

## Engine mapping

Checklist DD-02, DD-03, DD-05, DD-13; technique rows 2, 3, 13 /
K-152, K-153, K-163. The engine models it as a response-type switch moving
the code into the fragment + a `window.name` carrier (fixtures
`22-fragment-switch.js`, `15-window-name.js`; matrix combos with
`responseType=code+id_token` and `credentialLocation=fragment`).
