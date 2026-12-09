'use strict';
// v6 — universal static entry point: `scan <dir-or-url>`.
//
// Takes a DIRECTORY of JS/HTML (any app structure) or a localhost URL,
// crawls all JS (bundled/minified, inline scripts, dynamic import()
// graph), runs the existing deterministic AST analyser on every file,
// and aggregates: total listeners/senders, origin-state distribution,
// per-file findings, cross-file sender→listener correlations with
// evidence, and the import graph.
//
// Scope gate (src/allowlist.js): localhost targets are always allowed;
// any other host is REFUSED unless explicitly allowlisted. No live-site
// testing without an explicit user allowlist entry. Deterministic AST is
// the authority; the neural ranker never decides anything here.
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { parseSource } = require('./parser');
const { analyzeSource, ANALYSIS_VERSION } = require('./analyze');
const { buildModuleGraph } = require('./modules');
const { analyseDynamicImports } = require('./dynamicImport');
const { analyseCallbackPage } = require('./callback');
const { correlateProject, buildDataHelpers } = require('./project');
const { extractScripts, extractReferrerPolicy } = require('./html');
const { checkTargetAllowed, ScanRefusedError } = require('./allowlist');
const { attributeLeaks } = require('./attribution');

const SCANNER_VERSION = '6.0.0';
// v14: .jsx/.tsx/.ts added — the proof run (docs/proof-run-v14.md)
// showed scanDirectory saw 0 files in the React .jsx sources, so the
// platform missed every listener/sender there while Semgrep found the
// wildcard sends. The Babel parser already enables the jsx + typescript
// plugins (src/parser.js); only file collection excluded the extensions.
const JS_EXTS = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx']);
const HTML_EXTS = new Set(['.html', '.htm']);
const SKIP_DIRS = new Set(['node_modules', '.git']);

function isSkippedDir(name) {
  return SKIP_DIRS.has(name) || name.startsWith('.');
}

// Recursively collect JS + HTML files under a directory.
function collectSources(dir) {
  const jsFiles = [];
  const htmlFiles = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) {
        if (!isSkippedDir(e.name)) walk(p);
      } else if (e.isFile()) {
        const ext = path.extname(e.name).toLowerCase();
        if (JS_EXTS.has(ext)) jsFiles.push(p);
        else if (HTML_EXTS.has(ext)) htmlFiles.push(p);
      }
    }
  };
  walk(dir);
  return { jsFiles: jsFiles.sort(), htmlFiles: htmlFiles.sort() };
}

// Resolve an import specifier to a collected file (relative path) or null.
function resolveSpecifier(fromFile, specifier, byPath) {
  if (!specifier || !specifier.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), specifier);
  for (const cand of [base, `${base}.js`, `${base}.mjs`, `${base}.cjs`, `${base}.jsx`, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.js'), path.join(base, 'index.jsx'), path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
    if (byPath.has(cand)) return byPath.get(cand);
  }
  return null;
}

