'use strict';
// v10 — server round-trip correlation.
//
// Correlate the client-side credential with the server-side token
// exchange. Statically: a fetch/XHR POST to a token endpoint carrying
// the `code` (in body or query) is a token-exchange sink, modelled as a
// lifecycle stage after the callback. The client leak + server exchange
// are stitched into ONE finding:
//   * if the code leaks BEFORE the exchange completes, the exchange is
//     compromised — the finding states the ordering with evidence for
//     both halves (same-file: line order, CONFIRMED; cross-file: the
//     leak sits in a callback/popup page, which runs before the app
//     page exchanges, PARTIALLY_RESOLVED);
//   * if the code is consumed exactly once by the exchange and the
//     resulting session is set with HttpOnly + Secure + SameSite cookie
//     flags (static Set-Cookie analysis or runtime response headers),
//     that is recorded as positive defence evidence, not just the
//     absence of a hole.
// A code POSTed twice, or exchanged with no session cookie, is
// 'unverified' with the reason named — never upgraded to defended.
//
// Deterministic AST is the authority; the neural ranker never decides
// an exchange finding. No real tokens, no live sites: the demo server's
// /token endpoint returns synthetic values only, and bodies are never
// logged (the tracer records POST metadata + response headers only).
const { locOf, snippetOf } = require('./parser');
const { exprStr } = require('./discovery');
const { walk } = require('./dataflow');

