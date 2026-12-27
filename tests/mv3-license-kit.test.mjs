import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DAY, cleanKey, createLicense, messageFor } from '../packages/mv3-license-kit/license-client.mjs';
import { mountProBanner } from '../packages/mv3-license-kit/pro-banner.mjs';
import { findBrowser } from '../src/phone-browser.mjs';

const root = path.join(import.meta.dirname, '..'); const SECRET = 'pdl_ntfset_fixture'; const PRICE = 'pri_01fixtureprice'; const KEY = 'key_fixture-0123456789';
/** chrome.storage.local, in memory. It copies values, as the real one does. */
const memory = (box = {}) => ({ box, get: async name => name in box ? { [name]: structuredClone(box[name]) } : {}, set: async values => { Object.assign(box, structuredClone(values)); }, remove: async name => { delete box[name]; } });
const temp = name => fs.mkdtempSync(path.join(os.tmpdir(), name));
const until = async (look, text) => { for (let n = 0; n < 200; n += 1) { const value = await look(); if (value) return value; await new Promise(resolve => { setTimeout(resolve, 50); }); } throw new Error(text); };

/** The real shop package, as its own process, with invented settings. */
async function openShopProcess() {
  const dir = temp('license-shop-'); const software = (name, priceId) => ({ kind: 'software', name, price: '$9 a month', priceUsd: 9, what: 'It works.', priceId });
  fs.writeFileSync(path.join(dir, 'shop.json'), JSON.stringify({ environment: 'sandbox', clientToken: 'test_fixture', webhookSecret: SECRET, payLink: '', products: { 'tool-pro': software('Tool Pro', PRICE), 'other-pro': software('Other Pro', 'pri_01otherprice') } }));
  const child = spawn(process.execPath, ['packages/payments/index.mjs', '--folder', dir, '--port', '0'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] }); let text = ''; child.stdout.on('data', part => { text += part; }); child.stderr.on('data', part => { text += part; });
  const home = await until(() => text.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0], 'the shop did not start'); let count = 0;
  const paddle = async (type, data) => { const raw = JSON.stringify({ event_id: `evt_${count += 1}`, event_type: type, occurred_at: new Date(Date.now() + count).toISOString(), data }); const ts = Math.floor(Date.now() / 1000); const reply = await fetch(`${home}/paddle/webhook`, { method: 'POST', headers: { 'paddle-signature': `ts=${ts};h1=${crypto.createHmac('sha256', SECRET).update(`${ts}:${raw}`).digest('hex')}` }, body: raw }); assert.equal(reply.status, 200, await reply.clone().text()); return await reply.json(); };
  /** A buyer opens the page, pays, and gets the key through their own cookie. */
  const buy = async number => { const page = await fetch(`${home}/buy/tool-pro`); const cookie = page.headers.get('set-cookie').split(';')[0]; const ref = crypto.createHash('sha256').update(cookie.split('=')[1]).digest('hex'); const html = await page.text(); const known = html.match(/"?ref"?\s*:\s*"([^"]+)"/)?.[1] ?? ref; assert.deepEqual(await paddle('transaction.completed', { id: `txn_${number}`, status: 'completed', subscription_id: `sub_${number}`, customer_id: `ctm_${number}`, currency_code: 'USD', custom_data: { ref: known }, items: [{ price: { id: PRICE } }], details: { totals: { grand_total: '900' } } }), { result: 'unlocked' }); return (await (await fetch(`${home}/unlock?product=tool-pro`, { headers: { cookie } })).json()).key; };
  return { dir, home, paddle, buy, refund: number => paddle('adjustment.updated', { id: `adj_${number}`, transaction_id: `txn_${number}`, action: 'refund', type: 'full', status: 'approved' }), stop: () => new Promise(resolve => { child.once('close', resolve); child.kill(); }) };
}

