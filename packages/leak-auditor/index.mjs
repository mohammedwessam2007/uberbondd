#!/usr/bin/env node
// Checks a list of websites. It only reads, and only what robots.txt allows.
//   node leak-auditor.mjs sites.csv [--out results.csv] [--jobs 4]
// The first column of the list is the address. Run it again to go on.
import fs from 'node:fs';
import { checkOnce } from '../../src/phone-engine.mjs';

const args = process.argv.slice(2); const option = (name, fallback) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : fallback; }; const list = args[0]; if (!list || !fs.existsSync(list)) { console.error('Give me a list: node leak-auditor.mjs sites.csv'); process.exit(1); }
const out = option('--out', 'results.csv'); const jobs = Math.max(1, Math.min(8, Number(option('--jobs', 4)) || 4)); const cell = value => `"${String(value ?? '').replace(/^([=+@-])/, "'$1").replaceAll('"', '""').replace(/\s+/g, ' ')}"`;
const done = new Set(fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').slice(1).map(line => line.split('","')[0].replace(/^"/, '')) : []); if (!fs.existsSync(out)) fs.writeFileSync(out, '"website","result","problem","page","evidence"\n');
const hosts = [...new Set(fs.readFileSync(list, 'utf8').split(/\r?\n/).map(line => line.split(/[,;\t]/)[0].replace(/^\ufeff?"?|"$/g, '').trim()).filter(line => /\.[a-z]{2,}/i.test(line)).flatMap(line => { try { return [new URL(/^https?:/i.test(line) ? line : `https://${line}`).hostname.replace(/^www\./, '')]; } catch { return []; } }))].filter(host => !done.has(host));
let next = 0; let found = 0; let read = 0; console.log(`${hosts.length} websites to check.`);
await Promise.all(Array.from({ length: jobs }, async () => { while (next < hosts.length) {
  const host = hosts[next]; next += 1; const result = await checkOnce(host).catch(error => ({ readable: false, reason: String(error.message).slice(0, 80) })); if (result.readable) read += 1; const problems = result.problems ?? [];
  if (problems.length) { found += 1; console.log(`${host}: ${problems[0].seen}`); }
  const rows = problems.length ? problems.map(item => [host, 'problem', item.seen, item.page, item.evidence]) : [[host, result.readable ? 'fine' : `not read: ${result.reason}`, '', '', '']]; fs.appendFileSync(out, `${rows.map(row => row.map(cell).join(',')).join('\n')}\n`);
} }));
console.log(`Read ${read} of ${hosts.length}. ${found} have a problem. Open each one yourself before you write to anyone.\n${out}`);
