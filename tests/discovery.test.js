'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeSource, clearCache, setDiskCacheEnabled } = require('../src/analyze');
const { runBenchmark } = require('../benchmark/run');

test('exact origin listener + sender are found, sink is guarded', () => {
  clearCache();
  const r = analyzeSource({ content: `window.addEventListener('message', (e) => { if (e.origin !== 'https://app.example.com') return; window.parent.postMessage(e.data, 'https://app.example.com'); });`, filePath: 't.js' });
  assert.equal(r.listeners.length, 1);
  assert.equal(r.senders.length, 1);
  assert.equal(r.originAnalyses[0].state, 'EXACT_ORIGIN_VALIDATION');
  assert.equal(r.originAnalyses[0].operations[0].validationLinked, true);
});

test('no origin access is reported, not guessed as safe', () => {
  clearCache();
  const r = analyzeSource({ content: `window.addEventListener('message', (e) => { document.body.innerHTML = e.data.html; });`, filePath: 't.js' });
  assert.equal(r.originAnalyses[0].state, 'NO_ORIGIN_ACCESS_OBSERVED');
});

test('unresolved callback is UNKNOWN, never guessed', () => {
  clearCache();
  const r = analyzeSource({ content: `window.addEventListener('message', dynamicHandler);`, filePath: 't.js' });
  assert.equal(r.listeners.length, 1);
  assert.equal(r.originAnalyses[0].state, 'UNKNOWN');
});

test('wildcard sender is classified WILDCARD', () => {
  clearCache();
  const r = analyzeSource({ content: `window.opener.postMessage({x:1}, '*');`, filePath: 't.js' });
  assert.equal(r.senders.length, 1);
  assert.equal(r.senders[0].targetOrigin.classification, 'WILDCARD');
  assert.equal(r.senders[0].targetWindow.classification, 'opener');
});

test('allowlist and regex are distinguished', () => {
  clearCache();
  const a = analyzeSource({ content: `const A=['https://a.example']; window.addEventListener('message', (e)=>{ if(!A.includes(e.origin)) return; fetch('/x'); });`, filePath: 'a.js' });
  assert.equal(a.originAnalyses[0].state, 'ALLOWLIST_VALIDATION');
  clearCache();
  const b = analyzeSource({ content: `window.addEventListener('message', (e)=>{ if(!/^https:\\/\\/a\\.example$/.test(e.origin)) return; fetch('/x'); });`, filePath: 'b.js' });
  assert.equal(b.originAnalyses[0].state, 'REGEX_VALIDATION');
  assert.equal(b.originAnalyses[0].regexes.length >= 1, true);
});

test('parse errors are recorded, not silently skipped', () => {
  clearCache();
  const r = analyzeSource({ content: `window.addEventListener('message', (e) => { if ( ;`, filePath: 'bad.js' });
  assert.equal(r.parseOk, false);
  assert.ok(r.parseErrors.length >= 1 || r.listeners.length === 0);
});

test('cache: identical content is a cache hit, changed content is not reused', () => {
  // v12: the disk cache persists across processes, so a fresh process can
  // hit disk on the first analysis of content cached by an earlier run
  // (a disk hit reports cacheHit: true). This test pins the IN-MEMORY
  // cache, so it runs with the disk cache off; disk behaviour is pinned
  // separately in tests/v12.test.js with isolated temp dirs.
  setDiskCacheEnabled(false);
  clearCache();
  const src = `window.addEventListener('message', (e)=>{});`;
  const r1 = analyzeSource({ content: src, filePath: 'c.js' });
  const r2 = analyzeSource({ content: src, filePath: 'c.js' });
  assert.equal(r1.cacheHit, false);
  assert.equal(r2.cacheHit, true);
  const r3 = analyzeSource({ content: src + '\n// change', filePath: 'c.js' });
  assert.equal(r3.cacheHit, false);
  setDiskCacheEnabled(true);
});

test('benchmark: all fixtures pass, no listener/sender false positives', () => {
  const s = runBenchmark({ writeResults: false });
  assert.equal(s.failed.length, 0, `failed fixtures: ${s.failed.join(', ')}`);
  assert.equal(s.listener.precision, 1);
  assert.equal(s.listener.recall, 1);
  assert.equal(s.sender.precision, 1);
  assert.equal(s.sender.recall, 1);
  assert.equal(s.originClassificationAccuracy, 1);
});
