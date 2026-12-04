// UberMind · Noetic Singularity — the application.
// Every point drawn is a stored record. Every highlight traces to a real event
// (selection, retrieval, routing, audit) listed in the Reason timeline or the
// inspector. The only motion that is not data-driven is labelled "idle".
(() => {
'use strict';
const C = window.NOETIC.core;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const boot = $('#boot'); const bootText = $('#boot-text');
if (!C) { bootText.textContent = 'data/core.js did not load. Rebuild with: node scripts/ubermind-noetic.mjs --vault <vault>'; return; }

// ------------------------------------------------------------------ data model
const TOTAL = C.total; const P0 = C.firstPassage; const K = C.nodes;
const KIND = { card: 0, idea: 1, greene: 2, o46: 3, book: 4, eq: 5, passage: 6 };
const KIND_NAME = Object.keys(KIND);
const b64f = s => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i += 1) u[i] = bin.charCodeAt(i); return new Float32Array(u.buffer); };
const LAYOUT = { orrery: b64f(C.layouts.orrery), genesis: b64f(C.layouts.genesis), manifold: b64f(C.layouts.manifold) };
const kind = new Uint8Array(TOTAL); const cls = new Uint8Array(TOTAL); const region = new Uint16Array(TOTAL);
for (let i = 0; i < P0; i += 1) { kind[i] = KIND[K[i].k] ?? 3; cls[i] = K[i].e; region[i] = K[i].r; }
const workOf = new Int32Array(TOTAL).fill(-1);
C.works.forEach((w, wi) => { for (let k = 0; k < w.count; k += 1) { const i = w.start + k; kind[i] = 6; cls[i] = 0; region[i] = w.r; workOf[i] = wi; } });
const workByRegion = new Map(C.works.map((w, wi) => [w.r, wi]));
const bookOfWork = new Map(); for (let i = 0; i < P0; i += 1) if (K[i].k === 'book' && workByRegion.has(K[i].r)) bookOfWork.set(workByRegion.get(K[i].r), i);
const adj = Array.from({ length: TOTAL }, () => null);
const addAdj = (a, b, w, t) => { (adj[a] ||= []).push([b, w, t]); (adj[b] ||= []).push([a, w, t]); };
for (const [a, b, w, t] of C.links) addAdj(a, b, w, t);
const linkKey = (a, b, t) => `${KIND_NAME[kind[a]]}>${KIND_NAME[kind[b]]}:${t}`;

/** Full record for any index; passage text only once its shard is loaded. */
function rec(i) {
  if (i < P0) return K[i];
  const w = C.works[workOf[i]]; const rows = window.NOETIC.shards[w.r]; const k = i - w.start;
  const row = rows ? rows[k] : null;
  return { k: 'passage', id: row ? row[0] : `${w.id.slice(2)}·${k + 1}`, title: w.title, sub: `${w.author} · passage ${k + 1} of ${w.count}`, text: row ? row[1] : null, ref: row ? row[2] : null, r: w.r, loaded: Boolean(row) };
}

// --------------------------------------------------------------- shard loading
const shardState = new Map(); // r -> 'loading' | 'loaded'
const shardWaiters = new Map();
function loadShard(r) {
  if (window.NOETIC.shards[r]) return Promise.resolve();
  if (shardWaiters.has(r)) return shardWaiters.get(r);
  const p = new Promise((resolve, reject) => {
    const s = document.createElement('script'); s.src = `data/p/${r}.js`; s.async = true;
    s.onload = () => { shardState.set(r, 'loaded'); indexShard(r); resolve(); };
    s.onerror = () => { shardState.set(r, 'error'); reject(new Error(`shard ${r} missing`)); };
    shardState.set(r, 'loading'); document.head.appendChild(s);
  });
  shardWaiters.set(r, p); return p;
}
const shardsLoaded = () => Object.keys(window.NOETIC.shards).length;
let prefetching = false;
async function loadAllShards(onProgress) {
  let next = 0; const lanes = 4; // a few concurrent script loads; each shard indexes on arrival
  const lane = async () => { while (next < C.works.length) { const w = C.works[next++]; await loadShard(w.r).catch(() => {}); onProgress?.(shardsLoaded(), C.works.length); await new Promise(r => setTimeout(r, 0)); } };
  await Promise.all(Array.from({ length: lanes }, lane));
}

// ------------------------------------------------------------------ text index
// Same tokens as the executor's words() (split, stop-list, stemWord), with stems cached per
// distinct word: the library has ~5M tokens but far fewer distinct words.
const STEM = new Map();
const tok = t => { const out = []; for (const w of String(t || '').toLowerCase().split(/[^a-z0-9À-ɏ-]+/)) { if (w.length <= 2 || STOP.has(w)) continue; let st = STEM.get(w); if (st === undefined) { st = stemWord(w); STEM.set(w, st); } out.push(st); } return out; };
function buildIndex(docs) { // docs: [[nodeIndex, text]]
  const df = new Map(); const tfs = [];
  for (const [i, t] of docs) { const tf = new Map(); for (const w of tok(t)) tf.set(w, (tf.get(w) || 0) + 1); tfs.push([i, tf]); for (const w of tf.keys()) df.set(w, (df.get(w) || 0) + 1); }
  const N = docs.length || 1; const idf = new Map([...df].map(([w, c]) => [w, Math.log(1 + N / c)]));
  const post = new Map(); const vec = new Map();
  for (const [i, tf] of tfs) { let nn = 0; const v = []; for (const [w, c] of tf) { const x = (1 + Math.log(c)) * idf.get(w); v.push([w, x]); nn += x * x; } nn = Math.sqrt(nn) || 1; const vv = new Map(); for (const [w, x] of v) { const y = x / nn; vv.set(w, y); let a = post.get(w); if (!a) post.set(w, (a = [])); a.push(i, y); } vec.set(i, vv); }
  return { idf, post, vec, N };
}
function scoreIndex(ix, text) {
  const q = new Map(); for (const w of tok(text)) if (ix.idf.has(w)) q.set(w, (q.get(w) || 0) + ix.idf.get(w));
  let nn = 0; for (const x of q.values()) nn += x * x; nn = Math.sqrt(nn) || 1;
  const s = new Map(); for (const [w, x] of q) { const a = ix.post.get(w); if (a) for (let k = 0; k < a.length; k += 2) s.set(a[k], (s.get(a[k]) || 0) + (x / nn) * a[k + 1]); }
  return { scores: s, terms: [...q.keys()] };
}
const docText = n => [n.title, n.text, n.method, n.falsifier, n.trig, n.founder].filter(Boolean).join(' ');
const KIX = buildIndex(K.map((n, i) => [i, docText(n)]));
// Passages: BM25 index grown one shard at a time as works load, so no single step
// freezes the page. Postings hold [doc, tf]; doc lengths give BM25 normalisation.
const pDocs = []; // [nodeIndex, text] for quote verification and term inspection
const PIX = { post: new Map(), len: new Map(), total: 0, n: 0 };
function indexShard(r) {
  const w = C.works[workByRegion.get(Number(r))]; const rows = window.NOETIC.shards[r]; if (!w || !rows) return;
  rows.forEach((row, k) => {
    const i = w.start + k; pDocs.push([i, row[1]]);
    const tf = new Map(); const ws = tok(row[1]); for (const t of ws) tf.set(t, (tf.get(t) || 0) + 1);
    for (const [t, c] of tf) { let a = PIX.post.get(t); if (!a) PIX.post.set(t, (a = [])); a.push(i, c); }
    PIX.len.set(i, ws.length); PIX.total += ws.length; PIX.n += 1;
  });
}
/** BM25 over loaded passages, normalised to 0..1 by the query's maximum attainable score. */
function scorePassages(text, { k1 = 1.2, b = 0.75 } = {}) {
  const q = [...new Set(tok(text))].filter(t => PIX.post.has(t)); const scores = new Map(); if (!PIX.n) return { scores, terms: q };
  const avg = PIX.total / PIX.n; let max = 0;
  for (const t of q) { const a = PIX.post.get(t); const df = a.length / 2; const idf = Math.log(1 + (PIX.n - df + 0.5) / (df + 0.5)); max += idf * (k1 + 1);
    for (let k = 0; k < a.length; k += 2) { const tf = a[k + 1]; const L = PIX.len.get(a[k]); scores.set(a[k], (scores.get(a[k]) || 0) + idf * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * L / avg))); } }
  if (max) for (const [i, v] of scores) scores.set(i, v / max * 2.2);
  return { scores, terms: q };
}
const cosVec = (a, b) => { if (!a || !b) return 0; let s = 0; const [x, y] = a.size < b.size ? [a, b] : [b, a]; for (const [w, v] of x) { const u = y.get(w); if (u) s += v * u; } return s; };

// --------------------------------------------------------------- math & camera
const m4 = {
  persp(f, a, n, fa) { const t = 1 / Math.tan(f / 2); return [t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, (2 * fa * n) / (n - fa), 0]; },
  look(e, c, u) { const z = norm(sub(e, c)); const x = norm(cross(u, z)); const y = cross(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]; },
  mul(a, b) { const o = new Array(16); for (let i = 0; i < 4; i += 1) for (let j = 0; j < 4; j += 1) { let s = 0; for (let k = 0; k < 4; k += 1) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; }
};
function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function norm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
const cam = { yaw: 0.6, pitch: 0.28, dist: 260, target: [0, 0, -30], fly: null };
let MVP = null; let EYE = [0, 0, 0]; let W = 1; let H = 1; let DPR = 1;
function eye() { const cp = Math.cos(cam.pitch); return [cam.target[0] + cam.dist * cp * Math.sin(cam.yaw), cam.target[1] + cam.dist * Math.sin(cam.pitch), cam.target[2] + cam.dist * cp * Math.cos(cam.yaw)]; }
function flyTo(p, dist, ms = 1100) { cam.fly = { t0: performance.now(), ms, from: { target: [...cam.target], dist: cam.dist }, to: { target: [...p], dist } }; }
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// ----------------------------------------------------------------- positions
let layoutName = 'orrery';
const cur = new Float32Array(LAYOUT.orrery); // what is drawn
const goal = new Float32Array(LAYOUT.orrery); // base layout + lens displacement
let moving = false;
function pos(i) { return [cur[i * 3], cur[i * 3 + 1], cur[i * 3 + 2]]; }
function recomputeGoal() {
  const base = LAYOUT[layoutName]; goal.set(base);
  if (lens.on && selected >= 0 && rel) {
    const s = [base[selected * 3], base[selected * 3 + 1], base[selected * 3 + 2]];
    // lens: each related record moves onto a shell around the focus whose radius shrinks with relevance;
    // it keeps its own direction, so neighbourhoods stay recognisable and nothing collapses onto one point
    const scale = kind[selected] === 6 ? 0.35 : 1;
    for (const [i, v] of rel) { if (i === selected) continue; const dx = base[i * 3] - s[0]; const dy = base[i * 3 + 1] - s[1]; const dz = base[i * 3 + 2] - s[2]; const L = Math.hypot(dx, dy, dz) || 1; const r = Math.min(L, (5 + 26 * (1 - Math.min(1, v))) * scale); goal[i * 3] = s[0] + dx / L * r; goal[i * 3 + 1] = s[1] + dy / L * r; goal[i * 3 + 2] = s[2] + dz / L * r; }
  }
  moving = true;
}
function setLayout(name) {
  layoutName = name; document.querySelectorAll('#layouts button').forEach(b => b.classList.toggle('on', b.dataset.layout === name));
  recomputeGoal(); const target = name === 'orrery' ? [0, 0, -30] : [0, 0, 0];
  flyTo(target, name === 'genesis' ? 150 : name === 'manifold' ? 190 : 260);
  if (name === 'manifold') toast(C.manifoldNote, 9000);
  if (mode === 'explore') panelExplore();
  if (name === 'genesis') toast('Genesis: the 890 founder ideas, numbered order spiralling outward. Position = idea number (provenance order), not date or quality.', 7000);
}

// ---------------------------------------------------------------- WebGL setup
const canvas = $('#gl');
const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
if (!gl) { bootText.innerHTML = 'WebGL2 is not available in this browser. The vault remains fully readable as Markdown (open the vault folder in Obsidian), and <a href="../UberMind%20Brain.html" style="color:#efe6d2">the original brain page</a> is preserved.'; return; }
function shader(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
function program(vs, fs) { const p = gl.createProgram(); gl.attachShader(p, shader(gl.VERTEX_SHADER, vs)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; }

// points: shape = epistemic class, colour = epistemic class, size = kind, brightness = relevance
const PTS = program(`#version 300 es
precision highp float;
layout(location=0) in vec3 a_pos; layout(location=1) in float a_cls; layout(location=2) in float a_kind; layout(location=3) in float a_hi;
uniform mat4 u_mvp; uniform vec3 u_eye; uniform float u_dpr; uniform float u_sel; uniform float u_near; uniform float u_dimOthers; uniform float u_layoutPassages;
out vec3 v_col; out float v_alpha; flat out int v_cls; out float v_hi;
const vec3 COL[6] = vec3[6](vec3(.937,.902,.824), vec3(1.,.42,.24), vec3(.62,.84,.72), vec3(.54,.64,.78), vec3(.91,.63,.71), vec3(.56,.55,.60));
void main(){
  gl_Position = u_mvp * vec4(a_pos,1.);
  float d = distance(a_pos, u_eye);
  int k = int(a_kind+.5); v_cls = int(a_cls+.5);
  float base = k==0?11.:k==1?5.2:k==2?7.:k==3?8.:k==4?9.:k==5?7.5:2.1;
  float att = clamp(120./d, .25, 1.9);
  float hi = a_hi; v_hi = hi;
  float size = base * att * (1. + .7*hi);
  float alpha = k==6 ? clamp(0.045 + (u_near/d)*0.9, .03, .85) * u_layoutPassages : .92;
  if (u_dimOthers > .5 && hi < .02) alpha *= (k==6?.35:.22);
  if (hi > .02) alpha = max(alpha, .55 + .45*hi);
  v_alpha = alpha; v_col = COL[v_cls] * (1. + .6*hi);
  gl_PointSize = max(1.5, size * u_dpr);
}`, `#version 300 es
precision highp float;
in vec3 v_col; in float v_alpha; flat in int v_cls; in float v_hi; out vec4 o;
void main(){
  vec2 p = gl_PointCoord*2.-1.; float r = length(p); float a = 0.;
  if (v_cls==0) a = smoothstep(1., .55, r);                                  // primary: solid disc
  else if (v_cls==1) a = smoothstep(.22,.0,abs(r-.68));                       // founder: ring
  else if (v_cls==2) a = smoothstep(1., .8, abs(p.x)+abs(p.y));               // doctrine: diamond
  else if (v_cls==3) a = smoothstep(.2,.0,abs(abs(p.x)+abs(p.y)-.75));        // router: hollow diamond
  else if (v_cls==4) a = max(smoothstep(.3,.12,abs(p.x))*step(abs(p.y),.95), smoothstep(.3,.12,abs(p.y))*step(abs(p.x),.95)); // secondary: cross
  else { float ang = atan(p.y,p.x); a = smoothstep(.2,.0,abs(r-.7)) * step(0., sin(ang*6.)); } // reference: dashed ring
  if (v_hi > .5) a = max(a, smoothstep(.1,0.,abs(r-.95))*.8);                 // selected / strongly relevant: halo ring
  if (a < .02) discard;
  o = vec4(v_col * a * v_alpha, a * v_alpha);
}`);
const LNS = program(`#version 300 es
precision highp float;
layout(location=0) in vec3 a_pos; layout(location=1) in vec4 a_col;
uniform mat4 u_mvp; out vec4 v_col;
void main(){ gl_Position = u_mvp*vec4(a_pos,1.); v_col = a_col; }`, `#version 300 es
precision highp float; in vec4 v_col; out vec4 o; void main(){ o = vec4(v_col.rgb*v_col.a, v_col.a); }`);
// the Noetic Core: six rings = the six Ω layers; ring brightness = layers actually activated by the current route
const CORE = program(`#version 300 es
precision highp float;
layout(location=0) in vec2 a_q; uniform mat4 u_mvp; uniform vec3 u_right; uniform vec3 u_up; uniform float u_size; out vec2 v_q;
void main(){ v_q = a_q; vec3 w = (u_right*a_q.x + u_up*a_q.y)*u_size; gl_Position = u_mvp*vec4(w,1.); }`, `#version 300 es
precision highp float;
in vec2 v_q; out vec4 o;
uniform float u_t; uniform float u_activity; uniform vec3 u_tint; uniform float u_layers[6]; uniform float u_tear; uniform float u_gap; uniform float u_scan;
void main(){
  float r = length(v_q); float th = atan(v_q.y, v_q.x); vec3 col = vec3(0.); float a = 0.;
  for (int k=0;k<6;k++){
    float R = .22 + float(k)*.115;
    float wob = sin(th*float(k+3) + u_t*(.12+.05*float(k))*(1.+3.*u_activity))*.006*(1.+4.*u_activity);
    float line = smoothstep(.009+.004*u_layers[k], 0., abs(r-R-wob));
    float gap = u_gap>0. ? step(.0, sin(th*float(5+k)+float(k))) * 1. + (1.-u_gap) : 1.;
    float tear = u_tear>0. ? (1. - u_tear*smoothstep(.25,.0,abs(sin(th*.5+float(k)*.4)))) : 1.;
    float b = (.28 + .9*u_layers[k]) * min(gap,1.) * tear;
    col += mix(vec3(.93,.9,.82), u_tint, .5+.5*u_layers[k]) * line * b; a += line*b;
  }
  float lattice = pow(max(0., cos(th*12.)*cos(r*58.-u_t*(.4+2.*u_activity))), 14.) * smoothstep(.95,.2,r) * (.05+.2*u_activity);
  float heart = exp(-r*r*90.) * (.55+.6*u_activity);
  float scan = u_scan>0. ? smoothstep(.02,0.,abs(r - fract(u_t*.35)*.95))*.5*u_scan : 0.;
  col += u_tint*(lattice+scan) + vec3(1.,.95,.88)*heart; a += lattice+heart+scan;
  float fade = smoothstep(1.,.86,r); o = vec4(col*fade, min(1.,a)*fade);
}`);

const vaoPts = gl.createVertexArray(); gl.bindVertexArray(vaoPts);
const bPos = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bPos); gl.bufferData(gl.ARRAY_BUFFER, cur, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
const bCls = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bCls); gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(cls), gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 0, 0);
const bKind = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bKind); gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(kind), gl.STATIC_DRAW); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 0, 0);
const hi = new Float32Array(TOTAL); const bHi = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bHi); gl.bufferData(gl.ARRAY_BUFFER, hi, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 0, 0);
let hiDirty = false;
// draw order: passages first, knowledge on top (knowledge nodes are at indices < P0, so draw ranges)
const LINK_COL = { complements: [.94, .9, .82, .05], 'applies-to': [.62, .84, .72, .07], 'depends-on': [.54, .64, .78, .16], 'source-of': [.94, .9, .82, .5], contradicts: [1, .3, .25, .55], 'part-of': [.62, .84, .72, .35] };
const vaoLn = gl.createVertexArray(); gl.bindVertexArray(vaoLn);
const lnPos = new Float32Array(C.links.length * 6); const lnCol = new Float32Array(C.links.length * 8);
const bLnPos = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bLnPos); gl.bufferData(gl.ARRAY_BUFFER, lnPos, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
const bLnCol = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bLnCol); gl.bufferData(gl.ARRAY_BUFFER, lnCol, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
function updateLines() {
  C.links.forEach(([a, b, , t], k) => {
    lnPos.set([cur[a * 3], cur[a * 3 + 1], cur[a * 3 + 2], cur[b * 3], cur[b * 3 + 1], cur[b * 3 + 2]], k * 6);
    const c = LINK_COL[t] || [.6, .6, .6, .1]; const on = selected >= 0 && (a === selected || b === selected); const routeOn = routeLit.has(a) && routeLit.has(b);
    const lexical = t === 'complements' || t === 'applies-to';
    const far = semanticLevel() < 3;
    const al = on || routeOn ? Math.min(.9, c[3] * 5 + .25) : (lexical && far ? 0 : selected >= 0 || routeLit.size ? c[3] * .45 : c[3]);
    lnCol.set([c[0], c[1], c[2], al, c[0], c[1], c[2], al], k * 8);
  });
  gl.bindBuffer(gl.ARRAY_BUFFER, bLnPos); gl.bufferSubData(gl.ARRAY_BUFFER, 0, lnPos);
  gl.bindBuffer(gl.ARRAY_BUFFER, bLnCol); gl.bufferSubData(gl.ARRAY_BUFFER, 0, lnCol);
}
const vaoCore = gl.createVertexArray(); gl.bindVertexArray(vaoCore);
const bQ = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bQ); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
gl.bindVertexArray(null);
const U = (p, n) => gl.getUniformLocation(p, n);
const uP = Object.fromEntries(['u_mvp', 'u_eye', 'u_dpr', 'u_sel', 'u_near', 'u_dimOthers', 'u_layoutPassages'].map(n => [n, U(PTS, n)]));
const uC = Object.fromEntries(['u_mvp', 'u_right', 'u_up', 'u_size', 'u_t', 'u_activity', 'u_tint', 'u_layers', 'u_tear', 'u_gap', 'u_scan'].map(n => [n, U(CORE, n)]));

