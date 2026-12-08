# Tool Survey — Measured Runs (companion to `tool-survey.md`)

- **Date:** 2026-12-08
- **Status:** all measured runs complete, including Sighthound (built from source and run 2026-12-08 ~06:50 UTC).
- **Scope note:** this file is the **measured-runs companion** to the parallel survey already in this directory. It does **not** duplicate that survey. Read it alongside:
  - `tool-survey.md` (coordinator summary, 2026-12-08 05:47) and its four part files — `tool-survey-static.md`, `tool-survey-runtime.md`, `tool-survey-postmessage.md`, `tool-survey-bundle-scope.md` — which document ~105 entries / ~85 unique tools from public sources, with nothing installed or run ("installability below is documented-only unless stated").
  - `harvest-tooling.md` (earlier harvest, 10 tools).
- **What this file adds** (vs the parallel survey):
  1. **Measured runs** for 13 entries on the platform's own fixtures — 12 tools installed and run here, plus the semsec Semgrep rule pack measured through the existing Semgrep install (§3, §4).
  2. **Corrections** where my runs contradict the parallel survey (§5): Bearer *does* have postMessage rules; NodeJsScan returns zero findings on browser JS (it is not Semgrep-equivalent value in the installed pip build); `eslint-plugin-browser-security` is MIT-licensed (v3.1.9) and its third rule is now measured; the semsec open question is answered (yes, it has postMessage rules — and they are locators, not verdicts).
  3. **14 entries new to the combined survey** that the parallel survey does not cover (§6), assessed from public pages only.
  4. **Status updates** on tools the parallel survey only documented: DOMDig (attempted, then blocked — §7), js-x-ray (installed and run — 0 findings, §4.11).
- **Rules followed:** research-only; no `src/`, `tests/`, `fixtures/`, `package.json` or platform code touched. Public pages only, no sign-in, no credentials, no real tokens. Trial runs used synthetic fixtures only. Nothing in this file is a claim about a run that did not happen; README-only claims are labelled as such.

## 1. Method and environment

- **Trial set:** 12 fixture files copied verbatim from `fixtures/` to `/tmp/tool-survey/trial/` (repo untouched): `01-exact-origin`, `02-no-origin`, `04-regex-anchored`, `07-indirect-helper`, `08-partial-startswith`, `16-false-positive-wrong-value`, `17-wildcard-sender`, `42-two-listeners`, `57-set-has-gap`, `68-wildcard-no-check`, `74-url-object-origin`, `160-listener-remove-reregister`.
- **Environment (observed 2026-12-08):** Node v24.22.1, Python 3.12.3, pip 24.0. No `dotnet`, `cargo`, `go`, `java`, or system Chrome/Firefox on PATH at start. Playwright cache exists (`~/.cache/ms-playwright`: `chromium-1248`, `firefox-1555`); `/opt/meta-chromium/chrome` exists (Muse Browser 158.0.8127.123). Semgrep and CodeQL were already installed from prior cross-check work (`~/.local/bin/semgrep`, `~/codeql-work/codeql/codeql`).
- **Proxy:** the default auth egress proxy is extremely slow for registries (direct `curl https://registry.npmjs.org/eslint` timed out after 30 s; an npm install made no progress in 5 min). All successful installs used the no-auth proxy `http://198.19.0.1:3128` (same proxy the policy-scan service uses, per `~/AGENTS.md`).
- **pip user-site quirk (root user):** `pip install --user` puts entry scripts in `~/.local/bin` but packages in `~/.local/lib/python3.12/site-packages`, which is not on `sys.path`; every pip CLI needed `PYTHONPATH=$HOME/.local/lib/python3.12/site-packages` (same quirk as Semgrep in the v3 cross-check notes). NodeJsScan first failed with `ModuleNotFoundError: No module named 'core'` until that was set.
- **VM restart:** the VM restarted ~2026-12-08 06:02 UTC, wiping `/tmp` (512 MB tmpfs). All first-run trial artefacts were lost. Every trial below was **re-run after the restart and reproduced the pre-restart numbers exactly** (same file/line sets). Numbers cited are the post-restart re-runs; raw outputs are the preserved evidence files (§10).
- **Scoring terms used throughout:** "unguarded-listener recall" = recall over the 5 unguarded listeners; "innerHTML recall" = recall over the 4 unguarded innerHTML listeners; "guard FP" = guarded listeners flagged as vulnerable.

## 2. Trial set — platform ground truth

Platform verdicts via `node src/index.js analyze` per file, preserved in `tool-survey/platform-baseline-summary.txt`:

