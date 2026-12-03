import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EQ_LENSES } from '../src/ubermind-eq.mjs';
import { parseAtlas, parseIdeas, parseGreene, parseEditions, parseResearch, locateFounderPassages, originalBlock, slice, retrieve, buildVault, validateVault, sha256 } from '../src/ubermind-vault.mjs';

const atlas = ['# Atlas', '', '## 01 | Ω47 | machiavelli', '**Original founder heading:** • Niccolò Machiavelli (The Prince)', '**Operating method:** Map incentives.', '**Falsification test:** Does it fail?', '**Book text status:** FULL_TEXT_INCLUDED', '**Real-use rule:** Lawful only.', '', '## 02 | Ω47 | greene', '**Original founder heading:** • Robert Greene', '**Operating method:** Read power.', '**Falsification test:** Check.', '**Book text status:** FULL_TEXT_MISSING', '**Real-use rule:** Lawful only.', ''].join('\n');

const v7 = ['# Founder original directives · x', 'Nah everything', '1. Realpolitik', '• Niccolò Machiavelli (The Prince, The Discourses on Livy): ends and means.', '• Robert Greene (The 48 Laws of Power): psychology.', 'Part 2: Domain', '## Verbatim founder ideas', '# Exact original founder moonshot ideas', '', '## 0001. ALPHA', '**Original hypothetical IQ:** 200', 'Alpha body about markets.', '**Original source lines:** 1–2', '', '## 0002. ALPHA', '**Original hypothetical IQ:** 300', 'Different body.', '', '## Full V5 operating constitution', 'rest'].join('\n');

test('atlas parser keeps every labelled field and its exact line range', () => {
  const cards = parseAtlas(atlas);
  assert.equal(cards.length, 2);
  assert.deepEqual([cards[0].num, cards[0].omega, cards[0].id, cards[0].method], [1, 'Ω47', 'machiavelli', 'Map incentives.']);
  assert.equal(slice(atlas, cards[0].lineStart, cards[0].lineEnd).split('\n')[0], '## 01 | Ω47 | machiavelli');
  assert.ok(!slice(atlas, cards[0].lineStart, cards[0].lineEnd).includes('## 02'));
});

test('ideas parser keeps same-titled ideas distinct and stops at the next section', () => {
  const ideas = parseIdeas(v7);
  assert.deepEqual(ideas.map(i => i.id), ['founder-moonshot-0001', 'founder-moonshot-0002']);
  assert.equal(ideas[0].title, ideas[1].title);
  assert.notEqual(sha256(ideas[0].text), sha256(ideas[1].text));
  assert.equal(ideas[0].fictionalIq, '200');
  assert.ok(!ideas[1].text.includes('Full V5'));
});

test('founder passages match bulleted and numbered headings without bleeding into the next', () => {
  const passages = locateFounderPassages(v7, [{ id: 'machiavelli', sourceHeading: '• Niccolò Machiavelli (The Prince, The Discourses on Livy):' }, { id: 'greene', sourceHeading: '• Robert Greene' }, { id: 'ghost', sourceHeading: '1. Nobody' }]);
  assert.match(passages.machiavelli.text, /ends and means/);
  assert.ok(!passages.machiavelli.text.includes('Greene'));
  assert.ok(!passages.greene.text.includes('Part 2'), 'structural line ends the passage');
  assert.equal(passages.ghost, null, 'unmatched heading stays unlocated rather than guessed');
});