test('bought, on three devices, refused on the fourth, refunded: only Pro goes off', async () => {
  const shop = await openShopProcess();
  try {
    let clock = Date.now(); const calls = []; const device = (product = 'tool-pro') => createLicense({ shop: shop.home, product, storage: memory(), now: () => clock, fetchImpl: async (...args) => { const reply = await fetch(...args); calls.push(`${args[1]?.method ?? 'GET'} ${reply.status}`); return reply; } });
    /** The extension around it: the free part never waits for a key. */
    const extension = license => ({ free: () => 'exported 10 rows', pro: async () => (await license.status()).pro ? 'exported to Excel' : 'free only' });
    const key = await shop.buy(1); assert.match(key, /^key_/); const devices = [device(), device(), device(), device()]; const tools = devices.map(extension);
    assert.equal(await tools[0].pro(), 'free only'); assert.deepEqual(calls, [], 'without a key nothing is sent');
    for (const license of devices.slice(0, 3)) assert.equal((await license.activate(` ${key}\n`)).pro, true);
    const fourth = await devices[3].activate(key); assert.deepEqual([fourth.pro, fourth.reason, calls.at(-1)], [false, 'device_limit_reached', 'POST 403']); assert.match(fourth.message, /Free features stay on/); assert.equal((await devices[3].status()).reason, 'none', 'a refused key is not kept');
    assert.deepEqual([(await device('other-pro').activate(key)).reason, (await device().activate('key_madeup-0123456789')).reason, (await device().activate('hello')).reason], ['wrong_product', 'unknown', 'unknown']);
    const before = calls.length; assert.deepEqual(await Promise.all(tools.slice(0, 3).map(tool => tool.pro())), Array(3).fill('exported to Excel')); assert.equal(calls.length, before, 'the answer counts for a day');
    assert.deepEqual(await shop.refund(1), { result: 'locked' }); clock += DAY + 1;
    for (const [index, license] of devices.slice(0, 3).entries()) { const state = await license.status(); assert.deepEqual([state.pro, state.reason], [false, 'refunded']); assert.equal(await tools[index].pro(), 'free only'); assert.equal(tools[index].free(), 'exported 10 rows'); }
    // Another buyer changes devices: after "reset" the device takes its place again by itself.
    const second = await shop.buy(2); const own = device(); await own.activate(second); const books = path.join(shop.dir, fs.readdirSync(shop.dir).find(name => fs.readFileSync(path.join(shop.dir, name), 'utf8').includes(second)));
    const reset = spawn(process.execPath, ['packages/payments/index.mjs', 'reset', second, '--folder', shop.dir], { cwd: root, stdio: 'ignore' }); assert.equal(await new Promise(resolve => { reset.once('close', resolve); }), 0); assert.ok(fs.existsSync(books)); clock += DAY + 1; assert.equal((await own.status()).pro, true);
    await shop.paddle('subscription.canceled', { id: 'sub_2', status: 'canceled', canceled_at: null, current_billing_period: null }); assert.deepEqual([(await own.status({ force: true })).reason, (await own.remove()).reason, (await own.status()).reason], ['canceled', 'none', 'none']);
  } finally { await shop.stop(); }
});

/** A shop that answers what the test says. */
function fake(answer, extra = {}) {
  let clock = 1_800_000_000_000; const sent = []; const storage = extra.storage ?? memory(); const state = { answer };
  const license = createLicense({ shop: 'https://shop.example', product: 'tool-pro', storage, now: () => clock, fetchImpl: async (url, init) => { sent.push({ url, ...init }); const [status, body] = typeof state.answer === 'function' ? await state.answer(url, init) : state.answer; if (status === 0) throw new TypeError('Failed to fetch'); return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }); }, ...extra });
  return { license, sent, storage, state, wait: ms => { clock += ms; } };
}
const YES = [200, { active: true, product: 'tool-pro', until: null }];

test('no internet keeps a paid key for seven days, then waits; a clear no counts at once', async () => {
  const it = fake(YES); assert.equal((await it.license.activate(KEY)).pro, true); it.wait(DAY + 1);
  for (const broken of [[0], [500, 'down'], [502, { active: false, reason: 'refunded' }], [429, { active: false, error: 'too many calls' }], [200, '<html>login to the hotel wifi</html>'], [200, { active: false }], [200, {}], [404, {}]]) { it.state.answer = broken; const state = await it.license.status(); assert.deepEqual([state.pro, state.offline], [true, true], JSON.stringify(broken)); }
  it.wait(6 * DAY); const late = await it.license.status(); assert.deepEqual([late.pro, late.reason], [false, 'offline']); it.state.answer = YES; assert.equal((await it.license.status()).pro, true, 'it comes back by itself');
  for (const reason of ['refunded', 'canceled', 'past_due_expired', 'wrong_product', 'ended', 'unknown']) { const one = fake(YES); await one.license.activate(KEY); one.wait(DAY); one.state.answer = [200, { active: false, reason }]; const state = await one.license.status(); assert.deepEqual([state.pro, state.reason], [false, reason]); one.state.answer = [0]; one.wait(DAY); assert.deepEqual([(await one.license.status()).pro, (await one.license.status()).reason], [false, reason], 'going offline does not bring it back'); }
});

