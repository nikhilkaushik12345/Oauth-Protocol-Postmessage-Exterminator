# Tool survey: bundle / framework / deobfuscation tooling for postMessage / listener detection

- Date: 2026-12-08
- Scope: open-source tooling relevant to finding `postMessage` listeners/senders in
  shipped (bundled, minified, transpiled, obfuscated) JavaScript, and to modelling
  the scope in which a listener is attached and a code/access token flows through it.
- Method: `browser.search` + `browser.open` on public pages only, no sign-in, nothing
  installed. Every repo URL / licence / language below is copied from a search result
  or a fetched page cited in-line by its source; anything not so verified is marked
  **unverified** and must not be treated as fact.
- Platform context (from MEMORY.md, 2026-12-08): OAuth postMessage platform v13,
  npm test 278/278, benchmark 1,477/1,477 fixtures, listener/sender precision/recall
  1.000, origin accuracy 1.000, resolution 0.996 — measured on its own synthetic
  corpus, not yet proven on a real-world corpus or head-to-head against Burp DOM
  Invader, FrogPost or FancyTracker. This survey is the evidence base for which
  external tools the platform should adopt, consult, or ignore.

## Verdicts

- **ADD** — adopt as a library / CLI stage in the platform pipeline (or as its
  parser/scope engine). Licence compatible, headless, and directly fills a gap.
- **REFERENCE** — consult, use as an external comparison / fixture generator /
  manual cross-check, or borrow an idea from. Do not integrate as a dependency
  (licence, scope, maintenance, or fit reason given).
- **SKIP** — do not use for this platform. Reason given.

## Summary table

| # | Tool | Licence | Language | Headless/CLI | Verdict |
|---|---|---|---|---|---|
| 1 | js-beautify | MIT | JavaScript (+ Python port) | Yes | ADD (pre-step only) |
| 2 | deobfuscate.io / js-deobfuscator | **unverified** | **unverified** (JS, per README) | Yes (npm) + web | REFERENCE |
| 3 | Synchrony | GPL-3.0 | TypeScript | Yes | REFERENCE |
| 4 | webcrack | MIT | TypeScript | Yes | **ADD — top candidate** |
| 5 | de4js | MIT | JavaScript | No (web/PWA) | SKIP |
| 6 | REstringer | MIT | JavaScript | Yes | ADD |
| 7 | javascript-obfuscator | BSD-2-Clause | TypeScript | Yes | REFERENCE |
| 8 | obfuscator-io-deobfuscator (ben-sb) | **unverified** | TypeScript | Yes | REFERENCE |
| 9 | wakaru | Apache-2.0 | Rust (SWC) | Yes | **ADD — top candidate** |
| 10 | unminify (Shape Security) | Apache-2.0 | JavaScript | Yes | REFERENCE |
| 11 | jsbeautify (coleleavitt, Rust/Oxc) | MIT | Rust | Yes | **ADD — top candidate** |
| 12 | untwist | MIT OR Apache-2.0 | Rust (Oxc) | **unverified** | REFERENCE |
| 13 | humanify | MIT | **unverified** | Yes | SKIP |
| 14 | mozilla/source-map | BSD-3-Clause | JavaScript | Library (no CLI) | **ADD** |
| 15 | source-map-js (7rulnik) | BSD-3-Clause | JavaScript | Library (no CLI) | **ADD** |
| 16 | source-map-explorer (danvk) | Apache-2.0 | **unverified** | Yes | REFERENCE |
| 17 | @jridgewell/sourcemap-codec | MIT | **unverified** | Library | REFERENCE |
| 18 | webpack-bundle-analyzer | MIT | JavaScript | Yes | REFERENCE |
| 19 | rollup-plugin-visualizer | MIT | TypeScript | Yes (plugin + CLI) | REFERENCE |
| 20 | vite-bundle-visualizer | MIT | **unverified** | Yes | SKIP |
| 21 | Statoscope | **unverified** | **unverified** | **unverified** | SKIP (unverified) |
| 22 | @babel/parser + @babel/traverse | MIT | JavaScript/TypeScript | Library (no CLI) | **ADD — core scope engine** |
| 23 | eslint-scope | BSD-2-Clause | JavaScript | Library (no CLI) | **ADD — core scope engine** |
| 24 | Oxc / oxc_semantic | MIT | Rust | Library + CLI (oxlint/oxfmt) | **ADD — core scope engine** |
| 25 | espree | BSD-2-Clause | JavaScript | Library | REFERENCE |
| 26 | eslint-plugin-react | MIT | JavaScript | ESLint plugin (headless via ESLint CLI) | REFERENCE |
| 27 | jsx-ast-utils | MIT | JavaScript | Library | REFERENCE |
| 28 | @eslint-react/eslint-plugin | MIT | TypeScript | ESLint plugin | REFERENCE |
| 29 | @vue/compiler-sfc | MIT | TypeScript | Library | REFERENCE |
| 30 | @angular/compiler | MIT | TypeScript | Library | REFERENCE |
| 31 | svelte compiler | MIT | JavaScript | Library | REFERENCE |
| 32 | ast-grep | MIT | Rust | Yes | ADD (pattern finder only) |
| 33 | Semgrep CE | LGPL-2.1 (engine); rules under separate Semgrep Rules License v1.0 | **unverified** | Yes | REFERENCE |
| 34 | Fransyfox (postMessage-tracker lineage) | **unverified** | **unverified** | No — browser extension (runtime) | REFERENCE |
| 35 | nextgen-dast clientjs postMessage probe | **unverified** | Python | Script | SKIP (cautionary example) |

