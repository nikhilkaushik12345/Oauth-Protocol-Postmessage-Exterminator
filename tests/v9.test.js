'use strict';
// v9 tests: framework abstractions (React Router / Next.js / SDK bus /
// lifecycle), the v8 left-open resolutions (forwarding wrapper, factory,
// ternary, Map.get), the wrapper call-site fix, and the real bundled apps.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseSource } = require('../src/parser');
const { analyseFramework } = require('../src/framework');
const { analyzeFile, clearCache } = require('../src/analyze');
const { analyzeProject } = require('../src/project');
const { resolveChainFromDir } = require('../src/sourcemap');

const FX = (p) => path.join(__dirname, '..', 'fixtures', p);
const ROOT = path.resolve(__dirname, '..');

function frameworkOf(code) {
  const parsed = parseSource({ content: code, filePath: 'probe.js' });
  assert.equal(parsed.ok, true, `probe must parse: ${parsed.errors.map((e) => e.message).join('; ')}`);
  return analyseFramework({ ast: parsed.ast, content: code });
}

// ---- framework.js: React Router ----
test('v9 framework: React Router loader reads code/state from request.url', () => {
  const fw = frameworkOf(`
export async function loader({ request }) {
  const params = new URL(request.url).searchParams;
  const code = params.get('code');
  const state = params.get('state');
  return { code, state };
}`);
  assert.equal(fw.loaders.length, 1);
  assert.equal(fw.loaders[0].kind, 'loader');
  assert.deepEqual(fw.loaders[0].params, ['code', 'state']);
  assert.equal(fw.loaders[0].readsRequestUrl, true);
  assert.deepEqual(fw.params.map((p) => p.name).sort(), ['code', 'state']);
});

test('v9 framework: React Router action reads code/state from formData', () => {
  const fw = frameworkOf(`
export async function action({ request }) {
  const formData = await request.formData();
  const code = formData.get('code');
  const state = formData.get('state');
  return { code, state };
}`);
  assert.equal(fw.loaders.length, 1);
  assert.equal(fw.loaders[0].kind, 'action');
  assert.deepEqual(fw.loaders[0].params, ['code', 'state']);
});

test('v9 framework: useLoaderData + useSearchParams + navigate(state) are recorded', () => {
  const fw = frameworkOf(`
import { useLoaderData, useSearchParams, useNavigate } from 'react-router-dom';
export function Page() {
  const { code } = useLoaderData();
  const [sp] = useSearchParams();
  const err = sp.get('error');
  const navigate = useNavigate();
  navigate('/done', { state: { code } });
  return err;
}`);
  assert.equal(fw.useLoaderDataReads.length, 1);
  assert.equal(fw.useLoaderDataReads[0].key, 'code');
  assert.equal(fw.useSearchParamsReads.length, 1);
  assert.equal(fw.useSearchParamsReads[0].key, 'error');
  assert.equal(fw.navigateStateCalls.length, 1);
  assert.deepEqual(fw.navigateStateCalls[0].stateKeys, ['code']);
  assert.equal(fw.navigateStateCalls[0].carriesCode, true);
  assert.equal(fw.navigateStateCalls[0].carriesState, false);
});

// ---- framework.js: Next.js ----
test('v9 framework: server action with function-level and file-level directives', () => {
  const fnLevel = frameworkOf(`
export async function handleCallback(formData) {
  'use server';
  const code = formData.get('code');
  const state = formData.get('state');
  return { code, state };
}`);
  assert.equal(fnLevel.serverActions.length, 1);
  assert.equal(fnLevel.serverActions[0].directive, 'function-level');
  assert.deepEqual(fnLevel.serverActions[0].params, ['code', 'state']);
  const fileLevel = frameworkOf(`'use server';
export async function saveToken(formData) {
  const token = formData.get('access_token');
  return token;
}`);
  assert.equal(fileLevel.serverActions.length, 1);
  assert.equal(fileLevel.serverActions[0].directive, 'file-level');
  assert.deepEqual(fileLevel.serverActions[0].params, ['access_token']);
});

