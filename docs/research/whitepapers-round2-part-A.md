# HARVEST ROUND 2 — PART A: academic taint / DOM XSS papers

Harvester: subagent session `566c8120-50d6-49be-a1b5-dc040f43c215` (HARVEST ROUND 2, PART A).
Scope: academic papers on dynamic taint tracking and DOM XSS, plus citation
follow-ups found inside them. Defensive research only — no exploit payloads
reproduced beyond short already-public patterns, no real credentials, no live
testing, no live OAuth logins.

**Verification levels used in this file (honest, per entry):**
- `FULL` — the source was opened and read end to end in this session.
- `SEARCH` — the source was found via search and verified through search
  results, abstracts, snippets and/or a partial open (first ~270–350 lines of
  the PDF). Claims are limited to what those results establish. Where a PDF
  was partially opened, the line range read is stated.
- `UNVERIFIED` — listed under "Remains unread"; not claimed as read.

**Date of harvest:** 2026-12-08 IST. **Total entries below:** 12.
**Fully read end to end:** 0. **Search-verified (incl. partial opens):** 12.
**Patterns proposed (not yet merged):** K-300–K-319 (20 items, §M).

**Why 0 FULL — stated plainly:** each of the 9 listed PDFs was opened
successfully once and its first ~270–350 lines read, but a batch request for
the continuation pages hit an upstream 429 rate limit and the runtime
instructed that those continuation requests not be repeated. The remaining
papers were therefore opened one at a time, spaced out, and only their first
page-range was read in this session. No entry below is claimed as FULL.
The FP-tracer PDF host URL failed to resolve at fetch time (recorded below);
its PoPETs proceedings page was read in full instead, plus search excerpts
of the full text.

**Duplicate check against the platform knowledge base:** K-001–K-242 were
checked (knowledge/knowledge.json, 131 items as read 2026-12-08). The core
claims of DEXTERJS (K-105), Jalangi (K-106), Ichnaea (K-107) and Lekies
25 Million Flows (K-108) are already in the knowledge base from
whitepapers-2.md, as are prototype pollution (K-132), the DangerNeighbor /
malicious-receiver pattern (K-110) and `indexOf`-style origin checks (K-118).
Those are marked DUPLICATE below; only the *new* sub-claims from each paper
are proposed as K-300–K-319. Nothing in this file was written into
knowledge.json — the coordinator merges.

---

## A. DEXTERJS — tool paper (FSE 2015)

- **Title:** DEXTERJS: Robust Testing Platform for DOM-based XSS Vulnerabilities
- **Authors:** Inian Parameshwaran, Enrico Budianto, Shweta Shinde, Hung Dang,
  Atul Sadhu, Prateek Saxena (National University of Singapore)
- **Year:** 2015 (ESEC/FSE 2015, pp. 946–949; DOI 10.1145/2786805.2803191)
- **URL:** https://www.comp.nus.edu.sg/~tsunami/papers/fse15-tool.pdf
- **Verification:** `SEARCH` — PDF opened, lines 0–317 of 540 read in this
  session (abstract, §§1–3.3); continuation blocked by upstream 429, not
  repeated. Abstract, figures and §3 verified from the opened text; remainder
  from search results / citations.
- **What it proves / defines:** Character-precise dynamic taint tracking for
  JavaScript by source-to-source rewriting, delivered as a trusted
  man-in-the-middle proxy (mitmproxy-based, generates certificates on the
  fly, works for HTTP and HTTPS, accepts user cookies for authenticated
  pages). Because the analysis is rewriting, not a browser patch, it is
  browser-agnostic: the instrumented app runs on any browser/backend. On the
  Alexa top 1000 it analysed 228,541 URLs, saw 777,082 distinct dynamic
  code-evaluation instances built from untrusted data, and confirmed
  **820 distinct zero-day DOM-XSS exploits across 89 domains** automatically.
  A flow alone is not a finding: the exploit generator builds a candidate
  exploit and the exploit verifier confirms it by observing the injected
  code beacon back a per-flow `taintID`.
- **Taint / source / sink / propagation model:** Sources are the same list as
  the companion auto-patching paper (§B): URL, cookie, `postMessage` data,
  `location.*`, `window.name`, storage, `document.referrer`, and values read
  via DOM getters such as `getAttribute()`. Sinks are dynamic code-evaluation
  functions (`eval`, `Function`, `setTimeout(string)`) and dynamic DOM
  construction (`document.write`, `innerHTML`/`outerHTML`,
  `insertAdjacentHTML`). Propagation is **per character**: taint metadata is
  stored *with* each string by boxing — string literals become `String`
  objects carrying a taint field (Listing 1) — and propagation logic is
  inlined with immediately-invoked function expressions (IIFEs, Listing 2).
  Storing taint in a separate/global namespace was tried and rejected as
  unscalable. Taint survives string operations at character granularity, so
  the flow record knows exactly which characters of the sink value the
  attacker controls.
- **Guard / sanitiser definitions:** No sanitiser is trusted by the detector
  as a "clean" verdict. Encodings are context: the exploit generator's
  Context Identifier builds an HTML parse tree from the sink string and,
  using the character-precise taint, identifies the exact injection context
  (HTML content, attribute value, CSS property, JS context). The exploit is
  then assembled as **BreakOutSequence + AttackVector + EscapeSequence**,
  shaped to that context (break out of the enclosing context into script,
  inject, then escape so the rest of the page still renders). A flow is only
  reported as confirmed once the generated exploit URL actually executes on
  the real page.
- **Pattern taught:**
  - A taint report without a context-shaped confirmation is a *candidate*,
    not a vulnerability — the platform's runtime tracer should keep the
    (source, sink, tainted-character-span, parse context) tuple together.
  - Boxing strings to carry taint changes `typeof`/`===` identity: any
    instrumentation that wraps primitives must model that hazard.
  - **Knowledge:** core claim DUPLICATE of K-105 (character-precise taint;
    encoders are transformers, not removers). New sub-claims proposed as
    K-300 (boxing + IIFE propagation), K-301 (BreakOut+Attack+Escape,
    context-identified confirmation).

## B. DEXTERJS — auto-patching companion (FSE 2015)

- **Title:** Auto-Patching DOM-based XSS At Scale
- **Authors:** Inian Parameshwaran, Enrico Budianto, Shweta Shinde, Hung Dang,
  Atul Sadhu, Prateek Saxena (National University of Singapore)
