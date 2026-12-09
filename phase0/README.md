# Oauth Phase 0 — universal login-entry + SSO-button discovery

**Naming:** everything built so far (v1–v18) is the **Detector Part** — static +
runtime detection of postMessage/OAuth issues in code. This directory is
**Oauth Phase 0** — finding, in a browser, where a site's login entry point is
and which SSO buttons its login surface offers. Phase 0 does not modify
Detector Part code (it only reuses two of its modules: the allowlist gate
`src/allowlist.js` and the Chromium locator `src/runtime/recorder.js`).

## The problem

Given a target domain, find (1) the login entry point — nav "Sign in" /
"Log in" links, `/login`, `/signin`, `/auth`, `/account`, modal triggers,
hamburger menus, footer links, JS-routed buttons, localized labels — and
(2) on the login surface, the SSO buttons — "Continue with Google", GitHub,
Apple, Microsoft, Facebook, SAML/SSO, email magic-link — in a million
designs: buttons, links, divs with click handlers, SVGs, iframes, shadow DOM,
dynamically injected after JS, hidden behind dropdowns/tabs, icon-only,
localized text, OAuth provider logos with no text.

## How it works — a multi-signal finder, not one heuristic

1. **Route discovery** (`src/routes.js`) — probe common login paths over
   HTTP, parse `/sitemap.xml` and `/robots.txt` `Sitemap:` lines. (No
   metasearch: needs an external engine — recorded gap.)
2. **Collection** (`src/collect.js`) — Playwright, once per frame: DOM +
   ARIA role/accessible name, piercing **open** shadow roots; closed shadow
   roots are reported as a limit, never silently skipped. Text-only provider
   mentions are collected too, so decoys are seen and rejected, not missed.
3. **Text patterns incl. i18n** (`src/patterns.js`) — login phrases and
   provider verbs in exactly **en, es, fr, de, pt, hi, ja** (pinned by test).
   Full verb + provider phrase ("Continue with Google") is HIGH validity; a
   bare provider word ("Google") is LOW (SSO-MONITOR's distinction).
4. **Structural signals** — hrefs to IdP authorize endpoints
   (`accounts.google.com`, `github.com/login/oauth`, `appleid.apple.com`,
   `login.microsoftonline.com`, `facebook.com/dialog/oauth`), generic
   `/oauth|/auth|/sso|/saml` paths, SDK fingerprints (`g_id_signin`,
   `fb-login-button`), `data-provider` attributes.
5. **Reveal passes** (`src/finder.js`) — click hamburger / "More options" /
   tab controls and re-collect; a hidden control only counts once seen.
6. **Runtime observation** — click the top candidates in fresh pages and
   record what actually happened: navigation to a login-like URL, a dialog
   with a password field, a popup, or a request to a known IdP host. This is
   the only thing that can demote a decoy ("Sign in" → pricing page) or
   promote a modal trigger. Discovery **stops at the SSO-start signal** —
   it never fills a form, never logs in, never completes consent.
7. **Confidence scoring** (`src/score.js`) — deterministic, evidence
   attached to every point. Verdicts per candidate: **FOUND** (≥ 0.60),
   **AMBIGUOUS** (0.40–0.60), **REJECTED** (< 0.40); page verdict **UNKNOWN**
   when nothing reaches AMBIGUOUS. Deterministic analysis is the authority;
   any ranking is hypothesis-only. Non-interactive text can never score
   above 0.35, however provider-flavoured its words are.

Request URLs in evidence are recorded with query **values** redacted
(param names kept) — a callback URL must never leak a code/token into a log.

Research behind these choices — what each approach catches and misses, and
which signals Phase 0 adopts — is in
`docs/research/phase0-login-discovery.md` (SSO-MONITOR arXiv:2302.01024,
Tracepass login-engine taxonomy, Playwright role/name locators).

## Safety

Localhost targets are always allowed; any other host is **refused** unless
explicitly allowlisted (`--allow <host>` or `--allowlist-file <file>`).
Refusal is an error (exit 2), never a silent skip. No real logins, no real
tokens/credentials, synthetic test identities only. The finder is never run
against a real live website — fixtures/localhost only.

## How to run

```sh
# One target (a localhost URL, an allowlisted URL, or a local directory
# served on 127.0.0.1 and discovered against itself):
node phase0/src/index.js discover <domain-or-url-or-dir> [--allow host] [--allowlist-file f] [--json] [--out file]

# Examples (fixtures only):
node phase0/src/index.js discover phase0/fixtures/01-basic-nav
node phase0/src/index.js discover phase0/fixtures/02-modal --json

# Tests (31 tests: unit + all 14 fixtures + CLI refusal):
node --test phase0/tests/phase0.test.js

# Benchmark (precision/recall vs hand labels, per fixture + totals):
node phase0/benchmark/run.js
```

## Measured results (2026-12-09, synthetic localhost fixture suite)

14 fixtures, each with hand labels in `phase0/fixtures/manifest.json`
(shadow DOM, iframe SSO, dropdown-hidden Google, modal login, icon-only
provider buttons, localized labels, JS-injected buttons, decoys, hamburger
menu, tabbed login/signup, SSO behind "More options", a no-login negative
control, and a homepage with no login link where the surface must come from
route probing).

| Task | Precision | Recall | F1 | tp | fp | fn |
|---|---|---|---|---|---|---|
| Login-entry discovery | 1.000 | 1.000 | 1.000 | 12 | 0 | 0 |
| SSO-button discovery | 1.000 | 1.000 | 1.000 | 23 | 0 | 0 |

Every fixture scores P=1.00 / R=1.00 individually, including the decoy
fixture (the "Sign in" → pricing link is observed and demoted; footer
"Google" text is not reported) and the no-login fixture (UNKNOWN / UNKNOWN,
0 predicted). Full per-fixture table: `phase0/benchmark/results.json`.
Tests: 31 pass, 0 fail.

**These numbers are measured on synthetic fixtures only. They are not a
claim about the live web** — no live site was ever run, by rule.

## Honest limits

- **No live-web claim.** All measurement is on 14 hand-built localhost
  pages. Real sites add bot walls, CAPTCHAs, geo/consent walls, and
  multi-step flows Phase 0 has never been run against.
- **No pixel logo matching.** SSO-MONITOR's LOGO strategy (screenshot
  template matching) is not implemented: no measured need on this fixture
  suite, where icon-only buttons carry `aria-label`/`<title>`/alt. A
  logo-only button with no text, label, alt, or href signal would be
  missed (UNKNOWN or AMBIGUOUS, never guessed).
