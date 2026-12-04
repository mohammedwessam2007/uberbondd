#!/usr/bin/env node
// Serves your UberMind vault on your own Wi-Fi so your phone can open and install it.
//   node scripts/ubermind-serve.mjs [--vault <dir>] [--port 8765] [--local]
// Open the printed http://<ip>:<port>/Noetic/ address on the phone, then "Add to Home screen".
// After the first visit the page works offline on the phone (service worker); your ledger stays on the phone.
// Read-only static server: GET/HEAD only, no directory listings, no writes, never outside the vault folder.
// --local binds to this computer only (127.0.0.1). Nothing is published to the internet.
import { createServer } from 'node:http';
import { createReadStream, statSync, existsSync } from 'node:fs';
import { join, resolve, extname, sep } from 'node:path';
import { homedir, networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';

const a = process.argv.slice(2); const opt = n => (a.includes(`--${n}`) ? a[a.indexOf(`--${n}`) + 1] : undefined);
const ROOT = resolve(opt('vault') || process.env.UBERMIND_VAULT || join(homedir(), '.ubermind', 'vault'));
const PORT = Number(opt('port') || 8765); const HOST = a.includes('--local') ? '127.0.0.1' : '0.0.0.0';
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain && !existsSync(join(ROOT, 'Noetic', 'index.html'))) { console.error(`No Noetic app in ${ROOT}. Build the vault first.`); process.exit(1); }
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };

export function resolveSafe(root, urlPath) {
  let p; try { p = decodeURIComponent(String(urlPath).split('?')[0]); } catch { return null; }
  if (p.includes('\0')) return null;
  const full = resolve(root, `.${p.startsWith('/') ? p : `/${p}`}`);
  if (full !== root && !full.startsWith(root + sep)) return null;
  return full;
}

export const makeServer = (root = ROOT) => createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
  if (req.url === '/' ) { res.writeHead(302, { Location: '/Noetic/' }).end(); return; }
  let file = resolveSafe(root, req.url); if (!file) { res.writeHead(400).end(); return; }
  try { if (statSync(file).isDirectory()) file = join(file, 'index.html'); const st = statSync(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    if (req.method === 'HEAD') res.end(); else createReadStream(file).pipe(res);
  } catch { res.writeHead(404).end(); }
});
if (isMain) makeServer().listen(PORT, HOST, () => {
  const ips = HOST === '127.0.0.1' ? ['127.0.0.1'] : Object.values(networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log(`UberMind vault: ${ROOT}`);
  for (const ip of ips.length ? ips : ['127.0.0.1']) console.log(`  open on your phone (same Wi-Fi):  http://${ip}:${PORT}/Noetic/`);
  console.log('Read-only. Ctrl+C to stop. After the first visit the phone works offline.');
});
