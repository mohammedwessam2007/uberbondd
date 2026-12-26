// Sells software from the phone. Paddle takes the card, tells us with a signed
// message, and the buyer's key opens by itself. Contra (or PayPal) is the spare way: it
// sends us no message, so a person confirms that payment.
//
// Paddle does not allow work for people (repairs, design, advice) on its
// platform. A product marked as a service is therefore never offered there.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const SHOP_FILE = 'shop.json'; export const SALES_FILE = 'sales.json';
const DAY_MS = 86_400_000; const GRACE_MS = 7 * DAY_MS; const MAX_DEVICES = 3; const CONTRA_LEAST_USD = 50;
const NEW_SHOP = { environment: 'sandbox', clientToken: '', webhookSecret: '', payLink: '', products: { 'example-plugin': { kind: 'software', name: 'Example plugin', price: '$9 a month', priceUsd: 9, what: 'One sentence that says what the buyer gets.', priceId: '', maxDevices: MAX_DEVICES, payLink: '' } } };
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
const write = (file, value) => { const temporary = `${file}.${process.pid}.tmp`; fs.writeFileSync(temporary, `${JSON.stringify(value, null, 1)}\n`, { mode: 0o600 }); fs.renameSync(temporary, file); };
const same = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const secret = prefix => `${prefix}_${crypto.randomBytes(18).toString('base64url')}`;

export const spareLink = value => { try { const url = new URL(value); return url.protocol === 'https:' && /^(www\.)?(contra\.com|paypal\.com|paypal\.me)$/.test(url.hostname) ? url.href : null; } catch { return null; } };
/** The name of that service for the buyer. */
export const spareName = value => { const link = spareLink(value); return !link ? null : new URL(link).hostname.endsWith('contra.com') ? 'Contra' : 'PayPal'; };

/** One product can have its own link. An empty text there switches the spare way off for it. */
const linkOf = (shop, product) => product.payLink ?? shop.payLink;

/** What stops the shop from selling. An empty list means it can. */
export function shopProblems(shop) {
  const problems = []; const live = shop.environment === 'live'; if (!['sandbox', 'live'].includes(shop.environment)) problems.push('environment must be "sandbox" or "live".');
  if (shop.clientToken && !shop.clientToken.startsWith(live ? 'live_' : 'test_')) problems.push(`The client-side token must start with ${live ? 'live_' : 'test_'} in ${shop.environment}. Never put an API key there.`);
  if (shop.clientToken && !shop.webhookSecret.startsWith('pdl_ntfset_')) problems.push('The webhook secret must start with pdl_ntfset_. Without it no payment can be trusted.');
  if (shop.payLink && !spareLink(shop.payLink)) problems.push('The payLink must start with https://contra.com/, https://www.paypal.com/ or https://paypal.me/.');
  for (const [id, product] of Object.entries(shop.products ?? {})) {
    if (!/^[a-z0-9-]{2,60}$/.test(id)) problems.push(`${id}: use small letters, digits and - in the name.`);
    if (!['software', 'service'].includes(product.kind)) problems.push(`${id}: kind must be "software" or "service".`);
    if (!Number.isFinite(product.priceUsd) || product.priceUsd <= 0) problems.push(`${id}: priceUsd must be the price as a number, such as 9.`);
    if (product.maxDevices !== undefined && !(Number.isInteger(product.maxDevices) && product.maxDevices >= 1 && product.maxDevices <= 1000)) problems.push(`${id}: maxDevices must be a whole number from 1 to 1000.`);
    if (product.payLink && !spareLink(product.payLink)) problems.push(`${id}: its payLink must be a Contra or PayPal address.`);
    if (spareName(linkOf(shop, product)) === 'Contra' && !(product.priceUsd >= CONTRA_LEAST_USD)) problems.push(`${id}: Contra takes $15 from a payment under $500 without its Pro plan, so it is no way to pay for less than $${CONTRA_LEAST_USD}. Write "payLink": "" in this product.`);
    if (product.kind === 'service' && product.priceId) problems.push(`${id}: Paddle does not allow services. Remove the priceId and use the payLink.`);
    if (product.priceId && !/^pri_[a-z0-9]{10,}$/.test(product.priceId)) problems.push(`${id}: a Paddle price starts with pri_.`);
  }
  return problems;
}

