#!/usr/bin/env node
// Serves your UberMind vault on your own Wi-Fi so your phone can open and install it.
//   node scripts/ubermind-serve.mjs [--vault <dir>] [--port 8765] [--local]
// Open the printed http://<ip>:<port>/Noetic/ address on the phone, then "Add to Home screen".
// After the first visit the page works offline on the phone (service worker); your ledger stays on the phone.
// Static files are read-only: GET/HEAD only, no directory listings, never outside the vault folder.
// The one write: POST /api/living-sync merges the phone's living ledger with this computer's
// (~/.ubermind/living.json) and returns the merged ledger. It needs the 6-digit pairing code printed at start,
// accepts only same-origin requests, keeps every record (newest edit wins) and locks after 5 wrong codes.
// --no-sync turns it off. --local binds to this computer only (127.0.0.1). Nothing is published to the internet.
import { createServer } from 'node:http';
import { createReadStream, statSync, existsSync } from 'node:fs';
import { randomInt, timingSafeEqual } from 'node:crypto';
import { mergeLedgers } from '../src/ubermind-living.mjs';
import { loadLedger, saveLedger, LEDGER_PATH } from './ubermind-living.mjs';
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

export const SYNC_PATH = '/api/living-sync';
const MAX_SYNC_BYTES = 16 * 1024 * 1024;
const sameCode = (a, b) => { const x = Buffer.from(String(a ?? '')); const y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };

/** Pairing-code-protected ledger merge. `sync` = { code, ledgerPath } or null to disable. */
function handleSync(req, res, sync) {
  const send = (status, body) => res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));
  if (!sync) return send(404, { error: 'sync is off on this computer' });
  if (req.method !== 'POST') return send(405, { error: 'POST only' });
  const origin = req.headers.origin; if (origin && origin !== `http://${req.headers.host}` && origin !== `https://${req.headers.host}`) return send(403, { error: 'cross-site request refused' });
  if (sync.failures >= 5) return send(423, { error: 'locked after 5 wrong codes: restart ubermind-serve for a new code' });
  if (!sameCode(req.headers['x-ubermind-code'], sync.code)) { sync.failures = (sync.failures || 0) + 1; return send(403, { error: 'wrong pairing code', attemptsLeft: 5 - sync.failures }); }
  const chunks = []; let size = 0; let aborted = false;
  req.on('data', c => { size += c.length; if (size > MAX_SYNC_BYTES) { aborted = true; send(413, { error: 'ledger too large' }); req.destroy(); } else chunks.push(c); });
  req.on('end', () => {
    if (aborted) return;
    let incoming; try { incoming = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return send(400, { error: 'not JSON' }); }
    const merged = mergeLedgers(loadLedger(sync.ledgerPath), incoming);
    saveLedger(merged, sync.ledgerPath);
    send(200, { ledger: merged, decisions: merged.decisions.length, notes: merged.notes.length });
  });
}

export const makeServer = (root = ROOT, { sync = null } = {}) => createServer((req, res) => {
  if (req.url.split('?')[0] === SYNC_PATH) { handleSync(req, res, sync); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
  if (req.url === '/' ) { res.writeHead(302, { Location: '/Noetic/' }).end(); return; }
  let file = resolveSafe(root, req.url); if (!file) { res.writeHead(400).end(); return; }
  try { if (statSync(file).isDirectory()) file = join(file, 'index.html'); const st = statSync(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    if (req.method === 'HEAD') res.end(); else createReadStream(file).pipe(res);
  } catch { res.writeHead(404).end(); }
});
const SYNC = isMain && !a.includes('--no-sync') ? { code: String(randomInt(0, 1e6)).padStart(6, '0'), ledgerPath: LEDGER_PATH(), failures: 0 } : null;
if (isMain) makeServer(ROOT, { sync: SYNC }).listen(PORT, HOST, () => {
  const ips = HOST === '127.0.0.1' ? ['127.0.0.1'] : Object.values(networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log(`UberMind vault: ${ROOT}`);
  for (const ip of ips.length ? ips : ['127.0.0.1']) console.log(`  open on your phone (same Wi-Fi):  http://${ip}:${PORT}/Noetic/`);
  console.log(SYNC ? `Pairing code for Living → Sync → "Sync with computer": ${SYNC.code}  (merges with ${SYNC.ledgerPath})` : 'Ledger sync is off (--no-sync).');
  console.log('Files are read-only. Ctrl+C to stop. After the first visit the phone works offline.');
});