// Aggregate per-source analysis results into the scan report shape.
function aggregate({ target, analyses, importGraph, externalScripts, gate, configValues = new Map() }) {
  const listeners = [];
  const senders = [];
  const originAnalyses = [];
  const dataflows = [];
  const callbackPages = [];
  const perFile = [];
  const parseFailures = [];
  const originStateDistribution = {};
  const taintLeaks = [];
  const taintSources = [];
  // v18: the scan-level summary aggregated taintLeaks but not
  // taint.nonLeaks, so a guarded sink was visible in per-file output
  // but not in the scan totals. Non-leaks are aggregated here exactly
  // like leaks (per-file count + scan-level list + totals).
  const taintNonLeaks = [];
  const exchanges = [];
  const sessionCookies = [];
  const taintTotals = { sources: 0, hops: 0, sinks: 0, leaks: 0, nonLeaks: 0, sanitisers: 0 };
  for (const a of analyses) {
    const r = a.result;
    perFile.push({
      file: a.file, kind: a.kind, listeners: r.listeners.length, senders: r.senders.length,
      parseOk: r.parseOk, isMinified: r.isMinified,
      // v16: true when this file's content was deobfuscated before analysis.
      deobfuscated: Boolean(a.deobfuscated),
      taintSources: (r.taint && r.taint.summary.sources) || 0,
      taintLeaks: (r.taint && r.taint.summary.leaks) || 0,
      taintNonLeaks: (r.taint && (r.taint.nonLeaks || []).length) || 0,
      taintSanitisers: (r.taint && r.taint.summary.sanitisers) || 0,
    });
    if (r.taint) {
      taintTotals.sources += r.taint.summary.sources || 0;
      taintTotals.hops += r.taint.summary.hops || 0;
      taintTotals.sinks += r.taint.summary.sinks || 0;
      taintTotals.leaks += r.taint.summary.leaks || 0;
      taintTotals.nonLeaks += (r.taint.nonLeaks || []).length;
      taintTotals.sanitisers += r.taint.summary.sanitisers || 0;
      for (const l of r.taint.leaks || []) taintLeaks.push({ ...l, file: a.file });
      for (const nl of r.taint.nonLeaks || []) taintNonLeaks.push({ ...nl, file: a.file });
      for (const s of r.taint.sources || []) taintSources.push({ ...s, file: a.file });
    }
    // v10: token exchanges + session-cookie flags per file (additive).
    if (r.exchange) {
      for (const ex of r.exchange.exchanges || []) exchanges.push({ ...ex, file: a.file });
    }
    if (r.sessionCookies) {
      for (const c of r.sessionCookies.cookies || []) sessionCookies.push({ ...c, file: a.file });
    }
    if (!r.parseOk) parseFailures.push({ file: a.file, errors: (r.parseErrors || []).map((e) => e.message) });
    for (const l of r.listeners) listeners.push({ ...l, file: a.file });
    for (const s of r.senders) senders.push({ ...s, file: a.file });
    for (const o of r.originAnalyses) {
      originAnalyses.push({ ...o, file: a.file });
      originStateDistribution[o.state] = (originStateDistribution[o.state] || 0) + 1;
    }
    for (const d of r.dataflows) dataflows.push({ ...d, file: a.file });
    if (a.ast) {
      const cb = analyseCallbackPage({ ast: a.ast, content: a.content });
      if (cb.isCallbackPage) callbackPages.push({ file: a.file, ...cb });
    }
  }
  const { correlations, unresolvedCorrelations } = correlateProject({
    senders, listeners, originAnalyses,
    configValues,
    store: null,
  });
  // Review queue (HYPOTHESIS_ONLY): ambiguous taint leaks — deterministic
  // resolution PARTIALLY_RESOLVED — ranked by the taint ranker's predicted
  // leak probability for human review. The queue is a reading order, not
  // a verdict; the deterministic analyser decides every leak. If the
  // ranker fails, the scan still succeeds with an empty queue.
  let taintReviewQueue = [];
  try {
    const { featuresForTaint } = require('./rank/taint-features');
    const { rankReviewQueue } = require('./rank/taint-review');
    const items = [];
    for (const a of analyses) {
      const r = a.result;
      if (!r.taint) continue;
      const ambiguous = (r.taint.leaks || []).filter((l) => l.resolution === 'PARTIALLY_RESOLVED');
      for (const l of ambiguous) {
        items.push({
          id: `${a.file}:${l.kind}`,
          file: a.file, kind: l.kind, labels: l.labels || [], resolution: l.resolution,
          reason: l.reason,
          features: featuresForTaint({ taint: r.taint, originAnalyses: r.originAnalyses, minified: r.isMinified }),
        });
      }
    }
    taintReviewQueue = rankReviewQueue(items);
  } catch (_) { taintReviewQueue = []; }
  return {
    scannerVersion: SCANNER_VERSION,
    analysisVersion: ANALYSIS_VERSION,
    target,
    gate,
    files: analyses.map((a) => a.file),
    perFile,
    totals: {
      files: analyses.length,
      jsFiles: analyses.filter((a) => a.kind === 'js').length,
      htmlFiles: new Set(analyses.filter((a) => a.kind === 'inline').map((a) => a.file.split('#')[0])) .size,
      inlineScripts: analyses.filter((a) => a.kind === 'inline').length,
      listeners: listeners.length,
      senders: senders.length,
      callbackPages: callbackPages.length,
      importEdges: importGraph.length,
      correlations: correlations.length,
      unresolvedSenders: unresolvedCorrelations.length,
      parseFailures: parseFailures.length,
      taintSources: taintTotals.sources,
      taintSinks: taintTotals.sinks,
      taintLeaks: taintTotals.leaks,
      taintNonLeaks: taintTotals.nonLeaks,
      taintSanitisers: taintTotals.sanitisers,
      exchanges: exchanges.length,
      sessionCookies: sessionCookies.length,
    },
    originStateDistribution,
    listeners, senders, originAnalyses, dataflows, callbackPages,
    taint: taintTotals, taintLeaks, taintSources, taintNonLeaks, taintReviewQueue,
    exchanges, sessionCookies,
    configValues: [...configValues.entries()].map(([name, v]) => ({ name, value: v.value, file: v.file, kind: v.kind })),
    importGraph, externalScripts, parseFailures,
    correlations, unresolvedCorrelations,
  };
}

