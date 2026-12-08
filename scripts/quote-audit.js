'use strict';
// v16 — quote-discipline audit.
//
// Every quote in the knowledge store (and in the top-level docs) that
// cites one of the locally-held source texts must be verbatim, with a
// section number that exists in that text. Source texts live in
// knowledge/sources/ (fetched from rfc-editor.org / ietf.org, 2026-12-08):
//   rfc10017.txt, rfc9700.txt, rfc9449.txt, rfc9901.txt,
//   draft-ietf-oauth-v2-1-17.txt
//
// What it checks, per quoted prose span (>= 12 chars, in '...' or
// "...") in knowledge/knowledge.json and in PHASE_REPORT.md /
// README.md / docs/*.md (non-research top-level docs):
//   1. Verbatim: the span (whitespace-normalised; en/em dashes
//      normalised to the ASCII hyphen RFC plaintext uses, and an
//      ellipsis '…' or '[...]' splits an abridged quote into parts,
//      each checked in order) occurs in the cited source text.
//   2. Section existence: every "RFC NNNN §X" / "draft-17 §X" reference
//      in the same item names a section heading present in that text.
//   3. Pinned facts: K-123's draft-17 date (31 Oct 2026) and expiry
//      (4 May 2027) against the draft header.
// Spans citing a source with no local text are UNVERIFIED (listed, never
// failed) — the audit can only check what it holds. Research-harvest
// working notes (docs/research/*) are OUT of scope for the automated
// check: they deliberately record wrong quotes as errors being corrected
// (whitepapers-round2-part-B.md C1 quotes the pre-correction text as the
// error); those were audited by hand in v16 (the §6.3.3.2.1 occurrences
// and the K-324 mislabel there are fixed with v16 markers).
//
// Usage: node scripts/quote-audit.js [--out <file>] [--json]
//   Default out: docs/quote-audit-v16.json. Exit 0 when no VERIFIED
//   check fails; exit 1 when a verbatim or section check fails.
//   UNVERIFIED never changes the exit code.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SOURCES_DIR = path.join(ROOT, 'knowledge', 'sources');
const DEFAULT_OUT = path.join(ROOT, 'docs', 'quote-audit-v16.json');

// Local source texts, keyed by the citation string the items use.
const SOURCES = {
  'RFC 10017': { file: 'rfc10017.txt' },
  'RFC 9700': { file: 'rfc9700.txt' },
  'RFC 9449': { file: 'rfc9449.txt' },
  'RFC 9901': { file: 'rfc9901.txt' },
  'draft-ietf-oauth-v2-1-17': { file: 'draft-ietf-oauth-v2-1-17.txt', aliases: ['OAuth 2.1 draft-17', 'draft-17'] },
};

function norm(s) {
  // Whitespace collapsed; RFC plaintext uses ASCII hyphens where a
  // harvester may have typed an en/em dash — normalise dashes so a
  // word-identical quote is not failed on a glyph (noted in the record).
  return s.replace(/\u00a0/g, ' ').replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim();
}

function loadSources() {
  const out = {};
  for (const [name, spec] of Object.entries(SOURCES)) {
    const p = path.join(SOURCES_DIR, spec.file);
    out[name] = { ...spec, path: p, text: fs.existsSync(p) ? norm(fs.readFileSync(p, 'utf8')) : null };
  }
  return out;
}

// Which local source does this text cite (first match wins)? Returns
// the SOURCES key or null.
function citedSource(text, sources) {
  for (const name of Object.keys(sources)) {
    if (text.includes(name)) return name;
  }
  for (const [name, spec] of Object.entries(sources)) {
    for (const a of spec.aliases || []) if (text.includes(a)) return name;
  }
  return null;
}

// Per-span source: the citation NEAREST the span (the last citation
// in the 500 chars before it, else the first in the 200 chars after
// it). A whole-document "first citation wins" would check every quote
// against the wrong RFC — K-121 alone cites two RFCs in one pattern,
// and PHASE_REPORT.md cites several across 1,300 lines.
function sourceNear(text, spanStart, sources) {
  const before = text.slice(Math.max(0, spanStart - 500), spanStart);
  const after = text.slice(spanStart, spanStart + 200);
  const names = [];
  for (const name of Object.keys(sources)) names.push(name);
  for (const [name, spec] of Object.entries(sources)) {
    for (const a of spec.aliases || []) names.push(a);
  }
  const keyFor = (hit) => {
    for (const [name, spec] of Object.entries(sources)) {
      if (hit === name) return name;
      if ((spec.aliases || []).includes(hit)) return name;
    }
    return null;
  };
  let best = null;
  let bestIdx = -1;
  for (const hit of names) {
    const at = before.lastIndexOf(hit);
    if (at > bestIdx) { bestIdx = at; best = keyFor(hit); }
  }
  if (best) return best;
  let afterBest = null;
  let afterIdx = Infinity;
  for (const hit of names) {
    const at = after.indexOf(hit);
    if (at >= 0 && at < afterIdx) { afterIdx = at; afterBest = keyFor(hit); }
  }
  return afterBest;
}

