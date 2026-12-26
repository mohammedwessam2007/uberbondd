// The tender engine: open public contracts, matched to companies that won the
// same kind of contract before.
//
// Both halves come from one official source, the European tender service (TED),
// which answers without a key. A company that won such a contract already knows
// how to bid, so nobody has to guess who might be interested.
//
// It sends nothing and it writes no bid. It prepares the facts, a message for a
// person to send, and a task that an assistant can continue with the documents.
export const TED_SEARCH = 'https://api.ted.europa.eu/v3/notices/search';
export const TENDER_DEFAULTS = Object.freeze({
  tenderTypes: ['72413000', '72415000', '72212000', '72230000', '79530000', '79822500', '79340000', '79341000', '80420000', '92111000', '79416000', '72212200'],
  tenderCountries: [], tenderLanguage: 'ENG', tenderMinDays: 14, tendersPerDay: 5
});
const COUNTRY = /^[A-Z]{3}$/; const TYPE = /^\d{8}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** First text of a TED field that is keyed by language; English first. */
const inWords = value => { const found = value?.eng ?? Object.values(value ?? {})[0]; return String(Array.isArray(found) ? found[0] : found ?? '').replace(/\s+/g, ' ').trim(); };
const list = value => Array.isArray(value) ? value : value ? [value] : [];

/** One question to TED. It never retries: a refused question waits for the next day. */
export async function askTed({ query, fields, limit = 50, scope = 'ACTIVE' }, fetchImpl = fetch) {
  const response = await fetchImpl(TED_SEARCH, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ query, fields, limit, scope, page: 1, paginationMode: 'PAGE_NUMBER' }), signal: AbortSignal.timeout(40_000) });
  if (!response.ok) throw new Error(`TED answered ${response.status}`);
  return (await response.json()).notices ?? [];
}

export function openTenderQuery(config) {
  const types = config.tenderTypes.filter(type => TYPE.test(type)); const countries = config.tenderCountries.filter(code => COUNTRY.test(code));
  if (!types.length) throw new Error('No contract type in config.json');
  const parts = [`classification-cpv IN (${types.join(' ')})`, 'notice-type IN (cn-standard)', `deadline-receipt-tender-date-lot>today(${Math.max(1, Math.floor(config.tenderMinDays))})`];
  if (countries.length) parts.push(`buyer-country IN (${countries.join(' ')})`);
  if (COUNTRY.test(config.tenderLanguage)) parts.push(`submission-language=${config.tenderLanguage}`);
  return `${parts.join(' AND ')} SORT BY publication-number DESC`;
}
const TENDER_FIELDS = ['publication-number', 'notice-title', 'buyer-name', 'buyer-country', 'deadline-receipt-tender-date-lot', 'estimated-value-proc', 'estimated-value-cur-proc', 'main-classification-proc', 'submission-language', 'document-url-lot'];

/** A TED notice as a small record, or null when a needed fact is missing. */
export function readTender(notice) {
  const number = String(notice['publication-number'] ?? ''); const type = list(notice['main-classification-proc'])[0]; const country = list(notice['buyer-country'])[0];
  // Lots can close on different days. The first day is the safe one.
  const deadline = list(notice['deadline-receipt-tender-date-lot']).map(day => String(day).slice(0, 10)).filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day)).sort()[0];
  if (!/^\d+-\d{4}$/.test(number) || !TYPE.test(type ?? '') || !COUNTRY.test(country ?? '') || !deadline) return null;
  const value = Number(notice['estimated-value-proc']);
  const documents = list(notice['document-url-lot']).find(url => /^https?:\/\//i.test(url)) ?? null;
  return { number, title: inWords(notice['notice-title']).slice(0, 300), buyer: inWords(notice['buyer-name']).slice(0, 160), country, type, deadline,
    value: value > 0 ? value : null, currency: value > 0 ? String(notice['estimated-value-cur-proc'] ?? '') : null, documents, page: `https://ted.europa.eu/en/notice/-/detail/${number}` };
}

