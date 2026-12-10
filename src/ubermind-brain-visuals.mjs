// UberMind vault drawn as a nervous system. With the rendered cortex media (docs/ubermind-cortex:
// a video, a poster and a canvas image from public/noetic/cortex.html, where every light is a real
// record) the hero note and canvas use those; without them a procedural SVG brain is the fallback.
// Also: an Obsidian JSON Canvas whose labels open each region, one hub note per region, graph-view
// colours and a CSS snippet. Pure functions plus installBrainVisuals(vault), which writes files
// only inside the vault. No network, no dependencies.
//
// Anatomy is used as a map: each region names the vault folder that plays that role. It is a
// navigation metaphor, not a claim about neuroscience or about the founder's mind.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync, copyFileSync, rmSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BRAIN_VISUALS_VERSION = 'ubermind-brain-visuals-1';
export const SIZE = { w: 1200, h: 1700 };
export const HOME = '00 Home';
export const BRAIN_DIR = '00 Home/Brain';
export const SVG_LABELED = `${BRAIN_DIR}/UberMind Brain.svg`;
export const SVG_CANVAS = `${BRAIN_DIR}/UberMind Brain (canvas background).svg`;
export const CANVAS = `${HOME}/UberMind Brain.canvas`;
export const HERO = `${HOME}/UberMind Brain.md`;
export const SNIPPET = 'ubermind-neural';
// Rendered cortex (docs/ubermind-cortex): a WebGL point cloud in which every light is a real record.
export const VIDEO = `${BRAIN_DIR}/UberMind Cortex.mp4`;
export const POSTER = `${BRAIN_DIR}/UberMind Cortex.jpg`;
export const CANVAS_IMG = `${BRAIN_DIR}/UberMind Cortex canvas.jpg`;
export const LIVE_URL = 'https://claude.ai/artifact/AiJ5HaJhd3zHhiwXkaX3CY';
export const DEFAULT_MEDIA = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'ubermind-cortex');
const MEDIA_FILES = { 'UberMind Cortex.mp4': VIDEO, 'UberMind Cortex.jpg': POSTER, 'UberMind Cortex canvas.jpg': CANVAS_IMG };
/** The media dir is usable only when every file is there; otherwise the procedural SVG stays the fallback. */
export function readMedia(dir) {
  if (!dir || !existsSync(join(dir, 'anchors.json')) || !Object.keys(MEDIA_FILES).every(f => existsSync(join(dir, f)))) return null;
  return { dir, anchors: JSON.parse(readFileSync(join(dir, 'anchors.json'), 'utf8')) };
}

// ---------------------------------------------------------------------------
// Regions: anatomy -> vault folder
// ---------------------------------------------------------------------------

export const REGIONS = [
  { id: 'prefrontal', name: 'Prefrontal cortex', role: 'Will and command', what: 'START HERE and the maps', body: 'Sets goals and holds the plan.', folders: ['00 Home'], color: '#FF6A5C', area: 'prefrontal', anchor: [235, 330], side: 'L' },
  { id: 'frontal', name: 'Frontal lobe', role: 'Strategy', what: 'the 52 doctrine cards', body: 'Reasons, weighs options and decides.', folders: ['03 Doctrine Cards'], color: '#FF9B42', area: 'frontal', anchor: [400, 250], side: 'L' },
  { id: 'motor', name: 'Motor cortex', role: 'Moves', what: 'the game theory lab', body: 'Turns a decision into a movement.', folders: ['09 Game Theory Lab'], color: '#FFD447', area: 'motor', anchor: [560, 175], side: 'L' },
  { id: 'parietal', name: 'Parietal lobe', role: 'Integration', what: 'cross-domain synthesis', body: 'Joins the senses into one picture.', folders: ['11 Cross-Domain Synthesis'], color: '#8FE36B', area: 'parietal', anchor: [760, 215], side: 'R' },
  { id: 'occipital', name: 'Occipital lobe', role: 'Seeing evidence', what: 'research and evidence', body: 'Sees.', folders: ['10 Research and Evidence'], color: '#39D0C4', area: 'occipital', anchor: [985, 430], side: 'R' },
  { id: 'temporal', name: 'Temporal lobe', role: 'Language and books', what: 'the full-text books and the thinkers', body: 'Language, reading, meaning.', folders: ['05 Books and Editions', '04 Thinkers'], color: '#4A90FF', area: 'temporal', anchor: [790, 545], side: 'R' },
  { id: 'hippocampus', name: 'Hippocampus', role: 'Exact memory', what: 'the byte-exact source archive', body: 'Stores memories so they can be recalled.', folders: ['13 Source Archive'], color: '#B46BFF', area: 'hippocampus', anchor: [655, 580], side: 'L' },
  { id: 'amygdala', name: 'Amygdala', role: 'Threat and gaps', what: 'missing sources and the Ω51 red team', body: 'Detects threat before you think about it.', folders: ['14 Missing Sources'], extra: ['02 Omega Layers/Ω51 layer.md'], color: '#FF3D6E', area: 'amygdala', anchor: [510, 588], side: 'L' },
  { id: 'limbic', name: 'Limbic system', role: 'Emotion and power', what: "Greene's 81 topics + Ω46 human layer", body: 'Emotion, bonding, status and drive.', folders: ['08 Greene Topic Router', '06 Research Domains'], color: '#FF5CCF', area: 'cingulate', anchor: [620, 330], side: 'R' },
  { id: 'thalamus', name: 'Thalamus', role: 'Relay', what: 'the Ω layers that route between cards', body: 'Relays every signal to the right region.', folders: ['02 Omega Layers'], color: '#F2F4FF', area: 'thalamus', anchor: [655, 445], side: 'R' },
  { id: 'cerebellum', name: 'Cerebellum', role: 'Calibration', what: 'falsifiers, experiments and validation', body: 'Corrects error and fine-tunes every movement.', folders: ['12 Experiments and Falsifiers', '15 Validation'], color: '#8A7DFF', area: 'cerebellum', anchor: [930, 690], side: 'R' },
  { id: 'brainstem', name: 'Brainstem', role: 'Survival core', what: 'the constitution and PHOENIX', body: 'Keeps you alive without being asked.', folders: ['01 Constitution and PHOENIX'], color: '#BFE6FF', area: 'brainstem', anchor: [700, 735], side: 'R' }
];

const SEG_NAMES = ['C1', 'C2', 'C3', 'T1', 'T2', 'T3', 'L1', 'L2', 'S'];
const SEG_COLORS = ['#E8F4FF', '#E2EEFF', '#DCE8FF', '#D6E2FF', '#D0DCFF', '#CAD6FF', '#C4D0FF', '#BECAFF', '#B8C4FF'];
export const SEGMENTS = SEG_NAMES.map((name, i) => {
  const a = i * 100 + 1; const b = Math.min(890, a + 99);
  const range = `${String(a).padStart(4, '0')}-${String(b).padStart(4, '0')}`;
  return { id: `spine-${name.toLowerCase()}`, name: `Spine ${name}`, role: `Founder ideas ${range.replace('-', '–')}`, range, folders: [`07 Founder Ideas/${range}`], color: SEG_COLORS[i], side: i % 2 ? 'R' : 'L', y: 860 + i * 95 };
});

