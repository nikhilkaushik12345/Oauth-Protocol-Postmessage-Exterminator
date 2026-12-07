'use strict';
// v4 — dynamic import() resolution.
// import('./x.js') with a static string: STATIC_RESOLVED.
// Template literal with a known literal prefix and only string-literal
// expressions: PARTIALLY_RESOLVED (prefix known, full path assembled).
// Template literal with no expressions: STATIC_RESOLVED.
// A bare identifier / any other expression: UNKNOWN — never invented.
// Top-level const string bindings in the same file are resolved where
// the analyser can see them; a function parameter is never resolved.
const traverse = require('@babel/traverse').default;
const { locOf, snippetOf } = require('./parser');
const { exprStr } = require('./discovery');

function resolveString(node, stringConsts) {
  if (!node) return null;
  if (node.type === 'StringLiteral') return node.value;
  if (node.type === 'TemplateLiteral') {
    // No expressions: the literal itself. With expressions: resolve each
    // through the const table; any unresolvable expression -> null.
    const parts = [];
    for (let i = 0; i < node.quasis.length; i++) {
      parts.push(node.quasis[i].value.cooked);
      const expr = node.expressions[i];
      if (!expr) continue;
      const v = resolveString(expr, stringConsts);
      if (v === null) return null;
      parts.push(v);
    }
    return parts.join('');
  }
  if (node.type === 'Identifier' && stringConsts && stringConsts.has(node.name)) {
    return stringConsts.get(node.name);
  }
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    const l = resolveString(node.left, stringConsts);
    const r = resolveString(node.right, stringConsts);
    return l !== null && r !== null ? l + r : null;
  }
  return null;
}

// v8 — leftmost known literal prefix of a '+' concatenation, e.g.
// './handlers/' + name + '.js' -> './handlers/'. Null when the leftmost
// operand is not statically a string.
function knownConcatPrefix(node, stringConsts) {
  if (!node) return null;
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    return knownConcatPrefix(node.left, stringConsts);
  }
  const v = resolveString(node, stringConsts);
  return typeof v === 'string' ? v : null;
}

function analyseDynamicImports({ ast, content }) {
  const imports = [];
  if (!ast) return { imports, resolution: 'NOT_ANALYZED' };
  // v8: string constants are collected to a fixpoint so a const defined
  // from another const (template literal or '+' concat) is still usable:
  // const DIR = './handlers/'; const MOD = DIR + 'auth'; import(M + '.js')
  const stringConsts = new Map();
  for (let round = 0; round < 5; round++) {
    let added = false;
    traverse(ast, {
      VariableDeclarator(p) {
        const n = p.node;
        if (!n.id || n.id.type !== 'Identifier' || !n.init) return;
        if (stringConsts.has(n.id.name)) return;
        const v = resolveString(n.init, stringConsts);
        if (typeof v === 'string') { stringConsts.set(n.id.name, v); added = true; }
      },
    });
    if (!added) break;
  }
  const add = (node, sourceNode) => {
    const resolved = resolveString(sourceNode, stringConsts);
    let entry;
    if (resolved !== null) {
      entry = { specifier: resolved, resolution: 'STATIC_RESOLVED', kind: 'static-string', location: locOf(node), snippet: snippetOf(content, node, 200) };
    } else if (sourceNode && sourceNode.type === 'TemplateLiteral') {
      // v8: each template expression is resolved through the const table,
      // so `./handlers/${MOD}.js` with const MOD = 'auth' is STATIC, not
      // merely PARTIALLY_RESOLVED. An expression that does not resolve
      // keeps the import PARTIALLY_RESOLVED with the known literal prefix.
      const parts = sourceNode.quasis.map((q, i) => {
        const expr = sourceNode.expressions[i];
        return { cooked: q.value.cooked, exprValue: expr ? resolveString(expr, stringConsts) : '' };
      });
      const allResolved = parts.every((p) => p.exprValue !== null);
      if (allResolved) {
        const full = parts.map((p) => p.cooked + (p.exprValue || '')).join('');
        entry = { specifier: full, resolution: 'STATIC_RESOLVED', kind: 'template-literal', location: locOf(node), snippet: snippetOf(content, node, 200) };
      } else {
        const prefix = (sourceNode.quasis[0] && sourceNode.quasis[0].value.cooked) || '';
        entry = { specifier: prefix || null, prefix, resolution: 'PARTIALLY_RESOLVED', kind: 'template-prefix', location: locOf(node), snippet: snippetOf(content, node, 200), note: 'template prefix known; dynamic part unresolved' };
      }
    } else if (sourceNode && sourceNode.type === 'BinaryExpression' && sourceNode.operator === '+') {
      // v8: './handlers/' + name + '.js' — leftmost literal prefix known.
      const prefix = knownConcatPrefix(sourceNode, stringConsts);
      if (prefix) {
        entry = { specifier: prefix, prefix, resolution: 'PARTIALLY_RESOLVED', kind: 'concat-prefix', location: locOf(node), snippet: snippetOf(content, node, 200), note: 'concatenation prefix known; dynamic part unresolved' };
      } else {
        entry = { specifier: sourceNode ? exprStr(sourceNode) : null, resolution: 'UNKNOWN', kind: 'dynamic-expression', location: locOf(node), snippet: snippetOf(content, node, 200), note: 'dynamic import specifier is not statically resolvable; never guessed' };
      }
    } else {
      entry = { specifier: sourceNode ? exprStr(sourceNode) : null, resolution: 'UNKNOWN', kind: 'dynamic-expression', location: locOf(node), snippet: snippetOf(content, node, 200), note: 'dynamic import specifier is not statically resolvable; never guessed' };
    }
    imports.push(entry);
  };
  traverse(ast, {
    ImportExpression(p) { add(p.node, p.node.source); },
    CallExpression(p) {
      const n = p.node;
      if (n.callee && n.callee.type === 'Import') add(n, n.arguments[0]);
    },
  });
  return { imports, resolution: imports.length ? 'EXACTLY_RESOLVED' : 'NOT_OBSERVED' };
}

module.exports = { analyseDynamicImports, resolveString };
