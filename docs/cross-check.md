# Cross-checks against external tools (Phase 10)

Date: 2026-12-07. Scope: synthetic fixtures only. Nothing here is a claim
about real-world code.

## v5 re-run (2026-12-07)

Fixtures: 200 (210 `.js` files under `fixtures/`, incl. the 10
source-map project files). Same tools, same queries, same rules as v4.

### Semgrep 1.188.0 — 51 findings (v4: 18)

Note on the version: the 1.187.0 Python module was lost to a VM
restart (`ModuleNotFoundError: No module named 'semgrep'`); the
reinstall (`pip3 install --user --break-system-packages semgrep`,
needs `PYTHONPATH=$HOME/.local/lib/python3.12/site-packages` as in
v4) pulled **1.188.0**. Same rules, same command otherwise.

```bash
export PATH="$HOME/.local/bin:$PATH" PYTHONPATH=$HOME/.local/lib/python3.12/site-packages
semgrep --config semgrep/rules/postmessage.yml fixtures/ --json --output /tmp/semgrep-v5.json
# Ran 2 rules on 210 files: 51 findings (45 innerHTML locator, 6 wildcard).
```

Wildcard rule: **6/6** — every wildcard-sender file flagged
(17, 68, 71, 190, 191, 193), none missed. Full agreement, as in v4.

InnerHTML locator rule: 45 hits. The 15 pre-v5 hits are the identical
set as v4 (16, 37, 42, 90, 92, 93, 94, 104, 105, 106, 107, 108, 109,
110, 119). The 30 new hits (29 files; 192 hit twice, once per
listener) break down by our analyser's guard classification:

| New hits | Our analyser | Why the locator fires |
| --- | --- | --- |
| 123, 126, 130, 191 | EXACT_ORIGIN_VALIDATION | Guard is in the same handler, but the listener is registered inside a framework wrapper (context provider, injectable constructor, `useEffect`) — the syntactic locator sees the sink, not the guard |
| 125, 131 | ALLOWLIST_VALIDATION | Allowlist check invisible to the locator |
| 144, 171, 172 | HOSTNAME_ONLY_VALIDATION | Hostname/substring check invisible to the locator |
| 161, 162, 163, 164, 165, 175, 176, 179 | REGEX_VALIDATION | Regex test invisible to the locator |
| 166, 167, 168, 177, 178 | ALLOWLIST_VALIDATION | `.some`/`.find`/`indexOf`/config-array/Set allowlist invisible to the locator |
| 169, 170 | EXACT_ORIGIN_VALIDATION (form) | Exact comparison, but with trailing slash / `:443` — the locator fires on the sink pattern regardless of the guard |
| 173, 174 | PARTIAL_VALIDATION | `startsWith` / `indexOf === 0` prefix check invisible to the locator |
| 192 (×2) | EXACT + REGEX (two listeners) | One hit per listener; the locator cannot split them |
| 180, 190 | NO_ORIGIN_ACCESS_OBSERVED | **Genuinely unguarded — agree.** 180 checks `event.data.origin`, not `event.origin`; 190 has no check at all |

One locator miss worth recording: **160's unguarded second listener
is NOT flagged.** Its listeners are named functions (`h1`, `h2`)
registered by identifier, so the rule's `pattern-inside:
$WIN.addEventListener("message", function ($EVT) {...})` never
matches. Same class as the v3 miss on 02 (indirect variable) — the
locator only sees inline-function registrations with a direct
`innerHTML = event.data` sink. Our analyser splits 160 into EXACT +
NO_ORIGIN; Semgrep sees neither listener.

### CodeQL 2.27.6 — 48 findings, all `js/missing-origin-check` (v4: 30)

```bash
./codeql/codeql database create db-fixtures-v5 --language=javascript --source-root=fixtures
./codeql/codeql database analyze db-fixtures-v5 \
  codeql-repo/javascript/ql/src/Security/CWE-201/PostMessageStar.ql \
  codeql-repo/javascript/ql/src/Security/CWE-020/MissingOriginCheck.ql \
  --format=csv --output=cross-check-results-v5.csv
