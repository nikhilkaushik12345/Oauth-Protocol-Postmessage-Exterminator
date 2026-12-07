'use strict';
// Event Graph: for ONE listener, everything attached to it; for ONE sender,
// everything it can reach — as a tree/graph with stable node IDs and edges
// carrying kind + evidence.
//
// Listener graph answers: registration site, handler (resolved or UNKNOWN),
// event param + destructuring, every read of event.origin/source/data,
// every string / template / regex / allowlist it touches, every
// branch/guard, every call it makes, every sink with guarded true/false,
// and every upstream sender and downstream receiver (same-file candidates,
// PARTIALLY_RESOLVED — a live window link is never claimed from static
// analysis alone).
//
// Sender graph answers: the data expression broken down to its AST leaves,
// the targetOrigin expression resolved, the target window resolved, and
// all listeners that could receive it (by origin/window matching, or an
// explicit UNKNOWN receiver when none can be resolved).
const { locOf, snippetOf } = require('../parser');
const { exprStr } = require('../discovery');
const { resolveString, collectStringsIn } = require('./strings');
const { astIdOf } = require('./ast');
const { fnIdOf } = require('./callgraph');

// Membership guards the origin analyser may record as a gap: ALLOWED.has(
// event.origin), ORIGINS.includes(event.origin), arr.indexOf(...) !== -1.
// The guard node records the collection's resolved members where known.
function findMembershipGuards(fnNode, content, consts) {
  const guards = [];
  if (!fnNode) return guards;
  const walk = (node) => {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'CallExpression' && node.callee && node.callee.type === 'MemberExpression') {
      const prop = node.callee.property && (node.callee.property.name || node.callee.property.value);
      const objStr = exprStr(node.callee.object);
      const arg0 = node.arguments && node.arguments[0];
      const argStr = arg0 ? exprStr(arg0) : '';
      const onOrigin = /event\.origin|\.origin\b/.test(argStr) || /origin/.test(argStr);
      if ((prop === 'has' || prop === 'includes') && onOrigin) {
        const members = consts.sets && consts.sets.has(objStr) ? [...consts.sets.get(objStr).members]
          : consts.arrays && consts.arrays.has(objStr) ? [...consts.arrays.get(objStr).members] : null;
        guards.push({
          kind: 'allowlist-membership', method: prop, collection: objStr,
          expression: exprStr(node), location: locOf(node),
          members, resolution: members ? 'EXACTLY_RESOLVED' : 'PARTIALLY_RESOLVED',
          detail: members ? `${prop} against ${objStr} with known members` : `${prop} against ${objStr} (members not resolvable in this file)`,
        });
      }
    }
    if (node.type === 'BinaryExpression' && (node.operator === '!==' || node.operator === '===')) {
      const leftStr = exprStr(node.left);
      const rightStr = exprStr(node.right);
      if (/\.indexOf\(/.test(leftStr) && /origin/.test(leftStr)) {
        guards.push({
          kind: 'allowlist-membership', method: 'indexOf', collection: leftStr.split('.indexOf')[0],
          expression: exprStr(node), location: locOf(node), members: null,
          resolution: 'PARTIALLY_RESOLVED', detail: 'indexOf membership test on an origin value',
        });
      }
      if (/\.indexOf\(/.test(rightStr) && /origin/.test(rightStr)) {
        guards.push({
          kind: 'allowlist-membership', method: 'indexOf', collection: rightStr.split('.indexOf')[0],
          expression: exprStr(node), location: locOf(node), members: null,
          resolution: 'PARTIALLY_RESOLVED', detail: 'indexOf membership test on an origin value',
        });
      }
    }
    for (const k of Object.keys(node)) {
      if (k === 'loc' || k === 'start' || k === 'end') continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v.type === 'string') walk(v);
    }
  };
  walk(fnNode.body || fnNode);
  return guards;
}

// Decompose a target-window expression into a chain:
// frame.contentWindow.frames[0] -> [frame, contentWindow, frames[0]].
function windowChain(expression) {
  if (!expression) return [];
  const parts = [];
  const re = /([A-Za-z_$][\w$]*)|\[(\d+|'(?:[^']*)'|"(?:[^"]*)")\]/g;
  let m;
  let lastEnd = 0;
  while ((m = re.exec(expression)) !== null) {
    if (m.index > lastEnd && expression.slice(lastEnd, m.index).trim() !== '.') break;
    parts.push(m[1] !== undefined ? m[1] : `[${m[2]}]`);
    lastEnd = m.index + m[0].length;
  }
  return parts;
}