// ------------------------------------------------------------- core state machine
// Every state is entered only by a real application event (see setCore callers).
const CORE_STATES = {
  rest: { tint: [.62, .84, .72], activity: 0 }, searching: { tint: [.94, .9, .82], activity: .6 }, retrieving: { tint: [.94, .9, .82], activity: .8 },
  selecting: { tint: [.62, .84, .72], activity: .7 }, awaiting: { tint: [.95, .78, .43], activity: .15 }, receiving: { tint: [.95, .78, .43], activity: .5 },
  auditing: { tint: [.54, .64, .78], activity: .6, scan: 1 }, contradiction: { tint: [1, .35, .3], activity: .4, tear: .8 }, missing: { tint: [.95, .78, .43], activity: .3, gap: .9 },
  verified: { tint: [.62, .9, .7], activity: .1 }
};
const core = { state: 'rest', layers: new Float32Array(6), since: 0 };
function setCore(state, layers) { core.state = state; core.since = performance.now(); if (layers) core.layers.set(layers); updateLevel(); }
const OMEGA_ORDER = ['Ω46', 'Ω47', 'Ω49', 'Ω50', 'Ω51', 'Ω52'];

// ------------------------------------------------------------- selection & lens
let selected = -1; let hover = -1; let rel = null; let relWhy = new Map();
const lens = { on: true };
const routeLit = new Set();
function clearHi() { hi.fill(0); hiDirty = true; }
function computeRelevance(i) {
  // explicit links (curated, structural or build-time lexical) up to depth 2, plus lexical cosine for knowledge records
  const m = new Map(); const why = new Map(); m.set(i, 1);
  for (const [j, w, t] of adj[i] || []) { const v = Math.min(1, 0.35 + w * 2); if (v > (m.get(j) || 0)) { m.set(j, v); why.set(j, `explicit link · ${t} · weight ${w} · ${C.linkOrigin[linkKey(i, j, t)] || C.linkOrigin[linkKey(j, i, t)] || 'origin recorded in build'}`); } }
  for (const [j, v1] of [...m]) { if (j === i) continue; for (const [k2, w2, t2] of adj[j] || []) { const v = v1 * Math.min(1, 0.35 + w2 * 2) * 0.5; if (v > (m.get(k2) || 0) && v > 0.08) { m.set(k2, v); why.set(k2, `2-step via ${rec(j).id} (${t2}) · ${v.toFixed(2)}`); } } }
  if (i < P0) { const vi = KIX.vec.get(i); for (let j = 0; j < P0; j += 1) { if (j === i) continue; const c = cosVec(vi, KIX.vec.get(j)); const v = c * 0.9; if (c > 0.12 && v > (m.get(j) || 0)) { m.set(j, v); why.set(j, `lexical cosine ${c.toFixed(3)} (shared vocabulary, not proven meaning)`); } } }
  return { m, why };
}
function select(i, { fly = true, keepRoute = false } = {}) {
  if (!Number.isInteger(i) || i >= TOTAL) i = -1;
  selected = i; clearHi(); if (!keepRoute) routeLit.clear();
  if (i < 0) { rel = null; relWhy = new Map(); recomputeGoal(); inspector.innerHTML = ''; if (mode === 'explore') panelExplore(); document.body.classList.remove('show-inspector'); updateLines(); updateLevel(); return; }
  const { m, why } = computeRelevance(i); rel = m; relWhy = why;
  for (const [j, v] of m) hi[j] = j === i ? 1 : Math.max(0.05, v * 0.9);
  for (const j of routeLit) hi[j] = Math.max(hi[j], 0.7);
  hiDirty = true; recomputeGoal(); updateLines(); renderInspector(i);
  if (mode === 'explore') panel.innerHTML = '';
  if (kind[i] === 6 && !rec(i).loaded) loadShard(region[i]).then(() => { if (selected === i) renderInspector(i); });
  if (fly) { const g = [LAYOUT[layoutName][i * 3], LAYOUT[layoutName][i * 3 + 1], LAYOUT[layoutName][i * 3 + 2]]; flyTo(g, kind[i] === 6 ? 16 : kind[i] === 1 ? 34 : 46); }
  if (innerWidth <= 820) document.body.classList.add('show-inspector');
  updateLevel(); sound('select');
}

// --------------------------------------------------------------- inspector
const inspector = $('#inspector');
const CLASS_TXT = C.epistemic;
const sourceHref = ref => { if (!ref) return null; const f = ref.split(':')[0]; return `../13%20Source%20Archive/${f.split('/').map(encodeURIComponent).join('/')}`; };
async function sha256(t) { try { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join(''); } catch { return 'unavailable in this browser context'; } }
function renderInspector(i) {
  const n = rec(i); const e = cls[i]; const E = CLASS_TXT[e];
  const related = [...(rel || [])].filter(([j]) => j !== i).sort((a, b) => b[1] - a[1]).slice(0, 14);
  const contra = (adj[i] || []).filter(([, , t]) => t === 'contradicts');
  const tensions = i < P0 && K[i].k === 'card' ? C.tensions.filter(t => t.a.includes(i) || t.b.includes(i)) : [];
  const ref = n.ref; const href = sourceHref(ref);
  inspector.innerHTML = `<button class="close" aria-label="Close" data-act="close">×</button>
  <div class="row"><span class="badge"><i class="sw c${e}"></i>${esc(E.label)}</span><span class="badge">${esc(n.k)}</span></div>
  <h2>${esc(n.title)}</h2><div class="muted">${esc(n.sub)}</div>
  <dl class="kv"><dt>Stable ID</dt><dd class="mono">${esc(n.id)}</dd>
  <dt>Epistemic class</dt><dd>${esc(E.note)}</dd>
  ${ref ? `<dt>Source</dt><dd class="mono">${esc(ref)}${href ? ` · <a href="${href}" target="_blank" rel="noopener" style="color:var(--primary)">open file</a>` : ''}</dd>` : '<dt>Source</dt><dd class="muted">no source reference recorded</dd>'}
  ${n.k === 'passage' ? `<dt>Full source</dt><dd>present in the vault (13 Source Archive)</dd>` : ''}
  ${n.status ? `<dt>Book text</dt><dd>${esc(n.status)}</dd>` : ''}
  ${n.evidence ? `<dt>Evidence level</dt><dd>${esc(n.evidence)}</dd>` : ''}
  <dt>${n.text ? 'Text' : n.founder ? 'Founder passage' : 'Text'} SHA-256</dt><dd class="mono" id="hash">${n.text || n.founder ? 'computing…' : '—'}</dd></dl>
  ${n.text ? `<h3>${n.k === 'idea' ? 'Founder original (verbatim)' : n.k === 'greene' ? 'Router application question (derived, not Greene\'s text)' : n.k === 'passage' ? 'Exact source passage' : 'Record text'}</h3><div class="src ${n.k === 'idea' ? 'founder' : ''}">${esc(n.text)}</div>` : n.k === 'passage' ? '<p class="muted">Loading this work\'s passages…</p>' : ''}
  ${n.founder ? `<h3>Founder passage (exact)</h3><div class="src founder">${esc(n.founder)}</div>` : ''}
  ${n.method ? `<h3>Method · derived analysis</h3><div class="derived">${esc(n.method)}</div>` : ''}
  ${n.falsifier ? `<h3>Falsifier</h3><div class="derived">${esc(n.falsifier)}</div>` : ''}
  ${tensions.length ? `<h3>Registered tensions</h3>${tensions.map(t => `<p><b>${esc(t.title)}</b> <span class="muted">${esc(t.basis)}</span></p>`).join('')}` : ''}
  ${contra.length ? `<h3>Contradicts (curated)</h3>${contra.map(([j]) => itemHTML(j)).join('')}` : ''}
  <h3>Gravitational lens · why these are near</h3>
  <div class="row"><label class="muted"><input type="checkbox" data-act="lens" ${lens.on ? 'checked' : ''}> pull related records toward this one</label></div>
  ${related.length ? related.map(([j, v]) => itemHTML(j, v, relWhy.get(j))).join('') : '<p class="muted">No explicit links and no lexical neighbours above threshold.</p>'}
  <h3>Act</h3><div class="row">
    <button class="btn" data-act="collide">Add to Idea Collider</button>
    <button class="btn" data-act="prism">Falsification prism</button>
    ${n.k === 'passage' || n.k === 'book' ? '<button class="btn" data-act="read">Read in place</button>' : ''}
  </div>`;
  if (n.text || n.founder) sha256(n.text || n.founder).then(h => { const el = $('#hash'); if (el && selected === i) el.textContent = h; });
}
function itemHTML(j, v, why) {
  const n = rec(j);
  return `<button class="item" data-i="${j}" type="button"><div class="t"><i class="sw c${cls[j]}"></i><code>${esc(n.id)}</code>${esc(n.title)}${v != null ? `<span class="sc">${v.toFixed(2)}</span>` : ''}</div>${why ? `<div class="s">${esc(why)}</div>` : n.text ? `<div class="s">${esc(n.text.slice(0, 180))}</div>` : ''}</button>`;
}
document.addEventListener('click', e => {
  const it = e.target.closest('[data-i]'); if (it) { select(Number(it.dataset.i), { keepRoute: mode === 'reason' }); return; }
  const a = e.target.closest('[data-act]'); if (!a) return;
  const act = a.dataset.act;
  if (act === 'close') select(-1);
  if (act === 'collide') { addCollider(selected); setMode('invent'); }
  if (act === 'prism') { prismFor = selected; setMode('adversarial'); }
  if (act === 'read') { readTarget = selected; setMode('read'); }
});
document.addEventListener('change', e => { if (e.target.dataset?.act === 'lens') { lens.on = e.target.checked; recomputeGoal(); } });

