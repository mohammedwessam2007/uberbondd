// The bounty desk: no proof, no report. All programs here are made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { proveFinding, rankPrograms, readProgram, reportDraft } from '../src/bounty-desk.mjs';

const NOW = Date.parse('2026-12-26T00:00:00Z'); const item = extra => ({ project: 'Sample', slug: 'sample', maxBounty: 5000, kyc: false, inviteOnly: false, isPaused: false, launchDate: '2026-01-01', features: [], language: ['Solidity'], assets: [{ url: 'https://github.com/sample/code/tree/main/src', addedAt: '2026-12-01T00:00:00Z' }], ...extra });
const make = files => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bounty-test-')); for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text); return dir; };
const original = make({ 'pay.mjs': 'export const pay = (has, wants) => has - wants;\n' }); const repaired = make({ 'pay.mjs': 'export const pay = (has, wants) => { if (wants > has) throw new Error("no"); return has - wants; };\n' });
const prove = (text, more = {}) => { const dir = make({ 'proof.mjs': text }); return proveFinding({ original, repaired, proof: path.join(dir, 'proof.mjs'), as: 'proof.mjs', command: ['node', 'proof.mjs'], ...more }); };

test('only open programs with readable code are listed, and a fee for a report is visible', () => {
  assert.equal(readProgram(item(), NOW).repositories[0], 'sample/code'); for (const extra of [{ inviteOnly: true }, { isPaused: true }, { endDate: '2026-02-01' }, { launchDate: '2027-02-01' }, { slug: '../x' }]) assert.equal(readProgram(item(extra), NOW), null);
  const fee = item({ slug: 'fee', features: ['Pay to Submit'] }); const old = item({ slug: 'old', maxBounty: 9e6, assets: [{ url: 'https://github.com/a/b', addedAt: '2024-01-01' }] }); const closed = item({ slug: 'closed-code', assets: [{ url: 'https://sample.example' }] });
  assert.deepEqual(rankPrograms([old, fee, closed, item()], { now: NOW }).map(program => program.slug), ['sample', 'old']); assert.equal(rankPrograms([fee], { now: NOW, free: false })[0].payToSubmit, true); assert.equal(rankPrograms([item()], { now: NOW, language: 'Rust' }).length, 0);
});

test('a proof must fail when only the mistake is repaired', async () => {
  const counter = path.join(make({}), 'count'); const real = "import { pay } from './pay.mjs'; process.exit(pay(1, 5) < 0 ? 0 : 1);\n"; const [good, always, never, sometimes] = await Promise.all([prove(real), prove('process.exit(0);'), prove('process.exit(1);'), prove(`import fs from 'node:fs'; fs.appendFileSync(${JSON.stringify(counter)}, 'x'); process.exit(fs.statSync(${JSON.stringify(counter)}).size === 2 ? 1 : 0);`)]);
  assert.equal(good.proved, true); assert.equal(good.runs.length, 4); assert.match(always.reason, /also works on the repaired code/); assert.match(never.reason, /does not work on the original/); assert.match(sometimes.reason, /not work every time/);
  assert.match((await prove('setTimeout(() => {}, 60000);', { timeoutMs: 700 })).reason, /too long/); await assert.rejects(prove(real, { as: '../out.mjs' }), /inside the folder/); assert.equal(fs.existsSync(path.join(original, 'proof.mjs')), false, 'your copy stays clean');
  const program = readProgram(item({ kyc: true, features: ['Pay to Submit'] }), NOW); const text = reportDraft({ program, title: 'Balance below zero', receipt: good }); assert.match(text, /WRITE THIS YOURSELF[\s\S]*ask for money to send[\s\S]*identity papers/);
  assert.throws(() => reportDraft({ program, title: 'x', receipt: always }), /no proof/); assert.throws(() => reportDraft({ program, title: 'x', receipt: { proved: true } }), /no proof/);
});
