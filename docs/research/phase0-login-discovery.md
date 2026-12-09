# Phase 0 research: universal login / SSO discovery — how the best tools do it

Date: 2026-12-09. Sources are public pages only (no sign-in); all URLs below were
fetched or returned by search on 2026-12-09. Claims marked **verified** are ones the
fetched text itself states; claims marked **not verified here** are things the sources
assert but this pass did not independently reproduce (no live-site runs were made —
Phase 0 is fixtures/localhost only by rule).

## Sources read

- SSO-MONITOR paper: Westers, Wich, Jannett, Mladenov, Mainka, Mayer,
  "SSO-MONITOR: Fully-Automatic Large-Scale Landscape, Security, and Privacy
  Analyses of Single Sign-On in the Wild", arXiv:2302.01024 (2 Feb 2023),
  https://arxiv.org/abs/2302.01024 — abstract + schema page https://sso-monitor.me/
  (fetched 2026-12-09).
- SSO-MONITOR SoK follow-up: Jannett, Westers, Wich, "SoK: SSO-MONITOR — The
  Current State and Future Research Directions in Single Sign-On Security
  Measurements", 2024, https://oaklandsok.github.io/papers/jannett2024.pdf
  (abstract via search only — the PDF itself was not opened).
- Tracepass, "Autonomous Login Engine — Design and Implementation Plan",
  https://github.com/edge-explorer/tracepass/blob/HEAD/docs/login-engine.md
  (fetched 2026-12-09, 1246 lines).
- agent-sh, "Generic Authentication Patterns and CAPTCHA Systems for Browser
  Automation Agents", https://github.com/agent-sh/agent-knowledge/blob/HEAD/generic-auth-patterns-captcha-systems.md
  (search excerpt only).
- Playwright `getByRole` guides: https://www.susatest.com/blog/playwright-getbyrole
  and https://testingbot.com/resources/courses/locator-strategies/role-based-and-relative-locators
  (search excerpts only).
- goshawk (Go CDP browser agent) and Hallpass (auth layer for browser agents):
  search excerpts only, 2026-12-09.

## 1. SSO-MONITOR — the closest prior art (verified from abstract + schema)

The only published tool whose stated goal is exactly Phase 0's: given a list of
domains, find the login page, recognise the supported IdPs, and execute SSO —
fully automatically, at Tranco scale.

- **Login-page discovery, four strategies** (schema fields on sso-monitor.me,
  verified): `PATHS` (test common paths/subdomains), `CRAWLING` (crawl the
  homepage for login links — `ANCHOR` `<a>` elements or `ELEMENT` any element,
  with element coordinates, inner text, outer HTML, href), `METASEARCH` (query a
  metasearch engine — SearXNG — for the login page), `SITEMAP` (sitemap URLs),
  plus `HOMEPAGE` and `ROBOTS` (robots.txt) as candidate sources. Candidates are
  priority-ranked by a login regex, the highest-priority one shown being
  `/(show|users?|web|sso)*[_\-\s]*(log|sign)[_\-\s]*(in|up|on)(/.*|\?.*|\#.*|\s*)$`.
- **SSO-button detection, two strategies** (verified): `KEYWORD` (text matching;
  validity `HIGH` for a full phrase like "Sign in with Apple", `LOW` for a bare
  provider word like "apple") and `LOGO` (visual template matching on a
  screenshot, with a 0–1 matching score and template filename/scale recorded).
  Both strategies are **verified by clicking**: the schema records how many
  candidates were found, how many clicks it took until SSO started, which
  keyword hit, and the duration — i.e. a candidate only counts once clicking it
  demonstrably starts SSO.
- **Runtime observation** (verified): the IdP frame is recorded as
  `TOPMOST|POPUP|IFRAME`, the IdP login request URL is captured
  (`https://accounts.google.com/o/oauth2/v2/auth?client_id=...`), and a full HAR
  of the flow is kept. Detection is therefore not a text match alone; it is a
  text/logo match *confirmed by an observed IdP request*.
- **Measured results** (abstract, verified as stated, not reproduced here):
  1,632 websites with 3,020 Apple/Facebook/Google logins in the Tranco 10k.
  The 2024 SoK follow-up claims 93% accuracy and a 19% reliability improvement
  over previous tools, measured on 89k SSO flows over the Tranco 1M — **not
  verified here** (abstract only; the paper PDF was not read end to end).
- **What it catches:** login pages reachable by common path, homepage link,
  search, or sitemap; SSO buttons with provider text or a recognisable logo;
  flows that start on click.
- **What it misses / its own stated limits:** keyword-only detection misses
  icon-only buttons with no text (that is what LOGO is for, but template
  matching needs a screenshot and a template per logo variant); metasearch
  depends on an external search engine; nothing in the schema covers shadow
  DOM, JS-injected buttons that appear late, or buttons hidden behind
  dropdowns/tabs — those need extra interaction passes. The schema also shows
  no i18n keyword lists: the published keyword validity examples are English.