test('v9 framework: route handler redirect carries code/state; searchParams props read code', () => {
  const fw = frameworkOf(`
export async function GET(request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  return Response.redirect('/done?code=' + code);
}
export default function Page({ searchParams }) {
  const code = searchParams.code;
  return code;
}`);
  assert.equal(fw.routeHandlers.length, 1);
  assert.equal(fw.routeHandlers[0].method, 'GET');
  assert.equal(fw.routeHandlers[0].redirect.carriesCode, true);
  assert.equal(fw.searchParamsProps.length, 1);
  assert.deepEqual(fw.searchParamsProps[0].keys, ['code']);
});

// ---- callback pages through framework routes ----
test('v9 callback page: React Router loader page is a callback page (code/state)', () => {
  clearCache();
  const r = analyzeFile(FX('301-react-router-loader-code-state.js'));
  assert.equal(r.callbackPage.isCallbackPage, true);
  assert.deepEqual(r.callbackPage.params.map((p) => p.name).sort(), ['code', 'state']);
  assert.equal(r.callbackPage.paths.success, true);
  assert.equal(r.callbackPage.paths.stateCheck, true);
  assert.equal(r.framework.loaders.length, 1);
  assert.deepEqual(r.framework.loaders[0].params, ['code', 'state']);
  assert.equal(r.taint.sources.some((s) => s.kind === 'callback-param' && s.key === 'code'), true);
});

test('v9 callback page: Next.js server-action trap leaks the code (taint)', () => {
  clearCache();
  const r = analyzeFile(FX('311-nextjs-server-action-trap.js'));
  assert.equal(r.callbackPage.isCallbackPage, true);
  assert.equal(r.framework.serverActions.length, 1);
  assert.deepEqual(r.framework.serverActions[0].params, ['code']);
  assert.equal(r.taint.sources.some((s) => s.kind === 'callback-param' && s.key === 'code'), true);
  assert.equal(r.taint.leaks.some((l) => l.kind === 'network-exfiltration' && l.labels.includes('code')), true);
});

test('v9 callback page: Next.js route handler + searchParams page are recorded', () => {
  clearCache();
  const r = analyzeFile(FX('309-nextjs-route-handler-redirect.js'));
  assert.equal(r.callbackPage.isCallbackPage, true);
  assert.equal(r.framework.routeHandlers.length, 1);
  assert.equal(r.framework.routeHandlers[0].redirect.carriesState, true);
  clearCache();
  const page = analyzeFile(FX('310-nextjs-searchparams-page.js'));
  assert.equal(page.framework.searchParamsProps.length, 1);
  assert.deepEqual(page.framework.searchParamsProps[0].keys, ['code', 'error']);
  assert.equal(page.senders.length, 2);
});

// ---- SDK event bus ----
test('v9 bus: guarded emitter attributes the subscriber, which inherits EXACT', () => {
  clearCache();
  const r = analyzeFile(FX('314-sdk-bus-forward-guarded.js'));
  assert.equal(r.listeners.length, 2);
  assert.deepEqual(r.originAnalyses.map((o) => o.state), ['EXACT_ORIGIN_VALIDATION', 'EXACT_ORIGIN_VALIDATION']);
  const sub = r.listeners[1];
  assert.equal(sub.registration.via, 'bus:bus:auth');
  assert.deepEqual(sub.busHop, { bus: 'bus', channel: 'auth', forwarded: 'event', outerListenerId: r.listeners[0].id });
});

test('v9 bus: unguarded forward is still flagged on both listeners (trap)', () => {
  clearCache();
  const r = analyzeFile(FX('315-sdk-bus-forward-unguarded-trap.js'));
  assert.equal(r.listeners.length, 2);
  assert.deepEqual(r.originAnalyses.map((o) => o.state), ['NO_ORIGIN_ACCESS_OBSERVED', 'NO_ORIGIN_ACCESS_OBSERVED']);
  assert.equal(r.listeners[1].registration.via, 'bus:bus:auth');
});

