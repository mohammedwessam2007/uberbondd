import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { applyPaddle, askSpare, checkKey, confirmSpare, openShop, spareLink, shopProblems, spareName, startShop, verifyPaddle } from '../src/plugin-shop.mjs';
import { publicHandler } from '../src/public-desk.mjs';
import { openEngine } from '../src/phone-engine.mjs';

const SECRET = 'pdl_ntfset_fixture'; const NOW = Date.parse('2026-12-26T12:00:00Z'); const PRICE = 'pri_01fixtureprice'; const TICKET = 'ticket-fixture-0001';
const settings = extra => ({ environment: 'sandbox', clientToken: 'test_fixture', webhookSecret: SECRET, payLink: 'https://paypal.me/example', products: { tool: { kind: 'software', name: 'Tool <1>', price: '$9 a month', what: 'It works.', priceId: PRICE }, repair: { kind: 'service', name: 'Repair', price: '$150', what: 'I repair it.' } }, ...extra });
const shopIn = (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-')), extra) => { fs.writeFileSync(path.join(dir, 'shop.json'), JSON.stringify(settings(extra))); return openShop(dir); };
const sign = (raw, now = NOW, secret = SECRET) => { const ts = Math.floor(now / 1000); return `ts=${ts};h1=${crypto.createHmac('sha256', secret).update(`${ts}:${raw}`).digest('hex')}`; };
const paid = (extra = {}, data = {}) => ({ event_id: 'evt_1', event_type: 'transaction.completed', occurred_at: '2026-12-26T12:00:00Z', ...extra, data: { id: 'txn_1', status: 'completed', subscription_id: 'sub_1', currency_code: 'USD', custom_data: { ticket: TICKET }, items: [{ price: { id: PRICE } }], details: { totals: { grand_total: '900' } }, ...data } });

test('only the exact message with a fresh signature of Paddle counts', () => {
  const raw = Buffer.from('{"a":"ü"}'); assert.equal(verifyPaddle(raw, sign(raw), SECRET, { now: NOW }), true); assert.equal(verifyPaddle(raw, `${sign(raw)};h1=00`, SECRET, { now: NOW }), true, 'two signatures while the secret changes');
  for (const [body, header, secret, now] of [[Buffer.from('{"a":"u"}'), sign(raw), SECRET, NOW], [raw, sign(raw, NOW, 'other'), SECRET, NOW], [raw, sign(raw), SECRET, NOW + 60_000], [raw, sign(raw), SECRET, NOW - 60_000], [raw, '', SECRET, NOW], [raw, sign(raw, NOW, ''), '', NOW], [raw, 'ts=1;h1=', SECRET, NOW]]) assert.equal(verifyPaddle(body, header, secret, { now }), false);
});

test('a payment opens one key, a renewal keeps it and a refund closes it', () => {
  const desk = shopIn(); assert.equal(applyPaddle(desk, paid(), NOW), 'unlocked'); assert.equal(applyPaddle(desk, paid(), NOW), 'seen before'); assert.equal(applyPaddle(desk, paid({ event_id: 'evt_2' }), NOW), 'paid again', 'the same sale in a second message');
  assert.equal(applyPaddle(desk, paid({ event_id: 'evt_3' }, { id: 'txn_2' }), NOW), 'paid again'); const again = openShop(desk.dir); const [key] = Object.keys(again.books.keys); assert.equal(Object.keys(again.books.keys).length, 1); assert.deepEqual(again.books.keys[key].sales.map(sale => sale.id), ['txn_1', 'txn_2']); assert.equal(checkKey(again, key, NOW).active, true); assert.equal(checkKey(again, '__proto__').active, false);
  const change = (id, status, at, extra) => applyPaddle(desk, { event_id: id, event_type: `subscription.${status}`, occurred_at: at, data: { id: 'sub_1', status, ...extra } }, NOW); change('evt_4', 'past_due', '2027-01-26'); assert.equal(checkKey(desk, key, NOW).active, true, 'Paddle still asks for the card');
  change('evt_5', 'canceled', '2027-01-28', { canceled_at: '2027-01-28T00:00:00Z' }); assert.equal(change('evt_6', 'active', '2027-01-27'), 'older than known'); assert.equal(checkKey(desk, key, Date.parse('2027-01-27')).active, true); assert.equal(checkKey(desk, key, Date.parse('2027-01-29')).reason, 'ended');
  const refund = (id, extra) => applyPaddle(desk, { event_id: id, event_type: 'adjustment.updated', data: { transaction_id: 'txn_2', action: 'refund', type: 'full', status: 'approved', ...extra } }, NOW); assert.equal(refund('evt_7', { status: 'pending_approval' }), 'nothing to do'); assert.equal(refund('evt_8', { type: 'partial' }), 'nothing to do'); assert.equal(refund('evt_9'), 'locked'); assert.equal(checkKey(desk, key, NOW).reason, 'refunded'); assert.equal(change('evt_10', 'active', '2027-02-01'), 'stays refunded');
});

test('nothing opens for another product, an unpaid sale, a refund that came first or a test payment in the live shop', () => {
  const desk = shopIn(); assert.equal(applyPaddle(desk, paid({}, { items: [{ price: { id: 'pri_other' } }] })), 'unknown product'); assert.equal(applyPaddle(desk, paid({ event_id: 'evt_2' }, { status: 'paid' })), 'not completed'); assert.equal(applyPaddle(desk, { a: 1 }), 'not an event');
  applyPaddle(desk, { event_id: 'evt_3', event_type: 'adjustment.created', data: { transaction_id: 'txn_1', action: 'chargeback', type: 'full', status: 'approved' } }); applyPaddle(desk, paid({ event_id: 'evt_4' })); assert.equal(checkKey(desk, Object.keys(desk.books.keys)[0], NOW).reason, 'refunded');
  applyPaddle(desk, paid({ event_id: 'evt_5' }, { id: 'txn_9', subscription_id: null })); const key = Object.keys(desk.books.keys)[1]; assert.equal(checkKey(desk, key, NOW).active, true); desk.shop.environment = 'live'; assert.equal(checkKey(desk, key, NOW).reason, 'test');
});

test('a service never goes through Paddle, and wrong settings are named', () => {
  const wrong = settings({ environment: 'live', webhookSecret: 'x', payLink: 'https://paypal.me.evil.example/x' }); wrong.products.repair.priceId = PRICE; const text = shopProblems(wrong).join('\n'); for (const part of [/live_/, /pdl_ntfset_/, /payLink must/, /Paddle does not allow services/]) assert.match(text, part); assert.deepEqual(shopProblems(settings()), []);
  assert.equal(spareLink('http://paypal.me/x'), null); assert.equal(spareName('https://contra.com/p/x'), 'Contra'); assert.equal(spareName('https://paypal.me/x'), 'PayPal'); assert.equal(spareName('https://contra.com.evil.example/x'), null); assert.equal(spareLink('javascript:alert(1)'), null); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-')); assert.equal(openShop(dir), null); startShop(dir); assert.deepEqual(openShop(dir).problems, []); assert.equal(fs.statSync(path.join(dir, 'shop.json')).mode & 0o077, 0, 'nobody else on the phone can read the secret');
});

test('Contra or PayPal opens a key only after a person confirmed the money', () => {
  const desk = shopIn(); const order = askSpare(desk, 'repair', TICKET, NOW); assert.equal(askSpare(desk, 'repair', TICKET, NOW), order, 'the same buyer keeps the number'); assert.equal(askSpare(desk, 'none', TICKET, NOW), null); assert.equal(Object.keys(desk.books.keys).length, 0);
  assert.equal(confirmSpare(desk, 'WRONG'), null); const key = confirmSpare(desk, order, NOW); assert.equal(checkKey(desk, key, NOW).product, 'repair'); assert.equal(confirmSpare(desk, order), null, 'only one time');
});

test('the whole way over the internet: page, signed message, key, check', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-')); shopIn(dir); const told = []; const server = http.createServer(publicHandler(openEngine(dir), { alert: (site, what) => told.push(what) })); await new Promise(resolve => { server.listen(0, '127.0.0.1', resolve); }); const home = `http://127.0.0.1:${server.address().port}`;
  try {
    const page = await fetch(`${home}/buy/tool`); const html = await page.text(); const cookie = page.headers.get('set-cookie').split(';')[0]; const ticket = cookie.split('=')[1]; assert.match(html, /Tool &#60;1&#62;/); assert.match(html, /https:\/\/cdn\.paddle\.com\/paddle\/v2\/paddle\.js/); assert.match(html, /Test shop/); assert.doesNotMatch(html, new RegExp(SECRET)); assert.match(await (await fetch(`${home}/buy/tool`, { headers: { cookie } })).text(), new RegExp(ticket), 'the same buyer comes back');
    const service = await (await fetch(`${home}/buy/repair`)).text(); assert.doesNotMatch(service, /paddle\.js/); assert.match(service, /Pay with PayPal/); fs.writeFileSync(path.join(dir, 'shop.json'), JSON.stringify(settings({ payLink: 'https://contra.com/p/example' }))); const contra = await (await fetch(`${home}/buy/repair`)).text(); assert.match(contra, /Pay with Contra/); assert.doesNotMatch(contra, /PayPal/); assert.equal((await fetch(`${home}/buy/nothing`)).status, 404);
    const raw = JSON.stringify(paid({ note: 'Zoë 漢字'.repeat(20_000) }, { custom_data: { ticket } })); const send = signature => fetch(`${home}/paddle/webhook`, { method: 'POST', headers: { 'paddle-signature': signature }, body: raw }); const unlock = () => fetch(`${home}/unlock?ticket=${ticket}`);
    assert.equal((await send(sign(raw, Date.now(), 'wrong'))).status, 401); assert.equal((await unlock()).status, 404); assert.deepEqual(told, []); const both = await Promise.all([send(sign(raw, Date.now())), send(sign(raw, Date.now()))]); assert.deepEqual((await Promise.all(both.map(item => item.json()))).map(item => item.result).sort(), ['seen before', 'unlocked'], 'two at once give one key'); assert.deepEqual(told, ['sale']);
    const { key } = await (await unlock()).json(); assert.equal((await (await fetch(`${home}/license/${key}`)).json()).active, true); assert.equal((await (await fetch(`${home}/license/key_unknown0000`)).json()).active, false); assert.equal((await fetch(`${home}/unlock?ticket=${'x'.repeat(24)}`)).status, 404);
    const order = await (await fetch(`${home}/order`, { method: 'POST', body: new URLSearchParams({ product: 'tool', ticket: 'another-ticket-000001' }) })).json(); assert.match(order.order, /^[0-9A-F]{8}$/); assert.equal((await fetch(`${home}/sales.json`)).status, 404); assert.equal((await fetch(`${home}/shop.json`)).status, 404);
  } finally { server.close(); }
});

test('the payments package runs alone', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-')); shopIn(dir); const child = spawn(process.execPath, [path.join(import.meta.dirname, '..', 'apps', 'phone-engine', 'parts', 'payments.mjs'), '--folder', dir, '--port', '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
  try { const home = await new Promise(resolve => { child.stdout.on('data', chunk => { const found = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/); if (found) resolve(found[0]); }); }); assert.equal((await fetch(`${home}/buy/tool`)).status, 200); assert.equal((await fetch(`${home}/other`)).status, 404); } finally { child.kill(); }
});