// Build the static + dynamic import graph for a set of analysed sources.
function buildImportGraph(analyses, byPath) {
  const edges = [];
  const traverse = require('@babel/traverse').default;
  for (const a of analyses) {
    if (a.kind !== 'js' || !a.ast) continue;
    const seen = new Set();
    traverse(a.ast, {
      ImportDeclaration(p) {
        const spec = p.node.source && p.node.source.value;
        if (!spec || seen.has(`static:${spec}`)) return;
        seen.add(`static:${spec}`);
        const resolved = resolveSpecifier(a.absPath, spec, byPath);
        edges.push({ from: a.file, specifier: spec, kind: 'static-import', resolved, resolution: resolved ? 'STATIC_RESOLVED' : (spec.startsWith('.') ? 'UNRESOLVED' : 'EXTERNAL') });
      },
    });
    const dyn = analyseDynamicImports({ ast: a.ast, content: a.content });
    for (const imp of dyn.imports) {
      const resolved = imp.specifier ? resolveSpecifier(a.absPath, imp.specifier, byPath) : null;
      edges.push({
        from: a.file, specifier: imp.specifier, kind: 'dynamic-import',
        resolved: resolved || null,
        resolution: resolved ? 'STATIC_RESOLVED' : imp.resolution,
      });
    }
  }
  return edges;
}

