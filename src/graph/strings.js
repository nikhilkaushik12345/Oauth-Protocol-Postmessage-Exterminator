'use strict';
// String resolution for the event-breaker graph.
//
// Resolves string literals, concatenations, template literals, config
// constants, imported constants, Set/Array members and regex literals to a
// concrete value where the AST proves one — and records PARTIALLY_RESOLVED
// or UNKNOWN where it does not. Values are NEVER guessed: an unresolvable
// expression stays UNKNOWN with its syntactic skeleton kept as evidence.
//
// Resolution levels:
//   EXACTLY_RESOLVED   — the value is fully determined by the AST.
//   PARTIALLY_RESOLVED — some parts resolve (e.g. a template with one
//                        known and one unknown interpolation; a Set/Array
//                        whose members are known but whose selection is not).
//   UNKNOWN            — no part resolves; only the skeleton is known.
const traverse = require('@babel/traverse').default;
const { locOf, snippetOf } = require('../parser');
const { exprStr } = require('../discovery');

// Collect file-level (and function-level) constant bindings that can carry
// a string value: string consts, template consts, string arrays, string
// Sets, string-valued object literals, regex consts. Keyed by name; a name
// bound twice is recorded as ambiguous (first binding kept, flagged).
function collectConsts(ast) {
  const strings = new Map(); // name -> { value, loc }
  const arrays = new Map(); // name -> { members: string[], loc }
  const sets = new Map(); // name -> { members: string[], loc }
  const objects = new Map(); // name -> { props: Map<key, string>, loc }
  const regexes = new Map(); // name -> { pattern, flags, loc }
  const ambiguous = new Set();
  const note = (map, name, value) => {
    if (map.has(name)) { ambiguous.add(name); return; }
    map.set(name, value);
  };
  const stringMembers = (arrNode) => {
    if (!arrNode || arrNode.type !== 'ArrayExpression') return null;
    const members = [];
    for (const el of arrNode.elements || []) {
      if (!el || el.type !== 'StringLiteral') return null;
      members.push(el.value);
    }
    return members;
  };
  traverse(ast, {
    VariableDeclarator(p) {
      const n = p.node;
      if (!n.id || n.id.type !== 'Identifier' || !n.init) return;
      const name = n.id.name;
      const loc = locOf(n);
      if (n.init.type === 'StringLiteral') {
        note(strings, name, { value: n.init.value, loc });
      } else if (n.init.type === 'TemplateLiteral' && n.init.expressions.length === 0 && n.init.quasis.length === 1) {
        note(strings, name, { value: n.init.quasis[0].value.cooked, loc });
      } else if (n.init.type === 'ArrayExpression') {
        const members = stringMembers(n.init);
        if (members) note(arrays, name, { members, loc });
      } else if (n.init.type === 'NewExpression' && n.init.callee && n.init.callee.type === 'Identifier' && n.init.callee.name === 'Set') {
        const members = stringMembers(n.init.arguments && n.init.arguments[0]);
        if (members) note(sets, name, { members, loc });
      } else if (n.init.type === 'ObjectExpression') {
        const props = new Map();
        let allStrings = true;
        for (const prop of n.init.properties || []) {
          if (prop.type !== 'ObjectProperty') { allStrings = false; break; }
          const key = prop.key && (prop.key.name || prop.key.value);
          if (prop.value && prop.value.type === 'StringLiteral') props.set(key, prop.value.value);
          else { allStrings = false; break; }
        }
        if (allStrings && props.size) note(objects, name, { props, loc });
      } else if (n.init.type === 'RegExpLiteral') {
        note(regexes, name, { pattern: n.init.pattern, flags: n.init.flags || '', loc });
      } else if (n.init.type === 'NewExpression' && n.init.callee && n.init.callee.type === 'Identifier' && n.init.callee.name === 'RegExp') {
        const pat = n.init.arguments && n.init.arguments[0] ? resolveString(n.init.arguments[0], { strings, arrays, sets, objects, regexes, ambiguous }) : null;
        if (pat && pat.value !== null) note(regexes, name, { pattern: pat.value, flags: '', loc });
      }
    },
  });
  return { strings, arrays, sets, objects, regexes, ambiguous };
}