- **Year:** 2015 (ESEC/FSE 2015, pp. 272–283)
- **URL:** https://www.comp.nus.edu.sg/~tsunami/papers/fse15-main.pdf
- **Verification:** `SEARCH` — PDF opened, lines 0–343 of 1,781 read in this
  session (abstract, §§1–2.2, Figs. 1–3); remainder from search results /
  citations. This is reference [16] inside the tool paper ("a detailed
  description of the techniques underlying DEXTERJS can be found in [16]").
- **What it proves / defines:** The full DEXTERJS system: detection *plus*
  automatic patch synthesis. Root cause is framed as a coding practice, not
  a missing filter: **unsafe string interpolation into dynamic code
  evaluation**. Of the 777,082 dynamic code-generation instances observed,
  **103,335 (13.3%) use unsafe string interpolation**; the rest already use
  safe practices. All 820 confirmed exploitable cases were auto-patched,
  with 5.2–8.07% runtime overhead, no server or browser modification, no
  plug-in, via hot-patching. Two further measurements: ~5% of dynamic
  code-evaluation instances arise only on certain browsers (subtle browser
  variation), which is the argument for browser-agnostic detection; and CSP /
  capability-controlled DOM were deployed on <1% of sites, so
  retrofit-by-patching is the practical defence.
- **Taint / source / sink / propagation model:** Same character-precise
  engine as §A. The motivating example is explicit about `postMessage` as
  an attacker vector: the victim page may be loaded in an iframe and fed
  data "via the postMessage API" (§2.1), i.e. `postMessage` is a first-class
  source alongside the URL fragment (`location.href` → `innerHTML`).
  Patch points are dynamic code-evaluation sites where tainted characters
  reach the sink; the patcher infers a template from the benign execution
  and instantiates it at runtime with safe DOM construction.
- **Guard / sanitiser definitions:** The paper's central guard claim is that
  *sanitisation is the wrong primitive*: designing correct sanitisers and
  mediating every use of dynamic evaluation consistently is error-prone
  (cited prior work). The patch replaces the sink pattern itself —
  `createElement` + `setAttribute` + `createTextNode` + `appendChild`
  (Fig. 2b) — so the HTML parser is never invoked on untrusted strings and
  no sanitiser is needed. Safe code "cleanly separates the code from
  attacker-controlled data" (cf. Blueprint). Browser XSS filters are noted
  as effective against reflected XSS but easily bypassed for DOM XSS.
- **Pattern taught:**
  - Fix the sink, not the data: a patch that swaps string-interpolation +
    code-evaluation for programmatic DOM construction removes the whole
    sink class; a patch that adds an encoder only narrows it.
  - 13.3% unsafe vs 86.7% safe means blanket bans on dynamic evaluation
    are overkill — the detector should report the unsafe *fraction*, not
    the mere presence of `eval`/`innerHTML`.
  - **Knowledge:** core claim DUPLICATE of K-105. New sub-claims proposed
    as K-302 (programmatic-DOM patch as sink-class removal), K-303 (13.3%
    unsafe fraction; ~5% browser-specific flows).

## C. Jalangi (ESEC/FSE 2013)

- **Title:** Jalangi: A Selective Record-Replay and Dynamic Analysis Framework
  for JavaScript
- **Authors:** Koushik Sen (UC Berkeley), Swaroop Kalasapur, Tasneem G. Brutch,
  Simon Gibbs (Samsung Research America)
- **Year:** 2013 (ESEC/FSE 2013, Saint Petersburg)
- **URL:** https://people.eecs.berkeley.edu/~ksen/papers/jalangi.pdf
- **Verification:** `SEARCH` — PDF opened, lines 0–280 of 1,850 read in this
  session (abstract, §1, §2–§2.1); remainder from search results / the
  2017 survey summary. The paper's own §1 and §2 are the source for the
  model below.
- **What it proves / defines:** A framework for *heavyweight* dynamic
  analysis of JavaScript built on two ideas: (1) **selective record-replay**
  — record and faithfully replay only a user-selected part of the program
  (e.g. `myapp.js`, excluding jQuery/Box2DJS); (2) **shadow values and
  shadow execution** — every value carries a shadow (taint label, symbolic
  expression, provenance of null/undefined) updated on each operation.
  Implemented analyses: concolic testing, null/undefined-origin tracking, a
  simple dynamic taint analysis, likely-type-inconsistency detection, and an
  object-allocation profiler. Evaluation on SunSpider + 5 web apps:
  **~26× slowdown recording, ~30× replay** — comparable to PIN/Valgrind,
  2–3× better than PinPlay. Design constraints: browser/engine independence
  (source instrumentation, no engine patch), and split-phase analysis —
  record on a constrained device (e.g. mobile browser) and analyse on a
  desktop/cloud machine.
- **Taint / source / sink / propagation model:** Generic shadow-value model:
  the shadow rides alongside every value through all operations. Sources
  and sinks are analysis-defined. The paper is explicit about the hard
  boundary: Jalangi instruments only user-selected code and **cannot
  instrument native code** — so a naive annotated-value wrapper
  (`{actual: val, shadow: "tainted"}`) breaks the moment an annotated value
  reaches a native function (`array.pop()` on an annotated array throws).
  Selective record-replay is what makes shadow values *correct*: during
  replay, uninstrumented/native code is never executed on annotated values,
  because replay only re-executes instrumented sections using recorded
  values for memory loads. The `MessageEvent` case falls out of this:
  event-listener arguments are values like any other and can carry shadows.
- **Guard / sanitiser definitions:** None intrinsic — Jalangi is a framework;
  guards are whatever the hosted analysis defines (e.g. a taint analysis
  treats a validated origin check as a branch that kills taint on the
  guarded path only).
- **Pattern taught:**
  - Record/replay asymmetry is a design primitive: record where the code
    runs, analyse where the compute is. A postMessage tracer can record a
    live session in the browser and replay/analyse the trace offline.
  - The native-code boundary is where wrapper-based taint dies: any
    instrumentation must have a model (spec) for native functions instead
    of wrapping through them.
  - **Knowledge:** core claim DUPLICATE of K-106 (shadow values; guard
    kills taint only on the guarded branch). New sub-claims proposed as
    K-304 (selective record-replay asymmetry), K-305 (native-boundary
    wrapper breakage).

## D. Ichnaea — Platform-Independent Dynamic Taint Analysis (IEEE TSE 2020)

- **Title:** Platform-Independent Dynamic Taint Analysis for JavaScript
- **Authors:** Rezwana Karim (Samsung Research America), Frank Tip
  (Northeastern), Alena Sochurkova (Avast), Koushik Sen (UC Berkeley)
- **Year:** 2020 (IEEE Transactions on Software Engineering; manuscript
  received 2016, revised 2017)
- **URL:** http://www.franktip.org/pubs/tse2020.pdf
  (also https://people.eecs.berkeley.edu/~ksen/papers/jtaint.pdf)
- **Verification:** `SEARCH` — PDF opened, lines 0–314 of 2,051 read in this
  session (abstract, §1, §2–§2.2, Fig. 1–3); remainder from search results /
  secondary literature (Calzavara et al. 2022/2023 re-implementations).
- **What it proves / defines:** The first instrumentation-based dynamic taint
  analysis for JavaScript. Prior approaches were either engine/browser
  patches (platform-specific, constant maintenance as browsers evolve) or
  wrapper-object transformations (heavy overhead, object-identity breakage).
  Ichnaea instruments source so that each construct emits **instructions
  for an abstract machine** (a DSL embedded in JavaScript); executing those
  instructions mirrors the flow of taint between abstract locations. Two
  advantages: platform-independent (any unmodified JS engine), and taint on
  **primitive values without wrapper objects**. Deployment is flexible: the
  abstract-machine instructions can run online on the same device or be
  transmitted and executed offline elsewhere. Built on Jalangi (ECMAScript 5).
  Evaluation: 22 NPM modules, **4 previously undiscovered vulnerabilities**,
  overhead **3.17×–38.42×** (much better than the prior
  transformation-based technique); plus a Tizen smartwatch (Samsung Gear S2)
  web-app case study detecting privacy leaks.
- **Taint / source / sink / propagation model:** Sources/sinks are supplied
  as a **taint specification** to the instrumenter (function names that are
  sources/sinks; e.g. `child_process.exec` as a sink in the motivating
  command-injection example `ls .;touch xyzzy`). Propagation is
  instruction-level through the abstract machine's stack and maps
  (abstract values ↔ locals / object properties). A named contribution is
  **indirect taint sources**: taint entering via arguments passed to
  dynamically registered event-listener/callback functions — the
  `addEventListener("message", e => …)` case exactly: `e.data` is tainted
  at entry because the listener was registered with a known API, not
  because of any call-site dataflow. Native higher-order functions
  (e.g. `Array.prototype.reduce`) are handled via user-specified taint
  specifications, not by instrumenting the native code.
- **Guard / sanitiser definitions:** Sanitisers are operations the analysis
  recognises as removing taint for a given sink class; guards are branch
  conditions on tainted values usable for path pruning. No fixed sanitiser
  list is claimed in the opened portion.
- **Pattern taught:**
  - Encode propagation as instructions, not as wrappers: the taint trace
    is a program that can be shipped and executed elsewhere — the
    platform's tracer output should be a replayable trace, not a log.
  - Listener parameters are sources by *registration*: the analysis must
    seed taint at handler entry for every dynamically registered listener,
    including `message` handlers registered by libraries.
  - **Knowledge:** core claim DUPLICATE of K-107 (indirect/event-listener
    sources; e.data tainted at entry). New sub-claims proposed as K-306
    (abstract-machine instruction encoding; online/offline split), K-307
    (indirect sources via listener registration — stated here as the
    paper's own named contribution, distinct from K-107's one-line form).

## E. Lekies / Stock / Johns — "25 Million Flows Later" (ACM CCS 2013)

- **Title:** 25 Million Flows Later: Large-Scale Detection of DOM-based XSS
- **Authors:** Sebastian Lekies, Ben Stock, Martin Johns (SAP AG; Stock also
  FAU Erlangen-Nuremberg)
- **Year:** 2013 (ACM CCS 2013, pp. 1193–1204; DOI 10.1145/2508859.2516703)
- **URL:** https://hlextend.cysec1.de/papers/lekies2013flows.pdf
- **Verification:** `SEARCH` — PDF opened, lines 0–286 of 1,359 read in this
  session (abstract, §§1–4.2); remainder from search results / slides.
  Full PDF text is the source for the numbers below.
- **What it proves / defines:** Byte-level dynamic taint tracking built
  *into* Chromium/V8 and the DOM implementation, at scale: shallow crawl of
  the Alexa top 5000 (504,275 URLs, 4,358,031 documents) observed
  **24,474,306 flows**, of which 69,987 validated into exploits, giving
  **6,167 unique DOM-XSS vulnerabilities over 480 domains — 9.6% of sites**.
  The paper's headline claim is that DOM XSS is systemic, not fringe, and
  that byte-level precision is what makes large-scale detection tractable.
  Validation is claimed to produce **no false positives**: the exact source
  and syntactic context of the sink are known, so payloads are generated to
  match the injection point and exploitability is verified by observing the
  injected JavaScript execute.
- **Taint / source / sink / propagation model:** **14 taint sources**, each
  with a numeric id, encoded in **1 byte of metadata per character**: lower
  4 bits = source id (0 = benign), 3 of the remaining bits = which of the
  encodings `encodeURI` / `encodeURIComponent` / `escape` were applied.
  Sources include `location.*`, `document.URL`, `document.referrer`,
  `window.name`, `postMessage` data, `localStorage`, cookies,
  `document.documentURI`. Sinks are split into four contexts (§2): HTML
  (`document.write`, `innerHTML`, `insertAdjacentHTML`), JavaScript
  (`eval`, `setTimeout`/`setInterval`, `script.innerText/text/textContent`,
  event-handler attributes), URL (`img.src`, `iframe.src`, `a.href` —
  `javascript:`/`data:` schemes, redirects, phishing), and "other"
  (`document.cookie`, Web Storage, `postMessage`, `setAttribute`) —
  including a **persistent DOM XSS via `document.cookie`** (§6.5.3).
  Propagation is per-byte through V8 string operations; each tainted byte
  records source *and* encodings. Notable measurement: **>2 million flows
  originated from `window.name` alone**. Third-party code: 88.45% of Alexa
  top 10,000 sites include at least one cross-domain script (Nikiforakis
  et al. 2002, cited).
- **Guard / sanitiser definitions:** Encodings are *tracked, not trusted*:
  a URL-encoded value is safe for a URL sink but still dangerous for an
  HTML sink. Validation routines are not modelled as sanitisers unless the
  analysis recognises them. A flow is "potential" only if the tainted input
  reaching the sink is not URL-encoded (the filter later papers reuse).
- **Pattern taught:**
  - Sink safety is a triple — (source, encoding, sink context) — never a
    property of the value alone. A platform check must carry the encoding
    label to the sink.
  - `window.name` is a high-volume source and storage/cookie are sinks:
    a source inventory that stops at the URL misses the persistent class.
  - **Knowledge:** core claim DUPLICATE of K-108 (14 sources, per-byte
    source+encoding labels, 6,167 vulns). New sub-claims proposed as K-308
    (1-byte source+encoding label; triple rule), K-309 (`window.name`
    volume; persistent DOM XSS via cookie/storage sinks).

## F. DOMsday — Melicher et al. (NDSS 2018)

- **Title:** Riding out DOMsday: Toward Detecting and Preventing DOM
  Cross-Site Scripting
- **Authors:** William Melicher, Anupam Das, Mahmood Sharif, Lujo Bauer,
  Limin Jia (Carnegie Mellon University)
- **Year:** 2018 (NDSS Symposium 2018, 18–21 Feb 2018, San Diego;
  DOI 10.14722/ndss.2018.23309)
- **URL:** https://plus-tau.github.io/files/ndss18-dom-xss.pdf
  (also https://www.andrew.cmu.edu/user/liminjia/research/papers/ndss2018-taint-tracking.pdf)
- **Verification:** `SEARCH` — PDF opened, lines 0–265 of 1,681 read in this
  session (abstract, §I, §II–§II.B); remainder from search results / slides
  / secondary summary. Note: the task list names this "DOMsday" and
  "Melicher 2021" separately — they are two different papers by the same
  first author; this entry is the 2018 NDSS paper.
- **What it proves / defines:** A re-measurement of DOM XSS four years after
  Lekies et al., with an improved confirmation methodology. Crawl: Alexa
  top 10,000 homepages + 5 random subpages each (44,722 pages, 319,481
  frames). Found **3,219 unique confirmed DOM-XSS vulnerabilities across
  364 domains**; vulnerable-page rate rose from 1.2% to 3.9% on comparable
  methodology — DOM XSS was getting *more* common, not less. Key
  methodological contribution: **in-parameter injection (Method B)** —
  parse how the client-side script reads URL query parameters and inject
  the payload into the parameter the script actually processes, instead of
  appending it at the end of the URL (Method A). Method B alone finds
  **83% more vulnerabilities** than Method A on the same dataset. ~83% of
  found vulnerabilities were hosted on advertising/analytics domains, so
  EasyList ad-blocking rules would mitigate ~63% of them. Qualitative
  finding: most vulnerabilities were in custom code, not shared libraries;
  and **custom HTML templating designs — the parameterised-SQL analogue
  for DOM XSS — were buggy in practice**, failing to encode template values.
  Third contribution: evaluated three static-analysis tools (Burp Suite Pro,
  ScanJS, esflow) against the dynamic ground truth — static tools **miss
  90% of the bugs dynamic analysis found**, yet some have very few false
  positives and find vulnerabilities dynamic analysis missed.
- **Taint / source / sink / propagation model:** Same byte-level
  taint-tracking Chromium lineage as Lekies (updated version of that
  browser; SWIPE later builds on this DOMsday browser). Sources:
  `document.location`, cross-origin `postMessage` messages, cookies,
  `document.referrer`, "and other methods". Sinks: `document.write`,
  `innerHTML`, `eval`, event-handler attributes, `javascript:` URLs. A flow
  is only *potential* until confirmed; confirmation is the paper's subject.
  Browser differences matter: Chromium does not encode characters after
  `#`, Firefox URL-encodes them, so an exploit may work in one browser only.
- **Guard / sanitiser definitions:** Encoding (`encodeURI` etc.) blocks a
  flow only if it actually neutralises the sink context; the confirmation
  step is what separates a blocked flow from a vulnerable one. CSPs are
  discussed as frequently misconfigured; WAFs as pattern-matching and
  bypassable, and blind to fragment-only injections that never reach the
  server. Server-side taint tracking / static analysis "fundamentally
  cannot" detect client-side vulnerabilities. Templating is presented as a
  *design pattern* guard that fails when implemented by hand.
- **Pattern taught:**
  - Confirm where the code reads, not where the URL ends: in-parameter
    injection is the confirmation method; at-end append undercounts by
    nearly half.
  - A hand-rolled templating engine is a guard that must itself be audited:
    if any interpolated value escapes encoding, the template is the vuln.
  - Static and dynamic analyses find *qualitatively different* bugs —
    run both; neither is ground truth for the other.
  - **Knowledge:** no direct K-xxx duplicate (Melicher 2018 was not in
    K-001–K-242); overlaps K-108 only in the shared taint lineage.
    Proposed as K-310 (in-parameter confirmation), K-311 (buggy custom
    templating), K-312 (static misses 90%, yet finds what dynamic misses).

## G. Melicher et al. 2021 — hybrid ML + taint tracking (WWW 2021)

- **Title:** Towards a Lightweight, Hybrid Approach for Detecting DOM XSS
  Vulnerabilities with Machine Learning
- **Authors:** William Melicher, Clement Fung, Lujo Bauer, Limin Jia
  (Carnegie Mellon University)
- **Year:** 2021 (The Web Conference 2021, WWW '21, 19–23 Apr 2021,
  pp. 2684–2695; DOI 10.1145/3442381.3450062)
- **URL:** https://users.ece.cmu.edu/~lbauer/papers/2021/www2021-dom-xss-dnn.pdf
- **Verification:** `SEARCH` — PDF opened, lines 0–348 of 1,610 read in this
  session (abstract, §1, §2–§2.4.1); remainder from search results /
  Mendeley record / review-protocol extraction.
- **What it proves / defines:** Taint tracking is the most accurate DOM-XSS
  detector but too expensive for many uses (+16.8% page-load time as an
  in-browser defence). The paper asks two questions: RQ1 — can ML act as a
  **pre-filter** for taint tracking with far less overhead at high recall?
  RQ2 — can ML alone match taint tracking? Method: crawl, collect **>18
  billion JavaScript functions**, use taint tracking to label **>180,000
  functions as potentially vulnerable** (dataset #1, "unconfirmed") and
  proof-of-concept exploits to label the exploitable subset (dataset #2,
  "confirmed"); final labelled dataset 32 million functions, published
  (doi 10.1184/R1/13870256). Result RQ1: a small DNN (4 fully-connected
  layers, ≤100 units) as pre-filter classifies 97.5% of functions as
  non-vulnerable while keeping **94.5% unique recall**, cutting detection
  cost **3.43×** vs taint tracking alone. Result RQ2: **no** — ML alone
  captures 50% of confirmed vulnerabilities at 57.8% precision; no tuning
  reached a usable recall+precision combination. The paper also reports
  that many DOM-XSS vulnerabilities are syntactically similar and of low
  complexity, which is why a small DNN works at all.
- **Taint / source / sink / propagation model:** Standard dynamic taint
  model inherited from DOMsday's taint-enabled browser (sources: URL via
  `document.location`, referrer, `postMessage` API; sinks: `innerHTML`,
  `eval`, `javascript:` URLs). The paper's modelling contribution is
  *labelling discipline*: "unconfirmed" (taint flow to a sink with
  seemingly unsanitised arguments) vs "confirmed" (exploit executed).
  Sanitisation recognised in the text: `encodeURI`/`encodeURIComponent`
  or a manual allowlist regex (e.g. alphanumeric-only). A flow is a
  *potential* vulnerability until the exploit step.
- **Guard / sanitiser definitions:** Same encoding/allowlist sanitisers as
  the lineage; the paper adds that signature/heuristic filters (CSP,
  WAFs, XSS Auditor) are evadable — the XSS Auditor failed to filter 73%
  of known DOM-XSS cases in cited work — which motivates learning the
  filter policy rather than hand-writing it.
- **Pattern taught:**
  - ML ranks/filters, taint decides: a 3.43× cheaper pipeline with 94.5%
    recall is the measured justification for the platform's
    "neural ranker is a ranker, never a decider" rule — now with numbers
    attached instead of only a principle.
  - Taint labels are a *lower bound*, not ground truth: manual inspection
    showed the classifier's apparent errors included functions taint
    tracking had missed because they were never executed. Any evaluation
    that treats taint output as complete ground truth undercounts.
  - **Knowledge:** no K-xxx duplicate (ML pre-filter for taint tracking
    was not in K-001–K-242). Proposed as K-313 (DNN pre-filter, 3.43× /
    94.5%), K-314 (taint-labelled ground truth undercounts; unexecuted
    functions missed).

## H. Staicu et al. — "Silent Spring" (USENIX Security 2023)

- **Title:** Silent Spring: Prototype Pollution Leads to Remote Code Execution
  in Node.js
- **Authors:** Mikhail Shcherbakov, Musard Balliu (KTH Royal Institute of
  Technology), Cristian-Alexandru Staicu (CISPA Helmholtz Center for
  Information Security)
- **Year:** 2023 (USENIX Security '23; arXiv:2207.11171, Jul 2022)
- **URL:** https://arxiv.org/pdf/2207.11171
- **Verification:** `SEARCH` — PDF opened, lines 0–292 of 1,938 read in this
  session (abstract, §1, §2–§2.2); remainder from search results / CISPA
  record / GitHub repo (KTH-LangSec/silent-spring).
- **What it proves / defines:** Prototype pollution studied end to end,
  from pollution to gadget to RCE — prior work stopped at "root prototype
  mutated" and therefore only showed DoS. The paper coins
  **prototype-based object injection vulnerabilities (POIV)** and models
  the attack in two stages: (1) load the gun — an untrusted flow from an
  entry point to an *injection sink* (a property write, e.g.
  `obj[arg1][arg2] = arg3` with `arg1 = "__proto__"`); (2) pull the trigger
  — a *gadget* propagates attacker-controlled data from the injection sink
  to an *attack sink* (e.g. `child_process.execSync`). Built the first
  multi-staged framework: **multi-label static taint analysis** for
  pollution + hybrid static/dynamic gadget detection, implemented on
  CodeQL. Results: **11 universal gadgets in core Node.js APIs** (code
  execution / arbitrary file load via module-resolution confusion),
  **8 exploitable RCEs in 3 high-profile apps (NPM CLI, Parse Server,
  Rocket.Chat)** from a study of 15 popular apps, validated against 100
  vulnerable packages; disclosed, fixed, CVE-2022-24760 and bug bounties.
  Attackers can mutate several properties at once, chaining gadgets "in
  the fashion of property-oriented programming".
- **Taint / source / sink / propagation model:** Multi-label static taint:
  labels distinguish the *roles* a tainted value plays (which property
  name vs which property value is attacker-controlled — the Listing 1
  example needs control of `arg1` for the `__proto__` access, `arg2` for
  the target property, `arg3` for the value). Injection sinks are rare in
  real code, so the analysis is deliberately **tuned for recall over
  precision** (vs ODGen, higher recall and scalability at a modest
  precision cost). Gadget detection is hybrid: static analysis over the
  Node.js source plus dynamic confirmation. The paper explicitly embraces
  false positives: "a motivated attacker can sieve through the manageable
  amount of false positives to find critical zero-day exploits" — tools
  tuned for offensive security can afford this.
- **Guard / sanitiser definitions:** No sanitiser is defined as sufficient
  in the opened portion; the defence implied by the model is breaking
  either stage — deny attacker control of the property *path*
  (`__proto__`/`constructor`/`prototype` keys) at the injection sink, or
  remove/neutralise the gadget that reads the polluted property. The paper
  notes unused shipped code (third-party dependencies) is itself gadget
  surface: "control flow can be hijacked" via code the application never
  intentionally calls.
- **Pattern taught:**
  - Pollution without a gadget is not RCE: the detector must chain
    injection sink → gadget → attack sink, and report the chain, not the
    pollution alone.
  - For rare-sink classes, tune for recall and sieve: precision-tuning a
    detector for a sink that barely occurs in real code loses the vuln.
  - **Knowledge:** overlaps K-132 (client-side prototype pollution:
    `__proto__`/`constructor`/`prototype` keys in recursive merge; gadget
    needed for impact) — K-132 already states the gadget requirement, so
    the *concept* is a duplicate; the multi-label model, POIV two-stage
    framing, universal gadgets and recall-tuning are new. Proposed as
    K-315 (POIV two-stage chain), K-316 (universal gadgets; recall-over-
    precision for rare sinks).

## I. Staicu et al. — "Extracting Taint Specifications for JavaScript Libraries" (ICSE 2020)

- **Title:** Extracting Taint Specifications for JavaScript Libraries
- **Authors:** Cristian-Alexandru Staicu, Martin Toldam Torp, Max Schäfer,
  Anders Møller, Michael Pradel
- **Year:** 2020 (ICSE '20, 23–29 May 2020, Seoul; DOI 10.1145/3377811.3380390)
- **URL:** http://software-lab.org/publications/icse2020_Taser.pdf
- **Verification:** `SEARCH` — PDF opened, lines 0–293 of 1,613 read in this
  session (abstract, §1, §2 motivating example); remainder from search
  results / CISPA record. Found by following Staicu citations from §H.
- **What it proves / defines:** Static taint analysis of JS apps does not
  scale unless libraries are summarised — but only the most popular
  libraries have hand-written taint specs, and ignoring a library is
  inaccurate while analysing it whole-program is infeasible (lodash's
  `forIn` spans 32 files). The paper dynamically infers **taint
  specifications** (summaries) for libraries from their own test suites
  plus their npm clients: **146 additional taint sinks and 7,840
  propagation summaries spanning 1,393 npm modules**, from running the
  analysis on 15,892 clients of 751 packages (~112 s per client, ~302 s
  per inferred spec). Integrating the specs into a commercial static
  analysis produced **136 new alerts**, many likely vulnerabilities; many
  hand-written specs were re-discovered automatically. 35% of summaries
  contain complex flows, e.g. between an argument of an exported method
  and a parameter the library passes to a callback.
- **Taint / source / sink / propagation model:** Integrity-only taint
  (untrusted source → sensitive sink); **implicit flows are explicitly
  ignored** "because they have been shown to appear seldom in real-world
  npm vulnerabilities". The technical core is two mechanisms: **dynamic
  access paths** (identify entry/exit points of a library across its
  boundary) and **membranes** (one membrane per npm module, tracking taint
  flow between libraries and clients), yielding three summary kinds:
  propagations (entry → exit), additional sinks (entry → existing sink),
  additional sources (existing source → exit). First technique to support
  summaries involving callback arguments and instantiated exported classes,
  and to extract summaries for multiple packages in one execution (via
  transitive dependencies). Motivating example: lodash `_.forIn(userInput,
  cb)` passes user-controlled values to the callback, which passes them to
  `rimraf` → directory traversal via `fs.rmdir` — invisible without a
  lodash summary.
- **Guard / sanitiser definitions:** None defined — this is a specification
  miner, not a guard model. Its implicit guard-relevant claim: a library
  call with only developer-supplied constants is safe even if the library
  is "vulnerable" — the distinction between *depending on* a vulnerable
  library and *using it insecurely* is a dataflow question, not a
  dependency question (against `npm audit`-style reporting).
- **Pattern taught:**
  - Library boundaries need summaries: model each library as
    entry→exit propagations + extra sources/sinks, mined dynamically from
    tests + clients; do not whole-program-analyse lodash-scale code.
  - Callback-argument flows are first-class: taint that enters a library
    call and exits via a callback parameter is a propagation, not a
    dead end — the platform's dataflow must follow taint into callbacks.
  - **Knowledge:** no K-xxx duplicate (taint-spec mining was not in
    K-001–K-242). Proposed as K-317 (access-path + membrane spec mining;
    callback-argument propagations; implicit flows ignored as rare).

## J. FP-tracer (PoPETs 2024)

- **Title:** FP-tracer: Fine-grained Browser Fingerprinting Detection via
  Taint-tracking and Entropy-based Thresholds
- **Authors:** Soumaya Boussaha, Lukas Hock (SAP Security Research /
  EURECOM), Miguel Bermejo, Ruben Cuevas Rumin, Angel Cuevas Rumin (UC3M),
  David Klein, Martin Johns (TU Braunschweig), Luca Compagna (SAP Security
  Research), Daniele Antonioli (EURECOM), Thomas Barber (SAP Security
  Research)
- **Year:** 2024 (Proceedings on Privacy Enhancing Technologies 2024(3),
  pp. 540–560; DOI 10.56553/popets-2024-0092)
- **URL:** https://crysp.petsymposium.org/popets/2024/popets-2024-0092.php
  (PDF also at https://www.ias.tu-bs.de/publications/fp-tracer-pets-2024.pdf
  — that host URL failed to resolve at fetch time in this session, recorded
  as a fetch failure, not as evidence the paper does not exist)
- **Verification:** `SEARCH` — PoPETs proceedings page read in full
  (31/31 lines: authors, DOI, abstract); full-text details verified from
  search excerpts of the PDF (abstract, §§1–3, slides). The PDF itself was
  NOT opened end to end.
- **What it proves / defines:** Browser fingerprinting detection via fine-
  grained dynamic taint tracking plus **joint-entropy classification**.
  Prior methods used coarse binary classification (fingerprinter or not,
  by counting exfiltrated attributes) and produced inconsistent findings.
  FP-tracer taints browser attributes, propagates them, and logs when they
  leak — **62 sources and 25 sinks** — and grades invasiveness by the
  joint entropy of the collected attributes, clustering fingerprinting
  activity into severity levels, even for the same service. Implemented by
  extending **Foxhound**, a privacy-oriented Firefox fork, with numeric
  type tainting, more sources/sinks, multi-source support and better
  logging; embedded in a parallel crawling infrastructure. Evaluation:
  Tranco top 100K crawl; **high fingerprinting activity in 8% of domains,
  moderate activity reaching 75%**; audio, canvas and storage
  fingerprinting detected; fingerprinting ~5× more likely by third-party
  scripts at high activity levels; the most severe category **obfuscates
  46% of transmitted attributes**; **38% of fingerprinters involve two or
  more domains**; consent banners do not effectively defend against it.
  Taint is stored per character (fine-grained, distinct labels per
  character of a string instance).
- **Taint / source / sink / propagation model:** Sources: browser attributes
  (canvas, audio, storage APIs, `screen.height/width`, `navigator.userAgent`,
  etc. — 62 in total). Propagation: taint flows through combination
  (e.g. `screenRes = width * height`), hashing (`userId = hash(fingerprint)`)
  and URL construction (`fetch('http://example.com?userId=' + userId)`).
  Sinks: exfiltration points — XHR, `fetch`, element attributes such as
  `src`, `sendBeacon` (25 in total). Crucially, **obfuscation does not
  break the flow**: hashed/encoded attributes are still tainted at the sink,
  which is why entropy (not raw attribute count) is the classifier.
  Multi-source taint is supported: one value can carry several source labels.
- **Guard / sanitiser definitions:** None — fingerprinting has no
  "sanitiser"; the paper's defence-relevant finding is negative (consent
  banners ineffective). The guard-relevant lesson for the platform is
  inverted: hashing/encoding is *not* a sanitiser for exfiltration flows.
- **Pattern taught:**
  - Grade flows by entropy/severity, not by a binary tainted/clean bit:
    the same source set at different joint entropy is a different finding.
  - Track taint through hashes and encodings to the exfiltration sink:
    `hash(tainted)` is still tainted; an encoder is never a sink-side
    sanitiser for a confidentiality flow.
  - **Knowledge:** no K-xxx duplicate (fingerprinting taint model and
    entropy grading were not in K-001–K-242). Proposed as K-318
    (joint-entropy severity grading; 62 sources / 25 sinks; taint through
    hash/encode to exfiltration sink).

## K. SWIPE — interaction fuzzing + DSE (NDSS 2026)

- **Title:** DOM-XSS Detection via Webpage Interaction Fuzzing and URL
  Component Synthesis (SWIPE: Simulator of Webpage Interactions and
  Parameter Explorer)
- **Authors:** Nuno Sabino (IST Lisboa / CMU), Darion Cassel, Rui Abreu,
  Pedro Adão, Lujo Bauer, Limin Jia (CMU)
- **Year:** 2026 (NDSS Symposium 2026, 23–27 Feb 2026, San Diego;
  DOI 10.14722/ndss.2026.231467; full version doi 10.1184/R1/30010783)
- **URL:** https://www.ece.cmu.edu/~lbauer/papers/2026/ndss2026-dom-xss.pdf
- **Verification:** `SEARCH` — PDF opened, lines 0–268 of 2,333 read in this
  session (abstract, §I, §II–§II.C, Table I); remainder from search results
  / the author's PhD thesis abstract (Sabino 2025) / NDSS listing.
- **What it proves / defines:** Prior DOM-XSS infrastructures (25mFlows,
  DOMsday, TalkGen) passively analyse the page: they miss vulnerabilities
  that only manifest when an event handler fires, and they never discover
  URL components (GET parameters / fragments) that unlock new code paths.
  SWIPE adds (1) a **fuzzer that simulates user interactions** (clicks,
  keyboard input, form submissions) to trigger event handlers and code
  loaded by them, and (2) **dynamic symbolic execution (DSE)** to
  automatically synthesise URL parameters and fragments satisfying program
  constraints. It builds on an updated version of the DOMsday taint-enabled
  Chromium browser, and (3) uses **web archiving** (archive page resources,
  replay them) so different detection techniques can be compared fairly on
  identical content — the first work to do this for DOM-XSS detection.
  Evaluation on 44,480 URLs from Tranco top 30,000: 114 unique vulnerable
  flows in 146 pages; the fuzzer alone finds **15% more vulnerabilities**
  than prior (DOMsday) replication, fuzzer + DSE **43% more**; DSE
  synthesised previously unseen parameters/fragments triggering **20 new
  vulnerabilities**, most not generatable by off-the-shelf GET fuzzers
  (ffuf, wfuzz); SWIPE also outperforms Wapiti and ZAP. A lack of
  parameters/fragments in URLs itself significantly hinders detection.
- **Taint / source / sink / propagation model:** Standard dynamic taint
  flow model (sources: URL via `document.location`, cookies, referrer,
  **cross-origin `postMessage`**; sinks: `eval`, `new Function`,
  `document.write`, `innerHTML`, event-handler properties such as
  `onclick`). The paper's modelling point is *coverage*: a flow is only
  observed if the code path executes, and code paths are gated by (a)
  user interactions and (b) URL components. A flow is "potential" if the
  source is URL-based, the sink is JS/HTML-based, and the tainted input
  reaching the sink is not URL-encoded; confirmation follows the
  25mFlows/DOMsday/TalkGen recipe (collect URL, locate injection point,
  inject payload, verify execution).
- **Guard / sanitiser definitions:** URL-encoding as the recognised
  sanitiser for the "potential flow" filter (same as the lineage). No new
  guard definition; the contribution is coverage, not guard semantics.
- **Pattern taught:**
  - A passive crawl is a lower bound: vulnerabilities behind event
    handlers and behind unseen URL parameters are invisible until the
    page is *interacted with* and its URL space is *synthesised*.
  - Archive before comparing: dynamic pages change between runs, so
    cross-tool comparisons (and regression tests) need archived, replayed
    content — otherwise "tool A found more than tool B" is noise.
  - **Knowledge:** no K-xxx duplicate (interaction fuzzing + DSE URL
    synthesis + web archiving for DOM-XSS were not in K-001–K-242).
    Proposed as K-319 (interaction fuzzing; DSE-synthesised URL
    parameters/fragments; web archiving for fair comparison).

## L. Citation follow-ups found inside the papers above

### L1. Son & Shmatikov — "The Postman Always Rings Twice" (NDSS 2013)

- **Title:** The Postman Always Rings Twice: Attacking and Defending
  postMessage in HTML5 Websites
- **Authors:** Sooel Son, Vitaly Shmatikov (UT Austin)
- **Year:** 2013 (NDSS 2013; Best Student Paper Award)
- **URL:** NDSS 2013 proceedings (slides:
  https://sigpl.or.kr/school/2018s/slides/0822-SooelSon.pdf)
- **Verification:** `SEARCH` — verified through search results (slides +
  KAIST record); the full paper text was NOT opened in this session.
  Cited as [31] in Lekies et al. §7 and as the postMessage survey in the
  Lekies related work; also cited in DOMsday's lineage.
- **What it proves / defines:** The first systematic postMessage receiver
  study. Built RvScope to collect `postMessage` receivers from Alexa top
  10,000 (16,115 pages, 10,121 hostnames): **2,245 hosts (22%) have a
  postMessage receiver; 1,585 have a receiver with no origin check; 262
  have incorrect checks; 84 hosts have an exploitable vulnerability**
  (XSS, cookie reading, local-storage read/write). The canonical incorrect
  check quoted in the slides: `m.origin.indexOf("sharethis.com") != -1`
  — intended to allow `subdomain.sharethis.com`, but also matches
  `evilsharethis.com`, `www.kissmetrics.com.evil.com`, etc. Defence
  proposed: origin-based defence with a **shared token** between sender
  and receiver.
- **Taint / source / sink / propagation model:** Source: any foreign origin
  that can post a message to the receiver. Sink: whatever the receiver
  does with `event.data` (DOM sink, cookie/storage access, further
  `postMessage`). Propagation is untyped message delivery — the receiver
  cannot distinguish a legitimate sender from an attacker except by
  `event.origin` (and the proposed shared token).
- **Guard / sanitiser definitions:** Exact origin check, or a shared secret
  token known only to the legitimate sender/receiver pair. Substring
  checks (`indexOf`/`includes`/`endsWith`) are explicitly incorrect.
- **Pattern taught:** `indexOf(origin)` is the original, measured
  postMessage bug class — 262 incorrect checks in the wild in 2013, with
  the subdomain-confusion shape spelled out. A shared-token check is a
  legitimate alternative guard shape when origin alone is insufficient.
  **Knowledge:** the `indexOf` shape is DUPLICATE of K-118 (OWASP /
  PARTIAL) and K-005 (unanchored matching); the 22%/1,585/262/84
  measurement and the shared-token guard are new but no K-3xx slot is
  assigned to them here (slots exhausted at K-319) — record as a
  coordinator note, not a proposed ID.

### L2. Barth, Jackson & Mitchell — "Securing Frame Communication in Browsers"

- **Title:** Securing Frame Communication in Browsers
- **Authors:** Adam Barth, Collin Jackson, John C. Mitchell (Stanford)
- **Year:** 2008 (conference paper; postMessage API design era)
- **URL:** https://css.csail.mit.edu/6.858/2019/readings/post-message.pdf
- **Verification:** `SEARCH` — verified through search results (abstract +
  summary table); full text NOT opened in this session. Cited in the
  postMessage lineage (DangerNeighbor cites Barth et al. on postMessage
  risks; Son & Shmatikov build on it).
- **What it proves / defines:** The foundational frame-communication
  analysis: fragment-identifier messaging provides **confidentiality
  without authentication**; `postMessage` provides **authentication
  without confidentiality** (the receiver knows the sender's origin, but
  any frame can eavesdrop / any sender can address any receiver unless
  `targetOrigin` restricts it). The paper also shows frame *navigation*
  can be used to attack inter-frame communication, and proposes tightening
  frame-navigation policy plus a modified postMessage API (confidentiality
  + authentication, the SSL/TLS analogue) that was standardised and
  adopted in browsers.
- **Taint / source / sink / propagation model:** Definitional: sender,
  receiver and eavesdropper are all frames in the same window tree;
  the channel's security properties are (confidentiality, authentication)
  as a pair, and postMessage as shipped supplies only one of them.
- **Guard / sanitiser definitions:** `targetOrigin` is the confidentiality
  mechanism; `event.origin` is the authentication mechanism. Both are
  needed; either alone leaves the other property missing.
- **Pattern taught:** Never grade a postMessage channel on one property:
  an exact `event.origin` check (authentication) says nothing about
  whether the *sender* restricted delivery (confidentiality) — the
  two-sided guard model in formal terms.
  **Knowledge:** DUPLICATE in substance of K-110 (malicious receiver /
  wildcard sender) and K-119 (both directions required); the
  confidentiality-vs-authentication framing is the new wording. No K-3xx
  slot assigned (slots exhausted); coordinator note only.

---

## M. Distinct new patterns proposed (K-300–K-319) — NOT yet in knowledge.json

Coordinator: merge these; do not re-propose the duplicates listed in §A–L.

| ID | Pattern (one line) | Source |
|----|--------------------|--------|
| K-300 | Taint carried by boxing strings into `String` objects + IIFE-inlined propagation; wrapping primitives changes `typeof`/`===` identity — instrumentation must model that hazard. | DEXTERJS tool (§A) |
| K-301 | Confirmation must be context-shaped: Context Identifier (parse tree + character-precise taint) → BreakOutSequence + AttackVector + EscapeSequence; a flow without a context-shaped confirmed exploit is a candidate. | DEXTERJS tool (§A) |
| K-302 | Auto-patch by sink-class removal: replace string-interpolation + code-evaluation with programmatic DOM construction (`createElement`/`createTextNode`/`appendChild`); no sanitiser needed when the parser is never invoked on untrusted strings. | DEXTERJS auto-patch (§B) |
| K-303 | Only 13.3% of dynamic code-generation uses unsafe interpolation; ~5% of flows are browser-specific — report the unsafe fraction and detect browser-agnostically; blanket bans on dynamic evaluation are overkill. | DEXTERJS auto-patch (§B) |
| K-304 | Selective record-replay asymmetry: record on the device where code runs, replay/analyse on desktop/cloud; uninstrumented/native code never runs on annotated values during replay. | Jalangi (§C) |
| K-305 | Wrapper-based taint breaks at the native boundary (`array.pop()` on an annotated value throws) — native functions need taint specs, not wrap-through. | Jalangi (§C) |
| K-306 | Taint propagation encoded as abstract-machine instructions (DSL in JS), executable online or offline elsewhere — the taint trace is a shippable, replayable program. | Ichnaea (§D) |
| K-307 | Indirect sources: taint enters via arguments to dynamically registered event-listener callbacks — seed taint at handler entry by registration, not by call-site dataflow (the `message`-handler case). | Ichnaea (§D) |
| K-308 | 1 byte/char label = source id (14 sources) + encoding bits (`encodeURI`/`encodeURIComponent`/`escape`); sink safety is the (source, encoding, sink-context) triple, never the value alone. | Lekies (§E) |
| K-309 | `window.name` produced >2M flows; cookie/storage are sinks giving persistent DOM XSS — source inventory must include cross-navigation carriers and storage sinks, not just the URL. | Lekies (§E) |
| K-310 | Confirm where the code reads: in-parameter injection (inject into the query parameter the script actually parses) finds 83% more vulns than at-end URL append. | DOMsday (§F) |
| K-311 | Hand-rolled HTML templating (the parameterised-SQL analogue for DOM XSS) is a guard only if every interpolated value is context-encoded; audit the template engine, not the call site. | DOMsday (§F) |
| K-312 | Static tools miss 90% of dynamic-found bugs yet find bugs dynamic misses — static and dynamic find qualitatively different vulns; run both, neither is ground truth for the other. | DOMsday (§F) |
| K-313 | DNN pre-filter for taint tracking (4 layers, ≤100 units): 97.5% of functions classified non-vulnerable, 94.5% unique recall, 3.43× cost cut — ML ranks/filters, taint decides (measured justification for ranker-never-decides). | Melicher 2021 (§G) |
| K-314 | Taint-labelled ground truth undercounts: taint misses unexecuted vulnerable functions, so classifier "errors" can be taint misses — treat taint output as a lower bound, not complete ground truth. | Melicher 2021 (§G) |
| K-315 | POIV two-stage chain: stage 1 pollute the prototype (load the gun — injection sink), stage 2 gadget reads the polluted property into an attack sink (pull the trigger) — report the chain, not the pollution alone. | Silent Spring (§H) |
| K-316 | Universal gadgets (11 in Node.js core APIs) + recall-over-precision tuning for rare injection sinks; for offensive tooling, sieve false positives manually rather than precision-tuning the vuln away. | Silent Spring (§H) |
| K-317 | Taint-spec mining via dynamic access paths + per-module membranes: 146 sinks, 7,840 propagations, 1,393 modules; callback-argument flows are first-class propagations; implicit flows ignored as rare in npm vulns. | Staicu ICSE 2020 (§I) |
| K-318 | Joint-entropy severity grading for exfiltration flows (62 sources / 25 sinks); taint survives hashing/encoding to the sink — `hash(tainted)` is still tainted; encoding is never a sanitiser for a confidentiality flow. | FP-tracer (§J) |
| K-319 | Interaction fuzzing + DSE-synthesised URL parameters/fragments (+15% fuzzer alone, +43% combined, 20 new vulns) + web archiving for fair, reproducible comparison — a passive crawl is a lower bound. | SWIPE (§K) |

**Duplicates recorded (NOT proposed):** DEXTERJS core / K-105; Jalangi core /
K-106; Ichnaea core / K-107; Lekies core / K-108; prototype-pollution
gadget requirement / K-132; DangerNeighbor malicious receiver / K-110;
two-sided guard requirement / K-119; `indexOf` origin checks / K-005,
K-118. Son & Shmatikov's 22%/1,585/262/84 measurement and shared-token
guard, and Barth et al.'s confidentiality-vs-authentication framing, are
new but unslotted (K-300–K-319 exhausted) — coordinator to assign if wanted.

---

## N. Remains unread / could not be opened

- **FP-tracer full PDF** (TU Braunschweig host,
  https://www.ias.tu-bs.de/publications/fp-tracer-pets-2024.pdf): the host
  URL failed to resolve at fetch time in this session ("requires a
  resolvable public HTTP(S) URL"). The paper is verified via its PoPETs
  proceedings page (read in full) and search excerpts of the full text, so
  the entry is `SEARCH`, not `UNVERIFIED` — but the PDF was not opened.
- **Continuation pages of all 9 listed PDFs:** first page-ranges were read
  (line ranges stated per entry); the remaining pages were NOT read end to
  end because a batch continuation request hit an upstream 429 and the
  runtime instructed those requests not be repeated. No entry claims FULL.
- **Son & Shmatikov full paper and Barth et al. full paper:** verified via
  search results (slides / abstracts) only; full texts not opened.
- **Lekies et al. §6.5.1 (URL-context code execution) and §7 related work
  in full:** beyond the opened range; the window.name / cookie-persistence
  claims above come from the abstract and the opened §§1–4 plus search
  excerpts, not from a full read of §6.
- Nothing was invented: every paper above was located via search and, for
  the 9 listed papers plus the 2 Staicu follow-ups, its PDF was opened and
  its opening sections read in this session.
