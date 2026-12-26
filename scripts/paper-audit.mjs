#!/usr/bin/env node
// Checks cost bills against leases, and reads the papers of a company for sale.
//   lease-read LEASE.pdf              writes terms.json and an example bill.json
//   lease-check terms.json bill.json  writes report.md
//   deal FOLDER [--customers FILE]    writes first-look.md
//   seal FOLDER [--names FILE]        writes sealed.json and key.json, and lists words to review
//   release sealed.json key.json FINGERPRINT   writes copy.txt
//   open ANSWER key.json              prints the answer with the names
// Everything happens on this computer. Nothing is sent.
import fs from 'node:fs';
import path from 'node:path';
import { readPaper } from '../src/clause-finder.mjs';
import { checkBill, leaseReport, readLease } from '../src/lease-audit.mjs';
import { concentration, dealReport, leakCheck, redFlags, release, seal, unseal } from '../src/deal-vault.mjs';

const [action, ...args] = process.argv.slice(2); const option = name => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : null; };
const write = (name, value) => { if (fs.existsSync(name)) throw new Error(`${name} exists already. Move it first.`); fs.writeFileSync(name, typeof value === 'string' ? value : JSON.stringify(value, null, 2), { mode: 0o600 }); console.log(`Wrote ${name}`); }; const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const folder = dir => { const files = fs.readdirSync(dir).filter(name => /\.(pdf|txt)$/i.test(name)).sort(); if (!files.length) throw new Error('No .pdf or .txt file in this folder.'); const other = fs.readdirSync(dir).filter(name => !files.includes(name)); if (other.length) console.log(`Not read: ${other.join(', ')}`); return files.map(name => readPaper(path.join(dir, name))); };
const table = file => { const [head, ...rows] = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/).map(line => [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)].slice(0, -1).map(match => match[1].replace(/^"|"$/g, '').replaceAll('""', '"').trim())); const names = head.map(name => name.toLowerCase()); return rows.map(row => Object.fromEntries(names.map((name, index) => [name, row[index] ?? '']))); };
try {
  if (action === 'lease-read') { const paper = readPaper(args[0]); if (paper.scans.length) console.log(`These pages are pictures and were not read: ${paper.scans.join(', ')}`); write('terms.json', readLease(paper.pages)); if (!fs.existsSync('bill.json')) write('bill.json', { year: 2025, received: '2026-04-01', sharePercent: 0, tenantBilled: 0, adminFee: 0, lastYearControllable: null, lines: [{ name: 'Snow removal', amount: 0, controllable: true }] }); console.log('Read every quote in terms.json, correct it, and set confirmed to true.'); }
  else if (action === 'lease-check') { const result = checkBill(json(args[0]), json(args[1])); write('report.md', leaseReport(result)); console.log(result.over ? `Looks $${(result.over / 100).toFixed(2)} too high.` : 'Nothing above the lease.'); }
  else if (action === 'deal') { const papers = folder(args[0]); const customers = option('--customers') ? concentration(table(option('--customers'))) : null; write('first-look.md', dealReport({ papers, flags: redFlags(papers), customers })); }
  else if (action === 'seal') { const names = option('--names') ? fs.readFileSync(option('--names'), 'utf8').split(/\r?\n/).filter(Boolean) : []; const papers = folder(args[0]); if (papers.some(paper => paper.scans.length)) console.log('Some pages are pictures. Their text is not in the copy.'); const result = seal(papers, { names }); write('sealed.json', result.sealed); write('key.json', result.key); const check = leakCheck(result.sealed, result.key); console.log(`${Object.keys(result.key).length} names replaced.${check.shapes.length ? ` Still looks private: ${check.shapes.join(', ')}.` : ''}\nRead these words. Put every name among them into a file and run seal again with --names:\n\n${check.review.join(', ')}\n\nWhen no name is left: release sealed.json key.json ${check.fingerprint}`); }
  else if (action === 'release') write('copy.txt', release(json(args[0]), json(args[1]), args[2])); else if (action === 'open') console.log(unseal(fs.readFileSync(args[0], 'utf8'), json(args[1]))); else { console.log('Use: lease-read, lease-check, deal, seal, release or open.'); process.exitCode = 2; }
} catch (error) { console.error(error.message); process.exitCode = 1; }
