/** Serves the web build on this computer: node scripts/serve-web.mjs [folder] [port]. For real use, see docs/DEPLOYMENT.md. */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';

const folder = resolve(process.argv[2] ?? 'dist');
const port = Number(process.argv[3] ?? 8080);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.ico': 'image/x-icon', '.ttf': 'font/ttf' };

createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  let file = resolve(join(folder, path));
  const inside = file.startsWith(folder + sep) && existsSync(file) && statSync(file).isFile();
  // Screen addresses such as /batches are not files. The app itself opens them.
  if (!inside && extname(path)) return void response.writeHead(404).end();
  if (!inside) file = join(folder, 'index.html');
  response.writeHead(200, {
    'Content-Type': types[extname(file)] ?? 'application/octet-stream',
    'Cache-Control': path.startsWith('/_expo/static/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    // Browsers only allow the local SQLite database on pages that send these two.
    'Cross-Origin-Embedder-Policy': 'credentialless',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
  });
  createReadStream(file).pipe(response);
}).listen(port, '127.0.0.1', () => console.log(`CATCHTRACE is at http://localhost:${port}`));
