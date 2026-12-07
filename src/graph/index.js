'use strict';
// Event-breaker / tree-graph orchestrator (v6).
//
// buildGraph() parses ONE file with @babel/parser and builds, in one pass:
//   (1) the AST tree itself,
//   (2) a Control-Flow Graph per function (branches, early returns,
//       try/catch, switch, loops),
//   (3) a Call Graph (who calls whom — wrappers, aliases, framework
//       wrappers, dynamic import),
//   (4) a Data-Flow Graph (definitions/uses via Babel scope + taint edges),
//   (5) an Event Graph per listener and per sender.
//
// Output: graph JSON — nodes with stable IDs, edges with kind + evidence —
// plus a focused tree for one listener (--listener) or one sender
// (--sender). Everything is derived from the engine's own analysers
// (discover / origin / dataflow / taint); the graph adds structure, never
// new verdicts. Unresolvable links are explicit UNKNOWN nodes, never
// invented edges.
const { parseSource, locOf } = require('../parser');
const { discover } = require('../discovery');
const { analyseOrigin, analyseDataflow } = require('../origin');
const { traceDataflow, analyseControlFlow } = require('../dataflow');
const { analyzeTaint } = require('../taint');
const { collectConsts } = require('./strings');
const { buildAstTree } = require('./ast');
const { buildCFG } = require('./cfg');
const { buildCallGraph, fnIdOf } = require('./callgraph');
const { buildDataflowGraph } = require('./dataflow');
const { buildListenerGraph, buildSenderGraph } = require('./event');

const GRAPH_VERSION = 'graph-1.0.0';

function createContainer({ filePath, hash }) {
  const g = {
    version: GRAPH_VERSION, filePath, hash, ok: true,
    nodes: [], edges: [], listeners: [], senders: [],
    truncated: false, summary: null,
  };
  const ids = new Set();
  const ekeys = new Set();
  g.addNode = (n) => {
    if (!n || !n.id || ids.has(n.id)) return n && n.id;
    ids.add(n.id);
    g.nodes.push(n);
    return n.id;
  };
  g.addEdge = (from, to, kind, detail) => {
    if (!from || !to || !kind) return;
    const key = `${from}|${kind}|${to}|${detail || ''}`;
    if (ekeys.has(key)) return;
    ekeys.add(key);
    g.edges.push({ from, to, kind, ...(detail ? { detail } : {}) });
  };
  g._finalize = () => { delete g.addNode; delete g.addEdge; delete g._finalize; return g; };
  return g;
}

