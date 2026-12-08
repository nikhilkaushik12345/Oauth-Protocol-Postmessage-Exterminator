# Proof run v14 — held-out real bundles, head-to-head

Date: 2026-12-08. Platform v14.0.0. Machine numbers in
`proof-run-v14.json` (this file is the human-readable summary; the JSON is
the record). No home advantage: every tool was evaluated on the **minified
bundle** (the shipped artifact), never on the readable source. Ground truth
(`fixtures/proof-run/ground-truth.json`) was hand-labelled from the readable
sources **before any tool ran** on the bundles.

## Targets (6)

| Target | What it is | Truth L / S | True leaks |
|---|---|---|---|
| 337-real-bundle-react | React Router callback app (existing bundle) | 2 / 2 (app + React scheduler MessageChannel) | none (guarded) |
| 338-real-bundle-vue | Vue mounted listener (existing bundle) | 1 / 1 | none (guarded) |
| 339-real-bundle-sdk | SDK bus forwarder (existing bundle) | 2 / 1 (window listener + bus subscriber) | none (guarded) |
| react-popup-leak | NEW React popup: unguarded listener echoes `location.href` wildcard; code forwarded wildcard | 1 / 2 (+ scheduler: bundle 2 / 3) | url-echo-send, wildcard-send, unguarded-listener-receipt |
| vue-iframe-storage | NEW Vue iframe embed: code to localStorage + parent wildcard; BroadcastChannel receiver, no origin check | 1 / 1 | storage, wildcard-send |
| sdk-worker-channel | NEW plain SDK + Worker: code received unguarded, posted to a Worker, fetched to a third party | 2 / 1 | network-exfiltration, unguarded-listener-receipt |

The three new apps were built locally with esbuild (same settings as
`scripts/build-real-bundles.js`; builder `scripts/build-proof-run.js`).
Sources use only React/Vue (MIT, already devDependencies) and synthetic
OAuth code — no real IdP, no real tokens, no live calls.

## Tool versions

- Platform: v14.0.0 (this tree).
- Semgrep 1.188.0, repo rules `semgrep/rules/postmessage.yml` (2 rules:
  `postmessage-wildcard-target-origin`,
  `postmessage-missing-origin-check-before-innerhtml`).
- CodeQL 2.27.6, queries `MissingOriginCheck` (CWE-020) +
  `PostMessageStar` (CWE-201); database built from the 6 staged bundle
  dirs only (`bash scripts/proof-run-codeql.sh`, CSV in
  `proof-run-v14-codeql/results.csv`).
- webcrack 2.16.0 (installed, measured, then uninstalled — see below).
- DOM Invader: **not run** — no headless mode. The platform's canary
  tracer (CDP, on the demo flows) is the documented reference, as in v13.
  No DOM Invader result is claimed.

## Results per target (on the bundle)

| Target | Platform L/S | Platform true leaks found | Platform extra (FP) leaks | Semgrep findings | CodeQL findings |
|---|---|---|---|---|---|
| 337 | 2 / 2 | — (none to find) | 19 (console 13, dom-sink 3, storage 2, untrusted-origin-send 1) | 0 | 0 |
| 338 | 1 / 1 | — | 0 | 0 | 0 |
| 339 | 2 / 1 | — | 0 | 0 | 0 |
| react-popup-leak | 2 / 3 | url-echo-send 1, wildcard-send 1 | 11 (console 7, dom-sink 4) | 2 (wildcard) | 0 |
| vue-iframe-storage | 1 / 1 | storage 1, wildcard-send 1 | 4 (console 2, dom-sink 2) | 1 (wildcard) | 0 |
| sdk-worker-channel | 2 / 1 | network-exfiltration 1, unguarded-receipt 2, untrusted-origin-send 1 | 0 | 0 | 2 (MissingOriginCheck: main listener + worker listener) |

## Wins and losses, honestly