| Fixture | Platform verdict |
|---|---|
| 01-exact-origin | Guarded (EXACT) |
| 02-no-origin | Unguarded (NO_ORIGIN_ACCESS_OBSERVED); innerHTML sink |
| 04-regex-anchored | Guarded (REGEX) |
| 07-indirect-helper | Guarded (INDIRECT) |
| 08-partial-startswith | Weak (PARTIAL `startsWith`) |
| 16-false-positive-wrong-value | Unguarded (checks `event.data.origin`, not `event.origin`); innerHTML sink |
| 17-wildcard-sender | Wildcard sender |
| 42-two-listeners | h1 Guarded (EXACT); h2 Unguarded; innerHTML sink in h2 |
| 57-set-has-gap | Guarded (ALLOWLIST) |
| 68-wildcard-no-check | Unguarded; wildcard sender |
| 74-url-object-origin | Guarded (EXACT) |
| 160-listener-remove-reregister | h1 Guarded (EXACT, line 4); h2 Unguarded (line 7); innerHTML sink in h2 |

Totals: **13 listeners** (7 guarded, 1 weak-partial, 5 unguarded), **2 wildcard senders** (17, 68), **4 unguarded innerHTML listeners** (02, 16, 42-h2, 160-h2) plus **1 guarded innerHTML listener** (160-h1 — the FP trap).

## 3. Measured results — master table

"Measured gain" = findings the tool catches that the platform misses. **On this trial set the platform misses nothing, so measured gain is 0 for every tool** — the value is corroboration and locator diversity, not new detections. See §8 for the honest bottom line.

