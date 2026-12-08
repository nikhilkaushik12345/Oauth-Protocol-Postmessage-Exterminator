'use strict';
// Source-map handling (Phase 2). Validate maps, record mapping status,
// never fabricate a location. Uses @jridgewell/trace-mapping, which ships
// as a transitive dependency of @babel/traverse; if it cannot be loaded
// the status is SOURCE_MAPPING_FAILED, not a silent skip.
let TraceMap = null;
let originalPositionForFn = null;
let traceMappingError = null;
try {
  // eslint-disable-next-line global-require
  const tm = require('@jridgewell/trace-mapping');
  TraceMap = tm.TraceMap;
  originalPositionForFn = tm.originalPositionFor; // standalone function in 0.3.x, not a TraceMap method
} catch (e) {
  traceMappingError = e.message;
}

function parseMap(raw) {
  if (typeof raw === 'string') {
    let text = raw;
    // v5: inline source maps — //# sourceMappingURL=data:application/json;base64,...
    // or data:application/json;charset=utf-8,... — decode before parsing;
    // a malformed data URI is INVALID_MAP, never a fabricated location.
    if (text.startsWith('data:application/json')) {
      const comma = text.indexOf(',');
      if (comma === -1) return { __error: 'inline source map has no data payload' };
      const header = text.slice(0, comma);
      const payload = text.slice(comma + 1);
      try {
        text = header.includes(';base64') ? Buffer.from(payload, 'base64').toString('utf8') : decodeURIComponent(payload);
      } catch (e) { return { __error: `inline source map undecodable: ${e.message}` }; }
    }
    try { return JSON.parse(text); } catch (e) { return { __error: `invalid JSON: ${e.message}` }; }
  }
  if (raw && typeof raw === 'object') return raw;
  return { __error: 'map is not an object' };
}

function validateMap(map) {
  if (!map || typeof map !== 'object') return { valid: false, reason: 'map is not an object' };
  if (map.__error) return { valid: false, reason: map.__error };
  if (typeof map.version !== 'number') return { valid: false, reason: 'missing numeric version' };
  if (!Array.isArray(map.sources)) return { valid: false, reason: 'missing sources array' };
  if (typeof map.mappings !== 'string') return { valid: false, reason: 'missing mappings string' };
  return { valid: true, reason: null };
}

// Resolve a generated (line, column) to an original location.
// Returns { status, original: {source,line,column,name} | null, reason }.
// status: MAPPED | UNMAPPED | INVALID_MAP | NO_MAP | SOURCE_MAPPING_FAILED
function resolveLocation({ mapRaw, generatedLine, generatedColumn }) {
  if (!mapRaw) return { status: 'NO_MAP', original: null, reason: 'no source map supplied' };
  const map = parseMap(mapRaw);
  const v = validateMap(map);
  if (!v.valid) return { status: 'INVALID_MAP', original: null, reason: v.reason };
  if (!TraceMap) {
    return { status: 'SOURCE_MAPPING_FAILED', original: null, reason: `trace-mapping unavailable: ${traceMappingError}` };
  }
  try {
    const tracer = new TraceMap(map);
    const pos = originalPositionForFn(tracer, { line: generatedLine, column: generatedColumn });
    if (!pos || pos.source == null) {
      return { status: 'UNMAPPED', original: null, reason: 'no mapping for this generated position' };
    }
    return {
      status: 'MAPPED',
      original: { source: pos.source, line: pos.line, column: pos.column, name: pos.name || null },
      reason: null,
    };
  } catch (e) {
    return { status: 'SOURCE_MAPPING_FAILED', original: null, reason: e.message };
  }
}

