// Measures whether "risk-free" gaps on a prediction market are real.
//
// It only reads public prices. It has no account, no key and no way to trade.
// A gap counts only after fees and only for the number of shares that the
// order book really offers, because a gap of one dollar is not a business.
const EVENTS = 'https://gamma-api.polymarket.com/events'; const BOOKS = 'https://clob.polymarket.com/books';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const headers = { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'UberBondMarketStudy/1.0 (read-only)' };
const list = value => { if (Array.isArray(value)) return value; try { return JSON.parse(value ?? '[]'); } catch { return []; } };
const known = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));

/** The published fee for a buyer, for one share. */
export const buyerFee = (price, rate) => rate * price * (1 - price);
const rateOf = market => market.feesEnabled === false ? 0 : known(market.feeSchedule?.rate) ? Number(market.feeSchedule.rate) : 0.05;
const MONTHS = 'january february march april may june july august september october november december'.split(' ');
/** "June 30, 2026" or "by June 30" as a number that can be compared. Null for anything else. */
export function dateOf(text, endDate) {
  const found = String(text ?? '').trim().match(/^(?:by |before )?([A-Za-z]+)\.? (\d{1,2})(?:,? (\d{4}))?[?.]?$/i); const month = found ? MONTHS.findIndex(name => name === found[1].toLowerCase() || (found[1].length >= 3 && name.startsWith(found[1].toLowerCase()))) : -1;
  if (month < 0) return null;
  // Markets close a few hours after midnight in New York, so "December 31" ends on January 1.
  const close = Date.parse(endDate ?? '') - 12 * 3_600_000; if (!Number.isFinite(close)) return null;
  const date = Date.UTC(found[3] ? Number(found[3]) : new Date(close).getUTCFullYear(), month, Number(found[2]));
  // The words and the closing time must agree, or the order of the dates is a guess.
  return Math.abs(date - close) <= 3 * 86_400_000 ? date : null;
}

/** Baskets that must pay at least a known sum, whatever happens. Each leg is a purchase. */
export function baskets(event) {
  const open = (event.markets ?? []).filter(market => market.active && !market.closed && market.acceptingOrders !== false && market.enableOrderBook !== false).map(market => ({ market, tokens: list(market.clobTokenIds), names: list(market.outcomes) })).filter(item => item.tokens.length === 2 && item.names[0] === 'Yes' && item.names[1] === 'No');
  const leg = (item, side) => ({ token: item.tokens[side === 'Yes' ? 0 : 1], side, name: item.market.question, rate: rateOf(item.market), guess: side === 'Yes' ? known(item.market.bestAsk) ? Number(item.market.bestAsk) : null : known(item.market.bestBid) ? 1 - Number(item.market.bestBid) : null });
  const found = [];
  if (event.negRisk && open.length >= 2) {
    // At most one can happen, so all but one "No" must pay.
    found.push({ kind: 'ONE_WINNER_BUY_ALL_NO', pays: open.length - 1, legs: open.map(item => leg(item, 'No')) });
    // Buying every "Yes" is safe only when the list is complete.
    if (!event.negRiskAugmented && open.length === (event.markets ?? []).length) found.push({ kind: 'ONE_WINNER_BUY_ALL_YES', pays: 1, legs: open.map(item => leg(item, 'Yes')) });
  } else if (!event.negRisk) {
    const dated = open.filter(item => /\bby\b|\bbefore\b/i.test(item.market.question)).map(item => ({ ...item, date: dateOf(item.market.groupItemTitle, item.market.endDate) })).filter(item => item.date).sort((a, b) => a.date - b.date);
    // If it happens by June, it has also happened by December.
    for (let index = 1; index < dated.length; index += 1) if (dated[index].date > dated[index - 1].date) found.push({ kind: 'EARLY_DATE_ABOVE_LATE_DATE', pays: 1, legs: [leg(dated[index - 1], 'No'), leg(dated[index], 'Yes')] });
  }
  return found.map(item => ({ ...item, event: event.title, slug: event.slug, ends: event.endDate ?? null }));
}
const gapOf = (basket, prices) => basket.pays - basket.legs.reduce((sum, leg, index) => sum + prices[index] + buyerFee(prices[index], leg.rate), 0);

