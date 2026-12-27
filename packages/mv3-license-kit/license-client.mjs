// Pro keys for a Chrome extension (Manifest V3). No dependency and no tracker.
//
//   const license = createLicense({ shop: 'https://shop.example', product: 'my-tool-pro' });
//   if ((await license.status()).pro) showProParts();      // free parts never ask
//   await license.activate(keyThatTheBuyerTyped);
//
// The extension needs the permission "storage". The shop answers with CORS, so
// it needs no host permission, which would switch the extension off for all
// users until they agree again. Nothing here throws, whatever the shop says.
// It sends only the key, the product and a random number that is made at the
// first use. Before a key is typed it sends nothing at all.
// In a service worker, call it inside a function: top-level await does not work there.

export const DAY = 86_400_000;
const PLACE = 'proLicense'; const DEVICE = 'proDevice';
/** What the person reads. Every text says that the free part goes on. */
const WORDS = {
  none: 'You use the free version.', active: 'Pro is on. Thank you.',
  device_limit_reached: 'This key is already on as many devices as it allows. Free features stay on.',
  refunded: 'This payment was refunded, so Pro is off. Free features stay on.', canceled: 'The subscription has ended, so Pro is off. Free features stay on.',
  past_due_expired: 'The last payment did not go through, so Pro is off. Free features stay on.', wrong_product: 'This key belongs to another product. Free features stay on.',
  ended: 'The paid time has ended, so Pro is off. Free features stay on.', unknown: 'I do not know this key. Check it and try again.', offline: 'The license server does not answer. Try again later. Free features stay on.', closed: 'This key is not active. Free features stay on.'
};
export const messageFor = reason => Object.hasOwn(WORDS, reason ?? '') ? WORDS[reason] : WORDS.closed;
export const cleanKey = value => { const key = String(value ?? '').trim(); return /^key_[\w-]{10,60}$/.test(key) ? key : null; };

/**
 * @param {{shop: string, product: string, storage?: object, fetchImpl?: Function, now?: () => number, freshFor?: number, grace?: number, timeoutMs?: number}} options
 * freshFor: how long an answer counts without asking again (24 hours).
 * grace: how long Pro stays on when the shop does not answer (7 days).
 */
export function createLicense({ shop, product, storage = globalThis.chrome?.storage?.local, fetchImpl = (...args) => globalThis.fetch(...args), now = () => Date.now(), freshFor = DAY, grace = 7 * DAY, timeoutMs = 10_000 }) {
  const base = new URL(shop); if (base.protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(base.hostname)) throw new Error('The shop needs https.');
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/i.test(product ?? '')) throw new Error('Give the product id of the shop.'); if (!storage) throw new Error('Add "storage" to the permissions of the manifest.');
  const read = async name => (await storage.get(name))?.[name] ?? null; let asking = null; let making = null;
  /** One random number for this install. It says nothing about the person. */
  const deviceId = () => making ??= (async () => { const known = await read(DEVICE); if (/^[\w-]{8,200}$/.test(known ?? '')) return known; const made = crypto.randomUUID(); await storage.set({ [DEVICE]: made }); return made; })().catch(error => { making = null; throw error; });
  const say = (pro, reason, extra = {}) => ({ pro, reason, message: messageFor(reason), ...extra });

  /** null means: no clear answer. Only a clear answer of the shop may switch Pro on or off. */
  async function ask(path, init = {}) {
    try {
      const reply = await fetchImpl(new URL(path, base).href, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(timeoutMs), ...init }); const body = await reply.json();
      if (reply.status === 200 && body.active === true) return { active: true, until: body.until ?? null };
      if ([200, 403, 404].includes(reply.status) && body.active === false && typeof body.reason === 'string') return { active: false, reason: body.reason };
    } catch { /* offline, too slow or not JSON */ }
    return null;
  }
  /** A full storage must not take Pro from a key that is already kept. A new key that cannot be kept fails. */
  const keep = async (key, answer) => { await storage.set({ [PLACE]: { key, product, active: answer.active, reason: answer.reason ?? null, until: answer.until, checkedAt: now() } }).catch(async error => { if ((await read(PLACE))?.key !== key) throw error; }); return answer.active ? say(true, 'active', { until: answer.until }) : say(false, answer.reason); };
  const ended = saved => Boolean(saved.until) && !(Date.parse(saved.until) > now());

  /** Turns Pro on for this device. It keeps the key only when the shop says yes. */
  async function activate(typed) {
    try {
      const key = cleanKey(typed); if (!key) return say(false, 'unknown');
      const answer = await ask('/license/activate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key, product, deviceId: await deviceId() }) });
      if (!answer) return say(false, 'offline'); return answer.active ? await keep(key, answer) : say(false, answer.reason);
    } catch { return say(false, 'offline'); }
  }

  /** Is Pro on? It asks the shop at most once a day, and one question serves everyone who waits. */
  async function status({ force = false } = {}) {
    try {
      const saved = await read(PLACE); if (!saved?.key || saved.product !== product) return say(false, 'none');
      const age = now() - saved.checkedAt; const fresh = age >= 0 && age < freshFor && !(saved.active && ended(saved));
      if (fresh && !force) return saved.active ? say(true, 'active', { until: saved.until }) : say(false, saved.reason);
      if (asking?.key !== saved.key) { const question = { key: saved.key }; question.answer = (async () => ask(`/license/${encodeURIComponent(saved.key)}?product=${encodeURIComponent(product)}&deviceId=${encodeURIComponent(await deviceId())}`))().finally(() => { if (asking === question) asking = null; }); asking = question; }
      const answer = await asking.answer;
      // The person may have typed another key, or removed it, while the shop was thinking.
      const current = await read(PLACE); if (current?.key !== saved.key) return current?.key ? status() : say(false, 'none');
      // The shop forgot all devices of this buyer ("reset"). This one asks for a place again, once.
      if (answer?.reason === 'device_not_activated') { const again = await activate(saved.key); if (again.pro || again.reason !== 'offline') return again.pro ? again : await keep(saved.key, { active: false, reason: again.reason }); }
      else if (answer) return await keep(saved.key, answer);
      // No answer: a paid key stays on for some days, never past its paid time. A clock that was set back earns nothing.
      return saved.active && !ended(saved) && age >= 0 && age < grace ? say(true, 'active', { until: saved.until, offline: true }) : say(false, saved.active ? ended(saved) ? 'ended' : 'offline' : saved.reason);
    } catch { return say(false, 'offline'); }
  }
  /** Forgets the key on this device. */
  const remove = async () => { try { await storage.remove(PLACE); return say(false, 'none'); } catch { return status(); } };
  return Object.freeze({ product, buyUrl: new URL(`/buy/${product}`, base).href, activate, status, remove, deviceId });
}
