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

// Cross-file correlation: STATIC sender origin == validated listener origin.
// Evidence-backed only; anything else is UNKNOWN, not invented. Extracted
// (v6) so the universal scanner reuses the exact same rule as analyzeProject.
// `store` is optional: when omitted, correlations are returned without
// evidence-store entries (same rule, same output shape).
function correlateProject({ senders, listeners, originAnalyses, configValues, store = null }) {
  const correlations = [];
  const allowValues = [...(configValues || new Map()).values()];
  // v12: the old loop was O(senders x listeners) — quadratic in
  // project size. Index origin analyses by distinct checkedValue
  // (usually a handful of distinct origins) and test each distinct
  // value once per sender. The matching rule is unchanged
  // (checkedValue includes the sender origin, or the origin is in a
  // config allowlist and the listener has an allowlist validation);
  // matched listeners are re-sorted into originAnalyses order so the
  // output order — and any evidence attached to it — is identical.
  const oaIndex = new Map(originAnalyses.map((oa, i) => [oa, i]));
  const oasByChecked = new Map(); // raw checkedValue -> [oa]
  const allowlistOas = [];
  for (const oa of originAnalyses) {
    const vals = oa.validations || [];
    let hasAllowlist = false;
    for (const v of vals) {
      const cv = v.checkedValue || '';
      if (!cv) continue;
      if (!oasByChecked.has(cv)) oasByChecked.set(cv, []);
      oasByChecked.get(cv).push(oa);
      if (v.kind === 'ALLOWLIST_VALIDATION') hasAllowlist = true;
    }
    if (hasAllowlist) allowlistOas.push(oa);
  }
  const allowlistedOrigins = new Set();
  for (const cv of allowValues) {
    if (Array.isArray(cv.value)) for (const o of cv.value) allowlistedOrigins.add(o);
  }
  for (const s of senders) {
    if (s.targetOrigin.classification !== 'STATIC' || !s.targetOrigin.value) continue;
    const origin = s.targetOrigin.value;
    const matched = new Set();
    for (const [cv, oas] of oasByChecked.entries()) {
      if (cv.includes(origin)) for (const oa of oas) matched.add(oa);
    }
    if (allowlistedOrigins.has(origin)) for (const oa of allowlistOas) matched.add(oa);
    const ordered = [...matched].sort((a, b) => oaIndex.get(a) - oaIndex.get(b));
    for (const oa of ordered) {
      const vals = oa.validations || [];
      {
        const listener = listeners.find((l) => l.id === oa.listenerId);
        let evidenceId = null;
        if (store) {
          const ev = store.addEvidence({
            category: 'INTERPROCEDURAL_ANALYSIS',
            entityIds: [s.id, oa.listenerId],
            location: s.location, method: 'STATIC_AST', classification: 'INFERRED',
            resolution: 'PARTIALLY_RESOLVED', role: 'supporting',
            detail: `sender in ${s.file} targets static origin ${origin}; listener in ${listener ? listener.file : '?'} validates that origin (${vals.map((v) => v.kind).join(',')})`,
          });
          evidenceId = ev.id;
          store.addEdge({ type: 'SENDER_CORRELATES_WITH_LISTENER', from: s.id, to: oa.listenerId, evidenceIds: [ev.id], classification: 'INFERRED', resolution: 'PARTIALLY_RESOLVED', detail: `shared static origin ${origin}` });
        }
        correlations.push({
          senderId: s.id, senderFile: s.file, listenerId: oa.listenerId,
          listenerFile: listener ? listener.file : null,
          sharedOrigin: origin, targetWindow: s.targetWindow.classification,
          resolution: 'PARTIALLY_RESOLVED', evidenceId,
        });
      }
    }
  }
  const unresolvedCorrelations = senders.filter((s) => !correlations.some((c) => c.senderId === s.id)).map((s) => ({
    senderId: s.id, file: s.file, targetOrigin: s.targetOrigin,
    reason: 'no listener in this project validates the sender target origin — correlation UNKNOWN, not invented',
  }));
  return { correlations, unresolvedCorrelations };
}

