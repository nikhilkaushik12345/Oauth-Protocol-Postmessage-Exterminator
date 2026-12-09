'use strict';
// v6 — TAINT TRACKING (the centre of v6).
//
// Take the secret / code / token wherever it originates, TAINT it, and
// follow where it goes through the whole OAuth flow — through every
// postMessage, every listener, every page it lands on — because leaks
// happen when it lands on a page and the listeners there can leak it.
//
// Static engine (this file):
//   SOURCES — authorization code, id_token / access_token, state, nonce,
//     code_verifier, user email/profile fields, from: message receipt
//     (event.data.<key>), callback URL params (URLSearchParams.get),
//     token-response JSON fields, and literal token objects (synthetic).
//   PROPAGATION — assignments, object/array/destructuring, function
//     calls/returns, await/.then, JSON.parse/stringify, URLSearchParams /
//     new URL, string concat/template, storage reads, postMessage sends.
//     Every hop carries evidence (file, line, hop kind, labels).
//   SINKS — wildcard postMessage, postMessage to an untrusted/dynamic
//     origin, innerHTML / document.write / eval, fetch/XHR POST to a
//     third-party origin, localStorage/sessionStorage, window.open /
//     location, console / error reporting, document.cookie, and any
//     listener that receives tainted data WITHOUT an origin check or
//     with a weak check (hostname-only, partial, unanchored regex).
//   LEAK = tainted value reaches a sink / untrusted window / wildcard
//     send / unguarded listener. Each leak reports: source, full path,
//     all intermediate listeners/pages, the exact validation that failed
//     or was absent. Unobserved links are UNKNOWN / gap, never invented.
//
// v10 — cross-window / storage / window.name / Referer taint.
//   * Sanitiser propagation: a call to a redaction/hash/mask function
//     (hash, sha256, redact, mask, scrub, sanitize, ...) returns a value
//     that no longer carries the credential — taint stops there. Name-
//     based, so a fixture must define the function as a real scrub;
//     a `.replace()` on the code is NOT a sanitiser (chars survive).
//   * BroadcastChannel / MessageChannel sinks: a credential posted into
//     a BroadcastChannel is readable by any same-origin context (leak);
//     a MessageChannel port postMessage is an addressed send to the
//     paired port (a transfer hop, not a leak by itself).
//   * Referer-Policy: a credential-bearing page (callback param in the
//     URL, or the whole URL read) that loads a third-party subresource
//     leaks the credential in the Referer header even when the
//     subresource URL itself is clean — recorded as a referer-leak with
//     via 'referer-header'. A suppressing Referrer-Policy (no-referrer,
//     same-origin, strict-origin[-when-cross-origin], origin[-when-
//     cross-origin]) on the request, the element, or the page (meta)
//     turns it into a non-leak 'referer-suppressed'.
//   * Storage sinks now carry their key, so cross-file round-trips can
//     be correlated by key (src/crosswindow.js).
//
// Runtime engine (src/runtime/recorder.js + tracer.js): the browser is
// instrumented so a tainted value is tracked live — hash-based registry
// in page memory (raw values never leave the page), key-based labels on
// postMessage data, value matching at sinks. The timeline becomes a
// TAINT TIMELINE: every event says which taint labels it carried.
//
// Deterministic AST is the authority. The neural ranker (src/rank/
// taint-*.js) only RANKS ambiguous paths for human review — it never
// decides a leak and never invents a taint path.
const { locOf, snippetOf } = require('./parser');
const { exprStr } = require('./discovery');
const { walk, buildFunctionMap } = require('./dataflow');

// Taint-key -> label. A key only taints when it is read from a tainted
// source (event.data, callback params, token JSON) or from a tainted
// parent object — a bare `.code` on an untainted value is not a source.
const TAINT_KEYS = {
  code: 'code',
  id_token: 'id_token',
  access_token: 'access_token',
  refresh_token: 'refresh_token',
  token: 'token',
  state: 'state',
  nonce: 'nonce',
  code_verifier: 'code_verifier',
  email: 'email',
  profile: 'profile',
};
// Profile sub-fields: only taint when read off a tainted parent.
const PROFILE_FIELDS = { name: 'profile', given_name: 'profile', family_name: 'profile', picture: 'profile', sub: 'profile', email: 'email' };
const TAINT_KEY_SET = new Set(Object.keys(TAINT_KEYS));

function labelForKey(key) {
  if (!key) return null;
  if (TAINT_KEYS[key]) return TAINT_KEYS[key];
  return null;
}
function isTaintKey(key) { return TAINT_KEY_SET.has(key); }

// Origin states that count as WEAK validation at receipt. EXACT /
// ALLOWLIST / URL_COMPONENT / anchored-REGEX are guarded; INDIRECT
// (helper) is unconfirmed, not weak — recorded, not leaked.
// v18: DEAD_EXACT_ORIGIN_VALIDATION is weak — the check never passes,
// so the receipt is effectively unguarded (a dead guard must not
// suppress a receipt leak or a guarded-sink non-leak).
const WEAK_RECEIPT_STATES = new Set([
  'NO_ORIGIN_ACCESS_OBSERVED',
  'ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED',
  'PARTIAL_VALIDATION',
  'HOSTNAME_ONLY_VALIDATION',
  'DEAD_EXACT_ORIGIN_VALIDATION',
]);

function isWeakReceipt(originAnalysis) {
  if (!originAnalysis) return { weak: true, reason: 'no origin analysis — validation UNKNOWN' };
  const state = originAnalysis.state;
  if (WEAK_RECEIPT_STATES.has(state)) return { weak: true, reason: `origin state ${state}` };
  if (state === 'REGEX_VALIDATION') {
    const anchored = (originAnalysis.regexes || []).some((r) => r.anchored);
    if (!anchored) return { weak: true, reason: 'regex validation is unanchored' };
    return { weak: false, reason: 'anchored regex validation' };
  }
  if (state === 'INDIRECT_VALIDATION') return { weak: false, reason: 'indirect (helper) validation — strength unconfirmed, not counted as a leak', unconfirmed: true };
  return { weak: false, reason: `origin state ${state}` };
}

// Walk with function-scope tracking: fn(node, scope) where scope =
// { functionNode, programNode }. The Program node itself is a scope.
function walkScoped(node, fn, scope = { functionNode: null, programNode: null }) {
  if (!node || typeof node.type !== 'string') return;
  let next = scope;
  if (node.type === 'Program') next = { ...scope, programNode: node };
  if (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' ||
      node.type === 'ArrowFunctionExpression' || node.type === 'ClassMethod' ||
      node.type === 'ObjectMethod') {
    next = { ...scope, functionNode: node };
  }
  fn(node, next);
  for (const k of Object.keys(node)) {
    if (k === 'loc' || k === 'start' || k === 'end') continue;
    const v = node[k];
    if (Array.isArray(v)) v.forEach((c) => walkScoped(c, fn, next));
    else if (v && typeof v.type === 'string') walkScoped(v, fn, next);
  }
}

function propName(node) {
  if (!node) return null;
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'StringLiteral') return node.value;
  return null;
}

function memberProp(node) {
  if (!node || node.type !== 'MemberExpression') return null;
  if (node.computed) return node.property && node.property.type === 'StringLiteral' ? node.property.value : null;
  return propName(node.property);
}

// Classify a postMessage targetOrigin argument node (static).
function classifyTargetOriginNode(node) {
  if (!node) return { classification: 'MISSING', value: null };
  if (node.type === 'StringLiteral') {
    if (node.value === '*') return { classification: 'WILDCARD', value: '*' };
    return { classification: 'STATIC', value: node.value };
  }
  const s = exprStr(node);
  if (/location\.origin/.test(s)) return { classification: 'SAME_ORIGIN_EXPR', value: s };
  if (/event\.origin/.test(s) || /\.origin$/.test(s)) return { classification: 'ECHO_ORIGIN', value: s };
  return { classification: 'DYNAMIC', value: s };
}

// ---- v10: sanitiser functions, channel tracking, Referer-Policy ----
// A call to one of these returns a value that no longer carries the
// credential (one-way hash, redaction, mask, scrub). Name-based: the
// fixture must define the function as a real scrub — `.replace()` on
// the code is NOT in this list (credential characters survive it).
const SANITISER_FN = /^(hash|sha\d*|hmac|md5|digest|redact\w*|mask\w*|scrub\w*|sanitize\w*|sanitise\w*|stripCredentials|removeCode|obfuscate\w*)$/i;
function isSanitiserCall(node) {
  if (!node || node.type !== 'CallExpression' || !node.callee) return false;
  const cal = node.callee;
  if (cal.type === 'Identifier') return SANITISER_FN.test(cal.name);
  if (cal.type === 'MemberExpression') {
    const prop = memberProp(cal);
    return prop ? SANITISER_FN.test(prop) : false;
  }
  return false;
}
// Referrer-Policy values that suppress the full credential-bearing URL
// in the Referer header to a cross-site target (the origin alone, or
// nothing, is sent — the code in the path/query is not disclosed).
const REFERRER_SUPPRESSING = new Set([
  'no-referrer', 'same-origin', 'strict-origin', 'strict-origin-when-cross-origin',
  'origin', 'origin-when-cross-origin',
]);
// Values that do NOT suppress it (full URL to an https target).
const REFERRER_LEAKING = new Set(['unsafe-url', 'no-referrer-when-downgrade', '']);
function referrerPolicySuppresses(policy) {
  if (policy == null) return false;
  return REFERRER_SUPPRESSING.has(String(policy).trim().toLowerCase());
}

