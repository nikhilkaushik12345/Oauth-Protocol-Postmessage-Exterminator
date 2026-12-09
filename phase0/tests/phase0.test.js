'use strict';
// phase0 tests — Oauth Phase 0 finder against the synthetic fixture suite.
//
// Unit tests (patterns/scoring/routes/allowlist) run without a browser.
// Browser tests share one Chromium instance and discover each fixture dir
// over loopback. No live site is ever touched: the allowlist test pins the
// refusal of a non-localhost URL, and every discovery runs against a
// fixture server on 127.0.0.1.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..', '..');
const PHASE0 = path.join(__dirname, '..');
const FX = path.join(PHASE0, 'fixtures');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(FX, 'manifest.json'), 'utf8'));

const {
  normalize, COVERED_LOCALES, matchLoginPhrase, matchSignupPhrase,
  detectProvider, providerFromHref, providerFromFingerprint, isLoginPath,
} = require('../src/patterns');
const {
  scoreLoginCandidate, scoreSsoCandidate, applyObservation,
} = require('../src/score');
const { redactUrl } = require('../src/finder');
const { probeCommonPaths, discoverFromSitemap, sitemapUrls } = require('../src/routes');
const { createFixtureServer } = require('../src/server');

// ---- patterns ----
test('phase0 patterns: locales covered are exactly en es fr de pt hi ja', () => {
  assert.deepEqual([...COVERED_LOCALES].sort(), ['de', 'en', 'es', 'fr', 'hi', 'ja', 'pt']);
});

test('phase0 patterns: login phrases match in every covered locale', () => {
  const cases = [
    ['Sign in', 'exact', 'en'], ['Log in', 'exact', 'en'], ['LOGIN', 'exact', 'en'],
    ['Iniciar sesión', 'exact', 'es'], ['Entrar', 'exact', 'es'],
    ['Se connecter', 'exact', 'fr'], ['Connexion', 'exact', 'fr'],
    ['Anmelden', 'exact', 'de'], ['Einloggen', 'exact', 'de'],
    ['Iniciar sessao', 'exact', 'pt'], ['Fazer login', 'exact', 'pt'],
    ['साइन इन', 'exact', 'hi'], ['लॉग इन', 'exact', 'hi'],
    ['ログイン', 'exact', 'ja'], ['サインイン', 'exact', 'ja'],
    ['Member login', 'exact', 'en'], ['Please sign in to continue', 'partial', 'en'],
  ];
  for (const [text, kind, locale] of cases) {
    const m = matchLoginPhrase(normalize(text));
    assert.ok(m, `${text}: expected a match`);
    assert.equal(m.kind, kind, `${text}: kind`);
    assert.equal(m.locale, locale, `${text}: locale`);
  }
  assert.equal(matchLoginPhrase(normalize('Pricing')), null);
  assert.equal(matchLoginPhrase(normalize('')), null);
});

test('phase0 patterns: signup phrases are not login phrases', () => {
  assert.ok(matchSignupPhrase(normalize('Sign up')));
  assert.ok(matchSignupPhrase(normalize('Create an account')));
  assert.ok(matchSignupPhrase(normalize('Registrarse')));
  assert.equal(matchLoginPhrase(normalize('Sign up')), null);
});

test('phase0 patterns: provider detection HIGH vs LOW validity', () => {
  assert.deepEqual(
    (({ provider, validity }) => ({ provider, validity }))(detectProvider(normalize('Continue with Google'))),
    { provider: 'google', validity: 'HIGH' });
  assert.deepEqual(
    (({ provider, validity }) => ({ provider, validity }))(detectProvider(normalize('Sign in with Apple'))),
    { provider: 'apple', validity: 'HIGH' });
  assert.deepEqual(
    (({ provider, validity }) => ({ provider, validity }))(detectProvider(normalize('Google'))),
    { provider: 'google', validity: 'LOW' });
  assert.deepEqual(
    (({ provider, validity }) => ({ provider, validity }))(detectProvider(normalize('Continuar con Google'))),
    { provider: 'google', validity: 'HIGH' });
  assert.deepEqual(
    (({ provider, validity }) => ({ provider, validity }))(detectProvider(normalize('Mit GitHub anmelden'))),
    { provider: 'github', validity: 'HIGH' });
  assert.deepEqual(
    (({ provider, validity }) => ({ provider, validity }))(detectProvider(normalize('Email me a magic link'))),
    { provider: 'magiclink', validity: 'HIGH' });
  assert.deepEqual(
    (({ provider, validity }) => ({ provider, validity }))(detectProvider(normalize('Sign in with SSO'))),
    { provider: 'saml', validity: 'HIGH' });
  assert.equal(detectProvider(normalize('Pricing plans')), null);
});

