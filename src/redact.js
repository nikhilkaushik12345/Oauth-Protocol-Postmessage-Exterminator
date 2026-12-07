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
module.exports = { sha256, shortHash, redactSnippet, isSecretLike };
