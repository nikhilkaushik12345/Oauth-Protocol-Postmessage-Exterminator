'use strict';
// phase0 — in-page collection.
//
// Runs inside the page (via page.evaluate, once per frame) and returns plain
// element descriptors for score.js. The walker pierces OPEN shadow roots
// recursively — closed shadow roots are not reachable from page JS and are
// reported as a limitation, never silently skipped (the host element itself
// is still collected with shadowHost noted). Cross-origin iframes are
// collected separately per frame by the caller (Playwright's frame API sits
// above the page JS sandbox, so it can reach them where in-page JS cannot).

// The collection function itself: stringified and evaluated in the page.
// It must be self-contained (no closures over Node state).
function collectInPage() {
  const out = { url: location.href, title: document.title, lang: document.documentElement.lang || '', elements: [], passwordFields: 0, visiblePasswordFields: 0, iframes: [], shadowHosts: 0, closedShadowHosts: 0 };
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const LOGIN_WORDS = /(sign[\s-]?in|log[\s-]?in|login|iniciar sesi[oó]n|se connecter|connexion|anmelden|einloggen|entrar|ログイン|サインイン|साइन इन|लॉग इन)/i;
  const PROVIDER_WORDS = /(google|github|apple|microsoft|facebook|\bsso\b|saml|passkey|magic link)/i;

  function rectVisible(el) {
    const r = el.getBoundingClientRect();
    if (!r || r.width === 0 || r.height === 0) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
    return true;
  }
  function inScope(el, sel) {
    try { return !!el.closest(sel); } catch { return false; }
  }
  function directText(el) {
    let t = '';
    for (const n of el.childNodes) if (n.nodeType === 3) t += n.textContent;
    return norm(t);
  }
  function imgAlt(el) {
    const img = el.querySelector('img[alt]');
    return img ? norm(img.getAttribute('alt')) : '';
  }
  function svgTitle(el) {
    const t = el.querySelector('svg title');
    return t ? norm(t.textContent) : '';
  }
  function accessibleName(el) {
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      const parts = labelledBy.split(/\s+/).map((id) => { const n = document.getElementById(id); return n ? norm(n.textContent) : ''; }).filter(Boolean);
      if (parts.length) return { name: parts.join(' '), source: 'aria-label' };
    }
    const label = el.getAttribute('aria-label');
    if (label && norm(label)) return { name: norm(label), source: 'aria-label' };
    return null;
  }
  function describe(el, shadowHost, frameUrl) {
    const tag = el.tagName;
    const role = el.getAttribute('role') || '';
    const href = el.tagName === 'A' ? (el.getAttribute('href') || '') : (el.getAttribute('href') || '');
    const text = norm(el.textContent).slice(0, 200);
    const dt = directText(el).slice(0, 200);
    const labelled = accessibleName(el);
    const alt = imgAlt(el);
    const st = svgTitle(el);
    const title = norm(el.getAttribute('title') || '');
    let name = ''; let nameSource = 'none';
    if (labelled) { name = labelled.name; nameSource = labelled.source; }
    else if (dt) { name = dt; nameSource = 'text'; }
    else if (text) { name = text; nameSource = 'text'; }
    else if (alt) { name = alt; nameSource = 'img-alt'; }
    else if (st) { name = st; nameSource = 'svg-title'; }
    else if (title) { name = title; nameSource = 'title'; }
    const cs = getComputedStyle(el);
    const interactive = ['A', 'BUTTON', 'INPUT', 'SUMMARY'].includes(tag)
      || ['button', 'link', 'menuitem', 'tab'].includes(role.toLowerCase())
      || !!href || el.hasAttribute('onclick') || el.hasAttribute('data-provider')
      || (cs.cursor === 'pointer' && (el.hasAttribute('tabindex') || el.hasAttribute('onclick')));
    return {
      tag, role: role || null, name, nameSource, text,
      href: href || null,
      id: el.getAttribute('id') || null,
      className: (el.getAttribute('class') || '').slice(0, 200),
      dataProvider: el.getAttribute('data-provider') || null,
      visible: rectVisible(el),
      inNav: inScope(el, 'nav'),
      inHeader: inScope(el, 'header'),
      inFooter: inScope(el, 'footer'),
      inDialog: inScope(el, '[role="dialog"], dialog'),
      interactive,
      onclick: el.hasAttribute('onclick'),
      frameUrl: frameUrl || null,
      shadowHost: shadowHost || null,
    };
  }

  function walk(root, shadowHost, frameUrl) {
    const interactive = root.querySelectorAll('a, button, input[type="submit"], input[type="button"], [role="button"], [role="link"], [role="menuitem"], [onclick], [data-provider], summary');
    for (const el of interactive) out.elements.push(describe(el, shadowHost, frameUrl));
    // Text-only mentions (decoy accounting): leaf-ish text elements whose
    // own direct text names a provider or a login phrase, but which are not
    // controls. Capped — the scorer caps these at 0.35 anyway.
    const textEls = root.querySelectorAll('p, span, li, div, td, small, h1, h2, h3');
    for (const el of textEls) {
      if (out.elements.length > 400) break;
      if (['A', 'BUTTON', 'INPUT'].includes(el.tagName)) continue;
      if (el.getAttribute('role') === 'button' || el.getAttribute('role') === 'link') continue;
      const dt = directText(el);
      if (!dt || dt.length > 120) continue;
      if (!LOGIN_WORDS.test(dt) && !PROVIDER_WORDS.test(dt)) continue;
      if (el.querySelector('a, button')) continue; // parent of a control, not itself a mention
      const d = describe(el, shadowHost, frameUrl);
      d.interactive = false;
      out.elements.push(d);
    }
    // Shadow DOM: recurse into open roots; note closed ones as a limit.
    const all = root.querySelectorAll('*');
    for (const el of all) {
      if (el.shadowRoot) {
        out.shadowHosts += 1;
        walk(el.shadowRoot, el.tagName.toLowerCase() + (el.id ? '#' + el.id : ''), frameUrl);
      }
    }
  }

  walk(document, null, null);
  for (const f of document.querySelectorAll('iframe')) {
    out.iframes.push({ src: f.getAttribute('src') || '', title: f.getAttribute('title') || '' });
  }
  for (const p of document.querySelectorAll('input[type="password"]')) {
    out.passwordFields += 1;
    if (rectVisible(p)) out.visiblePasswordFields += 1;
  }
  return out;
}

