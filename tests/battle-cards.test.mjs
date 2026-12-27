import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { PATCH_LINE, cardProblems, cardsMarkdown, countWords, handoff, mailto, patchLetter, sendPack, shopFor } from '../src/battle-cards.mjs';

const root = path.join(import.meta.dirname, '..');
const facts = extra => ({ greet: 'Kim', productId: 'lead-pro', priceUsd: 9, subject: 'Lead Exporter: "&" cuts the file short', fault: 'In Lead Exporter 1.2 the file ends at the first "&", because src/export.js does not encode the text.', repair: 'export.js encodes the text.', tested: 'Ran it on a test page.', pro: ['Excel', 'history', 'teams'], ...extra });
const card = extra => { const it = { rank: 1, name: 'Lead Exporter - CSV', email: 'kim.example@example.org', page: 'https://example.org/', installs: 40_000, rating: 3.2, votes: 12, updated: '2025-03-02', days: 500, version: '1.2', files: ['src/export.js'], added: 1, removed: 1, proof: 'p.log', verify: 'v.log', runtimeVerified: true, patchVerified: true, ...facts(), ...extra }; it.shop = shopFor(it); it.letter = patchLetter(it, 'Mohamed'); return { ...it, ...extra?.late }; };

test('a finished card has nothing wrong, for new and for paid extensions', () => {
  assert.deepEqual(cardProblems(card()), []); assert.deepEqual(cardProblems(card({ sells: true, greet: null })), []);
  const { subject, body } = card().letter; assert.ok(subject.length <= 65); assert.match(body, /^Hi Kim,\n\nIn Lead Exporter 1\.2/); assert.ok(body.includes(PATCH_LINE)); assert.match(body, /Item Manager role, so the listing stays yours[\s\S]*40% of net Pro revenue, in writing[\s\S]*stays free, no ads or trackers[\s\S]*Mohamed$/); assert.match(card({ sells: true }).letter.body, /40% of net new Pro revenue, in writing, and what you earn now stays yours/);
});

test('each broken rule stops the letter', () => {
  const said = (extra, text) => assert.ok(cardProblems(card(extra)).some(item => item.includes(text)), `${text}: ${cardProblems(card(extra)).join('; ')}`);
  said({ runtimeVerified: false }, 'not seen while'); said({ patchVerified: false }, 'patch did not pass'); said({ subject: 'x'.repeat(66) }, '66 letters'); said({ fault: `${facts().fault} ${'word '.repeat(90)}` }, 'words'); said({ version: '1.3' }, 'version'); said({ files: ['other.js'] }, 'file'); said({ files: [] }, 'no version or file'); said({ priceUsd: 49 }, '$9 to $29'); said({ pro: ['one'] }, 'three Pro features'); said({ name: 'Another Tool' }, 'name the extension');
  said({ fault: `${facts().fault} As I read it, it fails.` }, 'banned'); said({ fault: `${facts().fault} [YOUR NAME]` }, 'banned'); said({ subject: 'Amazing fix!!' }, 'hype'); said({ late: { sells: true } }, 'only new revenue'); said({ late: { letter: { subject: 'x', body: 'Hi,\n\nLead Exporter' } } }, 'free patch');
});

