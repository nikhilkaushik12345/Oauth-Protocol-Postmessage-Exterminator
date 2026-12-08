# HARVEST ROUND 2 — whitepapers, academic papers, standards, extension messaging, XS-Leaks, storage/privacy APIs

**Date:** 2026-12-08. **Coordinator synthesis** over three parallel part files
(3,221 lines total). Defensive research only — no exploit payloads reproduced
beyond short already-public patterns, no real credentials, no live OAuth logins.

- [whitepapers-round2-part-A.md](whitepapers-round2-part-A.md) — 820 lines, academic taint / DOM XSS papers (12 entries)
- [whitepapers-round2-part-B.md](whitepapers-round2-part-B.md) — 987 lines, standards and identity specs (8 entries)
- [whitepapers-round2-part-C.md](whitepapers-round2-part-C.md) — 1,414 lines, extension messaging + XS-Leaks + storage/privacy APIs (20 entries)

**Total entries: 40. Read end to end (FULL): 2** (CHIPS/Privacy Sandbox, MDN State
Partitioning — both in Part C). **PARTIAL: 8** (5 standards texts front-matter +
exact-match-mapped, 3 extension/leak docs). **SEARCH: 30.** **UNVERIFIED: 1**
(XSinator/AutoLeak, known only through citations).

**Verification levels (honest, per entry):** `FULL` — source opened and read end
to end in this session. `PARTIAL` — front matter read end to end and the whole
text mapped by exact-match extraction with line numbers, middle not read
line-by-line. `SEARCH` — found via search and verified through results,
abstracts, snippets and/or citations; full text NOT opened end to end.
`UNVERIFIED` — listed under "Remains unread"; not claimed as read.

**Why so little FULL this round:** both the academic-PDF batch and the
standards paging hit an upstream 429 on `browser.open`, and the runtime
instruction forbade repeating those requests. The harvesters recovered by
reading opening ranges and by exact-match mapping (`browser.find`) over the
already-crawled full texts. Nothing is labelled FULL that is not.

---

## 1. What was covered

### Part A — academic taint / DOM XSS (12 entries, all SEARCH)

DEXTERJS tool paper (FSE 2015) + auto-patching companion; Jalangi (FSE 2013);
Ichnaea (IEEE TSE 2020); Lekies "25 Million Flows Later" (CCS 2013);
DOMsday / Melicher et al. (NDSS 2018); Melicher et al. 2021 hybrid ML + taint
(WWW 2021); Staicu et al. "Silent Spring" prototype-pollution→RCE (USENIX
2023); Staicu et al. "Extracting Taint Specifications" (ICSE 2020); FP-tracer
(PoPETs 2024); SWIPE (NDSS 2026); citation follow-ups Son & Shmatikov
(NDSS 2013) and Barth/Jackson/Mitchell (2008). Each PDF's first ~270–350
lines were read; full end-to-end reads are still outstanding (see §5).

Key numbers established: DEXTERJS — 820 distinct zero-day DOM-XSS on Alexa
top 1000, character-precise taint; Lekies — 25M flows, 1-byte labels,
`window.name` >2M flows; DOMsday — in-parameter injection finds 83% more
vulns than at-end append, static misses 90% of dynamic-found bugs (and vice
versa); Melicher 2021 — DNN pre-filter 3.43× cost cut at 94.5% recall;
Son & Shmatikov — 22% of 1,585 postMessage receivers incorrect, 84 exploitable.

### Part B — standards and identity specs (8 entries: 5 PARTIAL, 3 SEARCH)

RFC 10017 OAuth 2.0 for Browser-Based Applications (BCP 212, Aug 2026,
5,029 lines, 0–498 read); OAuth 2.1 -17 (31 Oct 2026, 8,478 lines, 0–391
read); WebAuthn Level 3 (W3C Recommendation 25 Aug 2026, 12,418 lines,
0–314 read); FedCM editor's draft (4,205 lines, 0–392 read); WHATWG HTML
dynamic-markup-insertion incl. Sanitizer API §8.6 (4,047 lines, 0–386 read);
plus OAuth Security BCP update draft -03, FAPI 2.0, GNAP (RFC 9635) as SEARCH.

### Part C — extension messaging + XS-Leaks + storage/privacy (20 entries)

FULL: CHIPS/Privacy Sandbox, MDN State Partitioning. PARTIAL: Chrome message
passing, xsleaks wiki Browser Side Channels, MDN Storage Access API. SEARCH:
MDN `runtime.sendMessage`, `externally_connectable`, React/Vue devtools
CVEs 2023-5654/5718, SiderAI/MaxAI Spyder/MaXSS (2026), OpenAI Atlas
CVE-2026-11326, xsleaks.dev ID Attribute, XS-Leaks secondary guides,
PayloadsAllTheThings oracle catalogue, tyage scroll-into-view XS-Leak
(2026-10-30), MDN CHIPS, Private State Tokens, Privacy Pass RFC 9576–9578,
Related Website Sets, plus a synthesis entry on OAuth/token storage under
partitioning. UNVERIFIED: XSinator/AutoLeak.

---

## 2. Patterns added to the knowledge store

**66 new items, K-324–K-389** (store 212 → **278 items**). No existing item
was overwritten. Renumbering was forced: a parallel round-2 harvester
(writeups-round2d) filled K-243–K-323 while these three lanes ran, so the
children's proposed K-300–K-359 all collided and were remapped:

