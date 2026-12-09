# Adaptive, Evidence-Driven OAuth Communication Security Research Platform

> **Naming (2026-12-09):** everything built so far (v1–v18) is the **Detector Part** — static + runtime detection of postMessage/OAuth issues in code. The new work in `phase0/` is **Oauth Phase 0** — universal login-entry and SSO-button discovery in the browser. The two parts share the repo, the allowlist rule, and the honesty contract (deterministic analysis is the authority; UNKNOWN is a valid result), but Phase 0 does not modify Detector Part code.

**Repository (decided 2026-12-08, not yet created on GitHub):** **OAuth Protocol PostMessage Exterminator** — slug `oauth-protocol-postmessage-exterminator`, owner `nikhilkaushik12345`, intended remote `https://github.com/nikhilkaushik12345/oauth-protocol-postmessage-exterminator`. No remote is configured yet and nothing has been pushed: GitHub App creation failed 403 (Resource not accessible by integration), so the user must create the empty repository at github.com/new first, then tell us — only then do we add the remote and push. See `docs/release.md`.

**v18.0.0** — dead-exact guard refinement: an origin guard that compares
against a literal no serialized origin can ever equal is now labelled
`DEAD_EXACT_ORIGIN_VALIDATION`, not `EXACT` in form
(`src/origin.js` `deadExactReason` — a WHATWG round-trip: parse the
literal and compare against its serialized `.origin`; default ports
`:443`/`:80`, trailing slash, path/query/fragment, userinfo and
non-lowercase scheme/host all fail the round-trip, while a non-default
port such as `:8443` and the opaque-origin value `null` stay live).
A dead guard guards nothing: its sink is unlinked in both guard
linkers (`src/origin.js` and `src/dataflow.js` control flow) and counts
as weak receipt in taint (`src/taint.js`, `src/crosswindow.js`), so a
tainted sink under a dead guard leaks and under a live guard stays a
guarded-sink non-leak. Fixtures 169/170 relabelled (169's
early-return sink was wrongly guarded before v18); 10 pinning fixtures
403–412 cover each dead shape plus live controls, and the ranker gains
a `hasDeadExact` feature (31 features). `scanDirectory` now aggregates
`taint.nonLeaks` at scan level (v17 left-open — 28 in `fixtures/taint`,
per-file counts sum to the scan total, serial and parallel agree).
The v18 work also caught and fixed a real harness bug: the
`senderToWildcard` mutation replaced the guard's origin instead of the
sender's, so its `WILDCARD` label never matched its content; the
transform now targets the postMessage call and the test asserts sender
origins. Rank re-measured on the new corpus: embedding hand-written
LOO 0.853 (227/266), full corpus 0.874 (1183/1354); `rank:report`
18.0.0, main NB seeded 0.986, raw NB 0.954, ECE 0.016, feedback
+0.002 (1417/1421 → 1420/1421), 9 errors in 3 families (the 4 new ones
are the rare new `DEAD_EXACT` class mispredicted by the NB — the
deterministic analyser is the authority and is 1499/1499). See
`PHASE_REPORT.md` for the v18 section.

**v17.0.0** — the MiniLM embedding ranker is now the DEFAULT ranker
(user-approved 2026-12-08; was opt-in since v12). Xenova/all-MiniLM-L6-v2,
cosine 3-NN over raw source text, re-measured fresh on the current corpus
(`npm run rank:embedding`, `npm run rank:embedding -- --generated`):
hand-written LOO **0.855 (219/256)**, held-out **0.865 (45/52)**, CV **0.859**;
full corpus LOO **0.874 (1175/1344)**, held-out **0.922 (248/269)**, CV **0.911**.
The old deterministic-feature ranker stays available as an opt-out
(`OAUTH_RANKER=deterministic`, see `src/rank/default-ranker.js`) and as the
automatic fallback when the weights are not provisioned
(`bash scripts/provision-embedding.sh`); the ranker stays HYPOTHESIS_ONLY —
it ranks hypotheses, never decides a finding. `npm run rank:report` is now
v17.0.0 and records the adoption (`largerModelDecision.embeddingAdopted`,
fresh numbers under `embeddingDefault`); the record file keeps its
historical name `src/rank/embedding-v12.json`. See `PHASE_REPORT.md` for the
v17 section.

## v16.0.0 — guard-aware sink classification kills the last app-code
false positive (`src/taint.js` — a DOM sink inside a strongly-guarded
listener with a receipt-derived value is now a `guarded-sink` non-leak,
never dropped): proof-run FP leaks 34 → 0 with zero true leaks lost
(see `docs/proof-run-v16.md`; 337: 19 → 18 library + 0 app); the disk
cache is now path-neutral at the store itself (`src/cache.js` sentinel
`'\u0000oauth-cache-file'` — identical-content files with different
paths no longer leak nested filePaths from the first-analysed file);
webcrack is measured on a genuinely obfuscated target and integrated
as an opt-in pre-stage (`scan --deobfuscate`, `deobfuscate` command —
gain +2 listeners / +2 senders / +4 leaks, 0 → full ground truth, see
`docs/webcrack-v16.json`); the reviewer-feedback set grows 6 → 15 real
decisions (fixture 47, allowlist siblings 91/92/94, the 5 gap fixtures)
and delta finally moves +0.001 (1406/1411 → 1408/1411); quote
discipline is audited against locally-held RFC/draft texts
(`scripts/quote-audit.js` — 206 verified, 0 failed): K-348 corrected to
RFC 10017 §6.3.3.2 / draft-17 §7.3.2 with a verbatim quote, K-121's
wildcard prohibition sharpened to RFC 9700 §4.17.2, K-516 unquoted.
Synthetic fixtures + localhost runtime only. No live Gmail login, no real OAuth consent,
no real codes/tokens/cookies, no unauthorized live-site testing.
Secrets are redacted by default (keys / types / hashes only).
Non-localhost URLs are refused unless explicitly allowlisted.

Verified 2026-12-08: `npm test` 335 tests — 331 pass, 0 fail, 4 skipped
(the optional-binary live tests — ast-grep / Bearer / Semgrep / CodeQL
binaries are not present on this VM after a restart; the committed-record
tests still pass), benchmark 1489/1489 fixtures, listener/sender
precision/recall 1.000 (tp=1426/757), origin accuracy 1.000, resolution
0.996, NO_REGRESSION; `npm run rank` held-out 1.000 (286/286), CV 0.999;
`rank:report` main NB seeded 0.999, raw NB 0.954, feedback delta +0.001,
1 error (47, analyser-correct). See `PHASE_REPORT.md` for the v16 section.

## v15.0.0 — final hardening: taint reporting now separates app code
from bundled library code (`src/attribution.js` — each leak resolves
through the bundle's source map to its original source; library leaks
are reported distinctly, never dropped), cutting framework-internal
false-positive leaks on the held-out proof-run bundles 34 → 1 with
zero true leaks lost (see `docs/proof-run-v15.md`); the disk cache no
longer leaks nested filePaths from the first-analysed identical-content
file (`src/cache.js` shape-aware relabel, proven 21 → 0 stale
references); Bearer 2.1.3 and ast-grep 0.51.3 are integrated as JSON
cross-check legs alongside semsec (`scripts/cross-check-bearer.js`,
`scripts/cross-check-astgrep.js` — Bearer 1369 findings, innerHTML
49/50 unguarded sinks; ast-grep 514 findings, wildcard 339/339 after
a quote-sensitivity fix in the rules); the knowledge store carries two
RFC-verified corrections (K-121 quotes RFC 10017 §6.3.3.3 verbatim,
K-123 cites OAuth 2.1 draft-17) with pinning tests; CI runs the full
gate (test, benchmark, rank, gap, rank:report, perf, proof-run
platform leg, report); the baseline is promoted to the 1489-fixture
run. The one residual app-code false positive (a guarded-receipt
innerHTML sink in the 337 demo app) is reported, not hidden.
Synthetic fixtures + localhost runtime only. No live Gmail login, no real OAuth consent,
no real codes/tokens/cookies, no unauthorized live-site testing.
Secrets are redacted by default (keys / types / hashes only).
Non-localhost URLs are refused unless explicitly allowlisted.

