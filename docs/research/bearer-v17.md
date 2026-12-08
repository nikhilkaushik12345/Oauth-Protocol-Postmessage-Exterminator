# Bearer v17 re-run

- **Date:** 2026-12-08 (re-run exec 22:30–22:43 IST; test exec ~22:44 IST)
- **Tool:** Bearer 2.1.3, build 668f5df05042088125d83d197252b5a8e78422df
  (static binary, `~/workspace/tool-survey-v15/bearer-bin/bearer`,
  symlinked as `~/.local/bin/bearer`; no version change since the survey)
- **Leg:** `scripts/cross-check-bearer.js` (the v15 leg, unchanged in
  behaviour; it stamps `version: "15.0.0"` in its JSON output — the
  record below was produced by re-running that leg under v17, not by a
  new leg version)
- **Evidence:** `docs/research/bearer-v17.json` (full-corpus record),
  `/tmp/bearer-v17-trial.json` (trial record; ephemeral)
- **Head:** 942b83d, plus uncommitted v16 working-tree changes (the
  corpus drift below comes from those, not from Bearer)

## 1. Approval outcome — LANDED, then timed out on the test exec

- **Re-run exec (trial + full corpus): `userConfirmationStatus: approved`.**
  The `api.cycode.com` version-check approval landed and both scans
  ran to completion.
- **Test exec (`node --test --test-name-pattern="Bearer" tests/v15.test.js`):
  `userConfirmationStatus: timed_out`.** A second approval card for
  that exec turn was not answered in time. Per the task's max-2-attempts
  rule and the runtime instruction, the unapproved part was **not**
  retried. Consequence is confined to one test (see §4): the trial
  test skipped by design; the smoke test and the committed-record test
  both passed.

## 2. Commands

```sh
# Trial (12-fixture survey set), binary via BEARER_BIN:
BEARER_BIN=/home/hatch/workspace/tool-survey-v15/bearer-bin/bearer \
  node scripts/cross-check-bearer.js --trial --out /tmp/bearer-v17-trial.json

# Full corpus (fixtures/, 1595 files walked):
BEARER_BIN=/home/hatch/workspace/tool-survey-v15/bearer-bin/bearer \
  node scripts/cross-check-bearer.js --out docs/research/bearer-v17.json

# Bearer-related tests only (no BEARER_BIN — exercises the PATH fallback, §5):
env -u BEARER_BIN node --test --test-name-pattern="Bearer" tests/v15.test.js
```

## 3. Findings

### 3.1 Trial set — reproduces the survey exactly, third time

18 findings, identical to the survey run and the v15 re-measurement:

| Rule | v17 trial | Survey / v15 |
|---|---|---|
| `javascript_lang_dangerous_insert_html` | 5 | 5 |
| `javascript_lang_message_handler_origin` | 11 | 11 |
| `javascript_lang_post_message_origin` | 2 | 2 |
| **Total** | **18** | **18** |