Counts: **35 tools surveyed. ADD: 11** (#1, 4, 6, 9, 11, 14, 15, 22, 23, 24, 32 — see
note below: #1 is ADD only as a formatting pre-step, #32 only as a pattern finder).
**REFERENCE: 19. SKIP: 5** (#5, 13, 20, 21, 35).
Top candidates: **webcrack, wakaru, coleleavitt/jsbeautify, @babel/traverse,
eslint-scope, oxc_semantic** — see § "Top candidates" at the end.

---

## 1. JS deobfuscators / beautifiers

### 1. js-beautify

- **Repo:** https://github.com/beautifier/js-beautify
- **Licence:** MIT
- **Language:** JavaScript (plus a Python port; repo topics css/html/javascript/nodejs/python)
- **What it detects:** Nothing security-specific. It reformats/re-indents JavaScript,
  CSS and HTML, unpacks scripts packed by Dean Edward's packer, and partly
  deobfuscates output from javascript-obfuscator.com.
- **How it works:** Tokeniser/reformatter (not a full AST deobfuscator); npm package
  `js-beautify`, global CLI `js-beautify`, Python library, web UI at beautifier.io.
- **Headless/CLI:** Yes — `js-beautify` CLI and Node/Python library.
- **Verdict: ADD (pre-step only).** Cheap, MIT, ubiquitous. Use only to normalise
  whitespace/line breaks before real AST work so line-based heuristics and diffs
  are stable. It does not decode string arrays, undo control-flow flattening,
  resolve scope, or find listeners. Do not mistake beautified output for
  deobfuscated output.

### 2. deobfuscate.io / js-deobfuscator

- **Repo:** https://github.com/ptvv/javascript-deobfuscator (README recovered from
  `raw.githubusercontent.com/ptvv/javascript-deobfuscator/main/README.md`;
  online version at https://deobfuscate.io)
- **Licence:** **unverified** — no licence statement appeared in the search results
  consulted; do not assume MIT or any other licence before adopting.
- **Language:** **unverified** as a repo fact; the README describes a general-purpose
  JS deobfuscator (`npm install js-deobfuscator`, CLI `js-deobfuscator`).
- **What it detects:** General obfuscation patterns: literal/string arrays, proxy
  functions (simple, array and arithmetic), arithmetic/string-concatenation
  simplification, hex identifier renaming (`_0xca830a`).
- **How it works:** AST-based (per secondary sources; the README lists the
  transformations above). Configurable options: unpack/remove arrays, unpack/remove
  proxy functions, simplify expressions, remove dead branches, beautify, rename
  hex identifiers.
- **Headless/CLI:** Yes — npm package `js-deobfuscator` + CLI; also a paste-in web UI.
- **Verdict: REFERENCE.** Useful as a second opinion on string-array / proxy-function
  code, and as the origin of the "deobfuscator.io" name in the task brief — note the
  name collision: this is *not* Synchrony (see §3) and *not* javascript-obfuscator
  itself. Blocked from ADD until licence is verified from the repo LICENSE file.

### 3. Synchrony

- **Repo:** https://github.com/relative/synchrony (fork seen at
  https://github.com/pabx06/synchrony; npm package `deobfuscator`, CLI `synchrony`,
  web UI https://deobfuscate.relative.im)
- **Licence:** GPL-3.0 (GPL-3.0-only per package.json / LICENSE.md in secondary review)
- **Language:** TypeScript
- **What it detects:** javascript-obfuscator / obfuscator.io output specifically:
  string array (+ base64/RC4 decoders re-implemented in TS, automatic, no config),
  control-flow flattening, identifier renaming, dead-code injection.
- **How it works:** Parses with acorn (+ acorn-loose), walks with acorn-walk, applies
  a fixed pipeline of 12+ AST transformers, regenerates with
  `@javascript-obfuscator/escodegen`. Notably built on **eslint-scope** for scope
  analysis (per DeepWiki summary of the repo). No test suite in the reviewed
  revision; latest release 2.4.6 (2026-07-07 per secondary review). README warns
  old javascript-obfuscator versions likely will not deobfuscate correctly.
- **Headless/CLI:** Yes — `synchrony deobfuscate ./obfuscated.js`, library API
  (`Deobfuscator` class), web UI.
- **Verdict: REFERENCE, not ADD as a dependency.** The GPL-3.0 copyleft bars
  embedding it in a differently-licensed platform distribution; use it as an
  external, separately-invoked comparison tool (run it, compare its output with
  webcrack's), never as a vendored library. Its eslint-scope use is the
  interesting precedent: a deobfuscator that *does* model scope (see scope section).

### 4. webcrack

- **Repo:** https://github.com/j4k0xb/webcrack (online playground
  https://webcrack.netlify.app)
- **Licence:** MIT
- **Language:** TypeScript
- **What it detects:** obfuscator.io output, minified code, webpack/browserify
  bundles. Explicitly: "Deobfuscate obfuscator.io, unminify and unpack bundled
  javascript … to resemble the original source code as much as possible."
- **How it works:** AST-based (Babel parser/generator, `isolated-vm` for safe
  evaluation of string decoders). Auto-detects patterns without config. README
  claims "Safety — Considers variable references and scope" — i.e. its transforms
  are scope-aware, unlike pure text rewriters. Unpacks webpack/browserify into
  per-module files (`webcrack bundle.js -o output-dir`). Requires Node 22 or 24
  (isolated-vm ABI caveat; odd-numbered Node releases not recommended).
- **Headless/CLI:** Yes — `npm install -g webcrack`, CLI + library API (`webcrack()`).
- **Verdict: ADD — top candidate.** MIT, actively maintained (v2.16.0, 2026-04-25
  per secondary review), the only surveyed tool that in one step (a) deobfuscates
  obfuscator.io, (b) unpacks the two commonest bundlers, and (c) claims
  scope-aware rewriting. First tool to try on any bundled front-end script.
  Limitation: webpack/browserify only — no Turbopack/esbuild/Bun/Metro unpacking
  (contrast wakaru §9, jsbeautify §11); does not recover original identifier names.

### 5. de4js

- **Repo:** https://github.com/lelinhtinh/de4js (web app
  https://lelinhtinh.github.io/de4js/)
- **Licence:** MIT
- **Language:** JavaScript
- **What it detects:** Classic packers/encoders (incl. AAencode/JJencode decoders),
  bundled js-beautify for formatting; "Unreadable" option depends on JS Nice
  via a userscript and does not work offline.
- **How it works:** Browser-based Jekyll site / PWA; decoders run in a web worker.
- **Headless/CLI:** No — browser UI only; no CLI in the repo.
- **Verdict: SKIP.** Archived, last commit 2021-11-12, last release v1.12.0
  (2021-03-28). Its own README notes automatic tools usually do not match the
  latest obfuscator.io. Superseded by webcrack/Synchrony for obfuscator.io and
  by wakaru for bundles. Keep only as a historical reference if a legacy packer
  (AA/JJencode) ever appears.

### 6. REstringer

- **Repo:** https://github.com/HumanSecurity/restringer (active fork / npm home
  https://github.com/ctrl-escp/restringer; formerly PerimeterX/restringer)
- **Licence:** MIT
- **Language:** JavaScript
- **What it detects:** Obfuscation structures, with emphasis on **reconstructing
  strings**: detects the obfuscation type first (via its Obfuscation Detector),
  then resolves generic and specific structures back to their original strings.
  Built on flAST (syntax-structure analysis/modification).
- **How it works:** AST analysis; pre-processors remove traps/simplify code before
  generic deobfuscation; v2.3.0 (npm, 2026-08-30, from the ctrl-escp fork)
  requires Node 22+, makes isolated-vm optional, adds Node/Deno/Bun subprocess
  sandboxes.
- **Headless/CLI:** Yes — npm package `restringer`, CLI `restringer` (`bin/deobfuscate.js`).
- **Verdict: ADD.** MIT, maintained, and the only surveyed tool whose *primary*
  job is string reconstruction — exactly what is needed when a listener's
  `'message'` event name, an origin string, or a token key is hidden behind a
  string array / proxy function. Pair with webcrack (which also decodes strings)
  as a cross-check: run both, diff. Caveat: the upstream HumanSecurity repo's
  last commit was 2025-12-07 and newer npm releases come from the author's fork;
  pin the fork / version and record which one was used.

### 7. javascript-obfuscator (the obfuscator itself)

- **Repo:** https://github.com/javascript-obfuscator/javascript-obfuscator
  (web UI https://obfuscator.io)
- **Licence:** BSD-2-Clause
- **Language:** TypeScript
- **What it detects:** Nothing — it *creates* the obfuscation: string arrays
  (+ rotation/encoding incl. RC4/base64), control-flow flattening, dead-code
  injection, identifier mangling, debug protection, self-defending code,
  domain lock.
- **How it works:** AST transforms over the input; CLI + library; JSX not supported.
- **Headless/CLI:** Yes.
- **Verdict: REFERENCE.** Do not ship it as a detector. Keep it as (a) the
  ground-truth definition of the transforms the deobfuscators must reverse,
  and (b) a fixture generator: obfuscate the platform's own listener/sender
  fixtures at known settings and verify the pipeline still finds them. That is
  a legitimate, high-value use that needs no licence negotiation (BSD-2-Clause).

### 8. obfuscator-io-deobfuscator (ben-sb)

- **Repo:** https://github.com/ben-sb/obfuscator-io-deobfuscator (web UI
  obf-io.deobfuscate.io per DeepWiki summary)
- **Licence:** **unverified** — no licence statement appeared in the search results
  consulted.
- **Language:** TypeScript (per DeepWiki summary; uses `@babel/parser`, Webpack)
- **What it detects:** Obfuscator.io output, as a specialised static tool.
- **How it works:** Pure static analysis — "reconstructs obfuscated JavaScript
  without executing any untrusted code"; AST transforms via @babel/parser;
  CLI (`obfuscator-io-deobfuscator`), programmatic API, web interface.
- **Headless/CLI:** Yes.
- **Verdict: REFERENCE.** A third obfuscator.io specialist alongside webcrack and
  Synchrony; worth a trial run on fixtures where the other two disagree. Blocked
  from ADD until licence (and maintenance status) is verified from the repo.

### 9. wakaru

- **Repo:** https://github.com/pionxzh/wakaru (site https://wakarujs.com)
- **Licence:** Apache-2.0
- **Language:** Rust (built on SWC)
- **What it detects:** Production bundles and transpiled code — *not* primarily
  obfuscator.io. Splits **webpack, esbuild/Bun, Browserify, and Metro** bundles
  into readable modules; recovers modern syntax from Babel/TypeScript/SWC output
  (async/await, `??`/`?.`, classes, JSX, spread, CommonJS → ESM).
- **How it works:** AST rewriting (SWC), removing recognised runtime helpers and
  splitting supported bundles into modules. CLI: `npx wakaru input.js -o output.js`,
  `npx wakaru bundle.js --unpack -o out/`, `npx wakaru dist/ --unpack -o out/`.
  Standalone binaries from GitHub Releases; npm package `@wakaru/cli`.
- **Headless/CLI:** Yes.
- **Verdict: ADD — top candidate.** Apache-2.0, actively maintained (v1.17.0,
  Nov 2026 per secondary review), and the *only* surveyed tool covering
  esbuild/Bun/Metro unpacking — the bundlers webcrack does not handle. Its own
  docs position it as complementary to a deobfuscator ("for supported obfuscation
  patterns a deobfuscator such as webcrack can prepare the input before Wakaru
  processes it"). Recommended pipeline order: webcrack (deobfuscate + webpack/
  browserify unpack) → wakaru (remaining bundlers + modern-syntax recovery).
  Limitation: not an obfuscator.io deobfuscator and not a listener/taint tool.

### 10. unminify (Shape Security)

- **Repo:** https://github.com/shapesecurity/unminify
- **Licence:** Apache-2.0
- **Language:** JavaScript
- **What it detects:** Transformations applied by minifiers and naïve obfuscators
  (not full obfuscator.io): reverses minifier idioms.
- **How it works:** Shift-format AST (Shape Security's Shift parser/AST family);
  `--safety` flag enables/disables transformations by required safety guarantee.
- **Headless/CLI:** Yes — `npx unminify`, CLI `unminify /path/to/file.js`, library API.
- **Verdict: REFERENCE.** Sound idea (safety-graded transforms), but narrow
  (minifiers/naïve obfuscators only) and older (v2.0.0). Useful as a reference
  for how to grade a transform's safety — the platform's own transforms should
  carry the same safety notion — not as a pipeline stage while webcrack/wakaru
  cover the same ground better.

### 11. jsbeautify (coleleavitt/jsbeautify — Rust/Oxc)

- **Repo:** https://github.com/coleleavitt/jsbeautify (crate `jsbeautify` on
  crates.io / docs.rs; a fork/continuation is also listed under 0xdevalias as
  `jsbeautify` — "Fast JavaScript beautifier, deobfuscator and bundle unpacker
  in Rust, built on Oxc")
- **Licence:** MIT
- **Language:** Rust (Oxc)
- **What it detects:** javascript-obfuscator output; webpack 4/5, Turbopack
  (Next.js 13–16), esbuild (all 63 runtime helpers), Bun, Angular bundles;
  Akamai Bot Manager. Rebuilds source trees from source maps
  (`--sourcemap in.js.map`, `split-sources`), extracts modules
  (`extract-modules`), aligns bundle versions (`align`), analyses JS VMs
  (`analyze-vm`, static only, never runs the code).
- **How it works:** Oxc parser + semantic analysis + control-flow graph; a pipeline
  of small, individually reviewable passes; every rewrite checked for symbol
  identity, shadowing, evaluation order, `eval` and `this`. Project mode
  (`--project dist/`) deobfuscates every chunk of a code-split build together
  and gives each cross-file binding one name (claimed: 107,390 imports linked
  with 0 broken on a 3,594-chunk build — **unverified** vendor claim, do not
  repeat as fact). Inspection commands expose Oxc internals as JSON:
  `jsbeautify scope in.js` (Oxc symbol table; also `ast`, `cfg`).
- **Headless/CLI:** Yes — `cargo install jsbeautify`, CLI + library API.
- **Verdict: ADD — top candidate, with a caution.** This is the broadest
  unpacker surveyed (Turbopack/Next.js and Angular are otherwise uncovered)
  and the only deobfuscator that *exposes its scope/symbol table as JSON* —
  directly usable for per-scope listener attribution (see scope section).
  Caution: it is the newest / least-established of the top candidates (2026,
  single-maintainer-scale project; the 0xdevalias listing and the coleleavitt
  repo need disambiguating before adoption — record which repo/commit is pinned).
  Trial it on the platform's fixtures before depending on it; keep webcrack +
  wakaru as the fallback pair.

### 12. untwist

- **Repo:** **unverified** — only a docs.rs page for crate `untwist-unpack`
  (http://docs.rs/crate/untwist-unpack/latest/source/README.md) was consulted;
  no GitHub repo URL was verified in this survey.
- **Licence:** MIT OR Apache-2.0 (per that docs.rs README)
- **Language:** Rust (Oxc)
- **What it detects:** Described as "a JavaScript deobfuscator, unminifier and
  unbundler written in Rust on the oxc toolchain" and "a reimplementation of
  webcrack" aiming at speed; unminify passes (`!0` → `true`, comma sequences →
  statements, ternaries → if/else, Yoda conditions flipped, `void 0` →
  `undefined`); browser demo at untwist.dev.
- **How it works:** **unverified** beyond the README summary above.
- **Headless/CLI:** **unverified.**
- **Verdict: REFERENCE.** Interesting only because it is a second Oxc-based
  webcrack reimplementation; do not adopt until repo URL, CLI, and maintenance
  status are verified. If verified, it would be a speed alternative to webcrack,
  not a new capability.

### 13. humanify

- **Repo:** https://github.com/jehna/humanify (per secondary listing)
- **Licence:** MIT (per secondary listing)
- **Language:** **unverified**
- **What it detects:** Un-minifies / deobfuscates / transpiles / unpacks JS —
  **using large language models** (ChatGPT, llama2) plus other tools.
- **How it works:** LLM-driven renaming/reconstruction; non-deterministic by design.
- **Headless/CLI:** Yes (per secondary listing).
- **Verdict: SKIP.** An LLM pass cannot be a decider in a platform whose stated
  aspiration is zero false positives and a 100% find rate for the Google OAuth
  control, and whose v13 verification is 278/278 deterministic tests. LLM
  renaming would also destroy the exact identifier/origin evidence the platform
  must report. At most a manual, clearly-labelled brainstorming aid — out of
  scope for this survey's pipeline.

---

## 2. Source-map tooling

### 14. mozilla/source-map

- **Repo:** https://github.com/mozilla/source-map
- **Licence:** BSD-3-Clause
- **Language:** JavaScript
- **What it detects:** Nothing by itself — it *consumes and generates* source
  maps (v3 format). `SourceMapConsumer`: `originalPositionFor()`,
  `generatedPositionFor()`, `allGeneratedPositionsFor()`, `eachMapping()`,
  `sourceContentFor()`, `hasContentsOfAllSources()`; `SourceMapGenerator` /
  `SourceNode` for generation. v0.7+ uses a WASM mappings decoder
  (`lib/mappings.wasm`, needs `SourceMapConsumer.initialize()` on the web).
- **How it works:** Library; `npm install source-map`; Node + browser builds.
- **Headless/CLI:** No CLI — library only. Headless in the sense of "no browser
  needed": yes, it runs in Node.
- **Verdict: ADD.** The canonical source-map library. Use it to map every
  generated (bundled) listener/sender position back to its original file/line/
  column and to recover `sourcesContent` where shipped — the single most
  valuable step for attributing a listener to a real module. Note the async
  API in 0.7+ (WASM) — the platform must `await` the consumer and `destroy()`
  it; the older sync API is in the fork below.

### 15. source-map-js (7rulnik/source-map-js)

- **Repo:** https://github.com/7rulnik/source-map-js (continuation maintained as
  `@stackline/source-map-js`, BSD-3-Clause)
- **Licence:** BSD-3-Clause
- **Language:** JavaScript
- **What it detects:** Same as §14 — source-map consume/generate.
- **How it works:** Fork of mozilla/source-map@0.6 with performance optimisations;
  **synchronous** API (no WASM/async migration). This is the implementation
  PostCSS / Tailwind / Vite depend on, which is why it matters: the maps the
  platform meets in the wild were most often produced/consumed through this fork.
- **Headless/CLI:** No CLI — library only.
- **Verdict: ADD.** Prefer this fork over mozilla/source-map where a synchronous
  API is wanted (batch scanning, no WASM initialisation per file). Keep both
  behind one thin adapter in the platform so a map can be consumed either way;
  do not let the choice leak into findings (a mapping is a mapping).

### 16. source-map-explorer (danvk)

- **Repo:** https://github.com/danvk/source-map-explorer
- **Licence:** Apache-2.0
- **Language:** **unverified** (JS/TypeScript not confirmed from the sources
  consulted)
- **What it detects:** Bundle *size* attribution only: "determines which file
  each byte in your minified code came from", as a treemap. It does **not**
  detect listeners, origins, or data flow.
- **How it works:** Reads a `.js` + `.map` (inline or external), maps generated
  bytes to original sources. CLI: `source-map-explorer bundle.min.js`,
  `--json` / `--tsv` / `--html` output, `--only-mapped`, `--replace/--with`
  path rewriting, `--coverage` (Chrome coverage JSON). Works with any bundler
  as long as source maps are generated.
- **Headless/CLI:** Yes — CLI with machine-readable `--json`/`--tsv` output,
  suitable for CI.
- **Verdict: REFERENCE.** Its `--json` output (per-file byte sizes) is a useful
  triage signal — which original files dominate a bundle, and whether a `.map`
  was shipped at all (an exposed `.map` is itself a finding: it recovers
  near-original source, names, comments and module boundaries). But it answers
  "how big is each file", never "where is the listener". Use for triage and
  for verifying a map's coverage; do not use as a detector. Note for the
  platform: a shipped `.map` means the deobfuscation problem largely disappears
  for that bundle — check for `*.js.map` *before* running the heavy
  deobfuscators.

### 17. @jridgewell/sourcemap-codec

- **Repo:** https://github.com/jridgewell/sourcemaps (tree `sourcemaps`,
  package `sourcemap-codec`; cited in a Dataiku third-party notice as MIT)
- **Licence:** MIT (per that notice; **verify from the repo LICENSE before adopting**)
- **Language:** **unverified**
- **What it detects:** Nothing — low-level encode/decode of sourcemap `mappings`
  (VLQ) strings.
- **How it works:** Library used by Rollup/Vite-era tooling for fast mapping
  manipulation.
- **Headless/CLI:** Library only.
- **Verdict: REFERENCE.** Only relevant if the platform ever needs to *rewrite*
  mappings (e.g. composing a bundle map with a chunk map) at VLQ level rather
  than through the §14/§15 consumer/generator APIs. Not needed for v13–v15.

---

## 3. Webpack / Rollup / Vite bundle analysers

### 18. webpack-bundle-analyzer

- **Repo:** https://github.com/webpack/webpack-bundle-analyzer (now under the
  webpack org; earlier webpack-contrib/th0r)
- **Licence:** MIT
- **Language:** JavaScript
- **What it detects:** Bundle *composition by size*: which modules take the most
  space, as an interactive zoomable treemap (stat / parsed / gzip sizes per module).
- **How it works:** Webpack plugin (`BundleAnalyzerPlugin`) or CLI against a
  `stats.json` produced by `webpack --profile --json`; modes include `server`,
  `static`, `json`, `disabled`. Requires Node 20.9+ (v4.10.2 per secondary review).
- **Headless/CLI:** Yes — CLI + plugin; `analyzerMode: "json"` gives machine output.
- **Verdict: REFERENCE.** The standard webpack size tool, but it needs a
  *build-time* `stats.json` — which the platform, scanning arbitrary live sites,
  does not have. It cannot analyse a bundle fetched from a URL without
  rebuilding the site. Use only as a reference for treemap/report design and
  for local fixture builds (the platform's own test bundles). Never as a
  live-site detector.

### 19. rollup-plugin-visualizer

- **Repo:** https://github.com/btd/rollup-plugin-visualizer
- **Licence:** MIT
- **Language:** TypeScript
- **What it detects:** Rollup-bundle composition by size, as treemap / sunburst /
  treemap-3d / network / flamegraph / list / markdown, plus a `raw-data` JSON
  report that can be merged across builds with its CLI
  (`rollup-plugin-visualizer stat1.json stat2.json …`).
- **How it works:** Rollup plugin (also Rolldown, Vite, SvelteKit configs);
  reads the bundler's module graph at build time; optional source-map
  integration for accurate sizes; gzip/Brotli sizes. Requires Node ≥ 22.
- **Headless/CLI:** Yes — plugin + CLI for merging raw-data JSON.
- **Verdict: REFERENCE.** Same build-time limitation as §18 (no `stats.json`
  from a live site), but its `raw-data` JSON is the cleanest machine-readable
  module-graph format surveyed, and its network/flamegraph views are a good
  model for visualising a module graph. If the platform ever builds its own
  fixtures from source, this is the analyser to run on them. For live bundles,
  webcrack/wakaru/jsbeautify (§4/§9/§11) are the unpackers, not this.

### 20. vite-bundle-visualizer

- **Repo:** https://github.com/KusStar/vite-bundle-visualizer
- **Licence:** MIT
- **Language:** **unverified**
- **What it detects:** Vite bundle composition by size — same as §18, for Vite.
- **How it works:** A thin CLI wrapper of rollup-plugin-visualizer
  ("In most scenarios you shouldn't need this library, the recommended solution
  is to add `rollup-plugin-visualizer` directly to your vite configuration" —
  its own README). `npx vite-bundle-visualizer [-c config]`, opens `stats.html`.
- **Headless/CLI:** Yes — CLI.
- **Verdict: SKIP.** Adds nothing over §19, and its own README says so. If a
  Vite bundle needs analysing, use rollup-plugin-visualizer directly.

### 21. Statoscope

- **Repo / licence / language:** **all unverified** — named only in a secondary
  article ("Three tools dominate this space: source-map-explorer,
  rollup-plugin-visualizer, and Statoscope") with no repo URL or licence
  retrieved in this survey.
- **Verdict: SKIP (unverified).** Do not adopt on a name alone. If a later
  survey verifies it (webpack-focused, `@statoscope/webpack-plugin`), re-open
  as REFERENCE; it would still carry the same build-time limitation as §18/§19.

---

## 4. Framework analysers (React / Vue / Angular / Svelte AST)

These tools parse *framework source*, not shipped bundles. Their value to the
platform is indirect but real: a listener written in JSX / a Vue SFC / an
Angular template / a Svelte component is compiled away before it reaches the
browser, so the shipped bundle's listener shape (e.g. `addEventListener` inside
a React effect, a Vue `onMounted` hook, an Angular `Renderer2.listen`) can only
be recognised if the platform knows what each framework compiles to. None of
them detects postMessage listeners on its own.

### 22. @babel/parser + @babel/traverse (+ @babel/types)

- **Repo:** https://github.com/babel/babel (packages `babel-parser`,
  `babel-traverse`, `babel-types`; `@babel/traverse@8.1.5`, MIT, per jsDocs.io)
- **Licence:** MIT
- **Language:** JavaScript (TypeScript source for Babel 8)
- **What it detects:** Nothing domain-specific — it is the parser + traversal +
  scope engine everything else in this survey is built on. `@babel/traverse`
  maintains tree state, replaces/removes/adds nodes, and exposes
  `path.scope` / `Scope` / `Binding` (`getBinding`, `bindings`, `references`,
  `crawl`, `hasGlobal`, `generateDeclaredUidIdentifier`).
- **How it works:** `@babel/parser` → AST (incl. JSX/TSX via plugins) →
  `@babel/traverse` walks it with a visitor; every `NodePath` carries its
  lexical scope, so a reference can be resolved to its binding declaration
  and vice versa. This is the mechanism by which "which `addEventListener`
  is this, and which handler function does it close over" becomes answerable
  *within one file*.
- **Headless/CLI:** Library only (no CLI); fully headless in Node.
- **Verdict: ADD — core scope engine.** The platform's static pass should be
  built on this (or on oxc_semantic §24 — pick one, do not run both as
  deciders). It is also what webcrack (§4) and the ben-sb deobfuscator (§8)
  are built on, so adopting it aligns the platform with its unpackers.
  Limitation (see scope section): scope is *per-file lexical scope* — it
  knows nothing about windows, frames, workers, or cross-file bindings.

### 23. eslint-scope

- **Repo:** https://github.com/eslint/js (monorepo; package
  `packages/eslint-scope`; formerly https://github.com/eslint/eslint-scope)
- **Licence:** BSD-2-Clause
- **Language:** JavaScript
- **What it detects:** Lexical scope, full stop. "ESLint Scope is the ECMAScript
  scope analyzer used in ESLint. It is a fork of escope." `analyze(ast, options)`
  → `ScopeManager`; `acquire(ast)` → global scope; options include
  `ecmaVersion`, `jsx` (track JSX components as variable references),
  `ignoreEval`, `nodejsScope`.
- **How it works:** Takes an ESTree-compliant AST (e.g. from espree §25),
  builds the scope tree: global / module / function / block / catch / switch /
  for / TDZ etc., with variables, references (read/write), and
  through-references (unresolved → outer scope).
- **Headless/CLI:** Library only.
- **Verdict: ADD — core scope engine (alternative to §22).** The smallest,
  most focused scope modeller surveyed, and the one Synchrony (§3) already
  uses inside a deobfuscator — precedent that scope analysis belongs *inside*
  the deobfuscation pipeline, not after it. Choose eslint-scope if the platform
  stays ESTree-shaped; choose @babel/traverse if it needs Babel's richer
  path/scope mutation API. Do not adopt both. Limitation: same as §22 —
  per-file lexical scope only; no window/frame/worker model, no taint.

### 24. Oxc / oxc_semantic

- **Repo:** https://github.com/oxc-project/oxc (crates `oxc_parser`,
  `oxc_ast`, `oxc_semantic`, `oxc_cfg`; site https://oxc.rs)
- **Licence:** MIT
- **Language:** Rust
- **What it detects:** Parser, linter (oxlint), formatter (oxfmt), transformer,
  minifier, resolver. For this survey the relevant crate is `oxc_semantic`:
  "Scope binding, symbol resolution and some syntax errors are not done in
  the parser, they are delegated to the semantic analyzer." It also provides
  a control-flow graph (`oxc_cfg`, optional feature of `oxc_semantic`).
- **How it works:** Rust; the AST distinguishes `BindingIdentifier` /
  `IdentifierReference` / `IdentifierName` (unlike ESTree's single
  `Identifier`); the semantic analyser builds symbols, scopes and references.
  Powers Rolldown (Vite's bundler) and is the engine under coleleavitt/
  jsbeautify (§11) and untwist (§12).
- **Headless/CLI:** Library (Rust crates) + CLIs (oxlint/oxfmt via npx).
- **Verdict: ADD — core scope engine (Rust alternative).** If the platform
  ever moves its static pass to Rust for speed, or adopts §11 (which already
  embeds Oxc), `oxc_semantic` is the scope engine to use — it is the only
  surveyed scope modeller that also ships a CFG, which is the prerequisite for
  any future intraprocedural data-flow/taint. For a JS/TS platform, §22/§23
  are the lower-friction choice; pick one stack, not two.

### 25. espree

- **Repo:** https://github.com/eslint/js (monorepo; package `packages/espree`)
- **Licence:** BSD-2-Clause (monorepo licence; the eslint-scope package in the
  same repo is BSD-2-Clause — **verify espree's own package licence before
  adopting separately**)
- **Language:** JavaScript
- **What it detects:** Nothing — it is the parser that turns source into the
  ESTree AST that eslint-scope (§23) consumes.
- **How it works:** `espree.parse(code, { range: true, … })` → AST.
- **Headless/CLI:** Library only.
- **Verdict: REFERENCE.** Only relevant as the parser paired with eslint-scope;
  if the platform adopts §23, espree comes with it. If it adopts §22, Babel's
  parser replaces it. No independent adoption.

### 26. eslint-plugin-react

- **Repo:** https://github.com/jsx-eslint/eslint-plugin-react
- **Licence:** MIT
- **Language:** JavaScript
- **What it detects:** React-specific lint: 103 rules (v7.37.5) — JSX usage,
  hooks-adjacent checks, class/propTypes rules, JSX formatting. It knows JSX
  *syntax* (via `jsx-ast-utils` §27) and, with `parserOptions.ecmaFeatures.jsx`,
  which identifiers are JSX components.
- **How it works:** ESLint plugin; rules run over the ESTree+JSX AST with
  eslint-scope underneath. Flat configs `flat.all` / `flat.recommended` /
  `flat['jsx-runtime']`.
- **Headless/CLI:** Headless via the ESLint CLI; not a standalone detector.
- **Verdict: REFERENCE.** Useful as a *pattern catalogue* for what React code
  looks like after parsing (e.g. which call shapes are effects, which props
  are handlers) — borrow its JSX-handling idioms when writing the platform's
  own React-aware rules. It has no postMessage rule, no taint, and no notion
  of a listener's window. Do not expect it to find listeners; do expect it to
  help recognise React-compiled listener shapes in a bundle.

### 27. jsx-ast-utils

- **Repo:** https://github.com/jsx-eslint/jsx-ast-utils
- **Licence:** MIT
- **Language:** JavaScript
- **What it detects:** Nothing standalone — "AST utility module for statically
  analyzing JSX": `hasProp`, `getProp`, `getPropValue`, element-type helpers,
  etc., over JSX AST nodes.
- **How it works:** Library consumed by eslint-plugin-react (§26) and
  eslint-plugin-jsx-a11y.
- **Headless/CLI:** Library only.
- **Verdict: REFERENCE.** A helper library for the platform's own JSX rules
  (e.g. "does this JSX element carry an `onMessage`-ish prop / a ref that a
  listener is attached to?"). Small, stable (v3.3.5, 2023-07-29), MIT. Adopt
  only if the platform writes JSX-aware rules; otherwise leave it as a
  reference.

### 28. @eslint-react/eslint-plugin (ESLint React)

- **Repo:** https://github.com/Rel1cx/eslint-react (packages
  `@eslint-react/ast`, `@eslint-react/jsx`, `@eslint-react/core`,
  `@eslint-react/eslint-plugin`; npm `eslint-plugin-react-jsx`)
- **Licence:** MIT
- **Language:** TypeScript
- **What it detects:** The successor to §26 for ESLint 10: 88 rules (+ 53 `x-`
  aliases), function components + hooks (incl. rules-of-hooks and
  exhaustive-deps in its recommended preset), TypeScript-first. No released
  eslint-plugin-react supports ESLint 10 (per Dec 2026 comparison); this does.
- **How it works:** ESLint plugin; its `@eslint-react/ast` package is a
  purpose-built AST layer for React code.
- **Headless/CLI:** Headless via the ESLint CLI (ESLint 10+, Node ≥ 20.19).
- **Verdict: REFERENCE.** Same role as §26, for newer codebases. Its
  `@eslint-react/ast` package is the more interesting artefact for the
  platform: a React-aware AST layer is exactly what is needed to recognise
  `useEffect(() => { window.addEventListener('message', h); … })` shapes
  after compilation. Evaluate it when the platform adds a React pass; do not
  adopt now for listener detection alone.

### 29. @vue/compiler-sfc (+ @vue/compiler-dom / compiler-core)

- **Repo:** https://github.com/vuejs/core (package `packages/compiler-sfc`)
- **Licence:** MIT
- **Language:** TypeScript
- **What it detects:** Vue Single-File Components: `parse()` → `SFCDescriptor`
  (template / script / script-setup / style blocks); `compileScript()` →
  `SFCScriptBlock` with `bindings`, `deps`, `imports`, `scriptAst`,
  `scriptSetupAst`; template `ast` (RootNode). In other words, it recovers
  the *bindings* of a `<script setup>` component — which names are refs,
  props, imports — before compilation erases them.
- **How it works:** Library; script parsing delegates to @babel/parser.
- **Headless/CLI:** Library only.
- **Verdict: REFERENCE.** The platform scans shipped bundles, not `.vue`
  source, so this is not a pipeline stage. Its value is as the *reference
  implementation* of Vue's binding model: when a bundle contains Vue-compiled
  code, the listener will be inside a `setup()`/render closure whose
  variables were Vue bindings. Knowing `compileScript`'s binding taxonomy
  tells the platform which minified names in that closure are component state
  vs. imports. Revisit if the platform ever accepts source (not bundle) input.

### 30. @angular/compiler

- **Repo:** https://github.com/angular/angular (package `@angular/compiler`;
  jsDocs.io: `@angular/compiler@22.3.0`, MIT, 1 dependency)
- **Licence:** MIT
- **Language:** TypeScript
- **What it detects:** Angular templates and components: template AST
  (`TmplAst*`, `BindingPipe`, …), the R3 AST / Ivy intermediate representation,
  and the linker that rewrites partial declarations. Template bindings are
  expressions over component scope.
- **How it works:** Library; the compiler pipeline is HTML template → HTML AST
  → R3 AST → IR → optimisation → output AST → JS (per the experimental
  Oxc-based Angular compiler's description of the same pipeline).
- **Headless/CLI:** Library only.
- **Verdict: REFERENCE.** Same reasoning as §29: a shipped Angular bundle's
  listener lives in generated Ivy code (`Renderer2.listen`, zone-wrapped
  handlers). The compiler's template-AST taxonomy is the reference for
  recognising those shapes. Also note the experimental
  https://github.com/voidzero-dev/oxc-angular-compiler (MIT, Rust/Oxc,
  "in an experimental stage and is actively seeking maintainers") — watch it,
  do not adopt it.

### 31. svelte compiler (svelte/compiler)

- **Repo:** https://github.com/sveltejs/svelte (package `packages/svelte`,
  compiler under `packages/svelte/src/compiler`)
