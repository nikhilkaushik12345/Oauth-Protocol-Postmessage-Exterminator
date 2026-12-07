'use strict';
// Control-Flow Graph per function.
//
// One basic block per maximal run of straight-line statements; edges carry
// the branch kind: fallthrough | true | false | return | throw | catch |
// finally | case | loop-back | break | continue. Early returns, try/catch,
// switch and loops are all modelled — a sink that textually follows a guard
// but sits in a block the guard's return does NOT dominate is NOT marked
// guarded (fixture 15: the sink runs BEFORE the check).
//
// The builder keeps a single "current block" invariant: control statements
// join their open ends into a fresh block (or null when every path
// terminated). Blocks created but never reached are kept and flagged
// unreachable, never dropped silently.
const { locOf, snippetOf } = require('../parser');
const { astIdOf } = require('./ast');

function buildCFG(fnNode, content, hash, fnId) {
  const blocks = [];
  const edges = [];
  let n = 0;
  const mk = (kind) => {
    const b = { id: `${fnId}:b${n++}`, kind: kind || 'block', statements: [], unreachable: false };
    blocks.push(b);
    return b;
  };
  const link = (from, to, kind) => {
    if (from && to) edges.push({ from: from.id, to: to.id, kind });
  };
  const stmtInfo = (st, role) => ({
    type: st.type, loc: locOf(st), snippet: snippetOf(content, st, 160),
    astId: astIdOf(hash, st), ...(role ? { role } : {}),
  });
  const toList = (node) => {
    if (!node) return [];
    return node.type === 'BlockStatement' ? node.body : [node];
  };

  const entry = mk('entry');
  const exit = mk('exit');
  // A function whose body is a single expression (arrow shorthand) has one
  // statement: the returned expression.
  const bodyList = fnNode && fnNode.body
    ? (fnNode.body.type === 'BlockStatement' ? fnNode.body.body : [{ type: 'ExpressionStatement', expression: fnNode.body, loc: fnNode.body.loc, start: fnNode.body.start, end: fnNode.body.end }])
    : [];

  // ctx carries the innermost break/continue targets (loop or switch join).
  function buildSeq(list, cur, ctx) {
    let current = cur;
    for (const st of list) current = buildStmt(st, current, ctx);
    return current;
  }

  function ensure(current) {
    if (current) return current;
    const b = mk('block');
    b.unreachable = true;
    return b;
  }

  function buildStmt(st, cur, ctx) {
    if (!st || typeof st.type !== 'string') return cur;
    switch (st.type) {
      case 'BlockStatement':
        return buildSeq(st.body, cur, ctx);
      case 'EmptyStatement':
        return cur;
      case 'IfStatement': {
        let current = ensure(cur);
        current.statements.push(stmtInfo(st, 'condition'));
        const thenEntry = mk();
        const elseEntry = st.alternate ? mk() : null;
        link(current, thenEntry, 'true');
        // The join block is created only if at least one branch stays open.
        const thenEnd = buildSeq(toList(st.consequent), thenEntry, ctx);
        const elseEnd = st.alternate ? buildSeq(toList(st.alternate), elseEntry, ctx) : null;
        if (thenEnd || elseEnd || !st.alternate) {
          const join = mk();
          if (thenEnd) link(thenEnd, join, 'fallthrough');
          if (elseEnd) link(elseEnd, join, 'fallthrough');
          if (!st.alternate) link(current, join, 'false');
          return join;
        }
        return null;
      }
      case 'ReturnStatement':
      case 'ThrowStatement': {
        let current = ensure(cur);
        current.statements.push(stmtInfo(st));
        link(current, exit, st.type === 'ReturnStatement' ? 'return' : 'throw');
        return null;
      }
      case 'TryStatement': {
        let current = ensure(cur);
        current.statements.push(stmtInfo(st, 'try'));
        const tryEntry = mk();
        link(current, tryEntry, 'try');
        const tryEnd = buildSeq(toList(st.block), tryEntry, ctx);
        let catchEnd = null;
        if (st.handler) {
          const catchEntry = mk('catch');
          // A throw anywhere in the try chain reaches the handler.
          link(tryEntry, catchEntry, 'throw');
          catchEnd = buildSeq(toList(st.handler.body), catchEntry, ctx);
        }
        if (st.finalizer) {
          const finallyEntry = mk('finally');
          if (tryEnd) link(tryEnd, finallyEntry, 'finally');
          if (catchEnd) link(catchEnd, finallyEntry, 'finally');
          if (!tryEnd && !catchEnd) link(tryEntry, finallyEntry, 'finally');
          const finallyEnd = buildSeq(toList(st.finalizer), finallyEntry, ctx);
          return finallyEnd;
        }
        if (tryEnd || catchEnd) {
          const join = mk();
          if (tryEnd) link(tryEnd, join, 'fallthrough');
          if (catchEnd) link(catchEnd, join, 'fallthrough');
          return join;
        }
        return null;
      }
      case 'SwitchStatement': {
        let current = ensure(cur);
        current.statements.push(stmtInfo(st, 'discriminant'));
        const join = mk();
        let nextEntry = null;
        let anyOpen = false;
        let anyBreak = false;
        const switchCtx = { ...ctx, breakTarget: join, breakUsed: false };
        for (const caseNode of st.cases || []) {
          const caseEntry = mk('case');
          link(current, caseEntry, 'case');
          if (nextEntry) link(nextEntry, caseEntry, 'fallthrough');
          const caseCtx = { ...switchCtx, breakTarget: join };
          let caseEnd = buildSeq(caseNode.consequent || [], caseEntry, caseCtx);
          if (caseCtx.breakUsed) anyBreak = true;
          if (caseEnd) { anyOpen = true; nextEntry = caseEnd; }
          else nextEntry = null;
        }
        if (nextEntry) link(nextEntry, join, 'fallthrough');
        // A break inside a case also reaches the join (tracked via ctx).
        if (anyOpen || anyBreak || (st.cases || []).length === 0) return join;
        return null;
      }
      case 'BreakStatement': {
        let current = ensure(cur);
        current.statements.push(stmtInfo(st));
        if (ctx.breakTarget) { link(current, ctx.breakTarget, 'break'); if (ctx) ctx.breakUsed = true; }
        return null;
      }
      case 'ContinueStatement': {
        let current = ensure(cur);
        current.statements.push(stmtInfo(st));
        if (ctx.continueTarget) link(current, ctx.continueTarget, 'continue');
        return null;
      }
      case 'WhileStatement':
      case 'DoWhileStatement': {
        const header = mk('loop-header');
        let current = ensure(cur);
        current.statements.push(stmtInfo(st, 'loop-test'));
        link(current, header, 'fallthrough');
        const join = mk();
        const bodyEntry = mk();
        if (st.type === 'WhileStatement') {
          link(header, bodyEntry, 'true');
          link(header, join, 'false');
        } else {
          // do/while: body runs first, then the test.
          link(current, bodyEntry, 'fallthrough');
          link(header, bodyEntry, 'true');
          link(header, join, 'false');
        }
        const loopCtx = { ...ctx, breakTarget: join, continueTarget: header };
        const bodyEnd = buildSeq(toList(st.body), bodyEntry, loopCtx);
        if (bodyEnd) link(bodyEnd, header, 'loop-back');
        return join;
      }
      case 'ForStatement':
      case 'ForInStatement':
      case 'ForOfStatement': {
        const header = mk('loop-header');
        let current = ensure(cur);
        current.statements.push(stmtInfo(st, 'loop-test'));
        link(current, header, 'fallthrough');
        const join = mk();
        const bodyEntry = mk();
        link(header, bodyEntry, 'true');
        link(header, join, 'false');
        const loopCtx = { ...ctx, breakTarget: join, continueTarget: header };
        const bodyEnd = buildSeq(toList(st.body), bodyEntry, loopCtx);
        if (bodyEnd) link(bodyEnd, header, 'loop-back');
        return join;
      }
      default: {
        let current = ensure(cur);
        current.statements.push(stmtInfo(st));
        return current;
      }
    }
  }

  const end = buildSeq(bodyList, entry, {});
  if (end) link(end, exit, 'fallthrough');
  // Blocks with no incoming edge other than the entry are unreachable
  // (except the entry itself); flag them so the tree can show the gap.
  const hasIncoming = new Set(edges.map((e) => e.to));
  for (const b of blocks) {
    if (b !== entry && !hasIncoming.has(b.id)) b.unreachable = true;
  }
  return {
    fnId, entry: entry.id, exit: exit.id,
    blocks: blocks.map((b) => ({ id: b.id, kind: b.kind, statements: b.statements, unreachable: b.unreachable })),
    edges,
    blockCount: blocks.length, edgeCount: edges.length,
  };
}

module.exports = { buildCFG };