Verified 2026-12-08: `npm test` 318 tests — 317 pass, 0 fail, 1 skipped
(the Bearer live smoke test, held by the runtime's approval gate on
Bearer's api.cycode.com version check; the committed Bearer record
pins the measured numbers and its test never skips), benchmark
1489/1489 fixtures, listener/sender precision/recall 1.000
(tp=1426/757), origin accuracy 1.000, resolution 0.996,
NO_REGRESSION; `npm run rank` held-out 1.000 (286/286), CV 0.999;
`rank:report` main NB seeded 0.999, raw NB 0.954, 1 error (47,
analyser-correct). See `PHASE_REPORT.md` for the v15 section.

## v14.0.0 — scoped taint, report v2, proof run, semsec integration:
trace the code through every scope it crosses (function, closure,
module, window, popup, iframe, worker, service-worker, storage,
network) with a per-scope listener map and a scoped-taint graph
(`node src/index.js scoped-taint <dir-or-file>`); the HTML report is
now interactive (live taint graph, runtime timeline, DD-01..DD-14
checklist, cross-check view) as a single self-contained file; the
proof run puts the platform head-to-head against Semgrep 1.188.0 and
CodeQL 2.27.6 on 6 held-out real bundles (platform best recall,
worst precision on framework bundles — reported honestly in
`docs/proof-run-v14.md`); the semsec rule pack (MIT) is integrated as
a cross-check (`semgrep/rules-extra/`,
`node scripts/cross-check-semsec.js`, record
`docs/cross-check-semsec-v14.json` — 1358 findings, no-origin locator
77 hits / 492 FPs / 139 misses, wildcard 339/339 agreement); the proof
run also exposed and fixed a real gap — `.jsx`/`.ts`/`.tsx` sources
were invisible to the scanner (0 files) — and the gate found and fixed
a second one, a disk-cache race between serial and parallel analysis.
Synthetic fixtures + localhost runtime only. No live Gmail login, no real OAuth consent,
no real codes/tokens/cookies, no unauthorized live-site testing.
Secrets are redacted by default (keys / types / hashes only).
Non-localhost URLs are refused unless explicitly allowlisted.

Verified 2026-12-08: `npm test` 299/299, benchmark 1489/1489 fixtures,
listener/sender precision/recall 1.000 (tp=1426/757), origin accuracy
1.000, resolution 0.996, NO_REGRESSION; `npm run rank` held-out 1.000
(286/286), CV 0.999; `rank:report` main NB seeded 0.999, raw NB 0.954,
1 error (47, analyser-correct). See `PHASE_REPORT.md` for the v14 section.

## v13.0.0 — guard polarity, done honestly: the validation-to-operation
linker is now polarity-aware (a sink inside `if (origin !== X)` or after
`if (origin === X) return;` is unguarded, not guarded — the pre-v13
linker had both backwards), switch-case validations link with
fall-through tracking, `&&` and ternary guards link, and position
comparisons are column-aware so minified one-line code links; cross-file
bus subscribers' operations now link to the emitter's validation; 14
pinning fixtures (377–390) and a reclassification of 170 (its
`:443` return-guard can never pass); the raw lexical ranker gains 14
validation-construct features (includes/startsWith/indexOf/.test/new
URL/helper-call) that lift it 0.549 → 0.963 on the seeded splits —
measured, not assumed, and the MLP still trails it, so it stays
unadopted; Semgrep (426 findings) and CodeQL (775 findings, first-ever
PostMessageStar hits on 340/342) re-run on the 1477 corpus with full
divergence accounting — **platform-miss 0 on both tools** — and the
DOM Invader / FrogPost / FancyTracker / Posta / PMHook comparison is
documented-only, honestly labelled. The ranker is down to 1 error (94,
analyser-correct, reported not tuned away); the 5 gap fixtures stay
UNKNOWN.
Synthetic fixtures + localhost runtime only. No live Gmail login, no real OAuth consent,
no real codes/tokens/cookies, no unauthorized live-site testing.
Secrets are redacted by default (keys / types / hashes only).
Non-localhost URLs are refused unless explicitly allowlisted.

Verified 2026-12-08: `npm test` 278/278, benchmark 1477/1477 fixtures,
listener/sender precision/recall 1.000 (tp=1412/748), origin accuracy
1.000, resolution 0.996, NO_REGRESSION; `npm run rank` held-out 1.000
(283/283), CV 0.999; `rank:report` main NB seeded 0.999, raw NB 0.963,
1 error (94). See `PHASE_REPORT.md` for the v13 section.

## v12.0.0 — fixture generator (375 → 1463), disk cache, parallel workers, embedding opt-in, feedback bulk loader

- **Fixtures 375 → 1463** (`src/harness/generate-fixtures.js`,
  `fixtures/generated/`, `fixtures/manifest.json` v12.0.0): 6 listener
  shapes × 14 validation kinds × 4 sink kinds × 3 data styles = 1008
  core variants + 4 framework shapes × 5 validations × 2 sinks × 2
  data styles = 80, total **1088 generated**, ground truth from the
  generator's own construction parameters, validated in-memory before
  writing (0 mismatches). One new hand-written fixture: 376
  (protocol-only origin check keeps URL_COMPONENT_VALIDATION a genuine
  kind). The generator is tested: determinism, label-vs-construction
  on a stratified sample, and committed `generated/` matching a fresh
  generation exactly.
- **Finer validation kinds + origin-read fact** (`src/origin.js`,
  `src/analyze.js`, `src/project.js`): `event.origin` vs
  `window.location.origin` is EXACT_ORIGIN_VALIDATION now; component
  checks are classified by which component is compared (hostname →
  HOSTNAME_ONLY, protocol/port/pathname → URL_COMPONENT, `.origin` →
  EXACT). Bus subscribers cite the emitter's validation
  (`inheritedValidations`, `inheritedFrom: bus:channel`); two new
  ranker features (`busInheritedValidation`, `callbackResolved`,
  28 → 30). The v11 `crosswindow` error family disappears; the
  `framework/bus` family shrinks 4 → 3.
- **Disk cache + parallel workers** (`src/cache.js`, `src/parallel.js`,
  `src/parallel-worker.js`): cross-run cache under `.cache/analyze/`,
  keyed by content hash + analyser fingerprint (any `src/` edit
  invalidates); `OAUTH_DISABLE_DISK_CACHE=1` to disable,
  `OAUTH_DISK_CACHE_DIR` to redirect. `benchmark --workers N` and
  `scan --workers N` parallelise across files with results
  re-assembled in input order — proven IDENTICAL to serial by tests.
  Honest speed note: on this 1.5-shared-CPU VM parallel is slower
  (scan 2757 ms serial vs 4979 ms at 4 workers); the disk cache is
  what makes repeat runs fast here (279 ms warm for 1418 files).
- **Scale + perf budget** (`scripts/generate-scale-app.js`, `npm run
  generate:scale-app`): deterministic 600-file synthetic apps;
  `analyzeProject` cold 2297 ms (3.82 ms/file), 300→600 ratio 1.35
  after fixing repeated re-parsing, redundant analysis passes and
  O(senders × listeners) correlation (now indexed, pinned against a
  naive reference). Perf-budget test: cold mean ≤ 6.74 ms/file (2.0×
  the v11 baseline 3.37, best of 2 cold passes — one-shot means are
  load-sensitive on shared CPUs) — measured 2.29 ms/file standalone,
  warm hit rate 1.0.
- **Embedding opt-in** (`scripts/provision-embedding.sh`,
  `src/rank/embedding-rank.js`, `npm run rank:embedding`): one
  command provisions the public Xenova/all-MiniLM-L6-v2 weights (23
  MB, `local-model/`) + runtime (`embedding-runtime/`), both
  gitignored, never vendored; without them the ranker reports NOT
  AVAILABLE and the default is unchanged. Measured provisioned:
  hand-written LOO 0.854 (199/233), held-out 0.894 (42/47), CV 0.863;
  full corpus LOO 0.874 (1155/1321), held-out 0.925 (245/265), CV
  0.911. NOT the default ranker — enabling is a one-command owner
  decision. (v17: adopted as the DEFAULT ranker, user-approved;
  see the v17.0.0 section above. The v12 numbers above are the
  as-shipped v12 measurement; the fresh v17 re-measurement is
  hand-written LOO 0.855 (219/256) / CV 0.859, full-corpus LOO 0.874
  (1175/1344) / CV 0.911.)
- **Feedback bulk loader** (`src/rank/feedback.js`,
  `src/rank/feedback-bulk.json`): decisions from a file with
  provenance (reviewer, date, fixture, state, source, reason); bad
  entries rejected, malformed files throw. Ships the 6 real decisions
  only — nothing fabricated. Delta now **+0.002** (1384/1392 →
  1387/1392, eval n=1392).