// Signals between regions (hub-to-hub links; they shape the graph view).
export const PATHWAYS = [
  ['brainstem', 'thalamus'], ['brainstem', 'cerebellum'], ['thalamus', 'prefrontal'], ['thalamus', 'frontal'], ['thalamus', 'motor'],
  ['thalamus', 'parietal'], ['thalamus', 'occipital'], ['thalamus', 'temporal'], ['thalamus', 'limbic'], ['limbic', 'amygdala'],
  ['limbic', 'hippocampus'], ['limbic', 'prefrontal'], ['amygdala', 'prefrontal'], ['hippocampus', 'temporal'], ['cerebellum', 'motor'],
  ['prefrontal', 'frontal'], ['frontal', 'motor'], ['parietal', 'occipital'], ['parietal', 'temporal'],
  ['spine-c1', 'brainstem'], ...SEGMENTS.slice(1).map((s, i) => [s.id, SEGMENTS[i].id])
];

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------

const f = n => Math.round(n * 10) / 10;
export function rng(seed) {
  let s = seed | 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function smoothPath(pts, closed = false) {
  const n = pts.length; if (n < 2) return '';
  const P = i => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p0 = P(i - 1); const p1 = P(i); const p2 = P(i + 1); const p3 = P(i + 2);
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)},${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)},${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])},${f(p2[1])}`;
  }
  return closed ? `${d}Z` : d;
}

export function sampleSpline(pts, closed = false, per = 10) {
  const n = pts.length; const out = [];
  const P = i => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p0 = P(i - 1); const p1 = P(i); const p2 = P(i + 1); const p3 = P(i + 2);
    for (let k = 0; k < per; k++) {
      const t = k / per; const t2 = t * t; const t3 = t2 * t;
      out.push([0, 1].map(j => 0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}

export function inPoly([x, y], poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]; const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

// Lateral (left side) view, front of the head on the left.
export const CEREBRUM = [[150, 400], [175, 300], [250, 205], [360, 140], [480, 105], [610, 100], [740, 125], [860, 180], [960, 270], [1030, 370], [1050, 460], [1020, 535], [950, 580], [860, 600], [790, 612], [700, 645], [590, 660], [480, 640], [420, 600], [395, 552], [380, 522], [330, 515], [240, 495], [175, 455]];
export const CEREBELLUM = [[770, 615], [860, 598], [960, 572], [1025, 590], [1048, 650], [1020, 722], [945, 765], [850, 768], [790, 735], [760, 680]];
export const BRAINSTEM = [[640, 540], [632, 600], [622, 660], [628, 712], [660, 752], [690, 792], [734, 794], [752, 752], [756, 690], [748, 620], [735, 560]];
export const SPINE_LINE = [[712, 790], [706, 880], [702, 960], [708, 1040], [722, 1120], [738, 1200], [748, 1280], [746, 1350], [736, 1420], [724, 1490], [716, 1560], [714, 1620], [720, 1680]];
const CORD_END_Y = 1440;

// Lobe partition (polygons are clipped by the cerebrum outline when drawn).
export const LOBES = {
  prefrontal: [[0, 0], [300, 0], [290, 900], [0, 900]],
  frontal: [[300, 0], [530, 0], [530, 100], [458, 505], [380, 525], [380, 900], [290, 900]],
  motor: [[530, 0], [625, 0], [600, 100], [528, 486], [458, 505], [530, 100]],
  parietal: [[625, 0], [915, 0], [905, 180], [878, 430], [800, 470], [760, 425], [528, 486], [600, 100]],
  occipital: [[915, 0], [1300, 0], [1300, 900], [848, 900], [848, 600], [800, 470], [878, 430], [905, 180]],
  temporal: [[380, 525], [760, 425], [800, 470], [848, 600], [848, 900], [380, 900]]
};
const color = id => (REGIONS.find(r => r.id === id) || {}).color;
export const lobeAt = p => Object.keys(LOBES).find(k => inPoly(p, LOBES[k])) || 'occipital';

function arc(line) {
  const s = [0];
  for (let i = 1; i < line.length; i++) s.push(s[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const at = d => {
    let i = s.findIndex(v => v >= d); if (i < 0) i = line.length - 1; if (i === 0) i = 1;
    const t = (d - s[i - 1]) / (s[i] - s[i - 1] || 1); const a = line[i - 1]; const b = line[i];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], t: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] };
  };
  return { length: s[s.length - 1], at, sAtY: y => s[Math.max(0, line.findIndex(p => p[1] >= y))] };
}
const SPINE = sampleSpline(SPINE_LINE, false, 16);
const SPINE_ARC = arc(SPINE);
export const spineX = y => { const i = SPINE.findIndex(p => p[1] >= y); return SPINE[Math.max(0, i)][0]; };

const hex = (c, a) => { const n = parseInt(c.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const mix = (a, b, t) => { const x = parseInt(a.slice(1), 16); const y = parseInt(b.slice(1), 16); const ch = s => Math.round(((x >> s) & 255) * (1 - t) + ((y >> s) & 255) * t); return `#${[16, 8, 0].map(s => ch(s).toString(16).padStart(2, '0')).join('')}`; };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------------------------------------------------------------------------
// SVG
// ---------------------------------------------------------------------------

