'use strict';
// v12 — parameterised synthetic fixture generator.
//
// Produces labelled fixture variants across the pattern matrix:
//   listener shapes x validation kinds x sink kinds x data styles
//   (+ framework-wrapper shapes x a validation/sink/data subset)
// with ground truth derived from the generator's own construction
// parameters — never hand-waved. Every generated fixture is a real
// file under fixtures/generated/ with a manifest entry, so it goes
// through the same manifest + benchmark path as hand-written ones.
//
// The generator itself is tested (tests/v12.test.js): a sample is
// regenerated into a temp dir and the analyser's verdicts are asserted
// against the construction parameters, and the committed generated/
// directory must match a fresh generation exactly — so a mislabelled
// generated fixture is caught, not silently benchmarked.
//
// Usage:
//   node src/harness/generate-fixtures.js [--out fixtures/generated]
//   [--dry-run]   (print counts, write nothing)
// The manifest is updated idempotently: previous `generated/` entries
// are replaced, hand-written entries are untouched and keep their order.
const fs = require('fs');
const path = require('path');

const ORIGIN = 'https://app.example.com';
const HOST = 'app.example.com';

// ---- validation kinds: guard snippet + expected origin state ----
const VALIDATIONS = [
  { id: 'exact-literal', state: 'EXACT_ORIGIN_VALIDATION', pre: '', guard: (o) => `if (${o} !== '${ORIGIN}') return;` },
  { id: 'exact-location-origin', state: 'EXACT_ORIGIN_VALIDATION', pre: '', guard: (o) => `if (${o} !== window.location.origin) return;` },
  { id: 'allowlist-includes', state: 'ALLOWLIST_VALIDATION', pre: `const ALLOWED = ['${ORIGIN}', 'https://partner.example.com'];`, guard: (o) => `if (!ALLOWED.includes(${o})) return;` },
  { id: 'allowlist-has', state: 'ALLOWLIST_VALIDATION', pre: `const ALLOWED = new Set(['${ORIGIN}']);`, guard: (o) => `if (!ALLOWED.has(${o})) return;` },
  { id: 'allowlist-some', state: 'ALLOWLIST_VALIDATION', pre: `const ALLOWED = ['${ORIGIN}'];`, guard: (o) => `if (!ALLOWED.some((a) => a === ${o})) return;` },
  { id: 'regex-anchored', state: 'REGEX_VALIDATION', pre: '', guard: (o) => `if (!/^https:\\/\\/app\\.example\\.com$/.test(${o})) return;` },
  { id: 'regex-unanchored', state: 'REGEX_VALIDATION', pre: '', guard: (o) => `if (!/app\\.example\\.com/.test(${o})) return;` },
  { id: 'hostname', state: 'HOSTNAME_ONLY_VALIDATION', pre: '', guard: (o) => `const host = new URL(${o}).hostname;\nif (host !== '${HOST}') return;` },
  { id: 'url-component', state: 'URL_COMPONENT_VALIDATION', pre: '', guard: (o) => `if (new URL(${o}).protocol !== 'https:') return;` },
  { id: 'partial-startswith', state: 'PARTIAL_VALIDATION', pre: '', guard: (o) => `if (!${o}.startsWith('https://app.example')) return;` },
  { id: 'partial-indexof', state: 'PARTIAL_VALIDATION', pre: '', guard: (o) => `if (${o}.indexOf('${ORIGIN}') !== 0) return;` },
  { id: 'indirect-helper', state: 'INDIRECT_VALIDATION', pre: `function isTrustedOrigin(origin) {\n  return origin === '${ORIGIN}';\n}`, guard: (o) => `if (!isTrustedOrigin(${o})) return;` },
  { id: 'none-reads-origin', state: 'ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED', pre: '', guard: (o) => `const checkedOrigin = ${o};` },
  { id: 'none-no-origin', state: 'NO_ORIGIN_ACCESS_OBSERVED', pre: '', guard: () => '' },
];

// ---- sink kinds: sink snippet + expected sender counts ----
const SINKS = [
  { id: 'wildcard', senders: 1, senderOrigins: ['WILDCARD'], sink: (d) => `window.parent.postMessage(${d}, '*');` },
  { id: 'addressed', senders: 1, senderOrigins: ['STATIC'], sink: (d) => `window.parent.postMessage(${d}, '${ORIGIN}');` },
  { id: 'fetch', senders: 0, senderOrigins: [], sink: (d) => `fetch('/api/apply', { method: 'POST', body: JSON.stringify(${d}) });` },
  { id: 'innerhtml', senders: 0, senderOrigins: [], sink: (d) => `document.body.innerHTML = ${d};` },
];