- Verified: `npm test` **265/265** (was 245; +20 v12
  tests), benchmark **1463/1463 NO_REGRESSION** (listener P/R 1.000,
  tp=1398; sender P/R 1.000, tp=748; origin accuracy 1.000,
  resolution 0.996); `npm run perf` cold mean **2.291 ms/file**
  (1418 fixtures), warm hits 1418/1418; `npm run rank` held-out
  0.996 (279/280), 5-fold CV 0.994, HYPOTHESIS_ONLY (deterministic
  1.000); `rank:raw` held-out 0.551 (146/265), CV 0.553;
  `rank:report` seeded test mean **0.994** (v11: 0.926), raw NB
  0.544, MLP-raw 0.444 (NOT adopted), calibration ECE **0.006**,
  feedback delta +0.002, **5 errors in 2 families** (v11: 14 in 4);
  `rank:taint` CV 0.747, held-out 0.667 (4/6) — unchanged; gap 5
  unresolved (14/120/195 by design + pinned gaps 331/336). Three
  pre-existing expectations were updated because the set grew or the
  corpus changed it (disclosed in PHASE_REPORT): manifest counts
  374 → 1463, the v11 MLP sanity bound 0.5 → 0.3 (generated fixtures
  share lexical surface across states, so lexical accuracy fell for
  real — 0.703 → 0.444), and the scale-ratio bound 2.5 → 3.0
  (shared-CPU timing noise; a quadratic blowup is ~4×).

## v11.0.0 — neural self-learning, done honestly + v10 left-opens resolved

- **Fixtures 366 → 374** (`fixtures/368-375`, `fixtures/manifest.json`
  v11.0.0): 368/369 dynamic window edges (window.open / iframe src
  built from consts — chain leak); 370 dynamic URL from a parameter
  (pinned: no edge, no chain); 371/372 BroadcastChannel names from a
  template literal / concatenation (channel leak); 373/374 token
  exchange by body shape (code + grant_type=authorization_code at a
  non-/token URL); 375 body-shape negative (client_credentials
  without the code, code with refresh_token — no exchange).
- **Seeded split discipline** (`src/rank/splits.js`): train/val/test
  60/20/20, seeded shuffle, stratified by label, grouped by fixture
  so a fixture never straddles splits; reproducible from the seed.
  Testing the OLD rule found it straddles 16 multi-listener fixtures
  — the v4–v10 held-out numbers were never leakage-free, and that is
  now recorded on the split instead of hidden.
- **Calibration, leakage guard, feedback** (`src/rank/calibration.js`,
  `src/rank/leakage.js`, `src/rank/feedback.js` + `feedback.json`):
  NB probabilities are reported per bin with ECE (0.089; the 0.9–1.0
  bin is calibrated, gap −0.005; mid bins are not); any feature that
  encodes the label is caught and aborts the report; six reviewer
  decisions with provenance become weighted ranker training signal
  only — they never touch detection logic, and missing provenance or
  a conflicting state is rejected. Measured delta: +0.000.
- **Larger models, tried for real** (`src/rank/mlp.js`,
  `src/rank/embedding-trial.json`, `src/rank/embedding-eval.mjs`):
  pure-JS MLP on raw lexical features scores 0.703 seeded mean vs
  raw NB 0.717 — not adopted. MiniLM-L6-v2 embeddings (3-NN) measure
  LOO 0.858, held-out 0.894, CV 0.867 — beating the raw NB by 0.128
  held-out — but NOT adopted: Node fetch cannot download the weights
  in this environment (two HeadersTimeout failures; only curl works),
  so the dependency is not shippable here. Full protocol, all three
  attempts and the v4 0.333 discrepancy are recorded, not hidden.
- **`npm run rank:report`** (`src/rank/report.js`, writes
  `src/rank/report.json`): per-split numbers on three seeds, calibration,
  feedback delta, and per-family error analysis — 14 errors in 4 families,
  all pointing at analyser gaps (finer validation kinds, the origin-read
  fact on bus listeners), not ranking gaps.
- **v10 left-opens — three resolved, two pinned**: window.open /
  iframe src from consts now resolve through the const fixpoint and
  stitch cross-window chains; BroadcastChannel names from template
  literals / concatenations resolve; the Referer header is confirmed
  LIVE on localhost (full callback URL arrives; no-referrer suppresses
  it); token exchanges are recognised by body shape
  (code + grant_type=authorization_code, PARTIALLY_RESOLVED). A
  factory returning different handlers per branch (331) and an
  all-unresolvable ternary (336) stay UNKNOWN by design.
- Verified: `npm test` **244/244** (was 226; +18 v11 tests), benchmark
  **374/374 NO_REGRESSION** (listener P/R 1.000, tp=309; sender P/R
  1.000, tp=203; origin accuracy 1.000, resolution 0.984);
  `npm run rank` held-out 0.935 (58/62), 5-fold CV 0.948,
  HYPOTHESIS_ONLY (deterministic 1.000); `rank:raw` held-out 0.766
  (36/47), CV 0.745; `rank:report` seeded test mean 0.926;
  `rank:taint` CV 0.747, held-out 0.667 (4/6); gap 5 unresolved
  (14/120/195 by design + pinned gaps 331/336). Two pre-existing
  expectations were updated because the set grew: the manifest-count
  tests 366 → 374.

## v10.0.0 — fixtures 339 → 366, cross-window taint, server round-trip correlation, v9 left-opens resolved

- **Fixtures 339 → 366** (`fixtures/340-367`, `fixtures/manifest.json`
  v10.0.0): 340–350 cross-window projects (storage leak / key-mismatch
  trap / sanitised-write trap / window.name leak / window.name no-sink /
  BroadcastChannel leak / channel-mismatch trap / guarded-receiver trap /
  MessageChannel paired ports / postMessage chain leak / chain-blocked
  trap); 351–355 Referer (leak / fetch-policy suppressed /
  element-policy suppressed / same-origin / strict-origin suppressed);
  356–359 exchange singles (body / compromised / query / reused);
  360 exchange-defended project; 361–363 minified structural roles
  (loader / server action / route handler); 364 bus-module collision;
  365–366 sourcemap chain-end projects; 367 Referer meta-policy page
  (scan-only fixture).
- **Cross-window stitching** (`src/crosswindow.js`): taint followed
  across files/windows — storage round-trips correlated by key
  (same key = one path, different keys = checked non-path),
  `window.name` write → read across navigations, BroadcastChannel
  by channel name, MessageChannel paired ports resolved through
  imports, postMessage chains with labelled window hops. Chains are
  stitched only with window evidence (`window.open` / embed
  references); without it, no chain is claimed. Trap fixtures cover
  the non-leaks: sanitised value before storage, Referrer-Policy
  suppressing the header, guarded channel receiver.
- **Referer leakage** (`src/taint.js`): a credential-bearing page plus
  a clean third-party subresource/fetch request is a `referer-leak`
  via `referer-header`; `no-referrer` / `same-origin` /
  `strict-origin-when-cross-origin` (and siblings) suppress it —
  from fetch init, element policy, or page `<meta name="referrer">`.
- **Server round-trip correlation** (`src/exchange.js`): a fetch/XHR
  POST to a token endpoint carrying the `code` is a token-exchange
  sink; client leak + server exchange are ONE finding —
  `exchange-compromised` when the code leaks before the exchange,
  `exchange-defended` when it is consumed exactly once and the
  session cookie carries HttpOnly + Secure + SameSite (positive
  defence evidence), `exchange-unverified` otherwise. The lifecycle
  tracer gains callback → exchange → session stages with the
  correlation verdict. The demo-oauth app's POST /token sets a
  fully-flagged synthetic session cookie.
- **Runtime cross-window flow** (`src/runtime/demo-oauth/crosswindow/`):
  parent → popup (`window.name` + `localStorage` + wildcard post) →
  reader iframe (storage read-back + wildcard post). Live (CDP):
  sends 2, invokes 2, runtime leaks 6 (window-name-leak,
  localStorage, wildcard-send x2, unguarded-listener-receipt x2).
