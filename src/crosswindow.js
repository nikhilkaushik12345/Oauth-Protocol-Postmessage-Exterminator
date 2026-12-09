'use strict';
// v10 — cross-window / cross-context taint stitching (project level).
//
// Single-file taint (src/taint.js) follows a credential inside one file.
// This module stitches the files of one project together, so a value
// that leaves one page and lands on another is ONE taint path, not two
// unrelated findings. Every hop is labelled with the mechanism that
// carried it across the boundary:
//
//   * storage round-trip: file A writes a tainted value to
//     localStorage/sessionStorage under key K; file B reads the same
//     key back. Same key = one path; a different key is NOT a path
//     (recorded in checkedNoPath, never stitched). A write through a
//     sanitiser (hash/redact/...) is not a tainted write, so no path
//     starts there.
//   * window.name: file A writes a tainted value to window.name; file B
//     reads window.name (the name survives navigation, so the read is a
//     leak sink even when the reader is a different origin).
//   * BroadcastChannel: file A posts a tainted value into channel C;
//     file B receives on the same channel name. Same channel = one path
//     with the channel hop labelled; a different channel is not a path.
//   * MessageChannel: file A posts on one port of a channel, file B
//     listens on the paired port. Ports are paired by the `new
//     MessageChannel()` site (resolved through imports when the ports
//     live in a shared module); an unresolvable pairing is a gap, never
//     a guessed link.
//   * postMessage chains: file A posts a tainted value to a window
//     (opener/parent/frame); file B's listener receives it. The window
//     hop is labelled (`window:opener` etc.); the chain continues while
//     each receipt is weakly validated and ends at a sink (leak) or at
//     a guarded receipt / addressed sink (blocked, with the reason).
//
// A path that ends at a leak sink is a finding; a path that ends at a
// guarded receipt or a non-leak sink is recorded as blocked, not
// dropped — the absence of a leak there is itself evidence. Nothing is
// stitched on a guess: same-key / same-channel / same-port /
// same-project-origin evidence is required for every hop.
const fs = require('fs');
const path = require('path');
const { parseSource } = require('./parser');
const { exprStr } = require('./discovery');
const { walk } = require('./dataflow');
const { collectChannelCtx } = require('./taint');
const { analyzeSource } = require('./analyze');
// NOTE: analyzeProject is required lazily inside analyzeCrossWindow —
// project.js requires this module, so a top-level require here would
// read project.js's half-initialised exports (circular require).

// Resolve an exported name to its local binding name in the defining
// file (modules.js exports map: declarations carry no localName, so
// the exported name IS the local name there).
function exportedLocalName(exportsByFile, file, exportedName) {
  const exps = exportsByFile.get(file);
  if (!exps) return null;
  const entry = exps.get(exportedName);
  if (!entry) return null;
  return entry.localName || exportedName;
}

// Per-file channel facts: BroadcastChannel vars, MessageChannel port
// bindings (local names + `ch.portN` member forms), and the AST.
function collectFileChannels(dir, files) {
  const byFile = new Map();
  for (const fp of files) {
    const abs = path.join(dir, fp);
    let content = null;
    try { content = fs.readFileSync(abs, 'utf8'); } catch { continue; }
    const parsed = parseSource({ content, filePath: fp });
    if (!parsed.ast) continue;
    const ctx = collectChannelCtx(parsed.ast, fp);
    byFile.set(fp, { ast: parsed.ast, content, ctx });
  }
  return byFile;
}

// BroadcastChannel receivers in one file: listeners whose registration
// object is a BroadcastChannel var, with the taint keys the handler
// reads. Returns [{ channel, listenerId, keys, location }].
function broadcastReceivers({ file, ast, ctx, listeners }) {
  const out = [];
  for (const l of listeners) {
    const regObj = l.registration && l.registration.object;
    if (!regObj || !ctx.broadcastChannels.has(regObj)) continue;
    const keys = [];
    for (const r of l.reads || []) {
      if (r.prop && !keys.includes(r.prop)) keys.push(r.prop);
    }
    out.push({
      channel: ctx.broadcastChannels.get(regObj), listenerId: l.id,
      keys, location: l.registration.location,
    });
  }
  return out;
}

