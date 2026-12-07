# Release process

## Baseline versioning

`benchmark/baseline.json` is the promotion referee: the benchmark compares the
current run against it (`passed`, listener precision, origin classification
accuracy) and reports `promotion: NO_REGRESSION` or `REGRESSION - do not
promote` in `benchmark/results.json`.

### Promoting a new baseline

1. Run the full gate: `npm test && npm run benchmark`.
2. Check `benchmark/results.json`: `promotion` must be `NO_REGRESSION`.
3. Run `npm run promote` (`node scripts/promote.js`).
   - It refuses (exit 1, baseline untouched) unless `promotion` is
     `NO_REGRESSION` in the current `results.json`.
   - On success it copies `results.json` over `baseline.json` **after**
     copying the previous baseline to `benchmark/baseline.prev.json`.
4. Commit `benchmark/baseline.json` and `benchmark/baseline.prev.json`
   together so the promotion is reviewable and reversible.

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

### Baseline history

- v1 baseline: 21 fixtures passed (Phase 0+1).
- Phase 2 baseline: 42 fixtures, 42 passed, listener precision 1.000,
  origin accuracy 1.000, origin resolution 0.972.
- Phase 9/10 baseline (promoted 2026-12-07): **82 fixtures, 82 passed**,
  listener precision 1.000 / recall 1.000 (tp=65), sender precision 1.000 /
  recall 1.000 (tp=74), origin classification accuracy 1.000, origin
  resolution 0.985. Previous 42-fixture baseline preserved at
  `benchmark/baseline.prev.json`.

## Pushing to GitHub (prepare only — no remote configured)

The repository is initialised locally (`git init`, no remote). Nothing has
been pushed. To publish, create the empty repository on GitHub first, then:

```bash
git add -A
git commit -m "Phase 9-10: HTML report, perf harness, promotion gate, CI"
git remote add origin <repo-url>
git branch -M main
git push -u origin main
```

Replace `<repo-url>` with the real repository URL — do not invent one.
CI (`.github/workflows/ci.yml`) runs on push/PR: Node 24, `npm ci`,
`npm test`, `npm run benchmark`, `npm run report`, and uploads `report.html`
as an artifact.

## Cross-check tools

See `docs/cross-check.md` for the Semgrep / CodeQL cross-check results
(install status, findings on fixtures, agreement with our analyser).
