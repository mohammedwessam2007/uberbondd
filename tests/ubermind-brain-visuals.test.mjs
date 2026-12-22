import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brainSvg, brainCanvas, installBrainVisuals, REGIONS, SEGMENTS, lobeAt, CANVAS, HERO, SVG_CANVAS, SVG_LABELED, BRAIN_DIR, VIDEO, POSTER, CANVAS_IMG, DEFAULT_MEDIA, readMedia } from '../src/ubermind-brain-visuals.mjs';
import { AREAS } from '../src/ubermind-cortex-atlas.mjs';

function fixture() {
  const v = mkdtempSync(join(tmpdir(), 'ubm-brain-'));
  const put = (rel, text = '# x\n') => { mkdirSync(join(v, rel, '..'), { recursive: true }); writeFileSync(join(v, rel), text); };
  put('00 Home/START HERE.md', '# UberMind vault\n\n## Maps\n- [[All 52 cards]]\n');
  put('03 Doctrine Cards/Ω47/C01 Power.md'); put('03 Doctrine Cards/Ω49/C17 Kelly.md');
  put('07 Founder Ideas/0001-0100/FM0001 First.md'); put('07 Founder Ideas/0601-0700/FM0625 Same title.md'); put('07 Founder Ideas/0601-0700/FM0683 Same title.md');
  put('02 Omega Layers/Ω51 layer.md'); put('14 Missing Sources/Missing sources ledger.md'); put('13 Source Archive/START_HERE.md'); put('13 Source Archive/sources/raw.md');
  put('.obsidian/appearance.json', JSON.stringify({ baseFontSize: 17, enabledCssSnippets: ['mine'] }));
  put('.obsidian/graph.json', JSON.stringify({ colorGroups: [{ query: 'tag:#mine', color: { a: 1, rgb: 1 } }], scale: 0.3 }));
  return v;
}

const linksIn = text => [...text.matchAll(/!?\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g)].map(m => m[1].replace(/\\$/, ""));
const resolves = (v, target) => existsSync(join(v, target)) || existsSync(join(v, `${target}.md`));

test('svg is deterministic, well formed and the canvas background is static', () => {
  const a = brainSvg(); assert.equal(a, brainSvg());
  for (const svg of [a, brainSvg({ labels: false, animate: false })]) {
    assert.match(svg, /^<svg[^>]+viewBox=/); assert.ok(svg.trimEnd().endsWith('</svg>'));
    assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
    assert.equal((svg.match(/<g[\s>]/g) || []).length, (svg.match(/<\/g>/g) || []).length);
  }
  assert.match(a, /<animate /); assert.match(a, /FRONTAL LOBE/);
  const bg = brainSvg({ labels: false, animate: false });
  assert.doesNotMatch(bg, /<animate|<text/);
  assert.equal(lobeAt([200, 350]), 'prefrontal'); assert.equal(lobeAt([600, 600]), 'temporal'); assert.equal(lobeAt([1000, 420]), 'occipital');
});

test('canvas follows JSON Canvas 1.0: unique ids, edges between real nodes, one label per region and segment', () => {
  const c = brainCanvas(); const ids = new Set(c.nodes.map(n => n.id));
  assert.equal(ids.size, c.nodes.length);
  for (const e of c.edges) { assert.ok(ids.has(e.fromNode) && ids.has(e.toNode)); assert.equal(e.toEnd, 'none'); }
  assert.equal(c.edges.length, REGIONS.length + SEGMENTS.length);
  const group = c.nodes.find(n => n.type === 'group'); assert.equal(group.background, SVG_CANVAS);
  for (const n of c.nodes) { assert.ok(['text', 'group'].includes(n.type)); assert.ok(Number.isInteger(n.x) && Number.isInteger(n.y)); }
});

