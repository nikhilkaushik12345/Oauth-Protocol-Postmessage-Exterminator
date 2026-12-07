'use strict';
// Phase 9 — report generator tests. All assertions are against real data read
// from the project at test time (benchmark/results.json, fixtures/manifest.json);
// nothing about fixture counts is hard-coded except "at least the 42 v2 fixtures".
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { generateReport, buildReportData } = require('../src/report/generate');

const ROOT = path.join(__dirname, '..');

test('report generates report.html at the project root', () => {
  const { out, data } = generateReport({ root: ROOT });
  assert.equal(out, path.join(ROOT, 'report.html'));
  assert.ok(fs.existsSync(out), 'report.html was not written');
  const html = fs.readFileSync(out, 'utf8');
  assert.ok(html.includes('<!DOCTYPE html>'), 'missing doctype');
  assert.ok(html.includes('Application overview'), 'missing overview section');
  assert.ok(html.includes('Communication explorer'), 'missing communication explorer');
  assert.ok(html.includes('Listener explorer'), 'missing listener explorer');
  assert.ok(html.includes('Origin / regex explorer'), 'missing origin/regex explorer');
  assert.ok(html.includes('Research activity'), 'missing research activity');
  assert.ok(html.includes('Finding detail'), 'missing finding detail');
  assert.ok(data.samples.filter((s) => s.ok).length >= 4, 'live samples should analyse');
});

test('report contains real benchmark numbers from results.json', () => {
  const results = JSON.parse(fs.readFileSync(path.join(ROOT, 'benchmark', 'results.json'), 'utf8'));
  assert.ok(results.fixtures >= 42, `expected >=42 fixtures, got ${results.fixtures}`);
  const { out } = generateReport({ root: ROOT });
  const html = fs.readFileSync(out, 'utf8');
  // Exact numbers from the live results file, not hard-coded expectations.
  assert.ok(html.includes(`${results.fixtures}`), 'fixture count missing from report');
  assert.ok(html.includes(`${results.passed} / ${results.fixtures}`), 'pass count missing from report');
  assert.ok(html.includes(String(results.listener.precision)), 'listener precision missing');
  // The report formats rates to 3 decimals (fmtPct), so assert on that rendering.
  assert.ok(html.includes(results.originResolutionRate.toFixed(3)), 'origin resolution rate missing');
  assert.ok(html.includes(results.originClassificationAccuracy.toFixed(3)), 'origin accuracy missing');
  // A real per-fixture row and a real knowledge item must appear.
  assert.ok(html.includes('01-exact-origin.js'), 'fixture 01 row missing');
  assert.ok(html.includes('EXACT_ORIGIN_VALIDATION'), 'origin state missing');
  const knowledge = JSON.parse(fs.readFileSync(path.join(ROOT, 'knowledge', 'knowledge.json'), 'utf8'));
  assert.ok(html.includes(knowledge.items[0].id), 'knowledge item missing from research activity');
});

test('report shows an honest empty state when results are missing', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'report-empty-'));
  // Deliberately no benchmark/results.json, no gap report, no knowledge store,
  // no manifest, no fixtures in this directory.
  const { out, data } = generateReport({ root: tmp, outPath: path.join(tmp, 'report.html') });
  assert.ok(fs.existsSync(out), 'report.html was not written for the empty root');
  const html = fs.readFileSync(out, 'utf8');
  assert.ok(html.includes('Benchmark results not available'), 'missing honest empty state for benchmark');
  assert.ok(!html.includes('42 / 42'), 'empty report must not show real-project numbers');
  assert.ok(!html.includes('precision'), 'empty report must not show precision numbers');
  assert.ok(data.results.ok === false, 'results should be marked unavailable');
  assert.ok(data.samples.every((s) => s.ok === false), 'samples should all fail on an empty root');
});

test('report data reads the live manifest count (works at 42 or 80+ fixtures)', () => {
  const data = buildReportData(ROOT);
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', 'manifest.json'), 'utf8'));
  assert.ok(data.manifest.ok, 'manifest should load');
  assert.equal(data.manifest.data.fixtures.length, manifest.fixtures.length);
  assert.ok(manifest.fixtures.length >= 42, 'manifest should hold at least the v2 fixtures');
});
