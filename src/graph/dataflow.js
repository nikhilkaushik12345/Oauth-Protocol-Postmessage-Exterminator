'use strict';
// Data-Flow Graph: definitions and uses per variable (resolved with
// Babel's real scope analysis — a use links to the binding that declares
// it, not to a same-named variable elsewhere), plus taint edges from the
// taint engine's own source -> hop -> sink chains.
//
// A def/use edge is EXACTLY_RESOLVED when Babel's scope binds the use to
// exactly one declaration; a use with no binding in scope (a global, a
// property of an undeclared object, an implicit global) is recorded with
// resolution UNKNOWN and an explicit unknown-def node — never silently
// linked to a same-named declaration in another scope.
const traverse = require('@babel/traverse').default;
const { locOf, snippetOf } = require('../parser');
const { astIdOf } = require('./ast');

function buildDataflowGraph(ast, content, hash, taint) {
  const nodes = [];
  const edges = [];
  const defs = new Map(); // binding key -> def node id
  const defByNameAt = new Map(); // `${name}:${line}` -> def node id (for taint-hop matching)
  const addNode = (n) => { nodes.push(n); return n.id; };
  const addEdge = (from, to, kind, detail) => edges.push({ from, to, kind, ...(detail ? { detail } : {}) });

  const defId = (binding) => {
    const decl = binding.path && binding.path.node;
    const start = decl && typeof decl.start === 'number' ? decl.start : 0;
    return `def:${hash.slice(0, 12)}:${binding.identifier.name}:${start}`;
  };

  traverse(ast, {
    // Declarations: variable declarators and function parameters.
    VariableDeclarator(p) {
      const n = p.node;
      if (!n.id || n.id.type !== 'Identifier') return;
      const binding = p.scope.getBinding(n.id.name);
      if (!binding) return;
      const id = defId(binding);
      if (defs.has(id)) return;
      defs.set(id, true);
      const loc = locOf(n);
      addNode({
        id, kind: 'variable-def', label: n.id.name, name: n.id.name,
        loc, snippet: snippetOf(content, n, 160), astId: astIdOf(hash, n),
        initKind: n.init ? n.init.type : 'none',
      });
      if (loc) defByNameAt.set(`${n.id.name}:${loc.start.line}`, id);
    },
    Function(p) {
      const fn = p.node;
      for (const param of fn.params || []) {
        if (param.type !== 'Identifier') continue;
        const binding = p.scope.getBinding(param.name);
        if (!binding) continue;
        const id = defId(binding);
        if (defs.has(id)) continue;
        defs.set(id, true);
        const loc = locOf(param);
        addNode({
          id, kind: 'param-def', label: param.name, name: param.name,
          loc, snippet: snippetOf(content, param, 80), astId: astIdOf(hash, param),
        });
        if (loc) defByNameAt.set(`${param.name}:${loc.start.line}`, id);
      }
    },
    // References: every identifier that is a read (not a declaration, not a
    // property name, not a label). Babel's scope tells us the binding.
    Identifier(p) {
      const n = p.node;
      if (!p.isReferencedIdentifier()) return;
      const binding = p.scope.getBinding(n.name);
      const id = `use:${hash.slice(0, 12)}:${n.name}:${n.start}`;
      const loc = locOf(n);
      if (binding) {
        const target = defId(binding);
        addNode({ id, kind: 'variable-use', label: n.name, name: n.name, loc, astId: astIdOf(hash, n) });
        addEdge(id, target, 'uses', 'EXACTLY_RESOLVED');
      } else {
        // Global / implicit global / undeclared: explicit unknown, no link.
        addNode({ id, kind: 'variable-use', label: n.name, name: n.name, loc, astId: astIdOf(hash, n), resolution: 'UNKNOWN', detail: 'no binding in scope (global or undeclared)' });
        const unknownId = `unknown-def:${hash.slice(0, 12)}:${n.name}`;
        if (!defs.has(unknownId)) {
          defs.set(unknownId, true);
          addNode({ id: unknownId, kind: 'unknown-def', label: n.name, name: n.name, resolution: 'UNKNOWN', detail: 'use with no declaration in scope' });
        }
        addEdge(id, unknownId, 'uses', 'UNKNOWN');
      }
    },
  });

  // Taint edges: chain the taint engine's source -> hops -> sinks onto the
  // def/use nodes where a hop names the same variable on the same line;
  // hops with no matching def/use node get their own hop node so the chain
  // stays complete and every link keeps its evidence.
  const taintEdges = [];
  const taintNodes = [];
  if (taint && taint.graph) {
    for (const tn of taint.graph.nodes || []) {
      const id = `taint:${tn.id}`;
      taintNodes.push({ ...tn, id, kind: `taint-${tn.kind}` });
    }
    for (const te of taint.graph.edges || []) {
      taintEdges.push({ from: `taint:${te.from}`, to: `taint:${te.to}`, kind: te.kind });
    }
    // Link taint hops to def/use nodes by (variable, line) where possible.
    for (const h of taint.hops || []) {
      if (!h.var || !h.location) continue;
      const defIdAt = defByNameAt.get(`${h.var}:${h.location.start.line}`);
      if (defIdAt) {
        const hopNode = taintNodes.find((n) => n.hopKind === h.kind && n.location && n.location.start.line === h.location.start.line);
        if (hopNode) taintEdges.push({ from: hopNode.id, to: defIdAt, kind: 'TAINTS_VAR', detail: `taint hop ${h.kind} on ${h.var}` });
      }
    }
  }
  for (const n of taintNodes) addNode(n);
  for (const e of taintEdges) addEdge(e.from, e.to, e.kind, e.detail);

  return { nodes, edges, defCount: [...defs.keys()].filter((k) => !k.startsWith('unknown-def')).length, useCount: nodes.filter((n) => n.kind === 'variable-use').length };
}

module.exports = { buildDataflowGraph };
