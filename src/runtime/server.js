'use strict';
// Localhost-only static server for runtime fixtures. Serves only files
// under src/runtime/pages/. No external network, no real credentials.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PAGES_DIR = path.join(__dirname, 'pages');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };

function startServer(port = 0) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0]);
      const rel = urlPath === '/' ? 'rt1-parent.html' : urlPath.replace(/^\/+/, '');
      const fp = path.join(PAGES_DIR, rel);
      if (!fp.startsWith(PAGES_DIR) || !fs.existsSync(fp) || !fs.statSync(fp).isFile()) {
        res.writeHead(404); res.end('not found'); return;
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'text/plain' });
      fs.createReadStream(fp).pipe(res);
    });
    server.listen(port, '127.0.0.1', () => {
      resolve({ server, port: server.address().port, baseUrl: `http://127.0.0.1:${server.address().port}` });
    });
    server.on('error', reject);
  });
}

module.exports = { startServer, PAGES_DIR };
