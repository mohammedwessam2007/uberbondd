#!/usr/bin/env node
// Built from UberBond by scripts/build-phone-engine.mjs. Do not edit. Source 8c1ec7a50673b6501b8dbbdee7445fe2

// packages/payments/index.mjs
import crypto2 from "node:crypto";
import fs2 from "node:fs";
import http from "node:http";
import path2 from "node:path";

// src/plugin-shop.mjs
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
var SHOP_FILE = "shop.json";
var SALES_FILE = "sales.json";
var DAY_MS = 864e5;
var GRACE_MS = 7 * DAY_MS;
var MAX_DEVICES = 3;
var CONTRA_LEAST_USD = 50;
var NEW_SHOP = { environment: "sandbox", clientToken: "", webhookSecret: "", payLink: "", products: { "example-plugin": { kind: "software", name: "Example plugin", price: "$9 a month", priceUsd: 9, what: "One sentence that says what the buyer gets.", priceId: "", maxDevices: MAX_DEVICES, payLink: "" } } };
var esc = (value2) => String(value2 ?? "").replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
var write = (file2, value2) => {
  const temporary = `${file2}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(value2, null, 1)}
`, { mode: 384 });
  fs.renameSync(temporary, file2);
};
var same = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
var secret = (prefix) => `${prefix}_${crypto.randomBytes(18).toString("base64url")}`;
var spareLink = (value2) => {
  try {
    const url = new URL(value2);
    return url.protocol === "https:" && /^(www\.)?(contra\.com|paypal\.com|paypal\.me)$/.test(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
};
var spareName = (value2) => {
  const link = spareLink(value2);
  return !link ? null : new URL(link).hostname.endsWith("contra.com") ? "Contra" : "PayPal";
};
var linkOf = (shop, product) => product.payLink ?? shop.payLink;
function shopProblems(shop) {
  const problems = [];
  const live = shop.environment === "live";
  if (!["sandbox", "live"].includes(shop.environment)) problems.push('environment must be "sandbox" or "live".');
  if (shop.clientToken && !shop.clientToken.startsWith(live ? "live_" : "test_")) problems.push(`The client-side token must start with ${live ? "live_" : "test_"} in ${shop.environment}. Never put an API key there.`);
  if (shop.clientToken && !shop.webhookSecret.startsWith("pdl_ntfset_")) problems.push("The webhook secret must start with pdl_ntfset_. Without it no payment can be trusted.");
  if (shop.payLink && !spareLink(shop.payLink)) problems.push("The payLink must start with https://contra.com/, https://www.paypal.com/ or https://paypal.me/.");
  for (const [id, product] of Object.entries(shop.products ?? {})) {
    if (!/^[a-z0-9-]{2,60}$/.test(id)) problems.push(`${id}: use small letters, digits and - in the name.`);
    if (!["software", "service"].includes(product.kind)) problems.push(`${id}: kind must be "software" or "service".`);
    if (!Number.isFinite(product.priceUsd) || product.priceUsd <= 0) problems.push(`${id}: priceUsd must be the price as a number, such as 9.`);
    if (product.maxDevices !== void 0 && !(Number.isInteger(product.maxDevices) && product.maxDevices >= 1 && product.maxDevices <= 1e3)) problems.push(`${id}: maxDevices must be a whole number from 1 to 1000.`);
    if (product.payLink && !spareLink(product.payLink)) problems.push(`${id}: its payLink must be a Contra or PayPal address.`);
    if (spareName(linkOf(shop, product)) === "Contra" && !(product.priceUsd >= CONTRA_LEAST_USD)) problems.push(`${id}: Contra takes $15 from a payment under $500 without its Pro plan, so it is no way to pay for less than $${CONTRA_LEAST_USD}. Write "payLink": "" in this product.`);
    if (product.kind === "service" && product.priceId) problems.push(`${id}: Paddle does not allow services. Remove the priceId and use the payLink.`);
    if (product.priceId && !/^pri_[a-z0-9]{10,}$/.test(product.priceId)) problems.push(`${id}: a Paddle price starts with pri_.`);
  }
  return problems;
}
var NEW_BOOKS = () => ({ events: {}, keys: {}, orders: {}, adjustments: {}, canceled: {}, customers: {} });
function openShop(dir) {
  const read = (name, start) => {
    const file2 = path.join(dir, name);
    return fs.existsSync(file2) ? { ...start, ...JSON.parse(fs.readFileSync(file2, "utf8")) } : null;
  };
  const shop = read(SHOP_FILE, NEW_SHOP);
  if (!shop) return null;
  const books = read(SALES_FILE, NEW_BOOKS()) ?? NEW_BOOKS();
  return { dir, shop, books, problems: shopProblems(shop), save: () => write(path.join(dir, SALES_FILE), books) };
}
function startShop(dir) {
  const file2 = path.join(dir, SHOP_FILE);
  if (!fs.existsSync(file2)) write(file2, NEW_SHOP);
  return file2;
}
var viaPaddle = (desk, product) => product.kind === "software" && Boolean(product.priceId && desk.shop.clientToken && desk.shop.webhookSecret) && !desk.problems.length;
var viaSpare = (desk, product) => desk.problems.length ? null : spareLink(linkOf(desk.shop, product));
function verifyPaddle(raw, header, webhookSecret, { now = Date.now(), toleranceSeconds = 300 } = {}) {
  const parts = String(header ?? "").split(";").map((part) => part.split("="));
  const ts = parts.find(([key]) => key === "ts")?.[1];
  const signatures = parts.filter(([key]) => key === "h1").map(([, value2]) => value2 ?? "");
  if (!webhookSecret || !/^\d{9,11}$/.test(ts ?? "") || !signatures.length || Math.abs(now / 1e3 - Number(ts)) > toleranceSeconds) return false;
  const wanted = crypto.createHmac("sha256", webhookSecret).update(`${ts}:`).update(raw).digest("hex");
  return signatures.some((value2) => same(value2, wanted));
}
var newKey = (books, facts) => {
  const key = secret("key");
  books.keys[key] = { status: "active", sales: [], devices: [], ...facts };
  return key;
};
var keyWhere = (books, test) => Object.entries(books.keys).find(([, item]) => test(item))?.[0] ?? null;
var own = (object, name) => Object.hasOwn(object, name) ? object[name] : void 0;
var newest = (object, most = 5e3) => {
  const names = Object.keys(object);
  for (const name of names.slice(0, Math.max(0, names.length - most))) delete object[name];
};
var cents = (value2) => /^\d+$/.test(String(value2 ?? "")) ? Number(value2) : null;
var lastingUntil = (data, now) => {
  const ends = [data.current_billing_period?.ends_at, data.canceled_at].map((value2) => Date.parse(value2 ?? "")).filter((value2) => Number.isFinite(value2) && value2 > now);
  return ends.length ? new Date(Math.max(...ends)).toISOString() : null;
};
var cancel = (item, until, now) => {
  item.status = until && Date.parse(until) > now ? "canceled_grace" : "canceled";
  item.until = item.status === "canceled_grace" ? until : null;
};
function givenBack(books, sale) {
  const list = Object.values(own(books.adjustments, sale.id) ?? {});
  if (list.some((item) => item.full)) return true;
  const back = list.reduce((sum, item) => sum + (item.amount ?? 0), 0);
  if (sale.total > 0 && back >= sale.total / 2) return true;
  return sale.lines?.length > 0 && sale.lines.every((line) => list.some((item) => item.lines.includes(line)));
}
function applyPaddle(desk, event, now = Date.now()) {
  const { books, shop } = desk;
  const { event_id: id, event_type: type } = event ?? {};
  const data = event?.data ?? {};
  if (typeof id !== "string" || typeof type !== "string") return "not an event";
  if (own(books.events, id)) return "seen before";
  const at = Date.parse(event.occurred_at ?? "");
  if (!Number.isFinite(at)) return "no valid time";
  const done = (result) => {
    books.events[id] = { type, result, at: now };
    newest(books.events);
    desk.save();
    return result;
  };
  if (type === "customer.created" || type === "customer.updated") {
    if (!data.id || typeof data.email !== "string") return done("nothing to do");
    books.customers[data.id] = data.email.slice(0, 254).toLowerCase();
    newest(books.customers);
    return done("customer noted");
  }
  if (type === "transaction.completed") {
    if (data.status !== "completed" || !data.id) return done("not completed");
    const prices = new Set((data.items ?? []).map((item) => item.price?.id ?? item.price_id));
    const product = Object.entries(shop.products).find(([, item]) => item.kind === "software" && prices.has(item.priceId))?.[0];
    if (!product) return done("unknown product");
    const { priceId } = shop.products[product];
    const sale = { id: data.id, total: cents(data.details?.totals?.grand_total), currency: data.currency_code ?? null, at: event.occurred_at, lines: (data.details?.line_items ?? []).filter((line) => line.price_id === priceId).map((line) => line.id) };
    const subscription = data.subscription_id ?? null;
    const customerId = data.customer_id ?? null;
    const customerEmail = data.customer?.email?.toLowerCase() ?? null;
    let key = subscription && keyWhere(books, (item) => item.subscription === subscription);
    key ??= keyWhere(books, (item) => item.sales.some((old) => old.id === data.id));
    const known = Boolean(key);
    if (known) {
      const item = books.keys[key];
      if (!item.sales.some((old) => old.id === data.id)) item.sales.push(sale);
      if (item.status === "past_due" && at >= item.pastDueSince) {
        item.status = "active";
        item.pastDueSince = null;
        item.toldAt = Math.max(item.toldAt ?? 0, at);
      }
    } else {
      key = newKey(books, { product, by: "paddle", test: shop.environment !== "live", subscription, ref: String(data.custom_data?.ref ?? ""), customerId, customerEmail, sales: [sale], since: now });
      const ended = subscription && own(books.canceled, subscription);
      if (ended) {
        cancel(books.keys[key], ended.until, now);
        books.keys[key].toldAt = ended.at;
      }
    }
    if (givenBack(books, sale)) books.keys[key].status = "refunded";
    return done(known ? "paid again" : "unlocked");
  }
  if (type === "adjustment.created" || type === "adjustment.updated") {
    if (data.status !== "approved" || !["refund", "chargeback", "credit"].includes(data.action) || !data.transaction_id) return done("nothing to do");
    const list = own(books.adjustments, data.transaction_id) ?? {};
    list[data.id ?? id] = { full: data.type !== "partial", amount: cents(data.totals?.total), lines: (data.items ?? []).filter((item2) => item2.type === "full").map((item2) => item2.item_id) };
    books.adjustments[data.transaction_id] = list;
    newest(books.adjustments);
    const key = keyWhere(books, (item2) => item2.sales.some((sale) => sale.id === data.transaction_id));
    if (!key) return done("refund noted");
    const item = books.keys[key];
    if (!givenBack(books, item.sales.find((sale) => sale.id === data.transaction_id))) return done("small refund");
    item.status = "refunded";
    return done("locked");
  }
  if (type.startsWith("subscription.")) {
    const ended = data.status === "canceled" || type === "subscription.canceled";
    const key = keyWhere(books, (item2) => item2.subscription && item2.subscription === data.id);
    if (!key) {
      if (!ended || !data.id) return done("unknown subscription");
      books.canceled[data.id] = { until: lastingUntil(data, now), at };
      newest(books.canceled);
      return done("cancel noted");
    }
    const item = books.keys[key];
    if (item.toldAt && at < item.toldAt || data.status === "past_due" && item.sales.some((sale) => Date.parse(sale.at) > at)) return done("older than known");
    item.toldAt = at;
    if (item.status === "refunded") return done("stays refunded");
    if (ended) {
      cancel(item, item.pastDueSince ? null : lastingUntil(data, now), now);
      return done("subscription canceled");
    }
    if (item.status.startsWith("canceled")) return done("stays canceled");
    if (data.status === "past_due") {
      if (item.status !== "past_due") item.pastDueSince = at;
      item.status = "past_due";
    } else {
      item.status = ["active", "trialing"].includes(data.status) ? "active" : data.status === "paused" ? "paused" : "unknown_status";
      item.pastDueSince = null;
    }
    item.until = null;
    return done(`subscription ${data.status}`);
  }
  return done("not needed");
}
var deviceMark = (key, deviceId) => crypto.createHash("sha256").update(`${key}
${deviceId}`).digest("hex").slice(0, 32);
var goodDevice = (value2) => typeof value2 === "string" && value2.length >= 8 && value2.length <= 200;
function checkKey(desk, key, now = Date.now(), { product, deviceId } = {}) {
  const no = (reason) => ({ active: false, reason });
  const item = own(desk.books.keys, key);
  if (!item) return no("unknown");
  if (item.test && desk.shop.environment !== "sandbox") return no("test");
  if (product !== void 0 && product !== item.product) return no("wrong_product");
  if (item.until !== null && item.until !== void 0) {
    const until = Date.parse(item.until);
    if (!Number.isFinite(until)) return no("invalid_expiry");
    if (now >= until) return no("ended");
  }
  if (item.status === "past_due") {
    if (!Number.isFinite(item.pastDueSince) || now - item.pastDueSince > GRACE_MS) return no("past_due_expired");
  } else if (item.status === "canceled_grace") {
    if (!item.until) return no("canceled");
  } else if (item.status !== "active") return no(item.status);
  if (deviceId !== void 0 && !(goodDevice(deviceId) && (item.devices ?? []).includes(deviceMark(key, deviceId)))) return no("device_not_activated");
  return { active: true, product: item.product, until: item.until ?? null };
}
function activateDevice(desk, key, { product, deviceId } = {}, now = Date.now()) {
  if (typeof product !== "string" || !goodDevice(deviceId)) return { active: false, reason: "product_and_device_needed" };
  const state = checkKey(desk, key, now, { product });
  if (!state.active) return state;
  const item = desk.books.keys[key];
  item.devices ??= [];
  const mark = deviceMark(key, deviceId);
  const most = own(desk.shop.products, product)?.maxDevices ?? MAX_DEVICES;
  if (item.devices.includes(mark)) return { ...state, devices: item.devices.length, maxDevices: most };
  if (item.devices.length >= most) return { active: false, reason: "device_limit_reached" };
  item.devices.push(mark);
  desk.save();
  return { ...state, devices: item.devices.length, maxDevices: most };
}
function resetDevices(desk, key) {
  const item = own(desk.books.keys, key);
  if (!item) return false;
  item.devices = [];
  desk.save();
  return true;
}
function lookupKeys(desk, query, now = Date.now()) {
  const wanted = String(query ?? "").trim();
  if (wanted.length < 4) return [];
  const low = wanted.toLowerCase();
  return Object.entries(desk.books.keys).map(([key, item]) => ({ key, item, email: item.customerEmail ?? own(desk.books.customers, item.customerId ?? "") ?? null })).filter(({ key, item, email }) => key === wanted || item.customerId === wanted || item.subscription === wanted || email === low || item.sales.some((sale) => sale.id === wanted || sale.id === `order-${wanted.toUpperCase()}`)).map(({ key, item, email }) => ({ key, product: item.product, email, customerId: item.customerId ?? null, devices: item.devices?.length ?? 0, ...checkKey(desk, key, now) }));
}
var refOf = (ticket) => crypto.createHash("sha256").update(`buyer
${ticket}`).digest("base64url");
function askSpare(desk, product, ticket, now = Date.now()) {
  for (const [id2, order] of Object.entries(desk.books.orders)) if (now - order.at > 14 * DAY_MS) delete desk.books.orders[id2];
  const item = own(desk.shop.products, product);
  if (!item || !viaSpare(desk, item) || !/^[\w-]{16,40}$/.test(ticket)) return null;
  const ref = refOf(ticket);
  const old = Object.entries(desk.books.orders).find(([, order]) => order.ref === ref && order.product === product);
  if (old) return old[0];
  if (Object.keys(desk.books.orders).length >= 5e3) return null;
  const id = crypto.randomBytes(4).toString("hex").toUpperCase();
  desk.books.orders[id] = { product, ref, at: now };
  desk.save();
  return id;
}
function confirmSpare(desk, id, now = Date.now()) {
  const order = own(desk.books.orders, id);
  if (!order) return null;
  delete desk.books.orders[id];
  const product = own(desk.shop.products, order.product) ?? {};
  const key = newKey(desk.books, { product: order.product, by: (spareName(linkOf(desk.shop, product)) ?? "by hand").toLowerCase(), test: false, ref: order.ref, sales: [{ id: `order-${id}`, total: Number.isFinite(product.priceUsd) ? Math.round(product.priceUsd * 100) : null, currency: "USD", at: new Date(now).toISOString() }], since: now });
  desk.save();
  return key;
}
var LIMITS = Object.freeze({ order: [10, 36e5], unlock: [60, 6e4], license: [60, 6e4] });
function visitorLimits(limits = LIMITS) {
  const calls = /* @__PURE__ */ new Map();
  return (kind, ip, now = Date.now()) => {
    const [most, span] = limits[kind];
    const name = `${kind} ${ip}`;
    if (calls.size > 2e4) {
      for (const [other, times2] of calls) if (now - times2.at(-1) > 36e5 || calls.size > 4e4) calls.delete(other);
    }
    const times = (calls.get(name) ?? []).filter((time) => now - time < span);
    if (times.length >= most) {
      calls.set(name, times);
      return false;
    }
    times.push(now);
    calls.set(name, times);
    return true;
  };
}
function visitorIp(request) {
  const near = request.socket?.remoteAddress ?? "";
  const told = /^(::1|127\.|::ffff:127\.)/.test(near) ? request.headers["cf-connecting-ip"] : null;
  const ip = String(told ?? near).trim().slice(0, 45);
  if (!ip.includes(":") || ip.startsWith("::")) return ip;
  const [head, tail] = ip.split("::").map((half) => half.split(":").filter(Boolean));
  const groups = tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail] : [...head, ...Array(Math.max(0, 8 - head.length)).fill("0")];
  return groups.slice(0, 4).join(":");
}
function buyPage(desk, id, { nonce, ref, senderName = "" }) {
  const product = desk.shop.products[id];
  const paddle = viaPaddle(desk, product);
  const spare = viaSpare(desk, product);
  const spareBy = spareName(spare);
  const sandbox = desk.shop.environment !== "live";
  const facts = JSON.stringify({ paddle, sandbox, token: paddle ? desk.shop.clientToken : "", price: paddle ? product.priceId : "", ref, spare: spare ?? "" }).replaceAll("<", "\\u003c");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(product.name)}</title><style>:root{color-scheme:light dark}body{font:17px/1.5 system-ui,sans-serif;max-width:480px;margin:0 auto;padding:28px 20px;background:Canvas;color:CanvasText}h1{font-size:26px;line-height:1.2;margin:0 0 8px}.price{font-size:22px;font-weight:650;margin:16px 0}button{display:block;width:100%;font:600 17px system-ui,sans-serif;padding:15px;margin:10px 0;border:0;border-radius:12px;background:#1d4ed8;color:#fff;cursor:pointer}button.second{background:transparent;color:inherit;border:1px solid #8886}.note{border:1px solid #d97706;border-radius:10px;padding:8px 12px;font-size:15px}code{display:block;font-size:16px;overflow-wrap:anywhere;border:1px solid #8886;border-radius:10px;padding:12px;margin:8px 0}small{opacity:.75}</style>
${sandbox && paddle ? '<p class="note">Test shop. No real money moves here.</p>' : ""}<h1>${esc(product.name)}</h1><p>${esc(product.what)}</p><p class="price">${esc(product.price)}</p>
${paddle ? '<button id="card">Pay by card</button>' : ""}${spare ? `<button id="spare" class="second">Pay with ${spareBy}</button>` : ""}${paddle || spare ? "" : '<p class="note">This product cannot be bought yet.</p>'}<div id="say" role="status" aria-live="polite"></div><p><small>${paddle ? "Paddle sells this and sends the invoice. " : ""}Sold by ${esc(senderName || "the maker")}.</small></p>
<script nonce="${nonce}">const f=${facts};const say=document.getElementById('say');const put=(text,code)=>{say.textContent='';const p=document.createElement('p');p.textContent=text;say.append(p);if(code){const c=document.createElement('code');c.textContent=code;say.append(c)}};
let tries=0;const wait=async()=>{try{const r=await fetch('/unlock?product=${id}');if(r.ok){const a=await r.json();put('Thank you. This is your key. Keep it:',a.key);return}}catch{}tries+=1;if(tries<400)setTimeout(wait,tries<40?3000:15000)};
const card=document.getElementById('card');if(card)card.onclick=()=>{if(!window.Paddle){put('The payment window did not load. Check your connection and reload the page.');return}Paddle.Checkout.open({items:[{priceId:f.price,quantity:1}],customData:{ref:f.ref}})};
window.startPaddle=()=>{if(f.sandbox)Paddle.Environment.set('sandbox');Paddle.Initialize({token:f.token,eventCallback:e=>{if(e.name==='checkout.completed'){put('Paid. Your key comes in a moment.');wait()}if(e.name==='checkout.error')put('Paddle could not open the payment. Nothing was charged. Please try again later.')}})};
const other=document.getElementById('spare');if(other)other.onclick=async()=>{const r=await fetch('/order',{method:'POST',body:new URLSearchParams({product:${JSON.stringify(id)}})});if(!r.ok){put(r.status===429?'Too many tries. Please wait an hour.':'That did not work. Try again later.');return}const a=await r.json();put('Write this number in your message on ${spareBy}, so we can find your payment. Your key appears on this page after we have seen it. Keep the page open or come back to it.',a.order);const link=document.createElement('a');link.href=f.spare;link.target='_blank';link.rel='noopener';link.textContent='Open ${spareBy}';say.append(link);wait()};</script>${paddle ? `<script nonce="${nonce}" src="https://cdn.paddle.com/paddle/v2/paddle.js"></script><script nonce="${nonce}">if(window.Paddle)startPaddle()</script>` : ""}</html>`;
}
var PADDLE_FILES = "https://cdn.paddle.com https://sandbox-cdn.paddle.com";
var POLICY = (nonce) => `default-src 'none'; script-src 'nonce-${nonce}' ${PADDLE_FILES}; style-src 'unsafe-inline' ${PADDLE_FILES}; img-src data: ${PADDLE_FILES}; font-src ${PADDLE_FILES}; frame-src https://buy.paddle.com https://sandbox-buy.paddle.com; connect-src 'self' https://*.paddle.com; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`;
async function shopRoute(dir, { method, url, headers, ip, limit: limit2, readRaw, send, nonce, senderName, alert = () => {
}, now = Date.now() }) {
  if (!/^\/(buy|license)\/|^\/(paddle\/webhook|unlock|order)$/.test(url.pathname)) return false;
  const json = (status, value2, extra = {}) => {
    send(status, JSON.stringify(value2), "application/json", extra);
    return true;
  };
  const open = { "access-control-allow-origin": "*" };
  const licence = url.pathname.startsWith("/license/");
  if (licence && method === "OPTIONS") {
    send(204, "", void 0, { ...open, "access-control-allow-methods": "GET, POST", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" });
    return true;
  }
  const kind = licence ? "license" : url.pathname === "/unlock" ? "unlock" : url.pathname === "/order" && method === "POST" ? "order" : null;
  if (kind && !limit2(kind, ip, now)) return json(429, { active: false, error: "too many calls" }, licence ? open : {});
  const raw = method === "POST" ? await readRaw(3e5) : null;
  const desk = openShop(dir);
  if (!desk) return false;
  const get = ["GET", "HEAD"].includes(method);
  const buy = /^\/buy\/([a-z0-9-]{2,60})$/.exec(url.pathname);
  const ticketFor = (product) => {
    const name = `ticket_${product}=`;
    const part = String(headers.cookie ?? "").split(/;\s*/).find((item) => item.startsWith(name));
    const value2 = part?.slice(name.length) ?? "";
    return /^[\w-]{16,40}$/.test(value2) ? value2 : null;
  };
  if (buy && get) {
    const product = buy[1];
    if (!Object.hasOwn(desk.shop.products, product)) return false;
    const ticket = ticketFor(product) ?? crypto.randomBytes(18).toString("base64url");
    send(200, buyPage(desk, product, { nonce, ref: refOf(ticket), senderName }), void 0, { "content-security-policy": POLICY(nonce), "referrer-policy": "strict-origin-when-cross-origin", "set-cookie": `ticket_${product}=${ticket}; Path=/; Max-Age=1209600; HttpOnly; SameSite=Lax${headers["x-forwarded-proto"] === "https" ? "; Secure" : ""}` });
    return true;
  }
  if (url.pathname === "/paddle/webhook" && method === "POST") {
    if (!raw || !verifyPaddle(raw, headers["paddle-signature"], desk.shop.webhookSecret, { now })) return json(401, { error: "signature" });
    let event;
    try {
      event = JSON.parse(raw.toString("utf8"));
    } catch {
      return json(400, { error: "not json" });
    }
    const result = applyPaddle(desk, event, now);
    if (["unlocked", "paid again", "locked"].includes(result)) alert(null, "sale");
    return json(result === "no valid time" ? 400 : 200, { result });
  }
  if (url.pathname === "/unlock" && get) {
    const product = url.searchParams.get("product") ?? "";
    const ticket = ticketFor(product);
    const ref = ticket && refOf(ticket);
    const found = ref ? Object.entries(desk.books.keys).filter(([key2, item]) => item.ref && same(item.ref, ref) && checkKey(desk, key2, now, { product }).active).at(-1) : null;
    return found ? json(200, { key: found[0], product }) : json(404, { waiting: true });
  }
  if (url.pathname === "/order" && method === "POST") {
    const product = new URLSearchParams(String(raw ?? "").slice(0, 500)).get("product") ?? "";
    const order = askSpare(desk, product, ticketFor(product) ?? "", now);
    return order ? json(200, { order }) : json(400, { error: "order" });
  }
  if (url.pathname === "/license/activate" && method === "POST") {
    let body = null;
    try {
      body = JSON.parse(String(raw ?? "").slice(0, 2e3));
    } catch {
    }
    const state = activateDevice(desk, String(body?.key ?? ""), { product: body?.product, deviceId: body?.deviceId }, now);
    return json(state.active ? 200 : state.reason === "product_and_device_needed" ? 400 : 403, state, open);
  }
  const key = /^\/license\/(key_[\w-]{10,60})$/.exec(url.pathname)?.[1];
  if (key && get) {
    const product = url.searchParams.get("product");
    const deviceId = url.searchParams.get("deviceId");
    return product && deviceId ? json(200, checkKey(desk, key, now, { product, deviceId }), open) : json(400, { active: false, reason: "product_and_device_needed" }, open);
  }
  return false;
}

// packages/payments/index.mjs
var args = process.argv.slice(2);
var option = (name, fallback) => {
  const at = args.indexOf(name);
  return at >= 0 ? args.splice(at, 2)[1] ?? fallback : fallback;
};
var folder = path2.resolve(option("--folder", "shop-data"));
var port = Number(option("--port", 8788));
fs2.mkdirSync(folder, { recursive: true });
var file = startShop(folder);
var [command, value = ""] = args;
if (command) {
  const desk = openShop(folder);
  let good = false;
  if (command === "lookup") {
    const found = lookupKeys(desk, value);
    good = found.length > 0;
    console.log(good ? found.map((item) => `${item.key}
  ${item.product}, ${item.active ? "active" : `closed: ${item.reason}`}, ${item.devices} devices, ${item.email ?? item.customerId ?? "no customer known"}`).join("\n") : "Nothing found.");
  } else if (command === "paid") {
    const key = confirmSpare(desk, value.toUpperCase());
    good = Boolean(key);
    console.log(key ? `The buyer sees this key now:
${key}` : "I do not know this order number.");
  } else if (command === "reset") {
    good = resetDevices(desk, value);
    console.log(good ? "All devices are forgotten. The buyer can start again." : "I do not know this key.");
  } else console.log("Use: lookup, paid or reset.");
  process.exit(good ? 0 : 1);
}
var limit = visitorLimits();
var server = http.createServer(async (request, response) => {
  const nonce = crypto2.randomBytes(16).toString("base64url");
  const send = (status, body, type = "text/html; charset=utf-8", extra = {}) => {
    response.writeHead(status, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff", ...extra });
    response.end(request.method === "HEAD" ? void 0 : body);
  };
  const readRaw = async (max) => {
    const parts = [];
    let size = 0;
    for await (const chunk of request) {
      parts.push(chunk);
      size += chunk.length;
      if (size > max) return null;
    }
    return Buffer.concat(parts);
  };
  try {
    if (!await shopRoute(folder, { method: request.method, url: new URL(request.url, "http://shop"), headers: request.headers, ip: visitorIp(request), limit, readRaw, send, nonce, alert: () => console.log(`${(/* @__PURE__ */ new Date()).toISOString()} a sale or a refund arrived`) })) send(404, "Not found", "text/plain");
  } catch {
    if (response.headersSent) response.destroy();
    else send(500, "Something went wrong", "text/plain");
  }
});
server.listen(port, "127.0.0.1", () => {
  const { problems, shop } = openShop(folder);
  console.log(`Shop on http://127.0.0.1:${server.address().port}. Settings: ${file}
${problems.length ? `To repair:
- ${problems.join("\n- ")}` : Object.keys(shop.products).map((id) => `/buy/${id}`).join("\n")}`);
});