- **Licence:** MIT
- **Language:** JavaScript (repo also contains TypeScript and Svelte files)
- **What it detects:** Svelte components: `compile(source, options)` →
  `{ js, css, ast }`; `parse()` returns the component AST. The compiler
  pipeline is parse SFC → AST transform → analyse reactivity dependencies →
  emit JS + CSS. Svelte 5 uses runes (`$state`, `$derived`, `$effect`).
- **How it works:** Library; `svelte.compile` with `generate: 'dom' | 'ssr' | false`.
- **Headless/CLI:** Library only.
- **Verdict: REFERENCE.** Same reasoning as §29/§30. A Svelte listener is
  typically inside a `$effect` / `onMount` that the compiler turns into
  plain JS with explicit subscription/disposal; the compiler's reactivity
  analysis is the reference for which variables in that emitted code are
  reactive state. Revisit only if the platform accepts `.svelte` source.

---

## 5. Structural search / taint (the scope-and-flow comparators)

### 32. ast-grep

- **Repo:** https://github.com/ast-grep/ast-grep (CLI `sg`, site
  https://ast-grep.github.io)
- **Licence:** MIT
- **Language:** Rust (tree-sitter parsers; 28 languages built in, incl.
  JavaScript, TypeScript, Vue, Svelte, HTML)
