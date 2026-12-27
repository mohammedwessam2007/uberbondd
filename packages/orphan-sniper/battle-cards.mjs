#!/usr/bin/env node
// Makes the letters, the send page and the small private zip.
//   node battle-cards.mjs --folder F [--sender "Your Name"]
// It needs F/cards.json (the checked facts, written by hand), F/targets-monetizable.json,
// F/crx-work/<folder>/proof.log and F/ready-patches/<folder>/{fix.diff,verify.log}.
// A card without both proofs stops everything. It sends nothing.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { cardProblems, cardsMarkdown, handoff, patchLetter, sendPack, shopFor } from '../../src/battle-cards.mjs';
import { assertPrivateFolder } from '../../src/phone-engine.mjs';

const option = (name, fallback) => { const at = process.argv.indexOf(name); return at > 0 ? process.argv[at + 1] ?? fallback : fallback; };
const folder = path.resolve(option('--folder', 'orphan-sniper-data')); const sender = option('--sender', 'Mohamed'); assertPrivateFolder(folder);
const read = name => fs.readFileSync(path.join(folder, name), 'utf8'); const write = (name, text) => fs.writeFileSync(path.join(folder, name), text, { mode: 0o600 });
const targets = [...JSON.parse(read('targets-monetizable.json'))];

// The hand-written facts come first, so that a card can never claim its own proof.
const cards = JSON.parse(read('cards.json')).map((facts, index) => {
  const work = `crx-work/${facts.folder}`; const ready = `ready-patches/${facts.folder}`; const id = JSON.parse(read(`${work}/target.json`)).slug; const row = targets.find(item => item.slug === id); if (!row) throw new Error(`${facts.folder} is not on the shortlist.`);
  const diff = read(`${ready}/fix.diff`); const lines = diff.split('\n'); const files = lines.filter(line => line.startsWith('+++ b/')).map(line => line.slice(6)); const { version } = JSON.parse(read(`${work}/original/manifest.json`)); const sum = crypto.createHash('sha256').update(fs.readFileSync(path.join(folder, work, 'package.crx'))).digest('hex'); const proof = read(`${work}/proof.log`); const verify = read(`${ready}/verify.log`);
  const card = { ...facts, rank: index + 1, slug: id, name: row.name, author: row.author, email: row.email, page: row.page, installs: row.installs, rating: row.rating, votes: row.votes, updated: row.updated, days: row.days, version, package: sum, files, added: lines.filter(line => /^\+(?!\+\+ b\/)/.test(line)).length, removed: lines.filter(line => /^-(?!-- a\/)/.test(line)).length, proof: `${work}/proof.log`, patch: `${ready}/fix.diff`, verify: `${ready}/verify.log`, runtimeVerified: proof.includes(sum) && /^result: BUG$/m.test(proof), patchVerified: verify.includes(sum) && verify.trimEnd().endsWith('BEFORE=BUG_REPRODUCED -> AFTER=FIXED') };
  card.shop = shopFor(card); card.letter = patchLetter(card, sender); return card;
});
const wrong = cards.flatMap(card => cardProblems(card).map(text => `${card.name}: ${text}`)); if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }

write('top15-battle-cards.json', JSON.stringify(cards, null, 1)); write('top15-battle-cards.md', cardsMarkdown(cards)); write('send-pack.html', sendPack(cards)); for (const card of cards) write(`ready-patches/${card.folder}/HANDOFF.md`, handoff(card));
// The same letter in the list that the phone and the ledger read. The others wait for a proven fault.
const letters = new Map(cards.map(card => [card.slug, card.letter])); for (const name of ['targets-monetizable.json', 'targets.json']) write(name, JSON.stringify(targets.map(row => ({ ...row, subject: letters.get(row.slug)?.subject ?? null, message: letters.get(row.slug)?.body ?? null, ...(letters.has(row.slug) ? {} : { waitsFor: 'a proven fault' }) })), null, 1));
write('README.txt', `Open send-pack.html on the phone. The letters are also in top15-battle-cards.md.\nready-patches/<name>/fix.diff is what you send when an owner says yes. proof.log and verify.log show the tests.\nPrivate: it has email addresses of developers. Do not put it online.\n`);
// What the live servers answered, and long runs, where a card has them.
const live = card => { const place = `crx-work/${card.folder}/live`; return fs.existsSync(path.join(folder, place)) ? fs.readdirSync(path.join(folder, place)).filter(name => name.endsWith('.txt')).map(name => `${place}/${name}`) : []; };
const zip = path.join(folder, 'private-handoff-ready.zip'); fs.rmSync(zip, { force: true });
execFileSync('zip', ['-q', '-X', zip, 'README.txt', 'send-pack.html', 'top15-battle-cards.json', 'top15-battle-cards.md', 'targets-monetizable.csv', ...cards.flatMap(card => [`${path.dirname(card.patch)}/fix.diff`, `${path.dirname(card.patch)}/HANDOFF.md`, card.verify, card.proof, ...live(card)])], { cwd: folder });
console.log(`${cards.length} letters, longest ${Math.max(...cards.map(card => card.letter.body.split(/\s+/).length))} words. Zip: ${Math.round(fs.statSync(zip).size / 1024)} KB.\n${folder}`);
