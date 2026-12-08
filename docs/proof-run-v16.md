# Proof run v16 — held-out real bundles, re-measured with guard-aware sink classification

Date: 2026-12-08. Platform v16.0.0. Machine numbers in
`proof-run-v16.json` (this file is the human-readable summary; the JSON is
the record). Method unchanged from v14/v15: every tool is evaluated on the
**minified bundle** (the shipped artifact), never on the readable source.
Ground truth (`fixtures/proof-run/ground-truth.json`) was hand-labelled
from the readable sources **before any tool ran** on the bundles. The
v15 file (`docs/proof-run-v15.json` + `docs/proof-run-v15.md`) is the
before-baseline and is left untouched.

## What changed in v16

The v15 proof run's one remaining app-code false positive — 337's
guarded `document.body.innerHTML = event.data.html` sink — is killed by
guard-aware sink classification (`src/taint.js`): a DOM sink inside a
listener whose receipt is validated by a strong origin guard (exact /
allowlist / URL-component / anchored-regex) and whose tainted value is
receipt-derived is reclassified from a `dom-sink` leak to a
`guarded-sink` NON-LEAK (still visible in `taint.nonLeaks` with guard
evidence, never dropped). Non-DOM sinks are never suppressed. The
337 ground-truth note now says 18 claims, not 19 (the 1 app dom-sink
claim is the guarded-sink non-leak).

## Results per target (on the bundle)

| Target | v15 leak total | v16 app | v16 library | v16 unknown | True leaks found (app) | App-code FP leaks |
|---|---|---|---|---|---|---|
| 337-real-bundle-react | 19 | 0 | 18 | 0 | — (none to find) | 0 (was 1) |
| 338-real-bundle-vue | 0 | 0 | 0 | 0 | — | 0 |
| 339-real-bundle-sdk | 0 | 0 | 0 | 0 | — | 0 |
| react-popup-leak | 13 | 2 | 11 | 0 | url-echo-send, wildcard-send (2/2) | 0 (was 11) |
| vue-iframe-storage | 6 | 3 | 3 | 0 | storage, wildcard-send (2/2) + dom-sink* | 0 (was 4) |
| sdk-worker-channel | 4 | 4 | 0 | 0 | network-exfiltration, unguarded-receipt ×2, untrusted-origin-send (4/4) | 0 |

Totals: **FP leaks 34 → 0** (v14: 34; v15: 1; v16: 0), **zero true
leaks lost**, **unknown-origin 0 on all 6 targets**. Listener/sender
counts are unchanged from v15 on every target (337 L=2 S=2, 338 L=1
S=1, 339 L=2 S=1, react-popup-leak L=2 S=3, vue L=1 S=1,
sdk-worker L=2 S=1); Semgrep counts are unchanged too
(react-popup-leak 2, vue 1, rest 0).

*vue-iframe-storage's 3rd app leak is a TRUE leak the v14 ground truth
under-listed (see the v15 note): the app's own BroadcastChannel
receiver with no origin check writing received data to innerHTML. The
platform finds all 3.

## Per-kind attribution (bundle)

- 337: console 0/13/0, dom-sink 0/2/0, storage 0/2/0,
  untrusted-origin-send 0/1/0 (app/library/unknown). The dom-sink
  pair is now both library; the former app dom-sink survives as a
  `guarded-sink` non-leak in the analysis output.
- react-popup-leak: console 0/7/0, dom-sink 0/4/0, url-echo-send
  1/0/0, wildcard-send 1/0/0.
- vue-iframe-storage: console 0/2/0, dom-sink 1/1/0, storage 1/0/0,
  wildcard-send 1/0/0.
- sdk-worker-channel: unguarded-listener-receipt 2/0/0,
  untrusted-origin-send 1/0/0, network-exfiltration 1/0/0.

## What did not change

- Listener/sender detection, origin states, and Semgrep findings are
  identical to v15 on every target (guard-aware classification only
  reclassifies one guarded DOM sink).
- CodeQL was not re-run in v16 (its v14 numbers stand: 2 findings,
  both on sdk-worker-channel).
- webcrack: measured separately in v16 on a genuinely obfuscated target
  (`docs/webcrack-v16.json`): gain +2 listeners / +2 senders / +4 leaks
  (0 → full ground truth), integrated as an opt-in pre-stage
  (`scan --deobfuscate`, `deobfuscate` command). The proof-run targets
  here are minified, not obfuscated, so webcrack does not change them.
- DOM Invader: not run (no headless mode), as in v14/v15.
