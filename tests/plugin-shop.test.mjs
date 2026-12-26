import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { activateDevice, applyPaddle, askSpare, checkKey, clearedSales, confirmSpare, lookupKeys, openShop, refOf, resetDevices, spareLink, shopProblems, spareName, startShop, verifyPaddle, visitorIp } from '../src/plugin-shop.mjs';
import { publicHandler } from '../src/public-desk.mjs';
import { openEngine } from '../src/phone-engine.mjs';

const SECRET = 'pdl_ntfset_fixture'; const NOW = Date.parse('2026-12-26T12:00:00Z'); const PRICE = 'pri_01fixtureprice'; const TICKET = 'ticket-fixture-0001';
const settings = extra => ({ environment: 'sandbox', clientToken: 'test_fixture', webhookSecret: SECRET, payLink: 'https://paypal.me/example', products: { tool: { kind: 'software', name: 'Tool <1>', price: '$9 a month', priceUsd: 9, what: 'It works.', priceId: PRICE }, repair: { kind: 'service', name: 'Repair', price: '$150', priceUsd: 150, what: 'I repair it.' } }, ...extra });
const shopIn = (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-')), extra) => { fs.writeFileSync(path.join(dir, 'shop.json'), JSON.stringify(settings(extra))); return openShop(dir); };
const sign = (raw, now = NOW, secret = SECRET) => { const ts = Math.floor(now / 1000); return `ts=${ts};h1=${crypto.createHmac('sha256', secret).update(`${ts}:${raw}`).digest('hex')}`; };
const paid = (extra = {}, data = {}) => ({ event_id: 'evt_1', event_type: 'transaction.completed', occurred_at: '2026-12-26T12:00:00Z', ...extra, data: { id: 'txn_1', status: 'completed', subscription_id: 'sub_1', currency_code: 'USD', custom_data: { ref: refOf(TICKET) }, items: [{ price: { id: PRICE } }], details: { totals: { grand_total: '900' } }, ...data } });

test('only the exact message with a fresh signature of Paddle counts', () => {
  const raw = Buffer.from('{"a":"ü"}'); assert.equal(verifyPaddle(raw, sign(raw), SECRET, { now: NOW }), true); assert.equal(verifyPaddle(raw, sign(raw), SECRET, { now: NOW + 299_000 }), true); assert.equal(verifyPaddle(raw, `${sign(raw)};h1=00`, SECRET, { now: NOW }), true, 'two signatures while the secret changes');
  for (const [body, header, secret, now] of [[Buffer.from('{"a":"u"}'), sign(raw), SECRET, NOW], [raw, sign(raw, NOW, 'other'), SECRET, NOW], [raw, sign(raw), SECRET, NOW + 301_000], [raw, sign(raw), SECRET, NOW - 301_000], [raw, '', SECRET, NOW], [raw, sign(raw, NOW, ''), '', NOW], [raw, 'ts=1;h1=', SECRET, NOW]]) assert.equal(verifyPaddle(body, header, secret, { now }), false);
});

const DAY = 86_400_000; const at = text => Date.parse(text);
let count = 0;
const sub = (desk, status, when, extra = {}, now = NOW, type = `subscription.${status}`) => applyPaddle(desk, { event_id: `sub_evt_${count += 1}`, event_type: type, occurred_at: when, data: { id: 'sub_1', status, ...extra } }, now);
const adjust = (desk, extra = {}) => applyPaddle(desk, { event_id: `adj_evt_${count += 1}`, event_type: 'adjustment.updated', occurred_at: '2026-12-27T00:00:00Z', data: { id: `adj_${count}`, transaction_id: 'txn_1', action: 'refund', type: 'full', status: 'approved', ...extra } }, NOW);
const sold = (data = {}, extra = {}) => { const desk = extra.desk ?? shopIn(); applyPaddle(desk, paid({ event_id: `paid_${count += 1}` }, data), NOW); return { desk, key: Object.keys(desk.books.keys).at(-1) }; };
const part = (amount, extra) => ({ type: 'partial', totals: { total: String(amount) }, ...extra });
const serve = async (dir, options) => { const server = http.createServer(publicHandler(openEngine(dir), options)); await new Promise(resolve => { server.listen(0, '127.0.0.1', resolve); }); return { home: `http://127.0.0.1:${server.address().port}`, close: () => { server.close(); server.closeAllConnections(); } }; };
const folder = extra => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-')); shopIn(dir, extra); return dir; };
const visit = async (home, product = 'tool') => { const page = await fetch(`${home}/buy/${product}`); const set = page.headers.get('set-cookie'); return { set, cookie: set.split(';')[0], ticket: set.split(';')[0].split('=')[1], html: await page.text() }; };
const hook = (home, event) => { const raw = JSON.stringify(event); return fetch(`${home}/paddle/webhook`, { method: 'POST', headers: { 'paddle-signature': sign(raw, Date.now()) }, body: raw }); };

test('a payment opens one key and a renewal keeps it', () => {
  const desk = shopIn(); assert.equal(applyPaddle(desk, paid(), NOW), 'unlocked'); assert.equal(applyPaddle(desk, paid(), NOW), 'seen before'); assert.equal(applyPaddle(desk, paid({ event_id: 'evt_2' }), NOW), 'paid again', 'the same sale in a second message');
  assert.equal(applyPaddle(desk, paid({ event_id: 'evt_3' }, { id: 'txn_2' }), NOW), 'paid again'); const again = openShop(desk.dir); const [key] = Object.keys(again.books.keys); assert.equal(Object.keys(again.books.keys).length, 1); assert.deepEqual(again.books.keys[key].sales.map(sale => sale.id), ['txn_1', 'txn_2']); assert.equal(checkKey(again, key, NOW).active, true);
});

test('nothing opens for another product, an unpaid sale or a test payment in the live shop', () => {
  const desk = shopIn(); assert.equal(applyPaddle(desk, paid({}, { items: [{ price: { id: 'pri_other' } }] })), 'unknown product'); assert.equal(applyPaddle(desk, paid({ event_id: 'evt_2' }, { status: 'paid' })), 'not completed'); assert.equal(applyPaddle(desk, { a: 1 }), 'not an event');
  applyPaddle(desk, paid({ event_id: 'evt_5' }, { id: 'txn_9', subscription_id: null })); const [key] = Object.keys(desk.books.keys); assert.equal(checkKey(desk, key, NOW).active, true); desk.shop.environment = 'live'; assert.equal(checkKey(desk, key, NOW).reason, 'test');
});

test('[C1] a canceled subscription without paid time left is closed, with paid time it lasts until then', () => {
  const first = sold(); assert.equal(sub(first.desk, 'canceled', '2026-12-27T00:00:00Z', { canceled_at: null, current_billing_period: null }), 'subscription canceled'); assert.deepEqual(checkKey(first.desk, first.key, NOW), { active: false, reason: 'canceled' });
  const second = sold(); sub(second.desk, 'canceled', '2026-12-27T00:00:00Z', { canceled_at: null, current_billing_period: { ends_at: '2027-01-26T00:00:00Z' } }); assert.equal(checkKey(second.desk, second.key, at('2027-01-25T23:59:59Z')).active, true); assert.equal(checkKey(second.desk, second.key, at('2027-01-26T00:00:00Z')).reason, 'ended');
});

test('[C1] a subscription canceled after a failed renewal keeps no unpaid time, also when Paddle says it twice', () => {
  const { desk, key } = sold(); sub(desk, 'past_due', '2027-01-26T13:00:00Z'); const period = { current_billing_period: { ends_at: '2027-02-26T00:00:00Z' } }; for (const hour of ['14', '15']) sub(desk, 'canceled', `2027-01-26T${hour}:00:00Z`, period); assert.equal(checkKey(desk, key, at('2027-01-27T00:00:00Z')).active, false);
});

test('[C2] an end date that cannot be read closes the key', () => {
  const { desk, key } = sold(); desk.books.keys[key].until = 'not-a-date'; assert.deepEqual(checkKey(desk, key, NOW), { active: false, reason: 'invalid_expiry' });
});

test('[C3] half a second newer is newer, an older message changes nothing', () => {
  const first = sold(); sub(first.desk, 'active', '2027-01-28T00:00:00Z'); assert.equal(sub(first.desk, 'canceled', '2027-01-28T00:00:00.500Z'), 'subscription canceled'); assert.equal(checkKey(first.desk, first.key, NOW).active, false);
  const second = sold(); sub(second.desk, 'active', '2027-01-28T00:00:00.500Z'); assert.equal(sub(second.desk, 'canceled', '2027-01-28T00:00:00Z'), 'older than known'); assert.equal(checkKey(second.desk, second.key, NOW).active, true);
});

test('[C3] a stale status after a cancel stays canceled', () => {
  const { desk, key } = sold(); sub(desk, 'canceled', '2027-01-28T00:00:00Z'); assert.equal(sub(desk, 'active', '2027-01-27T00:00:00Z'), 'older than known'); assert.equal(sub(desk, 'active', '2027-01-29T00:00:00Z'), 'stays canceled'); assert.equal(sub(desk, 'past_due', '2027-01-30T00:00:00Z'), 'stays canceled'); assert.equal(checkKey(desk, key, NOW).active, false);
});

test('[C3] a message without a valid time is refused and may come again', () => {
  const desk = shopIn(); for (const occurred_at of [undefined, 'yesterday']) assert.equal(applyPaddle(desk, paid({ occurred_at }), NOW), 'no valid time'); assert.equal(Object.keys(desk.books.events).length, 0); assert.equal(applyPaddle(desk, paid(), NOW), 'unlocked');
});

test('[C4] a cancel that arrives before the payment closes the new key, or gives the paid time', () => {
  const early = shopIn(); assert.equal(sub(early, 'canceled', '2026-12-26T13:00:00Z'), 'cancel noted'); const first = sold({}, { desk: early }); assert.equal(checkKey(first.desk, first.key, NOW).reason, 'canceled');
  const later = shopIn(); sub(later, 'canceled', '2026-12-26T13:00:00Z', { current_billing_period: { ends_at: '2027-01-26T00:00:00Z' } }); const second = sold({}, { desk: later }); assert.equal(checkKey(later, second.key, NOW).active, true); assert.equal(later.books.keys[second.key].status, 'canceled_grace'); assert.equal(checkKey(later, second.key, at('2027-01-27T00:00:00Z')).active, false);
});

test('[C5] a full refund, chargeback or credit closes the key for good; a waiting one does not', () => {
  for (const action of ['refund', 'chargeback', 'credit']) { const { desk, key } = sold(); assert.equal(adjust(desk, { action, status: 'pending_approval' }), 'nothing to do'); assert.equal(adjust(desk, { action }), 'locked'); assert.equal(checkKey(desk, key, NOW).reason, 'refunded'); assert.equal(sub(desk, 'active', '2027-02-01T00:00:00Z'), 'stays refunded'); assert.equal(sold({}, { desk }).key, key); assert.equal(checkKey(desk, key, NOW).active, false); }
});

test('[C5] partial refunds count together: half closes the key, less keeps it, one report twice counts once', () => {
  const half = sold(); assert.equal(adjust(half.desk, part(225)), 'small refund'); assert.equal(adjust(half.desk, part(225)), 'locked');
  const twice = sold(); adjust(twice.desk, part(300, { id: 'adj_same' })); assert.equal(adjust(twice.desk, part(300, { id: 'adj_same' })), 'small refund'); assert.equal(checkKey(twice.desk, twice.key, NOW).active, true);
  const less = sold(); assert.equal(adjust(less.desk, part(441)), 'small refund'); assert.equal(checkKey(less.desk, less.key, NOW).active, true);
});

test('[C5] a refund that arrives before the sale closes the new key', () => {
  for (const early of [{}, part(450)]) { const desk = shopIn(); assert.equal(adjust(desk, early), 'refund noted'); const { key } = sold({}, { desk }); assert.equal(checkKey(desk, key, NOW).reason, 'refunded'); }
});

test('[C5] a full refund of the software line closes the key, of another line it does not', () => {
  const lines = { details: { totals: { grand_total: '9900' }, line_items: [{ id: 'txnitm_tool', price_id: PRICE }, { id: 'txnitm_other', price_id: 'pri_other' }] } };
  const other = sold(lines); assert.equal(adjust(other.desk, part(900, { items: [{ item_id: 'txnitm_other', type: 'full' }] })), 'small refund'); assert.equal(adjust(other.desk, part(900, { items: [{ item_id: 'txnitm_tool', type: 'full' }] })), 'locked');
});

test('[C5] a failed renewal has 7 days, a repeated message does not restart them, a payment ends them', () => {
  const since = at('2027-01-26T00:00:00Z'); const { desk, key } = sold(); sub(desk, 'past_due', '2027-01-26T00:00:00Z'); assert.equal(checkKey(desk, key, since + 6 * DAY).active, true); assert.equal(sub(desk, 'past_due', '2027-01-31T00:00:00Z'), 'subscription past_due'); assert.deepEqual(checkKey(desk, key, since + 7 * DAY + 1000), { active: false, reason: 'past_due_expired' });
  assert.equal(applyPaddle(desk, paid({ event_id: 'evt_renew', occurred_at: '2027-02-01T00:00:00Z' }, { id: 'txn_2' }), NOW), 'paid again'); assert.equal(checkKey(desk, key, since + 30 * DAY).active, true);
  assert.equal(sub(desk, 'past_due', '2027-01-31T12:00:00Z'), 'older than known', 'an old failure does not undo the newer payment'); assert.equal(checkKey(desk, key, since + 30 * DAY).active, true);
});

test('[C6] a key opens only its own product and only on an activated device', () => {
  const { desk, key } = sold(); assert.equal(checkKey(desk, key, NOW, { product: 'repair' }).reason, 'wrong_product'); assert.equal(activateDevice(desk, key, { product: 'repair', deviceId: 'device-01' }, NOW).reason, 'wrong_product'); assert.equal(checkKey(desk, key, NOW, { product: 'tool', deviceId: 'device-01' }).reason, 'device_not_activated');
  for (const deviceId of [undefined, 'short', 'x'.repeat(201), ['device-01']]) assert.equal(activateDevice(desk, key, { product: 'tool', deviceId }, NOW).reason, 'product_and_device_needed'); assert.equal(activateDevice(desk, key, { product: 'tool', deviceId: 'device-01' }, NOW).active, true); assert.equal(checkKey(openShop(desk.dir), key, NOW, { product: 'tool', deviceId: 'device-01' }).active, true);
  desk.shop.products.tool.maxDevices = 1; assert.equal(activateDevice(desk, key, { product: 'tool', deviceId: 'device-02' }, NOW).reason, 'device_limit_reached'); assert.equal(resetDevices(desk, key), true); assert.equal(activateDevice(desk, key, { product: 'tool', deviceId: 'device-02' }, NOW).active, true); assert.equal(resetDevices(desk, 'key_unknown0000'), false);
});

test('[C6] over HTTP the 4th device is refused, the same device is fine and browsers may ask', async () => {
  const dir = folder(); const { desk, key } = sold({}, { desk: openShop(dir) }); const web = await serve(dir);
  try {
    const activate = (deviceId, product = 'tool') => fetch(`${web.home}/license/activate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key, product, deviceId }) });
    for (const deviceId of ['device-01', 'device-02', 'device-03', 'device-01']) assert.equal((await activate(deviceId)).status, 200); const fourth = await activate('device-04'); assert.equal(fourth.status, 403); assert.equal(fourth.headers.get('access-control-allow-origin'), '*'); assert.equal((await fourth.json()).reason, 'device_limit_reached'); assert.equal((await activate('device-01', 'repair')).status, 403);
    const check = query => fetch(`${web.home}/license/${key}${query}`); assert.equal((await (await check('?product=tool&deviceId=device-02')).json()).active, true); assert.equal((await (await check('?product=tool&deviceId=device-04')).json()).active, false); assert.equal((await check('')).status, 400); assert.equal((await check('?product=tool')).status, 400);
    const options = await fetch(`${web.home}/license/activate`, { method: 'OPTIONS' }); assert.equal(options.status, 204); assert.equal(options.headers.get('access-control-allow-origin'), '*'); assert.match(options.headers.get('access-control-allow-methods'), /POST/); assert.match(options.headers.get('access-control-allow-headers'), /content-type/);
    assert.equal(resetDevices(openShop(dir), key), true); assert.equal((await activate('device-04')).status, 200); assert.equal(openShop(desk.dir).books.keys[key].devices.length, 1);
  } finally { web.close(); }
});

test('[C7] only the cookie of the buyer unlocks, and the ticket is never in the page', async () => {
  const dir = folder(); const told = []; const web = await serve(dir, { alert: (site, what) => told.push(what) });
  try {
    const buyer = await visit(web.home); const other = await visit(web.home); assert.match(buyer.set, /; HttpOnly/); assert.match(buyer.set, /; SameSite=Lax/); assert.match(buyer.cookie, /^ticket_tool=/); assert.ok(!buyer.html.includes(buyer.ticket)); assert.ok(buyer.html.includes(refOf(buyer.ticket))); assert.doesNotMatch(buyer.html, new RegExp(SECRET));
    const back = await (await fetch(`${web.home}/buy/tool`, { headers: { cookie: buyer.cookie } })).text(); assert.ok(back.includes(refOf(buyer.ticket)), 'the same buyer comes back');
    const unlock = (cookie, query = 'product=tool') => fetch(`${web.home}/unlock?${query}`, { headers: cookie ? { cookie } : {} });
    const event = paid({ note: 'Zoë 漢字'.repeat(2000) }, { custom_data: { ref: refOf(buyer.ticket) } }); assert.equal((await fetch(`${web.home}/paddle/webhook`, { method: 'POST', headers: { 'paddle-signature': sign(JSON.stringify(event), Date.now(), 'wrong') }, body: JSON.stringify(event) })).status, 401); assert.equal((await unlock(buyer.cookie)).status, 404);
    const both = await Promise.all([hook(web.home, event), hook(web.home, event)]); assert.deepEqual((await Promise.all(both.map(item => item.json()))).map(item => item.result).sort(), ['seen before', 'unlocked'], 'two at once give one key'); assert.deepEqual(told, ['sale']);
    assert.match((await (await unlock(buyer.cookie)).json()).key, /^key_/);
    for (const [cookie, query] of [[other.cookie], [null, `product=tool&ticket=${buyer.ticket}`], [`ticket_tool=${refOf(buyer.ticket)}`], [`ticket_repair=${buyer.ticket}`, 'product=repair'], [buyer.cookie, 'product=__proto__']]) assert.equal((await unlock(cookie, query)).status, 404);
    assert.equal((await fetch(`${web.home}/sales.json`)).status, 404); assert.equal((await fetch(`${web.home}/shop.json`)).status, 404); assert.equal((await hook(web.home, paid({ event_id: 'evt_bad', occurred_at: 'never' }))).status, 400);
    fs.writeFileSync(path.join(dir, 'shop.json'), JSON.stringify(settings({ environment: 'live', clientToken: 'live_fixture' }))); assert.equal((await unlock(buyer.cookie)).status, 404, 'a sandbox key opens nothing in the live shop');
  } finally { web.close(); }
});

test('[C7] the lost key is found by email, transaction and customer number from the command line', async () => {
  const dir = folder(); const desk = openShop(dir); const { key } = sold({ customer_id: 'ctm_fixture' }, { desk }); applyPaddle(desk, { event_id: 'evt_customer', event_type: 'customer.created', occurred_at: '2026-12-26T12:00:01Z', data: { id: 'ctm_fixture', email: 'Buyer@Example.com' } }, NOW);
  assert.deepEqual(lookupKeys(desk, 'buy'), []); assert.deepEqual(lookupKeys(desk, 'nobody@example.com'), []);
  const run = (script, ...words) => new Promise(resolve => { const child = spawn(process.execPath, [path.join(import.meta.dirname, '..', script), ...words, '--folder', dir], { stdio: ['ignore', 'pipe', 'pipe'] }); let text = ''; child.stdout.on('data', chunk => { text += chunk; }); child.on('close', code => resolve({ code, text })); });
  for (const script of ['scripts/phone-engine.mjs', 'packages/payments/index.mjs']) {
    for (const query of ['buyer@example.com', 'txn_1', 'ctm_fixture']) { const found = await run(script, 'lookup', query); assert.equal(found.code, 0, `${script} ${query}`); assert.ok(found.text.includes(key), `${script} ${query}`); }
    assert.equal((await run(script, 'lookup', 'nobody@example.com')).code, 1); assert.equal(activateDevice(openShop(dir), key, { product: 'tool', deviceId: 'device-01' }).active, true); assert.equal((await run(script, 'reset', key)).code, 0); assert.equal(openShop(dir).books.keys[key].devices.length, 0); assert.equal((await run(script, 'reset', '__proto__')).code, 1); assert.equal((await run(script, 'paid', '__proto__')).code, 1);
  }
});

test('[C7] the 11th order in an hour from one address waits, another address does not', async () => {
  const web = await serve(folder());
  try {
    const { cookie } = await visit(web.home, 'repair'); const order = ip => fetch(`${web.home}/order`, { method: 'POST', headers: { cookie, 'cf-connecting-ip': ip }, body: new URLSearchParams({ product: 'repair' }) });
    for (let step = 0; step < 10; step += 1) assert.equal((await order('203.0.113.1')).status, 200); assert.equal((await order('203.0.113.1')).status, 429); const other = await order('203.0.113.2'); assert.equal(other.status, 200); assert.match((await other.json()).order, /^[0-9A-F]{8}$/);
    assert.equal((await fetch(`${web.home}/order`, { method: 'POST', body: new URLSearchParams({ product: 'repair', ticket: TICKET }) })).status, 400, 'no cookie, no order');
  } finally { web.close(); }
});

test('[C7] the address named by the tunnel is believed only from this device, and IPv6 counts by block', () => {
  const ask = (remoteAddress, told) => visitorIp({ socket: { remoteAddress }, headers: told ? { 'cf-connecting-ip': told } : {} });
  assert.equal(ask('127.0.0.1', '203.0.113.9'), '203.0.113.9'); assert.equal(ask('::ffff:127.0.0.1', '203.0.113.9'), '203.0.113.9'); assert.equal(ask('198.51.100.7', '203.0.113.9'), '198.51.100.7'); assert.equal(ask('10.0.0.2', '127.0.0.1'), '10.0.0.2');
  for (const [one, two] of [['2001:db8::a:b:c:d', '2001:db8::1'], ['2001:db8:1:2::5', '2001:db8:1:2:9:9:9:9']]) assert.equal(ask('::1', one), ask('::1', two)); assert.notEqual(ask('::1', '2001:db8:1:2::5'), ask('::1', '2001:db8:1:3::5'));
});

test('[C8] Contra is no way to pay for a small price, and every product needs a price number', () => {
  const contra = 'https://contra.com/p/example'; assert.match(shopProblems(settings({ payLink: contra })).join('\n'), /tool: Contra takes/);
  const own = settings(); own.products.tool.payLink = contra; assert.match(shopProblems(own).join('\n'), /tool: Contra takes/); own.products.tool.priceUsd = 49; assert.match(shopProblems(own).join('\n'), /Contra takes/); own.products.tool.priceUsd = 50; assert.deepEqual(shopProblems(own), []);
  delete own.products.tool.priceUsd; assert.match(shopProblems(own).join('\n'), /tool: priceUsd/);
  const mixed = settings({ payLink: contra }); mixed.products.tool.payLink = ''; mixed.products.repair.priceUsd = 250; assert.deepEqual(shopProblems(mixed), []); const dir = folder(mixed); const desk = openShop(dir); assert.equal(askSpare(desk, 'tool', TICKET, NOW), null, 'switched off for this product'); assert.ok(askSpare(desk, 'repair', TICKET, NOW));
  const broken = shopIn(undefined, { payLink: contra }); assert.equal(askSpare(broken, 'repair', TICKET, NOW), null); assert.deepEqual(broken.books.orders, {});
});

test('a service never goes through Paddle, and wrong settings are named', () => {
  const wrong = settings({ environment: 'live', webhookSecret: 'x', payLink: 'https://paypal.me.evil.example/x' }); wrong.products.repair.priceId = PRICE; const text = shopProblems(wrong).join('\n'); for (const piece of [/live_/, /pdl_ntfset_/, /payLink must/, /Paddle does not allow services/]) assert.match(text, piece); assert.deepEqual(shopProblems(settings()), []);
  assert.equal(spareLink('http://paypal.me/x'), null); assert.equal(spareName('https://contra.com/p/x'), 'Contra'); assert.equal(spareName('https://paypal.me/x'), 'PayPal'); assert.equal(spareName('https://contra.com.evil.example/x'), null); assert.equal(spareLink('javascript:alert(1)'), null); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-')); assert.equal(openShop(dir), null); startShop(dir); assert.deepEqual(openShop(dir).problems, []); assert.equal(fs.statSync(path.join(dir, 'shop.json')).mode & 0o077, 0, 'nobody else on the phone can read the secret');
});

test('a service page has no Paddle and shows the name of the spare way', async () => {
  const dir = folder(); const web = await serve(dir);
  try {
    const html = (await visit(web.home, 'tool')).html; assert.match(html, /Tool &#60;1&#62;/); assert.match(html, /https:\/\/cdn\.paddle\.com\/paddle\/v2\/paddle\.js/); assert.match(html, /Test shop/);
    const service = (await visit(web.home, 'repair')).html; assert.doesNotMatch(service, /paddle\.js/); assert.match(service, /Pay with PayPal/); const mixed = settings({ payLink: 'https://contra.com/p/example' }); mixed.products.tool.payLink = ''; fs.writeFileSync(path.join(dir, 'shop.json'), JSON.stringify(mixed)); const contra = (await visit(web.home, 'repair')).html; assert.match(contra, /Pay with Contra/); assert.doesNotMatch(contra, /PayPal/); assert.equal((await fetch(`${web.home}/buy/nothing`)).status, 404);
  } finally { web.close(); }
});

test('Contra or PayPal opens a key only after a person confirmed the money', () => {
  const desk = shopIn(); const order = askSpare(desk, 'repair', TICKET, NOW); assert.equal(askSpare(desk, 'repair', TICKET, NOW), order, 'the same buyer keeps the number'); assert.equal(askSpare(desk, 'none', TICKET, NOW), null); assert.equal(Object.keys(desk.books.keys).length, 0);
  assert.equal(confirmSpare(desk, 'WRONG'), null); const key = confirmSpare(desk, order, NOW); assert.equal(checkKey(desk, key, NOW).product, 'repair'); assert.equal(confirmSpare(desk, order), null, 'only one time');
});

test('names every object has are not keys, products or orders', () => {
  const { desk } = sold();
  for (const name of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) { assert.equal(checkKey(desk, name, NOW).reason, 'unknown'); assert.equal(activateDevice(desk, name, { product: 'tool', deviceId: 'device-01' }, NOW).active, false); assert.equal(resetDevices(desk, name), false); assert.equal(askSpare(desk, name, TICKET, NOW), null); assert.equal(confirmSpare(desk, name, NOW), null); }
  assert.equal({}.devices, undefined); assert.equal(Object.keys(desk.books.keys).length, 1);
});

test('cleared sales are the money that stayed: no test money, no refunds, currencies apart', () => {
  const desk = shopIn(); sold({ id: 'txn_test', subscription_id: null }, { desk }); assert.deepEqual(clearedSales(desk.books), {});
  desk.shop.environment = 'live'; sold({}, { desk }); sold({ id: 'txn_2' }, { desk }); sold({ id: 'txn_eur', subscription_id: null, currency_code: 'EUR' }, { desk }); assert.deepEqual(clearedSales(desk.books), { USD: 1800, EUR: 900 });
  adjust(desk, part(100)); adjust(desk, part(50, { transaction_id: 'txn_eur' })); assert.deepEqual(clearedSales(desk.books), { USD: 1700, EUR: 850 });
  adjust(desk, { transaction_id: 'txn_2', totals: { total: '900' } }); adjust(desk, { transaction_id: 'txn_eur' }); assert.deepEqual(clearedSales(desk.books), { USD: 800 }, 'the first month stayed paid although the second was given back');
});

test('the payments package runs alone', async () => {
  for (const script of ['packages/payments/index.mjs', 'apps/phone-engine/parts/payments.mjs']) {
    const child = spawn(process.execPath, [path.join(import.meta.dirname, '..', script), '--folder', folder(), '--port', '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
    try {
      const home = await new Promise((resolve, reject) => { child.once('exit', () => reject(new Error(`${script} stopped`))); child.stdout.on('data', chunk => { const found = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/); if (found) resolve(found[0]); }); });
      const page = await fetch(`${home}/buy/tool`); assert.equal(page.status, 200); assert.match(page.headers.get('set-cookie'), /^ticket_tool=/, `${script} is older than the shop: build it again`); assert.equal((await fetch(`${home}/other`)).status, 404); assert.equal((await fetch(`${home}/license/activate`, { method: 'OPTIONS' })).status, 204, script);
    } finally { child.kill(); }
  }
});