test('v9 bus: guarded data-only forward inherits the guard; channel mismatch attributes nothing', () => {
  clearCache();
  const data = analyzeFile(FX('316-sdk-bus-forward-data-guarded.js'));
  assert.equal(data.listeners.length, 2);
  assert.deepEqual(data.originAnalyses.map((o) => o.state), ['EXACT_ORIGIN_VALIDATION', 'EXACT_ORIGIN_VALIDATION']);
  assert.equal(data.listeners[1].busHop.forwarded, 'event.data');
  clearCache();
  const mismatch = analyzeFile(FX('319-sdk-bus-channel-mismatch.js'));
  assert.equal(mismatch.listeners.length, 1);
  assert.equal(mismatch.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
});

test('v9 bus: subscriber with its own guard is EXACT even when the emitter is not', () => {
  clearCache();
  const r = analyzeFile(FX('320-sdk-bus-subscriber-own-guard.js'));
  assert.equal(r.listeners.length, 2);
  assert.deepEqual(r.originAnalyses.map((o) => o.state), ['NO_ORIGIN_ACCESS_OBSERVED', 'EXACT_ORIGIN_VALIDATION']);
});

test('v9 bus: cross-file project attributes the subscriber and verifies the forward', () => {
  const p = analyzeProject(FX('318-sdk-bus-project'));
  assert.equal(p.listeners.length, 2);
  assert.deepEqual(p.originAnalyses.map((o) => o.state), ['EXACT_ORIGIN_VALIDATION', 'EXACT_ORIGIN_VALIDATION']);
  const sub = p.listeners.find((l) => l.file === 'subscriber.js');
  assert.equal(sub.registration.via, 'bus:bus:auth');
  assert.equal(sub.busHop.outerListenerId, p.listeners.find((l) => l.file === 'receiver.js').id);
  assert.equal(sub.busHop.outerFile, 'receiver.js');
  assert.deepEqual(p.busAttributionRejected, []);
});

// ---- lifecycle ----
test('v9 lifecycle: useEffect cleanup / onUnmounted / onDestroy mark the listener not-live', () => {
  clearCache();
  const react = analyzeFile(FX('321-react-useeffect-cleanup-not-live.js'));
  assert.equal(react.listeners[0].lifecycle.live, false);
  assert.equal(react.listeners[0].lifecycle.removalContext, 'useEffect-cleanup');
  clearCache();
  const vue = analyzeFile(FX('322-vue-onmounted-onunmounted.js'));
  assert.equal(vue.listeners[0].lifecycle.live, false);
  assert.equal(vue.listeners[0].lifecycle.removalContext, 'onUnmounted');
  clearCache();
  const svelte = analyzeFile(FX('323-svelte-onmount-ondestroy.js'));
  assert.equal(svelte.listeners[0].lifecycle.live, false);
  assert.equal(svelte.listeners[0].lifecycle.removalContext, 'onDestroy');
  clearCache();
  const klass = analyzeFile(FX('326-lifecycle-componentwillunmount.js'));
  assert.equal(klass.listeners[0].lifecycle.live, false);
  assert.equal(klass.listeners[0].lifecycle.removalContext, 'componentWillUnmount');
});

test('v9 lifecycle: no cleanup, or cleanup of a different handler, stays live', () => {
  clearCache();
  const noCleanup = analyzeFile(FX('324-lifecycle-no-cleanup-live.js'));
  assert.deepEqual(noCleanup.listeners[0].lifecycle, { removedOnUnmount: false, live: true });
  clearCache();
  const wrong = analyzeFile(FX('325-lifecycle-removal-wrong-handler.js'));
  assert.equal(wrong.listeners[0].lifecycle.live, true);
  clearCache();
  const old = analyzeFile(FX('121-react-useeffect-cleanup.js'));
  assert.equal(old.listeners[0].lifecycle.live, false);
});

// ---- v8 left-open items, resolved ----
test('v9 forwarding wrapper: guard in the callee is found (inline + named); unguarded callee stays flagged', () => {
  clearCache();
  const inline = analyzeFile(FX('327-forwarding-wrapper-inline.js'));
  assert.equal(inline.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
  assert.equal(inline.listeners[0].callback.forwardedTo, 'handleMessage');
  clearCache();
  const named = analyzeFile(FX('328-forwarding-wrapper-named.js'));
  assert.equal(named.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
  assert.equal(named.listeners[0].callback.forwardedTo, 'handleMessage');
  clearCache();
  const trap = analyzeFile(FX('329-forwarding-wrapper-unguarded-trap.js'));
  assert.equal(trap.listeners.length, 1);
  assert.equal(trap.originAnalyses[0].state, 'NO_ORIGIN_ACCESS_OBSERVED');
});

test('v9 factory call: a factory returning exactly one handler resolves; an external one stays UNKNOWN', () => {
  clearCache();
  const ok = analyzeFile(FX('330-factory-call-handler.js'));
  assert.equal(ok.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
  assert.equal(ok.listeners[0].callback.kind, 'factory');
  clearCache();
  const unknown = analyzeFile(FX('331-factory-call-unknown.js'));
  assert.equal(unknown.listeners.length, 1);
  assert.equal(unknown.originAnalyses[0].state, 'UNKNOWN');
});

test('v9 ternary: both branches are reported; one unknown branch reports only the known one', () => {
  clearCache();
  const both = analyzeFile(FX('332-ternary-handler-choice.js'));
  assert.equal(both.listeners.length, 2);
  assert.deepEqual(both.originAnalyses.map((o) => o.state), ['EXACT_ORIGIN_VALIDATION', 'NO_ORIGIN_ACCESS_OBSERVED']);
  assert.deepEqual(both.listeners.map((l) => l.callback.resolution), ['PARTIALLY_RESOLVED', 'PARTIALLY_RESOLVED']);
  clearCache();
  const partial = analyzeFile(FX('333-ternary-handler-unknown-branch.js'));
  assert.equal(partial.listeners.length, 1);
  assert.equal(partial.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
  assert.equal(partial.listeners[0].callback.resolution, 'PARTIALLY_RESOLVED');
});

test('v9 Map.get: literal key and .set() resolve; v17: a parameter key resolves via its call site (336)', () => {
  clearCache();
  const lit = analyzeFile(FX('334-map-get-handler.js'));
  assert.equal(lit.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
  assert.equal(lit.listeners[0].callback.kind, 'map-get');
  clearCache();
  const set = analyzeFile(FX('335-map-set-handler.js'));
  assert.equal(set.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
  clearCache();
  // v17: 336's key is a parameter bound at its only call site pick('message'),
  // so it resolves EXACT (see tests/v17.test.js for the dynamic-key / no-call-site
  // cases, which still stay UNKNOWN).
  const resolved = analyzeFile(FX('336-map-get-unknown-key.js'));
  assert.equal(resolved.listeners.length, 1);
  assert.equal(resolved.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
});

// ---- wrapper call-site fix (generic helpers are not message wrappers) ----
test('v9 wrapper fix: a generic helper takes the callback at its recorded index and needs literal message as the type', () => {
  const { discover } = require('../src/discovery');
  const { scriptHash } = require('../src/ids');
  const run = (src) => {
    const p = parseSource({ content: src, filePath: 'probe.js' });
    assert.equal(p.ok, true);
    return discover({ ast: p.ast, content: src, filePath: 'probe.js', hash: scriptHash(src) });
  };
  const src = `
function listen(target, type, handler) { target.addEventListener(type, handler); }
function h(event) {
  if (event.origin !== 'https://app.example.com') return;
  document.body.innerHTML = event.data.html;
}
listen(window, 'click', h);
listen(window, 'message', h);
`;
  const found = run(src);
  assert.equal(found.listeners.length, 1);
  assert.equal(found.listeners[0].callback.name, 'h');
  const clickOnly = run(`
function listen(target, type, handler) { target.addEventListener(type, handler); }
function h(event) { document.body.innerHTML = event.data.html; }
listen(window, 'click', h);
`);
  assert.equal(clickOnly.listeners.length, 0);
});

// ---- real bundled apps ----
test('v9 real bundle: React app — scheduler artefacts + app listener/sender, map resolves to main.jsx', () => {
  const p = analyzeProject(FX('337-real-bundle-react'));
  assert.equal(p.listeners.length, 2);
  assert.equal(p.senders.length, 2);
  assert.deepEqual(p.originAnalyses.map((o) => o.state), ['NO_ORIGIN_ACCESS_OBSERVED', 'EXACT_ORIGIN_VALIDATION']);
  assert.deepEqual(p.senders.map((s) => s.targetOrigin.classification), ['UNKNOWN', 'STATIC']);
  const app = p.listeners[1];
  assert.equal(app.lifecycle.live, false);
  // Minification renames useEffect, so the removal context falls back to
  // 'direct' on the bundle — the liveness fact itself (matched by handler
  // identity) still holds. The named context is pinned on the unminified
  // fixture 321 instead.
  assert.equal(app.lifecycle.removalContext, 'direct');
  const loc = app.registration.location;
  const r = resolveChainFromDir({ dir: FX('337-real-bundle-react'), bundleFile: 'bundle.js', generatedLine: loc.start.line, generatedColumn: loc.start.column });
  assert.equal(r.status, 'MAPPED');
  assert.equal(r.original.source, '../real-bundles-src/react-app/src/main.jsx');
  assert.equal(r.original.line, 29);
  assert.equal(r.missingSource, null);
});

test('v9 real bundle: Vue app — one guarded listener (not live), one STATIC sender, map resolves to main.js', () => {
  const p = analyzeProject(FX('338-real-bundle-vue'));
  assert.equal(p.listeners.length, 1);
  assert.equal(p.senders.length, 1);
  assert.equal(p.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
  assert.equal(p.senders[0].targetOrigin.classification, 'STATIC');
  assert.equal(p.listeners[0].lifecycle.live, false);
  // Minification renames onUnmounted, so the removal context falls back to
  // 'direct' on the bundle — the named context is pinned on the unminified
  // fixture 322 instead.
  assert.equal(p.listeners[0].lifecycle.removalContext, 'direct');
  const loc = p.listeners[0].registration.location;
  const r = resolveChainFromDir({ dir: FX('338-real-bundle-vue'), bundleFile: 'bundle.js', generatedLine: loc.start.line, generatedColumn: loc.start.column });
  assert.equal(r.status, 'MAPPED');
  assert.equal(r.original.source, '../real-bundles-src/vue-app/src/main.js');
  assert.equal(r.original.line, 11);
});

test('v9 real bundle: SDK app — bus subscriber attributed with the hop, map resolves both listeners', () => {
  const p = analyzeProject(FX('339-real-bundle-sdk'));
  assert.equal(p.listeners.length, 2);
  assert.equal(p.senders.length, 1);
  assert.deepEqual(p.originAnalyses.map((o) => o.state), ['EXACT_ORIGIN_VALIDATION', 'EXACT_ORIGIN_VALIDATION']);
  const sub = p.listeners[1];
  assert.equal(sub.registration.via, 'bus:n:auth');
  assert.equal(sub.busHop.forwarded, 'event');
  assert.equal(sub.busHop.outerListenerId, p.listeners[0].id);
  for (const [i, line] of [[0, 5], [1, 10]]) {
    const loc = p.listeners[i].registration.location;
    const r = resolveChainFromDir({ dir: FX('339-real-bundle-sdk'), bundleFile: 'bundle.js', generatedLine: loc.start.line, generatedColumn: loc.start.column });
    assert.equal(r.status, 'MAPPED');
    assert.equal(r.original.source, '../real-bundles-src/sdk-app/src/index.js');
    assert.equal(r.original.line, line);
  }
});

test('v9 fixtures: manifest holds 339 fixtures at version 9.0.0 — updated by v10 to 366 at 10.0.0, by v11 to 374 at 11.0.0, by v12 to 1463 at 12.0.0, by v13 to 1477 at 13.0.0, by v14 to 1489 at 14.0.0, by v18 to 1499 at 18.0.0', () => {
  const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', 'manifest.json'), 'utf8'));
  assert.equal(man.fixtures.length, 1499);
  // v12: version field updated with the release (same disclosed pattern
  // as the count updates in v8-v11 - the set grew, the test follows).
  // v13: 1463 + 14 hand-written pinning fixtures (377-390).
  // v14: 1477 + 12 scoped-taint fixtures (391-402) = 1489.
  // v18: 1489 + 10 dead-exact pinning fixtures (403-412) = 1499.
  assert.equal(man.version, '18.0.0');
  const ids = man.fixtures.map((f) => f.file || f.project);
  assert.equal(new Set(ids).size, 1499, 'fixture ids must be unique');
});
