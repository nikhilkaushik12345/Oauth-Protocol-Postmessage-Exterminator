'use strict';
// Listener + sender discovery via AST, not string search.
const traverse = require('@babel/traverse').default;
const generate = require('@babel/generator').default;
const { locOf, snippetOf, parseSource } = require('./parser');
const { stableId, slug } = require('./ids');
const { analyseFramework } = require('./framework');

function exprStr(node) {
  try { return generate(node).code; } catch { return ''; }
}
function isMessageString(node) {
  return node && node.type === 'StringLiteral' && node.value === 'message';
}
// Collect resolvable functions: name -> {node, kind, className?}
// v8: identifier aliases are followed to a fixpoint (const handler =
// handleMessage registers under both names), array-literal elements are
// registered under name[index], and handlers assigned to an object
// property after creation (handlers.message = fn) or reassigned
// (handleMessage = guardedFn) register under the latest function value.
// A name whose value is never a function stays unregistered — UNKNOWN,
// never guessed.
// v17: optional 2nd arg `callSitesOut` (a Map) is filled with RAW call
// sites — every CallExpression whose callee is an Identifier, name ->
// [{ node, args }] — piggybacked on this traverse so callers that need
// call-site bindings (discover's Map.get case) pay no extra traversal.
// The caller filters the raw map to names actually in `fns`.
function collectFunctions(ast, callSitesOut = null) {
  const fns = new Map();
  const aliases = []; // [aliasName, targetName]
  const arrayVars = new Map(); // name -> elements array (AST nodes)
  const set = (name, entry) => { if (name) fns.set(name, entry); };
  traverse(ast, {
    CallExpression(p) {
      if (!callSitesOut) return;
      const n = p.node;
      if (n.callee && n.callee.type === 'Identifier') {
        if (!callSitesOut.has(n.callee.name)) callSitesOut.set(n.callee.name, []);
        callSitesOut.get(n.callee.name).push({ node: n, args: n.arguments || [] });
      }
    },
    FunctionDeclaration(p) {
      if (p.node.id) fns.set(p.node.id.name, { node: p.node, kind: 'function-declaration', path: p });
    },
    VariableDeclarator(p) {
      const n = p.node;
      if (!n.id || !n.init) return;
      if (n.id.type === 'Identifier' &&
        (n.init.type === 'FunctionExpression' || n.init.type === 'ArrowFunctionExpression')) {
        fns.set(n.id.name, { node: n.init, kind: 'variable-function', path: p });
      }
      // v17: const fn = new Function('event', '<body>') — the constructor
      // expression is registered under the variable name; resolveCallback
      // parses the string-literal body (never executes it) when the
      // identifier is used as a callback. A non-literal argument stays
      // UNKNOWN there — registration alone never resolves anything.
      if (n.id.type === 'Identifier' &&
        (n.init.type === 'NewExpression' || n.init.type === 'CallExpression') &&
        n.init.callee && n.init.callee.type === 'Identifier' && n.init.callee.name === 'Function') {
        fns.set(n.id.name, { node: n.init, kind: 'function-constructor-expr', path: p });
      }
      // v5: React-style wrappers — const h = useCallback(fn, deps) /
      // memo(fn) / forwardRef(fn). The first argument IS the handler, so
      // register it under the variable name; the wrapper itself is inert.
      if (n.id.type === 'Identifier' && n.init.type === 'CallExpression' &&
          n.init.callee && n.init.callee.type === 'Identifier' &&
          /^(useCallback|useMemo|memo|forwardRef|useEvent)$/.test(n.init.callee.name) &&
          n.init.arguments && n.init.arguments[0] &&
          (n.init.arguments[0].type === 'FunctionExpression' || n.init.arguments[0].type === 'ArrowFunctionExpression')) {
        fns.set(n.id.name, { node: n.init.arguments[0], kind: 'wrapped-function', path: p, wrappedBy: n.init.callee.name });
      }
      // v8: const handler = handleMessage — an alias, resolved below.
      if (n.id.type === 'Identifier' && n.init.type === 'Identifier') {
        aliases.push([n.id.name, n.init.name]);
      }
      // v8: const handlers = [fn0, fn1] — elements under handlers[0], ...
      if (n.id.type === 'Identifier' && n.init.type === 'ArrayExpression') {
        arrayVars.set(n.id.name, n.init.elements || []);
        (n.init.elements || []).forEach((el, i) => {
          if (el && (el.type === 'FunctionExpression' || el.type === 'ArrowFunctionExpression')) {
            set(`${n.id.name}[${i}]`, { node: el, kind: 'array-function', path: p });
          }
        });
      }
      // v8: const [handler] = handlers — destructure from a known array.
      if (n.id.type === 'ArrayPattern' && n.init && n.init.type === 'Identifier' && arrayVars.has(n.init.name)) {
        const els = arrayVars.get(n.init.name);
        n.id.elements.forEach((el, i) => {
          if (el && el.type === 'Identifier' && els[i] &&
            (els[i].type === 'FunctionExpression' || els[i].type === 'ArrowFunctionExpression')) {
            set(el.name, { node: els[i], kind: 'array-function', path: p });
          }
        });
      }
      // v8: const [handler] = [(event) => {...}] — destructure an inline array.
      if (n.id.type === 'ArrayPattern' && n.init && n.init.type === 'ArrayExpression') {
        (n.init.elements || []).forEach((el, i) => {
          const target = n.id.elements[i];
          if (target && target.type === 'Identifier' && el &&
            (el.type === 'FunctionExpression' || el.type === 'ArrowFunctionExpression')) {
            set(target.name, { node: el, kind: 'array-function', path: p });
          }
        });
      }
    },
    AssignmentExpression(p) {
      const n = p.node;
      // v17: fn = new Function(...) counts as a constructor expression too.
      const isCtorExpr = n.right && (n.right.type === 'NewExpression' || n.right.type === 'CallExpression') &&
        n.right.callee && n.right.callee.type === 'Identifier' && n.right.callee.name === 'Function';
      if (!n.right || !((n.right.type === 'FunctionExpression' || n.right.type === 'ArrowFunctionExpression') || isCtorExpr)) return;
      const kind = isCtorExpr ? 'function-constructor-expr' : 'assigned-function';
      // v8: handlers.message = fn — register under the full member name
      // and the bare property name; handleMessage = fn — the latest
      // assignment wins, so a reassigned callback resolves to the version
      // in effect at registration time (traversal order is source order).
      if (n.left.type === 'MemberExpression') {
        const full = exprStr(n.left);
        set(full, { node: n.right, kind, path: p });
        const prop = n.left.property && (n.left.property.name || n.left.property.value);
        if (prop && typeof prop === 'string') set(prop, { node: n.right, kind, path: p });
      } else if (n.left.type === 'Identifier') {
        set(n.left.name, { node: n.right, kind, path: p });
      }
    },
    ClassMethod(p) {
      const cls = p.findParent((x) => x.isClassDeclaration() || x.isClassExpression());
      const clsName = cls && cls.node.id ? cls.node.id.name : 'AnonymousClass';
      const mName = p.node.key && (p.node.key.name || p.node.key.value);
      if (mName) fns.set(`${clsName}.${mName}`, { node: p.node, kind: 'class-method', path: p, className: clsName });
    },
    ObjectMethod(p) {
      const mName = p.node.key && (p.node.key.name || p.node.key.value);
      if (mName) fns.set(mName, { node: p.node, kind: 'object-method', path: p });
    },
  });
  // v8: alias fixpoint — an alias of an alias resolves too; a cycle or
  // an alias to an unknown name stays unregistered.
  for (let round = 0; round < 5; round++) {
    let added = false;
    for (const [alias, target] of aliases) {
      if (!fns.has(alias) && fns.has(target)) {
        fns.set(alias, { ...fns.get(target), kind: 'aliased-function' });
        added = true;
      }
    }
    if (!added) break;
  }
  return fns;
}
// v9: Map-based handler tables — const handlers = new Map([['message', fn]])
// and handlers.set('message', fn). Returns mapName -> key -> { node, kind },
// where node is a function node or an Identifier node (resolved later
// against fns). A .get() with a non-literal key, or a key with no entry,
// stays UNKNOWN — never guessed.
function collectMapHandlers(ast) {
  const maps = new Map();
  const ensure = (name) => {
    if (!maps.has(name)) maps.set(name, new Map());
    return maps.get(name);
  };
  const recordEntry = (mapName, keyNode, valueNode) => {
    if (!mapName || !keyNode || keyNode.type !== 'StringLiteral' || !valueNode) return;
    if (valueNode.type !== 'FunctionExpression' && valueNode.type !== 'ArrowFunctionExpression' && valueNode.type !== 'Identifier') return;
    ensure(mapName).set(keyNode.value, { node: valueNode, kind: valueNode.type === 'Identifier' ? 'map-identifier' : 'map-function' });
  };
  traverse(ast, {
    VariableDeclarator(p) {
      const n = p.node;
      if (!n.id || n.id.type !== 'Identifier' || !n.init) return;
      if (n.init.type === 'NewExpression' && n.init.callee && n.init.callee.name === 'Map' &&
          n.init.arguments[0] && n.init.arguments[0].type === 'ArrayExpression') {
        for (const el of n.init.arguments[0].elements || []) {
          if (el && el.type === 'ArrayExpression' && el.elements && el.elements.length >= 2) {
            recordEntry(n.id.name, el.elements[0], el.elements[1]);
          }
        }
      }
    },
    CallExpression(p) {
      const n = p.node;
      if (!n.callee || n.callee.type !== 'MemberExpression') return;
      const prop = n.callee.property && (n.callee.property.name || n.callee.property.value);
      if (prop !== 'set') return;
      const obj = n.callee.object;
      if (!obj || obj.type !== 'Identifier') return;
      recordEntry(obj.name, n.arguments[0], n.arguments[1]);
    },
  });
  return maps;
}
function callbackName(node) {
  if (!node) return 'anonymous';
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'MemberExpression') return exprStr(node);
  if (node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') {
    return node.id ? node.id.name : 'anonymous';
  }
  return node.type;
}
// v9: does this function do nothing but forward its event parameter to
// another same-file function — onMessage(e) { handleMessage(e); } or
// (e) => handleMessage(e)? Returns the callee's function entry, or null.
// A body with any other statement, a transformed argument, or an unknown
// callee is NOT a single-call forward — the wrapper stands on its own.
function forwardingTarget(fnNode, fns) {
  if (!fnNode || !fnNode.params || !fnNode.params[0]) return null;
  const eventParam = fnNode.params[0].type === 'Identifier' ? fnNode.params[0].name : null;
  if (!eventParam) return null;
  let call = null;
  const body = fnNode.body;
  if (!body) return null;
  if (body.type === 'CallExpression') call = body;
  else if (body.type === 'BlockStatement' && body.body.length === 1 &&
      body.body[0].type === 'ExpressionStatement' && body.body[0].expression.type === 'CallExpression') {
    call = body.body[0].expression;
  }
  if (!call || !call.callee || call.callee.type !== 'Identifier') return null;
  if (!call.arguments[0] || call.arguments[0].type !== 'Identifier' || call.arguments[0].name !== eventParam) return null;
  const hit = fns.get(call.callee.name);
  if (!hit) return null;
  return { calleeName: call.callee.name, calleeNode: hit.node, calleeKind: hit.kind };
}
// Follow a chain of single-call forwards to the function that really
// handles the event (depth-capped, cycle-safe). Returns { fnNode, forwardedTo }
// where forwardedTo is the final callee name, or null when the chain ends
// at a function that is not a forwarder.
function followForwarding(fnNode, fns, maxDepth = 5) {
  let current = fnNode;
  let forwardedTo = null;
  const seen = new Set();
  for (let i = 0; i < maxDepth; i++) {
    const target = forwardingTarget(current, fns);
    if (!target) break;
    if (seen.has(target.calleeName)) break;
    seen.add(target.calleeName);
    current = target.calleeNode;
    forwardedTo = target.calleeName;
  }
  return { fnNode: current, forwardedTo };
}
// v9: resolve a factory call — makeHandler() where the factory body returns
// exactly one function (directly, or via an identifier that resolves to
// one). Two different returns, or no function return, is UNKNOWN —
// ambiguous is not resolved by guessing.
function resolveFactory(factoryNode, fns, content, mapVars, depth, opts = null) {
  if (!factoryNode) return { kind: 'unknown', fnNode: null, name: 'unknown', resolution: 'UNKNOWN' };
  const returned = [];
  const walk = (node, isRoot) => {
    if (!node || typeof node.type !== 'string') return;
    // Do not collect returns from a nested function — only the
    // factory's own returns are its result.
    if (!isRoot && (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression')) return;
    if (node.type === 'ReturnStatement' && node.argument) returned.push(node.argument);
    for (const k of Object.keys(node)) {
      if (k === 'loc' || k === 'start' || k === 'end') continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach((c) => walk(c, false));
      else if (v && typeof v.type === 'string') walk(v, false);
    }
  };
  walk(factoryNode.body, true);
  const resolved = [];
  for (const ret of returned) {
    const r = resolveCallback(ret, fns, content, mapVars, depth + 1, opts);
    if (r.fnNode) resolved.push(r.fnNode);
  }
  const distinct = [...new Set(resolved)];
  if (distinct.length === 1) {
    const followed = followForwarding(distinct[0], fns);
    return { kind: 'factory', fnNode: followed.fnNode, name: followed.forwardedTo || 'factory-result', resolution: 'EXACTLY_RESOLVED', forwardedTo: followed.forwardedTo };
  }
  return { kind: 'factory', fnNode: null, name: 'factory', resolution: 'UNKNOWN' };
}
// v17: `new Function('event', '<body>')` / `Function('event', '<body>')` —
// the handler body IS in the file, as a string literal. When every
// argument is a string literal the body is statically known, so parsing
// it (never executing it) and analysing the resulting function is a
// sound resolution, not a guess: the code analysed is exactly the code
// that runs. Any non-literal argument, an unparseable body, or a
// shadowed `Function` binding returns null (stays UNKNOWN). The parsed
// function is synthetic: its node carries the synthetic source for
// snippet slicing (_syntheticContent) and its loc is the real
// `new Function(...)` call site, so the reported callback location is
// the file position; sink/read locs inside the body are relative to the
// synthetic parse (guard linking only compares positions inside the
// same body, so it stays consistent).
function resolveFunctionConstructor(cbNode, fns) {
  const callee = cbNode && cbNode.callee;
  if (!callee || callee.type !== 'Identifier' || callee.name !== 'Function') return null;
  if (fns && fns.has('Function')) return null; // shadowed binding — not the global constructor
  const args = cbNode.arguments || [];
  if (args.length < 1) return null;
  if (!args.every((a) => a && a.type === 'StringLiteral')) return null;
  const bodyText = args[args.length - 1].value;
  const paramText = args.slice(0, -1).map((a) => a.value).join(', ');
  const synthetic = `function __functionConstructor(${paramText}) {\n${bodyText}\n}`;
  let parsed;
  try {
    parsed = parseSource({ content: synthetic, filePath: '<function-constructor>' });
  } catch { return null; }
  if (!parsed.ok || (parsed.errors && parsed.errors.length > 0)) return null;
  const fnNode = parsed.ast && parsed.ast.program && parsed.ast.program.body && parsed.ast.program.body[0];
  if (!fnNode || fnNode.type !== 'FunctionDeclaration') return null;
  fnNode._syntheticContent = synthetic;
  if (cbNode.loc) fnNode.loc = cbNode.loc;
  return { kind: 'function-constructor', fnNode, name: 'Function-constructor', resolution: 'EXACTLY_RESOLVED', synthetic: true };
}
// v17: Map.get(key) where `key` is a parameter of the enclosing function,
// bound at the function's call sites — e.g. pick(key) {
// addEventListener('message', handlers.get(key)) } called as
// pick('message'). Sound under the same file-scoped contract as the v9
// wrapper call-site fix: the binding is decided ONLY from call sites
// visible in this file, and only when every visible call site supplies
// a string literal for that parameter that resolves to a handler in the
// table. Any non-literal argument, a missing argument without a literal
// default, a key with no table entry, no call site at all, or a
// reassignment of the parameter inside the function returns null
// (stays UNKNOWN) — never guessed. Distinct handlers across call sites
// are reported as PARTIALLY_RESOLVED candidates (the ternary shape),
// not collapsed to one.
function resolveMapGetCallSite({ keyName, mapName, entries, fns, content, mapVars, depth, opts }) {
  if (!opts || !opts.enclosingFn || !opts.callSites) return null;
  const { name: fnName, params, node: fnNode } = opts.enclosingFn;
  const paramIndex = params.findIndex((p) => p.name === keyName);
  if (paramIndex < 0) return null;
  // Reassignment guard: the parameter must not be written inside the
  // enclosing function — a write would make the call-site value wrong.
  let reassigned = false;
  const walk = (n) => {
    if (!n || reassigned || typeof n.type !== 'string') return;
    if (n.type === 'AssignmentExpression' && n.left && n.left.type === 'Identifier' && n.left.name === keyName) { reassigned = true; return; }
    if (n.type === 'UpdateExpression' && n.argument && n.argument.type === 'Identifier' && n.argument.name === keyName) { reassigned = true; return; }
    for (const k of Object.keys(n)) {
      if (k === 'loc' || k === 'start' || k === 'end') continue;
      const v = n[k];
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v.type === 'string') walk(v);
    }
  };
  walk(fnNode.body);
  if (reassigned) return null;
  const sites = opts.callSites.get(fnName) || [];
  if (sites.length === 0) return null;
  const resolvedNodes = [];
  for (const site of sites) {
    let arg = site.args[paramIndex];
    if (arg === undefined) {
      const def = params[paramIndex].defaultNode;
      if (def && def.type === 'StringLiteral') arg = def;
      else return null;
    }
    if (!arg || arg.type !== 'StringLiteral') return null;
    if (!entries.has(arg.value)) return null;
    const entry = entries.get(arg.value);
    if (entry.node.type === 'FunctionExpression' || entry.node.type === 'ArrowFunctionExpression') {
      resolvedNodes.push(entry.node);
    } else if (entry.node.type === 'Identifier') {
      const r = resolveCallback(entry.node, fns, content, mapVars, depth + 1, opts);
      if (!r.fnNode) return null;
      resolvedNodes.push(r.fnNode);
    } else return null;
  }
  const distinct = [...new Set(resolvedNodes)];
  if (distinct.length === 1) {
    const followed = followForwarding(distinct[0], fns);
    return { kind: 'map-get-callsite', fnNode: followed.fnNode, name: `${mapName}.get(${keyName}@callsite)`, resolution: 'EXACTLY_RESOLVED', forwardedTo: followed.forwardedTo };
  }
  // Distinct handlers across call sites: one candidate per handler.
  return {
    kind: 'map-get-callsite', fnNode: null, name: `${mapName}.get(${keyName}@callsite)`, resolution: 'PARTIALLY_RESOLVED',
    candidates: distinct.map((fn) => {
      const followed = followForwarding(fn, fns);
      return { kind: 'map-get-callsite', fnNode: followed.fnNode, name: `${mapName}.get(${keyName}@callsite)`, resolution: 'PARTIALLY_RESOLVED', forwardedTo: followed.forwardedTo };
    }),
  };
}
// Resolve a callback expression to a function node where possible.
// v9: factory calls, ternary handler choices, Map.get handlers, and
// single-call forwarding wrappers resolve through to the real handler.
// v17: Function-constructor handlers (string-literal body parsed, never
// executed) and Map.get with a call-site-bound key resolve too; `opts`
// (6th arg, optional) carries the call-site index + enclosing function
// for the Map.get case — callers without it keep the old behaviour.
function resolveCallback(cbNode, fns, content, mapVars = new Map(), depth = 0, opts = null) {
  if (!cbNode) return { kind: 'unknown', fnNode: null, name: 'unknown', resolution: 'UNKNOWN' };
  if (depth > 5) return { kind: 'unknown', fnNode: null, name: cbNode.type || 'unknown', resolution: 'UNKNOWN' };
  if (cbNode.type === 'FunctionExpression' || cbNode.type === 'ArrowFunctionExpression') {
    const followed = followForwarding(cbNode, fns);
    return { kind: 'inline', fnNode: followed.fnNode, name: cbNode.id ? cbNode.id.name : 'anonymous', resolution: 'EXACTLY_RESOLVED', forwardedTo: followed.forwardedTo };
  }
  if (cbNode.type === 'Identifier') {
    const hit = fns.get(cbNode.name);
    if (!hit) return { kind: 'identifier', fnNode: null, name: cbNode.name, resolution: 'UNKNOWN' };
    // v17: a variable holding a Function-constructor expression — parse
    // the string-literal body (never execute it); anything unparseable
    // or non-literal stays UNKNOWN. Checked on node shape, not kind:
    // the v8 alias fixpoint relabels aliased entries, so kind alone
    // cannot be trusted here.
    if (hit.node && (hit.node.type === 'NewExpression' || hit.node.type === 'CallExpression') &&
        hit.node.callee && hit.node.callee.type === 'Identifier' && hit.node.callee.name === 'Function') {
      const ctor = resolveFunctionConstructor(hit.node, fns);
      if (ctor) return { ...ctor, name: cbNode.name };
      return { kind: 'identifier', fnNode: null, name: cbNode.name, resolution: 'UNKNOWN' };
    }
    const followed = followForwarding(hit.node, fns);
    return { kind: 'identifier', fnNode: followed.fnNode, name: cbNode.name, resolution: 'EXACTLY_RESOLVED', fnKind: hit.kind, forwardedTo: followed.forwardedTo };
  }
  if (cbNode.type === 'MemberExpression') {
    const name = exprStr(cbNode);
    const last = name.split('.').pop();
    let hit = fns.get(name) || fns.get(last);
    if (!hit) {
      for (const [k, v] of fns.entries()) { if (k.endsWith(`.${last}`)) { hit = v; break; } }
    }
    if (!hit) return { kind: 'member', fnNode: null, name, resolution: 'PARTIALLY_RESOLVED' };
    // v17: member holding a Function-constructor expression (see the
    // Identifier branch — same node-shape check, same reason).
    if (hit.node && (hit.node.type === 'NewExpression' || hit.node.type === 'CallExpression') &&
        hit.node.callee && hit.node.callee.type === 'Identifier' && hit.node.callee.name === 'Function') {
      const ctor = resolveFunctionConstructor(hit.node, fns);
      if (ctor) return { ...ctor, name };
      return { kind: 'member', fnNode: null, name, resolution: 'UNKNOWN' };
    }
    const followed = followForwarding(hit.node, fns);
    return { kind: 'member', fnNode: followed.fnNode, name, resolution: 'EXACTLY_RESOLVED', fnKind: hit.kind, forwardedTo: followed.forwardedTo };
  }
  if (cbNode.type === 'ConditionalExpression') {
    // Ternary handler choice: cond ? guarded : unguarded. Both branches
    // are possible handlers, so both are reported (PARTIALLY_RESOLVED —
    // the condition is not evaluated). One unknown branch still reports
    // the known branch, marked partial.
    const cons = resolveCallback(cbNode.consequent, fns, content, mapVars, depth + 1, opts);
    const alt = resolveCallback(cbNode.alternate, fns, content, mapVars, depth + 1, opts);
    const both = [cons, alt].filter((r) => r.fnNode);
    if (both.length === 2) {
      return { kind: 'ternary', fnNode: null, name: 'ternary', resolution: 'PARTIALLY_RESOLVED', candidates: both.map((r) => ({ ...r, resolution: 'PARTIALLY_RESOLVED' })) };
    }
    if (both.length === 1) {
      return { ...both[0], kind: 'ternary-partial', resolution: 'PARTIALLY_RESOLVED', ternaryPartial: true };
    }
    return { kind: 'ternary', fnNode: null, name: 'ternary', resolution: 'UNKNOWN' };
  }
  // v17: Function constructor — new Function('event', '<body>') or
  // Function('event', '<body>') with all-string-literal arguments.
  // Checked before the factory branch: `Function(...)` is not a
  // same-file factory, it is the global constructor.
  if (cbNode.type === 'NewExpression' || cbNode.type === 'CallExpression') {
    if (cbNode.callee && cbNode.callee.type === 'Identifier' && cbNode.callee.name === 'Function') {
      const ctor = resolveFunctionConstructor(cbNode, fns);
      if (ctor) return ctor;
      return { kind: 'function-constructor', fnNode: null, name: 'Function', resolution: 'UNKNOWN' };
    }
  }
  if (cbNode.type === 'CallExpression') {
    if (cbNode.callee && cbNode.callee.type === 'MemberExpression' &&
        cbNode.callee.property && cbNode.callee.property.name === 'bind') {
      const inner = resolveCallback(cbNode.callee.object, fns, content, mapVars, depth + 1, opts);
      return { ...inner, kind: 'bound', resolution: inner.fnNode ? 'EXACTLY_RESOLVED' : 'PARTIALLY_RESOLVED' };
    }
    // v9: Map.get('message') — handlers.get('message') resolves through
    // the table collected by collectMapHandlers. Non-literal key: UNKNOWN.
    // v17: a key that is a parameter of the enclosing function resolves
    // through that function's call sites (resolveMapGetCallSite).
    if (cbNode.callee && cbNode.callee.type === 'MemberExpression' &&
        (cbNode.callee.property.name === 'get' || cbNode.callee.property.value === 'get') &&
        cbNode.callee.object && cbNode.callee.object.type === 'Identifier' && mapVars.has(cbNode.callee.object.name)) {
      const keyNode = cbNode.arguments[0];
      const entries = mapVars.get(cbNode.callee.object.name);
      if (keyNode && keyNode.type === 'StringLiteral' && entries.has(keyNode.value)) {
        const entry = entries.get(keyNode.value);
        if (entry.node.type === 'FunctionExpression' || entry.node.type === 'ArrowFunctionExpression') {
          const followed = followForwarding(entry.node, fns);
          return { kind: 'map-get', fnNode: followed.fnNode, name: `${cbNode.callee.object.name}.get('${keyNode.value}')`, resolution: 'EXACTLY_RESOLVED', forwardedTo: followed.forwardedTo };
        }
        if (entry.node.type === 'Identifier') {
          return resolveCallback(entry.node, fns, content, mapVars, depth + 1, opts);
        }
      }
      if (keyNode && keyNode.type === 'Identifier') {
        const viaCallSite = resolveMapGetCallSite({ keyName: keyNode.name, mapName: cbNode.callee.object.name, entries, fns, content, mapVars, depth, opts });
        if (viaCallSite) return viaCallSite;
      }
      return { kind: 'map-get', fnNode: null, name: exprStr(cbNode), resolution: 'UNKNOWN' };
    }
    // v9: factory call — makeHandler() / factory.create().
    if (cbNode.callee && (cbNode.callee.type === 'Identifier' || cbNode.callee.type === 'MemberExpression')) {
      let factoryNode = null;
      if (cbNode.callee.type === 'Identifier') {
        const hit = fns.get(cbNode.callee.name);
        if (hit) factoryNode = hit.node;
      } else {
        const name = exprStr(cbNode.callee);
        const last = name.split('.').pop();
        const hit = fns.get(name) || fns.get(last);
        if (hit) factoryNode = hit.node;
      }
      if (factoryNode) return resolveFactory(factoryNode, fns, content, mapVars, depth, opts);
      return { kind: 'factory', fnNode: null, name: exprStr(cbNode.callee), resolution: 'UNKNOWN' };
    }
    return { kind: 'unknown', fnNode: null, name: cbNode.type, resolution: 'UNKNOWN' };
  }
  return { kind: 'unknown', fnNode: null, name: cbNode.type, resolution: 'UNKNOWN' };
}
function registrationContext(path) {
  let conditional = false, asyncCtx = false, inSetTimeout = false;
  let p = path.parentPath;
  while (p) {
    if (p.isIfStatement() || p.isConditionalExpression() || p.isLogicalExpression()) conditional = true;
    if (p.isAwaitExpression() || p.isFunction() && p.node.async) asyncCtx = true;
    if (p.isCallExpression() && p.node.callee && p.node.callee.name === 'setTimeout') inSetTimeout = true;
    p = p.parentPath;
  }
  return { conditional, async: asyncCtx || inSetTimeout, inSetTimeout };
}
// Analyse a callback function body: event param, destructured vars, reads, sinks.
function analyseCallback(fnNode, content) {
  if (!fnNode) return { eventParam: null, reads: [], sinks: [], destructured: {}, bodyNode: null };
  // v17: a Function-constructor handler is a synthetic node parsed from
  // a string literal — slice its snippets from the synthetic source, not
  // the file (its start/end offsets are synthetic-source offsets).
  const src = fnNode._syntheticContent || content;
  const params = fnNode.params || [];
  const eventParam = params[0] && params[0].type === 'Identifier' ? params[0].name : null;
  const reads = []; const sinks = []; const destructured = {};
  const body = fnNode.body;
  if (!body) return { eventParam, reads, sinks, destructured, bodyNode: body };
  // Destructuring: const {origin, data} = event  OR  function({origin, data}) {}
  const collectDestructure = (pattern, sourceName) => {
    if (!pattern || pattern.type !== 'ObjectPattern') return;
    for (const prop of pattern.properties || []) {
      if (prop.type === 'ObjectProperty') {
        const key = prop.key.name || prop.key.value;
        const local = prop.value && prop.value.name ? prop.value.name : key;
        if (['origin', 'source', 'data'].includes(key)) destructured[local] = { eventProp: key, source: sourceName };
      }
    }
  };
  if (params[0] && params[0].type === 'ObjectPattern') collectDestructure(params[0], 'param');
  // Walk body with a mini-traversal: use traverse on a synthetic wrapper is
  // fragile, so walk manually.
  const walk = (node, parent) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'VariableDeclarator' && node.init && eventParam &&
        node.init.type === 'Identifier' && node.init.name === eventParam) {
      collectDestructure(node.id, eventParam);
    }
    if (node.type === 'MemberExpression' && eventParam) {
      const obj = node.object;
      const prop = node.property && (node.property.name || node.property.value);
      if (obj && obj.type === 'Identifier' && obj.name === eventParam && ['origin', 'source', 'data'].includes(prop)) {
        reads.push({ prop, location: locOf(node), snippet: snippetOf(src, node, 120), via: 'member' });
      }
    }
    if (node.type === 'Identifier' && destructured[node.name] && parent &&
        !(parent.type === 'VariableDeclarator' && parent.id === node) &&
        !(parent.type === 'ObjectProperty' && parent.value === node)) {
      // reading a destructured local counts as a read of that event prop
      if (!reads.some((r) => r.prop === destructured[node.name].eventProp && r.via === 'destructured' && r.location && node.loc && r.location.start.line === node.loc.start.line)) {
        reads.push({ prop: destructured[node.name].eventProp, location: locOf(node), snippet: snippetOf(src, node, 120), via: 'destructured', local: node.name });
      }
    }
    // Sinks inside callback
    if (node.type === 'CallExpression') {
      const cal = node.callee;
      const calStr = cal ? exprStr(cal) : '';
      const sinkKinds = [
        [/\.postMessage$/, 'postMessage'], [/^fetch$/, 'fetch'], [/^eval$/, 'eval'],
        [/\.setItem$/, 'storage-set'], [/\.open$/, 'window-open'],
        [/document\.write$/, 'document-write'],
      ];
      for (const [re, kind] of sinkKinds) {
        if (re.test(calStr)) sinks.push({ kind, callee: calStr, location: locOf(node), snippet: snippetOf(src, node, 200) });
      }
    }
    if (node.type === 'AssignmentExpression' && node.left && node.left.type === 'MemberExpression') {
      const left = exprStr(node.left);
      if (/\.innerHTML$/.test(left) || /\.outerHTML$/.test(left)) {
        sinks.push({ kind: 'innerHTML', callee: left, location: locOf(node), snippet: snippetOf(src, node, 200) });
      }
    }
    for (const k of Object.keys(node)) {
      if (k === 'loc' || k === 'start' || k === 'end') continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach((c) => walk(c, node));
      else if (v && typeof v.type === 'string') walk(v, node);
    }
  };
  walk(body, null);
  // Dedupe reads by prop+via
  const seen = new Set(); const uniqReads = [];
  for (const r of reads) { const k = `${r.prop}|${r.via}|${r.local || ''}`; if (!seen.has(k)) { seen.add(k); uniqReads.push(r); } }
  return { eventParam, reads: uniqReads, sinks, destructured, bodyNode: body };
}

