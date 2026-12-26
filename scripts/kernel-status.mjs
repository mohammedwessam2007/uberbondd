#!/usr/bin/env node
// One short daily report of what each money line did.
//   node scripts/kernel-status.mjs [--folder F] [--spend POD CENTS NOTE]
//   node scripts/kernel-status.mjs --sent example.com      you wrote to this website owner
//   node scripts/kernel-status.mjs --answer example.com yes      or no, paid, stop
// The folder is private and outside any git repository. It holds
// targets-monetizable.json, sent.json, results.csv, leak-sent.json and sales.json.
import os from 'node:os';
import path from 'node:path';
import { formatReport, kernelReport, noteWebsite, recordSpend } from '../src/economic-kernel.mjs';

const args = process.argv.slice(2); const take = (name, count) => { const at = args.indexOf(name); return at < 0 ? null : args.splice(at, count + 1).slice(1); };
try {
  const folder = path.resolve(take('--folder', 1)?.[0] ?? path.join(os.homedir(), 'uberbond-kernel'));
  const sent = take('--sent', 1); if (sent) noteWebsite(folder, sent[0] ?? ''); const answer = take('--answer', 2); if (answer) noteWebsite(folder, answer[0] ?? '', answer[1] ?? '?');
  const at = args.indexOf('--spend'); const spend = at < 0 ? null : args.splice(at).slice(1);
  if (args.length) throw new Error(`I do not know "${args[0]}". Use: [--folder F] [--sent WEBSITE] [--answer WEBSITE yes|no|paid|stop] [--spend POD CENTS NOTE]`);
  const warnings = spend ? recordSpend(folder, spend[0], /^\d+$/.test(spend[1] ?? '') ? Number(spend[1]) : NaN, spend.slice(2).join(' ')) : [];
  const report = kernelReport(folder); console.log(formatReport({ ...report, warnings: [...warnings, ...report.warnings] }));
} catch (error) { console.error(error.message); process.exit(1); }
