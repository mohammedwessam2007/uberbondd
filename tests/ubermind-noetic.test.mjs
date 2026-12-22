import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { compileNoetic, epistemicClass, lexicalPCA, asLoader, EPISTEMIC, LINK_ORIGIN } from '../src/ubermind-noetic-build.mjs';

const sha = s => createHash('sha256').update(s).digest('hex');

function miniBrain() {
  const regions = [{ id: 'Ω47' }, { id: 'Ω50' }, { id: 'IDEAS' }, { id: 'GREENE' }, { id: 'EQ' }, { id: 'pg1' }, { id: 'pg2' }];
  const nodes = [
    { k: 'card', id: 'C01', r: 0, title: 'Machiavelli', text: 'founder passage incentives power', method: 'map incentives', falsifier: 'does it fail' },
    { k: 'card', id: 'C28', r: 1, title: 'Taleb', text: 'founder passage fragility tail risk', method: 'check tails', falsifier: 'ruin' },
    { k: 'idea', id: 'FM0625', r: 2, title: 'THE ONTOLOGICAL SINGULARITY', text: 'first body about ontology' },
    { k: 'idea', id: 'FM0683', r: 2, title: 'THE ONTOLOGICAL SINGULARITY', text: 'second different body about categories' },
    { k: 'greene', id: 'G48-01', r: 3, title: 'Never outshine', text: 'application question', trig: 'boss' },
    { k: 'eq', id: 'E01', r: 4, title: 'Repair', text: 'summary of research' },
    { k: 'book', id: 'B1', r: 5, title: 'The Prince', ref: 'extensions/pg1.txt' },
    { k: 'book', id: 'B9', r: 6, title: 'Missing', ref: '' },
    { k: 'passage', id: 'PG1·1', r: 5, title: 'The Prince', sub: 'Machiavelli · x', text: 'whilst the rest being uninjured', ref: 'extensions/pg1.txt:1-3' },
    { k: 'passage', id: 'PG1·2', r: 5, title: 'The Prince', sub: 'Machiavelli · x', text: 'colonies are not costly </script> tag', ref: 'extensions/pg1.txt:4-6' },
    { k: 'passage', id: 'PG2·1', r: 6, title: 'Other', sub: 'Someone', text: 'another work passage', ref: 'extensions/pg2.txt:1-2' }
  ];
  const links = [[0, 1, 1, 'contradicts'], [2, 3, 0.2, 'complements'], [4, 0, 1, 'depends-on'], [8, 0, 0.3, 'applies-to']];
  return { version: 'test', nodes, regions, links, tensions: [], counts: { card: 2, idea: 2, passage: 3 } };
}

test('compileNoetic keeps every record, splits passages into one shard per work, ids unique', () => {
  const b = miniBrain(); const { core, shardFiles, report } = compileNoetic(b);
  assert.equal(core.total, b.nodes.length);
  assert.equal(core.firstPassage, 8);
  assert.equal(core.nodes.length, 8);
  assert.deepEqual(core.works.map(w => [w.r, w.start, w.count]), [[5, 8, 2], [6, 10, 1]]);
  assert.equal(shardFiles.size, 2);
  const rows = JSON.parse(shardFiles.get(5));
  assert.deepEqual(rows.map(r => r[0]), ['PG1·1', 'PG1·2']);
  assert.equal(rows[0][1], b.nodes[8].text, 'passage text is carried verbatim');
  assert.equal(core.shardHashes[5], sha(shardFiles.get(5)), 'shard hash matches its bytes');
  assert.equal(report.uniqueIds, b.nodes.length);
  assert.equal(core.links.length, b.links.length);
});

test('same-titled founder ideas stay distinct records with distinct bodies', () => {
  const { core } = compileNoetic(miniBrain());
  const a = core.nodes.find(n => n.id === 'FM0625'); const c = core.nodes.find(n => n.id === 'FM0683');
  assert.equal(a.title, c.title); assert.notEqual(a.text, c.text);
});