**Platform WINS**
- Found the true leaks on all 3 leaky targets (2/2 leak kinds on
  react-popup-leak, 2/2 on vue-iframe-storage, 2/2 on
  sdk-worker-channel), including the worker network exfiltration that
  neither Semgrep nor CodeQL's two queries model at all.
- Listener/sender detection correct on all 6 bundles, including the
  React scheduler MessageChannel pair and the SDK bus subscriber that
  the other tools do not count.
- On the readable sources (after the JSX fix below) the platform is
  exact on every target: 337 src L=1 S=1, 0 leaks; react-popup-leak src
  L=1 S=2, url-echo-send + wildcard-send.

**Platform LOSES**
- **Framework-internal noise.** On real bundles the taint engine flags
  sinks inside bundled library code as leaks: 19 extra claims on 337
  (console/storage/dom-sink from React/React-Router internals), 11 on
  react-popup-leak, 4 on vue-iframe-storage. Against app-code ground
  truth these are false positives. The platform does not currently
  distinguish app code from bundled library code. Semgrep and CodeQL
  reported 0 false positives on these targets — but at the cost of the
  misses below.
- **JSX/TSX sources were invisible (fixed in v14).** The proof run
  exposed that `scanDirectory` only collected `.js/.mjs/.cjs`, so both
  React sources scored 0 files / 0 listeners / 0 senders while Semgrep
  found the 2 wildcard sends in the react-popup-leak source. The Babel
  parser already enabled the jsx + typescript plugins; only file
  collection excluded the extensions. Fixed in v14 (`src/scan.js`
  `JS_EXTS`, `src/modules.js`, `src/project.js`,
  `src/scoped-taint.js`), pinned by 3 tests in `tests/v14.test.js`
  (18/18 green). This is a v14 fix the proof run earned, not a
  pre-existing claim.

**Semgrep WINS / LOSES**
- Win: found both wildcard sends on react-popup-leak and the wildcard
  send on vue-iframe-storage, on bundle and source alike; 0 false
  positives.
- Loss: 0 findings on sdk-worker-channel — its rules model window
  `postMessage` only, so the worker exfiltration and the unguarded
  worker listener are invisible to it. Its
  `missing-origin-check-before-innerhtml` rule also misses the
  BroadcastChannel receiver in vue-iframe-storage (channel.onmessage,
  not a window handler).

**CodeQL WINS / LOSES**
- Win: flagged both unguarded listeners on sdk-worker-channel
  (bundle.js:1:181, worker.js:4:35) — the only tool besides the platform
  to flag any listener there; 0 false positives.
- Loss: 0 findings on both framework bundles (react-popup-leak,
  vue-iframe-storage). Its models do not resolve the handlers/sends
  inside minified React/Vue output — the same failure mode as v13's
  337 miss. It finds nothing the platform misses, and misses 2 of the
  3 leaky targets outright.

## webcrack integration (survey candidate #4)

webcrack 2.16.0 installed and ran on all 6 bundles. Measured detection
gain: **0 on every target** — listeners, senders, and leak counts on the
deobfuscated output are identical to the raw bundle on all 6 targets
(sdk-worker-channel needed its worker.js deobfuscated too; the first
attempt omitted it and lost the network-exfiltration finding — an
artifact of the invocation, corrected and re-measured identical).
The bundles are minified, not obfuscated, so this does not generalise to
obfuscated targets. Verdict: **not integrated as a pre-stage**; the
devDependency was uninstalled after measurement. Re-measure on an
obfuscated target in v15 if one is available.

Other survey candidates: FrogPost is extension-bound with no CLI
(oracle only, not runnable headless here); fransr/postMessage-tracker is
a design reference (licence unverified); PMHook has no repo. The survey
agent also landed real trial runs (`docs/research/tool-survey/`,
12-fixture trial subset with the platform baseline in
`platform-baseline-summary.txt`); the two best candidates were
**re-run and verified by hand in v14** (identical output to the survey's
trial files):