// ---- sink patterns (static) ----
// Returns { sink, detail } or null for a node that is a sink call/assignment.
// ctx (v10, optional): { broadcastChannels: Map<var, channel>, messagePorts:
// Map<var, {channelId, port}>, referrerPolicies: Map<var, policy> }.
function sinkOfNode(node, content, ctx = null) {
  if (!node) return null;
  if (node.type === 'NewExpression') {
    // new WebSocket(url) — the credential leaves in the handshake URL.
    if (node.callee && node.callee.type === 'Identifier' && node.callee.name === 'WebSocket') {
      return { sink: 'websocket', detail: exprStr(node).slice(0, 160) };
    }
    return null;
  }
  if (node.type === 'CallExpression') {
    const s = exprStr(node);
    const cal = node.callee;
    if (cal && cal.type === 'MemberExpression') {
      const obj = exprStr(cal.object);
      const prop = memberProp(node.callee) || (cal.property && cal.property.name);
      if (prop === 'postMessage') {
        // v10: channel sends. A BroadcastChannel post is readable by any
        // same-origin context (a leak); a MessageChannel port post is an
        // addressed send to the paired port (a transfer hop).
        if (ctx && ctx.broadcastChannels && cal.object.type === 'Identifier' && ctx.broadcastChannels.has(cal.object.name)) {
          const channel = ctx.broadcastChannels.get(cal.object.name);
          return { sink: 'broadcast-channel', channel, detail: `BroadcastChannel('${channel}').postMessage(${s.slice(0, 120)})` };
        }
        if (ctx && ctx.messagePorts && cal.object.type === 'Identifier' && ctx.messagePorts.has(cal.object.name)) {
          const port = ctx.messagePorts.get(cal.object.name);
          return { sink: 'messagechannel', channel: port.channelId, port: port.port, detail: `MessageChannel port ${port.port} (${port.channelId}).postMessage(${s.slice(0, 120)})` };
        }
        if (ctx && cal.object.type === 'MemberExpression') {
          const inner = cal.object.object;
          const innerProp = memberProp(cal.object);
          if (inner && inner.type === 'Identifier' && ctx.messagePorts && ctx.messagePorts.has(`${inner.name}.${innerProp}`)) {
            const port = ctx.messagePorts.get(`${inner.name}.${innerProp}`);
            return { sink: 'messagechannel', channel: port.channelId, port: port.port, detail: `MessageChannel port ${port.port} (${port.channelId}).postMessage(${s.slice(0, 120)})` };
          }
        }
        return { sink: 'postMessage', detail: s.slice(0, 160) };
      }
      if (prop === 'fetch' || obj === 'fetch') return { sink: 'fetch', detail: s.slice(0, 160) };
      if (prop === 'write' || prop === 'writeln') return { sink: 'document.write', detail: s.slice(0, 160) };
      if (prop === 'setItem' && /localStorage|sessionStorage/.test(obj)) return { sink: obj.includes('localStorage') ? 'localStorage' : 'sessionStorage', detail: s.slice(0, 160) };
      if (prop === 'open' && /window/.test(obj)) return { sink: 'window.open', detail: s.slice(0, 160) };
      if (prop === 'send' && /^(ws|socket|sock)/i.test(obj)) return { sink: 'websocket', detail: s.slice(0, 160) };
      if (prop === 'send') return { sink: 'xhr-send', detail: s.slice(0, 160) };
      if (prop === 'sendBeacon') return { sink: 'sendBeacon', detail: s.slice(0, 160) };
      if (prop === 'writeText' && /clipboard/.test(obj)) return { sink: 'clipboard', detail: s.slice(0, 160) };
      if (prop === 'setAttribute' && node.arguments[0] && node.arguments[0].type === 'StringLiteral' &&
          (node.arguments[0].value === 'src' || node.arguments[0].value === 'href')) {
        return { sink: 'subresource-url', detail: s.slice(0, 160) };
      }
      if (/^console$/.test(obj) && ['log', 'info', 'warn', 'error', 'debug', 'trace'].includes(prop)) return { sink: 'console', detail: s.slice(0, 160) };
      if (prop === 'replace' || prop === 'assign') {
        if (/^location$/.test(obj) || /location\./.test(obj)) return { sink: 'navigation', detail: s.slice(0, 160) };
      }
    }
    if (cal && cal.type === 'Identifier') {
      if (cal.name === 'fetch') return { sink: 'fetch', detail: s.slice(0, 160) };
      if (cal.name === 'eval') return { sink: 'eval', detail: s.slice(0, 160) };
    }
  }
  if (node.type === 'AssignmentExpression') {
    const left = node.left;
    if (left && left.type === 'MemberExpression') {
      const prop = memberProp(left);
      const obj = exprStr(left.object);
      if (prop === 'innerHTML') return { sink: 'innerHTML', detail: exprStr(node).slice(0, 160) };
      if (prop === 'cookie') return { sink: 'document.cookie', detail: exprStr(node).slice(0, 160) };
      // window.name as a credential carrier (Detectify gadget 2a, Reddit
      // #1567186): the RP itself writes the URL into an iframe/window
      // name, where any same-origin window can read it after navigation.
      // Only `window.name`, a *.contentWindow.name, or a frame-ish
      // variable — never an arbitrary object's .name.
      if (prop === 'name' && (obj === 'window' || /\.contentWindow$/.test(obj) || /frame|iframe/i.test(obj))) {
        return { sink: 'window.name', detail: exprStr(node).slice(0, 160) };
      }
      // Subresource URL: <img>/<script>/<iframe>.src = <tainted> — the
      // credential leaves in the Referer / request URL to that origin.
      if (prop === 'src' && !/^location$/.test(obj)) return { sink: 'subresource-url', detail: exprStr(node).slice(0, 160) };
      if ((prop === 'href' || prop === 'hash' || prop === 'search') && /^location$/.test(obj)) return { sink: 'navigation', detail: exprStr(node).slice(0, 160) };
      if (left.object && left.object.type === 'Identifier' && left.object.name === 'location') return { sink: 'navigation', detail: exprStr(node).slice(0, 160) };
    }
  }
  return null;
}

// ---- taint label evaluation for an expression ----
// vars: Map<name, Set<label>>; seedExprs: Map<exprText, Set<label>>.
// Returns Set<label> carried by the expression (empty = untainted).
function exprLabels(node, vars, seedExprs) {
  const out = new Set();
  if (!node) return out;
  const add = (s) => { for (const l of s || []) out.add(l); };
  // Seed expressions match by text, for any node type: event.data,
  // params.get('code'), json.access_token, ...
  if (seedExprs) {
    const text = exprStr(node);
    for (const [exprText, labels] of seedExprs.entries()) {
      if (text === exprText) add(labels);
    }
  }
  switch (node.type) {
    case 'Identifier': {
      add(vars.get(node.name));
      return out;
    }
    case 'MemberExpression': {
      const base = exprLabels(node.object, vars, seedExprs);
      add(base);
      const prop = memberProp(node);
      if (base.size) {
        if (prop && labelForKey(prop)) add([labelForKey(prop)]);
        else if (prop && PROFILE_FIELDS[prop]) add([PROFILE_FIELDS[prop]]);
      }
      // event.data.<key> is a source read even without a tainted base var.
      const objText = exprStr(node.object);
      if ((objText === 'event.data' || /\.data$/.test(objText)) && prop && labelForKey(prop)) add([labelForKey(prop)]);
      return out;
    }
    case 'ObjectExpression': {
      for (const p of node.properties || []) {
        if (p.type === 'SpreadElement') add(exprLabels(p.argument, vars, seedExprs));
        else add(exprLabels(p.value, vars, seedExprs));
      }
      return out;
    }
    case 'ArrayExpression': {
      for (const el of node.elements || []) add(exprLabels(el, vars, seedExprs));
      return out;
    }
    case 'TemplateLiteral': {
      for (const e of node.expressions || []) add(exprLabels(e, vars, seedExprs));
      return out;
    }
    case 'BinaryExpression':
    case 'LogicalExpression': {
      add(exprLabels(node.left, vars, seedExprs));
      add(exprLabels(node.right, vars, seedExprs));
      return out;
    }
    case 'ConditionalExpression': {
      add(exprLabels(node.consequent, vars, seedExprs));
      add(exprLabels(node.alternate, vars, seedExprs));
      return out;
    }
    case 'CallExpression': {
      const calleeText = exprStr(node.callee);
      if (/JSON\.parse/.test(calleeText)) { add(exprLabels(node.arguments[0], vars, seedExprs)); return out; }
      if (/JSON\.stringify/.test(calleeText)) { add(exprLabels(node.arguments[0], vars, seedExprs)); return out; }
      // v10: a sanitiser call (hash / redact / mask / scrub / sanitize)
      // returns a value that no longer carries the credential — taint
      // stops at the call boundary. The callee name is the evidence;
      // a `.replace()` on the code is not a sanitiser (chars survive).
      if (isSanitiserCall(node)) return out;
      // Method call on a tainted receiver: x.match/split/slice/replace/…
      // returns a value derived from x — propagate the receiver's labels.
      // Key-based accessors (.get, .getItem, .getAttribute) are excluded:
      // their result's labels come from the seed (the key), not the
      // receiver (e.g. params.get('code') is [code], not [url]).
      if (node.callee && node.callee.type === 'MemberExpression') {
        const prop = memberProp(node.callee);
        if (prop !== 'get' && prop !== 'getItem' && prop !== 'getAttribute') {
          add(exprLabels(node.callee.object, vars, seedExprs));
        }
      }
      if (node.arguments) for (const a of node.arguments) {
        if (a.type === 'SpreadElement') add(exprLabels(a.argument, vars, seedExprs));
        else add(exprLabels(a, vars, seedExprs));
      }
      return out;
    }
    case 'NewExpression': {
      if (node.callee && (node.callee.name === 'URLSearchParams' || node.callee.name === 'URL')) {
        add(exprLabels(node.arguments[0], vars, seedExprs));
        return out;
      }
      return out;
    }
    case 'AwaitExpression': add(exprLabels(node.argument, vars, seedExprs)); return out;
    case 'AssignmentExpression': add(exprLabels(node.right, vars, seedExprs)); return out;
    case 'StringLiteral': {
      // A literal is not tainted by itself (handled by the literal-token
      // source rule at the statement level, not here).
      return out;
    }
    default: {
      // Generic fallback: any tainted identifier inside the expression.
      const text = exprStr(node);
      for (const [name, labels] of vars.entries()) {
        if (new RegExp(`\\b${name}\\b`).test(text)) add(labels);
      }
      if (seedExprs) {
        for (const [exprText, labels] of seedExprs.entries()) {
          if (text.includes(exprText)) add(labels);
        }
      }
      return out;
    }
  }
}

// Collect bound names from a pattern (destructuring).
function collectPatternNames(pat, out = []) {
  if (!pat) return out;
  if (pat.type === 'Identifier') out.push(pat.name);
  else if (pat.type === 'ObjectPattern') for (const pr of pat.properties || []) collectPatternNames(pr.value || pr.argument, out);
  else if (pat.type === 'ArrayPattern') for (const el of pat.elements || []) collectPatternNames(el, out);
  else if (pat.type === 'RestElement') collectPatternNames(pat.argument, out);
  else if (pat.type === 'AssignmentPattern') collectPatternNames(pat.left, out);
  return out;
}