const NEW_BOOKS = () => ({ events: {}, keys: {}, orders: {}, adjustments: {}, canceled: {}, customers: {} });
export function openShop(dir) {
  const read = (name, start) => { const file = path.join(dir, name); return fs.existsSync(file) ? { ...start, ...JSON.parse(fs.readFileSync(file, 'utf8')) } : null; };
  const shop = read(SHOP_FILE, NEW_SHOP); if (!shop) return null; const books = read(SALES_FILE, NEW_BOOKS()) ?? NEW_BOOKS();
  return { dir, shop, books, problems: shopProblems(shop), save: () => write(path.join(dir, SALES_FILE), books) };
}
export function startShop(dir) { const file = path.join(dir, SHOP_FILE); if (!fs.existsSync(file)) write(file, NEW_SHOP); return file; }

const viaPaddle = (desk, product) => product.kind === 'software' && Boolean(product.priceId && desk.shop.clientToken && desk.shop.webhookSecret) && !desk.problems.length;
const viaSpare = (desk, product) => desk.problems.length ? null : spareLink(linkOf(desk.shop, product));

/* ---------- the signed message from Paddle ---------- */

/** Paddle signs `ts:body` with the secret of the endpoint. The body must be the exact bytes. */
export function verifyPaddle(raw, header, webhookSecret, { now = Date.now(), toleranceSeconds = 300 } = {}) {
  const parts = String(header ?? '').split(';').map(part => part.split('=')); const ts = parts.find(([key]) => key === 'ts')?.[1]; const signatures = parts.filter(([key]) => key === 'h1').map(([, value]) => value ?? '');
  if (!webhookSecret || !/^\d{9,11}$/.test(ts ?? '') || !signatures.length || Math.abs(now / 1000 - Number(ts)) > toleranceSeconds) return false;
  const wanted = crypto.createHmac('sha256', webhookSecret).update(`${ts}:`).update(raw).digest('hex'); return signatures.some(value => same(value, wanted));
}

const newKey = (books, facts) => { const key = secret('key'); books.keys[key] = { status: 'active', sales: [], devices: [], ...facts }; return key; };
const keyWhere = (books, test) => Object.entries(books.keys).find(([, item]) => test(item))?.[0] ?? null;
const own = (object, name) => Object.hasOwn(object, name) ? object[name] : undefined;
const newest = (object, most = 5000) => { const names = Object.keys(object); for (const name of names.slice(0, Math.max(0, names.length - most))) delete object[name]; };
const cents = value => /^\d+$/.test(String(value ?? '')) ? Number(value) : null;
const lastingUntil = (data, now) => { const ends = [data.current_billing_period?.ends_at, data.canceled_at].map(value => Date.parse(value ?? '')).filter(value => Number.isFinite(value) && value > now); return ends.length ? new Date(Math.max(...ends)).toISOString() : null; };
/** An ended subscription stays ended. The buyer keeps only time that is already paid. */
const cancel = (item, until, now) => { item.status = until && Date.parse(until) > now ? 'canceled_grace' : 'canceled'; item.until = item.status === 'canceled_grace' ? until : null; };
/** Was the money of this sale given back: all of it, half of it or more, or the line of the software? */
function givenBack(books, sale) {
  const list = Object.values(own(books.adjustments, sale.id) ?? {}); if (list.some(item => item.full)) return true;
  const back = list.reduce((sum, item) => sum + (item.amount ?? 0), 0); if (sale.total > 0 && back >= sale.total / 2) return true;
  return sale.lines?.length > 0 && sale.lines.every(line => list.some(item => item.lines.includes(line)));
}

