'use strict';
// v8 tests: chained source maps, deeper dynamic import(), project
// import-edge attribution, graph DYNAMIC_IMPORTS edges, and the
// 200 -> 300 fixture count.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { resolveChainedLocation, resolveChainFromDir } = require('../src/sourcemap');
const { analyseDynamicImports } = require('../src/dynamicImport');
const { parseSource } = require('../src/parser');
const { analyzeFile, clearCache } = require('../src/analyze');
const { analyzeProject } = require('../src/project');
const { buildGraph } = require('../src/graph');

const FX = (p) => path.join(__dirname, '..', 'fixtures', p);
const ROOT = path.resolve(__dirname, '..');

function dynResolutions(code) {
  const parsed = parseSource({ content: code, filePath: 'probe.js' });
  assert.equal(parsed.ok, true, `probe must parse: ${parsed.errors.map((e) => e.message).join('; ')}`);
  return analyseDynamicImports({ ast: parsed.ast, content: code }).imports;
}

const CHAIN_MAP_1 = JSON.stringify({ version: 3, file: 'bundle.js', sources: ['intermediate.js'], sourcesContent: ['// intermediate\n'], names: [], mappings: 'AAAA' });
const CHAIN_MAP_2 = JSON.stringify({ version: 3, file: 'intermediate.js', sources: ['original.js'], sourcesContent: ['// original\n'], names: [], mappings: 'AAAA' });

test('v8 chained source map: bundle -> intermediate -> original resolves with the full chain', () => {
  const r = resolveChainedLocation({ mapRaws: [CHAIN_MAP_1, CHAIN_MAP_2], generatedLine: 1, generatedColumn: 0 });
  assert.equal(r.status, 'MAPPED');
  assert.deepEqual(r.original, { source: 'original.js', line: 1, column: 0, name: null });
  assert.deepEqual(r.chain.map((c) => c.source), ['intermediate.js', 'original.js']);
  assert.equal(r.chain.length, 2);
  assert.equal(r.missingLink, null);
});

test('v8 chained source map: missing intermediate map is BROKEN_CHAIN naming the link and source', () => {
  const r = resolveChainedLocation({ mapRaws: [CHAIN_MAP_1, null], generatedLine: 1, generatedColumn: 0 });
  assert.equal(r.status, 'BROKEN_CHAIN');
  assert.equal(r.original, null);
  assert.equal(r.missingLink, 1);
  assert.equal(r.missingSource, 'intermediate.js');
  assert.equal(r.chain.length, 1);
  assert.equal(r.chain[0].source, 'intermediate.js');
});

test('v8 chained source map: unmapped position at link 2 is UNMAPPED, chain kept', () => {
  const empty = JSON.stringify({ version: 3, file: 'intermediate.js', sources: ['original.js'], sourcesContent: ['// original\n'], names: [], mappings: '' });
  const r = resolveChainedLocation({ mapRaws: [CHAIN_MAP_1, empty], generatedLine: 1, generatedColumn: 0 });
  assert.equal(r.status, 'UNMAPPED');
  assert.equal(r.missingLink, 1);
  assert.equal(r.chain.length, 1);
});

test('v8 chained source map: invalid map at link 2 is INVALID_MAP, never a fabricated original', () => {
  const r = resolveChainedLocation({ mapRaws: [CHAIN_MAP_1, '{not json'], generatedLine: 1, generatedColumn: 0 });
  assert.equal(r.status, 'INVALID_MAP');
  assert.equal(r.original, null);
});

test('v8 chained source map: no maps is NO_MAP', () => {
  const r = resolveChainedLocation({ mapRaws: [], generatedLine: 1, generatedColumn: 0 });
  assert.equal(r.status, 'NO_MAP');
  assert.equal(r.original, null);
});

test('v8 chained source map from disk: fixture 201 resolves to original.js', () => {
  const r = resolveChainFromDir({ dir: FX('201-sourcemap-chain'), bundleFile: 'bundle.js', generatedLine: 1, generatedColumn: 0 });
  assert.equal(r.status, 'MAPPED');
  assert.equal(r.original.source, 'original.js');
  assert.deepEqual(r.chain.map((c) => c.source), ['intermediate.js', 'original.js']);
});

test('v8 chained source map from disk: fixture 202 is BROKEN_CHAIN on the missing intermediate map', () => {
  const r = resolveChainFromDir({ dir: FX('202-sourcemap-chain-broken-map'), bundleFile: 'bundle.js', generatedLine: 1, generatedColumn: 0 });
  assert.equal(r.status, 'BROKEN_CHAIN');
  assert.equal(r.missingSource, 'intermediate.js');
  assert.equal(r.missingMap, 'intermediate.js.map');
  assert.equal(r.chain.length, 1);
});

