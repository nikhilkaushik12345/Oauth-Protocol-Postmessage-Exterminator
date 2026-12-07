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
    try { return JSON.parse(raw); } catch (e) { return { __error: `invalid JSON: ${e.message}` }; }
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

module.exports = { resolveLocation, validateMap, parseMap, extractSourceMappingURL, traceMappingAvailable: Boolean(TraceMap) };