# 48 findings; 0 js/cross-window-information-leak (same scope note as v3/v4)
```

**Agree (5, unchanged):** 02, 16, 37, 68, 42 — genuinely unguarded.
Plus 2 more files where the flag is correct for one of two listeners:
160 (second listener unguarded; first is EXACT) and 190 (unguarded +
wildcard sender). 180 (`event.data.origin` checked, not `event.origin`)
is also correctly flagged — our analyser agrees it is
NO_ORIGIN_ACCESS_OBSERVED.

**Disagree (18 new, all the same pattern):** CodeQL's model only counts
a direct exact comparison of `event.origin` as an origin check:

| New in v5 | Our analyser | Why CodeQL flags it |
| --- | --- | --- |
| 161, 162, 163, 164, 165, 175, 176, 179 | REGEX_VALIDATION | Regex test / `RegExp` constructor / `.match` / regex from a Map — not an exact comparison. 162/163 are anchored regexes; CodeQL still does not recognise them. |
| 144, 171, 172 | HOSTNAME_ONLY_VALIDATION | `new URL(origin).hostname`, `endsWith`, `includes` on origin — hostname/substring, not a full-origin check |
| 173, 174 | PARTIAL_VALIDATION | `startsWith` / `indexOf(...) === 0` prefix checks — v5 now classifies the `indexOf` case as PARTIAL (it was a recorded gap in v4, fixture 76) |
| 178 | ALLOWLIST_VALIDATION | `new Set([...]).has(event.origin)` — CodeQL still misses Set allowlists; **we resolve it** (v4 fix, same class as 57/91/92) |
| 192 | EXACT + REGEX (two listeners) | One listener is exact, the other regex — CodeQL flags the file once; we split the two listeners |

**Not flagged by either tool:** 14, 120, 195 — Function-constructor /
unresolved callbacks. Both tools correctly abstain: the handler body is
not statically visible. Our analyser records the registration with state
UNKNOWN (195 corrected in v5: the listener *is* registered, 1 listener,
UNKNOWN — the v4-era manifest expectation of 0 was wrong).

**PostMessageStar: 0 findings** (unchanged). Our analyser reports 6
WILDCARD senders across 6 files (17, 68, 71, 190, 191, 193 — 193 has
one wildcard sender of three). Same scope note as v3/v4: the query
needs recognised sensitive data flowing into the call; the fixtures
send literals / plain objects.

**CodeQL false positive on 74 persists** (URL-wrapped exact check).

### v5 summary

| Check | External tool | Our analyser | Agreement |
| --- | --- | --- | --- |
| Wildcard `postMessage` | Semgrep: 6/6 flagged | 6 WILDCARD senders across 6 files (17, 68, 71, 190, 191, 193) | Full |
| Wildcard `postMessage` | CodeQL PostMessageStar: 0 (needs sensitive-data flow) | 6 WILDCARD senders across 6 files (17, 68, 71, 190, 191, 193) | Scope difference, not a contradiction |
| Unguarded `innerHTML` sink | Semgrep locator: 45 flagged | 180, 190 genuinely unguarded + 160's second listener (unflagged) | Agree on 180/190; the other 43 hits are guarded listeners the locator cannot distinguish, and 160's unguarded listener is a locator miss (named-function registration) |
| Missing origin check | CodeQL: 48 flagged | 5 genuinely unguarded (+ 160/180/190 partials) | Agree on the unguarded set; 18 new flags are validations CodeQL's exact-comparison model does not recognise — including 1 our v5 analyser now resolves that v4 missed (174, `indexOf` prefix → PARTIAL) |

Net: the v5 disagreements are all the same exact-comparison-only
pattern as v3/v4, extended to the new regex/allowlist trap fixtures.
No CodeQL finding contradicts our analyser on a genuinely unguarded
listener. The one genuine escape is shared by neither external tool's
verdict but by Semgrep's locator shape: 160's unguarded second
listener (named-function registration) is invisible to the innerHTML
locator, and invisible to CodeQL as a separate listener (it flags the
file once, for the unguarded half — which is correct). Only our
analyser splits the two listeners and names both states.

---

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

---

## v13 cross-check (2026-12-08) — corpus 1477 fixtures (1463 v12 + 14 pinning fixtures 377–390)

Machine-readable record: `docs/cross-check-v13.json`. Both tools were
re-run on the CURRENT corpus (all 1477 fixtures + real bundles + demo
apps); nothing below is copied from a previous version.

### Semgrep 1.188.0 — 426 findings

Rules: `postmessage-wildcard-target-origin`, `postmessage-missing-origin-check-before-innerhtml` (custom, `semgrep/rules/postmessage.yml`).

**Wildcard (327 findings).** Agree on all 317 analyser fixtures (321
senders = 321 findings; a file with two wildcard sends counts twice).
No analyser-only fixture. The 6 extra findings are `fixtures/taint/`
files outside the benchmark manifest — all 6 are real wildcard call
sites (01/13/19/22 carry the taint kind `wildcard-send`; 18/21 carry
`url-echo-send` and also contain a literal `postMessage(..., '*')`).
Not false positives: a taxonomy difference, not a disagreement.

**innerHTML locator (99 findings).** Agree on the genuinely unguarded
**15 fixtures / 17 findings** (298 and 384 have two sinks each). Missed
unguarded: **41 fixtures** (7 hand-written: 02, 160, 253, 315, 329,
332, 364; 34 generated). Guarded-only hits (locator blind to the guard):
**81 fixtures / 82 findings** (192 fires twice, once per listener).

The locator only matches `inline` addEventListener registrations with a
direct `innerHTML = event.data[.prop]` sink — generated unguarded
fixtures hit 2/36 (both inline+direct); the missed shapes are
onmessage-assignment / aliased / class-method / wrapper / destructured
(6 each unguarded) + inline 4. That is the documented limit of a
syntactic locator, not a platform miss — and the platform now links
guards the locator cannot see at all (switch, `&&`, ternary, bus,
indirect helpers).

**Moves since the pre-v13 run (v12 corpus, 411 findings):**

- 170 `allowlist-port-confusion` — guarded-only hit → agree. The v13
  polarity fix correctly reclassifies its `if (origin === X:443)
  return;` sink as unguarded (positive-return shape; the check can
  never pass since origins never carry `:443`).
- 93 `switch-exact` — agree → guarded-only hit. Switch-case linking
  now marks its sink guarded; the locator still fires on the sink
  pattern.
- 318 `sdk-bus-project` — missed → guarded. Cross-file bus operation
  linking marks the subscriber sink `bus-emitter-validation`.
- 337 `real-bundle-react` — missed → guarded. The `&&` guard in the
  minified bundle now links.

### CodeQL 2.27.6 — 775 findings (773 MissingOriginCheck + 2 PostMessageStar)

Queries: `javascript/ql/src/Security/CWE-201/PostMessageStar.ql`
(`js/cross-window-information-leak`) and
`javascript/ql/src/Security/CWE-020/MissingOriginCheck.ql`
(`js/missing-origin-check`). Database rebuilt from the 1477-fixture
corpus; queries run from the `codeql-repo` checkout at tag
`codeql-cli/v2.27.6`.

**Agree — NO_ORIGIN listener present: 112 fixtures.** Origin accessed
but no validation established: **72 fixtures** (CodeQL flags; the
analyser names the finer state — agreement on substance).

**Tool-miss — 586 fixtures whose validations CodeQL's
exact-comparison-only model does not recognise:**

| Validation kind | Fixtures |
| --- | --- |
| REGEX_VALIDATION | 180 |
| PARTIAL_VALIDATION | 148 |
| URL_COMPONENT_VALIDATION | 89 |
| HOSTNAME_ONLY_VALIDATION | 81 |
| ALLOWLIST_VALIDATION | 77 |
| EXACT_ORIGIN_VALIDATION | 7 (46, 93, 94 switch; 74 URL-wrapped; 383, 384, 388 new switch) |
| INDIRECT_VALIDATION | 3 |
| EXACT / REGEX (two listeners) | 1 (192) |

536 generated + 50 hand-written. The 3 new MOC findings vs the
pre-v13 run (770 → 773) are exactly the 3 new switch fixtures
(383/384/388): CodeQL recognises `===`/`!==` in `if`, `&&` and
ternary forms (377–382, 385–387, 389, 390 are NOT flagged) but still
does not model `switch` as a validation.

**Tool missed detections — 6 analyser-unguarded fixtures CodeQL does
not flag:** 337 (minified React bundle — handler not resolved by its
model) and 345/346/348/371/372 (BroadcastChannel / MessageChannel
receivers — `channel.onmessage` / `port.onmessage` are not window
message handlers, so MissingOriginCheck does not model them). The
analyser finds all six as NO_ORIGIN. A tool false-negative class,
not a platform error.

**PostMessageStar: 2 findings — the first ever** (v3–v5: 0). 340 and
342 `crosswindow-storage-leak` / `-sanitised` `reader.js`: storage-read
data posted to `*`; the analyser agrees both projects have WILDCARD
senders. 342 is the sanitised variant — the query fires on the data
flow regardless of sanitisation, a scope note, not a contradiction.

**Out-of-manifest flags (taint corpus, 3):** 03-unguarded-receipt
(genuinely unguarded — agree), 12-weak-hostname (weak validation —
consistent), 18-url-echo (url-echo-send handler with no origin check —
consistent).

### Known history, re-measured on the 1477 corpus (not assumed)

| Claim | v13 verdict |
| --- | --- |
| CodeQL flags fixture 74 as a false positive | Persists. 74 (URL-wrapped exact check) is still flagged. |
| CodeQL misses Set/Map/switch validations | Persists. 57/91/92/178 (Set/Map) and 46/93/94/383/384/388 (switch) all flagged by CodeQL; the platform resolves both. |
| CodeQL misses regex-from-config, indexOf | Persists. 104/105/110, 174 flagged. |
| Semgrep misses fixture 02 | Persists. 02 is still in the innerHTML missed list (indirect-variable sink). |
| UNKNOWN fixtures (14, 120, 195, 331, 336) | Both tools abstain — correct. The platform records UNKNOWN, never invents a verdict. |

### Divergence accounting (v13)

| Tool | Agree | Tool-miss (validated, flagged) | Tool missed detection | Tool false positive | Platform miss |
| --- | --- | --- | --- | --- | --- |
| Semgrep 1.188.0 | 332 fixtures (317 wildcard + 15 innerHTML) | — (locator has no validation model) | 41 unguarded innerHTML fixtures invisible to the locator | 0 (the 81 guarded-only hits are a locator limitation, not FPs of the rule as documented) | **0** |
| CodeQL 2.27.6 | 184 (112 NO_ORIGIN + 72 origin-accessed) | 586 | 6 (337 + 5 channel receivers) | 1 (fixture 74) | **0** |

No Semgrep or CodeQL finding exposed a platform miss in v13. Two
platform corrections moved *with* the cross-check: the polarity bugs
(170 reclassified; 381/382 pinned) and the switch linking (93
reclassified). The remaining divergences are tool-model limits
(syntactic locator; exact-comparison-only; window-handler-only) and
one recorded CodeQL false positive (74).

### DOM Invader / FrogPost / FancyTracker / Posta / PMHook — documented comparison, NOT run headlessly

None of these tools can run against the fixture corpus in this
environment: DOM Invader is a Burp Suite extension (needs Burp + an
interactive browser session); FrogPost, FancyTracker
(postMessage-tracker lineage), Posta and PMHook are browser extensions
(Chrome/Firefox) with no headless/CLI mode in their documented form.
The comparison below is against their documented behaviours in
`docs/research/harvest-tooling.md`, with the platform's own canary
tracer (`src/runtime/canary.js`, v7, localhost demo only, CDP) as the
reference implementation. No run is claimed.

- **DOM Invader** — canary taint (random marker injected into URL
  params / forms / WebSocket / web messages; finding = canary reaching
  a sink unsanitised); origin-spoofing probes (fake origin that both
  starts and ends with the true origin's domain, catching
  `startsWith`/`endsWith`/unanchored-regex checks); automated message
  generation (infers expected payload shape, follows up along new code
  paths); cross-domain leak detection (URL-derived data sent to another
  origin); severity/confidence grading from sink type. Platform
  coverage: the canary tracer injects a unique synthetic credential
  into the localhost Dirty Dance demo flows and reports per-canary sink
  reachability; origin-spoofing shapes are covered statically by
  fixtures 08/75/107/108/110/171/172/173/175/176/273/274/276 and the
  PARTIAL/HOSTNAME_ONLY states; cross-domain leaks are covered by the
  taint leak channels and crosswindow fixtures 340–372. What DOM
  Invader adds that the platform does not: live-browser automated
  message generation against real handlers. What the platform adds:
  static validation-to-operation linking with guard polarity,
  per-listener state splitting, and a 1477-fixture labelled corpus
  with measured precision/recall.
- **FrogPost** — browser extension (Black Hat Arsenal Europe 2025):
  extracts guards before fuzzing, inventories hidden/zombie listeners,
  fuzzes handlers with a payload list. Single-site interactive tool.
  Platform coverage: guard extraction is the static origin analysis
  (validation kinds + polarity + linking); zombie/hidden listeners are
  the discovery layer (aliased/wrapper/dynamic-import/bus listeners,
  fixtures 09/10/87–90/113/118/136–139/207–240). Fuzzing payloads are
  out of scope for the static platform; the runtime tracer covers the
  dynamic side on localhost demos only.
- **FancyTracker / postMessage-tracker** — dynamic passive extension:
  hooks `addEventListener` in every frame, unwraps wrapper/bound
  listeners, triages interesting values (UUIDs, HTML, blob URLs). No
  static analysis, no fuzzing. Platform coverage: listener inventory +
  wrapper/bound unwrapping are static here (fixtures
  10/21/32/86/112/134/136–139/254/255/289/290/327/328); interesting-
  value triage is the taint layer's sink kinds. A passive runtime hook
  is not reproduced — the CDP runtime tracer records live sessions
  instead.
- **Posta** — dynamic extension + optional local dev server:
  frame-graph attribution (sender frame → receiver frame),
  `document_start` injection, replay-with-edited-data as PoC
  primitive. Platform coverage: frame-graph attribution is the
  cross-window correlation layer (fixtures 340–372,
  `src/crosswindow.js`, `src/project.js` `correlateProject`);
  replay-with-edited-data is the runtime tracer's resend on localhost
  demos. No browser-extension delivery.
- **PMHook** — dynamic Chrome extension: wraps handlers to log every
  message, replays with a dynamic hostname, checks regex/indexOf
  bypasses. Pattern matching cannot judge soundness — a regex test is
  treated as safe regardless of anchoring/escaping; helper-function
  checks, checks in another function, and `event.source` checks are
  outside its two patterns; no data-flow to sinks. Platform coverage:
  the regex/indexOf bypass checklist is the REGEX/PARTIAL validation
  kinds with anchoring analysis (fixtures
  04/05/25/26/38/55/56/81/104/105/110/161–165/174–176/179/273/274)
  plus guard-polarity linking; helper-function checks are
  INDIRECT_VALIDATION (fixtures 07/40/59/90/119/240);
  `event.source` checks are fixtures 19/73. The platform judges
  exactly the soundness questions PMHook's patterns cannot.