function scanDirectory(dir, opts = {}) {
  const absDir = path.resolve(dir);
  if (!fs.existsSync(absDir) || !fs.statSync(absDir).isDirectory()) {
    throw new Error(`scan: not a directory: ${dir}`);
  }
  const gate = { allowed: true, reason: 'local directory scan — no network target' };
  const { jsFiles, htmlFiles } = collectSources(absDir);
  const graph = buildModuleGraph(absDir);
  const moduleContext = {
    helpers: graph.helpers,
    configValues: graph.configValues,
    registrationWrappers: graph.registrationWrappers,
    dataHelpers: buildDataHelpers(graph),
  };
  const analyses = [];
  const byPath = new Map();
  for (const fp of jsFiles) byPath.set(fp, path.relative(absDir, fp));
  for (const fp of htmlFiles) byPath.set(fp, path.relative(absDir, fp));
  // v16: opt-in webcrack pre-stage ({ deobfuscate: true }). A file
  // whose content looks obfuscated is deobfuscated first and analysed
  // from the deobfuscated content, under its ORIGINAL path; the
  // deobfuscation is recorded on the report (deobfuscations /
  // deobfuscatedFiles) so attribution can mark those leaks 'unknown'
  // instead of resolving them through the original bundle's map.
  // A file that does not look obfuscated, or a run where webcrack is
  // unavailable, is analysed as-is — the pre-stage never blocks a scan.
  const deobfuscations = [];
  const deobfuscatedFiles = [];
  for (const fp of jsFiles) {
    const rel = path.relative(absDir, fp);
    let content = fs.readFileSync(fp, 'utf8');
    let parsed = graph.parsed.get(fp);
    let deob = null;
    if (opts.deobfuscate) {
      const { deobfuscateContent } = require('./deobfuscate');
      deob = deobfuscateContent({ content, fileName: path.basename(fp) });
      if (deob.deobfuscated) {
        content = deob.content;
        parsed = parseSource({ content, filePath: rel });
        deobfuscations.push({ file: rel, via: deob.via, version: deob.version, signals: deob.signals, note: deob.note || null });
        deobfuscatedFiles.push(rel);
      }
    }
    const result = analyzeSource({ content, filePath: rel, moduleContext });
    analyses.push({ file: rel, absPath: fp, kind: 'js', content, result, ast: parsed ? parsed.ast : null, deobfuscated: deob && deob.deobfuscated ? { via: deob.via, signals: deob.signals } : null });
  }
  const externalScripts = [];
  for (const fp of htmlFiles) {
    const rel = path.relative(absDir, fp);
    const html = fs.readFileSync(fp, 'utf8');
    // v10: the page's own Referrer-Policy (meta tag) applies to its
    // inline scripts' Referer-header findings.
    const pageReferrerPolicy = extractReferrerPolicy(html);
    for (const s of extractScripts(html, rel)) {
      if (s.kind === 'inline') {
        const parsed = parseSource({ content: s.content, filePath: s.virtualFile });
        const result = analyzeSource({ content: s.content, filePath: s.virtualFile, moduleContext, referrerPolicy: pageReferrerPolicy });
        analyses.push({ file: s.virtualFile, absPath: fp, kind: 'inline', content: s.content, result, ast: parsed.ast });
      } else {
        const resolvedAbs = path.resolve(path.dirname(fp), s.src.split('?')[0].split('#')[0]);
        const resolved = byPath.get(resolvedAbs) || null;
        externalScripts.push({
          htmlFile: rel, src: s.src, resolved,
          note: resolved ? 'already analysed as a crawled file' : 'external script not present in the scanned directory — not analysed',
        });
      }
    }
  }
  const importGraph = buildImportGraph(analyses, byPath);
  const report = aggregate({
    target: { kind: 'directory', path: absDir },
    analyses, importGraph, externalScripts, gate,
    configValues: graph.configValues,
  });
  // v16: deobfuscation provenance (set before attribution so
  // deobfuscated-file leaks are marked 'unknown', not map-resolved).
  if (deobfuscations.length) {
    report.deobfuscations = deobfuscations;
    report.deobfuscatedFiles = deobfuscatedFiles;
  }
  // v15: app-vs-library attribution — each taint leak is mapped through
  // the analysed file's sibling source map (when one exists) to its
  // original source, so framework-internal sinks are reported distinctly
  // from the app's own leaks. Additive: totals still count every leak.
  attributeLeaks(report, absDir);
  return report;
}