// ---- source finding ----
function findSources({ ast, content, analysis }) {
  const sources = [];
  const listeners = (analysis && analysis.listeners) || [];
  const eventParams = new Map(); // callback node -> event param name
  for (const l of listeners) {
    const cb = l._callbackNode;
    if (cb) eventParams.set(cb, l.eventParam);
  }
  // Track URLSearchParams vars and response-json vars per scope.
  const searchParamsVars = new Set();
  const responseJsonVars = new Set();
  walkScoped(ast, (n, scope) => {
    if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier' && n.init) {
      if (n.init.type === 'NewExpression' && n.init.callee && n.init.callee.name === 'URLSearchParams') searchParamsVars.add(n.id.name);
      if (n.init.type === 'MemberExpression' && /searchParams/.test(exprStr(n.init))) searchParamsVars.add(n.id.name);
    }
  });
  // Sources inside listener callbacks: event.data.<taintKey> reads.
  for (const l of listeners) {
    const cb = l._callbackNode;
    if (!cb) continue;
    const ev = l.eventParam;
    const readLabels = new Set();
    const readKeys = [];
    walk(cb, (n) => {
      if (n.type === 'MemberExpression' && ev) {
        const objText = exprStr(n.object);
        const prop = memberProp(n);
        if (prop && labelForKey(prop) && (objText === `${ev}.data` || objText === 'data' || objText.endsWith('.data'))) {
          readLabels.add(labelForKey(prop));
          readKeys.push({ key: prop, label: labelForKey(prop), location: locOf(n) });
        }
      }
      // Destructuring: const {code, state} = event.data
      if (n.type === 'VariableDeclarator' && n.init && ev) {
        const initText = exprStr(n.init);
        if (initText === `${ev}.data` || initText === 'data') {
          for (const b of collectPatternNames(n.id)) {
            if (labelForKey(b)) { readLabels.add(labelForKey(b)); readKeys.push({ key: b, label: labelForKey(b), location: locOf(n) }); }
          }
        }
      }
    });
    // Whole event.data use (passed on / stored wholesale) — label 'data'.
    // A field read (event.data.type) or a destructuring is NOT wholesale:
    // `event.data` as the object of a member access, or as the init of a
    // destructuring declarator, reads named fields only.
    let wholesale = false;
    const memberObjects = new Set();
    const destructuringInits = new Set();
    walk(cb, (n) => {
      if (n.type === 'MemberExpression' && n.object) memberObjects.add(n.object);
      if (n.type === 'VariableDeclarator' && n.init && n.id && n.id.type === 'ObjectPattern') destructuringInits.add(n.init);
    });
    walk(cb, (n, parent) => {
      if (n.type === 'Identifier' && n.name === ev) return;
      // A boolean existence check (!event.data, if (event.data)) reads no
      // field — it is a guard, not a wholesale use of the data.
      const booleanParent = parent && ['UnaryExpression', 'IfStatement', 'ConditionalExpression', 'WhileStatement', 'DoWhileStatement', 'ForStatement'].includes(parent.type);
      if (n.type === 'MemberExpression' && ev && exprStr(n) === `${ev}.data` && !memberObjects.has(n) && !destructuringInits.has(n) && !booleanParent) wholesale = true;
    });
    if (readKeys.length) {
      for (const rk of readKeys) {
        sources.push({
          kind: 'message-receipt', label: rk.label, key: rk.key, listenerId: l.id,
          location: rk.location, scopeNode: cb, eventParam: ev,
          detail: `listener reads event.data.${rk.key} (${rk.label})`,
        });
      }
    } else if (wholesale) {
      sources.push({
        kind: 'message-receipt', label: 'data', key: null, listenerId: l.id,
        location: l.location || null, scopeNode: cb, eventParam: ev,
        detail: 'listener uses event.data wholesale (labels unknown — tracked as data)',
      });
    }
  }
  // Callback params + URLSearchParams.get('<taintKey>') anywhere.
  walkScoped(ast, (n, scope) => {
    if (n.type === 'CallExpression' && n.callee && n.callee.type === 'MemberExpression') {
      const prop = memberProp(n.callee);
      if (prop === 'get') {
        const obj = n.callee.object;
        const objName = obj && obj.type === 'Identifier' ? obj.name : null;
        const arg = n.arguments[0];
        if (arg && arg.type === 'StringLiteral' && isTaintKey(arg.value) && (searchParamsVars.has(objName) || /searchParams/.test(exprStr(obj)))) {
          sources.push({
            kind: 'callback-param', label: labelForKey(arg.value), key: arg.value,
            location: locOf(n), scopeNode: scope.functionNode || scope.programNode,
            seedExpr: exprStr(n),
            detail: `URLSearchParams.get('${arg.value}')`,
          });
        }
        // .get() on a response-json var is not a param — skip.
      }
      // Response JSON: await res.json() / x.json() — the assigned var is
      // tracked; field reads of taint keys off it are sources (below).
      if (prop === 'json') {
        // handled in the declarator pass below via init text
      }
    }
    if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier' && n.init) {
      const initText = exprStr(n.init);
      if (/\.json\s*\(/.test(initText) || /\.json$/.test(initText)) responseJsonVars.add(n.id.name);
      if (/await\s+.*\.json\s*\(/.test(initText)) responseJsonVars.add(n.id.name);
    }
  });
  // Response-JSON field reads: <jsonVar>.<taintKey>.
  walkScoped(ast, (n, scope) => {
    if (n.type === 'MemberExpression') {
      const obj = n.object;
      const prop = memberProp(n);
      if (obj && obj.type === 'Identifier' && responseJsonVars.has(obj.name) && prop && labelForKey(prop)) {
        sources.push({
          kind: 'token-response', label: labelForKey(prop), key: prop,
          location: locOf(n), scopeNode: scope.functionNode || scope.programNode,
          seedExpr: exprStr(n),
          detail: `token-response JSON field .${prop}`,
        });
      }
    }
  });
  // Literal token objects (synthetic/demo pattern): {token: '<long string>'}
  // in a postMessage / fetch / storage argument. A long literal under a
  // taint key is a source by construction — PARTIALLY_RESOLVED, because a
  // literal token in code is itself a finding, not a runtime secret.
  walkScoped(ast, (n, scope) => {
    if (n.type === 'ObjectExpression') {
      for (const p of n.properties || []) {
        if (p.type !== 'ObjectProperty') continue;
        const key = propName(p.key);
        if (key && isTaintKey(key) && p.value && p.value.type === 'StringLiteral' && p.value.value.length >= 8) {
          sources.push({
            kind: 'literal-token', label: labelForKey(key), key,
            location: locOf(p.value), scopeNode: scope.functionNode || scope.programNode,
            // Seed the whole object literal's text so an inline post of
            // the object (postMessage({...}, '*')) carries the taint.
            seedExpr: exprStr(n),
            detail: `literal token value under key '${key}' (synthetic/demo pattern)`,
            resolution: 'PARTIALLY_RESOLVED',
          });
        }
      }
    }
  });
  // Callback-page params from analyseCallbackPage (code/state/nonce).
  const cb = analysis && analysis.callbackPage;
  if (cb && cb.isCallbackPage) {
    for (const p of cb.params || []) {
      if (isTaintKey(p.name) && !sources.some((s) => s.kind === 'callback-param' && s.key === p.name)) {
        sources.push({
          kind: 'callback-param', label: labelForKey(p.name), key: p.name,
          location: p.location || null, scopeNode: ast,
          detail: `callback page reads URL param '${p.name}'`,
        });
      }
    }
  }
  // ---- Dirty Dance sources (report §4a) ----
  // Assignment targets are NOT reads: `window.name = x`, `document.cookie
  // = x`, `location.href = x` are sinks, so their left-hand texts are
  // excluded from the read-source walk below.
  const assignLeftTexts = new Set();
  walk(ast, (n) => {
    if (n.type === 'AssignmentExpression' && n.left && n.left.type === 'MemberExpression') assignLeftTexts.add(exprStr(n.left));
  });
  // A local binding named `location` shadows window.location — a bare
  // `location` read is only a URL source when no such binding exists.
  let hasLocalLocation = false;
  walk(ast, (n) => {
    if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier' && n.id.name === 'location') hasLocalLocation = true;
    if ((n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression') &&
        (n.params || []).some((p) => p.type === 'Identifier' && p.name === 'location')) hasLocalLocation = true;
  });
  // MemberExpression property identifiers (the `location` in
  // `window.location`) are not reads, and the object of a `.origin`
  // access (`window.location` in `window.location.origin`) reads only
  // the origin, not the credential-bearing URL — both are excluded.
  const memberProps = new Set();
  const originObjects = new Set();
  walk(ast, (n) => {
    if (n.type === 'MemberExpression') {
      if (n.property) memberProps.add(n.property);
      if (memberProp(n) === 'origin' && n.object) originObjects.add(n.object);
    }
  });
  // All distinct URL-read texts, for seeding (a scope may read both
  // `location.href` and bare `location` — both must be seeded, even
  // though only the longest is reported as a source).
  const urlReadTexts = new Set();
  const pushUrlSource = (text, location, scopeNode) => {
    urlReadTexts.add(text);
    // Report only the longest text per scope: `window.location.href`
    // covers its own sub-expression `window.location` — the shorter one
    // is noise in the report (both are still seeded).
    for (const s of sources) {
      if (s.kind === 'url-location' && s.scopeNode === scopeNode) {
        if (s.seedExpr === text) return; // same read, same scope — already recorded
        if (s.seedExpr && s.seedExpr.startsWith(text + '.')) return;
        if (text.startsWith(s.seedExpr + '.')) { s.seedExpr = text; s.location = location; s.detail = `reads ${text} (may carry a credential in query/fragment)`; return; }
      }
    }
    sources.push({
      kind: 'url-location', label: 'url', key: null,
      location, scopeNode, seedExpr: text,
      detail: `reads ${text} (may carry a credential in query/fragment)`,
    });
  };
  walkScoped(ast, (n, scope) => {
    const scopeNode = scope.functionNode || scope.programNode;
    if (n.type === 'Identifier' && n.name === 'location' && !hasLocalLocation && !memberProps.has(n) && !originObjects.has(n)) {
      pushUrlSource('location', locOf(n), scopeNode);
      return;
    }
    if (n.type === 'MemberExpression') {
      const text = exprStr(n);
      if (assignLeftTexts.has(text)) return;
      if (originObjects.has(n)) return; // object of a `.origin` read — not a URL read
      // Whole-URL reads: location.href/search/hash, document.URL,
      // window.location / bare location. location.origin is NOT a
      // credential carrier (origin only) and is excluded.
      if (/^(window\.)?location\.(href|search|hash)$/.test(text) || text === 'location' || text === 'window.location' || text === 'document.URL') {
        pushUrlSource(text, locOf(n), scopeNode);
        return;
      }
      // window.name read — the carrier survives cross-origin navigation
      // (Detectify gadget 2a, Reddit #1567186).
      if (text === 'window.name') {
        sources.push({ kind: 'window-name-read', label: 'window-name', key: null, location: locOf(n), scopeNode, seedExpr: 'window.name', detail: 'reads window.name (cross-origin URL carrier)' });
        return;
      }
      // document.cookie read — OAuth state/nonce cookies (Zoom _zm_o2state).
      if (text === 'document.cookie') {
        sources.push({ kind: 'cookie-read', label: 'cookie', key: null, location: locOf(n), scopeNode, seedExpr: 'document.cookie', detail: 'reads document.cookie (may carry OAuth state/nonce)' });
        return;
      }
    }
    if (n.type === 'CallExpression' && n.callee && n.callee.type === 'MemberExpression') {
      const prop = memberProp(n.callee);
      const obj = exprStr(n.callee.object);
      // Storage reads — the analytics/chat gadget's `last-url` (Detectify
      // gadget 3): a URL stored on one page is read on another.
      if (prop === 'getItem' && /localStorage|sessionStorage/.test(obj)) {
        const keyArg = n.arguments[0];
        const key = keyArg && keyArg.type === 'StringLiteral' ? keyArg.value : null;
        const label = key && isTaintKey(key) ? labelForKey(key) : 'stored';
        sources.push({
          kind: 'storage-read', label, key,
          location: locOf(n), scopeNode, seedExpr: exprStr(n),
          detail: `reads ${obj}.getItem(${key ? `'${key}'` : '…'}) — stored value may be a credential/URL`,
        });
      }
    }
  });
  return { sources, searchParamsVars, responseJsonVars, urlReadTexts };
}

// ---- taint tracer: follow one seed through a scope, with call following ----
function traceTaintFromSeed({ seedNode, seedVars, seedExprs, fnMap, content, filePath, maxDepth = 5, guardLookup, channelCtx = null, pageReferrerPolicy = null } = {}) {
  const hops = [];
  const sinks = [];
  const queue = [{ node: seedNode, vars: new Map(seedVars), depth: 0, via: 'source' }];
  const visited = new Set();
  const taintedReturnOf = new Map(); // fnName -> Set<label> (callee returns tainted)

  const labelsOf = (node, vars) => exprLabels(node, vars, seedExprs);
  const hasTaint = (node, vars) => labelsOf(node, vars).size > 0;

  while (queue.length) {
    const { node, vars, depth, via } = queue.shift();
    if (!node || depth > maxDepth) continue;
    // --- derivations inside this scope ---
    walk(node, (n) => {
      // VariableDeclarator: const x = <tainted> / const {code} = <tainted>
      if (n.type === 'VariableDeclarator' && n.init) {
        const initLabels = labelsOf(n.init, vars);
        if (initLabels.size) {
          let hopKind = 'assignment';
          if (n.init.type === 'CallExpression' && /JSON\.parse/.test(exprStr(n.init.callee))) hopKind = 'json-parse';
          else if (n.init.type === 'CallExpression' && /JSON\.stringify/.test(exprStr(n.init.callee))) hopKind = 'json-stringify';
          else if (n.init.type === 'NewExpression' && n.init.callee && n.init.callee.name === 'URLSearchParams') hopKind = 'url-params';
          else if (n.init.type === 'NewExpression' && n.init.callee && n.init.callee.name === 'URL') hopKind = 'url-parse';
          else if (n.init.type === 'AwaitExpression') hopKind = 'await';
          else if (n.init.type === 'CallExpression' && n.init.callee && n.init.callee.type === 'Identifier' &&
              ['btoa', 'atob', 'encodeURIComponent', 'decodeURIComponent', 'encodeURI', 'decodeURI'].includes(n.init.callee.name)) hopKind = 'encode';
          else if (n.init.type === 'TemplateLiteral' || (n.init.type === 'BinaryExpression' && n.init.operator === '+')) hopKind = 'template';
          const bound = collectPatternNames(n.id);
          for (const b of bound) {
            if (!vars.has(b)) {
              vars.set(b, new Set(initLabels));
              hops.push({ depth, kind: n.id.type === 'Identifier' ? hopKind : 'destructuring', var: b, labels: [...initLabels], from: exprStr(n.init).slice(0, 120), via, location: locOf(n), resolution: 'CONFIRMED' });
            }
          }
        }
      }
      // Plain assignment: x = <tainted> / obj.prop = <tainted>
      if (n.type === 'AssignmentExpression' && n.right) {
        const rLabels = labelsOf(n.right, vars);
        if (rLabels.size) {
          if (n.left.type === 'Identifier') {
            if (!vars.has(n.left.name)) {
              vars.set(n.left.name, new Set(rLabels));
              hops.push({ depth, kind: 'assignment', var: n.left.name, labels: [...rLabels], from: exprStr(n.right).slice(0, 120), via, location: locOf(n), resolution: 'CONFIRMED' });
            }
          } else if (n.left.type === 'MemberExpression') {
            const objName = n.left.object && n.left.object.type === 'Identifier' ? n.left.object.name : null;
            if (objName && !vars.has(objName)) {
              vars.set(objName, new Set(rLabels));
              hops.push({ depth, kind: 'object-property', var: objName, labels: [...rLabels], from: exprStr(n.right).slice(0, 120), via, location: locOf(n), resolution: 'CONFIRMED' });
            }
          }
        }
      }
      // Await / .then continuations carrying taint.
      if (n.type === 'AwaitExpression' && hasTaint(n.argument, vars)) {
        hops.push({ depth, kind: 'await', labels: [...labelsOf(n.argument, vars)], from: exprStr(n.argument).slice(0, 120), via, location: locOf(n), resolution: 'CONFIRMED' });
      }
      // Polling timers (Detectify gadgets poll every 500ms–2s for a
      // window/iframe): a setTimeout/setInterval callback that references
      // a tainted var carries the taint into the callback — recorded as
      // a hop so the path shows the timer mediation.
      if (n.type === 'CallExpression' && n.callee && n.callee.type === 'Identifier' &&
          (n.callee.name === 'setTimeout' || n.callee.name === 'setInterval') &&
          n.arguments[0] && (n.arguments[0].type === 'ArrowFunctionExpression' || n.arguments[0].type === 'FunctionExpression')) {
        const cbLabels = labelsOf(n.arguments[0], vars);
        if (cbLabels.size) {
          hops.push({ depth, kind: 'timer-callback', fn: n.callee.name, labels: [...cbLabels], from: `${n.callee.name} callback`, via, location: locOf(n), resolution: 'CONFIRMED' });
        }
      }
      if (n.type === 'CallExpression' && n.callee && n.callee.type === 'MemberExpression' &&
          memberProp(n.callee) === 'then' && n.arguments[0] &&
          (n.arguments[0].type === 'ArrowFunctionExpression' || n.arguments[0].type === 'FunctionExpression')) {
        const cb = n.arguments[0];
        const param = cb.params && cb.params[0] ? (cb.params[0].name || exprStr(cb.params[0])) : null;
        // .then carries the tainted promise value into the callback param
        // when the promise expression itself is tainted.
        if (param && hasTaint(n.callee.object, vars)) {
          const plabels = labelsOf(n.callee.object, vars);
          hops.push({ depth, kind: 'promise-then', var: param, labels: [...plabels], from: 'Promise.then continuation', via, location: locOf(n), resolution: 'CONFIRMED' });
          const key = `then:${locOf(n) ? locOf(n).start.line : '?'}`;
          if (depth < maxDepth && !visited.has(key)) {
            visited.add(key);
            queue.push({ node: cb, vars: new Map([[param, new Set(plabels)]]), depth: depth + 1, via: 'promise-then' });
          }
        }
      }
    });
    // --- calls with tainted args: follow into the callee ---
    // Known sink callees (fetch, eval) are NOT followed here: the sink hop
    // already carries the flow into them, and a redundant call-unresolved
    // hop would wrongly mark a fully-observed path PARTIALLY_RESOLVED.
    const SINK_CALLEES = new Set(['fetch', 'eval']);
    const calls = [];
    walk(node, (n) => {
      if (n.type === 'CallExpression' && n.callee && n.callee.type === 'Identifier' && !SINK_CALLEES.has(n.callee.name)) {
        const argIdx = (n.arguments || []).findIndex((a) => hasTaint(a, vars));
        if (argIdx >= 0) calls.push({ fnName: n.callee.name, argIdx, node: n });
      }
    });
    for (const c of calls) {
      const target = fnMap.get(c.fnName);
      const argLabels = labelsOf(c.node.arguments[c.argIdx], vars);
      if (!target) {
        hops.push({ depth, kind: 'call-unresolved', fn: c.fnName, labels: [...argLabels], via, location: locOf(c.node), resolution: 'PARTIALLY_RESOLVED', note: `callee ${c.fnName} body not in analysed file; flow beyond the call is unresolved` });
        continue;
      }
      if (target.kind === 'external') {
        hops.push({ depth, kind: 'call-external', fn: c.fnName, labels: [...argLabels], via, location: locOf(c.node), resolution: target.reachesSink ? 'CONFIRMED' : 'PARTIALLY_RESOLVED', note: `imported helper ${c.fnName} ${target.reachesSink ? 'reaches a sink' : 'has no sink observed'} (${target.file || 'unknown file'})` });
        continue;
      }
      const key = `${c.fnName}@${depth}`;
      if (visited.has(key)) continue;
      visited.add(key);
      const paramName = target.params[c.argIdx] || target.params[0];
      hops.push({ depth, kind: 'call', fn: c.fnName, labels: [...argLabels], via, location: locOf(c.node), resolution: 'CONFIRMED', note: paramName ? `taint flows into parameter ${paramName}` : 'taint flows into callee' });
      if (depth < maxDepth && target.node) {
        const nextVars = new Map(paramName ? [[paramName, new Set(argLabels)]] : []);
        // Does the callee return a tainted value? Record for the caller.
        walk(target.node, (rn) => {
          if (rn.type === 'ReturnStatement' && rn.argument && labelsOf(rn.argument, nextVars).size) {
            const rl = labelsOf(rn.argument, nextVars);
            taintedReturnOf.set(c.fnName, new Set([...(taintedReturnOf.get(c.fnName) || []), ...rl]));
            hops.push({ depth: depth + 1, kind: 'return', fn: c.fnName, labels: [...rl], via, location: locOf(rn), resolution: 'CONFIRMED', note: 'callee returns a tainted value' });
          }
        });
        queue.push({ node: target.node, vars: nextVars, depth: depth + 1, via: c.fnName });
      }
    }
    // --- sinks in this scope ---
    // WebSocket URLs live in the constructor, not the send call: resolve
    // `new WebSocket(url)` for a receiver var so the classifier can see
    // the destination host (Slack 2017 reconnect_url pattern).
    const websocketUrlFor = (varName) => {
      let url = null;
      walk(node, (n) => {
        if (url) return;
        if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier' && n.id.name === varName &&
            n.init && n.init.type === 'NewExpression' && n.init.callee && n.init.callee.name === 'WebSocket') {
          url = exprStr(n.init.arguments[0]);
        }
      });
      return url;
    };
    walk(node, (n) => {
      const sk = sinkOfNode(n, content, channelCtx);
      if (!sk) return;
      let taintedLabels = new Set();
      let sinkDetail = sk.detail;
      let targetOrigin = null;
      // v10: Referrer-Policy for this request. fetch init wins, then an
      // element-level `x.referrerPolicy = '...'` assignment, then the
      // page-level policy (HTML meta) passed in by the caller.
      let referrerPolicy = pageReferrerPolicy || null;
      let referrerPolicySource = pageReferrerPolicy ? 'meta' : null;
      if (sk.sink === 'fetch' && n.arguments[1] && n.arguments[1].type === 'ObjectExpression') {
        for (const p of n.arguments[1].properties || []) {
          if (propName(p.key) === 'referrerPolicy' && p.value && p.value.type === 'StringLiteral') {
            referrerPolicy = p.value.value; referrerPolicySource = 'fetch-init';
          }
        }
      }
      if (sk.sink === 'subresource-url' && channelCtx && channelCtx.referrerPolicies) {
        const elObj = n.type === 'AssignmentExpression'
          ? (n.left && n.left.object ? exprStr(n.left.object) : null)
          : (n.callee && n.callee.object ? exprStr(n.callee.object) : null);
        const elVar = elObj ? elObj.split('.')[0] : null;
        if (elVar && channelCtx.referrerPolicies.has(elVar)) {
          referrerPolicy = channelCtx.referrerPolicies.get(elVar); referrerPolicySource = 'element-policy';
        }
      }
      if (sk.sink === 'postMessage') {
        taintedLabels = labelsOf(n.arguments[0], vars);
        targetOrigin = classifyTargetOriginNode(n.arguments[1]);
        sinkDetail = `postMessage(data, ${targetOrigin.classification}${targetOrigin.value ? ` ${targetOrigin.value}` : ''})`;
      } else if (sk.sink === 'broadcast-channel' || sk.sink === 'messagechannel') {
        taintedLabels = labelsOf(n.arguments[0], vars);
      } else if (sk.sink === 'fetch') {
        taintedLabels = labelsOf(n.arguments[0], vars);
        // body inside the init object: fetch(url, {body: <tainted>})
        const init = n.arguments[1];
        if (init && init.type === 'ObjectExpression') {
          for (const p of init.properties || []) {
            if ((propName(p.key) === 'body') && p.value) {
              for (const l of labelsOf(p.value, vars)) taintedLabels.add(l);
            }
          }
        }
      } else if (sk.sink === 'sendBeacon') {
        for (const a of n.arguments || []) for (const l of labelsOf(a, vars)) taintedLabels.add(l);
      } else if (sk.sink === 'websocket') {
        if (n.type === 'NewExpression') taintedLabels = labelsOf(n.arguments[0], vars);
        else {
          taintedLabels = labelsOf(n.arguments[0], vars);
          // The destination host is in the constructor, not the send:
          // append it so the classifier sees the real target.
          const recv = n.callee && n.callee.object ? exprStr(n.callee.object) : null;
          const wsUrl = recv ? websocketUrlFor(recv) : null;
          if (wsUrl) sinkDetail = `${sinkDetail} — ws url: ${wsUrl}`;
        }
      } else if (sk.sink === 'subresource-url') {
        if (n.type === 'CallExpression') taintedLabels = labelsOf(n.arguments[1], vars); // setAttribute('src', <tainted>)
        else if (n.type === 'AssignmentExpression') taintedLabels = labelsOf(n.right, vars);
      } else if (sk.sink === 'clipboard') {
        taintedLabels = labelsOf(n.arguments[0], vars);
      } else if (sk.sink === 'window.name') {
        taintedLabels = labelsOf(n.right, vars);
      } else if (sk.sink === 'xhr-send') {
        taintedLabels = labelsOf(n.arguments[0], vars);
      } else if (sk.sink === 'eval' || sk.sink === 'document.write') {
        taintedLabels = labelsOf(n.arguments[0], vars);
      } else if (sk.sink === 'console') {
        for (const a of n.arguments || []) for (const l of labelsOf(a, vars)) taintedLabels.add(l);
      } else if (sk.sink === 'localStorage' || sk.sink === 'sessionStorage') {
        taintedLabels = labelsOf(n.arguments[1], vars);
      } else if (sk.sink === 'window.open') {
        taintedLabels = labelsOf(n.arguments[0], vars);
      } else if (sk.sink === 'navigation') {
        if (n.type === 'CallExpression') taintedLabels = labelsOf(n.arguments[0], vars);
        else if (n.type === 'AssignmentExpression') taintedLabels = labelsOf(n.right, vars);
      } else if (sk.sink === 'innerHTML' || sk.sink === 'document.cookie') {
        taintedLabels = labelsOf(n.right, vars);
      }
      if (!taintedLabels.size) return;
      const line = locOf(n) ? locOf(n).start.line : null;
      const guard = line != null && guardLookup ? guardLookup(line) : null;
      const storageKey = (sk.sink === 'localStorage' || sk.sink === 'sessionStorage') && n.arguments[0] && n.arguments[0].type === 'StringLiteral' ? n.arguments[0].value : null;
      sinks.push({
        depth, kind: 'sink', sink: sk.sink, labels: [...taintedLabels],
        snippet: sinkDetail.slice(0, 160), via, location: locOf(n),
        targetOrigin, resolution: 'CONFIRMED',
        guardKind: guard ? guard.guardKind : null,
        validationLinked: guard ? guard.validationLinked : false,
        ...(sk.channel ? { channel: sk.channel } : {}),
        ...(sk.port ? { port: sk.port } : {}),
        ...(storageKey ? { storageKey } : {}),
        ...(referrerPolicy ? { referrerPolicy, referrerPolicySource } : {}),
      });
      hops.push({
        depth, kind: 'sink', sink: sk.sink, labels: [...taintedLabels],
        snippet: sinkDetail.slice(0, 160), via, location: locOf(n), resolution: 'CONFIRMED',
        ...(sk.channel ? { channel: sk.channel } : {}),
        ...(sk.port ? { port: sk.port } : {}),
        ...(storageKey ? { storageKey } : {}),
        ...(referrerPolicy ? { referrerPolicy, referrerPolicySource } : {}),
      });
    });
  }
  // Call-return taint at call sites: a call whose callee returns tainted
  // makes the receiving var tainted (second pass over the seed scope).
  // (Recorded as hops above; the receiving var is handled by the
  // assignment walk on the next queue pass when the callee was followed.)
  return { hops, sinks, taintedReturnOf };
}