function sulci(rand, outline) {
  const major = [
    [[380, 525], [480, 500], [600, 470], [700, 440], [760, 425], [805, 392]],
    [[602, 102], [588, 180], [574, 255], [552, 345], [538, 420], [528, 486]],
    [[532, 112], [517, 200], [497, 300], [477, 400], [460, 500]],
    [[668, 116], [650, 210], [630, 300], [612, 380], [598, 460]],
    [[520, 190], [440, 196], [360, 216], [280, 262]],
    [[500, 332], [420, 342], [340, 362], [262, 395]],
    [[640, 300], [720, 280], [800, 300], [870, 332], [935, 372]],
    [[905, 182], [896, 300], [880, 430]],
    [[430, 577], [540, 556], [650, 530], [760, 500], [832, 480]],
    [[465, 616], [570, 612], [680, 592], [790, 562], [842, 540]],
    [[962, 322], [990, 420], [992, 500]]
  ];
  const base = { prefrontal: 185, frontal: 182, motor: 101, parietal: 345, occipital: 95, temporal: -15 };
  const lines = [];
  const pick = () => { for (;;) { const p = [150 + rand() * 900, 100 + rand() * 560]; if (inPoly(p, outline)) return p; } };
  // A smooth direction field makes neighbouring folds wind together, as gyri do.
  const field = (x, y, lobe) => (base[lobe] * Math.PI) / 180 + 1.25 * Math.sin(x / 41 + y / 57) + 0.95 * Math.cos(y / 31 - x / 67) + 0.5 * Math.sin((x + y) / 19);
  for (let n = 0; n < 560; n++) {
    let p = pick(); const lobe = lobeAt(p); const pts = [p];
    const len = 22 + rand() * 80; const flip = rand() < 0.5 ? 0 : Math.PI;
    for (let d = 0; d < len; d += 6) {
      const ang = field(p[0], p[1], lobe) + flip + (rand() - 0.5) * 0.35;
      p = [p[0] + Math.cos(ang) * 6, p[1] + Math.sin(ang) * 6];
      if (!inPoly(p, outline)) break;
      pts.push(p);
      if (rand() < 0.035 && pts.length > 3) {
        let q = p; const b = ang + (rand() < 0.5 ? 1 : -1) * (1 + rand() * 0.5); const br = [q];
        for (let e = 0; e < 10 + rand() * 18; e += 6) { q = [q[0] + Math.cos(b) * 6, q[1] + Math.sin(b) * 6]; if (!inPoly(q, outline)) break; br.push(q); }
        if (br.length > 2) lines.push({ pts: br, lobe, w: 0.75 });
      }
    }
    if (pts.length > 3) lines.push({ pts, lobe, w: 0.85 + rand() * 0.35 });
  }
  // Resample the landmark sulci and let them meander, so none reads as a ruled line.
  const wiggle = pts => {
    const dense = sampleSpline(pts, false, 6); const out = [];
    for (let i = 0; i < dense.length; i++) {
      const a = dense[Math.max(0, i - 1)]; const c = dense[Math.min(dense.length - 1, i + 1)];
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; const nx = -(c[1] - a[1]) / len; const ny = (c[0] - a[0]) / len;
      const amp = 5.5 * Math.sin(i * 0.9 + pts[0][0]) + 3 * Math.sin(i * 2.3 + pts[0][1]);
      out.push([dense[i][0] + nx * amp, dense[i][1] + ny * amp]);
    }
    return out;
  };
  return { major: major.map(wiggle), lines };
}

/**
 * The brain + spinal cord as SVG. labels: draw region callouts and the title (for notes);
 * without labels it is the canvas background (canvas nodes provide the labels).
 * animate: SMIL impulses and twinkles (works when Obsidian shows the SVG as an image).
 */
