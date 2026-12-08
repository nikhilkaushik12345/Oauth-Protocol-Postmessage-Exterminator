'use strict';
// v17 — quote-discipline audit.
//
// Every quote in the knowledge store (and in the top-level docs) that
// cites one of the locally-held source texts must be verbatim, with a
// section number that exists in that text. Source texts live in
// knowledge/sources/:
//   RFCs / drafts (fetched from rfc-editor.org / ietf.org):
//     rfc10017.txt, rfc9700.txt, rfc9449.txt, rfc9901.txt,
//     rfc8725.txt, rfc7519.txt,
//     draft-ietf-oauth-v2-1-17.txt,
//     draft-ietf-oauth-security-topics-update-03.txt
//   W3C editor's drafts (fetched 2026-12-08, HTML stripped to text):
//     fedcm-ed.txt (https://w3c-fedid.github.io/FedCM/),
//     webauthn-3.txt (https://www.w3.org/TR/webauthn-3/)
//   Papers (PDFs fetched 2026-12-08, plain pdftotext — NOT -layout:
//     -layout interleaves two-column text line by line and shreds
//     sentences, so verbatim quotes stop matching; default pdftotext
//     keeps reading order):
//     dexterjs.txt — DEXTERJS companion, "Auto-Patching DOM-based XSS
//       At Scale" (FSE 2015, NUS fse15-main.pdf). NOTE the host
//       filename is misleading: fse15-main.pdf is the companion paper,
//       not the tool paper; it holds every DEXTERJS section the store
//       cites (§3.1.1–§6.4). The 4-page tool paper (fse15-tool.pdf,
//       "DEXTERJS: Robust Testing Platform…") is not held — no item
//       cites a section unique to it.
//     ichnaea.txt (franktip.org/tse2020.pdf),
//     domsday.txt (plus-tau.github.io ndss18-dom-xss.pdf),
//     melicher2021.txt (CMU www2021-dom-xss-dnn.pdf),
//     silentspring.txt (arxiv.org 2207.11171),
//     taser.txt (software-lab.org icse2020_Taser.pdf)
//
// What it checks, per quoted prose span (>= 12 chars, in '...' or
// "...") in knowledge/knowledge.json and in PHASE_REPORT.md /
// README.md / docs/*.md (non-research top-level docs):
//   1. Verbatim: the span (whitespace-normalised; en/em dashes and
//      RFC "--" normalised to the ASCII hyphen, curly quotes to
//      straight, line-wrap hyphenation joined, and an ellipsis '…'
//      or '[...]' splits an abridged quote into parts, each checked
//      in order, with a hyphen-joined fallback for two-column PDF
//      layout) occurs in the cited source text.
//   2. Section existence: every "<source> §X" reference in the same
//      item names a section present in that source's text (any
//      locally-held source: RFC, draft, FedCM, WebAuthn, paper;
//      ranges like "§§4.2–4.3" expand to their endpoints).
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
//   Default out: docs/quote-audit-v16.json (filename kept so the v16
//   test, which reads that path, still finds the committed record;
//   the record's own version field is 17). Exit 0 when no VERIFIED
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
  'RFC 8725': { file: 'rfc8725.txt' },
  'RFC 7519': { file: 'rfc7519.txt' },
  'draft-ietf-oauth-v2-1-17': { file: 'draft-ietf-oauth-v2-1-17.txt', aliases: ['OAuth 2.1 draft-17', 'draft-17'] },
  'draft-ietf-oauth-security-topics-update-03': { file: 'draft-ietf-oauth-security-topics-update-03.txt', aliases: ['security-topics-update-03'] },
  FedCM: { file: 'fedcm-ed.txt', aliases: ['W3C FedCM'] },
  'WebAuthn L3': { file: 'webauthn-3.txt', aliases: ['WebAuthn'] },
  DEXTERJS: { file: 'dexterjs.txt' },
  Ichnaea: { file: 'ichnaea.txt' },
  DOMsday: { file: 'domsday.txt' },
  'Melicher 2021': { file: 'melicher2021.txt', aliases: ['Melicher et al. 2021'] },
  'Silent Spring': { file: 'silentspring.txt' },
  Taser: { file: 'taser.txt' },
};

