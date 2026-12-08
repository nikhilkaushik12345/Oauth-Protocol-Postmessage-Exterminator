'use strict';
// v14 — scoped taint: trace the code / access token through EVERY scope it
// passes through, and every postMessage listener attached along the way.
//
// Scope = function scope, closure scope, module scope, window/frame
// scope, popup/opener scope, iframe scope, worker / service-worker
// scope, storage scope, network scope. For EACH hop the record says:
// which scope, which listener is attached in that scope, what it
// receives, whether it validates origin, and whether the token/code
// reaches a sink there.
//
// Evidence rule (never invent a hop): a hop is recorded only when the
// AST + the deterministic taint result together evidence it — a tainted
// variable passed as an argument to a named local function, a tainted
// variable referenced inside a nested function, a postMessage send whose
// target window the discoverer classified, a storage set/get on the
// same key, a network sink carrying taint labels, a Worker /
// service-worker post with a statically resolved target file, an
// import-call to a resolved module. Anything unobserved is a gap
// (UNKNOWN), never a guessed link. Cross-file storage / channel /
// postMessage chains reuse src/crosswindow.js (same-key / same-channel /
// same-port evidence), they are not re-derived here.
//
// Usage: node src/index.js scoped-taint <dir-or-file> [--json]
//   analyzeScopedTaint({ dir }) / analyzeScopedTaint({ file })
const fs = require('fs');
const path = require('path');
const traverse = require('@babel/traverse').default;
const { parseSource, locOf } = require('./parser');
const { exprStr } = require('./discovery');
const { analyzeSource } = require('./analyze');
const { walk } = require('./dataflow');

const SCOPES = ['module', 'function', 'closure', 'window', 'popup', 'iframe', 'worker', 'service-worker', 'storage', 'network'];
const NETWORK_SINKS = new Set(['fetch', 'xhr-send', 'sendBeacon', 'websocket']);
const STORAGE_SINKS = new Set(['localStorage', 'sessionStorage']);
// Bare-identifier calls that are platform builtins, never user functions.
const BUILTIN_CALLS = new Set(['fetch', 'setTimeout', 'setInterval', 'queueMicrotask', 'requestAnimationFrame', 'eval', 'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'encodeURI', 'encodeURIComponent', 'decodeURI', 'decodeURIComponent', 'alert', 'console', 'require', 'setImmediate', 'clearTimeout', 'clearInterval']);

function fmtLoc(file, loc) {
  if (!loc || !loc.start) return `${file}:?:?`;
  return `${file}:${loc.start.line}:${loc.start.column}`;
}

function locKey(loc) {
  if (!loc || !loc.start) return null;
  return `${loc.start.line}:${loc.start.column}`;
}

function containsLoc(range, loc) {
  if (!range || !loc || !loc.start) return false;
  const s = range.start;
  const e = range.end;
  const p = loc.start;
  if (p.line < s.line || p.line > e.line) return false;
  if (p.line === s.line && p.column < s.column) return false;
  if (e && p.line === e.line && p.column > e.column) return false;
  return true;
}

// Function ranges in one file, with nesting depth. A function nested
// inside another function is a closure scope; a top-level function is
// a function scope; anything outside all functions is module scope.
function collectFunctionRanges(ast) {
  const ranges = [];
  if (!ast) return ranges;
  traverse(ast, {
    Function(fnPath) {
      const node = fnPath.node;
      if (!node.loc) return;
      let depth = 0;
      let p = fnPath.parentPath;
      while (p) {
        if (p.isFunction()) depth += 1;
        p = p.parentPath;
      }
      let name = node.id ? node.id.name : null;
      if (!name) {
        const parent = fnPath.parent;
        if (parent && parent.type === 'VariableDeclarator' && parent.id && parent.id.type === 'Identifier') name = parent.id.name;
        else if (parent && parent.type === 'AssignmentExpression' && parent.left && parent.left.type === 'Identifier') name = parent.left.name;
        else if (parent && (parent.type === 'ObjectProperty' || parent.type === 'ObjectMethod') && parent.key) name = parent.key.name || parent.key.value || null;
        else if (parent && parent.type === 'ClassMethod' && parent.key) name = parent.key.name || parent.key.value || null;
      }
      ranges.push({
        name: name || '<anonymous>',
        kind: depth === 0 ? 'function' : 'closure',
        depth,
        start: { line: node.loc.start.line, column: node.loc.start.column },
        end: node.loc.end ? { line: node.loc.end.line, column: node.loc.end.column } : null,
      });
    },
  });
  return ranges;
}

// Innermost enclosing scope for a location: 'module' at top level,
// 'function:<name>' / 'closure:<name>' inside a function.
function scopeAt(ranges, loc) {
  let best = null;
  for (const r of ranges) {
    if (containsLoc(r, loc)) {
      if (!best || r.depth > best.depth) best = r;
    }
  }
  if (!best) return 'module';
  return `${best.kind}:${best.name}`;
}

// Identifiers in an argument expression, NOT descending into nested
// functions: identifiers inside a callback body are captured, not
// passed — counting them as call arguments would mint a spurious
// call-arg hop for every callback that uses a tainted var.
function collectArgIdents(node, out) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') return;
  if (node.type === 'Identifier') { out.push(node.name); return; }
  // An object key is not a value: {code: code} passes `code` once, not twice.
  if (node.type === 'ObjectProperty') { collectArgIdents(node.value, out); return; }
  // A member property name is not a value: a.b passes `a`, not `b`.
  if (node.type === 'MemberExpression') {
    collectArgIdents(node.object, out);
    if (node.computed) collectArgIdents(node.property, out);
    return;
  }
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'start' || k === 'end') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach((c) => collectArgIdents(c, out));
    else if (v && typeof v.type === 'string') collectArgIdents(v, out);
  }
}