export function brainSvg({ labels = true, animate = true, seed = 52890 } = {}) {
  const rand = rng(seed);
  const outline = sampleSpline(CEREBRUM, true, 10);
  const { major, lines } = sulci(rand, outline);
  const vb = labels ? '-340 -150 1880 2010' : `0 0 ${SIZE.w} ${SIZE.h}`;
  const o = [];
  const A = (s) => (animate ? s : '');
  o.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${labels ? 1880 : SIZE.w}" height="${labels ? 2010 : SIZE.h}" font-family="Inter, Roboto, 'Segoe UI', system-ui, sans-serif">`);
  o.push(`<title>UberMind nervous system</title><desc>The UberMind vault drawn as a brain and spinal cord. Each region names the vault folder that plays that role. Generated by ${BRAIN_VISUALS_VERSION}.</desc>`);
  o.push('<defs>');
  o.push('<radialGradient id="bg" cx="50%" cy="32%" r="75%"><stop offset="0" stop-color="#141a46"/><stop offset=".45" stop-color="#070a1f"/><stop offset="1" stop-color="#010208"/></radialGradient>');
  o.push('<radialGradient id="cortex" cx="42%" cy="30%" r="70%"><stop offset="0" stop-color="#2a2f6e"/><stop offset=".6" stop-color="#151741"/><stop offset="1" stop-color="#0a0b22"/></radialGradient>');
  o.push('<radialGradient id="sheen" cx="35%" cy="22%" r="55%"><stop offset="0" stop-color="#ffffff" stop-opacity=".22"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>');
  o.push('<linearGradient id="cord" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#38BDF8"/><stop offset=".5" stop-color="#818CF8"/><stop offset="1" stop-color="#FF4FD8"/></linearGradient>');
  o.push('<radialGradient id="cbl" cx="45%" cy="35%" r="70%"><stop offset="0" stop-color="#2f4a1a"/><stop offset="1" stop-color="#0c1407"/></radialGradient>');
  o.push('<linearGradient id="stem" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0b2a44"/><stop offset=".5" stop-color="#1b5d8a"/><stop offset="1" stop-color="#0b2a44"/></linearGradient>');
  o.push('<filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>');
  o.push('<filter id="bigglow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="9"/></filter>');
  o.push('<filter id="inner"><feGaussianBlur stdDeviation="14"/></filter>');
  o.push('<filter id="shade" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="4"/></filter>');
  o.push('<filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="26"/></filter>');
  o.push(`<clipPath id="cc"><path d="${smoothPath(CEREBRUM, true)}"/></clipPath>`);
  o.push(`<clipPath id="cb"><path d="${smoothPath(CEREBELLUM, true)}"/></clipPath>`);
  o.push(`<clipPath id="bs"><path d="${smoothPath(BRAINSTEM, true)}"/></clipPath>`);
  o.push('</defs>');
  o.push(`<rect x="${labels ? -340 : 0}" y="${labels ? -150 : 0}" width="${labels ? 1880 : SIZE.w}" height="${labels ? 2010 : SIZE.h}" fill="url(#bg)"/>`);

  // star dust
  o.push('<g fill="#cfe3ff">');
  for (let i = 0; i < 230; i++) {
    const x = (labels ? -340 : 0) + rand() * (labels ? 1880 : SIZE.w); const y = (labels ? -150 : 0) + rand() * (labels ? 2010 : SIZE.h);
    o.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(0.4 + rand() * 1.1)}" opacity="${f(0.08 + rand() * 0.3)}"/>`);
  }
  o.push('</g>');

  // ---- spinal nerves (31 pairs) behind the column
  const L = SPINE_ARC.length; const s0 = SPINE_ARC.sAtY(820); const sEnd = SPINE_ARC.sAtY(1560);
  const levels = [...Array(7).fill(0.8), ...Array(12).fill(1), ...Array(5).fill(1.3)];
  const total = levels.reduce((a, b) => a + b, 0); const unit = (sEnd - s0) / total;
  const verts = []; let acc = s0;
  levels.forEach((w, i) => { verts.push({ s: acc + (w * unit) / 2, h: w * unit, i, kind: i < 7 ? 'C' : i < 19 ? 'T' : 'L' }); acc += w * unit; });
  const nerveColor = i => (i < 15 ? mix('#00F0FF', '#8B5CF6', i / 15) : mix('#8B5CF6', '#FF4FD8', (i - 15) / 16));
  o.push('<g fill="none" stroke-linecap="round" filter="url(#glow)">');
  for (let i = 0; i < 31; i++) {
    const s = i < 24 ? verts[i].s : sEnd + ((i - 23) / 8) * (L - sEnd - 10);
    const { p, t } = SPINE_ARC.at(Math.min(s, L - 1)); const a = [-t[1], t[0]]; // anterior (left)
    const big = i >= 19 ? 1.9 : i >= 7 ? 1.15 : 0.9; const c = nerveColor(i);
    for (const side of [1, -1]) {
      const reach = (side === 1 ? 150 : 70) * big * (0.8 + rand() * 0.35);
      const drop = (side === 1 ? 70 : 40) * big;
      const e = [p[0] + a[0] * reach * side + t[0] * drop, p[1] + a[1] * reach * side + t[1] * drop];
      const c1 = [p[0] + a[0] * 30 * side, p[1] + a[1] * 30 * side + 4];
      o.push(`<path d="M${f(p[0])},${f(p[1])} Q${f(c1[0])},${f(c1[1])} ${f(e[0])},${f(e[1])}" stroke="${c}" stroke-width="${f(1.1 + big * 0.7)}" opacity=".55"/>`);
      for (let k = 0; k < 3; k++) {
        const m = [p[0] + (e[0] - p[0]) * (0.45 + k * 0.17), p[1] + (e[1] - p[1]) * (0.45 + k * 0.17)];
        const ang = Math.atan2(e[1] - p[1], e[0] - p[0]) + (rand() - 0.3) * 1.2;
        const len = 20 + rand() * 45 * big;
        o.push(`<path d="M${f(m[0])},${f(m[1])} l${f(Math.cos(ang) * len)},${f(Math.sin(ang) * len)}" stroke="${c}" stroke-width=".8" opacity=".38"/>`);
      }
    }
  }
  o.push('</g>');

  // ---- vertebral column
  o.push('<g>');
  for (const v of verts) {
    const { p, t } = SPINE_ARC.at(v.s); const a = [-t[1], t[0]];
    const deg = (Math.atan2(t[1], t[0]) * 180) / Math.PI - 90;
    const w = v.kind === 'C' ? 34 : v.kind === 'T' ? 42 : 54; const h = v.h * 0.74;
    const c = [p[0] + a[0] * (w / 2 + 22), p[1] + a[1] * (w / 2 + 22)];
    o.push(`<rect x="${f(-w / 2)}" y="${f(-h / 2)}" width="${w}" height="${f(h)}" rx="7" transform="translate(${f(c[0])},${f(c[1])}) rotate(${f(deg)})" fill="rgba(120,160,255,.07)" stroke="rgba(170,200,255,.38)" stroke-width="1.2"/>`);
    const sp = [p[0] - a[0] * 34, p[1] - a[1] * 34];
    o.push(`<path d="M${f(p[0] - a[0] * 16)},${f(p[1] - a[1] * 16 - h * 0.2)} L${f(sp[0] - a[0] * 14)},${f(sp[1] + h * 0.35)} L${f(sp[0] - a[0] * 6)},${f(sp[1] + h * 0.5)} L${f(p[0] - a[0] * 16)},${f(p[1] - a[1] * 16 + h * 0.25)}Z" fill="rgba(120,160,255,.05)" stroke="rgba(170,200,255,.25)" stroke-width="1"/>`);
  }
  const sac = SPINE_ARC.at(sEnd + 20).p;
  o.push(`<path d="M${f(sac[0] - 78)},${f(sac[1] - 12)} Q${f(sac[0] - 40)},${f(sac[1] - 20)} ${f(sac[0] + 6)},${f(sac[1] - 8)} L${f(sac[0] + 2)},${f(sac[1] + 120)} Q${f(sac[0] - 30)},${f(sac[1] + 70)} ${f(sac[0] - 78)},${f(sac[1] - 12)}Z" fill="rgba(120,160,255,.07)" stroke="rgba(170,200,255,.35)" stroke-width="1.2"/>`);
  o.push('</g>');

  // ---- spinal cord + cauda equina
  const sCordEnd = SPINE_ARC.sAtY(CORD_END_Y);
  const left = []; const right = [];
  for (let s = 0; s <= sCordEnd; s += 6) {
    const { p, t } = SPINE_ARC.at(s); const a = [-t[1], t[0]]; const u = s / sCordEnd;
    const hw = u < 0.82 ? 15 - u * 6 : 15 - 0.82 * 6 - ((u - 0.82) / 0.18) * 7.5;
    left.push([p[0] + a[0] * hw, p[1] + a[1] * hw]); right.unshift([p[0] - a[0] * hw, p[1] - a[1] * hw]);
  }
  const conus = SPINE_ARC.at(sCordEnd).p;
  o.push('<g fill="none" stroke="#FF4FD8" stroke-linecap="round" opacity=".7">');
  for (let k = 0; k < 12; k++) {
    const dx = (k - 5.5) * 6; const end = [conus[0] + dx * 1.4 - 6, 1660 + rand() * 30];
    o.push(`<path d="M${f(conus[0] + dx * 0.15)},${f(conus[1])} C${f(conus[0] + dx * 0.5)},${f(conus[1] + 80)} ${f(end[0] - dx * 0.2)},${f(end[1] - 90)} ${f(end[0])},${f(end[1])}" stroke-width=".9"/>`);
  }
  o.push('</g>');
  const cordPath = `M${[...left, ...right].map(p => `${f(p[0])},${f(p[1])}`).join(' L')}Z`;
  o.push(`<path d="${cordPath}" fill="url(#cord)" opacity=".35" filter="url(#bigglow)"/>`);
  o.push(`<path d="${cordPath}" fill="url(#cord)" opacity=".85" stroke="#dff7ff" stroke-width="1.1"/>`);
  const centre = SPINE.filter(p => p[1] <= CORD_END_Y);
  const centreD = `M${centre.map(p => `${f(p[0])},${f(p[1])}`).join(' L')}`;
  o.push(`<path d="${centreD}" fill="none" stroke="#ffffff" stroke-width="1.4" opacity=".55"/>`);
  if (animate) {
    o.push(`<path d="${centreD}" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round" stroke-dasharray="10 170" filter="url(#glow)" opacity=".95"><animate attributeName="stroke-dashoffset" values="0;360" dur="2.4s" repeatCount="indefinite"/></path>`);
  }

  // ---- brainstem
  o.push(`<path d="${smoothPath(BRAINSTEM, true)}" fill="url(#stem)" stroke="#7dd3fc" stroke-width="1.6" filter="url(#glow)"/>`);
  o.push('<g clip-path="url(#bs)" fill="none" stroke="#bae6fd" stroke-width="1" opacity=".45">');
  for (let y = 645; y <= 735; y += 10) o.push(`<path d="M615,${y} Q690,${y + 14} 760,${y - 4}"/>`);
  o.push('</g>');

  // ---- cerebellum (folia)
  o.push(`<path d="${smoothPath(CEREBELLUM, true)}" fill="url(#cbl)" stroke="#bef264" stroke-width="1.8" filter="url(#glow)"/>`);
  o.push('<g clip-path="url(#cb)" fill="none" stroke-linecap="round">');
  const cbPoly = sampleSpline(CEREBELLUM, true, 12);
  const span = x => { const ys = []; for (let i = 0, j = cbPoly.length - 1; i < cbPoly.length; j = i++) { const [x1, y1] = cbPoly[j]; const [x2, y2] = cbPoly[i]; if ((x1 <= x) !== (x2 <= x)) ys.push(y1 + ((x - x1) * (y2 - y1)) / (x2 - x1)); } return ys.length >= 2 ? [Math.min(...ys), Math.max(...ys)] : null; };
  for (let k = 1; k < 24; k++) {
    const pts = [];
    for (let x = 752; x <= 1056; x += 6) { const sp = span(x); if (!sp) continue; const t = k / 24; pts.push([x, sp[0] + (sp[1] - sp[0]) * t + Math.sin(x / 13 + k * 1.7) * 1.6]); }
    if (pts.length < 3) continue;
    o.push(`<path d="${smoothPath(pts)}" stroke="#05080a" stroke-width="3.4" opacity=".8"/><path d="${smoothPath(pts)}" stroke="#bef264" stroke-width="1" opacity="${f(0.3 + 0.45 * (1 - Math.abs(k - 12) / 12))}" transform="translate(0,-1.6)"/>`);
  }
  o.push('</g>');

  // ---- cerebrum
  const cd = smoothPath(CEREBRUM, true);
  o.push(`<path d="${cd}" fill="#7fe6ff" opacity=".16" filter="url(#bigglow)"/>`);
  o.push(`<path d="${cd}" fill="url(#cortex)"/>`);
  o.push('<g clip-path="url(#cc)">');
  o.push('<g filter="url(#soft)">');
  for (const [k, poly] of Object.entries(LOBES)) o.push(`<polygon points="${poly.map(p => p.join(',')).join(' ')}" fill="${color(k)}" opacity=".34"/>`);
  o.push('</g>');
  o.push(`<path d="${cd}" fill="none" stroke="#000" stroke-width="60" opacity=".55" filter="url(#inner)"/>`);
  o.push('<g fill="none" stroke-linecap="round" stroke-linejoin="round" filter="url(#shade)" opacity=".55">');
  for (const l of lines) o.push(`<path d="${smoothPath(l.pts)}" stroke="#000" stroke-width="${f(13 * l.w)}"/>`);
  for (const m of major) o.push(`<path d="${smoothPath(m)}" stroke="#000" stroke-width="16"/>`);
  o.push('</g>');
  o.push('<g fill="none" stroke-linecap="round" stroke-linejoin="round">');
  for (const l of lines) o.push(`<path d="${smoothPath(l.pts)}" stroke="#03040c" stroke-width="${f(5.4 * l.w)}" opacity=".85"/>`);
  for (const m of major) o.push(`<path d="${smoothPath(m)}" stroke="#020208" stroke-width="7" opacity=".9"/>`);
  o.push('</g><g fill="none" stroke-linecap="round" stroke-linejoin="round" filter="url(#glow)">');
  for (const l of lines) o.push(`<path d="${smoothPath(l.pts)}" stroke="${mix(color(l.lobe), '#ffffff', 0.25)}" stroke-width="${f(1 * l.w)}" opacity=".5" transform="translate(-2.2,-2.2)"/>`);
  for (const m of major) { const lobe = lobeAt(m[Math.floor(m.length / 2)]); o.push(`<path d="${smoothPath(m)}" stroke="${mix(color(lobe), '#ffffff', 0.3)}" stroke-width="1.4" opacity=".7" transform="translate(-2.4,-2.4)"/>`); }
  o.push('</g>');
  o.push(`<path d="${cd}" fill="url(#sheen)"/>`);
  o.push('</g>');
  o.push(`<path d="${cd}" fill="none" stroke="#7fe6ff" stroke-width="9" opacity=".25" filter="url(#bigglow)"/>`);
  o.push(`<path d="${cd}" fill="none" stroke="#d9f7ff" stroke-width="2.2" filter="url(#glow)"/>`);

  // ---- deep structures (x-ray)
  o.push('<g fill="none" stroke-linecap="round" filter="url(#glow)">');
  o.push('<path d="M455,410 C470,330 560,300 650,302 C740,304 800,330 820,395 C800,375 760,352 700,350 C620,348 530,350 475,420Z" fill="rgba(220,235,255,.1)" stroke="rgba(220,235,255,.45)" stroke-width="1.4"/>');
  o.push(`<path d="M430,400 C440,300 540,262 650,262 C760,262 840,300 850,380" stroke="${color('limbic')}" stroke-width="3" stroke-dasharray="9 7" opacity=".85"/>`);
  o.push(`<ellipse cx="655" cy="445" rx="48" ry="29" fill="${hex('#F4F7FF', 0.14)}" stroke="${hex('#F4F7FF', 0.6)}" stroke-width="1.6"/><ellipse cx="655" cy="445" rx="20" ry="12" fill="${hex('#F4F7FF', 0.35)}"/>`);
  o.push(`<path d="M560,592 C610,600 660,596 705,580 C740,568 768,548 778,528 C786,512 774,502 764,512" stroke="${color('hippocampus')}" stroke-width="7" opacity=".75"/>`);
  o.push(`<ellipse cx="510" cy="588" rx="21" ry="14" fill="${hex('#FF2E4D', 0.45)}" stroke="#FF2E4D" stroke-width="2"/>`);
  o.push('</g>');

  // ---- thalamocortical radiations
  const targets = ['prefrontal', 'frontal', 'motor', 'parietal', 'occipital', 'temporal'].map(id => REGIONS.find(r => r.id === id));
  o.push('<g fill="none" stroke-linecap="round">');
  targets.forEach((r, i) => {
    const [x, y] = r.anchor; const mx = (655 + x) / 2 + (y < 445 ? 0 : 30); const my = (445 + y) / 2 - 60;
    const d = `M655,445 Q${f(mx)},${f(my)} ${x},${y}`;
    o.push(`<path d="${d}" stroke="${r.color}" stroke-width="1" opacity=".14"/>`);
    if (animate) o.push(`<path d="${d}" stroke="${mix(r.color, '#ffffff', 0.5)}" stroke-width="3.2" stroke-dasharray="8 120" filter="url(#glow)"><animate attributeName="stroke-dashoffset" values="128;0" dur="${f(1.6 + i * 0.27)}s" repeatCount="indefinite"/></path>`);
  });
  o.push('</g>');

  // ---- neurons and their connections
  const cells = [];
  for (let n = 0; n < 340; n++) { const p = [150 + rand() * 900, 100 + rand() * 560]; if (inPoly(p, outline)) cells.push(p); }
  o.push('<g stroke-width=".7" fill="none">');
  for (let i = 0; i < cells.length; i++) {
    const near = cells.map((q, j) => [j, Math.hypot(q[0] - cells[i][0], q[1] - cells[i][1])]).filter(([j, d]) => j > i && d < 62).slice(0, 2);
    for (const [j] of near) o.push(`<path d="M${f(cells[i][0])},${f(cells[i][1])} L${f(cells[j][0])},${f(cells[j][1])}" stroke="${mix(color(lobeAt(cells[i])), '#ffffff', 0.5)}" opacity=".22"/>`);
  }
  o.push('</g>');
  // Static cells share one glow filter; the few twinkling ones stay unfiltered so animating them is cheap.
  const still = []; const twinkling = [];
  for (const p of cells) {
    const c = mix(color(lobeAt(p)), '#ffffff', 0.4); const r = 0.8 + rand() * 1.9; const op = 0.45 + rand() * 0.5;
    if (animate && twinkling.length < 36 && rand() < 0.2) twinkling.push(`<circle cx="${f(p[0])}" cy="${f(p[1])}" r="${f(r + 1)}" fill="${c}"><animate attributeName="opacity" values=".1;1;.1" dur="${f(1.5 + rand() * 2.5)}s" begin="${f(rand() * 3)}s" repeatCount="indefinite"/></circle>`);
    else still.push(`<circle cx="${f(p[0])}" cy="${f(p[1])}" r="${f(r)}" fill="${c}" opacity="${f(op)}"/>`);
  }
  o.push(`<g filter="url(#glow)">${still.join('')}</g>`, `<g>${twinkling.join('')}</g>`);

  if (labels) o.push(labelLayer(animate));
  o.push('</svg>');
  return o.join('\n');
}

