'use strict';
// Runtime recorder tests (Phase 2): localhost synthetic pages only.
// Each test launches Chromium via playwright-core (cached binary) and
// verifies the recorder captured the postMessage events the page performs.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer } = require('../src/runtime/server');
const { recordPage, correlateRuntime } = require('../src/runtime/recorder');
const { analyzeSource } = require('../src/analyze');
const fs = require('fs');
const path = require('path');

let srv;
test.before(async () => { srv = await startServer(0); });
test.after(async () => { if (srv) srv.server.close(); });

test('rt1 parent/child iframe: child send + parent invoke + ack recorded', { timeout: 60000 }, async () => {
  const r = await recordPage({
    url: `${srv.baseUrl}/rt1-parent.html`,
    actions: async (page) => { await page.waitForTimeout(1200); },
  });
  const sends = r.events.filter((e) => e.kind === 'send');
  const invokes = r.events.filter((e) => e.kind === 'invoke');
  assert.ok(sends.some((s) => s.data.keys && s.data.keys.includes('type')), 'child send recorded with data keys');
  assert.ok(sends.some((s) => s.targetOrigin === srv.baseUrl), `send targetOrigin is the page origin, got ${JSON.stringify(sends.map((s) => s.targetOrigin))}`);
  assert.ok(invokes.length >= 1, `parent listener invocation recorded, invokes=${invokes.length}`);
  assert.ok(sends.some((s) => s.data.keys && s.data.keys.includes('type') && s.data.keyTypes && s.data.keyTypes.type === 'string'), 'data recorded as keys/types, not raw values');
  // No raw synthetic token value may appear in the recorded events.
  assert.ok(!JSON.stringify(r.events).includes('SYNTHETIC_CODE'), 'no raw token values in events');
  assert.ok(r.frames.length >= 1 || r.navigations.length >= 1, 'frame relationship observed');
});

test('rt2 popup callback: popup opens, posts to opener, main receives', { timeout: 60000 }, async () => {
  const r = await recordPage({
    url: `${srv.baseUrl}/rt2-main.html`,
    actions: async (page) => {
      await page.click('#open');
      await page.waitForTimeout(1500);
    },
  });
  assert.ok(r.popups.length >= 1, `popup recorded, popups=${r.popups.length}`);
  const sends = r.events.filter((e) => e.kind === 'send');
  assert.ok(sends.some((s) => s.data.keys && s.data.keys.includes('type') && s.data.keys.includes('code')), 'callback send recorded with type+code keys');
  assert.ok(!JSON.stringify(r.events).includes('SYNTHETIC_CODE'), 'callback code value redacted (keys only)');
  const invokes = r.events.filter((e) => e.kind === 'invoke');
  assert.ok(invokes.length >= 1, 'main-page listener invocation recorded');
});

test('rt3 wildcard sender: send + self-invoke recorded, targetOrigin *', { timeout: 60000 }, async () => {
  const r = await recordPage({
    url: `${srv.baseUrl}/rt3-wildcard.html`,
    actions: async (page) => { await page.click('#send'); await page.waitForTimeout(500); },
  });
  const sends = r.events.filter((e) => e.kind === 'send');
  assert.ok(sends.some((s) => s.targetOrigin === '*'), `wildcard send recorded, got ${JSON.stringify(sends.map((s) => s.targetOrigin))}`);
  assert.ok(r.events.some((e) => e.kind === 'invoke'), 'self-invocation recorded');
});

test('rt4 nested iframe chain: inner send + mid forward + outer invoke recorded', { timeout: 60000 }, async () => {
  const r = await recordPage({
    url: `${srv.baseUrl}/rt4-outer.html`,
    actions: async (page) => { await page.waitForTimeout(1500); },
  });
  const sends = r.events.filter((e) => e.kind === 'send');
  const invokes = r.events.filter((e) => e.kind === 'invoke');
  assert.ok(sends.length >= 2, `nested chain sends >=2, got ${sends.length}`);
  assert.ok(invokes.length >= 2, `nested chain invokes >=2, got ${invokes.length}`);
  assert.ok(sends.some((s) => s.data.keys && s.data.keys.includes('code')), 'deep send carries code key');
  assert.ok(!JSON.stringify(r.events).includes('SYNTHETIC_CODE'), 'no raw token values in events');
  assert.ok(r.frames.length >= 2, `nested frames observed, frames=${r.frames.length}`);
});

test('rt5 popup -> opener -> popup ack chain recorded', { timeout: 60000 }, async () => {
  const r = await recordPage({
    url: `${srv.baseUrl}/rt5-main.html`,
    actions: async (page) => {
      await page.click('#open');
      await page.waitForTimeout(1800);
    },
  });
  assert.ok(r.popups.length >= 1, `popup recorded, popups=${r.popups.length}`);
  const sends = r.events.filter((e) => e.kind === 'send');
  assert.ok(sends.some((s) => s.data.keys && s.data.keys.includes('code')), 'popup callback send recorded');
  assert.ok(sends.some((s) => s.data.keys && s.data.keys.includes('type')), 'ack send recorded');
  assert.ok(r.events.some((e) => e.kind === 'invoke'), 'opener invocation recorded');
  assert.ok(!JSON.stringify(r.events).includes('SYNTHETIC_CODE'), 'no raw token values in events');
});

test('rt6 dynamic-import page: module import + listener invoke recorded', { timeout: 60000 }, async () => {
  const r = await recordPage({
    url: `${srv.baseUrl}/rt6-main.html`,
    actions: async (page) => {
      await page.waitForTimeout(800);
      await page.click('#send');
      await page.waitForTimeout(600);
    },
  });
  const invokes = r.events.filter((e) => e.kind === 'invoke');
  assert.ok(invokes.length >= 1, `dynamic-import listener invocation recorded, invokes=${invokes.length}`);
  assert.ok(r.events.some((e) => e.kind === 'send'), 'self send recorded');
});

test('runtime/static correlation: rt3 wildcard send correlates with static sender', { timeout: 60000 }, async () => {
  const script = fs.readFileSync(path.join(__dirname, '..', 'src/runtime/pages/rt3-wildcard.html'), 'utf8');
  const inline = script.match(/<script>([\s\S]*?)<\/script>/)[1];
  const stat = analyzeSource({ content: inline, filePath: 'rt3-inline.js' });
  assert.equal(stat.senders.length, 1);
  assert.equal(stat.senders[0].targetOrigin.classification, 'WILDCARD');
  const r = await recordPage({
    url: `${srv.baseUrl}/rt3-wildcard.html`,
    actions: async (page) => { await page.click('#send'); await page.waitForTimeout(500); },
  });
  const corr = correlateRuntime({ staticResult: stat, runtime: r });
  assert.ok(corr.matched.length >= 1, `runtime send correlates with static sender, matched=${corr.matched.length} unmatched=${corr.unmatched.length}`);
});