// Collect per-file AST facts needed for scope transitions: call sites,
// Worker / service-worker construction + posts, storage set/get, and
// identifier references inside each closure.
function collectFileFacts(ast, content) {
  const facts = {
    calls: [], // {callee, calleeObj, argIdents, argExprs, location}
    workers: [], // {varName, target, resolved, location}
    workerPosts: [], // {varName, argIdents, location}
    swRegisters: [], // {target, resolved, location}
    swPosts: [], // {kind: 'controller'|'active-var', argIdents, location}
    storageSets: [], // {storage, key, argIdents, location}
    storageGets: [], // {storage, key, location}
    closureRefs: [], // {scope, name, refs: [ident], location}
  };
  if (!ast) return facts;
  const ranges = collectFunctionRanges(ast);
  traverse(ast, {
    CallExpression(p) {
      const n = p.node;
      const calleeStr = exprStr(n.callee);
      const loc = locOf(n);
      const argIdents = [];
      const argExprs = [];
      for (const a of n.arguments || []) {
        argExprs.push(exprStr(a));
        if (a.type === 'Identifier') argIdents.push(a.name);
        else collectArgIdents(a, argIdents);
      }
      const prop = n.callee && n.callee.type === 'MemberExpression'
        ? (n.callee.property && (n.callee.property.name || n.callee.property.value)) : null;
      const objStr = n.callee && n.callee.type === 'MemberExpression' ? exprStr(n.callee.object) : '';
      if (prop === 'postMessage' && /serviceWorker/.test(objStr)) {
        facts.swPosts.push({ kind: /controller/.test(objStr) ? 'controller' : 'service-worker', argIdents, location: loc });
      } else if (prop === 'register' && /serviceWorker/.test(objStr)) {
        const target = n.arguments[0] && n.arguments[0].type === 'StringLiteral' ? n.arguments[0].value : null;
        facts.swRegisters.push({ target, resolved: null, location: loc });
      } else if (prop === 'setItem' && /^(localStorage|sessionStorage)$/.test(objStr)) {
        const key = n.arguments[0] && n.arguments[0].type === 'StringLiteral' ? n.arguments[0].value : null;
        facts.storageSets.push({ storage: objStr, key, argIdents, location: loc });
      } else if (prop === 'getItem' && /^(localStorage|sessionStorage)$/.test(objStr)) {
        const key = n.arguments[0] && n.arguments[0].type === 'StringLiteral' ? n.arguments[0].value : null;
        facts.storageGets.push({ storage: objStr, key, location: loc });
      } else if (prop === 'postMessage') {
        // Worker post: object is a bare identifier bound to new Worker().
        if (/^[A-Za-z_$][\w$]*$/.test(objStr)) facts.workerPosts.push({ varName: objStr, argIdents, location: loc });
        facts.calls.push({ callee: calleeStr, calleeObj: objStr, argIdents, argExprs, location: loc });
      } else {
        facts.calls.push({ callee: calleeStr, calleeObj: objStr, argIdents, argExprs, location: loc });
      }
    },
    NewExpression(p) {
      const n = p.node;
      if (n.callee && n.callee.type === 'Identifier' && n.callee.name === 'Worker') {
        const target = n.arguments[0] && n.arguments[0].type === 'StringLiteral' ? n.arguments[0].value : null;
        let varName = null;
        const parent = p.parent;
        if (parent && parent.type === 'VariableDeclarator' && parent.id && parent.id.type === 'Identifier') varName = parent.id.name;
        facts.workers.push({ varName, target, resolved: null, location: locOf(n) });
      }
    },
  });
  // Closure references: identifiers used inside each closure range that
  // are not declared inside it (params / local declarators excluded).
  for (const r of ranges) {
    if (r.kind !== 'closure') continue;
    // Re-walk the AST and collect identifiers whose location falls inside
    // this closure range; locals are filtered by a second pass over the
    // same range's declarations (cheap on fixture-scale files).
    const refs = new Set();
    const locals = new Set();
    walk(ast, (n) => {
      if (!n || !n.loc) return;
      const inside = n.loc.start.line >= r.start.line && (!r.end || n.loc.start.line <= r.end.line);
      if (!inside) return;
      if (n.type === 'Identifier') refs.add(n.name);
      if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier') locals.add(n.id.name);
    });
    // Function params of the closure itself are locals too.
    const params = new Set();
    walk(ast, (n) => {
      if (!n || !n.loc) return;
      if ((n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression')
        && n.loc.start.line === r.start.line && n.loc.start.column === r.start.column) {
        for (const prm of n.params || []) {
          if (prm.type === 'Identifier') params.add(prm.name);
          walk(prm, (sub) => { if (sub && sub.type === 'Identifier') params.add(sub.name); });
        }
      }
    });
    for (const l of locals) refs.delete(l);
    for (const prm of params) refs.delete(prm);
    refs.delete(r.name === '<anonymous>' ? '' : r.name);
    facts.closureRefs.push({ scope: `closure:${r.name}`, refs: [...refs].sort(), location: { start: r.start, end: r.end } });
  }
  return facts;
}

function resolveRelative(fromFile, target, files) {
  if (!target || !target.startsWith('.')) return null;
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), target));
  const candidates = [base, `${base}.js`, `${base}.mjs`, `${base}.cjs`, `${base}.jsx`, `${base}.ts`, `${base}.tsx`, path.posix.join(base, 'index.js'), path.posix.join(base, 'index.jsx'), path.posix.join(base, 'index.ts'), path.posix.join(base, 'index.tsx')];
  for (const c of candidates) if (files.includes(c)) return c;
  return null;
}