function buildGraph({ content, filePath = '<inline>' }) {
  const parsed = parseSource({ content, filePath });
  if (!parsed.ok || !parsed.ast) {
    return {
      version: GRAPH_VERSION, filePath, hash: parsed.hash || 'unknown',
      ok: false, parseErrors: parsed.errors, nodes: [], edges: [],
      listeners: [], senders: [], truncated: false,
      summary: { nodes: 0, edges: 0, listeners: 0, senders: 0 },
    };
  }
  const hash = parsed.hash;
  const ast = parsed.ast;
  const g = createContainer({ filePath, hash });
  const consts = collectConsts(ast);

  // (1) AST tree.
  const astTree = buildAstTree(ast, content, hash);
  for (const n of astTree.nodes) g.addNode(n);
  for (const e of astTree.edges) g.addEdge(e.from, e.to, e.kind);
  g.truncated = astTree.truncated;

  // Listeners + senders (the engine's own discovery).
  const { listeners, senders } = discover({ ast, content, filePath, hash });

  // Per-listener origin + control flow (the engine's own analysers).
  const originByListener = new Map();
  const controlFlowByListener = new Map();
  const originAnalyses = [];
  const dataflows = [];
  for (const l of listeners) {
    const origin = analyseOrigin({ listener: l, content });
    const dataflow = analyseDataflow({ listener: l, content });
    let controlFlow = null;
    try {
      controlFlow = analyseControlFlow({ fnNode: l._callbackNode, validations: origin.validations, sinks: l.sinks || [], content });
    } catch { controlFlow = null; }
    originByListener.set(l.id, origin);
    controlFlowByListener.set(l.id, controlFlow);
    originAnalyses.push({ listenerId: l.id, ...origin });
    dataflows.push({ listenerId: l.id, ...dataflow, controlFlow });
  }

  // Taint (the engine's own taint analysis) — feeds data-flow taint edges.
  let taint = null;
  try {
    taint = analyzeTaint({ ast, content, filePath, analysis: { originAnalyses, dataflows, listeners } });
  } catch (e) {
    taint = { sources: [], hops: [], sinks: [], leaks: [], graph: { nodes: [], edges: [] }, summary: {}, resolution: 'UNKNOWN', note: `taint failed: ${e.message}` };
  }

  // (3) Call graph.
  const callGraph = buildCallGraph(ast, content, hash, consts);
  for (const n of callGraph.nodes) g.addNode(n);
  for (const e of callGraph.edges) g.addEdge(e.from, e.to, e.kind, e.detail);
  // v8: dynamic import() edges are first-class in the graph — each
  // dynamic-import call site gets a module node labelled with the
  // specifier (or its known prefix / import() when UNKNOWN) and a
  // DYNAMIC_IMPORTS edge from the call site to that module. The module
  // node carries the resolution, so an UNKNOWN import is an explicit
  // unknown module, never an invented file.
  for (const site of callGraph.callSites) {
    if (site.calleeKind !== 'dynamic-import') continue;
    const modId = `module:${hash.slice(0, 12)}:${site.start}`;
    g.addNode({ id: modId, kind: 'module', label: site.callee, loc: site.loc, resolution: site.resolution });
    g.addEdge(site.id, modId, 'DYNAMIC_IMPORTS', site.detail || site.callee);
  }
  // Top-level pseudo-function node (the program body holds registrations).
  const topId = `fn:${hash.slice(0, 12)}:<top-level>`;
  g.addNode({ id: topId, kind: 'function', label: '<top-level>', fnKind: 'program', loc: locOf(ast.program) });

  // (2) CFGs: every collected function + every listener handler + top-level.
  const cfgs = new Map();
  const cfgNodes = [];
  const cfgEdges = [];
  const addCfg = (fnNode, fnId) => {
    if (!fnNode || cfgs.has(fnId)) return;
    try {
      const cfg = buildCFG(fnNode, content, hash, fnId);
      cfgs.set(fnId, cfg);
      for (const b of cfg.blocks) {
        cfgNodes.push({
          id: b.id, kind: 'cfg-block', label: `${b.kind}${b.statements.length ? `: ${b.statements[0].type}` : ''}`,
          blockKind: b.kind, unreachable: b.unreachable,
          statements: b.statements,
        });
      }
      for (const e of cfg.edges) cfgEdges.push({ from: e.from, to: e.to, kind: e.kind });
    } catch { /* a CFG failure must not sink the whole graph */ }
  };
  for (const f of callGraph.functions) addCfg(f.node, f.id);
  for (const l of listeners) {
    if (l._callbackNode) addCfg(l._callbackNode, fnIdOf(hash, (l.callback && l.callback.name) || 'anonymous', l._callbackNode));
  }
  addCfg({ body: { type: 'BlockStatement', body: ast.program.body } }, topId);
  for (const n of cfgNodes) g.addNode(n);
  for (const e of cfgEdges) g.addEdge(e.from, e.to, e.kind);

  // (4) Data-flow graph (def/use + taint edges).
  const dfGraph = buildDataflowGraph(ast, content, hash, taint);
  for (const n of dfGraph.nodes) g.addNode(n);
  for (const e of dfGraph.edges) g.addEdge(e.from, e.to, e.kind, e.detail);

  // (5) Event graphs per listener and per sender.
  const ctx = { hash, content, consts, callGraph, cfgs, originByListener, controlFlowByListener, listeners, senders };
  for (const l of listeners) {
    const entry = buildListenerGraph(g, ctx, l);
    g.listeners.push(entry);
  }
  for (const s of senders) {
    const entry = buildSenderGraph(g, ctx, s);
    g.senders.push(entry);
  }

  g.summary = {
    nodes: g.nodes.length, edges: g.edges.length,
    listeners: g.listeners.length, senders: g.senders.length,
    astNodes: astTree.count, astTruncated: astTree.truncated,
    cfgBlocks: cfgNodes.length, cfgEdges: cfgEdges.length,
    callSites: callGraph.callSites.length, functions: callGraph.functions.length,
    defs: dfGraph.defCount, uses: dfGraph.useCount,
    taintSources: (taint.sources || []).length, taintSinks: (taint.sinks || []).length,
    taintLeaks: (taint.leaks || []).length,
  };
  return g._finalize();
}

