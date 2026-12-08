# Release process

## Baseline versioning

`benchmark/baseline.json` is the promotion referee: the benchmark compares the
current run against it (`passed`, listener precision, origin classification
accuracy) and reports `promotion: NO_REGRESSION` or `REGRESSION - do not
promote` in `benchmark/results.json`.

### Promoting a new baseline

1. Run the full gate: `npm test && npm run benchmark && npm run rank && npm run gap && npm run rank:report && npm run perf && node scripts/proof-run.js --platform-only --out /tmp/proof-run-ci.json && npm run report`.
2. Check `benchmark/results.json`: `promotion` must be `NO_REGRESSION`.
3. Run `npm run promote` (`node scripts/promote.js`).
   - It refuses (exit 1, baseline untouched) unless `promotion` is
     `NO_REGRESSION` in the current `results.json`.
   - On success it copies `results.json` over `baseline.json` **after**
     copying the previous baseline to `benchmark/baseline.prev.json`.
4. Commit `benchmark/baseline.json` and `benchmark/baseline.prev.json`
   together so the promotion is reviewable and reversible.
5. Re-run `npm run benchmark` and confirm it still reports
   `NO_REGRESSION` against the newly promoted baseline (the current run
   must equal it exactly).

### Rolling back

Restore the previous baseline from the preserved copy:

```bash
cp benchmark/baseline.prev.json benchmark/baseline.json
npm run benchmark   # re-checks the current results against the restored baseline
```

If `baseline.prev.json` is missing (e.g. the first promotion ever, or the
file was deleted), roll back from version control instead:
`git log -- benchmark/baseline.json`, then `git checkout <commit> --
benchmark/baseline.json`. There is no other rollback path — do not hand-edit
`baseline.json` to fake a pass.

Rollback is verified, not just documented: at v15 the rollback was
exercised end to end (restore `baseline.prev.json`, re-run the benchmark,
confirm it still reports `NO_REGRESSION`, restore the promoted baseline,
re-run the benchmark again). See `PHASE_REPORT.md`, v15 section.

### Baseline history

- v1 baseline: 21 fixtures passed (Phase 0+1).
- Phase 2 baseline: 42 fixtures, 42 passed, listener precision 1.000,
  origin accuracy 1.000, origin resolution 0.972.
- Phase 9/10 baseline (promoted 2026-12-07): **82 fixtures, 82 passed**,
  listener precision 1.000 / recall 1.000 (tp=65), sender precision 1.000 /
  recall 1.000 (tp=74), origin classification accuracy 1.000, origin
  resolution 0.985. Previous 42-fixture baseline preserved at
  `benchmark/baseline.prev.json`.
- v4 baseline (promoted 2026-12-07): **120 fixtures, 120 passed**,
  listener tp=95, sender tp=89. Previous 82-fixture baseline preserved at
  `benchmark/baseline.prev.json`.
- v5 baseline (promoted 2026-12-07, commit 6a1fe63): **200 fixtures, 200
  passed**, listener precision/recall 1.000 (tp=165), sender 1.000
  (tp=122), origin accuracy 1.000, resolution 0.982. Previous 120-fixture
  baseline preserved at `benchmark/baseline.prev.json`.
- v6–v14: the fixture corpus grew 200 → 1489 with NO baseline promotion —
  every version's benchmark still reported `NO_REGRESSION` because the
  promotion check is "no worse than the baseline", and the current run
  always beat it. The baseline therefore lagged the shipped version by
  nine versions; the numbers in `benchmark/results.json` (not the
  baseline) were the true record throughout.
- v15 baseline (promoted 2026-12-08 — see PHASE_REPORT.md v15 for the
  exact numbers): **1489 fixtures, 1489 passed**, listener precision /
  recall 1.000 (tp=1426), sender 1.000 (tp=757), origin classification
  accuracy 1.000, origin resolution 0.996. Previous 200-fixture (v5)
  baseline preserved at `benchmark/baseline.prev.json`.

## The full gate (local)

The gate is the CI workflow (`.github/workflows/ci.yml`) run in order on
the committed tree. Each step must exit 0:

```bash
npm test
npm run benchmark
npm run rank
npm run gap
npm run rank:report
npm run perf
node scripts/proof-run.js --platform-only --out /tmp/proof-run-ci.json
npm run report
```

`npm test` output is logged to a file so any flake is captured with its
test name (`npm test > /tmp/<version>-gate/test.log 2>&1`). Run the steps
serially — `npm run rank` + `npm run gap` launched concurrently have
failed once with an npm enoent collision (v13). The optional cross-check
legs (Semgrep/semsec, Bearer, ast-grep) are NOT part of the gate: their
records are committed JSON pinned by tests that skip gracefully when the
binary is absent. Regenerate `report.html` / `benchmark/perf.json` /
`src/harness/gap-report.json` / `src/rank/report.json` via the scripts
above so they match the final tree, and commit them with the release.

## Pushing to GitHub (prepare only — no remote configured)

**Intended repository (decided 2026-12-08):** **OAuth Protocol PostMessage Exterminator** — slug `oauth-protocol-postmessage-exterminator`, owner `nikhilkaushik12345`, remote `https://github.com/nikhilkaushik12345/oauth-protocol-postmessage-exterminator`.

The repository is initialised locally (`git init`, no remote). Nothing has
been pushed. GitHub App creation failed 403 (Resource not accessible by
integration), so **the user must create the empty repository on GitHub
first** (github.com/new, owner `nikhilkaushik12345`, name
`oauth-protocol-postmessage-exterminator`), then tell us. Do NOT attempt
to create the repo or push before that. Once it exists:

```bash
git add -A
git commit -m "v15.0.0: final hardening — app-vs-library taint attribution, disk-cache relabel, Bearer + ast-grep cross-check legs, knowledge corrections, full-gate CI"
git remote add origin https://github.com/nikhilkaushik12345/oauth-protocol-postmessage-exterminator
git branch -M main
git push -u origin main
```
CI (`.github/workflows/ci.yml`) runs the full gate on push/PR: Node 24,
`npm ci`, `npm test`, `npm run benchmark`, `npm run rank`, `npm run gap`,
`npm run rank:report`, `npm run perf`, `node scripts/proof-run.js
--platform-only --out /tmp/proof-run-ci.json`, `npm run report`, and
uploads `report.html` plus the gate artifacts (`benchmark/results.json`,
`benchmark/perf.json`, `src/harness/gap-report.json`,
`src/rank/report.json`, `/tmp/proof-run-ci.json`). The proof-run step
writes to `/tmp` on purpose: a `--platform-only` run writes null Semgrep
findings, and writing to the default path would clobber the committed
full-run record `docs/proof-run-v15.json` (which carries the Semgrep
numbers). Compare the CI artifact's platform numbers against the
committed record — they must match exactly.

## Cross-check tools

See `docs/cross-check.md` for the Semgrep / CodeQL cross-check results
(install status, findings on fixtures, agreement with our analyser), and
`docs/cross-check-semsec-v14.json`, `docs/cross-check-bearer-v15.json`,
`docs/cross-check-astgrep-v15.json` for the three JSON cross-check legs
(semsec via Semgrep, Bearer, ast-grep — locators/inventory, never
verdicts; each record closes its accounting against the deterministic
analyser). Bearer and ast-grep are optional installs; the scripts live
in `scripts/cross-check-*.js` with their rules in
`scripts/cross-check/astgrep/`.
