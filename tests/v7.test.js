'use strict';
// v7 tests — 432-combo mutation matrix, canary tracer, research records,
// checklist wiring. Synthetic / localhost only. No live sites, no real
// OAuth, no real tokens.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('node:child_process');
const { buildFullMatrix, simulateCombo, runMatrixLive, LIVE_SUBSET } = require('../src/matrix');
const { runCanaryFlow } = require('../src/runtime/canary');
const { evaluateChecklist, formatChecklist } = require('../src/checklist');
const { scanDirectory } = require('../src/scan');

const ROOT = path.join(__dirname, '..');
const byId = (combos) => Object.fromEntries(combos.map((c) => [c.id, c]));

// ---- static matrix: 432 combinations ----
test('v7 matrix: full count is 432 (3 states x 6 response_types x 4 response_modes x 6 redirect_uris)', () => {
  const full = buildFullMatrix();
  assert.equal(full.total, 432);
  assert.equal(full.combos.length, 432);
  assert.equal(new Set(full.combos.map((c) => c.id)).size, 432, 'combo ids must be unique');
  assert.equal(full.summary.total, 432);
  assert.equal(full.summary.leak, 170, `leak combos=${full.summary.leak}`);
  assert.deepEqual(full.summary.byLandingPage, { success: 20, error: 280, start: 60, login: 72 });
  assert.deepEqual(full.summary.byCredentialLocation, { none: 262, query: 14, fragment: 156 });
});

// Regression: 'matrix --full' must reach the 432-combo branch. The CLI
// destructures argv as [cmd, arg, ...rest], so the flag lands in `arg`;
// an earlier parseFlags(rest) silently dropped it and the 4-mutation
// dance-break matrix ran instead. This test drives the real CLI.
test('v7 matrix CLI: matrix --full --json returns the 432-combo matrix', { timeout: 600000 }, () => {
  const out = execFileSync('node', ['src/index.js', 'matrix', '--full', '--json'], { cwd: ROOT, encoding: 'utf8', timeout: 590000 });
  const result = JSON.parse(out);
  assert.equal(result.total, 432, 'CLI --full must return the 432-combo matrix, not the 4-mutation subset');
  assert.equal(result.summary.leak, 170);
  assert.equal(result.live.liveTotal, LIVE_SUBSET.length);
});

test('v7 matrix: deterministic — two builds are identical', () => {
  assert.deepEqual(buildFullMatrix(), buildFullMatrix());
});

test('v7 matrix: invalid-state leaves the code in the URL (query)', () => {
  const c = simulateCombo({ state: 'invalid', responseType: 'code', responseMode: 'query', redirectUri: 'registered' });
  assert.equal(c.landingPage, 'error');
  assert.equal(c.credentialLocation, 'query');
  assert.equal(c.credentialChannel, 'query');
  assert.equal(c.leak, true);
  // Missing state is the same break: the RP rejects, the code stays live.
  const m = simulateCombo({ state: 'missing', responseType: 'code', responseMode: 'query', redirectUri: 'registered' });
  assert.equal(m.landingPage, 'error');
  assert.equal(m.credentialLocation, 'query');
});

test('v7 matrix: code+id_token moves the code into the fragment', () => {
  const c = simulateCombo({ state: 'invalid', responseType: 'code+id_token', responseMode: 'fragment', redirectUri: 'registered' });
  assert.equal(c.credentialLocation, 'fragment');
  assert.deepEqual(c.credentialTypes, ['code', 'id_token']);
  // The OIDC rule applies even in query mode: a fragment-requiring type
  // forces the whole response into the fragment.
  const q = simulateCombo({ state: 'invalid', responseType: 'code+id_token', responseMode: 'query', redirectUri: 'registered' });
  assert.equal(q.credentialChannel, 'fragment');
  assert.equal(q.credentialLocation, 'fragment');
  // code+token behaves the same way.
  const t = simulateCombo({ state: 'invalid', responseType: 'code+token', responseMode: 'query', redirectUri: 'registered' });
  assert.equal(t.credentialLocation, 'fragment');
});

test('v7 matrix: case-shifted redirect_uri lands on the error page', () => {
  const c = simulateCombo({ state: 'valid-attacker', responseType: 'code', responseMode: 'query', redirectUri: 'case-shifted' });
  assert.equal(c.landingPage, 'error');
  assert.equal(c.credentialLocation, 'query');
  assert.equal(c.leak, true);
  const s = simulateCombo({ state: 'valid-attacker', responseType: 'code', responseMode: 'query', redirectUri: 'suffixed' });
  assert.equal(s.landingPage, 'error');
  // …while the registered redirect_uri with a valid state is the happy path.
  const ok = simulateCombo({ state: 'valid-attacker', responseType: 'code', responseMode: 'query', redirectUri: 'registered' });
  assert.equal(ok.landingPage, 'success');
  assert.equal(ok.credentialLocation, 'none');
  assert.equal(ok.leak, false);
});

