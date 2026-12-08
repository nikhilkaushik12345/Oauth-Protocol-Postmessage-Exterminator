'use strict';
// v12 — cross-run disk cache for analyse results.
//
// The in-memory cache in src/analyze.js dies with the process; a second
// run over unchanged files re-parsed everything. The disk cache stores
// the (JSON-serializable) analysis result under a content-hash key, so
// a repeat run over an unchanged tree is a cache hit.
//
// Invalidation (no stale verdicts):
//   * key = content hash + ANALYSIS_VERSION + module-context key +
//     referrer policy (same key as the in-memory cache);
//   * every entry also records the ANALYSER FINGERPRINT — a hash of
//     every .js file under src/ at the time the entry was written.
//     Any edit to analyser code changes the fingerprint, so a cached
//     result can never outlive the code that produced it. (This is
//     what makes the cache safe even though ANALYSIS_VERSION only
//     bumps on deliberate releases.)
//   * entries are written atomically (temp file + rename) so parallel
//     workers racing on the same key cannot tear a file.
//
// The cache never changes a verdict: a hit returns the stored result
// relabelled under the requested filePath (v15 relabelResult — the
// stored result's nested paths name the file it was first analysed
// under, and two byte-identical files share one entry; before v15 only
// the top-level filePath was rewritten). v16: the stored entry itself
// is now PATH-NEUTRAL — diskPut / the memory cache store the result
// with every stored-path reference replaced by CACHE_PATH_SENTINEL,
// and the sentinel is relabelled to the requested path on read. The
// defect v15 papered over at read time (a stored entry naming file A
// served for file B) cannot recur: no real path is ever written into
// a cache entry. The sentinel starts with NUL, which POSIX forbids in
// a real path, so it can never collide with one; it survives JSON
// (encoded as \u0000). Entries written before v16 (real paths stored)
// still read back correctly — relabelCachedResult relabels from
// whatever the entry stores — and the analyser fingerprint
// invalidates them on the first v16 run anyway. Disable with
// OAUTH_DISABLE_DISK_CACHE=1 (used by perf.js so cold timings stay
// cold) or OAUTH_DISK_CACHE_DIR=<dir> to point it elsewhere (used by
// tests).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_ENTRIES = 2000;
const PRUNE_TO = 1500;

// v16 — path-neutral cache storage. The placeholder written into a
// cached result in place of the analysed file's path. NUL-prefixed:
// it can never be a real filesystem path (POSIX forbids NUL in paths)
// and it round-trips through JSON as \u0000.
const CACHE_PATH_SENTINEL = '\u0000oauth-cache-file';

// v16 — neutralise a result for storage: every stored-path reference
// becomes the sentinel, via the same shape-aware relabel v15 added
// for reads (never a generic deep walk — taint hops carry live AST
// refs). Results without a string filePath (e.g. the v12 marker
// round-trip test) pass through untouched. Idempotent: neutralising
// an already-neutral result returns it untouched (from === to).
function neutralizeForCache(result) {
  if (!result || typeof result !== 'object' || typeof result.filePath !== 'string') return result;
  return relabelResult(result, result.filePath, CACHE_PATH_SENTINEL);
}

// v16 — relabel a stored (path-neutral, or legacy real-path) entry
// under the requested filePath. The stored filePath is the from-side:
// the sentinel for v16 entries, the first-analysed file's real path
// for pre-v16 entries.
function relabelCachedResult(stored, requestedPath) {
  if (!stored || typeof stored !== 'object' || typeof stored.filePath !== 'string') return stored;
  return relabelResult(stored, stored.filePath, requestedPath);
}

let diskEnabled = process.env.OAUTH_DISABLE_DISK_CACHE !== '1';
let fingerprintCache = null;

function setDiskCacheEnabled(enabled) { diskEnabled = Boolean(enabled); }
function isDiskCacheEnabled() { return diskEnabled; }

function cacheDir() {
  if (process.env.OAUTH_DISK_CACHE_DIR) return path.resolve(process.env.OAUTH_DISK_CACHE_DIR);
  return path.resolve(__dirname, '..', '.cache', 'analyze');
}

