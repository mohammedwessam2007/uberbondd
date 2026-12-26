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
const NEW_SHOP = { environment: 'sandbox', clientToken: '', webhookSecret: '', payLink: '', products: { 'example-plugin': { kind: 'software', name: 'Example plugin', price: '$9 a month', what: 'One sentence that says what the buyer gets.', priceId: '' } } };
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
const write = (file, value) => { const temporary = `${file}.${process.pid}.tmp`; fs.writeFileSync(temporary, `${JSON.stringify(value, null, 1)}\n`, { mode: 0o600 }); fs.renameSync(temporary, file); };
const same = (a, b) => { const x = Buffer.from(String(a)); const y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const secret = prefix => `${prefix}_${crypto.randomBytes(18).toString('base64url')}`;

export const spareLink = value => { try { const url = new URL(value); return url.protocol === 'https:' && /^(www\.)?(contra\.com|paypal\.com|paypal\.me)$/.test(url.hostname) ? url.href : null; } catch { return null; } };
/** The name of that service for the buyer. */
export const spareName = value => { const link = spareLink(value); return !link ? null : new URL(link).hostname.endsWith('contra.com') ? 'Contra' : 'PayPal'; };

/** What stops the shop from selling. An empty list means it can. */
export function shopProblems(shop) {
  const problems = []; const live = shop.environment === 'live'; if (!['sandbox', 'live'].includes(shop.environment)) problems.push('environment must be "sandbox" or "live".');
  if (shop.clientToken && !shop.clientToken.startsWith(live ? 'live_' : 'test_')) problems.push(`The client-side token must start with ${live ? 'live_' : 'test_'} in ${shop.environment}. Never put an API key there.`);
  if (shop.clientToken && !shop.webhookSecret.startsWith('pdl_ntfset_')) problems.push('The webhook secret must start with pdl_ntfset_. Without it no payment can be trusted.');
  if (shop.payLink && !spareLink(shop.payLink)) problems.push('The payLink must start with https://contra.com/, https://www.paypal.com/ or https://paypal.me/.');
  for (const [id, product] of Object.entries(shop.products ?? {})) {
    if (!/^[a-z0-9-]{2,60}$/.test(id)) problems.push(`${id}: use small letters, digits and - in the name.`);
    if (!['software', 'service'].includes(product.kind)) problems.push(`${id}: kind must be "software" or "service".`);
    if (product.kind === 'service' && product.priceId) problems.push(`${id}: Paddle does not allow services. Remove the priceId and use the payLink.`);
    if (product.priceId && !/^pri_[a-z0-9]{10,}$/.test(product.priceId)) problems.push(`${id}: a Paddle price starts with pri_.`);
  }
  return problems;
}

export function openShop(dir) {
  const read = (name, start) => { const file = path.join(dir, name); return fs.existsSync(file) ? { ...start, ...JSON.parse(fs.readFileSync(file, 'utf8')) } : null; };
  const shop = read(SHOP_FILE, NEW_SHOP); if (!shop) return null; let books = read(SALES_FILE, {}) ?? {}; books = { events: {}, keys: {}, orders: {}, refunded: {}, ...books };
  return { dir, shop, books, problems: shopProblems(shop), save: () => write(path.join(dir, SALES_FILE), books) };
}
export function startShop(dir) { const file = path.join(dir, SHOP_FILE); if (!fs.existsSync(file)) write(file, NEW_SHOP); return file; }

const viaPaddle = (desk, product) => product.kind === 'software' && Boolean(product.priceId && desk.shop.clientToken && desk.shop.webhookSecret) && !desk.problems.length;

/* ---------- the signed message from Paddle ---------- */

/** Paddle signs `ts:body` with the secret of the endpoint. The body must be the exact bytes. */
export function verifyPaddle(raw, header, webhookSecret, { now = Date.now(), toleranceSeconds = 30 } = {}) {
  const parts = String(header ?? '').split(';').map(part => part.split('=')); const ts = parts.find(([key]) => key === 'ts')?.[1]; const signatures = parts.filter(([key]) => key === 'h1').map(([, value]) => value ?? '');
  if (!webhookSecret || !/^\d{9,11}$/.test(ts ?? '') || !signatures.length || Math.abs(now / 1000 - Number(ts)) > toleranceSeconds) return false;
  const wanted = crypto.createHmac('sha256', webhookSecret).update(`${ts}:`).update(raw).digest('hex'); return signatures.some(value => same(value, wanted));
}

const newKey = (books, facts) => { const key = secret('key'); books.keys[key] = { status: 'active', sales: [], ...facts }; return key; };
const keyWhere = (books, test) => Object.entries(books.keys).find(([, item]) => test(item))?.[0] ?? null;

/** Apply one true event. The same event twice, or an older one after a newer one, changes nothing. */
export function applyPaddle(desk, event, now = Date.now()) {
  const { books, shop } = desk; const { event_id: id, event_type: type, data = {} } = event ?? {}; if (!id || !type) return 'not an event'; if (books.events[id]) return 'seen before'; const done = result => { books.events[id] = { type, result, at: now }; const old = Object.keys(books.events); for (const key of old.slice(0, Math.max(0, old.length - 5000))) delete books.events[key]; desk.save(); return result; };
  if (type === 'transaction.completed') {
    if (data.status !== 'completed') return done('not completed'); const prices = new Set((data.items ?? []).map(item => item.price?.id ?? item.price_id)); const product = Object.entries(shop.products).find(([, item]) => item.kind === 'software' && prices.has(item.priceId))?.[0]; if (!product) return done('unknown product');
    const sale = { id: data.id, amount: data.details?.totals?.grand_total ?? null, currency: data.currency_code ?? null, at: event.occurred_at ?? null }; const subscription = data.subscription_id ?? null; let key = subscription && keyWhere(books, item => item.subscription === subscription); key ??= keyWhere(books, item => item.sales.some(old => old.id === data.id));
    if (key) { if (!books.keys[key].sales.some(old => old.id === data.id)) books.keys[key].sales.push(sale); return done('paid again'); }
    key = newKey(books, { product, by: 'paddle', test: shop.environment !== 'live', subscription, ticket: String(data.custom_data?.ticket ?? ''), sales: [sale], since: now }); if (books.refunded[data.id]) books.keys[key].status = 'refunded'; return done('unlocked');
  }
  if (type === 'adjustment.created' || type === 'adjustment.updated') {
    if (data.status !== 'approved' || !['refund', 'chargeback'].includes(data.action) || data.type === 'partial') return done('nothing to do'); books.refunded[data.transaction_id] = now; const key = keyWhere(books, item => item.sales.some(sale => sale.id === data.transaction_id)); if (key) books.keys[key].status = 'refunded'; return done(key ? 'locked' : 'refund noted');
  }
  if (type.startsWith('subscription.')) {
    const key = keyWhere(books, item => item.subscription === data.id); if (!key) return done('unknown subscription'); const item = books.keys[key]; if (item.toldAt && String(event.occurred_at) < item.toldAt) return done('older than known'); item.toldAt = String(event.occurred_at ?? ''); if (item.status === 'refunded') return done('stays refunded');
    // While Paddle asks for the card again (past_due) the buyer keeps the key.
    const ends = data.current_billing_period?.ends_at ?? null; item.status = data.status === 'paused' ? 'paused' : 'active'; item.until = data.status === 'canceled' ? data.canceled_at ?? ends : null; return done(`subscription ${data.status}`);
  }
  return done('not needed');
}

/** Is this key good now? Test keys never open a real product. */
export function checkKey(desk, key, now = Date.now()) {
  const item = Object.hasOwn(desk.books.keys, key) ? desk.books.keys[key] : null; if (!item) return { active: false, reason: 'unknown' }; if (item.test && desk.shop.environment === 'live') return { active: false, reason: 'test' };
  if (item.status !== 'active') return { active: false, reason: item.status }; if (item.until && now >= Date.parse(item.until)) return { active: false, reason: 'ended' }; return { active: true, product: item.product, until: item.until ?? null };
}

/* ---------- the spare way: Contra or PayPal ---------- */

export function askSpare(desk, product, ticket, now = Date.now()) {
  for (const [id, order] of Object.entries(desk.books.orders)) if (now - order.at > 14 * 86_400_000) delete desk.books.orders[id];
  if (!Object.hasOwn(desk.shop.products, product) || !/^[\w-]{16,40}$/.test(ticket) || Object.keys(desk.books.orders).length >= 500) return null; const old = Object.entries(desk.books.orders).find(([, order]) => order.ticket === ticket); if (old) return old[0];
  const id = crypto.randomBytes(4).toString('hex').toUpperCase(); desk.books.orders[id] = { product, ticket, at: now }; desk.save(); return id;
}
/** You saw the money in your Contra or PayPal account. Only then run this. */
export function confirmSpare(desk, id, now = Date.now()) {
  const order = Object.hasOwn(desk.books.orders, id) ? desk.books.orders[id] : null; if (!order) return null; delete desk.books.orders[id]; const key = newKey(desk.books, { product: order.product, by: (spareName(desk.shop.payLink) ?? 'by hand').toLowerCase(), test: false, ticket: order.ticket, sales: [{ id: `order-${id}`, amount: null, currency: null, at: new Date(now).toISOString() }], since: now }); desk.save(); return key;
}

/* ---------- pages ---------- */

export function buyPage(desk, id, { nonce, ticket, senderName = '' }) {
  const product = desk.shop.products[id]; const paddle = viaPaddle(desk, product); const spare = spareLink(desk.shop.payLink); const spareBy = spareName(desk.shop.payLink); const sandbox = desk.shop.environment !== 'live';
  const facts = JSON.stringify({ paddle, sandbox, token: paddle ? desk.shop.clientToken : '', price: paddle ? product.priceId : '', ticket, spare: spare ?? '' }).replaceAll('<', '\\u003c');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(product.name)}</title><style>:root{color-scheme:light dark}body{font:17px/1.5 system-ui,sans-serif;max-width:480px;margin:0 auto;padding:28px 20px;background:Canvas;color:CanvasText}h1{font-size:26px;line-height:1.2;margin:0 0 8px}.price{font-size:22px;font-weight:650;margin:16px 0}button{display:block;width:100%;font:600 17px system-ui,sans-serif;padding:15px;margin:10px 0;border:0;border-radius:12px;background:#1d4ed8;color:#fff;cursor:pointer}button.second{background:transparent;color:inherit;border:1px solid #8886}.note{border:1px solid #d97706;border-radius:10px;padding:8px 12px;font-size:15px}code{display:block;font-size:16px;overflow-wrap:anywhere;border:1px solid #8886;border-radius:10px;padding:12px;margin:8px 0}small{opacity:.75}</style>
${sandbox && paddle ? '<p class="note">Test shop. No real money moves here.</p>' : ''}<h1>${esc(product.name)}</h1><p>${esc(product.what)}</p><p class="price">${esc(product.price)}</p>
${paddle ? '<button id="card">Pay by card</button>' : ''}${spare ? `<button id="spare" class="second">Pay with ${spareBy}</button>` : ''}${paddle || spare ? '' : '<p class="note">This product cannot be bought yet.</p>'}<div id="say" role="status" aria-live="polite"></div><p><small>${paddle ? 'Paddle sells this and sends the invoice. ' : ''}Sold by ${esc(senderName || 'the maker')}.</small></p>
<script nonce="${nonce}">const f=${facts};const say=document.getElementById('say');const put=(text,code)=>{say.textContent='';const p=document.createElement('p');p.textContent=text;say.append(p);if(code){const c=document.createElement('code');c.textContent=code;say.append(c)}};
let tries=0;const wait=async()=>{try{const r=await fetch('/unlock?ticket='+encodeURIComponent(f.ticket));if(r.ok){const a=await r.json();put('Thank you. This is your key. Keep it:',a.key);return}}catch{}tries+=1;if(tries<400)setTimeout(wait,tries<40?3000:15000)};
const card=document.getElementById('card');if(card)card.onclick=()=>{if(!window.Paddle){put('The payment window did not load. Check your connection and reload the page.');return}Paddle.Checkout.open({items:[{priceId:f.price,quantity:1}],customData:{ticket:f.ticket}})};
window.startPaddle=()=>{if(f.sandbox)Paddle.Environment.set('sandbox');Paddle.Initialize({token:f.token,eventCallback:e=>{if(e.name==='checkout.completed'){put('Paid. Your key comes in a moment.');wait()}if(e.name==='checkout.error')put('Paddle could not open the payment. Nothing was charged. Please try again later.')}})};
const other=document.getElementById('spare');if(other)other.onclick=async()=>{const r=await fetch('/order',{method:'POST',body:new URLSearchParams({product:${JSON.stringify(id)},ticket:f.ticket})});if(!r.ok){put('That did not work. Try again later.');return}const a=await r.json();put('Write this number in your message on ${spareBy}, so we can find your payment. Your key appears on this page after we have seen it. Keep the page open or come back to it.',a.order);const link=document.createElement('a');link.href=f.spare;link.target='_blank';link.rel='noopener';link.textContent='Open ${spareBy}';say.append(link);wait()};</script>${paddle ? `<script nonce="${nonce}" src="https://cdn.paddle.com/paddle/v2/paddle.js"></script><script nonce="${nonce}">if(window.Paddle)startPaddle()</script>` : ''}</html>`;
}

const PADDLE_FILES = 'https://cdn.paddle.com https://sandbox-cdn.paddle.com';
const POLICY = nonce => `default-src 'none'; script-src 'nonce-${nonce}' ${PADDLE_FILES}; style-src 'unsafe-inline' ${PADDLE_FILES}; img-src data: ${PADDLE_FILES}; font-src ${PADDLE_FILES}; frame-src https://buy.paddle.com https://sandbox-buy.paddle.com; connect-src 'self' https://*.paddle.com; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`;

/**
 * Answers the addresses of the shop. Returns false when the address belongs to
 * somebody else. The books are read after the message has arrived in full, so
 * two messages at once cannot overwrite each other.
 */
export async function shopRoute(dir, { method, url, headers, readRaw, send, nonce, senderName, alert = () => {}, now = Date.now() }) {
  if (!/^\/(buy|license)\/|^\/(paddle\/webhook|unlock|order)$/.test(url.pathname)) return false;
  const raw = method === 'POST' ? await readRaw(300_000) : null; const desk = openShop(dir); if (!desk) return false;
  const json = (status, value, extra = {}) => { send(status, JSON.stringify(value), 'application/json', extra); return true; }; const get = ['GET', 'HEAD'].includes(method); const buy = /^\/buy\/([a-z0-9-]{2,60})$/.exec(url.pathname);
  if (buy && get) { if (!Object.hasOwn(desk.shop.products, buy[1])) return false; const known = /(?:^|;\s*)ticket=([\w-]{16,40})/.exec(headers.cookie ?? '')?.[1]; const ticket = known ?? crypto.randomBytes(18).toString('base64url'); send(200, buyPage(desk, buy[1], { nonce, ticket, senderName }), undefined, { 'content-security-policy': POLICY(nonce), 'referrer-policy': 'strict-origin-when-cross-origin', 'set-cookie': `ticket=${ticket}; Path=/; Max-Age=1209600; HttpOnly; SameSite=Lax` }); return true; }
  if (url.pathname === '/paddle/webhook' && method === 'POST') {
    if (!raw || !verifyPaddle(raw, headers['paddle-signature'], desk.shop.webhookSecret, { now })) return json(401, { error: 'signature' });
    let event; try { event = JSON.parse(raw.toString('utf8')); } catch { return json(400, { error: 'not json' }); } const result = applyPaddle(desk, event, now); if (['unlocked', 'paid again', 'locked'].includes(result)) alert(null, 'sale'); return json(200, { result });
  }
  if (url.pathname === '/unlock' && get) { const ticket = url.searchParams.get('ticket') ?? ''; const found = ticket.length >= 16 ? Object.entries(desk.books.keys).filter(([key, item]) => item.ticket && same(item.ticket, ticket) && checkKey({ ...desk, shop: { ...desk.shop, environment: 'sandbox' } }, key, now).active).at(-1) : null; return found ? json(200, { key: found[0], product: found[1].product }) : json(404, { waiting: true }); }
  if (url.pathname === '/order' && method === 'POST') { if (!spareLink(desk.shop.payLink)) return json(404, { error: 'no other way to pay' }); const body = new URLSearchParams(String(raw ?? '').slice(0, 500)); const order = askSpare(desk, body.get('product') ?? '', body.get('ticket') ?? '', now); return order ? json(200, { order }) : json(400, { error: 'order' }); }
  const licence = /^\/license\/(key_[\w-]{10,60})$/.exec(url.pathname); if (licence && get) return json(200, checkKey(desk, licence[1], now), { 'access-control-allow-origin': '*' });
  return false;
}
