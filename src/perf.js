'use strict';
// Phase 10 — performance measurement for incremental analysis.
// Measures, never asserts: per-fixture analyzeFile time (cold + warm), cache hit
// rate on a second pass, and total benchmark wall time (spawning the real
// `node src/index.js benchmark` command). Writes benchmark/perf.json.
// Usage: node src/perf.js [--root <project-root>] [--out <path>]
// Default root: one level up from this file (project root). Default out:
// <root>/benchmark/perf.json
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { analyzeFile, clearCache } = require('./analyze');

function listFixtureFiles(root) {
  const dir = path.join(root, 'fixtures');
  let names = [];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith('.js')).sort();
  } catch { return []; }
  // v12: generated fixtures live in fixtures/generated/ as individual
  // files — include them all so perf covers the full corpus.
  try {
    for (const n of fs.readdirSync(path.join(dir, 'generated'))) {
      if (n.endsWith('.js')) names.push(path.join('generated', n));
    }
  } catch { /* no generated dir yet */ }
  // Include fixture directories (e.g. 22-cross-module-helper) as their entry
  // file when one exists; otherwise they are skipped and noted.
  const skipped = [];
  try {
    for (const n of fs.readdirSync(dir)) {
      const full = path.join(dir, n);
      if (fs.statSync(full).isDirectory()) {
        const entry = path.join(full, 'index.js');
        if (fs.existsSync(entry)) names.push(path.join(n, 'index.js'));
        else skipped.push(n);
      }
    }
  } catch { /* ignore */ }
  return { names: names.sort(), skipped };
}

function ms(fn) {
  const t0 = process.hrtime.bigint();
  const result = fn();
  const t1 = process.hrtime.bigint();
  return { result, ms: Number(t1 - t0) / 1e6 };
}

function runPerf({ root, runBenchmark = true } = {}) {
  const projectRoot = root || path.resolve(__dirname, '..');
  const { names, skipped } = listFixtureFiles(projectRoot);

  // Cold pass: clear the in-memory cache first so every fixture is parsed.
  // v12: also disable the DISK cache for this run — otherwise the cold
  // pass would be disk hits (~0.2ms/file) and the "cold" number would
  // be a lie. The disk cache is re-enabled afterwards.
  const { setDiskCacheEnabled } = require('./analyze');
  setDiskCacheEnabled(false);
  clearCache();
  const perFixture = [];
  let coldTotal = 0;
  for (const name of names) {
    const full = path.join(projectRoot, 'fixtures', name);
    const { result, ms: elapsed } = ms(() => analyzeFile(full));
    coldTotal += elapsed;
    perFixture.push({
      file: name,
      coldMs: +elapsed.toFixed(3),
      warmMs: null,
      cacheHit: false,
      listeners: (result.listeners || []).length,
      senders: (result.senders || []).length,
      parseOk: result.parseOk,
    });
  }

  // Warm pass: same files, same process — the content-hash cache should hit.
  let warmTotal = 0;
  let hits = 0;
  for (const row of perFixture) {
    const full = path.join(projectRoot, 'fixtures', row.file);
    const { result, ms: elapsed } = ms(() => analyzeFile(full));
    warmTotal += elapsed;
    row.warmMs = +elapsed.toFixed(3);
    row.cacheHit = result.cacheHit === true;
    if (row.cacheHit) hits += 1;
  }

  // Total benchmark time: wall time of the real benchmark command.
  // Timed with hrtime around the spawn; skipped when runBenchmark is false
  // (e.g. in tests that only need per-fixture timings).
  let bench = { status: null, stdout: '', stderr: '' };
  let benchWallMs = null;
  if (runBenchmark) {
    const b0 = process.hrtime.bigint();
    bench = spawnSync(process.execPath, [path.join(projectRoot, 'src', 'index.js'), 'benchmark'], {
      cwd: projectRoot, encoding: 'utf8', timeout: 10 * 60 * 1000,
    });
    const b1 = process.hrtime.bigint();
    benchWallMs = +((Number(b1 - b0) / 1e6).toFixed(3));
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    analysisVersion: require('./analyze').ANALYSIS_VERSION,
    fixtures: perFixture.length,
    skippedFixtureDirs: skipped,
    cold: {
      totalMs: +coldTotal.toFixed(3),
      meanMs: perFixture.length ? +(coldTotal / perFixture.length).toFixed(3) : 0,
      maxMs: perFixture.length ? +Math.max(...perFixture.map((r) => r.coldMs)).toFixed(3) : 0,
      slowest: perFixture.length
        ? perFixture.slice().sort((a, b) => b.coldMs - a.coldMs)[0].file : null,
    },
    warm: {
      totalMs: +warmTotal.toFixed(3),
      meanMs: perFixture.length ? +(warmTotal / perFixture.length).toFixed(3) : 0,
      cacheHits: hits,
      cacheHitRate: perFixture.length ? +(hits / perFixture.length).toFixed(3) : 0,
    },
    benchmark: {
      exitCode: bench.status,
      stdoutTail: (bench.stdout || '').trim().split('\n').slice(-4).join('\n'),
      stderr: (bench.stderr || '').trim().slice(0, 500),
      wallMs: benchWallMs,
    },
    perFixture,
  };
  // v12: restore the disk cache for whatever runs next in this process.
  setDiskCacheEnabled(true);
  return summary;
}

// Wrapper that times the whole perf run and writes benchmark/perf.json.
function runPerfTimed({ root, outPath } = {}) {
  const projectRoot = root || path.resolve(__dirname, '..');
  const t0 = process.hrtime.bigint();
  const summary = runPerf({ root: projectRoot });
  const t1 = process.hrtime.bigint();
  summary.perfRunWallMs = +((Number(t1 - t0) / 1e6).toFixed(3));
  const out = outPath || path.join(projectRoot, 'benchmark', 'perf.json');
  fs.writeFileSync(out, JSON.stringify(summary, null, 2), 'utf8');
  return { out, summary };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const rootIdx = args.indexOf('--root');
  const outIdx = args.indexOf('--out');
  const { out, summary } = runPerfTimed({
    root: rootIdx >= 0 ? args[rootIdx + 1] : undefined,
    outPath: outIdx >= 0 ? args[outIdx + 1] : undefined,
  });
  console.log(`Perf written to ${out}`);
  console.log(`Fixtures: ${summary.fixtures}  cold total=${summary.cold.totalMs}ms mean=${summary.cold.meanMs}ms max=${summary.cold.maxMs}ms (${summary.cold.slowest})`);
  console.log(`Warm total=${summary.warm.totalMs}ms  cache hits=${summary.warm.cacheHits}/${summary.fixtures} rate=${summary.warm.cacheHitRate}`);
  console.log(`Benchmark wall=${summary.benchmark.wallMs}ms exit=${summary.benchmark.exitCode}`);
}

module.exports = { runPerf, runPerfTimed, listFixtureFiles };