test('every layout is finite for every record and the three layouts differ', () => {
  const { core } = compileNoetic(miniBrain());
  const dec = s => new Float32Array(Uint8Array.from(Buffer.from(s, 'base64')).buffer);
  const L = Object.fromEntries(Object.entries(core.layouts).map(([k, v]) => [k, dec(v)]));
  for (const [k, arr] of Object.entries(L)) { assert.equal(arr.length, core.total * 3, k); assert.ok(arr.every(Number.isFinite), `${k} finite`); }
  assert.notDeepEqual([...L.orrery], [...L.manifold]);
  // passages of a work lie on one circle (same radius from origin) in reading order
  const r = i => Math.hypot(L.orrery[i * 3], L.orrery[i * 3 + 1], L.orrery[i * 3 + 2]);
  assert.ok(Math.abs(r(8) - r(9)) < 1e-3);
});

test('epistemic classes separate exact text, founder originals, doctrine, derived router, secondary and reference-only', () => {
  const b = miniBrain(); const cls = n => EPISTEMIC[epistemicClass(n)].id;
  assert.equal(cls(b.nodes[8]), 'PRIMARY_SOURCE');
  assert.equal(cls(b.nodes[2]), 'FOUNDER_ORIGINAL');
  assert.equal(cls(b.nodes[0]), 'DOCTRINE');
  assert.equal(cls(b.nodes[4]), 'ROUTER_DERIVED');
  assert.equal(cls(b.nodes[5]), 'SECONDARY_METHOD');
  assert.ok(Object.keys(LINK_ORIGIN).length >= 3);
});

test('lexical PCA reports how little variance it explains instead of implying meaning', () => {
  const p = lexicalPCA(['risk ruin tail fragility', 'risk tail options convexity', 'power court prince incentives', 'prince power cruelty', 'love repair trust', 'trust repair apology']);
  assert.equal(p.coords.length, 6); assert.equal(p.explained.length, 3);
  assert.ok(p.explained.every(x => x >= 0 && x <= 1)); assert.ok(p.explained.reduce((a, b) => a + b, 0) <= 1 + 1e-9);
});

test('loader wrapper is a script that cannot close its own tag', () => {
  const out = asLoader('shard', 5, JSON.stringify([['x', 'a </script> b', 'r']]));
  assert.ok(out.startsWith('NOETIC_LOAD("shard",5,'));
  assert.ok(!/<\/script/i.test(out));
  let got; const NOETIC_LOAD = (k, key, d) => { got = d; }; new Function('NOETIC_LOAD', out)(NOETIC_LOAD);
  assert.equal(got[0][1], 'a </script> b', 'text round-trips exactly');
});

// Integration against a real built vault (UBERMIND_VAULT=<vault dir>); skipped when absent.
const VAULT = process.env.UBERMIND_VAULT;
test('real vault: Noetic app preserves all counts and every shard matches its hash', { skip: !VAULT || !existsSync(join(VAULT || '', 'Noetic', 'data', 'core.js')) }, () => {
  const N = join(VAULT, 'Noetic');
  let core; const NOETIC_LOAD = (k, key, d) => { core = d; };
  new Function('NOETIC_LOAD', readFileSync(join(N, 'data', 'core.js'), 'utf8'))(NOETIC_LOAD);
  const count = k => core.nodes.filter(n => n.k === k).length;
  assert.equal(count('card'), 52); assert.equal(count('idea'), 890); assert.equal(count('greene'), 81); assert.equal(count('eq'), 50);
  const a = core.nodes.find(n => n.id === 'FM0625'); const c = core.nodes.find(n => n.id === 'FM0683');
  assert.ok(a && c && a.text !== c.text);
  let passages = 0; const ids = new Set(core.nodes.map(n => n.id));
  const files = readdirSync(join(N, 'data', 'p'));
  assert.equal(files.length, core.works.length);
  for (const w of core.works) {
    const src = readFileSync(join(N, 'data', 'p', `${w.r}.js`), 'utf8'); let rows;
    new Function('NOETIC_LOAD', src)((k, key, d) => { rows = d; });
    assert.equal(rows.length, w.count, `work ${w.r}`);
    assert.equal(sha(JSON.stringify(rows)), core.shardHashes[w.r], `hash ${w.r}`);
    for (const [id] of rows) { assert.ok(!ids.has(id), `duplicate id ${id}`); ids.add(id); }
    passages += rows.length;
  }
  assert.equal(passages, core.total - core.firstPassage);
  assert.equal(ids.size, core.total);
});