- **v9 left-open items — all resolved**: structural framework roles
  under minification (loader/action/route-handler/server-action found
  by shape or directive, `basis: 'structural'`/`'directive'` —
  the real React bundle's loader `DT` is now labelled);
  graph wrapper call sites aligned with the v9 call-site fix
  (`typeMatched` + `registers` edges, handler at `callbackIndex`);
  bus attribution keyed by module (`busModule`), so two buses sharing
  a name+channel no longer collide; `resolveChainFromDir` now
  distinguishes `source-absent` from `source-absent-with-sibling-map`.
- Verified: `npm test` **226/226** (was 196; +30 v10 tests), benchmark
  **366/366 NO_REGRESSION** (listener P/R 1.000, tp=302; sender P/R
  1.000, tp=193; origin accuracy 1.000, resolution 0.983);
  `npm run rank` held-out 0.934 (57/61), 5-fold CV 0.947,
  HYPOTHESIS_ONLY (deterministic 1.000); `rank:taint` CV 0.747,
  held-out 0.667 (4/6); gap 5 unresolved (14/120/195 by design +
  pinned gaps 331/336). Two pre-existing expectations were updated
  because the set grew / a new demo flow landed: the manifest-count
  tests 339 → 366, and the v6 demo-oauth scan test (11 listeners /
  12 senders / 5 callback pages / 16 leaks → 12 / 14 / 6 / 21).

## v9.0.0 — fixtures 300 → 339, framework abstractions, real bundled apps

- **Fixtures 300 → 339** (`fixtures/301-339`, `fixtures/manifest.json`
  v9.0.0): 301–307 React Router; 308–313 Next.js; 314–320 SDK event
  bus; 321–326 lifecycle liveness; 327–336 forwarding / factory /
  ternary / `Map.get` (incl. pinned UNKNOWN gaps 331, 336); 337–339
  real esbuild bundles (React + React Router, Vue, SDK).
- **Framework abstractions** (`src/framework.js`): loaders/actions
  reading OAuth callback params from `request.url` or `formData`,
  `useLoaderData` carrying `code`/`state`, `navigate()` with state,
  `useSearchParams` on the callback route; Next.js `'use server'`
  actions, route handlers redirecting with code/state, `searchParams`
  pages; all feed the callback-page params, so taint sees them as
  `callback-param` sources. Trap fixtures included: a server action
  forwarding `code` to a network fetch with no state check (taint
  `network-exfiltration`, 311) and a loader posting the code to a
  wildcard origin (305).
- **SDK event-bus forwarding** (`src/discovery.js`, `src/origin.js`,
  `src/project.js`): a listener that re-emits the event into a bus
  makes the bus's subscribers listeners of the underlying postMessage
  (`registration.via: 'bus:<bus>:<channel>'`, public `busHop`).
  Subscribers inherit the emitter's validation when they read no
  origin themselves; an unguarded emitter leaves the subscriber
  `NO_ORIGIN_ACCESS_OBSERVED` (trap 315). Cross-file forwards are
  verified against the emitting file's analysed listeners, and an
  unverified attribution is dropped and recorded in
  `busAttributionRejected`, never kept on a static guess.
- **Lifecycle liveness** (`src/discovery.js`): every listener carries
  `lifecycle: { removedOnUnmount, live }`; a matching
  `removeEventListener` in a `useEffect` cleanup, Vue
  `onUnmounted`, Svelte `onDestroy`, or `componentWillUnmount`
  marks it `live: false` with the removal context named.
- **v8 left-open items — all resolved**: single-call forwarding
  wrappers (callee's guard found, `forwardedTo` recorded),
  factory-returned handlers, ternary-chosen handlers (both branches
  reported as `PARTIALLY_RESOLVED` listeners), `Map.get` handlers
  on literal keys. External-factory and computed-key cases stay
  UNKNOWN by design (pinned gaps 331, 336).
- **Real bundled apps** (`fixtures/real-bundles-src/`,
  `scripts/build-real-bundles.js`): production esbuild bundles with
  source maps for a React + React Router app, a Vue app, and an
  SDK-style app (synthetic OAuth code only). The full scan / taint /
  graph pipeline runs on the bundles, and `resolveChainFromDir`
  resolves each listener's generated position through the real map
  to the original source on disk (`main.jsx:29`, `main.js:11`,
  `index.js:5` and `:10`). The React bundle exposed a real analyser
  bug: generic helpers like React DOM's
  `ensureListeningTo(target, type, handler)` were phantom listeners
  because wrappers were recorded by parameter name only. Wrappers
  now record the callback and type parameter indices, so only
  call sites passing the literal `'message'` count — 7 listeners
  before the fix, 2 after.
- Verified: `npm test` **196/196** (was 172; +24 v9 tests), benchmark
  **339/339 NO_REGRESSION** (listener P/R 1.000, tp=286; sender P/R
  1.000, tp=174; origin accuracy 1.000, resolution 0.983);
  `npm run rank` held-out 0.931 (54/58), 5-fold CV 0.951,
  HYPOTHESIS_ONLY (deterministic 1.000); `rank:taint` CV 0.747,
  held-out 0.667 (4/6); gap 5 unresolved (14/120/195 by design +
  new pinned gaps 331/336). The v8 manifest-count test was updated
  300 → 339 with its version pin (the only pre-existing expectation
  changed; no behaviour was weakened).

## v8.0.0 — fixtures 200 → 300, chained source maps, deeper dynamic import()

- **Fixtures 200 → 300** (`fixtures/201-300`, `fixtures/manifest.json`
  v8.0.0): 201–206 chained source-map projects (full chain, missing
  intermediate map, unmapped link, inline base64 chain, invalid map,
  missing original source); 207–240 deeper dynamic `import()` (known
  template/concat prefixes, async / `.then` / `.catch` / class-method /
  IIFE / loop contexts, imported-module project attribution,
  bare-variable UNKNOWN); 241–260 resolvable neighbours of the
  UNKNOWN-by-design fixtures 14/120/195; 261–300 leak channels
  (localStorage / sessionStorage / window.name / token-in-URL / pixel),
  OAuth bypass families (open-redirect forward, hostname suffix,
  regex alternation, `includes` trap, exact receiver + wildcard
  sender), framework/SDK wrappers (Solid, Lit, Ember-style, `once`,
  three-arg subscribe), and dataflow variants (7-hop, JSON+params,
  array `.map`, optional chaining, nullish coalescing).
- **Chained source maps** (`src/sourcemap.js`): `resolveChainedLocation`
  resolves through an ordered list of maps and reports the full chain;
  a missing link is `BROKEN_CHAIN` naming the link index and the source
  that pointed at it; an unmapped link is `UNMAPPED`; an invalid link
  is `INVALID_MAP` — never a fabricated original. `resolveChainFromDir`
  follows each source file's own `sourceMappingURL` (including inline
  base64 maps at every link); a source file with no map ends the chain
  `MAPPED`, a missing map file is `BROKEN_CHAIN`, a resolved source
  that is not on disk stays `MAPPED` with the missing source flagged.
- **Deeper dynamic `import()`** (`src/dynamicImport.js`): string
  consts are collected to a fixpoint, so `const MOD = 'auth'` +
  `` `./handlers/${MOD}.js` `` and chained `'+'` consts resolve
  `STATIC_RESOLVED`; a template or `'+'` concat with a genuinely
  dynamic part is `PARTIALLY_RESOLVED` with the known literal prefix
  recorded; a bare variable, a function parameter, or a config-object
  member stays `UNKNOWN`, never forced. `src/project.js`
  `buildImportEdges` makes import edges first-class: a `STATIC`
  import attributes the target module's listeners/senders to the
  importing file, a `PARTIALLY_RESOLVED` import attributes only on a
  unique prefix match (and says so), an `UNKNOWN` import attributes
  nothing. The v6 graph (`src/graph/index.js`) adds a `module` node
  per dynamic-import call site and a labelled `DYNAMIC_IMPORTS` edge
  carrying the resolution.
- **Discovery extension** (`src/discovery.js` `collectFunctions`):
  identifier aliases followed to a fixpoint, array-literal elements
  under `name[index]`, array destructuring, object-property assignment
  and reassignment (latest function value wins) — which is what makes
  neighbours 244/256/257/258 resolvable. One v4 test expectation was
  updated for the strictly stronger const-template resolution (see
  PHASE_REPORT v8 section); no test was weakened.
- Verified: `npm test` **172/172** (was 147; +25 v8 tests), benchmark
  **300/300 NO_REGRESSION** (listener P/R 1.000, tp=249; sender P/R
  1.000, tp=162; origin accuracy 1.000; resolution 0.988), `npm run
  rank` held-out 0.980 (49/50), 5-fold CV 0.972, deterministic 1.000,
  HYPOTHESIS_ONLY; `rank:raw` held-out 0.786 (33/42) on 209 entries;
  `rank:taint` CV 0.747, held-out 0.667 (4/6); gap 3 unresolved
  (14/120/195, by design); perf cold 1082.5 ms for 281 single files
  (mean 3.85 ms), warm 19.3 ms, cache 281/281.

## v7.0.0 — Dirty Dance as evidence: 432-combo matrix, canary tracer, research records

The v6 checklist said *what* to look for; v7 proves each item against
evidence the engine itself produces — a static matrix of every mutation
combination, a live-browser run of a representative subset, and a canary
credential tracked sink by sink.

**1. Mutation matrix: 4 → 432 combinations** (`src/matrix.js`).
state {valid-attacker, invalid, missing} × response_type {code, token,
id_token, code+id_token, code+token, none} × response_mode {query, fragment,
form_post, web_message} × redirect_uri {registered, case-shifted, suffixed,
query-appended, fragment-appended, start-page} = 432. `node src/index.js
matrix --full` computes the whole matrix fast against the synthetic IdP
(static landing-page model + simulated delivery): total 432, leak 170;
by landing — success 20, error 280, start 60, login 72; by credential
location — none 262, query 14, fragment 156. `node src/index.js matrix`
runs the old v6 4-mutation subset. A 13-combo live-browser subset
(`LIVE_SUBSET`, one per break-primitive family) runs through the tracer on
CDP: **13/13 match the static model** — including the three named known
combos (invalid-state leaves the code in the query; code+id_token moves it
to the fragment, even in query mode per the OIDC rule; case-shifted
redirect_uri lands on the error page), the form_post body-delivery and
web_message postMessage-delivery observations, and the happy-path and
no-credential controls. Per combo: landing page, credential location
(query/fragment/none), delivery channel, gadgets fired, leak verdict. JSON +
summary. The demo IdP (`src/runtime/demo-oauth/server.js`) was rewritten to
classify concrete redirect_uri/state into matrix variants and deliver per
the model (302 query/fragment redirect, auto-submit form POST, relay page +
popup postMessage for web_message), with new demo pages
`matrix/{callback,start,login,success}.html`.

**2. Canary tracer** (`src/runtime/canary.js`, `src/runtime/tracer.js`,
`src/runtime/recorder.js`). A unique canary credential (`CANARY_` + 32 hex)
is injected into the demo OAuth flow and tracked at runtime by
substring/character-level search at every sink — postMessage, fetch,
storage, window.name, Referer subresource, eval, clipboard. The report per
canary: sinks reached with character offsets (positions only, never the
value), timestamps, window graph (attacker + popup + edges), receipts, and a
classification into exfiltration (taint sinks + wildcard sends), delivery
(window.open + addressed sends), and receipts. `node src/index.js canary
dirty-leak` — exfiltration exactly [localStorage, postMessage-wildcard,
subresource-url, window.name], wildcard reached, 6 events; `node
src/index.js canary dirty-safe` — exfiltration empty, wildcard not reached,
1 event. The canary value never appears in any report (id + hash prefix +
length only). Tests assert the leak/safe contrast and the value's absence.
Two v7 fixes surfaced by the canary work: the recorder's eval hook skips
Playwright's own init-script evaluation (`__pwInitScripts`, which
re-evaluates init scripts through `window.eval` and would otherwise flag
the canary-inject script itself), and the callback detector now tracks ALL
`URLSearchParams` variables (not last-wins) plus inline
`new URLSearchParams(...).get(...)` — `matrix/callback.html` declares
`params` then `frag` and was missed.