/** Apply one true event. The same event twice, or an older one after a newer one, changes nothing. */
export function applyPaddle(desk, event, now = Date.now()) {
  const { books, shop } = desk; const { event_id: id, event_type: type } = event ?? {}; const data = event?.data ?? {}; if (typeof id !== 'string' || typeof type !== 'string') return 'not an event'; if (own(books.events, id)) return 'seen before';
  const at = Date.parse(event.occurred_at ?? ''); if (!Number.isFinite(at)) return 'no valid time';
  const done = result => { books.events[id] = { type, result, at: now }; newest(books.events); desk.save(); return result; };
  if (type === 'customer.created' || type === 'customer.updated') { if (!data.id || typeof data.email !== 'string') return done('nothing to do'); books.customers[data.id] = data.email.slice(0, 254).toLowerCase(); newest(books.customers); return done('customer noted'); }
  if (type === 'transaction.completed') {
    if (data.status !== 'completed' || !data.id) return done('not completed'); const prices = new Set((data.items ?? []).map(item => item.price?.id ?? item.price_id)); const product = Object.entries(shop.products).find(([, item]) => item.kind === 'software' && prices.has(item.priceId))?.[0]; if (!product) return done('unknown product');
    const { priceId } = shop.products[product]; const sale = { id: data.id, total: cents(data.details?.totals?.grand_total), currency: data.currency_code ?? null, at: event.occurred_at, lines: (data.details?.line_items ?? []).filter(line => line.price_id === priceId).map(line => line.id) }; const subscription = data.subscription_id ?? null; const customerId = data.customer_id ?? null; const customerEmail = data.customer?.email?.toLowerCase() ?? null;
    let key = subscription && keyWhere(books, item => item.subscription === subscription); key ??= keyWhere(books, item => item.sales.some(old => old.id === data.id)); const known = Boolean(key);
    if (known) { const item = books.keys[key]; if (!item.sales.some(old => old.id === data.id)) item.sales.push(sale); if (item.status === 'past_due' && at >= item.pastDueSince) { item.status = 'active'; item.pastDueSince = null; item.toldAt = Math.max(item.toldAt ?? 0, at); } } else {
      key = newKey(books, { product, by: 'paddle', test: shop.environment !== 'live', subscription, ref: String(data.custom_data?.ref ?? ''), customerId, customerEmail, sales: [sale], since: now }); const ended = subscription && own(books.canceled, subscription); if (ended) { cancel(books.keys[key], ended.until, now); books.keys[key].toldAt = ended.at; }
    }
    if (givenBack(books, sale)) books.keys[key].status = 'refunded'; return done(known ? 'paid again' : 'unlocked');
  }
  if (type === 'adjustment.created' || type === 'adjustment.updated') {
    if (data.status !== 'approved' || !['refund', 'chargeback', 'credit'].includes(data.action) || !data.transaction_id) return done('nothing to do');
    // Paddle tells about one adjustment more than once, so each counts under its own name.
    const list = own(books.adjustments, data.transaction_id) ?? {}; list[data.id ?? id] = { full: data.type !== 'partial', amount: cents(data.totals?.total), lines: (data.items ?? []).filter(item => item.type === 'full').map(item => item.item_id) }; books.adjustments[data.transaction_id] = list; newest(books.adjustments);
    const key = keyWhere(books, item => item.sales.some(sale => sale.id === data.transaction_id)); if (!key) return done('refund noted'); const item = books.keys[key]; if (!givenBack(books, item.sales.find(sale => sale.id === data.transaction_id))) return done('small refund'); item.status = 'refunded'; return done('locked');
  }
  if (type.startsWith('subscription.')) {
    const ended = data.status === 'canceled' || type === 'subscription.canceled'; const key = keyWhere(books, item => item.subscription && item.subscription === data.id);
    if (!key) { if (!ended || !data.id) return done('unknown subscription'); books.canceled[data.id] = { until: lastingUntil(data, now), at }; newest(books.canceled); return done('cancel noted'); }
    const item = books.keys[key]; if ((item.toldAt && at < item.toldAt) || (data.status === 'past_due' && item.sales.some(sale => Date.parse(sale.at) > at))) return done('older than known'); item.toldAt = at; if (item.status === 'refunded') return done('stays refunded');
    // After a failed renewal the new period is not paid, so there is no time to keep.
    if (ended) { cancel(item, item.pastDueSince ? null : lastingUntil(data, now), now); return done('subscription canceled'); } if (item.status.startsWith('canceled')) return done('stays canceled');
    if (data.status === 'past_due') { if (item.status !== 'past_due') item.pastDueSince = at; item.status = 'past_due'; } else { item.status = ['active', 'trialing'].includes(data.status) ? 'active' : data.status === 'paused' ? 'paused' : 'unknown_status'; item.pastDueSince = null; }
    item.until = null; return done(`subscription ${data.status}`);
  }
  return done('not needed');
}