test('phase0 patterns: structural IdP hrefs (incl. path guards)', () => {
  assert.equal(providerFromHref('https://accounts.google.com/o/oauth2/v2/auth?client_id=x').provider, 'google');
  assert.equal(providerFromHref('https://github.com/login/oauth/authorize').provider, 'github');
  // github.com without the /login/oauth path is NOT an authorize endpoint.
  assert.equal(providerFromHref('https://github.com/trending'), null);
  assert.equal(providerFromHref('https://appleid.apple.com/auth/authorize').provider, 'apple');
  assert.equal(providerFromHref('https://login.microsoftonline.com/common/oauth2/v2.0/authorize').provider, 'microsoft');
  assert.equal(providerFromHref('https://www.facebook.com/dialog/oauth').provider, 'facebook');
  assert.equal(providerFromHref('https://www.facebook.com/somepage'), null);
  // Generic auth path names no provider but is still a signal.
  const generic = providerFromHref('/oauth/google');
  assert.ok(generic && generic.provider === null && /auth path/.test(generic.reason));
  assert.equal(providerFromHref('/pricing'), null);
});

test('phase0 patterns: SDK fingerprints', () => {
  assert.equal(providerFromFingerprint('g_id_signin abc').provider, 'google');
  assert.equal(providerFromFingerprint('fb-login-button').provider, 'facebook');
  assert.equal(providerFromFingerprint('plain-button'), null);
});

test('phase0 patterns: login paths', () => {
  for (const p of ['/login', '/login.html', '/signin', '/sign-in', '/auth', '/users/sign_in', '/account', '/sso']) {
    assert.ok(isLoginPath(p), p);
  }
  for (const p of ['/pricing', '/about', '/blog/hello', '/login-pricing']) {
    assert.ok(!isLoginPath(p), `${p} must not be a login path`);
  }
});

// ---- scoring (pure) ----
test('phase0 score: nav "Sign in" to /login is FOUND statically', () => {
  const s = scoreLoginCandidate({ tag: 'A', role: 'link', name: 'Sign in', href: '/login.html', inNav: true, visible: true, interactive: true });
  assert.equal(s.verdict, 'FOUND');
  assert.ok(s.confidence >= 0.85, `confidence ${s.confidence}`);
  assert.ok(s.evidence.some((e) => e.signal === 'login-phrase-exact'));
  assert.ok(s.evidence.some((e) => e.signal === 'href-login-path'));
});

test('phase0 score: modal trigger is AMBIGUOUS statically, FOUND after observed modal', () => {
  const s = scoreLoginCandidate({ tag: 'BUTTON', role: 'button', name: 'Log in', visible: true, interactive: true });
  assert.equal(s.verdict, 'AMBIGUOUS', `static ${s.confidence}`);
  const after = applyObservation(s, 'modal-login', 'dialog with password field');
  assert.equal(after.verdict, 'FOUND');
  assert.ok(after.evidence.some((e) => e.signal === 'observed-modal-login'));
});

test('phase0 score: observed decoy is demoted below FOUND', () => {
  const s = scoreLoginCandidate({ tag: 'A', role: 'link', name: 'Sign in', href: '/pricing.html', inNav: true, visible: true, interactive: true });
  assert.equal(s.verdict, 'FOUND', 'decoy looks real statically — that is why observation exists');
  const after = applyObservation(s, 'navigated-other', 'landed on /pricing.html');
  assert.ok(after.confidence <= 0.30 && after.verdict === 'REJECTED', `after ${after.confidence}`);
});