- **eslint-plugin-browser-security 3.1.9** (Interlace, 3 rules):
  re-run reproduces the survey's 9 messages exactly. Scored against the
  trial baseline (5 unguarded listeners, 2 wildcard sends): origin-check
  rule 3 TP (02, 42, 68) + 2 FP (07 indirect-helper, 08 partial —
  both guarded) + 2 FN (16 flagged only via innerHTML; 160's
  re-registered unguarded listener missed entirely); wildcard rule 2/2.
  The platform scores 5/5 listeners, 0 FP, 2/2 wildcards.
- **SemSec robusta-vibe Semgrep rules** (semsec-js-taint.yaml +
  semsec-react-vue.yaml, MIT): re-run with Semgrep 1.188.0 reproduces
  the survey's 18 results exactly. no-origin rule: 4 TP + **7 FP**
  (01 exact, 04 regex, 07 indirect, 08 partial, 42's guarded listener,
  57 allowlist, 74 URL-wrapped exact — every indirect validation shape
  the platform resolves) + 1 FN (160); wildcard rule 2/2; innerHTML
  rule 5 hits with no validation linking.
- ast-grep (pattern only), Bearer (generic innerHTML XSS), nodejsscan
  (no postMessage findings), XSSMap (0 flows; needs a live server and a
  browser — verification disabled here), JSXRay (0 warnings on all 12
  fixtures): no postMessage detection gain.