function discover({ ast, content, filePath, hash, moduleContext = null }) {
  // v17: call sites per same-file function name, collected by
  // collectFunctions on its own traverse (no extra walk) and filtered
  // here to names that are actually functions. Used to bind a Map.get
  // key that is a parameter of the enclosing function (fixture 336).
  const callSitesRaw = new Map();
  const fns = collectFunctions(ast, callSitesRaw);
  const callSites = new Map();
  for (const [name, sites] of callSitesRaw) if (fns.has(name)) callSites.set(name, sites);
  const mapVars = collectMapHandlers(ast);
  const listeners = []; const senders = [];
  // v17: the function enclosing a registration site, if any — its name,
  // parameter names/defaults, and node (for the reassignment guard).
  // A FunctionDeclaration gives its id; a variable-assigned function
  // expression/arrow gives the variable name. Anything else: null.
  const enclosingFunctionOf = (path) => {
    let fnParent = null;
    try { fnParent = path.getFunctionParent(); } catch { return null; }
    if (!fnParent || !fnParent.node) return null;
    const fnNode = fnParent.node;
    let name = fnNode.id && fnNode.id.name ? fnNode.id.name : null;
    if (!name) {
      try {
        const parent = fnParent.parentPath;
        if (parent && parent.isVariableDeclarator() && parent.node.id && parent.node.id.type === 'Identifier') name = parent.node.id.name;
      } catch { /* ignore */ }
    }
    if (!name) return null;
    const params = (fnNode.params || []).map((pr) => {
      if (!pr) return { name: null, defaultNode: null };
      if (pr.type === 'Identifier') return { name: pr.name, defaultNode: null };
      if (pr.type === 'AssignmentPattern' && pr.left && pr.left.type === 'Identifier') return { name: pr.left.name, defaultNode: pr.right || null };
      return { name: null, defaultNode: null };
    });
    return { name, params, node: fnNode };
  };
  // Helper registrations: functions that call addEventListener('message', <param>)
  // Recorded so wrapper cases can be linked; resolved at call sites in v1 as PARTIALLY_RESOLVED.
  const wrappers = new Map(); // helper fn name -> { param, paramIndex, typeParamIndex }
  // v5: a wrapper also counts when its first argument is a *parameter*
  // of the enclosing function (subscribe(type, fn) { addEventListener(type, fn) })
  // — the call site supplies 'message', and the call-site branch checks it.
  // v9: a wrapper is recorded with the INDEX of its callback parameter
  // and, when the event type is itself a parameter, the index of that
  // type parameter. A generic helper such as React DOM's
  // ensureListeningTo(target, type, handler) — whose body calls
  // addEventListener(type, handler) — is a wrapper ONLY for call sites
  // that pass the literal 'message' as the type; every other call site
  // (click, focus, ...) is not a message registration. Recording only
  // the callback name (v5) made every call to such a helper a phantom
  // listener whose "callback" was the helper's first argument.
  const findWrapperCalls = (fnBody, paramNames = []) => {
    const found = [];
    const walk = (node) => {
      if (!node || typeof node.type !== 'string') return;
      if (node.type === 'CallExpression' && node.callee && node.callee.type === 'MemberExpression' &&
          (node.callee.property.name === 'addEventListener' || node.callee.property.value === 'addEventListener') &&
          node.arguments[1] && node.arguments[1].type === 'Identifier' && paramNames.includes(node.arguments[1].name)) {
        const typeArg = node.arguments[0];
        if (isMessageString(typeArg)) {
          found.push({ param: node.arguments[1].name, paramIndex: paramNames.indexOf(node.arguments[1].name), typeParamIndex: null });
        } else if (typeArg && typeArg.type === 'Identifier' && paramNames.includes(typeArg.name)) {
          found.push({ param: node.arguments[1].name, paramIndex: paramNames.indexOf(node.arguments[1].name), typeParamIndex: paramNames.indexOf(typeArg.name) });
        }
      }
      for (const k of Object.keys(node)) {
        if (k === 'loc' || k === 'start' || k === 'end') continue;
        const v = node[k];
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v.type === 'string') walk(v);
      }
    };
    walk(fnBody);
    return found;
  };
  traverse(ast, {
    FunctionDeclaration(p) {
      const name = p.node.id && p.node.id.name;
      if (!name) return;
      for (const rec of findWrapperCalls(p.node.body, (p.node.params || []).map((pr) => pr.name).filter(Boolean))) wrappers.set(name, rec);
    },
    VariableDeclarator(p) {
      const n = p.node;
      if (n.id && n.id.type === 'Identifier' && n.init && (n.init.type === 'FunctionExpression' || n.init.type === 'ArrowFunctionExpression')) {
        for (const rec of findWrapperCalls(n.init.body, (n.init.params || []).map((pr) => pr.name).filter(Boolean))) wrappers.set(n.id.name, rec);
      }
    },
    // v4: framework / service wrappers — class methods and object methods
    // whose body registers a message listener with a parameter, e.g.
    // class MessageService { onMessage(h) { addEventListener('message', h) } }
    // const bus = { on(type, fn) { addEventListener('message', fn) } }
    ClassMethod(p) {
      const mName = p.node.key && (p.node.key.name || p.node.key.value);
      if (!mName) return;
      for (const rec of findWrapperCalls(p.node.body, (p.node.params || []).map((pr) => pr.name).filter(Boolean))) wrappers.set(mName, rec);
    },
    ObjectMethod(p) {
      const mName = p.node.key && (p.node.key.name || p.node.key.value);
      if (!mName) return;
      for (const rec of findWrapperCalls(p.node.body, (p.node.params || []).map((pr) => pr.name).filter(Boolean))) wrappers.set(mName, rec);
    },
  });
  // Cross-file wrappers supplied by the module graph (Phase 2).
  if (moduleContext && moduleContext.registrationWrappers) {
    for (const [name, rec] of moduleContext.registrationWrappers.entries()) {
      if (!wrappers.has(name)) {
        // modules.js records { param, paramIndex, typeParamIndex }; a bare
        // param-name string (older shape) normalises to paramIndex 0.
        wrappers.set(name, typeof rec === 'string' ? { param: rec, paramIndex: 0, typeParamIndex: null } : rec);
      }
    }
  }
  // Aliased postMessage: const pm = window.parent.postMessage; pm(data, origin)
  const pmAliases = new Map(); // alias name -> object expression string
  // v5: aliased addEventListener — const on = window.addEventListener;
  // const { addEventListener } = window; const { addEventListener: onMsg } = self;
  const aelAliases = new Map(); // alias name -> object expression string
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
          if (key === 'addEventListener' && pr.value && pr.value.type === 'Identifier') {
            aelAliases.set(pr.value.name, objStr);
          }
          if (key === 'postMessage' && pr.value && pr.value.type === 'Identifier') {
            pmAliases.set(pr.value.name, objStr);
          }
        }
      }
    },
  });

  traverse(ast, {
    CallExpression(path) {
      const node = path.node;
      const callee = node.callee;
      // --- v4: member wrapper call-site: svc.onMessage(handler) / bus.on('message', handler) ---
      // The wrapper method was recorded above only if its body really calls
      // addEventListener('message', <param>), so this cannot fire on an
      // unrelated method that happens to share a name. v9: the callback is
      // the wrapper's recorded callback parameter (paramIndex), and when
      // the wrapper's event type is a parameter (typeParamIndex), the
      // call site must pass the literal 'message' for it — a generic
      // helper called with another event type is not a registration.
      if (callee && callee.type === 'MemberExpression' && callee.property &&
          wrappers.has(callee.property.name || callee.property.value)) {
        const methodName = callee.property.name || callee.property.value;
        const w = wrappers.get(methodName);
        let cbArg = null;
        if (w.typeParamIndex != null) {
          const typeArg = node.arguments[w.typeParamIndex];
          if (typeArg && typeArg.type === 'StringLiteral' && typeArg.value === 'message') {
            cbArg = node.arguments[w.paramIndex];
          }
        } else {
          cbArg = node.arguments[w.paramIndex];
        }
        if (cbArg) {
          const resolved = resolveCallback(cbArg, fns, content, mapVars, 0, { callSites, enclosingFn: enclosingFunctionOf(path) });
          // v9: a ternary handler choice yields one listener per branch.
          const resolutions = resolved.candidates ? resolved.candidates : [resolved];
          resolutions.forEach((r, ri) => {
            const cb = analyseCallback(r.fnNode, content);
            const structural = `listener:wrapper:${methodName}:${r.name}:${node.loc ? node.loc.start.line : 0}${resolutions.length > 1 ? `:alt${ri}` : ''}`;
            const id = stableId({ scriptHash: hash, kind: 'listener', name: slug(r.name), structuralPath: structural });
            listeners.push({
              id, kind: 'listener', registration: { object: exprStr(callee.object), via: `wrapper:${methodName}`, location: locOf(node), snippet: snippetOf(content, node, 250) },
              callback: { name: r.name, kind: r.kind, resolution: r.fnNode ? 'EXACTLY_RESOLVED' : 'PARTIALLY_RESOLVED', fnKind: r.fnKind || null, ...(r.forwardedTo ? { forwardedTo: r.forwardedTo } : {}), location: r.fnNode ? locOf(r.fnNode) : locOf(cbArg) },
              eventParam: cb.eventParam, reads: cb.reads, sinks: cb.sinks, destructured: cb.destructured,
              context: registrationContext(path), lifecycle: { removedOnUnmount: false, live: true }, _callbackNode: r.fnNode, _callbackBody: cb.bodyNode,
            });
          });
          return;
        }
      }
      // --- wrapper call-site: registerMessageHandler(handler) ---
      // v9: the callback is the wrapper's recorded callback parameter,
      // and when the wrapper's event type is a parameter, the call site
      // must pass the literal 'message' for it.
      if (callee && callee.type === 'Identifier' && wrappers.has(callee.name)) {
        const w = wrappers.get(callee.name);
        if (w.typeParamIndex != null) {
          const typeArg = node.arguments[w.typeParamIndex];
          if (!typeArg || typeArg.type !== 'StringLiteral' || typeArg.value !== 'message') return;
        }
        const cbNode = node.arguments[w.paramIndex];
        if (cbNode) {
          const resolved = resolveCallback(cbNode, fns, content, mapVars, 0, { callSites, enclosingFn: enclosingFunctionOf(path) });
          const resolutions = resolved.candidates ? resolved.candidates : [resolved];
          resolutions.forEach((r, ri) => {
            const cb = analyseCallback(r.fnNode, content);
            const structural = `listener:wrapper:${callee.name}:${r.name}:${node.loc ? node.loc.start.line : 0}${resolutions.length > 1 ? `:alt${ri}` : ''}`;
            const id = stableId({ scriptHash: hash, kind: 'listener', name: slug(r.name), structuralPath: structural });
            listeners.push({
              id, kind: 'listener', registration: { object: 'window', via: `wrapper:${callee.name}`, location: locOf(node), snippet: snippetOf(content, node, 250) },
              callback: { name: r.name, kind: r.kind, resolution: r.fnNode ? 'EXACTLY_RESOLVED' : 'PARTIALLY_RESOLVED', fnKind: r.fnKind || null, ...(r.forwardedTo ? { forwardedTo: r.forwardedTo } : {}), location: r.fnNode ? locOf(r.fnNode) : locOf(cbNode) },
              eventParam: cb.eventParam, reads: cb.reads, sinks: cb.sinks, destructured: cb.destructured,
              context: registrationContext(path), lifecycle: { removedOnUnmount: false, live: true }, _callbackNode: r.fnNode, _callbackBody: cb.bodyNode,
            });
          });
        }
        return;
      }
      // --- v5: aliased addEventListener: on('message', fn) where
      // on = window.addEventListener (or destructured from window/self).
      if (callee && callee.type === 'Identifier' && aelAliases.has(callee.name)) {
        if (isMessageString(node.arguments[0])) {
          const cbNode = node.arguments[1];
          if (cbNode) {
            const resolved = resolveCallback(cbNode, fns, content, mapVars, 0, { callSites, enclosingFn: enclosingFunctionOf(path) });
            const resolutions = resolved.candidates ? resolved.candidates : [resolved];
            resolutions.forEach((r, ri) => {
              const cb = analyseCallback(r.fnNode, content);
              const structural = `listener:alias:${callee.name}:${r.name}:${node.loc ? node.loc.start.line : 0}${resolutions.length > 1 ? `:alt${ri}` : ''}`;
              const id = stableId({ scriptHash: hash, kind: 'listener', name: slug(r.name), structuralPath: structural });
              listeners.push({
                id, kind: 'listener', registration: { object: aelAliases.get(callee.name), via: `alias:${callee.name}`, location: locOf(node), snippet: snippetOf(content, node, 250) },
                callback: { name: r.name, kind: r.kind, resolution: r.resolution, fnKind: r.fnKind || null, ...(r.forwardedTo ? { forwardedTo: r.forwardedTo } : {}), location: r.fnNode ? locOf(r.fnNode) : locOf(cbNode) },
                eventParam: cb.eventParam, reads: cb.reads, sinks: cb.sinks, destructured: cb.destructured,
                context: registrationContext(path), lifecycle: { removedOnUnmount: false, live: true }, _callbackNode: r.fnNode, _callbackBody: cb.bodyNode,
              });
            });
          }
        }
        return;
      }
      // --- v5: postMessage via .call/.apply — polyfill pattern:
      // window.parent.postMessage.call(window.parent, data, origin)
      if (callee && callee.type === 'MemberExpression' && callee.object && callee.object.type === 'MemberExpression' &&
          (callee.property.name === 'call' || callee.property.value === 'call') &&
          (callee.object.property.name === 'postMessage' || callee.object.property.value === 'postMessage')) {
        const dataNode = node.arguments[1];
        const originNode = node.arguments[2];
        const targetOrigin = classifyTargetOrigin(originNode);
        const target = classifyTargetWindow(callee.object.object, content);
        const structural = `sender:call:${node.loc ? node.loc.start.line : 0}`;
        const id = stableId({ scriptHash: hash, kind: 'sender', name: slug('postMessage.call'), structuralPath: structural });
        senders.push({
          id, kind: 'sender',
          targetWindow: { expression: exprStr(callee.object.object), classification: target },
          data: { expression: dataNode ? exprStr(dataNode) : '', location: dataNode ? locOf(dataNode) : null, snippet: dataNode ? snippetOf(content, dataNode, 200) : '' },
          targetOrigin: { expression: originNode ? exprStr(originNode) : '', classification: targetOrigin.classification, value: targetOrigin.value || null },
          location: locOf(node), snippet: snippetOf(content, node, 250),
          _dataNode: dataNode, _originNode: originNode,
        });
        return;
      }
      // --- aliased postMessage: pm(data, origin) where pm = window.parent.postMessage ---
      if (callee && callee.type === 'Identifier' && pmAliases.has(callee.name)) {
        const objStr = pmAliases.get(callee.name);
        const dataNode = node.arguments[0];
        const originNode = node.arguments[1];
        const targetOrigin = classifyTargetOrigin(originNode);
        const target = classifyTargetWindow(objStr, content);
        const structural = `sender:alias:${callee.name}:${node.loc ? node.loc.start.line : 0}`;
        const id = stableId({ scriptHash: hash, kind: 'sender', name: slug(callee.name), structuralPath: structural });
        senders.push({
          id, kind: 'sender',
          targetWindow: { expression: objStr, classification: target },
          data: { expression: dataNode ? exprStr(dataNode) : '', location: dataNode ? locOf(dataNode) : null, snippet: dataNode ? snippetOf(content, dataNode, 200) : '' },
          targetOrigin: { expression: originNode ? exprStr(originNode) : '', classification: targetOrigin.classification, value: targetOrigin.value || null },
          location: locOf(node), snippet: snippetOf(content, node, 250),
          _dataNode: dataNode, _originNode: originNode,
        });
        return;
      }
      if (!callee || callee.type !== 'MemberExpression') return;
      const prop = callee.property && (callee.property.name || callee.property.value);
      const objStr = callee.object ? exprStr(callee.object) : '';
      // --- v4: message-bus publish sender: bus.publish(data, origin) / bus.sendMessage(data, origin) ---
      // Only for bus/message/emitter objects; a generic .publish() elsewhere is not claimed.
      if (['publish', 'sendMessage', 'post'].includes(prop) && /bus|message|emitter/i.test(objStr) && node.arguments.length >= 1) {
        const dataNode = node.arguments[0];
        const originNode = node.arguments[1];
        const targetOrigin = classifyTargetOrigin(originNode);
        const structural = `sender:bus:${prop}:${node.loc ? node.loc.start.line : 0}`;
        const id = stableId({ scriptHash: hash, kind: 'sender', name: slug(objStr), structuralPath: structural });
        senders.push({
          id, kind: 'sender',
          targetWindow: { expression: objStr, classification: 'message-bus' },
          data: { expression: dataNode ? exprStr(dataNode) : '', location: dataNode ? locOf(dataNode) : null, snippet: dataNode ? snippetOf(content, dataNode, 200) : '' },
          targetOrigin: { expression: originNode ? exprStr(originNode) : '', classification: targetOrigin.classification, value: targetOrigin.value || null },
          location: locOf(node), snippet: snippetOf(content, node, 250),
          _dataNode: dataNode, _originNode: originNode,
        });
        return;
      }
      // --- listener registration ---
      if (prop === 'addEventListener' && isMessageString(node.arguments[0])) {
        const cbNode = node.arguments[1];
        const resolved = resolveCallback(cbNode, fns, content, mapVars, 0, { callSites, enclosingFn: enclosingFunctionOf(path) });
        const ctx = registrationContext(path);
        // Wrapper-internal registration: the callback is a parameter of the
        // enclosing function (e.g. onMessage(handler) { addEventListener('message', handler) }).
        // It is materialised at call sites; if no call site exists it stays
        // as an UNKNOWN listener (fixture 10). Call-site listeners replace it (see post-pass).
        let wrapperInternal = false;
        try {
          const fnParent = path.getFunctionParent();
          if (fnParent && cbNode && cbNode.type === 'Identifier') {
            const params = (fnParent.node.params || []).map((pr) => pr.name).filter(Boolean);
            wrapperInternal = params.includes(cbNode.name);
          }
        } catch { /* getFunctionParent unavailable on some paths; treat as concrete */ }
        const resolutions = resolved.candidates ? resolved.candidates : [resolved];
        resolutions.forEach((r, ri) => {
          const cb = analyseCallback(r.fnNode, content);
          const name = r.name;
          const structural = `listener:${objStr}:${name}:${node.loc ? node.loc.start.line : 0}${resolutions.length > 1 ? `:alt${ri}` : ''}`;
          const id = stableId({ scriptHash: hash, kind: 'listener', name: slug(name), structuralPath: structural });
          listeners.push({
            id, kind: 'listener', registration: { object: objStr, location: locOf(node), snippet: snippetOf(content, node, 250) },
            callback: { name, kind: r.kind, resolution: r.resolution, fnKind: r.fnKind || null, ...(r.forwardedTo ? { forwardedTo: r.forwardedTo } : {}), location: r.fnNode ? locOf(r.fnNode) : locOf(cbNode) },
            eventParam: cb.eventParam, reads: cb.reads, sinks: cb.sinks, destructured: cb.destructured,
            context: ctx, lifecycle: { removedOnUnmount: false, live: true }, _callbackNode: r.fnNode, _callbackBody: cb.bodyNode,
            _wrapperInternal: wrapperInternal, _wrapperParam: wrapperInternal ? cbNode.name : null,
          });
        });
        return;
      }
      // --- sender: *.postMessage(data, targetOrigin) ---
      if (prop === 'postMessage') {
        const dataNode = node.arguments[0];
        const originNode = node.arguments[1];
        const targetOrigin = classifyTargetOrigin(originNode);
        const target = classifyTargetWindow(callee.object, content);
        const structural = `sender:${objStr}:${node.loc ? node.loc.start.line : 0}`;
        const id = stableId({ scriptHash: hash, kind: 'sender', name: slug(objStr), structuralPath: structural });
        senders.push({
          id, kind: 'sender',
          targetWindow: { expression: objStr, classification: target },
          data: { expression: dataNode ? exprStr(dataNode) : '', location: dataNode ? locOf(dataNode) : null, snippet: dataNode ? snippetOf(content, dataNode, 200) : '' },
          targetOrigin: { expression: originNode ? exprStr(originNode) : '', classification: targetOrigin.classification, value: targetOrigin.value || null },
          location: locOf(node), snippet: snippetOf(content, node, 250),
          _dataNode: dataNode, _originNode: originNode,
        });
      }
    },
    AssignmentExpression(path) {
      const node = path.node;
      if (node.left && node.left.type === 'MemberExpression') {
        const prop = node.left.property && (node.left.property.name || node.left.property.value);
        if (prop === 'onmessage') {
          const resolved = resolveCallback(node.right, fns, content, mapVars, 0, { callSites, enclosingFn: enclosingFunctionOf(path) });
          const objStr = exprStr(node.left.object);
          const resolutions = resolved.candidates ? resolved.candidates : [resolved];
          resolutions.forEach((r, ri) => {
            const cb = analyseCallback(r.fnNode, content);
            const structural = `listener:onmessage:${objStr}:${node.loc ? node.loc.start.line : 0}${resolutions.length > 1 ? `:alt${ri}` : ''}`;
            const id = stableId({ scriptHash: hash, kind: 'listener', name: slug(r.name), structuralPath: structural });
            listeners.push({
              id, kind: 'listener', registration: { object: objStr, via: 'onmessage', location: locOf(node), snippet: snippetOf(content, node, 250) },
              callback: { name: r.name, kind: r.kind, resolution: r.resolution, fnKind: r.fnKind || null, ...(r.forwardedTo ? { forwardedTo: r.forwardedTo } : {}), location: r.fnNode ? locOf(r.fnNode) : locOf(node.right) },
              eventParam: cb.eventParam, reads: cb.reads, sinks: cb.sinks, destructured: cb.destructured,
              context: registrationContext(path), lifecycle: { removedOnUnmount: false, live: true }, _callbackNode: r.fnNode, _callbackBody: cb.bodyNode,
            });
          });
        }
      }
    },
  });
  // v9: SDK event-bus forwarding + framework lifecycle removal.
  // A real message listener that re-emits the event into a bus
  // (bus.emit('auth', event)) makes the bus's subscribers listeners of
  // the underlying postMessage, with the hop recorded on the listener
  // (registration.via 'bus:<bus>:<channel>', _busHop). A subscription
  // whose channel has no matching forward is NOT attributed, and a
  // subscription already claimed by the wrapper path (the bus method
  // itself registers the listener) is not double-counted.
  // A listener whose callback is removed by a matching
  // removeEventListener('message', sameHandler) in a lifecycle cleanup
  // (useEffect return, onUnmounted, onDestroy, componentWillUnmount)
  // is marked lifecycle.live=false — it is not reported as live.
  const busForwardsVerified = [];
  // v10: resolve a bus identifier to the module it was imported from
  // (relative path, or null for a local binding). Two files can import
  // different bus modules under the same identifier — the module, not
  // the identifier, is the bus's identity across files.
  const busModuleOf = (busExpr) => {
    if (!moduleContext || !moduleContext.importsByFile) return null;
    const imps = moduleContext.importsByFile.get(filePath);
    if (!imps) return null;
    if (!/^[A-Za-z_$][\w$]*$/.test(busExpr)) return null;
    const imp = imps.get(busExpr);
    return imp ? imp.fromFile : null;
  };
  try {
    const fw = analyseFramework({ ast, content });
    const claimedSubCalls = new Set();
    const pushBusListener = (sub, hop) => {
      if (claimedSubCalls.has(sub.callNode.start)) return;
      if (listeners.some((l) => l.registration.location && sub.location &&
          l.registration.location.start.line === sub.location.start.line &&
          l.registration.location.start.column === sub.location.start.column)) return;
      claimedSubCalls.add(sub.callNode.start);
      const resolved = resolveCallback(sub.handlerNode, fns, content, mapVars);
      const resolutions = resolved.candidates ? resolved.candidates : [resolved];
      resolutions.forEach((r, ri) => {
        const cb = analyseCallback(r.fnNode, content);
        const structural = `listener:bus:${sub.bus}:${sub.channel}:${r.name}:${sub.callNode.loc ? sub.callNode.loc.start.line : 0}${resolutions.length > 1 ? `:alt${ri}` : ''}`;
        const id = stableId({ scriptHash: hash, kind: 'listener', name: slug(r.name), structuralPath: structural });
        listeners.push({
          id, kind: 'listener',
          registration: { object: sub.bus, via: `bus:${sub.bus}:${sub.channel}`, location: sub.location, snippet: sub.snippet },
          callback: { name: r.name, kind: r.kind, resolution: r.resolution, fnKind: r.fnKind || null, ...(r.forwardedTo ? { forwardedTo: r.forwardedTo } : {}), location: r.fnNode ? locOf(r.fnNode) : locOf(sub.handlerNode) },
          eventParam: cb.eventParam, reads: cb.reads, sinks: cb.sinks, destructured: cb.destructured,
          context: { conditional: false, async: false, inSetTimeout: false },
          lifecycle: { removedOnUnmount: false, live: true },
          _busHop: hop, _callbackNode: r.fnNode, _callbackBody: cb.bodyNode,
        });
      });
    };
    for (const fwd of fw.busForwards) {
      if (!fwd.callNode) continue;
      const outer = listeners.find((l) => l._callbackNode && fwd.callNode.start >= l._callbackNode.start && fwd.callNode.end <= l._callbackNode.end);
      if (!outer) continue;
      const forwarded = fwd.argExpr === outer.eventParam ? 'event'
        : fwd.argExpr === `${outer.eventParam}.data` ? 'event.data' : 'data';
      busForwardsVerified.push({ bus: fwd.bus, channel: fwd.channel, forwarded, outerListenerId: outer.id, outerFile: filePath, busModule: busModuleOf(fwd.bus) });
      for (const sub of fw.busSubscriptions) {
        if (sub.bus !== fwd.bus || sub.channel !== fwd.channel) continue;
        pushBusListener(sub, { bus: sub.bus, channel: sub.channel, forwarded, outerListenerId: outer.id });
      }
    }
    // Cross-file forwards (moduleContext.busForwards: static bus+channel+file
    // from modules.js). The subscriber is attributed with outerListenerId
    // null; project.js verifies the forward against the emitting file's
    // analysed listeners and drops the attribution if it was not a real
    // message listener after all. v10: the bus MODULE must match too —
    // a subscriber importing busA and an emitter importing busB are
    // different buses even when both identifiers are `bus` and the
    // channel is the same. A local bus (no import on either side) can
    // never forward across files, so it never matches here.
    if (moduleContext && moduleContext.busForwards) {
      for (const sub of fw.busSubscriptions) {
        const subModule = busModuleOf(sub.bus);
        const xf = moduleContext.busForwards.find((b) => b.bus === sub.bus && b.channel === sub.channel && b.file !== filePath &&
          b.busModule != null && subModule != null && b.busModule === subModule);
        if (!xf) continue;
        pushBusListener(sub, { bus: sub.bus, channel: sub.channel, forwarded: 'unknown', outerListenerId: null, outerFile: xf.file, busModule: xf.busModule });
      }
    }
    // Lifecycle removals: a removeEventListener('message', handler) whose
    // handler resolves to the same function node as a listener's callback
    // (or names the same member handler) marks that listener not-live.
    for (const rem of fw.lifecycleRemovals) {
      let targetNode = null;
      if (rem.handlerNode.type === 'Identifier') {
        const hit = fns.get(rem.handlerNode.name);
        if (hit) targetNode = hit.node;
      }
      for (const l of listeners) {
        let match = false;
        if (targetNode && l._callbackNode === targetNode) match = true;
        else if (!targetNode && rem.handlerNode.type === 'MemberExpression' && l.callback.name === rem.handlerExpr) match = true;
        else if (!targetNode && rem.handlerNode.type === 'Identifier' && l.callback.name === rem.handlerNode.name && l.callback.resolution !== 'UNKNOWN') match = true;
        if (match) {
          l.lifecycle = { removedOnUnmount: true, removalContext: rem.context, live: false, removalLocation: rem.location };
        }
      }
    }
  } catch { /* framework analysis is additive; never break discovery */ }
  // Post-pass: a wrapper call-site listener replaces the wrapper-internal
  // UNKNOWN placeholder for the same wrapper (fixture 32). If no call site
  // exists, the placeholder stays (fixture 10 — UNKNOWN is correct).
  const callSiteWrappers = new Set(listeners.filter((l) => l.registration && typeof l.registration.via === 'string' && l.registration.via.startsWith('wrapper:')).map((l) => l.registration.via.slice('wrapper:'.length)));
  const finalListeners = listeners.filter((l) => {
    if (!l._wrapperInternal) return true;
    for (const w of callSiteWrappers) {
      const rec = wrappers.get(w);
      if (rec && rec.param === l._wrapperParam) return false;
    }
    return true;
  });
  return { listeners: finalListeners, senders, wrappers: [...wrappers.entries()].map(([name, rec]) => ({ name, ...rec })), busForwards: busForwardsVerified };
}
function classifyTargetOrigin(node) {
  if (!node) return { classification: 'UNKNOWN', value: null };
  if (node.type === 'StringLiteral') {
    if (node.value === '*') return { classification: 'WILDCARD', value: '*' };
    return { classification: 'STATIC', value: node.value };
  }
  if (node.type === 'Identifier' || node.type === 'MemberExpression' || node.type === 'TemplateLiteral' || node.type === 'ConditionalExpression') {
    return { classification: 'DYNAMIC', value: exprStr(node) };
  }
  return { classification: 'UNKNOWN', value: exprStr(node) };
}
function classifyTargetWindow(objNode, content) {
  const s = typeof objNode === 'string' ? objNode : (objNode ? exprStr(objNode) : '');
  if (/window\.parent|parent$/.test(s) && !/opener/.test(s)) return 'parent';
  if (/window\.opener|opener/.test(s)) return 'opener';
  if (/window\.top|\.top$/.test(s)) return 'top';
  if (/contentWindow/.test(s)) return 'frame';
  if (/\.frames/.test(s)) return 'frame';
  if (/event\.source|e\.source|\.source$/.test(s)) return 'event-source';
  if (/window$/.test(s)) return 'window';
  if (/^[A-Za-z_$][\w$]*$/.test(s)) return 'variable-popup-or-window';
  return 'unknown';
}
module.exports = { discover, collectFunctions, collectMapHandlers, resolveCallback, analyseCallback, exprStr, classifyTargetOrigin, classifyTargetWindow };