test('phase0 score: signup-only link is REJECTED, footer provider text is capped', () => {
  const signup = scoreLoginCandidate({ tag: 'A', role: 'link', name: 'Sign up', href: '/signup.html', inNav: true, visible: true, interactive: true });
  assert.equal(signup.verdict, 'REJECTED');
  const footerText = scoreSsoCandidate({ tag: 'P', name: 'We support Google login via our partners.', visible: true, interactive: false, inFooter: true });
  assert.ok(footerText.confidence <= 0.35, `footer text ${footerText.confidence}`);
  assert.equal(footerText.verdict, 'REJECTED');
});

test('phase0 score: icon-only button with aria-label is FOUND; bare provider word needs observation', () => {
  const icon = scoreSsoCandidate({ tag: 'BUTTON', role: 'button', name: 'Sign in with Google', nameSource: 'aria-label', visible: true, interactive: true });
  assert.equal(icon.verdict, 'FOUND', `icon ${icon.confidence}`);
  const bare = scoreSsoCandidate({ tag: 'BUTTON', role: 'button', name: 'Google', visible: true, interactive: true });
  assert.equal(bare.provider, 'google');
  assert.equal(bare.verdict, 'AMBIGUOUS', `bare ${bare.confidence}`);
  const after = applyObservation(bare, 'idp-navigation', 'navigated to /oauth/google');
  assert.equal(after.verdict, 'FOUND');
  const noEffect = applyObservation(bare, 'no-effect', 'click did nothing');
  assert.ok(noEffect.confidence <= 0.35, `no-effect ${noEffect.confidence}`);
});

test('phase0 score: real IdP href promotes an icon-only button without text', () => {
  const s = scoreSsoCandidate({ tag: 'A', role: 'link', name: '', href: 'https://accounts.google.com/o/oauth2/v2/auth', visible: true, interactive: true });
  assert.equal(s.provider, 'google');
  assert.ok(s.confidence >= 0.40, `href-only ${s.confidence}`);
});

// ---- redaction / routes (no browser) ----
test('phase0 redact: query values and fragments are stripped, param names kept', () => {
  assert.equal(redactUrl('https://accounts.google.com/o/oauth2/v2/auth?client_id=abc&code=SECRET#id_token=SECRET2'), 'https://accounts.google.com/o/oauth2/v2/auth?client_id=…&code=…');
  assert.ok(!redactUrl('https://example.com/cb?code=SECRET').includes('SECRET'));
});

