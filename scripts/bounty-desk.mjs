#!/usr/bin/env node
// Security programs that pay, and the proof before a report.
//   list  [--language Solidity] [--with-fee]
//   prove --original DIR --repaired DIR --proof FILE --as PATH [--program SLUG --title TEXT] -- COMMAND
import fs from 'node:fs';
import { IMMUNEFI, proveFinding, rankPrograms, readProgram, reportDraft } from '../src/bounty-desk.mjs';

const all = process.argv.slice(2); const split = all.indexOf('--'); const args = split < 0 ? all : all.slice(0, split); const command = split < 0 ? [] : all.slice(split + 1);
const option = name => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : null; };
const programs = async () => { const response = await fetch(IMMUNEFI, { headers: { accept: 'application/json', 'user-agent': 'UberBondBountyDesk/1.0' }, signal: AbortSignal.timeout(30_000) }); if (!response.ok) throw new Error(`Immunefi answered ${response.status}`); return response.json(); };
try {
  if (args[0] === 'list') {
    const list = rankPrograms(await programs(), { free: !args.includes('--with-fee'), language: option('--language') });
    console.log(`${list.length} programs whose code you can read${args.includes('--with-fee') ? '' : ' and that name no fee for a report'}. Freshest code first.\n`);
    for (const item of list.slice(0, 20)) console.log(`${item.name}: up to $${item.max.toLocaleString('en-US')}, newest code ${item.daysOld} days old, ${item.languages.join(', ') || 'language not given'}${item.identityCheck ? ', identity check' : ''}\n  ${item.page}`);
  } else if (args[0] === 'prove') {
    const receipt = await proveFinding({ original: option('--original'), repaired: option('--repaired'), proof: option('--proof'), as: option('--as'), command });
    if (!receipt.proved) { console.log(`Not proved. ${receipt.reason}`); process.exitCode = 2; } else if (option('--program')) { const found = (await programs()).find(item => item.slug === option('--program')); const program = found && readProgram(found, Date.now()); if (!program) throw new Error('This program is not open.'); fs.writeFileSync('report.md', reportDraft({ program, title: option('--title') ?? 'Finding', receipt })); console.log('Proved. The draft is in report.md.'); } else console.log(JSON.stringify({ ...receipt, output: undefined }, null, 1));
  } else console.log('Use: list, or prove. Work only on code that a program lists, on your own copy.');
} catch (error) { console.error(error.message); process.exitCode = 1; }
