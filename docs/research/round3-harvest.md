# HARVEST ROUND 3 — full end-to-end reads

Harvester: subagent session `91bff9e1-74b9-4ecb-aa72-63a16e116a7f` (HARVEST ROUND 3).
Date: 2026-12-08 IST. Scope: complete the FULL end-to-end reads that round 2
left PARTIAL/SEARCH (0 FULL in round 2 part A; 0 FULL in round 2 part B):
DEXTERJS (tool + auto-patch), Ichnaea, Jalangi, Lekies "25 Million Flows Later",
FP-tracer, SWIPE, DOMsday, Melicher-2021, Staicu (Silent Spring + taint-spec
mining), further HackerOne postMessage pagination (new 2025–2026 reports),
W3C FedCM sections 3–10, RFC 9901 (SD-JWT KB) full text, RFC 9449 (DPoP)
full text, OAuth 2.1 draft-17 full text, BCP update -03 full text.
Defensive research only — no exploit payloads reproduced beyond short
already-public patterns, no real credentials, no live testing, no live OAuth
logins.

**Verification levels used in this file (honest, per entry):**
- `FULL` — the source was opened and read end to end in this session (page/line
  counts given; for papers already partly read in round 2, the line ranges read
  in round 2 + round 3 together cover the whole document).
- `PARTIAL` — opened but only part read in this session; claims limited to the
  lines actually read plus search snippets. NOT claimed as read end to end.
- `SEARCH` — verified through search results, abstracts, snippets and/or
  citations only; full text NOT opened end to end in this session.
- `UNVERIFIED` — listed under "Remains unread"; not claimed as read.

**Counts (final, at end of file):** see §Z summary.
**Patterns added to knowledge/knowledge.json:** K-390 onwards (see §Z); items
already covered are marked DUPLICATE with the existing K number, not re-added.

**Duplicate check:** knowledge/knowledge.json read first (278 items,
K-001..K-389, highest existing K number 389). New patterns continue from
K-390. Nothing existing was overwritten.

---

## 1. DEXTERJS — tool paper (FSE 2015) — FULL

- **Title:** DEXTERJS: Robust Testing Platform for DOM-based XSS Vulnerabilities
- **Authors:** Inian Parameshwaran, Enrico Budianto, Shweta Shinde, Hung Dang,
  Atul Sadhu, Prateek Saxena (National University of Singapore)
- **Year:** 2015 (ESEC/FSE 2015, pp. 946–949; DOI 10.1145/2786805.2803191)
- **URL:** https://www.comp.nus.edu.sg/~tsunami/papers/fse15-tool.pdf
- **Verification:** `FULL` — round 2 read lines 0–317 of 540; this session read
  lines 317–540. Whole document now read end to end across the two rounds.
- **What it proves / defines:** Character-precise dynamic taint tracking for
  JavaScript by source-to-source rewriting, delivered as a trusted
  man-in-the-middle proxy (mitmproxy-based, generates certificates on the fly,
  HTTP + HTTPS, accepts user cookies for authenticated pages). Browser-agnostic:
  instrumented app runs on any browser/backend. Alexa top 1000 crawl: 228,541
  URLs, 777,082 distinct dynamic code-evaluation instances from untrusted data,
  820 confirmed zero-day DOM-XSS exploits across 89 domains (incl. comodo.com,
  washingtonpost.com). Majority flow: `location.href` → `document.write` (55%).
