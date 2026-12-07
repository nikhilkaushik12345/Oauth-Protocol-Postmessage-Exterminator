'use strict';
// Phase 4 — OAuth lifecycle graph, built from evidence only.
// Nodes: Page, Listener, Sender, CallbackPage, Window (parent/opener/top/
// frame), Validation, Operation. Edges use the controlled vocabulary from
// the master prompt. No edge is created without evidence; unresolved
// relationships are listed as unresolved, not as edges.
function buildLifecycle({ analysis, filePath = '<inline>' }) {
  const nodes = [];
  const edges = [];
  const unresolved = [];
  const addNode = (n) => { if (!nodes.some((x) => x.id === n.id)) nodes.push(n); };
  const addEdge = (e) => { if (!edges.some((x) => x.from === e.from && x.to === e.to && x.type === e.type)) edges.push(e); };

  const pageId = `page:${filePath}`;
  addNode({ id: pageId, kind: 'Page', filePath, label: filePath });
  const cb = analysis.callbackPage;
  if (cb && cb.isCallbackPage) {
    const cbId = `${pageId}:callback`;
    addNode({ id: cbId, kind: 'CallbackPage', filePath, params: cb.params.map((p) => p.name), paths: cb.paths, label: 'OAuth callback page' });
    addEdge({ type: 'CALLBACK_PROCESSES_PARAMETER', from: cbId, to: pageId, evidence: 'callback params read from URLSearchParams', resolution: 'EXACTLY_RESOLVED' });
    for (const p of ['success', 'error', 'cancellation', 'stateCheck']) {
      if (cb.paths && cb.paths[p]) {
        addNode({ id: `${cbId}:${p}`, kind: 'CallbackPath', filePath, path: p, label: `callback ${p} path` });
        addEdge({ type: 'CALLBACK_PROCESSES_PARAMETER', from: cbId, to: `${cbId}:${p}`, evidence: `callback ${p} branch observed`, resolution: 'EXACTLY_RESOLVED' });
      }
    }
    if (!cb.paths || (!cb.paths.success && !cb.paths.error && !cb.paths.cancellation)) {
      unresolved.push({ kind: 'callback-path', detail: 'callback page reads parameters but no success/error/cancellation branch was resolved' });
    }
  }
  for (const l of analysis.listeners || []) {
    addNode({ id: l.id, kind: 'Listener', filePath, callback: l.callback && l.callback.name, reads: (l.reads || []).map((r) => r.prop), label: `listener ${l.callback && l.callback.name}` });
    addEdge({ type: 'LISTENER_RECEIVES_EVENT', from: pageId, to: l.id, evidence: 'addEventListener/onmessage registration', resolution: l.callback && l.callback.resolution ? l.callback.resolution : 'UNKNOWN' });
    const oa = (analysis.originAnalyses || []).find((o) => o.listenerId === l.id);
    if (oa) {
      const vId = `${l.id}:validation`;
      addNode({ id: vId, kind: 'Validation', filePath, state: oa.state, validations: (oa.validations || []).map((v) => v.kind), label: `origin validation: ${oa.state}` });
      addEdge({ type: 'LISTENER_READS_ORIGIN', from: l.id, to: vId, evidence: oa.reason || '', resolution: oa.resolution || 'UNKNOWN' });
      for (const op of oa.operations || []) {
        const opId = `${l.id}:op:${op.kind}`;
        addNode({ id: opId, kind: 'Operation', filePath, operation: op.kind, guarded: Boolean(op.validationLinked), label: `operation ${op.kind} guarded=${Boolean(op.validationLinked)}` });
        addEdge({ type: op.validationLinked ? 'VALIDATION_GUARDS_OPERATION' : 'DATA_FLOWS_TO_OPERATION', from: op.validationLinked ? vId : l.id, to: opId, evidence: op.guardKind || 'operation follows listener', resolution: op.validationLinked ? 'EXACTLY_RESOLVED' : 'PARTIALLY_RESOLVED' });
      }
    }
  }
  for (const s of analysis.senders || []) {
    addNode({ id: s.id, kind: 'Sender', filePath, targetWindow: s.targetWindow && s.targetWindow.classification, targetOrigin: s.targetOrigin && s.targetOrigin.classification, label: `postMessage to ${s.targetWindow && s.targetWindow.classification}` });
    const winId = `${pageId}:window:${(s.targetWindow && s.targetWindow.classification) || 'unknown'}`;
    addNode({ id: winId, kind: 'Window', filePath, classification: s.targetWindow && s.targetWindow.classification, label: `target window ${(s.targetWindow && s.targetWindow.classification) || 'unknown'}` });
    addEdge({ type: 'MESSAGE_CALL_TARGETS_WINDOW', from: s.id, to: winId, evidence: 'postMessage target window expression', resolution: 'EXACTLY_RESOLVED' });
    addEdge({ type: 'MESSAGE_CALL_TRANSMITS_DATA', from: pageId, to: s.id, evidence: 'postMessage call in page', resolution: 'EXACTLY_RESOLVED' });
  }
  // Lifecycle stages present in this file, in order.
  const stages = [];
  if (cb && cb.isCallbackPage) stages.push('redirect-callback');
  if ((analysis.listeners || []).length) stages.push('message-listener');
  if ((analysis.senders || []).length) stages.push('message-send');
  if (cb && cb.paths && cb.paths.success) stages.push('success');
  if (cb && cb.paths && cb.paths.error) stages.push('error');
  if (cb && cb.paths && cb.paths.cancellation) stages.push('cancellation');
  return { page: filePath, nodes, edges, unresolved, stages, nodeCount: nodes.length, edgeCount: edges.length };
}

module.exports = { buildLifecycle };
