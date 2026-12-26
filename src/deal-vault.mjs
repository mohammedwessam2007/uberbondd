// Reads the papers of a company that is for sale, on the client's own computer.
//
// It looks for clauses that can spoil a deal, measures how much depends on a
// few customers, and can make a copy without names for a stronger AI model.
// The copy is refused until nothing known is left in it and a person has
// looked at every other name-like word.
import crypto from 'node:crypto';
import { findClauses, sentences } from './clause-finder.mjs';

export const RED_FLAGS = Object.freeze([
  ['Sale of the company', /change (of|in) control|transfer of (a )?(majority|controlling)|sale of (all or )?substantially all/i, 'Can this customer or supplier leave or raise prices when the owner changes?'],
  ['Transfer needs a yes', /(not|neither party may|may not)[^.]{0,60}assign[^.]{0,120}(without|consent)|assign[^.]{0,80}prior written consent/i, 'In a purchase of assets every such contract needs a signature. Who will refuse?'],
  ['Only one partner allowed', /\bexclusiv(e|ity)\b/i, 'What may the company no longer do, and until when?'], ['Best price promise', /most[- ]favou?red|no less favou?rable (price|terms)|best price/i, 'Which prices cannot rise?'],
  ['Renews by itself', /automatic(ally)? renew|renew(s|ed)? automatically/i, 'When is the last day to stop it?'], ['May leave at any time', /terminat\w+[^.]{0,80}(for convenience|without cause|for any reason|at any time)/i, 'How much income can disappear with this notice?'],
  ['Liability without a limit', /unlimited liab|liability[^.]{0,60}(shall|is) not (be )?limited|without limit(ation)? (as to|of) (amount|liability)/i, 'What is the worst possible amount?'], ['Personal guarantee', /personal(ly)? guarant/i, 'Who replaces the guarantee after the sale?'],
  ['Court case', /\b(lawsuit|litigation|legal proceeding|arbitration (is )?pending|cease and desist|subpoena)\b/i, 'What can it cost, and who pays?'], ['Must buy a minimum', /minimum (purchase|commitment|volume|order)|take[- ]or[- ]pay/i, 'What must be paid even without need?'],
  ['May not compete', /non-?compet|shall not compete/i, 'Does it bind the company or the buyer too?'], ['Late or broken loan', /event of default|breach of (a )?covenant|forbearance/i, 'Did the bank agree in writing to wait?'], ['Rights to the product', /(retains?|own(s|ership)?)[^.]{0,60}(intellectual property|source code|work product)/i, 'Does the company really own what it sells?']
]);
export function redFlags(papers) {
  return papers.flatMap(paper => { const list = sentences(paper.pages); return RED_FLAGS.flatMap(([title, pattern, question]) => findClauses(list, pattern).slice(0, 5).map(hit => ({ title, question, paper: paper.name, ...hit }))); });
}
/** How much of the income hangs on a few customers. */
export function concentration(rows, { today = new Date() } = {}) {
  const list = rows.map(row => ({ name: String(row.name).trim(), amount: Number(row.amount), ends: row.ends && Number.isFinite(Date.parse(row.ends)) ? Date.parse(row.ends) : null })); if (!list.length || list.some(row => !row.name || !Number.isFinite(row.amount) || row.amount < 0)) throw new Error('Every customer needs a name and an amount of zero or more.');
  const merged = new Map(); for (const row of list) { const key = row.name.toLowerCase(); const old = merged.get(key); merged.set(key, old ? { ...old, amount: old.amount + row.amount } : row); } const all = [...merged.values()].sort((a, b) => b.amount - a.amount); const total = all.reduce((sum, row) => sum + row.amount, 0); if (!total) throw new Error('The income is zero.');
  const part = amount => Math.round(amount / total * 1000) / 10; const year = today.getTime() + 365 * 86_400_000;
  return { customers: all.length, total, first: part(all[0].amount), firstFive: part(all.slice(0, 5).reduce((sum, row) => sum + row.amount, 0)), endsWithinYear: part(list.filter(row => row.ends !== null && row.ends <= year).reduce((sum, row) => sum + row.amount, 0)), noEndDate: list.filter(row => row.ends === null).length };
}

