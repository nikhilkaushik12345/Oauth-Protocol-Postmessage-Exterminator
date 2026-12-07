'use strict';
// Stable identity: hash of (script content hash + kind + canonical name + structural path)
// NOT line number alone. Line/col are recorded as location, not identity.
// Limitation (v1, documented): if code above an entity changes, its start offset
// changes and the structural path may change; the script content-hash in the ID
// forces invalidation of derived results on any file change, which is the safe
// direction (stale results are never silently reused).
const { sha256 } = require('./redact');
function scriptHash(content) { return sha256(content); }
function stableId({ scriptHash: h, kind, name, structuralPath }) {
  const base = [kind, name || '', structuralPath || ''].join('|');
  return `${kind}:${h.slice(0, 12)}:${sha256(base).slice(0, 12)}`;
}
function slug(s) {
  return String(s || '').replace(/[^A-Za-z0-9_.$-]/g, '_').slice(0, 80) || 'anon';
}
module.exports = { scriptHash, stableId, slug };