function selectListener(graph, selector) {
  const list = graph.listeners || [];
  if (selector === undefined || selector === null || selector === '') {
    if (list.length === 1) return list[0];
    throw new Error(`no --listener given and ${list.length} listeners in file — pass --listener <id|index|name>`);
  }
  if (/^\d+$/.test(String(selector))) {
    const hit = list[Number(selector)];
    if (hit) return hit;
    throw new Error(`no listener at index ${selector} (have ${list.length})`);
  }
  const byId = list.find((l) => l.id === selector);
  if (byId) return byId;
  const byName = list.filter((l) => l.callback && l.callback.name === selector);
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) throw new Error(`ambiguous listener name '${selector}': ${byName.length} match — use an id or index`);
  throw new Error(`no listener matches '${selector}' (have ${list.length}: ${(list.map((l) => l.callback && l.callback.name).join(', '))})`);
}

function selectSender(graph, selector) {
  const list = graph.senders || [];
  if (selector === undefined || selector === null || selector === '') {
    if (list.length === 1) return list[0];
    throw new Error(`no --sender given and ${list.length} senders in file — pass --sender <id|index>`);
  }
  if (/^\d+$/.test(String(selector))) {
    const hit = list[Number(selector)];
    if (hit) return hit;
    throw new Error(`no sender at index ${selector} (have ${list.length})`);
  }
  const byId = list.find((s) => s.id === selector);
  if (byId) return byId;
  const byTarget = list.filter((s) => s.targetWindow && s.targetWindow.expression === selector);
  if (byTarget.length === 1) return byTarget[0];
  if (byTarget.length > 1) throw new Error(`ambiguous sender target '${selector}': ${byTarget.length} match — use an id or index`);
  throw new Error(`no sender matches '${selector}' (have ${list.length})`);
}

function countNodes(graph, kind) {
  return (graph.nodes || []).filter((n) => n.kind === kind).length;
}
function countEdges(graph, kind) {
  return (graph.edges || []).filter((e) => e.kind === kind).length;
}
function edgesFrom(graph, fromId, kind) {
  return (graph.edges || []).filter((e) => e.from === fromId && (!kind || e.kind === kind));
}
function nodeById(graph, id) {
  return (graph.nodes || []).find((n) => n.id === id) || null;
}

