'use strict';
// Redaction: never persist raw secrets. Parameter names / hashes only.
const crypto = require('crypto');
const SECRET_KEYS = /code|token|secret|password|passwd|session|cookie|auth|api[_-]?key|access[_-]?token|id[_-]?token|refresh/i;
function sha256(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }
function shortHash(s) { return sha256(s).slice(0, 12); }
// Redact a snippet: replace string literals that look like secrets / long tokens.
function redactSnippet(snippet) {
  if (typeof snippet !== 'string') return snippet;
  return snippet.replace(/(['"])([A-Za-z0-9_\-+/=]{20,})\1/g, (m, q) => `${q}<redacted:${shortHash(m)}>${q}`);
}
function isSecretLike(name, value) {
  if (SECRET_KEYS.test(String(name || ''))) return true;
  if (typeof value === 'string' && value.length >= 20 && /^[A-Za-z0-9_\-+/=]+$/.test(value)) return true;
  return false;
}
// Redact a URL for recording: keep the path + query parameter NAMES,
// replace every query value with <redacted>. Evidence (a `code` param was
// present) survives; the value never does. The FRAGMENT is redacted the
// same way: dirty dancing (Rosén 2022) delivers credentials in
// #code=…&id_token=… after a response_type switch, so a query-only
// redactor would leak them raw. A bare anchor fragment (#section, no '=')
// is not a credential and is kept.
function redactUrl(u) {
  try {
    const parsed = new URL(String(u));
    let changed = false;
    parsed.searchParams.forEach((v, k) => { parsed.searchParams.set(k, '<redacted>'); changed = true; });
    if (parsed.hash && parsed.hash.includes('=')) {
      const frag = new URLSearchParams(parsed.hash.slice(1));
      frag.forEach((v, k) => { frag.set(k, '<redacted>'); changed = true; });
      parsed.hash = frag.toString();
    }
    return changed ? parsed.toString() : String(u);
  } catch {
    let out = String(u).replace(/\?[^#]*/, '?<redacted>');
    const hashIdx = out.indexOf('#');
    if (hashIdx >= 0 && out.slice(hashIdx).includes('=')) out = `${out.slice(0, hashIdx)}#<redacted>`;
    return out;
  }
}
module.exports = { sha256, shortHash, redactSnippet, isSecretLike, redactUrl };
