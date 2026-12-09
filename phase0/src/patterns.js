'use strict';
// phase0 — text patterns for login-entry and SSO-provider discovery.
//
// Locales covered (exactly these seven): en, es, fr, de, pt, hi, ja.
// Phrases are matched on a normalised form: lowercase, NFD diacritics
// stripped (Latin scripts), whitespace collapsed. Devanagari and kana are
// matched as-is (no case folding applies). Every phrase list below is the
// full list for its locale — nothing is guessed at match time.
//
// Two validity levels, following SSO-MONITOR's KEYWORD distinction
// (arXiv:2302.01024; see docs/research/phase0-login-discovery.md):
//   HIGH — a full verb + provider phrase ("Continue with Google").
//   LOW  — a bare provider word ("Google").
// A LOW match alone can never reach the FOUND threshold without a second
// signal (structural href, aria-label, SDK fingerprint, or observed click).

// Strip diacritics + lowercase + collapse whitespace. Safe for Devanagari /
// kana: NFD leaves them unchanged and toLowerCase is a no-op there.
function normalize(text) {
  return String(text || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s\u00a0]+/g, ' ')
    .trim()
    // Re-compose: NFD splits kana like グ into キ + combining dakuten, which
    // would no longer equal the phrase table. NFC restores the precomposed
    // form while keeping Latin diacritics stripped.
    .normalize('NFC');
}

const LOCALES = ['en', 'es', 'fr', 'de', 'pt', 'hi', 'ja'];

// Login-entry phrases: "sign in / log in" in each locale. `exact` phrases
// are ones that, as the whole accessible name, mean "log in" and nothing
// else; `partial` phrases are ones that contain a login word but may sit
// inside a longer label ("Member login", "Login to continue").
const LOGIN_PHRASES = {
  en: {
    exact: ['sign in', 'log in', 'login', 'sign-in', 'log-in', 'sign on', 'log on', 'member login', 'user login', 'account login', 'log in to your account', 'sign in to your account'],
    partial: ['sign in', 'log in', 'login'],
  },
  es: {
    exact: ['iniciar sesion', 'inicia sesion', 'inicio de sesion', 'entrar', 'acceder', 'acceso', 'ingresar', 'iniciar sesion con'],
    partial: ['iniciar sesion', 'inicia sesion', 'inicio de sesion'],
  },
  fr: {
    exact: ['se connecter', 'connexion', 'connecter', 's\'identifier', 'identifiez-vous', 'identifier', 'se connecter a votre compte'],
    partial: ['se connecter', 'connexion'],
  },
  de: {
    exact: ['anmelden', 'einloggen', 'login', 'anmeldung', 'anmelden mit', 'jetzt anmelden'],
    partial: ['anmelden', 'einloggen', 'login'],
  },
  pt: {
    exact: ['entrar', 'login', 'iniciar sessao', 'fazer login', 'acesso', 'aceder', 'entre na sua conta'],
    partial: ['entrar', 'iniciar sessao', 'fazer login'],
  },
  hi: {
    exact: ['साइन इन', 'लॉग इन', 'लॉगिन', 'साइन इन करें', 'लॉग इन करें', 'खाते में साइन इन करें'],
    partial: ['साइन इन', 'लॉग इन', 'लॉगिन'],
  },
  ja: {
    exact: ['ログイン', 'サインイン', 'ログインする', 'サインインする', 'ログインはこちら'],
    partial: ['ログイン', 'サインイン'],
  },
};

// Sign-up-only phrases. A candidate whose name matches these and no login
// phrase is a registration entry, not a login entry — it is demoted, never
// reported as a login entry. (A tabbed login/signup page still has a real
// "Log in" tab; that tab matches LOGIN_PHRASES, not these.)
const SIGNUP_PHRASES = {
  en: ['sign up', 'signup', 'register', 'create account', 'create an account', 'create your account', 'get started', 'join now', 'create free account'],
  es: ['registrarse', 'registro', 'crear cuenta', 'crear una cuenta', 'unete', 'registrate'],
  fr: ['s\'inscrire', 'inscription', 'creer un compte', 'creer votre compte'],
  de: ['registrieren', 'registrierung', 'konto erstellen', 'kostenlos registrieren'],
  pt: ['cadastrar', 'cadastro', 'criar conta', 'criar uma conta', 'registre-se'],
  hi: ['साइन अप', 'रजिस्टर करें', 'खाता बनाएं', 'नया खाता बनाएं'],
  ja: ['新規登録', 'アカウント作成', '登録する', '無料登録'],
};

