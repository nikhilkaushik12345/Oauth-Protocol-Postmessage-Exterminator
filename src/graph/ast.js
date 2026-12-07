'use strict';
// AST tree: the full parsed tree as graph nodes, one node per AST node,
// parent -> child edges. Node IDs are content-hash + start/end offsets, so
// they are stable for a given file content. Large/minified files are capped
// (MAX_AST_NODES) with an explicit truncated flag — never silently sampled.
const { locOf, snippetOf } = require('../parser');

const MAX_AST_NODES = 5000;

function astIdOf(hash, node) {
  return `ast:${hash.slice(0, 12)}:${node.start}:${node.end}`;
}

// Walk the AST depth-first, emitting one node per AST node. Returns
// { nodes, edges, truncated, nodeByKey } where nodeByKey maps
// `${start}:${end}` -> graph node id (for linking CFG/call-graph nodes to
// their AST node). `include` optionally filters which node types are kept
// as full nodes (default: all — the tree IS the whole AST).
function buildAstTree(ast, content, hash, { maxNodes = MAX_AST_NODES } = {}) {
  const nodes = [];
  const edges = [];
  const nodeByKey = new Map();
  let truncated = false;
  let count = 0;
  const visit = (node, parentId) => {
    if (!node || typeof node.type !== 'string') return;
    if (count >= maxNodes) { truncated = true; return; }
    count++;
    const id = astIdOf(hash, node);
    nodeByKey.set(`${node.start}:${node.end}`, id);
    const label = node.type === 'Identifier' ? node.name
      : node.type === 'StringLiteral' ? JSON.stringify(node.value).slice(0, 60)
      : node.type;
    nodes.push({
      id, kind: 'ast', astType: node.type, label,
      loc: locOf(node), snippet: snippetOf(content, node, 120),
    });
    if (parentId) edges.push({ from: parentId, to: id, kind: 'ast-child' });
    for (const k of Object.keys(node)) {
      if (k === 'loc' || k === 'start' || k === 'end' || k === 'leadingComments' || k === 'trailingComments' || k === 'innerComments') continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach((c) => visit(c, id));
      else if (v && typeof v.type === 'string') visit(v, id);
      if (truncated) return;
    }
  };
  if (ast && ast.program) visit(ast.program, null);
  return { nodes, edges, truncated, nodeByKey, count };
}

module.exports = { buildAstTree, astIdOf, MAX_AST_NODES };