function absoluteHostOf(node) {
  if (!node) return null;
  if (node.type === 'StringLiteral') {
    const m = node.value.match(/^https?:\/\/([^/'"?#]+)/);
    return m ? m[1] : null;
  }
  if (node.type === 'TemplateLiteral' && node.quasis.length) {
    const m = (node.quasis[0].value.cooked || '').match(/^https?:\/\/([^/'"?#]+)/);
    return m ? m[1] : null;
  }
  if (node.type === 'BinaryExpression' && node.operator === '+') return absoluteHostOf(node.left);
  return null;
}

// v10: collect per-file channel + Referrer-Policy facts for the tracer:
// BroadcastChannel vars (name -> channel), MessageChannel port vars
// (name -> {channelId, port}), and element referrerPolicy assignments
// (element var -> policy). The channelId is the `new MessageChannel()`
// site, so a port can be followed across files that import it.
// importedChannels (optional): { broadcastChannels, messagePorts } —
// channel facts for bindings IMPORTED from another module, resolved by
// the caller (analyzeProject pre-computes per-file channel ctx and the
// analyser merges the defining file's facts under the local name).
// Without them an imported port looks like a generic postMessage target.
function collectChannelCtx(ast, filePath, importedChannels) {
  const broadcastChannels = new Map();
  const messagePorts = new Map();
  const channelVars = new Map(); // varName -> channelId for `new MessageChannel()`
  const referrerPolicies = new Map();
  // v11: dynamic BroadcastChannel names. Channel names from variables
  // resolve through the const fixpoint (same rule as dynamicImport):
  // const CH = 'auth'; new BroadcastChannel(CH), a template literal
  // (`chan-${BASE}`) or a '+' concatenation now resolve to the channel
  // name instead of UNKNOWN. A name from a function parameter or any
  // other unresolvable expression still stays UNKNOWN — never guessed.
  const { resolveString } = require('./dynamicImport');
  const stringConsts = new Map();
  for (let round = 0; round < 5; round++) {
    let added = false;
    walk(ast, (n) => {
      if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier' && n.init && !stringConsts.has(n.id.name)) {
        const v = resolveString(n.init, stringConsts);
        if (typeof v === 'string') { stringConsts.set(n.id.name, v); added = true; }
      }
    });
    if (!added) break;
  }
  const channelNameOf = (node) => {
    if (!node) return null;
    return resolveString(node, stringConsts);
  };
  walk(ast, (n) => {
    if (n.type === 'VariableDeclarator' && n.init && n.init.type === 'NewExpression') {
      const cal = n.init.callee;
      if (cal && cal.type === 'Identifier' && cal.name === 'BroadcastChannel') {
        const ch = channelNameOf(n.init.arguments[0]);
        if (n.id.type === 'Identifier' && ch) broadcastChannels.set(n.id.name, ch);
      }
      if (cal && cal.type === 'Identifier' && cal.name === 'MessageChannel') {
        const line = n.loc ? n.loc.start.line : '?';
        const cid = `MessageChannel@${filePath}:${line}`;
        if (n.id.type === 'Identifier') channelVars.set(n.id.name, cid);
        if (n.id.type === 'ObjectPattern') {
          for (const pr of n.id.properties || []) {
            if (pr.type === 'ObjectProperty') {
              const key = propName(pr.key);
              if ((key === 'port1' || key === 'port2') && pr.value.type === 'Identifier') {
                messagePorts.set(pr.value.name, { channelId: cid, port: key });
              }
            }
          }
        }
        if (n.id.type === 'Identifier') {
          messagePorts.set(`${n.id.name}.port1`, { channelId: cid, port: 'port1' });
          messagePorts.set(`${n.id.name}.port2`, { channelId: cid, port: 'port2' });
        }
      }
    }
    // const port1 = ch.port1 — a named binding for one end of a channel
    // created elsewhere in the file (or exported for another file).
    if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier' && n.init && n.init.type === 'MemberExpression') {
      const obj = n.init.object;
      const prop = memberProp(n.init);
      if (obj && obj.type === 'Identifier' && (prop === 'port1' || prop === 'port2') && channelVars.has(obj.name)) {
        messagePorts.set(n.id.name, { channelId: channelVars.get(obj.name), port: prop });
      }
    }
    if (n.type === 'AssignmentExpression' && n.left && n.left.type === 'MemberExpression' &&
        memberProp(n.left) === 'referrerPolicy' && n.right && n.right.type === 'StringLiteral') {
      const obj = exprStr(n.left.object);
      if (obj) referrerPolicies.set(obj.split('.')[0], n.right.value);
    }
  });
  // Imported channel bindings: a name imported from another module
  // carries that module's channel facts (resolved by the caller).
  if (importedChannels) {
    for (const [name, ch] of (importedChannels.broadcastChannels || new Map())) {
      if (!broadcastChannels.has(name)) broadcastChannels.set(name, ch);
    }
    for (const [name, p] of (importedChannels.messagePorts || new Map())) {
      if (!messagePorts.has(name)) messagePorts.set(name, p);
    }
  }
  return { broadcastChannels, messagePorts, referrerPolicies };
}

// ---- leak classification (static) ----
// Network sinks (fetch / XHR / beacon / WebSocket): an absolute http(s)
// URL in the call text is third-party unless built from location.origin.
// Relative URL = same-origin. The host is PARTIALLY_RESOLVED — the
// analyst must confirm it is untrusted.
function classifyNetworkSink(sink, base, leakKind) {
  const text = sink.snippet || '';
  const abs = text.match(/['"](?:https?|wss?):\/\/([^/'"]+)/);
  if (abs) return { ...base, isLeak: true, kind: leakKind, resolution: 'PARTIALLY_RESOLVED', reason: `tainted value sent to absolute URL host ${abs[1]} — confirm the host is untrusted` };
  if (/location\.origin/.test(text)) return { ...base, isLeak: false, kind: 'same-origin-post', resolution: 'CONFIRMED', reason: 'tainted value sent to a same-origin URL (location.origin)' };
  return { ...base, isLeak: false, kind: 'same-origin-post', resolution: 'CONFIRMED', reason: 'tainted value sent to a relative URL — same-origin, not a leak' };
}

function classifySinkLeak({ sink, originAnalysis, content }) {
  const labels = sink.labels || [];
  const base = { labels, sink: sink.sink, snippet: sink.snippet, location: sink.location, targetOrigin: sink.targetOrigin || null, validationLinked: sink.validationLinked, guardKind: sink.guardKind };
  switch (sink.sink) {
    case 'postMessage': {
      const to = sink.targetOrigin || { classification: 'MISSING' };
      // URL echo (Semrush #314814, Detectify gadget 1): the payload IS
      // the page URL (location.href / window.name) — a distinct leak
      // kind from a token send, with a distinct fix (stop echoing URLs).
      if (to.classification === 'WILDCARD' && labels.some((l) => l === 'url' || l === 'window-name')) {
        return { ...base, isLeak: true, kind: 'url-echo-send', resolution: 'CONFIRMED', reason: 'tainted URL echoed with targetOrigin \'*\' (any opener can read it)' };
      }
      if (to.classification === 'WILDCARD') return { ...base, isLeak: true, kind: 'wildcard-send', resolution: 'CONFIRMED', reason: 'tainted value posted with targetOrigin \'*\'' };
      if (to.classification === 'DYNAMIC') return { ...base, isLeak: true, kind: 'untrusted-origin-send', resolution: 'PARTIALLY_RESOLVED', reason: `tainted value posted to a dynamic targetOrigin (${to.value}) — recipient unconfirmed` };
      if (to.classification === 'MISSING') return { ...base, isLeak: true, kind: 'untrusted-origin-send', resolution: 'PARTIALLY_RESOLVED', reason: 'tainted value posted with no targetOrigin argument' };
      // SAME_ORIGIN_EXPR / ECHO_ORIGIN / STATIC: addressed to a known
      // recipient — a sink, not a leak by itself.
      return { ...base, isLeak: false, kind: 'addressed-send', resolution: 'CONFIRMED', reason: `tainted value posted to ${to.classification} (${to.value || 'static origin'}) — addressed send, not a leak` };
    }
    case 'fetch':
    case 'xhr-send': {
      return classifyNetworkSink(sink, base, 'network-exfiltration');
    }
    case 'sendBeacon': {
      return classifyNetworkSink(sink, base, 'beacon-exfiltration');
    }
    case 'websocket': {
      return classifyNetworkSink(sink, base, 'websocket-exfiltration');
    }
    case 'subresource-url': {
      // Referer leak (RFC 9700 §4.2, Rockstar #787160): a credential in
      // a subresource URL is disclosed to that origin (and in the
      // Referer of further loads). Absolute URL = third-party unless
      // built from location.origin; relative = same-origin.
      const text = sink.snippet || '';
      const abs = text.match(/['"](?:https?|wss?):\/\/([^/'"]+)/);
      if (abs) return { ...base, isLeak: true, kind: 'referer-leak', resolution: 'PARTIALLY_RESOLVED', reason: `tainted value in a subresource URL to host ${abs[1]} — disclosed to that origin (Referer / request URL)` };
      if (/location\.origin/.test(text)) return { ...base, isLeak: false, kind: 'same-origin-subresource', resolution: 'CONFIRMED', reason: 'tainted value in a same-origin subresource URL (location.origin)' };
      return { ...base, isLeak: false, kind: 'same-origin-subresource', resolution: 'CONFIRMED', reason: 'tainted value in a relative subresource URL — same-origin, not a leak' };
    }
    case 'broadcast-channel':
      return { ...base, isLeak: true, kind: 'broadcast-channel-send', resolution: 'CONFIRMED', reason: `tainted value posted to BroadcastChannel '${sink.channel || '?'}' — readable by any same-origin context, not just the intended receiver` };
    case 'messagechannel':
      return { ...base, isLeak: false, kind: 'addressed-channel-send', resolution: 'CONFIRMED', reason: `tainted value posted to a specific MessageChannel port (${sink.port || '?'} of ${sink.channel || '?'}) — an addressed transfer hop, not a broadcast` };
    case 'window.name':
      return { ...base, isLeak: true, kind: 'window-name-leak', resolution: 'CONFIRMED', reason: 'tainted value written to window.name — readable by any same-origin window after navigation' };
    case 'clipboard':
      return { ...base, isLeak: true, kind: 'clipboard-leak', resolution: 'CONFIRMED', reason: 'tainted value written to the clipboard' };
    case 'localStorage':
    case 'sessionStorage':
      return { ...base, isLeak: true, kind: 'storage', resolution: 'CONFIRMED', reason: `tainted value persisted in ${sink.sink} — readable by any script on the origin` };
    case 'innerHTML':
    case 'document.write':
    case 'eval':
      return { ...base, isLeak: true, kind: 'dom-sink', resolution: 'CONFIRMED', reason: `tainted value reaches DOM sink ${sink.sink}` };
    case 'console':
      return { ...base, isLeak: true, kind: 'console', resolution: 'CONFIRMED', reason: 'tainted value written to console (logs / error reporting)' };
    case 'window.open':
    case 'navigation':
      return { ...base, isLeak: true, kind: 'navigation', resolution: 'CONFIRMED', reason: 'tainted value placed in a navigation URL (referer / history / logs)' };
    case 'document.cookie':
      return { ...base, isLeak: true, kind: 'cookie', resolution: 'CONFIRMED', reason: 'tainted value written to document.cookie' };
    default:
      return { ...base, isLeak: false, kind: 'sink-unknown', resolution: 'UNKNOWN', reason: 'unclassified sink' };
  }
}

// ---- v16: guard-aware sink classification ----
// A DOM sink (innerHTML / document.write / eval) inside a listener
// whose receipt is STRONGLY validated (exact origin, allowlist, URL
// component, anchored regex) and whose execution is gated by that
// validation (validationLinked) is not an attacker-reachable sink:
// only the trusted origin's messages can deliver the data, so
// attacker-controlled markup cannot reach it. It is reported as a
// `guarded-sink` NON-LEAK (still visible, with its guard evidence),
// never silently dropped. Four conditions keep it sound:
//   (1) the sink is validation-linked — the control-flow analysis
//       says it executes only after / inside the validation (the
//       polarity-aware linker, src/dataflow.js);
//   (2) the sink lies inside the listener's callback (location
//       containment, column-aware — a line-only match is not enough
//       on minified one-line code, where library and app code share
//       a line);
//   (3) the listener's origin state is strong (INDIRECT excluded —
//       helper strength unconfirmed; PARTIAL / HOSTNAME_ONLY
//       excluded — weak; REGEX only when anchored);
//   (4) the sink's tainted value is receipt-derived: the operand is
//       rooted at `<eventParam>.data`, or is a variable bound from
//       `<eventParam>.data` (destructuring / assignment hop), and the
//       operand mentions no other taint carrier (location, storage,
//       cookie, callback params, window.name). A guard does NOT
//       protect a value that came from the URL (taint fixture 28),
//       a weak validation (fixture 29), or a send target (fixture
//       30: a wildcard post inside a guarded listener stays a leak —
//       the guard gates receipt, not the recipient).
// Sinks other than DOM sinks are never suppressed: a receipt guard
// does not cure storage persistence, console logging, a network
// destination, or a send. Consequence, disclosed: taint fixture 05
// (guarded receipt + innerHTML of event.data.access_token, labelled
// LEAK since v6) reclassifies to guarded-sink — it is the same shape
// as the 337 residual FP, and the v6 label predates guard-aware
// classification. The sink is still flagged textually by the generic
// innerHTML locators (semsec / Bearer / ast-grep cross-check legs).
const STRONG_RECEIPT_STATES = new Set([
  'EXACT_ORIGIN_VALIDATION',
  'ALLOWLIST_VALIDATION',
  'URL_COMPONENT_VALIDATION',
]);
// Taint carriers other than the message receipt: a sink operand that
// mentions one of these is not receipt-only, and the receipt guard
// does not protect it.
const NON_RECEIPT_CARRIER_RES = [
  /\blocation\b/,
  /\bdocument\.URL\b/,
  /\bwindow\.name\b/,
  /\blocalStorage\b/,
  /\bsessionStorage\b/,
  /\bdocument\.cookie\b/,
  /\bURLSearchParams\b/,
  /\.get\s*\(/,
];

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// The listener whose callback AST contains the sink location
// (column-aware: a minified one-line file puts library code and app
// code on the same line, so a line-only match is not enough).
// Returns null when no listener callback contains the sink — the sink
// is then outside any listener and no receipt guard can protect it.
function listenerContainingSink(listeners, location) {
  if (!location || !location.start) return null;
  const pos = location.start;
  for (const l of listeners || []) {
    const cb = l._callbackNode;
    if (!cb || !cb.loc) continue;
    const s = cb.loc.start;
    const e = cb.loc.end;
    const afterStart = pos.line > s.line || (pos.line === s.line && pos.column >= s.column);
    const beforeEnd = pos.line < e.line || (pos.line === e.line && pos.column <= e.column);
    if (afterStart && beforeEnd) return l;
  }
  return null;
}

// Find an AssignmentExpression / CallExpression AST node by its start
// location (the sink location recorded by the tracer).
function findSinkNode(ast, location) {
  if (!ast || !location || !location.start) return null;
  let found = null;
  walk(ast, (n) => {
    if (found) return;
    if ((n.type === 'AssignmentExpression' || n.type === 'CallExpression') && n.loc &&
        n.loc.start.line === location.start.line && n.loc.start.column === location.start.column) {
      found = n;
    }
  });
  return found;
}

// Is the sink's tainted value receipt-derived — i.e. does it come from
// this listener's event.data and from nothing else? Direct reads
// (`event.data.code`, `event.data` wholesale) and variables bound
// from event.data (destructuring / assignment hops) count. Anything
// that also mentions a non-receipt carrier (location, storage,
// cookie, callback params, window.name) does not.
// Limitation, recorded: for a bare-identifier operand the check
// trusts the recorded hop binding; a variable bound from two sources
// in different branches is resolved by the tracer's first-binding
// rule, not re-proven here.
function sinkValueIsReceiptDerived({ ast, sink, listener, pathHops }) {
  const eventParam = listener && listener.eventParam;
  if (!eventParam) return { derived: false, reason: 'listener has no recorded event parameter' };
  const node = findSinkNode(ast, sink.location);
  if (!node) return { derived: false, reason: 'sink AST node not found by location' };
  const operand = node.type === 'AssignmentExpression' ? node.right : (node.arguments && node.arguments[0]);
  if (!operand) return { derived: false, reason: 'sink has no value operand' };
  const text = exprStr(operand);
  for (const re of NON_RECEIPT_CARRIER_RES) {
    if (re.test(text)) return { derived: false, reason: `sink operand also reads a non-receipt carrier (${re.source})` };
  }
  const receiptRead = new RegExp(`\\b${escapeRegExp(eventParam)}\\.data\\b`);
  if (receiptRead.test(text)) return { derived: true, reason: `sink operand reads ${eventParam}.data` };
  if (operand.type === 'Identifier') {
    const fromRe = new RegExp(`^\\s*${escapeRegExp(eventParam)}\\.data(\\.|$)`);
    const hop = (pathHops || []).find((h) => h.var === operand.name && h.from && fromRe.test(h.from));
    if (hop) return { derived: true, reason: `sink operand ${operand.name} is bound from ${eventParam}.data (${hop.kind} hop)` };
  }
  return { derived: false, reason: 'sink operand is not rooted at the listener event data' };
}

// Guard-aware classification for a DOM sink the classifier called a
// leak. Returns { guarded: true, reason } when the sink is a
// guarded-sink non-leak, { guarded: false, reason } otherwise.
function classifyGuardedSink({ sink, ast, analysis, originByListener, pathHops }) {
  if (!sink.validationLinked) return { guarded: false, reason: 'sink is not validation-linked (no guard gates it)' };
  const listener = listenerContainingSink((analysis && analysis.listeners) || [], sink.location);
  if (!listener) return { guarded: false, reason: 'sink is not inside any listener callback' };
  const oa = originByListener && originByListener.get(listener.id);
  const state = oa ? oa.state : 'UNKNOWN';
  let strong = STRONG_RECEIPT_STATES.has(state);
  if (state === 'REGEX_VALIDATION') {
    strong = (oa.regexes || []).some((r) => r.anchored);
  }
  if (!strong) return { guarded: false, reason: `containing listener origin state ${state} is not a strong receipt validation` };
  const derived = sinkValueIsReceiptDerived({ ast, sink, listener, pathHops });
  if (!derived.derived) return { guarded: false, reason: derived.reason };
  return { guarded: true, reason: `sink is gated by the listener's ${state} receipt validation (${sink.guardKind}) and its value is receipt-derived (${derived.reason}) — attacker-controlled markup cannot reach it` };
}

// ---- main static entry ----
// referrerPolicy (v10, optional): a page-level Referrer-Policy, e.g.
// from an HTML <meta name="referrer"> tag supplied by the caller
// (project/HTML analysis). Applies to Referer-header findings; a
// request-level or element-level policy in the JS wins over it.
function analyzeTaint({ ast, content, filePath = '<inline>', analysis = null, moduleContext = null, referrerPolicy = null } = {}) {
  const empty = { filePath, sources: [], hops: [], sinks: [], leaks: [], nonLeaks: [], graph: { nodes: [], edges: [] }, summary: { sources: 0, sinks: 0, leaks: 0 }, resolution: 'NOT_ANALYZED' };
  if (!ast) return { ...empty, resolution: 'UNKNOWN', note: 'no AST — taint not analysed' };
  const { sources, urlReadTexts } = findSources({ ast, content, analysis });
  // v10: resolve imported channel bindings from the project context —
  // `import { port1 } from './channel.js'` carries channel.js's port
  // facts under the local name, so an imported port is recognised as
  // a MessageChannel end (and an imported BroadcastChannel var as its
  // channel). Single-file analysis has no moduleContext: no resolution.
  let importedChannels = null;
  try {
    const byFile = moduleContext && moduleContext.channelCtxByFile;
    const imports = moduleContext && moduleContext.importsByFile && moduleContext.importsByFile.get(filePath);
    if (byFile && imports) {
      const bc = new Map();
      const mp = new Map();
      for (const [local, imp] of imports.entries()) {
        const def = byFile.get(imp.fromFile);
        if (!def) continue;
        if (def.broadcastChannels && def.broadcastChannels.has(imp.exportedName)) bc.set(local, def.broadcastChannels.get(imp.exportedName));
        if (def.messagePorts && def.messagePorts.has(imp.exportedName)) mp.set(local, def.messagePorts.get(imp.exportedName));
      }
      if (bc.size || mp.size) importedChannels = { broadcastChannels: bc, messagePorts: mp };
    }
  } catch { importedChannels = null; }
  const channelCtx = collectChannelCtx(ast, filePath, importedChannels);
  const fnMap = buildFunctionMap(ast, moduleContext);
  const originByListener = new Map(((analysis && analysis.originAnalyses) || []).map((o) => [o.listenerId, o]));
  // Guard lookup: sink line -> control-flow guard info (per listener).
  const guardEntries = [];
  for (const df of (analysis && analysis.dataflows) || []) {
    const cf = df.controlFlow;
    if (cf && cf.operations) for (const op of cf.operations) {
      if (op.location) guardEntries.push({ line: op.location.start.line, guardKind: op.guardKind, validationLinked: op.validationLinked, listenerId: df.listenerId });
    }
  }
  const guardLookup = (line) => guardEntries.find((g) => g.line === line) || null;

  const allHops = [];
  const allSinks = [];
  // Group sources by scope node; trace each scope once with all its seeds.
  const byScope = new Map();
  for (const s of sources) {
    const key = s.scopeNode;
    if (!byScope.has(key)) byScope.set(key, []);
    byScope.get(key).push(s);
  }
  for (const [scopeNode, scopeSources] of byScope.entries()) {
    const seedVars = new Map();
    const seedExprs = new Map();
    for (const s of scopeSources) {
      if (s.kind === 'message-receipt' && s.eventParam) {
        // event.data.<key> reads: seed the data expression itself.
        seedExprs.set(`${s.eventParam}.data`, new Set([...(seedExprs.get(`${s.eventParam}.data`) || []), s.label]));
        if (s.key) seedExprs.set(`${s.eventParam}.data.${s.key}`, new Set([s.label]));
      }
      if (s.kind === 'callback-param' || s.kind === 'token-response') {
        // The receiving var is found by the assignment walk: seed the
        // .get() / .<key> expression text so the assignment hop picks it up.
        if (s.seedExpr) seedExprs.set(s.seedExpr, new Set([s.label]));
      }
      if (s.kind === 'literal-token' && s.seedExpr) {
        // The object literal carrying the token value is itself tainted.
        const prev = seedExprs.get(s.seedExpr) || new Set();
        seedExprs.set(s.seedExpr, new Set([...prev, s.label]));
      }
      if (s.kind === 'url-location' || s.kind === 'window-name-read' || s.kind === 'cookie-read' || s.kind === 'storage-read') {
        // Dirty Dance sources: seed the read expression's text so any
        // variable derived from it (const u = location.href) is tainted.
        if (s.seedExpr) {
          const prev = seedExprs.get(s.seedExpr) || new Set();
          seedExprs.set(s.seedExpr, new Set([...prev, s.label]));
        }
      }
    }
    // Every distinct URL-read text in the file is seeded (a scope may
    // read both `location.href` and bare `location`).
    for (const text of urlReadTexts || []) {
      const prev = seedExprs.get(text) || new Set();
      seedExprs.set(text, new Set([...prev, 'url']));
    }
    // Seed vars: for message-receipt sources, the destructured/assigned
    // vars are discovered by the assignment walk via seedExprs. For
    // callback params, find `const x = params.get('code')` declarators in
    // this scope and seed x directly.
    walk(scopeNode, (n) => {
      if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier' && n.init) {
        for (const s of scopeSources) {
          if (s.kind === 'callback-param') {
            const initText = exprStr(n.init);
            if (initText.includes(`.get('${s.key}')`) || initText.includes(`.get("${s.key}")`)) {
              seedVars.set(n.id.name, new Set([s.label]));
            }
          }
          if (s.kind === 'token-response') {
            const initText = exprStr(n.init);
            if (initText.endsWith(`.${s.key}`) || initText.includes(`.${s.key}`)) {
              // const x = json.access_token
              seedVars.set(n.id.name, new Set([s.label]));
            }
          }
          if (s.kind === 'literal-token') {
            // const x = {token: '...'} — the object var is tainted.
            if (n.init.type === 'ObjectExpression') {
              const hasKey = (n.init.properties || []).some((p) => propName(p.key) === s.key);
              if (hasKey) seedVars.set(n.id.name, new Set([s.label]));
            }
          }
        }
      }
    });
    const traced = traceTaintFromSeed({ seedNode: scopeNode, seedVars, seedExprs, fnMap, content, filePath, guardLookup, channelCtx, pageReferrerPolicy: referrerPolicy });
    for (const h of traced.hops) allHops.push({ ...h, sourceLabels: scopeSources.map((s) => s.label), sourceKinds: scopeSources.map((s) => s.kind) });
    for (const sk of traced.sinks) allSinks.push({ ...sk, sourceLabels: scopeSources.map((s) => s.label) });
  }
  // Dedupe: the program-scope trace walks the whole program, including
  // nested callbacks, so a sink inside a callback is reached once per
  // scope that has a source — the same sink (same kind, location,
  // labels) is ONE leak, not one per seed scope.
  const dedupeKey = (x) => JSON.stringify([x.sink || x.kind, x.var || x.fn || '', x.location, x.labels || []]);
  const seenHops = new Set();
  const dedupedHops = [];
  for (const h of allHops) { const k = dedupeKey(h); if (!seenHops.has(k)) { seenHops.add(k); dedupedHops.push(h); } }
  allHops.length = 0; allHops.push(...dedupedHops);
  const seenSinks = new Set();
  const dedupedSinks = [];
  for (const s of allSinks) { const k = dedupeKey(s); if (!seenSinks.has(k)) { seenSinks.add(k); dedupedSinks.push(s); } }
  allSinks.length = 0; allSinks.push(...dedupedSinks);
  // Receipt leaks: listeners that read tainted keys with weak/no validation.
  const leaks = [];
  const nonLeaks = [];
  const receiptSources = sources.filter((s) => s.kind === 'message-receipt');
  const listenersWithTaint = new Set(receiptSources.map((s) => s.listenerId));
  for (const listenerId of listenersWithTaint) {
    const oa = originByListener.get(listenerId);
    const weak = isWeakReceipt(oa);
    const labels = [...new Set(receiptSources.filter((s) => s.listenerId === listenerId).map((s) => s.label))];
    const listener = ((analysis && analysis.listeners) || []).find((l) => l.id === listenerId);
    const entry = {
      labels, listenerId, file: filePath,
      // v15: listeners carry no top-level `location` — the anchor is
      // registration.location (the addEventListener call site), falling
      // back to callback.location. Before v15 this read
      // `listener.location`, which is always undefined, so EVERY
      // receipt leak had a null location (and could not be attributed
      // to app vs library code, or ordered against exchanges).
      location: listener ? (listener.location || (listener.registration && listener.registration.location) || (listener.callback && listener.callback.location) || null) : null,
      validation: { state: oa ? oa.state : 'UNKNOWN', validations: oa ? oa.validations.map((v) => v.kind) : [], reason: weak.reason },
    };
    if (weak.weak) {
      // Weak-but-present validation (hostname-only, partial, unanchored
      // regex) vs no validation at all — different leak kinds, different
      // fixes: the first needs a stronger check, the second needs one.
      const state = oa ? oa.state : 'UNKNOWN';
      const weakKind = (state === 'PARTIAL_VALIDATION' || state === 'HOSTNAME_ONLY_VALIDATION' || weak.reason.includes('unanchored'))
        ? 'weak-validation-receipt' : 'unguarded-listener-receipt';
      leaks.push({ ...entry, isLeak: true, kind: weakKind, resolution: 'CONFIRMED', reason: `tainted data received by a listener with ${weak.reason} — any origin can deliver it` });
    } else {
      nonLeaks.push({ ...entry, isLeak: false, kind: 'guarded-receipt', resolution: weak.unconfirmed ? 'PARTIALLY_RESOLVED' : 'CONFIRMED', reason: `tainted data received by a listener with ${weak.reason}` });
    }
  }
  // Sink leaks.
  for (const sk of allSinks) {
    const c = classifySinkLeak({ sink: sk, content });
    if (c.isLeak) {
      const path = allHops.filter((h) => h.labels && h.labels.some((l) => (sk.labels || []).includes(l)));
      // v16: guard-aware sink classification — a DOM sink gated by a
      // strong receipt validation, carrying receipt-derived data only,
      // is a guarded sink, not a leak (see classifyGuardedSink).
      if (c.kind === 'dom-sink') {
        const guarded = classifyGuardedSink({ sink: sk, ast, analysis, originByListener, pathHops: path });
        if (guarded.guarded) {
          nonLeaks.push({ ...c, isLeak: false, kind: 'guarded-sink', resolution: 'CONFIRMED', reason: guarded.reason, file: filePath, guardKind: sk.guardKind, validationLinked: sk.validationLinked });
          continue;
        }
      }
      leaks.push({ ...c, file: filePath, path });
    } else {
      nonLeaks.push({ ...c, file: filePath });
    }
  }
  // v10: Referer-header leaks. The credential is in the page URL (a
  // callback param, or the whole URL read), and the page loads a
  // third-party subresource / fetch with a CLEAN request URL — the
  // credential still leaves in the Referer header. A suppressing
  // Referrer-Policy (request init, element, or page meta) turns it into
  // a non-leak. A request already flagged as a tainted sink leak at the
  // same location is the stronger evidence and is not double-reported.
  {
    const credentialInUrl = sources.some((s) => s.kind === 'callback-param' && ['code', 'id_token', 'access_token', 'token'].includes(s.key)) ||
      sources.some((s) => s.kind === 'url-location');
    if (credentialInUrl) {
      const taintedLocs = new Set(allSinks.map((s) => s.location ? `${s.location.start.line}:${s.location.start.column}` : ''));
      const headerRequests = [];
      walk(ast, (n) => {
        if (n.type === 'CallExpression' && n.callee) {
          const cal = n.callee;
          const isFetch = (cal.type === 'Identifier' && cal.name === 'fetch') ||
            (cal.type === 'MemberExpression' && memberProp(cal) === 'fetch');
          if (isFetch && n.arguments[0]) {
            const host = absoluteHostOf(n.arguments[0]);
            if (host) {
              let policy = referrerPolicy || null;
              let policySource = referrerPolicy ? 'meta' : null;
              if (n.arguments[1] && n.arguments[1].type === 'ObjectExpression') {
                for (const p of n.arguments[1].properties || []) {
                  if (propName(p.key) === 'referrerPolicy' && p.value && p.value.type === 'StringLiteral') {
                    policy = p.value.value; policySource = 'fetch-init';
                  }
                }
              }
              headerRequests.push({ kind: 'fetch', host, location: locOf(n), policy, policySource });
            }
          }
          if (cal.type === 'MemberExpression' && memberProp(cal) === 'setAttribute' &&
              n.arguments[0] && n.arguments[0].type === 'StringLiteral' &&
              (n.arguments[0].value === 'src' || n.arguments[0].value === 'href') && n.arguments[1]) {
            const host = absoluteHostOf(n.arguments[1]);
            if (host) {
              const elVar = exprStr(cal.object).split('.')[0];
              const policy = channelCtx.referrerPolicies.get(elVar) || referrerPolicy || null;
              const policySource = channelCtx.referrerPolicies.has(elVar) ? 'element-policy' : (referrerPolicy ? 'meta' : null);
              headerRequests.push({ kind: 'subresource-url', host, location: locOf(n), policy, policySource });
            }
          }
        }
        if (n.type === 'AssignmentExpression' && n.left && n.left.type === 'MemberExpression') {
          const prop = memberProp(n.left);
          if ((prop === 'src' || prop === 'href') && !/^location$/.test(exprStr(n.left.object))) {
            const host = absoluteHostOf(n.right);
            if (host) {
              const elVar = exprStr(n.left.object).split('.')[0];
              const policy = channelCtx.referrerPolicies.get(elVar) || referrerPolicy || null;
              const policySource = channelCtx.referrerPolicies.has(elVar) ? 'element-policy' : (referrerPolicy ? 'meta' : null);
              headerRequests.push({ kind: 'subresource-url', host, location: locOf(n), policy, policySource });
            }
          }
        }
      });
      for (const req of headerRequests) {
        const locKey = req.location ? `${req.location.start.line}:${req.location.start.column}` : '';
        if (taintedLocs.has(locKey)) continue;
        const labels = [...new Set(sources.filter((s) => s.kind === 'callback-param' || s.kind === 'url-location').map((s) => s.label))];
        if (req.policy && referrerPolicySuppresses(req.policy)) {
          nonLeaks.push({
            isLeak: false, kind: 'referer-suppressed', labels, file: filePath, sink: req.kind,
            location: req.location, resolution: 'CONFIRMED',
            reason: `credential-bearing page URL would be sent as Referer to ${req.host}, but Referrer-Policy '${req.policy}' (${req.policySource}) suppresses the full URL cross-site`,
            referrerPolicy: req.policy, referrerPolicySource: req.policySource, via: 'referer-header',
          });
        } else {
          leaks.push({
            isLeak: true, kind: 'referer-leak', labels, file: filePath, sink: req.kind,
            location: req.location, resolution: 'PARTIALLY_RESOLVED',
            reason: `credential-bearing page URL is sent as the Referer header to ${req.host} — confirm the host is untrusted (request URL itself is clean; the leak is the header)`,
            via: 'referer-header',
          });
        }
      }
    }
  }
  // Taint graph: source -> hops -> sink, plus leak nodes.
  const graph = { nodes: [], edges: [] };
  sources.forEach((s, i) => graph.nodes.push({ id: `taint-source:${i}`, kind: 'source', label: s.label, sourceKind: s.kind, location: s.location, detail: s.detail }));
  allHops.forEach((h, i) => graph.nodes.push({ id: `taint-hop:${i}`, kind: 'hop', hopKind: h.kind, labels: h.labels, location: h.location }));
  allSinks.forEach((s, i) => graph.nodes.push({ id: `taint-sink:${i}`, kind: 'sink', sink: s.sink, labels: s.labels, location: s.location }));
  leaks.forEach((l, i) => graph.nodes.push({ id: `taint-leak:${i}`, kind: 'leak', leakKind: l.kind, labels: l.labels, location: l.location }));
  // Edges: chain sources -> hops -> sinks in recorded order (evidence
  // order, not invented order); leaks attach to their sink hop.
  for (let i = 0; i < allHops.length; i++) {
    const from = i === 0 ? 'taint-source:0' : `taint-hop:${i - 1}`;
    if (sources.length) graph.edges.push({ from, to: `taint-hop:${i}`, kind: 'TAINT_FLOWS' });
  }
  allSinks.forEach((s, i) => {
    const lastHop = allHops.length ? `taint-hop:${allHops.length - 1}` : (sources.length ? 'taint-source:0' : null);
    if (lastHop) graph.edges.push({ from: lastHop, to: `taint-sink:${i}`, kind: 'TAINT_REACHES_SINK' });
  });
  leaks.forEach((l, i) => {
    const sinkIdx = allSinks.findIndex((s) => s.sink === l.sink && JSON.stringify(s.labels) === JSON.stringify(l.labels));
    if (sinkIdx >= 0) graph.edges.push({ from: `taint-sink:${sinkIdx}`, to: `taint-leak:${i}`, kind: 'SINK_IS_LEAK' });
    else if (l.kind === 'unguarded-listener-receipt' || l.kind === 'weak-validation-receipt') {
      graph.edges.push({ from: 'taint-source:0', to: `taint-leak:${i}`, kind: 'RECEIPT_IS_LEAK' });
    }
  });
  // Sanitisers: credential scrubbed from the URL before any gadget can
  // run (history.replaceState/pushState to a clean literal URL) — the
  // Dirty Dance fix (RFC 9700 §4.2.4, Rosén). Recorded whenever the
  // pattern is present; it only matters on a credential-bearing page,
  // which the lifecycle / dance-break matrix confirms at runtime.
  const sanitisers = [];
  walk(ast, (n) => {
    if (n.type !== 'CallExpression' || !n.callee || n.callee.type !== 'MemberExpression') return;
    const prop = memberProp(n.callee);
    if (prop !== 'replaceState' && prop !== 'pushState') return;
    if (!/^history$/.test(exprStr(n.callee.object))) return;
    const urlArg = n.arguments[2];
    if (urlArg && urlArg.type === 'StringLiteral' && !/[?#]/.test(urlArg.value)) {
      sanitisers.push({ kind: 'url-scrub', method: prop, location: locOf(n), detail: `credential scrubbed from URL via history.${prop} to a clean URL before gadgets run` });
    }
  });
  const summary = { sources: sources.length, hops: allHops.length, sinks: allSinks.length, leaks: leaks.length, sanitisers: sanitisers.length };
  // Strip AST node refs (scopeNode) — the result must stay JSON-serializable.
  const cleanSources = sources.map((s) => {
    const { scopeNode, ...rest } = s;
    return rest;
  });
  return {
    filePath, sources: cleanSources, hops: allHops, sinks: allSinks, leaks, nonLeaks, sanitisers,
    graph, summary,
    resolution: sources.length ? 'EXACTLY_RESOLVED' : 'NOT_OBSERVED',
    note: sources.length
      ? `${sources.length} taint source(s), ${allSinks.length} tainted sink(s), ${leaks.length} leak(s)`
      : 'no taint source found in this file',
  };
}

// ---- runtime leak detection (from a taint timeline) ----
function detectRuntimeLeaks({ timeline = [], staticScan = null } = {}) {
  const leaks = [];
  const events = Array.isArray(timeline) ? timeline : [];
  const originStateOf = (frameUrl) => {
    if (!staticScan) return null;
    let pathname = '';
    try { pathname = new URL(frameUrl).pathname; } catch { return null; }
    const file = pathname.replace(/^\/+/, '');
    const l = (staticScan.listeners || []).find((x) => {
      const lf = String(x.file || '').split('#')[0];
      return lf === file || lf.endsWith(`/${file}`) || file.endsWith(lf);
    });
    if (!l) return null;
    return (staticScan.originAnalyses || []).find((o) => o.listenerId === l.id) || null;
  };
  for (const e of events) {
    const labels = e.taint || [];
    if (!labels.length) continue;
    if (e.kind === 'send') {
      // URL echo (Semrush #314814, Detectify gadget 1): the payload IS
      // the page URL — a distinct kind from a token send.
      const isUrlEcho = labels.some((l) => l === 'url' || l === 'window-name');
      if (e.targetOrigin === '*') {
        leaks.push({ kind: isUrlEcho ? 'url-echo-send' : 'wildcard-send', labels, source: 'runtime-send', location: e.frameUrl, at: e.at, tMs: e.tMs, seq: e.seq, reason: isUrlEcho ? `tainted URL (${labels.join(',')}) echoed with targetOrigin '*'` : `tainted value (${labels.join(',')}) posted with targetOrigin '*'`, resolution: 'CONFIRMED', event: { kind: e.kind, targetOrigin: e.targetOrigin, keys: (e.data && e.data.keys) || [] } });
      } else if (e.targetOrigin && e.targetOrigin !== '*' && e.frameUrl) {
        let origin = null;
        try { origin = new URL(e.frameUrl).origin; } catch { /* ignore */ }
        if (origin && e.targetOrigin !== origin) {
          leaks.push({ kind: 'untrusted-origin-send', labels, source: 'runtime-send', location: e.frameUrl, at: e.at, tMs: e.tMs, seq: e.seq, reason: `tainted value (${labels.join(',')}) posted to ${e.targetOrigin}, not the page origin ${origin}`, resolution: 'PARTIALLY_RESOLVED', event: { kind: e.kind, targetOrigin: e.targetOrigin, keys: (e.data && e.data.keys) || [] } });
        }
      }
    }
    if (e.kind === 'invoke') {
      const oa = originStateOf(e.frameUrl || e.url);
      const weak = isWeakReceipt(oa);
      if (weak.weak) {
        const state = oa ? oa.state : 'UNKNOWN';
        const kind = (state === 'PARTIAL_VALIDATION' || state === 'HOSTNAME_ONLY_VALIDATION' || weak.reason.includes('unanchored'))
          ? 'weak-validation-receipt' : 'unguarded-listener-receipt';
        leaks.push({ kind, labels, source: 'runtime-receipt', location: e.frameUrl || e.url, at: e.at, tMs: e.tMs, seq: e.seq, reason: `tainted value (${labels.join(',')}) received by a listener with ${weak.reason}`, resolution: oa ? 'CONFIRMED' : 'PARTIALLY_RESOLVED', validation: oa ? { state: oa.state, validations: (oa.validations || []).map((v) => v.kind) } : null, event: { kind: e.kind, origin: e.origin, keys: (e.data && e.data.keys) || [] } });
      }
    }
    if (e.kind === 'taint-sink') {
      const sinkKind = e.sinkKind || 'unknown-sink';
      // Network-ish sinks are leaks only to a third-party origin; the
      // host is PARTIALLY_RESOLVED (analyst confirms it is untrusted).
      // window.name / clipboard are leaks by construction.
      const networkish = { fetch: 'network-exfiltration', xhr: 'network-exfiltration', sendBeacon: 'beacon-exfiltration', websocket: 'websocket-exfiltration', 'subresource-url': 'referer-leak' };
      if (networkish[sinkKind]) {
        if (e.thirdParty) {
          leaks.push({ kind: networkish[sinkKind], labels, source: 'runtime-sink', location: e.frameUrl || e.url, at: e.at, tMs: e.tMs, seq: e.seq, reason: `tainted value (${labels.join(',')}) reached runtime sink ${sinkKind} (third-party)`, resolution: 'PARTIALLY_RESOLVED', event: { kind: e.kind, sinkKind, url: e.url || null } });
        }
      } else {
        const leakKind = sinkKind === 'window.name' ? 'window-name-leak' : sinkKind === 'clipboard' ? 'clipboard-leak' : sinkKind;
        leaks.push({ kind: leakKind, labels, source: 'runtime-sink', location: e.frameUrl || e.url, at: e.at, tMs: e.tMs, seq: e.seq, reason: `tainted value (${labels.join(',')}) reached runtime sink ${sinkKind}${e.thirdParty ? ' (third-party)' : ''}`, resolution: 'CONFIRMED', event: { kind: e.kind, sinkKind, url: e.url || null } });
      }
    }
  }
  return leaks;
}

// ---- stitching: static taint + runtime timeline into one graph ----
function stitchTaint({ staticTaint = null, timeline = [], staticScan = null } = {}) {
  const events = Array.isArray(timeline) ? timeline : [];
  const nodes = [];
  const edges = [];
  const gaps = [];
  const staticLeaks = (staticTaint && staticTaint.leaks) || [];
  const staticSinks = (staticTaint && staticTaint.sinks) || [];
  const runtimeLeaks = detectRuntimeLeaks({ timeline, staticScan });
  // Match runtime sends to static sends: same file (frame pathname) +
  // overlapping data keys.
  const staticSenders = ((staticScan && staticScan.senders) || []);
  const fileOf = (frameUrl) => {
    try { return new URL(frameUrl).pathname.replace(/^\/+/, ''); } catch { return ''; }
  };
  for (const e of events.filter((x) => x.kind === 'send')) {
    const file = fileOf(e.frameUrl || e.url || '');
    const keys = (e.data && e.data.keys) || [];
    const match = staticSenders.find((s) => {
      const sf = String(s.file || '').split('#')[0];
      if (!(sf === file || sf.endsWith(`/${file}`) || file.endsWith(sf))) return false;
      const expr = (s.data && s.data.expression) || '';
      return keys.some((k) => expr.includes(k));
    });
    if (match) {
      nodes.push({ id: `stitch-send:${e.seq}`, kind: 'stitched-send', runtimeSeq: e.seq, staticSenderId: match.id, labels: e.taint || [], file });
      edges.push({ from: `stitch-send:${e.seq}`, to: `static-sender:${match.id}`, kind: 'RUNTIME_SEND_MATCHES_STATIC' });
    } else {
      gaps.push({ kind: 'unmatched-runtime-send', seq: e.seq, file, keys, detail: 'runtime send has no matching static sender — static analysis missed it or the send is dynamic' });
    }
  }
  for (const e of events.filter((x) => x.kind === 'invoke')) {
    const file = fileOf(e.frameUrl || e.url || '');
    const listeners = (staticScan && staticScan.listeners) || [];
    const match = listeners.find((l) => {
      const lf = String(l.file || '').split('#')[0];
      return lf === file || lf.endsWith(`/${file}`) || file.endsWith(lf);
    });
    if (match) {
      nodes.push({ id: `stitch-invoke:${e.seq}`, kind: 'stitched-receipt', runtimeSeq: e.seq, staticListenerId: match.id, labels: e.taint || [], file });
      edges.push({ from: `stitch-invoke:${e.seq}`, to: `static-listener:${match.id}`, kind: 'RUNTIME_RECEIPT_MATCHES_STATIC' });
    } else {
      gaps.push({ kind: 'unmatched-runtime-receipt', seq: e.seq, file, detail: 'runtime receipt has no matching static listener' });
    }
  }
  // Static leaks with no runtime evidence are gaps, not contradictions.
  // Kind names differ slightly between engines (static 'storage' vs
  // runtime 'localStorage'/'sessionStorage'; static 'window-name-leak'
  // vs runtime sink 'window.name') — normalise before comparing.
  // Labels: the static `url` label is COARSE (the whole URL), the runtime
  // labels are the concrete credentials inside it ([code, state]) — a
  // static leak with a `url` label matches any runtime leak of the same
  // kind, because it is the same URL observed with finer labels.
  const normaliseKind = (k) => {
    if (k === 'localStorage' || k === 'sessionStorage') return 'storage';
    if (k === 'window.name') return 'window-name-leak';
    if (k === 'clipboard') return 'clipboard-leak';
    if (k === 'sendBeacon') return 'beacon-exfiltration';
    if (k === 'websocket') return 'websocket-exfiltration';
    if (k === 'subresource-url') return 'referer-leak';
    return k;
  };
  const labelsMatch = (a, b) => {
    if (JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())) return true;
    return a.includes('url') || b.includes('url');
  };
  for (const l of staticLeaks) {
    const observed = runtimeLeaks.some((r) => normaliseKind(r.kind) === normaliseKind(l.kind) && labelsMatch(r.labels || [], l.labels || []));
    if (!observed) gaps.push({ kind: 'static-leak-unobserved', leakKind: l.kind, labels: l.labels, detail: 'static leak has no matching runtime observation in this session — unobserved, not disproven' });
  }
  return {
    nodes, edges, gaps,
    staticLeaks, runtimeLeaks,
    summary: { stitchedSends: nodes.filter((n) => n.kind === 'stitched-send').length, stitchedReceipts: nodes.filter((n) => n.kind === 'stitched-receipt').length, gaps: gaps.length, staticLeaks: staticLeaks.length, runtimeLeaks: runtimeLeaks.length },
  };
}

module.exports = {
  TAINT_KEYS, PROFILE_FIELDS, labelForKey, isTaintKey, isWeakReceipt,
  analyzeTaint, classifySinkLeak, classifyGuardedSink, sinkValueIsReceiptDerived,
  listenerContainingSink, classifyTargetOriginNode, sinkOfNode,
  detectRuntimeLeaks, stitchTaint, findSources, traceTaintFromSeed,
  collectChannelCtx, isSanitiserCall, referrerPolicySuppresses, absoluteHostOf,
};
