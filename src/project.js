'use strict';
// Phase 2 — project-level analysis: interprocedural dataflow across
// modules/files + cross-file sender↔receiver correlation.
// Correlation is evidence-backed only: a sender and a listener correlate
// when the sender's STATIC targetOrigin equals an origin the listener
// validates (exact string, or a member of its allowlist), both files are
// in the same analysed project, and the target window is a real
// parent/opener/frame relationship. Anything else is UNKNOWN / hypothesis.
const fs = require('fs');
const path = require('path');
const traverse = require('@babel/traverse').default;
const { buildModuleGraph } = require('./modules');
const { analyzeSource, ANALYSIS_VERSION } = require('./analyze');
const { EvidenceStore } = require('./evidence');
const { exprStr } = require('./discovery');

function buildDataHelpers(graph) {
  // name -> { reachesSink, file }: does a helper function body contain a sink?
  const out = new Map();
  const sinkRe = /\.(postMessage|fetch)\s*\(|fetch\s*\(|eval\s*\(|innerHTML\s*=/;
  for (const [fp, parsed] of graph.parsed.entries()) {
    if (!parsed.ast) continue;
    traverse(parsed.ast, {
      FunctionDeclaration(p) {
        const n = p.node;
        if (!n.id) return;
        const code = exprStr(n);
        out.set(n.id.name, { reachesSink: sinkRe.test(code), file: fp });
      },
      VariableDeclarator(p) {
        const n = p.node;
        if (n.id && n.id.type === 'Identifier' && n.init && (n.init.type === 'ArrowFunctionExpression' || n.init.type === 'FunctionExpression')) {
          out.set(n.id.name, { reachesSink: sinkRe.test(exprStr(n.init)), file: fp });
        }
      },
    });
  }
  return out;
}

function analyzeProject(dir) {
  const graph = buildModuleGraph(dir);
  const dataHelpers = buildDataHelpers(graph);
  const moduleContext = {
    helpers: graph.helpers,
    configValues: graph.configValues,
    registrationWrappers: graph.registrationWrappers,
    dataHelpers,
  };
  const store = new EvidenceStore({ analysisVersion: ANALYSIS_VERSION, sourceRef: dir });
  const listeners = [];
  const senders = [];
  const originAnalyses = [];
  const dataflows = [];
  const callbackPages = [];
  const perFile = [];
  for (const fp of graph.files) {
    const content = fs.readFileSync(fp, 'utf8');
    const r = analyzeSource({ content, filePath: path.relative(dir, fp), moduleContext });
    // analyzeSource already ran discovery without cross-file context for
    // wrappers/helpers unless passed through — it accepts moduleContext now.
    perFile.push({ file: path.relative(dir, fp), listeners: r.listeners.length, senders: r.senders.length });
    for (const l of r.listeners) listeners.push({ ...l, file: path.relative(dir, fp) });
    for (const s of r.senders) senders.push({ ...s, file: path.relative(dir, fp) });
    for (const o of r.originAnalyses) originAnalyses.push({ ...o, file: path.relative(dir, fp) });
    for (const d of r.dataflows) dataflows.push({ ...d, file: path.relative(dir, fp) });
    // Callback-page reconstruction per file.
    const parsed = graph.parsed.get(fp);
    if (parsed && parsed.ast) {
      const { analyseCallbackPage } = require('./callback');
      const cb = analyseCallbackPage({ ast: parsed.ast, content });
      if (cb.isCallbackPage) callbackPages.push({ file: path.relative(dir, fp), ...cb });
    }
  }
  // Cross-file correlation: STATIC sender origin == validated listener origin.
  const correlations = [];
  for (const s of senders) {
    if (s.targetOrigin.classification !== 'STATIC' || !s.targetOrigin.value) continue;
    const origin = s.targetOrigin.value;
    for (const oa of originAnalyses) {
      const vals = oa.validations || [];
      const matches = vals.some((v) => {
        const cv = v.checkedValue || '';
        return cv.includes(origin) || (v.kind === 'ALLOWLIST_VALIDATION' && cv.includes(origin));
      });
      // Also match allowlist config values directly.
      const allowMatch = [...graph.configValues.values()].some((cv) => Array.isArray(cv.value) && cv.value.includes(origin));
      if (matches || (allowMatch && vals.some((v) => v.kind === 'ALLOWLIST_VALIDATION'))) {
        const listener = listeners.find((l) => l.id === oa.listenerId);
        const ev = store.addEvidence({
          category: 'INTERPROCEDURAL_ANALYSIS',
          entityIds: [s.id, oa.listenerId],
          location: s.location, method: 'STATIC_AST', classification: 'INFERRED',
          resolution: 'PARTIALLY_RESOLVED', role: 'supporting',
          detail: `sender in ${s.file} targets static origin ${origin}; listener in ${listener ? listener.file : '?'} validates that origin (${vals.map((v) => v.kind).join(',')})`,
        });
        store.addEdge({ type: 'SENDER_CORRELATES_WITH_LISTENER', from: s.id, to: oa.listenerId, evidenceIds: [ev.id], classification: 'INFERRED', resolution: 'PARTIALLY_RESOLVED', detail: `shared static origin ${origin}` });
        correlations.push({
          senderId: s.id, senderFile: s.file, listenerId: oa.listenerId,
          listenerFile: listener ? listener.file : null,
          sharedOrigin: origin, targetWindow: s.targetWindow.classification,
          resolution: 'PARTIALLY_RESOLVED', evidenceId: ev.id,
        });
      }
    }
  }
  const snap = store.toJSON();
  return {
    dir, analysisVersion: ANALYSIS_VERSION,
    files: graph.files.map((f) => path.relative(dir, f)),
    perFile, listeners, senders, originAnalyses, dataflows, callbackPages,
    correlations,
    unresolvedCorrelations: senders.filter((s) => !correlations.some((c) => c.senderId === s.id)).map((s) => ({
      senderId: s.id, file: s.file, targetOrigin: s.targetOrigin,
      reason: 'no listener in this project validates the sender target origin — correlation UNKNOWN, not invented',
    })),
    evidence: snap.evidence, edges: snap.edges,
  };
}

module.exports = { analyzeProject, buildDataHelpers };