// v12 — parallel directory scan: the JS files are analysed across
// worker threads (same analyser, same module context); inline HTML
// scripts stay serial (usually few). The aggregate step is identical
// to scanDirectory, and results are re-assembled in file order, so
// the report is identical to the serial scan — proven by test.
async function scanDirectoryParallel(dir, { workers = 4, allowlist = [] } = {}) {
  const absDir = path.resolve(dir);
  if (!fs.existsSync(absDir) || !fs.statSync(absDir).isDirectory()) {
    throw new Error(`scan: not a directory: ${dir}`);
  }
  const gate = { allowed: true, reason: 'local directory scan — no network target' };
  const { jsFiles, htmlFiles } = collectSources(absDir);
  const graph = buildModuleGraph(absDir);
  const moduleContext = {
    helpers: graph.helpers,
    configValues: graph.configValues,
    registrationWrappers: graph.registrationWrappers,
    dataHelpers: buildDataHelpers(graph),
  };
  const byPath = new Map();
  for (const fp of jsFiles) byPath.set(fp, path.relative(absDir, fp));
  for (const fp of htmlFiles) byPath.set(fp, path.relative(absDir, fp));
  const { analyzeFilesParallel } = require('./parallel');
  const t0 = process.hrtime.bigint();
  const jobs = jsFiles.map((fp) => ({ absPath: fp, filePath: path.relative(absDir, fp) }));
  const parallelOut = await analyzeFilesParallel(jobs, { workers, moduleContext });
  const t1 = process.hrtime.bigint();
  const analyses = [];
  for (const o of parallelOut) {
    if (o.error) throw new Error(`parallel scan: ${jobs[o.index].filePath}: ${o.error}`);
    const fp = jsFiles[o.index];
    const parsed = graph.parsed.get(fp);
    analyses.push({ file: path.relative(absDir, fp), absPath: fp, kind: 'js', content: fs.readFileSync(fp, 'utf8'), result: o.result, ast: parsed ? parsed.ast : null });
  }
  const externalScripts = [];
  for (const fp of htmlFiles) {
    const rel = path.relative(absDir, fp);
    const html = fs.readFileSync(fp, 'utf8');
    const pageReferrerPolicy = extractReferrerPolicy(html);
    for (const s of extractScripts(html, rel)) {
      if (s.kind === 'inline') {
        const parsed = parseSource({ content: s.content, filePath: s.virtualFile });
        const result = analyzeSource({ content: s.content, filePath: s.virtualFile, moduleContext, referrerPolicy: pageReferrerPolicy });
        analyses.push({ file: s.virtualFile, absPath: fp, kind: 'inline', content: s.content, result, ast: parsed.ast });
      } else {
        const resolvedAbs = path.resolve(path.dirname(fp), s.src.split('?')[0].split('#')[0]);
        const resolved = byPath.get(resolvedAbs) || null;
        externalScripts.push({
          htmlFile: rel, src: s.src, resolved,
          note: resolved ? 'already analysed as a crawled file' : 'external script not present in the scanned directory — not analysed',
        });
      }
    }
  }
  const importGraph = buildImportGraph(analyses, byPath);
  const report = aggregate({
    target: { kind: 'directory', path: absDir },
    analyses, importGraph, externalScripts, gate,
    configValues: graph.configValues,
  });
  report.parallel = { workers, parallelWallMs: Number(t1 - t0) / 1e6 };
  attributeLeaks(report, absDir); // v15: app-vs-library attribution (see scanDirectory)
  return report;
}

function scanFile(file, opts = {}) {
  const abs = path.resolve(file);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new Error(`scan: not a file: ${file}`);
  const gate = { allowed: true, reason: 'local file scan — no network target' };
  const ext = path.extname(abs).toLowerCase();
  const analyses = [];
  let deob = null; // v16: webcrack pre-stage result for this file, if any
  if (HTML_EXTS.has(ext)) {
    const html = fs.readFileSync(abs, 'utf8');
    const pageReferrerPolicy = extractReferrerPolicy(html);
    for (const s of extractScripts(html, path.basename(abs))) {
      if (s.kind !== 'inline') continue;
      const parsed = parseSource({ content: s.content, filePath: s.virtualFile });
      const result = analyzeSource({ content: s.content, filePath: s.virtualFile, referrerPolicy: pageReferrerPolicy });
      analyses.push({ file: s.virtualFile, absPath: abs, kind: 'inline', content: s.content, result, ast: parsed.ast });
    }
    if (!analyses.length) analyses.push({ file: path.basename(abs), absPath: abs, kind: 'html', content: html, result: analyzeSource({ content: '', filePath: path.basename(abs) }), ast: null });
  } else {
    let content = fs.readFileSync(abs, 'utf8');
    if (opts.deobfuscate) {
      const { deobfuscateContent } = require('./deobfuscate');
      deob = deobfuscateContent({ content, fileName: path.basename(abs) });
      if (deob.deobfuscated) content = deob.content;
    }
    const parsed = parseSource({ content, filePath: path.basename(abs) });
    const result = analyzeSource({ content, filePath: path.basename(abs) });
    analyses.push({ file: path.basename(abs), absPath: abs, kind: 'js', content, result, ast: parsed.ast, deobfuscated: deob && deob.deobfuscated ? { via: deob.via, signals: deob.signals } : null });
  }
  const byPath = new Map([[abs, path.basename(abs)]]);
  const importGraph = buildImportGraph(analyses, byPath);
  const report = aggregate({ target: { kind: 'file', path: abs }, analyses, importGraph, externalScripts: [], gate });
  // v16: deobfuscation provenance (set before attribution so a
  // deobfuscated file's leaks are marked 'unknown', not map-resolved).
  if (deob && deob.deobfuscated) {
    report.deobfuscations = [{ file: path.basename(abs), via: deob.via, version: deob.version, signals: deob.signals, note: deob.note || null }];
    report.deobfuscatedFiles = [path.basename(abs)];
  }
  attributeLeaks(report, path.dirname(abs)); // v15: app-vs-library attribution
  return report;
}

