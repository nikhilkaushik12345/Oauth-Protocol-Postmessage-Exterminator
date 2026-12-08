'use strict';
// v14 — record real runtime tracer sessions for the report timeline view.
// Runs the local demo flows (localhost only, synthetic credentials) through
// the CDP tracer and writes src/runtime/demo-sessions.json. The report
// generator reads that file; it never launches a browser itself, so
// `npm run report` stays fast and deterministic. Re-run after any demo
// flow change: `npm run record:demo`.
//
// Usage: node scripts/record-demo-sessions.js [--flows taint-leak,popup]
const fs = require('fs');
const path = require('path');
const { runFlow } = require('../src/runtime/demo');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'src', 'runtime', 'demo-sessions.json');
const DEFAULT_FLOWS = ['taint-leak', 'popup'];
const FORBIDDEN = ['SYNTHETIC_CODE', 'SYNTHETIC_ID_TOKEN', 'SYNTHETIC_ACCESS_TOKEN', 'SYNTHETIC_STATE'];

async function main() {
  const args = process.argv.slice(2);
  const flowsIdx = args.indexOf('--flows');
  const flows = flowsIdx >= 0 ? args[flowsIdx + 1].split(',').map((s) => s.trim()).filter(Boolean) : DEFAULT_FLOWS;
  const out = { generatedAt: new Date().toISOString(), generator: 'scripts/record-demo-sessions.js (v14)', provider: 'cdp', flows: {} };
  for (const flow of flows) {
    const r = await runFlow(flow, { provider: 'cdp' });
    const blob = JSON.stringify(r.timeline);
    for (const secret of FORBIDDEN) {
      if (blob.includes(secret)) throw new Error(`redaction: recorded timeline for ${flow} contains ${secret}`);
    }
    out.flows[flow] = {
      flow,
      provider: r.provider,
      baseUrl: r.baseUrl,
      sessionObserved: r.sessionObserved,
      expected: r.expected,
      summary: r.summary,
      timeline: r.timeline,
    };
    console.log(`${flow}: sends=${r.summary.sends} invokes=${r.summary.invokes} listeners=${r.summary.listenersRegistered} popups=${r.summary.popups} networkPosts=${r.summary.networkPosts} timelineEvents=${r.timeline.length} sessionObserved=${r.sessionObserved}`);
  }
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2), 'utf8');
  console.log(`Wrote ${OUT}`);
}

if (require.main === module) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
module.exports = { OUT, DEFAULT_FLOWS };
