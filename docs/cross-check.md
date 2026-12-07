# Cross-checks against external tools (Phase 10)

Date: 2026-12-07. Scope: synthetic fixtures only. Nothing here is a claim
about real-world code.

## v4 re-run (2026-12-07)

Fixtures: 120 (127 `.js` files scanned by Semgrep, incl. the 114
source-map project files). Same tools, same queries, same rules as v3.

### Semgrep 1.187.0 — 18 findings (v3: 6)

```bash
export PATH="$HOME/.local/bin:$PATH" PYTHONPATH=$HOME/.local/lib/python3.12/site-packages
semgrep --config semgrep/rules/postmessage.yml fixtures/ --json --output /tmp/semgrep-v4.json
# Ran 2 rules on 127 files: 18 findings.
```

Wildcard rule: same 3 hits (17, 68, 71) — no new wildcard fixtures, none
missed. InnerHTML locator rule: 15 hits. The 3 v3 hits agree as before;
the 12 new hits are all fixtures where our analyser *does* see a
validation that the syntactic locator cannot — regex from config/Map
(104, 105, 110), allowlist via Set/Map (106, 92), hostname-only traps
(107, 108), switch-case (93, 94), indirect/dynamic-import helper
(90, 119). Two of those are still real unguarded operations in our
model, but for a different reason than the rule implies: 109
(validation *after* the sink — ordering, not absence) and 94 (the
`default` branch is unguarded while the named cases are exact).
Semgrep flags the file once; we split the guarded from the unguarded
operation. That split is the validation-to-operation linking it lacks.

### CodeQL 2.27.6 — 30 findings, all `js/missing-origin-check` (v3: 20)

```bash
./codeql/codeql database create db-fixtures-v4 --language=javascript --source-root=fixtures
./codeql/codeql database analyze db-fixtures-v4 \
  codeql-repo/javascript/ql/src/Security/CWE-201/PostMessageStar.ql \
  codeql-repo/javascript/ql/src/Security/CWE-020/MissingOriginCheck.ql \
  --format=csv --output=cross-check-results-v4.csv --additional-packs=codeql-repo
# 30 findings; 0 js/cross-window-information-leak (same scope note as v3)
```

**Agree (5, unchanged):** 02, 16, 37, 68, 42 — genuinely unguarded.

**Disagree (25):** the v3 set of 15 plus 10 new ones, all the same
pattern — CodeQL's model only counts a direct exact comparison of
`event.origin` as an origin check:

| New in v4 | Our analyser | Why CodeQL flags it |
| --- | --- | --- |
| 104, 105, 110 | REGEX_VALIDATION | Regex built from config / a Map / with flags — not an exact comparison |
| 107, 108 | HOSTNAME_ONLY_VALIDATION | `endsWith` / `includes` on origin — hostname/substring, not a full-origin check |
| 90, 119 | INDIRECT_VALIDATION | Check lives in a dynamically imported helper / awaited import — not visible to CodeQL's model |
| 91, 92 | ALLOWLIST_VALIDATION | `Set.has` / `Map.has` allowlist — CodeQL still misses this; **we now resolve it** (v4 fix) |
| 93, 94 | EXACT_ORIGIN_VALIDATION | `switch (event.origin)` with exact cases — CodeQL still misses switch; **we now resolve it** (v4 fix) |

**Resolved in v4, still flagged by CodeQL:** 46 (switch, now EXACT),
57 (Set.has, now ALLOWLIST), 91, 92, 93, 94. The shared gap from v3
(fixture 57) is now closed on our side only. CodeQL's false positive
on 74 (URL-wrapped exact check) persists unchanged.

### v4 summary

| Check | External tool | Our analyser | Agreement |
| --- | --- | --- | --- |
| Wildcard `postMessage` | Semgrep: 3/3 flagged | 3 WILDCARD senders | Full |
| Wildcard `postMessage` | CodeQL PostMessageStar: 0 (needs sensitive-data flow) | 3 WILDCARD senders | Scope difference, not a contradiction |
| Unguarded `innerHTML` sink | Semgrep locator: 15 flagged | 5 NO_ORIGIN fixtures + ordered/unguarded-branch cases | Agree on the 3 direct ones; the 12 new hits are validations the syntactic rule cannot see (regex-from-config, Set/Map, switch, indirect) |
| Missing origin check | CodeQL: 30 flagged | 5 genuinely unguarded | Agree on 5; 25 flagged are validations CodeQL's exact-comparison model does not recognise — including 6 our v4 analyser now resolves (46, 57, 91, 92, 93, 94) |
| Guard ordering / unguarded default branch | Neither tool | 15, 109, 94 | Only our analyser models this |

Net, same as v3 with one change: the v3 shared gap (fixture 57,
`Set.has` allowlist) is now resolved by our analyser and still missed
by CodeQL, alongside the switch-case fixtures 46/93/94. Every other
CodeQL disagreement remains traceable to its narrower exact-comparison
model, not an error in our analyser.

---

## v3 (2026-12-07)

Scope: synthetic fixtures only (`fixtures/`, 87 `.js` files).