// ---------------------------------------------------------------- semantic level
const LEVELS = ['Universe', 'Domains', 'Regions & Ω layers', 'Thinkers · doctrines · ideas', 'Concepts · works', 'Passages', 'Exact evidence', 'Falsifiers & open questions'];
let forcedLevel = -1;
function semanticLevel() {
  if (forcedLevel >= 0) return forcedLevel;
  const d = cam.dist;
  if (selected >= 0 && kind[selected] === 6 && d < 30) return 5;
  return d > 230 ? 0 : d > 150 ? 1 : d > 80 ? 2 : d > 40 ? 3 : 4;
}
let lastLevel = -1;
function updateLevel() { const L = semanticLevel(); if (L !== lastLevel) { lastLevel = L; if (typeof lnPos !== 'undefined') updateLines(); } $('#level').innerHTML = `L${L} · <b>${LEVELS[L]}</b> · core: ${core.state}`; }

// ---------------------------------------------------------------- labels
const labelBox = $('#labels'); const labelPool = [];
const LABEL_MAX = () => (profile === 'light' ? 14 : innerWidth < 820 ? 16 : 30);
function project(i) { const x = cur[i * 3]; const y = cur[i * 3 + 1]; const z = cur[i * 3 + 2]; const m = MVP; const cw = m[3] * x + m[7] * y + m[11] * z + m[15]; if (cw <= 0.1) return null; return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / cw * 0.5 + 0.5) * W, (1 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / cw * 0.5 + 0.5)) * H, cw]; }
// cluster anchors for distant views: computed from the current positions of their members
const CLUSTERS = (() => {
  const groups = new Map(); const addTo = (key, label, i) => { if (!groups.has(key)) groups.set(key, { label, members: [], anchor: key === 'FM' ? 'centre' : key === 'G' || key === 'EQ' ? 'right' : 'top' }); groups.get(key).members.push(i); };
  for (let i = 0; i < P0; i += 1) {
    const k = K[i].k; const rid = C.regions[K[i].r]?.id; const rl = C.regions[K[i].r]?.label;
    if (k === 'card' || k === 'o46') addTo(rid, `${rid} · ${rl}`, i);
    else if (k === 'greene') addTo('G', 'Greene topic router · 81 slots (questions, not the books)', i);
    else if (k === 'eq') addTo('EQ', 'Emotional intelligence · 50 lenses', i);
    else if (k === 'idea') addTo('FM', 'Genesis nebula · 890 founder ideas', i);
    else if (k === 'book') addTo('LIB', `Library · ${C.works.length} works · ${C.counts.passages.toLocaleString()} passages`, i);
  }
  return [...groups.values()];
})();
function anchorOf(g) { // concentric shells share a centre, so label each at its own edge
  if (g.anchor === 'centre') return centroid(g.members);
  let best = g.members[0]; let bv = -Infinity;
  for (const i of g.members) { const p = project(i); if (!p) continue; const v = g.anchor === 'top' ? -p[1] : p[0]; if (v > bv) { bv = v; best = i; } }
  return pos(best);
}
function centroid(list) { const c = [0, 0, 0]; for (const i of list) { c[0] += cur[i * 3]; c[1] += cur[i * 3 + 1]; c[2] += cur[i * 3 + 2]; } return c.map(v => v / list.length); }
function projectP([x, y, z]) { const m = MVP; const cw = m[3] * x + m[7] * y + m[11] * z + m[15]; if (cw <= 0.1) return null; return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / cw * 0.5 + 0.5) * W, (1 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / cw * 0.5 + 0.5)) * H, cw]; }
function updateLabels() {
  const L = semanticLevel(); const out = []; const boxes = [];
  const fits = (x, y, text, force) => { const w = Math.min(330, text.length * 6.6 + 46); const b = [x + 6, y - 9, x + 10 + w, y + 9]; if (!force && (b[2] > W - 4 || b[1] < (W <= 820 ? 84 : 50))) return false; if (!force && boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) return false; boxes.push(b); return true; };
  // selected first, always
  if (selected >= 0) { const p = project(selected); if (p) { const n = rec(selected); const t = kind[selected] === 6 ? (n.text ? `${n.text.slice(0, 56)}…` : n.title) : n.title; fits(p[0], p[1], t, true); out.push({ x: p[0], y: p[1], id: n.id, t, cls: 'lbl sel' }); } }
  if (L <= 1 && layoutName === 'orrery') {
    for (const g of CLUSTERS) { const p = projectP(anchorOf(g)); if (!p || p[0] < 0 || p[0] > W || p[1] < 0 || p[1] > H) continue; if (fits(p[0], p[1], g.label)) out.push({ x: p[0], y: p[1], id: '', t: g.label, cls: 'lbl big' }); }
  }
  const cx = W / 2; const cy = H / 2; const cand = [];
  const consider = i => { if (i === selected) return; const p = project(i); if (!p || p[0] < -20 || p[0] > W + 20 || p[1] < 0 || p[1] > H) return; const imp = (kind[i] === 0 ? 3 : kind[i] === 4 ? 1.6 : kind[i] === 5 || kind[i] === 2 ? 1.3 : kind[i] === 1 ? 0.9 : kind[i] === 6 ? 0.6 : 1) * (1 + 8 * hi[i]); const dc = Math.hypot(p[0] - cx, p[1] - cy) / Math.max(W, H); cand.push([i, imp / (0.15 + dc) / Math.sqrt(p[2]), p]); };
  const lit = routeLit.size || selected >= 0;
  if (L >= 2 || lit || layoutName !== 'orrery') for (let i = 0; i < P0; i += 1) { if (L < 2 && !(hi[i] > 0.04) && layoutName === 'orrery') continue; if (L === 2 && !(kind[i] === 0 || kind[i] === 4 || hi[i] > 0.04)) continue; consider(i); }
  if (L >= 4 && selected >= 0 && kind[selected] === 6) { const w = C.works[workOf[selected]]; const k = selected - w.start; for (let j = Math.max(0, k - 10); j < Math.min(w.count, k + 11); j += 1) consider(w.start + j); }
  cand.sort((a, b) => b[1] - a[1]);
  const max = LABEL_MAX();
  for (const [i, , p] of cand) { if (out.length >= max) break; const n = rec(i); const t = kind[i] === 6 ? (n.text ? `${n.text.slice(0, 48)}…` : n.title) : n.title.length > (W <= 820 ? 30 : 46) ? `${n.title.slice(0, W <= 820 ? 28 : 44)}…` : n.title; if (!fits(p[0], p[1], `${n.id} ${t}`)) continue; out.push({ x: p[0], y: p[1], id: n.id, t, cls: `lbl${kind[i] === 0 || kind[i] === 4 ? ' big' : ''}` }); }
  while (labelPool.length < out.length) { const d = document.createElement('div'); labelBox.appendChild(d); labelPool.push(d); }
  labelPool.forEach((d, k) => { const o = out[k]; if (!o) { d.style.display = 'none'; return; } d.style.display = ''; d.style.left = `${o.x}px`; d.style.top = `${o.y}px`; d.className = o.cls; d.innerHTML = `${o.id ? `<small>${esc(o.id)}</small>` : ''}${esc(o.t)}`; });
}

// ---------------------------------------------------------------- picking & input
function pick(x, y) {
  let best = -1; let bd = 18 * 18; const L = semanticLevel();
  const test = i => { const p = project(i); if (!p) return; const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; const bias = kind[i] === 6 ? 1.6 : 1; if (d * bias < bd) { bd = d * bias; best = i; } };
  for (let i = 0; i < P0; i += 1) test(i);
  if (L >= 3 || best < 0) for (let i = P0; i < TOTAL; i += 1) test(i);
  return best;
}
let drag = null; const pointers = new Map();
canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); drag = { x: e.clientX, y: e.clientY, moved: 0, button: e.button, shift: e.shiftKey }; canvas.classList.add('dragging'); cam.fly = null; idleSince = performance.now(); });
canvas.addEventListener('pointermove', e => {
  idleSince = performance.now();
  if (pointers.has(e.pointerId)) {
    const prev = pointers.get(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (drag.pinch) cam.dist = Math.min(900, Math.max(4, cam.dist * drag.pinch / d)); drag.pinch = d; drag.moved += 10; return; }
    const dx = e.clientX - prev[0]; const dy = e.clientY - prev[1]; drag.moved += Math.abs(dx) + Math.abs(dy);
    if (drag.button === 2 || drag.shift) { const s = cam.dist * 0.0016; const r = [Math.cos(cam.yaw), 0, -Math.sin(cam.yaw)]; cam.target = [cam.target[0] - r[0] * dx * s, cam.target[1] + dy * s, cam.target[2] - r[2] * dx * s]; }
    else { cam.yaw -= dx * 0.005; cam.pitch = Math.max(-1.45, Math.min(1.45, cam.pitch + dy * 0.004)); }
  } else if (e.pointerType === 'mouse' && MVP && performance.now() - lastHover > 60) { lastHover = performance.now(); const h = pick(e.clientX, e.clientY); if (h !== hover) { hover = h; canvas.title = h >= 0 ? `${rec(h).id} · ${rec(h).title}` : ''; } }
});
let lastHover = 0;
const endPtr = e => { pointers.delete(e.pointerId); if (pointers.size) return; canvas.classList.remove('dragging'); if (drag && drag.moved < 6) { const i = pick(e.clientX, e.clientY); if (i >= 0) { if (mode === 'invent') { addCollider(i); select(i, { fly: false }); } else select(i, { keepRoute: mode === 'reason' }); } } drag = null; };
canvas.addEventListener('pointerup', endPtr); canvas.addEventListener('pointercancel', endPtr);
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('wheel', e => { e.preventDefault(); cam.fly = null; cam.dist = Math.min(900, Math.max(4, cam.dist * Math.exp(e.deltaY * 0.0012))); idleSince = performance.now(); updateLevel(); }, { passive: false });
canvas.addEventListener('dblclick', e => { const i = pick(e.clientX, e.clientY); if (i >= 0) { select(i); flyTo(pos(i), kind[i] === 6 ? 10 : 22); } });
addEventListener('keydown', e => {
  if (e.target.matches('input,textarea,select')) return;
  if (e.key === 'Escape') { select(-1); routeLit.clear(); clearHi(); updateLines(); }
  if (e.key === 'Home' || e.key === '0') { select(-1); setLayout(layoutName); }
  const keys = { 1: 'explore', 2: 'research', 3: 'reason', 4: 'invent', 5: 'adversarial', 6: 'read', 7: 'contemplate', 8: 'control', 9: 'living' };
  if (keys[e.key]) setMode(keys[e.key]);
});

// ---------------------------------------------------------------- toasts
let toastEl = null;
function toast(msg, ms = 4000) { if (!toastEl) { toastEl = document.createElement('div'); toastEl.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);max-width:min(640px,92vw);background:#0e0d10;border:1px solid #3a3840;border-radius:5px;padding:9px 13px;font-size:12.5px;z-index:9;color:#e9e4d8'; document.body.appendChild(toastEl); } toastEl.textContent = msg; toastEl.style.display = ''; clearTimeout(toastEl._t); toastEl._t = setTimeout(() => { toastEl.style.display = 'none'; }, ms); }

// ---------------------------------------------------------------- sound (off by default)
// Documented mapping: event kind -> pitch. No music, no samples; plain sine/triangle tones.
const SOUND_MAP = { select: 392, received: 261.6, concepts: 329.6, situations: 392, lens: 440, idea: 523.3, passage: 587.3, protocol: 349.2, pass: 659.3, fail: 207.7 };
let audio = null; let soundOn = false;
function sound(k) { if (!soundOn) return; try { audio ||= new AudioContext(); const o = audio.createOscillator(); const g = audio.createGain(); o.type = k === 'fail' ? 'triangle' : 'sine'; o.frequency.value = SOUND_MAP[k] || 440; g.gain.setValueAtTime(0.0001, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.06, audio.currentTime + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.35); o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.4); } catch { /* audio unavailable */ } }

// ---------------------------------------------------------------- modes
const panel = $('#panel'); let mode = 'explore';
let timelineGen = 0; let prismFor = -1; let readTarget = -1; let collider = [];
function setMode(m) {
  const prev = mode; mode = m; document.body.dataset.mode = m;
  // the core shows the state of the mode that produced it; leaving that mode returns it to rest
  if (prev === 'reason' && m !== 'reason') timelineGen += 1; // stop an unfinished timeline from driving the core
  if (prev !== m && ((prev === 'adversarial' && core.state === 'contradiction') || prev === 'reason')) setCore('rest');
  document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  $('#idle-note').hidden = m !== 'contemplate';
  document.body.classList.toggle('has-panel', m !== 'explore' && m !== 'contemplate');
  document.body.classList.remove('show-inspector');
  ({ explore: panelExplore, research: panelResearch, reason: panelReason, invent: panelInvent, adversarial: panelAdversarial, read: panelRead, contemplate: () => { panel.innerHTML = ''; }, control: panelControl, living: panelLiving })[m]();
}
document.querySelectorAll('#modes button').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
document.querySelectorAll('#layouts button').forEach(b => b.addEventListener('click', () => setLayout(b.dataset.layout)));

function legendHTML() { return `<div class="legend">${CLASS_TXT.map((c, i) => `<div><i class="sw c${i}"></i><span><b>${esc(c.label)}</b> <span class="muted">${esc(c.note)}</span></span></div>`).join('')}</div>`; }
function panelExplore() {
  panel.innerHTML = innerWidth <= 820 ? '' : `<h2>${{ orrery: 'The Orrery', genesis: 'Genesis nebula', manifold: 'Lexical manifold' }[layoutName]}</h2>${layoutName === 'orrery' ? '' : `<p class="muted">${layoutName === 'genesis' ? 'The 890 founder ideas spiral outward in numbered order; doctrine and router records keep their positions in front.' : esc(C.manifoldNote)} Passages have no position in this view and stay as a faint backdrop. The Orrery description below still applies.</p>`}
  <p class="muted">Every point is a stored record. Centre: the Noetic Core (six rings = the six Ω layers). Around it the doctrine shells, the Greene router ring, the emotional-intelligence ring, then ${C.works.length} works as filaments whose beads are their ${C.counts.passages.toLocaleString()} passages in reading order. Behind: the Genesis nebula of 890 founder ideas.</p>
  <h3>Epistemic optics</h3>${legendHTML()}
  <h3>Navigate</h3><p class="muted">Drag to orbit · right-drag or shift-drag to pan · wheel or pinch to zoom · click to inspect · double-click to fly in · Esc clears · 1–8 switch modes.</p>`;
}

