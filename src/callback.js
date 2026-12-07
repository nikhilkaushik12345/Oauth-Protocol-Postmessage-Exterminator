'use strict';
// Phase 2 — OAuth callback-page reconstruction (top-level code, not a listener).
// Finds: URLSearchParams(window.location.search) reads of code/error/state/
// error_description, the branches they drive (success / error / cancellation),
// and the postMessage senders in each branch. Synthetic test data only.
const traverse = require('@babel/traverse').default;
const { exprStr } = require('./discovery');
const { locOf, snippetOf } = require('./parser');

function analyseCallbackPage({ ast, content }) {
  const params = new Map(); // param name -> { location, snippet }
  const senders = [];
  const branches = [];
  // v7: track ALL URLSearchParams variables, not just the last one —
  // a page that declares `params` and then `frag` (matrix/callback.html:
  // query params + fragment params) lost the first variable under the
  // old last-wins tracking and was missed as a callback page entirely.
  const searchParamsVars = new Set();
  traverse(ast, {
    VariableDeclarator(p) {
      const n = p.node;
      if (n.init && n.init.type === 'NewExpression' && n.init.callee && n.init.callee.name === 'URLSearchParams') {
        if (n.id && n.id.type === 'Identifier') searchParamsVars.add(n.id.name);
      }
      // v5: const params = new URL(location.href).searchParams;
      // const params = new URLSearchParams(location.hash.slice(1));
      // Both are searchParams objects; .get() reads are callback params.
      if (n.init && n.init.type === 'MemberExpression' &&
          (n.init.property.name === 'searchParams' || n.init.property.value === 'searchParams')) {
        if (n.id && n.id.type === 'Identifier') searchParamsVars.add(n.id.name);
      }
    },
    CallExpression(p) {
      const n = p.node;
      const cal = n.callee;
      if (cal && cal.type === 'MemberExpression' && cal.property && cal.property.name === 'get') {
        const obj = cal.object;
        const objName = obj && obj.type === 'Identifier' ? obj.name : null;
        const objIsSearchParams = (obj && obj.type === 'MemberExpression' &&
          (obj.property.name === 'searchParams' || obj.property.value === 'searchParams'))
          // v7: inline `new URLSearchParams(location.search).get('x')` —
          // no variable is declared, so the Set cannot see it; the callee
          // itself is the searchParams object. (The old single-variable
          // code counted this only by accident: searchParamsVar started
          // as null, and objName was null too, so `null === null` matched.)
          || (obj && obj.type === 'NewExpression' && obj.callee && obj.callee.name === 'URLSearchParams');
        const arg = n.arguments[0];
        if ((searchParamsVars.has(objName) || objIsSearchParams) && arg && arg.type === 'StringLiteral') {
          params.set(arg.value, { location: locOf(n), snippet: snippetOf(content, n, 150) });
        }
      }
    },
  });
  // v9: framework routes to the same params — React Router loaders /
  // actions (request.url searchParams), useSearchParams(), useLoaderData(),
  // Next.js server actions (formData.get), route handlers and
  // searchParams-props pages. These params are callback params exactly
  // like URLSearchParams.get() reads, so they join the same map (and
  // through it the taint callback-param sources). A framework route this
  // module does not recognise is simply absent, never guessed.
  let framework = null;
  try {
    const { analyseFramework, toPublicFramework } = require('./framework');
    const fw = analyseFramework({ ast, content });
    framework = toPublicFramework(fw);
    for (const p of fw.params || []) {
      if (!params.has(p.name)) params.set(p.name, { location: p.location, snippet: p.snippet, via: p.via });
    }
  } catch { framework = null; }
  // v4: a nonce-mismatch check is an error path, and a branch that sends an
  // error payload is an error path even when its condition names no error
  // parameter (e.g. a state-mismatch branch sending type:'error').
  const classifyBranch = (condStr, branchNode) => {
    if (!condStr) return 'unknown';
    if (/error/.test(condStr)) {
      if (/access_denied|cancel/.test(condStr)) return 'cancellation';
      return 'error';
    }
    if (/nonce/.test(condStr) && /!==|!=/.test(condStr)) return 'error';
    if (/code/.test(condStr)) return 'success';
    if (/state/.test(condStr)) return 'state-check';
    if (branchNode) {
      const txt = exprStr(branchNode);
      if (/'error'|"error"/.test(txt) && /postMessage/.test(txt)) return 'error';
    }
    return 'unknown';
  };
  traverse(ast, {
    IfStatement(p) {
      const n = p.node;
      const condStr = exprStr(n.test);
      const kind = classifyBranch(condStr, n.consequent);
      if (kind === 'unknown' && !params.size) return;
      // senders inside this if (either branch)
      const collectSenders = (node, branchLabel) => {
        const walk = (x) => {
          if (!x || typeof x.type !== 'string') return;
          if (x.type === 'CallExpression' && x.callee && x.callee.type === 'MemberExpression' &&
              (x.callee.property.name === 'postMessage' || x.callee.property.value === 'postMessage')) {
            senders.push({
              branch: branchLabel, kind,
              targetWindow: exprStr(x.callee.object),
              targetOrigin: x.arguments[1] ? exprStr(x.arguments[1]) : '',
              data: x.arguments[0] ? exprStr(x.arguments[0]) : '',
              location: locOf(x), snippet: snippetOf(content, x, 200),
            });
          }
          for (const k of Object.keys(x)) {
            if (k === 'loc' || k === 'start' || k === 'end') continue;
            const v = x[k];
            if (Array.isArray(v)) v.forEach(walk);
            else if (v && typeof v.type === 'string') walk(v);
          }
        };
        walk(node);
      };
      branches.push({ kind, condition: condStr, location: locOf(n) });
      collectSenders(n.consequent, 'consequent');
      if (n.alternate) collectSenders(n.alternate, 'alternate');
    },
  });
  // Top-level (unbranched) senders on a callback page.
  traverse(ast, {
    CallExpression(p) {
      const n = p.node;
      const cal = n.callee;
      if (cal && cal.type === 'MemberExpression' && (cal.property.name === 'postMessage' || cal.property.value === 'postMessage')) {
        // Only count if not already recorded inside a branch (same line).
        if (!senders.some((s) => s.location && n.loc && s.location.start.line === n.loc.start.line)) {
          senders.push({
            branch: 'top-level', kind: params.has('code') ? 'success' : 'unknown',
            targetWindow: exprStr(cal.object),
            targetOrigin: n.arguments[1] ? exprStr(n.arguments[1]) : '',
            data: n.arguments[0] ? exprStr(n.arguments[0]) : '',
            location: locOf(n), snippet: snippetOf(content, n, 200),
          });
        }
      }
    },
  });
  return {
    isCallbackPage: params.size > 0,
    params: [...params.entries()].map(([name, info]) => ({ name, ...info })),
    branches,
    senders,
    framework,
    paths: {
      success: branches.some((b) => b.kind === 'success') || senders.some((s) => s.kind === 'success'),
      // v4: an error path exists if a branch is classified error OR any
      // sender carries an error payload (e.g. state-mismatch error sender).
      error: branches.some((b) => b.kind === 'error') || senders.some((s) => s.kind === 'error' || /['"]error['"]/.test(s.data || '')),
      cancellation: branches.some((b) => b.kind === 'cancellation'),
      stateCheck: branches.some((b) => b.kind === 'state-check') || params.has('state'),
      // v5: PKCE check — a code_verifier comparison / PKCE branch on a
      // callback page that read a code. Additive; existing path checks
      // only assert the paths they list.
      pkceCheck: (branches.some((b) => /pkce|code_verifier/i.test(b.condition)) || /code_verifier/i.test(content)) && params.has('code'),
    },
  };
}

module.exports = { analyseCallbackPage };
