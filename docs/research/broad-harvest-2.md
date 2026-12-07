# BROAD HARVEST 2 — DOM XSS, browser security, AST and tooling

Continuation of HARVEST 2 of 3 under the user's 2026-12-08 correction. Verification
level `SEARCH` throughout (search results / summaries; full texts not opened end to
end unless stated). Nothing here is invented.

---

## 1. Framework escape hatches — where modern XSS lives
- **Sources:** SonarSource blog "Front-End Frameworks: When Bypassing Built-in
  Sanitization Might Backfire" (sonarsource.com); safeguard.sh XSS sink review table;
  OWASP JavaScript/TypeScript Cheat Sheet; blue.tymyrddin.eu JS framework security.
- **What it proves / defines:** React, Vue, Angular and Svelte auto-escape interpolated
  values by default, so ordinary template XSS is largely gone. Every framework
  provides an explicit escape hatch that switches auto-escaping off — and that is
  where modern XSS lives:
  | Framework | Escape hatch | Notes |
  |---|---|---|
  | React | `dangerouslySetInnerHTML={{__html: …}}` | Name is the warning; `href={userInput}` can still carry `javascript:` (React does not sanitise URL schemes) |
  | Vue | `v-html` | Sets innerHTML, no escaping; also direct `innerHTML` props |
  | Angular | `[innerHTML]` + `bypassSecurityTrustHtml` / `bypassSecurityTrustUrl` / `bypassSecurityTrustScript` / `bypassSecurityTrustResourceUrl` | Switches off Angular's sanitiser; AOT compilation removes template injection |
  | Svelte | `{@html …}` | Raw HTML insertion; compiles to vanilla JS |
  Auditing a modern app for XSS largely reduces to grepping the escape hatches
  (`dangerouslySetInnerHTML`, `v-html`, `bypassSecurityTrust*`, `{@html}`) plus direct
  `innerHTML`/`document.write`/`eval` and string templates, then tracing each value
  back to its origin (constant / trusted internal / sanitized / unknown — fix unknowns
  first). Lint rules exist: `react/no-danger`, `vue/no-v-html`.
- **Taint model:** Source = user/message/URL data reaching the hatch; sink = the hatch
  itself (it IS an `innerHTML` equivalent). `DOMPurify.sanitize()` before the hatch is
  the recognised sanitiser.
- **Pattern taught:** The platform's sink inventory must include framework hatches as
  first-class sinks — a `postMessage` payload that reaches `dangerouslySetInnerHTML`
  is a DOM-XSS path even though no literal `innerHTML` appears. A `postMessage` payload
  reaching `v-html`/`{@html}`/Angular bypass is the same finding in another framework's
  spelling. **Knowledge:** K-128.