- **No metasearch login discovery.** Finding a login page via a search
  engine (SSO-MONITOR's METASEARCH) needs an external engine; not in Phase 0.
- **Closed shadow roots are invisible** to page JS and to this collector;
  the host is noted, the contents are not. Cross-origin iframes are
  collected via Playwright's frame API, which sits above the page JS
  sandbox — but a cross-origin iframe that itself requires interaction
  (e.g. its own dropdown) is only observed, not driven, inside the frame.
- **No stealth, no evasion.** Headless automation is detectable; a bot wall
  would surface as "no candidates observed" and must be reported as
  UNKNOWN-with-reason, never as "no SSO here".
- **Passkey / OTP-primary / magic-link completion is out of scope.**
  Passkey buttons are detected and reported; magic-link buttons are
  detected (the fixture stub stands in for the email-send step) and never
  followed to an inbox. No credentials are ever entered.
- **Sitemap candidates use the sitemap's own host.** A sitemap listing a
  different host than the probed origin yields candidates that are not
  followed unless allowlisted. Route probing (PATHS) found the surface in
  the fixture that exercises this (14-routes).
- **Timing.** ~7–15 s per target on this VM (fresh pages per observation
  click); a large-scale run would need a shared-browser sweep, not yet built.
- **Bugs found by the suite itself (fixed, not worked around):**
  `isLoginPath('/login.html')` was false (the login regex did not allow a
  file extension) — fixture 04's iframe-only login page was therefore
  reported as "no login surface"; fixed by stripping one trailing extension
  before the test. Fixture pages had no charset declaration, so the Spanish
  "Iniciar sesión" arrived mojibake — fixed by serving `charset=utf-8`
  and adding `<meta charset="utf-8">` to the fixtures. `normalize()`
  NFD-split kana (グ → キ + dakuten), breaking Japanese matching — fixed
  by re-composing with NFC after stripping Latin diacritics.

## Layout

```
phase0/
  src/
    index.js     CLI (discover; allowlist gate; exit 2 on refusal)
    finder.js    orchestration: collect -> score -> reveal -> observe -> surface -> SSO
    collect.js   in-page collector (per frame, pierces open shadow roots)
    score.js     deterministic confidence scoring + observation application
    patterns.js  i18n login/provider phrases, IdP hrefs, SDK fingerprints, login paths
    routes.js    common-path probing, sitemap/robots parsing
    server.js    loopback-only fixture server (+ /oauth/* IdP stub pages)
  fixtures/      14 synthetic local sites + manifest.json (hand labels)
  tests/         phase0.test.js (node:test: unit + fixtures + CLI)
  benchmark/     run.js + results.json (precision/recall, login and SSO separately)
```
