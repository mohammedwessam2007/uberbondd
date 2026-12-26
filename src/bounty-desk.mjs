// Finds programs that pay for security mistakes, and proves a finding before
// anyone reports it.
//
// It never touches a running system. It lists programs that invite this work,
// and tests happen on a copy of the code on your own computer, without
// internet. A finding without a proof cannot become a report here.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runAlone } from './bug-gym.mjs';

export const IMMUNEFI = 'https://immunefi.com/public-api/bounties.json'; const DAY_MS = 24 * 60 * 60 * 1000;

/** One program in plain facts, or null when it is closed to you. */
export function readProgram(item, now) {
  if (item.inviteOnly || item.isPaused || (item.endDate && Date.parse(item.endDate) < now) || Date.parse(item.launchDate) > now || !/^[a-z0-9-]{1,100}$/i.test(item.slug ?? '')) return null;
  const code = (item.assets ?? []).filter(asset => /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+/.test(asset.url ?? '')); const days = code.map(asset => Date.parse(asset.addedAt)).filter(Number.isFinite);
  return { name: String(item.project ?? '').slice(0, 80), slug: item.slug, max: Number(item.maxBounty) || 0, identityCheck: item.kyc === true, payToSubmit: (item.features ?? []).some(name => /pay to submit/i.test(name)), languages: (item.language ?? []).slice(0, 6), proofFor: item.pocPerTypeAndSeverity ?? [], repositories: [...new Set(code.map(asset => asset.url.split('/').slice(3, 5).join('/').replace(/\.git$/, '')))].slice(0, 20), newestCode: days.length ? Math.max(...days) : null, localOnly: /local-?\s?forks?/i.test(item.defaultProhibitedActivities ?? ''), page: `https://immunefi.com/bug-bounty/${item.slug}/` };
}
/** Programs whose code you can read, with the freshest code first. Fresh code was read by the fewest people. */
export function rankPrograms(items, { now = Date.now(), free = true, language = null } = {}) {
  return items.map(item => readProgram(item, now)).filter(item => item && item.repositories.length && (!free || !item.payToSubmit) && (!language || item.languages.some(name => name.toLowerCase() === language.toLowerCase())))
    .map(item => ({ ...item, daysOld: item.newestCode ? Math.floor((now - item.newestCode) / DAY_MS) : null })).sort((a, b) => Math.floor(Math.min(a.daysOld ?? 9999, 9999) / 30) - Math.floor(Math.min(b.daysOld ?? 9999, 9999) / 30) || b.max - a.max);
}

const inside = (root, file) => { const full = path.resolve(root, file); if (!full.startsWith(`${path.resolve(root)}${path.sep}`)) throw new Error('The proof must stay inside the folder'); return full; };
/**
 * A proof counts when it works three times on the original code and stops
 * working when only the mistake is repaired. A proof that also works on the
 * repaired code shows something else.
 */
export async function proveFinding({ original, repaired, proof, as, command, timeoutMs = 300_000 }) {
  if (!Array.isArray(command) || !command.length) throw new Error('Write the command that runs the proof');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'bounty-proof-')); const text = fs.readFileSync(proof); const runs = [];
  try {
    const attempt = async (from, name) => {
      const dir = path.join(work, name); fs.cpSync(from, dir, { recursive: true, filter: file => path.basename(file) !== '.git' }); const target = inside(dir, as); fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, text);
      const run = await runAlone(dir, command, { timeoutMs }); runs.push({ on: name.replace(/-\d$/, ''), code: run.code, late: run.late, offline: run.offline }); fs.rmSync(dir, { recursive: true, force: true }); return run;
    };
    const refuse = reason => ({ proved: false, reason, runs }); let last = null;
    for (let index = 1; index <= 3; index += 1) { last = await attempt(original, `original-${index}`); if (last.late) return refuse('The proof takes too long.'); if (last.code !== 0) return refuse(index === 1 ? 'The proof does not work on the original code.' : 'The proof does not work every time.'); }
    const fixed = await attempt(repaired, 'repaired-1'); if (fixed.late) return refuse('The proof takes too long on the repaired code.'); if (fixed.code === 0) return refuse('The proof also works on the repaired code, so it does not show this mistake.');
    return { proved: true, reason: null, runs, offline: runs.every(run => run.offline), command, proofSha256: crypto.createHash('sha256').update(text).digest('hex'), output: last.text.slice(-3000) };
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}
/** A draft for the program. It refuses without a proof and leaves the judgement to you. */
export function reportDraft({ program, title, receipt }) {
  if (receipt?.proved !== true || !/^[a-f0-9]{64}$/.test(receipt.proofSha256 ?? '')) throw new Error('There is no proof, so there is no report.');
  return [`# ${title}`, '', `Program: ${program.name}, ${program.page}`, '', '## What is wrong', '', '[WRITE THIS YOURSELF: file, function and line, and what the code does wrong]', '', '## What an attacker gains', '', '[WRITE THIS YOURSELF: choose one impact from the list of the program and show how the proof reaches it]', '', '## Proof', '', `Command: \`${receipt.command.join(' ')}\``, `File: SHA-256 \`${receipt.proofSha256}\``, 'It worked three times on the original code and failed on the repaired code. Everything ran on a local copy.', '', '```', receipt.output.trim().slice(-1500).replace(/```/g, "'''"), '```', '', '## Before you send it', '', '- [ ] The code is in the scope of the program today', '- [ ] It is not in the list of known mistakes or in an earlier audit', '- [ ] I understand the proof and can answer questions about it', '- [ ] I followed the rules of the program about tools and AI', ...(program.payToSubmit ? ['- [ ] This program can ask for money to send a report. I decided if it is worth it'] : []), ...(program.identityCheck ? ['- [ ] The program asks for my identity papers before it pays'] : [])].join('\n');
}
