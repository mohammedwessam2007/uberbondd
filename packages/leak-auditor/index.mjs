#!/usr/bin/env node
// Checks a list of websites. It only reads, and only what robots.txt allows.
//   node leak-auditor.mjs sites.csv [--out results.csv] [--jobs 4] [--again 60]
// The first column of the list is the address. A problem counts only when two
// looks, at least --again minutes apart (never under 10), show the same problem
// on the same page. So run it, wait, and run it again.
//   results.csv          seen twice
//   results-waiting.csv  seen once, or the website could not be read
//   results.csv.state.json  what it remembers. Keep it.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { MIN_LOOK_GAP_MS, checkOnce, verifiedOnly } from '../../src/phone-engine.mjs';

const cell = value => `"${String(value ?? '').replace(/^([=+@-])/, "'$1").replaceAll('"', '""').replace(/\s+/g, ' ')}"`;
const stamp = at => Number.isFinite(at) ? new Date(at).toISOString() : '';
const save = (file, text) => { const temporary = `${file}.${process.pid}.tmp`; const handle = fs.openSync(temporary, 'w', 0o600); try { fs.writeFileSync(handle, text); fs.fsyncSync(handle); } finally { fs.closeSync(handle); } fs.renameSync(temporary, file); };
const table = (file, head, rows) => save(file, `${[head, ...rows].map(row => row.map(cell).join(',')).join('\n')}\n`);
export const waitingFile = out => `${out.replace(/\.csv$/i, '')}-waiting.csv`;

const hostsOf = list => [...new Set(fs.readFileSync(list, 'utf8').split(/\r?\n/).map(line => line.split(/[,;\t]/)[0].replace(/^\ufeff?"?|"$/g, '').trim()).filter(line => /\.[a-z]{2,}/i.test(line)).flatMap(line => { try { return [new URL(/^https?:/i.test(line) ? line : `https://${line}`).hostname.replace(/^www\./, '')]; } catch { return []; } }))];

/** The memory of earlier looks. A damaged one is kept aside, never thrown away. */
function openState(file, out, now, log) {
  const aside = path => { if (fs.existsSync(path)) fs.renameSync(path, `${path}.old-${now}`); };
  if (fs.existsSync(file)) {
    try { const state = JSON.parse(fs.readFileSync(file, 'utf8')); if (state?.hosts && typeof state.hosts === 'object' && Object.values(state.hosts).every(entry => Array.isArray(entry?.findings))) return state; } catch { /* kept below */ }
    aside(file); log(`The memory file was damaged. I kept it as ${file}.old-${now} and start again.`);
  }
  // A list without this memory was made from single looks. It is kept, not trusted.
  aside(out); return { version: 1, hosts: {} };
}

function write(out, state, now) {
  const all = Object.entries(state.hosts).flatMap(([website, entry]) => entry.findings.map(item => ({ ...item, website })));
  const verified = verifiedOnly(all, now); const sure = new Set(verified);
  table(out, ['website', 'problem', 'page', 'evidence', 'checks', 'first_look', 'second_look'], verified.map(item => [item.website, item.seen, item.page, item.evidence, item.checks, stamp(item.firstAt), stamp(item.secondAt)]));
  const unread = Object.entries(state.hosts).filter(([, entry]) => entry.unreadable).map(([website, entry]) => [website, `not read: ${entry.unreadable}`, '', '', '', '']);
  table(waitingFile(out), ['website', 'result', 'problem', 'page', 'checks', 'first_look'], [...all.filter(item => !sure.has(item)).map(item => [item.website, 'seen once', item.seen, item.page, item.checks, stamp(item.firstAt)]), ...unread]);
  return { verified: verified.length, waiting: all.length - verified.length, unreadable: unread.length };
}

/** One run: first looks for new websites, second looks for those that are due. */
export async function audit({ list, out = 'results.csv', jobs = 4, againMinutes = 60, check = checkOnce, now = () => Date.now(), log = () => {} }) {
  const gap = Math.max(MIN_LOOK_GAP_MS, (Number(againMinutes) || 60) * 60_000); const file = `${out}.state.json`; fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  const state = openState(file, out, now(), log); const count = { looked: 0, notYet: 0 };
  const due = hostsOf(list).filter(host => {
    const entry = Object.hasOwn(state.hosts, host) ? state.hosts[host] : null; if (!entry || entry.unreadable) return true;
    const open = entry.findings.filter(item => !(item.checks >= 2)); if (!open.length) return false;
    // A first look in the future means that the clock was wrong: look again.
    const ready = open.some(item => !(item.firstAt <= now()) || now() - item.firstAt >= gap); if (!ready) count.notYet += 1; return ready;
  });
  let next = 0; log(`${due.length} websites to look at.`);
  await Promise.all(Array.from({ length: Math.max(1, Math.min(8, Number(jobs) || 4)) }, async () => { while (next < due.length) {
    const host = due[next]; next += 1; const result = await check(host).catch(error => ({ readable: false, reason: String(error?.message ?? error).slice(0, 80) })); const at = now(); count.looked += 1;
    const entry = Object.hasOwn(state.hosts, host) ? state.hosts[host] : { findings: [] }; state.hosts[host] = entry;
    if (!result.readable) entry.unreadable = String(result.reason ?? 'UNREADABLE'); else {
      delete entry.unreadable;
      const found = new Map((result.problems ?? []).map(item => [`${item.id ?? `${item.problem}|${item.seen}`}|${item.page}`, item]));
      entry.findings = entry.findings.flatMap(old => {
        const again = found.delete(old.key); if (old.checks >= 2) return [old];
        if (!(old.firstAt <= at)) return again ? [{ ...old, firstAt: at }] : [];
        if (at - old.firstAt < gap) return [old];
        return again ? [{ ...old, checks: 2, secondAt: at }] : [];
      });
      for (const [key, item] of found) { entry.findings.push({ key, seen: item.seen, page: item.page, evidence: item.evidence, checks: 1, firstAt: at }); log(`${host}: ${item.seen} (seen once)`); }
    }
    save(file, `${JSON.stringify(state)}\n`);
  } }));
  save(file, `${JSON.stringify(state)}\n`); return { ...count, ...write(out, state, now()), againMinutes: gap / 60_000 };
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2); const option = (name, fallback) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : fallback; }; const list = args[0];
  if (!list || !fs.existsSync(list)) { console.error('Give me a list: node leak-auditor.mjs sites.csv'); process.exit(1); }
  const out = option('--out', 'results.csv'); const done = await audit({ list, out, jobs: option('--jobs', 4), againMinutes: option('--again', 60), log: text => console.log(text) });
  console.log(`${done.verified} problems were seen twice: ${out}\n${done.waiting} were seen once: ${waitingFile(out)}`);
  if (done.waiting) console.log(`Run me again in ${done.againMinutes} minutes or later for the second look.`);
  console.log('Open each page yourself before you write to anyone.');
}
