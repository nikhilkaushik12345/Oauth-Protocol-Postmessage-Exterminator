# Proof run v15 — held-out real bundles, re-measured with app-vs-library attribution

Date: 2026-12-08. Platform v15.0.0. Machine numbers in
`proof-run-v15.json` (this file is the human-readable summary; the JSON is
the record). Method unchanged from v14: every tool is evaluated on the
**minified bundle** (the shipped artifact), never on the readable source.
Ground truth (`fixtures/proof-run/ground-truth.json`) was hand-labelled
from the readable sources **before any tool ran** on the bundles. The
v14 file (`docs/proof-run-v14.json` + `docs/proof-run-v14.md`) is the
before-baseline and is left untouched.

## What changed in v15

The v14 proof run's headline loss was precision on real bundles: the
taint engine reported framework-internal sinks as leaks (19 / 11 / 4
extra claims on the three framework bundles). v15 separates app code
from bundled library code in taint reporting (`src/attribution.js`):
each leak's sink location is resolved through the bundle's sibling
source map to its original source; originals under `node_modules/` (or
the bundler runtime) are `library`, the app's own sources are `app`,
and anything unresolvable is `unknown` — never guessed. The proof-run
script now stages the `.map` files alongside the bundles (the map is
part of the shipped artifact) and reports `leaksApp / leaksLibrary /
leaksUnknown` per target. Library leaks are reported distinctly, never
dropped: the totals still count them.

## Results per target (on the bundle)

| Target | v14 leak total | v15 app | v15 library | v15 unknown | True leaks found (app) | App-code FP leaks |
|---|---|---|---|---|---|---|
| 337-real-bundle-react | 19 | 1 | 18 | 0 | — (none to find) | 1 (was 19) |
| 338-real-bundle-vue | 0 | 0 | 0 | 0 | — | 0 |
| 339-real-bundle-sdk | 0 | 0 | 0 | 0 | — | 0 |
| react-popup-leak | 13 | 2 | 11 | 0 | url-echo-send, wildcard-send (2/2) | 0 (was 11) |
| vue-iframe-storage | 6 | 3 | 3 | 0 | storage, wildcard-send (2/2) + dom-sink* | 0 (was 4) |
| sdk-worker-channel | 4 | 4 | 0 | 0 | network-exfiltration, unguarded-receipt ×2, untrusted-origin-send (4/4) | 0 |

Totals: **FP leaks 34 → 1** (a 97% reduction), **zero true leaks
lost**, **unknown-origin 0 on all 6 targets**. Listener/sender counts
are unchanged from v14 on every target (337 L=2 S=2, 338 L=1 S=1, 339
L=2 S=1, react-popup-leak L=2 S=3, vue L=1 S=1, sdk-worker L=2 S=1);
Semgrep counts are unchanged too (react-popup-leak 2, vue 1, rest 0).

## The two app-code leaks that remain, honestly

**337's 1 app leak is a genuine residual false positive** — a
different precision issue from the framework noise, and separation
does not hide it. It is the `document.body.innerHTML =
event.data.html` sink in the app's own `main.jsx`, inside a listener
guarded by an exact-origin check (`event.origin !==
'https://app.example.com'`). The taint engine flags the innerHTML sink
without consulting the receipt guard, so it reports a sink that only
the trusted origin can feed. The fix for that one is guard-aware sink
classification, not attribution — recorded as the next precision item,
not papered over.

**vue-iframe-storage's 3rd app leak is a TRUE leak the v14 ground
truth under-listed, not a false positive.** The v14 ground-truth list
named 2 kinds (storage, wildcard-send), and the v14 table counted both
dom-sinks as FP. Attribution shows one dom-sink is Vue-runtime
internal (library) and the other is the app's own code:
`channel.onmessage = (event) => { document.body.innerHTML =
event.data.html; }` — a BroadcastChannel receiver with no origin
check writing received data to innerHTML. That is a genuine
unguarded-receipt dom-sink leak. The ground-truth "leaks" field for
this target should have named 3 kinds; the platform finds all 3. No
ground-truth file was edited to make this claim — the source above is
quoted from `fixtures/proof-run/vue-iframe-storage/src/main.js`.

## Per-kind attribution (bundle)

- 337: console 0/13/0, dom-sink 1/2/0, storage 0/2/0,
  untrusted-origin-send 0/1/0 (app/library/unknown).
- react-popup-leak: console 0/7/0, dom-sink 0/4/0, url-echo-send
  1/0/0, wildcard-send 1/0/0.
- vue-iframe-storage: console 0/2/0, dom-sink 1/1/0, storage 1/0/0,
  wildcard-send 1/0/0.
- sdk-worker-channel: unguarded-listener-receipt 2/0/0,
  untrusted-origin-send 1/0/0, network-exfiltration 1/0/0. The two
  receipt leaks now carry locations (v15 taint.js fix: receipt leaks
  previously read `listener.location`, which is always undefined —
  listeners carry `registration.location`) and attribute to app code
  (`src/index.js`, `worker.js`).

## What did not change

- Listener/sender detection, origin states, and Semgrep findings are
  identical to v14 on every target (the attribution pass is additive).
- CodeQL was not re-run in v15 (its v14 numbers stand: 2 findings,
  both on sdk-worker-channel); the v15 script's `--platform-only`
  flag skips Semgrep for CI, where Semgrep is not installed.
- webcrack: no obfuscated target became available in v15, so it was
  not re-measured (recorded as not available, per the v15 brief).
- DOM Invader: not run (no headless mode), as in v14.
