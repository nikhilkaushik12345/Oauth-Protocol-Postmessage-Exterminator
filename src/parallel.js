'use strict';
// v12 — parallel analysis across files (worker_threads).
//
// analyseFilesParallel(jobs, { workers }) runs the deterministic
// analyser over many files in parallel and returns results in INPUT
// order, so parallel output is byte-identical to serial output
// (same findings, same order after deterministic sorting — proven by
// the v12 identity test on the whole fixture corpus).
//
//   jobs: [{ absPath, filePath }] — filePath is the display path in
//     the result; moduleContext (optional) is shared by all jobs and
//     cloned once per worker.
//   workers: 1 means serial (no worker spawned — same code path as
//     the main thread, used by the identity test as the reference).
//
// Determinism notes: workers are pure analysers — no shared mutable
// state, no wall-clock in results, no output ordering dependence.
// The disk cache is shared across workers; writes are atomic
// (temp + rename, see src/cache.js), so races are benign.
const path = require('path');
const fs = require('fs');
const { Worker } = require('worker_threads');
const { analyzeSource } = require('./analyze');
const { isDiskCacheEnabled } = require('./cache');

// The module context's `helpers` values carry the helper's AST node
// (fnNode) — the analyser only ever reads .kind/.file from them
// (origin.js), and an AST is expensive to structured-clone per
// worker. Strip the heavy fields before sending a context to a
// worker; the cache key uses helper NAMES only, so the sanitized
// context keys identically to the full one.
function sanitizeModuleContext(moduleContext) {
  if (!moduleContext) return null;
  const out = { ...moduleContext };
  if (moduleContext.helpers instanceof Map) {
    out.helpers = new Map([...moduleContext.helpers.entries()].map(([k, v]) => [
      k, { kind: v.kind, file: v.file, importedFrom: v.importedFrom || null },
    ]));
  }
  return out;
}

function runSerial(jobs, moduleContext) {
  return jobs.map((job) => {
    try {
      const content = fs.readFileSync(job.absPath, 'utf8');
      return { index: job.index, result: analyzeSource({ content, filePath: job.filePath, moduleContext }) };
    } catch (e) {
      return { index: job.index, error: e.message };
    }
  });
}

function runWorker(jobs, moduleContext) {
  return new Promise((resolve, reject) => {
    // v14: worker_threads load their own module instances, so a
    // setDiskCacheEnabled(false) in the caller does NOT reach them —
    // workers would read the shared disk cache while the serial path
    // analyses fresh. That made the v12 serial-vs-parallel identity
    // test fail whenever another test file had first cached an
    // identical-content file under a different path (the cache key is
    // the content hash, so nested filePaths come from whichever file
    // populated the entry). Propagate the caller's setting explicitly.
    const worker = new Worker(path.join(__dirname, 'parallel-worker.js'), {
      workerData: { jobs, moduleContext: sanitizeModuleContext(moduleContext), disableDiskCache: !isDiskCacheEnabled() },
    });
    worker.once('message', (out) => { resolve(out); worker.terminate(); });
    worker.once('error', reject);
    worker.once('exit', (code) => {
      if (code !== 0) reject(new Error(`analysis worker exited with code ${code}`));
    });
  });
}

async function analyzeFilesParallel(jobs, { workers = 4, moduleContext = null } = {}) {
  const indexed = jobs.map((j, i) => ({ ...j, index: i }));
  if (!workers || workers <= 1 || indexed.length === 0) {
    return runSerial(indexed, moduleContext);
  }
  const n = Math.min(workers, indexed.length);
  const chunks = Array.from({ length: n }, () => []);
  indexed.forEach((job, i) => chunks[i % n].push(job));
  const parts = await Promise.all(chunks.map((c) => runWorker(c, moduleContext)));
  const merged = parts.flat();
  merged.sort((a, b) => a.index - b.index);
  return merged;
}

// Convenience: analyse plain file paths, returning [{ path, result }]
// (or { path, error }) in input order.
async function analyzePathsParallel(paths, opts = {}) {
  const jobs = paths.map((p) => ({ absPath: p, filePath: path.basename(p) }));
  const out = await analyzeFilesParallel(jobs, opts);
  return out.map((o) => ({ path: paths[o.index], result: o.result, error: o.error }));
}

module.exports = { analyzeFilesParallel, analyzePathsParallel };