## 2. Playwright accessibility tree (verified from docs excerpts)

- `page.getByRole(role, { name })` queries the accessibility tree: role +
  accessible name (visible text, `aria-label`, `aria-labelledby`, associated
  `<label>`, `alt`, …). Name matching is case-insensitive, whitespace-trimmed,
  substring by default (`exact: false`).
- The recommended locator priority is: role+name first, then label,
  placeholder, test id, text, CSS/XPath last — because roles and names survive
  visual/style refactors while class-based selectors do not.
- **What it catches:** any properly labelled semantic control, including
  `<div role="button">`, icon-only buttons with `aria-label`, and inputs by
  label. It is the single most robust signal for login/SSO controls.
- **What it misses:** controls with no role and no accessible name (plain
  `<div onclick>` with an SVG and no label, canvas-rendered buttons); anything
  inside a closed shadow root (not exposed to the accessibility tree at all);
  elements Playwright cannot see because they are in a cross-origin iframe
  *from page JS* — though the automation-protocol layer (Playwright's
  `frame_locator`) can still reach them, per Tracepass §Type 4 (see below).
  Also: `getByRole` needs the element to exist at query time, so JS-injected
  buttons need an explicit wait/retry.

## 3. Tracepass login engine (verified — design doc fetched)

A 9-type login-flow taxonomy with per-type detection signals and execution
paths. The parts Phase 0 adopts:

- **Type 1 single-step form:** email/username + password inputs simultaneously
  visible. Signal: `input[type="email"|"text"]` + `input[type="password"]`.
- **Type 2 multi-step:** one field first, "Next"/"Continue", then a password
  field appears either by navigation or in-place DOM replacement — the engine
  must race both outcomes.
- **Type 3 modal/overlay:** no password field at load; a `role="dialog"` /
  `aria-modal` / high-z-index container appears after clicking a trigger. The
  trigger itself may be an icon, an avatar, or "Get Started" — i.e. trigger
  text alone is unreliable.
- **Type 4 iframe/shadow DOM:** top-level selectors cannot find the inputs;
  use Playwright `frame_locator()` for iframes (automation layer sits above
  the JS sandbox, so same-origin policy does not block it) and pierce open
  shadow roots.
- **Type 5 SSO/OAuth:** buttons referencing Google/GitHub/Apple/Microsoft/SSO
  or "Continue with"; clicking opens a `window.open()` popup or redirects to
  `accounts.google.com`, `github.com/login/oauth`, etc. State/PKCE are
  per-session and cannot be pre-computed — each attempt needs a fresh session.
- **Type 8 OTP-primary / magic link** and **Type 9 passkey:** email-only
  (no password field) with "Send code"/"Email me a link"; passkey prompts via
  `navigator.credentials.get()` with a "use your password instead" fallback
  that must be checked before giving up.
- **What it catches:** the interaction shapes Phase 0 must handle (modal,
  iframe, shadow DOM, multi-step, dropdown-hidden).
- **What it misses / limits:** it is a *design doc*, not a measured tool —
  no precision/recall numbers are published in it (**not verified here**);
  it assumes credentials are supplied and a login is to be *completed*,
  which Phase 0 never does (discovery stops at the SSO start signal).

## 4. Social-login selector catalogues (search excerpt only — not verified here)

The agent-sh knowledge page lists per-provider selector sets, e.g. Google:
`button:has-text("Sign in with Google")`, `button:has-text("Continue with Google")`,
`[data-provider="google"]`, `a[href*="accounts.google.com/o/oauth2"]`,
`div.g_id_signin` (Google One Tap), `iframe[src*="accounts.google.com/gsi"]`.
These are useful as *structural* signals (SDK fingerprints: `g_id_signin`,
`g_id_onload`, `fb-login-button`), but the page itself was only seen as a search
excerpt, so the full lists are **not verified here**; Phase 0 re-derives its
own structural patterns from the IdP authorize-endpoint hosts, which are
stable public facts (see §6).

## 5. Visual / layout signals

- SSO-MONITOR's LOGO strategy is the published visual approach: screenshot
  the page, template-match provider logos, click the match and check SSO
  starts. It needs a template per logo and a scale search, and it is
  screenshot-resolution dependent.
- Cheaper layout signals that need no image matching: element geometry
  (a row of similarly-sized buttons under a "or continue with" divider is a
  strong SSO cluster signal), and brand-colour / SVG-path checks (fragile —
  not adopted as a primary signal).
- **Phase 0 decision:** no pixel template matching in v0 (no measured reason
  yet — the fixture suite has no logo-only-without-any-text case that text
  + aria-label + alt + structural signals cannot already catch; the icon-only
  fixtures carry `aria-label`/`<title>`/alt, which is how the accessible web
  actually labels them). Logo matching is recorded as a known gap, not
  claimed. A screenshot is still taken per login surface for the evidence
  record, so a future visual pass has the input.

## 6. Network / redirect observation (verified from SSO-MONITOR schema + Tracepass)