// Hash of every .js file under src/ — the analyser fingerprint.
// Computed once per process; a stale fingerprint would be worse than
// no cache at all, so this reads file CONTENT, not mtimes.
function analyzerFingerprint() {
  if (fingerprintCache) return fingerprintCache;
  const root = path.resolve(__dirname);
  const files = [];
  const walk = (d) => {
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && e.name.endsWith('.js')) files.push(p);
    }
  };
  walk(root);
  files.sort();
  const h = crypto.createHash('sha256');
  for (const f of files) {
    try { h.update(path.relative(root, f)); h.update(fs.readFileSync(f)); } catch { /* unreadable file: skip it */ }
  }
  fingerprintCache = h.digest('hex');
  return fingerprintCache;
}

function entryPath(key) {
  const name = crypto.createHash('sha256').update(String(key)).digest('hex');
  return path.join(cacheDir(), `${name}.json`);
}

function diskGet(key) {
  if (!diskEnabled) return null;
  let raw;
  try { raw = fs.readFileSync(entryPath(key), 'utf8'); } catch { return null; }
  let entry;
  try { entry = JSON.parse(raw); } catch { return null; }
  if (!entry || entry.fingerprint !== analyzerFingerprint()) return null;
  if (entry.key !== String(key)) return null;
  return entry.result || null;
}

function pruneIfNeeded(dir) {
  let names;
  try { names = fs.readdirSync(dir); } catch { return; }
  if (names.length <= MAX_ENTRIES) return;
  const withMtime = names
    .map((n) => { try { return { n, m: fs.statSync(path.join(dir, n)).mtimeMs }; } catch { return null; } })
    .filter(Boolean)
    .sort((a, b) => a.m - b.m);
  for (const { n } of withMtime.slice(0, names.length - PRUNE_TO)) {
    try { fs.unlinkSync(path.join(dir, n)); } catch { /* already gone */ }
  }
}

