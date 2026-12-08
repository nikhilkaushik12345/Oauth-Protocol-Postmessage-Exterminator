'use strict';
// Call Graph: who calls whom, including wrappers, aliases, framework
// wrappers and dynamic import(). Callee resolution is recorded honestly:
// EXACTLY_RESOLVED (a function found in this file), PARTIALLY_RESOLVED
// (a method on an object whose shape is partly known, a dynamic import
// with a resolvable specifier, a wrapper call whose handler arg is known)
// or UNKNOWN (no definition in scope — never guessed).
const traverse = require('@babel/traverse').default;
const { locOf, snippetOf } = require('../parser');
const { collectFunctions, exprStr } = require('../discovery');
const { resolveString } = require('./strings');
const { astIdOf } = require('./ast');

const BUILTINS = new Set([
  'fetch', 'eval', 'setTimeout', 'setInterval', 'setImmediate', 'queueMicrotask',
  'requestAnimationFrame', 'addEventListener', 'removeEventListener', 'postMessage',
  'console', 'JSON', 'Object', 'Array', 'Promise', 'RegExp', 'URL', 'URLSearchParams',
]);

// Functions whose body registers a message listener with a parameter.
// v10: aligned with discovery.js's v9 call-site fix — each wrapper is
// recorded with the INDEX of its callback parameter and, when the event
// type is itself a parameter, the index of that type parameter:
//   { callbackParam, callbackIndex, typeParam, typeIndex, typeLiteral }
// A generic helper such as React DOM's ensureListeningTo(target, type,
// handler) — whose body calls addEventListener(type, handler) — is a
// wrapper ONLY for call sites passing the literal 'message' as the
// type; every other call site is not a message registration, and the
// callback is taken at callbackIndex, not always arguments[0]. The
// pre-v10 shape recorded only the callback param NAME, which made
// every call to such a helper a phantom registration.
function findWrappers(ast) {
  const wrappers = new Map();
  const findCalls = (body, paramNames) => {
    const found = [];
    const walk = (node) => {
      if (!node || typeof node.type !== 'string') return;
      if (node.type === 'CallExpression' && node.callee && node.callee.type === 'MemberExpression') {
        const prop = node.callee.property && (node.callee.property.name || node.callee.property.value);
        if (prop === 'addEventListener' && node.arguments[1] && node.arguments[1].type === 'Identifier' && paramNames.includes(node.arguments[1].name)) {
          const typeArg = node.arguments[0];
          const rec = {
            callbackParam: node.arguments[1].name,
            callbackIndex: paramNames.indexOf(node.arguments[1].name),
            typeParam: null, typeIndex: null, typeLiteral: null,
          };
          if (typeArg && typeArg.type === 'StringLiteral' && typeArg.value === 'message') {
            rec.typeLiteral = 'message';
            found.push(rec);
          } else if (typeArg && typeArg.type === 'Identifier' && paramNames.includes(typeArg.name)) {
            rec.typeParam = typeArg.name;
            rec.typeIndex = paramNames.indexOf(typeArg.name);
            found.push(rec);
          }
        }
      }
      for (const k of Object.keys(node)) {
        if (k === 'loc' || k === 'start' || k === 'end') continue;
        const v = node[k];
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v.type === 'string') walk(v);
      }
    };
    if (body) walk(body);
    return found;
  };
  traverse(ast, {
    FunctionDeclaration(p) {
      const name = p.node.id && p.node.id.name;
      if (!name) return;
      for (const rec of findCalls(p.node.body, (p.node.params || []).map((pr) => pr.name).filter(Boolean))) wrappers.set(name, rec);
    },
    VariableDeclarator(p) {
      const n = p.node;
      if (n.id && n.id.type === 'Identifier' && n.init && (n.init.type === 'FunctionExpression' || n.init.type === 'ArrowFunctionExpression')) {
        for (const rec of findCalls(n.init.body, (n.init.params || []).map((pr) => pr.name).filter(Boolean))) wrappers.set(n.id.name, rec);
      }
    },
    ClassMethod(p) {
      const mName = p.node.key && (p.node.key.name || p.node.key.value);
      if (!mName) return;
      for (const rec of findCalls(p.node.body, (p.node.params || []).map((pr) => pr.name).filter(Boolean))) wrappers.set(mName, rec);
    },
    ObjectMethod(p) {
      const mName = p.node.key && (p.node.key.name || p.node.key.value);
      if (!mName) return;
      for (const rec of findCalls(p.node.body, (p.node.params || []).map((pr) => pr.name).filter(Boolean))) wrappers.set(mName, rec);
    },
  });
  return wrappers;
}