// Resolve an expression to a string value where the AST proves one.
// Returns { value, pattern, resolution, parts, members? }:
//   value     — the exact string, or null.
//   pattern   — a skeleton with {?} for unresolved parts (evidence, not a value).
//   resolution — EXACTLY_RESOLVED | PARTIALLY_RESOLVED | UNKNOWN.
//   parts     — per-part { value|null, kind } for templates/concats.
//   members   — for a Set/Array identifier, the known member list.
function resolveString(node, consts) {
  if (!node) return { value: null, pattern: null, resolution: 'UNKNOWN', parts: [] };
  if (node.type === 'StringLiteral') {
    return { value: node.value, pattern: node.value, resolution: 'EXACTLY_RESOLVED', parts: [{ value: node.value, kind: 'literal' }] };
  }
  if (node.type === 'TemplateLiteral') {
    const parts = [];
    let pattern = '';
    let resolved = 0;
    let total = 0;
    for (let i = 0; i < node.quasis.length; i++) {
      const q = node.quasis[i].value.cooked || '';
      pattern += q;
      parts.push({ value: q, kind: 'quasi' });
      total++;
      if (i < node.expressions.length) {
        const r = resolveString(node.expressions[i], consts);
        total++;
        if (r.value !== null) { resolved++; pattern += r.value; parts.push({ value: r.value, kind: 'interpolation', resolution: r.resolution }); }
        else { pattern += '{?}'; parts.push({ value: null, kind: 'interpolation', resolution: r.resolution, expression: exprStr(node.expressions[i]).slice(0, 80) }); }
      }
    }
    if (node.expressions.length === 0) return { value: pattern, pattern, resolution: 'EXACTLY_RESOLVED', parts };
    if (resolved === node.expressions.length) return { value: pattern, pattern, resolution: 'EXACTLY_RESOLVED', parts };
    if (resolved > 0) return { value: null, pattern, resolution: 'PARTIALLY_RESOLVED', parts };
    return { value: null, pattern, resolution: 'UNKNOWN', parts };
  }
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    const l = resolveString(node.left, consts);
    const r = resolveString(node.right, consts);
    const parts = [...(l.parts || []), ...(r.parts || [])];
    if (l.value !== null && r.value !== null) return { value: l.value + r.value, pattern: l.value + r.value, resolution: 'EXACTLY_RESOLVED', parts };
    if (l.value !== null || r.value !== null) {
      const pattern = `${l.value !== null ? l.value : (l.pattern || '{?}')}${r.value !== null ? r.value : (r.pattern || '{?}')}`;
      return { value: null, pattern, resolution: 'PARTIALLY_RESOLVED', parts };
    }
    return { value: null, pattern: `${l.pattern || '{?}'}${r.pattern || '{?}'}`, resolution: 'UNKNOWN', parts };
  }
  if (node.type === 'Identifier') {
    if (consts.strings && consts.strings.has(node.name)) {
      return { value: consts.strings.get(node.name).value, pattern: consts.strings.get(node.name).value, resolution: 'EXACTLY_RESOLVED', parts: [{ value: consts.strings.get(node.name).value, kind: 'constant', name: node.name }] };
    }
    if (consts.sets && consts.sets.has(node.name)) {
      return { value: null, pattern: `{Set ${node.name}}`, resolution: 'PARTIALLY_RESOLVED', parts: [{ value: null, kind: 'set', name: node.name }], members: [...consts.sets.get(node.name).members] };
    }
    if (consts.arrays && consts.arrays.has(node.name)) {
      return { value: null, pattern: `{Array ${node.name}}`, resolution: 'PARTIALLY_RESOLVED', parts: [{ value: null, kind: 'array', name: node.name }], members: [...consts.arrays.get(node.name).members] };
    }
    return { value: null, pattern: `{${node.name}}`, resolution: 'UNKNOWN', parts: [{ value: null, kind: 'identifier', name: node.name }] };
  }
  if (node.type === 'MemberExpression') {
    const obj = node.object;
    const prop = node.property && (node.property.name || node.property.value);
    if (obj && obj.type === 'Identifier' && consts.objects && consts.objects.has(obj.name)) {
      const props = consts.objects.get(obj.name).props;
      if (props.has(prop)) return { value: props.get(prop), pattern: props.get(prop), resolution: 'EXACTLY_RESOLVED', parts: [{ value: props.get(prop), kind: 'config', name: `${obj.name}.${prop}` }] };
      return { value: null, pattern: `{${obj.name}.${prop}}`, resolution: 'UNKNOWN', parts: [{ value: null, kind: 'config', name: `${obj.name}.${prop}` }] };
    }
    // CONFIG['ORIGIN'] — computed member on a known object.
    if (obj && obj.type === 'Identifier' && node.computed && node.property && node.property.type === 'StringLiteral' && consts.objects && consts.objects.has(obj.name)) {
      const props = consts.objects.get(obj.name).props;
      if (props.has(node.property.value)) return { value: props.get(node.property.value), pattern: props.get(node.property.value), resolution: 'EXACTLY_RESOLVED', parts: [{ value: props.get(node.property.value), kind: 'config', name: `${obj.name}.${node.property.value}` }] };
    }
    return { value: null, pattern: `{${exprStr(node).slice(0, 80)}}`, resolution: 'UNKNOWN', parts: [{ value: null, kind: 'member', name: exprStr(node).slice(0, 80) }] };
  }
  if (node.type === 'ConditionalExpression') {
    const a = resolveString(node.consequent, consts);
    const b = resolveString(node.alternate, consts);
    if (a.value !== null && a.value === b.value) return { value: a.value, pattern: a.value, resolution: 'EXACTLY_RESOLVED', parts: a.parts };
    if (a.value !== null || b.value !== null) return { value: null, pattern: `{${a.value !== null ? a.value : (a.pattern || '?')} | ${b.value !== null ? b.value : (b.pattern || '?')}}`, resolution: 'PARTIALLY_RESOLVED', parts: [...(a.parts || []), ...(b.parts || [])] };
    return { value: null, pattern: '{? | ?}', resolution: 'UNKNOWN', parts: [] };
  }
  if (node.type === 'CallExpression' && node.callee && node.callee.type === 'Identifier' && node.callee.name === 'String' && node.arguments.length === 1) {
    const inner = resolveString(node.arguments[0], consts);
    return inner.value !== null
      ? { value: inner.value, pattern: inner.value, resolution: 'EXACTLY_RESOLVED', parts: inner.parts }
      : { value: null, pattern: inner.pattern || '{String(?)}', resolution: 'PARTIALLY_RESOLVED', parts: inner.parts || [] };
  }
  if (node.type === 'RegExpLiteral') {
    return { value: null, pattern: `/${node.pattern}/${node.flags || ''}`, resolution: 'EXACTLY_RESOLVED', parts: [{ value: node.pattern, kind: 'regex' }], regex: { pattern: node.pattern, flags: node.flags || '' } };
  }
  return { value: null, pattern: `{${node.type}}`, resolution: 'UNKNOWN', parts: [] };
}

// Every string / template / regex literal touched by a function node,
// each with its resolved value (or UNKNOWN). Used for the "every string
// it touches" answer on a listener graph.
function collectStringsIn(fnNode, consts, content) {
  const found = [];
  const walk = (node) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'StringLiteral' || node.type === 'TemplateLiteral' || node.type === 'RegExpLiteral') {
      const r = resolveString(node, consts);
      found.push({
        kind: node.type === 'RegExpLiteral' ? 'regex' : 'string',
        loc: locOf(node), snippet: snippetOf(content, node, 160),
        value: r.value, pattern: r.pattern, resolution: r.resolution,
        ...(r.regex ? { regex: r.regex } : {}),
        ...(r.members ? { members: r.members } : {}),
      });
      return; // do not descend into a template's parts twice
    }
    for (const k of Object.keys(node)) {
      if (k === 'loc' || k === 'start' || k === 'end') continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v.type === 'string') walk(v);
    }
  };
  if (fnNode) walk(fnNode.body || fnNode);
  return found;
}

module.exports = { collectConsts, resolveString, collectStringsIn };