const SUFFIX = 'Inc|LLC|L\\.L\\.C|Ltd|Limited|Corp|Corporation|Company|Co|GmbH|AG|S\\.A|SA|SAS|SARL|B\\.V|BV|N\\.V|NV|PLC|LLP|LP|S\\.r\\.l|SRL|SpA|S\\.p\\.A|AB|Oy|ApS|A\\/S|Pty';
const CAPITAL = "\\p{Lu}[\\p{L}\\p{N}&'’.-]*"; const NAME = `${CAPITAL}(?:[ ,]+(?:(?:and|of|the|&) )?${CAPITAL}){0,5}?`;
const KINDS = [['MAIL', /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.\p{L}{2,}/giu], ['WEB', /\b(?:https?:\/\/|www\.)[^\s<>()"]+/gi], ['ACCOUNT', /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g], ['ID', /\b\d{3}-\d{2}-\d{4}\b|\b\d{2}-\d{7}\b/g], ['PHONE', /(?<![\d.])(?:\+\d{1,3}[ .-]?(?:\(\d{1,4}\)[ .-]?)?\d{2,4}(?:[ .-]?\d{2,4}){1,4}|\(\d{2,4}\)[ .-]?\d{2,4}(?:[ .-]\d{2,4}){1,3}|(?!(?:19|20)\d{2}-\d{2}-\d{2}\b)\d{2,4}(?:[ .-]\d{2,4}){2,4})(?![\d.]\d|\d)/g], ['NUMBER', /\b\d{8,20}\b/g],
  ['COMPANY', new RegExp(`${NAME}[ ,]+(?:${SUFFIX})\\b\\.?`, 'gu')], ['PERSON', new RegExp(`(?<=\\b(?:Mr|Mrs|Ms|Dr|Prof)\\.? )${CAPITAL}(?: ${CAPITAL}){0,2}|(?<=\\b(?:By|Name|Signed|Attn|Attention|Contact): ?)${CAPITAL}(?: ${CAPITAL}){1,3}`, 'gu')], ['PLACE', /\b\d{1,5} (?:[NSEW]\.? )?(?:\p{Lu}[\p{L}'’]+ ){1,4}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Way|Court|Ct|Place|Pl|Highway|Hwy)\b\.?/gu]];
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); const loose = text => new RegExp(`(?<![\\p{L}\\p{N}])${escape(text).replace(/(?:\\?[ ])+/g, '\\s+')}(?![\\p{L}\\p{N}])`, 'giu');
/** Replace names by marks such as [COMPANY-1]. The same name gets the same mark in every paper. */
export function seal(papers, { names = [] } = {}) {
  const marks = new Map(); const counts = {}; const tidy = value => value.replace(/\s+/g, ' ').trim();
  const mark = (kind, value) => { const text = tidy(value); const key = text.toLowerCase(); if (!marks.has(key)) { counts[kind] = (counts[kind] ?? 0) + 1; marks.set(key, { mark: `[${kind}-${counts[kind]}]`, value: text }); } return marks.get(key).mark; };
  if (papers.some(paper => paper.pages.some(page => /\[[A-Z]+-\d+\]/.test(page)))) throw new Error('The papers already hold marks such as [NAME-1].');
  for (const name of names.map(tidy).filter(name => name.length > 1)) mark('NAME', name);
  for (const paper of papers) for (const page of paper.pages) for (const [kind, pattern] of KINDS) for (const match of page.matchAll(pattern)) { const value = tidy(match[0]).replace(/^(?:The|This|Between|And|By|To|From) /, ''); mark(kind, value); if (kind === 'COMPANY') { const short = value.replace(new RegExp(`[ ,]+(?:${SUFFIX})\\.?$`, 'u'), ''); if (short.length > 3 && short !== value && !COMMON.has(short.toLowerCase())) { mark('COMPANY', short); const words = short.split(' '); for (let size = words.length - 1; size >= 2; size -= 1) { const start = words.slice(0, size).join(' '); if (/\p{Lu}[\p{L}\p{N}&'’.-]*$/u.test(start)) mark('COMPANY', start); } } } }
  const order = [...marks.values()].sort((a, b) => b.value.length - a.value.length); const sealed = papers.map((paper, index) => ({ name: `paper-${index + 1}`, pages: paper.pages.map(page => { let text = page; for (const item of order) text = text.replace(loose(item.value), item.mark); return text; }) }));
  return { sealed, key: Object.fromEntries(order.map(item => [item.mark, item.value])), papers: papers.map((paper, index) => [`paper-${index + 1}`, paper.name]) };
}
const COMMON = new Set('the company seller buyer party parties agreement purchaser vendor customer supplier lender borrower tenant landlord licensee licensor contractor client'.split(' '));
const ORDINARY = new Set('The This That These Those If In On At By For From To And Or But Any All Each No Not Upon Unless Until When Where While With Without Such Section Article Exhibit Schedule Agreement Party Parties Company Seller Buyer Customer Supplier Landlord Tenant Term Effective Date Notice Either Neither Except Subject Provided January February March April May June July August September October November December Monday Tuesday Wednesday Thursday Friday Saturday Sunday It Its Is As An A We You Your Our'.split(' '));
/** What could still give a name away. Known values must be gone; other capital words need a person. */
export function leakCheck(sealed, key) {
  const text = sealed.flatMap(paper => paper.pages).join('\n'); const plain = text.replace(/\[[A-Z]+-\d+\]/g, ' '); const known = Object.entries(key).filter(([, value]) => loose(value).test(plain)).map(([mark]) => mark); const shapes = KINDS.filter(([kind, pattern]) => !['COMPANY', 'PERSON', 'PLACE'].includes(kind) && plain.match(pattern)).map(([kind]) => kind);
  const words = new Set(); for (const match of plain.matchAll(/\p{Lu}[\p{L}'’-]+/gu)) if (!ORDINARY.has(match[0]) && !ORDINARY.has(match[0][0] + match[0].slice(1).toLowerCase())) words.add(match[0]); for (const match of plain.matchAll(/\+?\(?\d[\d ().-]{5,}\d/g)) if (match[0].replace(/\D/g, '').length >= 7 && !/^(?:19|20)\d{2}-\d{2}-\d{2}$/.test(match[0].trim())) words.add(match[0].trim()); const review = [...words].sort();
  return { known, shapes, review, fingerprint: crypto.createHash('sha256').update(text).digest('hex') };
}
/** The copy leaves only when the check is clean and a person read this exact copy. */
export function release(sealed, key, readFingerprint) {
  const check = leakCheck(sealed, key); if (check.known.length || check.shapes.length) throw new Error(`Still inside: ${[...check.known, ...check.shapes].join(', ')}`); if (readFingerprint !== check.fingerprint) throw new Error('Read the words to review first, then release this exact copy.');
  return sealed.map(paper => `=== ${paper.name} ===\n${paper.pages.map((page, index) => `--- page ${index + 1} ---\n${page}`).join('\n')}`).join('\n\n');
}
/** Put the names back into an answer, on your own computer. */
export const unseal = (text, key) => text.replace(/\[[A-Z]+-\d+\]/g, mark => Object.hasOwn(key, mark) ? key[mark] : mark);
export function dealReport({ papers, flags, customers = null }) {
  const scans = papers.filter(paper => paper.scans?.length); const byTitle = Map.groupBy(flags, flag => flag.title);
  return ['# First look at the papers', '', `${papers.length} papers, ${papers.reduce((sum, paper) => sum + paper.pages.length, 0)} pages. Found by word patterns, so a clause in unusual words can be missing.`, '', ...(scans.length ? ['**Not read, because these pages are pictures:**', '', ...scans.map(paper => `- ${paper.name}: page ${paper.scans.join(', ')}`), ''] : []),
    ...(customers ? ['## Customers', '', `The largest customer brings ${customers.first}% of the income, the first five ${customers.firstFive}%. Contracts with ${customers.endsWithinYear}% of the income end within a year. ${customers.noEndDate} have no end date in the list.`, ''] : []),
    ...[...byTitle].flatMap(([title, hits]) => [`## ${title}`, '', `**Ask:** ${hits[0].question}`, '', ...hits.map(hit => `- ${hit.paper}, page ${hit.page}: “${hit.quote}”`), '']), 'A lawyer must judge these clauses. This is a reading help and no legal advice.'].join('\n');
}
