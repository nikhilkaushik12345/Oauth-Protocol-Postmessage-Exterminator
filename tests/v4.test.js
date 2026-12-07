'use strict';
// v4: framework abstractions, dynamic import(), deep dataflow, Set/Map + switch
// allowlists, callback nonce/state, chained source maps.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { analyzeSource, analyzeFile } = require('../src/analyze');
const { analyzeProject } = require('../src/project');
const { analyseDynamicImports } = require('../src/dynamicImport');
const FIXTURES = path.join(__dirname, '..', 'fixtures');

function fixture(name) { return analyzeFile(path.join(FIXTURES, name)); }

test('v4: Set.has allowlist is ALLOWLIST (fixture 57 — previously missed by us and CodeQL)', () => {
  const r = fixture('57-set-has-gap.js');
  assert.equal(r.listeners.length, 1);
  assert.equal(r.originAnalyses[0].state, 'ALLOWLIST_VALIDATION');
});

test('v4: switch-case exact origin is EXACT (fixture 46)', () => {
  const r = fixture('46-switch-origin.js');
  assert.equal(r.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
});

test('v4: switch with unguarded default still reports unguarded sink (fixture 94)', () => {
  const r = fixture('94-switch-default-unguarded.js');
  assert.equal(r.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
  const cf = r.dataflows[0].controlFlow;
  assert.equal(cf.operations.some((o) => o.guardKind === 'unguarded'), true, `guardKinds=${JSON.stringify(cf.operations.map((o) => o.guardKind))}`);
});

test('v4: framework wrappers resolve callbacks and senders', () => {
  const react = fixture('83-react-useeffect.js');
  assert.equal(react.listeners.length, 1);
  assert.equal(react.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
  const bus = fixture('85-message-bus.js');
  assert.equal(bus.listeners.length, 1);
  assert.equal(bus.senders.length, 0); // subscribe-only fixture: publish side is 86
  const sdk = fixture('86-sdk-send-wrapper.js');
  assert.equal(sdk.senders.length, 1);
  assert.equal(sdk.senders[0].targetOrigin.classification, 'STATIC');
  const emitter = fixture('112-emitter-on.js');
  assert.equal(emitter.listeners.length, 1);
  const angular = fixture('111-angular-service.js');
  assert.equal(angular.listeners.length, 1);
});

test('v4: dynamic import resolution — static yes, template yes, variable UNKNOWN', () => {
  const { parseSource } = require('../src/parser');
  const a = analyseDynamicImports({ ast: parseSource({ content: "import('./helper.js').then(m => m.check(event));" }).ast, content: "import('./helper.js')" });
  assert.equal(a.imports[0].resolution, 'STATIC_RESOLVED');
  // v8 behaviour change (deliberate, analyser strictly stronger): a
  // template expression that is a string const IS statically resolvable,
  // so `./${name}.js` with const name = 'helper' is STATIC_RESOLVED
  // ('./helper.js'), not merely PARTIALLY_RESOLVED. The old expectation
  // encoded the v4 limitation (only StringLiteral expressions counted).
  // A genuinely dynamic part still yields PARTIALLY_RESOLVED — see the
  // v8 pin below and fixtures 207/210/220/221/224/225/238.
  const b = analyseDynamicImports({ ast: parseSource({ content: "const name = 'helper'; import(`./${name}.js`);" }).ast, content: "import(`./${name}.js`)" });
  assert.equal(b.imports[0].resolution, 'STATIC_RESOLVED');
  assert.equal(b.imports[0].specifier, './helper.js');
  const b2 = analyseDynamicImports({ ast: parseSource({ content: "async function load(name) { await import(`./handlers/${name}.js`); }" }).ast, content: "import(`./handlers/${name}.js`)" });
  assert.equal(b2.imports[0].resolution, 'PARTIALLY_RESOLVED');
  assert.equal(b2.imports[0].prefix, './handlers/');
  const c = analyseDynamicImports({ ast: parseSource({ content: 'import(spec).then(m => m.run());' }).ast, content: 'import(spec)' });
  assert.equal(c.imports[0].resolution, 'UNKNOWN');
  const d = fixture('87-dynamic-import-static.js');
  assert.equal(d.dynamicImports[0].resolution, 'STATIC_RESOLVED');
  const e = fixture('89-dynamic-import-variable.js');
  assert.equal(e.dynamicImports[0].resolution, 'UNKNOWN');
});

test('v4: 5-hop dataflow reaches the sink through object properties and destructuring', () => {
  const five = fixture('95-multi-hop-5.js');
  const mh = five.dataflows[0].multiHop;
  assert.equal(mh.reachesSink, true);
  assert.ok(mh.maxDepth >= 4, `5-hop depth is ${mh.maxDepth}`);
  const obj = fixture('96-object-property-dataflow.js');
  assert.equal(obj.dataflows[0].multiHop.reachesSink, true);
  assert.ok(obj.dataflows[0].multiHop.hops.some((h) => h.kind === 'object-property'));
  const des = fixture('99-destructured-token.js');
  assert.equal(des.dataflows[0].multiHop.reachesSink, true);
  assert.ok(des.dataflows[0].multiHop.hops.some((h) => h.kind === 'destructuring'));
});

test('v4: nested iframe / popup-chain senders are STATIC', () => {
  assert.equal(fixture('100-nested-iframe-sender.js').senders[0].targetOrigin.classification, 'STATIC');
  assert.equal(fixture('101-popup-chain-sender.js').senders[0].targetOrigin.classification, 'STATIC');
});

test('v4: callback nonce mismatch is an error path; state+PKCE success has all three paths', () => {
  const nm = fixture('103-callback-nonce-mismatch.js');
  assert.deepEqual(nm.callbackPage.paths.success, false);
  assert.equal(nm.callbackPage.paths.error, true);
  const ok = fixture('116-callback-state-pkce.js');
  assert.equal(ok.callbackPage.paths.success, true);
  assert.equal(ok.callbackPage.paths.error, true);
  assert.equal(ok.callbackPage.paths.stateCheck, true);
});

test('v4: hostname confusion traps stay HOSTNAME_ONLY, allowlist+regex stay distinct', () => {
  assert.equal(fixture('107-hostname-confusion.js').originAnalyses[0].state, 'HOSTNAME_ONLY_VALIDATION');
  assert.equal(fixture('108-origin-substring.js').originAnalyses[0].state, 'HOSTNAME_ONLY_VALIDATION');
  assert.equal(fixture('106-allowlist-set-map.js').originAnalyses[0].state, 'ALLOWLIST_VALIDATION');
  assert.equal(fixture('104-regex-config-flags.js').originAnalyses[0].state, 'REGEX_VALIDATION');
  assert.equal(fixture('110-regex-subdomain-trap.js').originAnalyses[0].state, 'REGEX_VALIDATION');
});

test('v4: chained source map project counts bundle and original listeners', () => {
  const r = analyzeProject(path.join(FIXTURES, '114-sourcemap-chained'));
  assert.equal(r.listeners.length, 2, `chained map project listeners=${r.listeners.length}`);
  assert.equal(r.senders.length, 2, `chained map project senders=${r.senders.length}`);
});

test('v4: sender targetOrigin from a const is DYNAMIC, never guessed static (fixture 117)', () => {
  const r = fixture('117-sender-config-origin.js');
  assert.equal(r.senders[0].targetOrigin.classification, 'DYNAMIC');
});

test('v4: removed-then-re-added listener yields two listeners (fixture 118)', () => {
  const r = fixture('118-listener-readd.js');
  assert.equal(r.listeners.length, 2);
});