// ---- data styles: how event.data reaches the sink (the taint axis) ----
const DATA_STYLES = ['direct', 'aliased', 'destructured'];
function dataFor(style, base, sinkKind) {
  if (style === 'direct') return { decl: '', expr: sinkKind === 'innerhtml' ? `${base}.html` : base };
  if (style === 'aliased') return { decl: `const d = ${base};`, expr: sinkKind === 'innerhtml' ? 'd.html' : 'd' };
  return {
    decl: sinkKind === 'innerhtml' ? `const { html } = ${base};` : `const { token } = ${base};`,
    expr: sinkKind === 'innerhtml' ? 'html' : 'token',
  };
}

function ind(lines, n) {
  const pad = ' '.repeat(n);
  return lines.map((l) => (l ? pad + l : l)).join('\n');
}

// ---- listener shapes: render(preamble, bodyLines, validation) -> source ----
// origin/base are the expressions the shape uses for event.origin / event.data.
const CORE_SHAPES = [
  {
    id: 'inline', origin: 'event.origin', base: 'event.data',
    render: (pre, body) => `${pre}window.addEventListener('message', (event) => {\n${ind(body, 2)}\n});\n`,
  },
  {
    id: 'onmessage', origin: 'event.origin', base: 'event.data',
    render: (pre, body) => `${pre}window.onmessage = (event) => {\n${ind(body, 2)}\n};\n`,
  },
  {
    id: 'aliased', origin: 'event.origin', base: 'event.data',
    render: (pre, body) => `${pre}function onMessage(event) {\n${ind(body, 2)}\n}\nwindow.addEventListener('message', onMessage);\n`,
  },
  {
    id: 'class-method', origin: 'event.origin', base: 'event.data',
    render: (pre, body) => `${pre}class MessageHandler {\n  onMessage(event) {\n${ind(body, 4)}\n  }\n}\nconst handler = new MessageHandler();\nwindow.addEventListener('message', handler.onMessage);\n`,
  },
  {
    id: 'wrapper', origin: 'event.origin', base: 'event.data',
    render: (pre, body) => `${pre}function registerMessageHandler(fn) {\n  window.addEventListener('message', fn);\n}\nfunction handleAuth(event) {\n${ind(body, 2)}\n}\nregisterMessageHandler(handleAuth);\n`,
  },
  {
    id: 'destructured', origin: 'origin', base: 'data',
    // Destructuring `origin` IS an origin read, so the none-no-origin
    // variant destructures data only — otherwise the construction
    // parameter (no origin read) would contradict the source.
    render: (pre, body, validation) => {
      const param = validation.id === 'none-no-origin' ? '{ data }' : '{ origin, data }';
      return `${pre}window.addEventListener('message', (${param}) => {\n${ind(body, 2)}\n});\n`;
    },
  },
];

// Framework wrappers use the same stub shapes as hand-written fixtures
// 121/124/126/128 (a local stub that invokes its argument immediately,
// so the analyser sees the real registration). The handler is a named
// function except Angular, which registers inline in the constructor.
const FRAMEWORK_SHAPES = [
  {
    id: 'react-useeffect', origin: 'event.origin', base: 'event.data',
    render: (pre, body) => `function useEffect(fn, deps) { fn(); }\n${pre}function handleAuth(event) {\n${ind(body, 2)}\n}\n\nuseEffect(() => {\n  window.addEventListener('message', handleAuth);\n  return () => window.removeEventListener('message', handleAuth);\n}, []);\n`,
  },
  {
    id: 'vue-onmounted', origin: 'event.origin', base: 'event.data',
    render: (pre, body) => `function onMounted(fn) { fn(); }\n${pre}function onMsg(event) {\n${ind(body, 2)}\n}\n\nonMounted(() => { window.addEventListener('message', onMsg); });\n`,
  },
  {
    id: 'angular-constructor', origin: 'event.origin', base: 'event.data',
    render: (pre, body) => `${pre}class AuthService {\n  constructor() {\n    window.addEventListener('message', (event) => {\n${ind(body, 6)}\n    });\n  }\n}\nnew AuthService();\n`,
  },
  {
    id: 'svelte-onmount', origin: 'event.origin', base: 'event.data',
    render: (pre, body) => `function onMount(fn) { fn(); }\n${pre}function handleAuth(event) {\n${ind(body, 2)}\n}\n\nonMount(() => {\n  window.addEventListener('message', handleAuth);\n  return () => window.removeEventListener('message', handleAuth);\n});\n`,
  },
];