function diskPut(key, result) {
  if (!diskEnabled) return false;
  const dir = cacheDir();
  try { fs.mkdirSync(dir, { recursive: true }); } catch { return false; }
  // v16: the entry is stored path-neutral (see neutralizeForCache) —
  // no real file path is ever written into the cache.
  const entry = { key: String(key), fingerprint: analyzerFingerprint(), result: neutralizeForCache(result) };
  const finalPath = entryPath(key);
  const tmpPath = `${finalPath}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(entry));
    fs.renameSync(tmpPath, finalPath);
  } catch { try { fs.unlinkSync(tmpPath); } catch { /* ignore */ } return false; }
  pruneIfNeeded(dir);
  return true;
}

function clearDiskCache(dir) {
  const d = dir || cacheDir();
  try { for (const n of fs.readdirSync(d)) fs.unlinkSync(path.join(d, n)); } catch { /* no cache yet */ }
}

// v15 — relabel a cached analysis result under the requested filePath.
//
// The cache is keyed by content hash, so two byte-identical files share
// one stored result whose nested paths name the file that was analysed
// FIRST. The v12 claim in src/cache.js ("a hit returns byte-identical
// results to a fresh analysis") is false for that case: a hit used to
// return only the top-level filePath rewritten, while 21 nested
// references (taint.leaks[].file, lifecycle node ids like
// `page:<file>:window:opener`, entities[].filePath, ...) still named
// the first file (measured 2026-12-08 on a two-file probe — see
// tests/v15.test.js). relabelResult rewrites every nested reference
// to the requested path before the hit is returned.
//
// Shape-aware, deliberately: it rewrites ONLY the known
// path-carrying fields listed below, and never walks an unknown
// subtree. That matters because taint sources/hops carry live AST
// refs (scopeNode) — a generic deep walk recurses into the whole
// program AST and hangs on a minified bundle (found the hard way:
// scanDirectory on the 337 bundle went from 10.5 s to >4 min with a
// generic walk; shape-aware it is back to ~10 s). Only string values
// that EQUAL the stored path are rewritten (or, for lifecycle node
// ids, start with `page:<stored>` followed by end-of-string or ':');
// snippets, specifiers and ids that merely contain the name are left
// alone. When stored === requested the result is returned untouched
// (the hot path — no clone, no walk), so warm-cache timings are
// unchanged.
function relabelPageId(value, from, to) {
  if (value === from) return to;
  if (typeof value === 'string' && value.startsWith(`page:${from}`)) {
    const rest = value.slice(`page:${from}`.length);
    if (rest === '' || rest.startsWith(':')) return `page:${to}${rest}`;
  }
  return value;
}

function relabelFileField(obj, from, to) {
  if (!obj || typeof obj !== 'object' || obj.file !== from) return obj;
  return { ...obj, file: to };
}

function relabelFilePathField(obj, from, to) {
  if (!obj || typeof obj !== 'object' || obj.filePath !== from) return obj;
  return { ...obj, filePath: to };
}

function relabelResult(result, fromPath, toPath) {
  if (!result || typeof result !== 'object' || fromPath === toPath) return result;
  const out = { ...result };
  if (out.filePath === fromPath) out.filePath = toPath;
  if (Array.isArray(out.entities)) out.entities = out.entities.map((e) => relabelFilePathField(e, fromPath, toPath));
  // Listeners: busHop.outerFile names the file the outer (emitter)
  // listener lives in — when it is this file, it is this file under
  // its new name. busHop is serializable (no AST refs).
  if (Array.isArray(out.listeners)) {
    out.listeners = out.listeners.map((l) => {
      if (!l || typeof l !== 'object' || !l.busHop || l.busHop.outerFile !== fromPath) return l;
      return { ...l, busHop: { ...l.busHop, outerFile: toPath } };
    });
  }
  if (out.taint && typeof out.taint === 'object') {
    const t = { ...out.taint };
    if (t.filePath === fromPath) t.filePath = toPath;
    if (Array.isArray(t.leaks)) t.leaks = t.leaks.map((l) => relabelFileField(l, fromPath, toPath));
    if (Array.isArray(t.nonLeaks)) t.nonLeaks = t.nonLeaks.map((l) => relabelFileField(l, fromPath, toPath));
    // sources/sinks/hops carry no `file` field (locations only) and
    // carry live AST refs (scopeNode) — left untouched, never walked.
    out.taint = t;
  }
  if (out.exchange && typeof out.exchange === 'object') {
    const x = { ...out.exchange };
    if (x.filePath === fromPath) x.filePath = toPath;
    if (Array.isArray(x.exchanges)) x.exchanges = x.exchanges.map((e) => relabelFileField(e, fromPath, toPath));
    out.exchange = x;
  }
  if (out.sessionCookies && typeof out.sessionCookies === 'object') {
    const s = { ...out.sessionCookies };
    if (s.filePath === fromPath) s.filePath = toPath;
    out.sessionCookies = s;
  }
  if (out.lifecycle && typeof out.lifecycle === 'object') {
    const lc = { ...out.lifecycle };
    if (lc.page === fromPath) lc.page = toPath;
    if (Array.isArray(lc.nodes)) {
      lc.nodes = lc.nodes.map((n) => {
        if (!n || typeof n !== 'object') return n;
        const nn = { ...n };
        if (nn.filePath === fromPath) nn.filePath = toPath;
        if (typeof nn.id === 'string') nn.id = relabelPageId(nn.id, fromPath, toPath);
        if (nn.label === fromPath) nn.label = toPath;
        return nn;
      });
    }
    if (Array.isArray(lc.edges)) {
      lc.edges = lc.edges.map((e) => {
        if (!e || typeof e !== 'object') return e;
        return { ...e, from: relabelPageId(e.from, fromPath, toPath), to: relabelPageId(e.to, fromPath, toPath) };
      });
    }
    out.lifecycle = lc;
  }
  if (out.exchangeCorrelation && typeof out.exchangeCorrelation === 'object') {
    const ec = { ...out.exchangeCorrelation };
    if (Array.isArray(ec.exchanges)) ec.exchanges = ec.exchanges.map((e) => relabelFileField(e, fromPath, toPath));
    if (Array.isArray(ec.findings)) {
      ec.findings = ec.findings.map((f) => {
        if (!f || typeof f !== 'object') return f;
        const ff = { ...f };
        if (ff.exchange) ff.exchange = relabelFileField(ff.exchange, fromPath, toPath);
        if (Array.isArray(ff.leaksBefore)) ff.leaksBefore = ff.leaksBefore.map((l) => relabelFileField(l, fromPath, toPath));
        return ff;
      });
    }
    out.exchangeCorrelation = ec;
  }
  return out;
}

module.exports = {
  cacheDir, analyzerFingerprint, diskGet, diskPut, clearDiskCache,
  setDiskCacheEnabled, isDiskCacheEnabled, entryPath, MAX_ENTRIES, PRUNE_TO,
  relabelResult, CACHE_PATH_SENTINEL, neutralizeForCache, relabelCachedResult,
};