**3. Research records** (`docs/research/`). One file per writeup actually
read, each with source URL, researcher, year, flow, credential location,
gadget, missing validation, and PKCE/state verdict: Dirty Dance
(Rosén/Detectify, 2022-07-06), Facebook $55k (Baikar, 2019), Slack 2017
(Rosén, $3,000), Reddit $10k (HackerOne #1567186, Rosén, 2022), Semrush
#314814 (2018), Zoom $15k (Sudi/BrunoZero/H4R3L, 2023), Sammouda (2022,
$44,625). The 14 Dirty Dance technique rows are knowledge items **K-229..
K-242** (category `technique`, status CONFIRMED, fixture/demo/matrix
evidence references). Two honesty notes carried in the records: secondary
summaries redescribing Reddit as a postMessage gadget are unverified — the
disclosed report's gadget is window.name + redditmedia XSS; and the Zoom
web_message/`*.zoom.us` detail is secondary-only, not verified in the
excerpt read.

**4. Checklist wiring** (`src/checklist.js`). Each DD item now cites matrix
results (which combos cover it) and canary observations; `node
src/index.js checklist` prints per-item `matrix:` (count/432 + example
combos) and `canary:` lines. Coverage: DD-01:60, DD-02:68, DD-03:265,
DD-04:170, DD-05:156, DD-06:170, DD-07:90, DD-08:68, DD-09:0, DD-10:68,
DD-11:150, DD-12:14, DD-13:170, DD-14:170 — 13/14 items with matrix
coverage; DD-09 (WebSocket steering) honestly has none, because no matrix
dimension models it. The no-arg CLI form scans the dirty-leak demo dir,
builds the full static matrix, and runs the live canary (both flows).
Semantics pinned by tests: without an explicitly supplied matrix, presence
is scan evidence only — the leak dir presents exactly the v6 gadget set
(DD-04/05/06/08/12/13/14), the safe dir presents 0; with the matrix, the
leak dir presents 11 (adds DD-01/02/10/11). DD-01's static proxy now
requires a callback page reading a *credential* param (code/state/…) —
the `?canary=` read in the attacker pages is instrumentation, not an OAuth
callback, and must not pair with a leak to assert presence.

**Known v7 boundaries.** The web_message live subset uses a relay page
(needs an opener; direct-navigation tracer sessions have none). form_post
credential-in-body is observed via network-post + landing, never by logging
the body (bodies are never logged by design). A caller that EXPLICITLY
supplies the static matrix still gets matrix evidence in
`presentInTarget` — static combos are engine coverage, not target-specific
presence; only a live matrix run against the target is. Whole-app scans of
real bundled production apps were v9 work — delivered in v9.0.0 (fixtures
337–339). No GitHub remote yet.

## v6.0.0 — Universal engine first, research checklist second, fixtures third

The ordering is the point. The universal engine is the tool; the published
research (Dirty Dance, Facebook/Slack/Reddit/Semrush/Zoom, redirect_uri
families, Referer/window.name) is a *derived checklist* that falls out when the
engine is applied — each item provable as "covered by engine capability X on
evidence Y". Fixtures are only the regression test for the engine, never the
engine itself.

**1. Universal engine.** One picture for any app, any flow, any secret:
- `node src/index.js scan <dir-or-url>` — crawls all JS/HTML (bundled,
  minified, inline scripts, dynamic `import()` graph), runs the analyser on
  every file, aggregates listeners, senders, origin-state distribution,
  per-file findings, cross-file sender→listener correlations with evidence,
  callback pages, and taint totals. JSON + human summary.
- Runtime tracer (`src/runtime/tracer.js`) — DevTools MCP 1.15.0 primary,
  Playwright+CDP fallback (provider recorded per run). Patches
  `postMessage`/`addEventListener` in every frame; records send time, sender
  window/frame, targetOrigin, data keys/types/hash (never raw values),
  listener invocations, origin at receipt, validation outcome, and
  navigation/popup/redirect/network events into one ordered **taint
  timeline** — every event carries its taint labels.
- Taint tracking (`src/taint.js`) — the centre of v6. Sources: code,
  id_token, access_token, refresh_token, state, nonce, code_verifier,
  email/profile fields, `location.href/search/hash`, `window.name`, storage
  and cookie reads. Propagation (static): assignments, destructuring,
  object/array, calls/returns, await/`.then`, JSON, URLSearchParams/URL,
  concat/templates, storage, postMessage — every hop with file/line/kind
  evidence. Propagation (runtime): the recorder tracks tainted values live
  in the page (hash-based registry, raw values never leave the page).
  Sinks: wildcard postMessage, untrusted-origin send, innerHTML/
  `document.write`/`eval`, third-party fetch/XHR/beacon/WebSocket,
  storage, `window.open`/navigation, console, `document.cookie`,
  `window.name` writes, subresource URLs, clipboard. A leak is a tainted
  value reaching a sink / untrusted window / wildcard send / unguarded
  listener — reported with source, full path, intermediate listeners/pages,
  and the exact validation that failed or was absent. Unobserved links are
  UNKNOWN, never invented. Stitching: confirmed only when static AST path +
  dynamic canary observation agree on source/sink/landing page/mutation.