test('greene, editions and research parsers', () => {
  const g = parseGreene('### G48-01: Never outshine\nQ\n\n### G33-01: Declare war\nQ2\n# End');
  assert.deepEqual(g.map(x => x.key), ['G48-01', 'G33-01']);
  assert.ok(!g[1].text.includes('# End'));
  const book = ['PG #1232 | The Prince | Niccolò Machiavelli | https://www.gutenberg.org/ebooks/1232 | SHA256 ' + 'a'.repeat(64), '=====', 'BEGIN FULL ORIGINAL EDITION — The Prince', '=====', '*** START OF THE PROJECT GUTENBERG EBOOK ***', 'text', '*** END OF THE PROJECT GUTENBERG EBOOK ***', '=====', 'END FULL EDITION: The Prince', '====='].join('\n');
  const { nav, editions } = parseEditions(book, 'b.txt');
  assert.equal(nav[0].pg, 1232);
  assert.equal(editions[0].complete, true);
  assert.match(slice(book, editions[0].lineStart, editions[0].lineEnd), /^=====\nBEGIN[\s\S]*END FULL EDITION: The Prince\n=====$/);
  const r = parseResearch('## ORIGINAL SOURCE: `docs/X_OMEGA46_Y.md`\nSHA-256: `' + 'b'.repeat(64) + '`\nsee https://example.org/a.\n## ORIGINAL SOURCE: `docs/Z.md`\nz');
  assert.deepEqual([r[0].omega, r[0].urls[0], r[1].omega], ['Ω46', 'https://example.org/a', null]);
});

test('original blocks are exact and retrieval ranks by overlap', () => {
  assert.equal(originalBlock('f', 1, 2, 'a\nb'), '<!-- ORIGINAL TEXT BEGIN source="f" lines="1-2" -->\na\nb\n<!-- ORIGINAL TEXT END -->');
  const router = { entries: [
    { id: 'c1', kind: 'card', title: 'Negotiation leverage', text: 'negotiate supplier price walk away alternative', note: 'a.md' },
    { id: 'c2', kind: 'card', title: 'Ruin', text: 'bankroll ruin kelly fraction survival', note: 'b.md' },
    { id: 'c3', kind: 'card', title: 'Other', text: 'poetry sunset', note: 'c.md' }
  ] };
  const r = retrieve(router, 'how do I negotiate a supplier price');
  assert.equal(r.cards[0].id, 'c1');
  assert.ok(!r.cards.some(c => c.id === 'c3'));
});

// Full-corpus check, only where the private pack is available locally.
const PACK = process.env.UBERMIND_PACK;
test('full pack builds and validates with zero failures', { skip: !PACK || !existsSync(join(PACK || '', 'SOURCE_INVENTORY.json')) }, () => {
  const read = p => readFileSync(join(PACK, p));
  const inventory = JSON.parse(read('SOURCE_INVENTORY.json').toString('utf8'));
  const { files, model } = buildVault({ read, inventory, builtAt: '2026-12-03T00:00:00Z' });
  const readOut = p => { const v = files.get(p); return Buffer.isBuffer(v) ? v : Buffer.from(v); };
  const result = validateVault({ model, files, inventory, readPack: read, readOut });
  assert.deepEqual(result.checks.filter(c => c.ok === false), []);
  assert.deepEqual(model.counts.cards + model.counts.ideas + model.counts.greene + model.counts.editions, 52 + 890 + 81 + 11);
});

test('brain data links every node by index and keeps 52 card hubs', { skip: !PACK || !existsSync(join(PACK || '', 'SOURCE_INVENTORY.json')) }, async () => {
  const { buildBrainData } = await import('../src/ubermind-vault.mjs');
  const read = p => readFileSync(join(PACK, p));
  const { model } = buildVault({ read, inventory: JSON.parse(read('SOURCE_INVENTORY.json').toString('utf8')), builtAt: '2026-12-03T00:00:00Z' });
  const brain = buildBrainData(model);
  assert.equal(brain.nodes.filter(n => n.k === 'card').length, 52);
  assert.equal(brain.nodes.length, 52 + 890 + 81 + 6 + 11 + EQ_LENSES.length + model.extensions.length);
  assert.equal(brain.nodes.filter(n => n.k === 'eq').length, EQ_LENSES.length);
  assert.ok(brain.links.every(([a, b]) => a >= 0 && b >= 0 && a < brain.nodes.length && b < brain.nodes.length && a !== b));
  assert.ok(brain.tensions.every(t => t.a.concat(t.b).every(i => brain.nodes[i].k === 'card')));
});
