'use strict';
// Phase 3 — multi-hop interprocedural dataflow + control-flow guard analysis.
// Deterministic AST tracing only. No LLM, no guessing: a hop is CONFIRMED
// only when the callee body is in the analysed file (or moduleContext);
// otherwise it is PARTIALLY_RESOLVED / UNKNOWN.
const { locOf } = require('./parser');
const { exprStr } = require('./discovery');

function walk(node, fn, parent = null) {
  if (!node || typeof node.type !== 'string') return;
  fn(node, parent);
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'start' || k === 'end') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach((c) => walk(c, fn, node));
    else if (v && typeof v.type === 'string') walk(v, fn, node);
  }
}

const SINK_RE = /\.(postMessage|fetch)\s*\(|fetch\s*\(|eval\s*\(|innerHTML\s*=|document\.write\s*\(|localStorage\.setItem|sessionStorage\.setItem|window\.open\s*\(/;
const SINK_KINDS = ['postMessage', 'fetch', 'eval', 'innerHTML', 'document.write', 'localStorage', 'sessionStorage', 'window.open'];

function sinkKindOf(str) {
  for (const k of SINK_KINDS) if (str.includes(k)) return k;
  return 'unknown-sink';
}

// Build a function map for one file: name -> { node, params, kind }.
// Covers FunctionDeclaration, const/let f = function/arrow, class methods,
// object methods. Imported helpers come from moduleContext.dataHelpers
// (name -> { reachesSink, file }) and are marked external.
function buildFunctionMap(ast, moduleContext) {
  const map = new Map();
  walk(ast, (n) => {
    if (n.type === 'FunctionDeclaration' && n.id) {
      map.set(n.id.name, { node: n, params: (n.params || []).map((p) => p.name || exprStr(p)), kind: 'function', file: null });
    }
    if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier' && n.init &&
        (n.init.type === 'ArrowFunctionExpression' || n.init.type === 'FunctionExpression')) {
      map.set(n.id.name, { node: n.init, params: (n.init.params || []).map((p) => p.name || exprStr(p)), kind: 'arrow', file: null });
    }
    if (n.type === 'ClassMethod' && n.key) {
      map.set(n.key.name || n.key.value, { node: n, params: (n.params || []).map((p) => p.name || exprStr(p)), kind: 'method', file: null });
    }
  });
  if (moduleContext && moduleContext.dataHelpers) {
    for (const [name, info] of moduleContext.dataHelpers.entries()) {
      if (!map.has(name)) map.set(name, { node: null, params: [], kind: 'external', file: info.file || null, reachesSink: info.reachesSink });
    }
  }
  return map;
}

// Does a function body contain a sink that receives a given variable?
function bodySinks(fnNode, varNames) {
  const out = [];
  if (!fnNode) return out;
  walk(fnNode, (n) => {
    if (n.type === 'CallExpression' || n.type === 'AssignmentExpression') {
      const s = exprStr(n);
      if (SINK_RE.test(s)) {
        const hits = varNames.some((v) => new RegExp(`\\b${v}\\b`).test(s));
        out.push({ kind: sinkKindOf(s), snippet: s.slice(0, 200), location: locOf(n), dataReachesSink: hits });
      }
    }
  });
  return out;
}

// Trace event.data from a listener callback through up to maxDepth hops.
// A hop: assignment (data -> var), call (data passed to fn), return
// (fn returns a data-derived value), await / .then continuation.
function traceDataflow({ ast, listener, content, moduleContext = null, maxDepth = 5 }) {
  const fnNode = listener && listener._callbackNode;
  const hops = [];
  if (!fnNode || !ast) return { hops, maxDepth: 0, reachesSink: false, sinkKinds: [], resolution: 'UNKNOWN', note: 'callback unresolved' };
  const fnMap = buildFunctionMap(ast, moduleContext);
  const dataVars = new Set();
  const eventParam = listener.eventParam;
  for (const [local, info] of Object.entries(listener.destructured || {})) {
    if (info.eventProp === 'data') dataVars.add(local);
  }
  // isDataExpr checks the CURRENT function's data-carrying variables
  // (the vars set threaded through the queue), not just listener-level
  // vars — otherwise a callee parameter (e.g. payload in step1) is never
  // recognised as data and the next hop is missed.
  const isDataExpr = (node, vars = dataVars) => {
    if (!node) return false;
    const s = exprStr(node);
    if (/\.data$/.test(s) || (eventParam && s.includes(`${eventParam}.data`))) return true;
    if (node.type === 'Identifier') return vars.has(node.name);
    return [...vars].some((v) => new RegExp(`\\b${v}\\b`).test(s));
  };

  const visited = new Set();
  const queue = [{ node: fnNode, vars: new Set(dataVars), depth: 0, via: 'listener-callback' }];
  let reachesSink = false;
  const sinkKinds = new Set();

  while (queue.length) {
    const { node, vars, depth, via } = queue.shift();
    if (depth > maxDepth) continue;
    // Assignments inside this function body that derive new vars from data.
    walk(node, (n) => {
      if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier' && n.init && isDataExpr(n.init, vars)) {
        if (!vars.has(n.id.name)) {
          vars.add(n.id.name);
          // v5: name the transformation — JSON.parse / JSON.stringify /
          // URLSearchParams / URL parsing of a data value is a distinct
          // hop kind, so the chain shows what happened to the data.
          let hopKind = 'assignment';
          if (n.init.type === 'CallExpression' && n.init.callee && n.init.callee.type === 'MemberExpression') {
            const cal = `${n.init.callee.object && n.init.callee.object.name || ''}.${n.init.callee.property && (n.init.callee.property.name || n.init.callee.property.value) || ''}`;
            if (cal === 'JSON.parse') hopKind = 'json-parse';
            else if (cal === 'JSON.stringify') hopKind = 'json-stringify';
          }
          if (n.init.type === 'NewExpression' && n.init.callee) {
            if (n.init.callee.name === 'URLSearchParams') hopKind = 'url-params';
            else if (n.init.callee.name === 'URL') hopKind = 'url-parse';
          }
          hops.push({ depth, kind: hopKind, var: n.id.name, from: exprStr(n.init).slice(0, 120), via, location: locOf(n), resolution: 'CONFIRMED' });
        }
      }
      // v4: destructuring from a data value — const {token} = event.data,
      // const [first] = event.data.items — each bound local carries data.
      if (n.type === 'VariableDeclarator' && n.init && isDataExpr(n.init, vars)) {
        const bound = [];
        const collectPattern = (pat) => {
          if (!pat) return;
          if (pat.type === 'Identifier') bound.push(pat.name);
          else if (pat.type === 'ObjectPattern') for (const pr of pat.properties || []) collectPattern(pr.value || pr.argument);
          else if (pat.type === 'ArrayPattern') for (const el of pat.elements || []) collectPattern(el);
          else if (pat.type === 'RestElement') collectPattern(pat.argument);
          else if (pat.type === 'AssignmentPattern') collectPattern(pat.left);
        };
        collectPattern(n.id);
        for (const b of bound) {
          if (!vars.has(b)) {
            vars.add(b);
            hops.push({ depth, kind: 'destructuring', var: b, from: exprStr(n.init).slice(0, 120), via, location: locOf(n), resolution: 'CONFIRMED' });
          }
        }
      }
      // v4: object-property carrier — out.token = event.data (or a data var);
      // the object itself then carries data, so out.token / out reach sinks.
      if (n.type === 'AssignmentExpression' && n.left && n.left.type === 'MemberExpression' && n.right && isDataExpr(n.right, vars)) {
        const objName = n.left.object && n.left.object.type === 'Identifier' ? n.left.object.name : null;
        if (objName && !vars.has(objName)) {
          vars.add(objName);
          hops.push({ depth, kind: 'object-property', var: objName, from: exprStr(n.right).slice(0, 120), via, location: locOf(n), resolution: 'CONFIRMED' });
        }
      }
      if (n.type === 'AssignmentExpression' && n.left && n.left.type === 'Identifier' && isDataExpr(n.right, vars)) {
        if (!vars.has(n.left.name)) {
          vars.add(n.left.name);
          hops.push({ depth, kind: 'assignment', var: n.left.name, from: exprStr(n.right).slice(0, 120), via, location: locOf(n), resolution: 'CONFIRMED' });
        }
      }
    });
    // Calls: data passed to a function -> follow it one hop deeper.
    const calls = [];
    walk(node, (n) => {
      if (n.type === 'CallExpression' && n.callee && n.callee.type === 'Identifier') {
        const fnName = n.callee.name;
        const argIdx = (n.arguments || []).findIndex((a) => isDataExpr(a, vars));
        if (argIdx >= 0) calls.push({ fnName, argIdx, node: n });
      }
      // Promise.then(data => ...) continuation
      if (n.type === 'CallExpression' && n.callee && n.callee.type === 'MemberExpression' &&
          n.callee.property && n.callee.property.name === 'then' &&
          n.arguments[0] && (n.arguments[0].type === 'ArrowFunctionExpression' || n.arguments[0].type === 'FunctionExpression')) {
        const cb = n.arguments[0];
        const param = cb.params && cb.params[0] ? (cb.params[0].name || exprStr(cb.params[0])) : null;
        if (param) {
          hops.push({ depth, kind: 'promise-then', var: param, from: 'Promise.then continuation', via, location: locOf(n), resolution: 'CONFIRMED' });
          if (depth < maxDepth && !visited.has(`then:${locOf(n) ? locOf(n).start.line : '?'}`)) {
            visited.add(`then:${locOf(n) ? locOf(n).start.line : '?'}`);
            queue.push({ node: cb, vars: new Set([param]), depth: depth + 1, via: 'promise-then' });
          }
        }
      }
      // await expr
      if (n.type === 'AwaitExpression' && isDataExpr(n.argument, vars)) {
        hops.push({ depth, kind: 'await', var: exprStr(n.argument).slice(0, 120), from: 'awaited data expression', via, location: locOf(n), resolution: 'CONFIRMED' });
      }
    });
    for (const c of calls) {
      const target = fnMap.get(c.fnName);
      if (!target) {
        hops.push({ depth, kind: 'call-unresolved', fn: c.fnName, via, location: locOf(c.node), resolution: 'PARTIALLY_RESOLVED', note: `callee ${c.fnName} body not in analysed file; flow beyond the call is unresolved` });
        continue;
      }
      if (target.kind === 'external') {
        hops.push({ depth, kind: 'call-external', fn: c.fnName, via, location: locOf(c.node), resolution: target.reachesSink ? 'CONFIRMED' : 'PARTIALLY_RESOLVED', note: `imported helper ${c.fnName} ${target.reachesSink ? 'reaches a sink' : 'has no sink observed'} (${target.file || 'unknown file'})` });
        if (target.reachesSink) { reachesSink = true; sinkKinds.add('helper-sink'); }
        continue;
      }
      const key = `${c.fnName}@${depth}`;
      if (visited.has(key)) continue;
      visited.add(key);
      const paramName = target.params[c.argIdx] || target.params[0];
      hops.push({ depth, kind: 'call', fn: c.fnName, via, location: locOf(c.node), resolution: 'CONFIRMED', note: paramName ? `data flows into parameter ${paramName}` : 'data flows into callee' });
      if (depth < maxDepth && target.node) {
        const nextVars = new Set(paramName ? [paramName] : []);
        // Return of a data-derived value inside the callee counts as a hop out.
        walk(target.node, (rn) => {
          if (rn.type === 'ReturnStatement' && rn.argument && [...nextVars].some((v) => new RegExp(`\\b${v}\\b`).test(exprStr(rn.argument)))) {
            hops.push({ depth: depth + 1, kind: 'return', fn: c.fnName, via, location: locOf(rn), resolution: 'CONFIRMED', note: 'callee returns a data-derived value' });
          }
        });
        queue.push({ node: target.node, vars: nextVars, depth: depth + 1, via: c.fnName });
      }
    }
    // Sinks in this function body.
    for (const s of bodySinks(node, [...vars])) {
      if (s.dataReachesSink) {
        reachesSink = true;
        sinkKinds.add(s.kind);
        hops.push({ depth, kind: 'sink', sink: s.kind, snippet: s.snippet.slice(0, 120), via, location: s.location, resolution: 'CONFIRMED' });
      }
    }
    // try/catch: data used inside a catch block is a separate branch.
    walk(node, (n) => {
      if (n.type === 'CatchClause' && n.param) {
        const paramName = n.param.name || exprStr(n.param);
        const catchUsesData = (() => { let f = false; walk(n.body, (x) => { if (x.type === 'Identifier' && vars.has(x.name)) f = true; }); return f; })();
        if (catchUsesData) {
          hops.push({ depth, kind: 'catch-branch', var: paramName, via, location: locOf(n), resolution: 'PARTIALLY_RESOLVED', note: 'data reachable in catch branch; error path is a separate control-flow branch' });
        }
      }
    });
  }

  const maxReached = hops.reduce((m, h) => Math.max(m, h.depth), 0);
  const unresolved = hops.some((h) => h.resolution === 'PARTIALLY_RESOLVED');
  return {
    hops,
    maxDepth: maxReached,
    reachesSink,
    sinkKinds: [...sinkKinds],
    resolution: reachesSink ? 'CONFIRMED' : (unresolved ? 'PARTIALLY_RESOLVED' : 'NOT_OBSERVED'),
    note: reachesSink
      ? `event.data reaches a sink in ${maxReached + 1} hop(s)`
      : 'no sink reached by event.data within the analysed hops; deeper interprocedural flow is PARTIALLY_RESOLVED unless the callee body was analysed',
  };
}

// Phase 3 — control-flow guard analysis for one listener callback.
// For each sink, determine the branch context: inside a validated if,
// after an early-return/throw guard, inside try (catch returns), in an
// else/alternate branch (unguarded), or unguarded. Never claims a guard
// the AST does not show.
function analyseControlFlow({ fnNode, validations, sinks, content }) {
  if (!fnNode) return { guards: [], operations: (sinks || []).map((s) => ({ ...s, guardKind: 'unknown-callback', validationLinked: false })), resolution: 'UNKNOWN' };
  // v18: dead-exact validations guard nothing — exclude them before any
  // polarity or switch-case reasoning (same rule as origin.js
  // liveValidations; the dead records stay in the caller's `validations`
  // so the dead check remains inspectable there).
  const { deadExactReason } = require('./origin');
  const liveValidations = (validations || []).filter((v) => v.kind !== 'DEAD_EXACT_ORIGIN_VALIDATION');
  // v13: guard polarity, mirroring origin.js — a test's truth value only
  // implies "origin validated" for a POSITIVE check (origin === trusted,
  // allowlist.has, regex.test, ...). A NEGATIVE check (origin !== trusted)
  // validates the alternate branch and the code after a return/throw in
  // its consequent, never the consequent itself. Polarity here is read
  // off the recorded validation expressions (operator carries the sign),
  // with structural ! / && / || handling. Column-aware ranges: a
  // minified one-line `if (...) return; sink` must link.
  const posBefore = (a, b) => a.line < b.line || (a.line === b.line && a.column < b.column);
  const posInRange = (pos, range) => Boolean(range && pos && !posBefore(pos, range.start) && !posBefore(range.end, pos));
  const sinkPos = (s) => (s.location ? { line: s.location.start.line, column: s.location.start.column } : null);
  const polarityOfTest = (node) => {
    if (!node) return 0;
    if (node.type === 'UnaryExpression' && node.operator === '!') return -polarityOfTest(node.argument);
    if (node.type === 'LogicalExpression' && node.operator === '&&') {
      const l = polarityOfTest(node.left), r = polarityOfTest(node.right);
      if (l === 1 || r === 1) return 1;
      if (l === -1 && r === -1) return -1;
      return 0;
    }
    if (node.type === 'LogicalExpression' && node.operator === '||') {
      const l = polarityOfTest(node.left), r = polarityOfTest(node.right);
      if (l === 1 && r === 1) return 1;
      if (l === -1 && r === -1) return -1;
      return 0;
    }
    if (node.type === 'BinaryExpression') {
      // Same indexOf-sentinel / boolean-literal special cases as origin.js
      // (v13): `indexOf(...) === -1` is negative, `=== false` flips the
      // other side. They run before the validation-expression fallback,
      // whose recorded operator (`===` for the indexOf PARTIAL validation)
      // would otherwise misread them.
      const idx = indexOfComparisonPolarity(node);
      if (idx !== null) return idx;
      const bl = booleanLiteralPolarity(node);
      if (bl !== null) return bl;
    }
    const s = exprStr(node);
    const hit = liveValidations.find((v) => v.expression && s.includes(v.expression.slice(0, 30)));
    if (hit) return (hit.operator === '!==' || hit.operator === '!=') ? -1 : 1;
    return 0;
  };
  // v13 helpers for polarityOfTest (see origin.js for the semantics).
  const indexOfComparisonPolarity = (node) => {
    if (node.type !== 'BinaryExpression') return null;
    const sides = [node.left, node.right];
    const callSide = sides.find((s) => s && s.type === 'CallExpression' && s.callee && s.callee.type === 'MemberExpression' &&
      (s.callee.property.name === 'indexOf' || s.callee.property.value === 'indexOf'));
    if (!callSide) return null;
    // Babel parses `-1` as UnaryExpression(-, NumericLiteral 1), never as
    // a NumericLiteral with value -1 — resolve the numeric value first.
    const numValue = (s) => {
      if (!s) return null;
      if (s.type === 'NumericLiteral') return s.value;
      if (s.type === 'UnaryExpression' && s.operator === '-' && s.argument && s.argument.type === 'NumericLiteral') return -s.argument.value;
      if (s.type === 'UnaryExpression' && s.operator === '+' && s.argument && s.argument.type === 'NumericLiteral') return s.argument.value;
      return null;
    };
    const numSide = sides.find((s) => numValue(s) !== null);
    if (!numSide) return null;
    const numVal = numValue(numSide);
    if (numVal !== -1 && numVal !== 0) return null;
    const flipped = node.left === numSide;
    const op = flipped ? ({ '===': '===', '!==': '!==', '==': '==', '!=': '!=', '>': '<', '>=': '<=', '<': '>', '<=': '>=' }[node.operator] || node.operator) : node.operator;
    if (numVal === -1) {
      if (op === '===' || op === '==') return -1;
      if (op === '!==' || op === '!=') return 1;
      if (op === '<' || op === '<=') return -1;
      if (op === '>' || op === '>=') return 1;
      return 0;
    }
    if (op === '===' || op === '==') return 1;
    if (op === '!==' || op === '!=') return -1;
    return 0;
  };
  const booleanLiteralPolarity = (node) => {
    if (node.type !== 'BinaryExpression') return null;
    const sides = [node.left, node.right];
    const litSide = sides.find((s) => s && s.type === 'BooleanLiteral');
    if (!litSide) return null;
    const other = node.left === litSide ? node.right : node.left;
    const p = polarityOfTest(other);
    if (p === 0) return null;
    if (node.operator === '===' || node.operator === '==') return litSide.value ? p : -p;
    if (node.operator === '!==' || node.operator === '!=') return litSide.value ? -p : p;
    return null;
  };
  const guards = [];
  const hasValidationIn = (node) => polarityOfTest(node) !== 0;
  const blockReturns = (block) => {
    if (!block) return false;
    if (block.type === 'ReturnStatement' || block.type === 'ThrowStatement') return true;
    if (block.type === 'BlockStatement') return block.body.some((s) => s.type === 'ReturnStatement' || s.type === 'ThrowStatement');
    return false;
  };
  const switchValidation = liveValidations.find((v) => v.operator === 'switch-case');
  walk(fnNode, (n) => {
    if (n.type === 'IfStatement') {
      const validated = hasValidationIn(n.test);
      guards.push({
        kind: validated ? 'validated-if' : 'unvalidated-if',
        condition: exprStr(n.test).slice(0, 160),
        location: locOf(n),
        consequentReturns: blockReturns(n.consequent),
        hasAlternate: Boolean(n.alternate),
        validationLinked: validated,
        polarity: polarityOfTest(n.test),
        consequentRange: n.consequent && n.consequent.loc ? { start: n.consequent.loc.start, end: n.consequent.loc.end } : null,
        alternateRange: n.alternate && n.alternate.loc ? { start: n.alternate.loc.start, end: n.alternate.loc.end } : null,
      });
    }
    if (n.type === 'TryStatement') {
      const handlerReturns = n.handler && n.handler.body && n.handler.body.body.some((s) => s.type === 'ReturnStatement' || s.type === 'ThrowStatement');
      guards.push({ kind: 'try-catch', condition: 'try/catch', location: locOf(n), consequentReturns: handlerReturns, hasAlternate: false, validationLinked: false, tryRange: n.block && n.block.loc ? { start: n.block.loc.start, end: n.block.loc.end } : null });
    }
    if (n.type === 'SwitchStatement') {
      // v13: a switch on origin with a full-URL case is a guard; sinks in
      // guarded cases link, sinks in default / fall-through from an
      // unguarded case do not. Same case-by-case rule as origin.js.
      const discriminantStr = exprStr(n.discriminant);
      const isOriginSwitch = /origin/.test(discriminantStr) && Boolean(switchValidation);
      const cases = [];
      let prevGuarded = true; let prevFallsThrough = false;
      for (const c of n.cases || []) {
        // v18: a dead-exact case literal can never match a serialized
        // origin, so its case guards nothing.
        const isGuardedCase = Boolean(c.test && c.test.type === 'StringLiteral' && /^https?:\/\//.test(c.test.value) && !deadExactReason(c.test.value));
        const guarded = isGuardedCase && (cases.length === 0 || !prevFallsThrough || prevGuarded);
        const fallsThrough = !(c.consequent || []).some((s) => s.type === 'BreakStatement' || s.type === 'ReturnStatement' || s.type === 'ThrowStatement' || s.type === 'ContinueStatement');
        cases.push({ range: c.loc ? { start: c.loc.start, end: c.loc.end } : null, guarded });
        prevGuarded = guarded; prevFallsThrough = fallsThrough;
      }
      guards.push({ kind: 'switch', condition: discriminantStr.slice(0, 120), location: locOf(n), consequentReturns: false, hasAlternate: false, validationLinked: isOriginSwitch, cases });
    }
    if (n.type === 'LogicalExpression' && n.operator === '&&') {
      const polarity = polarityOfTest(n.left);
      if (polarity === 1) {
        guards.push({ kind: 'logical-and-guard', condition: exprStr(n.left).slice(0, 160), location: locOf(n), consequentReturns: false, hasAlternate: false, validationLinked: true, rightRange: n.right && n.right.loc ? { start: n.right.loc.start, end: n.right.loc.end } : null });
      }
    }
    if (n.type === 'ConditionalExpression') {
      const polarity = polarityOfTest(n.test);
      if (polarity !== 0) {
        guards.push({ kind: 'ternary-guard', condition: exprStr(n.test).slice(0, 160), location: locOf(n), consequentReturns: false, hasAlternate: true, validationLinked: true, polarity, consequentRange: n.consequent && n.consequent.loc ? { start: n.consequent.loc.start, end: n.consequent.loc.end } : null, alternateRange: n.alternate && n.alternate.loc ? { start: n.alternate.loc.start, end: n.alternate.loc.end } : null });
      }
    }
  });
  const operations = (sinks || []).map((s) => {
    const pos = sinkPos(s);
    let guardKind = 'unguarded';
    let validationLinked = false;
    if (pos) {
      for (const g of guards) {
        if (g.kind === 'validated-if' && g.consequentRange && g.polarity === 1 && posInRange(pos, g.consequentRange)) {
          guardKind = 'inside-validated-branch'; validationLinked = true; break;
        }
        if (g.kind === 'validated-if' && g.alternateRange && g.polarity === -1 && posInRange(pos, g.alternateRange)) {
          guardKind = 'inside-validated-branch'; validationLinked = true; break;
        }
        if (g.kind === 'validated-if' && g.consequentReturns && g.polarity === -1 && g.consequentRange && !posBefore(pos, g.consequentRange.end)) {
          guardKind = 'after-early-return-guard'; validationLinked = true; break;
        }
        if (g.kind === 'validated-if' && g.alternateRange && g.polarity === 1 && posInRange(pos, g.alternateRange)) {
          guardKind = 'in-else-branch-unguarded'; validationLinked = false; break;
        }
        if (g.kind === 'switch' && g.validationLinked) {
          for (const c of g.cases || []) {
            if (c.range && posInRange(pos, c.range)) {
              if (c.guarded) { guardKind = 'inside-switch-case'; validationLinked = true; }
              break;
            }
          }
          if (validationLinked) break;
        }
        if (g.kind === 'logical-and-guard' && g.rightRange && posInRange(pos, g.rightRange)) {
          guardKind = 'inside-logical-and-guard'; validationLinked = true; break;
        }
        if (g.kind === 'ternary-guard' && g.polarity === 1 && g.consequentRange && posInRange(pos, g.consequentRange)) {
          guardKind = 'inside-ternary-consequent'; validationLinked = true; break;
        }
        if (g.kind === 'ternary-guard' && g.polarity === -1 && g.alternateRange && posInRange(pos, g.alternateRange)) {
          guardKind = 'inside-ternary-alternate'; validationLinked = true; break;
        }
        if (g.kind === 'try-catch' && g.tryRange && pos && (pos.line >= g.tryRange.start.line && pos.line <= g.tryRange.end.line)) {
          guardKind = 'inside-try'; validationLinked = false;
        }
      }
    }
    return { ...s, guardKind, validationLinked };
  });
  return { guards, operations, resolution: 'EXACTLY_RESOLVED' };
}

module.exports = { traceDataflow, analyseControlFlow, buildFunctionMap, walk };