## 2. Trusted Types (W3C) — the browser-native sink lockdown
- **Title:** Trusted Types (W3C Working Draft; https://www.w3.org/TR/2022/WD-trusted-types-20220927/ and WD 7 Oct 2026)
- **Authors:** W3C Web Application Security Working Group
- **Year:** Spec since ~2019; Baseline since February 2026 (Chrome/Edge 83+, Firefox 148+, Safari 26+)
- **Verification:** `SEARCH` — W3C spec text verified through search results; spec not opened end to end here.
- **What it proves / defines:** Trusted Types locks down the 60+ DOM XSS injection
  sinks (`innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`,
  `javascript:` URLs, …): under `Content-Security-Policy: require-trusted-types-for
  'script'`, a sink **refuses plain strings** and accepts only `TrustedHTML` /
  `TrustedScript` / `TrustedScriptURL` objects created by a named policy
  (`trustedTypes.createPolicy("safe", {createHTML: s => DOMPurify.sanitize(s)})`).
  Rollout path: `Content-Security-Policy-Report-Only` first (each report names the sink
  and the first 40 characters of the string that reached it), then enforce. A
  pass-through **default policy disables the protection**; DOMPurify needs its policy
  name listed in the `trusted-types` directive or it returns empty strings; jQuery
  <4.0.0 fails to initialise under enforcement. React 19.3 handles `TrustedHTML` in
  attributes (e.g. `srcDoc`) where 19.2.7 threw. OWASP DOM-based XSS Prevention Cheat
  Sheet is the canonical sink taxonomy; Trusted Types is the enforcement mechanism.
- **Pattern taught:** Trusted Types inverts the default — the unsafe path becomes a
  type error, not a judgement call. For the platform: (a) a `require-trusted-types-for`
  header is a *mitigating control* to record on a per-app basis (it does not make an
  unguarded listener safe — the listener can still trigger credentialed fetches — but
  it does neutralise the HTML-sink half of a DOM-XSS path); (b) a default policy that
  passes strings through is itself a finding (protection disabled by configuration).
  **Knowledge:** K-129.

## 3. Mutation XSS (mXSS) — Heiderich et al., CCS 2013; DOMPurify CVEs
- **Title:** mXSS Attacks: Attacking well-secured Web-Applications by using innerHTML Mutations
- **Authors:** Mario Heiderich, Jörg Schwenk, Tilman Frosch, Jonas Magazinius, Edward Z. Yang
- **Year:** 2013 (ACM CCS 2013); vectors ongoing — CVE-2020-26870 (Bentkowski / Securitum, five lines of HTML through DOMPurify), CVSS 10.0 DOMPurify advisory Oct 2024
- **URL:** https://www.xalgorix.com/blog/mutation-xss-mxss-html-sanitizer-bypass ; https://yesudeep.com/blog/two-parsers-walk-into-a-dom/
- **Verification:** `SEARCH` — verified through search results / summaries; CCS paper not opened end to end here.
- **What it proves / defines:** A DOM sanitizer parses untrusted HTML (tree A),
  allowlist-walks it, serializes it back to a string — and the application then assigns
  that string to `innerHTML`, so the browser parses it a **second time** (tree B).
  Parsing and serializing are not inverses: the HTML parser's error recovery means
  some trees have no string form that parses back to the same tree (form-nesting,
  namespace HTML→MathML/SVG shifts, `noscript` rules). Tree A looks safe; tree B runs
  script. mXSS bypassed server-side sanitisers (HTML Purifier, kses, Google Caja),
  client filters (XSS Auditor, IE XSS Filter), WAFs and IDS/IPS. Three generations of
  vectors; the structural fix is browser-native sanitization (HTML Sanitizer API,
  now in the HTML Standard — itself bypassed within weeks of shipping in early
  implementations). A 2025 browser attribute-escaping change closed one vector family.
- **Pattern taught:** `DOMPurify.sanitize(x)` followed by `innerHTML = result` is NOT
  a proof of safety — it is a sanitizer step with a known residual class (mXSS).
  The platform must record sanitizer use as a *mitigation with a residual*, and flag
  the specific desanitization patterns apps add themselves (mutating the sanitized
  string before assignment re-opens the gap). A "sanitized" label on a taint path
  must carry its caveat, never silently clear the taint. **Knowledge:** K-130.

## 4. DOM clobbering and client-side prototype pollution — the JS-only attack classes
- **Sources:** vibe-eval.com patterns (prototype pollution / DOM clobbering /
  postMessage without origin); harshdhamaniya/web-application-security ch. 23
  (client-side advanced, verified Node.js 20.19.1, 2026-08-19); gbk99700-oss
  bug-bounty-checklist 05-client-side/04-postmessage-dom.md; alfredouribe
  security-audit-skill CLIENT-SIDE.md.
- **What they prove / define:**
  - **Prototype pollution (CWE-1321):** a recursive merge (`deepMerge`, lodash
    `merge`/`set`, `$.extend(true, …)`, `mixin-deep`, `set-value`) copies
    `__proto__` / `constructor` / `prototype` keys from attacker JSON onto
    `Object.prototype`, so every object in the process sees the polluted property
    (e.g. `isAdmin: true`). Libraries get CVEs regularly; hand-written merges
    reintroduce it. Fix: filter those three keys, or `Object.create(null)` targets.
    **Pollution without a gadget is not enough** — impact needs a gadget that reads
    the polluted property into a sink (auth check, config, sanitizer config, XSS).
  - **DOM clobbering:** an `id`/`name` attribute on injected markup becomes a global
    (`window.config` returns an `<a>` element instead of the config object), so
    `window.config?.url` reads the attacker's `href` and `fetch(url)` goes to the
    attacker. No script tag needed; defeats CSP. DOMPurify `SANITIZE_NAMED_PROPS`
    is the sanitizer-side control.
  - **postMessage without origin** is the trigger for both in client-side audits:
    a listener with no `event.origin` check lets an attacker page deliver the
    polluting/clobbering payload; a handler that *replies* with `e.source.postMessage(secret, "*")` leaks the other way.
  - **Alt sources** beyond the classic set: `window.name` (survives navigation,
    cross-origin-writable), `BroadcastChannel`, `MessageChannel` ports, `localStorage`/
    `postMessage` bridges between SDKs (chat widgets, payment iframes, embed SDKs).
  - **Tools:** Burp DOM Invader (postMessage + prototype-pollution + clobbering
    canaries), `ppmap`.
- **Pattern taught:** The platform's dataflow must treat `__proto__`/`constructor`/
  `prototype` writes as a distinct sink class (prototype-pollution sink), and must
  treat named global reads (`window.<name>`, bare globals) as clobberable — a
  `postMessage` payload that reaches a recursive merge or an `innerHTML` that
  preserves `id`/`name` attributes is a pollution/clobbering path, not just a DOM-XSS
  path. **Knowledge:** K-131, K-132.

## 5. Browser security headers and isolation — CSP, COOP/COEP/CORP, frame-ancestors, Referrer-Policy
- **Sources:** web.dev security-headers quick reference; netsparker.com HTTP security
  headers whitepaper (June 2026); polprog.pl HTTP Security Headers 2026 (verified
  23 July 2026); jamesrossjr.com complete configuration guide.
- **What they prove / define (recommended values, current as of 2026):**
  - `Content-Security-Policy: default-src 'self'; script-src 'nonce-{random}' 'strict-dynamic'; object-src 'none'; base-uri 'none'` — nonce- or hash-based strict CSP; `frame-ancestors 'none'` (or explicit origins) is the modern anti-framing control, `X-Frame-Options: DENY` kept as legacy fallback.
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`.
  - `X-Content-Type-Options: nosniff` (MIME sniffing).
  - `Referrer-Policy: strict-origin-when-cross-origin` — cross-origin requests send only the origin, not path/query (directly mitigates RFC 9700 §4.2 Referer leakage of codes/tokens).
  - `Permissions-Policy` — disable unused capabilities (`camera=(), microphone=(), geolocation=(), …`).
  - `Cross-Origin-Opener-Policy: same-origin` — severs `window.opener` access from cross-origin popups (directly shrinks the postMessage/opener attack surface; XS-Leak and Spectre-adjacent mitigation).
  - `Cross-Origin-Embedder-Policy: require-corp` (or `credentialless`) + COOP = cross-origin isolation (needed for `SharedArrayBuffer`).
  - `Cross-Origin-Resource-Policy: same-origin` for sensitive resources.
  - Remove/disable: `X-XSS-Protection`, `Expect-CT`, HPKP, old `Report-To`.
- **Pattern taught:** Headers are per-app *environmental controls* the platform should
  record alongside code findings: `COOP: same-origin` on the OAuth dance pages
  neutralises the opener half of Dirty Dance; `Referrer-Policy` neutralises the
  Referer half; `frame-ancestors` neutralises the framable-gadget half. A code-level
  `postMessage` finding on a page that also lacks all three headers is a stronger
  finding than the same code on a page that has them — record the headers, grade the
  combination. **Knowledge:** K-133.

## 6. AST and static-analysis taxonomy — lint vs SAST vs taint; Babel/Acorn/ESLint
- **Sources:** eslint.interlace.tools comparison (Interlace vs CodeQL vs Semgrep vs
  Snyk Code, reproducible benchmark, F1 98.8% claimed for Interlace on its own arena);
  dev.clauneck.workers.dev taxonomy (static analysis vs SAST vs linting);
  devarmor.com JS static analysis; dev.to building a JS code analyzer (Babel).
- **What they prove / define:**
  - **Taxonomy:** static analysis (any examination without executing) ⊃ SAST
    (security-specific, CI/CD, interprocedural, reports severity + CWE + data-flow
    path) ⊃ linting (single-file AST, edit-time, milliseconds). Security linting is
    linting aimed at security patterns — same speed/scope, not a SAST replacement.
    A lint rule fires on source+sink visible in one file; a multi-hop path
    (`req.params.id` → helper in another file → `pool.query`) needs taint analysis.
    Edit-time <1s; light SAST on a PR 1–5 min; deep nightly 30 min–hours.
  - **Tool comparison (JS/TS):** Interlace — JS/TS-only, 207 rules across 11 security
    plugins, MCP-native, weakest on whole-program dataflow (no DB build). CodeQL —
    multi-language, best whole-program/interprocedural taint, heavy DB build
    (minutes–hours), QL is its own language, free for OSS. Semgrep — largest public
    rule registry, YAML patterns, pattern-only so structural/dataflow rules
    underperform, quality varies. Snyk Code — commercial, platform-bundled.
    SonarQube — centralised governance, persistent codebase model.
  - **AST mechanics:** analysis starts by parsing source into an AST (Babel,
    Acorn, TypeScript compiler). Modern syntax (modules, JSX, optional chaining,
    decorators, TS) makes parsing itself an engineering concern — Babel-based parsers
    and the TS compiler expose *different* representations, so a rule written against
    one tree can miss an equivalent construct in another. Deeper tools build CFGs and
    track values through assignments, calls, returns, object properties, module
    boundaries.
- **Pattern taught:** This platform sits at the SAST tier (interprocedural taint +
    data-flow path as evidence), not the lint tier — its claims must be judged against
    CodeQL/Semgrep, not ESLint. And its parser choice is a correctness decision:
    every construct the parser cannot represent is a blind spot, so the platform must
    record parse failures per file as instrumentation gaps, never silently skip the file.
    **Knowledge:** K-134, K-135.

---

## Broad-harvest summary (files 1 + 2)

- **Entries:** 13 topics (7 standards/OAuth, 6 DOM-XSS/browser/AST).
- **Major new standard found:** RFC 10017 (Aug 2026, BCP 212) — the browser-based-apps
  BCP with an explicit two-sided postMessage verification rule; previously listed as
  "remains unread" in whitepapers-2.md §F item 7, now harvested (SEARCH level).
- **Verification:** `SEARCH` throughout; full end-to-end reads remain the next depth
  pass for RFC 10017, OAuth 2.1 draft-15, GNAP RFC 9635, FAPI 2.0, the W3C Trusted
  Types spec, and the Heiderich mXSS paper.
- **Patterns harvested:** K-121–K-135 (15 items) in `knowledge/knowledge.json`.
- **Still to harvest (open queue):** WebAuthn/FedCM editor's drafts full read;
  OAuth Security BCP update draft as it advances; HTML Sanitizer API standard;
  Storage Access API / CHIPS / Private State Tokens; XS-Leaks taxonomy; Spectre /
  cross-origin isolation deep dive; supply-chain (npm) taint; WASM postMessage
  equivalents; browser-extension messaging (`chrome.runtime.sendMessage` /
  `browser.runtime.onMessage` — the extension analogue of postMessage, cf. the
  Spaceraccoon Semgrep rule in whitepapers-2.md D2).
