'use strict';
// Event-breaker / tree-graph tests (v6).
// Fixtures 01, 02, 15, 42, 57, 100: exact node/edge counts and, critically,
// that strings / guards / sinks attach to the RIGHT listener — fixture 42
// has two listeners in one file, and a name-based attribution would leak
// one handler's calls into its neighbour.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const {
  buildGraph, selectListener, selectSender, countNodes, countEdges, edgesFrom,
} = require('../src/graph');
const { buildCFG } = require('../src/graph/cfg');

const ROOT = path.resolve(__dirname, '..');
function graphFor(file) {
  const content = fs.readFileSync(path.join(ROOT, 'fixtures', file), 'utf8');
  return buildGraph({ content, filePath: file });
}

test('graph: fixture 01 exact origin — guarded sink, resolved strings, downstream sender', () => {
  const g = graphFor('01-exact-origin.js');
  assert.equal(g.ok, true);
  assert.equal(g.nodes.length, 76);
  assert.equal(g.edges.length, 72);
  assert.equal(g.listeners.length, 1);
  assert.equal(g.senders.length, 1);
  const l = g.listeners[0];
  assert.equal(l.originState, 'EXACT_ORIGIN_VALIDATION');
  assert.equal(l.handlerResolution, 'EXACTLY_RESOLVED');
  assert.equal(l.guards.length, 1);
  assert.equal(l.guards[0].kind, 'validated-if');
  assert.equal(l.guards[0].validationLinked, true);
  assert.equal(l.guards[0].condition, "event.origin !== 'https://app.example.com'");
  assert.equal(l.operations.length, 1);
  assert.equal(l.operations[0].kind, 'postMessage');
  assert.equal(l.operations[0].guarded, true);
  assert.equal(l.operations[0].guardKind, 'after-early-return-guard');
  assert.equal(l.strings.length, 2);
  for (const s of l.strings) {
    assert.equal(s.value, 'https://app.example.com');
    assert.equal(s.resolution, 'EXACTLY_RESOLVED');
  }
  assert.equal(l.calls.length, 1);
  assert.equal(l.calls[0].callee, 'window.parent.postMessage');
  assert.equal(l.downstreamSenders.length, 1);
  assert.equal(l.upstreamSenders.length, 1);
  assert.equal(l.upstreamSenders[0].resolution, 'UNKNOWN');
  assert.equal(l.cfg.blockCount, 4);
  assert.equal(l.cfg.edgeCount, 4);
  const s = g.senders[0];
  assert.equal(s.targetOriginNode.value, 'https://app.example.com');
  assert.equal(s.targetOriginNode.resolution, 'EXACTLY_RESOLVED');
  assert.equal(s.targetWindow.expression, 'window.parent');
  // Data is { ok: true, data } — object leaf + boolean leaf + variable leaf.
  assert.equal(s.leaves.length, 3);
  assert.deepEqual(s.leaves.map((leaf) => leaf.leafKind), ['object', 'expression', 'variable']);
  assert.equal(s.leaves[2].name, 'data');
  // The sender posts to window.parent; the listener listens on window —
  // the receiver is NOT in this file.
  assert.equal(s.receivers.length, 1);
  assert.equal(s.receivers[0].resolution, 'UNKNOWN');
  assert.equal(s.receiverNonMatches.length, 1);
  assert.match(s.receiverNonMatches[0].reason, /window\.parent/);
});

test('graph: fixture 02 no origin — zero guards, unguarded innerHTML sink', () => {
  const g = graphFor('02-no-origin.js');
  assert.equal(g.nodes.length, 51);
  assert.equal(g.edges.length, 43);
  assert.equal(g.listeners.length, 1);
  assert.equal(g.senders.length, 0);
  const l = g.listeners[0];
  assert.equal(l.originState, 'NO_ORIGIN_ACCESS_OBSERVED');
  assert.equal(l.guards.length, 0);
  assert.equal(l.membershipGuards.length, 0);
  assert.equal(l.operations.length, 1);
  assert.equal(l.operations[0].kind, 'innerHTML');
  assert.equal(l.operations[0].guarded, false);
  assert.equal(l.operations[0].guardKind, 'unguarded');
  assert.ok(l.reads.some((r) => r.prop === 'data'));
  assert.equal(l.strings.length, 1);
  assert.equal(l.strings[0].value, 'out');
  assert.equal(l.calls.length, 1);
  assert.equal(l.calls[0].callee, 'document.getElementById');
  assert.equal(l.calls[0].resolution, 'PARTIALLY_RESOLVED');
  assert.equal(l.cfg.blockCount, 2);
});