test('a clock that was set back and an ended month are asked again', async () => {
  const back = fake(YES); await back.license.activate(KEY); back.wait(-30 * DAY); back.state.answer = [0]; assert.equal((await back.license.status()).pro, false); back.state.answer = YES; assert.equal((await back.license.status()).pro, true);
  const month = fake([200, { active: true, until: new Date(1_800_000_000_000 + 3_600_000).toISOString() }]); await month.license.activate(KEY); await month.license.status(); assert.equal(month.sent.length, 1); month.wait(3_600_001); await month.license.status(); assert.equal(month.sent.length, 2);
});

test('no answer gives no time past the end that was paid', async () => {
  const it = fake([200, { active: true, until: new Date(1_800_000_000_000 + 2 * DAY).toISOString() }]); await it.license.activate(KEY); it.state.answer = [0]; it.wait(DAY); assert.equal((await it.license.status()).pro, true); it.wait(DAY + 1); const state = await it.license.status(); assert.deepEqual([state.pro, state.reason], [false, 'ended']);
});

test('the answer about an old key never lands on a new one', async () => {
  const other = 'key_second-0123456789'; const it = fake(YES); await it.license.activate(KEY); it.wait(DAY); let late; it.state.answer = (url, init) => init.method === 'POST' || String(url).includes(other) ? YES : new Promise(resolve => { late = () => resolve([200, { active: false, reason: 'refunded' }]); });
  const old = it.license.status(); await until(() => late, 'not asked'); await it.license.activate(other); const now = it.license.status({ force: true }); setTimeout(late, 20); assert.deepEqual([(await now).pro, (await old).pro, it.storage.box.proLicense.active], [true, true, true]);
});

test('a full storage does not take Pro from a kept key', async () => {
  const it = fake(YES); await it.license.activate(KEY); it.wait(DAY); it.storage.set = async () => { throw new Error('QUOTA_BYTES quota exceeded'); }; assert.equal((await it.license.status()).pro, true); assert.equal((await it.license.activate('key_second-0123456789')).pro, false, 'a key that cannot be kept is not on');
});

test('a key that cannot be removed gives no error, and says what is still true', async () => {
  const it = fake(YES); await it.license.activate(KEY); it.storage.remove = async () => { throw new Error('gone'); }; assert.equal((await it.license.remove()).pro, true);
});

test('the banner does not break the page when storage fails or the place is missing', async () => {
  const gone = async () => { throw new Error('gone'); }; const license = { status: async () => ({ pro: true }) };
  assert.equal((await mountProBanner({ ownerDocument: {}, replaceChildren() {} }, license, { storage: { get: gone } })).pro, true); assert.equal((await mountProBanner(null, license, { storage: { get: gone } })).pro, true);
});

test('it sends the key, the product and a random number, and asks once for everybody', async () => {
  let open; const gate = new Promise(resolve => { open = resolve; }); const it = fake(YES); const ids = await Promise.all([it.license.deviceId(), it.license.deviceId()]); assert.equal(ids[0], ids[1]); assert.match(ids[0], /^[0-9a-f-]{36}$/); assert.notEqual(await fake(YES).license.deviceId(), ids[0]);
  await it.license.activate(KEY); assert.deepEqual([it.sent[0].url, it.sent[0].credentials, JSON.parse(it.sent[0].body)], ['https://shop.example/license/activate', 'omit', { key: KEY, product: 'tool-pro', deviceId: ids[0] }]);
  it.wait(DAY); it.state.answer = async () => { await gate; return YES; }; const all = Promise.all([1, 2, 3, 4, 5].map(() => it.license.status())); open(); assert.ok((await all).every(state => state.pro)); assert.equal(it.sent.length, 2); assert.equal(it.sent[1].url, `https://shop.example/license/${KEY}?product=tool-pro&deviceId=${ids[0]}`);
  // The person removes the key while the shop still thinks: the old answer must not bring it back.
  it.wait(DAY); let late; it.state.answer = () => new Promise(resolve => { late = () => resolve(YES); }); const asked = it.license.status(); await until(() => late, 'not asked'); await it.license.remove(); late(); assert.deepEqual([(await asked).reason, it.storage.box.proLicense], ['none', undefined]);
});