/** Label rows for both the labeled SVG and the canvas: [{item, y}] per side, spaced so text never overlaps. */
export function labelRows(placed = null) {
  const items = placed || [...REGIONS.map(r => ({ ...r, ay: r.anchor[1] })), ...SEGMENTS.map(s => ({ ...s, anchor: [spineX(s.y), s.y], ay: s.y }))];
  const rows = { L: [], R: [] };
  for (const side of ['L', 'R']) {
    let last = -Infinity;
    for (const it of items.filter(i => i.side === side).sort((a, b) => a.ay - b.ay)) { const y = Math.max(it.ay, last + 100); rows[side].push({ item: it, y }); last = y; }
    // pushing labels down drifts them below their anchors: re-centre the column on the anchors
    const r = rows[side]; if (!r.length) continue;
    const drift = r.reduce((a, x) => a + x.y - x.item.ay, 0) / r.length; const up = Math.min(drift, r[0].y + 40);
    for (const x of r) x.y = Math.round(x.y - up);
  }
  return rows;
}

function labelLayer(animate) {
  const o = ['<g>'];
  o.push('<text x="600" y="-70" text-anchor="middle" font-size="74" font-weight="800" letter-spacing="22" fill="#eaf6ff" filter="url(#glow)">UBERMIND</text>');
  o.push('<text x="600" y="-22" text-anchor="middle" font-size="22" letter-spacing="5" fill="#9fb4ff">ONE NERVOUS SYSTEM · 52 DOCTRINES · 890 FOUNDER IDEAS · 81 GREENE TOPICS</text>');
  const rows = labelRows();
  for (const side of ['L', 'R']) {
    for (const { item, y } of rows[side]) {
      const [ax, ay] = item.anchor; const lx = side === 'L' ? 96 : 1104; const kx = side === 'L' ? lx + 26 : lx - 26;
      o.push(`<path d="M${lx},${y} L${kx},${y} L${f(ax)},${f(ay)}" fill="none" stroke="${item.color}" stroke-width="1.6" opacity=".85"/>`);
      o.push(`<circle cx="${f(ax)}" cy="${f(ay)}" r="5.5" fill="${item.color}" filter="url(#glow)"/>`);
      if (animate) o.push(`<circle cx="${f(ax)}" cy="${f(ay)}" r="6" fill="none" stroke="${item.color}" stroke-width="2"><animate attributeName="r" values="6;20" dur="2.6s" repeatCount="indefinite"/><animate attributeName="opacity" values=".9;0" dur="2.6s" repeatCount="indefinite"/></circle>`);
      const anchor = side === 'L' ? 'end' : 'start'; const tx = side === 'L' ? lx - 10 : lx + 10;
      o.push(`<text x="${tx}" y="${y - 8}" text-anchor="${anchor}" font-size="25" font-weight="800" letter-spacing="2.5" fill="${item.color}" filter="url(#glow)">${esc(item.name.toUpperCase())}</text>`);
      o.push(`<text x="${tx}" y="${y + 18}" text-anchor="${anchor}" font-size="18" font-weight="600" fill="#e6ebff">${esc(item.role)}</text>`);
      if (item.what) o.push(`<text x="${tx}" y="${y + 40}" text-anchor="${anchor}" font-size="16" fill="#9fb0e8">${esc(item.what)}</text>`);
    }
  }
  o.push('<text x="600" y="1838" text-anchor="middle" font-size="17" fill="#7f8bc4">Anatomy is a map, not a claim: each region names the vault folder that plays that role.</text>');
  o.push('</g>');
  return o.join('\n');
}