- **What it detects:** Any *syntactic* pattern written as code with metavariables,
  e.g. `addEventListener('message', $HANDLER)` — matched against the AST, not
  text, so comments/strings/name fragments do not false-positive. Rules are
  YAML (`scan --rule`), with `inside`/`has` relational rules, JSON output,
  JS/Python/WASM APIs, a language server, and an MCP server.
- **How it works:** Parses each file with tree-sitter, matches the pattern's
  shape. **Its own FAQ/comparison page states plainly that it has no scope,
  type, control-flow, data-flow or taint analysis** — it cannot find a variable
  of a given type or trace input to a sink, and it does not resolve imports,
  so an aliased call slips through.
- **Headless/CLI:** Yes — `sg run -p '<pattern>' --lang javascript`, `sg scan`.
- **Verdict: ADD (pattern finder only).** The fastest way to *find candidate
  listener/sender sites* across a whole unpacked bundle tree, and to encode
  each platform fixture as a checkable rule. But its own documentation is the
  evidence for the scope section below: syntax matching is not scope modelling.
  Use ast-grep to *locate*, then hand each hit to the §22/§23/§24 scope engine
  for attribution. Never let an ast-grep match alone become a finding.

### 33. Semgrep CE (Community Edition)

- **Repo:** https://github.com/semgrep/semgrep (engine; rules in
  `semgrep-rules`, now under a separate licence — see below)
