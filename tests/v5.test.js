'use strict';
// v5 tests: framework abstractions, two-arg wrappers, aliased registration,
// JSON/URL dataflow, callback edge cases, regex/allowlist traps, source-map
// projects, and runtime pages rt7-rt9. Synthetic fixtures only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { analyzeSource } = require('../src/analyze');
const { analyzeProject } = require('../src/project');
const { resolveLocation, extractSourceMappingURL } = require('../src/sourcemap');
const { startServer } = require('../src/runtime/server');
const { recordPage } = require('../src/runtime/recorder');

const FIXTURES = path.join(__dirname, '..', 'fixtures');
const fixture = (name) => analyzeSource({ content: fs.readFileSync(path.join(FIXTURES, name), 'utf8'), filePath: name });

test('v5: two-arg subscribe wrapper resolves only when the call site passes message', () => {
  const r = fixture('132-sdk-subscribe-twoarg.js');
  assert.equal(r.listeners.length, 1);
  assert.equal(r.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
  const direct = analyzeSource({ content: "const bus={subscribe(t,fn){window.addEventListener(t,fn)}}; bus.subscribe('click',(e)=>{document.body.innerHTML=e.data.html;});", filePath: 'x.js' });
  assert.equal(direct.listeners.length, 0, 'subscribe(click) must not register a message listener');
});

test('v5: aliased and destructured addEventListener resolve; .call postMessage is a sender', () => {
  assert.equal(fixture('136-aliased-ael.js').listeners.length, 1);
  assert.equal(fixture('137-destructured-ael.js').listeners.length, 1);
  assert.equal(fixture('137-destructured-ael.js').originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
  assert.equal(fixture('138-self-ael.js').listeners.length, 1);
  assert.equal(fixture('139-globalthis-ael.js').listeners.length, 1);
  const pm = fixture('135-polyfill-postmessage-call.js');
  assert.equal(pm.senders.length, 1);
  assert.equal(pm.senders[0].targetOrigin.classification, 'STATIC');
});

test('v5: useCallback-wrapped handler resolves to EXACT (fixture 122)', () => {
  const r = fixture('122-react-usecallback.js');
  assert.equal(r.listeners.length, 1);
  assert.equal(r.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
  assert.equal(r.listeners[0].callback.resolution, 'EXACTLY_RESOLVED');
});

test('v5: Array.some / .find allowlist predicates are ALLOWLIST', () => {
  assert.equal(fixture('166-allowlist-some.js').originAnalyses[0].state, 'ALLOWLIST_VALIDATION');
  assert.equal(fixture('167-allowlist-find.js').originAnalyses[0].state, 'ALLOWLIST_VALIDATION');
  assert.equal(fixture('168-allowlist-indexof-negated.js').originAnalyses[0].state, 'ALLOWLIST_VALIDATION');
});

test('v5: origin.indexOf(prefix) === 0 is PARTIAL, not EXACT', () => {
  assert.equal(fixture('174-origin-indexof-zero.js').originAnalyses[0].state, 'PARTIAL_VALIDATION');
  assert.equal(fixture('173-origin-startswith-partial.js').originAnalyses[0].state, 'PARTIAL_VALIDATION');
});

test('v5: trailing-slash / :443 exact comparisons are DEAD_EXACT (v18 — the check never passes; updated from the v5 EXACT-in-form pin, which documented this as a limitation)', () => {
  assert.equal(fixture('169-allowlist-trailing-slash.js').originAnalyses[0].state, 'DEAD_EXACT_ORIGIN_VALIDATION');
  assert.equal(fixture('170-allowlist-port-confusion.js').originAnalyses[0].state, 'DEAD_EXACT_ORIGIN_VALIDATION');
  // The dead guard guards nothing: 169's early-return sink was wrongly
  // linked before v18 and is now unguarded in both linkers.
  const r169 = fixture('169-allowlist-trailing-slash.js');
  assert.equal(r169.originAnalyses[0].operations[0].validationLinked, false);
  assert.equal(r169.dataflows[0].controlFlow.operations[0].validationLinked, false);
});

test('v5: JSON / URL dataflow hops reach sinks', () => {
  const mh = (r) => (r.dataflows[0] && r.dataflows[0].multiHop) || { hops: [], reachesSink: false };
  const r141 = fixture('141-json-parse-flow.js');
  assert.ok(r141.dataflows.length >= 1 && mh(r141).reachesSink, 'JSON.parse chain reaches fetch');
  assert.ok(mh(r141).hops.some((h) => h.kind === 'json-parse'), 'json-parse hop recorded');
  const r143 = fixture('143-urlsearchparams-data.js');
  assert.ok(mh(r143).hops.some((h) => h.kind === 'url-params'), 'url-params hop recorded');
  const r152 = fixture('152-dataflow-6hop.js');
  assert.ok(mh(r152).reachesSink, 'six-hop chain reaches sink');
  const r157 = fixture('157-dataflow-then-chain.js');
  assert.ok(mh(r157).hops.some((h) => h.kind === 'promise-then'), 'promise-then hop recorded');
  const r198 = fixture('198-dataflow-json-stringify-sink.js');
  assert.ok(mh(r198).hops.some((h) => h.kind === 'json-stringify'), 'json-stringify hop recorded');
});

test('v5: callback edge cases — hash params, searchParams, PKCE, access_denied, opener null', () => {
  const r145 = fixture('145-callback-hash-params.js');
  assert.equal(r145.callbackPage.isCallbackPage, true);
  assert.deepEqual(r145.callbackPage.paths, { success: true, error: false, cancellation: false, stateCheck: false, pkceCheck: false });
  const r159p = fixture('159-callback-state-nonce-both.js');
  assert.deepEqual(r159p.callbackPage.paths, { success: true, error: true, cancellation: false, stateCheck: true, pkceCheck: false });
  const r146 = fixture('146-callback-url-searchparams.js');
  assert.equal(r146.callbackPage.paths.success, true);
  assert.equal(r146.callbackPage.paths.error, true);
  const r147 = fixture('147-callback-pkce-mismatch.js');
  assert.equal(r147.callbackPage.paths.pkceCheck, true);
  const r148 = fixture('148-callback-access-denied.js');
  assert.equal(r148.callbackPage.paths.cancellation, true);
  const r151 = fixture('151-callback-opener-null.js');
  assert.equal(r151.callbackPage.paths.success, true);
  const r159 = fixture('159-callback-state-nonce-both.js');
  assert.equal(r159.callbackPage.paths.stateCheck, true);
  assert.equal(r159.callbackPage.paths.error, true);
  assert.equal(r159.callbackPage.paths.success, true);
  const r197 = fixture('197-callback-no-params.js');
  assert.equal(r197.callbackPage.isCallbackPage, false);
});

test('v5: regex traps stay REGEX; data.origin check stays NO_ORIGIN', () => {
  for (const n of ['161-regex-unanchored-dotstar.js', '162-regex-case-insensitive.js', '163-regex-unicode-flag.js', '164-regex-from-map.js', '165-regex-template-dynamic.js', '175-regex-dotstar-subdomain.js', '176-regex-unescaped-dot.js', '179-regex-match-method.js']) {
    assert.equal(fixture(n).originAnalyses[0].state, 'REGEX_VALIDATION', n);
  }
  assert.equal(fixture('180-false-positive-data-origin.js').originAnalyses[0].state, 'NO_ORIGIN_ACCESS_OBSERVED');
  assert.equal(fixture('144-url-parse-hostname.js').originAnalyses[0].state, 'HOSTNAME_ONLY_VALIDATION');
});

test('v5: Function-constructor handler is a real listener — v17 resolves its string-literal body (data only, no origin access)', () => {
  const r = fixture('195-function-constructor-unknown.js');
  assert.equal(r.listeners.length, 1);
  assert.equal(r.originAnalyses[0].state, 'NO_ORIGIN_ACCESS_OBSERVED');
});

test('v5: source-map projects 181-184 — bundle + original counts, mapped originals', () => {
  const r181 = analyzeProject(path.join(FIXTURES, '181-sourcemap-react-bundle'));
  assert.equal(r181.listeners.length, 2);
  assert.equal(r181.senders.length, 2);
  const map181 = fs.readFileSync(path.join(FIXTURES, '181-sourcemap-react-bundle', 'bundle.js.map'), 'utf8');
  const loc181 = resolveLocation({ mapRaw: map181, generatedLine: 1, generatedColumn: 34 });
  assert.equal(loc181.status, 'MAPPED');
  assert.equal(loc181.original.source, 'src/App.js');
  const r182 = analyzeProject(path.join(FIXTURES, '182-sourcemap-vue-bundle'));
  assert.equal(r182.listeners.length, 2);
  assert.deepEqual(r182.originAnalyses.map((o) => o.state), ['ALLOWLIST_VALIDATION', 'ALLOWLIST_VALIDATION']);
  const map182 = fs.readFileSync(path.join(FIXTURES, '182-sourcemap-vue-bundle', 'bundle.js.map'), 'utf8');
  assert.equal(resolveLocation({ mapRaw: map182, generatedLine: 1, generatedColumn: 0 }).original.source, 'src/main.js');
  // 183: the position maps, but the source file genuinely does not exist
  // on disk — that absence is reported, never papered over.
  const r183 = analyzeProject(path.join(FIXTURES, '183-sourcemap-missing-sources'));
  assert.equal(r183.listeners.length, 1);
  assert.equal(fs.existsSync(path.join(FIXTURES, '183-sourcemap-missing-sources', 'src', 'missing.js')), false);
  const map183 = fs.readFileSync(path.join(FIXTURES, '183-sourcemap-missing-sources', 'bundle.js.map'), 'utf8');
  assert.equal(resolveLocation({ mapRaw: map183, generatedLine: 1, generatedColumn: 0 }).original.source, 'src/missing.js');
  // 184: inline base64 map decodes and maps to the original.
  const r184 = analyzeProject(path.join(FIXTURES, '184-sourcemap-inline'));
  assert.equal(r184.listeners.length, 2);
  const bundle184 = fs.readFileSync(path.join(FIXTURES, '184-sourcemap-inline', 'bundle.js'), 'utf8');
  const url184 = extractSourceMappingURL(bundle184);
  assert.ok(url184.startsWith('data:application/json;base64,'), '184 has an inline data-URI map');
  const loc184 = resolveLocation({ mapRaw: url184, generatedLine: 1, generatedColumn: 34 });
  assert.equal(loc184.status, 'MAPPED');
  assert.equal(loc184.original.source, 'src/original.js');
});

test('v5: malformed inline source map is INVALID_MAP, never a fabricated location', () => {
  const r = resolveLocation({ mapRaw: 'data:application/json;base64,!!!not-base64!!!', generatedLine: 1, generatedColumn: 0 });
  assert.equal(r.status, 'INVALID_MAP');
  assert.equal(r.original, null);
  const r2 = resolveLocation({ mapRaw: 'data:application/json;charset=utf-8,%7Bnot%20json', generatedLine: 1, generatedColumn: 0 });
  assert.equal(r2.status, 'INVALID_MAP');
});

// ---- runtime pages rt7-rt9 ----
let srv;
test.before(async () => { srv = await startServer(0); });
test.after(async () => { if (srv) srv.server.close(); });

test('rt7 framework-style page: wrapped handler invoke recorded', { timeout: 60000 }, async () => {
  const r = await recordPage({
    url: `${srv.baseUrl}/rt7-framework.html`,
    actions: async (page) => { await page.click('#send'); await page.waitForTimeout(600); },
  });
  assert.ok(r.events.some((e) => e.kind === 'invoke'), 'framework page listener invocation recorded');
  assert.ok(r.events.some((e) => e.kind === 'send'), 'framework page send recorded');
  assert.ok(!JSON.stringify(r.events).includes('SYNTHETIC_CODE'), 'no raw token values in events');
});

test('rt8 bundled source-map page: bundle listener invoke + map resolves to original', { timeout: 60000 }, async () => {
  const r = await recordPage({
    url: `${srv.baseUrl}/rt8-main.html`,
    actions: async (page) => { await page.click('#send'); await page.waitForTimeout(600); },
  });
  assert.ok(r.events.some((e) => e.kind === 'invoke'), 'bundled listener invocation recorded');
  assert.ok(!JSON.stringify(r.events).includes('SYNTHETIC_CODE'), 'no raw token values in events');
  const mapRaw = fs.readFileSync(path.join(__dirname, '..', 'src/runtime/pages/rt8-bundle.js.map'), 'utf8');
  const loc = resolveLocation({ mapRaw, generatedLine: 1, generatedColumn: 0 });
  assert.equal(loc.status, 'MAPPED');
  assert.equal(loc.original.source, 'src/rt8-original.js');
});

test('rt9 callback error page: popup posts error payload, opener invoke recorded', { timeout: 60000 }, async () => {
  const r = await recordPage({
    url: `${srv.baseUrl}/rt9-main.html`,
    actions: async (page) => { await page.click('#open'); await page.waitForTimeout(1800); },
  });
  assert.ok(r.popups.length >= 1, `callback popup recorded, popups=${r.popups.length}`);
  const sends = r.events.filter((e) => e.kind === 'send');
  assert.ok(sends.some((s) => s.data.keys && s.data.keys.includes('type') && s.data.keys.includes('error')), 'error payload send recorded with type+error keys');
  assert.ok(r.events.some((e) => e.kind === 'invoke'), 'opener invocation recorded');
  assert.ok(!JSON.stringify(r.events).includes('SYNTHETIC_CODE'), 'no raw token values in events');
});