Verdict (updated by the parent's integration direction): **semsec
integrated in v14** — see the next section. eslint-plugin-browser-security
remains not integrated (strictly worse on listener validation, and its
wildcard findings duplicate the platform's own shipped Semgrep rules);
Bearer and ast-grep are recorded as v15 candidates (corroboration value
only on the measured set — the platform misses nothing there — so they
did not justify a new binary/dependency inside v14).

### semsec integration (v14 — `semgrep/rules-extra/`, `scripts/cross-check-semsec.js`, `docs/cross-check-semsec-v14.json`)

Picked by measured gain + integration cost: semsec is the only candidate
that adds a signal the platform's own Semgrep rules lack (a listener
locator) at zero new-dependency cost — Semgrep 1.188.0 was already
installed and verified here, and the two YAMLs were already in the repo
as survey evidence. Bearer was the survey's #1 by breadth but needs a
73 MB binary download for corroboration value only; ast-grep's gain is
narrow (innerHTML locator 3/4 vs the platform's own 2/4).

What was wired in: the two rule files copied to canonical
`semgrep/rules-extra/semsec-react-vue.yaml` (20 rules) +
`semsec-js-taint.yaml` (8 rules); `scripts/cross-check-semsec.js`
runs them with the existing Semgrep install over a corpus, compares
every finding against the deterministic analyser, and writes
`docs/cross-check-semsec-v14.json`. The comparison treats the rules as
LOCATORS, not verdicts, and measures them per listener / per sender.

Full-corpus numbers (1489 fixtures, Semgrep 1.188.0, one measured run —
see the nondeterminism note below): **1358 findings over 1050 files**
(no-origin 569, innerHTML 429, wildcard 339, eval-usage 18,
localstorage-token 3). no-origin locator: **77 hits on unguarded
listeners, 492 FPs on guarded listeners (491 files — every indirect
validation shape the platform resolves), 139 unguarded listeners missed**
(named-function, conditional-handler, bus and channel listeners the
inline-function pattern cannot see). Hits + misses = 216, the platform's
whole walked-corpus unguarded count, so the accounting closes.
Wildcard: **339/339 findings agree with platform WILDCARD senders;
platform senders covered 339/339, 0 uncovered.** innerHTML: **54
findings inside unguarded listeners, 370 inside guarded listeners, 5
unmatched** (the rule is a generic XSS locator; the platform's dom-sink
leak is credential-taint only, so the two are different signals and the
comparison is per listener, not per leak). Platform denominators on the
walked corpus (1582 files): 1453 listeners, 216 unguarded, 339 wildcard
senders (exact figures in the JSON record).

Nondeterminism, honestly recorded: Semgrep's results on this corpus
vary run to run ONLY inside `fixtures/337-real-bundle-react/bundle.js`
(minified React): four runs measured 1341/1345/1358/1371 findings;
no-origin was stable at 569 in all four, localstorage at 3; wildcard
337–339, innerHTML 424–429, eval-usage 8–18. Under CPU contention
Semgrep finds fewer matches in the minified bundle. The test pins the
stable counts exactly and the volatile ones as ranges.

Verification by hand (not trusted from the survey): the canonical rule
copies reproduce the survey's trial numbers exactly (18 findings:
11/5/2); the trial comparison reproduces the hand-scored split
(4 hits / 7 FPs / 1 miss; wildcard 2/2; innerHTML 4 unguarded / 1
guarded). A live smoke test in `tests/v14.test.js` runs the rules on
01/02/17 and asserts the locator semantics (no-origin fires on the
guarded 01 too; wildcard fires only on 17).

### Measured-runs companion (survey agent, `docs/research/tool-survey-measured-runs.md`)

A second survey pass measured 12 tools on the same 12-fixture trial
subset (platform misses nothing on it, so measured gain is
corroboration, not new detections). Its ranked top 5: Bearer 2.1.3
(strongest new cross-check — wildcard 2/2, innerHTML 4/4 +1 FP,
listener inventory 11/13), CodeQL 2.27.6 (already integrated;
5/5 unguarded-listener recall on the trial set, 4 guard FPs on regex /
partial / allowlist / URL-wrapped exact), semsec (above), eslint
browser-security (above), ast-grep 0.51.3 (fastest second locator,
8 ms; innerHTML 3/4, 0 FP — beats the platform's own Semgrep locator
on fixture 02). NodeJsScan, xssmap (0 postMessage modelling in its
installed code despite the PyPI claim) and js-x-ray (0 warnings) add
nothing. **Not integrated in v14:** every candidate's value on the
measured set is corroboration only — the platform misses nothing there
— and integrating a new binary/ruleset (Bearer download, semsec YAMLs,
ast-grep rules) would add a dependency and new pins without a detection
win. The corroboration ranking above is the record for v15 to pick up
if it wants an independent cross-check leg.

Two items for the parent / user, from the survey agent's §7 and §4.6:
**Fransyfox, FrogPost and DOMDig were BLOCKED by a system
execution-risk check** (clone succeeded, then running/building/installing
was prohibited; clones deleted, no code executed) — DOMDig is the one
dynamic tool claiming a postMessage fuzzer, so its measured value is
unknown until/unless the user approves proceeding. **Bearer had an
outstanding approval timeout** (one exec turn returned
`userConfirmationRequired: true, userConfirmationStatus: timed_out`;
the scan had already completed and written its evidence file; it was
not re-run). **Sighthound 0.1.3 build was still compiling** when the
survey was written (Rust toolchain installed, `cargo build --release`
in progress); its trial result is pending.

## Bottom line

On held-out real bundles the platform finds leaks the other tools miss
(worker exfiltration, framework-bundle wildcard sends) and counts
listeners/senders the others do not model — but it pays for that reach
with framework-internal false-positive leak claims (19 / 11 / 4 on the
three framework bundles) that Semgrep and CodeQL do not produce. The
honest ranking on this corpus: platform best recall, worst precision on
real bundles; Semgrep best precision on wildcard sends, blind to workers
and channels; CodeQL best precision on plain-JS listeners, blind inside
minified framework bundles. The v15 work this implies: separate app code
from bundled library code in taint reporting (the biggest precision win
available), and keep the JSX/TSX fix that the proof run forced.