test('v7 matrix: form_post / web_message never put the credential in the URL; none issues nothing', () => {
  const fp = simulateCombo({ state: 'invalid', responseType: 'code', responseMode: 'form_post', redirectUri: 'registered' });
  assert.equal(fp.credentialChannel, 'form_post');
  assert.equal(fp.credentialLocation, 'none');
  assert.equal(fp.leak, false);
  const wm = simulateCombo({ state: 'invalid', responseType: 'code+token', responseMode: 'web_message', redirectUri: 'registered' });
  assert.equal(wm.credentialChannel, 'web_message');
  assert.equal(wm.credentialLocation, 'none');
  assert.equal(wm.leak, false);
  const none = simulateCombo({ state: 'valid-attacker', responseType: 'none', responseMode: 'query', redirectUri: 'registered' });
  assert.equal(none.landingPage, 'login');
  assert.equal(none.credentialLocation, 'none');
  assert.deepEqual(none.credentialTypes, []);
  // Start-page redirect_uri keeps the credential in the URL.
  const sp = simulateCombo({ state: 'invalid', responseType: 'id_token', responseMode: 'fragment', redirectUri: 'start-page' });
  assert.equal(sp.landingPage, 'start');
  assert.equal(sp.credentialLocation, 'fragment');
  assert.equal(sp.leak, true);
});

// ---- live-browser subset: 13 combos agree with the static model ----
// One shared browser, fresh context per combo (launch + 2.6 s settle +
// probe per combo), ~60-90 s for 13 combos. The timeout is the honest
// budget for a loaded machine.
test('v7 matrix live: 13-combo subset matches the static model (CDP)', { timeout: 600000 }, async () => {
  const live = await runMatrixLive({ provider: 'cdp' });
  assert.equal(live.liveTotal, LIVE_SUBSET.length);
  assert.equal(live.liveTotal, 13);
  for (const r of live.results) {
    assert.equal(r.matchesStatic, true, `${r.id}: live landing=${r.observed.landingPage} (predicted ${r.predicted.landingPage}), credential=${r.observed.credentialLocation} (predicted ${r.predicted.credentialLocation}), gadgets=[${r.observed.gadgetsFired.join(',')}]`);
    assert.ok(!JSON.stringify(r).includes('SYNTHETIC_CODE'), `${r.id}: synthetic code value leaked`);
    assert.ok(!JSON.stringify(r).includes('SYNTHETIC_ID_TOKEN'), `${r.id}: synthetic id_token leaked`);
    assert.ok(!JSON.stringify(r).includes('SYNTHETIC_ACCESS_TOKEN'), `${r.id}: synthetic access_token leaked`);
  }
  assert.equal(live.livePredictedLeak, 8, `predicted leaks=${live.livePredictedLeak}`);
  assert.equal(live.liveCovered, 8, `covered=${live.liveCovered}`);
  assert.equal(live.liveMatchesStatic, 13);
  const byIdLive = Object.fromEntries(live.results.map((r) => [r.id, r]));
  // The three named known combos, live.
  assert.equal(byIdLive['invalid|code|query|registered'].observed.credentialLocation, 'query');
  assert.equal(byIdLive['invalid|code+id_token|fragment|registered'].observed.credentialLocation, 'fragment');
  assert.equal(byIdLive['valid-attacker|code|query|case-shifted'].observed.landingPage, 'error');
  // form_post: credential in the body, not the URL — a POST is observed.
  assert.equal(byIdLive['invalid|code|form_post|registered'].observed.formPostObserved, true);
  assert.equal(byIdLive['invalid|code|form_post|registered'].observed.credentialLocation, 'none');
  // web_message: credential delivered by postMessage, not the URL.
  assert.equal(byIdLive['invalid|code+token|web_message|registered'].observed.webMessageDelivery, true);
  assert.equal(byIdLive['invalid|code+token|web_message|registered'].observed.credentialLocation, 'none');
});