- OAuth lifecycle (`src/lifecycle-trace.js`) — start → authorisation request
  → callback (code/error/state/nonce/PKCE) → token exchange (network POST
  metadata only, redacted) → session. Per-stage messages, listeners,
  validations, and honest UNKNOWN gaps. Success + error + failure paths.
- Event-breaker graph (`src/graph/`) — for one listener or one postMessage,
  the full tree: AST tree, per-function control-flow graph (branches, early
  returns, try/catch, switch), call graph (wrappers, aliases, framework
  wrappers, dynamic import), data-flow graph (definitions/uses + taint
  edges), and event graph (registration site, handler resolved or UNKNOWN,
  event param + destructuring, every `event.origin/source/data` read, every
  string/template/regex/allowlist touched, every branch/guard, every call,
  every sink with guarded true/false, upstream senders and downstream
  receivers). Strings resolve to EXACTLY_RESOLVED / PARTIALLY_RESOLVED /
  UNKNOWN, never guessed. `node src/index.js graph <file> --listener <id>`
  / `--sender <id>`; JSON + expandable tree in `report.html`.

**2. Derived research checklist** (`src/checklist.js`, `node src/index.js
checklist <dir-or-url>`). DD-01–DD-14 map the Dirty Dance chain onto engine
capabilities: break primitives (invalid/attacker state, response_type
switching code→code,id_token forcing fragment, response_mode switching,
redirect_uri quirks: case-shift, extra path, extra query/fragment, extra
registered start-page URIs), the three gadget families (weak/no-origin
listener echoing `location.href`; XSS on sandbox/third-party domain via
`window.name` + source-only check; third-party storage/analytics/chat
storing the URL), PKCE/state non-defences (the attacker IS the initiator),
and the Facebook/Slack/Reddit/Semrush/Zoom/Referer/window.name cases.
Coverage: 13 full, 1 partial — DD-11 (redirect_uri bypass families) is
honestly partial: server-side redirect_uri validation is out of reach for
client-side JS analysis; the engine detects the consequence and the
dance-break matrix proves the landing-page half. The dance-break matrix
(`node src/index.js matrix`) drives the synthetic IdP through the four break
mutations and observes whether the credential stays in the landing URL with
gadgets firing: **4/4 covered** (CDP).

**3. Fixtures as regression only.** The 374 fixtures stay green (benchmark
374/374, NO_REGRESSION). The 25 taint fixtures (`fixtures/taint/`, manifest
v2) are hand-labelled leak kinds; the static engine matches 25/25. The
taint ranker (`npm run rank:taint`) is hypothesis-only: 27 labelled entries,
5-fold CV mean 0.747, held-out 0.667 (4/6) — it ranks ambiguous paths for
human review and never decides a leak.

**Demo app** (`src/runtime/demo-oauth/`, localhost only, synthetic): 7 flows
— popup, redirect, iframe/GIS, taint-safe vs taint-leak (side by side), and
dirty-safe vs dirty-leak (Dirty Dance error-page gadgets). Verified live
(both providers where noted):
- popup: sends=2, invokes=2, listeners=2, popups=1, navigations=2,
  networkPosts=1, originChecks passed=2, session observed, lifecycle 5/5
- redirect: sends=0, invokes=0, listeners=0, navigations=3, networkPosts=1,
  session observed, lifecycle 5/5
- iframe: sends=1, invokes=1, listeners=1, frames=1 (CDP) / 0 (MCP),
  navigations=2 (CDP) / 1 (MCP), networkPosts=0, passed=1, lifecycle 3/5
  (callback + token-exchange honestly UNKNOWN)
- taint-safe: sends=1, invokes=1, listeners=1, staticLeaks=0,
  runtimeLeaks=0, stitched 1/1, gaps=0
- taint-leak: sends=2, invokes=2, listeners=1, staticLeaks=4,
  runtimeLeaks=5, stitched 2/2, gaps=0
- dirty-leak (CDP): sends=2, invokes=2, listeners=2, popups=1,
  navigations=2, staticLeaks=4, runtimeLeaks=4 (localStorage,
  window-name-leak, referer-leak, url-echo-send), stitched 2/2, gaps=0,
  session observed, lifecycle 4/5 (no token exchange — honest gap)
- dirty-safe (CDP): sends=2, invokes=2, listeners=2, popups=1,
  navigations=3, passed=2, staticLeaks=0, runtimeLeaks=0, stitched 2/2,
  gaps=0, session observed, lifecycle 4/5
- dirty-leak/dirty-safe on MCP: sends=2, invokes=1, listeners=1, popups=1;
  leak runtimeLeaks=1 (url-echo-send only — the error page's load-time
  listener and load-time gadgets are unobserved because MCP injects after
  page load; recorded as an instrumentation gap); safe runtimeLeaks=0,
  lifecycle 3/5 (callback stage UNKNOWN — the URL was scrubbed before the
  first poll saw the popup).

**Instrumentation honesty.** Two verified quirks are documented, not
hidden: (1) any JS wrapper around `window.postMessage` becomes the
incumbent realm, so `MessageEvent.source` on the receiving side is the
target window itself instead of the calling window — delivery is
unaffected, only page code replying via `event.source.postMessage` replies
to itself under instrumentation (demo pages use `window.opener` instead);
(2) the DevTools MCP page list drops replaceState'd pages unless the
parenthesised canonical URL is parsed (fixed in `src/runtime/mcp-client.js`).

## What this is
Deterministic, evidence-first analysis of OAuth-related browser communication:
`window.postMessage` senders and `message` listeners, origin / regex validation,
validation-to-operation linking, interprocedural dataflow across modules,
cross-file sender↔receiver correlation (evidence-backed only), OAuth
callback-page reconstruction (success / error / cancellation / state),
source-map handling, a Playwright runtime recorder that captures every
postMessage on localhost test pages, a local ranking layer (hypothesis-only),
and a continuous-improvement harness (mutation generator, gap report,
versioned knowledge store, promotion gate).

## What it is not
- Not a Chrome DevTools MCP *claim*: the server is installed and used for
  real — `chrome-devtools-mcp` 1.15.0, stdio transport, 33 tools, verified
  against localhost pages (see "Phase 5" below and
  `docs/devtools-mcp-spike.md`). Playwright + CDP remains the fallback
  provider and is recorded per run.
- Not an LLM decider. The ranking layer (`src/rank/`) is a small
  fixture-trained scorer (v4: held-out accuracy 1.000, tying deterministic
  1.000; 5-fold CV mean 0.937) and is kept HYPOTHESIS_ONLY — its features
  are deterministic AST facts, so a tie proves the mapping is learnable,
  not independent evidence. Deterministic AST analysis is the authority.
- Not a safe/unsafe verdict engine. Origin states are reported as
  EXACT / ALLOWLIST / URL_COMPONENT / HOSTNAME_ONLY / REGEX / INDIRECT /
  PARTIAL / ORIGIN_ACCESSED_NO_VALIDATION / NO_ORIGIN_ACCESS / UNKNOWN,
  with guard linkage or UNKNOWN where unresolved.
- Not a claim about real-world code. Every 1.000 score is on synthetic
  labelled fixtures only. The raw lexical ranker (`npm run rank:raw`)
  is independent of the deterministic analyser but only scores 0.766
  held-out on 232 fixtures — it tracks surface text, not validation
  semantics, and stays HYPOTHESIS_ONLY.

## Run it
```bash
npm install
npm test            # 244 tests (incl. runtime demo-flow tests on both providers)
npm run benchmark   # 374 synthetic fixtures
npm run rank        # ranking-layer held-out evaluation + 5-fold CV
npm run rank:report # self-improvement report: per-split numbers, calibration, feedback, error families
npm run rank:raw    # raw lexical classifier (no deterministic features)
npm run rank:taint  # taint ranker (hypothesis-only) — CV + held-out + review queue
npm run gap         # benchmark + gap report
npm run report      # writes report.html
npm run perf        # cold/warm timings, cache hit rate
node src/index.js analyze fixtures/01-exact-origin.js
node src/index.js analyze <file.js> --json
node src/index.js project fixtures/24-sender-receiver-pair
node src/index.js devtools   # DevTools MCP availability status
node src/index.js scan <dir-or-url>            # v6 universal scan (dir or localhost URL)
node src/index.js scan <dir> --json             # machine-readable scan
node src/index.js demo popup|redirect|iframe|taint-safe|taint-leak|dirty-safe|dirty-leak [--provider cdp|mcp]
node src/index.js taint <dir-or-url>            # v6 taint leaks + review queue
node src/index.js checklist <dir-or-url>        # v6 derived research checklist (DD-01..DD-14)
node src/index.js matrix [--provider cdp|mcp]   # v6 dance-break matrix (4 mutations)
node src/index.js graph <file.js> [--listener <id|index|name>] [--sender <id|index>] [--json] [--html <file>]
```

