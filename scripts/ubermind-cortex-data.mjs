#!/usr/bin/env node
// Build Noetic/data/cortex.js (the compact data the live cortex needs) from Noetic/data/core.js.
//   node scripts/ubermind-cortex-data.mjs --noetic <vault>/Noetic
// Passage text stays in the existing data/p/<r>.js shards and is loaded on tap. No network.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AREAS, KIND_AREA, areaOfWork, ATLAS_VERSION, workTopics, STOPWORDS } from '../src/ubermind-cortex-atlas.mjs';

export function readCore(noeticDir) {
  let core = null; const NOETIC_LOAD = (kind, key, data) => { if (kind === 'core') core = data; };
  new Function('NOETIC_LOAD', readFileSync(join(noeticDir, 'data', 'core.js'), 'utf8'))(NOETIC_LOAD);
  if (!core) throw new Error('data/core.js did not call NOETIC_LOAD("core", …)');
  return core;
}

/** shardRows(r) -> [[id, text, ref], …] for a work, or null; when given, each work gets a topic signature. */
export function buildCortexData(core, shardRows = null) {
  const clip = (t, n) => { const s = String(t || ''); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const areaIx = Object.fromEntries(AREAS.map((a, i) => [a.id, i]));
  const nodes = core.nodes.map(n => [n.id, n.k, n.r, n.title, n.sub || '', clip(n.text || n.method || '', 900), areaIx[n.k === 'book' ? areaOfWork(n.id.startsWith('W:') ? n.id : `W:${String(n.id).replace(/^B:/, '')}`) : (KIND_AREA[n.k] || 'thalamus')]]);
  // A book node belongs with its own work's passages.
  const workByR = new Map(core.works.map(w => [w.r, w]));
  for (const row of nodes) if (row[1] === 'book') { const w = workByR.get(row[2]); row[6] = areaIx[w ? areaOfWork(w.id) : 'thalamus']; }
  return {
    version: ATLAS_VERSION, total: core.total, firstPassage: core.firstPassage, counts: core.counts,
    regions: core.regions.map(r => r.label),
    areas: AREAS,
    nodes,
    works: core.works.map(w => [w.r, w.start, w.count, w.title, w.author || '', w.id, areaIx[areaOfWork(w.id)]]),
    links: core.links,
    stopwords: STOPWORDS,
    topics: shardRows ? workTopics(core.works.map(w => (shardRows(w.r) || []).map(row => row[1]).join(' '))) : null
  };
}

export const cortexLoader = data => `NOETIC_LOAD("cortex","cortex",${JSON.stringify(data).replace(/</g, '\\u003c')});\n`;

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const a = process.argv.slice(2); const dir = resolve(a.includes('--noetic') ? a[a.indexOf('--noetic') + 1] : '');
  if (!existsSync(join(dir, 'data', 'core.js'))) { console.error('usage: ubermind-cortex-data.mjs --noetic <dir containing data/core.js>'); process.exit(1); }
  const data = buildCortexData(readCore(dir), r => { const f = join(dir, 'data', 'p', `${r}.js`); if (!existsSync(f)) return null; let rows = null; new Function('NOETIC_LOAD', readFileSync(f, 'utf8'))((k, key, d) => { rows = d; }); return rows; });
  const js = cortexLoader(data);
  writeFileSync(join(dir, 'data', 'cortex.js'), js);
  console.log(`cortex data: ${data.nodes.length} nodes, ${data.works.length} works, ${data.links.length} links, ${(js.length / 1e6).toFixed(2)} MB -> ${join(dir, 'data', 'cortex.js')}`);
}
