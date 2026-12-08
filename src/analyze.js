'use strict';
// Orchestrator: parse -> discover -> origin/regex/dataflow -> evidence graph.
// Cache: key = contentHash + analysisVersion. Unchanged files are not re-parsed.
const fs = require('fs');
const path = require('path');
const { parseSource } = require('./parser');
const { discover } = require('./discovery');
const { analyseOrigin, analyseDataflow } = require('./origin');
const { EvidenceStore } = require('./evidence');
const { shortHash } = require('./redact');
const { diskGet, diskPut, setDiskCacheEnabled, isDiskCacheEnabled, neutralizeForCache, relabelCachedResult } = require('./cache');

const ANALYSIS_VERSION = '2.0.0';
const cache = new Map(); // hash -> result (in-memory; content-hash keyed)

// v12: the module-context part of the cache key is a hash over the
// whole project context (helpers, config, bus forwards, channel ctx).
// Recomputing it per file is O(context) per file — quadratic in
// project size. The context object is built once per project/scan and
// never mutated afterwards, so memoize the key per context object.
const ctxKeyCache = new WeakMap();
function ctxKeyFor(moduleContext) {
  if (!moduleContext) return 'single';
  if (ctxKeyCache.has(moduleContext)) return ctxKeyCache.get(moduleContext);
  const k = shortHash(JSON.stringify([...(moduleContext.helpers || new Map()).keys(), ...(moduleContext.configValues || new Map()).keys(), ...((moduleContext.busForwards || []).map((b) => `${b.bus}:${b.channel}:${b.file}:${b.busModule || ''}`)), ...((moduleContext.channelCtxByFile || new Map()).keys())]));
  ctxKeyCache.set(moduleContext, k);
  return k;
}