// ---- text tree ----
function formatListenerTree(entry) {
  const lines = [];
  lines.push(`listener ${entry.id}`);
  lines.push(`  callback: ${entry.callback ? `${entry.callback.name} (${entry.callback.resolution || '?'})` : '?'}`);
  lines.push(`  origin state: ${entry.originState}`);
  lines.push(`  handler: ${entry.handlerId || '?'} (${entry.handlerResolution || '?'})`);
  if (entry.eventParam) lines.push(`  event param: ${entry.eventParam}`);
  if (entry.destructured && Object.keys(entry.destructured).length) {
    for (const [local, d] of Object.entries(entry.destructured)) lines.push(`  destructured: ${local} = event.${d.eventProp}`);
  }
  if (entry.reads && entry.reads.length) {
    for (const r of entry.reads) lines.push(`  reads event.${r.prop} via ${r.via} (line ${r.location ? r.location.start.line : '?'})`);
  }
  if (entry.guards && entry.guards.length) {
    for (const gd of entry.guards) lines.push(`  guard [${gd.kind}] ${gd.condition || ''} validationLinked=${gd.validationLinked}`);
  }
  if (entry.membershipGuards && entry.membershipGuards.length) {
    for (const mg of entry.membershipGuards) lines.push(`  guard [allowlist-membership] ${mg.collection}.${mg.method} members=${(mg.members || []).join(', ') || '?'} (${mg.resolution})`);
  }
  if (entry.strings && entry.strings.length) {
    for (const s of entry.strings) lines.push(`  string [${s.stringKind}] ${s.value !== null ? JSON.stringify(s.value) : s.pattern} (${s.resolution})`);
  }
  if (entry.calls && entry.calls.length) {
    for (const c of entry.calls) lines.push(`  calls ${c.callee} [${c.calleeKind}] (${c.resolution})`);
  }
  if (entry.operations && entry.operations.length) {
    for (const op of entry.operations) lines.push(`  sink ${op.kind} guarded=${op.guarded} (${op.guardKind}) line ${op.loc ? op.loc.start.line : '?'}`);
  }
  if (entry.upstreamSenders && entry.upstreamSenders.length) {
    for (const u of entry.upstreamSenders) lines.push(`  upstream sender: ${u.id} (${u.resolution}) — ${u.reason}`);
  }
  if (entry.upstreamNonMatches && entry.upstreamNonMatches.length) {
    for (const u of entry.upstreamNonMatches) lines.push(`  does NOT reach this listener: ${u.id} (${u.resolution}) — ${u.reason}`);
  }
  if (entry.downstreamSenders && entry.downstreamSenders.length) {
    for (const d of entry.downstreamSenders) lines.push(`  downstream sender: ${d}`);
  }
  if (entry.cfg) lines.push(`  CFG: ${entry.cfg.blockCount} blocks, ${entry.cfg.edgeCount} edges (entry ${entry.cfg.entry})`);
  return lines.join('\n');
}

function formatSenderTree(entry) {
  const lines = [];
  lines.push(`sender ${entry.id}`);
  lines.push(`  target window: ${entry.targetWindow ? `${entry.targetWindow.expression} (${entry.targetWindow.classification})` : '?'}`);
  if (entry.targetWindowNode) lines.push(`  window chain: [${(entry.targetWindowNode.chain || []).join(' -> ')}] (${entry.targetWindowNode.resolution})`);
  lines.push(`  target origin: ${entry.targetOrigin ? `${entry.targetOrigin.expression} (${entry.targetOrigin.classification})` : '?'}${entry.targetOriginNode && entry.targetOriginNode.value ? ` = ${entry.targetOriginNode.value}` : ''} (${entry.targetOriginNode ? entry.targetOriginNode.resolution : '?'})`);
  if (entry.leaves && entry.leaves.length) {
    for (const leaf of entry.leaves) lines.push(`  data leaf [${leaf.leafKind}] ${leaf.expression}${leaf.value !== undefined && leaf.value !== null ? ` = ${JSON.stringify(leaf.value)}` : ''}${leaf.resolution ? ` (${leaf.resolution})` : ''}`);
  }
  if (entry.receivers && entry.receivers.length) {
    for (const r of entry.receivers) lines.push(`  receiver: ${r.id} (${r.resolution}) — ${r.reason}`);
  }
  if (entry.receiverNonMatches && entry.receiverNonMatches.length) {
    for (const r of entry.receiverNonMatches) lines.push(`  does NOT reach: ${r.id} (${r.resolution}) — ${r.reason}`);
  }
  return lines.join('\n');
}

