// The tender engine: open public contracts, matched to companies that won the
// same kind of contract before.
//
// Both halves come from one official source, the European tender service (TED),
// which answers without a key. A company that won such a contract already knows
// how to bid, so nobody has to guess who might be interested.
//
// It sends nothing and it writes no bid. It prepares the facts, a message for a
// person to send, and a task that an assistant can continue with the documents.
import { WRITABLE } from './mail-rules.mjs';

export const TED_SEARCH = 'https://api.ted.europa.eu/v3/notices/search';
export const TENDER_DEFAULTS = Object.freeze({
  tenderTypes: ['72413000', '72415000', '72212000', '72230000', '79530000', '79822500', '79340000', '79341000', '80420000', '92111000', '79416000', '72212200'],
  tenderCountries: [], openCountriesOnly: true, tenderLanguage: 'ENG', tenderMinDays: 14, tendersPerDay: 5, renewalFromDays: 45, renewalToDays: 270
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

/** Your countries, or those where you may write to a company first. */
const countriesOf = config => { const own = config.tenderCountries.filter(code => COUNTRY.test(code)); return own.length || !config.openCountriesOnly ? own : WRITABLE; };
export function openTenderQuery(config) {
  const types = config.tenderTypes.filter(type => TYPE.test(type)); const countries = countriesOf(config);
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

const DETAIL_FIELDS = ['publication-number', 'description-lot', 'identifier-lot', 'title-lot', 'award-criterion-name-lot', 'award-criterion-description-lot', 'selection-criterion-name-lot', 'selection-criterion-description-lot', 'selection-criteria-source', 'guarantee-required-lot', 'guarantee-required-description-lot', 'duration-period-value-lot', 'duration-period-unit-lot', 'framework-agreement-lot', 'submission-url-lot', 'electronic-submission-lot', 'deadline-receipt-tender-time-lot', 'subcontracting-obligation-lot'];
const texts = (value, max = 12, length = 600) => [...new Set(list(value?.eng ?? Object.values(value ?? {})[0]).map(text => String(text).replace(/\s+/g, ' ').trim().slice(0, length)).filter(Boolean))].slice(0, max);

/** What the notice itself says about the work, the rules and the scoring. */
export function readDetails(notice) {
  const amounts = list(notice['duration-period-value-lot']); const units = list(notice['duration-period-unit-lot']);
  return { about: texts(notice['description-lot'], 3, 900), lots: new Set(list(notice['identifier-lot'])).size || 1,
    scoring: texts(notice['award-criterion-description-lot']).concat(texts(notice['award-criterion-name-lot'], 6, 200)).slice(0, 12), mustHave: [...texts(notice['selection-criterion-name-lot'], 8, 200), ...texts(notice['selection-criterion-description-lot'])].slice(0, 14),
    guarantee: list(notice['guarantee-required-lot']).includes('true') ? texts(notice['guarantee-required-description-lot'], 2)[0] ?? 'yes, see the documents' : null,
    duration: amounts.length && amounts.length === units.length ? `${amounts[0]} ${String(units[0]).toLowerCase()}${Number(amounts[0]) > 1 ? 's' : ''}` : null,
    framework: list(notice['framework-agreement-lot']).some(kind => kind && kind !== 'none'), selfDeclaration: list(notice['selection-criteria-source']).some(source => /espd/i.test(source)),
    submitAt: list(notice['submission-url-lot']).find(url => /^https?:\/\//i.test(url)) ?? null, online: list(notice['electronic-submission-lot']).includes('required'), time: String(list(notice['deadline-receipt-tender-time-lot'])[0] ?? '').slice(0, 5) || null };
}

/** One award as a small record for the graph. It holds companies and public buyers, never a person's contact data. */
export function readAward(notice) {
  const names = list(notice['winner-name']?.eng ?? Object.values(notice['winner-name'] ?? {})[0]).map(name => String(name).replace(/\s+/g, ' ').trim().slice(0, 120));
  const number = String(notice['publication-number'] ?? ''); const type = list(notice['main-classification-proc'])[0]; const country = list(notice['buyer-country'])[0];
  if (!names.length || !/^\d+-\d{4}$/.test(number) || !TYPE.test(type ?? '') || !COUNTRY.test(country ?? '')) return null;
  const codes = list(notice['received-submissions-type-code']); const counts = list(notice['received-submissions-type-val']);
  // One notice can hold several lots. Bids are only clear when there is one number.
  const bids = codes.length === counts.length ? counts.filter((_, index) => codes[index] === 'tenders').map(Number).filter(count => count > 0) : [];
  const values = list(notice['tender-value']).map(Number); const currencies = new Set(list(notice['tender-value-cur']));
  const ends = list(notice['contract-duration-end-date-lot']).map(day => String(day).slice(0, 10)).sort();
  const value = values.length === 1 && values[0] > 0 && currencies.size === 1 ? values[0] : null;
  return { number, day: String(notice['publication-date'] ?? '').slice(0, 10), type, country, title: inWords(notice['notice-title']).slice(0, 220), buyer: inWords(notice['buyer-name']).slice(0, 160), winners: [...new Set(names)].slice(0, 20),
    bids: bids.length === 1 ? bids[0] : null, value, currency: value === null ? null : [...currencies][0], ends: ends[0] ?? null };
}
const AWARD_FIELDS = ['publication-number', 'publication-date', 'notice-title', 'main-classification-proc', 'buyer-name', 'buyer-country', 'winner-name', 'winner-size', 'winner-internet-address', 'received-submissions-type-code', 'received-submissions-type-val', 'tender-value', 'tender-value-cur', 'contract-duration-end-date-lot'];

/** The middle number of bids for this kind of contract, or null with fewer than five known cases. */
export function usualBids(awards) {
  const known = awards.map(award => award.bids).filter(Boolean).sort((a, b) => a - b);
  return known.length < 5 ? null : known[Math.floor((known.length - 1) / 2)];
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
      const name = String(raw).replace(/\s+/g, ' ').trim().slice(0, 120); const key = companyKey(name);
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

/**
 * One day of work. At most: one question for open contracts, one for details,
 * one for contracts that end soon, and one for each kind of past winner.
 */
export async function findTenders({ config, known = {}, knownRenewals = {}, ask = askTed, pause = ms => new Promise(resolve => setTimeout(resolve, ms)), now = Date.now() }) {
  const fresh = (await ask({ query: openTenderQuery(config), fields: TENDER_FIELDS, limit: 60 })).map(readTender)
    .filter(tender => tender && !Object.hasOwn(known, tender.number) && daysLeft(tender, now) >= config.tenderMinDays).slice(0, config.tendersPerDay);
  const found = { tenders: [], renewals: [], awards: [], problem: null }; const past = new Map();
  const pastOf = async (type, country) => {
    const key = `${type} ${country}`;
    if (!past.has(key)) {
      await pause(2000);
      const notices = await ask({ query: `classification-cpv=${type} AND buyer-country=${country} AND notice-type IN (can-standard) AND publication-date>=today(-1095) SORT BY publication-date DESC`, fields: AWARD_FIELDS, limit: 100, scope: 'ALL' });
      const awards = notices.map(readAward).filter(Boolean);
      past.set(key, { winners: readWinners(notices), bids: usualBids(awards) }); found.awards.push(...awards);
    }
    return past.get(key);
  };
  // A question that fails ends the day, and keeps what was found before it.
  try {
    const details = new Map();
    if (fresh.length) { await pause(2000); for (const notice of await ask({ query: `publication-number IN (${fresh.map(tender => tender.number).join(' ')})`, fields: DETAIL_FIELDS, limit: fresh.length })) details.set(notice['publication-number'], readDetails(notice)); }
    for (const tender of fresh) { const { winners, bids } = await pastOf(tender.type, tender.country); found.tenders.push({ ...tender, details: details.get(tender.number) ?? null, usualBids: bids, winners: winners.slice(0, 12), status: 'open' }); }
    await pause(2000);
    const ending = (await ask({ query: renewalQuery(config), fields: AWARD_FIELDS, limit: 100, scope: 'ALL' })).map(readAward).filter(Boolean);
    found.awards.push(...ending);
    for (const award of ending.filter(item => item.ends && !Object.hasOwn(knownRenewals, item.number)).sort((a, b) => (a.bids ?? 99) - (b.bids ?? 99) || (b.value ?? 0) - (a.value ?? 0)).slice(0, config.tendersPerDay)) {
      const holders = new Set(award.winners.map(companyKey)); const { winners } = await pastOf(award.type, award.country);
      found.renewals.push({ ...award, page: noticePage(award.number), rivals: winners.filter(company => !holders.has(companyKey(company.name))).slice(0, 12), status: 'open' });
    }
  } catch (error) { found.problem = String(error?.message ?? error).slice(0, 120); }
  return found;
}

/** Contracts that end soon. Many public contracts are offered again when they end, but not all. */
export function renewalQuery(config) {
  const types = config.tenderTypes.filter(type => TYPE.test(type)); const countries = countriesOf(config);
  return [`classification-cpv IN (${types.join(' ')})`, 'notice-type IN (can-standard)', `contract-duration-end-date-lot>=today(${Math.floor(config.renewalFromDays)})`, `contract-duration-end-date-lot<=today(${Math.floor(config.renewalToDays)})`, ...(countries.length ? [`buyer-country IN (${countries.join(' ')})`] : [])].join(' AND ') + ' SORT BY publication-date DESC';
}

export const companyKey = name => String(name).toLowerCase().normalize('NFKD').replace(/\p{M}+/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const noticePage = number => `https://ted.europa.eu/en/notice/-/detail/${number}`;

export const daysLeft = (tender, now = Date.now()) => Math.floor((Date.parse(`${tender.deadline}T00:00:00Z`) - now) / DAY_MS);
export const money = tender => tender.value ? `${tender.currency} ${Math.round(tender.value).toLocaleString('en-US')}` : 'value not published';

export function tenderMessage(tender, company, senderName) {
  const won = company.wins === 1 ? 'a public contract of this kind' : `${company.wins} public contracts of this kind`;
  return [`Hi ${company.name} team,`, '', `The public record shows that you won ${won} in the last three years. A new one is open:`, '',
    tender.title, `Buyer: ${tender.buyer}`, `Size: ${money(tender)}`, `Bids close: ${tender.deadline}`, tender.page, '',
    'I can prepare the requirement checklist and a first draft of the bid from your public work, for you to correct and submit. Do you want to see the checklist first?', '', senderName].join('\n');
}

export function renewalMessage(renewal, company, senderName) {
  return [`Hi ${company.name} team,`, '', `A contract of the kind you have won before ends on ${renewal.ends}:`, '', renewal.title, `Buyer: ${renewal.buyer}`, `Now held by: ${renewal.winners.slice(0, 3).join(', ')}`,
    ...(renewal.bids ? [`Bids last time: ${renewal.bids}`] : []), ...(renewal.value ? [`Last value: ${money(renewal)}`] : []), renewal.page, '',
    'If the buyer offers it again, the time to bid is short. I can watch for it and send you the requirement checklist the day it appears. Do you want that?', '', senderName].join('\n');
}

/** Everything the notice says a bidder needs, and what only the documents can say. */
export function bidChecklist(tender) {
  const facts = tender.details; const line = text => `[ ] ${text}`;
  const part = (title, items) => items.length ? [title, ...items.map(line), ''] : [];
  return [`Bid checklist: ${tender.title}`, `Buyer: ${tender.buyer} (${tender.country})`, `Size: ${money(tender)}${facts?.duration ? `, for ${facts.duration}` : ''}`, `Bids close: ${tender.deadline}${facts?.time ? ` ${facts.time}` : ''}${facts && facts.lots > 1 ? `, ${facts.lots} lots; other lots may close later` : ''}`, `Notice: ${tender.page}`, '',
    ...part('FIRST: CAN YOU BID?', ['The company is allowed to bid from its country', 'It has done this kind of work and can prove it', ...(facts?.guarantee ? [`Money guarantee: ${facts.guarantee}`] : []), ...(facts?.framework ? ['This is a framework: winning a place does not promise any orders'] : [])]),
    ...part('MUST-HAVES IN THE NOTICE', facts?.mustHave ?? []), ...part('HOW BIDS ARE SCORED', facts?.scoring ?? []),
    ...part('TO PREPARE', [...(facts?.selfDeclaration ? ['The European self-declaration form (ESPD), signed by the company'] : []), `Every document from: ${tender.documents ?? 'the notice page'}`, facts?.submitAt ? `An account on the bid website: ${facts.submitAt}` : 'The place to send the bid, from the notice page', 'The price, approved by the company', 'A last check two days before the closing day']),
    ...part('ONLY IN THE DOCUMENTS', [...(facts?.mustHave?.length ? [] : ['The must-haves. The notice does not list them.']), ...(facts?.scoring?.length ? [] : ['The scoring. The notice does not list it.']), 'Page limits, forms to sign and the contract terms']),
    'Read from the official notice by a program. The documents decide, not this list.'].join('\n');
}

/** A task for Claude or another assistant, to continue with the real documents. */
export function bidTask(tender, company = null) {
  return [`Prepare a bid draft for this public contract.`, '', `Contract: ${tender.title}`, `Buyer: ${tender.buyer} (${tender.country})`, `Size: ${money(tender)}`, `Bids close: ${tender.deadline}`, `Notice: ${tender.page}`, `Documents: ${tender.documents ?? 'see the notice'}`,
    ...(company ? [`Company: ${company.name}${company.website ? `, ${company.website}` : ''}. Earlier contracts it won: ${company.proof.map(number => `https://ted.europa.eu/en/notice/-/detail/${number}`).join(' ')}`] : []), '', bidChecklist(tender), '',
    'Work in this order:', '1. Read the notice and every document that I attach. If one is missing, say which.', '2. List every requirement with its page: must-have, scored, and forms to sign.', '3. Say honestly if a company of this kind can meet the must-haves. If not, stop.',
    '4. Write the draft answer to each scored question, using only facts from the company\'s own website or from me.', '5. Mark every gap as [COMPANY MUST ANSWER]. Never invent a certificate, a reference, a price or a person.', '', 'The company itself checks, signs and submits the bid.'].join('\n');
}