// Can this sender's message reach this listener? Static-only matching:
// same-file candidate, never a proven live link.
function couldReceive(sender, listener, originAnalysis) {
  const to = sender.targetOrigin || {};
  const state = originAnalysis ? originAnalysis.state : 'UNKNOWN';
  if (to.classification === 'WILDCARD' || to.value === '*') {
    return { match: true, resolution: 'PARTIALLY_RESOLVED', reason: "targetOrigin '*' reaches any listener on any window — same-file candidate only" };
  }
  if (to.classification === 'STATIC' && to.value) {
    if (state === 'NO_ORIGIN_ACCESS_OBSERVED') return { match: true, resolution: 'PARTIALLY_RESOLVED', reason: `unguarded listener receives any origin, including ${to.value}` };
    if (state === 'EXACT_ORIGIN_VALIDATION' || state === 'ALLOWLIST_VALIDATION') {
      const vals = (originAnalysis.validations || []).map((v) => v.expression || '').join(' ');
      if (vals.includes(to.value)) return { match: true, resolution: 'PARTIALLY_RESOLVED', reason: `listener validates ${to.value}` };
      return { match: false, resolution: 'PARTIALLY_RESOLVED', reason: `listener validates a different origin than ${to.value}` };
    }
    if (state === 'REGEX_VALIDATION' || state === 'HOSTNAME_ONLY_VALIDATION' || state === 'PARTIAL_VALIDATION') {
      return { match: true, resolution: 'PARTIALLY_RESOLVED', reason: `listener has a weak/partial validation that may admit ${to.value} — human review needed` };
    }
    return { match: true, resolution: 'PARTIALLY_RESOLVED', reason: `origin state ${state} does not exclude ${to.value}` };
  }
  return { match: false, resolution: 'UNKNOWN', reason: `targetOrigin ${to.classification || 'UNKNOWN'} cannot be matched statically` };
}

// Window-topology matching: does the sender's target window name the same
// window the listener is registered on? Same syntactic window -> candidate
// (PARTIALLY_RESOLVED — a live link is still unproven). A plain different
// window name (parent vs window) is a NON-match with the reason recorded —
// the message would need a forwarding hop that is not in this file.
// Unresolvable targets (a variable, event.source, a frame chain) stay
// candidates: the live window/frame tree is unobserved.
function normalizeWindow(expr) {
  if (!expr) return null;
  let s = String(expr).trim().replace(/^window\./, '');
  if (s === 'window' || s === 'self' || s === 'this') return 'window';
  return s;
}
function windowCouldMatch(targetWindowExpr, registrationObject) {
  const target = normalizeWindow(targetWindowExpr);
  const reg = normalizeWindow(registrationObject);
  if (!target || !reg) return { match: false, resolution: 'UNKNOWN', reason: 'target window or registration object unresolvable' };
  if (target === reg) return { match: true, resolution: 'PARTIALLY_RESOLVED', reason: `same syntactic window (${target}) — live link unproven` };
  if (/event\./.test(String(targetWindowExpr)) || /contentWindow|\.frames/.test(String(targetWindowExpr))) {
    return { match: true, resolution: 'PARTIALLY_RESOLVED', reason: `target window '${targetWindowExpr}' is not a plain window name — the live window/frame tree is unobserved` };
  }
  if (/^[A-Za-z_$][\w$]*$/.test(target) && !['window', 'parent', 'opener', 'top', 'frames'].includes(target)) {
    return { match: true, resolution: 'PARTIALLY_RESOLVED', reason: `target window '${targetWindowExpr}' is a variable — may or may not be the listener's window` };
  }
  return { match: false, resolution: 'PARTIALLY_RESOLVED', reason: `sender targets ${targetWindowExpr}, listener listens on ${registrationObject} — different windows; needs a forwarding hop (not in this file)` };
}

// Both halves must agree: origin match AND window match.
function senderReachesListener(sender, listener, originAnalysis) {
  const origin = couldReceive(sender, listener, originAnalysis);
  if (!origin.match) return { match: false, resolution: origin.resolution, reason: origin.reason };
  const win = windowCouldMatch(sender.targetWindow && sender.targetWindow.expression, listener.registration && listener.registration.object);
  if (!win.match) return { match: false, resolution: win.resolution, reason: win.reason };
  return { match: true, resolution: 'PARTIALLY_RESOLVED', reason: `${origin.reason}; ${win.reason}` };
}