function formatGraphSummary(graph, selection) {
  const s = graph.summary || {};
  const lines = [];
  lines.push(`Graph: ${graph.filePath} (hash ${String(graph.hash).slice(0, 12)})`);
  lines.push(`  nodes=${s.nodes} edges=${s.edges} listeners=${s.listeners} senders=${s.senders}`);
  lines.push(`  ast=${s.astNodes}${s.astTruncated ? ' (truncated)' : ''} cfgBlocks=${s.cfgBlocks} cfgEdges=${s.cfgEdges} callSites=${s.callSites} functions=${s.functions} defs=${s.defs} uses=${s.uses}`);
  lines.push(`  taint: sources=${s.taintSources} sinks=${s.taintSinks} leaks=${s.taintLeaks}`);
  if (!selection) {
    for (const l of graph.listeners || []) {
      lines.push(`  listener ${l.id}: callback ${l.callback && l.callback.name} origin=${l.originState} guards=${(l.guards || []).length} sinks=${(l.operations || []).length}`);
    }
    for (const snd of graph.senders || []) {
      lines.push(`  sender ${snd.id}: window ${snd.targetWindow && snd.targetWindow.expression} origin ${snd.targetOrigin && snd.targetOrigin.expression} (${snd.targetOrigin && snd.targetOrigin.classification}) leaves=${(snd.leaves || []).length}`);
    }
    return lines.join('\n');
  }
  if (selection.kind === 'listener') return `${lines.join('\n')}\n${formatListenerTree(selection.entry)}`;
  return `${lines.join('\n')}\n${formatSenderTree(selection.entry)}`;
}

// ---- HTML tree (expandable <details>) ----
function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function renderListenerHtml(entry) {
  const row = (label, value) => `<li><strong>${esc(label)}</strong> ${esc(value)}</li>`;
  const list = (items) => items.length ? `<ul>${items.join('')}</ul>` : '<p class="empty">none</p>';
  const guards = [
    ...((entry.guards || []).map((gd) => row(`guard [${gd.kind}]`, `${gd.condition || ''} — validationLinked=${gd.validationLinked}`))),
    ...((entry.membershipGuards || []).map((mg) => row('guard [allowlist-membership]', `${mg.collection}.${mg.method} members=${(mg.members || []).join(', ') || '?'} (${mg.resolution})`))),
  ];
  return `<details open><summary>listener <code>${esc(entry.id)}</code> — callback <code>${esc(entry.callback ? entry.callback.name : '?')}</code> (${esc(entry.callback ? entry.callback.resolution || '' : '')}) — origin <code>${esc(entry.originState)}</code></summary>
<ul>
${row('handler', `${entry.handlerId || '?'} (${entry.handlerResolution || '?'})`)}
${entry.eventParam ? row('event param', entry.eventParam) : ''}
${entry.destructured && Object.keys(entry.destructured).length ? row('destructured', Object.entries(entry.destructured).map(([local, d]) => `${local} = event.${d.eventProp}`).join(', ')) : ''}
${row('reads', (entry.reads || []).map((r) => `event.${r.prop} via ${r.via}`).join(', ') || 'none')}
</ul>
<h4>Guards / branches</h4>${list(guards)}
<h4>Strings touched</h4>${list((entry.strings || []).map((s) => row(`[${s.stringKind}]`, `${s.value !== null ? JSON.stringify(s.value) : s.pattern} (${s.resolution})`)))}
<h4>Calls</h4>${list((entry.calls || []).map((c) => row(c.callee, `[${c.calleeKind}] (${c.resolution})`)))}
<h4>Sinks (guarded?)</h4>${list((entry.operations || []).map((op) => row(op.kind, `guarded=${op.guarded} (${op.guardKind}) line ${op.loc ? op.loc.start.line : '?'}`)))}
<h4>Upstream senders</h4>${list((entry.upstreamSenders || []).map((u) => row(u.id, `(${u.resolution}) ${u.reason}`)))}
<h4>Downstream senders</h4>${list((entry.downstreamSenders || []).map((d) => row(d, '')))}
${entry.cfg ? `<p class="note">CFG: ${entry.cfg.blockCount} blocks, ${entry.cfg.edgeCount} edges (entry ${esc(entry.cfg.entry)}).</p>` : ''}
</details>`;
}