const deviceMark = (key, deviceId) => crypto.createHash('sha256').update(`${key}\n${deviceId}`).digest('hex').slice(0, 32);
const goodDevice = value => typeof value === 'string' && value.length >= 8 && value.length <= 200;

/** Is this key good now? Anything unclear means no. Test keys never open a real product. */
export function checkKey(desk, key, now = Date.now(), { product, deviceId } = {}) {
  const no = reason => ({ active: false, reason }); const item = own(desk.books.keys, key); if (!item) return no('unknown'); if (item.test && desk.shop.environment !== 'sandbox') return no('test');
  if (product !== undefined && product !== item.product) return no('wrong_product');
  if (item.until !== null && item.until !== undefined) { const until = Date.parse(item.until); if (!Number.isFinite(until)) return no('invalid_expiry'); if (now >= until) return no('ended'); }
  if (item.status === 'past_due') { if (!Number.isFinite(item.pastDueSince) || now - item.pastDueSince > GRACE_MS) return no('past_due_expired'); } else if (item.status === 'canceled_grace') { if (!item.until) return no('canceled'); } else if (item.status !== 'active') return no(item.status);
  if (deviceId !== undefined && !(goodDevice(deviceId) && (item.devices ?? []).includes(deviceMark(key, deviceId)))) return no('device_not_activated');
  return { active: true, product: item.product, until: item.until ?? null };
}
/** Tie a key to one more device. The number of devices is limited, so one shared key does not serve everybody. */
export function activateDevice(desk, key, { product, deviceId } = {}, now = Date.now()) {
  if (typeof product !== 'string' || !goodDevice(deviceId)) return { active: false, reason: 'product_and_device_needed' }; const state = checkKey(desk, key, now, { product }); if (!state.active) return state;
  const item = desk.books.keys[key]; item.devices ??= []; const mark = deviceMark(key, deviceId); const most = own(desk.shop.products, product)?.maxDevices ?? MAX_DEVICES; if (item.devices.includes(mark)) return { ...state, devices: item.devices.length, maxDevices: most };
  if (item.devices.length >= most) return { active: false, reason: 'device_limit_reached' }; item.devices.push(mark); desk.save(); return { ...state, devices: item.devices.length, maxDevices: most };
}
/** A buyer has new devices: forget the old ones. */
export function resetDevices(desk, key) { const item = own(desk.books.keys, key); if (!item) return false; item.devices = []; desk.save(); return true; }

/** Finds the lost key of a buyer by email, customer number, transaction, order or key. */
export function lookupKeys(desk, query, now = Date.now()) {
  const wanted = String(query ?? '').trim(); if (wanted.length < 4) return []; const low = wanted.toLowerCase();
  return Object.entries(desk.books.keys).map(([key, item]) => ({ key, item, email: item.customerEmail ?? own(desk.books.customers, item.customerId ?? '') ?? null })).filter(({ key, item, email }) => key === wanted || item.customerId === wanted || item.subscription === wanted || email === low || item.sales.some(sale => sale.id === wanted || sale.id === `order-${wanted.toUpperCase()}`)).map(({ key, item, email }) => ({ key, product: item.product, email, customerId: item.customerId ?? null, devices: item.devices?.length ?? 0, ...checkKey(desk, key, now) }));
}

/* ---------- the spare way: Contra or PayPal ---------- */

/** What the page and Paddle may see of the buyer's secret cookie. Nobody can get a key with it. */
export const refOf = ticket => crypto.createHash('sha256').update(`buyer\n${ticket}`).digest('base64url');

