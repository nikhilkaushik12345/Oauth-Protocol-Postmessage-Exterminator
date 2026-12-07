'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { resolveLocation, validateMap, extractSourceMappingURL } = require('../src/sourcemap');

const mapPath = path.join(__dirname, '..', 'fixtures', '34-sourcemap-valid', 'generated.js.map');
const mapRaw = fs.readFileSync(mapPath, 'utf8');

test('valid source map resolves generated position to original', () => {
  const v = validateMap(JSON.parse(mapRaw));
  assert.equal(v.valid, true);
  const r = resolveLocation({ mapRaw, generatedLine: 1, generatedColumn: 0 });
  assert.equal(r.status, 'MAPPED');
  assert.equal(r.original.source, 'original.js');
  assert.equal(r.original.line, 1);
});

test('invalid map JSON is INVALID_MAP, never a fabricated location', () => {
  const r = resolveLocation({ mapRaw: '{not json', generatedLine: 1, generatedColumn: 0 });
  assert.equal(r.status, 'INVALID_MAP');
  assert.equal(r.original, null);
});

test('no map is NO_MAP', () => {
  const r = resolveLocation({ mapRaw: null, generatedLine: 1, generatedColumn: 0 });
  assert.equal(r.status, 'NO_MAP');
  assert.equal(r.original, null);
});

test('sourceMappingURL is extracted from generated file', () => {
  const content = fs.readFileSync(path.join(__dirname, '..', 'fixtures', '34-sourcemap-valid', 'generated.js'), 'utf8');
  assert.equal(extractSourceMappingURL(content), 'generated.js.map');
  const broken = fs.readFileSync(path.join(__dirname, '..', 'fixtures', '35-sourcemap-broken.js'), 'utf8');
  assert.equal(extractSourceMappingURL(broken), 'missing.js.map');
});