/** Walk down the order books and take shares while each more share still earns. */
export function fillBasket(basket, books) {
  const asks = basket.legs.map(leg => (books.get(leg.token)?.asks ?? []).map(level => ({ price: Number(level.price), size: Number(level.size) })).filter(level => level.price > 0 && level.price < 1 && level.size > 0).sort((a, b) => a.price - b.price));
  if (asks.some(levels => !levels.length)) return null;
  const at = asks.map(() => 0); const top = gapOf(basket, asks.map(levels => levels[0].price)); let shares = 0; let profit = 0; let cost = 0;
  while (at.every((index, leg) => index < asks[leg].length)) {
    const prices = at.map((index, leg) => asks[leg][index].price); const gap = gapOf(basket, prices); if (gap <= 1e-9) break;
    const size = Math.min(...at.map((index, leg) => asks[leg][index].size)); shares += size; profit += gap * size; cost += (basket.pays - gap) * size;
    at.forEach((index, leg) => { asks[leg][index].size -= size; if (asks[leg][index].size <= 1e-9) at[leg] += 1; });
  }
  return { gap: top, shares, profit, cost };
}

/** One study: the busiest events, and the order books of those that look close. */
export async function studyGaps({ fetchImpl = fetch, pages = 3, pause = wait, now = Date.now() } = {}) {
  const ask = async (url, options) => { const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(30_000), ...options }); if (!response.ok) throw new Error(`The market answered ${response.status}`); return response.json(); };
  const all = []; let events = 0;
  for (let page = 0; page < pages; page += 1) { if (page) await pause(1000); const some = await ask(`${EVENTS}?closed=false&active=true&limit=100&offset=${page * 100}&order=volume24hr&ascending=false`); events += some.length; all.push(...some.flatMap(baskets)); if (some.length < 100) break; }
  // The list prices can be old, so anything near zero is worth a real look.
  const near = all.map(basket => ({ basket, guess: basket.legs.some(leg => leg.guess === null) ? null : gapOf(basket, basket.legs.map(leg => leg.guess)) })).filter(item => item.guess !== null && item.guess > -0.01 && item.basket.legs.length <= 60).sort((a, b) => b.guess - a.guess).slice(0, 30);
  const books = new Map(); const tokens = [...new Set(near.flatMap(item => item.basket.legs.map(leg => leg.token)))];
  for (let index = 0; index < tokens.length; index += 100) { await pause(500); for (const book of await ask(BOOKS, { method: 'POST', body: JSON.stringify(tokens.slice(index, index + 100).map(token_id => ({ token_id }))) })) books.set(book.asset_id, book); }
  const real = near.map(({ basket }) => ({ ...basket, ...fillBasket(basket, books) })).filter(item => item.profit > 0).sort((a, b) => b.profit - a.profit);
  return { at: now, events, baskets: all.length, looked: near.length, real: real.map(item => ({ kind: item.kind, event: item.event, slug: item.slug, ends: item.ends, legs: item.legs.length, gap: item.gap, shares: item.shares, profit: item.profit, cost: item.cost })), total: real.reduce((sum, item) => sum + item.profit, 0) };
}
/** The answer after several studies. */
export function gapVerdict(studies) {
  if (studies.length < 7) return `Too early: ${studies.length} of 7 studies.`;
  const usual = studies.map(study => study.total).sort((a, b) => a - b)[Math.floor(studies.length / 2)];
  return usual < 50 ? `Not a business: a usual study finds $${usual.toFixed(2)} in total, before the delay of your own orders.` : `Worth a closer look: a usual study finds $${usual.toFixed(2)}. Check the rules of your country before anything else.`;
}