// ---- Research: lexical search across knowledge and (loaded) passages
function panelResearch() {
  panel.innerHTML = `<h2>Research</h2><form id="rs"><input type="text" id="rq" dir="auto" placeholder="Search concepts, thinkers, ideas, passages… (English or Arabic)" autocomplete="off"></form>
  <div class="row" style="margin:8px 0">${CLASS_TXT.map((c, i) => `<label class="badge"><input type="checkbox" data-f="${i}" checked><i class="sw c${i}"></i>${esc(c.label)}</label>`).join('')}</div>
  <div id="rstat" class="muted"></div><div id="rres"></div>`;
  const run = async () => {
    const q = $('#rq').value.trim(); if (!q) return; const heard = typeof understandQuestion === 'function' ? understandQuestion(q).text : q;
    const on = new Set([...panel.querySelectorAll('[data-f]')].filter(x => x.checked).map(x => Number(x.dataset.f)));
    const t0 = performance.now(); const ks = scoreIndex(KIX, heard).scores; const ps = scorePassages(heard).scores;
    const all = [...ks, ...ps].filter(([i, s]) => s > 0.04 && on.has(cls[i])).sort((a, b) => b[1] - a[1]).slice(0, 60);
    $('#rstat').textContent = `${all.length} results · heard as “${heard.slice(0, 120)}” · knowledge ${K.length} records + passages from ${shardsLoaded()}/${C.works.length} works loaded · ${(performance.now() - t0).toFixed(0)} ms · lexical match on stems, not semantic proof`;
    $('#rres').innerHTML = all.map(([i, s]) => itemHTML(i, s)).join('');
    clearHi(); routeLit.clear(); for (const [i, s] of all) { hi[i] = Math.min(1, 0.3 + s); routeLit.add(i); } hiDirty = true; updateLines(); setCore('retrieving'); setTimeout(() => setCore('rest'), 900);
  };
  $('#rs').addEventListener('submit', e => { e.preventDefault(); run(); });
  if (shardsLoaded() < C.works.length && profile !== 'light') { $('#rstat').textContent = 'Passages are loading in the background; results include whatever is loaded.'; startPrefetch(); }
  setTimeout(() => $('#rq')?.focus(), 30);
}

// ---- Reason: the real execution pipeline, replayed event by event
let lastRoute = null; let lastEvents = []; let lastHistory = null;
function knowledgeRoute(q) {
  const u = understandQuestion(q);
  const s = scoreIndex(KIX, u.text).scores;
  const top = (k, n, min) => [...s].filter(([i, v]) => K[i].k === k && v >= min).sort((a, b) => b[1] - a[1]).slice(0, n);
  const num = i => Number(K[i].id.slice(1));
  const cards = K.map((n, i) => [n, i]).filter(([n]) => n.k === 'card');
  const lexical = {
    cards: top('card', 5, 0.08).map(([i]) => num(i)), greene: top('greene', 4, 0.08).map(([i]) => K[i].id), o46: top('o46', 2, 0.04).map(([i]) => Number(K[i].id.split('-')[1])),
    eq: top('eq', 4, 0.06).map(([i]) => K[i].id), ideas: top('idea', 3, 0.1).map(([i]) => ({ id: K[i].id, title: K[i].title, text: K[i].text })), passages: []
  };
  const route = routeExecution({
    question: q, understood: u.text,
    cards: cards.map(([n]) => ({ num: Number(n.id.slice(1)), title: n.title, method: n.method, falsifier: n.falsifier })),
    greene: K.filter(n => n.k === 'greene').map(n => ({ key: n.id, title: n.title })), o46: K.filter(n => n.k === 'o46').map(n => ({ n: Number(n.id.split('-')[1]), title: n.title })),
    eq: K.filter(n => n.k === 'eq').map(n => ({ code: n.id, name: n.title, method: n.method, falsifier: n.falsifier, source: n.source, evidence: n.evidence })),
    lexical, tensions: C.tensions.map(t => [t.title, t.a.map(num), t.b.map(num), t.basis])
  });
  // passages: meaning-guided lexical search over loaded shards, at most two per work
  const ps = [...scorePassages(u.text).scores].sort((a, b) => b[1] - a[1]);
  const per = new Map(); route.passages = [];
  for (const [i, v] of ps) { if (route.passages.length >= 6 || v < 0.1) break; const w = workOf[i]; if ((per.get(w) || 0) >= 2) continue; per.set(w, (per.get(w) || 0) + 1); const n = rec(i); route.passages.push({ work: `${n.title} (${n.sub.split(' · ')[0]})`, text: n.text, ref: n.ref, _i: i, score: v }); }
  return { u, route };
}
const idx = new Map(K.map((n, i) => [n.id, i]));
const workById = new Map(C.works.map((w, wi) => [w.id.slice(2), wi]));
/** Stable ID -> index for every record, including passages (PG1232·120 -> work start + 119). */
function indexOfId(id) {
  if (idx.has(id)) return idx.get(id);
  const m = /^(.+)·(\d+)$/.exec(String(id)); if (!m) return undefined;
  const wi = workById.get(m[1]); const n = Number(m[2]); if (wi == null || !(n >= 1 && n <= C.works[wi].count)) return undefined;
  return C.works[wi].start + n - 1;
}
const codeToIndex = code => idx.get(code);
function panelReason() {
  panel.innerHTML = `<h2>Reason</h2><p class="muted">Ask a hard question. UberMind computes its route here, in this page; the answer is written by an external AI you paste it from. Every lit object below traces to a step in the timeline.</p>
  <form id="qf"><textarea id="qq" dir="auto" placeholder="e.g. شريكي بيضحك عليا وعايز نسبة أكبر — or — my cofounder wants a bigger cut" style="min-height:70px"></textarea><div class="row" style="margin-top:6px"><button class="btn primary">Route through UberMind</button><span id="qstat" class="muted"></span></div></form>
  <div id="tl"></div>`;
  $('#qf').addEventListener('submit', e => { e.preventDefault(); runReason($('#qq').value.trim()); });
  if (lastEvents.length) drawTimeline(lastEvents, true);
}
async function runReason(q) {
  q = String(q ?? '').trim(); if (!q) return;
  if (shardsLoaded() < C.works.length) { $('#qstat').textContent = 'loading library passages…'; setCore('retrieving'); await loadAllShards((a, b) => { $('#qstat').textContent = `loading library passages ${a}/${b}…`; }); }
  const t0 = performance.now(); setCore('searching');
  const masked = typeof maskNegatedEmotions === 'function' ? maskNegatedEmotions(q) : q;
  const { u, route } = knowledgeRoute(q); const ms = performance.now() - t0; lastRoute = route;
  const liv = livingRecordRoute(q, route); lastHistory = liv?.h || null;
  const protocol = buildProtocol(route);
  const primary = route.primary.map(p => [p, codeToIndex(p.code)]).filter(([, i]) => i != null);
  const layers = new Float32Array(6); for (const [p, i] of primary) { if (K[i].k === 'card') { const L = OMEGA_ORDER.indexOf(C.regions[K[i].r].id); if (L >= 0) layers[L] = 1; } if (K[i].k === 'eq') layers[0] = Math.max(layers[0], 0.6); }
  const ev = [];
  const E = (kind, title, detail, nodes = [], state = null, snd = null) => ev.push({ kind, title, detail, nodes, state, snd });
  E('received', 'Question received', q, [], 'searching', 'received');
  E('concepts', 'Language & concepts', [u.arabic ? `Arabic/Arabizi → ${u.arabicConcepts}` : '', u.englishConcepts ? `Situation vocabulary → ${u.englishConcepts}` : '', u.impliedConcepts ? `Everyday phrasing → ${u.impliedConcepts}` : '', masked !== q ? `Negated emotion removed: “${q}” → “${masked}”` : ''].filter(Boolean).join(' · ') || 'No translation or expansion needed; words used as given.', [], null, 'concepts');
  E('situations', 'Situations detected', route.situations.map(s => s.name).join(' + '), [], null, 'situations');
  E('omega', 'Ω layers engaged', OMEGA_ORDER.filter((_, k) => layers[k] > 0).join(' · ') || 'none (no doctrine card selected)', [], 'selecting');
  const g = (pref, label) => { const list = primary.filter(([p]) => p.code.startsWith(pref)); if (list.length) E('lens', label, list.map(([p]) => `${p.code} ${p.title}`).join(' · '), list.map(([, i]) => i), null, 'lens'); };
  g('C', 'Doctrine lenses selected'); g('G', 'Greene router lenses selected (router questions, not Greene\'s text)'); g('E', 'Emotional-intelligence lenses selected');
  if (route.o46?.length) E('lens', 'Ω46 human layer', route.o46.map(o => o.title || o).join(' · '), route.o46.map(o => idx.get(`O46-${o.n}`)).filter(x => x != null));
  if (route.ideas?.length) E('idea', 'Founder ideas retrieved', route.ideas.map(i => `${i.id} ${i.title}`).join(' · '), route.ideas.map(i => idx.get(i.id)).filter(x => x != null), null, 'idea');
  E('passage', 'Source passages retrieved', route.passages.length ? route.passages.map(p => `${rec(p._i).id} (${p.score.toFixed(2)})`).join(' · ') : `none above threshold (searched ${shardsLoaded()}/${C.works.length} works)`, route.passages.map(p => p._i), 'retrieving', 'passage');
  if (route.counter?.length) E('counter', 'Counter-lenses (opposing perspectives)', route.counter.map(c => `${c.code} ${c.title || ''} — ${c.tension || ''}`).join(' · '), route.counter.map(c => codeToIndex(c.code)).filter(x => x != null));
  E('protocol', 'Execution protocol built', `${protocol.length.toLocaleString()} characters · ${route.primary.length} primary lenses · sweep of ${route.sweep.length} codes required · routed in ${ms.toFixed(0)} ms`, [], null, 'protocol');
  if (lastHistory?.lines.length) E('history', 'Your history (recorded outcomes)', lastHistory.lines.slice(1).join(' '), [...lastHistory.routed, ...lastHistory.elsewhere].map(x => codeToIndex(x.code)).filter(x => x != null));
  if (liv) E('ledger', 'Decision recorded', `${liv.d.id} · UberMind will ask what happened on ${liv.d.followUpAt.slice(0, 10)} (Living mode)`);
  E('boundary', 'Boundary: UberMind → external AI', 'UberMind does not write the answer. Copy the protocol into your AI (Claude Code applies it automatically through the hook), then paste the answer back here for the auditor.', [], 'awaiting');
  lastEvents = ev; drawTimeline(ev, false, layers);
}
function drawTimeline(ev, instant, layers) {
  const tl = $('#tl'); if (!tl) return;
  tl.innerHTML = `${ev.map((e, k) => `<div class="ev" data-k="${k}"><div class="n">${k + 1}</div><div><b>${esc(e.title)}</b><div class="d">${esc(e.detail)}</div>${e.nodes.length ? `<div class="row" style="margin-top:4px">${e.nodes.slice(0, 8).map(i => `<button class="badge" data-i="${i}" type="button"><i class="sw c${cls[i]}"></i>${esc(rec(i).id)}</button>`).join('')}</div>` : ''}</div></div>`).join('')}
  <div class="boundary">Selection ≠ application ≠ correctness. These lenses were <b>selected</b> by routing. Whether they are applied, and applied well, is decided by the answer and checked by the auditor below; an auditor PASS is a structural check, not verified truth.</div>
  <div class="row"><button class="btn" id="copyProto">Copy protocol</button></div><h3>Answer with your subscription</h3><div class="row">${SUBS.map(x => `<a class="btn" href="${esc(x.url)}" target="_blank" rel="noopener" data-sub="${x.id}" title="Copies the protocol and opens ${esc(x.name)}; paste its answer below">${esc(x.name)}</a>`).join('')}${loadEngine().on ? '<button class="btn" id="answerHere" title="Your own API key (optional)">API</button>' : ''}<span class="muted" id="copyStat"></span></div><p class="muted" id="engstat"></p>
  <h3>Paste the AI's answer</h3><textarea id="ans" placeholder="Paste the full answer the AI wrote with this protocol…"></textarea>
  <div class="row" style="margin-top:6px"><button class="btn primary" id="audit">Audit answer</button></div><div id="audres"></div>`;
  if ($('#answerHere')) $('#answerHere').onclick = () => answerHere(fullProtocol(), lastHistory);
  tl.querySelectorAll('[data-sub]').forEach(x => x.onclick = () => answerWithSubscription(x.dataset.sub));
  $('#copyProto').onclick = async () => { const t = fullProtocol(); try { await navigator.clipboard.writeText(t); $('#copyStat').textContent = 'copied'; } catch { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); $('#copyStat').textContent = 'copied'; } };
  $('#audit').onclick = () => runAudit($('#ans').value, pendingSub ? `${SUBS.find(x => x.id === pendingSub).name} (subscription, pasted)` : null);
  clearHi(); routeLit.clear();
  const gen = ++timelineGen; // a newer run cancels the remaining steps of an older one
  const step = k => {
    if (gen !== timelineGen) return;
    if (k >= ev.length) { updateLines(); return; }
    const e = ev[k]; tl.querySelector(`[data-k="${k}"]`)?.classList.add('on');
    for (const i of e.nodes) { routeLit.add(i); hi[i] = 0.85; } hiDirty = true; updateLines();
    if (e.state) setCore(e.state, e.state === 'selecting' && layers ? layers : undefined);
    if (e.snd) sound(e.snd);
    if (instant) step(k + 1); else setTimeout(() => step(k + 1), 420);
  };
  step(0);
  if (!instant) { const lit = ev.flatMap(e => e.nodes); if (lit.length) { const c = [0, 0, 0]; for (const i of lit) { const p = pos(i); c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; } flyTo(c.map(v => v / lit.length), 120, 1600); } }
}
// Subscriptions (Claude, ChatGPT Plus, Gemini) have no API for a web page: copy the protocol, answer in their app, paste back.
const SUBS = [{ id: 'claude', name: 'Claude', url: 'https://claude.ai/new' }, { id: 'chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com/' }, { id: 'gemini', name: 'Gemini', url: 'https://gemini.google.com/app' }];
let pendingSub = null;
async function copyText(t) { try { await navigator.clipboard.writeText(t); return true; } catch { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; } ta.remove(); return ok; } }
async function answerWithSubscription(id) {
  const sub = SUBS.find(x => x.id === id); if (!sub || !lastRoute) return; pendingSub = id;
  const ok = await copyText(fullProtocol());
  // the link itself opens the app (plain <a href> works in sandboxed hosts where window.open is blocked)
  const st = $('#engstat'); if (st) st.textContent = ok ? `Protocol copied. In ${sub.name}: paste it, send, then copy the whole answer back into the box below and press Audit answer.` : `Copy failed in this browser: use Copy protocol, then paste into ${sub.name}.`;
  $('#ans')?.setAttribute('placeholder', `Paste ${sub.name}'s full answer here…`);
}
const fullProtocol = () => buildProtocol(lastRoute) + (lastHistory?.lines.length ? `\n\n${lastHistory.lines.join('\n')}` : '') + (lastDecisionId ? `\n\nDecision record: ${lastDecisionId} (UberMind living ledger).` : '');
function runAudit(answer, model = null) {
  if (!lastRoute || !answer.trim()) return;
  setCore('receiving');
  const texts = pDocs.map(([, t]) => t);
  const rep = auditAnswer(answer, lastRoute, { verifyQuote: quoteVerifier(texts) });
  livingRecordAudit(answer, rep, model || 'pasted');
  const box = $('#audres'); const fails = rep.findings || [];
  setTimeout(() => setCore('auditing'), 300);
  setTimeout(() => {
    const quotesBad = (rep.quotes || []).some(q => !q.ok);
    setCore(rep.pass ? 'verified' : quotesBad ? 'missing' : 'contradiction');
    sound(rep.pass ? 'pass' : 'fail');
    box.innerHTML = `<h3>Auditor · ${rep.pass ? '<span class="ok">PASS</span>' : '<span class="bad">FAIL</span>'} · score ${rep.score}/100</h3>
    <p class="muted">${rep.pass ? 'Structural checks passed. This is not independent verification that the advice is true.' : 'Checks failed; the repair instruction below is what the hook sends back to the AI.'}</p>
    <div class="ev on"><div class="n">U</div><div><b>Understanding</b> <span class="${rep.understanding?.ok ? 'ok' : 'bad'}">${rep.understanding?.ok ? '✓' : '✗'}</span><div class="d">${esc(rep.understanding?.why || (rep.understanding?.selected?.length ? `selected by meaning: ${rep.understanding.selected.join(', ')}` : ''))}</div></div></div>
    ${(rep.primary || []).map(p => `<div class="ev on"><div class="n">${p.ok ? '✓' : '✗'}</div><div><b class="${p.ok ? 'ok' : 'bad'}">${esc(p.code)} ${esc(p.title)}</b><div class="d">${p.ok ? `${esc(p.verdict)} · ${p.words} words · falsifier run` : esc(p.why)}</div></div></div>`).join('')}
    <div class="ev on"><div class="n">EQ</div><div><b>Emotional read</b> <span class="${rep.emotional?.ok ? 'ok' : 'bad'}">${rep.emotional?.ok ? '✓' : '✗'}</span><div class="d">${esc((rep.emotional?.parties || []).map(p => `${p.name}${p.missing?.length ? ` missing ${p.missing.join(', ')}` : ' ✓'}`).join(' · ') || rep.emotional?.why || '')}</div></div></div>
    <div class="ev on"><div class="n">“”</div><div><b>Quotes verified against the library</b><div class="d">${(rep.quotes || []).map(q => `<span class="${q.ok ? 'ok' : 'bad'}">${q.ok ? '✓' : '✗'} “${esc((q.text || q.quote || '').slice(0, 70))}”</span>`).join('<br>') || 'no quotes found'}</div></div></div>
    <div class="ev on"><div class="n">Σ</div><div><b>Sweep</b><div class="d">${rep.sweep.covered}/${rep.sweep.total} codes classified</div></div></div>
    ${fails.length ? `<h3>Findings</h3><ul>${fails.slice(0, 20).map(f => `<li class="d">${esc(f)}</li>`).join('')}</ul><h3>Repair instruction (sent back to the AI)</h3><div class="derived mono" style="white-space:pre-wrap;font-size:11.5px">${esc(repairInstruction(rep))}</div>` : ''}`;
    const failing = (rep.primary || []).filter(p => !p.ok).map(p => codeToIndex(p.code)).filter(x => x != null);
    for (const i of failing) hi[i] = 1; hiDirty = true;
  }, 900);
}

