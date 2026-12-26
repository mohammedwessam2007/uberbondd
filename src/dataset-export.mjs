// Turns the public contract data into files that a data buyer can test: who won
// what, how many companies bid, and which contracts end soon.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { companyKey } from './tender-engine.mjs';

export const COLUMNS = Object.freeze([
  ['notice', 'TED notice number, the key together with winner_position'], ['published', 'Day of publication'], ['type', 'Contract type, 8-digit CPV number'], ['country', 'Country of the buyer, ISO 3166 alpha-3'], ['buyer', 'Public buyer as published'], ['buyer_key', 'Buyer name without capitals, accents and dots'], ['winner_position', 'Place in the list of winners, from 1'], ['winner', 'Winner as published'], ['winner_key', 'Winner name without capitals, accents and dots. Not a company number.'], ['bids', 'Number of bids. Empty when the notice gives none or several'], ['value', 'Contract value. Empty when the notice gives none or several'], ['currency', 'Currency of the value'], ['ends', 'First day on which a part of the contract ends'], ['title', 'Title'], ['source', 'Address of the official notice']
]);
export function rowsOf(graph) {
  return Object.values(graph.awards).sort((a, b) => a.day.localeCompare(b.day) || a.number.localeCompare(b.number)).flatMap(award => award.winners.map((winner, index) => ({ notice: award.number, published: award.day, type: award.type, country: award.country, buyer: award.buyer, buyer_key: companyKey(award.buyer), winner_position: index + 1, winner, winner_key: companyKey(winner), bids: award.bids, value: award.value ?? null, currency: award.currency ?? null, ends: award.ends, title: award.title, source: `https://ted.europa.eu/en/notice/-/detail/${award.number}` })));
}
/** One cell. A text that a spreadsheet would run as a formula gets a quote mark in front. */
export function cell(value) {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
/** Problems that a buyer would find. An export with any of them is refused. */
export function checkRows(rows) {
  const wrong = []; const keys = new Set();
  for (const row of rows) {
    const key = `${row.notice}/${row.winner_position}`; if (keys.has(key)) wrong.push(`${key} appears twice`); keys.add(key);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.published)) wrong.push(`${key} has no day`); if (!row.winner_key || !row.buyer_key) wrong.push(`${key} has no name`);
    if (row.bids !== null && !(Number.isInteger(row.bids) && row.bids > 0)) wrong.push(`${key} has a wrong number of bids`); if ((row.value === null) !== (row.currency === null)) wrong.push(`${key} has a value without a currency`);
  }
  return wrong;
}
/** Write the files. Returns the facts about them. */
export function exportDataset(engine, folder, now = Date.now()) {
  const all = rowsOf(engine.graph); const left = all.filter(row => !row.buyer_key || !row.winner_key || !/^\d{4}-\d{2}-\d{2}$/.test(row.published)).length;
  const rows = all.filter(row => row.buyer_key && row.winner_key && /^\d{4}-\d{2}-\d{2}$/.test(row.published)).map(row => row.value === null || row.currency === null ? { ...row, value: null, currency: null } : row);
  if (!rows.length) throw new Error('There is no contract data yet. Run the engine once first.');
  const wrong = checkRows(rows); if (wrong.length) throw new Error(`The data has mistakes: ${wrong.slice(0, 3).join('; ')}`);
  fs.mkdirSync(folder, { recursive: true }); const names = COLUMNS.map(([name]) => name);
  const files = { 'awards.csv': `${names.join(',')}\n${rows.map(row => names.map(name => cell(row[name])).join(',')).join('\n')}\n`, 'awards.jsonl': `${rows.map(row => JSON.stringify(row)).join('\n')}\n` };
  const filled = name => Math.round(rows.filter(row => row[name] !== null && row[name] !== '').length / rows.length * 100);
  const facts = { made: new Date(now).toISOString(), rows: rows.length, notices: new Set(rows.map(row => row.notice)).size, left_out: left, from: rows[0].published, to: rows.at(-1).published, countries: [...new Set(rows.map(row => row.country))].sort(), filled_percent: { bids: filled('bids'), value: filled('value'), ends: filled('ends') }, columns: Object.fromEntries(COLUMNS), files: Object.fromEntries(Object.entries(files).map(([name, text]) => [name, { bytes: Buffer.byteLength(text), sha256: crypto.createHash('sha256').update(text).digest('hex') }])),
    limits: ['Not every contract in Europe: only the types and countries that this engine asked for.', 'Company names are cleaned but not matched to company numbers.', 'A notice can be corrected later by its buyer.'], source: 'TED, Tenders Electronic Daily, © European Union. Reuse is allowed. The European Union does not endorse this file.' };
  for (const [name, text] of Object.entries({ ...files, 'about.json': `${JSON.stringify(facts, null, 1)}\n` })) fs.writeFileSync(path.join(folder, name), text, { mode: 0o600 });
  return facts;
}