// Framework subset: fewer validations/sinks/data styles — the point is
// the wrapper axis, not re-proving every validation through every stub.
const FW_VALIDATION_IDS = ['exact-literal', 'allowlist-includes', 'regex-anchored', 'url-component', 'none-no-origin'];
const FW_SINK_IDS = ['wildcard', 'fetch'];
const FW_DATA_STYLES = ['direct', 'aliased'];

function buildOne({ shape, validation, sink, dataStyle }) {
  const pre = validation.pre ? `${validation.pre}\n` : '';
  const guard = validation.guard(shape.origin);
  const data = dataFor(dataStyle, shape.base, sink.id);
  const body = [];
  if (guard) body.push(...guard.split('\n'));
  if (data.decl) body.push(data.decl);
  body.push(sink.sink(data.expr));
  const source = `// v12 generated fixture: shape=${shape.id} validation=${validation.id} sink=${sink.id} data=${dataStyle}\n// Ground truth is the construction parameter, not a hand label.\n${shape.render(pre, body, validation)}`;
  return {
    file: `gen-${shape.id}-${validation.id}-${sink.id}-${dataStyle}.js`,
    source,
    expected: {
      listeners: 1,
      senders: sink.senders,
      originStates: [validation.state],
      senderTargetOrigins: sink.senderOrigins,
    },
    params: { shape: shape.id, validation: validation.id, sink: sink.id, data: dataStyle },
  };
}

function generateAll() {
  const out = [];
  for (const shape of CORE_SHAPES) {
    for (const validation of VALIDATIONS) {
      for (const sink of SINKS) {
        for (const dataStyle of DATA_STYLES) out.push(buildOne({ shape, validation, sink, dataStyle }));
      }
    }
  }
  const fwValidations = VALIDATIONS.filter((v) => FW_VALIDATION_IDS.includes(v.id));
  const fwSinks = SINKS.filter((s) => FW_SINK_IDS.includes(s.id));
  for (const shape of FRAMEWORK_SHAPES) {
    for (const validation of fwValidations) {
      for (const sink of fwSinks) {
        for (const dataStyle of FW_DATA_STYLES) out.push(buildOne({ shape, validation, sink, dataStyle }));
      }
    }
  }
  return out;
}

function manifestEntry(g) {
  return {
    file: `generated/${g.file}`,
    listeners: g.expected.listeners,
    senders: g.expected.senders,
    originStates: g.expected.originStates,
    senderTargetOrigins: g.expected.senderTargetOrigins,
    notes: `v12 generated: shape=${g.params.shape} validation=${g.params.validation} sink=${g.params.sink} data=${g.params.data}`,
  };
}

function writeGenerated({ root, outDir, dryRun = false } = {}) {
  const projectRoot = root || path.resolve(__dirname, '..', '..');
  const dir = outDir || path.join(projectRoot, 'fixtures', 'generated');
  const all = generateAll();
  if (dryRun) return { generated: all, dir, wrote: 0 };
  fs.mkdirSync(dir, { recursive: true });
  // Clear stale generated files first so a shrinking matrix leaves none.
  for (const n of fs.readdirSync(dir)) {
    if (n.startsWith('gen-') && n.endsWith('.js')) fs.unlinkSync(path.join(dir, n));
  }
  for (const g of all) fs.writeFileSync(path.join(dir, g.file), g.source);
  // Manifest: replace previous generated/ entries, keep hand-written order.
  const manifestPath = path.join(projectRoot, 'fixtures', 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.fixtures = manifest.fixtures.filter((fx) => !(fx.file || '').startsWith('generated/'));
  for (const g of all) manifest.fixtures.push(manifestEntry(g));
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  return { generated: all, dir, wrote: all.length, manifestTotal: manifest.fixtures.length };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const outIdx = args.indexOf('--out');
  const outDir = outIdx >= 0 ? path.resolve(args[outIdx + 1]) : null;
  const r = writeGenerated({ outDir, dryRun });
  console.log(`generator: ${r.generated.length} fixtures (${CORE_SHAPES.length} core shapes x ${VALIDATIONS.length} validations x ${SINKS.length} sinks x ${DATA_STYLES.length} data styles + ${FRAMEWORK_SHAPES.length} framework shapes x ${FW_VALIDATION_IDS.length} validations x ${FW_SINK_IDS.length} sinks x ${FW_DATA_STYLES.length} data styles)`);
  if (dryRun) console.log('dry run — wrote nothing');
  else console.log(`wrote ${r.wrote} files to ${r.dir}; manifest total ${r.manifestTotal}`);
}

module.exports = { generateAll, buildOne, writeGenerated, manifestEntry, VALIDATIONS, SINKS, DATA_STYLES, CORE_SHAPES, FRAMEWORK_SHAPES };