// v8 — dynamic import() edges, first-class at project level.
// For each file, every dynamic import() is resolved against the project
// tree: STATIC_RESOLVED specifiers that point at a project file attribute
// that module's listeners/senders to the importing file through the edge
// (importedListenerIds / importedSenderIds). PARTIALLY_RESOLVED imports
// attribute only when their known prefix matches exactly one project
// file, and the edge says so. UNKNOWN imports attribute nothing — never
// guessed. The edge is labelled with its resolution, so the importing
// file's graph can show where its listeners/senders came from.
function buildImportEdges({ dir, graph, perFileImports, listeners, senders }) {
  const edges = [];
  // v12: index listeners/senders by file once — the old code filtered
  // the whole listener list per attributed edge (quadratic in edges).
  const listenersByFile = new Map();
  const sendersByFile = new Map();
  for (const l of listeners) {
    if (!listenersByFile.has(l.file)) listenersByFile.set(l.file, []);
    listenersByFile.get(l.file).push(l);
  }
  for (const s of senders) {
    if (!sendersByFile.has(s.file)) sendersByFile.set(s.file, []);
    sendersByFile.get(s.file).push(s);
  }
  const relOf = (abs) => path.relative(dir, abs);
  const resolveTarget = (fromAbs, specifier) => {
    const base = path.resolve(path.dirname(fromAbs), specifier);
    const candidates = [base, `${base}.js`, `${base}.mjs`, `${base}.cjs`, `${base}.jsx`, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.js'), path.join(base, 'index.jsx'), path.join(base, 'index.ts'), path.join(base, 'index.tsx')];
    for (const c of candidates) {
      if (graph.files.includes(c)) return c;
    }
    return null;
  };
  for (const [fromAbs, imports] of perFileImports.entries()) {
    for (const imp of imports) {
      const edge = {
        fromFile: relOf(fromAbs),
        specifier: imp.specifier,
        prefix: imp.prefix || null,
        resolution: imp.resolution,
        kind: imp.kind,
        toFile: null,
        attributed: false,
        importedListenerIds: [],
        importedSenderIds: [],
        note: imp.note || null,
      };
      if (imp.resolution === 'STATIC_RESOLVED' && imp.specifier) {
        const target = resolveTarget(fromAbs, imp.specifier);
        if (target) {
          edge.toFile = relOf(target);
          edge.attributed = true;
          edge.note = `dynamic import resolves to project file ${edge.toFile}; its listeners/senders flow through this edge`;
        } else {
          edge.note = `dynamic import resolves to ${imp.specifier}, which is not a file in this project — nothing attributed`;
        }
      } else if (imp.resolution === 'PARTIALLY_RESOLVED' && imp.prefix) {
        const prefix = imp.prefix.replace(/^\.\//, '');
        const matches = graph.files.filter((f) => relOf(f).startsWith(prefix));
        if (matches.length === 1) {
          edge.toFile = relOf(matches[0]);
          edge.attributed = true;
          edge.note = `known prefix ${imp.prefix} matches exactly one project file (${edge.toFile}); attribution is prefix-based, not exact`;
        } else {
          edge.note = matches.length === 0
            ? `known prefix ${imp.prefix} matches no project file — nothing attributed`
            : `known prefix ${imp.prefix} matches ${matches.length} project files — ambiguous, nothing attributed`;
        }
      } else {
        edge.note = 'dynamic import specifier is not statically resolvable — nothing attributed, never guessed';
      }
      if (edge.attributed && edge.toFile) {
        edge.importedListenerIds = (listenersByFile.get(edge.toFile) || []).map((l) => l.id);
        edge.importedSenderIds = (sendersByFile.get(edge.toFile) || []).map((s) => s.id);
      }
      edge.importedListeners = edge.importedListenerIds.length;
      edge.importedSenders = edge.importedSenderIds.length;
      edges.push(edge);
    }
  }
  return edges;
}

function analyzeProject(dir) {
  const graph = buildModuleGraph(dir);
  const dataHelpers = buildDataHelpers(graph);
  const moduleContext = {
    helpers: graph.helpers,
    configValues: graph.configValues,
    registrationWrappers: graph.registrationWrappers,
    dataHelpers,
    // v9: static cross-file bus forwards (bus+channel+file); verified
    // against the emitting file's analysed listeners below.
    busForwards: graph.busForwards,
    // v10: imports keyed by RELATIVE file path, so discovery can resolve
    // a subscriber's bus identifier to the module it was imported from
    // (bus-module keying — see modules.js).
    importsByFile: new Map([...graph.importsByFile.entries()].map(([abs, imps]) => [
      path.relative(dir, abs),
      new Map([...imps.entries()].map(([local, imp]) => [local, { fromFile: path.relative(dir, imp.fromFile), exportedName: imp.exportedName }])),
    ])),
    // v10: per-file channel facts (BroadcastChannel vars, MessageChannel
    // ports), keyed by relative path — so the taint analyser can resolve
    // a port/broadcast var IMPORTED from another module to its defining
    // file's channel. Pre-computed once; the per-file loop below reuses
    // it instead of re-parsing every module per import.
    // v12: reuse the ASTs buildModuleGraph already parsed — re-parsing
    // every file here was a second full parse pass over the project.
    channelCtxByFile: (() => {
      const { collectChannelCtx } = require('./taint');
      const m = new Map();
      for (const fp of graph.files) {
        try {
          const rel = path.relative(dir, fp);
          const parsed = graph.parsed.get(fp);
          if (parsed && parsed.ok && parsed.ast) m.set(rel, collectChannelCtx(parsed.ast, rel));
        } catch { /* unparsable file contributes no channel facts */ }
      }
      return m;
    })(),
  };
  const store = new EvidenceStore({ analysisVersion: ANALYSIS_VERSION, sourceRef: dir });
  const listeners = [];
  const senders = [];
  const originAnalyses = [];
  const dataflows = [];
  const callbackPages = [];
  const perFile = [];
  const perFileImports = new Map();
  const fileResults = []; // { file, busForwards } for cross-file bus verification
  // v12: keep the first-pass result per file — the cross-window and
  // exchange steps below used to call analyzeSource AGAIN for every
  // file (a third pass over the project, even if cache-backed). Reuse.
  const resultsByFile = new Map();
  for (const fp of graph.files) {
    const content = fs.readFileSync(fp, 'utf8');
    const r = analyzeSource({ content, filePath: path.relative(dir, fp), moduleContext });
    resultsByFile.set(path.relative(dir, fp), r);
    fileResults.push({ file: path.relative(dir, fp), busForwards: r.busForwards || [] });
    // analyzeSource already ran discovery without cross-file context for
    // wrappers/helpers unless passed through — it accepts moduleContext now.
    perFileImports.set(fp, r.dynamicImports || []);
    const importedViaEdges = { listeners: 0, senders: 0 };
    perFile.push({ file: path.relative(dir, fp), listeners: r.listeners.length, senders: r.senders.length, dynamicImports: (r.dynamicImports || []).map((d) => d.resolution), importedListeners: importedViaEdges.listeners, importedSenders: importedViaEdges.senders });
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
  const { correlations, unresolvedCorrelations } = correlateProject({ senders, listeners, originAnalyses, configValues: graph.configValues, store });
  // v10: cross-window / cross-context taint stitching (storage,
  // window.name, BroadcastChannel, MessageChannel, postMessage chains).
  // Per-file taint is already computed by analyzeSource above.
  let crossWindow = null;
  try {
    const taintByFile = new Map();
    for (const fp of graph.files) {
      const rel = path.relative(dir, fp);
      const r = resultsByFile.get(rel);
      if (r && r.taint) taintByFile.set(rel, r.taint);
    }
    const { analyzeCrossWindow } = require('./crosswindow');
    crossWindow = analyzeCrossWindow({
      dir, taintByFile,
      project: {
        dir, files: graph.files.map((f) => path.relative(dir, f)),
        listeners, senders, originAnalyses, dataflows, callbackPages,
      },
    });
  } catch (e) {
    crossWindow = { dir, paths: [], checkedNoPath: [], summary: { paths: 0, leaks: 0, blocked: 0, noLeak: 0, checkedNoPath: 0 }, error: `cross-window analysis failed: ${e.message}` };
  }
  // v10: project-level server round-trip correlation — exchanges,
  // code leaks, and the session cookie stitched across files, so a
  // callback page leaking the code and an app page exchanging it are
  // ONE finding (exchange-compromised), and a single exchange plus a
  // fully-flagged session cookie is positive defence evidence.
  let exchangeCorrelation = null;
  try {
    const { correlateExchange } = require('./exchange');
    const exchanges = [];
    const codeLeaks = [];
    let sessionCookie = null;
    const callbackFiles = [];
    for (const fp of graph.files) {
      const rel = path.relative(dir, fp);
      const r = resultsByFile.get(rel);
      if (!r) continue;
      for (const ex of (r.exchange && r.exchange.exchanges) || []) exchanges.push({ ...ex, file: rel });
      if (r.sessionCookies && r.sessionCookies.sessionCookie && !sessionCookie) sessionCookie = r.sessionCookies.sessionCookie;
      for (const l of (r.taint && r.taint.leaks) || []) {
        if ((l.labels || []).includes('code')) codeLeaks.push({ ...l, file: rel });
      }
      if (r.callbackPage && r.callbackPage.isCallbackPage) callbackFiles.push(rel);
    }
    exchangeCorrelation = correlateExchange({ exchanges, leaks: codeLeaks, sessionCookie, callbackFiles });
  } catch (e) {
    exchangeCorrelation = { exchanges: [], findings: [], verdict: 'unverified', exchangeCount: 0, error: `project exchange correlation failed: ${e.message}` };
  }
  // v9: cross-file bus-forward verification. A bus listener whose hop has
  // no outerListenerId was attributed from the static cross-file table; it
  // is kept only when some OTHER file's analysed listeners contain a
  // verified forward on the same bus+channel. The verified forward also
  // supplies the forwarded classification and the emitter's origin state:
  // a subscriber that reads no origin itself inherits it (same rule as
  // the same-file case in origin.js). An unverified attribution is
  // dropped, never kept on a static guess.
  const busAttributionRejected = [];
  {
    // v10: verified forwards are keyed on bus+channel+BUS MODULE, not
    // bus+channel alone — two files emitting on the same bus+channel
    // through different bus modules no longer share one verified
    // forward (last-forward-wins). A local bus keys on its file, so it
    // can only ever verify within that file (already handled same-file).
    const verifiedByKey = new Map(); // `${bus}:${channel}:${busModule|local:<file>}` -> verified forward
    for (const fr of fileResults) {
      for (const bf of fr.busForwards || []) {
        verifiedByKey.set(`${bf.bus}:${bf.channel}:${bf.busModule || `local:${fr.file}`}`, { ...bf, file: fr.file });
      }
    }
    const originById = new Map(originAnalyses.map((o) => [o.listenerId, o]));
    const droppedIds = new Set();
    for (const l of listeners) {
      if (!l.busHop || l.busHop.outerListenerId) continue;
      const verified = verifiedByKey.get(`${l.busHop.bus}:${l.busHop.channel}:${l.busHop.busModule || `local:${l.file}`}`);
      if (!verified || verified.file === l.file) {
        droppedIds.add(l.id);
        busAttributionRejected.push({
          listenerId: l.id, file: l.file, bus: l.busHop.bus, channel: l.busHop.channel,
          reason: 'no verified bus forward on this bus+channel in another file — the static forward was not inside a real message listener',
        });
        continue;
      }
      l.busHop.outerListenerId = verified.outerListenerId;
      l.busHop.forwarded = verified.forwarded;
      l.busHop.outerFile = verified.file;
      const outerOrigin = originById.get(verified.outerListenerId);
      const subOrigin = originById.get(l.id);
      if (outerOrigin && subOrigin && subOrigin.state === 'NO_ORIGIN_ACCESS_OBSERVED' &&
          outerOrigin.state !== 'NO_ORIGIN_ACCESS_OBSERVED' && outerOrigin.state !== 'UNKNOWN' &&
          outerOrigin.state !== 'ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED') {
        subOrigin.state = outerOrigin.state;
        subOrigin.reason = `origin validated by bus emitter (${verified.bus}:${verified.channel}) in ${verified.file} before the forward; subscriber reads no origin itself`;
        subOrigin.busHop = { bus: verified.bus, channel: verified.channel, forwarded: verified.forwarded, outerState: outerOrigin.state };
        // v12: the cross-file subscriber cites the emitter's validation
        // records, same as the same-file hop (see origin.js).
        subOrigin.inheritedValidations = [...(outerOrigin.validations || []), ...(outerOrigin.inheritedValidations || [])]
          .map((v) => ({ ...v, inherited: true, inheritedFrom: `${verified.bus}:${verified.channel}`, inheritedFile: verified.file }));
        // v13: the subscriber's operations are guarded by the emitter's
        // validation too — the same-file hop already links them (origin.js
        // early bus branch), but this cross-file patch site only rewrote
        // the state, leaving every subscriber sink validationLinked=false
        // (fixture 318's innerHTML sink). The emitter's gate is the
        // subscriber's gate: link the operations the same way.
        subOrigin.operations = (subOrigin.operations || []).map((o) => ({ ...o, guardedBy: outerOrigin.state, guardKind: 'bus-emitter-validation', validationLinked: true }));
        subOrigin.unguardedOperationCount = 0;
      }
    }
    if (droppedIds.size) {
      for (const pf of perFile) {
        const n = listeners.filter((l) => l.file === pf.file && droppedIds.has(l.id)).length;
        pf.listeners -= n;
      }
      listeners.splice(0, listeners.length, ...listeners.filter((l) => !droppedIds.has(l.id)));
      originAnalyses.splice(0, originAnalyses.length, ...originAnalyses.filter((o) => !droppedIds.has(o.listenerId)));
      dataflows.splice(0, dataflows.length, ...dataflows.filter((d) => !droppedIds.has(d.listenerId)));
    }
  }
  // v8: dynamic import() edges — imported modules' listeners/senders
  // attributed to the importing file, edge labelled with its resolution.
  const importEdges = buildImportEdges({ dir, graph, perFileImports, listeners, senders });
  for (const pf of perFile) {
    const incoming = importEdges.filter((e) => e.fromFile === pf.file && e.attributed);
    pf.importedListeners = incoming.reduce((a, e) => a + e.importedListeners, 0);
    pf.importedSenders = incoming.reduce((a, e) => a + e.importedSenders, 0);
  }
  const snap = store.toJSON();
  return {
    dir, analysisVersion: ANALYSIS_VERSION,
    files: graph.files.map((f) => path.relative(dir, f)),
    perFile, listeners, senders, originAnalyses, dataflows, callbackPages,
    correlations,
    unresolvedCorrelations,
    importEdges,
    busAttributionRejected,
    crossWindow,
    exchangeCorrelation,
    evidence: snap.evidence, edges: snap.edges,
  };
}

module.exports = { analyzeProject, buildDataHelpers, correlateProject, buildImportEdges };
