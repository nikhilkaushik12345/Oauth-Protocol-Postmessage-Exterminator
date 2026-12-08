'use strict';
// v15 — app-vs-library attribution for taint/leak reporting.
//
// The proof run (v14) showed the platform's worst precision is on
// held-out real bundles: framework-internal sinks (React scheduler,
// Vue runtime) are reported as leaks alongside the app's own leaks
// (19/11/4 extra claims on the three framework bundles). A minified
// bundle is one file, so the file path alone cannot separate them —
// but the bundle's source map can: each finding's generated (line,
// column) maps back to an original source, and original sources under
// node_modules/ (or the bundler runtime) are library code while the
// app's own sources are app code.
//
// Rules (never guess):
//   * classifyOriginalSource(source): 'library' iff a path segment is
//     exactly 'node_modules', or the source is a bundler runtime
//     (webpack/bootstrap, webpack/runtime/*) or a node: builtin;
//     'app' iff it is a relative/absolute project path with no
//     node_modules segment; 'unknown' for empty, URL, or unparseable
//     sources (including '<anonymous>').
//   * attributeLocation({ dir, file, line, column, isMinified }):
//     resolves the generated position through the bundle's sibling
//     source map (resolveChainFromDir — the full chain, so a chained
//     map's final original is what is classified); MAPPED -> origin
//     from the original source; NO_MAP / UNMAPPED / INVALID_MAP /
//     BROKEN_CHAIN / SOURCE_MAPPING_FAILED -> 'unknown' with the
//     status as the reason. With no map at all: a leak in a file whose
//     own path carries a node_modules segment is 'library'; a leak in
//     a non-minified plain source file is 'app' (the finding IS in
//     that file); a leak in a minified bundle with no map is 'unknown'
//     (the sink could be framework-internal — guessing 'app' would
//     be the same error the separation exists to fix).
//   * attributeLeaks(report, dir): annotates every
//     report.taintLeaks entry with origin / originSource /
//     originReason and adds report.taintAttribution = { app, library,
//     unknown, total } plus a per-kind split. A leak with no location
//     is 'unknown' (reason 'no location recorded').
// Library leaks are reported distinctly, never dropped: the totals
// still count them, and the attribution summary says how many of
// each kind there are — the app-code leaks are the ones a reviewer
// acts on first. The v14 proof-run counts (19/11/4 framework FP
// leaks) are the before-measurement; the v15 proof run re-measures
// them through this module.
const path = require('path');
const { resolveChainFromDir, createResolutionCache } = require('./sourcemap');

