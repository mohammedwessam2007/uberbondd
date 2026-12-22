// Noetic Singularity data compiler.
//
// Turns the monolithic brain (brain.json, ~84 MB) into an offline, progressively
// loadable dataset for the Noetic visual application:
//   data/core.js        every non-passage node, all links, tensions, regions,
//                       work index, epistemic classes, precomputed layouts
//   data/p/<region>.js  one shard per work with that work's passages, loaded on demand
// Shards are JavaScript files that call NOETIC_LOAD(...) so they load from file://
// without a server (fetch() of local JSON is blocked by browsers).
//
// Nothing is summarised or invented: every record keeps its stable ID, text and
// source reference. Layout coordinates are deterministic functions of real
// quantities (layer, passage count, reading order, idea number, TF-IDF PCA).
import { createHash } from 'node:crypto';
import { words } from './ubermind-executor.mjs';

export const NOETIC_VERSION = 'uberbond.ubermind-noetic.v1';

/** Epistemic classes: what kind of knowledge a record is. Shape + colour are assigned in the app. */
export const EPISTEMIC = Object.freeze([
  { id: 'PRIMARY_SOURCE', label: 'Primary source text', note: 'Exact text from a full work present in the vault.' },
  { id: 'FOUNDER_ORIGINAL', label: 'Founder original', note: 'One of the 890 original founder ideas, verbatim body.' },
  { id: 'DOCTRINE', label: 'Doctrine card', note: 'Founder-directed doctrine; method/falsifier are derived analysis, founder passage is exact.' },
  { id: 'ROUTER_DERIVED', label: 'Topic router (derived)', note: 'Greene topic-router slot: an application question, NOT Greene\'s text.' },
  { id: 'SECONDARY_METHOD', label: 'Secondary method lens', note: 'Emotional-intelligence lens summarised from published research; cites its source.' },
  { id: 'REFERENCE_ONLY', label: 'Reference only', note: 'Pointer to a source whose full text is not in the vault.' }
]);
const CLASS = Object.fromEntries(EPISTEMIC.map((e, i) => [e.id, i]));

/** Link origins: how a relationship came to exist. */
export const LINK_ORIGIN = Object.freeze({
  'idea>idea:complements': 'LEXICAL (TF-IDF cosine between idea texts, computed at build)',
  'idea>card:applies-to': 'LEXICAL (TF-IDF cosine idea → doctrine, computed at build)',
  'passage>card:applies-to': 'LEXICAL (TF-IDF cosine passage → doctrine, strongest only)',
  'passage>eq:applies-to': 'LEXICAL (TF-IDF cosine passage → EQ lens, strongest only)',
  'greene>card:depends-on': 'STRUCTURAL (every Greene slot routes through C02)',
  'book>card:source-of': 'CURATED (edition table: this book is a source of this doctrine)',
  'card>card:contradicts': 'CURATED (registered tension between doctrine groups)',
  'card>card:part-of': 'STRUCTURAL (consecutive cards of one Ω layer)'
});

export function epistemicClass(n) {
  if (n.k === 'passage') return CLASS.PRIMARY_SOURCE;
  if (n.k === 'book') return /index only/.test(n.sub) ? CLASS.REFERENCE_ONLY : CLASS.PRIMARY_SOURCE;
  if (n.k === 'idea') return CLASS.FOUNDER_ORIGINAL;
  if (n.k === 'card') return CLASS.DOCTRINE;
  if (n.k === 'greene') return CLASS.ROUTER_DERIVED;
  if (n.k === 'eq') return CLASS.SECONDARY_METHOD;
  return CLASS.REFERENCE_ONLY; // o46 and anything unknown
}

const sha = s => createHash('sha256').update(s).digest('hex');
const f32b64 = arr => Buffer.from(new Float32Array(arr).buffer).toString('base64');