- The decisive confirmation signal in both sources is *observed*: clicking a
  candidate produces a request/navigation to a known IdP host, or a popup
  whose URL is an IdP authorize endpoint. Known IdP authorize hosts used by
  Phase 0 (public, stable): `accounts.google.com` (Google),
  `github.com/login/oauth` (GitHub), `appleid.apple.com` (Apple),
  `login.microsoftonline.com` (Microsoft), `www.facebook.com` /
  `facebook.com` dialog OAuth (Facebook). Generic SAML/SSO has no single
  host, so it is confirmed only by navigation to an `/sso`, `/saml`, `/oauth`,
  `/auth` path or a popup — weaker evidence, recorded as such.
- **What it catches:** decoys. A "Sign in with Google" lookalike that goes
  nowhere, or a "Sign in" link to a pricing page, produces no IdP navigation
  and no password field — observation demotes it where text alone would
  promote it.
- **What it misses:** buttons that need a prior interaction (dropdown, tab,
  modal) before they exist; flows that open in the same tab via JS without a
  network request until a later step; anything behind a CAPTCHA/bot check
  (headless detection — see §7).

## 7. Bot detection — the honest limit (verified from Bot Arena report excerpt)

- Headless automation is detectable (`navigator.webdriver`, headless UA token,
  plugins/languages/permissions fingerprints); commercial vendors (Cloudflare,
  DataDome, PerimeterX, Imperva) maintain fingerprint databases of stealth
  signatures, so stealth patching is an arms race, not a fix.
- **Phase 0 consequence:** Phase 0 does *no* stealth, no evasion, and makes
  no claim about live sites at all. All measurement is on localhost fixtures.
  On a real site, a bot wall would surface as "no candidates observed" and
  must be reported as UNKNOWN-with-reason, never as "no SSO here".

## 8. What Phase 0 adopts (and what it deliberately does not)

Adopted, each with an evidence record:

| Signal | Source | Phase 0 form |
|---|---|---|
| Common-path + homepage-link + sitemap/robots route discovery | SSO-MONITOR PATHS/CRAWLING/SITEMAP/ROBOTS | `phase0/src/routes.js` — common paths probed by HTTP, homepage links from the browser, sitemap/robots parsed when present |
| ARIA role + accessible name | Playwright docs; Tracepass | `collect.js` + `score.js` — role/name matching is the highest-weight static signal |
| Text patterns, incl. i18n | SSO-MONITOR KEYWORD (en only) | `patterns.js` — en + es, fr, de, pt, hi, ja; full-phrase = HIGH, bare provider word = LOW (SSO-MONITOR's validity distinction, kept) |
| Structural IdP signals (authorize hrefs, SDK fingerprints, data-provider) | agent-sh catalogue (unverified); IdP hosts (public) | `patterns.js`/`score.js` — href host match, `g_id_signin`, `fb-login-button`, `data-provider`, `appleid` etc. |
| Shadow DOM / iframe piercing | Tracepass Type 4 | `collect.js` — recursive open-shadow-root walk; per-frame collection via Playwright frames |
| Reveal passes (dropdown, hamburger, tabs, modal) | Tracepass Types 3/5 | `finder.js` — click revealers and re-collect; modal trigger click is itself an observation |
| Click-to-confirm runtime observation | SSO-MONITOR (clicks until SSO starts; HAR + IdP request recorded) | `finder.js` — click top candidates in fresh pages; record navigations, popups, requests to IdP hosts, password-field/modal appearance; never complete a login |
| Confidence + evidence per candidate; UNKNOWN when ambiguous | SSO-MONITOR HIGH/LOW validity; project honesty contract | `score.js` — weighted evidence, thresholds, decoy demotion; page verdict FOUND / AMBIGUOUS / UNKNOWN |

Deliberately NOT adopted in Phase 0:

- **Metasearch login discovery** (SSO-MONITOR METASEARCH): needs an external
  search engine; out of scope for a localhost-only Phase 0. Recorded as a gap.
- **Pixel logo template matching** (SSO-MONITOR LOGO): no measured need on
  the fixture suite; needs templates + scale search. Screenshots are kept as
  evidence for a future pass.
- **Stealth / bot-evasion:** explicitly out of scope (see §7).
- **Completing logins / real OAuth consent:** forbidden by the project
  constraints; discovery stops at the SSO-start signal.

## 9. What could and could not be verified

- Verified by fetching/reading: SSO-MONITOR schema + abstract, Tracepass
  login-engine doc (full), Playwright `getByRole` semantics (search excerpts
  from two guides — the underlying Playwright behaviour is also exercised
  directly by Phase 0's own fixture tests).
- Not verified here: SSO-MONITOR's 93% / 19% figures (abstract only),
  the full agent-sh selector catalogue (excerpt only), goshawk/Hallpass
  behaviour (marketing excerpts only), any live-site detection rate
  (no live runs by rule). Phase 0's own numbers are measured only on its
  synthetic localhost fixture suite and are reported as such in
  `phase0/benchmark/results.json` — they are not a claim about the live web.