// ---------------------------------------------------------------------------
// Obsidian: canvas, hub notes, graph colours, CSS
// ---------------------------------------------------------------------------

export const hubPath = item => `${BRAIN_DIR}/${item.name}.md`;
const hubLink = (item, alias) => `[[${hubPath(item).replace(/\.md$/, '')}|${alias ?? item.name}]]`;
const nid = (s) => { let h = 2166136261; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16).padStart(8, '0') + s.length.toString(16).padStart(8, '0'); };

/** JSON Canvas 1.0 (https://jsoncanvas.org/spec/1.0/): brain background group + tappable region labels. */
/** Regions and segments placed on the rendered cortex image (anchors are projected by the renderer). */
export function placedItems(anchors) {
  const at = Object.fromEntries(anchors.areas.map(a => [a.id, a]));
  const put = (it, p) => { const x = Math.round(p.x * SIZE.w); const y = Math.round(p.y * SIZE.h); return { ...it, anchor: [x, y], ay: y, side: p.x < 0.5 ? 'L' : 'R' }; };
  return [...REGIONS.map(r => put(r, at[r.area])), ...SEGMENTS.map((sg, i) => ({ ...put(sg, anchors.spine[i]), side: i % 2 ? 'R' : 'L' }))];
}

/** JSON Canvas 1.0 (https://jsoncanvas.org/spec/1.0/): brain background group + tappable region labels. */
export function brainCanvas(media = null) {
  const nodes = []; const edges = [];
  nodes.push({ id: nid('group'), type: 'group', x: 0, y: 0, width: SIZE.w, height: SIZE.h, label: 'UberMind nervous system', background: media ? CANVAS_IMG : SVG_CANVAS, backgroundStyle: 'ratio' });
  nodes.push({ id: nid('title'), type: 'text', x: 250, y: -300, width: 700, height: 230, text: `# UberMind\n**One nervous system** · 52 doctrines · 890 founder ideas · 81 Greene topics${media ? ' · every light in the picture is a real record' : ''}\n\nTap a label to open that region. [[UberMind Brain|About this map]]` });
  const rows = labelRows(media ? placedItems(media.anchors) : null);
  for (const side of ['L', 'R']) {
    for (const { item, y } of rows[side]) {
      const [ax, ay] = item.anchor;
      const label = { id: nid(`label-${item.id}`), type: 'text', x: side === 'L' ? -500 : 1260, y: Math.round(y - 46), width: 440, height: 96, color: item.color, text: `**${hubLink(item, media ? item.name : item.name.toUpperCase())}**\n${item.role}${item.what ? `\n*${item.what}*` : ''}` };
      const dot = { id: nid(`dot-${item.id}`), type: 'text', x: Math.round(ax - 14), y: Math.round(ay - 14), width: 28, height: 28, color: item.color, text: '' };
      nodes.push(label, dot);
      edges.push({ id: nid(`edge-${item.id}`), fromNode: label.id, fromSide: side === 'L' ? 'right' : 'left', toNode: dot.id, toSide: side === 'L' ? 'left' : 'right', toEnd: 'none', color: item.color });
    }
  }
  return { nodes, edges };
}