export function askSpare(desk, product, ticket, now = Date.now()) {
  for (const [id, order] of Object.entries(desk.books.orders)) if (now - order.at > 14 * DAY_MS) delete desk.books.orders[id]; const item = own(desk.shop.products, product);
  if (!item || !viaSpare(desk, item) || !/^[\w-]{16,40}$/.test(ticket)) return null; const ref = refOf(ticket); const old = Object.entries(desk.books.orders).find(([, order]) => order.ref === ref && order.product === product); if (old) return old[0]; if (Object.keys(desk.books.orders).length >= 5000) return null;
  const id = crypto.randomBytes(4).toString('hex').toUpperCase(); desk.books.orders[id] = { product, ref, at: now }; desk.save(); return id;
}
/** You saw the money in your Contra or PayPal account. Only then run this. */
export function confirmSpare(desk, id, now = Date.now()) {
  const order = own(desk.books.orders, id); if (!order) return null; delete desk.books.orders[id]; const product = own(desk.shop.products, order.product) ?? {}; const key = newKey(desk.books, { product: order.product, by: (spareName(linkOf(desk.shop, product)) ?? 'by hand').toLowerCase(), test: false, ref: order.ref, sales: [{ id: `order-${id}`, total: Number.isFinite(product.priceUsd) ? Math.round(product.priceUsd * 100) : null, currency: 'USD', at: new Date(now).toISOString() }], since: now }); desk.save(); return key;
}

/** What the books say was paid and stayed, in cents for each currency. Test payments never count. */
export function clearedSales(books) {
  const sum = {}; for (const item of Object.values(books.keys)) if (!item.test) for (const sale of item.sales) { const parts = Object.values(own(books.adjustments ?? {}, sale.id) ?? {}); const left = sale.total - parts.reduce((total, part) => total + (part.amount ?? 0), 0); const name = sale.currency ?? '?'; if (!parts.some(part => part.full) && left > 0) sum[name] = (sum[name] ?? 0) + left; } return sum;
}

/* ---------- limits for one visitor ---------- */

const LIMITS = Object.freeze({ order: [10, 3_600_000], unlock: [60, 60_000], license: [60, 60_000] });
/** Counts the calls of each address in a moving window. */
export function visitorLimits(limits = LIMITS) {
  const calls = new Map(); return (kind, ip, now = Date.now()) => {
    const [most, span] = limits[kind]; const name = `${kind} ${ip}`; if (calls.size > 20_000) for (const [other, times] of calls) if (now - times.at(-1) > 3_600_000 || calls.size > 40_000) calls.delete(other);
    const times = (calls.get(name) ?? []).filter(time => now - time < span); if (times.length >= most) { calls.set(name, times); return false; } times.push(now); calls.set(name, times); return true;
  };
}
/** The address of the visitor. The tunnel runs on this device and names him; from anywhere else that name is not believed. */
export function visitorIp(request) {
  const near = request.socket?.remoteAddress ?? ''; const told = /^(::1|127\.|::ffff:127\.)/.test(near) ? request.headers['cf-connecting-ip'] : null; const ip = String(told ?? near).trim().slice(0, 45);
  if (!ip.includes(':') || ip.startsWith('::')) return ip;
  // One home or server gets a whole IPv6 block, so count the block. "::" stands for groups of zeros.
  const [head, tail] = ip.split('::').map(half => half.split(':').filter(Boolean)); const groups = tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : [...head, ...Array(Math.max(0, 8 - head.length)).fill('0')];
  return groups.slice(0, 4).join(':');
}

/* ---------- pages ---------- */