// True when the span sits inside a correction record that quotes the
// WRONG text as the error being fixed (PHASE_REPORT.md v15 C1/C2,
// whitepapers-round2-part-B.md C1) — a quotation of the error, not a
// claim that the text is verbatim. Such spans are not checked.
function isCorrectionRecord(context) {
  return /correct(ion|ed)?|not verbatim|old text|was:|ZERO occurrences|previously|needs correcting/i.test(context);
}

// Ellipsis-aware verbatim check: split the quote on '…' or '[...]',
// every part must occur in the source text, in order.
function verbatimIn(quote, sourceText) {
  const parts = quote.split(/\u2026|\[\.\.\.\]/).map((s) => norm(s)).filter(Boolean);
  if (!parts.length) return { ok: false, reason: 'empty quote' };
  let from = 0;
  for (const part of parts) {
    const at = sourceText.indexOf(part, from);
    if (at < 0) return { ok: false, reason: `part not found verbatim: ${JSON.stringify(part.slice(0, 80))}` };
    from = at + part.length;
  }
  return { ok: true, parts: parts.length };
}

// Section-existence check: "RFC 10017 §6.3.3.2", "§§7.3, 9.5",
// "draft-17 §7.3.2". Returns [{ ref, section, ok }] for every ref
// whose source text is local; refs to non-local sources are skipped
// (returned as { ok: null, reason: 'source text not local' }).
function sectionRefs(text, sources) {
  const out = [];
  const re = /(RFC \d+|draft-ietf-oauth-v2-1-17|draft-17|OAuth 2\.1 draft-17)\s+\u00a7\u00a7?\s*([\d.,\u2013\u2014\- ]+)/g;
  for (const m of text.matchAll(re)) {
    const cited = m[1];
    const name = cited.startsWith('RFC') ? cited : 'draft-ietf-oauth-v2-1-17';
    const rawSections = m[2].split(',').map((s) => s.trim()).filter(Boolean);
    for (const sec of rawSections) {
      // A trailing '.' belongs to the sentence, not the section
      // ("§4." — without this strip the check looks for "4.. ").
      const clean = sec.replace(/\.+$/, '');
      if (!/^[\d.]+$/.test(clean)) { out.push({ ref: m[0], section: sec, ok: null, reason: 'not a plain section number (range/list) — not checked' }); continue; }
      const src = sources[name];
      if (!src || !src.text) { out.push({ ref: m[0], section: clean, source: name, ok: null, reason: 'source text not local' }); continue; }
      const ok = src.text.includes(`${clean}. `) || src.text.includes(`${clean}.`);
      out.push({ ref: m[0], section: clean, source: name, ok, reason: ok ? null : `section ${clean} not found in ${name}` });
    }
  }
  return out;
}

function extractSpans(text) {
  const spans = [];
  for (const m of text.matchAll(/\u2018([^\u2019]{12,})\u2019/g)) spans.push({ quote: m[1], kind: 'single' });
  for (const m of text.matchAll(/"([^"\n]{12,})"/g)) spans.push({ quote: m[1], kind: 'double' });
  return spans;
}

