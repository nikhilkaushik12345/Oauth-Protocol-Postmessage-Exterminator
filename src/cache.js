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
// The cache never changes a verdict: a hit returns byte-identical
// results to a fresh analysis (proven by the parallel/cached benchmark
// identity test). Disable with OAUTH_DISABLE_DISK_CACHE=1 (used by
// perf.js so cold timings stay cold) or OAUTH_DISK_CACHE_DIR=<dir>
// to point it elsewhere (used by tests).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MAX_ENTRIES = 2000;
const PRUNE_TO = 1500;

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
  const entry = { key: String(key), fingerprint: analyzerFingerprint(), result };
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

module.exports = {
  cacheDir, analyzerFingerprint, diskGet, diskPut, clearDiskCache,
  setDiskCacheEnabled, isDiskCacheEnabled, entryPath, MAX_ENTRIES, PRUNE_TO,
};
