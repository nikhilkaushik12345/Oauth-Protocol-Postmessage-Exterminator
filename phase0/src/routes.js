'use strict';
// phase0 — login-route discovery.
//
// Given a base URL (localhost only — the caller enforces the allowlist),
// find login pages by: (a) probing common login paths over HTTP,
// (b) parsing /sitemap.xml for login-looking URLs, (c) parsing /robots.txt
// for Sitemap: lines. No metasearch (needs an external engine — recorded
// gap in docs/research/phase0-login-discovery.md §8). Probing is cheap
// HEAD-then-GET with a short timeout and stops at the first few hits.

const http = require('node:http');
const https = require('node:https');
const { COMMON_LOGIN_PATHS, isLoginPath } = require('./patterns');

function fetchText(url, timeoutMs = 3000) {
  return new Promise((resolve) => {
    let u;
    try { u = new URL(url); } catch { return resolve({ status: 0, body: '', error: 'invalid url' }); }
    const lib = u.protocol === 'https:' ? https : http;
    const req = lib.get(u, { timeout: timeoutMs }, (res) => {
      const chunks = [];
      res.on('data', (c) => { if (chunks.join('').length < 512 * 1024) chunks.push(c); });
      res.on('end', () => resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks).toString('utf8'), error: null }));
    });
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
    req.on('error', (e) => resolve({ status: 0, body: '', error: String(e && e.message || e) }));
  });
}

function pageLooksLikeLogin(body) {
  if (!body) return { hasPasswordField: false, hasSsoText: false };
  const lower = body.toLowerCase();
  return {
    hasPasswordField: /type\s*=\s*["']password["']/.test(lower),
    hasSsoText: /(continue|sign in|log in|login)[^<]{0,40}(google|github|apple|microsoft|facebook)/.test(lower)
      || /g_id_signin|fb-login-button|appleid/.test(body),
  };
}

// Probe the common login paths. Returns [{ url, strategy: 'PATHS', status,
// hasPasswordField, hasSsoText }] for every path that answered 200.
async function probeCommonPaths(baseUrl, { paths = COMMON_LOGIN_PATHS, timeoutMs = 3000 } = {}) {
  const base = String(baseUrl).replace(/\/+$/, '');
  const found = [];
  for (const p of paths) {
    const url = base + p;
    const { status, body, error } = await fetchText(url, timeoutMs);
    if (error || status !== 200) continue;
    const looks = pageLooksLikeLogin(body);
    found.push({ url, strategy: 'PATHS', status, ...looks });
  }
  return found;
}

function sitemapUrls(body) {
  const urls = [];
  const re = /<loc>\s*([^<\s]+)\s*<\/loc>/gi;
  let m;
  while ((m = re.exec(body || '')) !== null) urls.push(m[1].trim());
  return urls;
}

// Parse /sitemap.xml (and /robots.txt Sitemap: lines) for login URLs.
async function discoverFromSitemap(baseUrl, { timeoutMs = 3000 } = {}) {
  const base = String(baseUrl).replace(/\/+$/, '');
  const found = [];
  const sitemapLocations = [`${base}/sitemap.xml`];
  const robots = await fetchText(`${base}/robots.txt`, timeoutMs);
  if (robots.status === 200 && robots.body) {
    for (const line of robots.body.split(/\r?\n/)) {
      const m = line.match(/^\s*Sitemap:\s*(\S+)/i);
      if (m) sitemapLocations.push(m[1].trim());
    }
  }
  const seen = new Set();
  for (const loc of sitemapLocations) {
    const { status, body } = await fetchText(loc, timeoutMs);
    if (status !== 200 || !body) continue;
    for (const u of sitemapUrls(body)) {
      if (seen.has(u)) continue;
      seen.add(u);
      let pathname = '';
      try { pathname = new URL(u).pathname; } catch { continue; }
      if (isLoginPath(pathname)) {
        found.push({ url: u, strategy: 'SITEMAP', status: 200, hasPasswordField: null, hasSsoText: null });
      }
    }
  }
  return found;
}

module.exports = { fetchText, pageLooksLikeLogin, probeCommonPaths, discoverFromSitemap, sitemapUrls };