- **Licence:** LGPL-2.1 for the **engine**; the Semgrep-maintained rules are
  under the **Semgrep Rules License v1.0** (internal business use only; no
  distribution, no competing SaaS — so the platform must not ship those
  rules). Opengrep (https://github.com/opengrep/opengrep) is an LGPL-2.1
  fork of Semgrep v1.100.0.
- **Language:** **unverified** in this survey (OCaml engine + Python CLI is
  the usual description; not confirmed from the sources consulted).
- **What it detects:** Programmable SAST: rules are YAML with patterns written
  in the target language (`pattern`, `patterns`, `mode: taint` with
  `pattern-sources` / `pattern-sinks` / `pattern-sanitizers` /
  `pattern-propagators`); each taint finding carries a source→sink trace.
- **How it works:** Parses into a syntax tree per language; **CE taint is
  intraprocedural — within a single function/method.** Cross-function and
  cross-file dataflow, custom propagators and secrets validators are
  proprietary (Pro engine: `--pro-intrafile`, `--pro`, `interfile: true`).
- **Headless/CLI:** Yes — single-binary CLI, CI-ready.
- **Verdict: REFERENCE.** The closest surveyed analogue to what the platform
  wants for token tracking — and the clearest statement of the limit: even a
  mature SAST engine only does *intraprocedural* taint for free. The platform
  already cross-checks Semgrep (426 findings) and CodeQL (775 findings) with
  platform-miss 0 (MEMORY.md, v13) — keep Semgrep as the external cross-check,
  write the platform's own postMessage rules in Semgrep YAML as a second
  opinion, and do not expect CE to track a token across a `postMessage` hop,
  a module boundary, or a frame boundary. If cross-file taint is ever needed
  from an off-the-shelf engine, Opengrep (same LGPL-2.1 lineage) is the fork
  to evaluate first, with its licence re-checked at that time.

### 34. Fransyfox (postMessage-tracker → FancyTracker → FransyTracker → Fransyfox)

- **Repo:** https://github.com/GangGreenTemperTatum/Fransyfox (Firefox
  add-on listing https://addons.mozilla.org/en-US/firefox/addon/fransyfox/)
- **Licence:** **unverified** — no licence statement appeared in the sources
  consulted.
- **Language:** **unverified**
- **What it detects (at runtime, not statically):** postMessage listeners
  registered across all frames and origins, with source code and stack traces;
  cross-frame messages (origin, source/target frame, payload, timing);
  MessagePort traffic; risky listeners (innerHTML, eval, location.href,
  missing origin checks) ranked by severity. **Unwraps wrappers** (jQuery,
  Sentry, Raven, NewRelic, Rollbar, Bugsnag, Zone.js, Vue, React, and more).
- **How it works:** Browser extension; hooks listener registration live,
  captures traffic, offers match-and-replace splicing, a composer to send
  crafted payloads, and a frame-tree map / timeline.
- **Headless/CLI:** No — interactive browser extension.
- **Verdict: REFERENCE.** The runtime complement to everything static in this
  survey, and the *only* surveyed tool that (a) attributes a listener to a
  frame/origin at registration time, and (b) unwraps framework wrappers.
  The platform is static-first; use Fransyfox (and its lineage:
  Frans Rosén's postMessage-tracker, FancyTracker) as the ground-truth
  cross-check for what the static pass claims about a live site, and as the
  source of wrapper-unwrapping patterns to port into static rules. Do not
  try to automate it headlessly — that is not what it is for.

### 35. nextgen-dast clientjs postMessage probe (cautionary example)

- **Repo:** https://git.web-sec.net/trice/nextgen-dast (probe file
  `enhanced_testing/probes/clientjs_postmessage_no_origin_check.py`)
- **Licence:** **unverified**
- **Language:** Python
- **What it detects:** `window.addEventListener('message', …)` /
  `window.onmessage = …` with no strict-equality origin check in the next
  ~30 lines — a regex over bundle text (`LISTENER_RE`,
  `ORIGIN_CHECK_RE`), capped at 8 bundles.
- **How it works:** Line-window heuristic; one `origin ===` anywhere in the
  30-line window refutes the finding for that handler.
- **Headless/CLI:** Script (headless, yes).
- **Verdict: SKIP.** Included deliberately as the anti-pattern: regex +
  a 30-line window is exactly the approach the platform's AST/scope design
  exists to replace. It cannot see a handler defined elsewhere and passed by
  reference, a check in a called helper, a check that dominates via early
  return, or a listener attached to anything other than `window`. Keep it in
  the survey only so a future reader does not re-invent it.

---

## 6. Dedicated section: which tools model scope + listener attachment per scope, and how a code/access token passing through scopes is tracked

### 6.1 The scope ladder

Scope is not one thing. For postMessage work there are (at least) five nested
scopes, and every surveyed tool stops at a different rung:

| Rung | Scope | What "modelling" it means |
|---|---|---|
| 1 | Lexical (block / function / module, one file) | Which binding a name resolves to; which references a binding has; shadowing; TDZ; closures capturing a handler |
| 2 | Module / bundle (many files, one build) | Which module a function came from; cross-file imports/exports; chunk splitting; one name per binding across chunks |
| 3 | Realm / window (one frame) | Which `window` / `globalThis` / `self` a listener is attached to; `window` vs `top` vs `parent` vs `opener` |
| 4 | Frame tree (parent / child / popup / opener) | Which origin each frame has; which window object a `postMessage` targets; `MessagePort` / `BroadcastChannel` endpoints |
| 5 | Worker / service-worker / worklet | Listeners in a scope with no DOM, no `window`, and a different global; `postMessage` to/from the main thread |

### 6.2 Who models what (verified)

**Rung 1 — lexical scope, modelled well:**

- **eslint-scope (§23)** — the purest rung-1 modeller: a full scope tree
  (global / module / function / block / catch / switch / for) with variables,
  read/write references and through-references, from an ESTree AST. Options
  for `ecmaVersion`, `jsx`, `ignoreEval`, `nodejsScope`. No window, no taint.
- **@babel/traverse (§22)** — same rung, plus mutation: every `NodePath`
  carries its `Scope`/`Binding`; `getBinding`, `crawl`, `hasGlobal`,
  `generateDeclaredUidIdentifier`. The platform can ask "which declaration
  does this handler reference close over?" and get an answer per file.
- **oxc_semantic (§24)** — same rung in Rust, plus a CFG (`oxc_cfg`).
  Distinguishes `BindingIdentifier` / `IdentifierReference` /
  `IdentifierName`, which ESTree conflates. Scope binding and symbol
  resolution are explicitly delegated from the parser to this analyser.
- **Synchrony (§3)** — uses eslint-scope *inside* a deobfuscator, so its
  string-decoding / renaming transforms are scope-aware. Precedent, not a
  reusable library (GPL-3.0).
- **webcrack (§4)** — README claims "Safety — Considers variable references
  and scope". The claim is vendor-stated; the mechanism (Babel-based AST
  transforms) makes it plausible, but this survey did not verify the scope
  implementation line-by-line — treat as **partially verified**.
