'use strict';
// Listener + sender discovery via AST, not string search.
const traverse = require('@babel/traverse').default;
const generate = require('@babel/generator').default;
const { locOf, snippetOf } = require('./parser');
const { stableId, slug } = require('./ids');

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
function collectFunctions(ast) {
  const fns = new Map();
  const aliases = []; // [aliasName, targetName]
  const arrayVars = new Map(); // name -> elements array (AST nodes)
  const set = (name, entry) => { if (name) fns.set(name, entry); };
  traverse(ast, {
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
      if (!n.right || !(n.right.type === 'FunctionExpression' || n.right.type === 'ArrowFunctionExpression')) return;
      // v8: handlers.message = fn — register under the full member name
      // and the bare property name; handleMessage = fn — the latest
      // assignment wins, so a reassigned callback resolves to the version
      // in effect at registration time (traversal order is source order).
      if (n.left.type === 'MemberExpression') {
        const full = exprStr(n.left);
        set(full, { node: n.right, kind: 'assigned-function', path: p });
        const prop = n.left.property && (n.left.property.name || n.left.property.value);
        if (prop && typeof prop === 'string') set(prop, { node: n.right, kind: 'assigned-function', path: p });
      } else if (n.left.type === 'Identifier') {
        set(n.left.name, { node: n.right, kind: 'assigned-function', path: p });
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
function callbackName(node) {
  if (!node) return 'anonymous';
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'MemberExpression') return exprStr(node);
  if (node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression') {
    return node.id ? node.id.name : 'anonymous';
  }
  return node.type;
}
// Resolve a callback expression to a function node where possible.
function resolveCallback(cbNode, fns, content) {
  if (!cbNode) return { kind: 'unknown', fnNode: null, name: 'unknown', resolution: 'UNKNOWN' };
  if (cbNode.type === 'FunctionExpression' || cbNode.type === 'ArrowFunctionExpression') {
    return { kind: 'inline', fnNode: cbNode, name: cbNode.id ? cbNode.id.name : 'anonymous', resolution: 'EXACTLY_RESOLVED' };
  }
  if (cbNode.type === 'Identifier') {
    const hit = fns.get(cbNode.name);
    if (hit) return { kind: 'identifier', fnNode: hit.node, name: cbNode.name, resolution: 'EXACTLY_RESOLVED', fnKind: hit.kind };
    return { kind: 'identifier', fnNode: null, name: cbNode.name, resolution: 'UNKNOWN' };
  }
  if (cbNode.type === 'MemberExpression') {
    const name = exprStr(cbNode);
    const last = name.split('.').pop();
    let hit = fns.get(name) || fns.get(last);
    if (!hit) {
      for (const [k, v] of fns.entries()) { if (k.endsWith(`.${last}`)) { hit = v; break; } }
    }
    if (hit) return { kind: 'member', fnNode: hit.node, name, resolution: 'EXACTLY_RESOLVED', fnKind: hit.kind };
    return { kind: 'member', fnNode: null, name, resolution: 'PARTIALLY_RESOLVED' };
  }
  if (cbNode.type === 'CallExpression' && cbNode.callee && cbNode.callee.type === 'MemberExpression' &&
      cbNode.callee.property && cbNode.callee.property.name === 'bind') {
    const inner = resolveCallback(cbNode.callee.object, fns, content);
    return { ...inner, kind: 'bound', resolution: inner.fnNode ? 'EXACTLY_RESOLVED' : 'PARTIALLY_RESOLVED' };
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
        reads.push({ prop, location: locOf(node), snippet: snippetOf(content, node, 120), via: 'member' });
      }
    }
    if (node.type === 'Identifier' && destructured[node.name] && parent &&
        !(parent.type === 'VariableDeclarator' && parent.id === node) &&
        !(parent.type === 'ObjectProperty' && parent.value === node)) {
      // reading a destructured local counts as a read of that event prop
      if (!reads.some((r) => r.prop === destructured[node.name].eventProp && r.via === 'destructured' && r.location && node.loc && r.location.start.line === node.loc.start.line)) {
        reads.push({ prop: destructured[node.name].eventProp, location: locOf(node), snippet: snippetOf(content, node, 120), via: 'destructured', local: node.name });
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
        if (re.test(calStr)) sinks.push({ kind, callee: calStr, location: locOf(node), snippet: snippetOf(content, node, 200) });
      }
    }
    if (node.type === 'AssignmentExpression' && node.left && node.left.type === 'MemberExpression') {
      const left = exprStr(node.left);
      if (/\.innerHTML$/.test(left) || /\.outerHTML$/.test(left)) {
        sinks.push({ kind: 'innerHTML', callee: left, location: locOf(node), snippet: snippetOf(content, node, 200) });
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
  const fns = collectFunctions(ast);
  const listeners = []; const senders = [];
  // Helper registrations: functions that call addEventListener('message', <param>)
  // Recorded so wrapper cases can be linked; resolved at call sites in v1 as PARTIALLY_RESOLVED.
  const wrappers = new Map(); // helper fn name -> param name
  // v5: a wrapper also counts when its first argument is a *parameter*
  // of the enclosing function (subscribe(type, fn) { addEventListener(type, fn) })
  // — the call site supplies 'message', and the call-site branch checks it.
  const findWrapperCalls = (fnBody, paramNames = []) => {
    const found = [];
    const walk = (node) => {
      if (!node || typeof node.type !== 'string') return;
      if (node.type === 'CallExpression' && node.callee && node.callee.type === 'MemberExpression' &&
          (node.callee.property.name === 'addEventListener' || node.callee.property.value === 'addEventListener') &&
          (isMessageString(node.arguments[0]) || (node.arguments[0] && node.arguments[0].type === 'Identifier' && paramNames.includes(node.arguments[0].name))) &&
          node.arguments[1] && node.arguments[1].type === 'Identifier') {
        found.push(node.arguments[1].name);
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
      for (const param of findWrapperCalls(p.node.body, (p.node.params || []).map((pr) => pr.name).filter(Boolean))) wrappers.set(name, param);
    },
    VariableDeclarator(p) {
      const n = p.node;
      if (n.id && n.id.type === 'Identifier' && n.init && (n.init.type === 'FunctionExpression' || n.init.type === 'ArrowFunctionExpression')) {
        for (const param of findWrapperCalls(n.init.body, (n.init.params || []).map((pr) => pr.name).filter(Boolean))) wrappers.set(n.id.name, param);
      }
    },
    // v4: framework / service wrappers — class methods and object methods
    // whose body registers a message listener with a parameter, e.g.
    // class MessageService { onMessage(h) { addEventListener('message', h) } }
    // const bus = { on(type, fn) { addEventListener('message', fn) } }
    ClassMethod(p) {
      const mName = p.node.key && (p.node.key.name || p.node.key.value);
      if (!mName) return;
      for (const param of findWrapperCalls(p.node.body, (p.node.params || []).map((pr) => pr.name).filter(Boolean))) wrappers.set(mName, param);
    },
    ObjectMethod(p) {
      const mName = p.node.key && (p.node.key.name || p.node.key.value);
      if (!mName) return;
      for (const param of findWrapperCalls(p.node.body, (p.node.params || []).map((pr) => pr.name).filter(Boolean))) wrappers.set(mName, param);
    },
  });
  // Cross-file wrappers supplied by the module graph (Phase 2).
  if (moduleContext && moduleContext.registrationWrappers) {
    for (const [name, param] of moduleContext.registrationWrappers.entries()) {
      if (!wrappers.has(name)) wrappers.set(name, param);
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
      // unrelated method that happens to share a name.
      if (callee && callee.type === 'MemberExpression' && callee.property &&
          wrappers.has(callee.property.name || callee.property.value)) {
        const methodName = callee.property.name || callee.property.value;
        // v5: two-argument wrappers — bus.subscribe('message', fn),
        // emitter.on('message', fn), sdk.addListener('message', fn) — the
        // callback is arguments[1] when arguments[0] is the 'message' string.
        const firstIsMessage = node.arguments[0] && node.arguments[0].type === 'StringLiteral' && node.arguments[0].value === 'message';
        const cbArg = firstIsMessage && node.arguments[1] ? node.arguments[1]
          : methodName === 'on' ? node.arguments[1] : node.arguments[0];
        // For emitter.on('message', fn) the first arg must be the string 'message'.
        if (methodName !== 'on' && methodName !== 'subscribe' && methodName !== 'addListener' || firstIsMessage || node.arguments[0] && node.arguments[0].type !== 'StringLiteral') {
          if (cbArg) {
            const resolved = resolveCallback(cbArg, fns, content);
            const cb = analyseCallback(resolved.fnNode, content);
            const structural = `listener:wrapper:${methodName}:${resolved.name}:${node.loc ? node.loc.start.line : 0}`;
            const id = stableId({ scriptHash: hash, kind: 'listener', name: slug(resolved.name), structuralPath: structural });
            listeners.push({
              id, kind: 'listener', registration: { object: exprStr(callee.object), via: `wrapper:${methodName}`, location: locOf(node), snippet: snippetOf(content, node, 250) },
              callback: { name: resolved.name, kind: resolved.kind, resolution: resolved.fnNode ? 'EXACTLY_RESOLVED' : 'PARTIALLY_RESOLVED', fnKind: resolved.fnKind || null, location: resolved.fnNode ? locOf(resolved.fnNode) : locOf(cbArg) },
              eventParam: cb.eventParam, reads: cb.reads, sinks: cb.sinks, destructured: cb.destructured,
              context: registrationContext(path), _callbackNode: resolved.fnNode, _callbackBody: cb.bodyNode,
            });
            return;
          }
        }
      }
      // --- wrapper call-site: registerMessageHandler(handler) ---
      if (callee && callee.type === 'Identifier' && wrappers.has(callee.name)) {
        const cbNode = node.arguments[0];
        if (cbNode) {
          const resolved = resolveCallback(cbNode, fns, content);
          const cb = analyseCallback(resolved.fnNode, content);
          const structural = `listener:wrapper:${callee.name}:${resolved.name}:${node.loc ? node.loc.start.line : 0}`;
          const id = stableId({ scriptHash: hash, kind: 'listener', name: slug(resolved.name), structuralPath: structural });
          listeners.push({
            id, kind: 'listener', registration: { object: 'window', via: `wrapper:${callee.name}`, location: locOf(node), snippet: snippetOf(content, node, 250) },
            callback: { name: resolved.name, kind: resolved.kind, resolution: resolved.fnNode ? 'EXACTLY_RESOLVED' : 'PARTIALLY_RESOLVED', fnKind: resolved.fnKind || null, location: resolved.fnNode ? locOf(resolved.fnNode) : locOf(cbNode) },
            eventParam: cb.eventParam, reads: cb.reads, sinks: cb.sinks, destructured: cb.destructured,
            context: registrationContext(path), _callbackNode: resolved.fnNode, _callbackBody: cb.bodyNode,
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
            const resolved = resolveCallback(cbNode, fns, content);
            const cb = analyseCallback(resolved.fnNode, content);
            const structural = `listener:alias:${callee.name}:${resolved.name}:${node.loc ? node.loc.start.line : 0}`;
            const id = stableId({ scriptHash: hash, kind: 'listener', name: slug(resolved.name), structuralPath: structural });
            listeners.push({
              id, kind: 'listener', registration: { object: aelAliases.get(callee.name), via: `alias:${callee.name}`, location: locOf(node), snippet: snippetOf(content, node, 250) },
              callback: { name: resolved.name, kind: resolved.kind, resolution: resolved.resolution, fnKind: resolved.fnKind || null, location: resolved.fnNode ? locOf(resolved.fnNode) : locOf(cbNode) },
              eventParam: cb.eventParam, reads: cb.reads, sinks: cb.sinks, destructured: cb.destructured,
              context: registrationContext(path), _callbackNode: resolved.fnNode, _callbackBody: cb.bodyNode,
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
        const resolved = resolveCallback(cbNode, fns, content);
        const ctx = registrationContext(path);
        const cb = analyseCallback(resolved.fnNode, content);
        const name = resolved.name;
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
        const structural = `listener:${objStr}:${name}:${node.loc ? node.loc.start.line : 0}`;
        const id = stableId({ scriptHash: hash, kind: 'listener', name: slug(name), structuralPath: structural });
        listeners.push({
          id, kind: 'listener', registration: { object: objStr, location: locOf(node), snippet: snippetOf(content, node, 250) },
          callback: { name, kind: resolved.kind, resolution: resolved.resolution, fnKind: resolved.fnKind || null, location: resolved.fnNode ? locOf(resolved.fnNode) : locOf(cbNode) },
          eventParam: cb.eventParam, reads: cb.reads, sinks: cb.sinks, destructured: cb.destructured,
          context: ctx, _callbackNode: resolved.fnNode, _callbackBody: cb.bodyNode,
          _wrapperInternal: wrapperInternal, _wrapperParam: wrapperInternal ? cbNode.name : null,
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
          const resolved = resolveCallback(node.right, fns, content);
          const cb = analyseCallback(resolved.fnNode, content);
          const objStr = exprStr(node.left.object);
          const structural = `listener:onmessage:${objStr}:${node.loc ? node.loc.start.line : 0}`;
          const id = stableId({ scriptHash: hash, kind: 'listener', name: slug(resolved.name), structuralPath: structural });
          listeners.push({
            id, kind: 'listener', registration: { object: objStr, via: 'onmessage', location: locOf(node), snippet: snippetOf(content, node, 250) },
            callback: { name: resolved.name, kind: resolved.kind, resolution: resolved.resolution, fnKind: resolved.fnKind || null, location: resolved.fnNode ? locOf(resolved.fnNode) : locOf(node.right) },
            eventParam: cb.eventParam, reads: cb.reads, sinks: cb.sinks, destructured: cb.destructured,
            context: registrationContext(path), _callbackNode: resolved.fnNode, _callbackBody: cb.bodyNode,
          });
        }
      }
    },
  });
  // Post-pass: a wrapper call-site listener replaces the wrapper-internal
  // UNKNOWN placeholder for the same wrapper (fixture 32). If no call site
  // exists, the placeholder stays (fixture 10 — UNKNOWN is correct).
  const callSiteWrappers = new Set(listeners.filter((l) => l.registration && typeof l.registration.via === 'string' && l.registration.via.startsWith('wrapper:')).map((l) => l.registration.via.slice('wrapper:'.length)));
  const finalListeners = listeners.filter((l) => {
    if (!l._wrapperInternal) return true;
    for (const w of callSiteWrappers) {
      if (wrappers.get(w) === l._wrapperParam) return false;
    }
    return true;
  });
  return { listeners: finalListeners, senders, wrappers: [...wrappers.entries()].map(([name, param]) => ({ name, param })) };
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
module.exports = { discover, collectFunctions, resolveCallback, analyseCallback, exprStr, classifyTargetOrigin, classifyTargetWindow };