// Aliased postMessage / addEventListener: const pm = window.parent.postMessage
function findAliases(ast) {
  const pmAliases = new Map();
  const aelAliases = new Map();
  traverse(ast, {
    VariableDeclarator(p) {
      const n = p.node;
      if (n.id && n.id.type === 'Identifier' && n.init && n.init.type === 'MemberExpression') {
        const prop = n.init.property && (n.init.property.name || n.init.property.value);
        if (prop === 'postMessage') pmAliases.set(n.id.name, exprStr(n.init.object));
        if (prop === 'addEventListener') aelAliases.set(n.id.name, exprStr(n.init.object));
      }
      if (n.id && n.id.type === 'ObjectPattern' && n.init) {
        const objStr = exprStr(n.init);
        for (const pr of n.id.properties || []) {
          if (pr.type !== 'ObjectProperty') continue;
          const key = pr.key && (pr.key.name || pr.key.value);
          if (key === 'addEventListener' && pr.value && pr.value.type === 'Identifier') aelAliases.set(pr.value.name, objStr);
          if (key === 'postMessage' && pr.value && pr.value.type === 'Identifier') pmAliases.set(pr.value.name, objStr);
        }
      }
    },
  });
  return { pmAliases, aelAliases };
}

function fnIdOf(hash, name, node) {
  return `fn:${hash.slice(0, 12)}:${name}:${node && typeof node.start === 'number' ? node.start : '?'}`;
}