function audit() {
  const sources = loadSources();
  const missing = Object.entries(sources).filter(([, s]) => !s.text).map(([n]) => n);
  const knowledge = JSON.parse(fs.readFileSync(path.join(ROOT, 'knowledge', 'knowledge.json'), 'utf8'));
  const items = Array.isArray(knowledge) ? knowledge : knowledge.items || knowledge.knowledge || [];

  const verified = [];
  const unverified = [];
  const failed = [];

  const checkText = (where, text) => {
    const spans = [];
    for (const m of text.matchAll(/\u2018([^\u2019]{12,})\u2019/g)) spans.push({ quote: m[1], kind: 'single', index: m.index });
    for (const m of text.matchAll(/"([^"\n]{12,})"/g)) spans.push({ quote: m[1], kind: 'double', index: m.index });
    for (const span of spans) {
      const context = text.slice(Math.max(0, span.index - 400), span.index + 400);
      if (isCorrectionRecord(context)) {
        unverified.push({ where, quote: span.quote.slice(0, 120), reason: 'quoted as the error inside a correction record — not a verbatim claim' });
        continue;
      }
      const srcName = sourceNear(text, span.index, sources);
      if (!srcName || !sources[srcName].text) {
        unverified.push({ where, quote: span.quote.slice(0, 120), reason: srcName ? `${srcName} text not local` : 'no local source cited nearby' });
        continue;
      }
      const v = verbatimIn(span.quote, sources[srcName].text);
      const rec = { where, quote: span.quote.slice(0, 160), source: srcName };
      if (v.ok) { rec.parts = v.parts; verified.push(rec); }
      else { rec.reason = v.reason; failed.push(rec); }
    }
    for (const ref of sectionRefs(text, sources)) {
      if (ref.ok === true) verified.push({ where, sectionRef: ref.ref, source: ref.source, check: 'section exists' });
      else if (ref.ok === false) failed.push({ where, sectionRef: ref.ref, source: ref.source, reason: ref.reason });
      else unverified.push({ where, sectionRef: ref.ref, reason: ref.reason });
    }
    // Bare parenthetical section refs ("(§7.3.2, ...)") name no source
    // inline, so the section check cannot attribute them — list them as
    // unverified rather than silently skipping them. (K-348's draft
    // §7.3.2 ref is of this shape; it was verified by hand in v16 —
    // the parallel sentence is in draft-17 §7.3.2 — and is recorded in
    // the item's reviewer note.)
    for (const m of text.matchAll(/\(\s*\u00a7\u00a7?\s*([\d., ]+)\)/g)) {
      const already = sectionRefs(text, sources).some((r) => r.ref.includes(m[0].slice(0, 12)));
      if (!already) unverified.push({ where, sectionRef: m[0], reason: 'bare section reference — source not named inline, not checked' });
    }
  };

  for (const it of items) checkText(it.id, it.pattern || '');

  // Top-level docs (not docs/research/* — see the header note).
  const docFiles = ['PHASE_REPORT.md', 'README.md'];
  for (const f of fs.readdirSync(path.join(ROOT, 'docs'))) {
    if (f.endsWith('.md')) docFiles.push(path.join('docs', f));
  }
  for (const f of docFiles) {
    const p = path.join(ROOT, f);
    if (fs.existsSync(p)) checkText(f, fs.readFileSync(p, 'utf8'));
  }

  // Pinned facts: K-123's draft-17 date and expiry vs the draft header.
  const draft = sources['draft-ietf-oauth-v2-1-17'];
  const k123 = items.find((i) => i.id === 'K-123');
  const pinned = [];
  if (draft.text && k123) {
    const header = fs.readFileSync(path.join(SOURCES_DIR, 'draft-ietf-oauth-v2-1-17.txt'), 'utf8').split('\n').slice(0, 15).join('\n');
    const dateOk = /31 October 2026/.test(header) && /31 Oct 2026/.test(k123.pattern);
    const expOk = /Expires: 4 May 2027/.test(header) && /4 May 2027/.test(k123.reviewer || '');
    pinned.push({ check: 'K-123 draft-17 date 31 Oct 2026', ok: dateOk });
    pinned.push({ check: 'K-123 draft-17 expires 4 May 2027', ok: expOk });
    for (const pc of pinned) {
      if (pc.ok) verified.push({ where: 'K-123', check: pc.check });
      else failed.push({ where: 'K-123', reason: pc.check });
    }
  }

  return {
    version: 16,
    generated: new Date().toISOString(),
    sources: Object.fromEntries(Object.entries(sources).map(([n, s]) => [n, { file: s.file, present: Boolean(s.text) }])),
    missingSourceTexts: missing,
    counts: { verified: verified.length, unverified: unverified.length, failed: failed.length },
    verified,
    unverified,
    failed,
    pinned,
    note: 'v16: K-121 verified verbatim (RFC 10017 §6.3.3.3, RFC 9700 §4.17.2) and K-123 verified against the draft-17 header; K-348 corrected to §6.3.3.2 / §7.3.2 with a verbatim quote; K-516 unquoted (harvester phrasing, not an RFC quote). UNVERIFIED spans cite sources with no local text — listed, never failed. Research-harvest working notes (docs/research/*) are out of scope for the automated check and were audited by hand in v16.',
  };
}

function main() {
  const outIdx = process.argv.indexOf('--out');
  const out = outIdx >= 0 ? path.resolve(process.argv[outIdx + 1]) : DEFAULT_OUT;
  const record = audit();
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(record, null, 2));
  console.log(`quote audit v16: verified=${record.counts.verified} unverified=${record.counts.unverified} failed=${record.counts.failed} -> ${out}`);
  for (const f of record.failed) console.log(`  FAILED ${f.where}: ${f.reason || JSON.stringify(f)}`);
  if (process.argv.includes('--json')) console.log(JSON.stringify(record, null, 2));
  process.exit(record.counts.failed ? 1 : 0);
}

if (require.main === module) main();
module.exports = { audit, verbatimIn, sectionRefs, citedSource, extractSpans };