Wildcard 2/2 agree, listener inventory 11/13 (the 2 missed are fixture
160's named-function registrations), innerHTML 4 hits on unguarded
listeners + 1 on a guarded listener (160-h1), 0 unguarded sinks missed.

### 3.2 Full corpus — 1394 findings over 1595 files

| Rule | v17 (1595 files) | v15 (1582 files) | Δ |
|---|---|---|---|
| `javascript_lang_dangerous_insert_html` | 432 | 420 | +12 |
| `javascript_lang_message_handler_origin` | 621 | 612 | +9 |
| `javascript_lang_post_message_origin` | 340 | 336 | +4 |
| `javascript_lang_logger_leak` | 1 | 1 | 0 |
| **Total** | **1394** | **1369** | **+25** |

Platform totals moved with the corpus (uncommitted v16 fixture
additions, +13 files walked): listeners 1453 → 1468 (+15),
unguarded listeners 216 → 220 (+4), wildcard senders 339 → 343 (+4),
unguarded innerHTML sinks 50 → 54 (+4; confirmed 37 → 41). The Bearer
deltas track the platform deltas — no rule behaviour changed.

### 3.3 Comparison vs the platform (v17 vs v15)

| Signal | v17 | v15 |
|---|---|---|
| Wildcard senders covered | 340/343 | 336/339 |
| Wildcard uncovered | 3, all in minified proof-run bundles (same files/lines as v15: `react-popup-leak/bundle.js` L9 ×2, `vue-iframe-storage/bundle.js` L1) | 3, same |
| Listener inventory covered | 621/1468 | 612/1453 |
| Listeners missed | 847 (same structural limit: only plain `addEventListener` registrations; missed states include 85 `NO_ORIGIN_ACCESS_OBSERVED` + 48 `ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED` unguarded listeners) | 841 |
| innerHTML hits on unguarded listeners | 51 | 49 |
| innerHTML hits on guarded listeners | 378 | 368 |
| innerHTML unguarded sinks missed | 2 | 1 |

**New since v15:** the second missed innerHTML sink is
`fixtures/195-function-constructor-unknown.js` L2 (an UNKNOWN fixture —
handler body not statically visible; `dataReachesSink: true`). The
Vue-bundle miss (`vue-iframe-storage/bundle.js` L1) is unchanged.

**Accounting closes on 54 sinks:** 51 attributed to unguarded
listeners + 2 missed + **1 line-covered but misattributed** =
54. The misattributed sink is `fixtures/proof-run/webcrack-obfuscated/bundle.js`
L1: the whole minified bundle is one line, so `listenerAtLine` assigns
Bearer's line-1 innerHTML finding to a guarded listener whose callback
span covers L1, while the platform's dataflow attributes the sink to an
unguarded listener. That is a single-line-bundle attribution quirk in
the comparison script, not a Bearer miss (Bearer did find innerHTML at
that line) and not a platform miss. Pinned with a targeted platform-side
check (`/tmp/v17-sink-check.js`, reusing the script's own
`listenerAtLine`); no re-scan was needed.

**Bottom line, unchanged from v15:** Bearer is still the strongest
new cross-check — wildcard 340/343 (the 3 misses are all bundle
blindness), innerHTML 51/54 with 1 attribution quirk, listener
inventory 621/1468 (plain registrations only). No measured gain over
the platform (the platform misses nothing Bearer finds); value remains
corroboration and locator diversity. Treat the origin rule as
inventory, not a verdict.

## 4. Bearer-related tests (v15.test.js, Bearer pattern only)

Run: `env -u BEARER_BIN node --test --test-name-pattern="Bearer" tests/v15.test.js`
— 2 pass, 1 skip, 0 fail (no `BEARER_BIN`, so the PATH fallback in §5
was exercised):

| Test | Result |
|---|---|
| Bearer rules run and behave as locators/inventory, not verdicts (smoke, 3 fixtures) | **PASS** (78 s; attempt 1 returned 0 findings, retry succeeded) |
| Bearer `--trial` run reproduces the survey exactly (18 findings) | **SKIP** — `Bearer scan could not run to completion (bearer scan returned 0 findings …)`; both attempts returned 0 while the approval card for this exec turn timed out. The skip is the designed graceful degradation; the committed v15 record test below pins the measured behaviour. Not retried (approval unanswered; max attempts reached). |
| Committed Bearer record is read and compared, with the accounting closed | **PASS** (pins the v15 record, untouched) |

The full `npm test` suite was **not** run, per the task.

## 5. Determinism fixes made

1. **PATH fallback — `scripts/cross-check-bearer.js`, `resolveBinary()`
   (lines ~81–108).** `bearer` is not on PATH in a bare exec shell
   (`PATH` lacks `~/.local/bin`, where the survey's symlink lives), so
   the live tests skipped as "not installed" on a machine where Bearer
   was present. `resolveBinary()` now checks PATH, then
   `~/.local/bin/bearer`, then
   `~/workspace/tool-survey-v15/bearer-bin/bearer`, and only then falls
   back to the bare name. `BEARER_BIN` still wins when set.
2. **Tests use the same resolver — `tests/v15.test.js` (lines ~244–249,
   ~277).** `BEARER_OK` and the smoke test now call the script's
   `resolveBinary()` (imported as `resolveBearerBin`) instead of
   `process.env.BEARER_BIN || 'bearer'`. The trial test goes through
   `bea.main()`, which already used `resolveBinary()`. Validated by the
   §4 run with `BEARER_BIN` unset: the binary was found and the smoke
   test passed.
3. **Gate-race note updated in the script header.** Records that the
   v17 approval landed yet the trial scan still returned 0 findings on
   attempt 1 — the race is a load/gate race, not fixed by approval
   alone; the retry is what saves it.
4. **Exact trial counts deliberately NOT loosened to ranges.** The
   18-finding trial total (5/11/2 by rule) has now reproduced exactly
   three times (survey, v15, v17) whenever a scan completes. The
   volatile part is the empty-scan race, which is already handled by
   retry-once + fail-loud + skip-with-reason — loosening the counts
   would weaken the assertion without evidence of count volatility.
   Full-corpus counts do drift with the corpus (+13 files → +25
   findings), but those are pinned only in the committed-record test
   against the frozen v15 JSON, which is the correct place for them.

## 6. Determinism observations (not fixed — evidence only)

- **The empty-scan race persists with approval landed.** Across the
  four v17 live scans, attempt 1 returned 0 findings three times
  (trial script run, smoke test, trial test); the retry saved two of
  them. The full-corpus run needed no retry. The trial test exhausted
  both attempts while its exec turn's approval card timed out, which is
  the likely proximate cause there — when the gate is held, scans come
  back empty; when it clears, they succeed. No retry-count change was
  made: bumping retry-once to retry-twice is untested speculation until
  a run can validate it, and the unapproved part must not be retried
  without the user asking.
- **Scan wall time is dominated by the gate, not the scan.** Trial
  script run ~106 s, smoke test ~78 s, trial test ~73 s (both attempts
  empty), full-corpus run ~6 min — most of it waiting on the
  `api.cycode.com` version check. `--disable-version-check` does not
  stop that call in 2.1.3 (established in v15; unchanged).
- **The committed v15 record was not overwritten.** An earlier
  0-findings run once overwrote the good record and had to be restored
  with `git checkout`; the fail-loud-on-empty behaviour that prevents
  that is unchanged and held here (the v17 output went to a new file).

## 7. What could not be done and why

- **Trial test under `node --test` skipped** (§4): the approval card
  for that exec turn timed out, both scan attempts returned 0 findings,
  and the test skipped by design. Not retried — the task caps approval
  retries at 2 and the runtime instruction bars retrying the unapproved
  part unless the user asks. The trial behaviour itself is already
  pinned three times over (§3.1) and by the passing committed-record
  test; a re-run of just the trial test after a fresh approval would
  close it.
- **Retry-count increase (1 → 2) not attempted or validated:** would
  need live scans through the gate to prove it helps; see §6.
- **No commit made.** Files changed by this task (plus pre-existing
  uncommitted v16 work in the tree, untouched by this task):
  `scripts/cross-check-bearer.js`, `tests/v15.test.js`,
  `docs/research/bearer-v17.json` (new), `docs/research/bearer-v17.md`
  (new). Coordinator integrates.