// ---- URL mode: fetch + analyse (gate enforced) ----
function fetchUrl(url, { timeoutMs = 10000, maxBytes = 2 * 1024 * 1024, redirects = 3 } = {}) {
  return new Promise((resolve, reject) => {
    const lib = String(url).startsWith('https:') ? https : http;
    const req = lib.get(url, { timeout: timeoutMs }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects > 0) {
        const next = new URL(res.headers.location, url).toString();
        res.resume();
        fetchUrl(next, { timeoutMs, maxBytes, redirects: redirects - 1 }).then(resolve, reject);
        return;
      }
      const chunks = [];
      let size = 0;
      let tooBig = false;
      res.on('data', (c) => {
        size += c.length;
        if (size > maxBytes) { tooBig = true; req.destroy(); return; }
        chunks.push(c);
      });
      res.on('end', () => {
        if (tooBig) return reject(new Error(`fetch: response exceeds ${maxBytes} bytes: ${url}`));
        resolve({ url, status: res.statusCode, contentType: res.headers['content-type'] || '', body: Buffer.concat(chunks).toString('utf8') });
      });
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error(`fetch: timeout after ${timeoutMs}ms: ${url}`)));
    req.on('error', reject);
  });
}

async function scanUrl(url, { allowlist = [] } = {}) {
  const gate = checkTargetAllowed(url, { allowlist, throwOnRefusal: true });
  const page = await fetchUrl(url);
  const origin = new URL(page.url).origin;
  const analyses = [];
  const externalScripts = [];
  const scripts = extractScripts(page.body, page.url);
  for (const s of scripts) {
    if (s.kind === 'inline') {
      const parsed = parseSource({ content: s.content, filePath: `${page.url}#script${s.index}` });
      const result = analyzeSource({ content: s.content, filePath: `${page.url}#script${s.index}` });
      analyses.push({ file: `${page.url}#script${s.index}`, absPath: page.url, kind: 'inline', content: s.content, result, ast: parsed.ast });
    } else {
      let scriptUrl;
      try { scriptUrl = new URL(s.src, page.url).toString(); } catch { scriptUrl = null; }
      if (!scriptUrl || new URL(scriptUrl).origin !== origin) {
        externalScripts.push({ htmlFile: page.url, src: s.src, resolved: null, note: 'cross-origin script — not fetched, not analysed' });
        continue;
      }
      try {
        const fetched = await fetchUrl(scriptUrl);
        const parsed = parseSource({ content: fetched.body, filePath: scriptUrl });
        const result = analyzeSource({ content: fetched.body, filePath: scriptUrl });
        analyses.push({ file: scriptUrl, absPath: scriptUrl, kind: 'js', content: fetched.body, result, ast: parsed.ast });
        externalScripts.push({ htmlFile: page.url, src: s.src, resolved: scriptUrl, note: 'same-origin script fetched and analysed' });
      } catch (e) {
        externalScripts.push({ htmlFile: page.url, src: s.src, resolved: null, note: `fetch failed: ${e.message}` });
      }
    }
  }
  const importGraph = buildImportGraph(analyses, new Map());
  const report = aggregate({
    target: { kind: 'url', url, finalUrl: page.url, status: page.status },
    analyses, importGraph, externalScripts, gate,
  });
  attributeLeaks(report, null); // v15: no local dir — every leak is UNKNOWN-origin, never guessed
  return report;
}