| # | Tool | Version | Wildcard 2/2 | Unguarded-listener recall 5/5 | InnerHTML recall 4/4 | Guard FPs | Runtime | Evidence |
|---|---|---|---|---|---|---|---|---|
| 1 | Semgrep (platform's own rules) | 1.188.0 | 2/2 | n/a (locator only) | 2/4 | 0 | ~12 s | `semgrep-trial.json` |
| 2 | CodeQL (stock queries) | 2.27.6 | 0/2 (PostMessageStar) | **5/5** | n/a | 4 | ~2 m 25 s | `codeql-trial.csv` |
| 3 | ESLint trio (no-wildcard + no-unsanitized + security) | ESLint 9.39.5 | 2/2 | n/a | **4/4** | 1 | 0.4 s | `eslint-plugins.json` |
| 4 | eslint-plugin-browser-security (3 rules) | 3.1.9 | 2/2 | 3/5 | 2/4 | 2 | 0.5 s | `eslint-browser-security-3rules.json` |
| 5 | ast-grep (2 custom rules) | 0.51.3 | 2/2 | n/a (locator only) | 3/4 | 0 | **8 ms** | `astgrep-trial.json` |
| 6 | Bearer | 2.1.3 | 2/2 | n/a (locator 11/13) | **4/4** | 1 | ~34 s download + scan | `bearer-trial.json` |
| 7 | NodeJsScan | 3.7 | 0/2 | 0/5 | 0/4 | 0 | 0.3 s | `nodejsscan-trial.json`, `nodejsscan-files.json` |
| 8 | xssmap | 2.10.0 | 0/2 | 0/5 | 0/4 | 0 | 1–2 s/run | `xssmap-trial.json`, `xssmap-trial2.json` |
| 9 | semsec (Semgrep rule pack) | rules @ main 2026-12-08 | 2/2 | 5/5 as locator (6 guard FPs as verdict) | **4/4** | 1 (innerHTML) / 6 (listener) | 8.6 s | `semsec-trial.json` |
| 10 | js-x-ray | 16.2.0 | 0/2 | 0/5 | 0/4 | 0 | ~6 s | `jsxray-trial.json` |
| 11 | Sighthound | 0.1.3 | 0/2 | 1/5 (CWE-346) | 4/4 | 8 | 3.7 s | `sighthound-trial.json` |
| — | DOMDig | 2.0.0 | — blocked, not run — | | | | | §7 |

## 4. Per-tool measured notes

### 4.1 Semgrep 1.188.0 (platform's own rules `semgrep/rules/postmessage.yml`)

- **Run:** `semgrep --config ~/workspace/oauth-postmessage-platform/semgrep/rules/postmessage.yml trial/ --json`, ~12 s.
- **Findings: 4.** Wildcard 2/2 (17, 68). innerHTML locator 2/4 (16, 42-h2); misses 02 (indirect var) and 160-h2 (named function). 0 FP.
- **Value:** already integrated; keep. Its innerHTML locator is weaker than ast-grep's (§4.5) on fixture 02.

### 4.2 CodeQL 2.27.6 (stock `MissingOriginCheck.ql` + `PostMessageStar.ql`)

- **Run:** DB rebuilt on the 12 files (`codeql database create`, 43 s) + `database analyze` (101 s); total ~2 m 25 s.
- **Findings: 9 `MissingOriginCheck`.** 5/5 unguarded listeners (02, 16, 68, 42-h2 line 5, 160-h2 line 6). **4 guard FPs** (04 regex, 08 partial, 57 Set allowlist, 74 URL-wrapped exact); correctly silent on 01, 07, 42-h1, 160-h1. **`PostMessageStar` 0/2** — it needs a sensitive-data flow, which the synthetic senders do not carry.
- **Value:** already integrated; re-confirmed. Only tool besides semsec's locator that reaches 5/5 unguarded recall, and the only one that sees named-function registrations as listeners — but it does not split them (42-h2 and 160-h2 are reported as single findings per file, not per-listener verdicts).

### 4.3 ESLint 9.39.5 + three plugins (flat config)

- **Run:** `eslint trial/ --format json`, 0.4 s. Plugins: `eslint-plugin-no-wildcard-postmessage` (Mozilla, MPL-2.0, v0.2.0; `@movable` fork v1.0.0), `eslint-plugin-no-unsanitized` (Mozilla, MPL-2.0, v4.1.5), `eslint-plugin-security` (Apache-2.0, v4.2.1).
- **Findings: 7 total.** `no-wildcard-postmessage` 2/2 (17, 68). `no-unsanitized/property` innerHTML **4/4** (02, 16, 160×2, 42-h2) **+ 1 guard FP** (160-h1). `eslint-plugin-security` **0 findings** — it has no postMessage rule.
- **Note:** `no-unsanitized` does local var tracking ("Variable 'html' initialized with unsafe value" on 02) — the reason it beats the Semgrep locator on that fixture.

### 4.4 eslint-plugin-browser-security 3.1.9 (MIT — licence now verified)

- **Run:** `eslint trial/ --format json`, 0.5 s, with all three postMessage rules enabled: `no-postmessage-wildcard-origin`, `require-postmessage-origin-check`, `no-postmessage-innerhtml`. (Two-rule run first: 7 findings; third rule adds 2.)
- **Findings: 9 total.** Wildcard rule 2/2 (17, 68). Origin-check rule 3/5 unguarded (02, 68, 42-h2), **misses 16 and 160-h2**, **2 guard FPs** (07 indirect helper, 08 partial). InnerHTML rule 2/4 (16, 42-h2), misses 02 and 160-h2. Licence **MIT** (from installed `package.json`), resolving the parallel survey's "licence unverified".
- **Docs (read 2026-12-08):** variable-held/computed origins are NOT detected — consistent with the 16/160-h2 misses.
- **Value:** the only ESLint rule that judges listeners at all; cheapest listener signal; pin version, re-measure on the full corpus first.

### 4.5 ast-grep 0.51.3 (`@ast-grep/cli`, npm)

- **Run:** `ast-grep scan --config sgconfig.yml /tmp/tool-survey/trial --json`, **8 ms**, with two custom YAML rules (wildcard `$OBJ.postMessage($_, '*')`; innerHTML-in-listener `$_.innerHTML = $DATA` inside `$_.addEventListener('message', $FUNC)`).
- **Findings: 5.** Wildcard 2/2. InnerHTML locator 3/4 (02, 16, 42-h2), misses 160-h2 only. 0 FP. **Beats Semgrep's locator on 02** because the pattern does not require literal `event.data`.
- **Gotcha:** the `inside` pattern must name the receiver (`$_.addEventListener('message', $FUNC)`); bare `addEventListener('message', $FUNC)` silently matched nothing (tree-sitter member-expression call).
- **Value:** fastest second locator; ship its two YAML rules alongside the Semgrep rules.

### 4.6 Bearer 2.1.3 (static binary, 73 MB)

- **Run:** binary downloaded from GitHub releases (`bearer_2.1.3_linux_amd64.tar.gz`, ~34 s); `bearer scan trial --format json`, evidence `bearer-trial.json`.
- **Findings: 18.** High `javascript_lang_dangerous_insert_html` 5 (02, 16, 160×2, 42-h2: 4/4 unguarded innerHTML + 1 guard FP on 160-h1). Medium `javascript_lang_post_message_origin` 2/2 wildcard (17, 68). Medium `javascript_lang_message_handler_origin` 11/13 listeners (misses both 160 listeners; flags 6 guarded ones — it is a locator, not a verdict).
- **Value:** strongest new cross-check (wildcard 2/2, innerHTML 4/4, listener inventory 11/13). Integrate as JSON cross-check; treat the origin rule as inventory, not verdict. Rules live in `Bearer/bearer-rules`; PR #38 added the JS postMessage origin rules (see §5.1).
- **Incident:** one `exec` turn running the Bearer scan returned `userConfirmationRequired: true, userConfirmationStatus: timed_out`. The scan had already completed and written `evidence/bearer-trial.json`; it was **not** re-run. The approval is still outstanding — flagged to the parent agent.

### 4.7 NodeJsScan 3.7 (pip)

- **Run:** `nodejsscan -d trial -o evidence/nodejsscan-trial.json` (0.3 s) and `nodejsscan -f` on 02/17/68.
- **Findings: 0.** Directory scan scanned **0 files** (`"files": []`, only 9 "missing security header" boilerplate entries); file scan returned `[]`. No postMessage/browser-JS model in the installed build.
- **Value:** none for this platform. See §5.2 for the correction to the parallel survey's "uses Semgrep as its engine" entry.

### 4.8 xssmap 2.10.0 (pip)

- **Run:** trial fixtures served via localhost `http.server` on 127.0.0.1:8000 as HTML pages loading each fixture as a `<script>`; two runs (`--no-browser` and `--browser` with Chromium on PATH via a `/tmp/tool-survey/bin/chromium` symlink to `/opt/meta-chromium/chrome`; DOM phase then ran: "tracing DOM sources and sinks in 12 script resource(s)").
- **Findings: 0 flows, 0 findings in both runs.**
- **Decisive code finding:** `grep -c postMessage` over the installed xssmap package = **0** — postMessage is not a modelled source despite the PyPI page advertising "`postMessage` into `innerHTML`" as a DOM source; its `SOURCES` map in `domscan.py` lists only location.*/document.*/window.name/cookie/storage/router hooks/hydration. DOM analysis is gated on `browser.available` (`cli.py:726`: `dom_enabled = dom_enabled and browser.available`); browser search covers fixed paths + PATH (`browser.py`, `find_browser()`).
- **Value:** none for postMessage; do not integrate. The PyPI claim is README-only marketing, contradicted by the installed code.

### 4.9 semsec (RobustaStudio/semsec, MIT) — Semgrep rule pack

- **Source:** https://github.com/RobustaStudio/semsec — 192 stars, created 2026-11-25, MIT, 262 rules (146 taint + secrets). Two YAMLs fetched raw from `main` on 2026-12-08: `react-vue-client-security.yaml` (20 rules) and `javascript-web-taint.yaml` (8 rules). Rule files preserved in `tool-survey/semsec-react-vue.yaml` and `tool-survey/semsec-js-taint.yaml`.
- **Run:** `semgrep --config semsec-react-vue.yaml --config semsec-js-taint.yaml trial/ --json`, 8.6 s, 25 rules, **18 findings**.
- **Findings:** `robusta-vibe-postmessage-wildcard` 2/2 (17, 68). `robusta-vibe-postmessage-no-origin` 11 findings — all inline-function listeners (01, 02, 04, 07, 08, 16, 42×2, 57, 68, 74): 5/5 unguarded as a locator, **6 guard FPs as a verdict** (01, 04, 07, 08, 57, 74); misses 160 entirely (named functions — the pattern requires inline `function($EVENT)`). `robusta-vibe-dom-innerhtml` 5 (4/4 unguarded + 1 guard FP on 160-h1).
- **Note:** the no-origin rule's `pattern-not` (exclude handlers containing `$EVENT.origin`) does **not** suppress the guarded inline listeners on this set — empirically it fires on every inline listener including 01 (exact origin check). Treat it as a locator only.
- **Value:** answers the parallel survey's open question ("whether any semsec JS rule covers postMessage listeners" — yes, two rules, CWE-346). Free, MIT, drops straight into the existing Semgrep step; strictly better than the platform's own Semgrep rules on this set (innerHTML 4/4 vs 2/4, plus a listener locator the platform's rules lack).

### 4.10 js-x-ray 16.2.0 (MIT, `@nodesecure/js-x-ray`)

- **Run:** `npm install @nodesecure/js-x-ray` (2 m via no-auth proxy); `new AstAnalyser().analyseFile()` per trial file, ~6 s total. API note: v16 is ESM-only (`"type": "module"`, no CJS main export); the old `analyseFile` named import no longer exists — use the `AstAnalyser` class.
- **Findings: 0 warnings on all 12 files.** Confirms no postMessage model (it is a supply-chain AST scanner: unsafe imports, eval, obfuscation, etc.).
- **Value:** none for postMessage; the parallel survey's REFERENCE listing stands as documented-only.

### 4.11 Sighthound 0.1.3 (Corgea, Rust, tree-sitter + taint, MIT) — BUILT AND RUN HERE

- **Rules read from source** (`rules/javascript/frontend_taint_security.ron`, via `browser.open` 2026-12-08 06:29 UTC): `js-dom-xss-taint-001` and `js-basic-xss-taint-001` list `event.data` / `e.data` / `message.data` as taint sources and `*.innerHTML` etc. as sinks — but `js-dom-xss-taint-001` has conditions excluding patterns containing `"addEventListener"`, which may suppress listener findings.
- **Releases 1.0 / 0.2 / 0.1 have zero assets (no prebuilt binary).** Rust toolchain install: first attempt in `/tmp` failed "No space left on device (os error 28)" (rustup partial 70 MB; /tmp was 65% full); retried with `RUSTUP_HOME=/home/hatch/.tool-survey-rust/rustup`, `CARGO_HOME=/home/hatch/.tool-survey-rust/cargo`, toolchain 1.88.0 minimal — **installed successfully** (rustc 1.88.0, cargo 1.88.0, verified 2026-12-08 ~06:37 UTC).
- **Build (three attempts):** source tarball downloaded via curl (not git clone) from `https://codeload.github.com/Corgea/Sighthound/tar.gz/refs/heads/main` (378,848 B, HTTP 200). Build 1 in `/tmp` failed with `No space left on device (os error 28)` — `/tmp` is a 512 MB tmpfs and the build target dir alone exceeded it (tree-sitter `objectscript-routine` parser.c is ~1 MB of generated C; `cc` also writes temp `.s` files to `/tmp`). Build 2, after moving the source to `/home/hatch/.tool-survey-rust/sighthound/` (137 GB free), failed on `couldn't create a temp dir: No such file or directory` for `TMPDIR=/home/hatch/.tool-survey-rust/tmp` (the directory did not exist yet; crates `base64` and `either` failed and cargo does not retry failed crates in the same run). Build 3, with the TMPDIR directory created, **succeeded: `Finished release profile in 2m 29s`**, binary 41,701,776 B at `/home/hatch/.tool-survey-rust/sighthound/target/release/sighthound`.
- **Run:** `sighthound --taint-analysis --output-format json trial/`, **3.7 s, exit 0, 17 findings** (`sighthound-trial.json`). CLI usage from the README: `sighthound --taint-analysis --output-format json /path/to/project > findings.json` (also `--output-format sarif`).
- **Findings breakdown:**
  - `Missing Origin Validation` (CWE-346, tags `postmessage`): **2 findings, both on fixture 02** (lines 2 and 4; source `e.data`, sink `*.innerHTML`, var `html`). Unguarded-listener recall as a verdict: **1/5** (16, 68, 42-h2, 160-h2 get other finding types, not CWE-346). The JSON carries no rule_id, so which of the two taint rules produced these cannot be told from the output alone.
  - `DOM-based XSS` (sink `*.innerHTML`): **7 findings** — innerHTML flows covered **4/4** (02, 16, 42-h2, 160-h2) **+ 1 guard FP** (160-h1, line 4) + listener-line duplicates (02 L2, 16 L2, 42 L5 — the same flow reported at both the listener line and the sink line). Genuine taint tracking: it follows `event.data` through a local variable (`html` on 02), which the platform's own Semgrep locator misses.
  - `Cross-Site Scripting` (sink literally `addEventListener`): **7 findings** at listener lines (01, 68, 42-h1, 57, 07, 08, 04) — every inline listener whose handler references `event.data` and has no innerHTML sink, guarded or not. As a verdict this is noise (6 guard FPs + 68); as a listener inventory it complements the DOM-XSS class.
  - `URL Manipulation` (CWE-601): **1 finding** — 74 L2, a guard FP (`new URL(event.origin)` construction flagged as user input flowing to URL).
  - **Wildcard senders: 0/2** — no rule for `postMessage(…, '*')` in the JS pack.
  - **Listener inventory: 13/13** — every listener has at least one finding at its line (XSS, DOM-XSS, CWE-346 or URL-Manipulation class), the highest inventory coverage measured — but verdicts are the noisiest (8 guard FPs total).
- **Value:** a genuine taint-based corroborator — the only measured tool besides CodeQL that tracks `event.data` through variables into sinks. But CWE-346 verdict recall is poor (1/5), wildcard senders are unmodelled, and the XSS-at-listener class is mostly guard FPs. **Honourable mention, not top 5:** integrate only the CWE-346 + DOM-XSS finding classes, ignore the XSS-at-listener class; the build is heavy (Rust toolchain + ~2.5 min release build + ~800 MB toolchain dir) for what it adds over Bearer/semsec.

## 5. Corrections to the parallel survey (measured, not opinion)

1. **Bearer — postMessage rules exist.** `tool-survey-postmessage.md` §13 says "no postMessage-specific rule was documented in the sources fetched" and "Expected detection gain: none documented for postMessage listeners". **Wrong.** Bearer 2.1.3 ships `javascript_lang_post_message_origin` (wildcard sender) and `javascript_lang_message_handler_origin` (listener locator); measured 2/2 wildcard and 11/13 listener inventory (§4.6). Source: `Bearer/bearer-rules`, PR #38 (JS postMessage origin rules). The parallel survey's Bearer entry should be corrected to ADD.
2. **NodeJsScan — zero measured value, not Semgrep-equivalent.** `tool-survey-static.md` §22 says NodeJsScan "uses Semgrep as its engine" / "effectively a Semgrep wrapper". The installed pip build (3.7) returned **0 findings** on the trial set — directory scan scanned 0 files, file scan returned `[]` (§4.7). Whatever engine it wraps, the installed build contributes nothing for plain browser JS. Qualify that entry; do not count NodeJsScan as Semgrep coverage.
3. **eslint-plugin-browser-security — licence verified, third rule measured.** The parallel survey lists it as ADD (rule set to port; licence unverified; 46 rules; documented miss: variable-held `'*'`). Measured: licence is **MIT** (v3.1.9, from installed `package.json`); all three postMessage rules run: wildcard 2/2, origin-check 3/5 (+2 guard FPs, misses 16/160-h2), innerHTML 2/4 (§4.4).
4. **semsec — open question answered.** `tool-survey-static.md` lists as an open question "Whether any semsec JS rule covers postMessage listeners". **Yes:** `robusta-vibe-postmessage-no-origin` and `robusta-vibe-postmessage-wildcard` (CWE-346) in `react-vue-client-security.yaml` (README line 303: "**postMessage** | Missing origin validation, wildcard `\"*\"` target"). Measured in §4.9 — locators, not verdicts.

## 6. Tools new to the combined survey (not in the parallel survey)

Assessed from public pages only; **none installed or run here** (except where §4 says otherwise). README-only claims are labelled as such. 14 of the 17 entries below are new to the combined survey; OpenGrep, es-chromium and Vulnesis are already covered by the parallel survey and are included here only to record that fact.

| Tool | Repo / source | Licence | What it claims (README-only unless noted) | Verdict for this platform |
|---|---|---|---|---|
| xssmap | https://pypi.org/project/xssmap/ | (pip) | DOM-XSS scanner; PyPI advertises "`postMessage` into `innerHTML`" as a DOM source | **Ran: 0 findings; code has zero postMessage modelling** (§4.8). Do not integrate. |
| Sighthound | https://github.com/Corgea/Sighthound | MIT | Rust tree-sitter + taint; `event.data` sources, `innerHTML` sinks; but `js-dom-xss-taint-001` excludes patterns containing `"addEventListener"` | **Built from source and run: 17 findings, CWE-346 recall 1/5, innerHTML 4/4, wildcard 0/2** (§4.11). |
| PostMessage_Fuzz_Tool | https://github.com/kiranreddyrebel/PostMessage_Fuzz_Tool | — | TamperMonkey script + Chrome extension zip; 37 stars, 2019 | Manual/interactive only, no CLI. REFERENCE only. |
| DOMspy | https://github.com/GangGreenTemperTatum (DOMspy) | — | Chrome DevTools extension; message logging only; XSS/prototype-pollution testing "coming soon" | Logging only. REFERENCE only. |
| Tarnish | https://github.com/mandatoryprogrammer/tarnish | — | Chrome-extension audit tool (dangerous functions, entry points, CSP) | Extension packages, not web JS. Out of scope. |
| DoubleX / ExtAnalysis / Fakeium | (extension auditors) | — | Extension auditing | Same out-of-scope note as Tarnish. |
| ttt-ext | https://github.com/ollseg (ttt-ext) | — | Chrome extension for DOM-XSS by simple taint analysis | No CLI. REFERENCE only. |
| web-sec-auditor | https://github.com/RitualDev-Lab (web-sec-auditor) | MIT | Go binary, AST taint + auto-patch, SARIF | postMessage coverage unverified; no binary tried. Unverified. |
| AutoAR | https://github.com/h0tak88r (AutoAR) | MIT | Go client-side scanner; includes postMessage listeners as candidates | Needs Go toolchain (not installed) + live targets; not run. Unverified. |
| DevSkim | Microsoft (DevSkim) | MIT | .NET CLI, regex-based SAST | No postMessage-specific rule found in sources read; .NET runtime not installed here. No value found. |
| Horusec | (Horusec) | — | Orchestrator delegating JS to Semgrep et al. | Redundant with tools already measured. |
| OpenGrep | https://github.com/opengrep/opengrep | LGPL-2.1 | Semgrep fork | Already in the parallel survey (`tool-survey-bundle-scope.md`); engine-equivalent to Semgrep for this purpose; not separately run. |
| es-chromium | EyalSec (via https://github.com/EyalSec/vulnerable-javascript) | Commercial | Taint-tracking browser; sources include postMessage messages, window.name, referrer; sinks include innerHTML/eval/script URLs; reports `postMessage` to `'*'` as a weakness | Already in the parallel survey (`tool-survey-runtime.md` §2.4); commercial and gated (account + per-machine install command valid 10 min; Linux x86_64) — not open-source-downloadable, not runnable here. |
| Fallow | `fallow security` CLI | — | `postmessage-wildcard-origin` rule (published 2026-11-20) | Open-source status not established in sources read. Unverified. |
| Graudit | (Graudit) | — | Regex-only grep SAST | No postMessage rule found. No value found. |
| ScanJS / eslint-config-scanjs | Mozilla history | — | Deprecated/archived | Not run. No value. |
| Vulnesis VNX-NODE-024 | https://docs.vulnes.is/sast/rules/vnx-node-024/ | — | Rule doc: flags handlers never reading `event.origin`/`event.source` + wildcard senders; excludes Workers, same-window `window.postMessage(…, '*')`, cross-file named handlers | Already in the parallel survey (`tool-survey-postmessage.md` #28); docs only; open-source status of the product not established. |

Also covered by the parallel survey (not repeated here): DOM Invader, FancyTracker / postMessage-tracker, Posta, PMHook, FrogPost, Fransyfox, MessPostage, PMForce, Jalangi2, Ichnaea, DEXTERJS, Augur, NodeProf, AFFOGATO, Gelato, JAW, JTaint, Playwright/Puppeteer/CDP harnesses, webcrack, wakaru, jsbeautify, Synchrony, REstringer, DOMDig, htcrawl, findom-xss, dalfox, XSStrike, Xbow, js-x-ray, semsec, mcp-authscan, SecureMCP, OAuthLint, StateHunter, opnsec/postMessage-logger, ACK-J/postMessage-tracker-firefox, grauwolf32/xss_scanner, siwecos HSHS, mazen160/domxss-scanner (repo 404 on 2026-12-08), @microsoft/eslint-plugin-sdl (archived 2026-08-13), Joern, Esprima, Shift, @babel/parser/traverse, Acorn, SonarJS (rule S2819, hotspot, known false positives on non-`message` events), ZAP, Nuclei (no generic postMessage template; only CVE-specific ones, e.g. Retool postMessage XSS CVE-2026-126751), Wapiti, Arachni.

## 7. Blocked / not run — honest record

- **Fransyfox and FrogPost: BLOCKED by a system execution-risk check.** After `git clone --depth 1` of both repos (2026-12-08 ~05:48 UTC), a system security notice flagged the tool result and prohibited running, cloning further, building, testing, importing, loading, or sourcing their content, and prohibited git/package-manager commands inside them. I complied: **no build, no `npm install`, no extension load was attempted**. I read their text only via plain file viewing (allowed): FrogPost `docs/README.md` (v3.0.3, MIT, Chrome MV3 extension, live monitoring, zombie-handler detection, guard extraction, fuzzer, optional AI server on port 1337, truncation 50 keys / 50 items / 8 levels) and `manifest.json` (permissions include `debugger`, `scripting`, `webNavigation`, `<all_urls>`); Fransyfox README via `browser.open` (MIT, created 2026-08-20, 75 commits, 1 star, 4 releases, Firefox 128+ / Chrome MV3, findings engine flagging innerHTML/eval/location.href/origins, wrapper unwrapping incl. jQuery/Sentry/Raven/NewRelic/Rollbar/Bugsnag/Zone.js/Vue/React, e2e test needs Firefox Dev Edition + geckodriver + selenium). **Both clones were then deleted with `rm -rf /tmp/tool-survey/fransyfox /tmp/tool-survey/frogpost`** (deletion only, no code executed). The notice said to ask the user in plain words whether to go ahead and wait if the action is necessary — as a subagent I cannot ask the user; this must go in the final report to the parent agent.
- **DOMDig 2.0.0 (fcavallarin/domdig, GPL-3.0): BLOCKED the same way.** `git clone --depth 1` succeeded (2026-12-08 ~06:39 UTC) and `package.json` showed name `domdig`, version 2.0.0, licence GPL-3.0; a second system execution-risk notice then prohibited running/installing/building/testing its content. **No `npm install`, no scan was attempted.** README read via plain file viewing only: headless Chromium DOM-XSS scanner; key features include a "Postmessage fuzzer" and "postMessage XSS" is listed as a performed check (alongside DOM XSS, stored DOM XSS, template injection); install is `git clone + npm i`, run as `node domdig/domdig.js` against a live URL (it crawls a web app, not static files). **Clone deleted with `rm -rf /tmp/tool-survey/domdig`** (deletion only). DOMDig is the one dynamic tool in the parallel survey's top candidates that claims a postMessage fuzzer — its measured value here is unknown until/unless the user approves proceeding. Also noted: DOMDig is **not on npm** (`npm view domdig` → 404); install path is GitHub-only.
- **Bearer approval timeout:** one `exec` turn running the Bearer scan returned `userConfirmationRequired: true, userConfirmationStatus: timed_out`. The scan had already completed and written `evidence/bearer-trial.json`; it was not re-run. The approval is still outstanding.

## 8. Ranked top 5 integration candidates (measured gain each)

**Honest bottom line first: no tool found anything the platform missed on the trial set** (platform misses: 0 on this set). Measured gain is corroboration and locator diversity, not new detections. Gaps confirmed: no runnable tool judges guard soundness; no runnable tool except CodeQL sees named-function registrations as listeners (and CodeQL does not split them); no runnable tool models MessageChannel/BroadcastChannel receivers; no headless/CLI form exists for the runtime tools.

1. **Bearer 2.1.3** — strongest new cross-check. Wildcard 2/2, innerHTML 4/4 (+1 guard FP), listener inventory 11/13. Integrate as a JSON cross-check; treat the origin rule as inventory, not verdict. Effort: low (static binary, JSON out). Gain: corroboration on all three signal types in one tool.
2. **CodeQL 2.27.6** — already integrated; re-confirmed. Only tool with 5/5 unguarded-listener recall as a verdict (4 guard FPs: regex, partial, allowlist, URL-wrapped exact). Keep as the deep-taint oracle. Gain: corroboration; the guard-FP set is itself a useful regression list (04, 08, 57, 74).
3. **semsec (Semgrep rule pack, MIT)** — wildcard 2/2, innerHTML 4/4 (+1 FP), listener locator 5/5 (6 guard FPs as a verdict). Free, drops into the existing Semgrep step, strictly better than the platform's own Semgrep rules on this set. Effort: trivial (two YAML files). Gain: listener locator the platform's own Semgrep rules lack.
4. **eslint-plugin-browser-security 3.1.9 (MIT)** — only ESLint rule that judges listeners at all (3/5, 2 FP, 2 misses); cheapest listener signal; 0.5 s. Effort: trivial (npm + flat config). Gain: a second, independent listener verdict to triangulate with CodeQL. Pin version, re-measure on the full corpus first.
5. **ast-grep 0.51.3** — fastest second locator (8 ms); beats Semgrep's locator on fixture 02; 0 FP. Effort: trivial (two YAML rules). Gain: locator diversity for the innerHTML-in-listener signal.

Also keep: **Semgrep** (platform's own rules, already integrated). **Honourable mention: Sighthound 0.1.3** — the only measured tool besides CodeQL that tracks `event.data` through variables into sinks (innerHTML flows 4/4, listener inventory 13/13), but CWE-346 verdict recall is 1/5, wildcard 0/2, and 8 guard FPs; integrate only its CWE-346 + DOM-XSS classes if at all, and weigh the heavy Rust build against what it adds over Bearer/semsec. Not recommended: NodeJsScan (0 findings), xssmap (0 findings; no postMessage model in code despite PyPI claim), js-x-ray (0 warnings; no postMessage model), SonarJS S2819 (hotspot, known FPs — per parallel survey, not run here).

## 9. Gaps confirmed (no runnable tool covers these)

- No runnable tool judges **guard soundness** (regex vs partial vs allowlist vs URL-wrapped exact) — CodeQL flags all four as missing-origin; semsec/browser-security flag guarded listeners too.
- No runnable tool except CodeQL sees **named-function registrations** as listeners (160, 42-h2 handled only partially); CodeQL does not split multi-listener files into per-listener verdicts.
- No runnable tool models **MessageChannel / BroadcastChannel** receivers.
- No headless/CLI form exists for the **runtime** tools (FrogPost, Fransyfox, DOMDig, Posta, PMHook, DOM Invader) — and three of them are blocked here pending a user decision (§7).
- **Scoped taint:** no surveyed static tool models realm/frame-tree/worker scope; only runtime tools do per-frame attribution; the platform v13 already does polarity-aware guard linking and a cross-window taint graph (per the parallel survey's scoped-taint section).

## 10. Evidence index and files written

Raw run outputs (repo copies, all under `docs/research/tool-survey/`):

| File | Contents |
|---|---|
| `platform-baseline-summary.txt` | Platform verdicts on the 12 trial files |
| `semgrep-trial.json` | Semgrep, 4 findings |
| `codeql-trial.csv` | CodeQL, 9 findings |
| `eslint-plugins.json` | ESLint trio, 7 findings |
| `eslint-browser-security.json` | browser-security, 2-rule run, 7 findings |
| `eslint-browser-security-3rules.json` | browser-security, 3-rule run, 9 findings |
| `astgrep-trial.json` | ast-grep, 5 findings |
| `bearer-trial.json` | Bearer, 18 findings |
| `nodejsscan-trial.json`, `nodejsscan-files.json` | NodeJsScan, 0 findings |
| `xssmap-trial.json`, `xssmap-trial2.json` | xssmap, 0 findings (both runs) |
| `semsec-trial.json` | semsec via Semgrep, 18 findings |
| `semsec-react-vue.yaml`, `semsec-js-taint.yaml` | The semsec rule files as fetched |
| `jsxray-trial.json` | js-x-ray, 0 warnings |
| `sighthound-trial.json` | Sighthound, 17 findings |

**Files written by this agent (docs only; no platform code touched):**

- `docs/research/tool-survey-measured-runs.md` (this file)
- `docs/research/tool-survey/` — 17 evidence files listed above (plus `semsec-*.yaml` rule files)

**Counts for the final report:** this agent personally assessed **43 tools** (40 in the first pass + semsec, js-x-ray, DOMDig). Of those: **13 measured entries** — 12 tools installed and run here (Semgrep, CodeQL, eslint-plugin-no-wildcard-postmessage, eslint-plugin-no-unsanitized, eslint-plugin-security, eslint-plugin-browser-security, ast-grep, Bearer, NodeJsScan, xssmap, js-x-ray, Sighthound) plus the semsec rule pack measured through the existing Semgrep install; **0 pending**; **3 blocked** (Fransyfox, FrogPost, DOMDig — execution-risk check, clones deleted, user decision needed); **27 assessed from public pages only**. The parallel survey counts ~85 unique tools; 14 of this file's entries are new to the combined survey (§6), so the joint survey touches roughly 95–100 unique tools (the parallel survey's ~85 is itself approximate, so this is a range, not an exact count).