test('the send page is safe, complete and opens the right email', () => {
  const evil = card({ name: 'Lead Exporter <img src=x onerror=alert(1)>', danger: '"><script>alert(2)</script>', tested: "</pre><b onclick='x'>" }); const html = sendPack([evil, card({ rank: 2 })]);
  assert.doesNotMatch(html, /<img|<script>alert|<b onclick/); assert.equal(html.match(/<script>/g).length, 1); assert.match(html, /default-src 'none'/); assert.doesNotMatch(html, /(src|href)="https?:/);
  const links = [...html.matchAll(/class="send" href="([^"]+)"/g)].map(([, href]) => new URL(href.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code)))); assert.equal(links.length, 2);
  for (const link of links) { assert.equal(link.protocol, 'mailto:'); assert.equal(link.pathname, 'kim.example@example.org'); assert.equal(link.searchParams.get('subject'), evil.letter.subject); assert.equal(link.searchParams.get('body'), evil.letter.body); }
  assert.match(new URL(mailto(card(), 'Street 1')).searchParams.get('body'), /Mohamed\nStreet 1$/); assert.match(cardsMarkdown([card()]), /> Subject: Lead Exporter[\s\S]*"priceUsd": 9/); assert.equal(handoff(card()).match(/^\d\. /gm).length, 5); assert.equal(countWords(' a  b\nc '), 3);
});

test('a mark stays with its owner when the order of the cards changes', () => {
  const html = sendPack([card({ slug: 'chrome/a' }), card({ rank: 2 })]);
  assert.match(html, /data-who="chrome\/a"[\s\S]*data-who="kim\.example@example\.org"/); assert.doesNotMatch(html, /box\[card\.id\]/);
});

test('the tool refuses a card without both proofs and makes a small zip', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-')); const put = (name, text) => { fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true }); fs.writeFileSync(path.join(folder, name), text); }; const run = () => spawnSync(process.execPath, ['packages/orphan-sniper/battle-cards.mjs', '--folder', folder, '--sender', 'Mohamed'], { cwd: root, encoding: 'utf8' });
  const sum = crypto.createHash('sha256').update('package').digest('hex'); const row = { slug: 'chrome/a', name: 'Lead Exporter - CSV', author: 'Kim', email: 'kim.example@example.org', page: 'https://example.org/', installs: 40_000, rating: 3.2, votes: 12, updated: '2025-03-02', days: 500, message: 'old text' };
  put('targets-monetizable.json', JSON.stringify([row, { ...row, slug: 'chrome/b', email: 'robin@example.org' }])); put('targets-monetizable.csv', 'x'); put('cards.json', JSON.stringify([{ folder: 'lead', ...facts() }])); put('crx-work/lead/target.json', JSON.stringify({ slug: 'chrome/a' })); put('crx-work/lead/original/manifest.json', '{"version":"1.2"}'); put('crx-work/lead/package.crx', 'package'); put('dropped.json', 'x'.repeat(100));
  put('ready-patches/lead/fix.diff', '--- a/src/export.js\n+++ b/src/export.js\n@@ -1 +1 @@\n-a\n+b\n'); put('ready-patches/lead/verify.log', `package ${sum}\nBEFORE=BUG_REPRODUCED -> AFTER=FIXED\n`); put('crx-work/lead/proof.log', `package ${sum}\nresult: OK\n`);
  const refused = run(); assert.equal(refused.status, 1); assert.match(refused.stderr, /not seen while the package ran/); assert.equal(fs.existsSync(path.join(folder, 'send-pack.html')), false);
  put('crx-work/lead/proof.log', `package ${'0'.repeat(64)}\nresult: BUG\n`); assert.equal(run().status, 1, 'the proof of another package'); put('crx-work/lead/proof.log', `package ${sum}\nresult: BUG\n`); const done = run(); assert.equal(done.status, 0, done.stderr);
  const list = JSON.parse(fs.readFileSync(path.join(folder, 'targets-monetizable.json'), 'utf8')); assert.match(list[0].message, /^Hi Kim,/); assert.deepEqual([list[1].message, list[1].waitsFor], [null, 'a proven fault']); assert.equal(fs.statSync(path.join(folder, 'send-pack.html')).mode & 0o777, 0o600);
  const names = spawnSync('unzip', ['-Z1', path.join(folder, 'private-handoff-ready.zip')], { encoding: 'utf8' }).stdout; assert.match(names, /send-pack\.html/); assert.match(names, /ready-patches\/lead\/HANDOFF\.md/); assert.doesNotMatch(names, /dropped|package\.crx|original/);
});