function norm(s) {
  // Whitespace collapsed; RFC plaintext uses ASCII hyphens where a
  // harvester may have typed an en/em dash — normalise dashes so a
  // word-identical quote is not failed on a glyph (noted in the record).
  // RFC plaintext also spells the em dash as "--" (K-504: the RFC 9449
  // sentence uses "--", the harvester typed "—"); PDF text uses curly
  // quotes where the store uses straight ones (K-439: Melicher's
  // “write”); and PDF/RFC line-wrap hyphenation splits words across
  // lines ("vulnera-\nbilities") — join a hyphen at a line break so
  // the whole word matches. The join is line-break-only: a mid-line
  // hyphen ("well-known") is untouched.
  return s
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/--/g, '-')
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/(\w)-\n(\w)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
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
// in the 500 chars before it, else the first in the 400 chars after
// it — v17: widened from 200, because knowledge patterns put their
// citation at the end of a long pattern, ~250–350 chars after the
// quote: K-437/K-490/K-499/K-504 all missed at 200). A whole-document
// "first citation wins" would check every quote against the wrong
// RFC — K-121 alone cites two RFCs in one pattern, and
// PHASE_REPORT.md cites several across 1,300 lines.
// A citation is a source name followed by a section sign ("FedCM
// §6.4", "RFC 9449 §§8, 11.2"); a bare topic mention of a source
// name ("WebAuthn origin-bound mechanisms") is NOT a citation.
// §-form citations are preferred in both windows; only if neither
// window has one does the search fall back to bare-name matches
// (needed for K-361, whose citation is "(WebAuthn L3)" with no §).
// Without the preference, K-540's quote misattributes to WebAuthn:
// the bare word sits ~150 chars after the quote, its real citation
// "(draft-17 §8.5.1)" ~500 chars after.
function sourceNear(text, spanStart, sources) {
  const before = text.slice(Math.max(0, spanStart - 500), spanStart);
  const after = text.slice(spanStart, spanStart + 400);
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
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // §-form citations first: last in `before`, else first in `after`.
  const sectioned = (windowText, wantLast) => {
    let found = null;
    let foundIdx = wantLast ? -1 : Infinity;
    for (const hit of names) {
      const re = new RegExp(`${esc(hit)}\\s+\u00a7`, 'g');
      for (const m of windowText.matchAll(re)) {
        if ((wantLast && m.index > foundIdx) || (!wantLast && m.index < foundIdx)) {
          foundIdx = m.index;
          found = keyFor(hit);
        }
      }
    }
    return found;
  };
  const beforeSectioned = sectioned(before, true);
  if (beforeSectioned) return beforeSectioned;
  const afterSectioned = sectioned(after, false);
  if (afterSectioned) return afterSectioned;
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
// every part must occur in the source text, in order. Fallback: a
// hyphen-joined variant of the source, for two-column PDF layout
// where a line-wrap hyphen lands mid-line after whitespace collapse
// ("vulnera- bilities" — K-439: pdftotext -layout interleaves the
// columns, so the word is split as hyphen + space, not hyphen +
// newline, and norm()'s line-break join cannot see it). The primary
// check runs first, so a quote that spells the hyphen ("well-known")
// still matches its mid-line occurrences before the fallback is
// tried; a fallback match is flagged dehyphenated in the record.
function verbatimIn(quote, sourceText) {
  const parts = quote.split(/\u2026|\[\.\.\.\]/).map((s) => norm(s)).filter(Boolean);
  if (!parts.length) return { ok: false, reason: 'empty quote' };
  const variants = [sourceText, sourceText.replace(/(\w)- (\w)/g, '$1$2')];
  for (let v = 0; v < variants.length; v++) {
    const text = variants[v];
    let from = 0;
    let ok = true;
    for (const part of parts) {
      const at = text.indexOf(part, from);
      if (at < 0) { ok = false; break; }
      from = at + part.length;
    }
    if (ok) return { ok: true, parts: parts.length, dehyphenated: v === 1 };
  }
  const failedPart = parts.find((p) => !sourceText.includes(p) && !variants[1].includes(p));
  return { ok: false, reason: `part not found verbatim: ${JSON.stringify((failedPart || parts[parts.length - 1]).slice(0, 80))}` };
}

// Section-existence check: "RFC 10017 §6.3.3.2", "§§7.3, 9.5",
// "draft-17 §7.3.2", "FedCM §6.4", "Melicher 2021 §6.3". The source
// alternation is built from every SOURCES key + alias, longest first
// so "OAuth 2.1 draft-17" wins over "draft-17". Returns [{ ref,
// section, ok }] for every ref whose source text is local; refs to
// non-local sources are skipped (returned as { ok: null, reason:
// 'source text not local' }). A range ("§§4.2–4.3", "§3.1–3.2") is
// expanded to its endpoints. Existence is "N. " (RFC plaintext
// heading) or "N " (Bikeshed heading, e.g. FedCM "6.4 Unauthorized
// Fetching") — the same weak-but-honest standard v16 used for RFCs.
function sectionRefs(text, sources) {
  const out = [];
  const names = [];
  for (const [name, spec] of Object.entries(sources)) {
    names.push(name);
    for (const a of spec.aliases || []) names.push(a);
  }
  names.sort((a, b) => b.length - a.length);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(${names.map(esc).join('|')})\\s+\u00a7\u00a7?\\s*([\\d.,\u2013\u2014\\- \u00a7]+)`, 'g');
  const keyFor = (hit) => {
    for (const [name, spec] of Object.entries(sources)) {
      if (hit === name) return name;
      if ((spec.aliases || []).includes(hit)) return name;
    }
    return null;
  };
  for (const m of text.matchAll(re)) {
    const name = keyFor(m[1]);
    const rawSections = m[2].split(',').map((s) => s.replace(/\u00a7/g, '').trim()).filter(Boolean);
    const sections = [];
    for (const sec of rawSections) {
      // A trailing '.' belongs to the sentence, not the section
      // ("§4." — without this strip the check looks for "4.. ").
      const clean = sec.replace(/\.+$/, '');
      // Range "4.2–4.3" / "3.1-3.2": check both endpoints (K-510,
      // K-401, K-440, K-444, K-451).
      const range = clean.match(/^([\d.]+)[\u2013\u2014-]([\d.]+)$/);
      if (range) { sections.push(range[1], range[2]); continue; }
      sections.push(clean);
    }
    for (const sec of sections) {
      if (!/^[\d.]+$/.test(sec)) { out.push({ ref: m[0], section: sec, ok: null, reason: 'not a plain section number (range/list) — not checked' }); continue; }
      const src = sources[name];
      if (!src || !src.text) { out.push({ ref: m[0], section: sec, source: name, ok: null, reason: 'source text not local' }); continue; }
      const ok = src.text.includes(`${sec}. `) || src.text.includes(`${sec} `);
      out.push({ ref: m[0], section: sec, source: name, ok, reason: ok ? null : `section ${sec} not found in ${name}` });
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
  const skipped = [];

  const checkText = (where, text) => {
    const spans = [];
    for (const m of text.matchAll(/\u2018([^\u2019]{12,})\u2019/g)) spans.push({ quote: m[1], kind: 'single', index: m.index });
    for (const m of text.matchAll(/"([^"\n]{12,})"/g)) spans.push({ quote: m[1], kind: 'double', index: m.index });
    for (const span of spans) {
      const context = text.slice(Math.max(0, span.index - 400), span.index + 400);
      if (isCorrectionRecord(context)) {
        // v17: a quotation of the error inside a correction record is
        // not a verbatim claim at all — it is SKIPPED, not UNVERIFIED.
        // (v16 counted these as unverified, inflating the count by 20.)
        skipped.push({ where, quote: span.quote.slice(0, 120), reason: 'quoted as the error inside a correction record — not a verbatim claim' });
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
    version: 17,
    generated: new Date().toISOString(),
    sources: Object.fromEntries(Object.entries(sources).map(([n, s]) => [n, { file: s.file, present: Boolean(s.text) }])),
    missingSourceTexts: missing,
    counts: { verified: verified.length, unverified: unverified.length, failed: failed.length, skipped: skipped.length },
    verified,
    unverified,
    failed,
    skipped,
    pinned,
    note: 'v17: all 16 source texts local (RFCs 8725/7519, security-topics-update-03, FedCM ed., WebAuthn L3, DEXTERJS companion, Ichnaea, DOMsday, Melicher 2021, Silent Spring, Taser). Corrected in v17: K-405/K-412/K-490/K-455 unquoted (harvester phrasing, K-516 precedent), K-439 reworded to the verbatim Melicher sentence, K-442 quote corrected to the paper wording ("the attacker can now control the prototype"), K-446 reworded to verbatim Silent Spring sentences, K-349/K-528–K-554 bare § refs named draft-17 inline, K-556–K-570 bare § refs named security-topics-update-03 inline. K-504 now verifies (after-window 200→400; RFC "--" normalised to "-"). Correction-record quotations are SKIPPED, not UNVERIFIED. Remaining UNVERIFIED spans cite no source at all (tool output, identifiers, the author\'s own emphasis-quoted words) — listed, never failed. Research-harvest working notes (docs/research/*) are out of scope for the automated check and were audited by hand in v16.',
  };
}

function main() {
  const outIdx = process.argv.indexOf('--out');
  const out = outIdx >= 0 ? path.resolve(process.argv[outIdx + 1]) : DEFAULT_OUT;
  const record = audit();
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(record, null, 2));
  console.log(`quote audit v17: verified=${record.counts.verified} unverified=${record.counts.unverified} failed=${record.counts.failed} skipped=${record.counts.skipped} -> ${out}`);
  for (const f of record.failed) console.log(`  FAILED ${f.where}: ${f.reason || JSON.stringify(f)}`);
  if (process.argv.includes('--json')) console.log(JSON.stringify(record, null, 2));
  process.exit(record.counts.failed ? 1 : 0);
}

if (require.main === module) main();
module.exports = { audit, verbatimIn, sectionRefs, citedSource, extractSpans };