test('nothing throws and wrong settings are refused', async () => {
  const dead = { get: async () => { throw new Error('gone'); }, set: async () => { throw new Error('gone'); }, remove: async () => {} }; const it = fake(YES, { storage: dead }); assert.equal((await it.license.status()).pro, false); assert.equal((await it.license.activate(KEY)).pro, false);
  assert.throws(() => createLicense({ shop: 'http://shop.example', product: 'x', storage: memory() }), /https/); assert.throws(() => createLicense({ shop: 'https://shop.example', product: '../x', storage: memory() }), /product/); assert.throws(() => createLicense({ shop: 'https://shop.example', product: 'x' }), /storage/);
  assert.deepEqual([cleanKey(` ${KEY} `), cleanKey('key_a/../../x'), cleanKey(null)], [KEY, null, null]); assert.equal(messageFor('constructor'), messageFor('closed')); assert.equal(createLicense({ shop: 'https://shop.example', product: 'tool-pro', storage: memory() }).buyUrl, 'https://shop.example/buy/tool-pro');
  for (const name of ['license-client.mjs', 'pro-banner.mjs']) assert.doesNotMatch(fs.readFileSync(path.join(root, 'packages/mv3-license-kit', name), 'utf8'), /innerHTML|insertAdjacentHTML|\beval\(|new Function|analytics|sendBeacon/i, name);
});

test('inside a real extension: no host permission, a typed key turns Pro on, a refund turns it off', { skip: findBrowser() ? false : 'no browser here', timeout: 90_000 }, async () => {
  const shop = await openShopProcess(); const dir = temp('license-extension-'); const profile = temp('license-profile-'); let browser;
  try {
    for (const name of ['license-client.mjs', 'pro-banner.mjs']) fs.copyFileSync(path.join(root, 'packages/mv3-license-kit', name), path.join(dir, name));
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Kit', version: '1', permissions: ['storage'], options_page: 'page.html' }));
    fs.writeFileSync(path.join(dir, 'page.html'), '<!doctype html><title>Kit</title><button id="free">Free export</button><div id="pro"></div><script type="module" src="page.mjs"></script>');
    fs.writeFileSync(path.join(dir, 'page.mjs'), `import { createLicense } from './license-client.mjs'; import { mountProBanner } from './pro-banner.mjs'; const license = createLicense({ shop: '${shop.home}', product: 'tool-pro' }); window.license = license; await mountProBanner(document.querySelector('#pro'), license, { text: '<b>Excel</b> export', price: '$9 a month', onChange: () => { document.title = 'Pro'; } }); document.title = 'Ready';`);
    browser = spawn(findBrowser(), ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', `--user-data-dir=${profile}`, '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
    let last = 0; let rest = ''; const waiting = new Map(); browser.stdio[4].on('data', part => { rest += part; const parts = rest.split('\0'); rest = parts.pop(); for (const text of parts) { const reply = JSON.parse(text); waiting.get(reply.id)?.(reply); waiting.delete(reply.id); } });
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = last += 1; waiting.set(id, reply => reply.error ? reject(new Error(`${method}: ${reply.error.message}`)) : resolve(reply.result)); browser.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`); });
    const { id } = await send('Extensions.loadUnpacked', { path: dir }); const { targetId } = await send('Target.createTarget', { url: `chrome-extension://${id}/page.html` }); const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const run = async expression => { const reply = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId); assert.equal(reply.exceptionDetails, undefined, JSON.stringify(reply.exceptionDetails)); return reply.result.value; };
    await until(() => run('document.title === "Ready"'), 'the page did not start'); const key = await shop.buy(7);
    assert.deepEqual(await run(`[document.querySelector('pro-banner p').textContent, document.querySelector('pro-banner a').href, document.querySelector('pro-banner input').getAttribute('aria-label'), document.querySelectorAll('pro-banner b').length]`), ['<b>Excel</b> export', `${shop.home}/buy/tool-pro`, 'License key', 0]);
    const type = value => run(`document.querySelector('pro-banner input').value = ${JSON.stringify(value)}; document.querySelector('pro-banner form').requestSubmit(); true`);
    await type('key_madeup-0123456789'); await until(() => run(`document.querySelector('pro-banner [role=status]').textContent.startsWith('I do not know this key')`), 'a wrong key gives no message');
    await type(key); await until(() => run('document.title === "Pro"'), 'the key did not turn Pro on'); assert.equal(await run('license.status().then(state => state.pro)'), true);
    await shop.refund(7); assert.deepEqual(await run('license.status({ force: true }).then(state => [state.pro, state.reason, Boolean(document.querySelector("#free"))])'), [false, 'refunded', true]);
  } finally { if (browser) { const closed = new Promise(resolve => { browser.once('close', resolve); }); browser.kill('SIGKILL'); await closed; } await shop.stop(); for (const place of [dir, profile, shop.dir]) fs.rmSync(place, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});
