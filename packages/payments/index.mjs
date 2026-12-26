#!/usr/bin/env node
// Only the shop: card payments through Paddle, Contra or PayPal as the spare way.
//   node payments.mjs [--folder F] [--port 8788]
//   node payments.mjs lookup EMAIL-OR-TRANSACTION   finds the lost key of a buyer
//   node payments.mjs paid ORDER                    you saw the money on Contra
//   node payments.mjs reset KEY                     the buyer has new devices
// Put it behind your own https address, best a Cloudflare tunnel on this
// device: it names each visitor, and the limits need that. Paddle calls
// /paddle/webhook. Send it transaction.completed, subscription.*,
// adjustment.* and customer.* (without the last one no email is known).
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { confirmSpare, lookupKeys, openShop, resetDevices, shopRoute, startShop, visitorIp, visitorLimits } from '../../src/plugin-shop.mjs';

const args = process.argv.slice(2); const option = (name, fallback) => { const at = args.indexOf(name); return at >= 0 ? args.splice(at, 2)[1] ?? fallback : fallback; }; const folder = path.resolve(option('--folder', 'shop-data')); const port = Number(option('--port', 8788)); fs.mkdirSync(folder, { recursive: true }); const file = startShop(folder);
const [command, value = ''] = args;
if (command) {
  const desk = openShop(folder); let good = false;
  if (command === 'lookup') { const found = lookupKeys(desk, value); good = found.length > 0; console.log(good ? found.map(item => `${item.key}\n  ${item.product}, ${item.active ? 'active' : `closed: ${item.reason}`}, ${item.devices} devices, ${item.email ?? item.customerId ?? 'no customer known'}`).join('\n') : 'Nothing found.'); }
  else if (command === 'paid') { const key = confirmSpare(desk, value.toUpperCase()); good = Boolean(key); console.log(key ? `The buyer sees this key now:\n${key}` : 'I do not know this order number.'); }
  else if (command === 'reset') { good = resetDevices(desk, value); console.log(good ? 'All devices are forgotten. The buyer can start again.' : 'I do not know this key.'); }
  else console.log('Use: lookup, paid or reset.');
  process.exit(good ? 0 : 1);
}
const limit = visitorLimits();
const server = http.createServer(async (request, response) => {
  const nonce = crypto.randomBytes(16).toString('base64url'); const send = (status, body, type = 'text/html; charset=utf-8', extra = {}) => { response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra }); response.end(request.method === 'HEAD' ? undefined : body); };
  const readRaw = async max => { const parts = []; let size = 0; for await (const chunk of request) { parts.push(chunk); size += chunk.length; if (size > max) return null; } return Buffer.concat(parts); };
  try { if (!await shopRoute(folder, { method: request.method, url: new URL(request.url, 'http://shop'), headers: request.headers, ip: visitorIp(request), limit, readRaw, send, nonce, alert: () => console.log(`${new Date().toISOString()} a sale or a refund arrived`) })) send(404, 'Not found', 'text/plain'); } catch { if (response.headersSent) response.destroy(); else send(500, 'Something went wrong', 'text/plain'); }
});
server.listen(port, '127.0.0.1', () => { const { problems, shop } = openShop(folder); console.log(`Shop on http://127.0.0.1:${server.address().port}. Settings: ${file}\n${problems.length ? `To repair:\n- ${problems.join('\n- ')}` : Object.keys(shop.products).map(id => `/buy/${id}`).join('\n')}`); });