test('graph: fixture 15 sink-before-guard — the guard exists but the sink is NOT guarded', () => {
  const g = graphFor('15-false-positive-origin-after-sink.js');
  assert.equal(g.nodes.length, 63);
  assert.equal(g.edges.length, 57);
  const l = g.listeners[0];
  assert.equal(l.originState, 'EXACT_ORIGIN_VALIDATION');
  assert.equal(l.guards.length, 1);
  assert.equal(l.guards[0].validationLinked, true);
  assert.equal(l.operations.length, 1);
  assert.equal(l.operations[0].kind, 'postMessage');
  assert.equal(l.operations[0].guarded, false);
  assert.equal(l.operations[0].guardKind, 'unguarded');
  // Structural proof: in the handler CFG the sink statement sits in a
  // block BEFORE the guard condition — the guard's return cannot dominate it.
  assert.ok(l.operations[0].loc.start.line < l.guards[0].loc.start.line,
    `sink line ${l.operations[0].loc.start.line} must precede guard line ${l.guards[0].loc.start.line}`);
});

test('graph: fixture 42 two listeners — strings/guards/sinks attach to the right listener', () => {
  const g = graphFor('42-two-listeners.js');
  assert.equal(g.nodes.length, 99);
  assert.equal(g.edges.length, 90);
  assert.equal(g.listeners.length, 2);
  assert.equal(g.senders.length, 1);
  const [a, b] = g.listeners;
  // Listener A: exact-origin guard + guarded postMessage sink.
  assert.equal(a.originState, 'EXACT_ORIGIN_VALIDATION');
  assert.equal(a.guards.length, 1);
  assert.equal(a.operations.length, 1);
  assert.equal(a.operations[0].kind, 'postMessage');
  assert.equal(a.operations[0].guarded, true);
  assert.equal(a.calls.length, 1);
  assert.equal(a.calls[0].callee, 'window.parent.postMessage');
  assert.equal(a.strings.length, 2);
  // Listener B: no guard + unguarded innerHTML sink, and NONE of A's
  // calls/strings/guards leak onto it (both handlers are anonymous — a
  // name-based attribution would attach A's postMessage call to B).
  assert.equal(b.originState, 'NO_ORIGIN_ACCESS_OBSERVED');
  assert.equal(b.guards.length, 0);
  assert.equal(b.operations.length, 1);
  assert.equal(b.operations[0].kind, 'innerHTML');
  assert.equal(b.operations[0].guarded, false);
  assert.equal(b.calls.length, 0);
  assert.equal(b.strings.length, 0);
  // Edge-level attachment: B has no 'guards' edge at all; A's guard node
  // is not the target of any edge from B; B's sink is not the target of
  // any 'sinks' edge from A.
  assert.equal(edgesFrom(g, b.id, 'guards').length, 0);
  assert.equal(edgesFrom(g, a.id, 'guards').length, 1);
  const aGuardId = edgesFrom(g, a.id, 'guards')[0].to;
  assert.ok(!g.edges.some((e) => e.from === b.id && e.to === aGuardId));
  const bSinkId = b.operations[0].id;
  assert.ok(!g.edges.some((e) => e.from === a.id && e.kind === 'sinks' && e.to === bSinkId));
  assert.ok(g.edges.some((e) => e.from === b.id && e.kind === 'sinks' && e.to === bSinkId));
  // The in-file sender targets window.parent; B listens on window — it
  // does NOT reach B, and the reason is recorded on B (not as an edge).
  assert.equal(b.upstreamNonMatches.length, 1);
  assert.match(b.upstreamNonMatches[0].reason, /different windows/);
  assert.equal(b.upstreamSenders.length, 1);
  assert.equal(b.upstreamSenders[0].resolution, 'UNKNOWN');
  // Per-listener CFG sizes differ (A branches, B is straight-line).
  assert.equal(a.cfg.blockCount, 4);
  assert.equal(b.cfg.blockCount, 2);
  // Event-param nodes are listener-scoped (both handlers use `event`).
  assert.equal(countNodes(g, 'event-param'), 2);
});

test('graph: fixture 57 Set.has allowlist — members resolve, guard recorded', () => {
  const g = graphFor('57-set-has-gap.js');
  assert.equal(g.nodes.length, 78);
  assert.equal(g.edges.length, 70);
  const l = g.listeners[0];
  assert.equal(l.originState, 'ALLOWLIST_VALIDATION');
  assert.equal(l.membershipGuards.length, 1);
  const mg = l.membershipGuards[0];
  assert.equal(mg.method, 'has');
  assert.equal(mg.collection, 'ALLOWED');
  assert.deepEqual(mg.members, ['https://app.example.com']);
  assert.equal(mg.resolution, 'EXACTLY_RESOLVED');
  assert.equal(l.guards.length, 1);
  assert.equal(l.operations.length, 1);
  assert.equal(l.operations[0].kind, 'postMessage');
  assert.equal(l.operations[0].guarded, true);
  assert.equal(l.strings.length, 1);
  assert.equal(l.strings[0].value, 'https://app.example.com');
  assert.equal(l.strings[0].resolution, 'EXACTLY_RESOLVED');
  assert.equal(countNodes(g, 'guard'), 2);
});