// ---- Invent: the Idea Collider (deterministic synthesis records)
const SYN_KEY = 'noetic.synthesis.v1';
const loadSyn = () => { try { return JSON.parse(localStorage.getItem(SYN_KEY) || '[]'); } catch { return []; } };
const saveSyn = list => { try { localStorage.setItem(SYN_KEY, JSON.stringify(list)); } catch { toast('Browser storage unavailable: synthesis record not saved (export it instead).'); } };
function addCollider(i) { if (i < 0 || collider.includes(i)) return; collider = [...collider, i].slice(-4); if (mode === 'invent') panelInvent(); }
function topTerms(i, n = 14) {
  if (i < P0) { const v = KIX.vec.get(i); return v ? [...v].sort((a, b) => b[1] - a[1]).slice(0, n).map(([w]) => w) : []; }
  const t = rec(i).text; if (!t) return []; const tf = new Map(); for (const w of tok(t)) tf.set(w, (tf.get(w) || 0) + 1);
  return [...tf].map(([w, c]) => [w, c * Math.log(1 + PIX.n / ((PIX.post.get(w)?.length || 2) / 2))]).sort((a, b) => b[1] - a[1]).slice(0, n).map(([w]) => w);
}
function collide(list) {
  list = [...new Set((list || []).filter(i => Number.isInteger(i) && i >= 0 && i < TOTAL))];
  if (list.length < 2) { toast('A collision needs at least two different records.'); return null; }
  const terms = list.map(i => new Set(topTerms(i, 40)));
  const shared = [...terms[0]].filter(w => terms.every(s => s.has(w)));
  const unique = list.map((i, k) => [...terms[k]].filter(w => terms.every((s, j) => j === k || !s.has(w))).slice(0, 8));
  const nb = list.map(i => new Set((adj[i] || []).map(([j]) => j)));
  const sharedNb = [...nb[0]].filter(j => nb.every(s => s.has(j)));
  const contra = []; for (const a of list) for (const [j, , t] of adj[a] || []) if (t === 'contradicts' && list.includes(j) && a < j) contra.push([a, j]);
  const tens = C.tensions.filter(t => list.some(i => t.a.includes(i)) && list.some(i => t.b.includes(i)));
  const recs = list.map(rec);
  const record = {
    id: `SYN-${Date.now().toString(36)}`, createdAt: new Date().toISOString(), operation: 'deterministic lexical + graph collision (no AI, no discovery claim)',
    inputs: recs.map(r => r.id), sharedTerms: shared.slice(0, 16), distinctiveTerms: Object.fromEntries(recs.map((r, k) => [r.id, unique[k]])),
    sharedNeighbours: sharedNb.slice(0, 12).map(j => rec(j).id), contradictions: contra.map(([a, b]) => [rec(a).id, rec(b).id]), tensions: tens.map(t => t.title),
    falsifiers: recs.filter(r => r.falsifier).map(r => ({ from: r.id, text: r.falsifier })),
    questions: [
      `Which mechanism in ${recs[0].id} addresses a failure condition named by ${recs[recs.length - 1].id}?`,
      shared.length ? `Both use “${shared.slice(0, 3).join(', ')}”: is that a shared mechanism or only shared vocabulary?` : 'They share no top vocabulary: what bridge concept would connect them?',
      `What observation would show that combining ${recs.map(r => r.id).join(' + ')} is worse than either alone?`
    ],
    questionsOrigin: 'TEMPLATE (fixed question patterns filled with the inputs)'
  };
  record.prompt = `Synthesize these UberMind records into one testable proposal. Label anything you invent as hypothesis.\n\n${recs.map(r => `[${r.id}] ${r.title}\n${(r.text || r.method || '').slice(0, 900)}${r.falsifier ? `\nFalsifier: ${r.falsifier}` : ''}`).join('\n\n')}\n\nShared vocabulary: ${shared.join(', ') || 'none'}\nRegistered contradictions: ${record.contradictions.map(x => x.join(' vs ')).join('; ') || 'none'}\nReturn: mechanism, prerequisites, engineering applications, the cheapest falsification experiment, and what would make you abandon it.`;
  return record;
}
function panelInvent() {
  const syn = loadSyn();
  panel.innerHTML = `<h2>Idea Collider</h2><p class="muted">Click 2–4 objects in space (or use “Add to Idea Collider” in the inspector). The collision below is computed deterministically from their text and links; it proposes questions, it does not claim a discovery.</p>
  <div>${collider.map(i => `<div class="row">${itemHTML(i)}<button class="close" data-rm="${i}" aria-label="Remove">×</button></div>`).join('') || '<p class="muted">Nothing selected yet.</p>'}</div>
  <div class="row" style="margin:8px 0"><button class="btn primary" id="go" ${collider.length < 2 ? 'disabled' : ''}>Collide</button><button class="btn" id="clr">Clear</button></div>
  <div id="synres"></div>
  <h3>GENESIS descendant candidates · ${syn.length} recorded</h3>${syn.slice(-12).reverse().map(s => `<div class="item"><div class="t"><code>${esc(s.id)}</code>${esc(s.inputs.join(' + '))}<span class="sc">${esc(s.createdAt.slice(0, 10))}</span></div><div class="s">shared: ${esc(s.sharedTerms.slice(0, 8).join(', ') || '—')} · ${esc(s.operation)}</div></div>`).join('') || '<p class="muted">None yet. A candidate is only a record of a collision you ran; it becomes a descendant idea only when you adopt it in the vault.</p>'}
  ${syn.length ? '<button class="btn" id="exp">Export records (JSON)</button>' : ''}`;
  panel.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { collider = collider.filter(i => i !== Number(b.dataset.rm)); panelInvent(); });
  $('#clr').onclick = () => { collider = []; panelInvent(); };
  $('#exp') && ($('#exp').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(loadSyn(), null, 2)], { type: 'application/json' })); a.download = 'noetic-synthesis-records.json'; a.click(); });
  $('#go').onclick = () => {
    const r = collide(collider); if (!r) return; const list = loadSyn(); list.push(r); saveSyn(list);
    clearHi(); routeLit.clear(); for (const i of collider) { hi[i] = 1; routeLit.add(i); } for (const id of r.sharedNeighbours) { const j = idx.get(id); if (j != null) { hi[j] = 0.6; routeLit.add(j); } } hiDirty = true; updateLines();
    const c = [0, 0, 0]; for (const i of collider) { const p = pos(i); c[0] += p[0] / collider.length; c[1] += p[1] / collider.length; c[2] += p[2] / collider.length; } synMarker = { at: c, id: r.id };
    $('#synres').innerHTML = `<h3>Synthesis record ${esc(r.id)}</h3><dl class="kv"><dt>Operation</dt><dd>${esc(r.operation)}</dd><dt>Shared terms</dt><dd>${esc(r.sharedTerms.join(', ') || 'none')}</dd>${Object.entries(r.distinctiveTerms).map(([k, v]) => `<dt>${esc(k)} only</dt><dd>${esc(v.join(', '))}</dd>`).join('')}<dt>Shared links</dt><dd>${esc(r.sharedNeighbours.join(', ') || 'none')}</dd><dt>Contradictions</dt><dd>${esc(r.contradictions.map(x => x.join(' vs ')).join('; ') || 'none registered')}</dd><dt>Tensions</dt><dd>${esc(r.tensions.join('; ') || 'none')}</dd></dl>
    <h3>Research questions · ${esc(r.questionsOrigin)}</h3><ul>${r.questions.map(q => `<li>${esc(q)}</li>`).join('')}</ul>
    ${r.falsifiers.length ? `<h3>Falsifiers carried in (verbatim)</h3>${r.falsifiers.map(f => `<p class="derived"><b>${esc(f.from)}</b> ${esc(f.text)}</p>`).join('')}` : ''}
    <div class="boundary">To go further, an external AI must write the synthesis. Its output would be labelled AI-GENERATED SYNTHESIS, never a founder idea or a fact.</div><button class="btn" id="cp">Copy synthesis prompt for your AI</button>`;
    $('#cp').onclick = () => navigator.clipboard?.writeText(r.prompt).then(() => toast('Prompt copied'), () => toast('Clipboard unavailable'));
  };
}
let synMarker = null;

// ---- Adversarial: contradiction tomography + falsification prism
const TCOL = ['#ff6b6b', '#9fd6b8'];
function panelAdversarial() {
  const pf = prismFor >= 0 ? rec(prismFor) : null;
  panel.innerHTML = `<h2>Adversarial review</h2>
  <h3>Contradiction tomography · ${C.tensions.length} registered tensions</h3><p class="muted">Only tensions recorded in the vault are shown; none are generated for drama.</p>
  ${C.tensions.map((t, k) => `<button class="item" data-t="${k}" type="button"><div class="t"><b>${esc(t.title)}</b><span class="sc">${t.a.length} vs ${t.b.length}</span></div><div class="s">${esc(t.basis)}</div></button>`).join('')}
  <div id="tomo"></div>
  <h3>Falsification prism</h3>${pf ? prismHTML(prismFor) : '<p class="muted">Select any object and press “Falsification prism” in the inspector.</p>'}`;
  panel.querySelectorAll('[data-t]').forEach(b => b.onclick = () => tomography(Number(b.dataset.t)));
}
function tomography(k) {
  const t = C.tensions[k]; clearHi(); routeLit.clear(); for (const i of t.a) { hi[i] = 1; routeLit.add(i); } for (const i of t.b) { hi[i] = 0.8; routeLit.add(i); } hiDirty = true; updateLines();
  const all = [...t.a, ...t.b]; const c = [0, 0, 0]; for (const i of all) { const p = pos(i); c[0] += p[0] / all.length; c[1] += p[1] / all.length; c[2] += p[2] / all.length; } flyTo(c, 40);
  const side = (list, col, name) => `<div style="border-color:${col}"><b style="color:${col}">${name}</b>${list.map(i => `<p><button class="badge" data-i="${i}" type="button"><i class="sw c${cls[i]}"></i>${esc(K[i].id)}</button> ${esc(K[i].title)}<br><span class="muted">${esc((K[i].method || '').slice(0, 220))}</span></p>`).join('')}</div>`;
  const links = C.links.filter(([a, b, , ty]) => ty === 'contradicts' && ((t.a.includes(a) && t.b.includes(b)) || (t.a.includes(b) && t.b.includes(a)))).length;
  $('#tomo').innerHTML = `<h3>${esc(t.title)}</h3><p>${esc(t.basis)}</p><div class="split">${side(t.a, TCOL[0], 'Side A')}${side(t.b, TCOL[1], 'Side B')}</div>
  <dl class="kv"><dt>Axis</dt><dd>${esc(t.basis)}</dd><dt>Curated links</dt><dd>${links} contradicts-links between the sides</dd><dt>When both apply</dt><dd class="muted">not recorded in the source; deciding it is the answer's job (the protocol asks the AI to argue the counter-lens)</dd><dt>Evidence each side</dt><dd class="muted">each card's falsifier (inspector) is the stated test; no outcome data is stored</dd></dl>`;
  setCore('contradiction', OMEGA_ORDER.map(L => all.some(i => C.regions[K[i].r]?.id === L) ? 1 : 0));
}
function prismHTML(i) {
  const n = rec(i); const counter = i < P0 && K[i].k === 'card' ? C.tensions.filter(t => t.a.includes(i) || t.b.includes(i)).flatMap(t => (t.a.includes(i) ? t.b : t.a)) : [];
  const omega51 = K.map((x, j) => [x, j]).filter(([x]) => x.k === 'card' && C.regions[x.r]?.id === 'Ω51').map(([, j]) => j);
  const contra = (adj[i] || []).filter(([, , t]) => t === 'contradicts').map(([j]) => j);
  return `<p><b>${esc(n.id)}</b> ${esc(n.title)}</p>
  <dl class="kv"><dt>Own falsifier</dt><dd>${n.falsifier ? esc(n.falsifier) : '<span class="muted">none recorded for this object</span>'}</dd>
  <dt>Evidence class</dt><dd>${esc(CLASS_TXT[cls[i]].label)} — ${esc(CLASS_TXT[cls[i]].note)}</dd>
  <dt>Opposing doctrines</dt><dd>${counter.length ? counter.map(j => `<button class="badge" data-i="${j}" type="button">${esc(K[j].id)}</button>`).join('') : '<span class="muted">none registered</span>'}</dd>
  <dt>Curated contradictions</dt><dd>${contra.length ? contra.map(j => `<button class="badge" data-i="${j}" type="button">${esc(rec(j).id)}</button>`).join('') : '<span class="muted">none</span>'}</dd>
  <dt>Ω51 challenge lenses</dt><dd>${omega51.map(j => `<button class="badge" data-i="${j}" type="button" title="${esc(K[j].method || '')}">${esc(K[j].id)}</button>`).join('')}</dd></dl>
  <p class="muted">The prism lists the challenges stored in the vault. Logical, legal, economic and emotional critique of a specific proposal is written by the AI under the protocol's counter-lens and falsifier rules.</p>`;
}