| Lane | Proposed | Merged as |
|---|---|---|
| Part A (academic) | K-300–K-319 | K-324–K-343 |
| Part B (standards) | K-320–K-339 | K-344–K-363 |
| Part B overflow O1–O4 | — | K-364–K-367 |
| Part A unslotted (Son & Shmatikov, Barth) | — | K-368–K-369 |
| Part C (extension / XS-Leaks / storage) | K-340–K-359 | K-370–K-389 |

Headline patterns: K-331 indirect listener-argument sources (seed taint at
handler entry by registration); K-332 the (source, encoding, sink-context)
triple; K-337 DNN pre-filter as the measured justification for
ranker-never-decides; K-342 `hash(tainted)` is still tainted; K-349 PKCE
mandatory in OAuth 2.1 with both-side hooks; K-357 FedCM defines no
postMessage channel (a pure FedCM flow must yield an EMPTY postMessage
inventory); K-362/K-363 the WHATWG Sanitizer rename + safe/unsafe asymmetry;
K-368 the 22%/262/84 postMessage measurement; K-369 confidentiality-without-
authentication vs authentication-without-confidentiality; K-370–K-376
extension messaging as a listener inventory; K-377–K-383 the XS-Leak oracle
family; K-384–K-389 partition-qualified token storage (a partition crossing
is a taint kill).

**Near-duplicates vs K-243–K-323 (kept, flagged):** K-370 (extension
`onMessage` inventory) vs K-321 (extension listeners are privileged — the
privilege angle); K-333 (Lekies `window.name` flow volume) vs K-311
(`window.name` as window reference); K-374 (content-script bridge) vs
K-140/K-214 (relay/broadcast shapes). Each is a distinct instance of a
known shape, not a re-proposal of the same claim.

---

## 3. Corrections to earlier harvests (found this round — recorded, not silently fixed)

- **C1 — K-121's RFC 10017 quotation is not verbatim.** The RFC contains
  zero occurrences of `targetOrigin`, `receiving origin`, `initiating
  origin`, or `Do not use`. The real sentence (§6.3.3.3) says "both the
  initiator origin and receiver origin … MUST be verified". The `*`
  prohibition is RFC 9700 §4.17, not RFC 10017. K-121's substance stands;
  its quotation needs fixing (flagged here; the existing item was not
  edited by this harvest).
- **C2 — Live OAuth 2.1 is -17 (31 Oct 2026), not -15;** draft-15 as a
  distinct revision is UNVERIFIED. Recorded as K-367.
- **C3 — FedCM has no web-exposed Login Status API** and no
  `navigator.login` — login status is internal UA state only. Recorded as
  K-366.
- **C4 — Sanitizer API config model renamed** in WHATWG HTML §8.6
  (`elements`/`removeElements`/`replaceWithChildrenElements`; the WICG
  `allowElements`/`blockElements`/`dropElements` names have zero matches).
  Also: it does not protect against DOM clobbering by default, and mXSS
  bites only on serialize-then-reparse. Recorded as K-362–K-365.
- **C5 — WebAuthn Level 3 is a W3C Recommendation (25 Aug 2026)**, not a draft.
- **C6 — BCP update draft is -03 (6 Jul 2026)**, with two new attacks:
  Audience Injection (§2.1) and COAT (§2.2). Recorded as K-351–K-352.

---

## 4. How this changes the platform (for the build)

1. **Listener inventory must include extension listeners** (K-370–K-376):
   `runtime.onMessage`, `onMessageExternal`, Ports/`onConnect`, and the
   content-script `window.postMessage` bridge as a two-hop confused deputy.
2. **XS-Leak oracles are a second observable surface** (K-377–K-383):
   frame counting, error events, timing, cache probing, navigation, and
   fragment/scroll oracles — a page whose cross-origin-observable surface
   differs between auth states is a leak candidate, even with no postMessage.
3. **Storage edges are partition-qualified** (K-384–K-389): a partition
   crossing is a taint kill; an SAA grant is a time-boxed taint widening.
   The scoped-taint graph needs partition keys on storage hops.
4. **FedCM flows must yield an empty postMessage inventory** (K-357) — a
   cheap, checkable invariant.
5. **ML pre-filter is measured, not aspirational** (K-337/K-338): 3.43×
   cost cut at 94.5% recall, taint as a lower bound — the honest basis for
   any ranker-never-decides claim.

---

## 5. Remains unread / unverified

- Full end-to-end reads of all 9 academic PDFs (DEXTERJS, Jalangi, Ichnaea,
  Lekies, DOMsday, Melicher 2021, Staicu ×2, FP-tracer, SWIPE) — blocked
  only by the 429 instruction, not by availability; FP-tracer PDF needs a
  re-fetch from a working mirror (TU-BS host failed to resolve).
- Middle sections of the five PARTIAL standards texts (notably RFC 10017
  §§5.1–6.2, 6.3.3.2–6.3.4, 7.1–7.3, 8.1–8.6, 9.1–9.4; OAuth 2.1 §§2–6;
  FedCM §3 endpoint algorithms; WebAuthn §§5–6, 8–10; WHATWG §8.5).
- OAuth 2.1 draft-15 as a distinct revision; BCP update -03 full text;
  FAPI 2.0 Final text on openid.net (page returned is draft-02); GNAP
  RFC 9635 full text; WICG Sanitizer draft full text (superseded).
- Part C: three PARTIAL continuations (Chrome message passing, xsleaks
  Browser Side Channels, MDN Storage Access API), PST/RWS pages, XSinator/
  AutoLeak (UNVERIFIED), and the RWS Chrome 153 deprecation — re-verify
  against ChromeStatus before citing.
- Son & Shmatikov and Barth full texts (SEARCH only).