- **coleleavitt/jsbeautify (§11)** — exposes Oxc's symbol table as JSON
  (`jsbeautify scope in.js`, plus `ast`/`cfg` inspectors) and checks every
  rewrite for symbol identity, shadowing, evaluation order, `eval` and
  `this`. The only deobfuscator surveyed that *exports* its scope model for
  another tool to consume.

**Rung 2 — module/bundle scope, modelled partially:**

- **webcrack (§4)** — unpacks webpack/browserify into per-module files: it
  recovers module boundaries, which is rung 2's precondition. It does not
  (per the sources consulted) build a cross-module binding graph.
- **wakaru (§9)** — splits webpack/esbuild-Bun/Browserify/Metro bundles into
  modules; recovers ESM/CJS import-export structure. Module *boundaries*,
  not cross-module *bindings*.
- **coleleavitt/jsbeautify (§11)** — project mode (`--project dist/`) gives
  "each cross-file binding one name" across a code-split build. This is the
  strongest rung-2 claim surveyed — but it is a **vendor claim, unverified**
  in this survey (the 107,390-imports / 0-broken figure is the vendor's, not
  a reproduced measurement).
- **webpack-bundle-analyzer (§18), rollup-plugin-visualizer (§19),
  source-map-explorer (§16)** — model rung 2 only as *size attribution*:
  which original file contributed how many bytes. They know a module exists
  and how big it is; they do not know what it exports, what it imports, or
  which binding a listener closes over. Useful for triage, useless for
  attribution.