function listNotes(vault, rel) {
  const dir = join(vault, rel); if (!existsSync(dir)) return [];
  const out = [];
  const walk = d => { for (const n of readdirSync(d).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) { if (n.startsWith('.')) continue; const p = join(d, n); if (statSync(p).isDirectory()) { if (!(rel === '13 Source Archive' && n === 'sources')) walk(p); } else if (n.endsWith('.md')) out.push(relative(vault, p).split('\\').join('/')); } };
  walk(dir);
  return out;
}

export function hubNote(item, members, books = []) {
  const linked = PATHWAYS.filter(p => p.includes(item.id)).map(p => (p[0] === item.id ? p[1] : p[0]));
  const all = [...REGIONS, ...SEGMENTS];
  const isSeg = item.id.startsWith('spine-');
  return [
    '---', `id: "brain-${item.id}"`, 'type: "brain-region"', `generator: "${BRAIN_VISUALS_VERSION}"`, 'tags:', '  - "ubermind/brain"', `  - "brain/${item.id}"`, 'cssclasses:', '  - "ubermind-brain"', '---', '',
    `# ${item.name} · ${item.role}`, '',
    `> [!abstract] ${isSeg ? 'Spinal segment' : 'Region'}`,
    `> **In a body:** ${isSeg ? 'carries signals between the brain and the body.' : item.body}`,
    `> **In UberMind:** ${isSeg ? `founder ideas ${item.range.replace('-', '–')} (the 890 originals are the spine every region draws on).` : `${item.what}.`}`, '',
    `Back to [[UberMind Brain]] · [[${CANVAS}|open the brain canvas]]`, '',
    '## Signals to', ...linked.map(id => `- ${hubLink(all.find(x => x.id === id))}`), '',
    `## What lives here (${members.length})`, ...members.map(m => `- [[${m.replace(/\.md$/, '')}|${m.split('/').pop().replace(/\.md$/, '')}]]`), '',
    ...(books.length ? [`## Lit in the live cortex (${books.length} books, ${books.reduce((a, b) => a + b.passages, 0).toLocaleString('en-US')} passages)`, `Each passage is one light in this part of the [live cortex](${LIVE_URL}).`, '', ...books.map(b => `- ${b.title}${b.author ? ` · ${b.author}` : ''} · ${b.passages.toLocaleString('en-US')} passages`), ''] : []),
    '_The anatomy is a navigation map, not a claim about neuroscience._', ''
  ].join('\n');
}

export function heroNote(counts, media = null) {
  // Inside a table the alias pipe must be escaped, or Obsidian splits the cell.
  const rows = [...REGIONS, ...SEGMENTS].map(r => `| <span style="color:${r.color}">●</span> ${hubLink(r).replace('|', '\\|')} | ${r.role} | ${r.what || 'founder ideas'} | ${counts[r.id] ?? 0} |`);
  return [
    '---', 'id: "brain-home"', 'type: "brain-map"', `generator: "${BRAIN_VISUALS_VERSION}"`, 'tags:', '  - "ubermind/brain"', 'cssclasses:', '  - "ubermind-brain"', '---', '',
    '# UberMind · one nervous system', '',
    ...(media ? [
      `![[${VIDEO}]]`, '',
      `**106,842 records. One mind.** Every light is a real record: 105,657 book passages, the 890 founder ideas (the spinal cord and its nerve roots) and the 52 doctrine cards, each placed in the part of the brain that does its kind of work. Signals travel the 4,930 real links between them.`, '',
      `- **[Open the live cortex](${LIVE_URL})**: turn it, pinch to zoom, tap any light to read that passage, search any book or idea. Needs a connection; private to your account.`,
      `- **[[${CANVAS}|Open the brain canvas]]**: the same brain, with a tappable label on every region of this vault.`, '',
      `![[${POSTER}]]`, ''
    ] : [
      `![[${SVG_LABELED}]]`, '',
      `**[[${CANVAS}|Open the brain canvas]]**: pinch to zoom; tap any label to open that region.`, ''
    ]),
    'Each region of the brain is a part of this vault. Signals rise from the spine (the 890 founder ideas) through the brainstem (constitution and PHOENIX) to the thalamus (Ω layers), which relays them to every lobe.', '',
    '| Region | Role | What lives there | Notes |', '|---|---|---|---|', ...rows, '',
    '## Seeing it at its best', '- **Graph view** is coloured by region, in the same colours as the cortex. Open it from the left sidebar and zoom out.',
    `- **Theme**: Settings → Appearance → CSS snippets → \`${SNIPPET}\` is on (black ground, white type, the cortex colours in the graph).`,
    '- **3D**: optional community plugins with mobile support, e.g. Cortex Graph or CosmoGraph 3D (check each plugin\'s licence and permissions before installing).', '',
    '_Anatomy is a navigation map, not a claim about neuroscience or about anyone\'s mind._', ''
  ].join('\n');
}

