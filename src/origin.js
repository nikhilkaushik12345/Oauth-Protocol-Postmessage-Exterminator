'use strict';
// Origin + regex analysis, validation-to-operation linking.
// States (never reduced to safe/unsafe):
// EXACT_ORIGIN_VALIDATION, ALLOWLIST_VALIDATION, URL_COMPONENT_VALIDATION,
// HOSTNAME_ONLY_VALIDATION, REGEX_VALIDATION, INDIRECT_VALIDATION,
// PARTIAL_VALIDATION, DEAD_EXACT_ORIGIN_VALIDATION (v18 — an exact
// comparison against a literal no serialized origin can ever equal:
// default port :443/:80, trailing slash, path/query/fragment, userinfo,
// non-lowercase scheme/host; the check never passes, so it guards
// nothing), ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED,
// NO_ORIGIN_ACCESS_OBSERVED, UNKNOWN, PARTIALLY_RESOLVED, NOT_ANALYZED
const { locOf, snippetOf } = require('./parser');
const { exprStr } = require('./discovery');

// v18 — dead-exact detection. A serialized origin (what event.origin
// holds, and what any real origin compares equal to) is
// scheme + '://' + host, with the default port elided and nothing
// after the host: no trailing slash, no path, query, or fragment, no
// userinfo, lowercase scheme and host. An exact comparison against a
// literal that can never equal a serialized origin is dead: the check
// never passes in reality, so a sink it appears to guard is unguarded
// (fixture 169's trailing-slash early-return guard wrongly guarded its
// sink before v18). Detection is a WHATWG round-trip: parse the
// literal with the URL parser and compare against its serialized
// `.origin`. Anything that does not survive the round-trip is dead —
// the rule is sound by construction, because event.origin IS a
// serialized origin. Returns a human-readable reason, or null when the
// literal is a live origin value. Deliberately conservative: a literal
// that parses and round-trips exactly (including a non-default port
// such as :8443) is live, and the opaque-origin value 'null' is live
// (opaque-origin senders really do report 'null').
function deadExactReason(value) {
  if (typeof value !== 'string') return null;
  if (value === 'null') return null;
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return 'not a valid absolute URL — no serialized origin can equal it';
  }
  const ser = parsed.origin;
  if (ser === 'null') return `serializes to the opaque origin 'null', not to '${value}'`;
  if (ser === value) return null;
  if (/^https?:\/\/[^/]*:(443|80)(?=[/?#]|$)/.test(value) &&
      ((parsed.protocol === 'https:' && value.includes(':443')) || (parsed.protocol === 'http:' && value.includes(':80')))) {
    return `default port is elided from serialized origins (serializes to '${ser}')`;
  }
  if (value.endsWith('/') && value.slice(0, -1) === ser) return `origins never carry a trailing slash (serializes to '${ser}')`;
  if (parsed.username || parsed.password) return `origins never include userinfo (serializes to '${ser}')`;
  if (parsed.pathname !== '/' || parsed.search || parsed.hash) return `origins never include a path, query, or fragment (serializes to '${ser}')`;
  if (value.toLowerCase() === ser) return `origin scheme/host serialize lowercase (serializes to '${ser}')`;
  return `never equals a serialized origin (serializes to '${ser}')`;
}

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
function contains(node, pred) {
  let found = false;
  walk(node, (n) => { if (!found && pred(n)) found = true; });
  return found;
}
function isOriginExpr(node, originVars) {
  if (!node) return false;
  if (node.type === 'Identifier') return originVars.has(node.name);
  if (node.type === 'MemberExpression') {
    // e.origin itself, or something.origin where something is origin-derived
    return contains(node, (n) => n.type === 'Identifier' && originVars.has(n.name));
  }
  return contains(node, (n) => n.type === 'Identifier' && originVars.has(n.name));
}

function analyseOrigin({ listener, content, moduleContext = null }) {
  const fnNode = listener._callbackNode;
  if (!fnNode) {
    return { state: 'UNKNOWN', validations: [], regexes: [], operations: [], reason: 'callback identity unresolved; cannot inspect validation', resolution: 'UNKNOWN' };
  }
  // Cross-file regex variables: name -> { pattern, anchored } resolved from
  // an imported config string or a same-file new RegExp(...) construction.
  const regexVars = new Map();
  if (moduleContext && moduleContext.regexVars) {
    for (const [name, rv] of moduleContext.regexVars.entries()) regexVars.set(name, rv);
  }
  if (moduleContext && moduleContext.configValues) {
    for (const [name, cv] of moduleContext.configValues.entries()) {
      if (cv && typeof cv.value === 'string' && !regexVars.has(name)) regexVars.set(name, { pattern: cv.value, anchored: cv.value.startsWith('^') && cv.value.endsWith('$'), from: 'config' });
    }
  }
  const reads = listener.reads || [];
  const hasOriginRead = reads.some((r) => r.prop === 'origin');
  // v12: the origin-read fact for a bus subscriber. The subscriber reads
  // no origin itself, but the emitter's validation IS the gate — the
  // analysis cites the inherited validation records (kind, expression,
  // bus:channel provenance) so the fact is inspectable, not just a
  // state string. `inheritedValidations` never feeds correlation
  // (correlateProject reads `validations` only); it feeds the ranker
  // features (hasExact etc.) so a bus subscriber is not featureless.
  const inheritedValidationsOf = (l) => {
    const outer = (l._busHop && l._busHop.outerValidations) || [];
    return outer.map((v) => ({ ...v, inherited: true, inheritedFrom: `${l._busHop.bus}:${l._busHop.channel}` }));
  };
  if (!hasOriginRead) {
    // v9: a bus-forward subscriber reads no origin itself — it inherits
    // the emitter's validation (see the same rule at the end of this
    // function). Without a validating emitter it stays unobserved.
    if (listener._busHop && listener._busHop.outerState &&
        listener._busHop.outerState !== 'NO_ORIGIN_ACCESS_OBSERVED' && listener._busHop.outerState !== 'UNKNOWN' &&
        listener._busHop.outerState !== 'ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED') {
      return {
        state: listener._busHop.outerState, validations: [], regexes: [],
        inheritedValidations: inheritedValidationsOf(listener),
        operations: (listener.sinks || []).map((s) => ({ ...s, guardedBy: listener._busHop.outerState, guardKind: 'bus-emitter-validation', validationLinked: true })),
        reason: `origin validated by bus emitter (${listener._busHop.bus}:${listener._busHop.channel}) before the forward; subscriber reads no origin itself`,
        resolution: 'EXACTLY_RESOLVED',
        busHop: { bus: listener._busHop.bus, channel: listener._busHop.channel, forwarded: listener._busHop.forwarded, outerState: listener._busHop.outerState },
      };
    }
    return { state: 'NO_ORIGIN_ACCESS_OBSERVED', validations: [], regexes: [], operations: (listener.sinks || []).map((s) => ({ ...s, guardedBy: null, guardKind: null, validationLinked: false })), reason: 'listener never reads event.origin', resolution: 'EXACTLY_RESOLVED' };
  }
  // Origin variable names: event param + destructured origin local + aliases assigned from origin
  const originVars = new Set();
  if (listener.eventParam) originVars.add(listener.eventParam); // used as e.origin, not bare
  for (const [local, info] of Object.entries(listener.destructured || {})) {
    if (info.eventProp === 'origin') originVars.add(local);
  }
  // aliases: const o = e.origin / const origin = event.origin
  // plus hostname-derived vars: const host = new URL(e.origin).hostname
  const hostnameVars = new Set();
  // v12: URL vars built from the origin: const u = new URL(e.origin).
  // A component read off one (u.hostname / u.protocol / u.origin) is a
  // component check, not a bare-origin comparison — the kind depends on
  // WHICH component is compared, not on the literal on the other side.
  const urlVars = new Set();
  walk(fnNode, (n) => {
    if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier' && n.init &&
        n.init.type === 'MemberExpression' && (n.init.property.name === 'origin' || n.init.property.value === 'origin')) {
      originVars.add(n.id.name);
    }
    if (n.type === 'AssignmentExpression' && n.left && n.left.type === 'Identifier' && n.right &&
        n.right.type === 'MemberExpression' && (n.right.property.name === 'origin' || n.right.property.value === 'origin')) {
      originVars.add(n.left.name);
    }
    if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier' && n.init) {
      const initStr = exprStr(n.init);
      if (/\.hostname$/.test(initStr) && /origin/.test(initStr)) hostnameVars.add(n.id.name);
      if (/new URL\(/.test(initStr) && /origin/.test(initStr)) originVars.add(n.id.name);
      if (n.init.type === 'NewExpression' && n.init.callee && n.init.callee.name === 'URL' &&
          (n.init.arguments || []).some((a) => isOriginExpr(a, originVars))) urlVars.add(n.id.name);
    }
  });
  // A bare identifier that IS the origin value (destructured / aliased) counts;
  // the event param itself only counts via .origin member access.
  const bareOriginVars = new Set([...originVars].filter((v) => v !== listener.eventParam));
  // also include a synthetic marker for member access: treat any MemberExpression
  // ending in .origin as origin expr.
  const isOrigin = (node) => {
    if (!node) return false;
    if (node.type === 'MemberExpression' && (node.property.name === 'origin' || node.property.value === 'origin')) return true;
    if (node.type === 'Identifier') return bareOriginVars.has(node.name) || hostnameVars.has(node.name);
    return contains(node, (n) =>
      (n.type === 'MemberExpression' && (n.property.name === 'origin' || n.property.value === 'origin')) ||
      (n.type === 'Identifier' && (bareOriginVars.has(n.name) || hostnameVars.has(n.name))));
  };

  const validations = [];
  const regexes = [];
  const seenVal = new Set();
  const addValidation = (v) => {
    const k = `${v.kind}|${v.expression}`;
    if (seenVal.has(k)) return;
    seenVal.add(k); validations.push(v);
  };

  // Collect regex literals first, plus named regex variables (incl. dynamic construction).
  const resolveStringExpr = (node) => {
    if (!node) return null;
    if (node.type === 'StringLiteral') return node.value;
    if (node.type === 'TemplateLiteral' && node.quasis.length === 1) return node.quasis[0].value.cooked;
    if (node.type === 'BinaryExpression' && node.operator === '+') {
      const l = resolveStringExpr(node.left), r = resolveStringExpr(node.right);
      return l !== null && r !== null ? l + r : null;
    }
    if (node.type === 'Identifier' && moduleContext) {
      if (moduleContext.configValues && moduleContext.configValues.has(node.name)) {
        const cv = moduleContext.configValues.get(node.name);
        return typeof cv.value === 'string' ? cv.value : null;
      }
      if (moduleContext.stringConsts && moduleContext.stringConsts.has(node.name)) {
        return moduleContext.stringConsts.get(node.name);
      }
    }
    return null;
  };
  walk(fnNode, (n) => {
    if (n.type === 'RegExpLiteral') {
      regexes.push({ pattern: n.pattern, flags: n.flags || '', location: locOf(n), snippet: snippetOf(content, n, 200), construction: 'literal', input: null, anchored: n.pattern.startsWith('^') && n.pattern.endsWith('$'), usedInCondition: false });
    }
    if (n.type === 'NewExpression' && n.callee && n.callee.name === 'RegExp') {
      const pat = resolveStringExpr(n.arguments[0]);
      const patStr = pat !== null ? pat : (n.arguments[0] ? exprStr(n.arguments[0]) : '');
      regexes.push({ pattern: patStr, flags: n.arguments[1] ? exprStr(n.arguments[1]) : '', location: locOf(n), snippet: snippetOf(content, n, 200), construction: 'dynamic', input: null, anchored: pat !== null && pat.startsWith('^') && pat.endsWith('$'), usedInCondition: false });
    }
    if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier' && n.init) {
      if (n.init.type === 'RegExpLiteral') {
        regexVars.set(n.id.name, { pattern: n.init.pattern, anchored: n.init.pattern.startsWith('^') && n.init.pattern.endsWith('$'), from: 'literal' });
      } else if (n.init.type === 'NewExpression' && n.init.callee && n.init.callee.name === 'RegExp') {
        const pat = resolveStringExpr(n.init.arguments[0]);
        if (pat !== null) regexVars.set(n.id.name, { pattern: pat, anchored: pat.startsWith('^') && pat.endsWith('$'), from: 'dynamic' });
      }
    }
  });

  // v16: names bound inside the callback (parameters, locals) shadow
  // the file-level string consts — a parameter named TRUSTED is not
  // the module const TRUSTED, and resolving through it would claim an
  // exact check for a dynamic value. The const-origin resolution below
  // only fires for names with no local binding.
  const localNames = new Set();
  walk(fnNode, (n) => {
    if (n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' ||
        n.type === 'ArrowFunctionExpression' || n.type === 'ClassMethod' ||
        n.type === 'ObjectMethod') {
      for (const p of n.params || []) {
        if (p.type === 'Identifier') localNames.add(p.name);
        else if (p.type === 'ObjectPattern') for (const pr of p.properties || []) if (pr.value && pr.value.type === 'Identifier') localNames.add(pr.value.name);
        else if (p.type === 'ArrayPattern') for (const el of p.elements || []) if (el && el.type === 'Identifier') localNames.add(el.name);
      }
    }
    if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier') localNames.add(n.id.name);
    if (n.type === 'FunctionDeclaration' && n.id) localNames.add(n.id.name);
  });

  walk(fnNode, (n, parent) => {
    // --- binary origin comparison ---
    if (n.type === 'BinaryExpression' && ['===', '!==', '==', '!='].includes(n.operator)) {
      const leftOrigin = isOrigin(n.left), rightOrigin = isOrigin(n.right);
      if (leftOrigin || rightOrigin) {
        const other = leftOrigin ? n.right : n.left;
        const otherStr = exprStr(other);
        // v16: a const-bound origin (`const TRUSTED =
        // 'https://app.example.com'; if (event.origin !== TRUSTED)
        // return;`) is an exact comparison, not a partial one — resolve
        // the other side through the file-level string consts (the same
        // resolver the regex branch already uses). Without this, the
        // most common real-world guard shape misclassifies as
        // PARTIAL_VALIDATION, which also defeats guard-aware sink
        // classification (v16 taint.js), since that rule only fires on
        // strong states. Only a resolved STRING counts, and only when
        // the name has no local binding (see localNames above): an
        // unresolvable identifier stays PARTIAL, never guessed.
        // Standing limitation, shared with the regex resolver: a `let`
        // rebound after declaration would still resolve to its
        // initial value — the consts map records no reassignment.
        const resolvedOther = (other.type === 'Identifier' && !localNames.has(other.name)) ? resolveStringExpr(other) : null;
        const isFullUrl = /^['"]https?:\/\/[^'"]+['"]$/.test(otherStr) || (other.type === 'StringLiteral' && /^https?:\/\//.test(other.value)) || (typeof resolvedOther === 'string' && /^https?:\/\//.test(resolvedOther));
        const originSide = leftOrigin ? n.left : n.right;
        const isHostnameOnly = /hostname/.test(otherStr) || (other.type === 'MemberExpression' && /hostname/.test(exprStr(other))) ||
          (originSide && originSide.type === 'Identifier' && hostnameVars.has(originSide.name)) ||
          (originSide && /hostname/.test(exprStr(originSide)));
        // v12 — finer validation-kind distinction (was: any `.origin`
        // suffix on the other side meant URL_COMPONENT, so comparing the
        // event origin against the page's own origin was mislabelled).
        // Which component of a URL built from the origin is compared
        // decides the kind: `new URL(e.origin).hostname` is hostname-only,
        // `.protocol`/`.port`/`.pathname` is a URL-component check,
        // `.origin` is the full origin (exact). A bare origin compared
        // against `window.location.origin` / `location.origin` is an
        // exact comparison against the page's own full origin, not a
        // component check — the value on the other side IS a complete
        // origin, not a piece of one.
        const urlComponentOf = (node) => {
          if (!node || node.type !== 'MemberExpression') return null;
          const prop = node.property && (node.property.name || node.property.value);
          if (!prop || typeof prop !== 'string') return null;
          const obj = node.object;
          if (obj && obj.type === 'NewExpression' && obj.callee && obj.callee.name === 'URL' &&
              (obj.arguments || []).some((a) => isOrigin(a))) return { component: prop };
          if (obj && obj.type === 'Identifier' && urlVars.has(obj.name)) return { component: prop };
          return null;
        };
        const componentKind = (comp) => {
          if (!comp) return null;
          if (comp.component === 'hostname') return 'HOSTNAME_ONLY_VALIDATION';
          if (comp.component === 'origin') return 'EXACT_ORIGIN_VALIDATION';
          return 'URL_COMPONENT_VALIDATION';
        };
        const originComp = urlComponentOf(originSide);
        const otherComp = urlComponentOf(other);
        const otherIsLocationOrigin = /^(window\.|self\.|globalThis\.)?location\.origin$/.test(otherStr);
        let kind = 'PARTIAL_VALIDATION';
        if (originComp) kind = componentKind(originComp);
        else if (otherComp) kind = componentKind(otherComp);
        else if (otherIsLocationOrigin) kind = 'EXACT_ORIGIN_VALIDATION';
        else if (isFullUrl && n.operator === '===') kind = 'EXACT_ORIGIN_VALIDATION';
        else if (isHostnameOnly) kind = 'HOSTNAME_ONLY_VALIDATION';
        else if (/new URL/.test(otherStr) || /\.origin$/.test(otherStr)) kind = 'URL_COMPONENT_VALIDATION';
        else if (other.type === 'StringLiteral' || typeof resolvedOther === 'string') kind = 'EXACT_ORIGIN_VALIDATION';
        // v18: dead-exact — an exact comparison against a literal no
        // serialized origin can equal (default port, trailing slash,
        // path, userinfo, case) never passes in reality. It is labelled
        // DEAD_EXACT_ORIGIN_VALIDATION, not EXACT, and (via
        // liveValidations in the linking section below) guards nothing.
        // Only a resolved literal is checked: a live value such as
        // window.location.origin has no literal to test and stays EXACT.
        let deadReason = null;
        if (kind === 'EXACT_ORIGIN_VALIDATION') {
          const checkedLiteral = other.type === 'StringLiteral' ? other.value : (typeof resolvedOther === 'string' ? resolvedOther : null);
          if (checkedLiteral !== null) deadReason = deadExactReason(checkedLiteral);
          if (deadReason) kind = 'DEAD_EXACT_ORIGIN_VALIDATION';
        }
        addValidation({ kind, expression: exprStr(n), operator: n.operator, checkedValue: otherStr, location: locOf(n), snippet: snippetOf(content, n, 250), ...(deadReason ? { deadExact: true, deadReason } : {}) });
      }
    }
    // --- call-based validation ---
    if (n.type === 'CallExpression') {
      const cal = n.callee;
      const calStr = cal ? exprStr(cal) : '';
      const args = n.arguments || [];
      const argIsOrigin = args.some((a) => isOrigin(a));
      const calIsOriginMethod = cal && cal.type === 'MemberExpression' && isOrigin(cal.object);
      // allowlist.includes(origin) / ALLOWED.includes(e.origin)
      if (/\.includes$/.test(calStr) && argIsOrigin) {
        addValidation({ kind: 'ALLOWLIST_VALIDATION', expression: exprStr(n), operator: 'includes', checkedValue: calStr, location: locOf(n), snippet: snippetOf(content, n, 250) });
      } else if (/\.has$/.test(calStr) && argIsOrigin) {
        // v4: Set.has / Map.has allowlist — ALLOWED.has(event.origin).
        // Fixture 57 was a recorded gap (both our analyser and CodeQL missed
        // it); .has on an allowlist collection is an allowlist check.
        addValidation({ kind: 'ALLOWLIST_VALIDATION', expression: exprStr(n), operator: 'has', checkedValue: calStr, location: locOf(n), snippet: snippetOf(content, n, 250) });
      } else if (/\.(some|find|every)$/.test(calStr) && args[0] && (args[0].type === 'ArrowFunctionExpression' || args[0].type === 'FunctionExpression')) {
        // v5: ALLOWED.some(o => o === event.origin) / .find / .every —
        // an allowlist membership test written as a predicate. The
        // predicate must compare its parameter against the origin.
        const pred = args[0];
        const paramName = pred.params && pred.params[0] && pred.params[0].type === 'Identifier' ? pred.params[0].name : null;
        let predComparesOrigin = false;
        if (paramName) {
          walk(pred.body || pred, (x) => {
            if (predComparesOrigin) return;
            if (x.type === 'BinaryExpression' && ['===', '==', '!==', '!='].includes(x.operator)) {
              const sides = [x.left, x.right];
              if (sides.some((s) => s && s.type === 'Identifier' && s.name === paramName) && sides.some((s) => isOrigin(s))) predComparesOrigin = true;
            }
            if (x.type === 'CallExpression' && x.callee && x.callee.type === 'MemberExpression' && isOrigin(x.arguments && x.arguments[0])) predComparesOrigin = true;
          });
        }
        if (predComparesOrigin) {
          addValidation({ kind: 'ALLOWLIST_VALIDATION', expression: exprStr(n), operator: calStr.split('.').pop(), checkedValue: calStr, location: locOf(n), snippet: snippetOf(content, n, 250) });
        }
      } else if (/\.indexOf$/.test(calStr) && argIsOrigin) {
        addValidation({ kind: 'ALLOWLIST_VALIDATION', expression: exprStr(n), operator: 'indexOf', checkedValue: calStr, location: locOf(n), snippet: snippetOf(content, n, 250) });
      } else if (calIsOriginMethod && /startsWith|endsWith|includes|indexOf/.test(calStr)) {
        const method = cal.property.name;
        // v5: e.origin.indexOf('https://...') === 0 is a prefix check —
        // PARTIAL, not a full-origin check. startsWith is PARTIAL too;
        // endsWith/includes on the origin are hostname/substring checks.
        addValidation({ kind: (method === 'startsWith' || method === 'indexOf') ? 'PARTIAL_VALIDATION' : 'HOSTNAME_ONLY_VALIDATION', expression: exprStr(n), operator: method, checkedValue: exprStr(args[0] || {}), location: locOf(n), snippet: snippetOf(content, n, 250) });
      } else if (/\.test$/.test(calStr)) {
        // regex.test(origin) or /re/.test(origin) or namedRegex.test(origin)
        const input = args[0];
        const inputMeaning = input ? (isOrigin(input) ? 'origin' : /hostname/.test(exprStr(input)) ? 'hostname' : /url|URL/.test(exprStr(input)) ? 'url' : 'other') : 'other';
        const patNode = cal.object;
        let pattern; let anchored; let construction = 'test-call';
        if (patNode && patNode.type === 'RegExpLiteral') { pattern = patNode.pattern; anchored = pattern.startsWith('^') && pattern.endsWith('$'); }
        else if (patNode && patNode.type === 'Identifier' && regexVars.has(patNode.name)) {
          const rv = regexVars.get(patNode.name);
          pattern = rv.pattern; anchored = rv.anchored; construction = `test-call:${rv.from}`;
        } else { pattern = exprStr(patNode); anchored = typeof pattern === 'string' && pattern.startsWith('^') && pattern.endsWith('$'); }
        regexes.push({ pattern, flags: patNode && patNode.flags ? patNode.flags : '', location: locOf(n), snippet: snippetOf(content, n, 250), construction, input: input ? exprStr(input) : null, inputMeaning, anchored, usedInCondition: false });
        if (inputMeaning === 'origin' || inputMeaning === 'hostname') {
          addValidation({ kind: 'REGEX_VALIDATION', expression: exprStr(n), operator: 'regex.test', checkedValue: pattern, location: locOf(n), snippet: snippetOf(content, n, 250), regexAnchored: anchored, regexInput: inputMeaning });
        }
      } else if (cal && (cal.type === 'Identifier' || cal.type === 'MemberExpression') && argIsOrigin) {
        const fnName = cal.type === 'Identifier' ? cal.name : cal.property.name;
        if (/trust|valid|allow|check|is[A-Z]/.test(fnName)) {
          const cross = moduleContext && moduleContext.helpers && moduleContext.helpers.get(fnName);
          addValidation({ kind: 'INDIRECT_VALIDATION', expression: exprStr(n), operator: 'helper', checkedValue: fnName, helper: fnName, helperResolved: Boolean(cross), helperKind: cross ? cross.kind : null, helperFile: cross ? cross.file : null, location: locOf(n), snippet: snippetOf(content, n, 250) });
        }
      }
      // new URL(origin).hostname / .origin
      if (n.type === 'CallExpression') { /* handled via member above */ }
    }
    // new URL(e.origin) as a value used in comparison is covered by binary check;
    // also flag URL_COMPONENT when URL(origin) appears at all in a condition
    if (n.type === 'NewExpression' && n.callee && n.callee.name === 'URL' && n.arguments.some((a) => isOrigin(a))) {
      // only count as validation if a property of it is compared; record as candidate
      // (binary check above will classify it if compared)
    }
    // --- switch on origin: switch (event.origin) { case 'https://...': ... }
    // v4: a switch dispatch on the origin with a full-URL case is an exact
    // validation for that case. Fixture 46 was a recorded gap (both our
    // analyser and CodeQL missed it). Only full-URL string cases count.
    if (n.type === 'SwitchStatement' && isOrigin(n.discriminant)) {
      for (const c of n.cases || []) {
        if (c.test && c.test.type === 'StringLiteral' && /^https?:\/\//.test(c.test.value)) {
          // v18: a dead-exact case literal (default port, trailing slash,
          // ...) can never match a serialized origin — the case is dead,
          // not an exact validation (see deadExactReason).
          const deadReason = deadExactReason(c.test.value);
          addValidation({ kind: deadReason ? 'DEAD_EXACT_ORIGIN_VALIDATION' : 'EXACT_ORIGIN_VALIDATION', expression: `switch(${exprStr(n.discriminant)}) case '${c.test.value}'`, operator: 'switch-case', checkedValue: c.test.value, location: locOf(n), snippet: snippetOf(content, n, 250), ...(deadReason ? { deadExact: true, deadReason } : {}) });
        }
      }
    }
    // .match(regex) on origin
    if (n.type === 'CallExpression' && n.callee && n.callee.type === 'MemberExpression' &&
        n.callee.property.name === 'match' && isOrigin(n.callee.object)) {
      const pat = n.arguments[0] ? exprStr(n.arguments[0]) : '';
      regexes.push({ pattern: pat, flags: '', location: locOf(n), snippet: snippetOf(content, n, 250), construction: 'match-call', input: exprStr(n.callee.object), inputMeaning: 'origin', anchored: pat.startsWith('/') && pat.includes('^'), usedInCondition: false });
      addValidation({ kind: 'REGEX_VALIDATION', expression: exprStr(n), operator: 'match', checkedValue: pat, location: locOf(n), snippet: snippetOf(content, n, 250) });
    }
  });

  // usedInCondition: regex test node inside an IfStatement/Conditional test
  const ifTests = [];
  walk(fnNode, (n) => { if (n.type === 'IfStatement' || n.type === 'ConditionalExpression') ifTests.push(n.test); });
  for (const r of regexes) {
    r.usedInCondition = ifTests.some((t) => t && r.location && contains(t, (x) => x.start === undefined ? false : false)) || false;
    // simpler: check by source range overlap using snippet search is unreliable; set from validation presence
    r.usedInCondition = validations.some((v) => v.kind === 'REGEX_VALIDATION' && v.location && r.location && v.location.start.line === r.location.start.line);
  }

  // --- validation-to-operation linking (v13) ---
  // v18: dead-exact validations guard nothing. Guard linking, the
  // polarity fallback, and the switch guard all read liveValidations
  // only; the dead records stay in `validations` (and in the state
  // label) so the dead check is inspectable, never silently dropped.
  const liveValidations = validations.filter((v) => v.kind !== 'DEAD_EXACT_ORIGIN_VALIDATION');
  const operations = [];
  const sinks = listener.sinks || [];
  // Position helpers: sinks carry line/col locations; guard ranges are
  // Babel locs (line/col). Column-aware comparison is required — in a
  // minified bundle the guard and the sink sit on the same line, so a
  // line-only "sink after guard" test never fires (fixture 337's app
  // listener is a one-line `if (...) return; sink` in the bundle).
  const posBefore = (a, b) => a.line < b.line || (a.line === b.line && a.column < b.column);
  const posInRange = (pos, range) => Boolean(range && pos && !posBefore(pos, range.start) && !posBefore(range.end, pos));
  const sinkPos = (s) => (s.location ? { line: s.location.start.line, column: s.location.start.column } : null);
  // v13: guard polarity. A test's truth value only implies "origin
  // validated" for a POSITIVE check (origin === trusted, allowlist.has,
  // regex.test, ...). A NEGATIVE check (origin !== trusted) implies the
  // opposite: its consequent branch is UNVALIDATED, its alternate branch
  // is validated, and a return/throw in its consequent validates the code
  // after it. The pre-v13 linker treated every if containing an origin
  // read as a positive guard, so a sink inside `if (origin !== X)` and a
  // sink after `if (origin === X) return;` were both wrongly marked
  // guarded (fixtures 381/382 pin the fix). polarityOf returns +1
  // (test-true implies validated), -1 (test-true implies NOT validated —
  // test-false implies validated) or 0 (cannot tell: no link is drawn).
  const polarityOf = (node) => {
    if (!node) return 0;
    if (node.type === 'UnaryExpression' && node.operator === '!') return -polarityOf(node.argument);
    if (node.type === 'LogicalExpression' && node.operator === '&&') {
      const l = polarityOf(node.left), r = polarityOf(node.right);
      if (l === 1 || r === 1) return 1;
      if (l === -1 && r === -1) return -1;
      return 0;
    }
    if (node.type === 'LogicalExpression' && node.operator === '||') {
      const l = polarityOf(node.left), r = polarityOf(node.right);
      if (l === 1 && r === 1) return 1;
      if (l === -1 && r === -1) return -1;
      return 0;
    }
    if (node.type === 'BinaryExpression') {
      // v13 fix (found by the rank:report re-run): `indexOf(...) === -1`
      // is a NEGATIVE check — true means the value is ABSENT — but the
      // generic `===` rule below read it as positive, unlinking the
      // return-guarded sinks of 58/76/168. The sentinel semantics are:
      // === -1 / < 0 / <= -1 ⟹ absent (-1); !== -1 / > -1 / >= 0 ⟹
      // present (+1); === 0 ⟹ present-at-0 (+1); !== 0 ⟹ false means
      // present-at-0 (-1); anything else about the index is ambiguous (0).
      // A boolean literal on one side flips the other side's polarity:
      // `X === false` / `X !== true` negate X, `X === true` / `X !== false`
      // keep it. Both special cases run BEFORE the generic origin rule,
      // whose `isOrigin` test would otherwise misread them (indexOf's
      // argument contains event.origin; `=== false` contains it too).
      const idx = indexOfComparisonPolarity(node);
      if (idx !== null) return idx;
      const bl = booleanLiteralPolarity(node);
      if (bl !== null) return bl;
      if ((node.operator === '===' || node.operator === '!==' || node.operator === '==' || node.operator === '!=')) {
        if (isOrigin(node.left) || isOrigin(node.right)) return (node.operator === '===' || node.operator === '==') ? 1 : -1;
      }
      return 0;
    }
    // Validation calls: regex.test(origin), set.has(origin),
    // origin.startsWith(...), origin.match(...), helper(origin) — all
    // positive checks. A recorded validation expression inside the test
    // is the same fact; its operator carries the sign. Dead-exact
    // validations are excluded (liveValidations): a dead check's
    // polarity is real but its guard never fires, so it must not link.
    const testStr = exprStr(node);
    const hit = liveValidations.find((v) => v.expression && testStr.includes(v.expression.slice(0, 40)));
    if (hit) return (hit.operator === '!==' || hit.operator === '!=') ? -1 : 1;
    return 0;
  };
  // v13 helpers for polarityOf: indexOf sentinel comparisons and boolean
  // literal comparisons (see polarityOf). Both return null when the node
  // is not their shape, so the generic rule still decides the rest.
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
    const flipped = node.left === numSide; // `0 === indexOf(...)` reads the same
    const op = flipped ? ({ '===': '===', '!==': '!==', '==': '==', '!=': '!=', '>': '<', '>=': '<=', '<': '>', '<=': '>=' }[node.operator] || node.operator) : node.operator;
    if (numVal === -1) {
      if (op === '===' || op === '==') return -1;
      if (op === '!==' || op === '!=') return 1;
      if (op === '<' || op === '<=') return -1;
      if (op === '>' || op === '>=') return 1;
      return 0;
    }
    // numVal === 0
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
    const p = polarityOf(other);
    if (p === 0) return null;
    if (node.operator === '===' || node.operator === '==') return litSide.value ? p : -p;
    if (node.operator === '!==' || node.operator === '!=') return litSide.value ? -p : p;
    return null;
  };
  const switchValidation = liveValidations.find((v) => v.operator === 'switch-case');
  const guards = [];
  walk(fnNode, (n) => {
    if (n.type === 'IfStatement') {
      const consequent = n.consequent;
      const isReturnGuard = consequent && (
        (consequent.type === 'BlockStatement' && consequent.body.some((s) => s.type === 'ReturnStatement' || s.type === 'ThrowStatement')) ||
        consequent.type === 'ReturnStatement' || consequent.type === 'ThrowStatement');
      guards.push({ kind: 'if', polarity: polarityOf(n.test), consequent, alternate: n.alternate, isReturnGuard });
    }
    // v13: switch on origin — a sink inside a case guarded by a full-URL
    // string literal is guarded; a sink in `default:` is not, and a sink
    // in a case reachable by fall-through from an unguarded case is not
    // either. Guardedness is tracked case by case in order: a case is
    // guarded only when its own test is a full-URL literal AND every
    // fall-through path into it comes from a guarded case (a break or
    // return in the previous case cuts the fall-through path).
    if (n.type === 'SwitchStatement' && isOrigin(n.discriminant)) {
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
      guards.push({ kind: 'switch', cases });
    }
    // v13: short-circuit guard — `validation && sink` runs the sink only
    // when the validation holds (fixture 337's minified app listener is
    // exactly this shape: `t.origin === X && (innerHTML = ...)`).
    if (n.type === 'LogicalExpression' && n.operator === '&&') {
      if (polarityOf(n.left) === 1) guards.push({ kind: 'and', right: n.right });
    }
    // v13: ternary guard — `validation ? sink : ...` runs the sink only
    // when the validation holds; the alternate runs only when it fails.
    if (n.type === 'ConditionalExpression') {
      const polarity = polarityOf(n.test);
      if (polarity !== 0) guards.push({ kind: 'ternary', polarity, consequent: n.consequent, alternate: n.alternate });
    }
  });
  for (const s of sinks) {
    const pos = sinkPos(s);
    let guardedBy = null; let guardKind = null;
    if (pos) {
      for (const g of guards) {
        if (g.kind === 'if') {
          // sink inside the consequent of a positive guard, or inside
          // the alternate of a negative guard
          if (g.polarity === 1 && g.consequent && g.consequent.loc && posInRange(pos, g.consequent.loc)) { guardedBy = liveValidations[0]; guardKind = 'inside-validated-branch'; break; }
          if (g.polarity === -1 && g.alternate && g.alternate.loc && posInRange(pos, g.alternate.loc)) { guardedBy = liveValidations[0]; guardKind = 'inside-validated-branch'; break; }
          // sink after a return/throw guard whose test-false implies validated.
          // The comparison is >=, not >: Babel loc.end is exclusive, so a
          // minified `return;window...` sink starts exactly at the guard's
          // end column (fixture 182's bundle missed the link with strict >).
          if (g.polarity === -1 && g.isReturnGuard && g.consequent && g.consequent.loc && !posBefore(pos, g.consequent.loc.end)) { guardedBy = liveValidations[0]; guardKind = 'after-early-return-guard'; break; }
        } else if (g.kind === 'switch') {
          if (!switchValidation) continue;
          for (const c of g.cases) {
            if (c.range && posInRange(pos, c.range)) {
              if (c.guarded) { guardedBy = switchValidation; guardKind = 'inside-switch-case'; }
              break;
            }
          }
          if (guardedBy) break;
        } else if (g.kind === 'and') {
          if (g.right && g.right.loc && posInRange(pos, g.right.loc)) { guardedBy = liveValidations[0]; guardKind = 'inside-logical-and-guard'; break; }
        } else if (g.kind === 'ternary') {
          if (g.polarity === 1 && g.consequent && g.consequent.loc && posInRange(pos, g.consequent.loc)) { guardedBy = liveValidations[0]; guardKind = 'inside-ternary-consequent'; break; }
          if (g.polarity === -1 && g.alternate && g.alternate.loc && posInRange(pos, g.alternate.loc)) { guardedBy = liveValidations[0]; guardKind = 'inside-ternary-alternate'; break; }
        }
      }
    }
    operations.push({ ...s, guardedBy: guardedBy ? guardedBy.kind : null, guardKind, validationLinked: Boolean(guardedBy) });
  }

  const priority = ['EXACT_ORIGIN_VALIDATION', 'ALLOWLIST_VALIDATION', 'URL_COMPONENT_VALIDATION', 'REGEX_VALIDATION', 'HOSTNAME_ONLY_VALIDATION', 'INDIRECT_VALIDATION', 'PARTIAL_VALIDATION', 'DEAD_EXACT_ORIGIN_VALIDATION'];
  let state = 'ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED';
  if (validations.length === 0) state = 'ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED';
  else {
    for (const p of priority) { if (validations.some((v) => v.kind === p)) { state = p; break; } }
  }
  const unguardedOps = operations.filter((o) => !o.validationLinked);
  // v9: bus-forward subscribers. A subscriber that reads no origin itself
  // inherits the emitter's validation: the emitter is the gate, and the
  // subscriber only ever sees events the emitter already validated. The
  // subscriber's own origin read (if any) is analysed above and wins —
  // a subscriber that reads origin without validating is flagged on its
  // own. A subscriber whose emitter did NOT validate stays
  // NO_ORIGIN_ACCESS_OBSERVED: the bus launders nothing.
  if (state === 'NO_ORIGIN_ACCESS_OBSERVED' && listener._busHop && listener._busHop.outerState &&
      listener._busHop.outerState !== 'NO_ORIGIN_ACCESS_OBSERVED' && listener._busHop.outerState !== 'UNKNOWN' &&
      listener._busHop.outerState !== 'ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED') {
    return {
      state: listener._busHop.outerState, validations, regexes, operations,
      inheritedValidations: inheritedValidationsOf(listener),
      reason: `origin validated by bus emitter (${listener._busHop.bus}:${listener._busHop.channel}) before the forward; subscriber reads no origin itself`,
      resolution: 'EXACTLY_RESOLVED',
      unguardedOperationCount: unguardedOps.length,
      busHop: { bus: listener._busHop.bus, channel: listener._busHop.channel, forwarded: listener._busHop.forwarded, outerState: listener._busHop.outerState },
    };
  }
  return {
    state, validations, regexes, operations,
    reason: validations.length ? `${validations.length} validation expression(s) found; ${operations.length} operation(s), ${unguardedOps.length} unguarded` : 'origin read but no validation expression found in callback',
    resolution: validations.length ? 'EXACTLY_RESOLVED' : 'EXACTLY_RESOLVED',
    unguardedOperationCount: unguardedOps.length,
  };
}

