import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AREAS, WORK_AREA, areaOfWork, KIND_AREA, DEFAULT_AREA } from '../src/ubermind-cortex-atlas.mjs';
import { buildCortexData, cortexLoader } from '../scripts/ubermind-cortex-data.mjs';

test('atlas: unique areas, every mapped work lands in a real area', () => {
  const ids = AREAS.map(a => a.id); assert.equal(new Set(ids).size, ids.length);
  for (const [w, a] of Object.entries(WORK_AREA)) assert.ok(ids.includes(a), `${w} -> ${a}`);
  for (const a of Object.values(KIND_AREA)) assert.ok(ids.includes(a));
  assert.ok(ids.includes(DEFAULT_AREA)); assert.equal(areaOfWork('W:PG3300'), 'parietal');
});

test('cortex data keeps every record, link and work, and books follow their own passages', () => {
  const core = {
    total: 6, firstPassage: 3, counts: {}, regions: [{ label: 'R0' }],
    nodes: [{ id: 'C01', k: 'card', r: 0, title: 'Card', text: 'x'.repeat(2000) }, { id: 'FM0001', k: 'idea', r: 0, title: 'Idea' }, { id: 'B:PG3300', k: 'book', r: 7, title: 'Wealth' }],
    works: [{ r: 7, start: 3, count: 3, title: 'Wealth', author: 'Smith', id: 'W:PG3300' }],
    links: [[0, 1, 1, 'applies-to'], [2, 4, 1, 'source-of']]
  };
  const d = buildCortexData(core);
  assert.equal(d.nodes.length, 3); assert.equal(d.links.length, 2); assert.equal(d.works[0][2], 3);
  assert.ok(d.nodes[0][5].length <= 900, 'node text is clipped');
  const at = id => AREAS[id].id;
  assert.equal(at(d.nodes[0][6]), 'frontal'); assert.equal(at(d.nodes[1][6]), 'spine'); assert.equal(at(d.nodes[2][6]), 'parietal'); assert.equal(at(d.works[0][6]), 'parietal');
  assert.doesNotMatch(cortexLoader({ t: '</script>' }), /<\/script/);
});

test('cortex page: search tag, local data only, escaped record text, render hooks', () => {
  const html = readFileSync(new URL('../public/noetic/cortex.html', import.meta.url), 'utf8');
  assert.match(html, /<meta name="claude:search"/); assert.match(html, /<script src="data\/cortex\.js"><\/script>/);
  assert.doesNotMatch(html, /<script src="https?:/, 'no remote scripts');
  assert.match(html, /window\.cortexFrame =/); assert.match(html, /window\.cortexAnchors =/);
  assert.match(html, /\$\{esc\(r\.title\)\}/, 'record text is escaped before it joins HTML');
});
