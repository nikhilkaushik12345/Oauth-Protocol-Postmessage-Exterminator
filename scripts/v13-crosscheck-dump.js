'use strict';
// v13 cross-check helper: dump per-fixture analyser truth (listener states,
// operation guard links, sender target origins) as JSON for joining with
// Semgrep/CodeQL findings. Synthetic fixtures only.
const fs = require('fs');
const path = require('path');
const { analyzeFile } = require('../src/analyze');
const { analyzeProject } = require('../src/project');

const root = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'fixtures', 'manifest.json'), 'utf8'));
const out = [];
for (const fx of manifest.fixtures) {
  let r;
  try {
    if (fx.project) r = analyzeProject(path.join(root, 'fixtures', fx.project));
    else r = analyzeFile(path.join(root, 'fixtures', fx.file));
  } catch (e) {
    out.push({ fixture: fx.file || fx.project, error: String(e && e.message) });
    continue;
  }
  const listeners = (r.originAnalyses || []).map((oa) => ({
    state: oa.state,
    operations: (oa.operations || []).map((o) => ({ kind: o.kind, validationLinked: o.validationLinked, guardKind: o.guardKind })),
    validations: (oa.validations || []).map((v) => v.kind),
  }));
  const senders = (r.senders || []).map((s) => (s.targetOrigin && s.targetOrigin.classification) || s.targetOrigin || s.target || null);
  out.push({
    fixture: fx.file || fx.project,
    manifest: { listeners: fx.listeners, originStates: fx.originStates || null, senders: fx.senders, senderTargetOrigins: fx.senderTargetOrigins || null },
    listeners,
    senders,
    listenerCount: (r.listeners || []).length,
    senderCount: (r.senders || []).length,
  });
}
fs.writeFileSync('/tmp/v13-analyser-truth.json', JSON.stringify(out, null, 1));
console.log(`dumped ${out.length} fixtures`);