function extractSourceMappingURL(content) {
  const m = content.match(/\/\/# sourceMappingURL=([^\s]+)\s*$/m);
  return m ? m[1] : null;
}

// Resolve one generated position through one map. Internal helper for
// the chained resolvers below; returns { ok, pos } or { ok:false, status, reason }.
function resolveOne(mapRaw, line, column) {
  const map = parseMap(mapRaw);
  const v = validateMap(map);
  if (!v.valid) return { ok: false, status: 'INVALID_MAP', reason: v.reason };
  if (!TraceMap) {
    return { ok: false, status: 'SOURCE_MAPPING_FAILED', reason: `trace-mapping unavailable: ${traceMappingError}` };
  }
  try {
    const tracer = new TraceMap(map);
    const pos = originalPositionForFn(tracer, { line, column });
    if (!pos || pos.source == null) {
      return { ok: false, status: 'UNMAPPED', reason: 'no mapping for this generated position' };
    }
    return { ok: true, pos: { source: pos.source, line: pos.line, column: pos.column, name: pos.name || null } };
  } catch (e) {
    return { ok: false, status: 'SOURCE_MAPPING_FAILED', reason: e.message };
  }
}

// v8 — chained source-map resolution.
// mapRaws: ordered list of map raws, bundle map first, each subsequent map
// the map of the previous link's original source. Resolves step by step
// and reports the full chain in the finding.
// Returns { status, original, chain, missingLink, missingSource, reason }.
// status: MAPPED | BROKEN_CHAIN | UNMAPPED | INVALID_MAP | NO_MAP | SOURCE_MAPPING_FAILED
// BROKEN_CHAIN means a link's map is absent (null entry): the chain stops
// there and missingLink / missingSource name exactly which link is missing
// — never silently stopping, never fabricating an original.
function resolveChainedLocation({ mapRaws, generatedLine, generatedColumn }) {
  if (!mapRaws || !mapRaws.length) {
    return { status: 'NO_MAP', original: null, chain: [], missingLink: null, missingSource: null, reason: 'no source map supplied' };
  }
  const chain = [];
  let line = generatedLine;
  let column = generatedColumn;
  for (let i = 0; i < mapRaws.length; i++) {
    if (mapRaws[i] == null) {
      return {
        status: 'BROKEN_CHAIN', original: null, chain,
        missingLink: i, missingSource: chain.length ? chain[chain.length - 1].source : null,
        reason: `chain link ${i + 1}: source map missing for ${chain.length ? chain[chain.length - 1].source : 'bundle'}`,
      };
    }
    const r = resolveOne(mapRaws[i], line, column);
    if (!r.ok) {
      return {
        status: r.status === 'UNMAPPED' ? 'UNMAPPED' : r.status, original: null, chain,
        missingLink: i, missingSource: chain.length ? chain[chain.length - 1].source : null,
        reason: `chain link ${i + 1}: ${r.reason}`,
      };
    }
    chain.push({ link: i + 1, source: r.pos.source, line: r.pos.line, column: r.pos.column, name: r.pos.name, status: 'MAPPED' });
    line = r.pos.line;
    column = r.pos.column;
  }
  const last = chain[chain.length - 1];
  return {
    status: 'MAPPED',
    original: { source: last.source, line: last.line, column: last.column, name: last.name },
    chain, missingLink: null, missingSource: null, reason: null,
  };
}

// v8 — resolve a chained source map from files on disk.
// dir holds bundleFile (e.g. bundle.js) whose sourceMappingURL points at
// the first map; each resolved source is then followed: if that source
// file carries its own sourceMappingURL, its map is the next link.
// A source file with no sourceMappingURL ends the chain (MAPPED,
// chainEnd 'no-map-on-source'). A sourceMappingURL whose map file is
// absent is BROKEN_CHAIN, naming the missing map file and the source
// that pointed at it. Inline data: URIs are decoded by parseMap at
// every link. At most 10 links are followed; a longer chain is reported
// as BROKEN_CHAIN (cycle / runaway guard, chainEnd 'link-limit').
// v10: a chain that ends because the intermediate FILE itself is absent
// is now distinguished, not just flagged: chainEnd
// 'source-absent-with-sibling-map' when a `<source>.map` sits on disk
// (the link is unconfirmed — the file's own sourceMappingURL cannot be
// read — candidateMap set, linkConfirmed false) vs chainEnd
// 'source-absent' when no sibling map exists either. The position is
// MAPPED in both cases; chainEnd says why the chain stops.
// v15: optional `cache` (createResolutionCache()) — one cache shared
// across many calls in a pass reads each map/bundle file once and
// builds each TraceMap once. Without it the function behaves exactly
// as before.
function resolveChainFromDir({ dir, bundleFile, generatedLine, generatedColumn, cache = null }) {
  const fs = require('fs');
  const path = require('path');
  const bundlePath = path.join(dir, bundleFile);
  let bundleContent;
  try {
    bundleContent = readCached(cache, cache ? cache.bundleContentByPath : null, bundlePath, () => fs.readFileSync(bundlePath, 'utf8'));
  } catch (e) {
    return { status: 'NO_MAP', original: null, chain: [], missingLink: null, missingSource: null, missingMap: null, reason: `bundle file unreadable: ${e.message}` };
  }
  const firstUrl = extractSourceMappingURL(bundleContent);
  if (!firstUrl) {
    return { status: 'NO_MAP', original: null, chain: [], missingLink: null, missingSource: null, missingMap: null, reason: 'bundle has no sourceMappingURL' };
  }
  let currentMapRaw;
  let currentMapKey;
  if (firstUrl.startsWith('data:')) {
    currentMapRaw = firstUrl;
    currentMapKey = `inline:${bundlePath}`;
  } else {
    const mapPath = path.join(dir, firstUrl);
    if (!fs.existsSync(mapPath)) {
      return { status: 'BROKEN_CHAIN', original: null, chain: [], missingLink: 0, missingSource: bundleFile, missingMap: firstUrl, reason: `chain link 1: source map file missing: ${firstUrl}` };
    }
    currentMapRaw = readCached(cache, cache ? cache.mapRawByPath : null, mapPath, () => fs.readFileSync(mapPath, 'utf8'));
    currentMapKey = mapPath;
  }
  // Resolve one link through a cached tracer when a cache is provided
  // (one TraceMap per map per pass); otherwise the original resolveOne
  // (fresh TraceMap per call — the behaviour every existing test pins).
  const resolveVia = (mapRaw, mapKey, line, column) => {
    if (!cache) return resolveOne(mapRaw, line, column);
    let tracer = cache.tracerByPath.get(mapKey);
    if (!tracer) {
      tracer = createTracer(mapRaw);
      cache.tracerByPath.set(mapKey, tracer);
    }
    if (!tracer.ok) return { ok: false, status: tracer.status, reason: tracer.reason };
    const r = tracer.originalPositionFor(line, column);
    if (!r.ok) return { ok: false, status: r.status, reason: r.reason };
    return { ok: true, pos: r.pos };
  };
  const chain = [];
  let line = generatedLine;
  let column = generatedColumn;
  let currentDir = dir;
  for (let link = 1; link <= 10; link++) {
    const r = resolveVia(currentMapRaw, currentMapKey, line, column);
    if (!r.ok) {
      return {
        status: r.status === 'UNMAPPED' ? 'UNMAPPED' : r.status, original: null, chain,
        missingLink: link - 1, missingSource: chain.length ? chain[chain.length - 1].source : bundleFile,
        missingMap: null, reason: `chain link ${link}: ${r.reason}`,
      };
    }
    chain.push({ link, source: r.pos.source, line: r.pos.line, column: r.pos.column, name: r.pos.name, status: 'MAPPED' });
    line = r.pos.line;
    column = r.pos.column;
    // Follow the resolved source: does it carry its own source map?
    const sourcePath = path.join(currentDir, r.pos.source);
    if (!fs.existsSync(sourcePath)) {
      // v10: the chain ends because the intermediate file itself is
      // absent — and the resolver now says WHICH ending this is. A
      // sibling `<source>.map` on disk means the build emitted a map
      // for this source, so the chain may continue through it — but the
      // source file is gone, so its sourceMappingURL cannot be read and
      // the link is UNCONFIRMED (chainEnd
      // 'source-absent-with-sibling-map', candidateMap set,
      // linkConfirmed false). With no sibling map, the file simply has
      // no map to follow (chainEnd 'source-absent'). Either way the
      // position itself IS mapped — the distinction is about why the
      // chain stops, not about the position.
      const siblingMap = `${sourcePath}.map`;
      const hasSiblingMap = fs.existsSync(siblingMap);
      return {
        status: 'MAPPED',
        original: { source: r.pos.source, line: r.pos.line, column: r.pos.column, name: r.pos.name },
        chain, missingLink: null, missingSource: r.pos.source, missingMap: null,
        chainEnd: hasSiblingMap ? 'source-absent-with-sibling-map' : 'source-absent',
        linkConfirmed: false,
        ...(hasSiblingMap ? { candidateMap: path.relative(dir, siblingMap) } : {}),
        reason: hasSiblingMap
          ? `chain ends at link ${link}: original source file not on disk: ${r.pos.source} — a sibling map exists (${path.basename(siblingMap)}) but the source file's sourceMappingURL cannot be read, so the link is unconfirmed`
          : `chain ends at link ${link}: original source file not on disk: ${r.pos.source} (no sibling map on disk either)`,
      };
    }
    const sourceContent = fs.readFileSync(sourcePath, 'utf8');
    const nextUrl = extractSourceMappingURL(sourceContent);
    if (!nextUrl) {
      return {
        status: 'MAPPED',
        original: { source: r.pos.source, line: r.pos.line, column: r.pos.column, name: r.pos.name },
        chain, missingLink: null, missingSource: null, missingMap: null,
        chainEnd: 'no-map-on-source',
        reason: `chain ends at link ${link}: ${r.pos.source} is on disk and carries no sourceMappingURL — the original has no map`,
      };
    }
    if (nextUrl.startsWith('data:')) {
      currentMapRaw = nextUrl;
      currentMapKey = `inline:${sourcePath}`;
    } else {
      const nextMapPath = path.join(path.dirname(sourcePath), nextUrl);
      if (!fs.existsSync(nextMapPath)) {
        return {
          status: 'BROKEN_CHAIN', original: null, chain,
          missingLink: link, missingSource: r.pos.source, missingMap: nextUrl,
          reason: `chain link ${link + 1}: source map file missing: ${nextUrl} (pointed to by ${r.pos.source})`,
        };
      }
      currentMapRaw = readCached(cache, cache ? cache.mapRawByPath : null, nextMapPath, () => fs.readFileSync(nextMapPath, 'utf8'));
      currentMapKey = nextMapPath;
    }
    currentDir = path.dirname(sourcePath);
  }
  return { status: 'BROKEN_CHAIN', original: null, chain, missingLink: chain.length, missingSource: chain[chain.length - 1].source, missingMap: null, chainEnd: 'link-limit', reason: 'chain exceeded 10 links — treated as broken (cycle or runaway)' };
}

// v15 — cached TraceMap construction for bulk resolution.
//
// resolveLocation / resolveChainFromDir build a fresh TraceMap per
// call, which re-parses the map (~10–20 ms on a minified-bundle map).
// Attributing a bundle's leaks means resolving every leak AND every
// hop in every leak's path — on the 337 bundle that is 56,620
// positions (each leak's path is a filtered view of the same hop
// list). At 10 ms each that is ~10 minutes; with one cached tracer
// per map it is sub-millisecond per position. createTracer builds
// the tracer once; the caller caches it per map path for the pass.
// The tracer is a plain object over the already-loaded
// @jridgewell/trace-mapping — no new dependency.
function createTracer(mapRaw) {
  const map = parseMap(mapRaw);
  const v = validateMap(map);
  if (!v.valid) return { ok: false, status: 'INVALID_MAP', reason: v.reason };
  if (!TraceMap) {
    return { ok: false, status: 'SOURCE_MAPPING_FAILED', reason: `trace-mapping unavailable: ${traceMappingError}` };
  }
  try {
    const tracer = new TraceMap(map);
    return {
      ok: true,
      originalPositionFor(line, column) {
        const pos = originalPositionForFn(tracer, { line, column });
        if (!pos || pos.source == null) return { ok: false, status: 'UNMAPPED', reason: 'no mapping for this generated position' };
        return { ok: true, pos: { source: pos.source, line: pos.line, column: pos.column, name: pos.name || null } };
      },
    };
  } catch (e) {
    return { ok: false, status: 'SOURCE_MAPPING_FAILED', reason: e.message };
  }
}

// v15 — a per-pass resolution cache for resolveChainFromDir.
// { mapRawByPath: Map<absPath, raw>, tracerByPath: Map<absPath, tracer>,
//   bundleContentByPath: Map<absPath, content> }. Passing one cache
// through many resolveChainFromDir calls in a single pass (e.g. one
// scan's attribution) reads each map/bundle file once and builds each
// TraceMap once. Without a cache the function behaves exactly as
// before (every existing test pins the uncached behaviour).
function createResolutionCache() {
  return { mapRawByPath: new Map(), tracerByPath: new Map(), bundleContentByPath: new Map() };
}

function readCached(cache, map, absPath, readFn) {
  if (cache && map.has(absPath)) return map.get(absPath);
  const value = readFn();
  if (cache) map.set(absPath, value);
  return value;
}

module.exports = { resolveLocation, resolveChainedLocation, resolveChainFromDir, validateMap, parseMap, extractSourceMappingURL, traceMappingAvailable: Boolean(TraceMap), createTracer, createResolutionCache };