function analyzeSource({ content, filePath = '<inline>', moduleContext = null, referrerPolicy = null }) {
  const { hash } = { hash: require('./ids').scriptHash(content) };
  // A module context (cross-file helpers/config) changes the result, so it
  // is part of the cache key — never serve a single-file result for a
  // project analysis or vice versa.
  const ctxKey = ctxKeyFor(moduleContext);
  const cacheKey = `${hash}:${ANALYSIS_VERSION}:${ctxKey}:${referrerPolicy || ''}`;
  if (cache.has(cacheKey)) {
    const hit = cache.get(cacheKey);
    // v16: the memory cache stores path-neutral results (see
    // src/cache.js) — the hit is relabelled from the sentinel (or, for
    // a pre-v16 in-memory entry, from the first-analysed file's path)
    // to the requested filePath. Identical content in two files must
    // not report the wrong one.
    return { ...relabelCachedResult(hit, filePath), cacheHit: true, filePath };
  }
  // v12: cross-run disk cache (content-hash keyed, invalidated by the
  // analyser fingerprint — see src/cache.js). A disk hit is warmed
  // into the memory cache so the next hit in this process is free.
  const disk = diskGet(cacheKey);
  if (disk) {
    cache.set(cacheKey, disk);
    // v16: the disk entry is stored path-neutral; relabel the sentinel
    // to the requested filePath (same helper as the memory hit).
    return { ...relabelCachedResult(disk, filePath), cacheHit: true, diskCacheHit: true, filePath };
  }
  const parsed = parseSource({ content, filePath });
  const store = new EvidenceStore({ analysisVersion: ANALYSIS_VERSION, sourceRef: filePath });
  const result = {
    filePath, hash, analysisVersion: ANALYSIS_VERSION, cacheHit: false,
    parseOk: parsed.ok, parseErrors: parsed.errors, isMinified: parsed.isMinified,
    listeners: [], senders: [], originAnalyses: [], dataflows: [],
    callbackPage: null,
    evidence: null, edges: null, entities: null,
  };
  if (!parsed.ok || !parsed.ast) {
    store.addEvidence({ category: 'STATIC_SOURCE', entityIds: [], location: null, method: 'STATIC_AST', classification: 'STATIC', resolution: 'UNKNOWN', role: 'contradicting', detail: `parse failed: ${parsed.errors.map((e) => e.message).join('; ')}` });
    result.evidence = store.toJSON();
    // v16: store path-neutral (the memory cache and diskPut both
    // neutralise; the returned result keeps its real paths).
    cache.set(cacheKey, neutralizeForCache(result));
    diskPut(cacheKey, result);
    return result;
  }
  store.addEntity({ id: `script:${hash.slice(0, 12)}`, kind: 'Script', filePath, hash, isMinified: parsed.isMinified });
  if (parsed.errors.length) {
    store.addEvidence({ category: 'STATIC_SOURCE', entityIds: [`script:${hash.slice(0, 12)}`], method: 'STATIC_AST', resolution: 'PARTIALLY_RESOLVED', role: 'contradicting', detail: `parse recovered with ${parsed.errors.length} error(s)` });
  }
  // File-level string constants (for dynamic-regex resolution, Phase 2):
  // const ORIGIN_PATTERN = '^https://...$' at module scope.
  // v16: single-quasi template literals are static strings too
  // (`const TRUSTED = `https://...``) — collect them as well, so the
  // const-origin resolver (origin.js) and the regex/import resolvers
  // see them. Multi-quasi templates (with ${...}) stay uncollected:
  // they are dynamic, never guessed.
  const stringConsts = new Map();
  {
    const traverseLocal = require('@babel/traverse').default;
    traverseLocal(parsed.ast, {
      VariableDeclarator(p) {
        const n = p.node;
        if (n.id && n.id.type === 'Identifier' && n.init && n.init.type === 'StringLiteral') {
          stringConsts.set(n.id.name, n.init.value);
        } else if (n.id && n.id.type === 'Identifier' && n.init && n.init.type === 'TemplateLiteral' &&
            n.init.quasis.length === 1 && n.init.expressions.length === 0) {
          stringConsts.set(n.id.name, n.init.quasis[0].value.cooked);
        }
      },
    });
  }
  // File-level regex variables (Phase 2): const re = new RegExp('^...$')
  // at module scope, outside the callback body.
  const regexVars = new Map();
  {
    const traverseLocal = require('@babel/traverse').default;
    const resolveStr = (node) => {
      if (!node) return null;
      if (node.type === 'StringLiteral') return node.value;
      if (node.type === 'TemplateLiteral' && node.quasis.length === 1) return node.quasis[0].value.cooked;
      if (node.type === 'BinaryExpression' && node.operator === '+') {
        const l = resolveStr(node.left), r = resolveStr(node.right);
        return l !== null && r !== null ? l + r : null;
      }
      if (node.type === 'Identifier' && stringConsts.has(node.name)) return stringConsts.get(node.name);
      return null;
    };
    traverseLocal(parsed.ast, {
      VariableDeclarator(p) {
        const n = p.node;
        if (!n.id || n.id.type !== 'Identifier' || !n.init) return;
        if (n.init.type === 'RegExpLiteral') {
          regexVars.set(n.id.name, { pattern: n.init.pattern, anchored: n.init.pattern.startsWith('^') && n.init.pattern.endsWith('$'), from: 'literal' });
        } else if (n.init.type === 'NewExpression' && n.init.callee && n.init.callee.name === 'RegExp') {
          const pat = resolveStr(n.init.arguments[0]);
          if (pat !== null) regexVars.set(n.id.name, { pattern: pat, anchored: pat.startsWith('^') && pat.endsWith('$'), from: 'dynamic' });
        }
      },
    });
  }
  // File-level data helpers (Phase 2): functions whose body reaches a sink,
  // so single-file dataflow can resolve helper-call hops.
  const dataHelpers = new Map();
  {
    const traverseLocal = require('@babel/traverse').default;
    const { exprStr: genStr } = require('./discovery');
    const sinkRe = /\.(postMessage|fetch)\s*\(|fetch\s*\(|eval\s*\(|innerHTML\s*=/;
    const record = (name, node) => { if (name) dataHelpers.set(name, { reachesSink: sinkRe.test(genStr(node)), file: filePath }); };
    traverseLocal(parsed.ast, {
      FunctionDeclaration(p) { if (p.node.id) record(p.node.id.name, p.node); },
      VariableDeclarator(p) {
        const n = p.node;
        if (n.id && n.id.type === 'Identifier' && n.init && (n.init.type === 'ArrowFunctionExpression' || n.init.type === 'FunctionExpression')) record(n.id.name, n.init);
      },
    });
  }
  const ctx = moduleContext
    ? { ...moduleContext, stringConsts: new Map([...(moduleContext.stringConsts || new Map()), ...stringConsts]), regexVars: new Map([...(moduleContext.regexVars || new Map()), ...regexVars]), dataHelpers: new Map([...(moduleContext.dataHelpers || new Map()), ...dataHelpers]) }
    : { stringConsts, regexVars, dataHelpers };
  // OAuth callback-page reconstruction (Phase 2): top-level URLSearchParams
  // handling, success/error/cancellation branches, per-branch senders.
  let callbackPage = null;
  try {
    const { analyseCallbackPage } = require('./callback');
    callbackPage = analyseCallbackPage({ ast: parsed.ast, content });
  } catch { callbackPage = null; }
  // v4: dynamic import() resolution (additive; never affects listener/sender counts).
  let dynamicImports = { imports: [], resolution: 'NOT_OBSERVED' };
  try {
    const { analyseDynamicImports } = require('./dynamicImport');
    dynamicImports = analyseDynamicImports({ ast: parsed.ast, content });
  } catch { dynamicImports = { imports: [], resolution: 'UNKNOWN' }; }
  result.dynamicImports = dynamicImports.imports;
  result.dynamicImportResolution = dynamicImports.resolution;
  const { listeners, senders, busForwards } = discover({ ast: parsed.ast, content, filePath, hash, moduleContext: ctx });
  result.busForwards = busForwards || [];
  // v9: bus subscribers inherit the emitter's validation (see origin.js),
  // so emitter origins must be known before subscriber origins are
  // computed. Non-bus listeners first, then fill _busHop.outerState.
  const precomputedOrigins = new Map();
  for (const l of listeners) {
    if (l._busHop) continue;
    precomputedOrigins.set(l.id, analyseOrigin({ listener: l, content, moduleContext: ctx }));
  }
  for (const l of listeners) {
    if (!l._busHop) continue;
    const outer = precomputedOrigins.get(l._busHop.outerListenerId);
    if (outer) {
      l._busHop.outerState = outer.state;
      // v12: the emitter's validation records travel with the hop, so
      // the subscriber's origin analysis can cite the inherited
      // validation (kind + expression + provenance) instead of only
      // the inherited STATE — the origin-read fact for bus listeners.
      l._busHop.outerValidations = [...(outer.validations || []), ...(outer.inheritedValidations || [])];
    }
  }
  // Strip non-serializable AST refs for output, keep them for analysis above.
  for (const l of listeners) {
    const origin = precomputedOrigins.get(l.id) || analyseOrigin({ listener: l, content, moduleContext: ctx });
    const dataflow = analyseDataflow({ listener: l, content, moduleContext: ctx });
    // Phase 3: multi-hop dataflow + control-flow guard analysis (additive;
    // origin state and benchmark scoring are unchanged by these fields).
    let multiHop = null; let controlFlow = null;
    try {
      const { traceDataflow, analyseControlFlow } = require('./dataflow');
      multiHop = traceDataflow({ ast: parsed.ast, listener: l, content, moduleContext: ctx, maxDepth: 5 });
      controlFlow = analyseControlFlow({ fnNode: l._callbackNode, validations: origin.validations, sinks: l.sinks || [], content });
    } catch (e) { multiHop = { hops: [], resolution: 'UNKNOWN', note: `multi-hop trace failed: ${e.message}` }; controlFlow = null; }
    const clean = { ...l, _callbackNode: undefined, _callbackBody: undefined };
    delete clean._callbackNode; delete clean._callbackBody; delete clean._wrapperInternal; delete clean._wrapperParam;
    // v9: the bus hop is a public, serializable fact on the listener;
    // the internal _busHop (with outerState) is not.
    if (clean._busHop) {
      clean.busHop = { bus: clean._busHop.bus, channel: clean._busHop.channel, forwarded: clean._busHop.forwarded, outerListenerId: clean._busHop.outerListenerId || null };
      if (clean._busHop.outerFile) clean.busHop.outerFile = clean._busHop.outerFile;
      if (clean._busHop.busModule) clean.busHop.busModule = clean._busHop.busModule;
      delete clean._busHop;
    }
    result.listeners.push(clean);
    result.originAnalyses.push({ listenerId: l.id, ...origin });
    result.dataflows.push({ listenerId: l.id, ...dataflow, multiHop, controlFlow });
    store.addEntity({ id: l.id, kind: 'Listener', filePath, callback: l.callback, registration: l.registration, reads: l.reads });
    const ev = store.addEvidence({ category: 'AST_STRUCTURE', entityIds: [l.id], location: l.registration.location, method: 'STATIC_AST', classification: 'STATIC', resolution: l.callback.resolution, detail: `listener ${l.callback.name} reads: ${l.reads.map((r) => r.prop).join(',') || 'none'}` });
    store.addEvidence({ category: 'CONTROL_FLOW', entityIds: [l.id], location: l.registration.location, method: 'STATIC_AST', classification: 'STATIC', resolution: 'EXACTLY_RESOLVED', detail: `origin state ${origin.state}; ${origin.reason}` });
    for (const op of origin.operations) {
      store.addEdge({ type: op.validationLinked ? 'VALIDATION_GUARDS_OPERATION' : 'DATA_FLOWS_TO_OPERATION', from: l.id, to: `${l.id}:op:${op.kind}`, evidenceIds: [ev.id], resolution: op.validationLinked ? 'EXACTLY_RESOLVED' : 'PARTIALLY_RESOLVED', detail: `${op.kind} guarded=${op.validationLinked}` });
    }
  }
  for (const s of senders) {
    const clean = { ...s, _dataNode: undefined, _originNode: undefined };
    delete clean._dataNode; delete clean._originNode;
    result.senders.push(clean);
    store.addEntity({ id: s.id, kind: 'Sender', filePath, targetWindow: s.targetWindow, targetOrigin: s.targetOrigin });
    store.addEvidence({ category: 'AST_STRUCTURE', entityIds: [s.id], location: s.location, method: 'STATIC_AST', classification: 'STATIC', resolution: 'EXACTLY_RESOLVED', detail: `postMessage to ${s.targetWindow.classification} targetOrigin=${s.targetOrigin.classification}` });
  }
  result.callbackPage = callbackPage;
  // v9: framework abstractions (React Router / Next.js / bus / lifecycle)
  // as a top-level view; the same data also lives on callbackPage.framework.
  result.framework = callbackPage ? callbackPage.framework : null;
  // v6 — taint tracking (additive; never affects listener/sender counts
  // or benchmark scoring). Needs the unclean listener objects (with
  // _callbackNode), so it runs before they are stripped above — the
  // local `listeners` array still carries them here.
  let taint = null;
  try {
    const { analyzeTaint } = require('./taint');
    taint = analyzeTaint({ ast: parsed.ast, content, filePath, analysis: { ...result, listeners }, moduleContext: ctx, referrerPolicy });
  } catch (e) {
    taint = { filePath, sources: [], hops: [], sinks: [], leaks: [], nonLeaks: [], graph: { nodes: [], edges: [] }, summary: { sources: 0, sinks: 0, leaks: 0 }, resolution: 'UNKNOWN', note: `taint analysis failed: ${e.message}` };
  }
  result.taint = taint;
  // v10 — server round-trip: token-exchange detection + session-cookie
  // flags + the stitched leak/exchange correlation (additive; never
  // affects listener/sender counts or benchmark scoring).
  let exchange = null; let sessionCookies = null; let exchangeCorrelation = null;
  try {
    const { analyseExchange, analyseSessionCookies, correlateExchange } = require('./exchange');
    exchange = analyseExchange({ ast: parsed.ast, content, filePath, taint });
    sessionCookies = analyseSessionCookies({ ast: parsed.ast, content, filePath });
    const codeLeaks = (taint.leaks || []).filter((l) => (l.labels || []).includes('code'));
    exchangeCorrelation = correlateExchange({
      exchanges: exchange.exchanges,
      leaks: codeLeaks.map((l) => ({ ...l, file: filePath })),
      sessionCookie: sessionCookies.sessionCookie,
      callbackFiles: callbackPage && callbackPage.isCallbackPage ? [filePath] : [],
    });
  } catch (e) {
    exchange = { filePath, exchanges: [], posts: [], exchangeCount: 0, resolution: 'UNKNOWN', note: `exchange analysis failed: ${e.message}` };
    sessionCookies = { filePath, cookies: [], sessionCookie: null, resolution: 'UNKNOWN' };
    exchangeCorrelation = { exchanges: [], findings: [], verdict: 'unverified', exchangeCount: 0 };
  }
  result.exchange = exchange;
  result.sessionCookies = sessionCookies;
  result.exchangeCorrelation = exchangeCorrelation;
  // Phase 4: OAuth lifecycle graph from evidence (additive).
  try {
    const { buildLifecycle } = require('./lifecycle');
    result.lifecycle = buildLifecycle({ analysis: result, filePath });
  } catch { result.lifecycle = { page: filePath, nodes: [], edges: [], unresolved: [{ kind: 'lifecycle', detail: 'lifecycle build failed' }], stages: [], nodeCount: 0, edgeCount: 0 }; }
  // Sender <-> listener correlation is a hypothesis only when evidence supports it;
  // v1: no cross-file correlation, record as NOT_ANALYZED.
  const snap = store.toJSON();
  result.evidence = snap.evidence; result.edges = snap.edges; result.entities = snap.entities;
  // v16: store path-neutral (see the parse-failed branch above).
  cache.set(cacheKey, neutralizeForCache(result));
  diskPut(cacheKey, result);
  return result;
}
function analyzeFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  return analyzeSource({ content, filePath: path.basename(filePath) });
}
function clearCache() { cache.clear(); }
module.exports = { analyzeSource, analyzeFile, ANALYSIS_VERSION, clearCache, _cache: cache, setDiskCacheEnabled, isDiskCacheEnabled };