// Onward sinks inside an imported callee: postMessage / fetch calls in
// the callee function whose arguments reference the callee's parameters.
// Evidence is the import edge + the param-name match + the callee file's
// own sender record — the flow is cross-file, so the hop is
// PARTIALLY_RESOLVED (intra-file taint cannot see across the import),
// never CONFIRMED and never invented when the param is not referenced.
function calleeOnwardSinks(calleePf, calleeName) {
  const out = [];
  if (!calleePf || !calleePf.ast) return out;
  let fnNode = null;
  let fnRange = null;
  walk(calleePf.ast, (n) => {
    if (fnNode) return;
    if (n.type === 'FunctionDeclaration' && n.id && n.id.name === calleeName) fnNode = n;
    if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier' && n.id.name === calleeName
      && n.init && (n.init.type === 'ArrowFunctionExpression' || n.init.type === 'FunctionExpression')) fnNode = n.init;
  });
  if (!fnNode) return out;
  fnRange = { start: { line: fnNode.loc.start.line, column: fnNode.loc.start.column }, end: fnNode.loc.end ? { line: fnNode.loc.end.line, column: fnNode.loc.end.column } : null };
  const params = new Set();
  for (const p of fnNode.params || []) {
    if (p.type === 'Identifier') params.add(p.name);
    else walk(p, (sub) => { if (sub && sub.type === 'Identifier') params.add(sub.name); });
  }
  if (!params.size) return out;
  const senders = calleePf.result ? calleePf.result.senders || [] : [];
  walk(fnNode, (n) => {
    if (!n || n.type !== 'CallExpression' || !n.callee || n.callee.type !== 'MemberExpression') return;
    const prop = n.callee.property && (n.callee.property.name || n.callee.property.value);
    const objStr = exprStr(n.callee.object);
    const argIdents = [];
    for (const a of n.arguments || []) collectArgIdents(a, argIdents);
    const hits = [...new Set(argIdents.filter((v) => params.has(v)))];
    if (!hits.length) return;
    const loc = locOf(n);
    if (prop === 'postMessage') {
      const sender = senders.find((s) => s.location && loc && JSON.stringify(s.location) === JSON.stringify(loc));
      out.push({ mechanism: 'postMessage', toScope: sender ? targetWindowScope(sender.targetWindow && sender.targetWindow.classification) : 'window:unknown', location: loc, paramHits: hits, targetOrigin: sender ? sender.targetOrigin : null });
    } else if (prop === 'fetch') {
      out.push({ mechanism: 'fetch', toScope: 'network', location: loc, paramHits: hits, targetOrigin: null });
    }
  });
  // Bare fetch(...) calls inside the callee.
  walk(fnNode, (n) => {
    if (!n || n.type !== 'CallExpression' || !n.callee || n.callee.type !== 'Identifier' || n.callee.name !== 'fetch') return;
    const argIdents = [];
    for (const a of n.arguments || []) collectArgIdents(a, argIdents);
    const hits = [...new Set(argIdents.filter((v) => params.has(v)))];
    if (!hits.length) return;
    out.push({ mechanism: 'fetch', toScope: 'network', location: locOf(n), paramHits: hits, targetOrigin: null });
  });
  return out;
}

function targetWindowScope(classification) {
  switch (classification) {
    case 'opener': return 'popup';
    case 'frame': return 'iframe';
    case 'parent': return 'window:parent';
    case 'top': return 'window:top';
    case 'window': return 'window';
    case 'event-source': return 'window:event-source';
    case 'message-bus': return 'window:bus';
    default: return 'window:unknown';
  }
}