/** Companies in the winner notices, most wins first. Big companies come last. */
export function readWinners(notices) {
  const companies = new Map();
  for (const notice of notices) {
    const names = list(notice['winner-name']?.eng ?? Object.values(notice['winner-name'] ?? {})[0]);
    // Only trust the size and website when TED gives exactly one per name.
    const matching = field => { const values = list(notice[field]); return values.length === names.length ? values : []; };
    const sizes = matching('winner-size'); const websites = matching('winner-internet-address');
    const inThisNotice = new Set();
    names.forEach((raw, index) => {
      const name = String(raw).replace(/\s+/g, ' ').trim().slice(0, 120); const key = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      if (!key || inThisNotice.has(key)) return;
      inThisNotice.add(key);
      const entry = companies.get(key) ?? { name, wins: 0, small: null, website: null, last: null, proof: [] };
      entry.wins += 1;
      const day = String(notice['publication-date'] ?? '').slice(0, 10); if (day > (entry.last ?? '')) entry.last = day;
      if (sizes[index]) entry.small = /^(micro|small|medium|sme)$/i.test(sizes[index]);
      if (/^(https?:\/\/)?[\w.-]+\.[a-z]{2,}/i.test(websites[index] ?? '')) entry.website = /^https?:/i.test(websites[index]) ? websites[index] : `https://${websites[index]}`;
      if (entry.proof.length < 3) entry.proof.push(String(notice['publication-number']));
      companies.set(key, entry);
    });
  }
  const rank = company => company.small === true ? 0 : company.small === null ? 1 : 2;
  return [...companies.values()].sort((a, b) => rank(a) - rank(b) || b.wins - a.wins || String(b.last).localeCompare(String(a.last)) || a.name.localeCompare(b.name));
}

/** Ask once for open contracts, and once for the past winners of each new one. */
export async function findTenders({ config, known = {}, ask = askTed, pause = ms => new Promise(resolve => setTimeout(resolve, ms)), now = Date.now() }) {
  const notices = await ask({ query: openTenderQuery(config), fields: TENDER_FIELDS, limit: 60 });
  const fresh = notices.map(readTender).filter(tender => tender && !Object.hasOwn(known, tender.number) && daysLeft(tender, now) >= config.tenderMinDays);
  const found = [];
  for (const tender of fresh.slice(0, config.tendersPerDay)) {
    await pause(2000);
    let winners;
    try {
      winners = readWinners(await ask({ query: `classification-cpv=${tender.type} AND buyer-country=${tender.country} AND notice-type IN (can-standard) AND publication-date>=today(-1095) SORT BY publication-date DESC`, fields: ['publication-number', 'publication-date', 'winner-name', 'winner-size', 'winner-internet-address'], limit: 100, scope: 'ALL' }));
    } catch { break; } // The rest stays new and is asked for tomorrow.
    found.push({ ...tender, winners: winners.slice(0, 12), status: 'open' });
  }
  return found;
}

export const daysLeft = (tender, now = Date.now()) => Math.floor((Date.parse(`${tender.deadline}T00:00:00Z`) - now) / DAY_MS);
export const money = tender => tender.value ? `${tender.currency} ${Math.round(tender.value).toLocaleString('en-US')}` : 'value not published';

export function tenderMessage(tender, company, senderName) {
  const won = company.wins === 1 ? 'a public contract of this kind' : `${company.wins} public contracts of this kind`;
  return [`Hi ${company.name} team,`, '', `The public record shows that you won ${won} in the last three years. A new one is open:`, '',
    tender.title, `Buyer: ${tender.buyer}`, `Size: ${money(tender)}`, `Bids close: ${tender.deadline}`, tender.page, '',
    'I can prepare the requirement checklist and a first draft of the bid from your public work, for you to correct and submit. Do you want to see the checklist first?', '', senderName].join('\n');
}

/** A task for Claude or another assistant, to continue with the real documents. */
export function bidTask(tender, company = null) {
  return [`Prepare a bid draft for this public contract.`, '', `Contract: ${tender.title}`, `Buyer: ${tender.buyer} (${tender.country})`, `Size: ${money(tender)}`, `Bids close: ${tender.deadline}`, `Notice: ${tender.page}`, `Documents: ${tender.documents ?? 'see the notice'}`,
    ...(company ? [`Company: ${company.name}${company.website ? `, ${company.website}` : ''}. Earlier contracts it won: ${company.proof.map(number => `https://ted.europa.eu/en/notice/-/detail/${number}`).join(' ')}`] : []), '',
    'Work in this order:', '1. Read the notice and every document that I attach. If one is missing, say which.', '2. List every requirement with its page: must-have, scored, and forms to sign.', '3. Say honestly if a company of this kind can meet the must-haves. If not, stop.',
    '4. Write the draft answer to each scored question, using only facts from the company\'s own website or from me.', '5. Mark every gap as [COMPANY MUST ANSWER]. Never invent a certificate, a reference, a price or a person.', '', 'The company itself checks, signs and submits the bid.'].join('\n');
}
