'use strict';
// Phase 2 — fixture mutation generator (continuous-improvement harness).
// Systematic, deterministic variants of listener/sender/validation/regex/
// callback forms. Each mutation declares its expected origin state, so the
// generated fixtures are labelled ground truth, not guesses.
const fs = require('fs');
const path = require('path');

const ORIGIN = 'https://app.example.com';
const TEMPLATES = {
  exact: `window.addEventListener('message', (event) => {
  if (event.origin !== '${ORIGIN}') return;
  window.parent.postMessage(event.data, '${ORIGIN}');
});
`,
  noOrigin: `window.addEventListener('message', (event) => {
  document.body.innerHTML = event.data.html;
});
`,
  regex: `window.addEventListener('message', (event) => {
  if (!/^https:\\/\\/app\\.example\\.com$/.test(event.origin)) return;
  window.parent.postMessage(event.data, '${ORIGIN}');
});
`,
  wildcardSender: `window.opener.postMessage({ type: 'hi' }, '*');
`,
};

// Each transform: (content) -> { content, expectedState, expectedSenders, expectedSenderOrigins, note }
const TRANSFORMS = {
  swapOriginString: {
    note: 'origin string changed; state unchanged',
    apply: (c) => ({ content: c.replaceAll(ORIGIN, 'https://other.example.com'), expectedState: 'EXACT_ORIGIN_VALIDATION', expectedSenders: 1, expectedSenderOrigins: ['STATIC'] }),
  },
  guardToAllowlist: {
    note: 'exact guard replaced by allowlist',
    apply: (c) => ({
      content: `const ALLOWED = ['${ORIGIN}'];\n` + c.replace(`if (event.origin !== '${ORIGIN}') return;`, `if (!ALLOWED.includes(event.origin)) return;`),
      expectedState: 'ALLOWLIST_VALIDATION', expectedSenders: 1, expectedSenderOrigins: ['STATIC'],
    }),
  },
  guardToRegexPartial: {
    note: 'exact guard replaced by unanchored regex',
    apply: (c) => ({
      content: c.replace(`if (event.origin !== '${ORIGIN}') return;`, `if (!/app\\.example\\.com/.test(event.origin)) return;`),
      expectedState: 'REGEX_VALIDATION', expectedSenders: 1, expectedSenderOrigins: ['STATIC'],
    }),
  },
  guardToHostname: {
    note: 'exact guard replaced by hostname-only check (two-line form, like fixture 06)',
    apply: (c) => ({
      content: c.replace(`if (event.origin !== '${ORIGIN}') return;`, `const host = new URL(event.origin).hostname;\n  if (host !== 'app.example.com') return;`),
      expectedState: 'HOSTNAME_ONLY_VALIDATION', expectedSenders: 1, expectedSenderOrigins: ['STATIC'],
    }),
  },
  dropGuard: {
    note: 'guard removed; origin still read, no validation established',
    apply: (c) => ({
      content: c.replace(`  if (event.origin !== '${ORIGIN}') return;\n`, `  const _origin = event.origin;\n`),
      expectedState: 'ORIGIN_ACCESSED_NO_VALIDATION_ESTABLISHED', expectedSenders: 1, expectedSenderOrigins: ['STATIC'],
    }),
  },
  senderToWildcard: {
    // v18 fix: String.replace replaces the FIRST occurrence, which is
    // the guard's origin — the old code turned the guard into
    // `event.origin !== '*'` (a dead-exact check: no serialized origin
    // is ever '*') while leaving the sender STATIC, so the declared
    // WILDCARD expectation never matched the content. The replace now
    // targets the postMessage call itself; the guard stays live EXACT
    // and the sender becomes WILDCARD, as declared.
    note: 'sender targetOrigin changed to *',
    apply: (c) => ({
      content: c.replace(`postMessage(event.data, '${ORIGIN}')`, `postMessage(event.data, '*')`),
      expectedState: 'EXACT_ORIGIN_VALIDATION', expectedSenders: 1, expectedSenderOrigins: ['WILDCARD'],
    }),
  },
  wrapAsync: {
    note: 'callback wrapped async; state unchanged',
    apply: (c) => ({
      content: c.replace(`(event) => {`, `async (event) => {`),
      expectedState: 'EXACT_ORIGIN_VALIDATION', expectedSenders: 1, expectedSenderOrigins: ['STATIC'],
    }),
  },
  renameEventParam: {
    note: 'event param renamed e->evt; state unchanged',
    apply: (c) => ({
      content: c.replace(/\(event\)/g, '(evt)').replace(/event\./g, 'evt.'),
      expectedState: 'EXACT_ORIGIN_VALIDATION', expectedSenders: 1, expectedSenderOrigins: ['STATIC'],
    }),
  },
};

function generate({ outDir, templates = ['exact'] } = {}) {
  const dir = outDir || path.join(__dirname, 'generated');
  fs.mkdirSync(dir, { recursive: true });
  const entries = [];
  for (const tplName of templates) {
    const base = TEMPLATES[tplName];
    if (!base) continue;
    for (const [tName, t] of Object.entries(TRANSFORMS)) {
      // dropGuard / guardTo* only apply to the exact template; senderToWildcard
      // needs a sender; skip transforms that leave the template unchanged.
      let out;
      try { out = t.apply(base); } catch { continue; }
      if (out.content === base) continue;
      const file = `gen-${tplName}-${tName}.js`;
      fs.writeFileSync(path.join(dir, file), out.content);
      entries.push({ file, listeners: 1, originStates: [out.expectedState], senders: out.expectedSenders, senderTargetOrigins: out.expectedSenderOrigins, notes: `mutation ${tName} on ${tplName}: ${t.note}` });
    }
  }
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ fixtures: entries, version: '2.0.0', notes: 'Generated mutations — labelled ground truth from the transform, not from the analyser.' }, null, 2));
  return { dir, entries };
}

module.exports = { generate, TRANSFORMS, TEMPLATES };