function analyzeScopedTaint({ dir = null, file = null } = {}) {
  let files = [];
  let absDir = null;
  if (file) {
    absDir = path.resolve(path.dirname(file));
    files = [path.basename(file)];
  } else if (dir) {
    absDir = path.resolve(dir);
    const walkDir = (d, rel) => {
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
        const abs = path.join(d, entry.name);
        const r = rel ? `${rel}/${entry.name}` : entry.name;
        if (entry.isDirectory()) walkDir(abs, r);
        else if (/\.(m?js|jsx|ts|tsx)$/.test(entry.name) && !/\.map$/.test(entry.name)) files.push(r);
      }
    };
    walkDir(absDir, '');
    files.sort();
  } else {
    throw new Error('scoped-taint: pass { dir } or { file }');
  }

  const perFile = new Map(); // rel -> {content, ast, result, ranges, facts, role}
  for (const rel of files) {
    let content = null;
    let ast = null;
    let result = null;
    try {
      content = fs.readFileSync(path.join(absDir, rel), 'utf8');
      const parsed = parseSource({ content, filePath: rel });
      ast = parsed.ast;
      result = analyzeSource({ content, filePath: rel });
    } catch (e) {
      perFile.set(rel, { content, ast, result, ranges: [], facts: collectFileFacts(null), role: 'module', error: String(e.message || e) });
      continue;
    }
    perFile.set(rel, { content, ast, result, ranges: collectFunctionRanges(ast), facts: collectFileFacts(ast, content), role: 'module' });
  }

  // File roles: Worker / service-worker entry points (statically
  // resolved construction / registration targets).
  const gaps = [];
  for (const [rel, pf] of perFile.entries()) {
    for (const w of pf.facts.workers) {
      if (w.target) {
        const resolved = resolveRelative(rel, w.target, files);
        w.resolved = resolved;
        if (resolved) {
          const target = perFile.get(resolved);
          if (target) target.role = 'worker';
        } else {
          gaps.push({ kind: 'worker-target-unresolved', file: rel, loc: fmtLoc(rel, w.location), reason: `new Worker('${w.target}') does not resolve to a file in this project — the worker scope is UNKNOWN` });
        }
      } else {
        gaps.push({ kind: 'worker-target-dynamic', file: rel, loc: fmtLoc(rel, w.location), reason: 'new Worker() with a non-literal target — the worker scope is UNKNOWN' });
      }
    }
    for (const s of pf.facts.swRegisters) {
      if (s.target) {
        const resolved = resolveRelative(rel, s.target, files);
        s.resolved = resolved;
        if (resolved) {
          const target = perFile.get(resolved);
          if (target) target.role = 'service-worker';
        } else {
          gaps.push({ kind: 'sw-target-unresolved', file: rel, loc: fmtLoc(rel, s.location), reason: `serviceWorker.register('${s.target}') does not resolve to a file in this project — the service-worker scope is UNKNOWN` });
        }
      } else {
        gaps.push({ kind: 'sw-target-dynamic', file: rel, loc: fmtLoc(rel, s.location), reason: 'serviceWorker.register() with a non-literal target — the service-worker scope is UNKNOWN' });
      }
    }
  }

  // Import edges (module scope): local name -> defining file, via the
  // module graph when it builds; on failure the edge is a gap, not a guess.
  let importsByFile = new Map();
  try {
    const { buildModuleGraph } = require('./modules');
    const graph = buildModuleGraph(absDir);
    importsByFile = graph.importsByFile || new Map();
  } catch (e) {
    gaps.push({ kind: 'module-graph-unavailable', file: null, loc: null, reason: `module graph failed: ${e.message} — import-call hops are UNKNOWN` });
  }
  const importTarget = (fromFile, localName) => {
    const abs = path.join(absDir, fromFile);
    const imps = importsByFile.get(abs);
    if (!imps || !imps.has(localName)) return null;
    const imp = imps.get(localName);
    return imp.fromFile ? path.relative(absDir, imp.fromFile) : null;
  };

  const hops = [];
  const seenHop = new Set();
  const addHop = (hop) => {
    const key = JSON.stringify([hop.fromScope, hop.toScope, hop.mechanism, hop.file, locKey(hop.location), (hop.labels || []).join(',')]);
    if (seenHop.has(key)) return;
    seenHop.add(key);
    hops.push(hop);
  };

  const listenerMap = [];
  const graphNodes = new Map();
  const graphEdges = [];
  const addNode = (id, node) => { if (!graphNodes.has(id)) graphNodes.set(id, { id, ...node }); };
  const addEdge = (from, to, mechanism) => {
    if (!graphEdges.some((e) => e.from === from && e.to === to && e.mechanism === mechanism)) graphEdges.push({ from, to, mechanism });
  };
  const scopeNodeId = (scope, f) => `scope:${scope}@${f}`;

  for (const [rel, pf] of perFile.entries()) {
    const { result, ranges, facts } = pf;
    if (!result || !result.taint) continue;
    const taint = result.taint;
    const taintedVars = new Set();
    for (const h of taint.hops || []) if (h.var) taintedVars.add(h.var);
    const labels = [...new Set((taint.sources || []).flatMap((s) => (s.label ? [s.label] : [])).concat((taint.leaks || []).flatMap((l) => l.labels || [])))];
    const fileScope = pf.role === 'worker' ? `worker:${rel}` : pf.role === 'service-worker' ? `service-worker:${rel}` : `module:${rel}`;
    addNode(scopeNodeId(fileScope, rel), { kind: 'scope', scope: fileScope, file: rel, label: fileScope });

    // ---- listener attachment map for this file ----
    const oaById = new Map((result.originAnalyses || []).map((o) => [o.listenerId, o]));
    for (const l of result.listeners || []) {
      const rawScope = pf.role === 'worker' ? `worker:${rel}` : pf.role === 'service-worker' ? `service-worker:${rel}` : scopeAt(ranges, l.registration && l.registration.location);
      const scope = rawScope === 'module' ? fileScope : rawScope;
      const oa = oaById.get(l.id);
      const receives = [...new Set((l.reads || []).map((r) => r.prop).filter(Boolean))];
      const srcLabels = [...new Set((taint.sources || []).filter((s) => s.listenerId === l.id).map((s) => s.label).filter(Boolean))];
      const sinksHere = (taint.sinks || []).filter((s) => (s.labels || []).some((x) => srcLabels.includes(x)));
      const reachesSink = sinksHere.length > 0;
      listenerMap.push({
        scope, file: rel, listenerId: l.id,
        receives, labels: srcLabels,
        validationState: oa ? oa.state : 'UNKNOWN',
        validationReason: oa ? (oa.reason || '') : 'no origin analysis for this listener',
        reachesSink,
        sinkKinds: [...new Set(sinksHere.map((s) => s.sink))],
        location: fmtLoc(rel, l.registration && l.registration.location),
      });
      addNode(`listener:${l.id}`, { kind: 'listener', scope, file: rel, label: `listener ${l.id}`, validationState: oa ? oa.state : 'UNKNOWN' });
      addEdge(`listener:${l.id}`, scopeNodeId(scope === 'module' ? fileScope : scope, rel), 'ATTACHED_IN');
      if (reachesSink) {
        for (const s of sinksHere) {
          const sinkId = `sink:${rel}:${locKey(s.location)}`;
          addNode(sinkId, { kind: 'sink', scope, file: rel, label: `sink ${s.sink}`, sink: s.sink });
          addEdge(scopeNodeId(scope === 'module' ? fileScope : scope, rel), sinkId, 'REACHES_SINK');
        }
      }
    }

    const scopeOf = (loc) => {
      if (pf.role === 'worker') return `worker:${rel}`;
      if (pf.role === 'service-worker') return `service-worker:${rel}`;
      const s = scopeAt(ranges, loc);
      return s === 'module' ? fileScope : s;
    };

    // ---- function-scope transitions: tainted var passed to a local fn ----
    const localFns = new Set();
    walk(pf.ast, (n) => {
      if (!n) return;
      if (n.type === 'FunctionDeclaration' && n.id) localFns.add(n.id.name);
      if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier' && n.init && (n.init.type === 'ArrowFunctionExpression' || n.init.type === 'FunctionExpression')) localFns.add(n.id.name);
    });
    for (const call of facts.calls) {
      // Only bare-identifier calls can be user-function calls.
      // Member calls (window.addEventListener, JSON.stringify,
      // obj.postMessage, ...) are platform APIs or sinks, handled by
      // the sink logic — they are never "unresolved callees".
      if (call.callee.includes('.')) continue;
      const calleeName = call.callee;
      const hitVars = [...new Set(call.argIdents.filter((v) => taintedVars.has(v)))];
      if (!hitVars.length) continue;
      const fromScope = scopeOf(call.location);
      if (localFns.has(calleeName)) {
        const hop = { fromScope, toScope: `function:${calleeName}`, mechanism: 'call-arg', labels: labels.length ? labels : hitVars, file: rel, location: call.location, loc: fmtLoc(rel, call.location), resolution: 'CONFIRMED', reason: `tainted var(s) ${hitVars.join(', ')} passed as argument to local function ${calleeName}()` };
        addHop(hop);
        addNode(scopeNodeId(`function:${calleeName}`, rel), { kind: 'scope', scope: `function:${calleeName}`, file: rel, label: `function:${calleeName}` });
        addEdge(scopeNodeId(fromScope === 'module' ? fileScope : fromScope, rel), scopeNodeId(`function:${calleeName}`, rel), 'call-arg');
      } else {
        const imported = importTarget(rel, calleeName);
        if (imported) {
          const hop = { fromScope, toScope: `module:${imported}`, mechanism: 'import-call', labels: hitVars, file: rel, location: call.location, loc: fmtLoc(rel, call.location), resolution: 'CONFIRMED', reason: `tainted var(s) ${hitVars.join(', ')} passed to imported ${calleeName}() from ${imported}` };
          addHop(hop);
          addNode(scopeNodeId(`module:${imported}`, imported), { kind: 'scope', scope: `module:${imported}`, file: imported, label: `module:${imported}` });
          addEdge(scopeNodeId(fromScope === 'module' ? fileScope : fromScope, rel), scopeNodeId(`module:${imported}`, imported), 'import-call');
          // Onward hop: the callee sinks its parameter in its own file
          // (intra-file taint cannot see across the import, so this hop
          // is PARTIALLY_RESOLVED — evidenced, not confirmed).
          for (const onward of calleeOnwardSinks(perFile.get(imported), calleeName)) {
            const onwardHop = {
              fromScope: `function:${calleeName}`, toScope: onward.toScope, mechanism: onward.mechanism,
              labels: onward.paramHits, file: imported, location: onward.location, loc: fmtLoc(imported, onward.location),
              resolution: 'PARTIALLY_RESOLVED',
              reason: `imported ${calleeName}() sinks its parameter (${onward.paramHits.join(', ')}) via ${onward.mechanism} in ${imported}${onward.targetOrigin ? ` (targetOrigin ${onward.targetOrigin.classification})` : ''} — cross-file param flow, evidenced by the import edge + param match`,
            };
            addHop(onwardHop);
            addNode(scopeNodeId(`function:${calleeName}`, imported), { kind: 'scope', scope: `function:${calleeName}`, file: imported, label: `function:${calleeName}` });
            addEdge(scopeNodeId(`module:${imported}`, imported), scopeNodeId(`function:${calleeName}`, imported), 'import-call');
          }
        } else if (!BUILTIN_CALLS.has(calleeName)) {
          gaps.push({ kind: 'callee-unresolved', file: rel, loc: fmtLoc(rel, call.location), reason: `tainted var(s) ${hitVars.join(', ')} passed to ${calleeName}() which resolves to no local or imported function — the receiving scope is UNKNOWN` });
        }
      }
    }

    // ---- closure-scope transitions: tainted var referenced in a closure ----
    for (const cr of facts.closureRefs) {
      const hitVars = cr.refs.filter((v) => taintedVars.has(v));
      if (!hitVars.length) continue;
      // fromScope is the scope ENCLOSING the closure (the closure's own
      // range contains its start point, so scopeAt would return the
      // closure itself — exclude the closure range when looking up).
      const enclosing = scopeAt(ranges.filter((r) => !(r.start.line === cr.location.start.line && r.start.column === cr.location.start.column)), cr.location);
      const fromScope = enclosing === 'module' ? fileScope : enclosing;
      const hop = { fromScope, toScope: cr.scope, mechanism: 'closure-capture', labels: hitVars, file: rel, location: cr.location, loc: fmtLoc(rel, cr.location), resolution: 'CONFIRMED', reason: `tainted var(s) ${hitVars.join(', ')} captured by ${cr.scope}` };
      addHop(hop);
      addNode(scopeNodeId(cr.scope, rel), { kind: 'scope', scope: cr.scope, file: rel, label: cr.scope });
      addEdge(scopeNodeId(hop.fromScope === 'module' ? fileScope : hop.fromScope, rel), scopeNodeId(cr.scope, rel), 'closure-capture');
    }

    // ---- window / popup / iframe / network / storage sinks ----
    // A postMessage that is really a worker / service-worker post is
    // covered by its dedicated hop below — the generic window hop would
    // double-count it as window:unknown.
    const dedicatedPostLocs = new Set([
      ...facts.workerPosts.map((w) => locKey(w.location)),
      ...facts.swPosts.map((s) => locKey(s.location)),
    ]);
    for (const sink of taint.sinks || []) {
      const sinkScope = scopeOf(sink.location);
      const sinkLabels = sink.labels || [];
      if (sink.sink === 'postMessage') {
        if (dedicatedPostLocs.has(locKey(sink.location))) continue;
        const sender = (result.senders || []).find((s) => s.location && sink.location && JSON.stringify(s.location) === JSON.stringify(sink.location));
        const toScope = sender ? targetWindowScope(sender.targetWindow && sender.targetWindow.classification) : 'window:unknown';
        const oa = (result.originAnalyses || []).find((o) => o.listenerId && (taint.sources || []).some((src) => src.listenerId === o.listenerId));
        const validated = oa && ['EXACT_ORIGIN_VALIDATION', 'ALLOWLIST_VALIDATION'].includes(oa.state)
          && sender && sender.targetOrigin && sender.targetOrigin.classification === 'STATIC';
        const hop = {
          fromScope: sinkScope, toScope, mechanism: 'postMessage', labels: sinkLabels,
          file: rel, location: sink.location, loc: fmtLoc(rel, sink.location),
          resolution: sender ? 'CONFIRMED' : 'PARTIALLY_RESOLVED',
          blocked: !!validated,
          reason: validated
            ? `postMessage carries tainted data to ${toScope} but the enclosing listener validates origin (${oa.state}) and the targetOrigin is static — the token stops at this boundary`
            : `tainted data posted to ${toScope} via postMessage (targetOrigin ${sender ? sender.targetOrigin.classification : 'unknown'})`,
        };
        addHop(hop);
        addNode(scopeNodeId(toScope, rel), { kind: 'scope', scope: toScope, file: rel, label: toScope });
        addEdge(scopeNodeId(sinkScope === 'module' ? fileScope : sinkScope, rel), scopeNodeId(toScope, rel), 'postMessage');
        if (!sender) gaps.push({ kind: 'sender-unmatched', file: rel, loc: fmtLoc(rel, sink.location), reason: 'tainted postMessage sink matches no discovered sender — the target window is UNKNOWN' });
      } else if (NETWORK_SINKS.has(sink.sink)) {
        const hop = { fromScope: sinkScope, toScope: 'network', mechanism: sink.sink, labels: sinkLabels, file: rel, location: sink.location, loc: fmtLoc(rel, sink.location), resolution: 'CONFIRMED', reason: `tainted data reaches network sink ${sink.sink}` };
        addHop(hop);
        addNode(scopeNodeId('network', rel), { kind: 'scope', scope: 'network', file: rel, label: 'network' });
        addEdge(scopeNodeId(sinkScope === 'module' ? fileScope : sinkScope, rel), scopeNodeId('network', rel), sink.sink);
      } else if (STORAGE_SINKS.has(sink.sink)) {
        const key = sink.storageKey || null;
        const hop = { fromScope: sinkScope, toScope: 'storage', mechanism: 'storage-write', labels: sinkLabels, file: rel, location: sink.location, loc: fmtLoc(rel, sink.location), storageKey: key, resolution: 'CONFIRMED', reason: `tainted data written to ${sink.sink}${key ? `['${key}']` : ''}` };
        addHop(hop);
        addNode(scopeNodeId('storage', rel), { kind: 'scope', scope: 'storage', file: rel, label: 'storage' });
        addEdge(scopeNodeId(sinkScope === 'module' ? fileScope : sinkScope, rel), scopeNodeId('storage', rel), 'storage-write');
      } else if (sink.sink === 'window.name') {
        const hop = { fromScope: sinkScope, toScope: 'window:name', mechanism: 'window.name-write', labels: sinkLabels, file: rel, location: sink.location, loc: fmtLoc(rel, sink.location), resolution: 'CONFIRMED', reason: 'tainted data written to window.name (survives navigation)' };
        addHop(hop);
        addNode(scopeNodeId('window:name', rel), { kind: 'scope', scope: 'window:name', file: rel, label: 'window:name' });
        addEdge(scopeNodeId(sinkScope === 'module' ? fileScope : sinkScope, rel), scopeNodeId('window:name', rel), 'window.name-write');
      } else if (sink.sink === 'broadcast-channel' || sink.sink === 'messagechannel') {
        const hop = { fromScope: sinkScope, toScope: 'window:channel', mechanism: sink.sink, labels: sinkLabels, file: rel, location: sink.location, loc: fmtLoc(rel, sink.location), resolution: 'CONFIRMED', reason: `tainted data posted to ${sink.sink}${sink.channel ? ` (${sink.channel})` : ''}` };
        addHop(hop);
        addNode(scopeNodeId('window:channel', rel), { kind: 'scope', scope: 'window:channel', file: rel, label: 'window:channel' });
        addEdge(scopeNodeId(sinkScope === 'module' ? fileScope : sinkScope, rel), scopeNodeId('window:channel', rel), sink.sink);
      }
    }

    // ---- storage reads: taint re-enters from storage scope ----
    for (const src of taint.sources || []) {
      if (src.kind !== 'storage-read') continue;
      const hop = { fromScope: 'storage', toScope: scopeOf(src.location), mechanism: 'storage-read', labels: src.label ? [src.label] : [], file: rel, location: src.location, loc: fmtLoc(rel, src.location), storageKey: src.key || null, resolution: 'CONFIRMED', reason: `tainted value read back from storage${src.key ? ` key '${src.key}'` : ''}` };
      addHop(hop);
      addNode(scopeNodeId('storage', rel), { kind: 'scope', scope: 'storage', file: rel, label: 'storage' });
      addEdge(scopeNodeId('storage', rel), scopeNodeId(hop.toScope === 'module' ? fileScope : hop.toScope, rel), 'storage-read');
    }

    // ---- worker posts: tainted var posted to a Worker ----
    const workerByVar = new Map(facts.workers.filter((w) => w.varName).map((w) => [w.varName, w]));
    for (const wp of facts.workerPosts) {
      const hitVars = wp.argIdents.filter((v) => taintedVars.has(v));
      if (!hitVars.length) continue;
      const w = workerByVar.get(wp.varName);
      const toScope = w && w.resolved ? `worker:${w.resolved}` : 'worker:unknown';
      const hop = { fromScope: scopeOf(wp.location), toScope, mechanism: 'worker-postMessage', labels: hitVars, file: rel, location: wp.location, loc: fmtLoc(rel, wp.location), resolution: w && w.resolved ? 'CONFIRMED' : 'PARTIALLY_RESOLVED', reason: w && w.resolved ? `tainted var(s) ${hitVars.join(', ')} posted to Worker ${w.resolved}` : `tainted var(s) ${hitVars.join(', ')} posted to Worker ${wp.varName} whose target file is unresolved` };
      addHop(hop);
      addNode(scopeNodeId(toScope, rel), { kind: 'scope', scope: toScope, file: rel, label: toScope });
      addEdge(scopeNodeId(hop.fromScope === 'module' ? fileScope : hop.fromScope, rel), scopeNodeId(toScope, rel), 'worker-postMessage');
    }

    // ---- service-worker posts ----
    for (const sp of facts.swPosts) {
      const hitVars = sp.argIdents.filter((v) => taintedVars.has(v));
      if (!hitVars.length) continue;
      const reg = facts.swRegisters[0];
      const toScope = reg && reg.resolved ? `service-worker:${reg.resolved}` : 'service-worker:unknown';
      const hop = { fromScope: scopeOf(sp.location), toScope, mechanism: 'service-worker-postMessage', labels: hitVars, file: rel, location: sp.location, loc: fmtLoc(rel, sp.location), resolution: reg && reg.resolved ? 'CONFIRMED' : 'PARTIALLY_RESOLVED', reason: reg && reg.resolved ? `tainted var(s) ${hitVars.join(', ')} posted to service worker ${reg.resolved}` : `tainted var(s) ${hitVars.join(', ')} posted to a service worker whose script file is unresolved` };
      addHop(hop);
      addNode(scopeNodeId(toScope, rel), { kind: 'scope', scope: toScope, file: rel, label: toScope });
      addEdge(scopeNodeId(hop.fromScope === 'module' ? fileScope : hop.fromScope, rel), scopeNodeId(toScope, rel), 'service-worker-postMessage');
    }
  }

  // ---- cross-file chains (storage / window.name / channels /
  // postMessage) from the existing stitcher, converted to scoped hops.
  // Only for small project dirs: a single file has no cross-file chain,
  // and a huge dir (e.g. fixtures/ itself) must not be project-scanned
  // for one file's scoped trace.
  const runCrossWindow = !file && files.length <= 50;
  if (runCrossWindow) {
  try {
    const { analyzeProject } = require('./project');
    const { analyzeCrossWindow } = require('./crosswindow');
    const project = analyzeProject(absDir);
    const cw = analyzeCrossWindow({ dir: absDir, project });
    for (const p of cw.paths || []) {
      const hopList = p.hops || [];
      for (let i = 0; i < hopList.length; i++) {
        const h = hopList[i];
        const prev = hopList[i - 1];
        let fromScope = 'module';
        let toScope = 'module';
        let mechanism = p.kind || 'cross-file';
        if (h.kind === 'storage-write') { fromScope = `module:${h.file}`; toScope = 'storage'; mechanism = 'storage-write'; }
        else if (h.kind === 'storage-read') { fromScope = 'storage'; toScope = `module:${h.file}`; mechanism = 'storage-read'; }
        else if (h.kind === 'window-name-write') { fromScope = `module:${h.file}`; toScope = 'window:name'; mechanism = 'window.name-write'; }
        else if (h.kind === 'window-name-read') { fromScope = 'window:name'; toScope = `module:${h.file}`; mechanism = 'window.name-read'; }
        else if (h.kind === 'channel-send') { fromScope = `module:${h.file}`; toScope = 'window:channel'; mechanism = 'channel-send'; }
        else if (h.kind === 'channel-receive') { fromScope = 'window:channel'; toScope = `module:${h.file}`; mechanism = 'channel-receive'; }
        else if (h.kind === 'postmessage-send') { fromScope = `module:${h.file}`; toScope = `window:${h.window || 'unknown'}`; mechanism = 'postMessage'; }
        else if (h.kind === 'postmessage-receive') { fromScope = `window:${prev && prev.window ? prev.window : 'unknown'}`; toScope = `module:${h.file}`; mechanism = 'postMessage-receive'; }
        else if (h.kind === 'sink') {
          // A cross-window 'sink' hop that duplicates an intra-file sink
          // hop (same file, same location, same target scope) is the
          // same hop seen twice — keep the intra-file one only.
          const dup = hops.some((x) => x.file === h.file && locKey(x.location) === locKey(h.location) && x.toScope === (h.sink === 'fetch' || NETWORK_SINKS.has(h.sink) ? 'network' : 'sink'));
          if (dup) continue;
          fromScope = `module:${h.file}`; toScope = h.sink === 'fetch' || NETWORK_SINKS.has(h.sink) ? 'network' : 'sink'; mechanism = `sink:${h.sink}`;
        }
        else continue;
        addHop({
          fromScope, toScope, mechanism, labels: h.labels || p.labels || [],
          file: h.file, location: h.location, loc: fmtLoc(h.file, h.location),
          resolution: p.resolution || 'CONFIRMED',
          reason: p.reason || `cross-file chain ${p.kind}`,
          verdict: p.verdict || null,
        });
      }
    }
    for (const c of cw.checkedNoPath || []) {
      gaps.push({ kind: 'checked-no-path', file: c.files ? c.files.join(', ') : null, loc: null, reason: c.reason || 'checked: no taint path' });
    }
  } catch (e) {
    gaps.push({ kind: 'crosswindow-unavailable', file: null, loc: null, reason: `cross-window stitching failed: ${e.message} — cross-file hops are UNKNOWN` });
  }
  }

  // Stable hop order (file, then line) and a scope node for both ends
  // of every hop — the per-file loop only adds the file-scope node up
  // front, so a hop out of a function scope would otherwise dangle.
  hops.sort((a, b) => {
    if (a.file !== b.file) return a.file < b.file ? -1 : 1;
    const al = (a.location && a.location.start && a.location.start.line) || 0;
    const bl = (b.location && b.location.start && b.location.start.line) || 0;
    return al - bl;
  });
  for (const h of hops) {
    addNode(scopeNodeId(h.fromScope, h.file), { kind: 'scope', scope: h.fromScope, file: h.file, label: h.fromScope });
    addNode(scopeNodeId(h.toScope, h.file), { kind: 'scope', scope: h.toScope, file: h.file, label: h.toScope });
    addEdge(scopeNodeId(h.fromScope, h.file), scopeNodeId(h.toScope, h.file), h.mechanism);
  }

  // ---- contained: taint present but no cross-scope hop at all ----
  const anyTaint = [...perFile.values()].some((pf) => pf.result && pf.result.taint && (pf.result.taint.sources || []).length);
  const contained = anyTaint && hops.length === 0;

  const scopes = [...new Set([...graphNodes.values()].filter((n) => n.kind === 'scope').map((n) => n.scope))].sort();
  const summary = {
    files: files.length,
    scopes: scopes.length,
    hops: hops.length,
    blockedHops: hops.filter((h) => h.blocked).length,
    leaks: hops.filter((h) => h.verdict === 'leak').length,
    gaps: gaps.length,
    contained,
    listeners: listenerMap.length,
  };
  return {
    target: { dir: absDir, files },
    scopes, hops, listenerMap, gaps, contained,
    graph: { nodes: [...graphNodes.values()], edges: graphEdges },
    summary,
  };
}