/** PCA (3 components) of TF-IDF vectors by power iteration with deflation. Deterministic. */
export function lexicalPCA(texts, { vocab = 2500, iters = 60 } = {}) {
  const docs = texts.map(t => words(t));
  const df = new Map();
  for (const d of docs) for (const w of new Set(d)) df.set(w, (df.get(w) || 0) + 1);
  const terms = [...df].filter(([, c]) => c >= 2 && c < docs.length * 0.5).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, vocab).map(([w]) => w);
  const col = new Map(terms.map((w, i) => [w, i])); const D = terms.length; const N = docs.length;
  const X = docs.map(d => {
    const v = new Float64Array(D); for (const w of d) if (col.has(w)) v[col.get(w)] += 1;
    let nn = 0; for (let j = 0; j < D; j += 1) { if (v[j]) v[j] = (1 + Math.log(v[j])) * Math.log(N / df.get(terms[j])); nn += v[j] * v[j]; }
    nn = Math.sqrt(nn) || 1; for (let j = 0; j < D; j += 1) v[j] /= nn; return v;
  });
  const mean = new Float64Array(D); for (const v of X) for (let j = 0; j < D; j += 1) mean[j] += v[j] / N;
  for (const v of X) for (let j = 0; j < D; j += 1) v[j] -= mean[j];
  const comps = []; const explained = [];
  let total = 0; for (const v of X) for (let j = 0; j < D; j += 1) total += v[j] * v[j];
  for (let c = 0; c < 3; c += 1) {
    let w = new Float64Array(D); for (let j = 0; j < D; j += 1) w[j] = Math.sin(j * 12.9898 + c * 78.233);
    for (let it = 0; it < iters; it += 1) {
      const nw = new Float64Array(D);
      for (const v of X) { let s = 0; for (let j = 0; j < D; j += 1) s += v[j] * w[j]; for (let j = 0; j < D; j += 1) nw[j] += s * v[j]; }
      let before = 0; for (let j = 0; j < D; j += 1) before += nw[j] * nw[j];
      // project out earlier components twice: one pass loses orthogonality when nw lies almost inside their span
      for (let pass = 0; pass < 2; pass += 1) for (const p of comps) { let s = 0; for (let j = 0; j < D; j += 1) s += nw[j] * p[j]; for (let j = 0; j < D; j += 1) nw[j] -= s * p[j]; }
      let nn = 0; for (let j = 0; j < D; j += 1) nn += nw[j] * nw[j];
      if (nn <= before * 1e-20 || nn === 0) { w = null; break; } // no variance left outside earlier components
      nn = Math.sqrt(nn); for (let j = 0; j < D; j += 1) nw[j] /= nn; w = nw;
    }
    if (!w) { comps.push(new Float64Array(D)); explained.push(0); continue; }
    let varc = 0; for (const v of X) { let s = 0; for (let j = 0; j < D; j += 1) s += v[j] * w[j]; varc += s * s; }
    comps.push(w); explained.push(total ? varc / total : 0);
  }
  const coords = X.map(v => comps.map(p => { let s = 0; for (let j = 0; j < D; j += 1) s += v[j] * p[j]; return s; }));
  return { coords, explained, vocabulary: D };
}

/**
 * Compiles the brain into { core, shards, report }.
 * core: plain object written to data/core.js; shards: Map(regionIndex -> passage rows).
 */
