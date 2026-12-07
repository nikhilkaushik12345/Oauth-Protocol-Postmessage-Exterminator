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
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis.map((q) => q.value.cooked).join('');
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

function analyseDynamicImports({ ast, content }) {
  const imports = [];
  if (!ast) return { imports, resolution: 'NOT_ANALYZED' };
  const stringConsts = new Map();
  traverse(ast, {
    VariableDeclarator(p) {
      const n = p.node;
      if (n.id && n.id.type === 'Identifier' && n.init && n.init.type === 'StringLiteral') {
        stringConsts.set(n.id.name, n.init.value);
      }
    },
  });
  const add = (node, sourceNode) => {
    const resolved = resolveString(sourceNode, stringConsts);
    let entry;
    if (resolved !== null) {
      entry = { specifier: resolved, resolution: 'STATIC_RESOLVED', kind: 'static-string', location: locOf(node), snippet: snippetOf(content, node, 200) };
    } else if (sourceNode && sourceNode.type === 'TemplateLiteral') {
      const prefix = (sourceNode.quasis[0] && sourceNode.quasis[0].value.cooked) || '';
      const allLiteral = (sourceNode.expressions || []).every((e) => e.type === 'StringLiteral');
      if (allLiteral) {
        const full = sourceNode.quasis.map((q, i) => q.value.cooked + (sourceNode.expressions[i] ? sourceNode.expressions[i].value : '')).join('');
        entry = { specifier: full, resolution: 'STATIC_RESOLVED', kind: 'template-literal', location: locOf(node), snippet: snippetOf(content, node, 200) };
      } else {
        entry = { specifier: prefix || null, prefix, resolution: 'PARTIALLY_RESOLVED', kind: 'template-prefix', location: locOf(node), snippet: snippetOf(content, node, 200), note: 'template prefix known; dynamic part unresolved' };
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