function buildListenerGraph(g, ctx, listener) {
  const { hash, content, consts, callGraph, cfgs, originByListener, controlFlowByListener } = ctx;
  const lid = listener.id;
  const oa = originByListener.get(lid) || null;
  const cf = controlFlowByListener.get(lid) || null;
  const fnNode = listener._callbackNode || null;
  const entry = {
    id: lid, kind: 'listener', callback: listener.callback, registration: listener.registration,
    eventParam: listener.eventParam, reads: listener.reads, sinks: listener.sinks,
    destructured: listener.destructured, originState: oa ? oa.state : 'UNKNOWN',
    guards: [], operations: [], strings: [], calls: [], membershipGuards: [],
    upstreamSenders: [], downstreamSenders: [],
  };
  g.addNode({ id: lid, kind: 'listener', label: listener.callback && listener.callback.name, loc: listener.registration && listener.registration.location, snippet: listener.registration && listener.registration.snippet });
  // Registration site.
  const regId = `registration:${hash.slice(0, 12)}:${listener.registration && listener.registration.location ? listener.registration.location.start.line : '?'}`;
  g.addNode({ id: regId, kind: 'registration', label: `on ${listener.registration ? listener.registration.object : 'window'}`, loc: listener.registration && listener.registration.location, snippet: listener.registration && listener.registration.snippet, via: listener.registration && listener.registration.via ? listener.registration.via : 'addEventListener' });
  g.addEdge(lid, regId, 'registers-at');
  // Handler resolution.
  const cb = listener.callback || {};
  if (fnNode) {
    const handlerId = fnIdOf(hash, cb.name || 'anonymous', fnNode);
    g.addNode({ id: handlerId, kind: 'handler', label: cb.name || 'anonymous', resolution: cb.resolution || 'EXACTLY_RESOLVED', fnKind: cb.fnKind || null, loc: cb.location });
    g.addEdge(lid, handlerId, 'handles', cb.resolution || 'EXACTLY_RESOLVED');
    entry.handlerId = handlerId;
    entry.handlerResolution = cb.resolution || 'EXACTLY_RESOLVED';
    // CFG of the handler.
    const cfg = cfgs.get(handlerId);
    if (cfg) {
      g.addEdge(handlerId, cfg.entry, 'has-cfg', `CFG ${cfg.blockCount} blocks, ${cfg.edgeCount} edges`);
      entry.cfg = { entry: cfg.entry, blockCount: cfg.blockCount, edgeCount: cfg.edgeCount };
    }
  } else {
    const unknownId = `unknown-handler:${hash.slice(0, 12)}:${cb.name || 'anonymous'}`;
    g.addNode({ id: unknownId, kind: 'unknown-handler', label: cb.name || 'anonymous', resolution: 'UNKNOWN', detail: 'callback could not be resolved to a function in this file' });
    g.addEdge(lid, unknownId, 'handles', 'UNKNOWN');
    entry.handlerId = unknownId;
    entry.handlerResolution = 'UNKNOWN';
  }
  // Event param + destructuring. Node IDs are listener-scoped: two
  // handlers in one file usually share the param name `event`, and a
  // file-scoped id would merge them into one node attached to both.
  if (listener.eventParam) {
    const paramId = `event-param:${lid}:${listener.eventParam}`;
    g.addNode({ id: paramId, kind: 'event-param', label: listener.eventParam });
    g.addEdge(lid, paramId, 'has-param');
    entry.eventParamNode = paramId;
  }
  for (const [local, d] of Object.entries(listener.destructured || {})) {
    const dId = `event-field:${lid}:${local}`;
    g.addNode({ id: dId, kind: 'event-field', label: `${local} (= event.${d.eventProp})`, eventProp: d.eventProp, local });
    g.addEdge(lid, dId, 'destructures');
  }
  // Reads of event.origin / source / data.
  for (const r of listener.reads || []) {
    const line = r.location ? r.location.start.line : '?';
    const rId = `read:${hash.slice(0, 12)}:${r.prop}:${line}:${r.via}`;
    g.addNode({ id: rId, kind: 'event-read', label: `event.${r.prop}`, prop: r.prop, via: r.via, loc: r.location, snippet: r.snippet });
    g.addEdge(lid, rId, 'reads');
    entry.reads = entry.reads || [];
  }
  // Origin validations (analyser) + guards (control flow).
  for (const v of (oa && oa.validations) || []) {
    const line = v.location ? v.location.start.line : '?';
    const vId = `validation:${hash.slice(0, 12)}:${line}`;
    g.addNode({ id: vId, kind: 'validation', label: v.expression || v.kind, expression: v.expression || null, loc: v.location });
    g.addEdge(lid, vId, 'validates');
  }
  for (const guard of (cf && cf.guards) || []) {
    const line = guard.location ? guard.location.start.line : '?';
    const gId = `guard:${hash.slice(0, 12)}:${guard.kind}:${line}`;
    g.addNode({ id: gId, kind: 'guard', label: guard.condition || guard.kind, guardKind: guard.kind, validationLinked: guard.validationLinked, loc: guard.location, consequentReturns: guard.consequentReturns });
    g.addEdge(lid, gId, 'guards');
    entry.guards.push({ id: gId, kind: guard.kind, condition: guard.condition, validationLinked: guard.validationLinked, loc: guard.location });
  }
  // Membership guards (Set.has / includes / indexOf on origin).
  const membership = findMembershipGuards(fnNode, content, consts);
  for (const mg of membership) {
    const line = mg.location ? mg.location.start.line : '?';
    const mgId = `guard:${hash.slice(0, 12)}:allowlist-membership:${line}`;
    g.addNode({ id: mgId, kind: 'guard', label: mg.expression, guardKind: 'allowlist-membership', method: mg.method, collection: mg.collection, members: mg.members || null, resolution: mg.resolution, loc: mg.location, detail: mg.detail });
    g.addEdge(lid, mgId, 'guards');
    entry.membershipGuards.push({ id: mgId, method: mg.method, collection: mg.collection, members: mg.members || null, resolution: mg.resolution });
  }
  // Strings / templates / regexes touched by the handler.
  const strings = collectStringsIn(fnNode, consts, content);
  for (const s of strings) {
    const line = s.loc ? s.loc.start.line : '?';
    const sId = `str:${hash.slice(0, 12)}:${s.kind}:${line}:${s.snippet ? s.snippet.length : 0}`;
    g.addNode({ id: sId, kind: 'string', label: s.value !== null ? s.value : (s.pattern || s.snippet), stringKind: s.kind, value: s.value, pattern: s.pattern, resolution: s.resolution, loc: s.loc, ...(s.members ? { members: s.members } : {}) });
    g.addEdge(lid, sId, 'uses-string');
    entry.strings.push({ id: sId, value: s.value, pattern: s.pattern, resolution: s.resolution, stringKind: s.kind });
  }
  // Calls made by the handler (call graph). Attribution is by AST RANGE,
  // not by callback name: two anonymous handlers in one file (fixture 42)
  // share the name 'anonymous', so a name match would attach one handler's
  // calls to its neighbour. A call site belongs to this handler iff its
  // start offset sits inside the handler's body range.
  if (fnNode && typeof fnNode.start === 'number' && typeof fnNode.end === 'number') {
    for (const site of (callGraph && callGraph.callSites) || []) {
      if (typeof site.start !== 'number') continue;
      if (site.start >= fnNode.start && site.start <= fnNode.end) {
        g.addEdge(entry.handlerId, site.id, 'calls', site.resolution);
        entry.calls.push({ id: site.id, callee: site.callee, calleeKind: site.calleeKind, resolution: site.resolution, loc: site.loc });
      }
    }
  }
  // Sinks with guarded true/false (control-flow authority).
  const ops = (cf && cf.operations) || (listener.sinks || []).map((s) => ({ ...s, guardKind: 'unknown', validationLinked: false }));
  for (const op of ops) {
    const line = op.location ? op.location.start.line : '?';
    const sId = `sink:${hash.slice(0, 12)}:${op.kind}:${line}`;
    g.addNode({ id: sId, kind: 'sink', label: op.kind, sinkKind: op.kind, guarded: op.validationLinked === true, guardKind: op.guardKind || 'unknown', loc: op.location, snippet: op.snippet, callee: op.callee || null });
    g.addEdge(lid, sId, 'sinks', `guarded=${op.validationLinked === true} (${op.guardKind || 'unknown'})`);
    entry.operations.push({ id: sId, kind: op.kind, guarded: op.validationLinked === true, guardKind: op.guardKind || 'unknown', loc: op.location });
    // A postMessage sink IS a sender: link to the sender node at the same line.
    if (op.kind === 'postMessage' && ctx.senders) {
      const sender = ctx.senders.find((s) => s.location && op.location && s.location.start.line === op.location.start.line);
      if (sender) {
        g.addEdge(lid, sender.id, 'sends-via');
        entry.downstreamSenders.push(sender.id);
      }
    }
  }
  // Upstream senders: in-file postMessage call sites that could reach this
  // listener. Origin AND target window must both agree (same-file
  // candidates, PARTIALLY_RESOLVED at best). Non-matches are recorded on
  // the entry (not as edges) so the tree can show why a sender does NOT
  // reach this listener.
  let anyUpstream = false;
  entry.upstreamNonMatches = [];
  for (const sender of ctx.senders || []) {
    // A sender inside this listener's own handler is a downstream sink,
    // not an upstream source.
    if (entry.downstreamSenders.includes(sender.id)) continue;
    const m = senderReachesListener(sender, listener, oa);
    if (m.match) {
      anyUpstream = true;
      g.addEdge(sender.id, lid, 'may-receive', `${m.resolution}: ${m.reason}`);
      entry.upstreamSenders.push({ id: sender.id, resolution: m.resolution, reason: m.reason });
    } else {
      entry.upstreamNonMatches.push({ id: sender.id, resolution: m.resolution, reason: m.reason });
    }
  }
  if (!anyUpstream) {
    const uId = `unknown-sender:${hash.slice(0, 12)}:${lid.slice(-8)}`;
    g.addNode({ id: uId, kind: 'unknown-sender', label: 'no in-file sender resolves to this listener', resolution: 'UNKNOWN', detail: 'upstream sender is not observable from this file alone — cross-file scan or runtime trace needed' });
    g.addEdge(uId, lid, 'may-receive', 'UNKNOWN');
    entry.upstreamSenders.push({ id: uId, resolution: 'UNKNOWN', reason: 'no in-file sender' });
  }
  return entry;
}