function classifyOriginalSource(source) {
  if (!source || typeof source !== 'string') return 'unknown';
  let s = source.trim();
  if (!s || s === '<anonymous>' || s === '(anonymous)') return 'unknown';
  if (/^https?:\/\//i.test(s)) return 'unknown'; // a URL alone does not say app vs library
  if (s.startsWith('node:')) return 'library';
  s = s.replace(/^webpack:\/\//, '').replace(/^file:\/\//, '');
  const segments = s.split(/[/\\]/);
  if (segments.includes('node_modules')) return 'library';
  if (segments[0] === 'webpack' && (segments[1] === 'bootstrap' || segments[1] === 'runtime')) return 'library';
  if (segments.includes('webpack') && segments.includes('runtime')) return 'library';
  return 'app';
}

// Generated (line, column) are Babel conventions: line 1-based,
// column 0-based — the same convention trace-mapping expects.
// `cache` is an optional per-pass createResolutionCache() (one TraceMap
// per map per pass — see src/sourcemap.js); `memo` is an optional
// per-pass Map keyed `${file}:${line}:${column}:${isMinified}` that
// collapses repeat resolutions of the same position (each leak's path
// is a filtered view of the same hop list, so the same hop position
// is resolved once, not once per leak — on the 337 bundle that is
// 56,620 hop positions collapsing to the distinct set).
function attributeLocation({ dir, file, line, column, isMinified = false, cache = null, memo = null } = {}) {
  const memoKey = `${file}:${line}:${column}:${isMinified}`;
  if (memo && memo.has(memoKey)) return memo.get(memoKey);
  const result = attributeLocationUncached({ dir, file, line, column, isMinified, cache });
  if (memo) memo.set(memoKey, result);
  return result;
}

function attributeLocationUncached({ dir, file, line, column, isMinified = false, cache = null } = {}) {
  if (typeof line !== 'number' || typeof column !== 'number' || !file) {
    return { origin: 'unknown', originSource: null, originReason: 'no location recorded' };
  }
  if (String(file).split(/[/\\]/).includes('node_modules')) {
    return { origin: 'library', originSource: file, originReason: 'analysed file is inside node_modules' };
  }
  if (!dir) {
    // URL scans and other dir-less analyses: no local source map to
    // resolve against, and the file is not a plain local source — do
    // not guess.
    return { origin: 'unknown', originSource: null, originReason: 'no local directory — source map unavailable' };
  }
  const resolved = resolveChainFromDir({ dir, bundleFile: file, generatedLine: line, generatedColumn: column, cache });
  if (resolved.status === 'MAPPED' && resolved.original) {
    const origin = classifyOriginalSource(resolved.original.source);
    return {
      origin,
      originSource: resolved.original.source,
      originLine: resolved.original.line,
      originColumn: resolved.original.column,
      originReason: origin === 'unknown'
        ? `mapped to unclassifiable original source ${resolved.original.source}`
        : `mapped through source map to ${resolved.original.source}`,
    };
  }
  if (resolved.status === 'NO_MAP') {
    if (isMinified) {
      return { origin: 'unknown', originSource: null, originReason: 'minified bundle has no source map — sink could be framework-internal' };
    }
    return { origin: 'app', originSource: file, originReason: 'plain source file with no source map — the finding is in this file' };
  }
  return {
    origin: 'unknown',
    originSource: null,
    originReason: `source-map resolution ${resolved.status}: ${resolved.reason || 'no reason recorded'}`,
  };
}

// Annotate every taint leak in a scan report. `report` is the object
// returned by scanDirectory/scanFile/scanDirectoryParallel; `dir` is
// the absolute directory the report was scanned from (the bundle
// files' parent). Returns the same report object, mutated in place.
function attributeLeaks(report, dir) {
  const leaks = (report && report.taintLeaks) || [];
  const byFile = new Map();
  for (const pf of (report && report.perFile) || []) byFile.set(pf.file, pf);
  // One resolution cache + one position memo for the whole pass: the
  // 337 bundle's 56,620 hop positions resolve against a single cached
  // TraceMap, and each distinct position is resolved once.
  const cache = createResolutionCache();
  const memo = new Map();
  const attribution = { app: 0, library: 0, unknown: 0, total: leaks.length, byKind: {} };
  // Receipt leaks anchor on their listener: if a leak carries no
  // location of its own, resolve it through the listener's
  // registration location in this same report (file + id first,
  // id-only only when it is unambiguous).
  const listenersByFileId = new Map();
  const listenersById = new Map();
  for (const l of (report && report.listeners) || []) {
    listenersByFileId.set(`${l.file}\0${l.id}`, l);
    if (!listenersById.has(l.id)) listenersById.set(l.id, l);
    else listenersById.set(l.id, null); // ambiguous — do not guess
  }
  // v16: leaks in deobfuscated files are origin 'unknown' — the
  // original bundle's source map does not apply to deobfuscated
  // positions, so resolving through it would misattribute (the map
  // would return the nearest mapping for an unrelated position).
  // The file is named in report.deobfuscatedFiles by the scan that
  // deobfuscated it; without that list nothing is skipped.
  const deobfuscatedFiles = new Set((report && report.deobfuscatedFiles) || []);
  const listenerLocationFor = (leak) => {
    if (!leak.listenerId) return null;
    const li = listenersByFileId.get(`${leak.file}\0${leak.listenerId}`) || listenersById.get(leak.listenerId);
    if (!li) return null;
    const loc = li.location || (li.registration && li.registration.location) || (li.callback && li.callback.location);
    return loc && loc.start ? loc.start : null;
  };
  for (const leak of leaks) {
    let loc = leak.location && leak.location.start ? leak.location.start : null;
    if (!loc) loc = listenerLocationFor(leak);
    const pf = byFile.get(leak.file);
    if (deobfuscatedFiles.has(leak.file)) {
      leak.origin = 'unknown';
      leak.originSource = null;
      leak.originReason = 'deobfuscated input — the original bundle source map does not apply to deobfuscated positions; app vs library is not resolved for this file';
    } else {
      const a = attributeLocation({
        dir,
        file: leak.file,
        line: loc ? loc.line : null,
        column: loc ? loc.column : null,
        isMinified: pf ? Boolean(pf.isMinified) : false,
        cache, memo,
      });
      leak.origin = a.origin;
      leak.originSource = a.originSource;
      leak.originReason = a.originReason;
      if (a.originLine != null) leak.originLine = a.originLine;
      if (a.originColumn != null) leak.originColumn = a.originColumn;
    }
    const origin = leak.origin;
    attribution[origin] += 1;
    const kind = leak.kind || 'unknown-kind';
    if (!attribution.byKind[kind]) attribution.byKind[kind] = { app: 0, library: 0, unknown: 0, total: 0 };
    attribution.byKind[kind][origin] += 1;
    attribution.byKind[kind].total += 1;
    // Attribute the hop path too when hops carry locations: a path
    // can cross the app/library boundary (app code -> framework
    // helper -> sink), and the sink's origin alone would hide that.
    // Hops without a location stay unannotated (origin 'unknown' is
    // only set where a resolution was attempted and failed — here
    // there is nothing to resolve, so the field is left absent).
    // v16: hops in deobfuscated files are skipped for the same reason
    // as the leak itself (positions do not map through the original map).
    if (deobfuscatedFiles.has(leak.file)) continue;
    for (const hop of leak.path || []) {
      if (!hop || !hop.location || !hop.location.start) continue;
      const ha = attributeLocation({
        dir,
        file: leak.file,
        line: hop.location.start.line,
        column: hop.location.start.column,
        isMinified: pf ? Boolean(pf.isMinified) : false,
        cache, memo,
      });
      hop.origin = ha.origin;
      hop.originSource = ha.originSource;
    }
  }
  report.taintAttribution = attribution;
  return report;
}

module.exports = { classifyOriginalSource, attributeLocation, attributeLeaks };
