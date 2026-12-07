'use strict';
// Phase 2 — Playwright runtime recorder for postMessage communication.
// Localhost synthetic pages only. Records EVERY postMessage send and every
// message-listener invocation, with redaction: data is recorded as keys /
// types / length / hash — never raw token/code values. Also records popup /
// frame relationships, navigations, and network POST metadata (URL + method
// only, never bodies).
//
// Verified environment (2026-12-07): playwright-core 1.49.1, Chromium
// binary from ~/.cache/ms-playwright/chromium-1248 (chrome-linux64/chrome).
// No Chrome DevTools MCP server exists in this environment (see
// docs/devtools-mcp-spike.md); the runtime provider is Playwright + CDP
// via page.context().newCDPSession where needed.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright-core');

function findChromiumExecutable() {
  const candidates = [
    path.join(os.homedir(), '.cache/ms-playwright/chromium-1248/chrome-linux64/chrome'),
    path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell'),
  ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  return undefined; // let playwright-core resolve its default
}

const INIT_SCRIPT = `
window.__pmLog = window.__pmLog || [];
(function () {
  var _hash = function (s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h.toString(16); };
  // Record URLs with query VALUES redacted (param names kept): a callback
  // URL like ?code=<value> must never leak its value into the log.
  // (No literal token value may appear in this script's source: the
  // browser harness evaluates init scripts through window.eval, and a
  // literal here would trip the recorder's own eval sink as a false
  // positive.) The fragment is redacted the same way: dirty dancing delivers
  // credentials in #code=...&id_token=... after a response_type switch,
  // so a query-only redactor would leak them raw. A bare anchor (#section,
  // no '=') is kept.
  var _redactUrl = function (u) {
    try {
      var parsed = new URL(u);
      var changed = false;
      parsed.searchParams.forEach(function (v, k) { parsed.searchParams.set(k, '<redacted>'); changed = true; });
      if (parsed.hash && parsed.hash.indexOf('=') !== -1) {
        var frag = new URLSearchParams(parsed.hash.slice(1));
        frag.forEach(function (v, k) { frag.set(k, '<redacted>'); changed = true; });
        parsed.hash = frag.toString();
      }
      return changed ? parsed.toString() : u;
    } catch (e) { return String(u).replace(/\\?[^#]*/, '?<redacted>'); }
  };
  window.__pmRedactUrl = _redactUrl;
  var _describe = function (d) {
    if (d == null) return { type: typeof d };
    if (typeof d === 'string') return { type: 'string', length: d.length, hash: _hash(d) };
    if (typeof d === 'object') {
      var keys = Object.keys(d);
      var keyTypes = {};
      keys.slice(0, 12).forEach(function (k) { keyTypes[k] = typeof d[k]; });
      return { type: 'object', keys: keys, keyTypes: keyTypes };
    }
    return { type: typeof d };
  };
  window.__pmDescribe = _describe;
  // Caller URL for a postMessage call: a popup calls opener.postMessage
  // (the OPENER window's method, patched in the opener realm) and a
  // widget calls parent.postMessage — so the patched method's own window
  // is NOT the caller. The first http(s) URL in the stack is the caller
  // script (init-script frames are anonymous, so they never match).
  // Falls back to null when the caller is not a page script.
  // (Inner-script regexes need doubled backslashes: this whole script is
  // a Node template literal, so a single backslash is eaten before the
  // browser ever sees it — a lesson learned the hard way in v6.)
  var _callerUrl = function () {
    try {
      var st = new Error().stack || '';
      var m = st.match(/https?:\\/\\/[^\\s)]+/);
      if (!m) return null;
      return m[0].replace(/:\\d+:\\d+$/, '').replace(/:\\d+$/, '');
    } catch (e) { return null; }
  };
  // Patch one window (this window, or a same-origin child frame's window).
  // Events always land in THIS realm's __pmLog (the top log when patched
  // from the parent), tagged with the patched window's own URL. The
  // __pmPatched marker makes patching idempotent across realms: under CDP
  // addInitScript every frame patches itself, and a later
  // __pmPatchFrames sweep skips already-patched windows.
  var _patchWindow = function (win) {
    if (!win || win.__pmPatched) return false;
    try {
      win.__pmPatched = true;
      win.__pmLog = win.__pmLog || [];
      // ---- v6 runtime taint tracking ----
      // Hash-based registry, held in page memory only: raw secret values
      // NEVER leave the page. The log records labels + short hashes only.
      // Two label channels: KEY-based (a postMessage field NAMED id_token /
      // code carries that taint by construction) and VALUE-based (a value
      // seen at a source — listener receipt, URLSearchParams.get — is
      // registered by hash; sinks match by value inclusion, in memory).
      var TAINT_KEYS = { code: 'code', id_token: 'id_token', access_token: 'access_token', refresh_token: 'refresh_token', token: 'token', state: 'state', nonce: 'nonce', code_verifier: 'code_verifier', email: 'email', profile: 'profile', url: 'url' };
      var _taintEntries = []; // {label, value, hash, source} — values stay in page memory
      var _taintRegister = function (label, value, source) {
        if (typeof value !== 'string' || value.length < 8) return false;
        var h = _hash(value);
        for (var i = 0; i < _taintEntries.length; i++) if (_taintEntries[i].hash === h && _taintEntries[i].label === label) return false;
        if (_taintEntries.length >= 64) _taintEntries.shift();
        _taintEntries.push({ label: label, value: value, hash: h, source: source || 'unknown' });
        return true;
      };
      // ---- v7 canary tracking (DOM-Invader-style, synthetic only) ----
      // A canary is a unique synthetic credential value (CANARY_<random
      // hex>) injected into the demo OAuth flow. It is registered like
      // any taint value under the label 'canary', and every sink
      // additionally records the CHARACTER OFFSETS where the canary occurs
      // in the sink value, so the report can say exactly which substring
      // of a posted message / stored value / URL is the canary (DEXTERJS
      // character-precision, cheap form: substring search at each sink).
      // The value itself never leaves the page: logs carry the label +
      // offsets + hashes only. Set from outside via
      // window.__pmSetCanary(value, id) — called by a second init script
      // (see recordSessionCdp canary option) so it runs in every frame.
      var _canaryValue = null;
      var _canaryId = null;
      win.__pmSetCanary = function (value, id) {
        if (typeof value !== 'string' || !value) return false;
        _canaryValue = value;
        _canaryId = id || null;
        return _taintRegister('canary', value, 'canary-inject');
      };
      win.__pmCanaryInfo = function () {
        return _canaryValue ? { id: _canaryId, hash: _hash(_canaryValue), length: _canaryValue.length } : null;
      };
      // All start offsets of the canary inside a value (strings directly;
      // objects/arrays recursively, depth-limited). Returns [{path, index,
      // length}] — positions only, never the value.
      var _canaryOffsetsFor = function (value, depth) {
        var out = [];
        if (!_canaryValue) return out;
        var walk = function (v, p, d) {
          if (v == null || d > 3) return;
          if (typeof v === 'string') {
            var from = 0;
            for (;;) {
              var idx = v.indexOf(_canaryValue, from);
              if (idx === -1) break;
              out.push({ path: p, index: idx, length: _canaryValue.length });
              from = idx + 1;
            }
            return;
          }
          if (typeof v === 'object') {
            var keys = Object.keys(v);
            for (var k = 0; k < keys.length; k++) walk(v[keys[k]], p ? p + '.' + keys[k] : keys[k], d + 1);
          }
        };
        walk(value, '', depth || 0);
        return out;
      };
      // Labels carried by a value: taint-key field names + registry value
      // matches (recursive, depth-limited). Returns deduped labels.
      // First sync the URL registry: a popup's init script runs at
      // about:blank, so a code that only appears in the landing URL is
      // registered on first taint evaluation after the navigation.
      var _taintLabelsForValue = function (value, depth) {
        try { _registerFromUrl(); } catch (e) {}
        var found = {};
        var check = function (v, d) {
          if (v == null || d > 3) return;
          if (typeof v === 'string') {
            for (var i = 0; i < _taintEntries.length; i++) {
              if (v.indexOf(_taintEntries[i].value) !== -1) found[_taintEntries[i].label] = true;
            }
            return;
          }
          if (typeof v === 'object') {
            var keys = Object.keys(v);
            for (var k = 0; k < keys.length; k++) {
              if (TAINT_KEYS[keys[k]]) found[TAINT_KEYS[keys[k]]] = true;
              check(v[keys[k]], d + 1);
            }
          }
        };
        check(value, depth || 0);
        return Object.keys(found);
      };
      // Register taint-key fields from received message data; return labels.
      var _registerFromData = function (data, source) {
        if (data && typeof data === 'object') {
          var keys = Object.keys(data);
          for (var i = 0; i < keys.length; i++) {
            if (TAINT_KEYS[keys[i]] && typeof data[keys[i]] === 'string') _taintRegister(TAINT_KEYS[keys[i]], data[keys[i]], source);
          }
        }
        return _taintLabelsForValue(data, 0);
      };
      // Record a taint sink event (labels + hashes only, never values).
      // rawValue (4th arg) is the sink's raw input, used ONLY to compute
      // canary character offsets in page memory — it is never logged.
      var _taintSink = function (sinkKind, labels, extra, rawValue) {
        if (!labels || !labels.length) return;
        try {
          var e = { kind: 'taint-sink', sinkKind: sinkKind, taint: labels.slice(), url: _redactUrl(win.location.href), at: Date.now() };
          if (extra) for (var k in extra) e[k] = extra[k];
          if (rawValue !== undefined && _canaryValue) {
            var offs = _canaryOffsetsFor(rawValue, 0);
            if (offs.length) { e.canary = true; e.canaryOffsets = offs; }
          }
          window.__pmLog.push(e);
        } catch (err) {}
      };
      // Registry snapshot for tests/diagnostics: labels + hashes, no values.
      window.__pmTaintEntries = function () {
        return _taintEntries.map(function (e) { return { label: e.label, hash: e.hash, source: e.source }; });
      };
      // Source hook: URLSearchParams.get('code'|'state'|...) registers the
      // returned value as taint at the moment the page reads it.
      try {
        var _uspGet = win.URLSearchParams.prototype.get;
        win.URLSearchParams.prototype.get = function (name) {
          var v = _uspGet.call(this, name);
          if (TAINT_KEYS[name] && typeof v === 'string') _taintRegister(TAINT_KEYS[name], v, 'url-param');
          return v;
        };
      } catch (e) {}
      // Source hook: register taint-key params from the current URL at
      // patch time. A code in ?code=... or #code=... is a source the
      // moment the page loads, even before any script reads it — dirty-
      // dancing error pages leak location.href wholesale without ever
      // calling .get(). Re-run after pushState/replaceState (the URL can
      // gain — or lose, via scrubbing — a credential without a reload).
      // LAZY SYNC: a popup's init script runs while the popup document is
      // still about:blank, before its navigation commits — patch-time
      // registration alone would miss the code in the landing URL. So
      // _registerFromUrl is also called from _taintLabelsForValue (below)
      // and re-parses whenever location.href has changed since the last
      // sync (one string compare per taint evaluation when unchanged).
      var _lastUrlRegistered = null;
      var _registerFromUrl = function () {
        try {
          var href = win.location.href;
          if (href === _lastUrlRegistered) return;
          _lastUrlRegistered = href;
          var u = new URL(href);
          var params = new URLSearchParams(u.search);
          params.forEach(function (v, k) { if (TAINT_KEYS[k]) _taintRegister(TAINT_KEYS[k], v, 'url-param'); });
          if (u.hash && u.hash.indexOf('=') !== -1) {
            var frag = new URLSearchParams(u.hash.slice(1));
            frag.forEach(function (v, k) { if (TAINT_KEYS[k]) _taintRegister(TAINT_KEYS[k], v, 'url-param'); });
          }
        } catch (e) {}
      };
      _registerFromUrl();
      try {
        var _pushState = win.history.pushState.bind(win.history);
        var _replaceState = win.history.replaceState.bind(win.history);
        win.history.pushState = function () { var r = _pushState.apply(win.history, arguments); try { _registerFromUrl(); } catch (e) {} return r; };
        win.history.replaceState = function () { var r = _replaceState.apply(win.history, arguments); try { _registerFromUrl(); } catch (e) {} return r; };
      } catch (e) {}
      // Sink hooks: fetch / XHR / storage / DOM / console / window.open /
      // document.cookie. Each checks its argument for taint and records a
      // taint-sink event (labels only). eval is patched too — note the
      // patched eval is indirect (global scope), a documented behaviour
      // change for instrumented pages.
      try {
        var _fetch = win.fetch.bind(win);
        win.fetch = function (input, init) {
          try {
            var url = typeof input === 'string' ? input : (input && input.url) || '';
            var body = (init && init.body) || '';
            var labels = _taintLabelsForValue(body, 0).concat(_taintLabelsForValue(url, 0));
            labels = labels.filter(function (v, i, a) { return a.indexOf(v) === i; });
            var thirdParty = false;
            try { thirdParty = new URL(url, win.location.href).origin !== win.location.origin; } catch (e2) {}
            _taintSink('fetch', labels, { thirdParty: thirdParty, fetchUrl: _redactUrl(String(url)) }, { url: url, body: body });
          } catch (e) {}
          return _fetch(input, init);
        };
      } catch (e) {}
      try {
        var _xhrOpen = win.XMLHttpRequest.prototype.open;
        var _xhrSend = win.XMLHttpRequest.prototype.send;
        win.XMLHttpRequest.prototype.open = function (method, url) { try { this.__pmUrl = url; this.__pmMethod = method; } catch (e) {} return _xhrOpen.apply(this, arguments); };
        win.XMLHttpRequest.prototype.send = function (body) {
          try {
            var labels = _taintLabelsForValue(body, 0);
            if (this.__pmUrl) labels = labels.concat(_taintLabelsForValue(this.__pmUrl, 0));
            labels = labels.filter(function (v, i, a) { return a.indexOf(v) === i; });
            var thirdParty = false;
            try { thirdParty = new URL(this.__pmUrl, win.location.href).origin !== win.location.origin; } catch (e2) {}
            _taintSink('xhr', labels, { thirdParty: thirdParty, fetchUrl: _redactUrl(String(this.__pmUrl || '')) }, { url: this.__pmUrl, body: body });
          } catch (e) {}
          return _xhrSend.apply(this, arguments);
        };
      } catch (e) {}
      var _patchStorage = function (store, name) {
        if (!store) return;
        try {
          var _set = store.setItem.bind(store);
          store.setItem = function (k, v) {
            try { _taintSink(name, _taintLabelsForValue(v, 0), { key: String(k) }, v); } catch (e) {}
            return _set(k, v);
          };
        } catch (e) {}
      };
      try { _patchStorage(win.localStorage, 'localStorage'); } catch (e) {}
      try { _patchStorage(win.sessionStorage, 'sessionStorage'); } catch (e) {}
      // Source hook: storage reads. A stored URL/token read back is a
      // taint source (the analytics last-url gadget): register the
      // value under the key's label, or 'stored' for an unknown key.
      var _patchStorageGet = function (store) {
        if (!store) return;
        try {
          var _get = store.getItem.bind(store);
          store.getItem = function (k) {
            var v = _get(k);
            try {
              if (typeof v === 'string') _taintRegister(TAINT_KEYS[k] || 'stored', v, 'storage-read');
            } catch (e) {}
            return v;
          };
        } catch (e) {}
      };
      try { _patchStorageGet(win.localStorage); } catch (e) {}
      try { _patchStorageGet(win.sessionStorage); } catch (e) {}
      // Sink hook: window.name write — the URL carrier (Detectify gadget
      // 2a, Reddit #1567186). name is an OWN accessor property of the
      // window instance in Chromium (NOT on Window.prototype — verified:
      // getOwnPropertyDescriptor(Window.prototype, 'name') is null), so
      // the instance descriptor is patched, preserving the browser's own
      // name handling via the original setter.
      try {
        var _nameDesc = Object.getOwnPropertyDescriptor(win, 'name');
        if (_nameDesc && _nameDesc.set) {
          Object.defineProperty(win, 'name', {
            configurable: true,
            get: _nameDesc.get,
            set: function (v) {
              try { _taintSink('window.name', _taintLabelsForValue(v, 0), {}, v); } catch (e) {}
              return _nameDesc.set.call(this, v);
            },
          });
        }
      } catch (e) {}
      // Sink hook: subresource URL loads — <img>/<script>/<iframe>.src and
      // <link>.href assignments carrying a credential disclose it to that
      // origin (Referer / request URL, RFC 9700 §4.2).
      var _patchSrc = function (proto, prop) {
        if (!proto) return;
        try {
          var _desc = Object.getOwnPropertyDescriptor(proto, prop);
          if (_desc && _desc.set) {
            Object.defineProperty(proto, prop, {
              configurable: true,
              get: _desc.get,
              set: function (v) {
                try {
                  var labels = _taintLabelsForValue(v, 0);
                  var thirdParty = false;
                  try { thirdParty = new URL(v, win.location.href).origin !== win.location.origin; } catch (e2) {}
                  _taintSink('subresource-url', labels, { thirdParty: thirdParty, fetchUrl: _redactUrl(String(v)) }, v);
                } catch (e) {}
                return _desc.set.call(this, v);
              },
            });
          }
        } catch (e) {}
      };
      try { _patchSrc(win.HTMLImageElement.prototype, 'src'); } catch (e) {}
      try { _patchSrc(win.HTMLScriptElement.prototype, 'src'); } catch (e) {}
      try { _patchSrc(win.HTMLIFrameElement.prototype, 'src'); } catch (e) {}
      try { _patchSrc(win.HTMLLinkElement.prototype, 'href'); } catch (e) {}
      // Sink hooks: sendBeacon / WebSocket.send / clipboard.writeText.
      // WebSocket's destination is the socket's .url (set at construction).
      try {
        var _beacon = win.navigator.sendBeacon.bind(win.navigator);
        win.navigator.sendBeacon = function (url, data) {
          try {
            var labels = _taintLabelsForValue(data, 0).concat(_taintLabelsForValue(url, 0));
            labels = labels.filter(function (v, i, a) { return a.indexOf(v) === i; });
            var thirdParty = false;
            try { thirdParty = new URL(url, win.location.href).origin !== win.location.origin; } catch (e2) {}
            _taintSink('sendBeacon', labels, { thirdParty: thirdParty, fetchUrl: _redactUrl(String(url)) }, { url: url, data: data });
          } catch (e) {}
          return _beacon(url, data);
        };
      } catch (e) {}
      try {
        var _wsSend = win.WebSocket.prototype.send;
        win.WebSocket.prototype.send = function (data) {
          try {
            var labels = _taintLabelsForValue(data, 0);
            var thirdParty = false;
            try { thirdParty = new URL(this.url, win.location.href).origin !== win.location.origin; } catch (e2) {}
            _taintSink('websocket', labels, { thirdParty: thirdParty, fetchUrl: _redactUrl(String(this.url || '')) }, data);
          } catch (e) {}
          return _wsSend.apply(this, arguments);
        };
      } catch (e) {}
      try {
        if (win.navigator.clipboard && win.navigator.clipboard.writeText) {
          var _writeText = win.navigator.clipboard.writeText.bind(win.navigator.clipboard);
          win.navigator.clipboard.writeText = function (text) {
            try { _taintSink('clipboard', _taintLabelsForValue(text, 0), {}, text); } catch (e) {}
            return _writeText(text);
          };
        }
      } catch (e) {}
      try {
        var _innerDesc = Object.getOwnPropertyDescriptor(win.Element.prototype, 'innerHTML');
        if (_innerDesc && _innerDesc.set) {
          Object.defineProperty(win.Element.prototype, 'innerHTML', {
            configurable: true,
            get: _innerDesc.get,
            set: function (v) {
              try { _taintSink('innerHTML', _taintLabelsForValue(v, 0), {}, v); } catch (e) {}
              return _innerDesc.set.call(this, v);
            },
          });
        }
      } catch (e) {}
      try {
        var _write = win.document.write.bind(win.document);
        win.document.write = function () {
          try {
            var labels = [];
            for (var i = 0; i < arguments.length; i++) labels = labels.concat(_taintLabelsForValue(arguments[i], 0));
            labels = labels.filter(function (v, idx, a) { return a.indexOf(v) === idx; });
            _taintSink('document.write', labels, {}, Array.prototype.slice.call(arguments));
          } catch (e) {}
          return _write.apply(win.document, arguments);
        };
      } catch (e) {}
      try {
        var _eval = win.eval;
        win.eval = function (code) {
          // v7: skip Playwright's own init-script wrapper. Playwright
          // evaluates every addInitScript (including the canary inject)
          // through window.eval inside a __pwInitScripts dedup closure,
          // so the inject script's own source — which literally contains
          // the canary value — would trip this sink as an 'eval'
          // exfiltration. That is the harness evaluating its own script,
          // not page code calling eval with tainted data (the popup
          // re-evaluates init scripts on navigation, after the canary is
          // registered, which is why the artifact appeared there).
          if (typeof code === 'string' && code.indexOf('__pwInitScripts') !== -1) return _eval.call(win, code);
          try { _taintSink('eval', _taintLabelsForValue(code, 0), {}, code); } catch (e) {}
          return _eval.call(win, code);
        };
      } catch (e) {}
      ['log', 'info', 'warn', 'error', 'debug'].forEach(function (m) {
        try {
          var _c = win.console[m].bind(win.console);
          win.console[m] = function () {
            try {
              var labels = [];
              for (var i = 0; i < arguments.length; i++) labels = labels.concat(_taintLabelsForValue(arguments[i], 0));
              labels = labels.filter(function (v, idx, a) { return a.indexOf(v) === idx; });
              _taintSink('console', labels, { method: m }, Array.prototype.slice.call(arguments));
            } catch (e) {}
            return _c.apply(win.console, arguments);
          };
        } catch (e) {}
      });
      try {
        var _open = win.open.bind(win);
        win.open = function (url) {
          try { _taintSink('window.open', _taintLabelsForValue(url, 0), { url: _redactUrl(String(url)) }, url); } catch (e) {}
          return _open.apply(win, arguments);
        };
      } catch (e) {}
      try {
        var _cookieDesc = Object.getOwnPropertyDescriptor(win.Document.prototype, 'cookie');
        if (_cookieDesc && _cookieDesc.set) {
          Object.defineProperty(win.Document.prototype, 'cookie', {
            configurable: true,
            get: function () {
              var v = _cookieDesc.get.call(this);
              // Source hook: cookie read — register OAuth state/nonce
              // values (cf. Zoom _zm_o2state) as taint at read time.
              try {
                if (typeof v === 'string') {
                  var parts = v.split(';');
                  for (var i = 0; i < parts.length; i++) {
                    var kv = parts[i].split('=');
                    var k = kv[0] ? kv[0].trim() : '';
                    var val = kv.slice(1).join('=');
                    if (TAINT_KEYS[k] && val) _taintRegister(TAINT_KEYS[k], val, 'cookie-read');
                  }
                }
              } catch (e) {}
              return v;
            },
            set: function (v) {
              try { _taintSink('document.cookie', _taintLabelsForValue(v, 0), {}, v); } catch (e) {}
              return _cookieDesc.set.call(this, v);
            },
          });
        }
      } catch (e) {}
      // KNOWN INSTRUMENTATION DISTORTION (inherent to JS patching, shared
      // by PMHook-style tools): any JS wrapper around window.postMessage
      // becomes the "incumbent" realm for the call, so MessageEvent.source
      // on the receiving side is the TARGET window itself instead of the
      // calling window (verified: with the recorder, a popup's trigger
      // event reports source === window; without it, source === opener).
      // Delivery is unaffected — the message still reaches the window the
      // method was called on — but page code that replies via
      // event.source.postMessage replies to ITSELF under instrumentation.
      // The tracer records this in instrumentationGaps; demos that model
      // an echo gadget post back via window.opener / window.parent
      // instead (same wildcard-echo leak, correct delivery).
      var _pm = win.postMessage.bind(win);
      win.postMessage = function (data, targetOrigin, transfer) {
        try {
          var labels = _taintLabelsForValue(data, 0);
          var caller = _callerUrl();
          var ev = { kind: 'send', targetOrigin: typeof targetOrigin === 'string' ? targetOrigin : String(targetOrigin), data: _describe(data), taint: labels, url: _redactUrl(caller || win.location.href), at: Date.now() };
          var co = _canaryOffsetsFor(data, 0);
          if (co.length) { ev.canary = true; ev.canaryOffsets = co; }
          window.__pmLog.push(ev);
        } catch (e) {}
        return _pm(data, targetOrigin, transfer);
      };
      var _ael = win.addEventListener.bind(win);
      win.addEventListener = function (type, cb, opts) {
        if (type === 'message' && typeof cb === 'function') {
          try {
            window.__pmLog.push({ kind: 'register', url: _redactUrl(win.location.href), at: Date.now() });
          } catch (e) {}
          var wrapped = function (e) {
            try {
              var labels = _registerFromData(e.data, 'message-receipt');
              var ev = { kind: 'invoke', origin: e.origin || null, data: _describe(e.data), taint: labels, url: _redactUrl(win.location.href), at: Date.now() };
              var co = _canaryOffsetsFor(e.data, 0);
              if (co.length) { ev.canary = true; ev.canaryOffsets = co; }
              window.__pmLog.push(ev);
            } catch (err) {}
            return cb.apply(this, arguments);
          };
          return _ael(type, wrapped, opts);
        }
        return _ael(type, cb, opts);
      };
      // window.onmessage assignment is the other registration route.
      // The wrapped handler is ALSO installed through the real prototype
      // setter — an own property alone would shadow the IDL attribute and
      // the browser would never call the handler (verified behaviour).
      var _onmessage = null;
      var _protoDesc = null;
      try {
        _protoDesc = Object.getOwnPropertyDescriptor(win.constructor.prototype, 'onmessage')
          || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(win), 'onmessage');
      } catch (e) {}
      try {
        Object.defineProperty(win, 'onmessage', {
          configurable: true,
          get: function () { return _onmessage; },
          set: function (cb) {
            if (typeof cb === 'function') {
              try {
                window.__pmLog.push({ kind: 'register', url: _redactUrl(win.location.href), at: Date.now(), via: 'onmessage' });
              } catch (e) {}
              var wrapped = function (e) {
                try {
                  var labels = _registerFromData(e.data, 'message-receipt');
                  var ev = { kind: 'invoke', origin: e.origin || null, data: _describe(e.data), taint: labels, url: _redactUrl(win.location.href), at: Date.now() };
                  var co = _canaryOffsetsFor(e.data, 0);
                  if (co.length) { ev.canary = true; ev.canaryOffsets = co; }
                  window.__pmLog.push(ev);
                } catch (err) {}
                return cb.apply(this, arguments);
              };
              _onmessage = wrapped;
              if (_protoDesc && _protoDesc.set) { try { _protoDesc.set.call(win, wrapped); } catch (e2) {} }
            } else {
              _onmessage = cb;
              if (_protoDesc && _protoDesc.set) { try { _protoDesc.set.call(win, cb); } catch (e2) {} }
            }
          },
        });
      } catch (e) {}
      return true;
    } catch (e) { return false; }
  };
  _patchWindow(window);
  // Same-origin frame sweep for the DevTools MCP path (which has no
  // addInitScript): patches child iframes from the parent realm so their
  // sends/invokes land in the parent log. Cross-origin frames throw on
  // contentWindow access and are skipped (recorded as a gap by the tracer,
  // never silently assumed). Returns the number of newly patched frames.
  window.__pmPatchFrames = function () {
    var patched = 0;
    var walk = function (win, depth) {
      if (depth > 3 || !win || !win.document) return;
      var frames = win.document.querySelectorAll('iframe');
      for (var i = 0; i < frames.length; i++) {
        try {
          var cw = frames[i].contentWindow;
          if (cw && _patchWindow(cw)) patched++;
          walk(cw, depth + 1);
        } catch (e) { /* cross-origin frame: skip */ }
      }
    };
    try { walk(window, 0); } catch (e) {}
    return patched;
  };
})();
`;

async function recordPage({ url, actions = null, timeoutMs = 8000, headless = true }) {
  const executablePath = findChromiumExecutable();
  const browser = await chromium.launch({ executablePath, headless, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const events = [];
  const popups = [];
  const frames = [];
  const networkPosts = [];
  const navigations = [];
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on('popup', (p) => popups.push({ url: p.url(), openerUrl: page.url(), at: Date.now() }));
    page.on('framenavigated', (f) => navigations.push({ url: f.url(), name: f.name(), at: Date.now() }));
    page.on('frameattached', (f) => frames.push({ url: f.url(), name: f.name(), parentUrl: f.parentFrame() ? f.parentFrame().url() : null }));
    page.on('request', (req) => {
      if (req.method() === 'POST') networkPosts.push({ url: req.url(), method: 'POST', resourceType: req.resourceType() });
    });
    await page.addInitScript(INIT_SCRIPT);
    // v7: domcontentloaded, not 'load' — see tracer.js: a pending
    // third-party subresource to an unresolvable host stalls load ~30 s.
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
    if (actions) await actions(page, context);
    await page.waitForTimeout(600);
    // Collect __pmLog from every frame (main + iframes + popups).
    const pages = [page, ...context.pages().filter((p) => p !== page)];
    for (const p of pages) {
      for (const f of p.frames()) {
        try {
          const log = await f.evaluate(() => window.__pmLog || []);
          for (const e of log) events.push({ ...e, frameUrl: f.url(), pageUrl: p.url() });
        } catch { /* frame gone / cross-origin: record the gap, don't crash */ }
      }
    }
    return {
      url, events, popups, frames, networkPosts, navigations,
      instrumentationGaps: [],
      summary: {
        sends: events.filter((e) => e.kind === 'send').length,
        invokes: events.filter((e) => e.kind === 'invoke').length,
        listenersRegistered: events.filter((e) => e.kind === 'register').length,
        popups: popups.length,
        frames: frames.length,
        networkPosts: networkPosts.length,
      },
    };
  } finally {
    await browser.close();
  }
}

// Correlate runtime events with static analysis results (by targetOrigin
// value + data keys + frame context, never by name alone).
function correlateRuntime({ staticResult, runtime }) {
  const staticSenders = (staticResult && staticResult.senders) || [];
  const matched = [];
  const unmatched = [];
  for (const ev of runtime.events.filter((e) => e.kind === 'send')) {
    const hit = staticSenders.find((s) => {
      if (s.targetOrigin.classification === 'WILDCARD' && ev.targetOrigin === '*') return true;
      if (s.targetOrigin.classification === 'STATIC' && s.targetOrigin.value === ev.targetOrigin) return true;
      return false;
    });
    if (hit) matched.push({ event: ev, staticSenderId: hit.id, resolution: 'CORRELATED' });
    else unmatched.push({ event: ev, resolution: 'UNCORRELATED', reason: 'no static sender with matching targetOrigin' });
  }
  return { matched, unmatched };
}

module.exports = { recordPage, correlateRuntime, findChromiumExecutable, INIT_SCRIPT };