test('v8 chained source map from disk: fixture 203 is UNMAPPED at link 2', () => {
  const r = resolveChainFromDir({ dir: FX('203-sourcemap-chain-unmapped'), bundleFile: 'bundle.js', generatedLine: 1, generatedColumn: 0 });
  assert.equal(r.status, 'UNMAPPED');
  assert.equal(r.missingLink, 1);
});

test('v8 chained source map from disk: fixture 204 inline base64 chain resolves', () => {
  const r = resolveChainFromDir({ dir: FX('204-sourcemap-chain-inline'), bundleFile: 'bundle.js', generatedLine: 1, generatedColumn: 0 });
  assert.equal(r.status, 'MAPPED');
  assert.equal(r.original.source, 'original.js');
  assert.equal(r.chain.length, 2);
});

test('v8 chained source map from disk: fixture 205 is INVALID_MAP at link 2', () => {
  const r = resolveChainFromDir({ dir: FX('205-sourcemap-chain-invalid'), bundleFile: 'bundle.js', generatedLine: 1, generatedColumn: 0 });
  assert.equal(r.status, 'INVALID_MAP');
  assert.equal(r.original, null);
});

test('v8 chained source map from disk: fixture 206 maps the position but flags the missing original file', () => {
  const r = resolveChainFromDir({ dir: FX('206-sourcemap-chain-missing-source'), bundleFile: 'bundle.js', generatedLine: 1, generatedColumn: 0 });
  assert.equal(r.status, 'MAPPED');
  assert.equal(r.original.source, 'original.js');
  assert.equal(r.missingSource, 'original.js');
  assert.match(r.reason, /not on disk/);
});

test('v8 dynamic import: template expression that is a string const is STATIC_RESOLVED', () => {
  const imps = dynResolutions("const MOD = 'auth';\nimport(`./handlers/${MOD}.js`);\n");
  assert.equal(imps.length, 1);
  assert.equal(imps[0].resolution, 'STATIC_RESOLVED');
  assert.equal(imps[0].specifier, './handlers/auth.js');
});

test('v8 dynamic import: const template specifier resolves through the const table', () => {
  const imps = dynResolutions("const MOD = 'auth';\nconst SPEC = `./handlers/${MOD}.js`;\nimport(SPEC);\n");
  assert.equal(imps[0].resolution, 'STATIC_RESOLVED');
  assert.equal(imps[0].specifier, './handlers/auth.js');
});

test('v8 dynamic import: chained string consts resolve to a static specifier', () => {
  const imps = dynResolutions("const DIR = './handlers/';\nconst MOD = DIR + 'auth';\nimport(MOD + '.js');\n");
  assert.equal(imps[0].resolution, 'STATIC_RESOLVED');
  assert.equal(imps[0].specifier, './handlers/auth.js');
});

test('v8 dynamic import: known-prefix template + variable is PARTIALLY_RESOLVED with the prefix recorded', () => {
  const imps = dynResolutions("async function load(name) { await import(`./handlers/${name}.js`); }\n");
  assert.equal(imps[0].resolution, 'PARTIALLY_RESOLVED');
  assert.equal(imps[0].prefix, './handlers/');
  assert.equal(imps[0].specifier, './handlers/');
});

test('v8 dynamic import: plus-concat with a known leftmost prefix is PARTIALLY_RESOLVED', () => {
  const imps = dynResolutions("async function load(name) { await import('./handlers/' + name + '.js'); }\n");
  assert.equal(imps[0].resolution, 'PARTIALLY_RESOLVED');
  assert.equal(imps[0].prefix, './handlers/');
  assert.equal(imps[0].kind, 'concat-prefix');
});

test('v8 dynamic import: bare variable stays UNKNOWN, never forced', () => {
  const imps = dynResolutions("async function load(spec) { await import(spec); }\n");
  assert.equal(imps[0].resolution, 'UNKNOWN');
  const cfg = dynResolutions("const CFG = { mod: './auth.js' };\nimport(CFG.mod);\n");
  assert.equal(cfg[0].resolution, 'UNKNOWN');
});

test('v8 dynamic import: imports in async / .then / .catch / class / loop contexts are all found', () => {
  const code = [
    "async function a() { await import('./a.js'); }",
    "import('./b.js').then((m) => m.go());",
    "import('./c.js').catch(() => import('./d.js'));",
    "class C { async load() { await import('./e.js'); } }",
    "async function f(ns) { for (const n of ns) { await import(`./mods/${n}.js`); } }",
  ].join('\n');
  const imps = dynResolutions(code);
  assert.deepEqual(imps.map((i) => i.resolution),
    ['STATIC_RESOLVED', 'STATIC_RESOLVED', 'STATIC_RESOLVED', 'STATIC_RESOLVED', 'STATIC_RESOLVED', 'PARTIALLY_RESOLVED']);
});

