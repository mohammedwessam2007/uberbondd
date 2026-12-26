#!/usr/bin/env node
// Only the shop: card payments through Paddle, Contra or PayPal as the spare way.
//   node payments.mjs [--folder F] [--port 8788]
// Put it behind your own https address. Paddle calls /paddle/webhook.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { openShop, shopRoute, startShop } from '../../src/plugin-shop.mjs';

const option = (name, fallback) => { const at = process.argv.indexOf(name); return at > 0 ? process.argv[at + 1] : fallback; }; const folder = path.resolve(option('--folder', 'shop-data')); const port = Number(option('--port', 8788)); fs.mkdirSync(folder, { recursive: true }); const file = startShop(folder);
const server = http.createServer(async (request, response) => {
  const nonce = crypto.randomBytes(16).toString('base64url'); const send = (status, body, type = 'text/html; charset=utf-8', extra = {}) => { response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra }); response.end(request.method === 'HEAD' ? undefined : body); };
  const readRaw = async max => { const parts = []; let size = 0; for await (const chunk of request) { parts.push(chunk); size += chunk.length; if (size > max) return null; } return Buffer.concat(parts); };
  try { if (!await shopRoute(folder, { method: request.method, url: new URL(request.url, 'http://shop'), headers: request.headers, readRaw, send, nonce, alert: () => console.log(`${new Date().toISOString()} a sale or a refund arrived`) })) send(404, 'Not found', 'text/plain'); } catch { if (response.headersSent) response.destroy(); else send(500, 'Something went wrong', 'text/plain'); }
});
server.listen(port, '127.0.0.1', () => { const { problems, shop } = openShop(folder); console.log(`Shop on http://127.0.0.1:${server.address().port}. Settings: ${file}\n${problems.length ? `To repair:\n- ${problems.join('\n- ')}` : Object.keys(shop.products).map(id => `/buy/${id}`).join('\n')}`); });