// ---- canary tracer: leak reaches the wildcard sink, safe reaches no sink ----
test('v7 canary: dirty-leak reaches the wildcard sink + storage/window.name/subresource; dirty-safe reaches NO exfiltration sink', { timeout: 180000 }, async () => {
  const leak = await runCanaryFlow({ flow: 'dirty-leak' });
  assert.equal(leak.sessionObserved, true);
  assert.equal(leak.reachedWildcardSink, true);
  assert.deepEqual(leak.exfiltrationKinds, ['localStorage', 'postMessage-wildcard', 'subresource-url', 'window.name']);
  // Character offsets are recorded at every sink (positions, not values).
  for (const e of leak.report.exfiltration) {
    assert.ok(Array.isArray(e.offsets) && e.offsets.length >= 1, `${e.sinkKind}: offsets missing`);
    assert.equal(typeof e.offsets[0].index, 'number');
    assert.equal(e.offsets[0].length, leak.canary.length);
  }
  // The canary value itself never appears in the report (id + hash only).
  assert.ok(!JSON.stringify(leak.report).includes('CANARY_'), 'canary value leaked into the report');
  assert.ok(leak.report.windows.length >= 2, 'window graph must show attacker + popup windows');
  assert.ok(leak.report.edges.some((e) => e.kind === 'popup'), 'window graph must show the popup edge');

  const safe = await runCanaryFlow({ flow: 'dirty-safe' });
  assert.equal(safe.sessionObserved, true);
  assert.equal(safe.reachedWildcardSink, false);
  assert.deepEqual(safe.exfiltrationKinds, []);
  assert.equal(safe.report.exfiltration.length, 0);
  // The delivery (window.open carrying the canary to the popup) is
  // recorded on both flows — it is the flow moving the credential to the
  // landing page, not a leak, and is classified separately.
  assert.equal(leak.report.delivery.length, 1);
  assert.equal(safe.report.delivery.length, 1);
  assert.equal(leak.report.delivery[0].sinkKind, 'window.open');
});

// ---- checklist wiring: matrix coverage + canary evidence per DD item ----
test('v7 checklist: every DD item cites matrix combos (except DD-09, honestly empty) and canary observations', () => {
  const leakScan = scanDirectory(path.join(ROOT, 'src', 'runtime', 'demo-oauth', 'dirty', 'leak'));
  const matrix = buildFullMatrix();
  // Stub canary observations in the exact shape runCanaryFlow returns
  // (live canary runs are asserted in the canary test above; here the
  // wiring from observations to checklist lines is under test).
  const canary = {
    leak: { report: { exfiltration: [{ sinkKind: 'localStorage' }, { sinkKind: 'window.name' }, { sinkKind: 'subresource-url' }, { sinkKind: 'postMessage-wildcard' }], reachedWildcardSink: true } },
    safe: { report: { exfiltration: [] } },
  };
  const evaluated = evaluateChecklist({ scan: leakScan, matrix, canary });
  assert.equal(evaluated.summary.matrixTotal, 432);
  assert.equal(evaluated.summary.matrixLeak, 170);
  assert.equal(evaluated.summary.itemsWithMatrixCoverage, 13, '13 of 14 items cite matrix combos; DD-09 is the honest exception');
  const byIdCheck = Object.fromEntries(evaluated.items.map((i) => [i.id, i]));
  const expectedCounts = {
    'DD-01': 60, 'DD-02': 68, 'DD-03': 265, 'DD-04': 170, 'DD-05': 156,
    'DD-06': 170, 'DD-07': 90, 'DD-08': 68, 'DD-09': 0, 'DD-10': 68,
    'DD-11': 150, 'DD-12': 14, 'DD-13': 170, 'DD-14': 170,
  };
  for (const [id, count] of Object.entries(expectedCounts)) {
    assert.equal(byIdCheck[id].matrixCoverage.count, count, `${id} matrix coverage`);
    assert.equal(byIdCheck[id].matrixCoverage.total, 432);
  }
  assert.ok(byIdCheck['DD-09'].matrixCoverage.note && /WebSocket/.test(byIdCheck['DD-09'].matrixCoverage.note), 'DD-09 must explain its empty matrix coverage');
  // Canary evidence lines exist for the gadget items and cite the safe control.
  for (const id of ['DD-04', 'DD-05', 'DD-06', 'DD-08', 'DD-12', 'DD-13', 'DD-14']) {
    assert.ok((byIdCheck[id].canaryEvidence || []).length >= 1, `${id} must cite canary evidence`);
    assert.ok(byIdCheck[id].canaryEvidence.some((e) => /dirty-safe control/.test(e)), `${id} must cite the safe control`);
  }
  assert.equal(byIdCheck['DD-01'].canaryEvidence, null, 'DD-01 is matrix/static evidence, not canary evidence');
  // The formatted output shows per-item coverage + evidence.
  const text = formatChecklist(evaluated);
  for (const id of Object.keys(expectedCounts)) {
    assert.ok(text.includes(id), `formatChecklist must mention ${id}`);
    assert.ok(text.includes('matrix:'), 'formatChecklist must show matrix lines');
  }
  assert.ok(text.includes('canary: canary: wildcard postMessage echo carried the canary') || text.includes('wildcard postMessage echo carried the canary'), 'formatChecklist must show canary evidence');
  assert.ok(text.includes('canary: n/a for this item'), 'formatChecklist must mark canary-n/a items');
});