test('graph: fixture 100 nested iframe sender — window chain, origin, data leaves', () => {
  const g = graphFor('100-nested-iframe-sender.js');
  assert.equal(g.nodes.length, 40);
  assert.equal(g.edges.length, 34);
  assert.equal(g.listeners.length, 0);
  assert.equal(g.senders.length, 1);
  const s = g.senders[0];
  assert.equal(s.targetWindow.expression, 'frame.contentWindow.frames[0]');
  assert.equal(s.targetWindow.classification, 'frame');
  assert.deepEqual(s.targetWindowNode.chain, ['frame', 'contentWindow', 'frames', '[0]']);
  assert.equal(s.targetWindowNode.resolution, 'PARTIALLY_RESOLVED');
  assert.equal(s.targetOriginNode.value, 'https://app.example.com');
  assert.equal(s.targetOriginNode.resolution, 'EXACTLY_RESOLVED');
  const stringLeaf = s.leaves.find((leaf) => leaf.leafKind === 'string');
  assert.ok(stringLeaf);
  assert.equal(stringLeaf.value, 'auth');
  assert.equal(stringLeaf.resolution, 'EXACTLY_RESOLVED');
  assert.ok(s.leaves.some((leaf) => leaf.leafKind === 'object'));
  assert.equal(s.receivers.length, 1);
  assert.equal(s.receivers[0].resolution, 'UNKNOWN');
  assert.equal(countNodes(g, 'unknown-receiver'), 1);
});

test('graph: CFG models early return — sink block precedes guard block in fixture 15', () => {
  const content = fs.readFileSync(path.join(ROOT, 'fixtures', '15-false-positive-origin-after-sink.js'), 'utf8');
  const { parseSource } = require('../src/parser');
  const { discover } = require('../src/discovery');
  const parsed = parseSource({ content, filePath: '15-false-positive-origin-after-sink.js' });
  const { listeners } = discover({ ast: parsed.ast, content, filePath: '15-false-positive-origin-after-sink.js', hash: parsed.hash });
  const cfg = buildCFG(listeners[0]._callbackNode, content, parsed.hash, 'fn:test');
  assert.equal(cfg.blockCount, 4);
  // First block holds the sink statement AND the guard condition: the sink
  // executes before the guard is even evaluated.
  const first = cfg.blocks.find((b) => b.id.endsWith(':b0'));
  assert.ok(first.statements.some((s) => s.type === 'ExpressionStatement'));
  assert.ok(first.statements.some((s) => s.role === 'condition'));
  // The guard's true-branch is a return block; the sink block falls
  // through to the join (the sink is not inside the guarded branch).
  assert.ok(cfg.edges.some((e) => e.kind === 'true'));
  assert.ok(cfg.edges.some((e) => e.kind === 'return'));
  assert.ok(cfg.edges.some((e) => e.kind === 'false'));
});

test('graph: selection resolves by id, index and name; bad selectors throw', () => {
  const g = graphFor('42-two-listeners.js');
  assert.equal(selectListener(g, 0).id, g.listeners[0].id);
  assert.equal(selectListener(g, 1).id, g.listeners[1].id);
  assert.equal(selectListener(g, g.listeners[0].id).id, g.listeners[0].id);
  assert.throws(() => selectListener(g, 5), /no listener at index 5/);
  assert.throws(() => selectListener(g, 'nope'), /no listener matches/);
  assert.throws(() => selectListener(g, 'anonymous'), /ambiguous listener name/);
  const g100 = graphFor('100-nested-iframe-sender.js');
  assert.equal(selectSender(g100, 0).id, g100.senders[0].id);
  assert.equal(selectSender(g100, g100.senders[0].id).id, g100.senders[0].id);
  assert.throws(() => selectSender(g100, 3), /no sender at index 3/);
  // A single-listener file resolves with no selector.
  const g01 = graphFor('01-exact-origin.js');
  assert.equal(selectListener(g01).id, g01.listeners[0].id);
  assert.equal(selectSender(g01).id, g01.senders[0].id);
});

test('graph: CLI prints the focused listener tree and JSON parses', { timeout: 60000 }, () => {
  const out = execFileSync('node', ['src/index.js', 'graph', 'fixtures/42-two-listeners.js', '--listener', '1'], { cwd: ROOT, encoding: 'utf8' });
  assert.match(out, /innerHTML/);
  assert.match(out, /guarded=false/);
  assert.match(out, /does NOT reach this listener/);
  assert.doesNotMatch(out, /window\.parent\.postMessage \[postMessage\]/);
  const json = execFileSync('node', ['src/index.js', 'graph', 'fixtures/100-nested-iframe-sender.js', '--sender', '0', '--json'], { cwd: ROOT, encoding: 'utf8' });
  const parsed = JSON.parse(json);
  assert.equal(parsed.targetOriginNode.value, 'https://app.example.com');
  assert.deepEqual(parsed.targetWindowNode.chain, ['frame', 'contentWindow', 'frames', '[0]']);
  const html = execFileSync('node', ['src/index.js', 'graph', 'fixtures/42-two-listeners.js', '--html', '/tmp/graph-42.html'], { cwd: ROOT, encoding: 'utf8' });
  assert.match(html, /Graph HTML written to/);
  const written = fs.readFileSync('/tmp/graph-42.html', 'utf8');
  assert.match(written, /Event-breaker graph/);
  assert.match(written, /listener/);
  fs.unlinkSync('/tmp/graph-42.html');
});