function scanTarget(target, opts = {}) {
  if (/^https?:\/\//i.test(String(target))) return scanUrl(target, opts);
  const abs = path.resolve(String(target));
  if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) return scanDirectory(abs, opts);
  if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return scanFile(abs, opts);
  throw new Error(`scan: no such directory or file: ${target}`);
}

// Human-readable summary (no raw code, no token values).
function formatScanSummary(r) {
  const lines = [];
  const t = r.target.kind === 'url' ? r.target.url : r.target.path;
  lines.push(`Scan: ${t} (${r.target.kind})`);
  lines.push(`  gate: ${r.gate.reason}`);
  lines.push(`  files analysed: ${r.totals.files} (js=${r.totals.jsFiles}, inline scripts=${r.totals.inlineScripts}, html pages with inline scripts=${r.totals.htmlFiles})`);
  lines.push(`  listeners: ${r.totals.listeners}  senders: ${r.totals.senders}  callback pages: ${r.totals.callbackPages}`);
  lines.push(`  origin states: ${Object.entries(r.originStateDistribution).map(([k, v]) => `${k}=${v}`).join(', ') || 'none'}`);
  lines.push(`  import edges: ${r.totals.importEdges} (static + dynamic import())`);
  lines.push(`  correlations: ${r.totals.correlations}  unresolved senders: ${r.totals.unresolvedSenders}  parse failures: ${r.totals.parseFailures}`);
  lines.push(`  taint: sources=${r.totals.taintSources} sinks=${r.totals.taintSinks} leaks=${r.totals.taintLeaks} non-leaks=${r.totals.taintNonLeaks || 0} sanitisers=${r.totals.taintSanitisers || 0}`);
  if (r.taintAttribution) {
    const a = r.taintAttribution;
    lines.push(`  taint attribution (v15 — source-mapped origin): app=${a.app} library=${a.library} unknown-origin=${a.unknown} (library leaks are framework-internal sinks, reported distinctly — see the [library] tags below)`);
  }
  if ((r.deobfuscations || []).length) {
    // v16: deobfuscated files are analysed from webcrack output under
    // their original path; their leaks are origin 'unknown' (the
    // original bundle's source map does not apply to deobfuscated
    // positions).
    for (const d of r.deobfuscations) lines.push(`  deobfuscated: ${d.file} via ${d.via} (${d.signals.join(', ')})${d.note ? ` — ${d.note}` : ''}`);
  }
  for (const l of r.taintLeaks || []) lines.push(`  LEAK ${l.kind} [${(l.labels || []).join(',')}] ${l.file} — ${l.reason}${l.origin ? ` [${l.origin}${l.originSource ? `: ${l.originSource}` : ''}]` : ''}`);
  if ((r.taintReviewQueue || []).length) {
    lines.push(`  review queue (ambiguous paths, ranked for human review — hypothesis only):`);
    for (const q of r.taintReviewQueue) lines.push(`    ${q.file} ${q.kind} [${(q.labels || []).join(',')}] P(leak)=${(q.pLeak || 0).toFixed(3)}`);
  }
  for (const pf of r.perFile) lines.push(`  ${pf.file}: listeners=${pf.listeners} senders=${pf.senders}${pf.parseOk ? '' : ' PARSE FAILED'}${pf.isMinified ? ' (minified)' : ''}`);
  for (const c of r.correlations) lines.push(`  correlated: ${c.senderFile} -> ${c.listenerFile} shared origin ${c.sharedOrigin}`);
  for (const u of r.unresolvedCorrelations) lines.push(`  uncorrelated: ${u.file} ${u.targetOrigin.classification} — ${u.reason}`);
  for (const cb of r.callbackPages) lines.push(`  callback page ${cb.file}: params=${(cb.params || []).map((p) => p.name).join(',')} paths=${JSON.stringify(cb.paths)}`);
  for (const e of r.importGraph) lines.push(`  import: ${e.from} --${e.kind}--> ${e.resolved || e.specifier} (${e.resolution})`);
  return lines.join('\n');
}

module.exports = {
  SCANNER_VERSION, collectSources, resolveSpecifier, scanDirectory, scanDirectoryParallel, scanFile,
  scanUrl, scanTarget, fetchUrl, formatScanSummary, aggregate, buildImportGraph,
};