// Build the call graph. Returns { functions, callSites, nodes, edges }:
//   functions: [{ id, name, kind, loc, node }] (node kept for CFG building;
//     stripped by the caller before serialising)
//   callSites: [{ id, callee, calleeKind, resolution, loc, snippet, callerFn }]
function buildCallGraph(ast, content, hash, consts) {
  const fns = collectFunctions(ast);
  const wrappers = findWrappers(ast);
  const { pmAliases } = findAliases(ast);
  const functions = [];
  const fnByName = new Map();
  for (const [name, info] of fns.entries()) {
    const id = fnIdOf(hash, name, info.node);
    fnByName.set(name, id);
    functions.push({ id, name, kind: info.kind, loc: locOf(info.node), wrappedBy: info.wrappedBy || null, node: info.node });
  }
  const nodes = [];
  const edges = [];
  const callSites = [];
  const addNode = (n) => { nodes.push(n); return n.id; };
  const addEdge = (from, to, kind, detail) => edges.push({ from, to, kind, ...(detail ? { detail } : {}) });
  for (const f of functions) addNode({ id: f.id, kind: 'function', label: f.name, fnKind: f.kind, loc: f.loc, ...(f.wrappedBy ? { wrappedBy: f.wrappedBy } : {}) });

  const resolveCallee = (node) => {
    const callee = node.callee;
    if (!callee) return { kind: 'unknown', name: '?', resolution: 'UNKNOWN' };
    if (callee.type === 'Identifier') {
      // A registration wrapper is a wrapper FIRST: the function exists
      // in this file (fnByName), but the call's meaning is a listener
      // registration, not a plain call. targetId is kept so the `calls`
      // edge to the helper body still fires.
      if (wrappers.has(callee.name)) {
        const rec = wrappers.get(callee.name);
        const out = { kind: 'wrapper', name: callee.name, wrapper: rec, resolution: 'PARTIALLY_RESOLVED', detail: rec.typeLiteral === 'message' ? `registration wrapper (callback param ${rec.callbackParam} at index ${rec.callbackIndex})` : `registration wrapper (callback param ${rec.callbackParam} at index ${rec.callbackIndex}, type param ${rec.typeParam} at index ${rec.typeIndex} — only a 'message' call site registers)` };
        if (fnByName.has(callee.name)) out.targetId = fnByName.get(callee.name);
        return out;
      }
      if (fnByName.has(callee.name)) return { kind: 'function', name: callee.name, targetId: fnByName.get(callee.name), resolution: 'EXACTLY_RESOLVED' };
      if (pmAliases.has(callee.name)) return { kind: 'postMessage-alias', name: callee.name, targetWindow: pmAliases.get(callee.name), resolution: 'EXACTLY_RESOLVED' };
      if (BUILTINS.has(callee.name)) return { kind: 'builtin', name: callee.name, resolution: 'EXACTLY_RESOLVED' };
      return { kind: 'unknown', name: callee.name, resolution: 'UNKNOWN' };
    }
    if (callee.type === 'MemberExpression') {
      const full = exprStr(callee);
      const last = full.split('.').pop();
      const prop = callee.property && (callee.property.name || callee.property.value);
      if (prop === 'postMessage') return { kind: 'postMessage', name: full, targetWindow: exprStr(callee.object), resolution: 'EXACTLY_RESOLVED' };
      if (prop === 'addEventListener') return { kind: 'addEventListener', name: full, resolution: 'EXACTLY_RESOLVED' };
      // Wrapper methods first, for the same shadowing reason as above.
      if (wrappers.has(prop)) {
        const rec = wrappers.get(prop);
        const out = { kind: 'wrapper', name: prop, wrapper: rec, resolution: 'PARTIALLY_RESOLVED', detail: rec.typeLiteral === 'message' ? `registration wrapper method ${full} (callback param ${rec.callbackParam} at index ${rec.callbackIndex})` : `registration wrapper method ${full} (callback param ${rec.callbackParam} at index ${rec.callbackIndex}, type param ${rec.typeParam} at index ${rec.typeIndex} — only a 'message' call site registers)` };
        if (fnByName.has(full)) out.targetId = fnByName.get(full);
        else if (fnByName.has(last)) out.targetId = fnByName.get(last);
        return out;
      }
      if (fnByName.has(full)) return { kind: 'function', name: full, targetId: fnByName.get(full), resolution: 'EXACTLY_RESOLVED' };
      if (fnByName.has(last)) return { kind: 'function', name: last, targetId: fnByName.get(last), resolution: 'PARTIALLY_RESOLVED', detail: `matched by method name on ${full}` };
      return { kind: 'method', name: full, resolution: 'PARTIALLY_RESOLVED', detail: 'method on an object whose definition is not in this file' };
    }
    if (callee.type === 'Import') {
      const spec = node.arguments && node.arguments[0] ? resolveString(node.arguments[0], consts) : { value: null, resolution: 'UNKNOWN' };
      return { kind: 'dynamic-import', name: spec.value || exprStr(node.arguments[0]), resolution: spec.value !== null ? 'PARTIALLY_RESOLVED' : 'UNKNOWN', detail: spec.value !== null ? `dynamic import of ${spec.value}` : 'dynamic import with unresolvable specifier' };
    }
    return { kind: 'unknown', name: exprStr(callee).slice(0, 60), resolution: 'UNKNOWN' };
  };

  traverse(ast, {
    CallExpression(p) {
      const node = p.node;
      const fnParent = p.getFunctionParent();
      const callerName = fnParent && fnParent.node
        ? (fnParent.node.id && fnParent.node.id.name) || (fnParent.node.key && (fnParent.node.key.name || fnParent.node.key.value)) || 'anonymous'
        : '<top-level>';
      const callerId = fnParent && fnParent.node ? fnIdOf(hash, callerName, fnParent.node) : `fn:${hash.slice(0, 12)}:<top-level>`;
      const r = resolveCallee(node);
      const id = `call:${hash.slice(0, 12)}:${node.start}`;
      const site = {
        id, callee: r.name, calleeKind: r.kind, resolution: r.resolution,
        loc: locOf(node), snippet: snippetOf(content, node, 160), callerFn: callerName,
        start: node.start, end: node.end,
        astId: astIdOf(hash, node),
        ...(r.detail ? { detail: r.detail } : {}),
        ...(r.targetId ? { targetId: r.targetId } : {}),
        ...(r.targetWindow ? { targetWindow: r.targetWindow } : {}),
      };
      callSites.push(site);
      addNode({ id, kind: 'call-site', label: r.name, calleeKind: r.kind, resolution: r.resolution, loc: site.loc, snippet: site.snippet });
      if (fnByName.has(callerName)) addEdge(fnByName.get(callerName), id, 'contains');
      else if (callerName === '<top-level>') addEdge(`fn:${hash.slice(0, 12)}:<top-level>`, id, 'contains');
      if (r.targetId) addEdge(id, r.targetId, 'calls', r.resolution);
      // Wrapper call with a function argument: the handler is registered
      // — but ONLY when the call site passes the literal 'message' as
      // the type (when the wrapper takes a type parameter), and the
      // callback is taken at the recorded callbackIndex, not always
      // arguments[0]. A call site passing another type ('click', ...)
      // registers nothing; the site still records the wrapper facts
      // (typeMatched false) so the non-registration is explicit.
      if (r.kind === 'wrapper' && r.wrapper) {
        const rec = r.wrapper;
        let typeMatched = true;
        if (rec.typeIndex != null) {
          const typeArg = node.arguments[rec.typeIndex];
          typeMatched = !!(typeArg && typeArg.type === 'StringLiteral' && typeArg.value === 'message');
        }
        site.wrapper = {
          name: r.name, callbackParam: rec.callbackParam, callbackIndex: rec.callbackIndex,
          typeParam: rec.typeParam, typeIndex: rec.typeIndex, typeLiteral: rec.typeLiteral,
          typeMatched,
        };
        if (typeMatched) {
          const handlerArg = node.arguments[rec.callbackIndex];
          if (handlerArg && (handlerArg.type === 'FunctionExpression' || handlerArg.type === 'ArrowFunctionExpression' || handlerArg.type === 'Identifier')) {
            const hName = handlerArg.type === 'Identifier' ? handlerArg.name : 'anonymous';
            addEdge(id, fnByName.get(hName) || `unknown:${hash.slice(0, 12)}:${hName}`, 'registers', 'wrapper call registers handler');
          }
        }
      }
    },
    ImportExpression(p) {
      const node = p.node;
      const spec = node.source ? resolveString(node.source, consts) : { value: null, resolution: 'UNKNOWN' };
      const id = `call:${hash.slice(0, 12)}:${node.start}`;
      callSites.push({
        id, callee: spec.value || 'import()', calleeKind: 'dynamic-import',
        resolution: spec.value !== null ? 'PARTIALLY_RESOLVED' : 'UNKNOWN',
        loc: locOf(node), snippet: snippetOf(content, node, 160), callerFn: '<top-level>',
        start: node.start, end: node.end,
        astId: astIdOf(hash, node),
        detail: spec.value !== null ? `dynamic import of ${spec.value}` : 'dynamic import with unresolvable specifier',
      });
      addNode({ id, kind: 'call-site', label: spec.value || 'import()', calleeKind: 'dynamic-import', resolution: spec.value !== null ? 'PARTIALLY_RESOLVED' : 'UNKNOWN', loc: locOf(node) });
    },
  });
  return { functions, callSites, nodes, edges, fnByName, wrappers };
}

module.exports = { buildCallGraph, findWrappers, findAliases, fnIdOf };