test('install writes resolvable notes, merges settings and is idempotent', () => {
  const v = fixture();
  const { counts } = installBrainVisuals(v, { media: null }); installBrainVisuals(v, { media: null });
  assert.equal(counts.frontal, 2); assert.equal(counts['spine-l1'], 2); assert.equal(counts.hippocampus, 1, 'raw archive sources are not listed');
  assert.equal(counts.amygdala, 2, 'missing sources + Ω51 layer');
  for (const rel of [CANVAS, HERO, SVG_LABELED, SVG_CANVAS, '.obsidian/snippets/ubermind-neural.css']) assert.ok(existsSync(join(v, rel)), rel);
  const notes = [HERO, ...[...REGIONS, ...SEGMENTS].map(r => `${BRAIN_DIR}/${r.name}.md`)];
  for (const rel of notes) for (const l of linksIn(readFileSync(join(v, rel), 'utf8'))) {
    if (l === 'UberMind Brain') continue; // resolved by name to HERO
    assert.ok(resolves(v, l), `${rel} -> ${l}`);
  }
  const canvas = JSON.parse(readFileSync(join(v, CANVAS), 'utf8'));
  for (const n of canvas.nodes.filter(x => x.type === 'text')) for (const l of linksIn(n.text)) if (l !== 'UberMind Brain') assert.ok(resolves(v, l), l);
  const lineCount = readFileSync(join(v, '00 Home/START HERE.md'), 'utf8').split('[[UberMind Brain]]').length - 1;
  assert.equal(lineCount, 1);
  const app = JSON.parse(readFileSync(join(v, '.obsidian/appearance.json'), 'utf8'));
  assert.equal(app.baseFontSize, 17); assert.deepEqual(app.enabledCssSnippets, ['mine', 'ubermind-neural']);
  const g = JSON.parse(readFileSync(join(v, '.obsidian/graph.json'), 'utf8'));
  assert.equal(g.scale, 0.3); assert.ok(g.colorGroups.some(x => x.query === 'tag:#mine'));
  assert.equal(new Set(g.colorGroups.map(x => x.query)).size, g.colorGroups.length);
  const fm = readFileSync(join(v, `${BRAIN_DIR}/Spine L1.md`), 'utf8');
  assert.match(fm, /FM0625 Same title/); assert.match(fm, /FM0683 Same title/);
});

test('table links escape the alias pipe so Obsidian keeps the columns', async () => {
  const { heroNote } = await import('../src/ubermind-brain-visuals.mjs');
  const rows = heroNote({}).split('\n').filter(l => l.startsWith('| <span'));
  assert.equal(rows.length, REGIONS.length + SEGMENTS.length);
  for (const r of rows) { assert.match(r, /\[\[[^\]]+\\\|[^\]]+\]\]/); assert.equal(r.replace(/\\\|/g, '').split('|').length, 6); }
});

test('with the rendered cortex: video, poster and canvas image replace the SVG, labels sit on the render', () => {
  const media = readMedia(DEFAULT_MEDIA); assert.ok(media, 'docs/ubermind-cortex holds the rendered media');
  const v = fixture();
  installBrainVisuals(v, { media: null });
  assert.ok(existsSync(join(v, SVG_LABELED)));
  const cortex = { areas: AREAS, works: [[10, 0, 7791, 'The Wealth of Nations', 'Adam Smith', 'W:PG3300', AREAS.findIndex(a => a.id === 'parietal')]] };
  const r = installBrainVisuals(v, { cortex }); assert.equal(r.media, true);
  for (const rel of [VIDEO, POSTER, CANVAS_IMG]) assert.ok(existsSync(join(v, rel)), rel);
  assert.ok(!existsSync(join(v, SVG_LABELED)) && !existsSync(join(v, SVG_CANVAS)), 'stale neon SVGs are removed');
  const hero = readFileSync(join(v, HERO), 'utf8');
  assert.match(hero, /!\[\[00 Home\/Brain\/UberMind Cortex\.mp4\]\]/); assert.match(hero, /claude\.ai\/artifact\//);
  for (const l of linksIn(hero)) if (l !== 'UberMind Brain') assert.ok(resolves(v, l), l);
  const canvas = JSON.parse(readFileSync(join(v, CANVAS), 'utf8'));
  assert.equal(canvas.nodes.find(n => n.type === 'group').background, CANVAS_IMG);
  for (const n of canvas.nodes.filter(x => x.text === '')) { assert.ok(n.x > 0 && n.x < 1200 && n.y > 0 && n.y < 1700, 'every dot lands on the image'); }
  assert.match(readFileSync(join(v, `${BRAIN_DIR}/Parietal lobe.md`), 'utf8'), /Lit in the live cortex \(1 books, 7,791 passages\)[\s\S]*The Wealth of Nations · Adam Smith/);
  assert.doesNotMatch(readFileSync(join(v, '.obsidian/snippets/ubermind-neural.css'), 'utf8'), /text-shadow|neon/);
});

test('region colours match the cortex atlas so the graph, canvas and live cortex agree', () => {
  for (const r of REGIONS) { const a = AREAS.find(x => x.id === r.area); assert.ok(a, r.id); assert.equal(r.color.toLowerCase(), a.color.toLowerCase(), r.id); }
});