// MessageChannel port listeners in one file: listeners whose registration
// object resolves (locally or through an import) to a (channelId, port).
// Returns [{ channelId, port, listenerId, keys, location }].
function messageChannelReceivers({ file, ast, ctx, listeners, resolvePort }) {
  const out = [];
  for (const l of listeners) {
    const regObj = l.registration && l.registration.object;
    if (!regObj) continue;
    const resolved = resolvePort(file, regObj);
    if (!resolved) continue;
    const keys = [];
    for (const r of l.reads || []) {
      if (r.prop && !keys.includes(r.prop)) keys.push(r.prop);
    }
    out.push({
      channelId: resolved.channelId, port: resolved.port, listenerId: l.id,
      keys, location: l.registration.location,
    });
  }
  return out;
}

function analyzeCrossWindow({ dir, project = null, taintByFile = null } = {}) {
  const { analyzeProject } = require('./project');
  const absDir = path.resolve(dir);
  const proj = project || analyzeProject(absDir);
  const files = proj.files || [];
  // Per-file taint (single-file analysis; the analyser cache makes the
  // re-run cheap — analyzeProject already ran each file with a module
  // context, and taint sources/sinks are per-file facts).
  const taint = taintByFile || new Map();
  if (!taintByFile) {
    for (const fp of files) {
      try {
        const content = fs.readFileSync(path.join(absDir, fp), 'utf8');
        const r = analyzeSource({ content, filePath: fp });
        if (r.taint) taint.set(fp, r.taint);
      } catch { /* unreadable file — no taint for it */ }
    }
  }
  const channels = collectFileChannels(absDir, files);
  const originById = new Map((proj.originAnalyses || []).map((o) => [o.listenerId, o]));
  const listenersByFile = new Map();
  for (const l of proj.listeners || []) {
    if (!listenersByFile.has(l.file)) listenersByFile.set(l.file, []);
    listenersByFile.get(l.file).push(l);
  }
  const WEAK_STATES = new Set([
    'NO_ORIGIN_ACCESS_OBSERVED', 'ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED',
    'PARTIAL_VALIDATION', 'HOSTNAME_ONLY_VALIDATION',
    // v18: a dead-exact guard never passes, so a chain into that
    // listener is not blocked by it.
    'DEAD_EXACT_ORIGIN_VALIDATION',
  ]);

  // Resolve a port expression in a file to (channelId, port):
  // local port binding, `ch.portN` member form, or an import of a port
  // (or of a channel var) from another project file.
  const graph = require('./modules').buildModuleGraph(absDir);
  const resolvePort = (file, expr) => {
    const fc = channels.get(file);
    if (!fc) return null;
    // Local binding: `port1` / `ch.port1`.
    if (fc.ctx.messagePorts.has(expr)) return fc.ctx.messagePorts.get(expr);
    // Imported binding: `import { port1 } from './channel.js'`.
    const imps = graph.importsByFile.get(path.join(absDir, file));
    if (imps && imps.has(expr)) {
      const imp = imps.get(expr);
      const defFile = path.relative(absDir, imp.fromFile);
      const local = exportedLocalName(graph.exportsByFile, imp.fromFile, imp.exportedName);
      const defChannels = channels.get(defFile);
      if (defChannels && local && defChannels.ctx.messagePorts.has(local)) {
        return defChannels.ctx.messagePorts.get(local);
      }
      return null;
    }
    // Member form on an imported channel var: `ch.port1`.
    const dot = expr.indexOf('.');
    if (dot > 0) {
      const base = expr.slice(0, dot);
      const port = expr.slice(dot + 1);
      if (port !== 'port1' && port !== 'port2') return null;
      if (imps && imps.has(base)) {
        const imp = imps.get(base);
        const defFile = path.relative(absDir, imp.fromFile);
        const local = exportedLocalName(graph.exportsByFile, imp.fromFile, imp.exportedName);
        const defChannels = channels.get(defFile);
        if (defChannels && local) {
          // The defining file's channel var may itself be a port binding
          // (`export const ch = new MessageChannel()` is a channel var,
          // not a port — a `.portN` on it resolves through the member
          // form in that file's own port map).
          const memberKey = `${local}.${port}`;
          if (defChannels.ctx.messagePorts.has(memberKey)) return defChannels.ctx.messagePorts.get(memberKey);
        }
        return null;
      }
      // Local channel var: `ch.port1` where ch is local.
      if (fc.ctx.messagePorts.has(expr)) return fc.ctx.messagePorts.get(expr);
    }
    return null;
  };

  const paths = [];
  const checkedNoPath = [];
  const leaksOfFile = (file, labels) => {
    const t = taint.get(file);
    if (!t) return [];
    // Sink-based leaks only: a receipt leak (unguarded listener) in the
    // receiving file is that file's own finding, not the endpoint of a
    // stitched cross-file path — the path ends at the onward sink.
    return (t.leaks || []).filter((l) => l.sink && (l.labels || []).some((x) => labels.includes(x)));
  };
  const sinksOfFile = (file, labels) => {
    const t = taint.get(file);
    if (!t) return [];
    return (t.sinks || []).filter((s) => (s.labels || []).some((x) => labels.includes(x)));
  };

  // ---- 1. storage round-trips ----
  const writes = [];
  const reads = [];
  for (const [file, t] of taint.entries()) {
    for (const s of t.sinks || []) {
      if ((s.sink === 'localStorage' || s.sink === 'sessionStorage') && s.storageKey) {
        writes.push({ file, storage: s.sink, key: s.storageKey, labels: s.labels || [], location: s.location });
      }
    }
    for (const src of t.sources || []) {
      if (src.kind === 'storage-read') {
        reads.push({ file, storage: src.detail && /sessionStorage/.test(src.detail) ? 'sessionStorage' : 'localStorage', key: src.key, label: src.label, location: src.location });
      }
    }
  }
  // The storage kind of a read: recover from the seed expression text.
  for (const r of reads) {
    const t = taint.get(r.file);
    const src = (t.sources || []).find((s) => s.kind === 'storage-read' && s.key === r.key && JSON.stringify(s.location) === JSON.stringify(r.location));
    if (src && src.seedExpr) r.storage = /sessionStorage/.test(src.seedExpr) ? 'sessionStorage' : 'localStorage';
  }
  for (const w of writes) {
    for (const r of reads) {
      if (r.file === w.file) continue;
      if (r.storage !== w.storage || r.key !== w.key) continue;
      const labels = [...new Set([...w.labels, r.label].filter(Boolean))];
      const hops = [
        { kind: 'storage-write', file: w.file, storage: w.storage, key: w.key, labels: w.labels, location: w.location },
        { kind: 'storage-read', file: r.file, storage: r.storage, key: r.key, labels: [r.label], location: r.location },
      ];
      const onward = leaksOfFile(r.file, labels);
      if (onward.length) {
        for (const lk of onward) {
          paths.push({
            kind: 'cross-file-storage-leak', verdict: 'leak', files: [w.file, r.file], labels,
            hops: [...hops, { kind: 'sink', file: r.file, sink: lk.sink, leakKind: lk.kind, labels: lk.labels, location: lk.location }],
            resolution: 'CONFIRMED',
            reason: `tainted value written to ${w.storage}['${w.key}'] in ${w.file} is read back in ${r.file} and reaches a ${lk.kind} leak there`,
          });
        }
      } else {
        paths.push({
          kind: 'cross-file-storage', verdict: 'no-leak', files: [w.file, r.file], labels, hops,
          resolution: 'CONFIRMED',
          reason: `tainted value written to ${w.storage}['${w.key}'] in ${w.file} is read back in ${r.file}, but reaches no leak sink there`,
        });
      }
    }
  }
  // Different-key reads that were checked and NOT stitched.
  for (const r of reads) {
    const anyWriteSameStorage = writes.some((w) => w.storage === r.storage && w.file !== r.file);
    const matched = writes.some((w) => w.storage === r.storage && w.key === r.key && w.file !== r.file);
    if (anyWriteSameStorage && !matched) {
      checkedNoPath.push({
        kind: 'storage-key-mismatch', file: r.file, storage: r.storage, key: r.key,
        reason: `storage read of key '${r.key}' in ${r.file} has no tainted write under the same key in another file — different keys are not a taint path`,
      });
    }
  }

  // ---- 2. window.name ----
  const nameWrites = [];
  const nameReads = [];
  for (const [file, t] of taint.entries()) {
    for (const s of t.sinks || []) {
      if (s.sink === 'window.name') nameWrites.push({ file, labels: s.labels || [], location: s.location });
    }
    for (const src of t.sources || []) {
      if (src.kind === 'window-name-read') nameReads.push({ file, location: src.location });
    }
  }
  for (const w of nameWrites) {
    for (const r of nameReads) {
      if (r.file === w.file) continue;
      const labels = [...new Set([...w.labels, 'window-name'])];
      const hops = [
        { kind: 'window-name-write', file: w.file, labels: w.labels, location: w.location },
        { kind: 'window-name-read', file: r.file, labels: ['window-name'], location: r.location },
      ];
      const onward = leaksOfFile(r.file, labels);
      if (onward.length) {
        for (const lk of onward) {
          paths.push({
            kind: 'cross-file-window-name-leak', verdict: 'leak', files: [w.file, r.file], labels,
            hops: [...hops, { kind: 'sink', file: r.file, sink: lk.sink, leakKind: lk.kind, labels: lk.labels, location: lk.location }],
            resolution: 'CONFIRMED',
            reason: `tainted value written to window.name in ${w.file} is read after navigation in ${r.file} and reaches a ${lk.kind} leak there (the name survives origin changes)`,
          });
        }
      } else {
        paths.push({
          kind: 'cross-file-window-name', verdict: 'no-leak', files: [w.file, r.file], labels, hops,
          resolution: 'CONFIRMED',
          reason: `tainted value written to window.name in ${w.file} is read in ${r.file}, but reaches no leak sink there`,
        });
      }
    }
  }

  // ---- 3. BroadcastChannel ----
  // Channel sends are collected from the AST (not only from the taint
  // sinks): a channel variable imported from another file is still a
  // channel send, even though the single-file taint sink saw only a
  // generic postMessage. Labels come from the taint sink at the same
  // location.
  const channelSends = (wanted) => {
    const out = [];
    for (const [file, fc] of channels.entries()) {
      const t = taint.get(file);
      walk(fc.ast, (n) => {
        if (n.type !== 'CallExpression' || !n.callee || n.callee.type !== 'MemberExpression') return;
        const prop = n.callee.property && (n.callee.property.name || n.callee.property.value);
        if (prop !== 'postMessage') return;
        const objExpr = exprStr(n.callee.object);
        const loc = n.loc ? { start: { line: n.loc.start.line, column: n.loc.start.column }, end: { start: { line: n.loc.end.line, column: n.loc.end.column } } } : null;
        const sinkAt = (t && (t.sinks || []).find((s) => s.location && loc &&
          s.location.start.line === loc.start.line && s.location.start.column === loc.start.column)) || null;
        const labels = sinkAt ? sinkAt.labels || [] : [];
        if (wanted === 'broadcast' && fc.ctx.broadcastChannels.has(objExpr)) {
          out.push({ file, channel: fc.ctx.broadcastChannels.get(objExpr), labels, location: loc });
        }
        if (wanted === 'messagechannel') {
          const resolved = resolvePort(file, objExpr);
          if (resolved) out.push({ file, channel: resolved.channelId, port: resolved.port, labels, location: loc });
        }
      });
    }
    return out;
  };
  const bcSends = channelSends('broadcast');
  const bcReceivers = [];
  for (const [file, fc] of channels.entries()) {
    for (const rec of broadcastReceivers({ file, ast: fc.ast, ctx: fc.ctx, listeners: listenersByFile.get(file) || [] })) {
      bcReceivers.push({ ...rec, file });
    }
  }
  for (const send of bcSends) {
    const receivers = bcReceivers.filter((r) => r.channel === send.channel && r.file !== send.file);
    if (!receivers.length) {
      checkedNoPath.push({
        kind: 'broadcast-channel-mismatch', file: send.file, channel: send.channel,
        reason: `BroadcastChannel '${send.channel}' post in ${send.file} has no receiver on the same channel in another file — a different channel is not a taint path`,
      });
      continue;
    }
    for (const rec of receivers) {
      const labels = [...new Set([...send.labels, ...rec.keys])];
      const hops = [
        { kind: 'broadcast-channel-send', file: send.file, channel: send.channel, labels: send.labels, location: send.location },
        { kind: 'broadcast-channel-receive', file: rec.file, channel: rec.channel, labels: rec.keys, location: rec.location },
      ];
      const onward = leaksOfFile(rec.file, labels);
      const oa = originById.get(rec.listenerId);
      const guarded = oa && !WEAK_STATES.has(oa.state) && oa.state !== 'UNKNOWN';
      if (onward.length) {
        for (const lk of onward) {
          paths.push({
            kind: 'cross-file-broadcast-channel-leak', verdict: 'leak', files: [send.file, rec.file], labels,
            hops: [...hops, { kind: 'sink', file: rec.file, sink: lk.sink, leakKind: lk.kind, labels: lk.labels, location: lk.location }],
            resolution: 'CONFIRMED',
            reason: `tainted value posted to BroadcastChannel '${send.channel}' in ${send.file} is received in ${rec.file} and reaches a ${lk.kind} leak there`,
          });
        }
      } else if (guarded) {
        paths.push({
          kind: 'cross-file-broadcast-channel', verdict: 'blocked', files: [send.file, rec.file], labels, hops,
          resolution: 'CONFIRMED', blockedBy: `receiver validates origin (${oa.state}) and reaches no leak sink`,
          reason: `tainted value posted to BroadcastChannel '${send.channel}' in ${send.file} is received in ${rec.file}, but the receiver validates origin (${oa.state}) and reaches no leak sink`,
        });
      } else {
        paths.push({
          kind: 'cross-file-broadcast-channel', verdict: 'no-leak', files: [send.file, rec.file], labels, hops,
          resolution: 'CONFIRMED',
          reason: `tainted value posted to BroadcastChannel '${send.channel}' in ${send.file} is received in ${rec.file}, but reaches no leak sink there`,
        });
      }
    }
  }

  // ---- 4. MessageChannel (paired ports) ----
  const mcSends = channelSends('messagechannel');
  const mcReceivers = [];
  for (const [file, fc] of channels.entries()) {
    for (const rec of messageChannelReceivers({ file, ast: fc.ast, ctx: fc.ctx, listeners: listenersByFile.get(file) || [], resolvePort })) {
      mcReceivers.push({ ...rec, file });
    }
  }
  for (const send of mcSends) {
    // The paired port is the OTHER port of the same channel.
    const receivers = mcReceivers.filter((r) => r.channelId === send.channel && r.port !== send.port && r.file !== send.file);
    if (!receivers.length) {
      checkedNoPath.push({
        kind: 'messagechannel-no-paired-receiver', file: send.file, channel: send.channel, port: send.port,
        reason: `MessageChannel port post in ${send.file} (${send.channel} ${send.port}) has no listener on the paired port in another file — no path is stitched without a verified pairing`,
      });
      continue;
    }
    for (const rec of receivers) {
      const labels = [...new Set([...send.labels, ...rec.keys])];
      const hops = [
        { kind: 'messagechannel-send', file: send.file, channel: send.channel, port: send.port, labels: send.labels, location: send.location },
        { kind: 'messagechannel-receive', file: rec.file, channel: rec.channelId, port: rec.port, labels: rec.keys, location: rec.location },
      ];
      const onward = leaksOfFile(rec.file, labels);
      if (onward.length) {
        for (const lk of onward) {
          paths.push({
            kind: 'cross-file-messagechannel-leak', verdict: 'leak', files: [send.file, rec.file], labels,
            hops: [...hops, { kind: 'sink', file: rec.file, sink: lk.sink, leakKind: lk.kind, labels: lk.labels, location: lk.location }],
            resolution: 'CONFIRMED',
            reason: `tainted value posted on ${send.channel} ${send.port} in ${send.file} is received on the paired port ${rec.port} in ${rec.file} and reaches a ${lk.kind} leak there`,
          });
        }
      } else {
        paths.push({
          kind: 'cross-file-messagechannel', verdict: 'no-leak', files: [send.file, rec.file], labels, hops,
          resolution: 'CONFIRMED',
          reason: `tainted value posted on ${send.channel} ${send.port} in ${send.file} is received on the paired port ${rec.port} in ${rec.file}, but reaches no leak sink there`,
        });
      }
    }
  }

  // ---- window relationships (evidence for postMessage chains) ----
  // A cross-window chain is only stitched when the project shows HOW
  // the two files are related as windows: file A opens file B
  // (window.open('<path>')) or embeds it (an iframe/src string naming
  // the file). Without that edge, a tainted send to `window.parent`
  // and an unrelated guarded listener in another file are NOT a chain
  // — the receiver must be the window the send actually targets:
  //   opener            -> the file that OPENED the sender (edge B -> A)
  //   parent            -> the file that EMBEDS the sender (edge B -> A)
  //   frame / iframe    -> a file the sender embeds (edge A -> B)
  //   variable-popup-or-window -> a file the sender opened (edge A -> B)
  //   event-source      -> the file that sent the event the sender
  //                        received (the previous hop in this chain)
  //   top / window      -> same window; never a cross-file match.
  // Edges are PARTIALLY_RESOLVED (string references, not proven loads).
  const windowEdges = new Set(); // `${from}->${to}`
  {
    // Match by file STEM: window.open('/popup.html') opens the page
    // whose script is popup.js — the string names the page, the
    // listener lives in its script. Extension-less references match
    // the same way.
    const stemOf = (p) => path.basename(p).replace(/\.[^.]+$/, '');
    const byStem = new Map(); // stem -> rel path
    for (const f of files) {
      if (!byStem.has(stemOf(f))) byStem.set(stemOf(f), f);
    }
    // v11: dynamic-URL window edges. A window.open / iframe src from a
    // VARIABLE resolves through the existing const fixpoint
    // (dynamicImport.resolveString): const POPUP = '/popup.html';
    // window.open(POPUP) and const PAGE = '/child.html';
    // frame.src = PAGE now produce the same edge as a literal. A URL
    // from a function parameter or any other unresolvable expression
    // still produces NO edge — the chain stays unstitched (UNKNOWN),
    // never guessed. Fixtures 368/369 resolve; 370 stays unstitched.
    const { resolveString } = require('./dynamicImport');
    const addEdgeFromUrl = (fromFile, urlText) => {
      if (!urlText || typeof urlText !== 'string') return;
      const stem = stemOf(urlText.split('?')[0].split('#')[0]);
      if (stem && byStem.has(stem) && byStem.get(stem) !== fromFile) {
        windowEdges.add(`${fromFile}->${byStem.get(stem)}`);
      }
    };
    for (const [file, fc] of channels.entries()) {
      // Const fixpoint for this file (same 5-round rule as dynamicImport).
      const stringConsts = new Map();
      for (let round = 0; round < 5; round++) {
        let added = false;
        walk(fc.ast, (n) => {
          if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier' && n.init && !stringConsts.has(n.id.name)) {
            const v = resolveString(n.init, stringConsts);
            if (typeof v === 'string') { stringConsts.set(n.id.name, v); added = true; }
          }
        });
        if (!added) break;
      }
      walk(fc.ast, (n) => {
        if (n.type === 'StringLiteral' && typeof n.value === 'string') {
          addEdgeFromUrl(file, n.value);
        }
        // window.open(url, ...) — resolve the URL argument.
        if (n.type === 'CallExpression' && n.callee && n.callee.type === 'MemberExpression') {
          const prop = n.callee.property && (n.callee.property.name || n.callee.property.value);
          const obj = exprStr(n.callee.object);
          if (prop === 'open' && /window/.test(obj) && n.arguments[0]) {
            const resolved = resolveString(n.arguments[0], stringConsts);
            if (resolved) addEdgeFromUrl(file, resolved);
          }
        }
        // <iframe>/<element>.src = url — resolve the assigned URL.
        if (n.type === 'AssignmentExpression' && n.left && n.left.type === 'MemberExpression') {
          const prop = n.left.property && (n.left.property.name || n.left.property.value);
          if (prop === 'src' && n.right) {
            const resolved = resolveString(n.right, stringConsts);
            if (resolved) addEdgeFromUrl(file, resolved);
          }
        }
      });
    }
  }
  const windowMatch = (targetWindow, fromFile, toFile, hops) => {
    if (targetWindow === 'opener' || targetWindow === 'parent') return windowEdges.has(`${toFile}->${fromFile}`);
    if (targetWindow === 'frame' || targetWindow === 'iframe' || targetWindow === 'variable-popup-or-window') return windowEdges.has(`${fromFile}->${toFile}`);
    if (targetWindow === 'event-source') {
      // The reply goes to whoever sent the event this file received —
      // the previous send hop in this chain, if any.
      for (let i = hops.length - 1; i >= 0; i--) {
        if (hops[i].kind === 'send' && hops[i].file) return hops[i].file === toFile;
      }
      return false;
    }
    return false;
  };

  // ---- 5. postMessage chains (window hop labelled) ----
  // A tainted send in A (labels from the taint sink at the same
  // location) to a window, received by a listener in B that reads the
  // same labels. Chains walk A -> B -> C while each receipt is weakly
  // validated; a guarded receipt or an addressed sink blocks the chain.
  const sendLabels = (file, sender) => {
    const t = taint.get(file);
    if (!t) return [];
    const loc = sender.location;
    const sink = (t.sinks || []).find((s) => s.sink === 'postMessage' && s.location &&
      loc && s.location.start.line === loc.start.line && s.location.start.column === loc.start.column);
    return sink ? sink.labels || [] : [];
  };
  const receiptLabels = (listenerId, file) => {
    const t = taint.get(file);
    if (!t) return [];
    const srcs = (t.sources || []).filter((s) => s.kind === 'message-receipt' && s.listenerId === listenerId);
    return [...new Set(srcs.map((s) => s.label))];
  };
  const chains = [];
  const visit = (file, labels, hops, depth, seen) => {
    if (depth > 3) return;
    for (const sender of proj.senders || []) {
      if (sender.file !== file) continue;
      const sl = sendLabels(file, sender);
      if (!sl.length || !sl.some((l) => labels.includes(l))) continue;
      const targetWindow = sender.targetWindow && sender.targetWindow.classification;
      if (!['opener', 'parent', 'frame', 'iframe', 'window', 'top', 'event-source', 'variable-popup-or-window'].includes(targetWindow)) continue;
      const sendHop = {
        kind: 'send', file, targetWindow, targetWindowExpr: sender.targetWindow && sender.targetWindow.expression, targetOrigin: sender.targetOrigin && sender.targetOrigin.classification,
        labels: sl, location: sender.location,
      };
      for (const listener of proj.listeners || []) {
        if (listener.file === file) continue;
        if (!windowMatch(targetWindow, file, listener.file, hops)) continue;
        const rl = receiptLabels(listener.id, listener.file);
        if (!rl.length || !rl.some((l) => sl.includes(l))) continue;
        const key = `${listener.file}:${listener.id}`;
        if (seen.has(key)) continue;
        const oa = originById.get(listener.id);
        const weak = !oa || WEAK_STATES.has(oa.state) || oa.state === 'UNKNOWN';
        const receiptHop = {
          kind: 'receipt', file: listener.file, listenerId: listener.id,
          validation: oa ? oa.state : 'UNKNOWN', labels: rl, location: listener.location,
        };
        const windowHop = { kind: 'window', window: targetWindow, windowExpr: sender.targetWindow && sender.targetWindow.expression, fromFile: file, toFile: listener.file };
        const chainHops = [...hops, sendHop, windowHop, receiptHop];
        if (!weak) {
          chains.push({
            kind: 'cross-window-chain', verdict: 'blocked', files: [...new Set(chainHops.map((h) => h.file).filter(Boolean))],
            labels: [...new Set([...labels, ...rl])], hops: chainHops, resolution: 'PARTIALLY_RESOLVED',
            blockedBy: `receipt in ${listener.file} validates origin (${oa ? oa.state : 'UNKNOWN'})`,
            reason: `tainted value posted from ${file} to window ${targetWindow} is received in ${listener.file}, but the receipt validates origin (${oa ? oa.state : 'UNKNOWN'}) — the chain stops there`,
          });
          continue;
        }
        const onward = leaksOfFile(listener.file, rl);
        if (onward.length) {
          for (const lk of onward) {
            chains.push({
              kind: 'cross-window-chain', verdict: 'leak',
              files: [...new Set([...chainHops.map((h) => h.file).filter(Boolean), listener.file])],
              labels: [...new Set([...labels, ...rl])],
              hops: [...chainHops, { kind: 'sink', file: listener.file, sink: lk.sink, leakKind: lk.kind, labels: lk.labels, location: lk.location }],
              resolution: 'PARTIALLY_RESOLVED',
              reason: `tainted value posted from ${file} to window ${targetWindow} is received weakly in ${listener.file} and reaches a ${lk.kind} leak there`,
            });
          }
        }
        // Multi-hop: the receiving file forwards the value onward.
        visit(listener.file, rl, chainHops, depth + 1, new Set([...seen, key]));
      }
    }
  };
  // Chain seeds: every file with a taint source whose labels reach a
  // tainted postMessage send.
  for (const [file, t] of taint.entries()) {
    const labels = [...new Set((t.sources || []).map((s) => s.label).filter(Boolean))];
    if (!labels.length) continue;
    visit(file, labels, [{ kind: 'source', file, labels }], 1, new Set());
  }
  for (const c of chains) paths.push(c);

  const summary = {
    paths: paths.length,
    leaks: paths.filter((p) => p.verdict === 'leak').length,
    blocked: paths.filter((p) => p.verdict === 'blocked').length,
    noLeak: paths.filter((p) => p.verdict === 'no-leak').length,
    checkedNoPath: checkedNoPath.length,
  };
  return { dir: absDir, paths, checkedNoPath, summary };
}

module.exports = { analyzeCrossWindow, broadcastReceivers, messageChannelReceivers };