// Providers Phase 0 recognises. `names` are the bare words that identify
// the provider in text/alt/aria-label (LOW validity on their own).
// `verbs` are the "continue / sign in with" verbs per locale; a verb +
// provider name in one label is HIGH validity.
const PROVIDERS = {
  google: {
    names: ['google'],
    verbs: {
      en: ['continue with', 'sign in with', 'log in with', 'sign up with', 'connect with', 'use google', 'login with'],
      es: ['continuar con', 'iniciar sesion con', 'acceder con', 'entrar con'],
      fr: ['continuer avec', 'se connecter avec', 'connexion avec'],
      de: ['weiter mit', 'anmelden mit', 'einloggen mit', 'mit google anmelden', 'mit google einloggen'],
      pt: ['continuar com', 'entrar com', 'fazer login com', 'aceder com'],
      hi: ['से जारी रखें', 'से साइन इन करें', 'के साथ साइन इन करें'],
      ja: ['でログイン', 'でサインイン', 'で続ける', 'を使ってログイン'],
    },
    standalone: [],
  },
  github: {
    names: ['github'],
    verbs: {
      en: ['continue with', 'sign in with', 'log in with', 'sign up with', 'connect with', 'login with'],
      es: ['continuar con', 'iniciar sesion con', 'acceder con'],
      fr: ['continuer avec', 'se connecter avec'],
      de: ['weiter mit', 'anmelden mit', 'mit github anmelden', 'mit github einloggen'],
      pt: ['continuar com', 'entrar com', 'fazer login com'],
      hi: ['से जारी रखें', 'से साइन इन करें'],
      ja: ['でログイン', 'でサインイン', 'で続ける'],
    },
    standalone: [],
  },
  apple: {
    names: ['apple'],
    verbs: {
      en: ['continue with', 'sign in with', 'log in with', 'sign up with', 'connect with', 'login with'],
      es: ['continuar con', 'iniciar sesion con', 'acceder con'],
      fr: ['continuer avec', 'se connecter avec'],
      de: ['weiter mit', 'anmelden mit', 'mit apple anmelden', 'mit apple einloggen'],
      pt: ['continuar com', 'entrar com', 'fazer login com'],
      hi: ['से जारी रखें', 'से साइन इन करें'],
      ja: ['でログイン', 'でサインイン', 'で続ける'],
    },
    standalone: [],
  },
  microsoft: {
    names: ['microsoft'],
    verbs: {
      en: ['continue with', 'sign in with', 'log in with', 'sign up with', 'connect with', 'login with'],
      es: ['continuar con', 'iniciar sesion con', 'acceder con'],
      fr: ['continuer avec', 'se connecter avec'],
      de: ['weiter mit', 'anmelden mit', 'mit microsoft anmelden', 'mit microsoft einloggen'],
      pt: ['continuar com', 'entrar com', 'fazer login com'],
      hi: ['से जारी रखें', 'से साइन इन करें'],
      ja: ['でログイン', 'でサインイン', 'で続ける'],
    },
    standalone: [],
  },
  facebook: {
    names: ['facebook'],
    verbs: {
      en: ['continue with', 'sign in with', 'log in with', 'sign up with', 'connect with', 'login with'],
      es: ['continuar con', 'iniciar sesion con', 'acceder con'],
      fr: ['continuer avec', 'se connecter avec'],
      de: ['weiter mit', 'anmelden mit', 'mit facebook anmelden', 'mit facebook einloggen'],
      pt: ['continuar com', 'entrar com', 'fazer login com'],
      hi: ['से जारी रखें', 'से साइन इन करें'],
      ja: ['でログイン', 'でサインイン', 'で続ける'],
    },
    standalone: [],
  },
  // Generic enterprise SSO / SAML: no single provider name; the label itself
  // is the signal. Verbs are the same shapes, provider word is sso/saml.
  saml: {
    names: ['sso', 'saml', 'single sign-on', 'single sign on', 'enterprise login', 'corporate login'],
    verbs: {
      en: ['continue with', 'sign in with', 'log in with', 'login with', 'sign in using'],
      es: ['continuar con', 'iniciar sesion con'],
      fr: ['continuer avec', 'se connecter avec'],
      de: ['weiter mit', 'anmelden mit'],
      pt: ['continuar com', 'entrar com'],
      hi: ['से जारी रखें', 'से साइन इन करें'],
      ja: ['でログイン', 'でサインイン'],
    },
    // Standalone action phrases: the label itself is a complete SSO action
    // ("Email me a magic link" needs no verb + provider combination).
    standalone: ['sign in with sso', 'continue with sso', 'single sign-on', 'single sign on'],
  },
  magiclink: {
    names: ['magic link', 'email link', 'login link', 'send me a link', 'email me a link', 'send code', 'email me a login link'],
    verbs: {
      en: ['continue with', 'sign in with', 'log in with'],
      es: ['continuar con'],
      fr: ['continuer avec'],
      de: ['weiter mit'],
      pt: ['continuar com'],
      hi: ['से जारी रखें'],
      ja: ['でログイン'],
    },
    standalone: ['email me a magic link', 'email me a login link', 'send me a magic link', 'send me a login link', 'magic link'],
  },
  passkey: {
    names: ['passkey'],
    verbs: {
      en: ['sign in with', 'log in with', 'continue with', 'use a passkey', 'sign in with a passkey'],
      es: ['iniciar sesion con'],
      fr: ['se connecter avec'],
      de: ['anmelden mit'],
      pt: ['entrar com'],
      hi: ['से साइन इन करें'],
      ja: ['でログイン'],
    },
    standalone: ['sign in with a passkey', 'use a passkey', 'continue with a passkey'],
  },
};