- **source-map (§14) / source-map-js (§15)** — map a generated position to
  an original file/line/column (and `sourcesContent`). That is rung-2
  *location*, not rung-2 *binding*: it tells you *where* a listener sits in
  the original source, not *which* binding it is.

**Rung 3 — realm/window scope: modelled by nobody statically.**

- No surveyed static tool attributes a listener to a *specific window
  object*. They can match the *text* `window.addEventListener('message', …)`
  (ast-grep §32, Semgrep §33, or a Babel visitor), but none distinguishes:
  `window` vs `self` vs `globalThis` vs `top` vs `parent` vs `opener` vs
  `iframe.contentWindow` vs a stored reference (`const w = window.open(…)`;
  `w.addEventListener(…)`), vs `onmessage = …` assignment, vs
  `addEventListener` called with a different `this` (`.call(w, …)`), vs a
  listener registered inside a framework wrapper (Zone.js, Vue, React —
  Fransyfox §34 unwraps these *at runtime*; no static tool surveyed does).
- `getEventListeners(window)['message']` (DevTools) and Fransyfox (§34)
  *do* attribute listeners per window — but only at runtime, in a live
  browser, after the page has run. That is the ground truth the static
  pass must be checked against, not a static capability.

**Rung 4 — frame tree: modelled by nobody statically.**

- No surveyed tool builds a frame tree, resolves an iframe's `src`/origin,
  or tracks which window a `postMessage(data, targetOrigin)` call targets
  beyond reading the literal `targetOrigin` argument. The `'*'` wildcard,
  a variable targetOrigin, and a target window obtained via
  `frames[i]` / `document.querySelector('iframe').contentWindow` /
  `window.open` return value are all invisible to the surveyed static tools
  except as unresolved identifiers.

**Rung 5 — worker scope: modelled by nobody surveyed.**

- No surveyed tool distinguishes a `Worker` / `SharedWorker` /
  `ServiceWorker` global scope from a window scope, or tracks
  `postMessage` between a worker and its owner. A listener in a worker file
  would be found (or missed) by the same per-file pattern as a window
  listener, with no scope label attached. **Unverified whether any of the
  deobfuscators even special-case worker bundles** — record as a gap, not
  as a finding.

**Framework component scope (orthogonal to rungs 1–5):**

- **@vue/compiler-sfc (§29)** models *component* scope: `bindings` / `deps` /
  `imports` of a `<script setup>` block, and the template AST. It answers
  "which names in this component are props/refs/imports" — before compilation.
- **Svelte compiler (§31)** analyses reactivity dependencies during compilation.
- **@angular/compiler (§30)** models template-expression scope over component
  state.
- **eslint-plugin-react (§26) / @eslint-react (§28) + jsx-ast-utils (§27)**
  model JSX scope only insofar as ESLint's scope analysis does (rung 1) plus
  which identifiers are JSX components.
- None of these survives into the shipped bundle as a scope label. After
  compilation, a Vue/React/Angular/Svelte listener is plain JS in a closure;
  the framework scope must be *re-inferred* from the compiled shape, and no
  surveyed tool does that re-inference.

### 6.3 Listener attachment per scope — the matrix

| Tool | Finds `addEventListener('message')`? | Finds `onmessage =`? | Attributes it to a window/frame/worker? | Knows capture / once / passive? | Unwraps framework wrappers? |
|---|---|---|---|---|---|
| @babel/traverse / eslint-scope / oxc_semantic | Yes, as a pattern a visitor can match (they are engines, not rules) | Yes, same way | **No** | Only if a rule reads the options argument | No |
| ast-grep | Yes (`addEventListener('message', $H)`) | Yes (pattern) | **No** — syntax only, per its own FAQ | Only if the pattern includes it | No |
| Semgrep CE | Yes (rule) | Yes (rule) | **No** | Only if the rule includes it | No |
| webcrack / wakaru / jsbeautify / Synchrony / REstringer | Only incidentally, after deobfuscation (they restore the *code*, they do not *find* listeners) | Same | **No** | No | No |
| Fransyfox (runtime) | **Yes, live, per frame** | **Yes, live** | **Yes — per frame/origin, with stack trace** | **Unverified** (not in sources consulted) | **Yes** (jQuery, Sentry, Zone.js, Vue, React, …) |
| nextgen-dast probe | Yes (regex) | Yes (regex) | **No** | No | No |

Bottom line: **listener attachment per scope is, in the surveyed open-source
static tooling, an unsolved modelling problem.** The platform's v13 already
does this statically (listener/sender precision/recall 1.000 on its synthetic
corpus) — that *is* the platform's differentiator. No surveyed tool can be
adopted to do it; the platform must keep doing it itself, and use Fransyfox
(§34) at runtime as the independent check.

### 6.4 How a code / access token passing through scopes is tracked

A token (`code`, `id_token`, `access_token`, or any value read from
`event.data`) can cross, in order: a frame boundary (postMessage) → a handler
closure (rung 1) → a helper / store / state setter (rung 1–2) → a `fetch` /
`XMLHttpRequest` / `postMessage` / storage sink (rung 1–4) → another frame /
worker / backend. Surveyed tracking, rung by rung:

- **Within one function (intraprocedural taint):** **Semgrep CE (§33)** is the
  only surveyed tool that does this out of the box (`mode: taint`,
  source→sink trace). Its own documentation limits CE to a single function;
  cross-function/cross-file is a paid Pro feature. That is the honest
  ceiling for off-the-shelf open-source taint in this survey.
- **Within one file, via scope references:** **@babel/traverse (§22)** and
  **eslint-scope (§23)** can do this *if the platform writes the analysis*:
  resolve `event.data` → its binding → all references → the values derived
  from it, following the scope tree. Neither tool ships a taint analysis;
  both ship the scope graph a taint analysis needs. **oxc_semantic (§24)**
  adds the CFG needed to make that tracking flow-sensitive (which branch
  a value takes) rather than merely name-based.
- **Across modules/files:** nobody surveyed, except the **unverified**
  vendor claim in coleleavitt/jsbeautify (§11) project mode (one name per
  cross-file binding) and Semgrep Pro (paid, not CE). The platform's own
  cross-module stitching is therefore also a differentiator, not an adoption.
- **Across a postMessage hop (frame → frame, window → worker, popup →
  opener):** nobody surveyed — statically or otherwise, as a *tracking*
  (not merely *capture*) capability. Fransyfox (§34) captures the message
  *in flight* (payload, origin, source/target frame, timing) at runtime,
  which is observation, not static taint. Semgrep's taint model has no
  `postMessage` source/sink/propagator concept in CE (its propagators are a
  Pro feature, and a postMessage hop would need a custom propagator even
  there — **unverified** whether one exists in any public ruleset).
- **Through string obfuscation:** **REstringer (§6)** and the string decoders
  in **Synchrony (§3)** / **webcrack (§4)** restore the *literal* token keys
  (`'code'`, `'access_token'`, `'id_token'`) and origin strings that taint
  tracking keys off. Without this step, a token read as
  `event.data[_0xabc(0x12)]` is invisible to a name-based tracker. This is
  why deobfuscation must run *before* taint, not after it.