test('v8 project import edges: static import attributes the handler module listener to main.js', () => {
  const p = analyzeProject(FX('231-dynamic-import-listener-module'));
  assert.equal(p.listeners.length, 1);
  assert.equal(p.importEdges.length, 1);
  const edge = p.importEdges[0];
  assert.equal(edge.fromFile, 'main.js');
  assert.equal(edge.toFile, 'handler.js');
  assert.equal(edge.resolution, 'STATIC_RESOLVED');
  assert.equal(edge.attributed, true);
  assert.equal(edge.importedListeners, 1);
  assert.equal(edge.importedListenerIds.length, 1);
  assert.equal(edge.importedListenerIds[0], p.listeners[0].id);
  const main = p.perFile.find((f) => f.file === 'main.js');
  assert.equal(main.importedListeners, 1);
});

test('v8 project import edges: static import attributes the sender module sender to main.js', () => {
  const p = analyzeProject(FX('232-dynamic-import-sender-module'));
  assert.equal(p.senders.length, 1);
  const edge = p.importEdges[0];
  assert.equal(edge.toFile, 'sender.js');
  assert.equal(edge.attributed, true);
  assert.equal(edge.importedSenders, 1);
});

test('v8 project import edges: bare-variable import attributes NOTHING', () => {
  const p = analyzeProject(FX('233-dynamic-import-unknown-module'));
  assert.equal(p.listeners.length, 1);
  assert.equal(p.listeners[0].file, 'handler.js');
  const edge = p.importEdges[0];
  assert.equal(edge.resolution, 'UNKNOWN');
  assert.equal(edge.attributed, false);
  assert.equal(edge.toFile, null);
  assert.equal(edge.importedListeners, 0);
});

test('v8 graph: dynamic import gets a labelled DYNAMIC_IMPORTS edge to a module node', () => {
  const g = buildGraph({ content: "import('./handler.js').then((m) => m.go());\n", filePath: 'probe.js' });
  assert.equal(g.ok, true);
  const mods = g.nodes.filter((n) => n.kind === 'module');
  assert.equal(mods.length, 1);
  assert.equal(mods[0].label, './handler.js');
  const edges = g.edges.filter((e) => e.kind === 'DYNAMIC_IMPORTS');
  assert.equal(edges.length, 1);
  assert.equal(edges[0].to, mods[0].id);
  const unknown = buildGraph({ content: "async function load(s) { await import(s); }\n", filePath: 'probe2.js' });
  const unknownMods = unknown.nodes.filter((n) => n.kind === 'module');
  assert.equal(unknownMods.length, 1);
  assert.equal(unknownMods[0].resolution, 'UNKNOWN');
});

test('v8 discovery: aliased, array and reassigned callbacks resolve (neighbours of 14)', () => {
  clearCache();
  const aliased = analyzeFile(FX('244-callback-aliased-ref.js'));
  assert.equal(aliased.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
  clearCache();
  const arr = analyzeFile(FX('256-callback-array-handler.js'));
  assert.equal(arr.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
  clearCache();
  const reassigned = analyzeFile(FX('258-callback-let-reassigned.js'));
  assert.equal(reassigned.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
  clearCache();
  const assigned = analyzeFile(FX('257-callback-map-handler.js'));
  assert.equal(assigned.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
});

test('v8 fixtures: manifest holds 300 fixtures (200 -> 300) — updated by v9 to 339, by v10 to 366, by v11 to 374, by v12 to 1463, by v13 to 1477, by v14 to 1489, by v18 to 1499', () => {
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

test('v8 chained-map projects: benchmark counts for 201-206 hold (3/3, 3/3, 3/3, 3/3, 3/3, 2/2)', () => {
  const expected = { '201-sourcemap-chain': 3, '202-sourcemap-chain-broken-map': 3, '203-sourcemap-chain-unmapped': 3, '204-sourcemap-chain-inline': 3, '205-sourcemap-chain-invalid': 3, '206-sourcemap-chain-missing-source': 2 };
  for (const [dir, n] of Object.entries(expected)) {
    const p = analyzeProject(FX(dir));
    assert.equal(p.listeners.length, n, `${dir} listeners`);
    assert.equal(p.senders.length, n, `${dir} senders`);
  }
});