test('phase0 routes: sitemap parsing finds login urls; robots Sitemap: lines followed', async () => {
  assert.deepEqual(
    sitemapUrls('<urlset><url><loc>https://example.com/login</loc></url><url><loc>https://example.com/about</loc></url></urlset>'),
    ['https://example.com/login', 'https://example.com/about']);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phase0-sitemap-'));
  try {
    fs.writeFileSync(path.join(dir, 'login.html'), '<html><body><input type="password"></body></html>');
    // Sitemap is written after the server starts, using its real base URL.
    const { server, baseUrl, close } = await createFixtureServer(dir);
    try {
      fs.writeFileSync(path.join(dir, 'sitemap.xml'), `<urlset><url><loc>${baseUrl}/login.html</loc></url><url><loc>${baseUrl}/about.html</loc></url></urlset>`);
      fs.writeFileSync(path.join(dir, 'robots.txt'), `User-agent: *\nSitemap: ${baseUrl}/sitemap.xml\n`);
      const found = await discoverFromSitemap(baseUrl);
      assert.ok(found.some((f) => f.url === `${baseUrl}/login.html` && f.strategy === 'SITEMAP'), JSON.stringify(found));
      const paths = await probeCommonPaths(baseUrl);
      assert.ok(paths.some((f) => f.url === `${baseUrl}/login.html` && f.hasPasswordField), JSON.stringify(paths));
    } finally { await close(); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---- allowlist: refusal without a browser ----
test('phase0 allowlist: a live non-localhost URL is refused, never probed', async () => {
  const { discoverTarget } = require('../src/finder');
  await assert.rejects(
    () => discoverTarget('https://example.com', {}),
    (e) => e.name === 'ScanRefusedError' && /not localhost and is not on the explicit allowlist/.test(e.message));
});

// ---- browser: the fixture suite ----
const { discoverTarget, launchBrowser } = require('../src/finder');
const { matchLoginEntry, matchSso } = require('../benchmark/run');

let browser;
test.before(async () => { browser = await launchBrowser(); });
test.after(async () => { if (browser) await browser.close(); });

for (const fx of MANIFEST.fixtures) {
  test(`phase0 fixture ${fx.id}: ${fx.description}`, async () => {
    const report = await discoverTarget(path.join(FX, fx.dir), { browser });
    const loginFound = report.loginEntries.filter((c) => c.verdict === 'FOUND');
    const ssoFound = report.ssoButtons.filter((c) => c.verdict === 'FOUND');
    for (const exp of fx.expectedLoginEntries || []) {
      assert.ok(matchLoginEntry(loginFound, exp), `${fx.id}: expected login entry "${exp.name}" not FOUND. Got: ${JSON.stringify(loginFound.map((c) => ({ name: c.name, href: c.href, conf: c.confidence })))}`);
    }
    for (const exp of fx.expectedSso || []) {
      assert.ok(matchSso(ssoFound, exp), `${fx.id}: expected SSO provider "${exp.provider}" not FOUND. Got: ${JSON.stringify(ssoFound.map((c) => ({ provider: c.provider, name: c.name, conf: c.confidence })))}`);
    }
    if (fx.expectedLoginVerdict) assert.equal(report.loginVerdict, fx.expectedLoginVerdict, `${fx.id}: login verdict`);
    if (fx.expectedSsoVerdict) assert.equal(report.ssoVerdict, fx.expectedSsoVerdict, `${fx.id}: sso verdict`);
    if (fx.expectedLoginSurfaceVia) {
      assert.ok(report.loginSurface && report.loginSurface.via.startsWith(fx.expectedLoginSurfaceVia),
        `${fx.id}: surface via ${report.loginSurface ? report.loginSurface.via : 'none'}, expected prefix ${fx.expectedLoginSurfaceVia}`);
    }
    for (const name of fx.forbiddenLoginNames || []) {
      assert.ok(!loginFound.some((c) => normalize(c.name) === normalize(name)), `${fx.id}: decoy login "${name}" must not be FOUND`);
    }
    for (const pv of fx.forbiddenSsoProviders || []) {
      assert.ok(!ssoFound.some((c) => c.provider === pv), `${fx.id}: decoy SSO provider "${pv}" must not be FOUND`);
    }
    // Precision guard per fixture: no FOUND candidate outside the expected set.
    assert.equal(loginFound.length, (fx.expectedLoginEntries || []).length, `${fx.id}: FOUND login count`);
    assert.equal(ssoFound.length, (fx.expectedSso || []).length, `${fx.id}: FOUND sso count`);
  });
}

// ---- CLI ----
test('phase0 cli: live URL refused with exit code 2; fixture dir discovers with exit 0', () => {
  const cli = path.join(PHASE0, 'src', 'index.js');
  let refused;
  try {
    execFileSync(process.execPath, [cli, 'discover', 'https://example.com'], { encoding: 'utf8' });
    refused = false;
  } catch (e) {
    refused = e.status === 2 && /REFUSED/.test(String(e.stderr || e.stdout || ''));
  }
  assert.ok(refused, 'CLI must refuse a live URL with exit 2');
  const out = execFileSync(process.execPath, [cli, 'discover', path.join(FX, '01-basic-nav'), '--json'], { encoding: 'utf8', timeout: 120000 });
  const report = JSON.parse(out);
  assert.equal(report.loginVerdict, 'FOUND');
  assert.equal(report.ssoVerdict, 'FOUND');
  assert.deepEqual(report.ssoButtons.filter((c) => c.verdict === 'FOUND').map((c) => c.provider).sort(), ['github', 'google']);
});