- **Through framework state:** nobody surveyed. A token stored via
  `setState` / a Vue ref / a Svelte store / an Angular service and read in
  another component is invisible to every surveyed tracker; the framework
  compilers (§29–§31) know the binding taxonomy that would make it visible,
  but only pre-compilation.

### 6.5 Gaps no surveyed tool covers

1. **Static per-scope listener attribution.** No tool labels a listener with
   the window/frame/worker it is attached to, or distinguishes `window` /
   `self` / `top` / `parent` / `opener` / `contentWindow` / worker global.
   The platform must keep its own model for this.
2. **Static frame-tree / target-window resolution.** No tool resolves
   `postMessage`'s target window or a variable `targetOrigin`, or builds
   the frame tree from iframe `src`s. Runtime (Fransyfox) observes it; no
   static tool models it.
3. **Cross-frame / cross-worker taint.** No tool tracks a token across a
   `postMessage` hop, a `MessagePort`, a `BroadcastChannel`, or a worker
   boundary — statically or as a shipped rule. Semgrep CE stops at one
   function; Semgrep Pro stops at files (paid), with no postMessage
   propagator verified in this survey.
4. **Cross-module / cross-chunk taint in the free tier.** Only an unverified
   vendor claim (§11) addresses it. The platform's own stitching is the
   capability here.
5. **Framework-wrapper unwrapping, statically.** Only Fransyfox does it, at
   runtime. No static tool unwraps Zone.js / Vue / React / Sentry-wrapped
   listeners, so a statically-found listener set will systematically miss
   wrapped registrations unless the platform ports those unwrapping patterns
   into its own rules.
6. **Dynamic registration.** `eval`, `new Function`, `setTimeout(string)`,
   lazy-loaded chunks, listeners registered after an async import, and
   listeners registered from a string-decoded handler are invisible to every
   surveyed static tool. The deobfuscators (§4/§6/§11) reduce the string
   problem; none solves the dynamic-registration problem.
7. **Worker / service-worker scope labelling.** No surveyed tool even
   distinguishes worker code from window code. A worker listener is either
   mislabelled as a window listener or missed.
8. **Source-map-aware taint.** The map libraries (§14/§15) give positions and
   `sourcesContent`, but no surveyed tool runs taint *on the original source
   recovered from a map* and reports findings against original positions.
   The platform should: when a `.map` is shipped, deobfuscation is largely
   unnecessary — run the scope/taint pass on the recovered originals and
   report original file/line, falling back to the bundle only when no map
   exists.
9. **Origin-guard polarity as a scope property.** The platform's v13 key fix
   is polarity-aware guard linking (MEMORY.md). No surveyed tool links a
   guard to *its* listener through scope (the nextgen-dast probe, §35, is
   the cautionary 30-line-window version of the same idea). Guard→listener
   linkage through the scope tree, with polarity, remains platform-owned.
10. **A head-to-head ground truth.** No surveyed tool ships a fixture corpus
    for postMessage listener/sender detection, and none has been measured
    against the platform's 1,477-fixture benchmark. The platform's own
    corpus is currently the only yardstick; the "not yet proven on a
    real-world corpus or head-to-head against Burp DOM Invader, FrogPost,
    or FancyTracker" caveat (MEMORY.md, v13) still stands — this survey
    deliberately did not re-verify those three runtime tools, and they
    remain **unverified** for this file.

---

## 7. Top candidates (for the parent orchestrator)

1. **webcrack (§4) — ADD.** MIT, TS, CLI+library. Deobfuscates obfuscator.io,
   unminifies, unpacks webpack/browserify, scope-aware transforms. First
   stage on any bundle.
2. **wakaru (§9) — ADD.** Apache-2.0, Rust/SWC, CLI. Unpacks
   webpack/esbuild-Bun/Browserify/Metro, recovers modern syntax from
   Babel/TS/SWC output. Covers the bundlers webcrack does not.
3. **coleleavitt/jsbeautify (§11) — ADD (trial first).** MIT, Rust/Oxc,
   CLI+library. Broadest unpacker (webpack/Turbopack/Next.js/esbuild/Bun/
   Angular), source-map source-tree rebuild, project-mode cross-chunk
   naming, and — uniquely — a JSON-exportable scope/symbol table
   (`jsbeautify scope`). Pin the exact repo/commit before adopting; keep
   webcrack+wakaru as fallback.
4. **REstringer (§6) — ADD.** MIT, JS, CLI. String reconstruction specialist;
   cross-check against webcrack on string-array code. Pin the ctrl-escp
   fork version.
5. **mozilla/source-map (§14) + source-map-js (§15) — ADD (both, behind one
   adapter).** BSD-3-Clause. Map every finding to original position; check
   for a shipped `.map` before heavy deobfuscation.
6. **@babel/traverse (§22) *or* eslint-scope (§23) *or* oxc_semantic (§24)
   — ADD exactly one.** MIT / BSD-2-Clause / MIT. This is the platform's
   lexical-scope engine; the choice follows the platform's implementation
   language (JS/TS → Babel or eslint-scope; Rust → Oxc). Do not adopt two.
7. **ast-grep (§32) — ADD as a pattern finder only.** MIT, Rust, CLI.
   Fast syntactic location of candidate listener/sender sites across an
   unpacked tree; explicitly no scope/taint (its own FAQ). Location, not
   adjudication.
8. **js-beautify (§1) — ADD as a formatting pre-step only.** MIT. Normalise
   before AST work; never as a deobfuscator.

Reference-only, do not integrate: Synchrony (GPL-3.0 — external comparison
only), javascript-obfuscator (fixture generator), Semgrep CE (external
cross-check; intraprocedural taint ceiling), Fransyfox (runtime ground truth),
webpack-bundle-analyzer / rollup-plugin-visualizer / source-map-explorer
(size/triage only; build-time inputs the platform does not have),
framework compilers (§29–§31: binding-taxonomy references for recognising
compiled shapes).

## 8. Unverified items (do not treat as fact)

- deobfuscate.io / js-deobfuscator (§2): licence, repo language — not found
  in the sources consulted.
- ben-sb/obfuscator-io-deobfuscator (§8): licence, maintenance status.
- untwist (§12): repo URL, CLI existence, maintenance status.
- vite-bundle-visualizer (§20) and source-map-explorer (§16): implementation
  language.
- Statoscope (§21): repo, licence, language, CLI — entirely unverified.
- Semgrep CE (§33): implementation language.
- Fransyfox (§34): licence, language, capture/once/passive handling.
- nextgen-dast probe (§35): licence.
- coleleavitt/jsbeautify (§11): cross-chunk claim (107,390 imports, 0 broken)
  and the relationship between the coleleavitt repo and the 0xdevalias
  listing — vendor claims, not reproduced here.
- webcrack (§4): "considers variable references and scope" — vendor claim;
  mechanism plausible (Babel AST) but not line-verified here.
- Burp DOM Invader, FrogPost, FancyTracker: not surveyed in this file;
  the v13 caveat about head-to-head comparison still stands.
- espree (§25): own package licence (monorepo is BSD-2-Clause; confirm
  per-package before separate adoption).
- @jridgewell/sourcemap-codec (§17): licence (MIT per a third-party notice)
  and language — confirm from the repo before adopting.

## 9. Sources

All facts above come from public web search results and fetched pages on
2026-12-08 (browser.search / browser.open): GitHub repo pages and READMEs
(beautifier/js-beautify, relative/synchrony, j4k0xb/webcrack,
lelinhtinh/de4js, HumanSecurity/restringer, javascript-obfuscator/
javascript-obfuscator, pionxzh/wakaru, shapesecurity/unminify,
mozilla/source-map, danvk/source-map-explorer, webpack/webpack-bundle-analyzer,
btd/rollup-plugin-visualizer, KusStar/vite-bundle-visualizer,
eslint/js, jsx-eslint/eslint-plugin-react, jsx-eslint/jsx-ast-utils,
vuejs/core, angular/angular, sveltejs/svelte, ast-grep/ast-grep,
GangGreenTemperTatum/Fransyfox), npm/jsDocs.io package pages
(@babel/traverse, @vue/compiler-sfc, @angular/compiler, source-map,
source-map-js), and secondary reviews (hysenlabs, awesome-rea, devirt.re,
since.dev, nhimg.org) where a primary page was not directly returned.
Where a secondary source is the only evidence, the entry says so.
Nothing was installed; no repository was cloned.