// Match a normalised label against the login phrases.
// Returns { kind: 'exact'|'partial', locale } or null.
function matchLoginPhrase(normText) {
  if (!normText) return null;
  for (const locale of LOCALES) {
    for (const phrase of LOGIN_PHRASES[locale].exact) {
      if (normText === phrase) return { kind: 'exact', locale, phrase };
    }
  }
  for (const locale of LOCALES) {
    for (const phrase of LOGIN_PHRASES[locale].partial) {
      if (normText.includes(phrase)) return { kind: 'partial', locale, phrase };
    }
  }
  return null;
}

function matchSignupPhrase(normText) {
  if (!normText) return null;
  for (const locale of LOCALES) {
    for (const phrase of SIGNUP_PHRASES[locale]) {
      if (normText === phrase || normText.includes(phrase)) return { kind: 'signup', locale, phrase };
    }
  }
  return null;
}

// Detect a provider in a normalised label. Returns
// { provider, validity: 'HIGH'|'LOW', phrase } or null.
// HIGH: a locale verb + the provider name in the same label.
// LOW: the bare provider name (or, for saml/magiclink/passkey, the name alone).
function detectProvider(normText) {
  if (!normText) return null;
  for (const [provider, def] of Object.entries(PROVIDERS)) {
    for (const phrase of def.standalone || []) {
      if (normText.includes(phrase)) {
        return { provider, validity: 'HIGH', phrase, locale: null };
      }
    }
    for (const name of def.names) {
      if (!normText.includes(name)) continue;
      for (const locale of LOCALES) {
        for (const verb of def.verbs[locale] || []) {
          if (normText.includes(verb)) {
            return { provider, validity: 'HIGH', phrase: `${verb} ${name}`, locale };
          }
        }
      }
      // Bare name. For ja the verb follows the provider name ("Googleでログイン"),
      // which the verb scan above already catches because the verb substring
      // is present; reaching here means no verb was found.
      return { provider, validity: 'LOW', phrase: name, locale: null };
    }
  }
  return null;
}

// Structural IdP signals: authorize-endpoint hosts. A link whose href
// points at one of these is an SSO candidate even if its text is an icon.
// These hosts are stable public facts (the IdPs' own authorize endpoints).
const IDP_HOSTS = {
  'accounts.google.com': 'google',
  'github.com': 'github', // only when path starts /login/oauth (checked in code)
  'appleid.apple.com': 'apple',
  'login.microsoftonline.com': 'microsoft',
  'www.facebook.com': 'facebook', // only /dialog/oauth (checked in code)
  'facebook.com': 'facebook',
};