// Dataflow first cut: trace event.data through assignments / calls inside a listener.
// Phase 2: also traces data passed to a helper function (same file or, via
// moduleContext, cross-file) and records whether that helper reaches a sink.
function analyseDataflow({ listener, content, moduleContext = null }) {
  const fnNode = listener._callbackNode;
  const chain = [];
  if (!fnNode) return { chain, resolution: 'UNKNOWN', note: 'callback unresolved' };
  const dataVars = new Set();
  const eventParam = listener.eventParam;
  for (const [local, info] of Object.entries(listener.destructured || {})) {
    if (info.eventProp === 'data') dataVars.add(local);
  }
  const helperSink = (fnName) => {
    // Search same-file helpers is not available here (no AST for other fns);
    // moduleContext.helpers only records validation helpers. A helper that
    // receives data is recorded as a helper-call with PARTIALLY_RESOLVED
    // unless its body is known to contain a sink (checked by project.js).
    if (moduleContext && moduleContext.dataHelpers && moduleContext.dataHelpers.has(fnName)) {
      return moduleContext.dataHelpers.get(fnName);
    }
    return null;
  };
  walk(fnNode, (n) => {
    if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier' && n.init) {
      const initStr = exprStr(n.init);
      if (/\.data$/.test(initStr) || (eventParam && initStr.includes(`${eventParam}.data`)) || dataVars.has(initStr)) {
        dataVars.add(n.id.name);
        chain.push({ kind: 'assignment', var: n.id.name, from: initStr, location: locOf(n), resolution: 'CONFIRMED' });
      }
    }
  });
  // flows to helper calls: processData(event.data) / processData(dataVar)
  walk(fnNode, (n) => {
    if (n.type === 'CallExpression' && n.callee && n.callee.type === 'Identifier') {
      const fnName = n.callee.name;
      const passesData = (n.arguments || []).some((a) => {
        if (!a) return false;
        if (a.type === 'MemberExpression' && /data$/.test(exprStr(a))) return true;
        return a.type === 'Identifier' && dataVars.has(a.name);
      });
      if (passesData) {
        const known = helperSink(fnName);
        chain.push({
          kind: 'helper-call', fn: fnName, location: locOf(n),
          dataReachesHelper: true,
          helperReachesSink: known ? known.reachesSink : null,
          resolution: known ? (known.reachesSink ? 'CONFIRMED' : 'PARTIALLY_RESOLVED') : 'PARTIALLY_RESOLVED',
          note: known ? `helper ${fnName} ${known.reachesSink ? 'reaches a sink' : 'has no sink observed'}` : `helper ${fnName} body not analysed; flow beyond the call is unresolved`,
        });
      }
    }
  });
  // flows to sinks / calls
  for (const s of listener.sinks || []) {
    const snip = s.snippet || '';
    const hitsData = [...dataVars].some((v) => new RegExp(`\\b${v}\\b`).test(snip)) || /event\.data|\.data\b/.test(snip);
    chain.push({ kind: 'sink', sink: s.kind, location: s.location, dataReachesSink: hitsData, resolution: hitsData ? 'CONFIRMED' : 'POSSIBLE' });
  }
  return { chain, dataVars: [...dataVars], resolution: chain.length ? 'PARTIALLY_RESOLVED' : 'NOT_OBSERVED', note: 'intra-callback + one helper-call hop; deeper interprocedural flow is PARTIALLY_RESOLVED unless the helper body was analysed by project.js' };
}
module.exports = { analyseOrigin, analyseDataflow, deadExactReason };