function formatScopedTaint(result) {
  const lines = [`Scoped taint: ${result.target.dir}`, `  files=${result.summary.files} scopes=${result.summary.scopes} hops=${result.summary.hops} blocked=${result.summary.blockedHops} listeners=${result.summary.listeners} gaps=${result.summary.gaps}${result.contained ? ' CONTAINED (taint present, no cross-scope hop)' : ''}`];
  for (const h of result.hops) {
    lines.push(`  ${h.blocked ? 'BLOCKED ' : ''}${h.fromScope} --[${h.mechanism}]--> ${h.toScope}  [${(h.labels || []).join(',')}] ${h.loc} (${h.resolution})`);
    lines.push(`    ${h.reason}`);
  }
  lines.push('  Listener attachment map (scope -> listeners):');
  for (const l of result.listenerMap) {
    lines.push(`  ${l.scope} @ ${l.file}: ${l.listenerId} receives [${l.receives.join(',')}] labels [${l.labels.join(',')}] validation=${l.validationState} reachesSink=${l.reachesSink}${l.sinkKinds.length ? ` sinks=[${l.sinkKinds.join(',')}]` : ''}`);
  }
  if (result.gaps.length) {
    lines.push('  Gaps (UNKNOWN, never invented):');
    for (const g of result.gaps) lines.push(`  ${g.kind} ${g.file || ''} ${g.loc || ''} — ${g.reason}`);
  }
  return lines.join('\n');
}

module.exports = { SCOPES, analyzeScopedTaint, formatScopedTaint, collectFunctionRanges, scopeAt };