## Layout
- `src/parser.js` — @babel/parser
- `src/discovery.js` — listener + sender discovery (incl. wrappers, aliases, bracket notation)
- `src/origin.js` — origin / regex analysis, validation-to-operation linking, dataflow
- `src/modules.js`, `src/project.js` — import/export graph, cross-file helpers, correlation
- `src/callback.js` — OAuth callback-page reconstruction (v4: nonce-mismatch / error-payload paths)
- `src/dynamicImport.js` — `import()` resolution: static / template-prefix / UNKNOWN
- `src/dataflow.js` — multi-hop dataflow, now depth 5, through objects, arrays, destructuring, closures
- `src/discovery.js` — listener + sender discovery, incl. framework wrappers (React/Vue/Angular, message-bus, event-emitter, SDK helpers)
- `src/sourcemap.js` — source-map validation + resolution (never fabricated)
- `src/evidence.js`, `src/ids.js`, `src/redact.js` — evidence model, stable IDs, redaction
- `src/analyze.js` — orchestrator + content-hash cache (context-aware in v2)
- `src/runtime/` — Playwright recorder, localhost server, test pages (rt1–rt6), DevTools MCP adapter
- `src/runtime/tracer.js`, `src/runtime/demo.js`, `src/runtime/demo-oauth/` — v6 universal tracer, demo flows (popup/redirect/iframe/taint/dirty), lifecycle trace
- `src/scan.js`, `src/allowlist.js`, `src/html.js`, `src/lifecycle-trace.js` — v6 universal scan, allowlist gate, HTML script extraction, lifecycle reconstruction
- `src/taint.js` — v6 taint sources / propagation / sinks / leak classification / stitching
- `src/checklist.js` — v6 derived research checklist (DD-01..DD-14) + dance-break matrix
- `src/graph/` — v6 event-breaker graph: strings, AST tree, CFG, call graph, dataflow, event graph
- `src/rank/taint-*.js` — v6 taint ranker (hypothesis-only)
- `src/rank/` — AST-feature embeddings/similarity + fixture-trained classifier (hypothesis-only; 28 features in v4)
- `src/harness/` — mutation generator, gap report, generated fixtures
- `src/knowledge/` — versioned knowledge / feedback store (`knowledge/knowledge.json`, K-001–K-018)
- `fixtures/` — 120 synthetic fixtures + `manifest.json` (ground truth)
- `benchmark/run.js` — benchmark runner, promotion rule (no regression vs baseline)
- `tests/` — discovery, project, sourcemap, rank, harness, runtime, v4 tests
- `docs/devtools-mcp-spike.md` — DevTools MCP availability spike
- `docs/cross-check.md` — Semgrep + CodeQL cross-checks (v3 and v4 re-runs)
- `PHASE_REPORT.md` — Phase 0+1 through v4 reports with real commands and results

## Phase 6–8 (2026-12-07)

### Phase 6 — Verification (`src/verify.js`)
`verifyFinding(analysis, listenerId, { source, runtimeObservations })` searches for counter-evidence instead of re-asserting the static result: validation-after-sink (fixture 15), wrong-value-checked `event.data.origin` (fixture 16, needs the source re-scan), unresolved helper validation, early returns before a sink, and runtime/static disagreement. With no runtime observations it records `RUNTIME_NOT_OBSERVED` as a limitation — never assumes agreement. Finding states: `OBSERVED → UNDER_INVESTIGATION → EVIDENCE_SUPPORTED → INDEPENDENTLY_REVIEWED → VERIFIED`, plus `INCONCLUSIVE / REJECTED / DUPLICATE`. `VERIFIED` requires ≥2 supporting evidence records, zero unresolved counter-evidence, and an independent-review flag. Duplicate detection: same listener stable ID + same origin state collapses to the canonical record. Pure functions; no LLM calls.

### Phase 7 — Research orchestration (`src/orchestrator.js`)
`runInvestigation({ files, tasks })` runs bounded tasks (`listener-discovery`, `origin-analysis`, `regex-analysis`, `dataflow`, `runtime`, `review`). Analysis tasks call the real analyser (`analyzeFile`); runtime tasks are recorded `blocked` (not wired in this phase) with an explicit limitation. Evidence merges by canonical entity ID (dedupe by ID); contradictions (same entity, conflicting origin states) are detected; unresolved questions are collected and prioritised (HIGH first); each task carries a `budgetMs` and is marked `timeout` if it overruns (partial results kept). Tests: 17 new tests across `tests/verify.test.js`, `tests/orchestrator.test.js`, `tests/research.test.js`, all passing.

### Phase 8 — Adaptive research + knowledge (`src/research.js`, `src/knowledge/store.js`)
`generateQuestions(analysis)` derives questions only from real unresolved evidence (UNKNOWN states, PARTIALLY_RESOLVED helper hops, unguarded operations, non-static senders, source-mapping failures in evidence, runtime/static disagreement). Fully-resolved analyses yield zero questions — fixture 01 produces none. Knowledge base extended to K-007–K-012 from real fixture behaviours (two-listener independence, wrapper resolution, dynamic-regex construction, helper-call dataflow, dangling sourceMappingURL, hostname-only linking vs strength). `proposeFeedback(itemId, decision)` in the knowledge store creates an auditable proposal record (`PROPOSED`, `applied: false`); it never mutates the item and never changes detection logic — applying a proposal is a separate explicit human decision.

### Running the new tests
`node --test tests/verify.test.js tests/orchestrator.test.js tests/research.test.js` — 17 tests, all passing. All three files are in `package.json`'s `test` script.

## v5.0.0 — fixtures 120 → 200, framework + source-map depth (2026-12-07)

Fixtures 120 → 200 (80 new: 121–200), plus 4 new source-map projects
(181–184) and runtime pages rt7–rt9. What changed in the analyser:

- **Two-arg wrappers** (`src/discovery.js`): `bus.subscribe('message', fn)`
  / `emitter.addListener('message', fn)` — the wrapper's first argument
  may be a parameter of the enclosing function; the call site is checked
  for the literal `'message'`. `subscribe('click', …)` correctly yields
  0 listeners. This was a v5 bug found by probe, fixed, and covered by
  test (fixture 132).
- **React wrappers** (`src/discovery.js`): `const h = useCallback(fn, …)`
  / `memo` / `forwardRef` — the first argument is the handler; unwrap
  and register it under the variable name (fixture 122).
- **Aliased registration** (`src/discovery.js`): `const on =
  window.addEventListener`, destructured `{ addEventListener }` from
  window, `self` / `globalThis` registration, `postMessage.call(...)`
  senders (fixtures 135–139).
- **Allowlist predicates** (`src/origin.js`): `ALLOWED.some(o => o ===
  event.origin)` / `.find` → ALLOWLIST_VALIDATION (fixtures 166–167).
  `e.origin.indexOf(prefix) === 0` → PARTIAL_VALIDATION (fixture 174;
  closes the v4 gap recorded on fixture 76).
- **Dataflow hop kinds** (`src/dataflow.js`): `json-parse`,
  `json-stringify`, `url-params`, `url-parse` for assignments from
  `JSON.parse` / `JSON.stringify` / `new URLSearchParams` / `new URL`
  of a data value (fixtures 141–143, 198–200; six-hop chain reaches its
  sink, fixture 152).
- **Callback paths** (`src/callback.js`): `new URL(location.href)
  .searchParams` as a params source, `.get()` on a `.searchParams`
  member expression, and a new `pkceCheck` path (code_verifier / PKCE
  branch + `code` param). Edge cases covered: code from the URL hash
  (145), `error=access_denied` cancellation (148), null-opener guard
  (151), state + nonce both checked (159).
- **Inline source maps** (`src/sourcemap.js`): `data:application/json;base64,…`
  and `data:application/json;charset=utf-8,…` URIs decode
  before parsing; a malformed data URI is INVALID_MAP, never a
  fabricated location (fixture 184, tests in `tests/v5.test.js`).
