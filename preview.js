/* Optional local preview server. Deploy index.html, styles.css, data.js, state.js, app.js, manifest.json, and icon.svg. */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const allowed = new Set(['index.html', 'styles.css', 'data.js', 'state.js', 'app.js', 'manifest.json', 'icon.svg']);
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/manifest+json',
  '.svg': 'image/svg+xml'
};

const server = http.createServer((req, res) => {
  let relative;
  try {
    relative = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replace(/^\/+/, '') || 'index.html';
  } catch {
    res.writeHead(400);
    res.end('Bad request');
    return;
  }
  const target = path.resolve(root, relative);
  if (!allowed.has(relative) || !target.startsWith(root + path.sep)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  fs.readFile(target, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': `${types[path.extname(target)] || 'application/octet-stream'}; charset=utf-8`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(data);
  });
});

const port = Number(process.env.PORT) || 4173;
server.listen(port, '127.0.0.1', () => {
  console.log(`Local: http://127.0.0.1:${port}/index.html`);
});