## Tool status

| Tool | Version / install | Run on fixtures? |
| --- | --- | --- |
| Semgrep | **1.187.0** (pip, `~/.local/bin/semgrep`) | Yes — 2 custom rules, 6 findings |
| CodeQL CLI | **2.27.6** (github.com/github/codeql-cli-binaries, `codeql-linux64.zip`, 418 MB) | Yes — 2 stock queries, 20 findings |

Install notes (exact failures encountered, not smoothed over):

- **Semgrep, attempt 1** (`pip3 install --user semgrep`): failed, PEP 668
  externally-managed environment — `pip install --break-system-packages`
  required.
- **Semgrep, attempt 2** (`pip3 install --user --break-system-packages
  semgrep`): failed — `ProxyError('Cannot connect to proxy.',
  TimeoutError('timed out'))` reaching `files.pythonhosted.org`.
- **Semgrep, attempt 3** (`semgrep==1.187.0`, `--timeout 120`): failed —
  `OSError: (28, 'No space left on device')`. Cause: `/tmp` is a 512 MB
  tmpfs and was 100% full (418 MB CodeQL zip + 108 MB partial extraction).
  Fixed by moving the CodeQL zip to `/home/hatch/codeql-work/` and deleting
  the partial extractions.
- **Semgrep, attempt 4** (`semgrep==1.187.0 --no-cache-dir`, after `/tmp`
  was freed): **installed, exit 0**. Two runtime quirks: the entry script
  needs `PYTHONPATH=/home/hatch/.local/lib/python3.12/site-packages`
  (user-site is disabled for the root user) and `~/.local/bin` on `PATH`
  (the OCaml core execs `pysemgrep`).
- **CodeQL CLI**: v2.23.3 tag does not exist (HTTP 404 from GitHub);
  latest release at the time was **v2.27.6**, asset `codeql-linux64.zip`
  (not `.tar.gz`). `codeql pack download codeql/javascript-queries`
  failed twice — first the CLI mis-parsed the authenticated proxy URL
  (`UnknownHostException` resolving the proxy host from the env proxy
  value), then the no-auth proxy returned an invalid HTTP response for the
  registry. Workaround, no registry involved: sparse-cloned
  `github.com/github/codeql` at tag `codeql-cli/v2.27.6` (paths
  `javascript/ql/src`, `javascript/ql/lib`, `shared/`, `misc/`) and ran
  the stock queries from the checkout with `--additional-packs`.
  Python `zipfile` extraction does not restore exec bits: the bundled
  `java` binary and `codeql/javascript/tools/*` needed `chmod -R u+x`
  before the CLI and the JS extractor would run at all (first symptom:
  database creation failed with "could not process any of it").

## Semgrep — custom rules

Rules: `semgrep/rules/postmessage.yml` (2 rules). Command:

```bash
export PATH="$HOME/.local/bin:$PATH" PYTHONPATH=$HOME/.local/lib/python3.12/site-packages
semgrep --config semgrep/rules/postmessage.yml fixtures/ --json --output /tmp/semgrep-results.json
# Ran 2 rules on 87 files: 6 findings.
```

Rules: (1) `postmessage-wildcard-target-origin` — `postMessage(..., "*")`;
(2) `postmessage-missing-origin-check-before-innerhtml` — a **locator**
rule for `innerHTML = event.data` inside a `message` handler. It cannot
express "no origin check anywhere in the handler", so every hit must be
checked against our analyser's validation-to-operation linking before it
counts as a finding.

### Semgrep findings vs our analyser

| Fixture | Semgrep rule | Our analyser (manifest) | Verdict |
| --- | --- | --- | --- |
| 16-false-positive-wrong-value.js | innerHTML, no origin check | NO_ORIGIN_ACCESS_OBSERVED (checks `data.origin`, not `event.origin`) | **Agree** — unguarded sink |
| 37-wrong-origin-value.js | innerHTML, no origin check | NO_ORIGIN_ACCESS_OBSERVED (checks `window.location.origin`) | **Agree** — unguarded sink |
| 42-two-listeners.js | innerHTML, no origin check | EXACT + NO_ORIGIN_ACCESS_OBSERVED (two listeners) | **Agree, coarser** — Semgrep flags the file once; we distinguish the guarded listener from the unguarded one |
| 17-wildcard-sender.js | wildcard `*` | WILDCARD sender | **Agree** |
| 68-wildcard-no-check.js | wildcard `*` | WILDCARD sender, NO_ORIGIN_ACCESS_OBSERVED | **Agree** |
| 71-two-senders.js | wildcard `*` | STATIC + WILDCARD senders | **Agree** (one of two senders is wildcard) |

Semgrep found **all 3** wildcard-sender fixtures in the manifest
(17, 68, 71) — no wildcard missed.

### Where Semgrep disagrees / is silent