- **Raw lexical ranker** (`src/rank/rawFeatures.js`,
  `src/rank/rawEvaluate.js`, `npm run rank:raw`): naive-Bayes over raw
  lexical counts from source text only — no deterministic analyser
  output, so it is non-circular. On 200 fixtures: held-out 0.767
  (23/30), 5-fold CV mean 0.657 (was 0.565 / 0.650 on 120 fixtures).
  Still HYPOTHESIS_ONLY — measurably better, still surface text.
  The deterministic-derived ranker: held-out 0.970 (32/33), CV 0.952.
- **Runtime** (`src/runtime/pages/`): rt7 framework-style page
  (useEffect + useCallback wrapper), rt8 bundled source-map page
  (minified bundle + `.map` resolving to `src/rt8-original.js`), rt9
  OAuth callback error page (popup posts `error=access_denied` to
  opener). All redacted — no `SYNTHETIC_CODE` in recorded events.
- **Cross-checks** (`docs/cross-check.md`, v5 re-run): Semgrep 1.188.0
  (reinstalled after a VM restart wiped the 1.187.0 module; pip pulled
  1.188.0) — 51 findings (was 18): wildcard rule 6/6, innerHTML
  locator 45 hits, of which 180/190 are genuinely unguarded and the
  rest are guarded listeners the syntactic locator cannot distinguish;
  160's unguarded second listener is a locator miss (named-function
  registration). CodeQL 2.27.6 — 48 findings (was 30), all
  `js/missing-origin-check`, 0 PostMessageStar. 18 new flags are
  validations CodeQL's exact-comparison model does not recognise
  (regex 161–165/175/176/179, hostname-only 144/171/172, partial
  173/174, Set allowlist 178, two-listener split 192).
- **Knowledge**: K-019–K-026 added (26 items total).
- **Perf**: cold 630.5 ms for 190 single files (mean 3.3 ms, max
  72.2 ms, 01-exact-origin.js), warm 13.7 ms, cache 190/190.
  Benchmark wall ~1.04 s. Baseline promoted to 200 fixtures; the
  120-fixture baseline is preserved at `benchmark/baseline.prev.json`.
- **Bug fixed in the suite itself**: `tests/project.test.js`
  ("callback page exposes success/error/state paths") asserted the
  pre-v5 paths object without the `pkceCheck` field added earlier in
  v5; updated to the current shape. `npm test` now lists
  `tests/v5.test.js` explicitly (it was silently omitted before).

## v4.0.0 — deeper iteration (2026-12-07)

Fixtures 82 → 120 (38 new: 83–120), plus the chained source-map project
(114). What changed in the analyser:

- **Set/Map allowlist + switch-case origin validation** (`src/origin.js`,
  `src/modules.js`): `ALLOWED.has(event.origin)` → ALLOWLIST_VALIDATION;
  `switch (event.origin)` with full-URL cases → EXACT_ORIGIN_VALIDATION.
  This closes the v3 shared gap (fixture 57, missed by our analyser and
  CodeQL); fixture 46's manifest state was corrected from
  ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED to EXACT on that evidence.
- **Framework abstractions** (`src/discovery.js`): class/object-method
  wrappers, `bus.subscribe` / `emitter.on('message', fn)` call-sites,
  message-bus publish senders — callback/sender resolved where statically
  resolvable, PARTIALLY_RESOLVED / UNKNOWN recorded where not.
- **Dynamic `import()`** (`src/dynamicImport.js`, new): static string →
  STATIC_RESOLVED; template literal with known prefix →
  PARTIALLY_RESOLVED; bare identifier → UNKNOWN, never guessed.
- **Deeper dataflow** (`src/dataflow.js`): max depth 3 → 5; through object
  properties, array destructuring, destructured `event.data`, closures.
- **Callback paths** (`src/callback.js`): a nonce-mismatch check and any
  branch sending an error payload now count as an error path.
- **Runtime** (`src/runtime/pages/`): rt4 nested-iframe chain, rt5
  popup → opener → ack chain, rt6 dynamic-import module page.
- **Ranking** (`src/rank/`): 6 new features (Set.has, switch, framework
  wrapper, dynamic import, deep dataflow, object flow — 28 total);
  classifier 1.1.0; evaluation now adds 5-fold CV (mean 0.937) to the
  single split. A larger local model was tried and **not** adopted: text
  embeddings (`@xenova/transformers`, all-MiniLM-L6-v2) scored 0.333
  leave-one-out 3-NN on 12 snippets vs 1.000 for AST features — they
  track surface text, not validation semantics. Documented in
  `PHASE_REPORT.md` (v4 section) and knowledge K-017; no model dependency
  was added to the project.
- **Cross-checks** (`docs/cross-check.md`, v4 re-run): Semgrep 18 findings
  (was 6), CodeQL 30 findings (was 20), all `js/missing-origin-check`,
  0 PostMessageStar. CodeQL still misses Set.has / Map.has / switch
  (46, 57, 91, 92, 93, 94) — our analyser now resolves all six.
- **Knowledge**: K-013–K-018 added (18 items total).
- **Perf**: cold ~356 ms for 114 single files, warm 2.2 ms, cache
  114/114. Baseline promoted to 120 fixtures; the 82-fixture baseline is
  preserved at `benchmark/baseline.prev.json`.

## Phase 5 — Runtime integration: chrome-devtools-mcp, actually used (2026-12-07)

### Installed
`npm install --save-dev chrome-devtools-mcp` → **1.15.0** (Node v24.22.1, npm 10.9.4). `node src/index.js devtools` now reports `{ mcp: 'INSTALLED', version: '1.15.0' }`. No stable Chrome in this VM; the server runs against the Playwright Chromium binary (`~/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`).

### Used, for real
`src/runtime/mcp-client.js` spawns the server over stdio (JSON-RPC 2.0), runs `initialize` + `tools/list` (33 tools, verbatim list in `docs/devtools-mcp-spike.md` — including `evaluate_script`, `navigate_page`, `list_network_requests`), then against localhost synthetic pages only: `new_page` → `evaluate_script(() => 1+1)` → `2`; `list_network_requests` returns the page/iframe/favicon requests, redacted to url + method + status + resourceType. If the MCP server cannot launch, `observe()` falls back to the verified Playwright + CDP provider and records `provider: 'cdp-fallback'` + the MCP error — the provider used is recorded per run, never assumed.

### Two verified quirks
- Running as root, Chrome refuses to start unless `--no-sandbox` is passed — and only the **equals form** `--chromeArg=--no-sandbox` reaches Chrome; the space-separated form was verified not to take effect (identical root error).
- `--http --port 9223` is **not supported** by 1.15.0 (`Unknown arguments: --http,--port`); stdio is the only transport. Response formats are parsed from the real server: `list_pages` returns text (`## Pages\n1: about:blank\n2: <url> [selected]`), `evaluate_script` wraps values in a ```json fenced block, `list_network_requests` returns a `reqid=` text table.

### Tests
`node --test tests/mcp.test.js` — 4 tests, all passing (launch + tools/list, `observe()` evaluates `1+1` and lists redacted network requests on rt1-parent, adapter reports INSTALLED/1.15.0, `observe()` rejects non-localhost URLs). `tests/mcp.test.js` is in `package.json`'s `test` script. v4 final: `npm test` → 80 tests, 80 pass, 0 fail.

## Phase 9 — HTML report

```bash
npm run report   # writes report.html at the project root
```

Static, dependency-free HTML built only from real project data:
`benchmark/results.json`, `src/harness/gap-report.json`,
`knowledge/knowledge.json`, `fixtures/manifest.json`, plus live
`analyzeFile()` output for fixtures 01, 02, 15, 27. Views: application
overview (fixture counts, pass/fail, precision/recall, resolution),
communication explorer (one real sender → target window → receiver →
listener → validation → operation path), listener explorer, origin/regex
explorer, research activity, and per-fixture finding detail with evidence,
counter-evidence, and limitations. Missing inputs render honest empty
states, never invented numbers. Tests: `tests/report.test.js` (4 tests).

## Phase 10 — performance + promotion gate + cross-checks

```bash
npm run perf      # writes benchmark/perf.json (per-fixture cold/warm timings, cache hit rate, benchmark wall time)
npm run promote   # copies results.json to baseline.json ONLY if promotion is NO_REGRESSION; keeps the previous baseline as baseline.prev.json
```

Release/rollback procedure: `docs/release.md`. External cross-checks
(Semgrep rules in `semgrep/rules/postmessage.yml`, CodeQL CLI): see
`docs/cross-check.md` — install status and findings are recorded there,
including failures; nothing is invented when a tool cannot run.