// URL shapes that are token endpoints. A POST to any of these is a
// token-exchange candidate; it only counts when it carries the code.
const TOKEN_ENDPOINT_RE = /\/token(\b|[?/#]|$)|oauth2\/token|auth\/token|exchange-code/i;

function isTokenEndpointUrl(urlText) {
  return !!urlText && TOKEN_ENDPOINT_RE.test(urlText);
}

// File-level string consts, so a const TOKEN_URL = 'https://.../token'
// still resolves (single pass, consts only — no fixpoint needed here;
// dynamicImport.js already does the deep version).
function collectStringConsts(ast) {
  const consts = new Map();
  walk(ast, (n) => {
    if (n.type === 'VariableDeclarator' && n.id && n.id.type === 'Identifier' && n.init && n.init.type === 'StringLiteral') {
      consts.set(n.id.name, n.init.value);
    }
  });
  return consts;
}

function resolveUrlText(node, consts) {
  if (!node) return '';
  if (node.type === 'StringLiteral') return node.value;
  if (node.type === 'TemplateLiteral') {
    // Literal prefix + interpolated parts: keep the literal parts and
    // mark interpolations so a `?code=${code}` query is still visible.
    let out = '';
    for (let i = 0; i < node.quasis.length; i++) {
      out += node.quasis[i].value.cooked || '';
      if (i < node.expressions.length) out += `\${${exprStr(node.expressions[i])}}`;
    }
    return out;
  }
  if (node.type === 'Identifier' && consts.has(node.name)) return consts.get(node.name);
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    return resolveUrlText(node.left, consts) + resolveUrlText(node.right, consts);
  }
  if (node.type === 'MemberExpression') return exprStr(node);
  return exprStr(node);
}

// Code-carrying expressions from the taint result: variable names that
// hold a 'code' label, plus seed expression texts (params.get('code'),
// event.data.code, json.code). An exchange body/query carries the code
// when its text mentions one of them.
function codeCarriers(taint) {
  const vars = new Set();
  const seedExprs = new Set();
  if (!taint) return { vars, seedExprs };
  for (const s of taint.sources || []) {
    if (s.label === 'code' && s.seedExpr) seedExprs.add(s.seedExpr);
  }
  for (const h of taint.hops || []) {
    if ((h.labels || []).includes('code') && h.var) vars.add(h.var);
    if ((h.labels || []).includes('code') && h.fn) vars.add(h.fn);
  }
  return { vars, seedExprs };
}

// Vars that receive the code, derived from the AST itself: a variable
// seeded DIRECTLY from a code source (`const code = params.get('code')`)
// records no hop (the seed already holds it), so the hop set alone
// misses it. Match declarators/assignments against the seed texts,
// plus destructuring of event.data / a token-response object.
function codeVarsFromAst(ast, carriers) {
  const vars = new Set(carriers.vars);
  const isCodeSeed = (text) => {
    if (!text) return false;
    for (const seed of carriers.seedExprs) if (text === seed || text.includes(seed)) return true;
    return /\.get\(\s*['"]code['"]\s*\)/.test(text);
  };
  const boundNames = (pat, out = []) => {
    if (!pat) return out;
    if (pat.type === 'Identifier') out.push(pat.name);
    else if (pat.type === 'ObjectPattern') for (const pr of pat.properties || []) boundNames(pr.value || pr.argument, out);
    else if (pat.type === 'ArrayPattern') for (const el of pat.elements || []) boundNames(el, out);
    else if (pat.type === 'RestElement') boundNames(pat.argument, out);
    else if (pat.type === 'AssignmentPattern') boundNames(pat.left, out);
    return out;
  };
  walk(ast, (n) => {
    if (n.type === 'VariableDeclarator' && n.init) {
      const initText = exprStr(n.init);
      if (isCodeSeed(initText)) {
        for (const b of boundNames(n.id)) vars.add(b);
      } else if (n.id.type === 'ObjectPattern' && (/\.data$/.test(initText) || /\.json\s*\(/.test(initText))) {
        for (const b of boundNames(n.id)) if (b === 'code') vars.add(b);
      } else if (n.init.type === 'MemberExpression') {
        const prop = n.init.property && (n.init.property.name || n.init.property.value);
        if (prop === 'code' && (/\.data$/.test(exprStr(n.init.object)) || /\.json/.test(initText))) {
          for (const b of boundNames(n.id)) vars.add(b);
        }
      }
    }
    if (n.type === 'AssignmentExpression' && n.left && n.left.type === 'Identifier' && n.right) {
      if (isCodeSeed(exprStr(n.right))) vars.add(n.left.name);
    }
  });
  return vars;
}

function exprCarriesCode(node, carriers) {
  if (!node) return false;
  const text = exprStr(node);
  for (const seed of carriers.seedExprs) {
    if (seed && text.includes(seed)) return true;
  }
  for (const v of carriers.vars) {
    if (new RegExp(`\\b${v}\\b`).test(text)) return true;
  }
  // Inline `params.get('code')` / `.get("code")` in the body.
  if (/\.get\(\s*['"]code['"]\s*\)/.test(text)) return true;
  return false;
}

function urlCarriesCodeInQuery(urlText, carriers) {
  if (!urlText) return false;
  // ?code=<interpolated code var> or ?code=<seed expr>
  if (!/[?&]code=/.test(urlText)) return false;
  for (const v of carriers.vars) {
    if (new RegExp(`\\b${v}\\b`).test(urlText)) return true;
  }
  for (const seed of carriers.seedExprs) {
    if (urlText.includes(seed)) return true;
  }
  // A literal `?code=SYNTHETIC...` in a URL is itself a code in the
  // query (synthetic/demo pattern).
  if (/[?&]code=[A-Za-z0-9_\-]{4,}/.test(urlText)) return true;
  return false;
}

function methodOf(initNode) {
  if (!initNode || initNode.type !== 'ObjectExpression') return 'GET';
  for (const p of initNode.properties || []) {
    if (p.type !== 'ObjectProperty') continue;
    const key = p.key && (p.key.name || p.key.value);
    if (key === 'method' && p.value && p.value.type === 'StringLiteral') return p.value.value.toUpperCase();
  }
  return 'GET';
}

function bodyOf(initNode) {
  if (!initNode || initNode.type !== 'ObjectExpression') return null;
  for (const p of initNode.properties || []) {
    if (p.type !== 'ObjectProperty') continue;
    const key = p.key && (p.key.name || p.key.value);
    if (key === 'body') return p.value;
  }
  return null;
}

// Body-shape token-exchange recognition (v11): a POST whose body
// carries the code AND a grant_type=authorization_code is a token
// exchange even when the URL has no '/token' in it — the exchange is
// recognised by body shape, not just by URL pattern. Evidence is
// recorded as discovery 'body-shape' (vs 'url-pattern') with
// resolution PARTIALLY_RESOLVED: the URL alone does not name a token
// endpoint, so the analyst confirms the endpoint. A body with a
// grant_type but NO code (e.g. client_credentials) is NOT an exchange
// of the code, and a body with the code but a different grant_type
// (e.g. refresh_token) is not an authorization_code exchange either.
function bodyHasAuthCodeGrant(bodyNode, carriers) {
  if (!bodyNode) return false;
  if (!exprCarriesCode(bodyNode, carriers)) return false;
  const text = exprStr(bodyNode);
  if (!/grant_type/.test(text)) return false;
  if (!/authorization_code/.test(text)) return false;
  return true;
}

function analyseExchangeBodyShape({ ast, content, filePath = '<inline>', taint = null } = {}) {
  const carriers = codeCarriers(taint);
  carriers.vars = codeVarsFromAst(ast, carriers);
  const found = [];
  if (!ast) return found;
  walk(ast, (n) => {
    if (n.type !== 'CallExpression' || !n.callee) return;
    const cal = n.callee;
    const isFetch = (cal.type === 'Identifier' && cal.name === 'fetch') ||
      (cal.type === 'MemberExpression' && ((cal.property && cal.property.name === 'fetch') || (cal.property && cal.property.value === 'fetch')));
    if (!isFetch || !n.arguments[0]) return;
    const consts = collectStringConsts(ast);
    const urlText = resolveUrlText(n.arguments[0], consts);
    if (isTokenEndpointUrl(urlText)) return; // already found by URL pattern
    const init = n.arguments[1];
    if (methodOf(init) !== 'POST') return;
    const body = bodyOf(init);
    if (!bodyHasAuthCodeGrant(body, carriers)) return;
    found.push({
      kind: 'token-exchange', transport: 'fetch', file: filePath,
      location: locOf(n), snippet: snippetOf(content, n, 200),
      url: urlText, method: 'POST', codeIn: 'body', carriesCode: true,
      resolution: 'PARTIALLY_RESOLVED', discovery: 'body-shape',
      evidence: 'body carries the code and grant_type=authorization_code; URL does not name a token endpoint — confirm the endpoint',
    });
  });
  // XHR: xhr.open('POST', url); xhr.send(body) with a grant body.
  const opens = new Map();
  walk(ast, (n) => {
    if (n.type !== 'CallExpression' || !n.callee || n.callee.type !== 'MemberExpression') return;
    const prop = n.callee.property && (n.callee.property.name || n.callee.property.value);
    const recv = n.callee.object && n.callee.object.type === 'Identifier' ? n.callee.object.name : null;
    if (!recv) return;
    if (prop === 'open' && n.arguments[0] && n.arguments[0].type === 'StringLiteral') {
      const consts = collectStringConsts(ast);
      const urlText = n.arguments[1] ? resolveUrlText(n.arguments[1], consts) : '';
      opens.set(recv, { url: urlText, method: n.arguments[0].value.toUpperCase(), location: locOf(n) });
    }
    if (prop === 'send') {
      const open = opens.get(recv);
      if (!open || open.method !== 'POST' || isTokenEndpointUrl(open.url)) return;
      const body = n.arguments[0] || null;
      if (!bodyHasAuthCodeGrant(body, carriers)) return;
      found.push({
        kind: 'token-exchange', transport: 'xhr', file: filePath,
        location: open.location, snippet: snippetOf(content, n, 200),
        url: open.url, method: 'POST', codeIn: 'body', carriesCode: true,
        resolution: 'PARTIALLY_RESOLVED', discovery: 'body-shape',
        evidence: 'body carries the code and grant_type=authorization_code; URL does not name a token endpoint — confirm the endpoint',
      });
    }
  });
  return found;
}

// Find token exchanges in one file: fetch POSTs + XHR POSTs to a token
// endpoint that carry the code. Returns { exchanges, posts } — posts is
// every token-endpoint POST (carrying the code or not), exchanges the
// code-carrying subset.
function analyseExchange({ ast, content, filePath = '<inline>', taint = null } = {}) {
  const exchanges = [];
  const posts = [];
  if (!ast) return { filePath, exchanges, posts, exchangeCount: 0, resolution: 'UNKNOWN', note: 'no AST' };
  const consts = collectStringConsts(ast);
  const carriers = codeCarriers(taint);
  carriers.vars = codeVarsFromAst(ast, carriers);
  const pushPost = (entry) => {
    if (!entry.discovery) entry.discovery = 'url-pattern';
    posts.push(entry);
    if (entry.carriesCode) exchanges.push(entry);
  };
  // fetch(url, { method, body })
  walk(ast, (n) => {
    if (n.type !== 'CallExpression' || !n.callee) return;
    const cal = n.callee;
    const isFetch = (cal.type === 'Identifier' && cal.name === 'fetch') ||
      (cal.type === 'MemberExpression' && ((cal.property && cal.property.name === 'fetch') || (cal.property && cal.property.value === 'fetch')));
    if (!isFetch || !n.arguments[0]) return;
    const urlText = resolveUrlText(n.arguments[0], consts);
    if (!isTokenEndpointUrl(urlText)) return;
    const init = n.arguments[1];
    const method = methodOf(init);
    if (method !== 'POST') return;
    const body = bodyOf(init);
    const codeInBody = exprCarriesCode(body, carriers);
    const codeInQuery = urlCarriesCodeInQuery(urlText, carriers);
    const codeIn = codeInBody && codeInQuery ? 'both' : codeInBody ? 'body' : codeInQuery ? 'query' : 'none';
    pushPost({
      kind: 'token-exchange', transport: 'fetch', file: filePath,
      location: locOf(n), snippet: snippetOf(content, n, 200),
      url: urlText, method, codeIn, carriesCode: codeIn !== 'none',
      resolution: codeIn !== 'none' ? 'CONFIRMED' : 'PARTIALLY_RESOLVED',
    });
  });
  // XHR: xhr.open('POST', url); xhr.send(body) — paired by receiver var.
  const opens = new Map(); // varName -> { url, method, location }
  walk(ast, (n) => {
    if (n.type !== 'CallExpression' || !n.callee || n.callee.type !== 'MemberExpression') return;
    const prop = n.callee.property && (n.callee.property.name || n.callee.property.value);
    const recv = n.callee.object && n.callee.object.type === 'Identifier' ? n.callee.object.name : null;
    if (!recv) return;
    if (prop === 'open' && n.arguments[0] && n.arguments[0].type === 'StringLiteral') {
      const method = n.arguments[0].value.toUpperCase();
      const urlText = n.arguments[1] ? resolveUrlText(n.arguments[1], consts) : '';
      opens.set(recv, { url: urlText, method, location: locOf(n) });
    }
    if (prop === 'send') {
      const open = opens.get(recv);
      if (!open || open.method !== 'POST' || !isTokenEndpointUrl(open.url)) return;
      const body = n.arguments[0] || null;
      const codeInBody = exprCarriesCode(body, carriers);
      const codeInQuery = urlCarriesCodeInQuery(open.url, carriers);
      const codeIn = codeInBody && codeInQuery ? 'both' : codeInBody ? 'body' : codeInQuery ? 'query' : 'none';
      pushPost({
        kind: 'token-exchange', transport: 'xhr', file: filePath,
        location: open.location, snippet: snippetOf(content, n, 200),
        url: open.url, method: 'POST', codeIn, carriesCode: codeIn !== 'none',
        resolution: codeIn !== 'none' ? 'CONFIRMED' : 'PARTIALLY_RESOLVED',
      });
    }
  });
  // v11: body-shape discovery — a POST whose body carries the code
  // and grant_type=authorization_code, at a URL that does not name a
  // token endpoint. Found separately so it can never double-count a
  // URL-pattern exchange (analyseExchangeBodyShape skips those URLs).
  const bodyShape = analyseExchangeBodyShape({ ast, content, filePath, taint });
  for (const ex of bodyShape) exchanges.push(ex);
  const allUrlPattern = exchanges.length > 0 && exchanges.every((e) => e.discovery !== 'body-shape');
  return {
    filePath, exchanges, posts,
    exchangeCount: exchanges.length,
    resolution: exchanges.length ? (allUrlPattern ? 'EXACTLY_RESOLVED' : 'PARTIALLY_RESOLVED') : 'NOT_OBSERVED',
    note: exchanges.length
      ? `${exchanges.length} code-carrying token exchange(s) in ${filePath}${bodyShape.length ? ` (${bodyShape.length} by body shape — confirm the endpoint)` : ''}`
      : 'no code-carrying token exchange in this file',
  };
}

// ---- static Set-Cookie analysis ----
// Parse one Set-Cookie header value (or an Express res.cookie options
// object) into { name, httpOnly, secure, sameSite }.
function parseSetCookieValue(value) {
  if (typeof value !== 'string') return null;
  const parts = value.split(';').map((p) => p.trim());
  const name = parts[0].split('=')[0] || null;
  let httpOnly = false, secure = false, sameSite = null;
  for (const p of parts.slice(1)) {
    const low = p.toLowerCase();
    if (low === 'httponly') httpOnly = true;
    else if (low === 'secure') secure = true;
    else if (low.startsWith('samesite=')) sameSite = p.split('=')[1].trim();
  }
  return { name, httpOnly, secure, sameSite };
}

function cookieFlagsComplete(c) {
  return !!c && c.httpOnly === true && c.secure === true && !!c.sameSite;
}

// Find session-cookie settings in server-side code:
//   res.setHeader('Set-Cookie', 'name=v; HttpOnly; Secure; SameSite=Lax')
//   res.cookie('name', value, { httpOnly: true, secure: true, sameSite: 'lax' })
// A document.cookie assignment is recorded too — it can never be
// HttpOnly (JS-set cookies are readable by JS by construction).
function analyseSessionCookies({ ast, content, filePath = '<inline>' } = {}) {
  const cookies = [];
  if (!ast) return { filePath, cookies, sessionCookie: null, resolution: 'UNKNOWN' };
  walk(ast, (n) => {
    if (n.type === 'CallExpression' && n.callee && n.callee.type === 'MemberExpression') {
      const prop = n.callee.property && (n.callee.property.name || n.callee.property.value);
      const args = n.arguments || [];
      if (prop === 'setHeader' && args[0] && args[0].type === 'StringLiteral' &&
          args[0].value.toLowerCase() === 'set-cookie') {
        const values = [];
        if (args[1] && args[1].type === 'StringLiteral') values.push(args[1].value);
        else if (args[1] && args[1].type === 'ArrayExpression') {
          for (const el of args[1].elements || []) if (el && el.type === 'StringLiteral') values.push(el.value);
        }
        for (const v of values) {
          const parsed = parseSetCookieValue(v);
          if (parsed) cookies.push({ ...parsed, source: 'setHeader', location: locOf(n), flagsComplete: cookieFlagsComplete(parsed) });
        }
      }
      // res.writeHead(200, { 'Set-Cookie': 'name=v; HttpOnly; ...' }) —
      // the demo server's shape (Node http, no Express).
      if (prop === 'writeHead' && args[1] && args[1].type === 'ObjectExpression') {
        for (const p of args[1].properties || []) {
          if (p.type !== 'ObjectProperty') continue;
          const key = p.key && (p.key.name || p.key.value);
          if (key && String(key).toLowerCase() === 'set-cookie' && p.value && p.value.type === 'StringLiteral') {
            const parsed = parseSetCookieValue(p.value.value);
            if (parsed) cookies.push({ ...parsed, source: 'writeHead', location: locOf(n), flagsComplete: cookieFlagsComplete(parsed) });
          }
        }
      }
      if (prop === 'cookie' && args[0] && args[0].type === 'StringLiteral') {
        const name = args[0].value;
        const opts = args[2] && args[2].type === 'ObjectExpression' ? args[2] : null;
        let httpOnly = false, secure = false, sameSite = null;
        if (opts) {
          for (const p of opts.properties || []) {
            if (p.type !== 'ObjectProperty') continue;
            const key = p.key && (p.key.name || p.key.value);
            if (key === 'httpOnly' && p.value.type === 'BooleanLiteral') httpOnly = p.value.value;
            if (key === 'secure' && p.value.type === 'BooleanLiteral') secure = p.value.value;
            if (key === 'sameSite' && p.value.type === 'StringLiteral') sameSite = p.value.value;
          }
        }
        cookies.push({ name, httpOnly, secure, sameSite, source: 'res.cookie', location: locOf(n), flagsComplete: cookieFlagsComplete({ httpOnly, secure, sameSite }) });
      }
    }
    if (n.type === 'AssignmentExpression' && n.left && n.left.type === 'MemberExpression') {
      const left = exprStr(n.left);
      if (left === 'document.cookie' && n.right && n.right.type === 'StringLiteral') {
        const parsed = parseSetCookieValue(n.right.value);
        if (parsed) {
          cookies.push({ ...parsed, httpOnly: false, source: 'document.cookie', location: locOf(n), flagsComplete: false, note: 'JS-set cookies are never HttpOnly' });
        }
      }
    }
  });
  const sessionCookie = cookies.find((c) => /session|auth|sid/i.test(c.name || '')) || cookies[0] || null;
  return { filePath, cookies, sessionCookie, resolution: cookies.length ? 'EXACTLY_RESOLVED' : 'NOT_OBSERVED' };
}

// Runtime: parse Set-Cookie flags off network-post timeline events.
// Each event carries setCookie (the response header, or null).
function sessionFromRuntime({ timeline = [] } = {}) {
  const cookies = [];
  for (const e of timeline || []) {
    if (e.kind !== 'network-post' || !e.setCookie) continue;
    const parsed = parseSetCookieValue(e.setCookie);
    if (parsed) cookies.push({ ...parsed, source: 'runtime-response-header', url: e.url, at: e.at, flagsComplete: cookieFlagsComplete(parsed) });
  }
  const sessionCookie = cookies.find((c) => /session|auth|sid/i.test(c.name || '')) || cookies[0] || null;
  return { cookies, sessionCookie, observed: cookies.length > 0 };
}

// ---- correlation: one stitched finding per exchange ----
// leaks: taint leaks with label 'code' (static, {file, location, kind})
//   or runtime leaks ({at, labels}).
// Ordering: same file + leak line < exchange line is CONFIRMED
// (the leak precedes the exchange in the code); a leak in a callback
// page while the exchange is in another file is PARTIALLY_RESOLVED
// (callback stage runs before the exchange stage by flow order).
// sessionCookie: { httpOnly, secure, sameSite } or null.
function correlateExchange({ exchanges = [], leaks = [], sessionCookie = null, callbackFiles = [] } = {}) {
  const findings = [];
  const codeLeaks = (leaks || []).filter((l) => (l.labels || []).includes('code'));
  for (const ex of exchanges) {
    const exLine = ex.location ? ex.location.start.line : null;
    const exCol = ex.location ? ex.location.start.column : null;
    const posBefore = (a, b) => {
      if (a.line == null || b.line == null) return null;
      if (a.line !== b.line) return a.line < b.line;
      return (a.column || 0) < (b.column || 0);
    };
    const before = [];
    for (const leak of codeLeaks) {
      if (leak.file && ex.file && leak.file === ex.file && leak.location && exLine != null) {
        if (posBefore(leak.location.start, { line: exLine, column: exCol })) before.push({ ...leak, ordering: 'leak-before-exchange', orderingResolution: 'CONFIRMED' });
        else before.push({ ...leak, ordering: 'leak-after-exchange', orderingResolution: 'CONFIRMED' });
      } else if (leak.file && ex.file && leak.file !== ex.file) {
        const leakIsCallback = (callbackFiles || []).includes(leak.file);
        before.push({
          ...leak,
          ordering: leakIsCallback ? 'leak-in-callback-stage-before-exchange' : 'leak-in-other-file-before-exchange-unknown-order',
          orderingResolution: leakIsCallback ? 'PARTIALLY_RESOLVED' : 'UNKNOWN',
        });
      } else {
        before.push({ ...leak, ordering: 'unknown-order', orderingResolution: 'UNKNOWN' });
      }
    }
    const compromising = before.filter((b) => b.ordering === 'leak-before-exchange' || b.ordering === 'leak-in-callback-stage-before-exchange');
    const singleUse = exchanges.length === 1;
    const defended = compromising.length === 0 && singleUse && cookieFlagsComplete(sessionCookie);
    const reasons = [];
    if (compromising.length) reasons.push(`${compromising.length} code leak(s) precede this exchange`);
    if (!singleUse) reasons.push(`code is consumed by ${exchanges.length} exchanges, not exactly once`);
    if (!sessionCookie) reasons.push('no session cookie observed');
    else if (!cookieFlagsComplete(sessionCookie)) {
      const missing = [];
      if (!sessionCookie.httpOnly) missing.push('HttpOnly');
      if (!sessionCookie.secure) missing.push('Secure');
      if (!sessionCookie.sameSite) missing.push('SameSite');
      reasons.push(`session cookie '${sessionCookie.name || '?'}' is missing ${missing.join(', ')}`);
    }
    if (defended) {
      findings.push({
        kind: 'exchange-defended', verdict: 'defended', exchange: ex,
        resolution: 'CONFIRMED',
        reason: 'code consumed exactly once by the exchange, no code leak precedes it, and the session cookie carries HttpOnly + Secure + SameSite — positive defence evidence',
        sessionCookie: { name: sessionCookie.name, httpOnly: sessionCookie.httpOnly, secure: sessionCookie.secure, sameSite: sessionCookie.sameSite },
      });
    } else if (compromising.length) {
      findings.push({
        kind: 'exchange-compromised', verdict: 'compromised', exchange: ex,
        leaksBefore: compromising, resolution: 'CONFIRMED',
        reason: `the code leaks before the exchange completes, so the exchange is compromised: ${compromising.map((b) => `${b.kind} (${b.ordering})`).join('; ')}`,
      });
    } else {
      findings.push({
        kind: 'exchange-unverified', verdict: 'unverified', exchange: ex,
        resolution: 'PARTIALLY_RESOLVED',
        reason: `exchange not proven compromised and not proven defended: ${reasons.join('; ') || 'no evidence either way'}`,
      });
    }
  }
  const verdict = findings.some((f) => f.verdict === 'compromised') ? 'compromised'
    : findings.length && findings.every((f) => f.verdict === 'defended') ? 'defended' : 'unverified';
  return { exchanges, findings, verdict, exchangeCount: exchanges.length };
}

module.exports = {
  TOKEN_ENDPOINT_RE, isTokenEndpointUrl, analyseExchange, analyseExchangeBodyShape, analyseSessionCookies,
  parseSetCookieValue, cookieFlagsComplete, sessionFromRuntime, correlateExchange,
};
