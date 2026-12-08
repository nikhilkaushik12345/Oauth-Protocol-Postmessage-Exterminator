'use strict';
// v9 — framework abstractions beyond v5: React Router loaders/actions,
// Next.js App Router server actions / route handlers / searchParams props,
// SDK event buses that forward MessageEvents, and framework lifecycle
// registration/removal. Deterministic AST facts only — this module labels
// structure; it never decides a finding. The deterministic analyser
// (discovery / origin / callback / taint) consumes these labels.
//
// Every record carries a location + snippet, never a fabricated value.
// A form this module does not recognise is simply absent from the output,
// never guessed.
const traverse = require('@babel/traverse').default;
const generate = require('@babel/generator').default;
const { locOf, snippetOf } = require('./parser');

function exprStr(node) {
  try { return generate(node).code; } catch { return ''; }
}

// OAuth callback parameter names this platform tracks as credential
// carriers. Anything else a loader reads is not a callback param.
const OAUTH_PARAMS = new Set(['code', 'state', 'error', 'error_description', 'error_uri', 'id_token', 'access_token', 'nonce', 'token']);
const EMIT_METHODS = new Set(['emit', 'publish', 'dispatch', 'trigger', 'broadcast']);
const SUBSCRIBE_METHODS = new Set(['on', 'once', 'subscribe', 'addListener']);
const EFFECT_HOOKS = new Set(['useEffect', 'useLayoutEffect', 'useInsertionEffect']);