function renderSenderHtml(entry) {
  const row = (label, value) => `<li><strong>${esc(label)}</strong> ${esc(value)}</li>`;
  const list = (items) => items.length ? `<ul>${items.join('')}</ul>` : '<p class="empty">none</p>';
  return `<details open><summary>sender <code>${esc(entry.id)}</code> — window <code>${esc(entry.targetWindow ? entry.targetWindow.expression : '?')}</code> — origin <code>${esc(entry.targetOrigin ? entry.targetOrigin.expression : '?')}</code></summary>
<ul>
${row('target window', `${entry.targetWindow ? entry.targetWindow.expression : '?'} (${entry.targetWindow ? entry.targetWindow.classification : '?'})`)}
${entry.targetWindowNode ? row('window chain', `[${(entry.targetWindowNode.chain || []).join(' → ')}] (${entry.targetWindowNode.resolution})`) : ''}
${row('target origin', `${entry.targetOrigin ? entry.targetOrigin.expression : '?'} (${entry.targetOrigin ? entry.targetOrigin.classification : '?'})${entry.targetOriginNode && entry.targetOriginNode.value ? ` = ${entry.targetOriginNode.value}` : ''} (${entry.targetOriginNode ? entry.targetOriginNode.resolution : '?'})`)}
</ul>
<h4>Data leaves</h4>${list((entry.leaves || []).map((leaf) => row(`[${leaf.leafKind}]`, `${leaf.expression}${leaf.value !== undefined && leaf.value !== null ? ` = ${JSON.stringify(leaf.value)}` : ''}${leaf.resolution ? ` (${leaf.resolution})` : ''}`)))}
<h4>Receivers</h4>${list((entry.receivers || []).map((r) => row(r.id, `(${r.resolution}) ${r.reason}`)))}
</details>`;
}

function renderGraphHtml(graph, selection) {
  const s = graph.summary || {};
  const head = `<section class="event-graph"><h3>Event-breaker graph — ${esc(graph.filePath)}</h3>
<p class="note">Nodes ${s.nodes}, edges ${s.edges}; listeners ${s.listeners}, senders ${s.senders}; AST ${s.astNodes}${s.astTruncated ? ' (truncated)' : ''}, CFG blocks ${s.cfgBlocks}, call sites ${s.callSites}, defs ${s.defs}, uses ${s.uses}; taint sources ${s.taintSources}, sinks ${s.taintSinks}, leaks ${s.taintLeaks}. Unresolvable links are explicit UNKNOWN nodes — never invented edges.</p>`;
  if (!selection) {
    const parts = [
      ...((graph.listeners || []).map((l) => renderListenerHtml(l))),
      ...((graph.senders || []).map((snd) => renderSenderHtml(snd))),
    ];
    return `${head}${parts.join('\n') || '<p class="empty">No listeners or senders in this file.</p>'}</section>`;
  }
  const body = selection.kind === 'listener' ? renderListenerHtml(selection.entry) : renderSenderHtml(selection.entry);
  return `${head}${body}</section>`;
}

module.exports = {
  buildGraph, selectListener, selectSender, countNodes, countEdges, edgesFrom, nodeById,
  formatGraphSummary, formatListenerTree, formatSenderTree, renderGraphHtml,
  renderListenerHtml, renderSenderHtml, GRAPH_VERSION,
};