| Fixture | Our analyser | Semgrep | Verdict |
| --- | --- | --- | --- |
| 02-no-origin.js | NO_ORIGIN_ACCESS_OBSERVED, unguarded `innerHTML` sink | silent | **Disagree — Semgrep false negative.** Its pattern needs `innerHTML = event.data` directly; fixture 02 routes through `const html = e.data.html`, which the syntactic rule cannot follow. Our dataflow does. |
| 15-false-positive-origin-after-sink.js | EXACT validation exists, but the `postMessage` sink runs **before** it — operation unguarded | silent | **Disagree by scope.** Neither Semgrep rule covers a `postMessage` sink ordered before its guard. This is the validation-to-operation linking our analyser adds. |
| 68-wildcard-no-check.js (listener half) | NO_ORIGIN_ACCESS_OBSERVED | wildcard rule fires, innerHTML rule silent | Expected — the sink is `postMessage`, not `innerHTML`; the locator rule only looks for `innerHTML`. |

## CodeQL — stock queries

Queries (from the `codeql-cli/v2.27.6` checkout):
- `Security/CWE-201/PostMessageStar.ql` — `js/cross-window-information-leak`
- `Security/CWE-020/MissingOriginCheck.ql` — `js/missing-origin-check`

Database: `codeql database create db-fixtures --language=javascript
--source-root=fixtures` (13 MB, 87 files). Command:

```bash
codeql database analyze db-fixtures \
  codeql-repo/javascript/ql/src/Security/CWE-201/PostMessageStar.ql \
  codeql-repo/javascript/ql/src/Security/CWE-020/MissingOriginCheck.ql \
  --format=csv --output=cross-check-results.csv --additional-packs=codeql-repo
# 20 findings, all js/missing-origin-check; 0 js/cross-window-information-leak
```

### CodeQL findings vs our analyser

20 findings, all `js/missing-origin-check` (warning, precision medium).
5 agree with us, 15 disagree — and the disagreements are informative:
CodeQL's model only counts a **direct exact comparison of
`event.origin`** as an origin check. Anything else is "no origin check".

**Agree (5):** 02, 16, 37, 68 — NO_ORIGIN_ACCESS_OBSERVED, genuinely
unguarded; 42 — the unguarded second listener (CodeQL flags the file
once; we split the two listeners).

**Disagree (15):**

| Fixtures | Our analyser | Why CodeQL flags them |
| --- | --- | --- |
| 04, 05, 25, 26, 38, 55, 56, 81 | REGEX_VALIDATION | Regex test on `event.origin` is not an exact comparison in CodeQL's model. We classify it REGEX, never EXACT — a finer distinction, not a contradiction about safety. |
| 06, 75 | HOSTNAME_ONLY_VALIDATION | Hostname-only check is not a full-origin check in either model; we name the state, CodeQL reports it as missing. |
| 08, 76 | PARTIAL_VALIDATION | `startsWith` / `indexOf` partial checks — same pattern as above. |
| 46 | ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED | `switch (event.origin)` — a real dispatch on origin, but neither tool models `switch` as a validation expression. Both agree no validation is *established*; ours records that origin was accessed. |
| 57 | ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED | `Set.has(event.origin)` allowlist — a known gap in our analyser (manifest says so); CodeQL misses it too. Both tools under-report this one. |
| 74 | EXACT_ORIGIN_VALIDATION | **CodeQL false positive.** The check is exact — `new URL(event.origin).origin !== 'https://app.example.com'` — but routed through the URL object, which CodeQL's direct-comparison model does not recognise. Our analyser resolves it to EXACT. |

**PostMessageStar: 0 findings.** Our analyser reports 3 WILDCARD senders
(17, 68, 71). No contradiction: the CodeQL query is a *path* problem —
it needs recognised sensitive data flowing into the `postMessage` call,
and the fixtures send literals / plain objects with no sensitive source.
CodeQL answers "does sensitive data leak to `*`?"; we answer "is the
targetOrigin `*`?". Different questions, different (both correct) answers.

## Summary

| Check | External tool | Our analyser | Agreement |
| --- | --- | --- | --- |
| Wildcard `postMessage` target | Semgrep: 3/3 wildcard fixtures flagged | 3 WILDCARD senders | Full |
| Wildcard `postMessage` target | CodeQL PostMessageStar: 0 (needs sensitive-data flow) | 3 WILDCARD senders | Scope difference, not a contradiction |
| Unguarded `innerHTML` sink | Semgrep locator: 3 flagged | 5 NO_ORIGIN fixtures, 3 with direct `innerHTML` | Agree on the 3 direct ones; Semgrep misses the indirect-variable case (02) |
| Missing origin check | CodeQL: 20 flagged | 5 genuinely unguarded | Agree on 5; 15 flagged are validations CodeQL's exact-comparison model does not recognise (regex, hostname-only, partial, URL-wrapped exact, switch, Set allowlist) |
| Guard ordering (sink before check) | Neither tool | 15: operation unguarded | Only our analyser models this |

Net: the external tools corroborate our wildcard and unguarded-sink
findings, and their disagreements are all traceable to narrower models
(syntactic patterns, exact-comparison-only, sensitive-data-flow-only)
rather than errors in our analyser — except fixture 57, where both
CodeQL and our analyser miss a `Set.has` allowlist, a recorded gap.