function analyseFramework({ ast, content }) {
  const loaders = []; // React Router loader() / action()
  const serverActions = []; // 'use server' functions handling the callback
  const routeHandlers = []; // Next.js GET/POST route handlers that redirect
  const searchParamsProps = []; // Page({ searchParams }) reads
  const useSearchParamsReads = [];
  const useLoaderDataReads = [];
  const navigateStateCalls = [];
  const busForwards = []; // emit() calls (matched to a real listener by discovery)
  const busSubscriptions = []; // on()/subscribe() calls (attributed by discovery)
  const lifecycleRemovals = []; // removeEventListener('message', handler)
  const params = []; // callback params found through framework routes
  const seenParam = new Set();
  const addParam = (name, via, node) => {
    if (!OAUTH_PARAMS.has(name)) return;
    const k = `${name}|${via}`;
    if (seenParam.has(k)) return;
    seenParam.add(k);
    params.push({ name, via, location: locOf(node), snippet: snippetOf(content, node, 150) });
  };

  // Variables that ARE a searchParams object, and where they came from.
  // name -> 'useSearchParams' | 'loader-request' | 'url-search-params' | 'form-data'
  const spVars = new Map();
  const loaderDataVars = new Map(); // name -> 'useLoaderData'
  const navigateVars = new Set(); // names bound from useNavigate()

  const fileHasUseServer = (() => {
    // Babel stores a file-level directive in Program.directives; a
    // leading 'use server' ExpressionStatement is the fallback shape.
    const prog = ast && ast.program;
    if (!prog) return false;
    if (Array.isArray(prog.directives) && prog.directives.some((d) => d.value && d.value.value === 'use server')) return true;
    const body = prog.body;
    return Array.isArray(body) && body.length > 0 && body[0].type === 'ExpressionStatement' &&
      body[0].expression && body[0].expression.type === 'StringLiteral' && body[0].expression.value === 'use server';
  })();
  const fnHasUseServer = (fnNode) => {
    // Babel stores a function directive in BlockStatement.directives.
    const block = fnNode && fnNode.body;
    if (!block) return false;
    if (Array.isArray(block.directives) && block.directives.some((d) => d.value && d.value.value === 'use server')) return true;
    const body = block.body;
    return Array.isArray(body) && body.length > 0 && body[0].type === 'ExpressionStatement' &&
      body[0].expression && body[0].expression.type === 'StringLiteral' && body[0].expression.value === 'use server';
  };
  const isSearchParamsObj = (node) => {
    if (!node) return false;
    if (node.type === 'Identifier') return spVars.has(node.name);
    if (node.type === 'MemberExpression') {
      const p = node.property && (node.property.name || node.property.value);
      if (p === 'searchParams') return true;
    }
    if (node.type === 'NewExpression' && node.callee && node.callee.name === 'URLSearchParams') return true;
    if (node.type === 'CallExpression' && node.callee && node.callee.type === 'Identifier' && node.callee.name === 'useSearchParams') return true;
    return false;
  };

  traverse(ast, {
    VariableDeclarator(p) {
      const n = p.node;
      if (!n.id || !n.init) return;
      const init = n.init;
      const initStr = exprStr(init);
      // const params = new URL(request.url).searchParams
      // const params = new URLSearchParams(location.search)
      if (init.type === 'NewExpression' && init.callee && init.callee.name === 'URLSearchParams') {
        if (n.id.type === 'Identifier') spVars.set(n.id.name, 'url-search-params');
      } else if (init.type === 'MemberExpression' && (init.property.name === 'searchParams' || init.property.value === 'searchParams')) {
        if (n.id.type === 'Identifier') spVars.set(n.id.name, /request\.url/.test(initStr) ? 'loader-request' : 'url-search-params');
      }
      // const [searchParams] = useSearchParams()
      // const searchParams = useSearchParams()[0]
      if (init.type === 'CallExpression' && init.callee && init.callee.type === 'Identifier' && init.callee.name === 'useSearchParams') {
        if (n.id.type === 'ArrayPattern') {
          const first = n.id.elements && n.id.elements[0];
          if (first && first.type === 'Identifier') spVars.set(first.name, 'useSearchParams');
        }
      }
      if (init.type === 'MemberExpression' && init.object && init.object.type === 'CallExpression' &&
          init.object.callee && init.object.callee.type === 'Identifier' && init.object.callee.name === 'useSearchParams') {
        if (n.id.type === 'Identifier') spVars.set(n.id.name, 'useSearchParams');
      }
      // const data = useLoaderData() / const { code } = useLoaderData()
      if (init.type === 'CallExpression' && init.callee && init.callee.type === 'Identifier' && init.callee.name === 'useLoaderData') {
        if (n.id.type === 'Identifier') loaderDataVars.set(n.id.name, 'useLoaderData');
        if (n.id.type === 'ObjectPattern') {
          for (const prop of n.id.properties || []) {
            if (prop.type !== 'ObjectProperty') continue;
            const key = prop.key && (prop.key.name || prop.key.value);
            if (key && OAUTH_PARAMS.has(key)) {
              useLoaderDataReads.push({ key, via: 'useLoaderData-destructure', location: locOf(n), snippet: snippetOf(content, n, 150) });
              addParam(key, 'useLoaderData', n);
            }
          }
        }
      }
      // const navigate = useNavigate()
      if (init.type === 'CallExpression' && init.callee && init.callee.type === 'Identifier' && init.callee.name === 'useNavigate') {
        if (n.id.type === 'Identifier') navigateVars.add(n.id.name);
      }
      // const formData = await request.formData()
      if (init.type === 'AwaitExpression' && init.argument && init.argument.type === 'CallExpression' &&
          init.argument.callee && init.argument.callee.type === 'MemberExpression' &&
          (init.argument.callee.property.name === 'formData' || init.argument.callee.property.value === 'formData')) {
        if (n.id.type === 'Identifier') spVars.set(n.id.name, 'form-data');
      }
    },
    // React Router loader/action + Next.js route handler / server action /
    // searchParams-props page: all are function declarations (usually
    // exported) whose name or parameter shape identifies the role.
    FunctionDeclaration(p) {
      const n = p.node;
      // v10: anonymous declarations are recorded too (name null) — a
      // minified/anonymised server action or structural loader has no
      // name, and the role comes from its directive/shape, not its name.
      recordFunctionRole(n, p);
    },
    FunctionExpression(p) {
      const parent = p.parentPath;
      const varName = parent && parent.isVariableDeclarator() && parent.node.id && parent.node.id.type === 'Identifier'
        ? parent.node.id.name : null;
      recordFunctionRole(p.node, p, varName);
    },
    ArrowFunctionExpression(p) {
      // const loader = async ({ request }) => {...} is a VariableDeclarator
      // whose init is this arrow; record it under the variable name.
      const parent = p.parentPath;
      if (parent && parent.isVariableDeclarator() && parent.node.id && parent.node.id.type === 'Identifier') {
        recordFunctionRole(p.node, p, parent.node.id.name);
      }
      // { loader: async ({ request }) => {...} } — a route-object
      // loader/action, or { GET: async (req) => {...} } route handler.
      // v10: minified bundles keep the property key ('loader') even
      // when the function itself is anonymous.
      if (parent && parent.isObjectProperty() && parent.node.key) {
        const key = parent.node.key.name || parent.node.key.value;
        if (key) recordFunctionRole(p.node, p, key);
      }
    },
    ObjectMethod(p) {
      // ({ loader({ request }) {...} }) — an object-method route role.
      const key = p.node.key && (p.node.key.name || p.node.key.value);
      if (key) recordFunctionRole(p.node, p, key);
    },
    CallExpression(p) {
      const n = p.node;
      const cal = n.callee;
      if (!cal) return;
      // .get('code') on a searchParams / formData object.
      if (cal.type === 'MemberExpression' && (cal.property.name === 'get' || cal.property.value === 'get')) {
        const arg = n.arguments[0];
        if (arg && arg.type === 'StringLiteral' && isSearchParamsObj(cal.object)) {
          const via = spVars.get(cal.object.name) || 'searchParams';
          if (via === 'useSearchParams') {
            useSearchParamsReads.push({ key: arg.value, via, location: locOf(n), snippet: snippetOf(content, n, 150) });
          }
          addParam(arg.value, via, n);
        }
      }
      // navigate('/path', { state: { code, ... } })
      if (cal.type === 'Identifier' && (cal.name === 'navigate' || navigateVars.has(cal.name))) {
        const opts = n.arguments[1];
        if (opts && opts.type === 'ObjectExpression') {
          const stateProp = (opts.properties || []).find((pr) => pr.type === 'ObjectProperty' && (pr.key.name === 'state' || pr.key.value === 'state'));
          if (stateProp) {
            const keys = [];
            if (stateProp.value && stateProp.value.type === 'ObjectExpression') {
              for (const pr of stateProp.value.properties || []) {
                if (pr.type === 'ObjectProperty') keys.push(pr.key.name || pr.key.value);
              }
            } else if (stateProp.value && stateProp.value.type === 'Identifier') {
              keys.push(`<${stateProp.value.name}>`);
            }
            navigateStateCalls.push({
              to: n.arguments[0] ? exprStr(n.arguments[0]) : '',
              stateKeys: keys,
              carriesCode: keys.includes('code'),
              carriesState: keys.includes('state'),
              location: locOf(n), snippet: snippetOf(content, n, 200),
            });
          }
        }
      }
      // Bus emit: bus.emit('channel', event | event.data)
      if (cal.type === 'MemberExpression' && cal.property &&
          EMIT_METHODS.has(cal.property.name || cal.property.value)) {
        const chan = n.arguments[0];
        const arg = n.arguments[1];
        if (chan && chan.type === 'StringLiteral' && arg) {
          let enc = null;
          try {
            const fnParent = p.getFunctionParent();
            if (fnParent && fnParent.node) enc = { start: fnParent.node.start, end: fnParent.node.end };
          } catch { enc = null; }
          busForwards.push({
            bus: exprStr(cal.object), channel: chan.value, argExpr: exprStr(arg),
            location: locOf(n), snippet: snippetOf(content, n, 200),
            enclosingFn: enc, callNode: n,
          });
        }
      }
      // Bus subscribe: bus.on('channel', handler)
      if (cal.type === 'MemberExpression' && cal.property &&
          SUBSCRIBE_METHODS.has(cal.property.name || cal.property.value)) {
        const chan = n.arguments[0];
        const handler = n.arguments[1];
        if (chan && chan.type === 'StringLiteral' && handler) {
          busSubscriptions.push({
            bus: exprStr(cal.object), channel: chan.value, handlerExpr: exprStr(handler),
            location: locOf(n), snippet: snippetOf(content, n, 200),
            callNode: n, handlerNode: handler,
          });
        }
      }
      // removeEventListener('message', handler) — lifecycle removal.
      if (cal.type === 'MemberExpression' && (cal.property.name === 'removeEventListener' || cal.property.value === 'removeEventListener')) {
        const first = n.arguments[0];
        const handler = n.arguments[1];
        if (first && first.type === 'StringLiteral' && first.value === 'message' && handler) {
          lifecycleRemovals.push({
            handlerExpr: exprStr(handler), context: removalContext(p),
            location: locOf(n), snippet: snippetOf(content, n, 200),
            handlerNode: handler, callNode: n,
          });
        }
      }
    },
    // Member reads off a useLoaderData() value or a searchParams prop:
    // data.code, searchParams.state, loaderData.id_token.
    MemberExpression(p) {
      const n = p.node;
      const prop = n.property && (n.property.name || n.property.value);
      if (!prop || !OAUTH_PARAMS.has(prop)) return;
      if (n.object && n.object.type === 'Identifier') {
        if (loaderDataVars.has(n.object.name)) {
          useLoaderDataReads.push({ key: prop, via: 'useLoaderData-member', location: locOf(n), snippet: snippetOf(content, n, 150) });
          addParam(prop, 'useLoaderData', n);
        }
      }
    },
  });

  // SearchParams/formData variables declared INSIDE a function body.
  // The main traversal populates spVars in source order, but
  // recordFunctionRole walks a body on FunctionDeclaration enter — before
  // the body's declarators have been visited — so role functions collect
  // their own locals first and check .get() against the union.
  function localSpVars(fnNode) {
    const out = new Set();
    const walk = (node) => {
      if (!node || typeof node.type !== 'string') return;
      if (node.type === 'VariableDeclarator' && node.id && node.id.type === 'Identifier' && node.init) {
        const init = node.init;
        if (init.type === 'NewExpression' && init.callee && init.callee.name === 'URLSearchParams') out.add(node.id.name);
        else if (init.type === 'MemberExpression' && (init.property.name === 'searchParams' || init.property.value === 'searchParams')) out.add(node.id.name);
        else if (init.type === 'AwaitExpression' && init.argument && init.argument.type === 'CallExpression' &&
            init.argument.callee && init.argument.callee.type === 'MemberExpression' &&
            (init.argument.callee.property.name === 'formData' || init.argument.callee.property.value === 'formData')) out.add(node.id.name);
      }
      if (node.type === 'VariableDeclarator' && node.id && node.id.type === 'ArrayPattern' && node.init &&
          node.init.type === 'CallExpression' && node.init.callee && node.init.callee.type === 'Identifier' &&
          node.init.callee.name === 'useSearchParams') {
        const first = node.id.elements && node.id.elements[0];
        if (first && first.type === 'Identifier') out.add(first.name);
      }
      for (const k of Object.keys(node)) {
        if (k === 'loc' || k === 'start' || k === 'end') continue;
        const v = node[k];
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v.type === 'string') walk(v);
      }
    };
    walk(fnNode.body);
    return out;
  }
  function getCallsIn(fnNode, localVars, extraGetObjects) {
    const found = [];
    const walk = (node) => {
      if (!node || typeof node.type !== 'string') return;
      if (node.type === 'CallExpression' && node.callee && node.callee.type === 'MemberExpression' &&
          (node.callee.property.name === 'get' || node.callee.property.value === 'get') &&
          node.arguments[0] && node.arguments[0].type === 'StringLiteral' &&
          (isSearchParamsObj(node.callee.object) || (node.callee.object.type === 'Identifier' && localVars.has(node.callee.object.name)) ||
           (node.callee.object.type === 'Identifier' && extraGetObjects && extraGetObjects.has(node.callee.object.name)))) {
        found.push({ name: node.arguments[0].value, node });
      }
      for (const k of Object.keys(node)) {
        if (k === 'loc' || k === 'start' || k === 'end') continue;
        const v = node[k];
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v.type === 'string') walk(v);
      }
    };
    walk(fnNode.body);
    return found;
  }

  function recordFunctionRole(fnNode, pathNode, overrideName) {
    const name = overrideName || (fnNode.id && fnNode.id.name) || null;
    const params = fnNode.params || [];
    const first = params[0];
    const destructured = first && first.type === 'ObjectPattern'
      ? (first.properties || []).filter((pr) => pr.type === 'ObjectProperty').map((pr) => pr.key.name || pr.key.value)
      : [];
    const hasRequest = destructured.includes('request') || (first && first.type === 'Identifier' && first.name === 'request');
    const hasSearchParamsProp = destructured.includes('searchParams');
    const isServerAction = fnHasUseServer(fnNode) || (fileHasUseServer && name);
    const bodyText = exprStr(fnNode.body || fnNode);
    const locals = localSpVars(fnNode);
    // v10: the local name bound to `request` — minification renames it
    // ({request: e} -> e), so `request.url` never appears literally.
    // The alias is the name-independent signal for the structural roles.
    let requestAlias = null;
    if (first && first.type === 'Identifier' && first.name === 'request') requestAlias = 'request';
    else if (first && first.type === 'ObjectPattern') {
      for (const pr of first.properties || []) {
        if (pr.type === 'ObjectProperty' && (pr.key.name === 'request' || pr.key.value === 'request')) {
          requestAlias = pr.value && pr.value.type === 'Identifier' ? pr.value.name : 'request';
        }
      }
    }
    const readsRequestUrl = requestAlias
      ? new RegExp(`\\b${requestAlias}\\.url\\b`).test(bodyText)
      : /request\.url/.test(bodyText);
    const oauthReads = () => {
      const out = [];
      for (const g of getCallsIn(fnNode, locals)) {
        if (OAUTH_PARAMS.has(g.name)) out.push(g.name);
      }
      return [...new Set(out)];
    };
    // React Router loader / action: named loader|action, reads request.url
    // search params (or formData for actions).
    if ((name === 'loader' || name === 'action') && hasRequest) {
      const readParams = [];
      for (const g of getCallsIn(fnNode, locals)) {
        readParams.push(g.name);
        addParam(g.name, name, g.node);
      }
      loaders.push({
        kind: name, name, basis: 'name', params: [...new Set(readParams)],
        readsRequestUrl: /request\.url/.test(bodyText),
        location: locOf(fnNode), snippet: snippetOf(content, fnNode, 200),
      });
      return;
    }
    // Next.js server action: 'use server' directive + reads a callback
    // param (formData.get / searchParams.get) or a token-ish value.
    // v10: the directive is the role signal, not the name — an anonymous
    // function with a function-level directive is a server action too
    // (basis 'directive'); a file-level directive still needs a name,
    // or every function in the file would be claimed.
    if (isServerAction && (name || fnHasUseServer(fnNode))) {
      const readParams = [];
      // A server action's first parameter IS the formData object
      // (handleCallback(formData) { formData.get('code') }) — a .get() on
      // it is a callback-param read even though no local declares it.
      const formParam = first && first.type === 'Identifier' ? new Set([first.name]) : null;
      for (const g of getCallsIn(fnNode, locals, formParam)) {
        if (!OAUTH_PARAMS.has(g.name)) continue;
        readParams.push(g.name);
        addParam(g.name, 'server-action', g.node);
      }
      serverActions.push({
        name, params: [...new Set(readParams)], basis: 'directive',
        directive: fileHasUseServer ? 'file-level' : 'function-level',
        location: locOf(fnNode), snippet: snippetOf(content, fnNode, 200),
      });
      return;
    }
    // The redirect a route handler returns, if any — shared by the
    // named and the structural branches below.
    const findRedirect = () => {
      let redirect = null;
      const walk = (node) => {
        if (!node || typeof node.type !== 'string' || redirect) return;
        if (node.type === 'CallExpression' && node.callee && node.callee.type === 'MemberExpression' &&
            (node.callee.property.name === 'redirect' || node.callee.property.value === 'redirect') &&
            node.arguments[0]) {
          const target = exprStr(node.arguments[0]);
          redirect = {
            target, carriesCode: /code/.test(target), carriesState: /state/.test(target),
            location: locOf(node), snippet: snippetOf(content, node, 200),
          };
        }
        for (const k of Object.keys(node)) {
          if (k === 'loc' || k === 'start' || k === 'end') continue;
          const v = node[k];
          if (Array.isArray(v)) v.forEach(walk);
          else if (v && typeof v.type === 'string') walk(v);
        }
      };
      walk(fnNode.body);
      return redirect;
    };
    // Next.js route handler: exported GET/POST/... that redirects.
    if (name && /^(GET|POST|PUT|PATCH|DELETE)$/.test(name)) {
      const redirect = findRedirect();
      routeHandlers.push({
        method: name, basis: 'name', redirect,
        location: locOf(fnNode), snippet: snippetOf(content, fnNode, 200),
      });
      return;
    }
    // v10: structural route handler — minification strips the method
    // name, but a function that redirects with code/state in the target
    // URL is a callback route handler whatever it is called.
    // Precedence: the redirect check runs BEFORE the structural
    // loader/action checks below, because a GET handler reads
    // request.url searchParams too — the redirect is what makes it a
    // route handler rather than a loader.
    {
      const redirect = findRedirect();
      if (redirect && (redirect.carriesCode || redirect.carriesState)) {
        routeHandlers.push({
          method: 'unknown', basis: 'structural', redirect,
          location: locOf(fnNode), snippet: snippetOf(content, fnNode, 200),
        });
        return;
      }
    }
    // v10: structural loader / action — minification strips the name,
    // but the shape survives: a function that reads a `request.url`
    // searchParams (loader) or request.formData (action) for OAuth
    // params IS the role, whatever it is called. The real React bundle's
    // loader is `async function DT({request:e}){...new URL(e.url)...}`.
    if (hasRequest && readsRequestUrl) {
      const readParams = oauthReads();
      if (readParams.length) {
        for (const p of readParams) addParam(p, 'loader-structural', fnNode);
        loaders.push({
          kind: 'loader', name, basis: 'structural', params: readParams,
          readsRequestUrl: true,
          location: locOf(fnNode), snippet: snippetOf(content, fnNode, 200),
        });
        return;
      }
    }
    if (hasRequest && /formData\s*\(/.test(bodyText)) {
      const readParams = oauthReads();
      if (readParams.length) {
        for (const p of readParams) addParam(p, 'action-structural', fnNode);
        loaders.push({
          kind: 'action', name, basis: 'structural', params: readParams,
          readsRequestUrl: false,
          location: locOf(fnNode), snippet: snippetOf(content, fnNode, 200),
        });
        return;
      }
    }
    // Next.js page with searchParams props: Page({ searchParams }).
    if (hasSearchParamsProp) {
      const readKeys = [];
      const walk = (node) => {
        if (!node || typeof node.type !== 'string') return;
        if (node.type === 'MemberExpression' && node.object && node.object.type === 'Identifier' &&
            node.object.name === 'searchParams') {
          const key = node.property && (node.property.name || node.property.value);
          if (key && OAUTH_PARAMS.has(key)) {
            readKeys.push(key);
            addParam(key, 'searchParams-prop', node);
          }
        }
        for (const k of Object.keys(node)) {
          if (k === 'loc' || k === 'start' || k === 'end') continue;
          const v = node[k];
          if (Array.isArray(v)) v.forEach(walk);
          else if (v && typeof v.type === 'string') walk(v);
        }
      };
      walk(fnNode.body);
      if (readKeys.length) {
        searchParamsProps.push({
          name: name || 'anonymous', keys: [...new Set(readKeys)],
          location: locOf(fnNode), snippet: snippetOf(content, fnNode, 200),
        });
      }
    }
  }

  // Context of a removeEventListener call: useEffect cleanup return,
  // Vue onUnmounted, Svelte onDestroy, React componentWillUnmount, or
  // a direct (non-lifecycle) call.
  function removalContext(callPath) {
    let p = callPath.parentPath;
    let inReturnedFn = false;
    while (p) {
      if (p.isReturnStatement()) inReturnedFn = true;
      if (p.isCallExpression()) {
        const cal = p.node.callee;
        const calName = cal && cal.type === 'Identifier' ? cal.name : null;
        if (calName && EFFECT_HOOKS.has(calName) && inReturnedFn) return 'useEffect-cleanup';
        if (calName === 'onUnmounted' || calName === 'onBeforeUnmount') return 'onUnmounted';
        if (calName === 'onDestroy') return 'onDestroy';
      }
      if (p.isClassMethod() && p.node.key && p.node.key.name === 'componentWillUnmount') return 'componentWillUnmount';
      p = p.parentPath;
    }
    return 'direct';
  }

  return {
    loaders, serverActions, routeHandlers, searchParamsProps,
    useSearchParamsReads, useLoaderDataReads, navigateStateCalls,
    busForwards, busSubscriptions, lifecycleRemovals,
    // One entry per param name: the same .get() is recorded once by the
    // role walk (via 'loader' / 'server-action') and once by the generic
    // .get() walk (via 'loader-request' / 'searchParams') — the name is
    // the fact, the via is the first route that found it.
    params: [...new Map(params.map((p) => [p.name, p])).values()],
  };
}