// ---- Read: distraction-free reading of a work, passage by passage
function panelRead() {
  let wi = readTarget >= 0 ? (kind[readTarget] === 6 ? workOf[readTarget] : workByRegion.get(region[readTarget])) : null;
  if (wi == null || wi < 0) { panel.innerHTML = `<h2>Deep reading</h2><p class="muted">Choose a work. Text is the exact vault edition; nothing is summarised.</p>${C.works.map((w, k) => `<button class="item" data-w="${k}" type="button"><div class="t">${esc(w.title)}<span class="sc">${w.count} passages</span></div><div class="s">${esc(w.author)}</div></button>`).join('')}`; panel.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { readTarget = C.works[Number(b.dataset.w)].start; panelRead(); }); return; }
  const w = C.works[wi]; panel.innerHTML = `<button class="close" data-back aria-label="Back">×</button><h2>${esc(w.title)}</h2><div class="muted">${esc(w.author)} · ${w.count} passages · loading…</div>`;
  panel.querySelector('[data-back]').onclick = () => { readTarget = -1; panelRead(); };
  loadShard(w.r).then(() => {
    const rows = window.NOETIC.shards[w.r]; const at = kind[readTarget] === 6 ? readTarget - w.start : 0; const from = Math.max(0, at - 20); const to = Math.min(rows.length, at + 60);
    const file = rows[0]?.[2]?.split(':')[0];
    panel.innerHTML = `<button class="close" data-back aria-label="Back">×</button><h2>${esc(w.title)}</h2><div class="muted">${esc(w.author)} · passages ${from + 1}–${to} of ${rows.length} · ${file ? `<a href="${sourceHref(file)}" target="_blank" rel="noopener" style="color:var(--primary)">open source file</a>` : ''}</div>
    <div class="row" style="margin:8px 0"><button class="btn" data-pg="-80">◀ earlier</button><button class="btn" data-pg="80">later ▶</button></div>
    <div class="reader">${rows.slice(from, to).map((r, k) => `<p class="psg${from + k === at ? ' cur' : ''}" data-i="${w.start + from + k}"><code>${esc(r[0])} · ${esc(r[2])}</code>${esc(r[1])}</p>`).join('')}</div>`;
    panel.querySelector('[data-back]').onclick = () => { readTarget = -1; panelRead(); };
    panel.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => { readTarget = w.start + Math.max(0, Math.min(rows.length - 1, at + Number(b.dataset.pg))); panelRead(); });
    panel.querySelector('.psg.cur')?.scrollIntoView({ block: 'center' });
  }).catch(e => { panel.innerHTML += `<p class="bad">${esc(e.message)}</p>`; });
}

// ---- Control: integrity, performance, profiles, sound, legend
let profile = (() => { try { return localStorage.getItem('noetic.profile') || (matchMedia('(max-width: 820px)').matches ? 'light' : 'balanced'); } catch { return 'balanced'; } })();
function panelControl() {
  const counts = {}; for (const n of K) counts[n.k] = (counts[n.k] || 0) + 1;
  const loadedPassages = pDocs.length; const ids = new Set(K.map(n => n.id)); let dup = K.length - ids.size;
  const exp = { card: [counts.card, C.counts.cards], idea: [counts.idea, C.counts.ideas], greene: [counts.greene, C.counts.greene], eq: [counts.eq, C.counts.eqLenses], o46: [counts.o46, C.counts.omega46Sources] };
  const fm = K.filter(n => n.k === 'idea'); const both = fm.filter(n => n.id === 'FM0625' || n.id === 'FM0683');
  panel.innerHTML = `<h2>Sovereign control</h2>
  <h3>Integrity (recounted in this page)</h3><table class="t">
  ${Object.entries(exp).map(([k, [a, b]]) => `<tr><td>${k}</td><td class="${a === b ? 'ok' : 'bad'}">${a} / ${b}</td></tr>`).join('')}
  <tr><td>works (filaments)</td><td>${C.works.length}</td></tr><tr><td>passages loaded</td><td>${loadedPassages.toLocaleString()} / ${C.counts.passages.toLocaleString()}</td></tr>
  <tr><td>explicit links</td><td>${C.links.length.toLocaleString()}</td></tr><tr><td>duplicate IDs (knowledge)</td><td class="${dup ? 'bad' : 'ok'}">${dup}</td></tr>
  <tr><td>#0625 and #0683 distinct</td><td class="${both.length === 2 && both[0].text !== both[1].text ? 'ok' : 'bad'}">${both.length === 2 ? (both[0].text !== both[1].text ? 'yes, distinct bodies' : 'same body!') : 'missing'}</td></tr></table>
  <h3>Link origins</h3><table class="t">${Object.entries(C.linkKinds).map(([k, v]) => `<tr><td title="${esc(C.linkOrigin[k] || '')}">${esc(k)}<br><span class="muted">${esc((C.linkOrigin[k] || '').split(' (')[0])}</span></td><td>${v}</td></tr>`).join('')}</table>
  <h3>Library</h3><div class="bar"><i id="shbar" style="width:${(100 * shardsLoaded() / C.works.length).toFixed(1)}%"></i></div><p class="muted" id="shtxt">${shardsLoaded()}/${C.works.length} works loaded</p><button class="btn" id="loadall">Load whole library now</button>
  <h3>Performance</h3><table class="t"><tr><td>frame time (rolling)</td><td id="pf-ft">—</td></tr><tr><td>fps</td><td id="pf-fps">—</td></tr><tr><td>JS heap</td><td id="pf-mem">${performance.memory ? '' : 'not exposed by this browser'}</td></tr><tr><td>boot to first frame</td><td>${bootMs.toFixed(0)} ms</td></tr><tr><td>renderer</td><td>${esc(gl.getParameter(gl.VERSION))}</td></tr><tr><td>device pixel ratio used</td><td id="pf-dpr">${DPR.toFixed(2)}</td></tr></table>
  <h3>Measure this device</h3><p class="muted">About 15 seconds: the universe orbits under each rendering profile and real frame times are recorded on <i>this</i> device's GPU. Results stay in this browser.</p><div class="row"><button class="btn primary" id="bench">Measure this device</button><button class="btn" id="benchcp" ${benchLast() ? '' : 'disabled'}>Copy result</button></div><div id="benchout">${benchHTML(benchLast())}</div>
  <h3>Rendering profile</h3><div class="row">${['cinematic', 'balanced', 'light'].map(p => `<button class="btn ${profile === p ? 'primary' : ''}" data-prof="${p}">${p}</button>`).join('')}</div>
  <p class="muted">Cinematic: full pixel density and all labels. Balanced: capped density. Light: 1× density, fewer labels, no background library prefetch (phones).</p>
  <h3>Sound</h3><label><input type="checkbox" id="snd" ${soundOn ? 'checked' : ''}> event tones (off by default)</label><p class="muted">Pitch = event kind: received C4 · concepts E4 · situations/select G4 · lens A4 · idea C5 · passage D5 · protocol F4 · audit pass E5 · audit fail low G♯. Sine tones only; no music.</p>
  <h3>Epistemic optics</h3>${legendHTML()}
  <h3>Motion honesty</h3><p class="muted">Data-driven: lens pulls, route lighting, core ring brightness (Ω layers of selected doctrines), audit scan/tear/gaps. Artistic: the core's slow ring wobble at rest and the Contemplate orbit.</p>`;
  panel.querySelectorAll('[data-prof]').forEach(b => b.onclick = () => { profile = b.dataset.prof; try { localStorage.setItem('noetic.profile', profile); } catch { /* ignore */ } resize(); panelControl(); });
  $('#bench').onclick = async () => { const b = $('#bench'); b.disabled = true; try { const r = await runBenchmark(t => { const o = $('#benchout'); if (o) o.textContent = t; }); if (mode === 'control') panelControl(); toast(r.verdict); } catch (e) { toast(`Benchmark failed: ${e.message}`); if ($('#bench')) $('#bench').disabled = false; } };
  $('#benchcp').onclick = () => copyText(JSON.stringify(benchLast(), null, 1)).then(() => toast('Benchmark result copied'));
  $('#snd').onchange = e => { soundOn = e.target.checked; if (soundOn) sound('select'); };
  $('#loadall').onclick = () => loadAllShards((a, b) => { const bar = $('#shbar'); if (bar) bar.style.width = `${(100 * a / b).toFixed(1)}%`; const t = $('#shtxt'); if (t) t.textContent = `${a}/${b} works loaded`; });
}
// ---------------------------------------------------------------- device benchmark (real frame times on this device)
const BENCH_KEY = 'noetic.bench';
const benchLast = () => { try { return JSON.parse(localStorage.getItem(BENCH_KEY) || 'null'); } catch { return null; } };
function gpuName() { const ext = gl.getExtension('WEBGL_debug_renderer_info'); return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'not exposed by this browser'; }
async function runBenchmark(progress = () => {}) {
  const saved = { profile, yaw: cam.yaw, dist: cam.dist }; const results = {};
  const frameTimes = ms => new Promise(res => { const ts = []; let prev = performance.now(); const t0 = prev; const step = now => { ts.push(now - prev); prev = now; cam.yaw += 0.01; if (now - t0 < ms) requestAnimationFrame(step); else res(ts.slice(3)); }; requestAnimationFrame(step); });
  for (const p of ['cinematic', 'balanced', 'light']) {
    profile = p; resize(); progress(`Measuring ${p}…`); await frameTimes(400); // settle
    const ts = (await frameTimes(4500)).sort((a, b) => a - b); const q = f => ts[Math.min(ts.length - 1, Math.floor(f * ts.length))];
    results[p] = { frames: ts.length, medianMs: Number(q(0.5).toFixed(1)), p95Ms: Number(q(0.95).toFixed(1)), fps: Number((1000 / q(0.5)).toFixed(0)), dpr: Number(DPR.toFixed(2)) };
  }
  profile = saved.profile; cam.yaw = saved.yaw; cam.dist = saved.dist; resize();
  const smooth = ['cinematic', 'balanced', 'light'].find(p => results[p].fps >= 50 && results[p].p95Ms <= 33);
  const r = { at: new Date().toISOString(), gpu: gpuName(), webgl: gl.getParameter(gl.VERSION), screen: `${screen.width}×${screen.height} @${devicePixelRatio}`, touch: matchMedia('(pointer: coarse)').matches, userAgent: navigator.userAgent, results,
    recommended: smooth || 'light', verdict: smooth ? `${smooth} runs smoothly on this device` : 'even light is below 50 fps here: use light, and the Markdown vault for long reading' };
  try { localStorage.setItem(BENCH_KEY, JSON.stringify(r)); } catch { /* shown, not stored */ }
  return r;
}
function benchHTML(r) {
  if (!r) return '<p class="muted">Not measured on this device yet.</p>';
  return `<table class="t"><tr><td><b>profile</b></td><td><b>fps</b></td><td>median</td><td>95th pct</td></tr>${Object.entries(r.results).map(([p, x]) => `<tr><td>${p}</td><td class="${x.fps >= 50 ? 'ok' : x.fps >= 30 ? '' : 'bad'}">${x.fps}</td><td>${x.medianMs} ms</td><td>${x.p95Ms} ms</td></tr>`).join('')}</table>
  <p><b>${esc(r.verdict)}</b>. <button class="badge" data-prof="${esc(r.recommended)}">use ${esc(r.recommended)}</button></p><p class="muted">GPU: ${esc(r.gpu)} · ${esc(r.screen)} · ${esc(r.at.slice(0, 16).replace('T', ' '))}</p>`;
}
function startPrefetch() { if (prefetching || profile === 'light') return; prefetching = true; const idle = window.requestIdleCallback || (f => setTimeout(f, 200)); const next = k => { if (k >= C.works.length) return; loadShard(C.works[k].r).catch(() => {}).finally(() => idle(() => next(k + 1))); }; next(0); }

// ---------------------------------------------------------------- frame loop
let last = performance.now(); let ft = 16; let frames = 0; let fpsT = last; let fps = 0; let labelT = 0; let idleSince = performance.now(); let bootMs = 0;
function resize() {
  const cap = profile === 'cinematic' ? 2 : profile === 'balanced' ? 1.5 : 1;
  DPR = Math.min(devicePixelRatio || 1, cap); W = innerWidth; H = innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR); gl.viewport(0, 0, canvas.width, canvas.height);
}
addEventListener('resize', resize);
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); ft = ft * 0.9 + (now - last) * 0.1; last = now; frames += 1;
  if (now - fpsT > 1000) { fps = frames * 1000 / (now - fpsT); frames = 0; fpsT = now; const a = $('#pf-ft'); if (a) { a.textContent = `${ft.toFixed(1)} ms`; $('#pf-fps').textContent = fps.toFixed(0); if (performance.memory) $('#pf-mem').textContent = `${(performance.memory.usedJSHeapSize / 1048576).toFixed(0)} MB`; } }
  if (cam.fly) { const f = cam.fly; const t = Math.min(1, (now - f.t0) / f.ms); const e = ease(t); cam.target = f.from.target.map((v, k) => v + (f.to.target[k] - v) * e); cam.dist = f.from.dist + (f.to.dist - f.from.dist) * e; if (t >= 1) cam.fly = null; updateLevel(); }
  if (mode === 'contemplate' && now - idleSince > 1500) cam.yaw += dt * 0.035; // labelled idle motion
  if (moving) { let maxd = 0; const k = 1 - Math.pow(0.0015, dt); for (let i = 0; i < cur.length; i += 1) { const d = goal[i] - cur[i]; if (d > 1e-3 || d < -1e-3) { cur[i] += d * k; const a = d < 0 ? -d : d; if (a > maxd) maxd = a; } else cur[i] = goal[i]; } gl.bindBuffer(gl.ARRAY_BUFFER, bPos); gl.bufferSubData(gl.ARRAY_BUFFER, 0, cur); updateLines(); if (maxd < 0.01) moving = false; }
  if (hiDirty) { gl.bindBuffer(gl.ARRAY_BUFFER, bHi); gl.bufferSubData(gl.ARRAY_BUFFER, 0, hi); hiDirty = false; }
  EYE = eye(); const view = m4.look(EYE, cam.target, [0, 1, 0]); const proj = m4.persp(0.9, W / H, 0.5, 4000); MVP = m4.mul(proj, view);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  // links
  gl.useProgram(LNS); gl.uniformMatrix4fv(U(LNS, 'u_mvp'), false, MVP); gl.bindVertexArray(vaoLn); gl.drawArrays(gl.LINES, 0, C.links.length * 2);
  // core
  if (layoutName === 'orrery') {
    const st = CORE_STATES[core.state]; const fade = Math.min(1, (now - core.since) / 600);
    gl.useProgram(CORE); gl.uniformMatrix4fv(uC.u_mvp, false, MVP); gl.uniform3fv(uC.u_right, [view[0], view[4], view[8]]); gl.uniform3fv(uC.u_up, [view[1], view[5], view[9]]); gl.uniform1f(uC.u_size, 6.4);
    gl.uniform1f(uC.u_t, now / 1000); gl.uniform1f(uC.u_activity, st.activity * fade); gl.uniform3fv(uC.u_tint, st.tint); gl.uniform1fv(uC.u_layers, core.layers);
    gl.uniform1f(uC.u_tear, (st.tear || 0) * fade); gl.uniform1f(uC.u_gap, (st.gap || 0) * fade); gl.uniform1f(uC.u_scan, st.scan || 0);
    gl.bindVertexArray(vaoCore); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  // points: passages first, knowledge on top
  gl.useProgram(PTS); gl.uniformMatrix4fv(uP.u_mvp, false, MVP); gl.uniform3fv(uP.u_eye, EYE); gl.uniform1f(uP.u_dpr, DPR); gl.uniform1f(uP.u_near, 22);
  gl.uniform1f(uP.u_dimOthers, selected >= 0 || routeLit.size ? 1 : 0); gl.uniform1f(uP.u_layoutPassages, layoutName === 'orrery' ? 1 : 0.07); // passages have no Genesis/Manifold coordinates: kept as a faint backdrop
  gl.bindVertexArray(vaoPts); gl.drawArrays(gl.POINTS, P0, TOTAL - P0); gl.drawArrays(gl.POINTS, 0, P0);
  gl.bindVertexArray(null);
  if (now - labelT > (profile === 'light' ? 160 : 90)) { labelT = now; updateLabels(); drawMarker(); }
  requestAnimationFrame(frame);
}
function drawMarker() {
  const box = $('#markers'); const now = performance.now();
  if (now - livMarkCache.t > 2000) livMarkCache = { t: now, list: livingMarkers() };
  const m = MVP; const proj = ([x, y, z]) => { const cw = m[3] * x + m[7] * y + m[11] * z + m[15]; if (cw <= 0) return null; return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / cw * 0.5 + 0.5) * W, (1 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / cw * 0.5 + 0.5)) * H]; };
  const html = [];
  if (synMarker) { const p = proj(synMarker.at); if (p) html.push(`<div class="mk" style="left:${p[0]}px;top:${p[1]}px"><span>${esc(synMarker.id)} · synthesis record</span></div>`); }
  const showLiving = mode === 'living' || mode === 'explore' || mode === 'contemplate';
  if (showLiving) for (const mk of livMarkCache.list) {
    const c = [0, 0, 0]; for (const i of mk.idx) { const q = pos(i); c[0] += q[0] / mk.idx.length; c[1] += q[1] / mk.idx.length; c[2] += q[2] / mk.idx.length; }
    const p = proj(c); if (p && p[0] > 0 && p[0] < W && p[1] > 60 && p[1] < H) html.push(`<div class="mk ${mk.cls}" style="left:${p[0]}px;top:${p[1]}px"><span>${mode === 'living' ? esc(mk.label) : ''}</span></div>`);
  }
  box.innerHTML = html.join('');
}

