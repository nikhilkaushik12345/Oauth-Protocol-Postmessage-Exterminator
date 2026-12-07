# Slack postMessage token theft — Frans Rosén (2017, $3,000)

- **Source URL:** https://threatpost.com/slack-fixes-cross-origin-token-theft-bug/123997/ (secondary coverage of Rosén's Detectify writeup)
- **Researcher:** Frans Rosén (Detectify)
- **Year:** 2017 (reported 2017-02-17 via HackerOne; Slack responded in 33 minutes, fixed in under 5 hours; $3,000)
- **Read scope:** secondary article read in full (2026-12-07).

## Flow

Popup (`https://slack.com/call/me` opened from the attacker's page; the
attacker holds a window reference). **Not an OAuth authorization-code
leak** — included as the canonical precedent for postMessage-driven token
theft, and as the listener-side pattern the analyser must flag in any case.

## Credential location

In the WebSocket handshake: the `xoxs` session token (full account access)
sent as a parameter when the client (re)connects to a WebSocket.

## Gadget

The web app's `window` message listener did not validate `event.origin` or
`event.source`; the `/call` endpoint likewise. The attacker `postMessage`s
a `reconnect_url` event pointing the client at an attacker-controlled
WebSocket, plus a `goodbye` event to force the disconnect/reconnect — Slack
reconnects to the attacker's socket and sends the `xoxs` token there.

## Missing validation

No `event.origin` / `event.source` validation on the message listener or on
the `/call` endpoint. Rosén: "To work securely with postMessage you always
need to verify the origin of every message."

## PKCE / state verdict

**Not applicable** — no OAuth code exchange in this chain. The lesson is
the listener-side pattern: missing origin/source check + an
attacker-influenced sink (here, the WebSocket URL) = token exfiltration.

## Engine mapping

Checklist DD-09; technique row 9 / K-159. The engine models it as an
unguarded-listener receipt + WebSocket exfiltration (fixture
`24-websocket.js`). The matrix does **not** model WebSocket steering —
DD-09's matrix coverage is honestly empty (see `matrixNote` in
`src/checklist.js`); coverage comes from the runtime-taint and
receipt-validation capabilities instead.