function providerFromHref(href) {
  if (!href) return null;
  let u;
  try { u = new URL(href, 'https://placeholder.invalid'); } catch { return null; }
  const host = u.hostname.toLowerCase();
  if (host === 'accounts.google.com') return { provider: 'google', reason: 'href to accounts.google.com' };
  if (host === 'github.com' && u.pathname.startsWith('/login/oauth')) return { provider: 'github', reason: 'href to github.com/login/oauth' };
  if (host === 'appleid.apple.com') return { provider: 'apple', reason: 'href to appleid.apple.com' };
  if (host === 'login.microsoftonline.com') return { provider: 'microsoft', reason: 'href to login.microsoftonline.com' };
  if ((host === 'www.facebook.com' || host === 'facebook.com') && u.pathname.startsWith('/dialog/oauth')) return { provider: 'facebook', reason: 'href to facebook.com/dialog/oauth' };
  if (/\/(oauth|auth|sso|saml)(\/|$|\?)/.test(u.pathname)) {
    return { provider: null, reason: `href to generic auth path ${u.pathname}` };
  }
  return null;
}

// SDK / widget fingerprints: class, id, or data attributes that name an IdP
// integration even when the button text does not.
const SDK_FINGERPRINTS = [
  { re: /g_id_signin|g_id_onload|google-signin|google_signin/i, provider: 'google' },
  { re: /fb-login-button|fb_login|facebook-login/i, provider: 'facebook' },
  { re: /appleid-signin|apple-sign-in|signin-with-apple/i, provider: 'apple' },
  { re: /github-login|signin-with-github/i, provider: 'github' },
  { re: /msal|microsoft-login/i, provider: 'microsoft' },
];

function providerFromFingerprint(text) {
  if (!text) return null;
  for (const fp of SDK_FINGERPRINTS) {
    if (fp.re.test(text)) return { provider: fp.provider, reason: `SDK fingerprint ${fp.re.source}` };
  }
  return null;
}

// Login-route patterns: URL paths that mean "login page". Adapted from the
// SSO-MONITOR login regex (sso-monitor.me schema):
// /(show|users?|web|sso)*[_\-\s]*(log|sign)[_\-\s]*(in|up|on)(/.*|\?.*|\#.*|\s*)$/
// — extended with the common paths the doc lists and /account (which most
// sites route to login when logged out). Kept as a path-only test so query
// strings and fragments cannot smuggle a match.
const LOGIN_PATH_RE = /(^|\/)(show|users?|web|sso|app|auth|account|member|my|portal)?[_\-]*(log|sign)[_\-]*(in|up|on)([/?#].*)?$|(^|\/)(login|signin|sign-in|log-in|auth|authenticate|authentication|sso|saml|account|my-account)(\/.*)?$/i;

const COMMON_LOGIN_PATHS = [
  '/login', '/signin', '/sign-in', '/log-in', '/auth', '/account', '/my-account',
  '/users/sign_in', '/users/login', '/app/login', '/sso', '/oauth/login',
  '/login.html', '/signin.html', '/auth/login', '/member/login', '/portal/login',
];

function isLoginPath(pathname) {
  if (!pathname) return false;
  // A file extension is not part of the route meaning: /login.html is the
  // /login route. Strip one trailing extension before testing.
  const stripped = String(pathname).replace(/\.[a-zA-Z0-9]+$/, '');
  return LOGIN_PATH_RE.test(stripped);
}

// Locales covered, for the record (tests pin this list).
const COVERED_LOCALES = [...LOCALES];

module.exports = {
  normalize, LOCALES, COVERED_LOCALES, LOGIN_PHRASES, SIGNUP_PHRASES,
  PROVIDERS, matchLoginPhrase, matchSignupPhrase, detectProvider,
  IDP_HOSTS, providerFromHref, SDK_FINGERPRINTS, providerFromFingerprint,
  LOGIN_PATH_RE, COMMON_LOGIN_PATHS, isLoginPath,
};
