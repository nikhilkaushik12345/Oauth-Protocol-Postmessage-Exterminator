'use strict';
// v12 — worker_threads entry point for parallel analysis (see
// src/parallel.js). Each worker analyses its assigned jobs with the
// same deterministic analyser as the main thread and posts the
// results back; the main thread re-assembles them in input order, so
// parallel results are identical to serial ones (proven by test).
//
// Jobs arrive in workerData (cloned once per worker): { index,
// absPath, filePath } + a shared moduleContext (Maps of plain data —
// structured-cloneable). Results are JSON-serializable by
// construction (verified over the whole corpus in v12), so the
// structured-clone round-trip is lossless.
const { parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const { analyzeSource } = require('./analyze');
const { setDiskCacheEnabled } = require('./cache');

// v14: the caller may have disabled the disk cache (see src/parallel.js
// — worker_threads do not inherit the caller's module-level setting).
// Honour the propagated flag before analysing anything.
if (workerData.disableDiskCache) setDiskCacheEnabled(false);

const jobs = workerData.jobs || [];
const moduleContext = workerData.moduleContext || null;
const out = [];
for (const job of jobs) {
  try {
    const content = fs.readFileSync(job.absPath, 'utf8');
    const result = analyzeSource({ content, filePath: job.filePath, moduleContext });
    out.push({ index: job.index, result });
  } catch (e) {
    out.push({ index: job.index, error: e.message });
  }
}
parentPort.postMessage(out);
