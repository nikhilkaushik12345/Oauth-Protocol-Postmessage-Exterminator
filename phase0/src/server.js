'use strict';
// phase0 — localhost-only static server for fixture dirs.
//
// Serves a directory over 127.0.0.1 on an ephemeral port. Any /oauth/* path
// returns a small stub page ("IdP stub") so an SSO button click can be
// observed navigating to an OAuth-looking URL without touching a real IdP.
// Nothing here ever serves outside the given root, and the server only ever
// binds loopback.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };

function createFixtureServer(rootDir) {
  const root = path.resolve(rootDir);
  const server = http.createServer((req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      let pathname = decodeURIComponent(url.pathname);
      // OAuth stub: any /oauth/<provider> path is a fake IdP landing page.
      if (pathname.startsWith('/oauth/')) {
        const provider = pathname.split('/')[2] || 'unknown';
        res.writeHead(200, { 'content-type': 'text/html' });
        res.end(`<!doctype html><html><head><title>IdP stub: ${provider}</title></head><body><h1>IdP stub: ${provider}</h1><p>Fixture stub page for an OAuth authorize redirect. No real IdP, no login performed.</p></body></html>`);
        return;
      }
      if (pathname.endsWith('/')) pathname += 'index.html';
      const file = path.join(root, pathname);
      if (!file.startsWith(root + path.sep) && file !== root) { res.writeHead(403); res.end('forbidden'); return; }
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); res.end('not found'); return; }
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
        res.end(data);
      });
    } catch (e) {
      res.writeHead(500); res.end(String(e && e.message || e));
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, port, baseUrl: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(() => r())) });
    });
  });
}

module.exports = { createFixtureServer };