// ---------------------------------------------------------------- Living: decisions -> outcomes -> learning
// The same ledger format as Claude Code (~/.ubermind/living.json); sync by export/import.
const LV = window.UMLiving;
const LIV_KEY = 'ubermind.living.v1'; const ENGINE_KEY = 'ubermind.engine.v1';
let livMemory = null; // used when browser storage is blocked
const loadLiv = () => { try { return LV.normalizeLedger(JSON.parse(localStorage.getItem(LIV_KEY) || 'null')); } catch { return livMemory || LV.emptyLedger(); } };
const saveLiv = L => { livMemory = L; try { localStorage.setItem(LIV_KEY, JSON.stringify(L)); return true; } catch { toast('Browser storage unavailable: the ledger lives only in this tab. Export it from Living → Sync.'); return false; } };
const device = () => (matchMedia('(pointer: coarse)').matches ? 'phone' : 'browser');
let lastDecisionId = null; let livTab = 'brief';
const loadEngine = () => { try { return { on: false, key: '', models: 'nvidia/nemotron-3-ultra-550b-a55b:free, google/gemma-4-31b-it:free', maxTokens: 6000, ...JSON.parse(localStorage.getItem(ENGINE_KEY) || '{}') }; } catch { return { on: false, key: '', models: '', maxTokens: 6000 }; } };
const saveEngine = e => { try { localStorage.setItem(ENGINE_KEY, JSON.stringify(e)); } catch { toast('Browser storage unavailable: engine settings not saved.'); } };

function livingRecordRoute(q, route) {
  const L = loadLiv(); const d = LV.createDecision(L, { question: q, route, source: device() }); if (!d) return null;
  const h = LV.historyForRoute(L, route); saveLiv(L); lastDecisionId = d.id; return { d, h };
}
function livingRecordAudit(answer, rep, model) {
  if (!lastDecisionId) return; const L = loadLiv(); if (LV.recordAnswer(L, lastDecisionId, { answer, audit: rep, model })) saveLiv(L);
}
function linkLocal(text) { // lexical links from a note to doctrines and founder ideas, labelled as such
  const s = scoreIndex(KIX, (typeof understandQuestion === 'function' ? understandQuestion(text).text : text)).scores;
  const pick = (k, n, min) => [...s].filter(([i, v]) => K[i].k === k && v >= min).sort((a, b) => b[1] - a[1]).slice(0, n).map(([i, v]) => ({ id: K[i].id, score: Number(v.toFixed(3)), how: 'lexical' }));
  return [...pick('card', 3, 0.06), ...pick('idea', 3, 0.08), ...pick('eq', 2, 0.08)];
}
const pickIdeaLocal = (terms, day) => { const t = new Set(tok(terms)); const ideas = K.filter(n => n.k === 'idea'); return LV.seededPick(ideas, n => (t.size ? tok(`${n.title} ${n.text}`).filter(w => t.has(w)).length : 0), day); };

// living markers: your decisions and notes appear in the universe at the centroid of the records they touch
function livingMarkers() { // records only; positions are taken live at draw time so lens moves carry them
  const L = loadLiv(); const out = []; const ix = ids => ids.map(id => indexOfId(id)).filter(i => i != null && i >= 0);
  for (const d of L.decisions.slice(-24)) { const idx = ix(d.lenses.filter(x => /^C\d/.test(x)).concat(d.ideas)); if (idx.length) out.push({ idx, label: `${d.id}${d.outcome ? ` · ${d.outcome.result}` : ''}`, cls: `liv ${d.outcome ? d.outcome.result : 'open'}` }); }
  for (const n of L.notes.slice(-24)) { const idx = ix(n.links.map(x => x.id)); if (idx.length) out.push({ idx, label: `${n.id} · ${n.text.slice(0, 28)}`, cls: 'liv note' }); }
  return out;
}
let livMarkCache = { t: 0, list: [] };

function panelLiving() {
  const L = loadLiv(); const b = LV.dailyBrief(L, { pickIdea: pickIdeaLocal }); const E = loadEngine();
  const tabs = [['brief', `Brief${b.due.length ? ` (${b.due.length})` : ''}`], ['journal', `Journal ${L.decisions.length}`], ['notes', `Notes ${L.notes.length}`], ['learned', 'Learned'], ['sync', 'Sync'], ['engine', `Answers${E.on ? ' ✓' : ''}`]];
  let body = '';
  if (livTab === 'brief') {
    body = `<p class="muted">${b.stats.decisions} decisions · ${b.stats.withOutcome} with outcomes (${b.stats.better} better) · ${b.stats.notes} notes · ${b.day}</p>
    ${!b.stats.decisions && !b.stats.notes ? `<div class="derived" id="onboard"><h3>Start here (3 steps, about 5 minutes)</h3><ol>
      <li><b>Ask one real question</b> in <button class="badge" data-go="reason">Reason</button>, something you are actually deciding. Answer it with your Claude, ChatGPT or Gemini button. It is recorded here, and in three weeks UberMind asks what happened.</li>
      <li><b>Bring your past thinking</b>: <button class="badge" data-go="import">Import chats or notes</button> (your ChatGPT or Claude export, or markdown notes). Only your own messages come in, and only into this browser.</li>
      <li><b>Put it on your phone</b>: run <code>node scripts/ubermind-serve.mjs</code> on the computer, open the address on the phone, <i>Add to Home screen</i>, then <button class="badge" data-go="sync">Sync with computer</button> using the code it prints.</li></ol></div>` : ''}
    ${b.due.length ? `<h3>What actually happened?</h3>${b.due.map(d => `<button class="item" data-d="${esc(d.id)}"><div class="t"><code>${esc(d.id)}</code>${esc(d.question)}</div><div class="s">asked ${esc(d.askedOn)} · lenses ${esc(d.lenses.join(' '))}</div></button>`).join('')}` : ''}
    ${b.topLenses.length ? `<h3>Helping you most</h3><div class="row">${b.topLenses.map(s => `<button class="badge" data-code="${esc(s.code)}">${esc(s.code)} +${s.lift} · ${s.evidence} outcomes</button>`).join('')}</div>` : ''}
    ${b.weakLenses.length ? `<h3>Misleading you so far</h3><div class="row">${b.weakLenses.map(s => `<button class="badge" data-code="${esc(s.code)}">${esc(s.code)} ${s.lift}</button>`).join('')}</div>` : ''}
    ${b.idea ? `<h3>Idea of the day</h3><button class="item" data-code="${esc(b.idea.id)}"><div class="t"><code>${esc(b.idea.id)}</code>${esc(b.idea.title)}</div><div class="s">${esc(b.idea.text.slice(0, 260))}</div></button><p class="muted">Picked for today from ideas sharing vocabulary with your recent questions and notes (deterministic per day).</p>` : ''}
    ${b.calibration && LV.calibrationText(b.calibration) ? `<h3>Your forecasts</h3><p class="muted">${esc(LV.calibrationText(b.calibration))}</p>` : ''}
    ${!b.stats.decisions && b.stats.notes ? '<p>Nothing recorded yet. Ask a real question in <b>Reason</b>: it becomes a decision here, and in three weeks UberMind asks what actually happened. That is how it starts learning about <i>you</i>.</p>' : ''}`;
  } else if (livTab === 'journal') {
    body = L.decisions.slice().reverse().map(d => `<button class="item" data-d="${esc(d.id)}"><div class="t"><code>${esc(d.id)}</code>${esc(d.question.slice(0, 90))}<span class="sc">${d.outcome ? esc(d.outcome.result) : d.answer ? `audit ${d.answer.pass ? 'PASS' : 'FAIL'}` : 'open'}</span></div><div class="s">${esc(d.createdAt.slice(0, 10))} · ${esc(d.source)} · ${esc(d.situations.join(' + '))}</div></button>`).join('') || '<p class="muted">No decisions yet.</p>';
  } else if (livTab === 'notes') {
    body = `<form id="nf"><textarea id="nt" dir="auto" placeholder="A thought, an idea, something that happened… It becomes part of your universe, linked to the doctrines and founder ideas that share its words."></textarea><div class="row" style="margin-top:6px"><input id="ntags" placeholder="tags (comma separated)" style="flex:1"><button class="btn primary" type="submit">Save note</button></div></form>
    <div class="row" style="margin-top:8px"><label class="btn">Import chats or notes<input type="file" id="cimp" accept=".json,.md,.markdown,.txt,application/json,text/markdown,text/plain" multiple hidden></label><span class="muted" id="cimpt">ChatGPT or Claude <code>conversations.json</code> (from their data export), or markdown/text notes. Only your own messages, only into this browser.</span></div>
    ${L.notes.length > 200 ? `<p class="muted">Showing the newest 200 of ${L.notes.length} notes.</p>` : ''}
    ${L.notes.slice(-200).reverse().map(n => `<div class="ev on"><div class="n">✎</div><div><b>${esc(n.id)}</b> <span class="muted">${esc(n.createdAt.slice(0, 10))} · ${esc(n.source)}${n.tags.length ? ` · ${esc(n.tags.join(', '))}` : ''}</span><div class="d" dir="auto">${esc(n.text)}</div><div class="row">${n.links.map(x => `<button class="badge" data-code="${esc(x.id)}">${esc(x.id)} <span class="muted">${x.score}</span></button>`).join('')}</div></div></div>`).join('')}
    <p class="muted">Links are lexical (shared words after Arabic/Arabizi understanding), not proven meaning.</p>`;
  } else if (livTab === 'learned') {
    const s = LV.learnedLenses(L).filter(x => x.evidence || x.selected);
    body = s.length ? `<table class="t"><tr><td><b>lens</b></td><td><b>lift</b></td><td>helped</td><td>misled</td><td>chosen</td></tr>${s.map(x => `<tr><td><button class="badge" data-code="${esc(x.code)}">${esc(x.code)}</button></td><td class="${x.lift > 0 ? 'ok' : x.lift < 0 ? 'bad' : ''}">${x.lift >= 0 ? '+' : ''}${x.lift.toFixed(2)}</td><td>${x.helped}</td><td>${x.misled}</td><td>${x.selected}</td></tr>`).join('')}</table>
    ${LV.calibrationText(LV.calibration(L)) ? `<h3>Your forecasts</h3><p class="muted">${esc(LV.calibrationText(LV.calibration(L)))}</p>` : '<p class="muted">Forecasts: open a decision and say what you expect and how sure you are, before it plays out. They are scored against what happens (Brier score).</p>'}
    <p class="muted">Lift comes only from outcomes you recorded: Beta(1,1) prior, shrunk toward 0 until 5 outcomes exist, so two lucky results cannot dominate. It is shown on similar future questions as evidence; it never silently re-routes.</p>` : '<p class="muted">Nothing learned yet. Record outcomes on past decisions.</p>';
  } else if (livTab === 'sync') {
    body = `<p>The same ledger works in Claude Code (<code>~/.ubermind/living.json</code>), this page and your phone. Move it by file: nothing leaves your devices.</p>
    <div class="row"><button class="btn primary" id="lexp">Export ledger</button><label class="btn">Import & merge<input type="file" id="limp" accept=".json,application/json" hidden></label></div>
    <p class="muted">Merge keeps every record from both sides; where the same decision was edited on two devices, the newest edit wins. In Claude Code: <code>node scripts/ubermind-living.mjs import &lt;file&gt;</code> / <code>export &lt;file&gt;</code>.</p>
    <h3>Sync with computer (same Wi-Fi)</h3>${/^https?:/.test(location.protocol) && (location.port || /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname)) ? `<p class="muted">Enter the 6-digit pairing code printed by <code>ubermind-serve.mjs</code>. Both sides keep every record; the newest edit of each wins.</p><div class="row"><input id="scode" inputmode="numeric" maxlength="6" placeholder="pairing code" style="width:9em"><button class="btn primary" id="ssync">Sync with computer</button></div><p class="muted" id="ssynct"></p>` : '<p class="muted">Available when this page is opened from <code>node scripts/ubermind-serve.mjs</code> on your Wi-Fi. Here, use Export and Import.</p>'}
    <h3>Offline on your phone</h3><p class="muted">${'serviceWorker' in navigator && /^https?:/.test(location.protocol) ? (navigator.serviceWorker.controller ? 'Installed for offline use: this page works without network.' : 'Offline support is registering…') : 'Opened from a file: offline already. To install on a phone home screen, serve the vault with <code>node scripts/ubermind-serve.mjs</code> and open the address it prints on the phone (see docs).'}</p>
    <button class="btn" id="lall">Keep the whole library on this device</button> <span class="muted" id="lallt"></span>`;
  } else if (livTab === 'engine') {
    body = `<h3>Your subscriptions (default)</h3><p>Claude, ChatGPT and Gemini subscriptions have no API key, so a web page cannot call them. In <b>Reason</b>, press <b>Claude</b>, <b>ChatGPT</b> or <b>Gemini</b>: the protocol is copied and the app opens; paste its answer back and it is audited and recorded with that subscription's name. On a computer, <code>node scripts/ubermind-ask.mjs "question"</code> runs the same loop through Claude Code, Codex (ChatGPT login) or Gemini CLI automatically; in Claude Code itself the hook does it with no copying at all.</p><h3>Optional: your own API key</h3><p class="muted">Only if you want answers without leaving this page. <b>Off by default.</b> When on, the protocol (your question plus the library excerpts and your history) is sent to <b>OpenRouter</b> and the model provider you choose. In Claude Code this is not needed: Claude answers there.</p>
    <label class="row"><input type="checkbox" id="eon" ${E.on ? 'checked' : ''}> Answer engine on</label>
    <h3>OpenRouter key</h3><input type="password" id="ekey" value="${esc(E.key)}" placeholder="sk-or-…" autocomplete="off" style="width:100%"><p class="muted">Stored only in this browser. Free models cost $0; a paid model only runs if you put one in the list yourself.</p>
    <h3>Models (first available is used)</h3><input id="emod" value="${esc(E.models)}" style="width:100%"><p class="muted">Default: free models. Each answer shows the model that actually answered and the cost OpenRouter reported.</p>
    <h3>Max tokens</h3><input id="etok" type="number" min="500" max="32000" value="${E.maxTokens}"><div class="row" style="margin-top:8px"><button class="btn primary" id="esave">Save</button></div>`;
  }
  panel.innerHTML = `<h2>Living</h2><div class="row tabs">${tabs.map(([k, t]) => `<button class="btn ${livTab === k ? 'primary' : ''}" data-tab="${k}">${esc(t)}</button>`).join('')}</div><div id="livbody">${body}</div>`;
  panel.querySelectorAll('[data-tab]').forEach(x => x.onclick = () => { livTab = x.dataset.tab; panelLiving(); });
  panel.querySelectorAll('[data-code]').forEach(x => x.onclick = () => { const i = indexOfId(x.dataset.code); if (i != null && i >= 0) select(i); });
  panel.querySelectorAll('[data-d]').forEach(x => x.onclick = () => showDecision(x.dataset.d));
  const nf = $('#nf'); if (nf) nf.onsubmit = e => { e.preventDefault(); const t = $('#nt').value; const L2 = loadLiv(); const n = LV.addNote(L2, { text: t, tags: $('#ntags').value.split(',').map(s => s.trim()).filter(Boolean), links: linkLocal(t), source: device() }); if (!n) return; saveLiv(L2); livMarkCache.t = 0; toast(`${n.id} saved${n.links.length ? ` · linked to ${n.links.map(x => x.id).join(' ')}` : ''}`); panelLiving(); };
  const ex = $('#lexp'); if (ex) ex.onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(loadLiv(), null, 1)], { type: 'application/json' })); a.download = `ubermind-living-${new Date().toISOString().slice(0, 10)}.json`; a.click(); };
  const im = $('#limp'); if (im) im.onchange = async () => { try { const other = JSON.parse(await im.files[0].text()); const m = LV.mergeLedgers(loadLiv(), other); saveLiv(m); livMarkCache.t = 0; toast(`Merged: ${m.decisions.length} decisions, ${m.notes.length} notes`); panelLiving(); } catch (e) { toast(`Import failed: ${e.message}`); } };
  panel.querySelectorAll('[data-go]').forEach(x => x.onclick = () => { const g = x.dataset.go; if (g === 'reason') { setMode('reason'); return; } livTab = g === 'import' ? 'notes' : 'sync'; panelLiving(); const el = $(g === 'import' ? '#cimp' : '#scode'); if (el) el.closest('label, .row')?.scrollIntoView({ block: 'center' }); });
  const ci = $('#cimp'); if (ci) ci.onchange = async () => { try { toast('Reading…'); toast(await importChatFiles([...ci.files])); livMarkCache.t = 0; panelLiving(); } catch (e) { toast(`Import failed: ${e.message}`); } };
  const ss = $('#ssync'); if (ss) ss.onclick = async () => { const t = $('#ssynct'); t.textContent = 'Syncing…'; try { t.textContent = await syncWithComputer($('#scode').value.trim()); livMarkCache.t = 0; } catch (e) { t.textContent = e.message; } };
  const la = $('#lall'); if (la) la.onclick = () => loadAllShards((a2, b2) => { const t = $('#lallt'); if (t) t.textContent = `${a2}/${b2} works`; });
  const es = $('#esave'); if (es) es.onclick = () => { saveEngine({ on: $('#eon').checked, key: $('#ekey').value.trim(), models: $('#emod').value, maxTokens: Math.max(500, Math.min(32000, Number($('#etok').value) || 6000)) }); toast('Answer engine settings saved in this browser.'); panelLiving(); };
}

