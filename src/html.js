'use strict';
// v6 — HTML script extraction for the universal scanner.
// Pulls inline <script> blocks and external <script src> references out
// of an HTML document so the JS analyser can run on them. Regex-based
// (good enough for synthetic / demo apps; a <script> close tag inside a
// JS string literal would end a block early — recorded as a limitation,
// never silently repaired).
const SCRIPT_RE = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
const SRC_RE = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const TYPE_RE = /\btype\s*=\s*(?:"([^"]*)"|'([^']*)')/i;
const JS_TYPES = new Set(['', 'module', 'text/javascript', 'application/javascript', 'text/ecmascript', 'application/ecmascript']);

function extractScripts(html, filePath = '<inline>') {
  const scripts = [];
  let m;
  let index = 0;
  SCRIPT_RE.lastIndex = 0;
  while ((m = SCRIPT_RE.exec(String(html || ''))) !== null) {
    const attrs = m[1] || '';
    const body = m[2] || '';
    const typeMatch = TYPE_RE.exec(attrs);
    const type = (typeMatch && (typeMatch[1] || typeMatch[2] || '')) || '';
    if (!JS_TYPES.has(type.trim().toLowerCase())) continue; // e.g. application/json — not JS
    const srcMatch = SRC_RE.exec(attrs);
    const src = srcMatch && (srcMatch[1] || srcMatch[2] || srcMatch[3] || '');
    const idx = index++;
    if (src) {
      scripts.push({ kind: 'external', src, index: idx, filePath, type: type || 'text/javascript' });
    } else if (body.trim()) {
      scripts.push({ kind: 'inline', content: body, index: idx, filePath, virtualFile: `${filePath}#script${idx}`, type: type || 'text/javascript' });
    }
  }
  return scripts;
}

// v10: the page-level Referrer-Policy from a <meta name="referrer">
// tag, e.g. <meta name="referrer" content="no-referrer">. Returns the
// policy string (lower-cased) or null when the page sets none.
function extractReferrerPolicy(html) {
  if (!html) return null;
  const m = String(html).match(/<meta\b[^>]*\bname\s*=\s*["']?referrer["']?[^>]*>/i);
  if (!m) return null;
  const c = m[0].match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  const value = c && (c[1] || c[2] || c[3] || '');
  return value ? value.trim().toLowerCase() : null;
}

module.exports = { extractScripts, extractReferrerPolicy };