// Break a sender's data expression down to its AST leaves.
function dataLeaves(node, content, hash, consts, out = []) {
  if (!node || typeof node.type !== 'string') return out;
  if (node.type === 'StringLiteral' || node.type === 'TemplateLiteral' || node.type === 'RegExpLiteral') {
    const r = resolveString(node, consts);
    out.push({ leafKind: 'string', expression: exprStr(node).slice(0, 120), value: r.value, pattern: r.pattern, resolution: r.resolution, loc: locOf(node) });
    return out;
  }
  if (node.type === 'Identifier') {
    out.push({ leafKind: 'variable', expression: node.name, name: node.name, loc: locOf(node), useId: `use:${hash.slice(0, 12)}:${node.name}:${node.start}` });
    return out;
  }
  if (node.type === 'MemberExpression') {
    const text = exprStr(node);
    const leafKind = /^event\.data/.test(text) ? 'event-data' : /^(location|document\.URL|window\.location)/.test(text) ? 'location' : 'member';
    out.push({ leafKind, expression: text.slice(0, 120), loc: locOf(node) });
    return out;
  }
  if (node.type === 'ObjectExpression') {
    out.push({ leafKind: 'object', expression: exprStr(node).slice(0, 120), loc: locOf(node) });
    for (const prop of node.properties || []) {
      if (prop.type === 'ObjectProperty') dataLeaves(prop.value, content, hash, consts, out);
      else if (prop.type === 'SpreadElement') dataLeaves(prop.argument, content, hash, consts, out);
    }
    return out;
  }
  if (node.type === 'ArrayExpression') {
    out.push({ leafKind: 'array', expression: exprStr(node).slice(0, 120), loc: locOf(node) });
    for (const el of node.elements || []) dataLeaves(el, content, hash, consts, out);
    return out;
  }
  if (node.type === 'BinaryExpression' || node.type === 'ConditionalExpression') {
    const r = resolveString(node, consts);
    out.push({ leafKind: 'expression', expression: exprStr(node).slice(0, 120), value: r.value, pattern: r.pattern, resolution: r.resolution, loc: locOf(node) });
    return out;
  }
  if (node.type === 'CallExpression') {
    out.push({ leafKind: 'call', expression: exprStr(node).slice(0, 120), callee: exprStr(node.callee).slice(0, 80), loc: locOf(node) });
    for (const arg of node.arguments || []) dataLeaves(arg, content, hash, consts, out);
    return out;
  }
  out.push({ leafKind: 'expression', expression: exprStr(node).slice(0, 120), loc: locOf(node) });
  return out;
}