export function buyPage(desk, id, { nonce, ref, senderName = '' }) {
  const product = desk.shop.products[id]; const paddle = viaPaddle(desk, product); const spare = viaSpare(desk, product); const spareBy = spareName(spare); const sandbox = desk.shop.environment !== 'live';
  const facts = JSON.stringify({ paddle, sandbox, token: paddle ? desk.shop.clientToken : '', price: paddle ? product.priceId : '', ref, spare: spare ?? '' }).replaceAll('<', '\\u003c');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(product.name)}</title><style>:root{color-scheme:light dark}body{font:17px/1.5 system-ui,sans-serif;max-width:480px;margin:0 auto;padding:28px 20px;background:Canvas;color:CanvasText}h1{font-size:26px;line-height:1.2;margin:0 0 8px}.price{font-size:22px;font-weight:650;margin:16px 0}button{display:block;width:100%;font:600 17px system-ui,sans-serif;padding:15px;margin:10px 0;border:0;border-radius:12px;background:#1d4ed8;color:#fff;cursor:pointer}button.second{background:transparent;color:inherit;border:1px solid #8886}.note{border:1px solid #d97706;border-radius:10px;padding:8px 12px;font-size:15px}code{display:block;font-size:16px;overflow-wrap:anywhere;border:1px solid #8886;border-radius:10px;padding:12px;margin:8px 0}small{opacity:.75}</style>
${sandbox && paddle ? '<p class="note">Test shop. No real money moves here.</p>' : ''}<h1>${esc(product.name)}</h1><p>${esc(product.what)}</p><p class="price">${esc(product.price)}</p>
${paddle ? '<button id="card">Pay by card</button>' : ''}${spare ? `<button id="spare" class="second">Pay with ${spareBy}</button>` : ''}${paddle || spare ? '' : '<p class="note">This product cannot be bought yet.</p>'}<div id="say" role="status" aria-live="polite"></div><p><small>${paddle ? 'Paddle sells this and sends the invoice. ' : ''}Sold by ${esc(senderName || 'the maker')}.</small></p>
<script nonce="${nonce}">const f=${facts};const say=document.getElementById('say');const put=(text,code)=>{say.textContent='';const p=document.createElement('p');p.textContent=text;say.append(p);if(code){const c=document.createElement('code');c.textContent=code;say.append(c)}};
let tries=0;const wait=async()=>{try{const r=await fetch('/unlock?product=${id}');if(r.ok){const a=await r.json();put('Thank you. This is your key. Keep it:',a.key);return}}catch{}tries+=1;if(tries<400)setTimeout(wait,tries<40?3000:15000)};
const card=document.getElementById('card');if(card)card.onclick=()=>{if(!window.Paddle){put('The payment window did not load. Check your connection and reload the page.');return}Paddle.Checkout.open({items:[{priceId:f.price,quantity:1}],customData:{ref:f.ref}})};
window.startPaddle=()=>{if(f.sandbox)Paddle.Environment.set('sandbox');Paddle.Initialize({token:f.token,eventCallback:e=>{if(e.name==='checkout.completed'){put('Paid. Your key comes in a moment.');wait()}if(e.name==='checkout.error')put('Paddle could not open the payment. Nothing was charged. Please try again later.')}})};
const other=document.getElementById('spare');if(other)other.onclick=async()=>{const r=await fetch('/order',{method:'POST',body:new URLSearchParams({product:${JSON.stringify(id)}})});if(!r.ok){put(r.status===429?'Too many tries. Please wait an hour.':'That did not work. Try again later.');return}const a=await r.json();put('Write this number in your message on ${spareBy}, so we can find your payment. Your key appears on this page after we have seen it. Keep the page open or come back to it.',a.order);const link=document.createElement('a');link.href=f.spare;link.target='_blank';link.rel='noopener';link.textContent='Open ${spareBy}';say.append(link);wait()};</script>${paddle ? `<script nonce="${nonce}" src="https://cdn.paddle.com/paddle/v2/paddle.js"></script><script nonce="${nonce}">if(window.Paddle)startPaddle()</script>` : ''}</html>`;
}

const PADDLE_FILES = 'https://cdn.paddle.com https://sandbox-cdn.paddle.com';
const POLICY = nonce => `default-src 'none'; script-src 'nonce-${nonce}' ${PADDLE_FILES}; style-src 'unsafe-inline' ${PADDLE_FILES}; img-src data: ${PADDLE_FILES}; font-src ${PADDLE_FILES}; frame-src https://buy.paddle.com https://sandbox-buy.paddle.com; connect-src 'self' https://*.paddle.com; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`;

/**
 * Answers the addresses of the shop. Returns false when the address belongs to
 * somebody else. The books are read after the message has arrived in full, so
 * two messages at once cannot overwrite each other. The secret of a buyer is
 * only in a cookie that no script can read.
 */
export async function shopRoute(dir, { method, url, headers, ip, limit, readRaw, send, nonce, senderName, alert = () => {}, now = Date.now() }) {
  if (!/^\/(buy|license)\/|^\/(paddle\/webhook|unlock|order)$/.test(url.pathname)) return false;
  const json = (status, value, extra = {}) => { send(status, JSON.stringify(value), 'application/json', extra); return true; }; const open = { 'access-control-allow-origin': '*' }; const licence = url.pathname.startsWith('/license/');
  if (licence && method === 'OPTIONS') { send(204, '', undefined, { ...open, 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' }); return true; }
  const kind = licence ? 'license' : url.pathname === '/unlock' ? 'unlock' : url.pathname === '/order' && method === 'POST' ? 'order' : null; if (kind && !limit(kind, ip, now)) return json(429, { active: false, error: 'too many calls' }, licence ? open : {});
  const raw = method === 'POST' ? await readRaw(300_000) : null; const desk = openShop(dir); if (!desk) return false; const get = ['GET', 'HEAD'].includes(method); const buy = /^\/buy\/([a-z0-9-]{2,60})$/.exec(url.pathname);
  const ticketFor = product => { const name = `ticket_${product}=`; const part = String(headers.cookie ?? '').split(/;\s*/).find(item => item.startsWith(name)); const value = part?.slice(name.length) ?? ''; return /^[\w-]{16,40}$/.test(value) ? value : null; };
  if (buy && get) { const product = buy[1]; if (!Object.hasOwn(desk.shop.products, product)) return false; const ticket = ticketFor(product) ?? crypto.randomBytes(18).toString('base64url'); send(200, buyPage(desk, product, { nonce, ref: refOf(ticket), senderName }), undefined, { 'content-security-policy': POLICY(nonce), 'referrer-policy': 'strict-origin-when-cross-origin', 'set-cookie': `ticket_${product}=${ticket}; Path=/; Max-Age=1209600; HttpOnly; SameSite=Lax${headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}` }); return true; }
  if (url.pathname === '/paddle/webhook' && method === 'POST') {
    if (!raw || !verifyPaddle(raw, headers['paddle-signature'], desk.shop.webhookSecret, { now })) return json(401, { error: 'signature' });
    let event; try { event = JSON.parse(raw.toString('utf8')); } catch { return json(400, { error: 'not json' }); } const result = applyPaddle(desk, event, now); if (['unlocked', 'paid again', 'locked'].includes(result)) alert(null, 'sale'); return json(result === 'no valid time' ? 400 : 200, { result });
  }
  if (url.pathname === '/unlock' && get) { const product = url.searchParams.get('product') ?? ''; const ticket = ticketFor(product); const ref = ticket && refOf(ticket); const found = ref ? Object.entries(desk.books.keys).filter(([key, item]) => item.ref && same(item.ref, ref) && checkKey(desk, key, now, { product }).active).at(-1) : null; return found ? json(200, { key: found[0], product }) : json(404, { waiting: true }); }
  if (url.pathname === '/order' && method === 'POST') { const product = new URLSearchParams(String(raw ?? '').slice(0, 500)).get('product') ?? ''; const order = askSpare(desk, product, ticketFor(product) ?? '', now); return order ? json(200, { order }) : json(400, { error: 'order' }); }
  if (url.pathname === '/license/activate' && method === 'POST') { let body = null; try { body = JSON.parse(String(raw ?? '').slice(0, 2000)); } catch { /* answered below */ } const state = activateDevice(desk, String(body?.key ?? ''), { product: body?.product, deviceId: body?.deviceId }, now); return json(state.active ? 200 : state.reason === 'product_and_device_needed' ? 400 : 403, state, open); }
  const key = /^\/license\/(key_[\w-]{10,60})$/.exec(url.pathname)?.[1]; if (key && get) { const product = url.searchParams.get('product'); const deviceId = url.searchParams.get('deviceId'); return product && deviceId ? json(200, checkKey(desk, key, now, { product, deviceId }), open) : json(400, { active: false, reason: 'product_and_device_needed' }, open); }
  return false;
}