/** Chat exports / note files -> notes (only the founder's own messages), deduped, linked lexically. */
async function importChatFiles(files) {
  const CH = window.UMChat; const utterances = []; const report = []; const md = [];
  for (const f of files) {
    const text = await f.text();
    if (/\.json$/i.test(f.name) || /^\s*[[{]/.test(text)) {
      let data; try { data = JSON.parse(text); } catch { report.push(`${f.name}: not JSON`); continue; }
      const r = CH.parseAnyExport(data); if (!r.ok) { report.push(`${f.name}: not a ChatGPT, Claude or notes export`); continue; }
      utterances.push(...r.utterances); report.push(`${f.name}: ${r.utterances.length} of your messages (${r.source})`);
    } else md.push({ path: f.name, content: text, modifiedAt: new Date(f.lastModified || Date.now()).toISOString() });
  }
  if (md.length) { const r = CH.parseMarkdownNotes(md); if (r.ok) { utterances.push(...r.utterances); report.push(`${md.length} note file(s)`); } }
  const L = loadLiv(); const r = LV.importThoughts(L, utterances, { link: linkLocal }); saveLiv(L);
  return `${report.join(' · ')} → added ${r.added} notes · ${r.duplicates} already there · ${r.tooShort} too short`;
}
/** LAN merge with the computer running ubermind-serve.mjs (pairing code; same origin only). */
async function syncWithComputer(code) {
  if (!/^\d{6}$/.test(code)) throw new Error('The pairing code has 6 digits (printed by ubermind-serve.mjs).');
  const res = await fetch('/api/living-sync', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-UberMind-Code': code }, body: JSON.stringify(loadLiv()) });
  const j = await res.json().catch(() => ({})); if (!res.ok) throw new Error(j.error ? `Computer said: ${j.error}${j.attemptsLeft != null ? ` (${j.attemptsLeft} tries left)` : ''}` : `Sync failed (${res.status})`);
  saveLiv(LV.mergeLedgers(loadLiv(), j.ledger));
  return `Synced: ${j.decisions} decisions and ${j.notes} notes on both this device and the computer.`;
}

function showDecision(id) {
  const L = loadLiv(); const d = LV.findDecision(L, id); if (!d) return;
  const codes = [...d.lenses, ...d.counter];
  panel.innerHTML = `<h2>${esc(d.id)}</h2><p dir="auto">${esc(d.question)}</p>
  <dl class="kv"><dt>Asked</dt><dd>${esc(d.createdAt.slice(0, 16).replace('T', ' '))} · ${esc(d.source)}</dd><dt>Situations</dt><dd>${esc(d.situations.join(' + '))}</dd><dt>Lenses</dt><dd>${codes.map(c => `<button class="badge" data-code="${esc(c)}">${esc(c)}</button>`).join('')}</dd><dt>Ideas</dt><dd>${d.ideas.map(c => `<button class="badge" data-code="${esc(c)}">${esc(c)}</button>`).join('') || '—'}</dd>
  <dt>Answer</dt><dd>${d.answer ? `${d.answer.model ? `${esc(d.answer.model)} · ` : ''}audit ${d.answer.pass ? '<span class="ok">PASS</span>' : '<span class="bad">FAIL</span>'} ${d.answer.score ?? ''}/100 · ${d.answer.chars} chars<div class="derived" style="margin-top:4px;white-space:pre-wrap">${esc(d.answer.excerpt)}</div>` : 'not recorded'}</dd><dt>Follow-up</dt><dd>${esc(d.followUpAt.slice(0, 10))}</dd></dl>
  <h3>Your forecast</h3>${d.expect ? `<p>${esc(d.expect.result)} at ${Math.round(d.expect.p * 100)} % · ${esc(d.expect.at.slice(0, 10))}${d.outcome && d.outcome.result !== 'unknown' ? ` · ${d.outcome.result === d.expect.result ? '<span class="ok">came true</span>' : '<span class="bad">did not happen</span>'}` : ''}</p>` : ''}
  ${d.outcome ? (d.expect ? '' : '<p class="muted">No forecast was made before the outcome.</p>') : `<form id="ef" class="row"><select id="eres">${LV.RESULTS.filter(r => r !== 'unknown').map(r => `<option ${d.expect?.result === r ? 'selected' : ''}>${r}</option>`).join('')}</select><label>how sure <input id="econf" type="range" min="50" max="100" step="5" value="${d.expect ? Math.round(d.expect.p * 100) : 70}" oninput="this.nextElementSibling.textContent=this.value+' %'"><span>${d.expect ? Math.round(d.expect.p * 100) : 70} %</span></label><button class="btn" type="submit">${d.expect ? 'Update forecast' : 'Save forecast'}</button></form><p class="muted">Say it before it plays out. When you record the outcome, your forecasts are scored (Learned → Your forecasts).</p>`}
  <h3>What actually happened?</h3>
  ${d.outcome ? `<p><b>${esc(d.outcome.result)}</b>${d.outcome.rating ? ` · ${d.outcome.rating}/5` : ''} · ${esc(d.outcome.at.slice(0, 10))}</p><p dir="auto">${esc(d.outcome.note)}</p><p class="muted">helped: ${esc(d.outcome.helped.join(' ') || '—')} · misled: ${esc(d.outcome.misled.join(' ') || '—')}</p><p class="muted">You can record it again to correct it.</p>` : ''}
  <form id="of"><div class="row">${LV.RESULTS.map(r => `<label class="badge"><input type="radio" name="res" value="${r}" ${d.outcome?.result === r ? 'checked' : ''}> ${r}</label>`).join('')}</div>
  <p class="muted" style="margin:8px 0 4px">Tap each lens once if it <span class="ok">helped</span>, twice if it <span class="bad">misled</span> you:</p>
  <div class="row" id="ocodes">${codes.map(c => { const st = d.outcome?.helped.includes(c) ? 1 : d.outcome?.misled.includes(c) ? 2 : 0; return `<button type="button" class="badge oc s${st}" data-c="${esc(c)}" data-s="${st}">${esc(c)}</button>`; }).join('')}</div>
  <textarea id="onote" dir="auto" placeholder="In your words: what happened?" style="margin-top:8px">${esc(d.outcome?.note || '')}</textarea>
  <div class="row" style="margin-top:6px"><label>rating <select id="orat"><option value="">—</option>${[1, 2, 3, 4, 5].map(n => `<option ${d.outcome?.rating === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label><button class="btn primary" type="submit">Record outcome</button><button class="btn" type="button" id="osnz">Not yet (7 days)</button><button class="btn" type="button" id="oback">Back</button></div></form>`;
  panel.querySelectorAll('[data-code]').forEach(x => x.onclick = () => { const i = indexOfId(x.dataset.code); if (i != null && i >= 0) select(i); });
  panel.querySelectorAll('.oc').forEach(x => x.onclick = () => { const s = (Number(x.dataset.s) + 1) % 3; x.dataset.s = s; x.className = `badge oc s${s}`; });
  const ef = $('#ef'); if (ef) ef.onsubmit = e => { e.preventDefault(); const L2 = loadLiv(); try { LV.setExpectation(L2, d.id, { result: $('#eres').value, confidence: $('#econf').value }); saveLiv(L2); toast('Forecast saved. It is scored when you record what happened.'); showDecision(d.id); } catch (err) { toast(err.message); } };
  $('#oback').onclick = () => panelLiving();
  $('#osnz').onclick = () => { const L2 = loadLiv(); LV.snooze(L2, d.id, 7); saveLiv(L2); toast('Follow-up moved a week'); panelLiving(); };
  $('#of').onsubmit = e => {
    e.preventDefault(); const res = panel.querySelector('input[name=res]:checked'); if (!res) { toast('Pick what happened: better, as-expected, worse or unknown.'); return; }
    const pick = s => [...panel.querySelectorAll('.oc')].filter(x => x.dataset.s === s).map(x => x.dataset.c);
    const L2 = loadLiv(); LV.recordOutcome(L2, d.id, { result: res.value, rating: $('#orat').value, helped: pick('1'), misled: pick('2'), note: $('#onote').value }); saveLiv(L2); livMarkCache.t = 0;
    sound(res.value === 'better' ? 'pass' : res.value === 'worse' ? 'fail' : 'select'); toast(`${d.id}: outcome recorded. It now counts as evidence on similar questions.`); livTab = 'brief'; panelLiving();
  };
}

// ---- answer engine (opt-in): OpenRouter, free models by default; every reply goes through the auditor
async function answerHere(protocol, history) {
  const E = loadEngine(); if (!E.on || !E.key) { setMode('living'); livTab = 'engine'; panelLiving(); toast('Turn on the answer engine and add your OpenRouter key first.'); return; }
  const models = E.models.split(',').map(s => s.trim()).filter(Boolean);
  const stat = $('#engstat'); const say = t => { if (stat) stat.textContent = t; };
  const call = async messages => {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', headers: { Authorization: `Bearer ${E.key}`, 'Content-Type': 'application/json', 'X-Title': 'UberMind Noetic' }, body: JSON.stringify({ models, messages, max_tokens: E.maxTokens }) });
    const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error?.message || `HTTP ${r.status}`);
    const text = j.choices?.[0]?.message?.content || ''; if (!text.trim()) throw new Error(`${j.model || 'model'} returned no text (its token budget may have gone to reasoning; raise Max tokens)`);
    return { text, model: j.model, cost: j.usage?.cost ?? null, tokens: j.usage?.total_tokens ?? null };
  };
  try {
    setCore('receiving'); say(`asking ${models[0]}…`);
    const msgs = LV.answerMessages(protocol, history); let a = await call(msgs);
    const texts = pDocs.map(([, t]) => t); let rep = auditAnswer(a.text, lastRoute, { verifyQuote: quoteVerifier(texts) }); let rounds = 0;
    if (!rep.pass) { say(`audit ${rep.score}/100 · one repair round…`); const b = await call([...msgs, { role: 'assistant', content: a.text }, { role: 'user', content: repairInstruction(rep) }]); a = { ...b, cost: (a.cost ?? 0) + (b.cost ?? 0) }; rounds = 1; }
    $('#ans').value = a.text; say(`${a.model} · ${a.tokens ?? '?'} tokens · cost $${a.cost ?? '?'} (reported by OpenRouter)${rounds ? ' · 1 repair round' : ''}`);
    runAudit(a.text, a.model);
  } catch (e) { setCore('rest'); say(`answer engine: ${e.message}`); }
}

// ---------------------------------------------------------------- boot
resize();
setLayout('orrery'); cam.fly = null; cam.dist = 215;
setMode(innerWidth <= 820 ? 'explore' : 'explore');
requestAnimationFrame(t => { bootMs = t; boot.classList.add('gone'); setTimeout(() => boot.remove(), 700); requestAnimationFrame(frame); setTimeout(startPrefetch, 1500); });
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => { /* offline install unavailable; the page still works */ });
window.NOETIC.onShard = () => { const bar = $('#shbar'); if (bar) { bar.style.width = `${(100 * shardsLoaded() / C.works.length).toFixed(1)}%`; const t = $('#shtxt'); if (t) t.textContent = `${shardsLoaded()}/${C.works.length} works loaded`; } };
// test & automation surface (read-only views of real state)
window.noetic = { living: () => loadLiv(), importChatFiles, syncWithComputer, runBenchmark, benchLast, panelLiving, showDecision, answerHere: () => answerHere(fullProtocol(), lastHistory), select, setMode, setLayout, runReason, runAudit, collide: list => collide(list), route: () => lastRoute, events: () => lastEvents, state: () => ({ selected, mode, layout: layoutName, core: core.state, level: semanticLevel(), shards: shardsLoaded(), fps, ft, dist: cam.dist }), idOf: i => rec(i).id, indexOf: indexOfId, loadAllShards, flyTo, cam };
updateLevel();
})();