// ---- callback detector: multi-URLSearchParams tracking (v7 fix) ----
test('v7 callback: two URLSearchParams variables in one file are both tracked', () => {
  const { parseSource } = require('../src/parser');
  const { analyseCallbackPage } = require('../src/callback');
  const content = [
    'var params = new URLSearchParams(location.search);',
    'var frag = new URLSearchParams(location.hash.slice(1));',
    'var state = params.get("state");',
    'var code = frag.get("code");',
  ].join('\n');
  const parsed = parseSource({ content, filePath: 'test-callback.js' });
  assert.equal(parsed.ok, true);
  const cb = analyseCallbackPage({ ast: parsed.ast, content });
  assert.equal(cb.isCallbackPage, true);
  assert.deepEqual(cb.params.map((p) => p.name).sort(), ['code', 'state']);
  // Inline `new URLSearchParams(...).get()` with no variable also counts.
  const inline = parseSource({ content: 'var c = new URLSearchParams(location.search).get("canary") || "x";', filePath: 'test-inline.js' });
  const cb2 = analyseCallbackPage({ ast: inline.ast, content: 'var c = new URLSearchParams(location.search).get("canary") || "x";' });
  assert.equal(cb2.isCallbackPage, true);
  assert.deepEqual(cb2.params.map((p) => p.name), ['canary']);
});

// ---- research records: 7 writeups read, 14 technique rows ----
const REQUIRED_FIELDS = ['Source URL', 'Researcher', 'Year', 'Flow', 'Credential location', 'Gadget', 'Missing validation', 'PKCE / state verdict'];
const RESEARCH_FILES = ['dirty-dance.md', 'facebook-55k.md', 'slack-2017.md', 'reddit-10k.md', 'semrush-314814.md', 'zoom-15k.md', 'sammouda.md'];

test('v7 research: one file per writeup actually read, each with the required fields', () => {
  for (const f of RESEARCH_FILES) {
    const p = path.join(ROOT, 'docs', 'research', f);
    assert.ok(fs.existsSync(p), `missing research file: ${f}`);
    const text = fs.readFileSync(p, 'utf8');
    for (const field of REQUIRED_FIELDS) {
      assert.ok(text.includes(field), `${f}: missing field ${field}`);
    }
    assert.ok(/https?:\/\//.test(text), `${f}: no source URL`);
  }
});

test('v7 research: the 14 technique rows are knowledge items K-229..K-242 with fixture/demo evidence', () => {
  const knowledge = JSON.parse(fs.readFileSync(path.join(ROOT, 'knowledge', 'knowledge.json'), 'utf8'));
  assert.ok(knowledge.items.length >= 131, `knowledge items=${knowledge.items.length}`);
  for (let n = 229; n <= 242; n++) {
    const item = knowledge.items.find((i) => i.id === `K-${n}`);
    assert.ok(item, `missing K-${n}`);
    assert.equal(item.category, 'technique');
    assert.equal(item.status, 'CONFIRMED');
    assert.ok(Array.isArray(item.evidenceIds) && item.evidenceIds.length >= 1, `K-${n} must cite fixture/demo evidence`);
  }
  const dd = knowledge.items.find((i) => i.id === 'K-229');
  assert.match(dd.pattern, /invalid state/i);
  const fb = knowledge.items.find((i) => i.id === 'K-236');
  assert.match(fb.pattern, /xd_arbiter/);
});

// ---- matrix CLI surface ----
test('v7 matrix: live-subset list covers one combo per break primitive family', () => {
  assert.equal(LIVE_SUBSET.length, 13);
  const states = new Set(LIVE_SUBSET.map((c) => c.state));
  const modes = new Set(LIVE_SUBSET.map((c) => c.responseMode));
  const uris = new Set(LIVE_SUBSET.map((c) => c.redirectUri));
  assert.deepEqual([...states].sort(), ['invalid', 'missing', 'valid-attacker']);
  assert.ok(modes.has('form_post') && modes.has('web_message') && modes.has('fragment') && modes.has('query'));
  assert.ok(uris.has('case-shifted') && uris.has('suffixed') && uris.has('query-appended') && uris.has('fragment-appended') && uris.has('start-page'));
  assert.ok(LIVE_SUBSET.some((c) => c.responseType === 'none'), 'subset must include the no-credential control');
  assert.ok(LIVE_SUBSET.some((c) => c.state === 'valid-attacker' && c.redirectUri === 'registered' && c.responseType === 'code'), 'subset must include the happy-path control');
});