// Public (serializable) view: drops AST node references.
function toPublicFramework(fw) {
  if (!fw) return null;
  const strip = (arr) => (arr || []).map((e) => {
    const out = {};
    for (const [k, v] of Object.entries(e)) {
      if (/Node$/.test(k)) continue; // AST node references are not serializable
      out[k] = v;
    }
    return out;
  });
  return {
    loaders: strip(fw.loaders),
    serverActions: strip(fw.serverActions),
    routeHandlers: strip(fw.routeHandlers),
    searchParamsProps: strip(fw.searchParamsProps),
    useSearchParamsReads: strip(fw.useSearchParamsReads),
    useLoaderDataReads: strip(fw.useLoaderDataReads),
    navigateStateCalls: strip(fw.navigateStateCalls),
    busForwards: strip(fw.busForwards),
    busSubscriptions: strip(fw.busSubscriptions),
    lifecycleRemovals: strip(fw.lifecycleRemovals),
    // One entry per param name: the same .get() is recorded once by the
    // role walk (via 'loader' / 'server-action') and once by the generic
    // .get() walk (via 'loader-request' / 'searchParams') — the name is
    // the fact, the via is the first route that found it.
    params: [...new Map((fw.params || []).map((p) => [p.name, p])).values()],
  };
}

module.exports = { analyseFramework, toPublicFramework, OAUTH_PARAMS };