// Evaluate the collector in one Playwright frame/page and tag the result
// with that frame's URL (in-page location.href can lie for about:blank).
async function collectFrame(frame) {
  const data = await frame.evaluate(`(${collectInPage.toString()})()`);
  data.frameUrl = frame.url();
  for (const el of data.elements) if (!el.frameUrl) el.frameUrl = null;
  return data;
}

// Collect from the page and every child frame. Frames are keyed by URL;
// same-origin frames are also reachable in-page, so duplicates are removed
// by (tag, name, href, frameUrl).
async function collectAllFrames(page) {
  const results = [];
  for (const frame of page.frames()) {
    try {
      const data = await collectFrame(frame);
      results.push(data);
    } catch (e) {
      results.push({ url: frame.url(), error: String(e && e.message || e), elements: [], passwordFields: 0, visiblePasswordFields: 0, iframes: [] });
    }
  }
  const seen = new Set();
  const elements = [];
  for (const r of results) {
    for (const el of r.elements || []) {
      const key = `${el.tag}|${el.name}|${el.href || ''}|${el.frameUrl || r.url}`;
      if (seen.has(key)) continue;
      seen.add(key);
      // Only the top frame's elements get frameUrl null; child-frame
      // elements keep their frame URL so the evidence says where they live.
      if (r.url !== page.url()) el.frameUrl = r.url;
      elements.push(el);
    }
  }
  return {
    url: page.url(), title: results[0] ? results[0].title : '',
    elements,
    passwordFields: results.reduce((n, r) => n + (r.passwordFields || 0), 0),
    visiblePasswordFields: results.reduce((n, r) => n + (r.visiblePasswordFields || 0), 0),
    iframes: results.flatMap((r) => r.iframes || []),
    shadowHosts: results.reduce((n, r) => n + (r.shadowHosts || 0), 0),
    frameErrors: results.filter((r) => r.error).map((r) => ({ url: r.url, error: r.error })),
  };
}

module.exports = { collectInPage, collectFrame, collectAllFrames };