const rgbInt = c => parseInt(c.slice(1), 16);
export function graphColorGroups() {
  const g = [];
  for (const r of REGIONS) for (const folder of r.folders) g.push({ query: `path:"${folder}"`, color: { a: 1, rgb: rgbInt(r.color) } });
  for (const s of SEGMENTS) g.push({ query: `path:"${s.folders[0]}"`, color: { a: 1, rgb: rgbInt(s.color) } });
  g.unshift({ query: `path:"${BRAIN_DIR}"`, color: { a: 1, rgb: rgbInt('#FFFFFF') } });
  return g;
}

export function neuralCss() {
  return `/* UberMind cortex theme (${BRAIN_VISUALS_VERSION}). Dark mode only; delete this file to remove it. */
.theme-dark {
  --background-primary: #000000;
  --background-primary-alt: #0b0b0d;
  --background-secondary: #070708;
  --background-secondary-alt: #0e0e11;
  --background-modifier-border: #24242a;
  --text-normal: #f3f3f5;
  --text-muted: #9a9aa6;
  --text-accent: #ffffff;
  --interactive-accent: #ffffff;
  --interactive-accent-hover: #d8d8de;
  --text-on-accent: #000000;
  --link-color: #ffffff;
  --link-color-hover: #cfcfd8;
  --link-decoration: underline;
  --h1-color: #ffffff;
  --h2-color: #ffffff;
  --h3-color: #e4e4ea;
  --h1-weight: 650;
  --h1-size: 2.2em;
  --h1-line-height: 1.05;
  --canvas-background: #000000;
  --canvas-dot-pattern: #1b1b20;
}
.theme-dark .graph-view.color-fill { color: #8a8a96; }
.theme-dark .graph-view.color-fill-focused { color: #ffffff; }
.theme-dark .graph-view.color-fill-highlight { color: #ffffff; }
.theme-dark .graph-view.color-line { color: #26262c; }
.theme-dark .graph-view.color-line-highlight { color: #ffffff; }
.theme-dark .graph-view.color-text { color: #e4e4ea; }
.theme-dark .graph-view.color-circle { color: #ffffff; }
.theme-dark .graph-view.color-fill-tag { color: #ff5ccf; }
.theme-dark .graph-view.color-fill-attachment { color: #8fe36b; }
.theme-dark .graph-view.color-fill-unresolved { color: #44444c; }
.theme-dark .workspace-leaf-content[data-type="graph"] .view-content,
.theme-dark .workspace-leaf-content[data-type="localgraph"] .view-content,
.theme-dark .canvas-wrapper { background: #000000; }
.theme-dark .ubermind-brain h1 { letter-spacing: -.03em; }
.theme-dark .ubermind-brain video, .theme-dark .ubermind-brain img { border-radius: 12px; background: #000; }
.theme-dark .ubermind-brain .callout { background: #0b0b0d; border: 1px solid #24242a; }
`;
}

const readJson = p => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return {}; } };

/** Write the visuals into an existing vault. Idempotent; merges .obsidian settings instead of replacing them. */
export function installBrainVisuals(vault, { media: mediaDir = DEFAULT_MEDIA, cortex = null } = {}) {
  const w = (rel, text) => { const p = join(vault, rel); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, text); };
  const media = readMedia(mediaDir);
  // books placed in each cortex area (cortex = buildCortexData output), for the hub notes
  const booksIn = id => !cortex ? [] : cortex.works.filter(wk => cortex.areas[wk[6]]?.id === id).map(wk => ({ title: wk[3], author: wk[4], passages: wk[2] })).sort((x, y) => y.passages - x.passages);
  const counts = {};
  for (const item of [...REGIONS, ...SEGMENTS]) {
    const members = [...item.folders.flatMap(fd => listNotes(vault, fd)), ...(item.extra || []).filter(e => existsSync(join(vault, e)))].filter(m => !m.startsWith(BRAIN_DIR) && m !== HERO);
    counts[item.id] = members.length;
    w(hubPath(item), hubNote(item, members, item.area ? booksIn(item.area) : []));
  }
  if (media) {
    mkdirSync(join(vault, BRAIN_DIR), { recursive: true });
    for (const [f, rel] of Object.entries(MEDIA_FILES)) copyFileSync(join(media.dir, f), join(vault, rel));
    for (const old of [SVG_LABELED, SVG_CANVAS]) rmSync(join(vault, old), { force: true });
  } else {
    w(SVG_LABELED, brainSvg({ labels: true, animate: true }));
    w(SVG_CANVAS, brainSvg({ labels: false, animate: false }));
  }
  w(CANVAS, JSON.stringify(brainCanvas(media), null, 1));
  w(HERO, heroNote(counts, media));
  w(`.obsidian/snippets/${SNIPPET}.css`, neuralCss());

  const appearance = readJson(join(vault, '.obsidian/appearance.json'));
  appearance.enabledCssSnippets = [...new Set([...(appearance.enabledCssSnippets || []), SNIPPET])];
  if (!appearance.theme) appearance.theme = 'obsidian';
  if (!appearance.accentColor || appearance.accentColor === '#00c8ff') appearance.accentColor = '#ffffff';
  w('.obsidian/appearance.json', JSON.stringify(appearance, null, 2));

  const graph = readJson(join(vault, '.obsidian/graph.json'));
  const mine = graphColorGroups(); const mineQ = new Set(mine.map(g => g.query));
  graph.colorGroups = [...mine, ...(graph.colorGroups || []).filter(g => !mineQ.has(g.query))];
  Object.assign(graph, { showArrow: graph.showArrow ?? false, 'collapse-color-groups': graph['collapse-color-groups'] ?? true, nodeSizeMultiplier: graph.nodeSizeMultiplier ?? 1.15, lineSizeMultiplier: graph.lineSizeMultiplier ?? 0.55, textFadeMultiplier: graph.textFadeMultiplier ?? -1.2, repelStrength: graph.repelStrength ?? 14, linkDistance: graph.linkDistance ?? 160, centerStrength: graph.centerStrength ?? 0.45 });
  w('.obsidian/graph.json', JSON.stringify(graph, null, 2));

  const start = join(vault, HOME, 'START HERE.md');
  if (existsSync(start)) {
    const t = readFileSync(start, 'utf8'); const line = `- [[UberMind Brain]] · [[${CANVAS}|brain canvas]] (the vault drawn as a brain and spinal cord)`;
    if (!t.includes('[[UberMind Brain]]')) writeFileSync(start, t.includes('## Maps\n') ? t.replace('## Maps\n', `## Maps\n${line}\n`) : `${t}\n${line}\n`);
  }
  return { counts, media: !!media, files: (media ? 6 : 5) + REGIONS.length + SEGMENTS.length };
}