- **Taint / source / sink / propagation model:** Character-precise taint via
  rewriting (not a browser patch). Sources/sinks per the companion paper's
  Table 1 (see §2). Propagation is in-situ: analysis runs while the program
  executes and gives immediate results, unlike FLAX and Jalangi which analyse
  after the program has finished execution. Complete code instrumentation
  (vs Jalangi's partial/selective instrumentation).
- **What the tail (lines 317–540, new in this round) adds:**
  - Implementation: mitmproxy proxy; instrumentation + exploit-generator in
    Node.js, 1,896 LOC over Esprima + Cheerio; Selenium crawler 808 LOC (Python),
    private-mode browsing, page-load timeout, Chrome XSS-auditor control, form
    filling / event triggering / DOM extraction.
  - Evaluation scale: 13,255,378 HTML + 15,769,329 JS files instrumented.
    Correctness check: DOM tree of instrumented vs non-instrumented app
    compared via Selenium — unchanged, i.e. instrumentation preserves
    functionality.
  - Browser-specific taint flows: random sample of 100 flows, 3 Firefox-only
    and 2 Chrome-only — a browser-agnostic platform is needed because a
    single-browser taint engine misses flows that exist only on another engine.
  - Tool availability: dexterjs.io web service (live since Feb 2015; 2,872
    pageviews, 88 registered users at writing).
  - Related work positioning: FLAX (character-level taint, post-hoc), Jalangi
    (record-replay, partial instrumentation), Lekies et al. + DOMinatorPRO
    (modified-browser, browser-specific).
- **PATTERN (new, → K-390):** In-situ vs post-hoc taint: a rewriting engine
  that analyses while the program runs reports flows immediately and sees
  flows a record-replay/post-execution analyser misses; when auditing a
  `message` handler, prefer in-situ observation (live listener + live sink)
  over replaying a recorded trace, and treat replay-only evidence as weaker.
- **PATTERN (new, → K-391):** Browser-specific taint flows are real (~5% in a
  100-flow sample: 3 Firefox-only, 2 Chrome-only): a flow confirmed in one
  engine is not proof it exists in another, and a flow absent in one engine
  is not proof of safety. Test a `message` handler / sink on more than one
  engine before closing it as safe.
- **Duplicate:** core character-precise taint claim = K-105 / K-324 (already
  in store); 13.3% unsafe-interpolation figure = K-303 / K-327; boxing +
  IIFE propagation = K-300 / K-324. Not re-added.

## 2. DEXTERJS — auto-patching companion (FSE 2015) — FULL

- **Title:** Auto-Patching DOM-based XSS At Scale
- **Authors:** Inian Parameshwaran, Enrico Budianto, Shweta Shinde, Hung Dang,
  Atul Sadhu, Prateek Saxena (National University of Singapore)
- **Year:** 2015 (ESEC/FSE 2015, pp. 272–283)
- **URL:** https://www.comp.nus.edu.sg/~tsunami/papers/fse15-main.pdf
- **Verification:** `FULL` — opened this session and read lines 0–1781 of 1781
  end to end (0–343, 343–740, 740–1036, 1036–1373, 1373–1645, 1645–1781).
  (Round 2 had read only the first ~270–350 lines.)
- **What it proves / defines:** Auto-patching as a turnkey defence: replace
  unsafe string interpolation at dynamic code-evaluation (DCE) points with
  programmatic DOM construction, synthesised from benign-run templates.
  Of 777,082 dynamic code-generation instances, 103,335 (13.3%) use unsafe
  string interpolation. All 820 confirmed exploits auto-patched; overhead
  5.2% (Chrome) – 6.45% (IE) – 8.07% (Firefox); patch ~3 KB vs ~1.21 MB page
  (<0.3%). Requires no server-side access, no browser modification, no
  plug-in. CSP / capability-DOM defences need intrusive rewrites and <1% of
  sites had deployed them; sanitisation is error-prone by design.
- **Taint / source / sink / propagation model:**
  - **Ternary taint:** each character is positive (+, trusted constants),
    negative (−, attacker-controlled), or non-deterministic (0: `Date`,
    `Math.random`, etc. — benign but unpredictable). Only negative taint is
    attacker-controlled; positive + negative tracking together identifies the
    neither-trusted-nor-attacker values. (Positive tainting after Halfond et
    al., FSE 2006.)
  - **Default source/sink table (Table 1):** sources — HTML (`location.*`,
    `window.name`, `referrer`, cookies, `localStorage`/`sessionStorage`),
    `postMessage data`; sinks — `innerHTML`/`outerHTML`, `Script.src`,
    `Image.src`, `Script.text/textContent/innerText`, `document.write/
    writeln`, `eval`, `setTimeout`/`setInterval`, storage (cookie/storage are
    both source and sink), and **`window.postMessage` as a sink** (postMessage
    data as a source). I.e. postMessage is modelled on BOTH sides of the
    flow: inbound data is a source, outbound posting is a sink.
  - **Flow census (Table 2):** 777,082 unique flows; postMessage column total
    2,603 flows. Largest sink totals: `Script.src` 264,212; `Image.src`
    286,349; `write/writeln` 90,302; `innerHTML` 13,033; `eval` 2,963.
    Location-sourced flows restricted to 79,760 for exploit verification.
  - **Template inference (§3.1.2):** per patch-point, record every runtime
    string S + per-character taint T during a benign run; parse S with
    `DOMParser.parseFromString()` into a DOM tree; positively-tainted nodes
    are fixed structure, negatively/non-deterministically tainted nodes are
    *holes*. Templates go into a whitelisted template database. Analogous to
    prepared statements for SQL injection.
  - **Hot-patching (§3.1.3):** hooks at patch-points redirect control flow to
    a `patch()` function (global scope, added at program start); the patch
    selects the template by patch-point ID and instantiates it with safe DOM
    APIs only.
  - **BUILD_SAFE_DOM (Algorithm 1):** recursively match the runtime string's
    preliminary DOM against the whitelisted template; structural mismatch at
    any non-hole node → `issue_warning()` and (default) do NOT render;
    attribute holes filled via `setAttribute()` + `context_valid()` check;
    text holes via `createTextNode()` + `context_valid()`; unseen child
    structure → RESTRUCTURE into a hole. Fixed structure comes from the
    template, never from runtime values — code/data separation by
    construction.
  - **Template selection (§3.2.2):** ambiguity when several control-flow
    paths reach one patch-point is resolved by DOM position (identity of the
    parent node the new sub-tree attaches to); path-profiling context is the
    fallback, needed only in an "extremely small number" of cases; in the
    evaluation the DOM position always gave a unique patch per patch-point.
  - **Instrumentation engine (§4):** source-to-source rewriting, 1,237 LOC
    over Esprima + Cheerio; proxy = node-http-proxy + mitmproxy (+238 LOC);
    attack generator 1,908 LOC with a PEG.js context parser; crawler 808 LOC
    Selenium, depth-first to depth 5, 3-minute timeout per page, 143 hours
    total instrumentation time, 390,359,132 functions executed.
  - **Boxing (§4.2.1):** taint stored as a property of the string — but
    primitives cannot carry properties, so every string literal is boxed to
    a `String` object (`new String("foo")`); boxing implicitly propagates
    taint through assignment and function calls.
  - **IIFE inlining (§4.2.2):** propagator logic embedded via immediately
    invoked function expressions (block-scoped, GC-able temporaries, closure
    over outer scope, nestable). `this`/`arguments` preserved by
    `.apply(this, [])`.
  - **eval (§4.3.1):** IIFE would break `eval` scope (variables created by
    `eval` bind to the caller's scope), so eval is instrumented with a
    *sequence expression* instead; runtime code is round-tripped to the
    instrumentation server over XHR and the instrumented version returned.
  - **Reflection (§4.3.2):** `Function.caller` is unwound recursively until
    an un-instrumented function is found; `Function.toString()` is overridden
    to fetch the un-instrumented source from the server (instrumentation
    results stored server-side).
  - **Natives / operators (§4.3.3):** taint property made non-enumerable via
    `Object.defineProperty` so `for-in` enumeration is unaffected; native
    functions the instrumentation uses are memoised *before* any page script
    runs, so a page redefining `Function.prototype.bind` cannot cause
    infinite recursion; `typeof`/`==`/`===`/`!=`/`!==`/`instanceof`/switch
    are desugared to DEXTERJS functions (e.g. `dexterTypeof` returns
    `'string'` for instrumented string objects, `'object'` for genuine
    `String` objects — distinguished by a custom marker property).
  - **Patch properties (§2.2):** correctness (benign DOM preserved), safety
    (never executes attacker-controlled code, for all inputs), browser-
    agnostic (no non-standard features), low overhead.
  - **Runtime telemetry:** the injected 3 KB patch notifies the server of
    attack attempts at runtime via XHR.
  - **Motivating attack (§2.1):** attacker embeds payload in a URL fragment
    OR loads the victim page in an iframe and passes data to it "via the
    postMessage API" — postMessage is named explicitly as an attacker
    delivery channel for DOM XSS, alongside the URL.
  - **Evaluation details (§6):** micro-benchmarks IBM suite (136 cases) +
    Firing Range (29 cases): all flows detected, zero false positives on
    URL-sourced exploits, zero false negatives. Exploitability by sink:
    `document.write` 0.97%, `innerHTML` 0.78%, `document.writeln` 9.5% of
    calls confirmed exploitable. 583 of 820 exploits from Alexa top-1000
    domains proper; the rest from external iframes embedded in those sites.
    Safe practice: 566,175 flows (72.3%) use programmatic DOM methods even
    minimally; setting `.src` directly is safer than interpolating
    `<img src="...">` because the attacker cannot escape the attribute
    context. Patch security re-test: all attack patterns nullified after
    patching. Correctness re-verified post-patch by DOM-tree comparison on
    IE/Chrome/Safari/Firefox.
  - **Browser-specific flows (§6.4):** 4 named semantic divergences behind
    browser-unique flows — (a) prototype vs instance property (Chrome <43
    put DOM attributes on the prototype, spec says instance);
    (b) in-scope variable hoisting (Chrome hoists a function called before
    definition in block scope, Firefox does not); (c) `-` in the middle of a
    regex treated as hyphen (Chrome) vs range character (Firefox);
    (d) non-string assignment to `window.status` / `window.name` (Chrome vs
    Firefox differ). Lesson stated in the paper: "formal analyses based on
    abstract language semantics may be easily inconsistent with the ground
    truth."
- **PATTERN (new, → K-392):** Ternary taint (+/−/0): track trusted, attacker-
  controlled, AND non-deterministic-but-benign (`Date`, `Math.random`) as
  three distinct labels. A two-label model conflates randomness with
  attacker control and over-flags; a ternary model lets the patcher treat
  non-deterministic values as holes to be filled at runtime, not as
  attacker bytes. (DEXTERJS §3.1.1.)
- **PATTERN (new, → K-393):** postMessage is a source AND a sink in the same
  table: inbound `postMessage data` is a taint source; outbound
  `window.postMessage` is a taint sink. A listener that re-posts (relays)
  tainted data is a source→sink flow inside one handler — audit both
  directions of every bridge, not just the inbound half. (DEXTERJS Table 1.)
- **PATTERN (new, → K-394):** Template-then-instantiate (prepared-statement
  analogue for DOM XSS): learn the benign parse tree from a benign run,
  freeze positively-tainted nodes as fixed structure, treat attacker bytes
  as holes filled only through non-code-evaluating APIs
  (`setAttribute`/`createTextNode`). A guard that only sanitises the value
  is weaker than a guard that never lets the value reach a parser.
  (DEXTERJS §3.1.2, Algorithm 1.) Related: K-335 (template engine audit),
  K-302/K-326 (sink-class removal) — this one adds the *learned-template +
  whitelist-database + per-patch-point ID* mechanism, not in the store.
- **PATTERN (new, → K-395):** Unseen-template default-deny: when the runtime
  string does not match any whitelisted template at a non-hole node, the
  safe default is to NOT render (warn), never to fall back to rendering the
  raw string. A patcher/listener that renders on template-miss re-opens the
  hole it was built to close. (DEXTERJS §3.2.1.)
- **PATTERN (new, → K-396):** Template ambiguity is resolved by DOM position
  (identity of the parent node), with path-profiling as a rare fallback —
  i.e. the *attachment point* disambiguates which template applies. For a
  `message` handler that renders into different containers, the sink's
  container is part of the guard decision, not just the message content.
  (DEXTERJS §3.2.2.)
- **PATTERN (new, → K-397):** `context_valid` whitelist for dangerous holes:
  attacker data landing inside a `<script>` tag, an event-handler attribute,
  or a `src` attribute of script/iframe needs a resource-name whitelist
  check even inside an otherwise safe template — safe DOM construction alone
  is not enough for code-shaped holes. Rare (near-zero in 228,541 URLs) but
  the check is load-bearing where it applies. (DEXTERJS §3.2.1.)
- **PATTERN (new, → K-398):** eval instrumentation must preserve caller
  scope: IIFE-wrapping `eval` breaks it (eval-created variables bind to the
  caller's scope), so use a sequence expression; and dynamically generated
  code must be re-instrumented at runtime (XHR round-trip to the
  instrumentation server). Any taint engine that wraps `eval` in a function
  scope silently changes program semantics and can mask or create flows.
  (DEXTERJS §4.3.1.)
- **PATTERN (new, → K-399):** Reflection hooks are part of the taint engine:
  `Function.caller` must be unwound past instrumented frames to the real
  caller, and `Function.toString()` must return the *original* source
  (served from the instrumentation server). A listener/guard that inspects
  `caller` or `toString()` sees instrumented code unless the engine
  compensates — audit reflection-visible behaviour, not just data flow.
  (DEXTERJS §4.3.2.)
- **PATTERN (new, → K-400):** Memoise natives before page code runs: cache
  every native function the instrumentation relies on (`bind` etc.) before
  any script executes, or a page redefining `Function.prototype.bind` sends
  the instrumentation into infinite recursion. The same applies to any
  runtime guard that calls natives — capture them first. (DEXTERJS §4.3.3.)
- **PATTERN (new, → K-401):** Boxing changes operator semantics — compensate
  explicitly: `typeof`/`==`/`===`/`instanceof`/switch must be desugared
  (e.g. `dexterTypeof`) and the taint property must be non-enumerable
  (`Object.defineProperty`, `enumerable: false`) or `for-in` leaks it; `this`
  and `arguments` must be forwarded with `.apply(this, [])`. An
  instrumentation that boxes strings without these compensations changes
  observable program behaviour and its flow verdicts are untrustworthy.
  (DEXTERJS §4.2.1–4.3.3.) Related: K-300/K-324 (boxing hazard, stated
  briefly) — this adds the full compensation checklist.
- **PATTERN (new, → K-402):** Patch telemetry: the injected patch reports
  attack attempts back to the server at runtime (XHR). A deployed guard
  should be observable — log when it fires — or a bypass is silent.
  (DEXTERJS §5.)
- **PATTERN (new, → K-403):** Named browser-semantic divergences that create
  browser-unique flows: prototype-vs-instance DOM properties, block-scope
  function hoisting, regex `-` as hyphen vs range, non-string assignment to
  `window.status`/`window.name`. A static model built on abstract language
  semantics can be "easily inconsistent with the ground truth" — confirm
  flows at runtime on the real engine. (DEXTERJS §6.4, Fig. 6.)
- **PATTERN (new, → K-404):** Safe-fraction reporting: only 13.3% of dynamic
  code generation used unsafe interpolation; 72.3% of flows already used
  programmatic DOM methods; per-sink exploitability was 0.78–9.5%. Report
  the unsafe fraction and the per-sink exploitability rate — a blanket ban
  on dynamic evaluation is overkill and hides where the risk actually is.
  (DEXTERJS §6.2.) Related: K-303/K-327 (13.3% figure) — this adds the
  72.3% safe-programmatic fraction and per-sink exploitability rates.
- **Duplicate:** 820 exploits / 89 domains, 55% `location.href`→`document.write`,
  5.2–8.07% overhead, 3 KB patch — figures already noted in round 2 / K-302–303;
  not re-added as patterns. postMessage-as-attack-delivery-channel (§2.1) is
  the same channel as K-107/K-218 (listener as source) — the *new* part here
  is the source+sink duality (K-393 above).

---

## 3. Ichnaea — Platform-Independent Dynamic Taint Analysis (IEEE TSE 2020) — FULL

- **Title:** Platform-Independent Dynamic Taint Analysis for JavaScript
- **Authors:** Rezwana Karim, Frank Tip, Alena Sochurkova, Koushik Sen
  (Samsung Research America / Northeastern / Avast / UC Berkeley)
- **Year:** 2020 (IEEE Transactions on Software Engineering; manuscript
  received 2016, revised 2017)
- **URL:** http://www.franktip.org/pubs/tse2020.pdf
- **Verification:** `FULL` — opened this session and read lines 0–2051 of 2051
  end to end (0–314, 314–590, 590–927, 927–1262, 1262–1546, 1546–1800,
  1800–2044, 2044–2051). (Round 2 had read only the first ~270–350 lines.)
- **What it proves / defines:** The first instrumentation-based dynamic taint
  analysis for JavaScript. Instead of modifying a browser/engine (platform-
  specific, high maintenance) or boxing primitives in wrapper objects
  (DEXTERJS/Jang et al. style, high overhead), instrument source so each
  construct emits instructions for an abstract machine (a DSL embedded in
  JavaScript, 321 LOC). The instructions can run online on the same device or
  be transmitted and executed offline elsewhere (record on device, analyse on
  server — the Fig. 1 deployment matrix: original app / instrumented app /
  abstract-machine execution in production vs QA/testing). No boxing: taint
  tracked on primitives directly. Built on Jalangi2 (Samsung fork). ~4.5 KLOC.
  Evaluation: 22 NPM modules, 4 previously unreported injection vulns found,
  zero false positives on executed paths, overhead 3.17x–38.42x (avg 9.96x) —
  "significantly better" than the prior transformation-based technique (JEST:
  101–364x slower than original code).
- **Taint / source / sink / propagation model:**
  - **Taint values are sets of source locations** (each a filename + line
    number); `false` = the empty set. `binaryop('+')` computes the set union.
    A taint label therefore carries provenance — *where* the taint came from,
    not just that it is tainted.
  - **Instruction set (Fig. 8):** `push`/`pop`, `unaryop`/`binaryop`,
    `initvar`/`readvar`/`writevar`/`setvar`, `initproperty`/`readproperty`/
    `writeproperty`, `deleteop`. Abstract machine keeps a stack of taint
    values plus maps from variables and (object-id, property) pairs to taint
    values. Object identifiers (OIDs, e.g. `obj7`, `obj11`) come from
    Jalangi's shadow memory; variable instances are frame-qualified
    (e.g. `frame3:a`). Return values flow through a special variable
    `_ret_`; thrown exceptions through `_throw_`.
  - **Instruction generation (Table 1):** literals push `false` (code
    literals are never tainted); functions never tainted; `this` never
    tainted; variable/property reads push stored taint; assignments
    `writevar`/`writeproperty` without popping (so chained assignments
    propagate); function calls pop the callee taint then `readvar('_ret_')`.
    Arrays and objects handled uniformly (same instruction set); property
    access resolved at runtime to the exact index/property.
  - **Native models — four-part structure (§4):** for a native `f` taking a
    callback `g`: `pre` (emitted on call to `f`), `callbackpre` (just before
    `g` is entered), `callbackpost` (when `g` exits), `post` (on return from
    `f`). ~90 native models written (arrays, strings, functions, objects,
    Tizen APIs), each from the ECMAScript 5 spec. The `Array.prototype.reduce`
    model (Fig. 9) tracks taint (i) 2nd argument → accumulator `_accum_`,
    (ii) accumulator → callback's 1st arg, (iii) callback return → accumulator,
    (iv) accumulator → reduce's return. Only single-callback natives supported.
    A taint model is "generally much less work" than a full semantic model.
  - **Indirect sources (§2.7):** spec entry `{"name":
    "tizen.humanactivitymonitor.start", "direct": false}` means *all
    properties of arguments of callbacks passed to that function are tainted*
    when the runtime invokes them. Case study: Samsung Gear S2 watchface —
    heart-rate callback `updateHeartRate(hrmInfo)` (tainted `hrmInfo.heartRate`)
    vs `XMLHttpRequest.open` sink; the leak is constructed by changing the URL
    to `XML_ADDRESS+'?hr='+lastHeartRate`. Health data + internet permission
    in one app = exfiltration channel.
  - **eval (§3.3):** `eval` is a sink, AND code inside `eval` is instrumented
    normally as an additional script — taint flows *through* eval'd code are
    tracked, and all flows are reported, not just the first to reach a sink.
  - **Async callbacks (§3.3):** a mapping is kept between natives
    (`setTimeout`, Node `writeFile`, …) and the functions they call back
    asynchronously; instructions are emitted before/after the callback's
    execution. Async callbacks are taint edges, not invisible jumps.
  - **Getters/setters (§3.3):** modelled as function invocations (base object,
    arguments, return value per call semantics), not as plain property
    read/write. `apply`/`call` handled as invocations of the target with
    correct `this`/arguments/return modelling. `for-in` modelled as
    `readproperty(o, pi); writevar(v)` per iteration. Missing arguments bind
    to untainted `undefined` (dummy taint values pushed); extra arguments
    accessed via the `arguments` object. Exceptions: `writevar('_throw_')`
    on throw, `readvar('_throw_'); initvar(v)` on `catch(v)`.
  - **DOM APIs (§4):** DOM APIs modelled by intercepting each call and
    tracking taint in a *shadow representation* of the DOM — taint stored in
    DOM nodes and retrieved later in execution. Same abstraction for Tizen APIs.
  - **Implicit flows — explicitly NOT tracked (§7):** only data-flow taint is
    emitted. Tracking implicit flows would need branch enter/exit
    instructions (a small extension) plus tainting `length` when tainted
    values are written to an array. Future work also lists user-customisable
    propagation policies and user-specified sanitiser functions that erase
    taint.
  - **Evaluation method (§5):** test drivers per module with a payload
    (e.g. embedded `touch` command); a flow counts only if the injected
    command actually reaches `eval`/`exec`/`execSync`/`execFileSync`. Five
    modules deliberately included where no flow is possible (sink fed only by
    string literals in module source) to check for spurious reports — none.
    Subjects drawn from Staicu et al.'s SYNODE set plus nodesecurity.io
    advisories plus manual GitHub search; ES6 features manually refactored to
    ES5 (Jalangi limitation). Trace sizes 16 KB–2.3 MB, 30.57–112.99
    bytes/instruction, generated/generated-instruction ratio 1.06–1.63x,
    trace execution <0.3 s in all cases.
  - **Related-work yardsticks (§6):** JSFlow is ~2 orders of magnitude slower
    than a fully JITed engine and has no Node.js models; Jang et al. (Chrome
    AST rewriting, boxing/unboxing) did NOT implement taint for natives such
    as `Array.prototype.join`, causing false negatives; Chudnov & Naumann's
    JEST (whole-program boxing transformation, `with`, single-file
    consolidation, HTTP proxy for eval) runs 101–364x slower; Vogt et al. /
    Just et al. / Bichhawat et al. use local static analysis for implicit
    flows (e.g. writing a tainted element taints the whole array so `length`
    is tainted); CrowdFlow distributes tracking over a crowd of users.
- **PATTERN (new, → K-405):** Taint values as sets of source locations
  (file + line); binary operators compute set union; `false` = empty set.
  A label that carries provenance lets a report say *which* source each
  tainted character came from — for a `message` handler, that distinguishes
  "tainted by the URL fragment" from "tainted by postMessage data" inside
  one concatenated string. (Ichnaea §3.1, Fig. 8.)
- **PATTERN (new, → K-406):** Four-part native model for higher-order
  natives: `pre` (on call), `callbackpre` (before the callback is entered),
  `callbackpost` (on callback exit), `post` (on return). A native that
  invokes a callback interleaves its own operations with the callback's —
  a model with only pre/post silently drops the callback's taint edges.
  Model every higher-order sink/source (`addEventListener`, `setTimeout`,
  `Array.prototype.reduce/map/forEach`) in four parts. (Ichnaea §4, Fig. 9.)
- **PATTERN (new, → K-407):** `eval` is a sink AND its generated code is a
  fresh instrumented script: taint must be tracked *inside* eval'd code, and
  all flows reported, not just the first to reach a sink. An engine that
  treats `eval(x)` as a terminal sink misses flows that continue through the
  evaluated code. (Ichnaea §3.3.)
- **PATTERN (new, → K-408):** Async callbacks and exceptions are first-class
  taint edges: keep a native→async-callback mapping and emit instructions
  before/after the callback runs; route thrown values through a dedicated
  `_throw_` channel (`writevar` on throw, `readvar` + `initvar` on catch).
  A `message` handler that throws, or a `setTimeout` callback that forwards
  `event.data`, still carries taint. (Ichnaea §3.3.)
- **PATTERN (new, → K-409):** Getters/setters are function invocations for
  taint purposes, not property reads/writes — a property access can execute
  arbitrary code and move taint. Likewise `apply`/`call` are invocations of
  the target with modelled `this`/arguments/return. Audit property access on
  a `MessageEvent` (or any object) as a potential call. (Ichnaea §3.3.)
- **PATTERN (new, → K-410):** Native-model gaps cause false negatives: Jang
  et al. missed `Array.prototype.join` and therefore missed flows; hand-
  crafted native models are themselves a validity threat (spec drift,
  modelling errors → false positives/negatives). A taint engine is only as
  complete as its native models — list which natives are modelled and treat
  unmodelled natives as UNKNOWN, not clean. (Ichnaea §5.4, §6.)
- **PATTERN (new, → K-411):** DOM APIs need shadow modelling: taint is stored
  in DOM nodes and retrieved later in execution — a DOM node is a taint
  carrier across time, not just a sink at write time. `element.textContent =
  event.data` followed later by `element.innerHTML` read elsewhere is one
  flow through the DOM. (Ichnaea §4.)
- **PATTERN (new, → K-412):** Implicit flows are a declared gap, not an
  oversight: Ichnaea tracks data flow only; implicit flows would need
  branch enter/exit instructions plus tainting `array.length` when tainted
  values are written. When a tool says "no flow found", check whether it
  tracks implicit flows at all — a guard-dependent branch (`if
  (event.origin === X)`) is exactly where implicit-flow blindness bites.
  (Ichnaea §7.)
- **Duplicate:** abstract-machine trace as a shippable/replayable program =
  K-306/K-330; indirect sources (listener arguments as taint entry) =
  K-107/K-218/K-331 (the `"direct": false` spec form is a notation detail of
  the same pattern, noted here, not re-added); no-boxing advantage over
  DEXTERJS = K-324 context. Not re-added.

---

## 4. Jalangi (ESEC/FSE 2013) — FULL

- **Title:** Jalangi: A Selective Record-Replay and Dynamic Analysis Framework
  for JavaScript
- **Authors:** Koushik Sen, Swaroop Kalasapur, Tasneem G. Brutch, Simon Gibbs
  (UC Berkeley / Samsung Research America)
- **Year:** 2013 (ESEC/FSE 2013, pp. 488–498)
- **URL:** https://people.eecs.berkeley.edu/~ksen/papers/jalangi.pdf
- **Verification:** `FULL` — opened this session and read lines 0–1850 of 1850
  end to end (0–280, 280–742, 742–1278, 1278–1573, 1573–1850). (Round 2 had
  read only the first ~270–350 lines.)
- **What it proves / defines:** A framework for heavyweight dynamic analysis
  of JavaScript via two techniques: (1) selective record-replay — record and
  faithfully replay only a user-selected part of the program (e.g. `myapp.js`
  but not jQuery/Box2D); (2) shadow values + shadow execution — associate a
  shadow value with any value and update it on every operation. Browser- and
  engine-independent (selective source instrumentation; works even if some
  files are un-instrumented). Record on a resource-constrained device (mobile
  browser), replay + analyse on a desktop/cloud machine. Five analyses built
  on it: concolic testing (2,225 LOC), null/undefined-origin tracking (61 LOC),
  taint analysis (68 LOC), likely-type-inconsistency checker (543 LOC), object
  allocation profiler (174 LOC); condition coverage 47 LOC. Overhead: 26x
  recording, 30x replay on SunSpider (1.5–93x range) — 2–3x better than
  PinPlay, slightly worse than Valgrind. Concolic: 145x avg (max 613x, mostly
  SMT-solver time).
- **Taint / source / sink / propagation model:**
  - **Selective record-replay (§2.1):** record on the device where code runs
    (mobile browser / node), replay only instrumented sections on desktop.
    During recording everything executes (instrumented + un-instrumented +
    native); during replay only instrumented code executes — un-instrumented
    and native code never runs on annotated values (this is what makes shadow
    values sound: `array.pop()` on an annotated value would throw if native
    code ran on it).
  - **Shadow memory + divergence-only recording:** shadow memory is kept in
    sync with actual memory during instrumented execution; un-instrumented /
    native writes do NOT update it. On a load, if actual ≠ shadow, the value
    is recorded in a sparse JSON trace; otherwise the entry stays undefined
    and replay recomputes it. Result: average 6.52% of loads recorded (median
    0.73%); recording *every* load costs 300–1000x slowdown. Objects/functions
    are recorded by a unique numerical id stored in a hidden `*id*` field
    (`getRecord`); replay resolves ids through `objectMap`, creating mock
    empty objects/functions (with the recorded id) for objects that have no
    live counterpart — e.g. `document` is mocked with its recorded id and
    `document.URL` replayed from the trace.
  - **Dispatcher boundary (`enter` / `instrCall` / `replay`):** every call is
    replaced by `instrCall(f, …)`; `enter(v)` at the head of each instrumented
    function records the function value with `isFunCall=true`. In replay,
    `instrCall` runs `f` directly only if `f` is instrumented; otherwise it
    calls `replay()`, which invokes recorded instrumented functions in trace
    order. Replay starts by calling `replay()`, not the application entry
    point. Arguments are NOT recorded — they are synced inside the callee as
    they are read. **Event handlers and AJAX handlers appear as top-level
    function invocations in the trace** and are replayed in recorded order.
    (Directly relevant: a `message` event handler is invoked by the browser's
    event dispatcher — un-instrumented code calling instrumented code.)
  - **Shadow values (§2.2):** `AnnotatedValue {actual, shadow}` with
    projection functions `a(v)` (actual) / `s(v)` (shadow). All built-in
    operations are performed on actual values (`v1 op v2` → `a(v1) op a(v2)`,
    `v1[v2]` → `a(v1)[a(v2)]`); after each statement the analysis hook runs
    (`anlys.binary`, `.unary`, `.conditional`, `.getField`, `.putField`,
    `.call`, `.literal`) and may replace the result with a new annotated
    value — e.g. taint: if any operand is tainted, result is
    `AnnotatedValue(84, "tainted")`; concolic: shadow is a symbolic string
    like `"2x1 + 1"`. Shadow fields live in `v[field + "0"]` alongside the
    real field.
  - **Jalangi's own taint analysis (§4):** source = read of any field of any
    object that has *not previously been written by instrumented code*;
    sink = any read of a memory location that could change the control flow
    of the program. Taint rides the shadow value; propagation is per-operation
    (any tainted operand → tainted result).
  - **eval / exceptions / events (§4):** `eval(s)` → `eval(instrumentCode(s))`
    (runtime code re-instrumented on the fly); every function wrapped in
    try-catch-finally (re-throw in catch, analysis code in finally — analysis
    runs even when the function throws); uncaught exceptions from
    un-instrumented code are the one hard case. Trace-size optimisation: no
    literal values recorded; only return values of un-instrumented/native
    functions; no function value recorded when called from instrumented code.
  - **Fidelity check (§5.2):** record and replay memory-load sequences were
    compared and were exactly identical, same execution paths, on all
    evaluated programs (26 SunSpider + 5 Tizen web apps: annex, shopping
    list, scientific calculator, go, tenframe; record on Chrome 25, replay on
    node.js 0.8.14).
  - **Known limitations (§4):** fails to record if the engine disallows
    `arguments.callee` (whole script in strict mode); ES5 setter updates not
    handled; `with` not handled properly; implicit type conversion of
    externally created objects to primitives not tracked; `JSON.stringify`
    cannot accurately record a floating-point number (replay imprecision).
- **PATTERN (new, → K-413):** Divergence-only recording: record a memory load
  only when actual memory differs from shadow memory; everything else is
  recomputed in replay. Average 6.52% of loads recorded (median 0.73%) vs
  300–1000x slowdown for record-everything. A trace that records only
  divergences is both faithful and small. (Jalangi §2.1, §5.3.)
- **PATTERN (new, → K-414):** The dispatcher boundary: instrumented functions
  invoked from un-instrumented or native code — including the JavaScript
  event dispatcher — must be explicitly replayed from the trace
  (`enter`/`instrCall`/`replay`, `isFunCall` records); replay starts at
  `replay()`, not at the application entry point, and handler arguments are
  synced inside the callee as read. A `message` handler is precisely this
  shape: browser dispatcher (un-instrumented) → handler (instrumented).
  Model handler entry as a trace-driven invocation, not as a normal call.
  (Jalangi §2.1, §4.)
- **PATTERN (new, → K-415):** Mock objects keyed by recorded identity: objects
  created outside instrumented code (e.g. `document`) are replayed as mock
  empty objects/functions carrying the recorded unique id in a hidden `*id*`
  field, resolved through an `objectMap`. Identity survives replay by id, not
  by reference — an auditor replaying a `MessageEvent` must preserve the
  event/source identity the same way, or aliasing checks break. (Jalangi
  §2.1, Fig. 2, Fig. 7.)
- **PATTERN (new, → K-416):** Jalangi's taint definition: source = a read of a
  field never written by instrumented code; sink = any read of a memory
  location that could change control flow. Control-flow reads are sinks —
  a guard condition reading tainted data (`if (event.origin === X)`) is a
  sink in this model, not just code-evaluation sinks. (Jalangi §4.)
- **PATTERN (new, → K-417):** Runtime re-instrumentation + finally-guaranteed
  analysis: `eval(s)` becomes `eval(instrumentCode(s))`, and every function
  is wrapped try-catch-finally with the analysis hook in `finally` so it runs
  even when the function throws. A taint engine that skips eval'd code or
  skips the throw path has a hole at exactly the attacker-controlled edge.
  (Jalangi §4.)
- **Duplicate:** selective record-replay asymmetry = K-304/K-328; wrapper-based
  taint breaking at the native boundary (`array.pop()` throws) = K-305/K-329;
  shadow-value/AnnotatedValue mechanism = K-106 (stated briefly). Not re-added.

---

## 5. Lekies / Stock / Johns — "25 Million Flows Later" (ACM CCS 2013) — FULL

- **Title:** 25 Million Flows Later: Large-Scale Detection of DOM-based XSS
- **Authors:** Sebastian Lekies, Ben Stock, Martin Johns (SAP AG; Stock also
  FAU Erlangen-Nuremberg)
- **Year:** 2013 (ACM CCS 2013, pp. 1193–1204; DOI 10.1145/2508859.2516703)
- **URL:** https://hlextend.cysec1.de/papers/lekies2013flows.pdf
- **Verification:** `FULL` — opened this session and read lines 0–1359 of 1359
  end to end (0–286, 286–531, 531–886, 886–1162, 1162–1359). (Round 2 had
  read only the first ~270–350 lines.)
- **What it proves / defines:** A fully automated DOM-XSS detection +
  validation system built into a real browser (modified Chromium: taint-aware
  V8 + WebKit DOM), with context-sensitive exploit generation that reports
  zero false positives (validation = injected JS actually executed). Crawl:
  Alexa top 5000, shallow crawl, 504,275 pages, 4,358,031 URLs (8.64 frames
  per page), 24,474,306 flows, 181,238 test payloads, 69,987 confirmed
  executions → 6,167 unique vulnerabilities on 480 domains: 9.6% of the top
  5000 carry at least one DOM XSS. Victims included online banking sites, a
  popular social network, governmental domains, a large ISP running a bug
  bounty, and two well-known antivirus vendors.
- **Taint / source / sink / propagation model:**
  - **Byte-level labels (§4.1):** 1 byte per character: lower 4 bits = source
    id (14 sources: `location.*`, `window.name`, `document.referrer`,
    `postMessage` data, cookies, storage, …), lower 3 of the remaining 4 bits
    = encoding bits (`encodeURI` / `encodeURIComponent` / `escape` applied);
    benign character = lower 4 bits 0. Sink safety is the (source, encoding,
    sink-context) triple.
  - **Engine patching (§4.2–4.3):** V8 string type patched at the low level
    (taint bytes stored in the last part of allocated string memory; map
    bitmap abused to mark tainted strings; generated-code optimisations for
    string ops disabled; `substring`/`concat`/`charAt` etc. instrumented for
    propagation). WebKit: second array alongside the character array holds
    taint bytes; V8→WebKit string conversion propagates taint; the **HTML
    tokenizer was patched so taint survives parsing into tag names and
    attributes** of the generated tree (tainted data can be stored in the DOM
    — e.g. set an anchor's `href`, later use it in `document.write` — and
    still be tracked).
  - **Sink reporting (§4.4):** all DOM-XSS sinks (`document.write`,
    `innerHTML`, `eval`, …) call a reporting function on tainted input,
    gathering code location + taint + sink type, delivered to the user via a
    Chrome extension that injects the reporting function into the DOM.
  - **Sink contexts (§2):** HTML context (`document.write`, `innerHTML`,
    `insertAdjacentHTML`), JavaScript context (`eval`, `setTimeout`/
    `setInterval`, `script.text/textContent/innerText`, event-handler
    attributes), URL context (`img.src`, `iframe.src`, `object.data`,
    `a.href` — `javascript:`/`data:` if fully controlled; partial control
    still enables redirect/phishing and, per §6.5.1, code execution), other
    contexts (`document.cookie`, Web Storage, `postMessage`, `setAttribute`).
  - **Exploit anatomy (§5.1):** `exploit := breakOutSequence payload
    escapeSequence`. Only break-out and escape are context-specific. HTML:
    parse the string, classify the tainted node — TagNode (inside a tag /
    attribute name / attribute value), CommentNode, TextNode — and generate:
    TagNode BS = `[delimiter] > [closingTags]`; CommentNode BS =
    `--> [closingTags]`; TextNode BS = `[closingTags]`; special-semantics
    tags (iframe/script) get extra closing tags. JS context: parse the string
    into a syntax tree, extract tainted branches, traverse top-down adding a
    fixed closing sequence per node, always breaking out to the **top level**
    (never rely on another invocation or user interaction). Escape sequences:
    JS `//` comment-out; HTML close script + `<textarea>` to swallow the
    tail. Payload choice is sink-dependent: `document.write` executes an
    injected `<script>` immediately, but **`innerHTML` does not execute
    `<script>` — the payload must be an event handler** (`<img src="none…
    " onerror="…">`). A tainted string averages ~3 tainted substrings
    (→ ~3 injection points).
  - **Flow census (Table 1) — postMessage in both roles:**
    | sink \ source | URL | Cookie | referrer | window.name | postMessage | Web Storage | Total |
    | HTML sinks | 1,356,796 | 1,535,299 | 240,341 | 35,466 | **35,103** | 16,387 | 3,219,392 |
    | JS sinks | 22,962 | 359,962 | 511 | 617,743 | **448,311** | 279,383 | 1,728,872 |
    | URL sinks | 3,798,228 | 2,556,709 | 313,617 | 83,218 | 18,919 | 28,052 | 6,798,743 |
    | Cookie sink | 220,300 | 10,227,050 | 25,062 | 1,328,634 | 2,554 | 5,618 | 11,809,218 |
    | Web Storage sinks | 41,739 | 65,772 | 1,586 | 434 | 194 | 105,440 | 215,165 |
    | **postMessage sink** | **451,170** | **77,202** | **696** | **45,220** | **11,053** | **117,575** | **702,916** |
    | Total | 5,891,195 | 14,821,994 | 581,813 | 2,110,715 | **516,134** | 552,455 | 24,474,306 |
    postMessage as a source produced 516,134 flows — 448,311 of them into
    JavaScript sinks (the largest single postMessage column). postMessage as
    a sink received 702,916 flows (451,170 from URL alone). Flows outnumber
    analysed pages ~48.5x. Cookie←cookie alone is 10,227,050 flows.
  - **Validation funnel (§6.3–6.4):** 24,474,306 → C1 4,948,264 (sinks allowing
    direct JS execution; cookie/storage/attribute sinks excluded) → C2
    1,825,598 (immediately attacker-controllable sources; **second-order
    sources — cookies, Web Storage, and the postMessage API — excluded**,
    because exploiting them needs programmatic preconditions, i.e. attacker
    control of the sending page) → C3 313,794 (no / non-matching built-in
    escaping; correctly-escaped flows excluded) → C4 181,238 payloads
    (deduplicated per URL) → 69,987 executed (38.61% overall; 42.13% in
    Chromium; `location.search`/`document.referrer` payloads tested in IE 10
    because Chromium auto-encodes them: 38,329 + 5,083 exploits). Uniqueness
    = {domain, break-out sequence, code type, exact line+column} →
    8,163 unique exploits / 701 domains (incl. outside top 5000) → 6,167 /
    480 domains within the top 5000.
  - **Case studies (§6.5):** (1) JSONP + HTTP Parameter Pollution: tainted
    value inside `script.src` JSONP URL can inject a *second* `callback`
    parameter; the server reflects one of the two callbacks unencoded into
    the script; **encoding the tainted value does not protect — the callback
    parameter itself must be sanitised**; a jQuery callback was the recurring
    victim. (2) Broken URL parsing: developers trust browser auto-encoding
    (`location.search` auto-encoded by all browsers except IE;
    `location.pathname` by all) but extract with non-standard parsing that
    pulls unencoded parts back in — e.g. regex `/www\..*\.com/` on
    `location.href` (extracts everything between `www.` and `.com`, i.e. the
    whole URL incl. fragment), regex `[\\?&]foo=([^&#]*)` on `href`, and
    `location.href.split('?')[1].split('&')[x]` (last param contains the
    unencoded hash). (3) Persistent DOM XSS: user input → cookie / Web
    Storage sink → later `eval` (manually confirmed; excluded from automated
    generation). (4) `window.name`: >2M flows, mostly a programming error —
    a missing `var` (or a global-scope declaration) writes a local variable
    into `window.name`; the flow itself is usually benign-overwritten, but
    `window.name` is one of the few properties readable across domain
    boundaries, so sensitive data written there leaks to third parties.
  - **XSS Auditor (§6.6):** with Chromium's XSS Auditor enabled, 300 of 701
    domains were still exploitable. Three blind spots: JS sinks (`eval`)
    are invisible to the auditor (it lives in the HTML parser); remote
    script includes are not detected; JSONP vulns are not detected. No inline
    vulnerability passed the filter — but no obfuscation or filter-evasion
    tricks were attempted, and with ~3 injection points per string the
    Nikiforakis multi-injection bypass applies, so the numbers are a lower
    bound.
  - **Related work pointers (§7):** Son & Shmatikov [26], "The Postman Always
    Rings Twice: Attacking and Defending postMessage in HTML5 Websites"
    (NDSS 2013) — cited as the postMessage survey; DOMinator (first
    browser-based DOM-XSS taint tool, SpiderMonkey, function-tracking history
    instead of byte taint, no automated validation); FLAX (byte taint on
    program slices translated to JASIL, fuzzing-based validation, 40 apps).
    Also: 88.45% of Alexa top 10,000 include at least one remote cross-domain
    script (Nikiforakis et al., CCS 2012).
- **PATTERN (new, → K-418):** postMessage flow census (Lekies Table 1):
  postMessage as a source = 516,134 flows, 448,311 of them into JavaScript
  sinks; postMessage as a sink = 702,916 flows, 451,170 from URL sources.
  But postMessage-origin flows were EXCLUDED from automated exploit
  generation (criterion C2) because they need a programmatic precondition —
  attacker control of the sending page. A postMessage flow is therefore a
  *conditional* flow: report the sender precondition alongside the flow, or
  the count overstates exploitability. (Lekies §6.2–6.3, Table 1.)
- **PATTERN (new, → K-419):** Node-typed HTML breakout: classify the tainted
  node before generating a payload — TagNode `[delimiter] >
  [closingTags]`, CommentNode `--> [closingTags]`, TextNode `[closingTags]`
  (plus extra closing tags for special-semantics tags like iframe/script).
  A breakout sequence written for the wrong node type fails silently.
  (Lekies §5.2.1.) Related: K-301/K-325 (context-shaped confirmation) — this
  adds the concrete node taxonomy and formulas.
- **PATTERN (new, → K-420):** Sink-dependent payload: `<script>` injected via
  `document.write` executes immediately; the same string via `innerHTML`
  does NOT execute a script — the payload must be an event handler
  (`<img onerror>`). The sink's execution semantics decide the payload, not
  just the parse context. (Lekies §5.2.1.)
- **PATTERN (new, → K-421):** JSONP + HTTP Parameter Pollution: a tainted
  value inside a `script.src` URL can inject a second `callback` parameter
  that the server reflects unencoded into the script; encoding the tainted
  value does NOT protect — the callback parameter itself must be sanitised.
  Audit URL construction into script sources for parameter injection, not
  just for `javascript:` schemes. (Lekies §6.5.1.)
- **PATTERN (new, → K-422):** Broken URL parsing defeats auto-encoding:
  developers trust browser auto-encoding of `location.search` /
  `location.pathname`, then extract with non-standard parsing (regex on
  `location.href`, `split('?')[1]`) that pulls unencoded fragment parts back
  in. A hand-rolled URL parser is a source in its own right — audit the
  parser, not the property it reads. (Lekies §6.5.2.)
- **PATTERN (new, → K-423):** `window.name` missing-`var` leak: a missing
  `var` keyword (or global-scope declaration) writes a local variable into
  `window.name`, which is readable across domain boundaries — sensitive data
  written there leaks to third parties even when the flow is not exploitable
  as XSS. Audit `window.name` writes as information leaks, not only as XSS
  sources. (Lekies §6.5.4.) Related: K-333 (>2M flows) — this adds the
  mechanism and the cross-domain readability consequence.
- **PATTERN (new, → K-424):** XSS Auditor blindness: the auditor lives in the
  HTML parser, so it cannot see JavaScript sinks (`eval`), remote script
  includes, or JSONP flows — 300/701 domains stayed exploitable with it on.
  A browser filter is not a guard; never treat "auditor on" as mitigation
  for a JS-sink flow. (Lekies §6.6.)
- **PATTERN (new, → K-425):** Taint must survive the HTML tokenizer: when a
  tainted string is parsed into a DOM tree (`innerHTML`), taint must carry
  into tag names and attributes of the generated tree, or flows that pass
  through the DOM lose their taint at parse time. Any engine that tracks
  strings but not parsed trees has a hole at every `innerHTML` boundary.
  (Lekies §4.3.)
- **PATTERN (new, → K-426):** Report the validation funnel, not the raw flow
  count: 24,474,306 flows → 4,948,264 (direct-code-execution sinks) →
  1,825,598 (immediately attacker-controllable sources) → 313,794
  (unescaped/mis-escaped) → 181,238 payloads → 69,987 confirmed (38.6%).
  Each criterion (C1–C4) is a falsifiable filter; a flow count without the
  funnel overstates risk by ~350x. (Lekies §6.3–6.4.)
- **Duplicate:** 1 byte/char label (source id + encoding bits), sink safety as
  (source, encoding, sink-context) triple = K-108/K-308/K-332; exploit =
  breakOut + payload + escape = K-301/K-325 (form); `window.name` >2M flows
  + cookie/storage persistent sinks = K-333; postMessage as source/sink
  inventory = K-108 (source list). Not re-added.

---

## 6. DOMsday — Melicher et al. (NDSS 2018) — FULL

- **Title:** Riding out DOMsday: Toward Detecting and Preventing DOM
  Cross-Site Scripting
- **Authors:** William Melicher, Anupam Das, Mahmood Sharif, Lujo Bauer,
  Limin Jia (Carnegie Mellon University)
- **Year:** 2018 (NDSS 2018; DOI 10.14722/ndss.2018.23309)
- **URL:** https://plus-tau.github.io/files/ndss18-dom-xss.pdf
- **Verification:** `FULL` — opened this session and read lines 0–1681 of 1681
  end to end (0–265, 265–486, 486–709, 709–1091, 1091–1297, 1297–1544,
  1544–1681). (Round 2 had read only the first ~270–350 lines.)
- **What it proves / defines:** A replication + improvement of Lekies et al.
  (2013) four years later, on Alexa Top 10,000 (homepage + 5 random subpages;
  44,722 pages, 319,481 frames, summer 2017). Two contributions: (1) an
  improved confirmation methodology — inject into the *parameter* the code
  actually parses (Method B) instead of appending to the end of the URL
  (Method A) — finds **83% more vulnerabilities** (3,219 unique vs 1,754 with
  Method A alone; 45% only via key-value injection, 22% only via at-end,
  32% via both); (2) a measurement of DOM XSS prevalence and causes, plus
  the first evaluation of static-analysis tools against in-the-wild dynamic
  findings. Headline: DOM XSS is getting worse (92.6 flows/page vs 48.5 in
  2013; 0.04% of flows vulnerable vs 0.03%; 3.9% of pages vulnerable vs 1.2%),
  but less concentrated per domain than 2013 suggested (3.8% of domains vs
  9.6% — vulnerabilities are usually NOT in shared cross-page content).
  Taint browser released open source:
  https://github.com/wrmelicher/ChromiumTaintTracking
- **Taint / source / sink / propagation model:**
  - **Engine (§III-B):** updated Lekies Chromium: one taint byte per string
    byte (provenance + encoding bits). **Matching encode/decode pairs cancel
    each other** (encodeURIComponent then decodeURIComponent → no encoding
    recorded). **Multiple incompatible encodings get a single flag** (records
    *that* multiple encodings were used, not which or in what order) — 2% of
    flows overall, 716 unique flows potentially vulnerable (12% of
    potentially vulnerable flows) if included. **Taint is stored for string
    types only** — parsing a string to an integer and writing it back to a
    string removes all taint. Flow log records: taint type, tainted-byte
    locations, sink, stack trace (for post-hoc manual analysis and code-path
    examination).
  - **Sink list (Appendix VIII):** `document.write/writeln`; `src` of
    script/embed/iframe/img (assignment + `setAttribute`); anchor `href`
    (assignment + `setAttribute`); `eval`; script inner text; implicit
    string→function in `setTimeout`/`setInterval`; `innerHTML`/`outerHTML`/
    `insertAdjacentHTML`; `document.cookie`; `document.location`; `style`
    attribute (assignment + `setAttribute`); all event-handler attributes
    (assignment + `setAttribute`).
  - **Confirmation (§III-C):** Method A (append `#INJECT` to end of URL,
    Lekies) vs Method B (inject into the query parameter value whose bytes
    match the tainted bytes in the sink — captures client-side URL parsing
    for `?`, `&`, `=`). Confirmation payload is a **unique marker string
    `marker<>'"`** injected into the **fragment only** (never sent to the
    server), then searched for in sink logs — no valid HTML/JS is crafted,
    which avoids client/server filters (notoriously bypassable by humans) and
    keeps the test server-safe. 40 randomly sampled flagged flows were all
    manually confirmed exploitable (0 false positives in the sample).
  - **Flow census (Table I):** 4,140,873 flows. **Message (postMessage) is
    the largest single source row: 1,338,220 flows (32% of all flows)** —
    the paper states explicitly: "With the exception of message flows,
    URL-based sources account for the largest number of flows." Other source
    rows: URL hostname 826,797; URL 1,071,058; URL protocol 424,182; cookie
    518,641; referrer 185,717; storage 40,159; window.name 50,525. (Per-sink
    column alignment for the Message row is ambiguous in the extracted PDF
    text, so only the row total is asserted here.) Message flows carry an
    explicit exploitability caveat (§IV-A): to exploit a message flow the
    attacker must find a page whose code does not check the message origin
    AND send the message at the proper time. URL-source flows to JS/HTML
    sinks: 285,147 (7%); after encoding + Chromium natural-encoding filters:
    54,954 (1.33%); unique flows 5,217; unique vulnerabilities 3,219
    (0.08% of flows; 7.3% of pages; 364 domains; 4,668 vulnerable iframe
    URLs).
  - **Attribution (§IV-A):** 82% of unique vulnerabilities (2,645/3,219)
    execute inside iframes on advertising/analytics domains; 83% (2,681/
    3,219) in scripts hosted on advertising/analytics domains. Top 10
    domains hold 2,703 unique vulnerabilities; the worst single domain had
    ~1,987; remaining 354 domains hold 516. Top-level pages containing a
    vulnerable iframe: news/media 27.7%, entertainment 12.9%. Only 8.8%
    (282) of vulnerabilities had the script hosted on a different domain
    from the iframe it executed in — most DOM XSS is in developers' own
    (or locally hosted) scripts, not shared libraries; stack traces are
    mostly unique per bug (custom code, not buggy shared libraries).
    Ad-block simulation (adblockparser + EasyList): 2,039/3,219 (63%) of
    vulnerabilities would have been blocked.
  - **Static tools (§IV-B, Tables V–VI):** on 50 pages with known vulns —
    esflow detected **0%** (4 issues), ScanJS **8%** (2,700 issues), Burp
    Suite Pro **10%** (39 issues). False-positive rates on 50 random pages
    (20 findings sampled each): esflow 95%, ScanJS 100%, Burp 0%. Burp's
    proxy sees dynamically loaded scripts but not `eval`-generated code;
    esflow timed out (>1h) on 4/50 pages. Static and dynamic find
    qualitatively different bugs; the majority of static-only bugs were in
    code not executed on the crawled run. Improvement directions: track flows
    across function boundaries (20% of domain-sampled bugs), track flows
    through objects (tainted string as object key/value), analyse dynamically
    generated code (hybrid: analyse new code before it executes).
  - **Qualitative causes (§IV-C, Table VII):** by-domain sample (20 bugs):
    simple concatenation 8, simple-except-variable 4, spans multiple
    functions 8, custom templating 3, custom filtering 1, dynamically
    generated code 2. By-unique-bug sample: simple-except-variable 18
    dominates. Three bespoke HTML templating implementations failed to encode
    template values; a value inside a `<script>` tag needs encoding for the
    HTML parser AND then for the JavaScript parser. One custom filter removed
    all `<script>` tags but left event handlers (`<img src=x
    onerror='INJECTION'/>`) open. Two bugs involved `eval`-generated code
    invisible to static tools. No failed attempts at custom *encoding*
    functions were observed — "engineers were not aware that URLs could
    contain characters that could be used to inject markup."
  - **Coverage-gated reproduction (§IV-C):** one vulnerability reproduced
    only after realising the code ran only when screen width > 1,024 px;
    another ran on some page loads but not others. No clicking, form filling,
    or login was attempted — coverage limits are a stated limitation.
  - **Limitations (§V):** non-URL flows not confirmed at scale but observed:
    a cookie→HTML sink exploitable via a second URL→cookie flow on the same
    page (two-flow chain through a cookie); postMessage-API vulnerabilities
    reported in other work [33]; `document.location` sinks enable phishing
    (benign hostname in the clicked URL, redirect to a phishing site).
    Chromium encodes `location.search` automatically; Firefox URL-encodes
    characters after `#` while Chromium does not — exploits can be
    browser-specific.
  - **Defences that do not apply (§II-B):** server-side taint/static analysis
    cannot see client code; CSP adoption limited + frequently misconfigured;
    WAFs rely on regex pattern matching and DOM XSS may never reach the
    server; runtime taint defence needs browser changes and has high-
    variance performance cost. Stock et al. [34]: XSS Auditor fails on 73%
    of known DOM-XSS cases; blocking all partly-tainted HTML injection is
    infeasible, a heuristic policy is needed instead.
- **PATTERN (new, → K-427):** Message flows dominate the census: postMessage
  is the largest single source class (1,338,220 / 4,140,873 flows, 32%),
  ahead of every URL component — but each message flow carries two
  preconditions (no origin check in the receiver, message sent at the right
  time). The biggest source is also the most preconditioned; count message
  flows separately from directly-exploitable URL flows. (DOMsday Table I,
  §IV-A.)
- **PATTERN (new, → K-428):** Encoding bits are a stack, not a boolean:
  matching encode/decode pairs cancel (encodeURIComponent +
  decodeURIComponent = unencoded), and multiple incompatible encodings
  collapse to a single "multiple encodings" flag with the order lost — 2%
  of flows, 12% of potentially-vulnerable unique flows. A sink-safety check
  that reads a single encoding bit misjudges multi-encoded values.
  (DOMsday §III-B.)
- **PATTERN (new, → K-429):** Marker confirmation: inject a unique
  non-executable marker string (`marker<>'"`) into the URL fragment only
  and look for it in sink logs — confirmation without crafting valid
  HTML/JS and without anything reaching the server, so filters cannot
  interfere and the test is server-safe. A flow confirmed by marker
  presence is a candidate for full exploit synthesis, not yet a proven
  exploit — DOMsday validated 40/40 sampled marker hits manually.
  (DOMsday §III-C.)
- **PATTERN (new, → K-430):** Vulnerability concentration: 82–83% of DOM XSS
  lives in advertising/analytics iframes and scripts; the top 10 domains
  hold 2,703/3,219 unique vulns; an EasyList simulation blocks 63%.
  Audit third-party ad/analytics frames first — that is where the flows
  live — and note that most remaining vulns are in custom per-site code,
  not shared libraries. (DOMsday §IV-A.)
- **PATTERN (new, → K-431):** Double encoding in script context: a templated
  value inside a `<script>` tag must be encoded for the HTML parser AND
  then for the JavaScript parser; bespoke templating that encodes once (or
  not at all) fails. Audit template engines per context, including nested
  contexts. (DOMsday §IV-C, §VI-B.) Refines K-335.
- **PATTERN (new, → K-432):** Denylist filtering fails open: a custom filter
  that strips only `<script>` tags leaves event-handler injection
  (`<img onerror>`) wide open. A filter enumerating bad tags is not a guard;
  only a context-correct encoding or a parser-avoiding construction is.
  (DOMsday §IV-C.)
- **PATTERN (new, → K-433):** Execution-gated sinks: vulnerable code may run
  only when screen width > 1,024 px, or on some page loads and not others.
  A flow not reproduced in one run is not disproven — confirmation must
  vary viewport, timing, and interaction state. (DOMsday §IV-C.)
- **PATTERN (new, → K-434):** Two-flow chains through storage: a URL→cookie
  flow plus a cookie→HTML flow on the same page compose into one exploit
  via a single crafted URL. Audit chains across sinks on the same page, not
  just single flows. (DOMsday §V.) Related: K-120 (taint survives storage)
  — this adds the *composition* of two flows into one exploit.
- **PATTERN (new, → K-435):** Type-conversion taint kill: taint is stored for
  strings only; string→integer→string drops all taint. A parse boundary
  that converts types erases the label — treat it as a kill only if the
  parse is total and validated, otherwise as UNKNOWN. (DOMsday §III-B.)
- **Duplicate:** in-parameter injection finds 83% more vulns = K-334;
  hand-rolled templating as guard-only-if-context-encoded = K-335;
  static misses 90% of dynamic-found bugs yet finds bugs dynamic misses =
  K-336 (per-tool figures esflow 0%/95% FP, ScanJS 8%/100% FP, Burp 10%/0%
  FP are new detail recorded above, not a new pattern). Not re-added.

---

## 7. Melicher et al. 2021 — hybrid ML + taint tracking (WWW 2021) — FULL

- **Title:** Towards a Lightweight, Hybrid Approach for Detecting DOM XSS
  Vulnerabilities with Machine Learning
- **Authors:** William Melicher, Clement Fung, Lujo Bauer, Limin Jia
  (Carnegie Mellon University)
- **Year:** 2021 (The Web Conference 2021, WWW '21; DOI 10.1145/3442381.3450062)
- **URL:** https://users.ece.cmu.edu/~lbauer/papers/2021/www2021-dom-xss-dnn.pdf
- **Verification:** `FULL` — opened this session and read lines 0–1610 of 1610
  end to end (0–348, 348–669, 669–934, 934–1205, 1205–1487, 1487–1610).
  (Round 2 had read only the first ~270–350 lines.)
- **What it proves / defines:** A DNN classifier as a *pre-filter* for taint
  tracking (RQ1: yes) — but NOT as a standalone detector (RQ2: no).
  Crawl: Alexa top 10,000, 289,392 pages visited (410,000 attempted;
  robots.txt obeyed; 90 s wait after page-ready), 26 TB compressed logs →
  382 GB after dedup; 18+ billion JavaScript functions collected, 32M
  unconfirmed-vulnerability instances in ~180,000 distinct functions,
  4.5M confirmed instances in 2,326 distinct functions. Final model: 3-layer
  DNN [100, 50, 25], embedding 64, feature hashing into 2^18 buckets, 65 MB,
  inference 11 µs (GPU) / 17 µs (desktop CPU) / 34 µs (laptop CPU).
  Pre-filter: 97.5% of distinct functions classified non-vulnerable, 94.5%
  distinct recall of confirmed vulns, 3.43x cost cut (GPU + caching; 1.07x
  laptop uncached). Standalone: at 95% recall precision is 0.4%; at 75%
  precision recall is 19.4%; best compromise 57.8% precision at 50% recall.
  Datasets + models public: https://doi.org/10.1184/R1/13870256
- **Taint / source / sink / propagation model:**
  - **Two datasets (Fig. 1):** dataset #1 = unconfirmed vulnerabilities
    (taint tracking flags a sink called with seemingly unsanitised tainted
    args); dataset #2 = confirmed vulnerabilities (proof-of-concept exploit
    from DOMsday/Lekies heuristics succeeds). A function is labelled by the
    AST node of the stack frame closest to the bottom of the call stack; if
    any instance of a function is labelled vulnerable, ALL instances are
    (cross-function interactions may be needed on some pages only — flagged
    as "not safe in all contexts"). Labelling rule: encoding must match the
    sink context (e.g. `encodeURI` before `document.write` = safe); ad-hoc
    sanitisation (e.g. regex requiring a number) also neutralises a flow and
    is caught only at confirmation time.
  - **Class imbalance (§3.3, §4.2.4):** only 0.17% of functions are
    unconfirmed vulns, 0.024% confirmed (distinct-function rates 0.038% /
    0.0005%). Positive-label loss weight 100 is optimal (weight 1 → model
    never predicts vulnerable; weight 1,000 → no convergence). Frequent code
    is oversampled (repeated instances) rather than weighted during training
    (weighting destabilised training when a very common function appeared
    late in an epoch). Train/validation/test split 80/10/10 **by script**,
    so the model is tested on complete scripts it has never seen.
  - **Representation (§4.2):** function-level segmentation (scripts too
    large, fixed-semantic-distance windows too small); bag-of-words over
    parsed AST tokens (variable/method/property names, operations);
    feature hashing to 2^18 buckets (collisions accepted, mitigated by size).
    C-style program slicing does not transfer (cannot confidently identify
    key points in dynamic JS); gated graph neural networks were unstable and
    performed poorly on JS semantics; code2vec / tree convolutions explored.
  - **Runtime model (§6.1.1):** taint tracking alone adds 16.8% page-load
    time (top-50 Alexa sites); avg function execution 0.213 ms; confirmation
    costs ~2x execution (0.416 ms). `t_added = o_taint·t_func·n_func +
    2·p_conf·t_func·n_func`; with ML, only fraction `p_taint` of functions
    gets taint tracking, but if any function in a script is flagged, taint
    tracking is enabled for the whole script. Savings shrink as functions
    per script grow (scripts average 161 functions, median 2). Large-
    codebase use: 19B functions × 0.0358 ms = 7.8 days of taint tracking
    alone vs <1 day with the ML filter at 99.8% recall.
  - **Label noise (§6.2):** ground truth has no false positives (all 2,326
    confirmed vulns demonstrated on a PoC exploit) but has false negatives:
    taint misses unexecuted vulnerable functions. Of the model's 10 most
    confident false positives, 7 were in fact true positives mislabelled by
    the collection pipeline (unexecuted path, or content changed between the
    detection phase and the confirmation phase on highly dynamic sites).
    Reported performance is therefore a lower bound.
  - **Linear vs DNN (§5.1.4, §6.3):** at 50% recall of confirmed vulns,
    logistic regression precision 6.7% vs DNN 44.1%; unconfirmed 22.4% vs
    82.5%; linear precision collapses to ~0% above 90% recall. Top linear
    tokens: "write" 18.45, "eval" 10.43, hidden-iframe string 8.91,
    "innerHTML" 6.93. 60% of unique unconfirmed vulns contain "write", so a
    linear model is biased to flag any `document.write` use; the DNN learns
    a more nuanced relation (at 50% recall, 67% of linear true positives
    contain "write" vs 34.7% of DNN true positives). Long HTML string
    constants in code are also top tokens — copied libraries with a variable
    appended and written straight to the document.
  - **Unseen-function generalisation (§5.2.2):** after removing functions
    that exactly match a training function (48M distinct → 12M unseen),
    confirmed-vuln precision at 75% recall is 12.1% (all) vs 13.7% (unseen);
    unconfirmed 77.6% vs 52.6% — a 25-point drop, i.e. part of the headline
    performance is memorisation of frequent libraries.
  - **Threat model (§4.1):** poisoning/evasion attacks explicitly out of
    scope — poisoning would require compromising the Alexa top-10k crawl
    (assumed prohibitively expensive); evasion is irrelevant because the
    system detects *accidental* vulnerabilities in benign code, and an
    attacker who controls the site's code does not need to evade detection.
  - **Limitations (§3.4):** Chromium 57 (Aug 2016) — hash-encoding handling
    differs from current Chromium; ground truth covers only executed code.
- **PATTERN (new, → K-436):** The standalone-ML negative result: a DNN
  trained on confirmed DOM-XSS vulnerabilities, used alone, reaches 95%
  recall only at 0.4% precision, and 75% precision only at 19.4% recall
  (best compromise 57.8% precision / 50% recall). ML is a pre-filter for
  taint tracking, never a sole detector — any platform that lets a neural
  ranker decide a flow is building on a measured failure. (Melicher 2021
  §6.1.2.) Related: K-337 (pre-filter numbers) — this adds the standalone
  failure numbers.
- **PATTERN (new, → K-437):** Label-noise audit: 7 of the model's 10 most
  confident "false positives" were true positives mislabelled by taint
  ground truth (unexecuted paths; content drift between detection and
  confirmation phases). When a classifier disagrees with taint labels,
  re-examine the labels before counting errors — taint-labelled ground
  truth undercounts. (Melicher 2021 §6.2.) Related: K-338 (same direction,
  stated briefly) — this adds the 7/10 measurement and the two noise
  mechanisms.
- **PATTERN (new, → K-438):** Function-level segmentation + split-by-script:
  segment code by function (whole scripts too large, semantic-distance
  windows too small) and split train/test by *script*, testing only on
  wholly unseen scripts. Unseen-function precision drops sharply
  (unconfirmed 77.6% → 52.6% at 75% recall) — headline performance on
  memorised libraries overstates real performance. (Melicher 2021 §4.2,
  §5.2.2.)
- **PATTERN (new, → K-439):** Linear-model sink-name bias: the top linear
  tokens are sink names ("write" 18.45, "eval" 10.43, "innerHTML" 6.93);
  60% of unconfirmed vulns contain "write", so a linear model flags any
  `document.write` use. A token-weight model is a sink-name detector, not
  a flow analyser (linear 22.4% vs DNN 82.5% precision at 50% recall,
  unconfirmed). (Melicher 2021 §6.3.)
- **PATTERN (new, → K-440):** Class-imbalance calibration: confirmed vulns
  are 0.024% of functions; positive-label loss weight 100 is optimal
  (weight 1 → the model never predicts vulnerable; 1,000 → no
  convergence); oversample frequent code instead of weighting during
  training. A ranker trained on uncalibrated imbalanced data silently
  predicts "safe" everywhere. (Melicher 2021 §4.2.3–4.2.4.)
- **Duplicate:** DNN pre-filter 97.5% / 94.5% / 3.43x = K-337; taint-labelled
  ground truth undercounts (unexecuted functions) = K-338. Not re-added.

---

## 8. Shcherbakov, Balliu & Staicu 2023 — "Silent Spring" (USENIX Security 2023) — FULL

- **Title:** Silent Spring: Prototype Pollution Leads to Remote Code
  Execution in Node.js
- **Authors:** Mikhail Shcherbakov (KTH), Musard Balliu (KTH),
  Cristian-Alexandru Staicu (CISPA)
- **Year:** 2023 (USENIX Security '23; arXiv:2207.11171)
- **URL:** https://arxiv.org/pdf/2207.11171
- **Verification:** `FULL` — opened this session and read lines 0–1938 of
  1938 end to end (0–292, 292–572, 572–794, 794–1035, 1035–1321, 1321–1626,
  1626–1931). (Round 2 had read only the first ~270–350 lines.)
- **What it proves / defines:** Prototype pollution is not just DoS — it is
  a two-stage object-injection vulnerability (POIV) that ends in RCE when a
  "universal gadget" shipped with the runtime (or a dependency) reads a
  polluted property and passes it to an attack sink. Framework: (i)
  multi-label static taint analysis on CodeQL finds injection sinks;
  (ii) hybrid dynamic + static gadget detection finds 11 universal gadgets
  in Node.js 16.13.1 core; (iii) human-in-the-loop exploit generation.
  Results: 8 exploitable RCEs in 3 of 15 popular applications (NPM CLI,
  Parse Server, Rocket.Chat; CVE-2022-24760 among them). Benchmark: 100
  vulnerable NPM packages from Snyk; Priority queries (Any Functions)
  40% precision / 93% recall; General queries (Any Functions) 31% / 97%;
  ODGen on the same 100 packages: 87% precision / 33% recall (on its own
  19-library dataset ODGen 100% / 50% vs this work 95% / 95%).
  Artifacts: https://github.com/yuske/silent-spring (queries + gadgets at
  https://github.com/yuske/server-side-prototype-pollution).
- **Taint / source / sink / propagation model:**
  - **Two-stage POIV model (§2.1):** Stage 1 — pollute the root prototype
    (injection sink: `obj[prototype][property] = value`). Stage 2 — a
    gadget reads the polluted property and propagates it to an attack sink
    (`execSync`, `spawn`, `require`, `eval`, `new Function`, `vm.Script`).
    Analogy used by the authors: "the attacker loads the gun in stage
    one… letting someone else (a gadget) pull the trigger in stage two".
    Gadgets are code reuse at a finer granularity than deserialisation
    gadgets: polluting the prototype changes the dynamic type of many
    objects at once, activating otherwise-unused code paths; several
    properties can be polluted at once, chaining gadgets (property-
    oriented programming).
  - **Multi-label taint (§4.1):** two labels, `input` and `proto`, capture
    a temporal relationship. Parameters start `input`; propagation is
    standard taint until a property read uses a tainted property name
    (`obj[prototype]`), at which point the result's label flips to
    `proto` (the attacker now controls the prototype). Propagation
    continues until a property assignment whose receiver carries `proto`
    — that is the injection sink. The attacker need not control the
    property name or the value in the assignment, only the prototype.
    **Priority mode** additionally requires the property name and the
    assigned value to carry `input` (easier to exploit). Five analysis
    variants: entry-point detection + 2 priority + 2 general (× Exported
    Functions / Any Functions target sets). "Any Functions" (assume any
    function's arguments are attacker-controlled) overcomes static-
    analysis gaps from callbacks and dynamically generated code.
  - **Built-in modelling (§4.1, §5):** semantic models of built-ins are
    the key recall lever — `shift()`/`reduce`/`filter` (callbacks as
    arguments), `apply()`/`call()`/`bind()` (parameter passing), rest
    parameters and the `arguments` object, reflection calls. The authors
    iteratively fixed CodeQL's standard-library models against ground
    truth from known vulnerabilities to cut false negatives. False
    negatives that remain: sinks in code generated via `new Function()`
    (Templ8, total.js).
  - **Entry-point detection (§4.1):** rebuild the call graph; functions
    with no callers (outgoing edges only) are candidate application entry
    points; report code paths from them to the injection sink. Helps
    when tainted data arrives via external storage (DB) and the trigger
    is a separate external action.
  - **Gadget detection — hybrid (§4.2, §6.2):** (a) dynamic phase: parse
    Node.js source, extract all directly-accessed property names
    (18,741), install a getter on `Object.prototype` for each, invoke
    Node.js APIs with typical documented inputs (`spawn`, `require`,
    `vm.runInNewContext`) and log which properties are actually read
    from the prototype (10 / 11 / 16 candidate properties). (b) static
    phase: call-flow analysis (with aliases) from exported functions to
    the polluted property reads, then context-sensitive taint from the
    read to attack sinks — internal functions with no resolvable body
    are candidate sinks (conservative: all no-implementation functions).
    Multi-label again: for `obj.prop = value` with `value` labelled
    `polluted`, apply label `receiver` to `obj` and `polluted` to `prop`,
    because the object's full property set cannot be enumerated when it
    is passed to an attack sink. Static pass over Node.js `lib/`
    (70,493 LOC): 778 exported functions reach the property reads, 342
    flow into internal functions.
  - **Universal gadgets (Table 1, §6.2.3):** 11 gadgets in Node.js
    16.13.1. G1–G3: pollute `shell` (+ `env`, `input`) → command-
    execution APIs run an arbitrary command (precondition: the call site
    passes no `options` argument — `opts.env || process.env` falls back
    to the prototype). G4/G5/G10: pollute `main` → `require`/`import`
    of a package without a declared `main` loads an arbitrary file from
    disk (e.g. npm's own `scripts/changelog.js`, growl's `test.js`).
    G6/G11: pollute `exports` + property `1` → relative-path `require`
    resolves to an attacker location (destructuring
    `const {1: name, 2: expansion = ""} = StringPrototypeMatch(...)`
    in `lib/internal/modules/cjs/loader.js` reads the polluted `1`).
    G7: pollute `'=C:'` → path resolution to a different file (Windows).
    G8/G9: pollute `contextExtensions` → overwrite globals of a file /
    function compiled in a new context. Chaining: pollute `main` to load
    `changelog.js` (which calls `execSync`) + pollute `shell`/`env` with
    `NODE_OPTIONS="--inspect-brk=0.0.0.0:1337"` → reverse-shell debug
    port. Prevalence (top 10,000 most-depended-upon NPM packages):
    1,958 have no `main` entry (G4/G5/G10), 4,420 use relative paths in
    `require` (G6/G8/G11), 355 directly use a command-injection API
    (G1–G3) — an upper bound, since triggers must be reachable through
    the public interface and pollution must precede the trigger (often
    in the application's initialisation phase).
  - **Constant-argument safety broken (§6.2.3):** Staicu et al. (SYNODE)
    considered `execSync('echo "hi"')` with a literal argument safe;
    under prototype pollution it is not — polluting `shell` and `env`
    hijacks both the command and its environment even though the
    developer's argument is a constant.
  - **End-to-end exploits (§6.3):** 15 applications (top-14 by GitHub
    stars + NPM CLI, 713,648 LOC). 8 exploitable RCEs: NPM CLI (2, via
    `diffApply` in `parse-conflict-json` parsing `npm-shrinkwrap.json`
    even with `--ignore-scripts`, then `spawn` running git with
    `GIT_SSH_COMMAND` from polluted `env`), Parse Server (5, via
    `expandResultOnKeyPath` sanitiser — polluting
    `__proto__.evalFunctions` flips the BSON parser's
    `options['evalFunctions']` check so stored `functionString` is
    `eval`'d; a race condition orders the pollution request before the
    attack-sink request because a polluted prototype otherwise throws
    in the request handler), Rocket.Chat (1, LDAP sync payload).
    Manual triage cost: false positive ≈ 2.6 min, testing code ≈ 1.2
    min, non-server-side code ≈ 3.8 min; suspicious-case analysis
    dominates (Parse Server 3,220 min — mostly finding the race).
    Original CodeQL baseline queries found none of the NPM CLI / Parse
    Server exploitable pollutions.
  - **Recall-first tuning (§1, §6.1):** injection sinks are rare in
    real-world code, so the analysis is tuned for recall, not precision
    — "a motivated attacker can sieve through the manageable amount of
    false positives to find critical zero-day exploits… vulnerability
    detection tools tuned for offensive security can afford this luxury
    due to the high return on investment provided by a single true
    positive." General/Any: 31% precision but <10 FPs for 90% of
    benchmarks.
  - **Related work (§7):** cites PMForce (Steffens & Stock, CCS 2020)
    for postMessage handlers — not re-read here; round-4 candidate.
    Client-side prototype pollution (Kang et al., NDSS 2022, 1M sites)
    and hidden-property attacks (Xiao et al., USENIX 2021) are adjacent
    but distinct from the server-side gadget model.
- **PATTERN (new, → K-441):** Two-stage POIV / universal-gadget model:
  stage 1 pollutes the root prototype (injection sink); stage 2 a gadget
  in shipped code — the runtime, a dependency, or the app itself — reads
  the polluted property and carries it to an attack sink. A detector
  that only finds stage 1 (or only flags `eval`/`exec` call sites)
  misses the exploit; both halves and their ordering must be modelled.
  (Silent Spring §2.1, §4, §6.2.3.)
- **PATTERN (new, → K-442):** Temporal multi-label taint (input → proto
  flip): label `input` for attacker-controlled parameters; when a
  property read uses a tainted property name (`obj[prototype]`), the
  result's label changes to `proto`; a property assignment whose receiver
  carries `proto` is the injection sink. Single-label taint cannot
  express "the attacker now controls the prototype". (Silent Spring
  §4.1.)
- **PATTERN (new, → K-443):** Priority vs general injection sinks, and
  recall-first tuning for rare sinks: a general sink needs only a tainted
  receiver; a priority sink needs tainted receiver + tainted property
  name + tainted value. Because injection sinks are rare, tune for
  recall (31% precision / 97% recall, <10 FPs in 90% of cases is
  workable) rather than precision. (Silent Spring §4.1, §6.1.)
- **PATTERN (new, → K-444):** Hybrid universal-gadget detection: dynamic
  phase installs getters on `Object.prototype` for every property name
  extracted from the target codebase (18,741 names) and exercises APIs
  with typical inputs to learn which properties are actually read from
  the prototype; static phase then traces property-read → attack sink,
  treating internal functions with no resolvable body as candidate
  sinks. (Silent Spring §4.2, §6.2.1–6.2.2.)
- **PATTERN (new, → K-445):** Receiver label for polluted-object
  propagation: for `obj.prop = value` with `value` labelled `polluted`,
  label the receiver `obj` as `receiver` and `prop` as `polluted` — the
  object's full property set cannot be enumerated when it is passed to
  an attack sink, so the receiver itself must carry the taint.
  (Silent Spring §4.2.)
- **PATTERN (new, → K-446):** Prototype pollution breaks constant-
  argument safety: a call site with a string-literal argument to
  `execSync` is still exploitable if `shell`/`env` are polluted, because
  an absent `options` argument falls back to prototype lookup
  (`opts.env || process.env`). "Constant argument ⇒ safe" assumptions
  fail under prototype pollution. (Silent Spring §6.2.3.)
- **PATTERN (new, → K-447):** Gadget chaining (property-oriented
  programming): pollute `main` to load an arbitrary shipped file that
  itself calls a command-execution API, combined with `shell`/`env`
  pollution — two weak gadgets compose into RCE. Also: `exports` +
  numeric property `1` confuses `require` path resolution via a
  destructuring read. Gadgets compose; report combinations, not only
  single gadgets. (Silent Spring §6.2.3.)
- **PATTERN (new, → K-448):** Injection-then-trigger ordering as an
  exploit constraint: the polluted property may break the application
  workflow (Parse Server's handler throws on a polluted prototype), so
  the exploit must order the injection sink before the attack sink — in
  that case via a race condition (delay the attack-sink request in the
  DB while the pollution request lands). A detector should model the
  ordering precondition, not just reachability. (Silent Spring §6.3.1.)
- **PATTERN (new, → K-449):** Entry-point detection via call-graph
  roots: functions with no callers (outgoing edges only) are candidate
  application entry points; report code paths from them to the injection
  sink. Needed when tainted data arrives via external storage and the
  trigger is a separate external action. (Silent Spring §4.1.)
- **Duplicate / related:** Staicu's earlier SYNODE work and prototype-
  pollution detection generally are covered by K-339/K-341; this entry
  adds only the Silent Spring specifics above (universal gadgets,
  two-stage POIV, recall-first tuning, hybrid gadget detection).
- **Duplicate (merge-time check 2026-12-08):** proposed K-441 (two-stage
  POIV / universal-gadget model) restates K-339 (two-stage chain) +
  K-340 (universal gadgets, 11 in Node core) — NOT added to
  knowledge.json. K-442–K-449 added.

---

## 9. Staicu, Torp, Schäfer, Møller & Pradel 2020 — Taser (ICSE 2020) — FULL

- **Title:** Extracting Taint Specifications for JavaScript Libraries
- **Authors:** Cristian-Alexandru Staicu, Martin Toldam Torp, Max Schäfer,
  Anders Møller, Michael Pradel
- **Year:** 2020 (ICSE '20; DOI 10.1145/3377811.3380390)
- **URL:** http://software-lab.org/publications/icse2020_Taser.pdf
- **Verification:** `FULL` — opened this session and read lines 0–1613 of
  1613 end to end (0–293, 293–595, 595–936, 936–1190, 1190–1460, 1460–1613).
- **What it proves / defines:** Taint specifications for third-party
  libraries — the summaries a modular static analysis needs instead of
  re-analysing library code — can be inferred automatically by dynamic
  analysis over libraries' clients' test suites, using membranes and
  access paths. Tool "Taser" (built on NodeProf): 7,840 propagation
  summaries + 146 additional sinks spanning 1,393 npm modules (2,300
  modules analysed, from 751 top-1,000 most-depended-upon packages, driven
  by 15,892 clients' test suites; 5,707 clients created at least one
  tainted value; avg 112 s per client, 302 s per inferred spec).
  Integrated into LGTM's commercial static analysis, the specs produced
  136 new alerts (24/30 sampled were true flows; 5 of 6 FPs were static-
  analysis imprecision, 1 a spurious Taser sink). 35% of summaries involve
  complex flows previous approaches could not express (595 instantiated
  objects, 1,467 callbacks, 1,578 nested API calls). Only 12 sinks + 40
  propagations overlapped LGTM's existing manual models — the rest was
  new coverage. Data + tool: http://brics.dk/taser/
- **Taint / source / sink / propagation model:**
  - **Three spec kinds (§3):** (1) propagation summaries — taint may flow
    from an entry point to an exit point of a library; (2) additional
    sinks — an entry point whose value reaches a *known* sink inside the
    library is itself a sink for the client (e.g. rimraf's parameter 0
    reaches `fs.rmdir`, so `(parameter 0 (root rimraf))` is a path-
    injection sink); (3) additional sources — a known source inside the
    library reaches an exit point (e.g. TCP data delivered to a callback
    parameter). The prototype extracts only (1) and (2); additional
    sources are rarer in npm vulnerability reports.
  - **Access paths (§3.1):** an S-expression read innermost-outwards:
    `ap ::= (root <uri>) | (member <name> <ap>) | (parameter <i> <ap>) |
    (return <ap>) | (instance <ap>)`. E.g.
    `(parameter 0 (member forIn (root lodash)))` is both the client's
    exit point and the library's entry point — the entry/exit duality is
    captured by the term **contact point**. Wildcard `(member * <ap>)`
    refers to *every* property of an object, for reflective patterns
    (`for (prop in obj)`); callback flows are expressed by treating a
    parameter as a function, e.g. lodash `forIn`:
    `(member * (parameter 0 (member forIn (root lodash))))` →
    `(parameter 0 (parameter 1 (member forIn (root lodash))))`. Factory
    methods are expressed via chained `(return …)` paths (an object
    returned by the export, whose `lpad` method is itself an entry point).
  - **Membranes (§4.1):** a membrane is a set of contact points
    interposed between a library and its clients, initialised with the
    library's exported value `⟨v, (root ℓ), ENTRY⟩`; every value passing
    through a contact point gets a new contact point, with the access path
    derived from the operation (property access, argument, return,
    construction) and the direction flipping for values passed *as
    arguments* to a method in the membrane (a callback passed into a
    library is an exit point of the library). Implemented with ES6
    proxies; traps perform taint operations pre/post: entry taints the
    value with a unique id per entry point; exit checks taint and then
    **untaints** (declassifies) it, so specs describe the library only,
    not the client. Property access on a tainted value creates a new
    tainted value `(member p t)`; if the property name is itself tainted,
    propagate `(member * t)` (generic access).
  - **Multi-module analysis (§4.2):** one membrane per module; a value
    entering module M gets taint `m1`, entering dependency L gets `l2`,
    so a sink reached through L yields two additional sinks (M's and L's
    entry points). Taints are removed at a module's exit points, so a
    tainted value can only live inside its module or its transitive
    dependencies.
  - **Plugins (§4.3):** direct dependencies (required verbatim in the
    module's source) are part of the module; plugins (injected by the
    client through the membrane, e.g. `body-parser` passed to
    `express().use()`) are NOT — the taint is declassified at the plugin
    boundary, and flows through a plugin yield three specs (M4→M6,
    M5→M7, P1→P2) rather than one plugin-conditional spec. Specs must be
    widely applicable, not conditional on a particular plugin being loaded.
  - **Sanitizers (§6):** limited support — any flow through a function or
    module whose name or dynamic access path contains "escape" or
    "sanitize" is declassified.
  - **Known sinks (§6):** 40 methods of built-in JS APIs as starting
    sinks, covering command injection, code injection, directory
    traversal, regex injection, NoSQL injection.
  - **Uses of specs (§5):** (a) feed a modular static analysis (LGTM);
    (b) documentation / contract — who is responsible for sanitising
    input at each entry point; (c) **regression analysis** — a newly
    appearing spec for a new library version (e.g. a new additional
    sink) should be treated as an API change and alert developer and
    clients; (d) precision for coarse-grained audit tools — instead of
    npm audit warning every dependent of a vulnerable module, warn only
    when user-controlled (non-constant) values can reach the vulnerable
    entry point (e.g. printer module advisory 27: only the `printer`
    member of `printDirect`'s parameter-0 object is the sink).
  - **Limitations (§7.1):** dynamic analysis sees only executed code —
    adequate test coverage is essential; analysing several clients of a
    library raises the chance of observing realistic uses. Implicit flows
    are ignored (shown to have limited value for server-side integrity
    issues). Additional sinks were found in only 11 of 24 known-
    vulnerable packages tested with benign inputs (missing sources and
    insufficient array modelling are the gaps).
- **PATTERN (new, → K-450):** Membrane-based spec extraction: interpose
  ES6-proxy membranes at every library/client boundary; every value
  crossing gets a contact point ⟨value, access path, direction⟩; entry
  points taint with a unique per-entry-point id, exit points check taint
  and then declassify, so inferred specs describe the library only.
  (Taser §4.1.)
- **PATTERN (new, → K-451):** Access-path spec language for contact
  points: `ap ::= (root uri) | (member name ap) | (parameter i ap) |
  (return ap) | (instance ap)`, with wildcard `(member * ap)` for
  reflective property iteration and callback flows expressed by treating
  a parameter as a function. A client exit point and its library entry
  point are the same contact point. (Taser §3.1–3.2.)
- **PATTERN (new, → K-452):** Three spec kinds, two extractable: (1)
  propagation summaries (entry → exit), (2) additional sinks (entry →
  known sink inside the library), (3) additional sources (known source
  → exit). The prototype extracts (1) and (2) only; additional sources
  are rarer in npm vulnerability reports. (Taser §3.3.)
- **PATTERN (new, → K-453):** Plugin vs direct-dependency membranes:
  direct dependencies are part of the module; plugins injected by the
  client through the membrane are not — taint is declassified at the
  plugin boundary, and specs must not be conditional on a particular
  plugin being loaded. (Taser §4.3.)
- **PATTERN (new, → K-454):** Spec-as-regression: a newly appearing taint
  specification for a new library version (e.g. a new additional sink)
  is an API change — alert the library developer and its clients.
  (Taser §5.)
- **PATTERN (new, → K-455):** Entry-point-aware audit precision: a
  dependency audit (npm audit style) warns every dependent regardless of
  use; with entry-point specs, warn only when user-controlled,
  non-constant values can reach the vulnerable entry point. "Depends on
  a vulnerable library" ≠ "uses it unsafely". (Taser §7.2.)
- **PATTERN (new, → K-456):** Dynamic spec-extraction coverage rule:
  only executed code is observed, so adequate test coverage is essential;
  analysing several clients of a library raises the chance of observing
  realistic uses. Implicit flows are ignored for server-side integrity
  (limited value there). (Taser §7.1.)
- **Duplicate / related:** Staicu's SYNODE and prototype-pollution work
  are covered by K-339/K-341; this entry adds only the Taser-specific
  membrane / access-path / spec-extraction patterns above. **Check at
  merge time:** grep knowledge.json for "Taser"/"membrane"/"access path"
  before writing K-450–K-456 — if any of these patterns is already
  present, record it as a duplicate instead of adding it.
- **Duplicate (merge-time check 2026-12-08):** the check found K-341
  already covers membrane-based spec extraction ("Taint-spec mining via
  dynamic access paths + per-module membranes: 146 sinks, 7,840
  propagations, 1,393 modules"), so proposed K-450 was NOT added to
  knowledge.json. K-451–K-456 added.

---

## 10. Boussaha et al. 2024 — FP-tracer (PoPETs 2024) — FULL

- **Title:** FP-tracer: Fine-grained Browser Fingerprinting Detection via
  Taint-tracking and Entropy-based Thresholds
- **Authors:** Soumaya Boussaha, Lukas Hock, Miguel Bermejo, Angel Cuevas
  Rumin, Rubén Cuevas Rumin, David Klein, Martin Johns, Luca Compagna,
  Daniele Antonioli, Thomas Barber
- **Year:** 2024 (Proceedings on Privacy Enhancing Technologies 2024(3),
  540–560; DOI 10.56553/popets-2024-0092)
- **URL:** https://www.ias.tu-bs.de/publications/fp-tracer-pets-2024.pdf
  (alternate host; the proceedings PDF host failed to resolve in round 2)
- **Verification:** `FULL` — opened this session and read lines 0–2446 of
  2446 end to end (0–315, 315–671, 671–967, 967–1311, 1311–1615, 1615–1829,
  1829–2208, 2208–2446). (Round 2 had read only the PoPETs proceedings
  page in full; the PDF itself was unread.)
- **What it proves / defines:** Browser fingerprinting detection needs
  (a) fine-grained taint tracking from attribute sources to exfiltration
  sinks (so obfuscated/hashed aggregates are still caught) and (b)
  joint-entropy classification instead of binary attribute counting.
  Implementation: Foxhound (taint-aware Firefox fork, v96.0.3) extended
  with numeric taint, multi-source label sets, 62 sources and 25 sinks
  (auto-instrumented via WebIDL codegen), embedded in a Playwright
  crawler. Crawl: Tranco Top 100K, 31 Mar–18 Apr 2023, 12 workers,
  80,618 domains visited; 269,784 fingerprinting flows, 15,239 unique
  attribute combinations, 6.8M tainted strings, 7.4M transmitted
  attributes; overhead 11±1% vs unmodified Firefox. Classification from
  a real-user dataset (~86k desktop fingerprints via ad campaigns,
  Feb–Jun 2022 / May 2023 / Sep 2023): six bands by normalised joint
  entropy (Jenks natural breaks; K-means nearly identical) — No Activity,
  Negligible (Hn 0–0.442), Low (0.442–0.596, 59% of domains), Medium
  (0.597–0.705, 31%), High (0.705–0.832, 61%), Very High (0.832–0.989,
  8%; mean anonymity set 2.6 users). Findings: third-party fingerprinting
  ~5x more likely than first-party at high levels; only 47% of Very High
  attributes transmitted in plaintext (53% obfuscated); 38% of Very High
  vectors involve ≥2 domains (collaborative fingerprinting, up to 7);
  consent banners do not stop severe fingerprinting (Very High +1.05%
  after Accept All, +0.09% after Reject All). Artifacts:
  https://github.com/soumboussaha/FP-tracer
- **Taint / source / sink / propagation model:**
  - **Character-level labels (§4.2):** object-level taint (one label per
    JS object, as in FPFlow) over-taints — e.g. an array of strings with
    one tainted element, serialised with `join` and split back, taints
    every element. FP-tracer stores distinct taint labels per character
    of a string instance, preserved through concatenation/splitting, so
    the sink log records exactly which character ranges are tainted and
    how attributes were manipulated or obfuscated before transmission
    (e.g. the last 32 chars of a URL are the MD5 of
    `userAgent + (width × height)`).
  - **Multi-source label sets + numeric taint (§4.2, §5.1):** labels are
    sets of sources `M = {s1…sn}`; arithmetic ops propagate the union
    (`M = M1 ∪ M2`), unary ops copy. Numbers need taint too — screen
    width/height are numeric — so Foxhound gains a `TaintableNumber`
    built-in (Number object + second internal slot for taint) and the
    interpreter propagates taint through arithmetic/binary ops and
    string↔number conversions (`toString`, `parseInt`).
  - **Source labels carry provenance (§4.2, §5.1):** each source instance
    records API name + location (script URL, line, position) + function
    name, so the log pinpoints where each attribute was accessed. Three
    roles are logged per flow: source script(s), sink script, and
    destination domain — which is what makes first- vs third-party
    attribution and collaborative-fingerprinting detection possible.
  - **Sources/sinks (Tables 8–10):** 62 sources (AudioContext
    baseLatency/currentTime/outputLatency/sampleRate, AudioNode
    channelCount/maxChannelCount/numberOfInputs/numberOfOutputs,
    Navigator userAgent/platform/language/languages/hardwareConcurrency/
    maxTouchPoints/doNotTrack/deviceMemory/product/vendor/oscpu/appName/
    appVersion/buildID, Screen width/height/availWidth/availHeight/
    colorDepth/pixelDepth, VisualViewport, WebGL getParameter/
    precision/rangeMax/rangeMin, Window devicePixelRatio/innerHeight/
    innerWidth/outerHeight/outerWidth/screenX/screenY/scrollX/scrollY,
    History.length, HTMLElement offsetWidth/offsetHeight, Storage
    quota/usage, Permissions state, WorkerNavigator). 25 sinks: fetch
    URL/body/headers, XHR URL/username/password/body/headers, `src`
    attributes (audio/embed/iframe/img/input/script/source/track/video),
    `data` attributes (object), `document.cookie` (set), `sendBeacon`
    URL/body, WebSocket URL/data. **Note:** `window.postMessage()` is
    listed as a sink only in Sjösten et al. [51] (EssentialFP), NOT in
    FP-tracer — "Comms between windows". A postMessage exfiltration
    channel for fingerprinting data is therefore a known gap in
    FP-tracer's sink set.
  - **Joint-entropy classification (§4.3, §5.3):** for attributes
    X1…Xn sent to one destination, compute joint Shannon entropy
    H(X1…Xn) from a real-user probability dataset; thresholds from
    Jenks natural breaks. Attribute *count* is a poor metric: entropy
    flattens after ~7 attributes; 6 well-chosen attributes beat 25
    poorly chosen ones (e.g. six Navigator attributes together have
    lower entropy than `userAgent` alone; `userAgent + storageEstimate`
    Hn 0.907 Very High vs `userAgent` alone 0.565 Low). Correlations
    matter (screen.width × screen.height are correlated via monitor
    constraints) — joint entropy accounts for them, per-attribute
    entropy does not.
  - **Aggregation/obfuscation (§6.6, A.2):** 95% of transmitted substrings
    carry a single attribute; of those, 85% plaintext overall but only
    47% in Very High (6.4% encoded, rest custom hashing/encoding/
    combination — e.g. bizible.com hashes `width + "x" + height`;
    Snapchat seeds an Alea-like PRNG with attributes to mint a UUID
    sent via `iframe.src`; HubSpot joins 19 attributes and MurmurHash3s
    them into `img.src`; Piano Analytics SHA1s 5 attributes into an XHR
    body; FingerprintJS MurmurHashes 10 attributes). 5% of strings carry
    ≥2 attributes (aggregation, e.g. `width × height`); 30% of those
    values are constant per (attribute-combination, script-domain) —
    i.e. usable as cross-site identifiers. Bot-protection services
    obfuscate hardest: Cheq sends fingerprints to random-looking domains
    (e.g. `superpointlesshamsters.com`); Imperva serves scripts from
    the first-party domain under randomised 48-char hyphenated paths.
  - **Collaborative fingerprinting (§6.7):** scripts from several domains
    contribute attributes to one destination vector — 38.34% of High-
    entropy vectors involve >1 domain; extreme case 7 domains to one
    destination (baidu.com received a 7-attribute vector, Hn 0.85,
    assembled from baidu.com's 4 attributes + bdstatic.com's 3;
    globo.com Hn 0.9 from chartbeat.com + insurads.com + userAgent
    collected by both).
  - **Why prior methods fail (§4.1, §8):** API monitoring detects
    access, not exfiltration (false positives); traffic matching cannot
    see encoded/encrypted/hashed attributes (>50% FN on severe
    fingerprinting); script-name/domain lists miss new or obfuscated
    scripts; ML classifiers trained on known fingerprinting scripts
    miss novel methods; binary "≥1 attribute ⇒ fingerprinter" is too
    coarse (10% vs 70% prevalence discrepancy across studies).
  - **Consent (§7.3):** secondary crawl of 4,860 bannered domains with
    Consent-O-Matic (baseline / Accept All / Reject All). Accept All:
    Low +18.50%, Medium +13.04%, High +20.14%, Very High +1.05%.
    Reject All: Low +4.61%, Medium +2.31%, High +2.91%, Very High
    +0.09%. Baseline already high; severe fingerprinting ignores
    consent either way.
  - **Limitations (§7.4):** explicit flows only — no implicit-flow
    tainting (overhead; Staicu et al. found implicit flows of limited
    value for security vulns, though the authors note the claim may not
    transfer to fingerprinting); no WebAssembly flows; results are a
    lower bound (dynamic detection only sees executed code; some APIs
    unsupported in Firefox). Crawl method (§5.2): home page 20 s with
    mid-point scroll, revisit home, then 3 random subpages 10 s each,
    `about:blank` + 5 s between pages to separate measurements.
- **PATTERN (new, → K-457):** Character-level taint labels: store a
  distinct taint label per character of a string; object-level taint
  over-taints (join/split spreads one tainted element to all). Character
  granularity also reveals exactly which sink-string ranges are tainted
  and how attributes were aggregated/obfuscated. (FP-tracer §4.2.)
- **PATTERN (new, → K-458):** Multi-source label sets + numeric taint:
  labels are sets of sources, unioned on arithmetic ops; numbers need
  taint too (a `TaintableNumber` with a second internal slot), since
  fingerprinting attributes are often numeric (screen dimensions) and
  aggregates are arithmetic. String-only taint misses numeric flows.
  (FP-tracer §4.2, §5.1.)
- **PATTERN (new, → K-459):** Source labels carry provenance: API name +
  script URL + line + position + function name per source instance, and
  log source script(s), sink script, and destination domain per flow.
  That is what enables first- vs third-party attribution and
  collaborative-fingerprinting detection. (FP-tracer §4.2, §5.1.)
- **PATTERN (new, → K-460):** Joint-entropy classification, not attribute
  counting: entropy flattens after ~7 attributes; 6 well-chosen
  attributes can out-identify 25 poorly chosen ones; correlations
  between attributes (width × height) must be counted once. Classify by
  joint entropy thresholds (Jenks natural breaks) from a real-user
  dataset. (FP-tracer §4.3, §5.3, §6.2.)
- **PATTERN (new, → K-461):** Fingerprinting is not binary: the 10% vs
  70% prevalence discrepancy across studies is a threshold artefact
  (≥Low = 75% of domains; Very High = 8%). Report severity bands, not a
  boolean. (FP-tracer §6.2–6.3.)
- **PATTERN (new, → K-462):** Collaborative fingerprinting: several
  scripts from different domains can contribute attributes to a single
  destination vector (38% of Very High vectors involve ≥2 domains, up
  to 7). Per-script analysis misses the combined vector; aggregate by
  destination. (FP-tracer §6.7.)
- **PATTERN (new, → K-463):** Obfuscation defeats traffic monitoring:
  only 47% of Very High attributes are transmitted in plaintext, so
  traffic-matching has >50% false negatives on severe fingerprinting.
  Taint survives hashing/encoding because labels propagate through the
  transform. (FP-tracer §6.6, §8.)
- **PATTERN (new, → K-464):** API-access monitoring ≠ exfiltration:
  detecting that an attribute was accessed does not prove it was sent
  to a server; without tracking to a sink, access monitoring yields
  false positives. (FP-tracer §4.1, §8.)
- **PATTERN (new, → K-465):** Consent banners do not stop severe
  fingerprinting: Very High activity rises +1.05% after Accept All and
  +0.09% after Reject All — the worst actors ignore consent either way;
  the baseline is already high before any interaction. (FP-tracer §7.3.)
- **PATTERN (new, → K-466):** WebIDL-codegen instrumentation: add a
  custom `Taint` attribute to the WebIDL property and the browser's C++
  taint instrumentation is auto-generated — the scalable way to add
  sources/sinks to an instrumented engine. (FP-tracer §5.1.)
- **Duplicate / related:** FP-tracer was UNVERIFIED in round 2 (PDF host
  failed to resolve); no prior K item covers it. K-343 (SWIPE) is a
  different paper. Note for the platform: `window.postMessage()` as an
  exfiltration sink is a gap in FP-tracer's sink set (only EssentialFP
  lists it) — a postMessage-aware detector closes it.

---

## 11. Sabino et al. 2026 — SWIPE (NDSS 2026) — FULL

- **Title:** DOM-XSS Detection via Webpage Interaction Fuzzing and URL
  Component Synthesis
- **Authors:** Nuno Sabino, Darion Cassel, Rui Abreu, Pedro Adão, Lujo
  Bauer, Limin Jia
- **Year:** 2026 (NDSS 2026; CMU ECE paper; tech report DOI
  10.1184/R1/30010783; artifacts DOI 10.5281/zenodo.15883603)
- **URL:** https://www.ece.cmu.edu/~lbauer/papers/2026/ndss2026-dom-xss.pdf
- **Verification:** `FULL` — opened this session and read lines 0–2333 of
  2333 end to end (268–457, 457–678, 678–953, 953–1223, 1223–1482,
  1482–1940, 1940–2328, 2328–2333). (Round 2 had read only lines 0–268.)
- **What it proves / defines:** Passive page-load taint tracking misses
  DOM-XSS that needs user interaction or specific URL parameters.
  SWIPE adds three components on a DOMsday Chromium (upgraded to
  Chromium 126.0.6478.264, Feb 2025): (1) a coverage-guided interaction
  fuzzer (55 event handlers, CDP-driven); (2) a DSE engine (Jalangi2 +
  Z3) synthesising GET parameters/fragments; (3) a WARC web archive for
  reproducibility. Dataset: Tranco top 30,000, 44,480 URLs (13,396 top-
  level + 31,084 subpages with GET params); 194 vulnerable pages found
  across all conditions. Results: Fuzzer +21% potential flows
  (2,023→2,449) and +15% confirmed (72→83, 73 domains) over Passive;
  Fuzzer+DSE +43% confirmed over Passive (98 flows, 78 domains);
  DSE alone rediscovers 26% of PF-dependent flows and finds 10 new
  vulns on known-vulnerable pages + 10 previously-undiscovered vulns;
  ZAP finds only 2 of 194 vulnerable pages. All 194 vulns responsibly
  disclosed (1 reply so far, patch committed).
- **Taint / source / sink / propagation model:**
  - **Three conditions, one archive (§III-A, §IV-A):** each page is
    analysed in an isolated Docker container (6 GB RAM, 6 cores;
    3 min/page + 1 min graceful exit) under Passive, Fuzzer, or DSE,
    all sharing one WARC web archive for that page. The proxy
    intercepts navigation, serves archived HTML/JS/CSS, and (for DSE)
    instruments code with Jalangi2. The archive is **disabled during
    confirmation** so confirmed vulns stem from real live behaviour.
  - **Interaction fuzzer (§III-B):** only reports vulns replicable by a
    real user — it does NOT force-fire handlers (that would flag
    handlers on invisible elements no user could trigger). It collects
    listeners via `getEventListeners`, maps each supported handler to
    high-level actions (HLAs) such as `ClickElement` (parameterised by
    XPath), prepends `MakeVisible(e)` (scroll into view) so the mouse
    can actually reach the element, and drives the page through CDP
    (real mouse move + press/release). Coverage-guided pool: each round
    keeps the actions that executed the most code, combines high-
    coverage actions into composite actions, and exchanges inner
    actions between composites (cross-over). All randomness uses a
    seeded PRNG so fuzzing runs are replayable for confirmation.
    Measured: Fuzzer executes 2,920 event handlers on the 194
    vulnerable pages vs 291 (Passive) and 1,762 (simpleFuzzer without
    action combination — which misses 7 of 83 confirmed flows); +13%
    JS bytes executed vs Passive. `mouseenter` has the most sink calls
    in Core; `focusout`/`focusin` in Vulnerable. Event handlers are
    1.56% of all JS code seen (supported handlers 1.11%); the fuzzer
    can in principle cover 71% of handler code. Comparison: CrawlJax +
    taint browser found 47 confirmed flows (19 unique) vs SWIPE-Fuzzer
    83 (55 unique); one CrawlJax-only flow came from SWIPE resizing
    the window (onresize) and hiding a needed element.
  - **DSE for PF synthesis (§III-C):** `location.search` and
    `location.hash` are treated as concolic values (symbolic +
    concrete). Jalangi2 instrumentation intercepts operations (e.g.
    string `+` sends a `str.++` SMT constraint) and evaluates them
    with **concrete models** that replicate exact JS semantics — e.g.
    `charCodeAt` returns NaN out of bounds while `codePointAt`
    returns undefined; a branch checking NaN would diverge otherwise.
    Semantic transparency is validated by 357 unit tests against the
    ECMAScript spec. Constraints are solved with Z3; solutions become
    new URLs queued for another DSE loop iteration. String constraints
    are undecidable in general (extended string terms), so a rewriting
    algorithm (built-in Z3 simplifiers + custom transformers, e.g.
    `indexOf` "not ≥ 0" ⇔ "exactly −1") plus a **portfolio solver**
    (rewritten + original in parallel, first result wins) is used:
    portfolio solves 932/1,000 sampled formulae vs 491 baseline and
    467 rewrite-only (rewrite alone is a 5% regression); CPU-adjusted
    portfolio is still +8%. DSE scale: 1 h/page over 13,555 Core-noPFs
    URLs → 56,152 new URLs (100 h total); 24 h/page over 194
    Vulnerable-noPFs URLs → 5,417 new URLs. Avg 1,048 s per
    vulnerability-yielding URL (range 7–3,410 s). DSE vs wordlists:
    95.6% of the 6,549 unique DSE-found GET parameter keys are absent
    from ffuf+wfuzz default wordlists (50,275 entries); DSE found ≥1
    parameter in 101/194 pages vs Wapiti 9/194 (Wapiti parses forms/
    links; its parameters need not change client-side behaviour, while
    DSE's come from concrete conditionals in page code — the two are
    complementary). Impact by flow type: URL→JS sinks +281% (43→164),
    URL→HTML +183% (120→339), URL-search→JS +102%, URL-search→HTML
    +89%.
  - **Confirmation (§II-C, §IV-A):** same marker methodology as DOMsday
    (`marker<>'"`; sink still called; substring present unencoded), but
    one confirmation URL per flow per injection methodology (fragment,
    in-parameter, at-end). GET-parameter injection sends parameters to
    the server (less safe than fragment-only). 10 sampled confirmed
    flows were all exploited with a real `alert()` payload. Flow
    identity: script URL **without PFs** + line + column of the sink
    call (inline scripts: line offset only).
  - **Web archive (§III-D):** WARC storage of all HTML/JS/CSS + the
    requests that produced them, with a redirect mapping (URL1→URL2);
    replay serves archived responses, matches new requests by URL
    similarity (Goel et al.), and expands online from the live server
    when nothing matches. Re-crawl 3 months later: archive-based
    Passive/Fuzzer rediscovered significantly more vulns than live
    re-crawls; 6–9 pages still not rediscovered (Math.random, server
    load / timing, or runtime conditions not captured by the archive).
  - **URL-part-separated sources (§IV-D):** SWIPE treats protocol, host,
    path, GET parameters, and fragment as separate sources. FoxHound
    treats the whole URL as one source, so it tries to exploit flows
    from the protocol/host portions — e.g. a script that puts
    `location.href`'s host into `innerHTML` is not exploitable, because
    changing the host navigates elsewhere. Passive reports 15.6M flows
    vs FoxHound-ENC's 3.8M precisely because it splits the URL into
    parts. Under-/over-tainting on both sides: 4/5 Passive-only flows
    were FoxHound undertainting; 5/5 FoxHound-only flows were Chromium
    undertainting.
  - **Why confirmed vulns collapsed since 2013–2017 (§IV-E, §V):**
    confirmed flows per 1,000 pages: 16.19 (25mFlows 2013) → 71.98
    (DOMsday 2017) → 18.45 (TalkGen 2021, encoding disabled) → 1.62
    (SWIPE Passive 2025, encoding enabled). Drivers: (a) **URL
    encoding** — disabling encoding quintuples confirmed flows
    (68→347) but those are not exploitable in modern browsers;
    Chromium 126 encodes the fragment, Chromium 54 did not (Table VI:
    `location.hash` not encoded in 54, encoded in 126;
    `location.href` partial in both; `location.search` encoded in
    both). (b) **Dedup definition** — including GET parameters in the
    script URL inflates 347→612; DOMsday's 62% of confirmed flows on
    one domain / top-10 = 84% suggests the same inflation. (c) **Ad
    blocking** — ad frames fell from 44.3% (DOMsday) to 26.26% of
    frames; ad scripts are no longer the top vulnerable script
    category (now 2nd after Technology & Computing). (d) **HTTPS /
    mixed content** — 8,967 resources blocked on 931 pages (2% of
    Core). (e) **Trusted Types** — ~13.3% of pages enforce TT, up from
    5.8% at TalkGen. (f) **Web decay** — of 849 DOMsday-2018 confirmed
    flows, Passive could confirm only 25 in 2025 (104 unreachable, 448
    no longer load the vulnerable script, 272 script changed / sink
    gone). Cross-year comparisons must control for browser behaviour,
    not just count vulns.
  - **Related work (§VI):** instrumented-browser taint tracking vs JS
    instrumentation (browser = lower overhead, no integrity-check
    bypass problems, but brittle across Chromium updates — DOMsday's
    Chromium 54 cannot run modern ECMAScript); client-side prototype
    pollution (Kang et al. NDSS 2022, 1M sites; Kang et al. IEEE SP
    2025 gadgets) needs code-property graphs and manual confirmation;
    ExpoSE (DSE for JS regexes) is the closest DSE prior; Melicher et
    al. 2021 DNN classification could prioritise DSE constraint solving
    by vulnerability likelihood of the involved functions (future work).
- **PATTERN (new, → K-467):** Realistic interaction fuzzing: only trigger
  handlers a real user could trigger — scroll the element into view
  (`MakeVisible`) before clicking via CDP, 55 user-action handlers;
  forced firing on invisible elements yields unexploitable false
  positives. Coverage-guided pool + composite actions + cross-over
  (+15% confirmed flows; simpleFuzzer without combination misses 7/83).
  (SWIPE §III-B, §IV-B.)
- **PATTERN (new, → K-468):** DSE for URL parameter/fragment synthesis:
  treat `location.search`/`location.hash` as concolic values, solve
  page constraints with Z3, and queue the resulting URLs. Rediscovers
  26% of parameter-dependent flows; 95.6% of DSE-found parameter keys
  are absent from ffuf/wfuzz wordlists; DSE finds ≥1 parameter in
  101/194 pages vs Wapiti 9/194. (SWIPE §III-C, §IV-C.)
- **PATTERN (new, → K-469):** Portfolio SMT solving: run rewritten and
  original string constraints in parallel, first result wins — 932 vs
  491 formulae solved (+90%; +8% even CPU-adjusted). Rewriting alone
  can regress (−5%), so never rely on a single encoding. (SWIPE
  §III-C, App. A-B.)
- **PATTERN (new, → K-470):** Semantic transparency of concolic models:
  concrete models must replicate exact JS semantics (`charCodeAt` →
  NaN vs `codePointAt` → undefined out of bounds); validate with unit
  tests against the ECMAScript spec (357 tests). Altered semantics
  explore irrelevant paths or miss real vulns. (SWIPE §III-C.)
- **PATTERN (new, → K-471):** URL-part-separated sources: treat protocol,
  host, path, GET parameters, and fragment as separate taint sources.
  Whole-URL-as-source yields false positives from host/protocol
  portions the attacker cannot control (changing the host navigates
  elsewhere). (SWIPE §IV-D.)
- **PATTERN (new, → K-472):** Modern-browser URL encoding kills old
  flows: disabling encoding quintuples confirmed flows (68→347) but
  those are not exploitable in any modern browser; Chromium 126 encodes
  the fragment, Chromium 54 did not. Measure and compare only with
  encoding enabled. (SWIPE §II-D, §IV-D–E.)
- **PATTERN (new, → K-473):** Dedup must exclude GET parameters from
  flow identity: including PFs in the script URL inflates confirmed
  flows 347→612 — the same page with different parameters is the same
  flow. Identity = script URL without PFs + sink line + column.
  (SWIPE §II-C, §IV-E.)
- **PATTERN (new, → K-474):** Web archiving for reproducibility: store
  responses in WARC with a redirect mapping, match new requests by URL
  similarity, expand online when unmatched — and disable the archive
  during confirmation so confirmed vulns come from live behaviour.
  Archive replay rediscovers significantly more vulns months later
  than a live re-crawl. (SWIPE §III-D, §V.)
- **PATTERN (new, → K-475):** The web got safer — measurement drift:
  confirmed flows/1k pages fell 71.98 (2017) → 1.62 (2025) because of
  URL encoding, ad blocking (44.3%→26.3% ad frames), HTTPS/mixed-
  content blocking, and Trusted Types (5.8%→13.3% of pages), plus web
  decay (only 25/849 DOMsday-2018 flows still confirmable). Cross-year
  comparisons must control for browser behaviour. (SWIPE §IV-E, §V.)
- **Duplicate / related:** SWIPE's headline (+15% fuzzer, +43% combined,
  20 new vulns) = K-343. This entry adds only the mechanism-level
  patterns above.

---

## 12. Jackson, Barth & Mitchell 2009 — "Securing Frame Communication in Browsers" (USENIX Security 2009) — FULL

- **Title:** Securing Frame Communication in Browsers
- **Authors:** Collin Jackson, Adam Barth, John C. Mitchell (Stanford
  University)
- **Year:** 2009 (USENIX Security '09)
- **URL:** https://css.csail.mit.edu/6.858/2019/readings/post-message.pdf
- **Verification:** `FULL` — opened this session and read lines 0–1395 of
  1395 end to end (0–256, 256–578, 578–927, 927–1266, 1266–1395).
- **Correction:** the round-3 queue listed this URL as "Son & Shmatikov
  postMessage survey (NDSS 2013, 'The Postman Always Rings Twice')".
  That is wrong: the file hosted at this URL is Jackson, Barth &
  Mitchell 2009. Son & Shmatikov 2013 was NOT read here and remains
  unread for round 4 (its actual PDF must be located first; Lekies
  2013 cites it as [26] and DOMsday as [33]).
- **What it proves / defines:** The two inter-frame communication
  channels have opposite security defects: the fragment-identifier
  channel has confidentiality without authentication; postMessage (as
  originally specified) has authentication without confidentiality.
  Frame navigation is the attack primitive against both. The paper
  also defines the descendant frame-navigation policy (deployed in
  Firefox 3, Safari 3.1, IE 7) and the `targetOrigin` second argument
  to `postMessage` (adopted by the HTML5 working group, IE 8, Firefox
  3, Safari).
- **Taint / source / sink / propagation model:** (not a taint paper —
  a channel-security / protocol paper; the model below is its
  threat/channel model, directly relevant to postMessage listener
  analysis)
  - **Threat models (§2):** *Web attacker* — owns machines, gets
    malicious content rendered in the user's browser, no special
    network abilities (cannot MITM, cannot forge from other origins),
    constrained by the browser's security policy, no browser exploit.
    *Gadget attacker* — a web attacker with one extra ability: the
    integrator embeds a gadget of the attacker's choice. Mashup
    protocols must assume the attacker is already inside the frame
    tree. Out of scope: phishing/social engineering, XSS (injecting
    into another origin), browser exploits. Attacks are "pixel-perfect"
    — no location-bar or lock-icon indication (the lock icon is shown
    if *every* frame is HTTPS, regardless of host).
  - **Frame navigation policies (§3):** Permissive (any frame may
    navigate any frame — Guninski 1999: navigate CitiBank's password
    frame to attacker.com; location bar still reads bank.com), Window
    (only frames in its own window — Mozilla 2001), Child (only direct
    children), **Descendant** (only descendants — IE 7 design, deployed
    in Firefox 3 / Safari 3.1). The descendant policy is the least
    restrictive policy respecting **pixel delegation**: a frame may
    navigate a target exactly when it could overwrite that target's
    screen region; the child policy adds strictness without preventing
    many attacks (a frame can simulate navigating a grandchild by
    drawing over it). **Origin propagation:** navigation is permitted
    if *some* frame in the active frame's origin has the target as a
    descendant (the navigation is achievable indirectly via script
    injection into the parent). Flash Player bypassed IE 7's descendant
    policy (Adobe patched).
  - **Gadget hijacking (§3.3):** a malicious gadget navigates a sibling
    gadget to attacker.com and impersonates it — iGoogle Hotmail gadget
    password theft (Firefox 2, permissive/window policies); malicious
    Flash ads stealing other advertisers' impressions by navigating
    their frames.
  - **Fragment-identifier channel (§4.1):** navigating a frame to a URL
    differing only after `#` does not reload it; the recipient polls
    `location.hash`. Confidentiality holds (other origins cannot *read*
    the location) but there is **no authentication** — any origin can
    overwrite the fragment wholesale, so the recipient cannot tell who
    sent a message; also unreliable (two navigations between polls lose
    a message) and replayable via the history API. Network analogy:
    public-key encryption (confidential, unauthenticated). Windows Live
    Channels and SMash/OpenAjax 1.1 built handshake protocols on it
    that replicate the **Needham-Schroeder** protocol — and inherit
    **Lowe's anomaly**: an attacker who is also a protocol participant
    (the integrator initiates with the attacker's gadget) can
    impersonate the integrator to a third gadget (demonstrated against
    Windows Live Contacts, which displays the integrator's hostname in
    its security UI — the spoof is visible in the UI as the honest
    integrator). Fix (Needham-Schroeder-Lowe): the responder must
    include its own identity (URIB) in message 2, so the initiator can
    detect the attack and abort. Microsoft, IBM, and OpenAjax all
    adopted the fix.
  - **postMessage channel (§4.2):** `frames[0].postMessage("Hello")`
    delivers a MessageEvent with the message, the sender's origin, and
    a JS reference (`source`) to the sending frame. Authentication
    holds (origin accurately identifies the sender; replay-resistant),
    but **confidentiality fails**: a message is addressed to a *frame*,
    not an origin — if the attacker navigates that frame to
    attacker.com before the event fires, the attacker receives the
    message. **Recursive mashup attack:** attacker frames the
    integrator, navigates the gadget frame to attacker.com, and the
    integrator's `postMessage(secret)` goes to the attacker; prevented
    by frame-busting (`top !== self` ⇒ refuse to render). **Reply
    attack:** `e.source.postMessage(secret)` is unsafe even under the
    child/descendant policies — `e.source` is a frame reference, not an
    origin; the attacker embeds the honest gadget, the gadget posts to
    the integrator, the attacker navigates the gadget's frame to
    attacker.com, and the integrator's reply is delivered to the
    attacker. Network analogy: existentially unforgeable signatures
    (authenticated, non-confidential).
  - **Fix — targetOrigin (§4.2):** extend `postMessage` with a second
    argument, the intended recipient's origin; the browser delivers
    only if the frame's *current* origin matches. Safe reply idiom:
    `e.source.postMessage(secret, e.origin)`. Implemented as patches
    for Safari and Firefox; adopted by the HTML5 working group, IE 8,
    Firefox 3, Safari. (This is the origin of the modern
    `postMessage(data, targetOrigin)` API and of the "verify
    `event.origin` on receipt AND specify `targetOrigin` on send"
    rule.)
  - **Remaining gaps (§6):** a gadget may navigate the top-level frame
    (redirect the user away — visible only in the location bar, which
    users ignore); browser exploits bypass all of it.
- **PATTERN (new, → K-476):** postMessage has authentication without
  confidentiality (original API): a message is addressed to a *frame*,
  not an origin. Navigating the target frame to attacker.com before
  the event fires delivers the message to the attacker (recursive
  mashup attack). And `e.source.postMessage(secret)` is unsafe: the
  reply goes to whatever origin currently occupies the sender's frame
  (reply attack). A listener analysis must model frame navigation
  between send and delivery, not just the send call. (Jackson et al.
  2009 §4.2.)
- **PATTERN (new, → K-477):** The targetOrigin fix: `postMessage(data,
  targetOrigin)` delivers only if the frame's current origin matches;
  the safe reply idiom is `e.source.postMessage(secret, e.origin)`.
  Flag `postMessage` calls with `targetOrigin === "*"` or a missing
  second argument, and replies that do not echo `e.origin`.
  (Jackson et al. 2009 §4.2.) Related: K-001 (hostname-only check) —
  this adds the sender-side rule.
- **PATTERN (new, → K-478):** Fragment-identifier channel: confidentiality
  without authentication — any origin can overwrite the fragment
  wholesale, so the recipient cannot tell who sent a message; also
  unreliable (messages lost between polls) and replayable via the
  history API. Any protocol built on fragment messaging must supply
  its own authentication. (Jackson et al. 2009 §4.1.)
- **PATTERN (new, → K-479):** Needham-Schroeder-Lowe repair for fragment
  channels: the responder must include its own identity in message 2
  of the handshake; without it, Lowe's anomaly lets a participant-
  attacker impersonate the integrator to a third party (demonstrated
  against Windows Live Channels and SMash). Authentication requires
  binding the responder's identity into the handshake. (Jackson et al.
  2009 §4.1.)
- **PATTERN (new, → K-480):** Descendant navigation policy / pixel
  delegation: a frame may navigate only its descendants — the least
  restrictive policy respecting the rule that a frame may navigate
  exactly the frames whose screen region it could overwrite. Gadget
  hijacking (malicious gadget navigates a sibling gadget to
  attacker.com) is the attack it stops. (Jackson et al. 2009 §3.3–3.5.)
- **PATTERN (new, → K-481):** Gadget-attacker threat model: mashup
  protocols must assume the attacker is already inside the frame tree
  (embedded by the integrator), not merely a separate window. A
  protocol secure against a web attacker can still fall to a gadget
  attacker who is a legitimate protocol participant. (Jackson et al.
  2009 §2.)
- **PATTERN (new, → K-482):** Frame-busting as a defence against the
  recursive mashup attack: an integrator that refuses to render when
  `top !== self` cannot have its postMessage calls hijacked by an
  attacker who framed it. (Jackson et al. 2009 §4.2.)
- **Duplicate (merge-time check 2026-12-08):** proposed K-478
  (fragment-identifier channel: confidentiality without authentication)
  restates K-369 (Barth, Jackson & Mitchell 2008: fragment-identifier
  messaging provides confidentiality without authentication) — NOT added
  to knowledge.json. K-476, K-477, K-479–K-482 added.

---

## 13. HackerOne postMessage reports (2025–2026 pagination) — MIXED

- **Scope:** further HackerOne postMessage pagination for new 2025–2026
  disclosed reports, per the round-3 queue. Two reports read FULL from
  hackerone.com itself; one read FULL from Hackrate (a HackerOne-style
  disclosure mirror); two could NOT be fetched (upstream timeouts —
  not retried, per the fetch-failure instruction).
- **Verification:** `MIXED` — see per-report levels below.

### 13a. Automattic #2371019 — DOM XSS on multiple Automattic domains through postMessages — FULL

- **URL:** https://hackerone.com/reports/2371019
- **Verification:** `FULL` — fetched text read end to end (77 lines:
  report body; no timeline metadata in the crawl). Date: the PoC
  references a 2024-01-31 blog post, so the report is from **2024**,
  not 2025–2026 — included because it is the newest chained
  postMessage report surfaced by the search and it teaches a distinct
  pattern.
- **What it proves:** two flaws chained: (1) DOM XSS on
  `widgets.wp.com/sharing-buttons-preview/` via `?custom[0][icon]` /
  `?custom[0][name]` URL parameters templated into the DOM
  (Underscore template over `#tmpl-custom-button`); (2) Jetpack's
  `JetpackLikesMessageListener` checks origin exactly —
  `if ('https://widgets.wp.com' !== event.origin) return;` — but
  passes the `liker.avatar_URL` field from the message straight into
  `innerHTML` (only `profile_URL` is `encodeURI`'d; older plugin
  versions encoded `avatar_URL` too, then the encoding was removed).
  With XSS on the trusted origin, the attacker sends a tampered
  postMessage and gets XSS on every site with Jetpack Likes enabled —
  100k+ sites per publicwww.com; severity High.
- **PATTERN (new, → K-483):** Trusted-origin compromise chain: an
  exact origin check is correct but insufficient if the trusted origin
  itself is XSSable. The listener must still validate/encode message
  fields (here `avatar_URL` into `innerHTML`) — defence in depth for
  trusted-origin data. (Automattic #2371019.)

### 13b. HackerOne #499030 — DOM XSS via postMessage (bypass of #398054) — FULL

- **URL:** https://hackerone.com/reports/499030
- **Verification:** `FULL` — fetched text read end to end (151 lines
  incl. triage timeline). Reported 21 Feb 2019 by @honoki; disclosed
  4 May 2019; severity low (3.1). **Not** a 2025–2026 report — the
  2026 date on the CyberSIXT summary that surfaced it is the summary's
  own write date, not the report's. Included because it is the
  canonical prefix-check bypass and was not in the knowledge store.
- **What it proves:** Marketo's fix for #398054 checked origin with a
  **prefix** test in `forms2.min.js`:
  `0 === i.indexOf(a.originalEvent.origin)` where
  `i = 'https://app-sj17.marketo.com/[...]'`. The researcher registered
  `app-sj17.ma` for €60; `https://app-sj17.ma` is a prefix of the
  trusted string, so the check passes and the malicious redirect
  (from #398054's forged `mktoResponse`) still executes. Fixed by
  Marketo in their April 2019 release.
- **PATTERN (new, → K-484):** Prefix-based origin checks are bypassable
  by domain registration: `trusted.indexOf(event.origin) === 0` passes
  for any registered domain that is a string-prefix of the trusted
  origin (`app-sj17.ma` vs `app-sj17.marketo.com`). Origin checks must
  be exact equality (or a suffix match anchored on a leading `.`).
  (HackerOne #499030; the underlying forged-message flaw is #398054 /
  #207042.)

### 13c. Proctorio Chrome Extension — Insufficient Origin Validation in postMessage Handlers (Hackrate, CVE-2026-2345) — FULL

- **URL:** https://www.hckrt.com/hacktivity/46b61f36-b685-4667-aebf-82a67ad69ad6
- **Verification:** `FULL` — fetched text read end to end (90 lines).
  Created 14 Oct 2025, disclosed 11 Feb 2026, author @vcc3v, Low
  severity, CVSS AV:L/AC:H/PR:N/UI:R/S:U/C:L/I:L/A:N, €750 bounty,
  CWE-346 (Origin Validation Error). This is the one genuinely
  2025–2026 postMessage report read FULL this round.
- **What it proves:** multiple `window.addEventListener('message', …)`
  handlers in the extension's internal messaging bridge accepted
  messages based solely on the presence of a `fromWebsite` property in
  `event.data`, without verifying `event.origin`. A malicious page
  could `window.open()` a page where the vulnerable script was
  injected and send crafted postMessages to the extension's content
  script, which proxied them to the privileged background script.
  Practical impact was limited (unpublished pages for an unreleased
  feature; no payload could disable exam security features, expose
  internal data, or manipulate exam state; not exploitable during an
  active proctored exam) — the finding stands as a best-practice
  deviation, not a demonstrated exploit.
- **PATTERN (new, → K-485):** Data-property as origin substitute: a
  handler that trusts a field inside `event.data` (here `fromWebsite`)
  instead of `event.origin` accepts messages from any origin — the
  attacker controls the field. In extensions the flaw is amplified by
  the content-script → privileged-background-script bridge.
  (Proctorio, CVE-2026-2345.)

### 13d. UNVERIFIED — fetch timeouts (not retried)

- **HackerOne #1897443** — "1 Click to 'Close Account and Refund' via
  POSTMESSAGE" (per CyberSIXT summary: postMessage handler without
  adequate origin validation issuing authenticated POSTs, allowing an
  attacker to close another user's advertising account). Report page
  fetch timed out; not retried. `SEARCH`-level only, from the
  secondary summary — do not cite as verified.
- **HackerOne #381192** — "Preview bar: Incomplete message origin
  validation results in XSS" (Shopify; surfaced only in a similar-
  findings table). Report page fetch timed out; not retried.
  `UNVERIFIED`.
- **PATTERN (proposed, SEARCH-level only, → K-486):** postMessage as
  CSRF: a handler that issues authenticated state-changing requests
  (POSTs) on receipt of a message without origin validation lets any
  site trigger those actions as the signed-in user. Treat
  message-triggered state changes with the same origin discipline as
  form POSTs. (HackerOne #1897443, via CyberSIXT summary only —
  confirm from the primary report in round 4.)
- **Duplicates (merge-time check 2026-12-08):** proposed K-483
  (trusted-origin compromise chain, Automattic #2371019) restates K-141
  ("Exact origin validation does not sanitise the payload: message data
  used unencoded in innerHTML still XSSes (Jetpack Likes H1 #2371019,
  100k+ sites)") — NOT added. Proposed K-486 (postMessage as CSRF,
  #1897443) restates K-255 ("postMessage action-dispatch CSRF … (TikTok
  #1897443)", already in the store from round 2 harvest 2A) — NOT added.
  K-484, K-485 added.
- **Note on HackerOne rate-limiting:** two consecutive report fetches
  timed out after two successful ones; spaced requests and no retries
  were used, per the round-2 429 lesson. Further 2025–2026
  postMessage pagination (e.g. Hacktivity search filtered by weakness
  "Origin Validation Error" / "Cross-site Scripting - DOM") is left
  for round 4.

---

## 14. W3C FedCM — Federated Credential Management API, editor's draft, §§3–10

- **Title:** Federated Credential Management API
- **Authors:** W3C Federated Identity Working Group (FedID WG) — editor's draft (living document; no single author list on the page)
- **Year:** current editor's draft, read 2026-12-08
- **Source URL:** https://w3c-fedid.github.io/FedCM/ (published version: https://www.w3.org/TR/fedcm/)
- **Verification: FULL** — lines 2411–4205 read end to end this session (§§3–10); lines 0–392 (§§1–2) also read this session, completing the whole 4,205-line draft end to end across the session. (Note: the first URL tried, https://fedidcg.github.io/FedCM/, returned 404; the correct editor's-draft host is w3c-fedid.github.io.)
- **Correction to the queue:** the round-3 queue asked for "W3C FedCM sections 3–10". §§1–2 were read this session as well and are summarised briefly below; their patterns were already mapped in round 2 (K-295–K-298, K-354–K-357, K-366) and are not re-added here.

### 14a. What it defines (§§1–2, recap)

The user agent mediates between relying party (RP) and identity provider (IdP). The RP calls `navigator.credentials.get({identity: {providers: [{configURL, clientId}]}})`, which returns an `IdentityCredential` whose `token` is opaque to the UA (a string JWT or a structured object; the RP MUST check the token's type before processing it) plus `isAutoSelected` and `configURL`. The connected-accounts set is a quadruple (embedder, rp, idp, account); clearing browsing data for an origin MUST remove its quadruples. Auto-reauthentication is eligible only when `approved_clients` contains the clientId AND a connected tuple exists (or third-party cookies are available). The `disconnect()` method checks CSP `connect-src` on the configURL, allows one pending disconnect at a time, and requires a potentially-trustworthy origin. Already in the store: K-295 (no-listener login signal), K-354 (IdP Origin check), K-355 (connected-accounts quadruple), K-356 (token opacity / type check), K-357 (`postMessage` occurs exactly once in the whole draft, in §7, re bounce tracking — FedCM defines no postMessage channel), K-366 (no web-exposed Login Status API / no `navigator.login`).

### 14b. §3 — Identity Provider HTTP API (non-normative)

Six endpoints: the §3.1 well-known file (`/.well-known/web-identity`), §3.2 config file, §3.3 accounts endpoint, §3.4 client-metadata endpoint (extension), §3.5 identity-assertion endpoint, §3.6 disconnect endpoint. The spec publishes an explicit per-endpoint disclosure matrix:

| Endpoint | cookies | client_id | origin |
| --- | --- | --- | --- |
| well-known / config (manifests) | no | no | no |
| accounts_endpoint | yes | no | no |
| client_metadata_endpoint | no | yes | yes |
| id_assertion_endpoint | yes | yes | yes |
| disconnect_endpoint | yes | yes | yes |

- **§3.1 Well-known file.** Fetched without cookies, with `Sec-Fetch-Dest: webidentity`, and without revealing the RP in `Origin` or `Referer`. Its stated purpose is to prevent §7.3.1 manifest fingerprinting: the file lives at a fixed root path so the RP's identity cannot be encoded in the fetched URL. It contains exactly one `provider_urls` entry pointing at the config file (or, alternatively, `accounts_endpoint` + `login_url` directly).
- **§3.2 Config file.** Same fetch discipline (no cookies, `Sec-Fetch-Dest: webidentity`, no RP in `Origin`/`Referer`) **and without following HTTP redirects**. Required members: `accounts_endpoint`, `id_assertion_endpoint`, `login_url`; optional `disconnect_endpoint`, `branding` (background_color, color, icons — square, maskable, single-resolution — name), `supports_use_other_account`, `account_label`. Branding is deliberately high-level/abstract so UAs can evolve their UI independently.
- **§3.3 Accounts endpoint.** Fetched **with** IDP cookies, `Sec-Fetch-Dest: webidentity`, no RP in `Origin`/`Referer`, no redirects. Each account needs `id` plus at least one non-empty of `name` / `email` / `username` / `tel`; also `given_name` (explicitly not to be composed with `name`), `picture`, `approved_clients` (matched against the requesting `clientId` to compute connection status), `login_hints`, `domain_hints`, `label_hints`.
- **§3.4 Client metadata (extension).** Fetched **without** cookies but **with** the RP's origin in `Origin` and the `client_id` — the only pre-consent fetch that names the RP, and it carries no cookies, so it cannot identify the user. Returns the RP's `privacy_policy_url` / `terms_of_service_url` for display at sign-up.
- **§3.5 Identity assertion endpoint.** POST, with IDP cookies, RP origin in `Origin`, `Sec-Fetch-Dest: webidentity`, no redirects. Body (`application/x-www-form-urlencoded`): `client_id`, `account_id`, `is_auto_selected`, `params` (arbitrary RP-supplied JSON); extension fields `fields`, `disclosure_text_shown`, `disclosure_shown_for`. **The IDP MUST check the `Origin` header against the `clientId`** — the UA cannot do this check because clientIds are IDP-specific (already K-296/K-354). Response is exactly one of `token` / `continue_on` (a URL the UA opens in a popup to finish authentication) / `error`, processed in the order error → token → continue_on. Token content is opaque to the UA; the RP validates it (e.g. OIDC Core ID-token validation). Portability is left entirely to IDPs (e.g. OIDC account porting).
- **§3.6 Disconnect endpoint.** POST, with IDP cookies, RP origin, `Sec-Fetch-Dest: webidentity`, no redirects, in CORS mode. Body: `client_id`, `account_hint`. On success the IDP returns `account_id` (which may differ from the hint); if it errors, or the returned id is unknown, the UA removes **all** accounts for that (RP, IDP) pair from the connected-accounts set.

### 14c. §4 — Permissions Policy integration

FedCM defines the policy-controlled feature `"identity-credentials-get"`, default allowlist `"self"`. Calling `navigator.credentials.get({identity: ...})` in a document not allowed to use it rejects with `NotAllowedError`. (Pattern already covered by K-295 — the `allow="identity-credentials-get"` requirement on parent iframes — so no new item is added for §4; the default-allowlist/`NotAllowedError` detail is recorded here only.)

### 14d. §5 — User Agent Automation (WebDriver extension commands)

The spec defines WebDriver extension commands for testing FedCM dialogs: capability `"fedcm:accounts"` (boolean); `POST /session/{id}/fedcm/canceldialog`, `/selectaccount` (by `accountIndex`), `/clickdialogbutton` (only `"ConfirmIdpLoginContinue"`), `GET /fedcm/accountlist` (returns `accountId`, `email`, `name`, `givenName`, `pictureUrl`, `idpConfigUrl`, `loginState` `"SignUp"`/`"SignIn"`, plus extension `termsOfServiceUrl`/`privacyPolicyUrl`), `/gettitle`, `/getdialogtype` (`"AutoReauthn"` / `"AccountChooser"` / `"ConfirmIdpLogin"`), `POST /fedcm/setdelayenabled` (toggles the promise-rejection delay), `POST /fedcm/resetcooldown` (clears the post-dismissal cooldown that disables the API for a time). These are automation-only surfaces, not web APIs — but a detector must know they exist: they can simulate a user selecting an account and dismissing dialogs.

### 14e. §6 — Security considerations

- **§6.1 Assumptions (explicit, and therefore auditable):** trusted UA (faithfully enforces SOP, CSP, CORS, presents non-forgeable UI); secure transport (HTTPS; `Sec-Fetch-Dest: webidentity` distinguishes browser-initiated FedCM flows); IDP and RP endpoints implemented correctly; token format/validation is the RP's duty (IDPs must document their token format). *Draft quirk: the crawled text numbers the subsections 6.1.1, 6.1.2, 6.1.4, 6.1.5 — there is no 6.1.3 as rendered; and §6.5 is absent (§6.4 is followed by §6.6).*
- **§6.3 XSS.** A malicious script running as the RP can call the FedCM API against a legitimate IDP; if the user completes the flow, the script receives the credential and exfiltrates it. Mitigations: sanitise input, CSP against inline scripts, and the RP's CSP `connect-src` allowlist must include the (malicious) IDP's config-file origin, which blocks the FedCM UI for an unapproved IDP. Brand icons are fetched cross-origin and are **not** CSP-checked — safe only because the UA renders them and the RP cannot inspect them.
- **§6.4 Unauthorized fetching.** The IDP endpoints must be invocable only by the UA as part of a FedCM flow — and "just having the origin of the fetch is not a sufficient mitigation", because a call could originate from a valid RP. The defence is `Sec-Fetch-Dest: webidentity`, a **forbidden request-header** that random websites cannot set, so the IDP can trust a request carrying it came from the browser's FedCM flow. The IDP must check this header on credentialed requests. Second layer: the identity-assertion fetch uses CORS mode, so a server that accidentally ignores `Sec-Fetch-Dest` still cannot be abused cross-origin without CORS consent. A UA that sends no third-party cookies adds a further layer (a plain RP fetch carries no IDP first-party cookies).
- **§6.6 Browser-surface impersonation.** A malicious site could replicate the FedCM UI to harvest credentials for *another* site. Hard because the real UI shows IDP account metadata the attacker does not have; the browser is encouraged to use hard-to-replicate UI that clearly shows the domains of the parties. A subtler variant: the attacker first runs a *real* FedCM flow (user trusts them), then shows a mockup asking for the password of the account just used — mitigated because the FedCM UI never asks for passwords, so a password prompt looks suspicious. The privileged UI can only be triggered from the top-level frame (or an iframe with explicit top-level permission), so a sneaky iframe cannot force it to occlude page content.
- **§6.7 IDP impersonation.** An attacker impersonating a real IDP gains little (they were already tracking the user to surface a meaningful dialog), but the UA should show the origins of the parties alongside IDP branding so a fake dialog can never be identical to the real one.
- **§6.8 Clickbait.** An attacker-controlled IDP can put fake text ("Click here to win $100!") in the accounts-endpoint `name`/`email` fields shown in the trusted UI. Mitigation: the UA adds IDP-independent text (e.g. "sign in") the attacker cannot override.
- **§6.9 Clickjacking.** An attacker RP could surface the FedCM dialog under a decoy button ("click here 4 times") so the user's next click lands on their account in the dialog. Mitigations: the UA should always show a confirmation dialog after account selection, and/or ignore user input for a limited window right after the dialog appears. The spec recommends implementing at least one. (The attacker's RP may also fail `client_id`/CORS checks.)

### 14f. §7 — Privacy considerations

- **§7.1 Principals.** Four principals: the UA (trusted by the user, transitively by RP and IDP); RPs (any site can invoke the API — cannot be trusted to limit collection); IDPs (usually more trusted, but may misuse data, and the named IDP may be one the user does not know); and the **tracker** — a third party, possibly injected into the RP without its knowledge, that would abuse FedCM purely to track users across sites. Core rule: no RP, IDP or tracker may learn that a specific user visited a specific site without user permission; the RP must not know the user identity and the IDP must not know the site *before* the flow gathers permission.
- **§7.2 Network requests.** All FedCM fetches are same-origin with respect to the provider named by the RP; redirects are disabled and fetched-URL origins are checked, so cookie confusion is impossible. Per-endpoint tracking analysis: the config fetch cannot track (no cookies, client_id or referrer — public); the accounts fetch uses IDP cookies but no client_id/referrer (a new power for the RP, bounded because the UA allows only **one FedCM flow per page at a time** and a flow ends only on user interaction or a long timer); the client-metadata fetch has client_id + referrer but no cookies; the token fetch exposes the user at the site to the IDP by design and is gated on user interaction with the UA UI; the disconnect fetch is credentialed, so **each disconnect removes at least one account from the connected set** — the endpoint cannot be used as an eternal credentialed-request oracle.
- **§7.3 Attack scenarios.** (1) **Manifest fingerprinting (§7.3.1):** without the two-tier well-known file, an RP could encode its own URL in the config URL (`configURL: https://idp.example/${window.location.href}`) and the IDP would learn the visited site without permission; the fixed well-known path prevents the RP identity from being smuggled in the filename. (2) **Timing attacks (§7.3.2):** a colluding RP+IDP correlate time A (RP logs the API-invocation time; the IDP learns it from the client-metadata fetch) with time B (a credentialed fetch that does not name the RP but arrives close in time) to recover the (site, identity) pair with high probability — non-deterministic, but the UA must make it economically impractical; the attack is worse if the IDP returns empty accounts so no UI appears and the user never sees it. (3) **IDP intrusion (§7.3.3):** colluding RP+IDP aggressively push logins; the UA should scale UI disruptiveness to user intent and risk (loud modal when confident, quiet hint when not; more aggressive for directed identifiers, conservative for global ones). (4) **Cross-site correlation (§7.3.4):** RPs that each receive the same email/name can join records out of band (the jewelry-store / house-store / wedding-ring example); fix is **directed identifiers** — a per-(IDP, RP) handle (e.g. one-way hash of name + IDP + RP) that cannot be correlated across RPs. (5) **Unauthorized data usage (§7.3.5):** RP/IDP using data for unapproved purposes (e.g. selling emails); possible even with directed identifiers. (6) **RP fingerprinting (§7.3.6):** a tracking RP keeps client state to recognise a previously logged-in user after logout. (7) **Secondary use (§7.3.7):** the IDP profiles users across the sites where they federate; cryptographic schemes that blind the IDP to the RP while preventing token reuse (Mozilla Personas) exist but **have not been adopted by this specification**. (8) **Token-content privacy (§7.3.8):** token content is opaque to the UA regardless of type; the UA may inspect type/structure for handling but does not semantically interpret or validate it.

### 14g. §§8–10 — Extensibility, Acknowledgements, FPWD issues

- **§8 Extensibility:** placeholder only ("Note: go over the extensibility mechanisms.").
- **§9 Acknowledgements:** placeholder only ("Note: write down the Acknowledgements section.").
- **§10 FPWD Issues:** a list of critical open issues that must be addressed before Candidate Recommendation. Notable for this platform: #240 users can't use IdPs outside the ones enumerated by RPs; #317 concerns about email in the Accounts List; #319 allow multiple IDPs; #320 why `Sec-FedCM-CSRF` and not `Sec-Fetch-Mode`; #428 enforce CORS on the Identity Assertion endpoint; #441 the IDP has to support additional infrastructure; #442 a not-yet-logged-in IDP has no route to success with this flow; #555 allow IdPs to continue and finish the request in a popup window; #556 passing arbitrary parameters to the ID assertion endpoint; #559 RPs selectively requesting profile attributes; #578 IdPs returning JSON objects rather than strings; #587 why must `SameSite=none`; #599 OAuth profile for FedCM; #609 spec says we send `SameSite=Strict` cookies; #616 deprecate the `nonce` parameter once `params` are merged; #618 chained authentication flows; #620 deploying at the eTLD+1 for registered IdPs.

### 14h. Taint / source / sink / propagation model

FedCM has no postMessage channel at all (K-357) — the taint object here is **knowledge**: the (site, identity) pair. Sources are the RP's invocation (site knowledge) and the IDP's cookies (identity knowledge); the UA is the trusted mediator that must keep those two knowledge streams separate until the user grants permission. Propagation is staged per endpoint (§3 matrix): each fetch discloses a controlled subset — never both halves of the pair before consent. Sinks are the accounts endpoint (identity → UA UI), the identity-assertion endpoint (token → RP), and the disconnect endpoint (account removal). The two leakage channels the spec defends against are **explicit disclosure** (fixed well-known path, no Origin/Referer, no redirects, forbidden `Sec-Fetch-Dest: webidentity` header as a UA-attestation, IDP-side Origin-vs-clientId check) and **implicit disclosure** (timing correlation across the client-metadata and credentialed fetches; manifest fingerprinting via URL smuggling). For the OAuth postMessage platform, FedCM matters as the *replacement* transport: a site that migrated to FedCM should show an empty postMessage inventory (K-357), and any `continue_on` popup or hybrid fallback reintroduces the classic popup/postMessage surface that must be audited as such.

### 14i. PATTERNS (proposed → K-487–K-500)

- **K-487 — Per-endpoint identity-disclosure matrix.** Stage what each pre-consent request may carry so no single request leaks both halves of the (site, identity) pair: discovery fetches carry neither cookies nor client_id nor origin; the accounts fetch carries cookies but no client_id/origin; client-metadata carries client_id + origin but no cookies; only the post-consent assertion/disconnect fetches carry all three. Audit any federated-login design against this matrix — a discovery fetch that sends cookies, or an accounts fetch that names the RP, is a tracking leak by construction. (FedCM §3 table, §7.2.)
- **K-488 — Two-tier well-known file defeats manifest fingerprinting.** If the RP chooses the manifest URL, it can smuggle its own identity into the path (`configURL: https://idp.example/${location.href}`) and the IDP learns the visited site without permission. Fix: force discovery through a fixed, RP-independent well-known path (`/.well-known/web-identity`) that only points at the real config, fetched without Origin/Referer. Any discovery URL that embeds RP-controlled path/query data is a fingerprinting vector. (FedCM §3.1, §7.3.1.)
- **K-489 — No-redirect rule on identity fetches.** Every FedCM fetch is made without following HTTP redirects, and fetched-URL origins are checked, so all fetches stay same-origin with respect to the named provider and cookie confusion is impossible. A federated flow that follows redirects on credentialed fetches lets the IDP (or an attacker) reroute cookies/tokens to another origin. (FedCM §3, §7.2.)
- **K-490 — Forbidden-header attestation beats Origin alone.** `Sec-Fetch-Dest: webidentity` is a forbidden request-header that random websites cannot set, so an IDP receiving it can trust the request came from the browser's FedCM flow — and the spec states explicitly that "just having the origin of the fetch is not a sufficient mitigation", since a call can originate from a valid RP. IDPs must check this header on credentialed requests; CORS mode on the assertion endpoint is the second layer for servers that ignore it. (FedCM §6.4.) *Adjacent to K-296/K-354 (IdP Origin check + Sec-Fetch-Dest mention) — this item adds the "Origin alone is insufficient" rule and the forbidden-header mechanism, which those items do not state.*
- **K-491 — Timing correlation across staged fetches.** A colluding RP and IDP can recover the (site, identity) pair without consent by correlating time A (API-invocation time, learned via the client-metadata fetch) with time B (a credentialed fetch that does not name the RP but arrives close in time); returning empty accounts suppresses the UI and makes the attack invisible. Mitigation is UA-side (make correlation economically impractical; one flow per page at a time). Detectors should treat silent, UI-less FedCM invocations followed by credentialed IDP fetches as suspicious. (FedCM §7.3.2.)
- **K-492 — Disconnect must consume the credential.** Each disconnect request removes at least one account from the connected-accounts set, so the disconnect endpoint cannot be abused as an eternal credentialed-request oracle to the IDP; and if the IDP errors or returns an unknown `account_id`, the UA removes *all* accounts for that (RP, IDP) pair. A disconnect flow that leaves the connected set intact after a credentialed call is a design flaw. (FedCM §3.6, §7.2.)
- **K-493 — Trusted-UI impersonation defences.** The FedCM dialog must show the origins of the parties (not just IDP branding) so a fake can never be identical to the real one; it must be invocable only from the top-level frame (or an explicitly permitted iframe); and it must never ask for a password — so a password prompt after a real FedCM flow is a detectable impersonation signal. (FedCM §6.6.)
- **K-494 — Clickjacking defences for consent dialogs.** An attacker RP can surface the FedCM dialog under a decoy button so the user's next click lands on an account. The spec recommends the UA implement at least one of: a confirmation dialog after account selection, or a limited window after the dialog appears during which user input is ignored. A consent UI with neither is clickjackable by design. (FedCM §6.9.)
- **K-495 — Directed identifiers defeat RP record-joining.** When several RPs each receive the same global identifier (email/name), they can join records out of band and build a cross-site profile — outside the UA's and IDP's view. Fix: issue a per-(IDP, RP) directed identifier (e.g. one-way hash of name + IDP + RP) that cannot be correlated across RPs. (FedCM §7.3.4.)
- **K-496 — WebDriver FedCM automation surface.** The spec defines `fedcm:accounts` capability plus `selectaccount` / `canceldialog` / `clickdialogbutton` / `accountlist` / `gettitle` / `getdialogtype` / `setdelayenabled` / `resetcooldown` commands that can simulate a user choosing an account and dismissing dialogs. These are automation-only, not web-exposed — but a test harness or a compromised automation endpoint can drive consent without a user, and a detector must know this surface exists rather than assuming every FedCM completion involved a human. (FedCM §5.)
- **K-497 — XSS on the RP steals the FedCM credential.** A malicious script running as the RP can invoke the FedCM API against a legitimate IDP and receive the token; defences are input sanitisation, CSP against inline scripts, and the RP's CSP `connect-src` allowlist, which must include the IDP's config-file origin — an unapproved IDP's FedCM UI is blocked by it. Brand-icon fetches are the exception (cross-origin, not CSP-checked) and are safe only because the UA renders them and the RP cannot inspect them. (FedCM §6.3.)
- **K-498 — Token-response precedence and the `continue_on` popup fallback.** The assertion response carries exactly one of `token` / `continue_on` / `error`, processed error → token → continue_on; `continue_on` opens a popup to finish authentication. That popup reintroduces the classic popup/postMessage attack surface — a FedCM flow with an unguarded `continue_on` fallback is only as safe as the fallback (cf. K-127). (FedCM §3.5.)
- **K-499 — Clickbait and IDP impersonation via account fields.** An attacker-controlled IDP can inject fake text ("Click here to win $100!") into the accounts-endpoint `name`/`email` fields displayed in the trusted browser UI, and can impersonate a real IDP — mitigated by UA-added, IDP-independent text (e.g. "sign in") and by always showing the parties' origins alongside branding. Account-list fields rendered in trusted UI must be treated as attacker-controlled strings. (FedCM §6.7, §6.8.)
- **K-500 — One federated flow per page at a time.** The UA should allow only one FedCM flow per page at any moment, immediately rejecting attempts to start another, bounding how many credentialed IDP fetches a page can trigger without user interaction. A design that permits parallel federated-login invocations from one page removes that bound. (FedCM §7.2.)

### 14j. Duplicates noted (not re-added)

- §4 Permissions Policy (`identity-credentials-get`, default allowlist `"self"`, `NotAllowedError`) — covered by K-295 (allow attribute on parent iframes); only the allowlist/`NotAllowedError` detail is new, recorded in §14c.
- IdP Origin-vs-clientId check + `Sec-Fetch-Dest: webidentity` + credentialed CORS — K-296, K-354 (K-490 above adds only the "Origin alone insufficient" rule and the forbidden-header mechanism).
- Connected-accounts quadruple, auto-reauth eligibility — K-355.
- Token opacity / RP must check token type / `isAutoSelected` — K-356.
- `postMessage` occurs exactly once in the draft; FedCM defines no postMessage channel — K-357.
- No web-exposed Login Status API / no `navigator.login` — K-366.
- FedCM replaces the SSO transport; popup fallback is the weak link — K-127 (K-498 above adds only the response-precedence detail and the `continue_on` mechanism).

---

## 15. RFC 9449 — OAuth 2.0 Demonstrating Proof of Possession (DPoP)

- **Title:** OAuth 2.0 Demonstrating Proof of Possession (DPoP)
- **Authors:** Daniel Fett (Authlete), Brian Campbell (Ping Identity), John Bradley (Yubico), Torsten Lodderstedt (Tuconic), Michael B. Jones (Self-Issued Consulting), David Waite (Ping Identity)
- **Year:** September 2023 (RFC, Standards Track)
- **Source URL:** https://www.rfc-editor.org/rfc/rfc9449.txt
- **Verification: FULL** — lines 0–3692 read end to end this session (§§1–13, IANA registrations, references, acknowledgements, authors' addresses).

### 15a. What it proves / defines

DPoP is an application-level mechanism for **sender-constraining** OAuth 2.0 access and refresh tokens: a client proves possession of a public/private key pair by sending a signed DPoP proof JWT in a `DPoP` HTTP header with each request, and the authorization server binds issued tokens to the public key, so a stolen token alone is unusable without the private key. It is explicitly designed for cases where transport-layer sender-constraining (mTLS, RFC 8705; Token Binding) is unavailable — notably single-page applications dynamically downloaded into a browser, where TLS client auth has poor UX and Token Binding is unsupported. DPoP is **not** a client-authentication method and **not** a substitute for HTTPS; it must always be used with TLS. It defends against token replay at a different endpoint (including replay by a counterfeit/malicious/compromised resource server), which audience restriction (`aud`) was meant to solve but proved too cumbersome in practice (despite RFC 8707 resource indicators).

**The proof.** Each HTTP request needs a unique DPoP proof JWT (JOSE header: `typ: dpop+jwt`, `alg` an asymmetric algorithm — never `none` or symmetric — `jwk` the public key, which MUST NOT contain a private key; payload claims: `jti` unique identifier, `htm` HTTP method, `htu` target URI without query/fragment, `iat` creation time; plus `ath` — base64url SHA-256 hash of the access token — when a token is presented, and `nonce` when the server supplied one). Only the HTTP method and URI are signed — a deliberate minimalism to avoid HTTP-message normalisation; body and other headers are NOT covered (see K-509). Validation (§4.3) is a 12-point checklist: at most one `DPoP` header; well-formed single JWT; all required claims present; `typ` is `dpop+jwt`; `alg` registered, asymmetric, supported, acceptable; signature verifies against the `jwk` header key; `jwk` has no private key; `htm`/`htu` match the request (with RFC 3986 syntax/scheme normalisation recommended before comparing `htu`); `nonce` matches if supplied; `iat` within an acceptable window; and, with a token, `ath` equals the token hash and the proof's public key matches the key the token is bound to.

**Binding.** The AS binds the issued token to the proof's public key (§5, §6) and returns `token_type: DPoP`; if it returns any other `token_type`, the client MUST discard the response if DPoP protection matters. The binding is conveyed either embedded in a JWT access token as the `cnf` claim's `jkt` member (JWK SHA-256 Thumbprint, RFC 7638) or via token introspection (RFC 7662) with the same `cnf`/`jkt` structure as a top-level member and `token_type: DPoP`. Refresh tokens issued to **public** clients MUST be DPoP-bound and re-validated on each use; refresh tokens of **confidential** clients are NOT DPoP-bound (client authentication already sender-constrains them, and is more flexible — e.g. it allows credential rotation without invalidating refresh tokens). A public client may receive a `Bearer` access token with a DPoP-bound refresh token and still gain protection even if resource servers do not support DPoP.

**Resource access (§7).** A DPoP-bound token is sent as `Authorization: DPoP <token>` plus a `DPoP` proof header carrying the `ath` claim. The resource server MUST check the proof (§4.3) and that the proof's public key matches the token's bound key, and MUST NOT grant access unless all checks pass. Challenges use `401` + `WWW-Authenticate: DPoP` with optional `realm`, `scope`, `error` (`invalid_token`, `invalid_dpop_proof`, `use_dpop_nonce`), `error_description`, and `algs` (space-delimited acceptable JWS algs). §7.2 is a downgrade rule: a resource supporting both Bearer and DPoP **MUST reject a DPoP-bound token presented as Bearer**; a DPoP-unaware resource would silently accept it as Bearer, which is what makes phased upgrades work but is exactly the downgrade an attacker wants. §7.3: DPoP proofs make requests non-idempotent (jti/iat/nonce enforcement) — clients SHOULD generate a fresh proof even when retrying idempotent requests.

**Nonces (§§8–9).** The AS (or RS) may supply an opaque, unpredictable nonce via the `DPoP-Nonce` response header; a request without the required nonce fails with `use_dpop_nonce` (400 from the AS, 401 + `WWW-Authenticate: DPoP error="use_dpop_nonce"` from the RS), and the client retries with the nonce in the proof. Nonces may also be rotated in 200 OK responses; responses carrying them should be uncacheable (`Cache-Control: no-store`). AS nonces and RS nonces are distinct and must not be confused with each other or with the OIDC ID-token nonce. CORS note: `DPoP-Nonce` and `WWW-Authenticate` are not CORS-safelisted response headers — the server must list them in `Access-Control-Expose-Headers` for browser clients to read them.

**Code binding (§10).** The optional `dpop_jkt` authorization-request parameter (the JWK Thumbprint of the PoP public key, same value as `jkt`) binds the authorization code to the client's key end to end; the AS MUST reject a token request whose proof key thumbprint does not match. With PAR (RFC 9126) there are two mechanisms — `dpop_jkt` in the PAR body, or a `DPoP` header on the PAR request (treated as if its key thumbprint had been supplied via `dpop_jkt`) — an AS supporting PAR + DPoP MUST support both, and MUST reject if both are used and disagree. `dpop_jkt` only gives PKCE-like protection when a unique DPoP key is used per authorization request.

**Security considerations (§11).** Proof replay (§11.1): a captured proof can be replayed at the same endpoint (method+URI are enforced by the claims), so servers MUST accept proofs only briefly after creation (seconds/minutes) and SHOULD track `jti` for single-use within the window (not always feasible behind stateless replicas); store only hashes of large `jti` values to avoid memory exhaustion; server nonces can encode server time to defeat clock skew. **Pre-generation (§11.2):** anyone controlling the client — including the legitimate user — can pre-generate proofs with future `iat` values and exfiltrate them (the bank-employee example: pre-generate on a bank computer, copy elsewhere, bypass audit controls); with pre-generation, "all that is actually being proved … is possession of a DPoP proof — not of the proof-of-possession key". Only server-provided unpredictable nonces prevent this; without nonces, deployments SHOULD NOT issue long-lived DPoP tokens. **Nonce downgrade (§11.3):** once a nonce has been provided, the server MUST NOT accept proofs without it. **Untrusted code in the client (§11.4):** if an adversary can run code in the client context (XSS, remote code inclusion), DPoP's security is no longer guaranteed. A non-extractable key (WebCrypto, HSM) stops key exfiltration but not live use: the attacker can mint proofs while the client is online and use tokens on the victim's or their own device, can pre-compute future-dated proofs and exfiltrate them with the token, and — most sharply — can launch a **silent authorization grant in an iframe** and associate the resulting tokens with an attacker-controlled DPoP key, then use them offline on their own device. CSP is named as a second layer of defence. **JWT swapping (§11.5):** servers MUST verify `typ` is `dpop+jwt` so JWTs minted for other purposes cannot be reused as proofs. **Signature algorithms (§11.6):** only secure asymmetric algorithms; `none` MUST NOT be allowed. **Request integrity (§11.7):** DPoP signs only method+URI; TLS carries message integrity. **Binding (§§11.8–11.10):** the `jkt`/`ath`/`dpop_jkt` bindings all rely on SHA-256 second-preimage/collision resistance; the single-hash-function choice is deliberate (simplicity, avoiding agility mistakes) and any future change would define new members/claims/parameters. **Client-identity binding (§11.11):** DPoP is bound to client authentication only by sharing a TLS tunnel, not cryptographically — the auth or the proof could have been copied into the tunnel.

### 15b. Taint / source / sink / propagation model

No formal taint model — a protocol specification with a threat model. The "tainted" object is the **token**: a bearer token is usable by anyone who holds it, so the protocol's whole design is to make the token unusable without a second, independently-held factor (the private key). Sources: the token endpoint (binds token → public key at issuance), the DPoP proof (binds request → key at use). Sinks: any resource server that accepts the token — which must verify three bindings (proof signature vs `jwk`, proof key vs token's `jkt`, proof `ath` vs token value) before granting access. Propagation: token travels front-channel/back-channel as before, but its *usability* is now gated on a fresh per-request signature over (method, URI, time, unique id, token hash, server nonce). The residual propagation paths the RFC names are: proof replay within the time window (bounded, not eliminated), proof pre-generation with future timestamps (eliminated only by server nonces), and XSS in the client context (live use and silent-grant key rebinding — out of scope, no defence at this layer). For the OAuth postMessage platform: DPoP/SD-JWT binding is a **severity modifier** on every token-leak finding (already K-297) — a token broadcast via postMessage is far less damaging if it is DPoP-bound and the key is non-extractable, and far more damaging if the same page also leaks the means to mint proofs.

### 15c. PATTERNS (proposed → K-501–K-513)

- **K-501 — DPoP proof binds method + URI + time + key.** A DPoP proof is a signature over the request (htm, htu without query/fragment, iat, unique jti) plus the signer's public key in the `jwk` header — it is a proof about *this* request, not a reusable credential. Replay is bounded by a short acceptance window (seconds/minutes) and, where feasible, single-use `jti` tracking. A detector that finds a DPoP proof reused across requests, or accepted long after `iat`, has found a replay hole. (RFC 9449 §4.)
- **K-502 — `ath` binds the proof to the token value.** The proof's `ath` claim (base64url SHA-256 of the access token) prevents token swapping: without it, a captured proof for AT1 could be replayed with AT2, changing the rights of the request — including across rotated tokens for the same client/resource-owner pair. A proof presented without `ath`, or with an `ath` that does not match the presented token, must be rejected. (RFC 9449 §§4.2, 7.)
- **K-503 — `jkt` binds the token to the key; Bearer downgrade is a hole.** The token carries the JWK SHA-256 Thumbprint of the bound key (`cnf.jkt`, in the JWT or via introspection); the resource server must verify the proof's key matches it, and a resource supporting both schemes MUST reject a DPoP-bound token presented as `Bearer`. A DPoP-unaware resource silently accepting it as Bearer is the downgrade path. (RFC 9449 §§6, 7.2.)
- **K-504 — Server-provided nonce defeats proof pre-generation.** A client chooses its own `iat`, so anyone controlling the client — including the legitimate user — can pre-generate proofs with future timestamps and exfiltrate them; then "all that is actually being proved … is possession of a DPoP proof — not of the proof-of-possession key". Only an unpredictable server-supplied nonce (`DPoP-Nonce`, `use_dpop_nonce` challenge) proves live possession. Without nonces, deployments must use short-lived tokens. (RFC 9449 §§8, 11.2.)
- **K-505 — Nonce downgrade rule.** Once a server has provided a DPoP nonce to a client, it MUST NOT accept proofs without the nonce claim. Accepting a nonce-less proof after issuing a nonce silently drops the pre-generation defence. (RFC 9449 §11.3.)
- **K-506 — XSS defeats DPoP twice: live use and silent-grant key rebinding.** With code running in the client context, a non-extractable key stops exfiltration but not live proof-minting while the client is online, future-dated pre-computed proofs exfiltrated with the token, or — sharpest — a silent authorization grant launched in an iframe that associates the new tokens with an attacker-controlled DPoP key, usable offline on the attacker's device. DPoP is not a substitute for preventing XSS; CSP is the named second layer. (RFC 9449 §§2, 11.4.)
- **K-507 — `dpop_jkt` binds the authorization code to the key end to end.** The optional `dpop_jkt` parameter (JWK Thumbprint of the PoP key) makes a captured authorization code unusable with an attacker key; the AS MUST reject a token request whose proof key does not match. With PAR, both `dpop_jkt` and the `DPoP`-header mechanism must be supported and must agree. The protection is PKCE-equivalent only when a unique DPoP key is used per authorization request. (RFC 9449 §10.)
- **K-508 — A DPoP proof alone is not authentication.** A valid proof demonstrates key possession and, with a key-bound token, adds assurance about the presenter — but "a valid DPoP proof JWT is not sufficient alone to make access control decisions". Any flow that gates access on a proof without the bound token is misusing the mechanism. (RFC 9449 §4.)
- **K-509 — DPoP signs method + URI only, not body or headers.** The proof covers `htm` and `htu` and nothing else — an intentional simplification to avoid HTTP normalisation. Request integrity (body, other headers) is TLS's job; a replay that modifies message contents is possible if TLS is bypassed, and extensions must add claims to cover more. (RFC 9449 §§4.2, 11.7.)
- **K-510 — `typ: dpop+jwt` and asymmetric-only algorithms block JWT swapping.** Servers MUST verify the `typ` header is `dpop+jwt` so JWTs minted for other purposes cannot be reused as proofs, and MUST allow only secure asymmetric algorithms — `none` and symmetric (MAC) algorithms are forbidden. A verifier that skips the `typ` check or accepts `alg: none` has a type-confusion hole. (RFC 9449 §§4.2–4.3, 11.5, 11.6.)
- **K-511 — Refresh-token binding asymmetry.** Refresh tokens issued to public clients MUST be DPoP-bound and re-validated on every use; confidential clients' refresh tokens are NOT DPoP-bound because client authentication already sender-constrains them (and allows credential rotation without invalidating tokens). A public client issued a Bearer access token with a DPoP-bound refresh token still gains protection even if resource servers ignore DPoP. (RFC 9449 §5.)
- **K-512 — CORS exposure of DPoP headers.** `DPoP-Nonce` and `WWW-Authenticate` are not CORS-safelisted response headers; a server must list them in `Access-Control-Expose-Headers` or browser-based clients cannot read the nonce/challenge at all. A DPoP deployment that works for native clients but silently fails in browsers has usually missed this. (RFC 9449 §§7.1, 8.)
- **K-513 — DPoP breaks request idempotency.** Because each proof carries a unique `jti` (and possibly `iat`/`nonce` enforcement), a request that was idempotent may no longer be — clients SHOULD generate a fresh proof even when retrying idempotent requests after transient errors. Replaying the same proof on retry is a detectable client bug and a replay signal. (RFC 9449 §7.3.)

### 15d. Duplicates noted (not re-added)

- DPoP/SD-JWT binding as a severity modifier on token-leak findings — K-297 (this section adds the mechanism detail behind it).
- FAPI 2.0 headline (PAR + PKCE S256 + DPoP/mTLS sender-constrained tokens) — covered in the FAPI 2.0 item (round 2 part B).

---

## 16. RFC 9901 — Selective Disclosure for JSON Web Tokens (SD-JWT)

- **Title:** Selective Disclosure for JSON Web Tokens (SD-JWT)
- **Authors:** Daniel Fett (Authlete), Kristina Yasuda (Keio University), Brian Campbell (Ping Identity)
- **Year:** November 2025 (RFC, Standards Track)
- **Source URL:** https://www.rfc-editor.org/rfc/rfc9901.txt
- **Verification: FULL** — lines 0–8446 read end to end this session (§§1–12, Appendices A.1–A.5, Appendix B, acknowledgements, authors' addresses).

### 16a. What it proves / defines

SD-JWT decouples issuance from presentation: an Issuer signs a JWT containing many claims and gives it to a Holder, who later presents it to different Verifiers, disclosing only a subset of claims to each. The mechanism is **salted hashes**: for each selectively disclosable claim, the Issuer puts a digest in the signed payload instead of the cleartext. A Disclosure is the base64url encoding of `[salt, claim name, claim value]` (object properties) or `[salt, value]` (array elements); the digest is computed over the US-ASCII bytes of the base64url-encoded Disclosure itself (not the decoded bytes), using `_sd_alg` (default `sha-256`). Digests for object properties live in an `_sd` array at any level of the hierarchy; array-element digests replace the element with a `{"...": "<digest>"}` object. The same digest MUST NOT appear twice; the Issuer MUST hide the original claim order (shuffle/sort the `_sd` array). The compact serialization is `<Issuer-signed JWT>~<D.1>~…~<D.N>~` (trailing tilde mandatory; a trailing empty component marks a bare SD-JWT, a KB-JWT in that position marks SD-JWT+KB). The Holder MUST NOT send a Disclosure not in the issued SD-JWT or send one twice, and MUST NOT reveal salt values except via the Disclosure itself.

**Key Binding (SD-JWT+KB, §3.3, §4.3).** Optional but decisive: the SD-JWT carries the Holder's public key (or a reference) in the `cnf` claim (RFC 7800, `jwk` method suggested), and the Holder signs a Key Binding JWT over the presentation: JOSE header `typ: kb+jwt`, `alg` (never `none`); payload `iat`, `aud` (the intended Verifier, single string), `nonce` (freshness/transaction binding, server-supplied), `sd_hash` (hash of the exact presented SD-JWT string — issuer JWT + selected Disclosures + tildes — using the same hash algorithm). Without Key Binding, a Verifier only learns the credential was issued by a particular Issuer; anyone who obtains it can replay it, and a malicious Verifier can re-present it to another Verifier that does not require binding.

**Verification (§7).** §7.1 (SD-JWT): split the parts; validate the issuer signature (`none` MUST NOT be accepted; issuer and signing key validated; `_sd_alg` understood and secure); for each Disclosure compute its digest and match it against embedded digests (recursively — digests may live inside other Disclosures); a Disclosure whose contents are not a 3-element (object) or 2-element (array) array, whose claim name is `_sd` or `...`, or whose claim name already exists at that level → reject; unmatched digests are ignored; unmatched array elements are removed; `_sd` and `_sd_alg` are stripped from the processed payload; duplicate digests anywhere → reject; any Disclosure not referenced by a digest → reject; finally check validity claims (`nbf`, `exp`, `aud`) and reject if a required validity-controlling claim is missing. §7.2 (Holder): the Issuer provides an SD-JWT, never an SD-JWT+KB (a received +KB MUST be rejected); the Holder verifies each selected Disclosure "connects" (its hash is in the issuer JWT or in another selected Disclosure) and assembles the presentation, adding a KB-JWT if required. §7.3 (Verifier): the KB requirement MUST be decided from the Verifier's policy **before** verification and MUST NOT be based on whether a KB-JWT was provided; if KB is required and a bare SD-JWT arrives → reject; KB validation checks the key is the one in the SD-JWT's `cnf`, `typ` is `kb+jwt`, `iat` within an acceptable window, `nonce`/`aud` bind the transaction to this Verifier, and `sd_hash` matches the presented SD-JWT.

**Nested data (§6) and recursive disclosures (§4.2.6).** The Issuer decides per claim, per level, whether it is selectively disclosable — flat (whole `address` object as one Disclosure), structured (each sub-claim separately), or recursive (the field and its sub-fields both disclosable). Recursive disclosures create dependencies: a nested Disclosure cannot be used without its parent Disclosure, and every Disclosure in a presentation must "connect" to the issuer-signed JWT directly or via another Disclosure.

**JWS JSON Serialization (§8, optional).** An alternative format using JWS JSON Serialization with new unprotected header parameters `disclosures` (array) and `kb_jwt`. To compute `sd_hash`, the Verifier MUST temporarily assemble the compact serialization. Unprotected headers other than `disclosures` are not covered by the digest and are not protected against tampering.

**Security considerations (§9).** Mandatory issuer signing (§9.1): an unsigned issuer JWT lets an attacker change `email` and take over an account or add fake qualifications. Disclosure manipulation (§9.2): a Holder can change Disclosure values; a naive Verifier that extracts values without checking digests is vulnerable — and in a structured SD-JWT it could not even place the claim correctly without the digest check. Salt entropy (§9.3): the whole concealment guarantee rests on the salt — each salt MUST be cryptographically random, independently chosen per claim, RECOMMENDED ≥128 bits, never revealed except with its Disclosure; otherwise a Verifier can enumerate the value space and brute-force digests. Hash choice (§9.4): the hash MUST be preimage-resistant and computationally hiding, second-preimage resistant, and SHOULD be collision-resistant, with collision resistance matched to the signature scheme (ES512 needs ≥256-bit collision resistance, e.g. SHA-512); registry membership alone does not imply suitability (truncated `sha-256-32`/`sha-256-64` are unfit). Key Binding (§9.5): see K-516. Concealing claim names (§9.6): selectively disclosable claim names are hidden, but permanently disclosed claim names (including keys of objects containing concealed claims) are not — Issuers must design structure accordingly. Selectively disclosable validity claims (§9.7): an Issuer MUST NOT make validity-critical content selectively disclosable — `iss`, `aud` (individual array entries MAY be), `exp`, `nbf`, `cnf` SHOULD be treated as security-critical; Verifiers MUST ensure the validity claims they need are present/disclosed. Forwarding (§9.9): anyone holding an SD-JWT can forward it (possibly with a reduced disclosure set) to any Verifier that does not enforce Key Binding. Integrity (§9.10): in a bare SD-JWT the *set* of Disclosures is not integrity-protected (Disclosures can be added/removed and it stays valid); in an SD-JWT+KB the KB-JWT signature covers the exact presented set. Explicit typing (§9.11): profiles SHOULD specify a `typ` (e.g. `example+sd-jwt`, `dc+sd-jwt`) and Verifiers SHOULD check it, to prevent JWT-confusion attacks (RFC 8725 §3.11). Key lifecycle (§9.12): NIST SP 800-57 practices for generation/storage/rotation/revocation/disposal.

**Privacy considerations (§10).** Unlinkability (§10.1): four kinds — presentation unlinkability, Verifier/Verifier unlinkability, Issuer/Verifier unlinkability with an honest Verifier, and with a careless/colluding/compromised/coerced Verifier. The last is **unachievable** for salted-hash approaches (SD-JWT, mDL/mDoc, SD-CWT): the issuer-signed credential is presented directly, so a Verifier can always forward it to the Issuer — colluding Verifiers and Issuers can know they saw the same credential even with zero claims disclosed. Batch issuance (a batch of credentials with fresh keys and salts per credential, and `iat`/`exp`/`nbf` randomised within a period or rounded) achieves presentation and Verifier/Verifier unlinkability; revocation callbacks to the Issuer are a usage side channel (timing included). Storage (§10.2): minimise stored data — Issuers SHOULD NOT store the issuer-signed JWT or Disclosures after issuance; Holders SHOULD store encrypted (hardware-backed keys for the KB key); Verifiers SHOULD NOT store them after verification; expired credentials SHOULD be deleted promptly; signed user data is high-value because third parties can verify its authenticity. Transport (§10.3): confidentiality is the transport's job (TLS); SD-JWTs transmitted via URL or into logs SHOULD be encrypted with JWE. Decoy digests (§10.4, §4.2.5): RECOMMENDED when the claim count — or the existence of a conditional claim (e.g. a membership number present only for members) — is itself a side channel; decoys are random hashes with no Disclosure. Issuer identifier (§10.5): a single-purpose Issuer leaks information by its identity alone (the cancer-registry / military / rehab-centre examples); mitigations are a shared issuer identifier across a group or a group signature scheme. Appendix B explains the design choice of hashing the base64url-encoded Disclosure string ("source string hardening") instead of canonicalising JSON (RFC 8785 JCS): it avoids needing a canonicalisation library and tolerates JSON encoding variations, since the digest is computed over a predefined byte string; mixed approaches (transferring both original JSON and a digest string) risk time-of-check-time-of-use inconsistencies.

### 16b. Taint / source / sink / propagation model

No formal taint model — a credential format with a threat model. The "tainted" object is the **claim**: its value is concealed behind a salted digest in the signed payload and is revealed only when the Holder ships the matching Disclosure. Sources: the Issuer (mints digests + Disclosures) and the Holder (selects which Disclosures to ship). Sinks: Verifiers, which must recompute digests against the signed payload before trusting any value — a Verifier that consumes Disclosure values without the digest check has a sink with no guard. Propagation: the credential (issuer-signed JWT) propagates verbatim to every Verifier, so the Issuer's signature itself is a linkability identifier that survives even zero disclosure; the KB-JWT propagates a second binding (presentation → holder key → transaction nonce/aud). The residual propagation paths the RFC names are: replay/forwarding of a bare SD-JWT to any non-KB-enforcing Verifier, disclosure-set manipulation on a bare SD-JWT (add/remove Disclosures undetected), salt/value brute-forcing on low-entropy salts, and issuer-side correlation via revocation callbacks. For the OAuth postMessage platform: SD-JWT+KB is a **severity modifier** on token/credential-leak findings (already K-297) — a credential broadcast via postMessage is replayable only if the receiving Verifier does not require Key Binding, and the KB-JWT's `aud`/`nonce`/`sd_hash` binding is what stops the replay; a bare SD-JWT in a postMessage is a bearer credential.

### 16c. PATTERNS (proposed → K-514–K-527)

- **K-514 — Salted-hash selective disclosure.** Claims are replaced in the signed payload by digests of `[salt, claim name, claim value]`; a non-disclosed claim stays hidden behind its digest. The privacy guarantee is entirely the salt: ≥128-bit cryptographically random, unique per claim, never revealed except inside its own Disclosure; the digest is computed over the base64url-encoded Disclosure string itself (source-string hardening), so no JSON canonicalisation is needed and encoding variations are tolerated. A low-entropy or reused salt lets a Verifier brute-force the value space from the digest. (RFC 9901 §§4.2, 9.3, App. B.)
- **K-515 — KB-JWT binds the presentation to holder key + transaction + exact disclosure set.** The Key Binding JWT (`typ: kb+jwt`) signs `iat`, `aud` (this Verifier), `nonce` (this transaction) and `sd_hash` (hash of the exact presented SD-JWT string). Without it, anyone holding the credential can replay it, and a malicious Verifier can re-present it elsewhere. With it, the *set* of selected Disclosures is also integrity-protected — in a bare SD-JWT the disclosure set is NOT integrity-protected and Disclosures can be added or removed undetected. (RFC 9901 §§3.3, 4.3, 9.5, 9.10.)
- **K-516 — The KB requirement must come from policy, never from the presentation.** A Verifier MUST decide whether Key Binding is required before verifying, and MUST NOT base the decision on whether the Holder supplied a KB-JWT — otherwise an attacker strips the KB-JWT from an SD-JWT+KB and presents the bare SD-JWT. A Verifier that accepts a bare SD-JWT because "no KB-JWT was offered" has a strip-and-replay hole. (RFC 9901 §§7.3, 9.5.)
- **K-517 — Naive Verifier disclosure manipulation.** A Verifier that extracts claim values from Disclosures without recomputing digests against the signed payload accepts Holder-forged values — and in a structured SD-JWT it cannot even place the claim correctly without the digest check. Digest verification is the guard on the disclosure sink, not an optional step. (RFC 9901 §§7.1, 9.2.)
- **K-518 — Validity claims must not be selectively disclosable.** `iss`, `aud`, `exp`, `nbf`, `cnf` are security-critical: an Issuer MUST NOT make validity-controlling content selectively disclosable, and a Verifier MUST ensure the validity claims it needs are present (or disclosed) during validation — because Issuers may still hide them, a Verifier cannot assume they are in plaintext. A credential whose `exp` or `cnf` is hidden from the Verifier cannot be validated. (RFC 9901 §§7.1, 9.7.)
- **K-519 — Recursive disclosures form a dependency chain.** A nested Disclosure is unusable without its parent Disclosure; every Disclosure in a presentation must "connect" to the issuer-signed JWT directly or via another Disclosure, and any Disclosure not referenced by a digest — or any digest appearing twice — forces rejection. A presentation with a dangling Disclosure is malformed, not merely incomplete. (RFC 9901 §§4.2.6, 7.1, 7.2.)
- **K-520 — Salt entropy is the whole privacy guarantee.** The concealment of non-disclosed claims rests on high-entropy, independently chosen salts; a short or predictable salt lets a Verifier enumerate the claim's value space and match digests. The same plaintext must never produce the same digest across claims. (RFC 9901 §9.3.)
- **K-521 — Hash must be hiding, second-preimage resistant, and strength-matched.** The disclosure hash MUST be computationally hiding and second-preimage resistant, and SHOULD be collision-resistant with strength matched to the signature scheme (ES512 needs ≥256-bit collision resistance, e.g. SHA-512). Registry membership alone does not imply suitability — truncated digests such as `sha-256-32`/`sha-256-64` are unfit for security use. (RFC 9901 §9.4.)
- **K-522 — Unlinkability limits of salted-hash credentials.** Colluding Verifiers and Issuers can link presentations by the issuer signature itself even with zero claims disclosed; Issuer/Verifier unlinkability against a careless/colluding/coerced Verifier is unachievable for salted-hash schemes (SD-JWT, mDL, SD-CWT). Batch issuance with fresh keys and salts per credential plus randomised/rounded time claims achieves presentation and Verifier/Verifier unlinkability; revocation callbacks to the Issuer leak usage (including via timing). (RFC 9901 §10.1.)
- **K-523 — Forwarding and disclosure-set stripping.** Any possessor of an SD-JWT can forward it to a Verifier that does not enforce Key Binding, possibly with a reduced disclosure set; Key Binding enforcement is the only defence. A credential format that relies on the Holder's good faith for non-forwarding is a bearer credential. (RFC 9901 §9.9.)
- **K-524 — Decoy digests hide the claim count.** The number of digests — or the presence of a conditional claim (e.g. a membership number present only for members) — is itself a side channel; Issuers SHOULD add random decoy digests (hashes of random data, no Disclosure) when the count or a conditional claim's existence leaks information, trading size for privacy. (RFC 9901 §§4.2.5, 10.4.)
- **K-525 — Explicit typing prevents JWT confusion.** Profiles SHOULD specify an explicit `typ` (e.g. `example+sd-jwt`, `dc+sd-jwt` for SD-JWT VC) and Verifiers SHOULD check it; the KB-JWT's `typ: kb+jwt` is REQUIRED. An untyped SD-JWT can be mistaken for another kind of JWT (RFC 8725 §3.11 confusion attacks). (RFC 9901 §§4.3, 9.11.)
- **K-526 — JWS JSON Serialization unprotected-header gap.** In the JSON serialization, `disclosures` and `kb_jwt` live in unprotected headers; other unprotected headers are not covered by any digest and are tamperable, and `sd_hash` must be computed over a temporarily assembled compact serialization. A Verifier that trusts unprotected-header content beyond `disclosures`/`kb_jwt` is trusting unsigned data. (RFC 9901 §8.)
- **K-527 — Transport and storage confidentiality for signed credentials.** Signed user data is high-value because anyone can verify its authenticity; SD-JWTs in URLs or logs SHOULD be encrypted with JWE, and parties SHOULD NOT store issuer-signed JWTs or Disclosures longer than necessary (Issuers not at all after issuance, Holders encrypted with hardware-backed keys, Verifiers not at all after verification, expired credentials deleted promptly). A logged SD-JWT is a leaked credential, not a log line. (RFC 9901 §§10.2, 10.3.)

### 16d. Duplicates noted (not re-added)

- DPoP/SD-JWT binding as a severity modifier on token-leak findings — K-297 (this section adds the SD-JWT mechanism detail behind it).
- `cnf`/`jkt` JWK-thumbprint confirmation — covered in §15 (RFC 9449) as K-503; SD-JWT reuses the same `cnf` mechanism (RFC 7800) for the Holder's key.

## 17. Hardt, Parecki (ed.) & Lodderstedt — OAuth 2.1 Authorization Framework, draft-17 (31 Oct 2026) — FULL

- **Source:** https://www.ietf.org/archive/id/draft-ietf-oauth-v2-1-17.txt (10,563 lines, plain text; 111 pages). Also at https://datatracker.ietf.org/doc/draft-ietf-oauth-v2-1/ (same -17). GitHub source: https://github.com/oauth-wg/oauth-v2-1. Expires 4 May 2027; obsoletes RFC 6749 and RFC 6750 if approved.
- **Verification:** FULL — read 0–10563 end to end this session (lines 0–432 read pre-compaction, 432–10563 in this session). Note: round 2 recorded the draft as 8,478 lines — that was the datatracker HTML rendering; the plain .txt is 10,563 lines.
- **What it is:** Consolidates RFC 6749 (OAuth 2.0), RFC 8252 (native apps), RFC 7636 (PKCE), RFC 10017 (browser-based apps), RFC 9700 (security BCP) and RFC 6750 (bearer usage) into one Standards-Track framework, and removes the features RFC 9700 found insecure. Three grant types only: authorization code, refresh token, client credentials. No version-signalling mechanism is defined (§1.8: "This specification does not define a way for a client or authorization server to signal which version it implements") — the AS decides per-client by configuration.
- **What it proves/defines (normative core):**
  - PKCE is mandatory for ALL clients (S256 only; `plain` explicitly forbidden, §7.5.2); `code_challenge`/`code_challenge_method` REQUIRED, AS MUST support and enforce them, AS MUST associate the challenge with the code, token endpoint MUST reject when none was associated. Sole exception (§7.5.1): confidential client + reasonable assurance it implements the OIDC nonce mechanism properly — and even then PKCE is still RECOMMENDED. Relying on client-side nonce validation is weaker: the AS cannot confirm the client protected itself, and tokens are issued before the client ever rejects the ID token.
  - Redirect URIs: complete URI (incl. path) must be registered; comparison is exact, case-sensitive, character-by-character string comparison with NO normalization (RFC 3986 §6.2.1); only exception is loopback IP redirect URIs, where the port may vary. Redirect URI MUST NOT include a fragment; its query component MUST NOT include authorization-response parameters. Wildcard domains/paths/query components are forbidden (§7.3.2).
  - Authorization code: bound to client_id, code_challenge and redirect_uri; max lifetime 10 minutes RECOMMENDED; single-use — a second valid token request with the same code MUST be denied and the AS SHOULD revoke all tokens previously issued from that code (§4.1.3).
  - `iss` (RFC 9207 issuer identifier) is now REQUIRED in the authorization response AND the error response (§4.1.2, §4.1.2.1); -17 change history: "-16: Make iss response parameter required to be sent by the AS (let clients choose the mix-up mitigation still)".
  - Token request in the authorization-code flow NO LONGER contains `redirect_uri` (§10.2): PKCE replaces its anti-injection role. Dual-stack ASs MUST still accept and enforce it for OAuth 2.0 clients.
  - Tokens: access tokens opaque to the client (MUST NOT parse); bearer tokens MUST NOT be sent in a URI query parameter and RSs MUST ignore tokens there; token responses MUST carry `Cache-Control: no-store`; refresh tokens MUST be bound to scope and RSs as consented; for public clients refresh tokens MUST be sender-constrained (DPoP/mTLS) or one-time-use (rotation); token-guessing probability MUST be ≤ 2^-128, SHOULD ≤ 2^-160 (§7.7).
  - Client authentication: one method per request (MUST NOT use more than one); `client_secret_post` (body) MUST be supported, `client_secret_basic` MAY; asymmetric methods (mTLS, private_key_jwt per RFC 7523bis) RECOMMENDED. A statically included shared secret in a native app or browser-based app is identification only, never identity (§8.1, §9.3.1); ASs MUST NOT require it.
  - Browser-based apps (§9, normative requirements imported from RFC 10017): three architecture patterns in decreasing security order — BFF (§9.1, no tokens in the browser), token-mediating backend (§9.2, refresh token held by backend), browser-based OAuth client (§9.3, public client, PKCE + exact redirect matching + CSRF defence). Implicit and ROPC grants MUST NOT be used. §9.3.3 (in-browser communication): flows in a popup/iframe use postMessage, and "both the initiator origin and the receiver origin of a postMessage MUST be verified using the mechanisms provided by the postMessage API" — the exact sentence round 2 corrected in the RFC 10017 quotation, now normative in 2.1 itself (see also RFC 9700 §4.17).
- **Taint/source/sink/propagation model:** The draft is a protocol spec, not a taint paper; its model is a credential-flow model: sources = authorization endpoint (code + `iss` + `state`), token endpoint (access/refresh tokens), redirect URI query string (code carrier); sinks = token endpoint (code exchange), resource server (token presentation), browser storage (token persistence); propagation = redirect chain (AS → UA → redirect URI), postMessage bridge (popup/iframe → opener), Referer header (redirect-URI URL → third-party subresources), cookies (BFF session). Every propagation hop in §7 is guarded by a binding rule: code↔challenge, code↔redirect URI, token↔audience/scope, refresh token↔client, response↔issuer (`iss`), request↔user agent (challenge/nonce binding).
- **Key security sections and their rules:**
  - §2.3.6 Redirect endpoint content: any script in the redirect response executes with full access to the code in the URL; the code may also leak via Referer to embedded images/stylesheets. Client SHOULD NOT include third-party scripts; if it does, its own extraction scripts MUST execute first.
  - §2.4.1 client_secret MUST NOT be included in the target URI (body only).
  - §3.1 CORS MUST NOT be supported at the authorization endpoint; §3.2 CORS MUST be supported at the token endpoint (and metadata/revocation/introspection/userinfo) for browser-based apps.
  - §4.3.1 refresh-token replay detection for public clients: sender-constrained tokens OR rotation (rotation's breach signal: a presented invalidated token proves compromise, but the AS cannot tell which party is the attacker, so it revokes the active token AND the grant).
  - §4.3.3 rotation lost-response failure mode: if the rotation response is lost, the client holds only an invalidated refresh token and must re-authorize; sender-constrained tokens avoid this.
  - §7.4 Client impersonating resource owner: if client_id and user identifiers share a namespace (e.g. client chooses its own client_id = a victim's `sub`), the RS can confuse a client-credentials token with a user token. AS SHOULD NOT let clients influence client_id/claims that can collide; otherwise it MUST give the RS another way to distinguish the two token types.
  - §7.5.1 code injection: challenge/nonce MUST be transaction-specific and securely bound to the client AND the user agent where the transaction started; fresh values after an error.
  - §7.5.2 PKCE plain: forbidden because it offers no protection against an attacker who can read the authorization request (Attacker A4, RFC 9700); the "constrained device" argument is obsolete because TLS 1.2+ mandates SHA-256. Supporting plain creates an unverifiable downgrade vector: the server cannot distinguish a legitimate constrained client from an attacker-modified request claiming to be constrained.
  - §7.5.3 code reuse: revoke issued tokens ONLY if the replayed request is itself valid (code_verifier + client auth correct); revoking on an invalid replay hands the attacker a DoS against the legitimate client's tokens.
  - §7.5.4 307: AS MUST NOT use 307 after a credential POST — the UA would re-POST the user's credentials to the client. Only 303 unambiguously rewrites POST→GET; 302 is UA-dependent.
  - §7.9 Consent phishing (new in -16): attacker registers an attacker-controlled client, crafts an authorization request, delivers the URL by phishing; the victim authenticates normally at the legitimate AS — including through phishing-resistant factors — and consents to the attacker's client. Phishing-resistant authenticators do NOT protect against consent phishing. Mitigations: control client registration/scope eligibility, verify developer identity for sensitive scopes, show client name + developer/org + scopes at the consent prompt, let users/administrators list and revoke grants (RFC 7009).
  - §7.10 CSRF: code_verifier or OIDC nonce gives the same protection as a state CSRF token — but only if the AS actually supports the intended code_challenge_method (AS MUST advertise supported methods via metadata); otherwise state/nonce MUST be used. If state carries application state whose integrity matters, it MUST be protected against tampering/swapping (bind to browser session and/or signed/encrypted state, draft-bradley-oauth-jwt-encoded-state).
  - §7.11 Clickjacking: AS MUST prevent it; CSP level 2+ (frame-ancestors + script-src) SHOULD be used on the authorization endpoint and every login/consent/error page, combined with X-Frame-Options/frame-busting for legacy UAs.
  - §7.12 Injection/input validation: AS and client MUST treat parameters as potentially malicious external input — access token, `state` and `redirect_uri` named explicitly.
  - §7.13 Open redirection: client MUST NOT expose open redirectors (allowlist or authenticated origin+integrity). AS as open redirector: even with a correctly registered redirect URI, an attacker who registers a client via DCR can (1) send an erroneous request so the AS redirects to the phishing site with the error, (2) send a valid request and get redirected to the phishing site even if the user DECLINES consent, (3) send a silent `prompt=none` request and get auto-redirected. AS MUST authenticate the user first and SHOULD only auto-redirect if it trusts the redirect URI.
  - §7.15 Mix-up: client MUST store the issuer per authorization request, bind it to the user agent, and check the response came from the correct issuer; the subsequent token request MUST go to the same issuer. Storing just the AS URL is NOT sufficient — an attacker can declare the honest AS's authorization endpoint URL while pointing the token endpoint at itself; the issuer identifier must identify the (authorization endpoint, token endpoint) tuple. Defence 1 (issuer identification via required `iss`, RFC 9207) is robust and simple. Defence 2 (distinct redirect URI per issuer) is harder to deploy and circumventable: an attacker can register a new client at the honest AS using the redirect URI the victim assigned to the attacker's AS, then run the attack with the new client_id — so it SHOULD only be used if other options are unavailable.
  - §8 Native apps: MUST use an external user agent (browser / in-app browser tab RECOMMENDED); embedded user agents (web-views) are unsafe by definition — the host app can record every keystroke, auto-submit consent forms, copy session cookies, and WebAuthn origin-bound mechanisms are disabled. Fake external UAs (§8.5.2): when all good actors use external UAs, anyone faking one is provably bad and detectable/blockable; if good actors use embedded UAs too, bad actors need no fake and are harder to detect. Claimed-https redirect URIs SHOULD be preferred (OS guarantees destination-app identity; still do not authenticate the client). Loopback: use IP literals (127.0.0.1/[::1]), NOT `localhost` (may listen on non-loopback interfaces, firewall/host-resolution dependent); AS MUST allow any port for loopback IP URIs; loopback interception by other apps on the device remains possible; open the port only for the request, close it after. Private-use schemes MUST be reverse-domain based (com.example.app); schemes without a period SHOULD be rejected.
  - §9.3.2 Browser refresh tokens: MUST have a max lifetime or expire after inactivity; a rotated refresh token MUST NOT extend lifetime beyond the initial refresh token's lifetime; lifetime SHOULD be linked to the AS session (logout invalidates).
  - §9.4 Token storage: NO browser storage mechanism prevents an attacker who can execute code in the app's origin from obtaining a NEW token set the same way the app does — storage choice only affects obtaining EXISTING tokens. JS Cookie API storage is NOT RECOMMENDED (cookie is sent to the app's server on subsequent requests). A Service Worker/Web Worker isolating tokens MUST NOT store them in persistent storage shared with the main window.
  - §9.5.1 DPoP/sender-constrained tokens shift the storage problem from the token to the private key and do NOT stop an attacker obtaining a new token set by running a new flow.
  - §9.5.3 Origin isolation: origins are the (scheme, host, port) triple; deploying more than one application in a single origin defeats browsing-context isolation and CORS — best practice is no more than one application per origin.
  - §10 differences from 2.0 (non-normative list): PKCE folded into the code grant; exact redirect-URI string matching; Implicit grant omitted (tokens in the authorization response cannot be sender-constrained and are vulnerable to leakage/injection); ROPC omitted; no bearer tokens in URI query strings; refresh tokens for public clients sender-constrained or one-time-use; browser refresh-token lifetime constraints; token request drops `redirect_uri`; AS must support client credentials in the request body; PKCE plain removed.
  - Appendix F history: -17 adds obsoletes 6749/6750, fills §9 from RFC 10017, simplifies mix-up defence to the required `iss` parameter, clarifies redirect-URI comparison is case-sensitive, restores the loopback interception note from RFC 8252; -16 removes PKCE plain, adds consent phishing, makes `iss` required; -09 AS MUST NOT support CORS at the authorization endpoint, removes `redirect_uri` from the token request.
- **Patterns it teaches (new K items, K-528–K-554):**
  - **K-528 — Redirect-endpoint script execution order.** Any script in the redirect-URI response executes with full access to the authorization code in the URL. If third-party scripts are present, the client's own extraction scripts MUST execute first — otherwise a third-party script wins the race to the code. (§2.3.6)
  - **K-529 — PKCE plain is an unverifiable downgrade vector.** An AS that supports `plain` cannot distinguish a legitimate constrained client from an attacker-modified request claiming to be constrained; the downgrade is undetectable server-side. The fix is removal, not negotiation. (§7.5.2)
  - **K-530 — Code-reuse revocation only on a valid replay.** Revoking tokens issued from an authorization code is correct only when the replayed token request is itself valid (code_verifier + client auth). Revoking on an invalid replay gives an attacker who merely holds the code a DoS against the legitimate client's tokens. (§7.5.3)
  - **K-531 — 307 redirect leaks POSTed credentials to the client.** After a credential POST, only 303 unambiguously rewrites POST→GET; 302 is UA-dependent and 307 re-POSTs the credentials to the redirect target. An AS that 307-redirects after login hands the user's password to the client. (§7.5.4)
  - **K-532 — Consent phishing survives phishing-resistant authentication.** The attack targets the consent step at the legitimate AS, not the authentication step; the victim authenticates normally (passkeys included) and grants the attacker's registered client. Phishing-resistant factors are not a mitigation; registration control, scope eligibility, developer verification and consent-prompt transparency are. (§7.9)
  - **K-533 — Authorization server as open redirector via Dynamic Client Registration.** An attacker who registers a client gets the AS to redirect the victim to a phishing site even when the victim DECLINES consent, or automatically via a silent `prompt=none` request. The AS must authenticate first and auto-redirect only to trusted redirect URIs. (§7.13.2)
  - **K-534 — Distinct-redirect-URI mix-up defence is circumventable.** An attacker can register a new client at the honest AS using the redirect URI the victim assigned to the attacker's AS, then run the mix-up with the new client_id. Use this defence only when issuer identification is unavailable. (§7.15.2)
  - **K-535 — The AS URL alone is not a mix-up identity.** An attacker can declare the honest AS's authorization endpoint URL while pointing the token endpoint at itself. Mix-up identity must cover the (authorization endpoint, token endpoint) tuple, via the issuer identifier or an equivalent. (§7.15)
  - **K-536 — Token-guessing entropy bound (quantitative).** Generated tokens (access, authorization code, refresh, client credentials) MUST have guessing probability ≤ 2^-128, SHOULD ≤ 2^-160. A token-entropy finding can be stated as a number, not a vibe. (§7.7)
  - **K-537 — Client impersonating resource owner via a shared identifier namespace.** If client_id and user identifiers share a namespace (client chooses its own client_id equal to a victim's `sub`), the RS can confuse a client-credentials token with a user token and serve the victim's resources. The AS must not let clients pick colliding identifiers, or must give the RS another distinguishing signal. (§7.4)
  - **K-538 — One application per origin.** Origins are the (scheme, host, port) triple that browsing-context isolation and CORS rely on; deploying multiple applications in one origin defeats both. More than one app per origin is a finding. (§9.5.3)
  - **K-539 — A fake external user agent is provably bad.** When all good actors use external user agents, anyone faking one is detectable and blockable by signature; when good actors also use embedded user agents, bad actors need no fake and are harder to detect. Uniform external-UA use is itself a detection signal. (§8.5.2)
  - **K-540 — Embedded user agent capabilities (native apps).** A web-view host can record every keystroke in the login form, auto-submit forms to bypass consent, copy session cookies for authenticated actions as the user, and disables WebAuthn origin-bound mechanisms. "Uses an embedded web-view for login" is a concrete capability finding, not a style note. (§8.5.1)
  - **K-541 — Refresh-token rotation has a lost-response failure mode.** If the rotation response is lost (network error), the client holds only an invalidated refresh token and must re-authorize. Sender-constrained refresh tokens avoid this failure mode. (§4.3.3)
  - **K-542 — Rotated refresh tokens must not extend lifetime.** A rotated refresh token's lifetime MUST NOT exceed the initial refresh token's lifetime, so a stolen refresh token cannot be used indefinitely by rotating it. (§9.3.2)
  - **K-543 — `iss` is now REQUIRED in every authorization response.** The AS MUST send the RFC 9207 issuer identifier in the authorization response and in the error response, so the mix-up defence via issuer identification is always available to the client. An AS omitting `iss` in -17 breaks the defence. (§4.1.2, §4.1.2.1; -16/-17 change history)
  - **K-544 — Token request drops `redirect_uri`; PKCE replaces it.** In OAuth 2.1 the authorization-code token request contains no `redirect_uri`; code injection is prevented by code_challenge/code_verifier instead. A 2.1 client sending it, or an AS requiring it, is 2.0-compatibility behaviour — a version-detection signal. (§10.2)
  - **K-545 — Authorization code lifetime ≤ 10 minutes RECOMMENDED.** A code living longer than 10 minutes is a measurable deviation; short lifetime is the leak-mitigation. (§4.1.2)
  - **K-546 — One client-authentication method per request.** A client MUST NOT use more than one authentication method in a single request, to prevent conflict over which mechanism is authoritative. Multiple auth methods in one request is a spec violation and an ambiguity finding. (§2.4)
  - **K-547 — `localhost` is NOT RECOMMENDED for loopback redirects; use the IP literal.** `localhost` may resolve to non-loopback interfaces and is firewall/host-resolution dependent; 127.0.0.1/[::1] with an ephemeral port is the safe form, and the AS MUST accept any port. (§8.4.2)
  - **K-548 — A statically included shared secret is identification, never identity.** For native apps (§8.1) and browser-based apps (§9.3.1) alike: a secret baked into distributed code can be extracted by any user, so the AS MUST NOT require it and MUST treat the client as public. Requiring it adds no security beyond client_id. (§8.1, §9.3.1)
  - **K-549 — Sender-constrained tokens shift the storage problem; they do not stop new-flow token acquisition.** DPoP/mTLS makes a stolen token unusable without the private key, but the attacker can still obtain a fresh token set by running a new flow, and the private key itself must now be stored securely. (§9.5.1)
  - **K-550 — No browser storage mechanism prevents new-token-set acquisition by in-origin code.** Any code executing in the app's origin can obtain a new token set the same way the app does; storage choice (localStorage vs sessionStorage vs memory vs worker) only affects whether EXISTING tokens can be read from storage. (§9.4)
  - **K-551 — Asymmetric CORS posture: forbidden at the authorization endpoint, required at the token endpoint.** The AS MUST NOT support CORS at the authorization endpoint (the client never calls it directly) but MUST support it at the token endpoint (and metadata/revocation/introspection/userinfo) for browser-based apps. CORS at the authorization endpoint is a spec violation and a signal. (§3.1, §3.2)
  - **K-552 — Never redirect to an invalid redirect URI, even for errors.** If the client_id or redirect_uri is missing, invalid or mismatching, the AS MUST NOT redirect the user agent to it and SHOULD inform the resource owner directly (e.g. a 400 page). The error path is not an open-redirector loophole. (§4.1.2.1, §2.3.5)
  - **K-553 — `state` carrying application state needs integrity protection.** If the integrity of state's contents matters, the client MUST protect it against tampering and swapping — bind it to the browser session and/or use signed or encrypted state (JWT-encoded state). Unsigned state carrying app state is a finding. (§7.10)
  - **K-554 — Dynamic registration proves instance continuity, not identity.** Authenticating a dynamically registered client only proves repeated requests came from the same client instance; it does not prove who operates it. Such clients may be scope- or lifetime-limited. (§7.2)

### 17d. Duplicates noted (not re-added)

- PKCE mandatory for all clients; Implicit and ROPC grants removed; no bearer tokens in query strings; refresh tokens one-time-use or sender-constrained; exact redirect-URI matching — K-123.
- PKCE normative hooks (challenge REQUIRED both sides, AS MUST associate/reject, `plain` removed, challenge/nonce transaction-specific with fresh values) — K-349.
- Mix-up two sanctioned defences (issuer identification via `iss`, or distinct redirect URIs) — K-350; `iss` binding on the authorization response as the defence — K-228.
- Exact-match registered absolute HTTPS redirect URI accepted as proof of client identity for silently auto-processing a repeat request — K-348.
- JavaScript persistent token storage NOT RECOMMENDED; Service Worker MUST NOT store tokens in persistent storage shared with the main window — K-347.
- `oauth_versions_supported` absent from -17 — K-367.
- Token-bearing URLs leak via Referer to third-party subresources on the callback page — K-144 (covers the Referer half of §2.3.6; K-528 adds the script-execution-order half).
- Open redirector / exact-match-never-sufficient families — K-201, K-239 (cover redirect-URI bypasses; K-533 adds the AS-as-open-redirector-via-DCR case).
- Dangerous redirect set incl. cleartext loopback http, custom schemes, wildcards — K-249 (K-547 adds the localhost-vs-IP-literal distinction).
- DPoP/sender-constrained tokens as the token-leak mitigation — K-501–K-513, K-297 (K-549 adds the residual-risk statement).
- Token-storage partition model — K-389 (K-550 adds the new-token-set acquisition rule).

## 18. Würtele, Hosseyni, Luo & Fung — Updates to OAuth 2.0 Security Best Current Practice, draft-ietf-oauth-security-topics-update-03 (6 Jul 2026) — FULL

- **Source:** https://www.ietf.org/archive/id/draft-ietf-oauth-security-topics-update-03.txt (2,736 lines, plain text; 29 pages). Datatracker: https://datatracker.ietf.org/doc/draft-ietf-oauth-security-topics-update/. GitHub: https://github.com/SECtim/draft-wuertele-oauth-security-topics-update. Expires 7 January 2027; updates RFCs 6749, 6750, 7521, 7522, 7523, 9700 if approved. Intended status: Best Current Practice.
- **Verification:** FULL — read 0–2736 end to end this session. Round 2 had mapped this draft at SEARCH level only (IETF 125 slides, -01 HTML text, secondary -03 confirmation; the datatracker open for -03 timed out and was not retried). This session is the first full-text read.
- **What it is:** An extension to RFC 9700 (BCP 240) covering four new attack classes discovered since RFC 9700: §2.1 Audience Injection, §2.2 Cross-toolkit OAuth Account Takeover (COAT), §2.3 Cross-user OAuth Session Fixation, §2.4 Shared Consent in Brokered OAuth. "Attacks and mitigations already covered in [RFC9700] are not listed here, except where clarifications or new recommendations are made." Underlying research: Hosseyni, Küsters & Würtele, "Audience Injection Attacks" (ePrint 2025/629); Luo et al., "Universal Cross-app Attacks: Exploiting and Securing OAuth 2.0 in Integration Platforms" (USENIX Security 25); Luo et al., "Demystifying the (In)Security of OAuth-based Account Linking in Connector Ecosystems" (IEEE SP 2026); Innocenti et al., ""Only as Strong as the Weakest Link": On the Security of Brokered Single Sign-On on the Web" (IEEE 2025).
- **What it proves/defines:**
  - **§2.1 Audience Injection.** A malicious AS publishes the honest AS's token endpoint URI in its own metadata (issuer `https://attacker.com`, token_endpoint `https://honest.com/token`). A client that talks to both ASs with the same key pair and signature-based client auth (private_key_jwt, RFC 7521/7523 JWT bearer, SAML RFC 7522) signs a client assertion with `aud: https://honest.com/token` for the attacker AS — and that assertion is a valid authentication credential at the honest AS, because both ASs registered the client under the same client_id and the same key. The attacker can then impersonate the client at the honest AS: obtain access tokens via client credentials, or hijack an authorization-code flow so the victim's token ends up with the attacker. DPoP cannot protect against it — the attacker fully impersonates the client. Precondition: the client must authenticate at an endpoint OTHER than the token endpoint at the attacker AS (PAR endpoint, token revocation, CIBA backchannel, device authorization endpoint — list not exhaustive); token-endpoint-only clients are safe because the request goes to the honest AS. Countermeasures (client-side, MUST for multi-AS clients using signature-based auth): a SINGLE audience value — the AS issuer identifier (RFC 8414/OIDC Discovery, retrieved and validated) is preferred, or the exact target endpoint URI the assertion is sent to. Single-value is mandatory because RFC 7519 §4.1.3 lets a receiver accept a JWT if it identifies with ANY value in an `aud` array. Fallbacks when an AS only accepts its token endpoint as `aud`: distinct key material per AS, unique client_ids across all ASs, or unique (client_id, token endpoint) pairs with the token endpoint as sole audience. An AS MAY restrict accepted audiences to its issuer identifier or the receiving endpoint to force clients to adopt the countermeasure.
  - **§2.2 COAT.** A single OAuth client (agentic AI service, application-integration platform, multi-tenant OAuth-as-a-Service / Token Vault) accesses many toolkits, each mapped to an OAuth provider configuration; multiple connections are linked to one application user identity or tenant. The attacker contributes a malicious toolkit; the victim selects it; the client stores the chosen connection context in the user's session and redirects to the attacker AS; the attacker AS immediately redirects the browser to the HONEST AS's authorization endpoint with the attacker's freshly received `state` and the honest client_id/redirect URI; with implicit/prior approval the user is not re-prompted; the honest AS issues a code to the honest redirect URI; the client still believes the code came from the attacker AS (state verified) and tries to redeem it at the attacker AS's token endpoint — handing the code to the attacker, who exchanges it (public clients) or performs code injection against a new connection with the attacker's identity. Result: a compromised OAuth connection between the attacker's application identity and the victim's toolkit access — account takeover, hijackable across tenants sharing a vulnerable OAuth-as-a-Service. Distinct redirect URIs per context do NOT prevent it — the failure is not issuing distinct URIs but failing to CHECK that the context in the redirect URI matches the context in the session. Variants: OAuth-as-a-Service cross-tenant (malicious tenant adds a toolkit targeting another tenant's honest AS); implicit grant (attacker gets the access token when the client calls the attacker userinfo/RS); CORF — Cross-toolkit OAuth Request Forgery, when the context is stored in the redirect URI instead of the session, forcing the client to use the attacker's code/token for the honest AS (generalizes the Naïve RP Session Integrity Attack, Fett et al. arXiv:1601.01229 §3.4); OIDC variants via malicious Discovery endpoints / ID-token replay (Fett et al. arXiv:1704.08539 App. A; Mladenov et al. arXiv:1508.04324v2 §6 "Malicious Endpoints Attacks"). Countermeasure: the client MUST build a connection context identifier from ALL variables in its supported context — always the unique toolkit identifier, plus the OAuth provider identifier when a toolkit can use multiple providers, plus the tenant identifier when the toolkit identifier is not globally unique — issue a per-context distinct redirect URI incorporating it, store it in the user's session at initiation, and check on response that the URI's context matches the session's; abort on mismatch. Issuer-based mix-up countermeasures (RFC 9700 §4.4) can substitute ONLY if the implicit grant is dropped, the AS is specified by an abstract issuer identifier, the issuer is used in the redirect URI or returned via RFC 9207, AND runtime resolution couples the issuer to the endpoints — resolving an issuer solely to pre-populate endpoint fields without coupling leaves the client vulnerable. The context-identifier approach is specifically useful where AS endpoints are manually configured and no issuer identifier exists.
  - **§2.3 Cross-user OAuth Session Fixation.** When a native app's backend acts as the confidential OAuth client (BFF pattern), the OAuth flow crosses user agents but the established session does not: the browser opened for authorization has no session with the client. The workaround — encoding a session identifier into the authorization request URI (or a pre-authorization URI, e.g. `GET /oauth?auth_session_id=…` returning `303` + `Set-Cookie: auth_session_id=…`) — fixates a dedicated authorization session. The attacker initiates OAuth, obtains the URI carrying THEIR authorization session, sends it to the victim (e.g. phishing link); the victim visits it, authorizes (consent may be skipped via prior/implicit approval); the client fixates the attacker's session at the redirect endpoint and completes the flow — the victim's tokens become associated with the ATTACKER's identity at the client. PKCE does NOT mitigate: the entire flow is completed by the victim, so the cryptographic binding between authorization request and token request is preserved; impact is worse than typical CSRF. Countermeasure: the client MUST ensure a flow initiated by one user is completed by the same user — identify the initiating user via their existing session rather than a fixated one where feasible; otherwise MUST validate the binding of any newly fixated authorization session (via state or the pre-authorization URI) to the existing user session before the token request. If the user session is not accessible at the redirect endpoint (different origin, different UA), co-locate the redirect endpoint under the same origin and/or re-authenticate the user there, or redirect back to the starting origin/UA where the session is available — and that further redirect's location MUST NOT be attacker-controllable, or it becomes open redirection (RFC 9700 §4.11). Cross-device variants are in draft-ietf-oauth-cross-device-security-15.
  - **§2.4 Shared Consent in Brokered OAuth.** A broker mediates between downstream clients and upstream ASs, acting as OAuth client upstream and as AS (or a custom interface) downstream. When the broker registers itself ONCE at an AS and reuses that single registration for every downstream client, the AS cannot distinguish the downstream clients, so consent granted for one downstream client is silently reused for any other downstream client using the same broker. A malicious downstream client integrated with the same broker obtains access to the user's resources without the user ever consenting to it. The broker is invisible to the user: it renders no consent screen of its own and no UI indicating an additional entity mediates the flow. In phase 2 (malicious client), no consent prompt is rendered — the AS sees only the broker's client_id, for which consent was already granted, and silently issues (prompt=none equivalent). Countermeasures (broker MUST employ at least one; both are client-side only, no AS changes): (1) per-client registration at the upstream AS — each downstream client registered separately, broker uses exactly that downstream client's registration (downstream client registers at each AS with a broker-provided redirect URI and hands credentials to the broker); (2) broker-side consent screen — unless consent for THAT downstream client was already granted, the broker MUST present an explicit consent screen identifying the downstream client before initiating its own authorization request, MUST NOT skip it based on consent for a different downstream client, and MAY remember consent per downstream client only. Trade-off: per-client registration = at most one consent screen per flow but N×M registrations; broker-side consent = no registration effort but up to two consent screens per flow. A "downstream client" is a unit of trust: applications under common administrative control may legitimately share one registration/consent; applications under separate control are distinct downstream clients.
- **Taint/source/sink/propagation model:** The draft is an attack/countermeasure catalogue; its model is an identity-confusion model over the OAuth flow graph: sources = AS metadata (token_endpoint/issuer claims), authorization request URIs (state carrying a fixated session), broker registrations; sinks = token endpoint (assertion/code redemption), redirect endpoint (context/session binding checks), consent state (per-client grant records); propagation = metadata copying (attacker AS republishes honest endpoints), redirect chains (attacker AS → honest AS), session fixation (attacker session id → victim's browser → redirect endpoint), consent reuse (broker's single registration → all downstream clients). Every attack is a confusion between two identifiers that the implementation treats as the same: token endpoint URI vs AS identity (§2.1), connection context vs session context (§2.2), initiating user vs completing user (§2.3), downstream client vs broker (§2.4). The countermeasures are all binding rules: bind the assertion audience to the true AS identity, bind the response to the session's connection context, bind the fixated session to the initiating user session, bind consent to the downstream client.
- **Patterns it teaches (new K items, K-555–K-570):**
  - **K-555 — Audience injection: a malicious AS republishes the honest AS's token endpoint.** A client that authenticates to two ASs with the same key pair signs a client assertion whose `aud` is the honest AS's token endpoint — a valid credential at the honest AS. The attacker AS needs only to lie in its metadata. (§2.1)
  - **K-556 — Single audience value rule for client assertions.** RFC 7519 §4.1.3 lets a receiver accept a JWT if it identifies with ANY value in an `aud` array, so multi-value audiences defeat audience-based countermeasures; client assertions MUST carry a single audience value. (§2.1.2)
  - **K-557 — The token endpoint URI does not uniquely identify an authorization server.** From the client's point of view the token endpoint is a mostly opaque value; an attacker AS may claim any URI as its token endpoint, including the honest AS's issuer identifier. The audience must be the issuer identifier or the exact target endpoint URI, never a borrowed token endpoint. (§2.1.2)
  - **K-558 — Non-token-endpoint authentication is the audience-injection precondition.** The attack needs the client to authenticate at PAR, revocation, CIBA or device endpoints at the attacker AS; a client that only ever authenticates at token endpoints is safe, because the request goes to the honest AS and the attacker never sees the assertion. (§2.1.1.3)
  - **K-559 — DPoP does not stop audience injection.** The attacker fully impersonates the client (same key, same client_id), so sender-constraining the token is irrelevant — the attacker IS the sender. (§2.1.1.1)
  - **K-560 — COAT: connection-context confusion in centralized OAuth clients.** In agentic-AI / OAuth-as-a-Service designs, an attacker toolkit redirects the victim's browser to the honest AS; the client redeems the honest code at the attacker AS because it never checked the response's connection context against the session's. The result is account takeover of the victim's toolkit access, cross-tenant where a Token Vault is shared. (§2.2)
  - **K-561 — Distinct redirect URIs alone do NOT prevent COAT.** The -03 history note is explicit: issuing distinct redirect URIs per context is not the defence — checking that the context identifier in the redirect URI matches the one stored in the session is. A client with distinct URIs and no check is still vulnerable. (§2.2.1)
  - **K-562 — Connection context identifier (toolkit + provider + tenant).** The client MUST build a context identifier from all context variables — always the unique toolkit identifier, plus the OAuth provider identifier when a toolkit can use multiple providers, plus the tenant identifier when the toolkit identifier is not globally unique — and bind it into a per-context redirect URI, the session, and the response check. (§2.2.2)
  - **K-563 — Issuer resolution without coupling stays vulnerable.** Resolving an issuer identifier to AS endpoints solely to pre-populate endpoint fields, without coupling the issuer identifier to the flow, does not stop COAT/mix-up; the issuer must be used in the redirect URI or returned via RFC 9207 with runtime resolution. (§2.2.2)
  - **K-564 — CORF: context stored in the redirect URI instead of the session.** If the connection context lives in the redirect URI rather than the user's session, the attacker can force the client to use the attacker's code/token for the honest AS — a request-forgery variant of COAT, generalizing the Naïve RP Session Integrity Attack. (§2.2.1 variants)
  - **K-565 — Cross-user OAuth session fixation.** A fixated authorization session (session id encoded in `state` or a pre-authorization URI/cookie) lets the attacker initiate a flow the victim completes; the victim's tokens are then associated with the attacker's identity at the client. The BFF/native-app-backend pattern is the usual source of the fixation. (§2.3)
  - **K-566 — PKCE does not mitigate session fixation.** The whole flow is completed by the victim, so the PKCE binding between authorization request and token request is preserved end to end; the attack is orthogonal to code injection. (§2.3)
  - **K-567 — Fixated-session binding must be validated before the token request.** The client MUST validate the binding of a newly fixated authorization session to the existing user session that initiated the flow; where the user session is unreachable at the redirect endpoint, co-locate/re-authenticate or redirect back — and that further redirect's location MUST NOT be attacker-controllable, or the fix becomes open redirection. (§2.3.2)
  - **K-568 — Shared consent in brokered OAuth.** A broker reusing one AS registration for all downstream clients makes the AS unable to distinguish them; consent granted for an honest downstream client is silently reused for a malicious one, with no second consent prompt. (§2.4)
  - **K-569 — Broker-side consent must be per-downstream-client and never carried across clients.** The broker MUST show its own consent screen identifying the downstream client before initiating the upstream flow, MUST NOT skip it based on consent for a different downstream client, and MAY remember consent per downstream client only. (§2.4.2.2)
  - **K-570 — Broker invisibility hides the extra party.** A broker that renders no consent screen or other UI of its own is invisible to the user, who cannot tell an additional entity mediates between the downstream client and the AS. Invisibility is itself part of the attack surface. (§2.4.1)

### 18d. Duplicates noted (not re-added)

- Mix-up / issuer confusion generally; `iss` binding on the authorization response — K-228, K-350 (COAT is a generalization of mix-up from AS confusion to connection-context confusion; K-560–K-564 add the context dimension).
- Authorization code injection as the COAT payload — K-349, K-123 (code injection is the mechanism COAT delivers; the new material is the context-confusion precondition).
- `state` must be bound to the browser/user-agent session (CSRF defence) — K-553 (§2.3 notes session fixation violates exactly this binding requirement; K-565–K-567 add the fixation attack and its validation rule).
- Open redirection families — K-201, K-239, K-533 (the §2.3.2 further-redirect rule is the same open-redirection constraint applied to the fixation fix).
- DPoP as a token-leak mitigation — K-501–K-513 (K-559 records its specific failure mode under full client impersonation).
- Client authentication / private_key_jwt — K-123, K-349 (audience injection is a new attack on the assertion mechanism itself, not on its presence).
- **Duplicate (merge-time check 2026-12-08):** proposed K-555 (audience injection headline) restates K-351 ("BCP update §2.1 Audience Injection: a malicious AS can obtain a client's `private_key_jwt` assertion … and replay it at another AS … Countermeasures: single audience value, issuer identifier, exact URI of the target endpoint as `aud` …", round 2 whitepapers B) — NOT added. K-556–K-570 added.

---

## §Z. Round 3 summary — final counts, patterns added, remains unread

### Sources read end to end (FULL): 20

17 of the 18 queued sections were read FULL end to end in this session (line ranges in each section header):

1. DEXTERJS tool paper (FSE 2015) — 540 lines (0–317 round 2 + 317–540 round 3)
2. DEXTERJS auto-patch companion (FSE 2015, pp. 272–283) — 1,781 lines
3. Ichnaea (IEEE TSE 2020) — 2,051 lines
4. Jalangi (ESEC/FSE 2013) — 1,850 lines
5. Lekies "25 Million Flows Later" (ACM CCS 2013) — 1,359 lines
6. DOMsday (NDSS 2018) — 1,681 lines
7. Melicher et al. 2021, hybrid ML + taint tracking (WWW 2021) — 1,610 lines
8. Shcherbakov, Balliu & Staicu 2023, "Silent Spring" (USENIX Security 2023) — 1,938 lines
9. Staicu et al. 2020, Taser (ICSE 2020) — 1,613 lines
10. Boussaha et al. 2024, FP-tracer (PoPETs 2024) — 2,446 lines
11. Sabino et al. 2026, SWIPE (NDSS 2026) — 2,333 lines
12. Jackson, Barth & Mitchell 2009, "Securing Frame Communication in Browsers" (USENIX Security 2009) — 1,395 lines
13. W3C FedCM editor's draft, §§1–10 — 4,205 lines (§§8–9 are placeholder notes only; §10 is the open-issues list)
14. RFC 9449, DPoP — 3,692 lines
15. RFC 9901, SD-JWT — 8,446 lines
16. OAuth 2.1, draft-17 (31 Oct 2026) — 10,563 lines (0–432 pre-compaction, 432–10563 this session)
17. BCP update, draft-ietf-oauth-security-topics-update-03 (6 Jul 2026) — 2,736 lines

Plus 3 HackerOne reports read FULL inside §13 (MIXED): Automattic #2371019, #499030, Proctorio (Hackrate, CVE-2026-2345).

- **PARTIAL: 0** — every round-2 PARTIAL in the queue was completed to FULL in round 3.
- **SEARCH: 1 pattern only** — K-486 (postMessage as CSRF, HackerOne #1897443 via CyberSIXT summary); it was dropped at merge time as a duplicate of K-255.
- **UNVERIFIED: 2** — HackerOne #1897443 and #381192 (fetch timeouts, not retried, per the round-2 429 lesson). No 429 was hit anywhere in round 3.

### Patterns

- **Proposed in this file:** 181 (K-390–K-570, contiguous).
- **Added to `knowledge/knowledge.json`:** 175 (K-390–K-440, K-442–K-449, K-451–K-477, K-479–K-482, K-484–K-485, K-487–K-554, K-556–K-570). Schema mirrors existing items (`id, category: "technique", pattern, evidenceIds: ["docs/research/round3-harvest.md"], status: "CONFIRMED", version: 1, reviewer: "round3-harvest §N: <source>", createdAt: "2026-12-08"`). Merge done by script (`/tmp/merge_round3.py`, dry-run verified first); hyphenated line-wraps re-joined.
- **Duplicates found at merge time (NOT added): 6**
  - K-441 = K-339 + K-340 (two-stage POIV / universal gadgets)
  - K-450 = K-341 (membrane-based spec extraction)
  - K-478 = K-369 (fragment channel: confidentiality without authentication)
  - K-483 = K-141 (Jetpack Likes #2371019)
  - K-486 = K-255 (postMessage as CSRF, TikTok #1897443)
  - K-555 = K-351 (BCP update audience injection headline)
- **Knowledge store:** 278 items (max K-389) → **453 items (max K-570)**. No existing item was modified or overwritten; IDs unique.

### Corrections recorded in this file

- The round-3 queue listed the MIT 6.858 post-message PDF URL as "Son & Shmatikov 2013, The Postman Always Rings Twice". The file hosted there is Jackson, Barth & Mitchell 2009. Son & Shmatikov 2013 remains unread (see below).
- Round 2 recorded OAuth 2.1 draft-17 as 8,478 lines — that was the datatracker HTML rendering; the plain .txt is 10,563 lines.
- FedCM editor's draft host is https://w3c-fedid.github.io/FedCM/ (https://fedidcg.github.io/FedCM/ returns 404).
- FP-tracer PDF was read from the alternate host https://www.ias.tu-bs.de/publications/fp-tracer-pets-2024.pdf (the proceedings host failed to resolve in round 2).
- HackerOne #2371019 and #499030 are NOT 2025–2026 reports (2024 and 2019 respectively); the 2026 date on the CyberSIXT summary that surfaced #499030 is the summary's own write date.

### Remains unread for round 4

1. **Son & Shmatikov 2013 — "The Postman Always Rings Twice" (NDSS 2013, Best Student Paper).** The canonical postMessage survey; still unread. Its actual PDF must be located first (the MIT 6.858 URL hosts Jackson et al. 2009 instead). Cited as [26] in Lekies 2013 and [33] in DOMsday.
2. **HackerOne #1897443** ("1 Click to 'Close Account and Refund' via POSTMESSAGE") and **#381192** (Shopify, "Preview bar: Incomplete message origin validation results in XSS") — retry only after a back-off; confirm the #1897443 pattern from the primary report (its pattern is already in the store as K-255, so this is confirmation, not a new pattern).
3. **Further 2025–2026 HackerOne postMessage pagination** — Hacktivity search filtered by weakness "Origin Validation Error" / "Cross-site Scripting - DOM".
4. **Round-4 candidates surfaced by citations in this round:**
   - PMForce (Steffens & Stock, CCS 2020) — postMessage handlers at scale (cited in Silent Spring §7).
   - Kang et al., NDSS 2022 — client-side prototype pollution (1M sites); Kang et al., IEEE SP 2025 — client-side prototype-pollution gadgets (cited in SWIPE §VI).
   - Hosseyni, Küsters & Würtele, "Audience Injection Attacks" (ePrint 2025/629); Luo et al., "Universal Cross-app Attacks" (USENIX Security 25); Luo et al., "Demystifying the (In)Security of OAuth-based Account Linking in Connector Ecosystems" (IEEE SP 2026); Innocenti et al., ""Only as Strong as the Weakest Link": On the Security of Brokered Single Sign-On on the Web" (IEEE 2025) — the research behind BCP update -03 §§2.1–2.4.
   - Fett, Küsters & Schmitz, "A Comprehensive Formal Security Analysis of OAuth 2.0" (arXiv:1601.01229) and "The Web SSO Standard OpenID Connect" (arXiv:1704.08539); Mladenov, Mainka & Schwenk, "On the security of modern Single Sign-On Protocols" (arXiv:1508.04324v2) — formal-analysis background for mix-up / malicious-endpoint attacks.
   - draft-ietf-oauth-cross-device-security-15 (Cross-Device Flows BCP) — cross-device variants of session fixation (BCP update -03 §2.3).
5. **Nothing else from the round-3 queue is outstanding.** All queued academic PDFs, FedCM §§3–10, RFC 9449, RFC 9901, OAuth 2.1 -17 and BCP update -03 are FULL.