function buildSenderGraph(g, ctx, sender) {
  const { hash, content, consts } = ctx;
  const sid = sender.id;
  const entry = {
    id: sid, kind: 'sender', targetWindow: sender.targetWindow, targetOrigin: sender.targetOrigin,
    data: sender.data, location: sender.location, leaves: [], receivers: [],
  };
  g.addNode({ id: sid, kind: 'sender', label: `postMessage via ${sender.targetWindow ? sender.targetWindow.expression : '?'}`, loc: sender.location, snippet: sender.snippet });
  // Data leaves.
  const leaves = dataLeaves(sender._dataNode, content, hash, consts);
  for (const leaf of leaves) {
    const line = leaf.loc ? leaf.loc.start.line : '?';
    const leafId = `leaf:${hash.slice(0, 12)}:${leaf.leafKind}:${line}:${(leaf.expression || '').length}`;
    g.addNode({ id: leafId, kind: 'data-leaf', label: leaf.expression, leafKind: leaf.leafKind, value: leaf.value !== undefined ? leaf.value : null, pattern: leaf.pattern || null, resolution: leaf.resolution || 'UNKNOWN', loc: leaf.loc });
    g.addEdge(sid, leafId, 'data-leaf');
    if (leaf.useId) g.addEdge(leafId, leaf.useId, 'refers-to');
    entry.leaves.push({ id: leafId, ...leaf });
  }
  // Target origin, resolved.
  const to = sender.targetOrigin || {};
  const toId = `target-origin:${hash.slice(0, 12)}:${sender.location ? sender.location.start.line : '?'}`;
  const toResolution = to.classification === 'STATIC' || to.classification === 'WILDCARD' ? 'EXACTLY_RESOLVED'
    : to.classification === 'DYNAMIC' ? 'PARTIALLY_RESOLVED' : 'UNKNOWN';
  g.addNode({ id: toId, kind: 'target-origin', label: to.expression || '?', value: to.value || null, classification: to.classification || 'UNKNOWN', resolution: toResolution });
  g.addEdge(sid, toId, 'targets-origin', toResolution);
  entry.targetOriginNode = { id: toId, value: to.value || null, classification: to.classification || 'UNKNOWN', resolution: toResolution };
  // Target window, resolved as a chain.
  const tw = sender.targetWindow || {};
  const twId = `target-window:${hash.slice(0, 12)}:${sender.location ? sender.location.start.line : '?'}`;
  const chain = windowChain(tw.expression || '');
  const twResolution = chain.length > 1 ? 'PARTIALLY_RESOLVED' : (tw.classification && tw.classification !== 'UNKNOWN' ? 'EXACTLY_RESOLVED' : 'UNKNOWN');
  g.addNode({ id: twId, kind: 'target-window', label: tw.expression || '?', classification: tw.classification || 'UNKNOWN', chain, resolution: twResolution, detail: chain.length > 1 ? 'nested window/frame chain — the live frame tree is unobserved' : null });
  g.addEdge(sid, twId, 'targets-window', twResolution);
  entry.targetWindowNode = { id: twId, expression: tw.expression || null, classification: tw.classification || 'UNKNOWN', chain, resolution: twResolution };
  // Receivers: in-file listeners that could receive this send (origin AND
  // target window must both agree). Non-matches are recorded, not edged.
  let anyReceiver = false;
  entry.receiverNonMatches = [];
  for (const listener of ctx.listeners || []) {
    const oa = ctx.originByListener.get(listener.id) || null;
    const m = senderReachesListener(sender, listener, oa);
    if (m.match) {
      anyReceiver = true;
      g.addEdge(sid, listener.id, 'may-receive', `${m.resolution}: ${m.reason}`);
      entry.receivers.push({ id: listener.id, resolution: m.resolution, reason: m.reason });
    } else {
      entry.receiverNonMatches.push({ id: listener.id, resolution: m.resolution, reason: m.reason });
    }
  }
  if (!anyReceiver) {
    const uId = `unknown-receiver:${hash.slice(0, 12)}:${sid.slice(-8)}`;
    g.addNode({ id: uId, kind: 'unknown-receiver', label: 'no in-file listener resolves as a receiver', resolution: 'UNKNOWN', detail: 'the receiving window/listener is not observable from this file alone — cross-file scan or runtime trace needed' });
    g.addEdge(sid, uId, 'may-receive', 'UNKNOWN');
    entry.receivers.push({ id: uId, resolution: 'UNKNOWN', reason: 'no in-file listener' });
  }
  return entry;
}

module.exports = { buildListenerGraph, buildSenderGraph, couldReceive, senderReachesListener, windowCouldMatch, findMembershipGuards, windowChain, dataLeaves };