export function compileNoetic(brain) {
  const { nodes, regions, links, tensions, counts } = brain;
  const firstPassage = nodes.findIndex(n => n.k === 'passage');
  const P0 = firstPassage < 0 ? nodes.length : firstPassage;
  const knowledge = nodes.slice(0, P0).map((n, i) => ({ i, ...n, e: epistemicClass(n) }));

  // works: contiguous passage runs per region (passages are emitted work by work)
  const works = []; const shards = new Map();
  for (let i = P0; i < nodes.length; i += 1) {
    const n = nodes[i]; let w = works[works.length - 1];
    if (!w || w.r !== n.r) { w = { r: n.r, start: i, count: 0, title: n.title, author: (n.sub || '').split(' · ')[0], id: regions[n.r]?.id }; works.push(w); shards.set(n.r, []); }
    w.count += 1; shards.get(n.r).push([n.id, n.text, n.ref]);
  }

  // ---- layouts (deterministic) ----
  const golden = Math.PI * (3 - Math.sqrt(5));
  const omegaOrder = ['Ω46', 'Ω47', 'Ω49', 'Ω50', 'Ω51', 'Ω52'];
  const regionId = r => regions[r]?.id;
  const orrery = new Float32Array(nodes.length * 3); const manifold = new Float32Array(nodes.length * 3); const genesis = new Float32Array(nodes.length * 3);
  const set = (arr, i, x, y, z) => { arr[i * 3] = x; arr[i * 3 + 1] = y; arr[i * 3 + 2] = z; };

  // cards on Ω shells: shell radius by layer order; position on shell by golden spiral within layer
  const byLayer = new Map();
  knowledge.filter(n => n.k === 'card').forEach(n => { const L = regionId(n.r); if (!byLayer.has(L)) byLayer.set(L, []); byLayer.get(L).push(n); });
  for (const [L, list] of byLayer) {
    const li = Math.max(0, omegaOrder.indexOf(L)); const R = 7 + li * 2.2;
    list.forEach((n, k) => { const t = (k + 0.5) / list.length; const y = 1 - 2 * t; const rr = Math.sqrt(1 - y * y); const a = k * golden + li; set(orrery, n.i, Math.cos(a) * rr * R, y * R * 0.82, Math.sin(a) * rr * R); });
  }
  // Ω46 sources near the Ω46 shell, Greene router as an equatorial ring, EQ as a tilted ring
  const ring = (list, R, tilt, phase) => list.forEach((n, k) => { const a = phase + (k / list.length) * Math.PI * 2; const x = Math.cos(a) * R; const z = Math.sin(a) * R; set(orrery, n.i, x, z * Math.sin(tilt), z * Math.cos(tilt)); });
  ring(knowledge.filter(n => n.k === 'o46'), 5.2, 0.3, 0.4);
  ring(knowledge.filter(n => n.k === 'greene'), 21, 0.08, 0);
  ring(knowledge.filter(n => n.k === 'eq'), 24, -0.55, 1.1);
  // works: an armillary sphere. Each work is a great-circle arc on its own tilted plane;
  // arc length grows with its passage count and beads run along it in reading order.
  const W = works.length; const workArc = new Map();
  const maxCount = Math.max(1, ...works.map(w => w.count));
  works.forEach((w, k) => {
    const y = 1 - 2 * (k + 0.5) / W; const rr = Math.sqrt(1 - y * y); const a = k * golden;
    const nrm = [Math.cos(a) * rr, y, Math.sin(a) * rr]; // plane normal
    const t = Math.abs(nrm[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let u = [nrm[1] * t[2] - nrm[2] * t[1], nrm[2] * t[0] - nrm[0] * t[2], nrm[0] * t[1] - nrm[1] * t[0]]; const un = Math.hypot(...u); u = u.map(x => x / un);
    const v = [nrm[1] * u[2] - nrm[2] * u[1], nrm[2] * u[0] - nrm[0] * u[2], nrm[0] * u[1] - nrm[1] * u[0]];
    const R = 36 + (k % 9) * 3.2; const frac = 0.12 + 0.8 * Math.sqrt(w.count / maxCount); const start = (k * 2.399963) % (Math.PI * 2);
    workArc.set(w.r, { u, v, R, start, span: frac * Math.PI * 2 });
    for (let q = 0; q < w.count; q += 1) {
      const th = start + (q / Math.max(1, w.count - 1)) * frac * Math.PI * 2; const c = Math.cos(th) * R; const sn = Math.sin(th) * R;
      set(orrery, w.start + q, u[0] * c + v[0] * sn, u[1] * c + v[1] * sn, u[2] * c + v[2] * sn);
    }
  });
  const workDir = new Map([...workArc].map(([r, A]) => [r, [A.u[0] * Math.cos(A.start) + A.v[0] * Math.sin(A.start), A.u[1] * Math.cos(A.start) + A.v[1] * Math.sin(A.start), A.u[2] * Math.cos(A.start) + A.v[2] * Math.sin(A.start)].map(x => x * (A.R - 2.5) / 31)]));
  for (const n of knowledge.filter(x => x.k === 'book')) {
    const d = workDir.get(n.r); if (d) set(orrery, n.i, d[0] * 31, d[1] * 31, d[2] * 31);
    else { const k = n.i; const y = 1 - 2 * ((k * 0.618) % 1); const rr = Math.sqrt(1 - y * y); set(orrery, n.i, Math.cos(k) * rr * 29, y * 29, Math.sin(k) * rr * 29); }
  }
  // Genesis Nebula lobe: 890 ideas on a golden-angle disc-sphere, numbered order outward
  const ideas = knowledge.filter(n => n.k === 'idea'); const nebula = [0, -6, -165];
  ideas.forEach((n, k) => { const r = 2.2 * Math.sqrt(k + 1); const a = k * golden; const y = Math.sin(k * 0.37) * 2.5 * Math.sqrt((k + 1) / ideas.length); set(orrery, n.i, nebula[0] + Math.cos(a) * r, nebula[1] + y, nebula[2] + Math.sin(a) * r); set(genesis, n.i, Math.cos(a) * r * 1.4, y * 2, Math.sin(a) * r * 1.4); });

  // Manifold: lexical PCA of every non-passage knowledge record
  const pcaItems = knowledge.filter(n => n.k !== 'book');
  const pca = lexicalPCA(pcaItems.map(n => [n.title, n.text, n.method, n.falsifier, n.trig, n.founder].filter(Boolean).join(' ')));
  const scale = 120;
  pcaItems.forEach((n, k) => set(manifold, n.i, pca.coords[k][0] * scale, pca.coords[k][1] * scale, pca.coords[k][2] * scale));
  // in manifold and genesis views, passages and books retreat to their orrery filaments far out (dimmed by the app)
  for (let i = 0; i < nodes.length; i += 1) {
    if (manifold[i * 3] === 0 && manifold[i * 3 + 1] === 0 && manifold[i * 3 + 2] === 0) { manifold[i * 3] = orrery[i * 3] * 3; manifold[i * 3 + 1] = orrery[i * 3 + 1] * 3; manifold[i * 3 + 2] = orrery[i * 3 + 2] * 3; }
    if (genesis[i * 3] === 0 && genesis[i * 3 + 1] === 0 && genesis[i * 3 + 2] === 0) { genesis[i * 3] = orrery[i * 3] * 4; genesis[i * 3 + 1] = orrery[i * 3 + 1] * 4; genesis[i * 3 + 2] = orrery[i * 3 + 2] * 4; }
  }

  const linkKinds = {}; const typed = links.map(([a, b, w, t]) => { const key = `${nodes[a].k}>${nodes[b].k}:${t}`; linkKinds[key] = (linkKinds[key] || 0) + 1; return [a, b, w, t, key]; });
  const core = {
    version: NOETIC_VERSION, brainVersion: brain.version, counts, regions, epistemic: EPISTEMIC, linkOrigin: LINK_ORIGIN,
    total: nodes.length, firstPassage: P0,
    nodes: knowledge.map(({ i, ...n }) => n),
    works: works.map(w => ({ ...w, shard: `p/${w.r}.js` })),
    links: typed.map(([a, b, w, t]) => [a, b, w, t]), linkKinds, tensions,
    layouts: { orrery: f32b64(orrery), manifold: f32b64(manifold), genesis: f32b64(genesis) },
    manifoldNote: `Lexical PCA of ${pcaItems.length} records over ${pca.vocabulary} terms; the 3 axes explain ${(pca.explained.reduce((a, b) => a + b, 0) * 100).toFixed(1)}% of TF-IDF variance (${pca.explained.map(x => (x * 100).toFixed(1)).join(' / ')}%). Proximity means shared vocabulary only, not shared meaning or causation.`,
    shardHashes: {}
  };
  const shardFiles = new Map();
  for (const [r, rows] of shards) { const body = JSON.stringify(rows); shardFiles.set(r, body); core.shardHashes[r] = sha(body); }
  const report = { nodes: nodes.length, knowledge: knowledge.length, passages: nodes.length - P0, works: works.length, links: links.length, linkKinds, uniqueIds: new Set(nodes.map(n => n.id)).size, pcaExplained: pca.explained };
  return { core, shardFiles, report };
}

/** Wraps a JSON payload so it loads from file:// via a <script> tag. */
export const asLoader = (kind, key, json) => `NOETIC_LOAD(${JSON.stringify(kind)},${JSON.stringify(key)},${json.replace(/<\/script/gi, '<\\/script')});\n`;
