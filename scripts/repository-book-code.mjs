// Reads code and says in plain English what each function takes, gives back, refuses, uses and touches.
// Everything is read from the source every time, so the explanation cannot drift away from the code.
import path from 'node:path';

const uniq = a => [...new Set(a)];
const some = (a, n) => { const u = uniq(a); return `${u.slice(0, n).join(', ')}${u.length > n ? ` (+${u.length - n} more)` : ''}`; };
const clip = (s, n) => { s = String(s).replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s; };
const cell = s => String(s).replace(/`/g, "'");

/** Same length as the input, with the insides of strings, comments and regular expressions blanked out. */
export function mask(text) {
  const out = text.split(''); const n = text.length; const stack = []; let i = 0; let last = '';
  const blank = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== '\n') out[k] = ' '; };
  while (i < n) {
    const c = text[i], d = text[i + 1];
    if (c === '/' && d === '/') { let j = text.indexOf('\n', i); if (j < 0) j = n; blank(i, j); i = j; continue; }
    if (c === '/' && d === '*') { let j = text.indexOf('*/', i + 2); j = j < 0 ? n : j + 2; blank(i, j); i = j; continue; }
    if (c === '"' || c === "'") { let j = i + 1; while (j < n && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1; blank(i + 1, Math.min(j, n)); i = j + 1; last = c; continue; }
    if (c === '`' || (c === '}' && stack.length && stack[stack.length - 1] === 0)) {
      if (c === '}') stack.pop();
      let j = i + 1; let open = false;
      while (j < n && text[j] !== '`') { if (text[j] === '\\') { j += 2; continue; } if (text[j] === '$' && text[j + 1] === '{') { open = true; break; } j++; }
      blank(c === '}' ? i : i + 1, Math.min(j, n));
      if (open) { stack.push(0); out[j] = ' '; out[j + 1] = ' '; i = j + 2; last = '('; } else { i = j + 1; last = '`'; }
      continue;
    }
    if (c === '/') {
      const before = text.slice(Math.max(0, i - 12), i).match(/([A-Za-z_$]+)\s*$/)?.[1];
      if (!last || '(,=:[!&|?{};+-*%~^<>'.includes(last) || (before && /^(return|typeof|case|in|of|delete|void|throw|new|else|do)$/.test(before))) {
        let j = i + 1, cls = false; while (j < n && text[j] !== '\n' && (cls || text[j] !== '/')) { if (text[j] === '\\') j++; else if (text[j] === '[') cls = true; else if (text[j] === ']') cls = false; j++; }
        if (text[j] === '/') { blank(i, j + 1); i = j + 1; last = ')'; continue; }
      }
    }
    if (stack.length) { if (c === '{') stack[stack.length - 1]++; else if (c === '}') stack[stack.length - 1]--; }
    if (!/\s/.test(c)) last = c;
    i++;
  }
  return out.join('');
}
const PAIR = { '(': ')', '{': '}', '[': ']' };
export function closing(m, i) { const open = m[i], close = PAIR[open]; let d = 0; for (let k = i; k < m.length; k++) { if (m[k] === open) d++; else if (m[k] === close && --d === 0) return k; } return m.length - 1; }
function depths(m) { const d = new Int16Array(m.length + 1); let k = 0; for (let i = 0; i < m.length; i++) { if (m[i] === '}' || m[i] === ')' || m[i] === ']') k--; d[i] = k; if (m[i] === '{' || m[i] === '(' || m[i] === '[') k++; } return d; }
function splitTop(text, m, a, b) { const parts = []; let d = 0, s = a; for (let i = a; i < b; i++) { if ('({['.includes(m[i])) d++; else if (')}]'.includes(m[i])) d--; else if (m[i] === ',' && d === 0) { parts.push([s, i]); s = i + 1; } } parts.push([s, b]); return parts.filter(([x, y]) => text.slice(x, y).trim()); }

function parameters(text, m, a, b) {
  return splitTop(text, m, a, b).map(([x, y]) => {
    while (/\s/.test(text[x])) x++;
    if (m[x] === '{') { const e = closing(m, x); return `{ ${splitTop(text, m, x + 1, e).map(([p, q]) => text.slice(p, q).trim().split(/[:=\s]/)[0]).filter(Boolean).slice(0, 14).join(', ')} }`; }
    if (m[x] === '[') return '[…]';
    return text.slice(x, y).trim().split(/[=:\s]/)[0];
  }).join(', ');
}
function commentAbove(text, at) {
  let s = text.lastIndexOf('\n', at - 1); const lines = [];
  if (s < 0) return '';
  let block = false;
  while (s > 0) {
    const p = text.lastIndexOf('\n', s - 1); const l = text.slice(p + 1, s).trim();
    if (block) { lines.unshift(l); if (l.startsWith('/*')) break; } else if (l.startsWith('//')) lines.unshift(l); else if (l.endsWith('*/')) { lines.unshift(l); if (l.startsWith('/*')) break; block = true; } else break;
    if (p < 0) break; s = p;
  }
  const t = lines.map(l => l.replace(/^\/\*\*?|\*\/$|^\*\s?|^\/\/+\s?/g, '').trim()).filter(l => !/^(eslint|@ts-|prettier|[-=─]{3,})/.test(l)).join(' ').replace(/[-=─]{3,}/g, '').trim();
  return /^#!|^GENERATED|copyright|license/i.test(t) ? '' : t;
}
const VERB = { compile: 'Builds', build: 'Builds', create: 'Creates', make: 'Makes', evaluate: 'Judges', assess: 'Judges', adjudicate: 'Decides', normalize: 'Cleans and checks', normalise: 'Cleans and checks', validate: 'Checks', verify: 'Checks', assert: 'Insists on', check: 'Checks', inspect: 'Looks at', plan: 'Plans', load: 'Loads', read: 'Reads', fetch: 'Fetches', save: 'Saves', write: 'Writes', persist: 'Saves', classify: 'Sorts into a class:', score: 'Scores', rank: 'Ranks', select: 'Picks', choose: 'Picks', pick: 'Picks', resolve: 'Works out', derive: 'Works out', compute: 'Works out', calculate: 'Works out', estimate: 'Estimates', run: 'Runs', execute: 'Runs', handle: 'Handles', is: 'Tells whether it is', has: 'Tells whether it has', can: 'Tells whether it can', should: 'Tells whether it should', get: 'Gets', find: 'Finds', parse: 'Parses', render: 'Renders', format: 'Formats', apply: 'Applies', record: 'Records', append: 'Adds', add: 'Adds', summarize: 'Sums up', summarise: 'Sums up', reconcile: 'Reconciles', register: 'Registers', settle: 'Settles', detect: 'Detects', admit: 'Decides whether to admit', revoke: 'Revokes', dispatch: 'Sends out', prepare: 'Prepares', extract: 'Extracts', generate: 'Generates', dedupe: 'Removes duplicates from', compare: 'Compares', merge: 'Merges', close: 'Closes', start: 'Starts', simulate: 'Simulates', seal: 'Seals', encrypt: 'Encrypts', decrypt: 'Decrypts', observe: 'Observes', bind: 'Binds', allocate: 'Allocates', reserve: 'Reserves', attach: 'Attaches', convert: 'Converts', poll: 'Polls', wait: 'Waits for', retry: 'Retries', recover: 'Recovers', restore: 'Restores', ingest: 'Takes in', enqueue: 'Queues', propose: 'Proposes', promote: 'Promotes', require: 'Requires' };
export const words = name => name.replace(/^_+/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase().trim();
export function phrase(name) { const w = words(name).split(' '); const v = VERB[w[0]]; if (!v) return ''; return w.length > 1 ? `${v} ${w.slice(1).join(' ')}.` : ''; }

const HEADERISH = /^(content|user|cache|accept|x|application|text|utf|if|set|list|no|same|max|strict|access|www|in)-|^(node|https?)-|-(type|agent|control|length|encoding|store|origin)$/;
const collect = (re, s, g = 1) => [...s.matchAll(re)].map(x => x[g]);
function facts(text, m, a, b, imports, locals, self) {
  const t = text.slice(a, b), k = m.slice(a, b); const f = {};
  const near = []; for (const x of t.matchAll(/(['"`])([a-z][a-z0-9]*(?:[-_:][a-z0-9]+){1,10})\1/g)) if (/reason|fail|refus|den(y|ied)|block|error|push|throw|missing|requir|invalid|hold|reject/i.test(t.slice(Math.max(0, x.index - 90), x.index)) && !HEADERISH.test(x[2])) near.push(x[2]);
  f.no = uniq([...near, ...collect(/throw\s+new\s+\w*Error\(\s*['"`]([^'"`$]{4,90})/g, t).map(s => s.trim())]);
  f.states = uniq(collect(/(?:status|decision|state|verdict|disposition|outcome|stage|action|classification|tier)\s*[:=]\s*[^,;\n]{0,80}?['"]([A-Z][A-Z0-9_]{2,60})['"]/g, t).concat(collect(/[?:]\s*['"]([A-Z][A-Z0-9]*_[A-Z0-9_]{2,60})['"]/g, t), collect(/return\s+['"]([A-Z][A-Z0-9_]{2,60})['"]/g, t), collect(/\b(?:fail|refuse|reject|block|blocked|deny|hold|refusal)\(\s*['"]([A-Z][A-Z0-9_]{3,60})['"]/g, t)));
  let ret = null; for (const x of k.matchAll(/\breturn\s*\(?\s*\{/g)) ret = x.index + x[0].length - 1;
  if (ret != null) f.keys = splitTop(t, k, ret + 1, closing(k, ret)).map(([p, q]) => t.slice(p, q).trim()).filter(s => !s.startsWith('...')).map(s => s.match(/^['"]?([\w$]+)/)?.[1]).filter(Boolean);
  f.uses = [...imports].filter(([nm]) => new RegExp(`(?<![\\w$.])${nm.replace(/\$/g, '\\$')}\\s*[(.]`).test(k)).map(([nm, from]) => [nm, from]);
  f.helpers = locals.filter(nm => nm !== self && new RegExp(`(?<![\\w$.])${nm.replace(/\$/g, '\\$')}\\s*\\(`).test(k));
  const touch = [];
  if (/\bfetch(Impl|Fn)?\s*\(|https?\.request\s*\(/.test(k)) touch.push('the network');
  if (/(tls|net)\.connect\s*\(|sendMail\s*\(|\.sendEmail\s*\(/.test(k)) touch.push('a mail server or socket');
  const ops = uniq(collect(/\b(?:store|repository|db)\.(\w+)\s*\(/g, k)); if (ops.length || /\.query\s*\(/.test(k)) touch.push(`the database${ops.length ? ` (${some(ops, 5)})` : ''}`);
  if (/\b(writeFile|appendFile|rename|unlink|mkdir|rm|copyFile|createWriteStream)(Sync)?\s*\(/.test(k)) touch.push('files (writes)'); else if (/\b(readFile|readdir|createReadStream)(Sync)?\s*\(/.test(k)) touch.push('files (reads)');
  if (/\b(spawn|execFile|fork)(Sync)?\s*\(/.test(k)) touch.push('another program');
  const env = uniq(collect(/\benv\.([A-Z][A-Z0-9_]{2,})/g, k)); if (env.length) touch.push(`settings (${some(env, 5)})`);
  f.touch = touch; return f;
}
function sentence(f) {
  const s = [];
  if (f.states.length) s.push(`_Answers:_ ${some(f.states, 7)}.`); else if (f.keys?.length) s.push(`_Gives back:_ ${some(f.keys, 9)}.`);
  if (f.no.length) s.push(`_Reason codes and errors:_ ${some(f.no.map(x => clip(x, 80)), 7)}.`);
  if (f.uses.length) s.push(`_Uses:_ ${some(f.uses.map(([n]) => n), 7)}.`);
  if (f.touch.length) s.push(`_Touches:_ ${f.touch.join('; ')}.`);
  return cell(s.join(' '));
}
/** Nothing else to say about it: show the code itself when it is short, or say how long it is. */
function plain(text, f) { const body = text.slice(f.a, f.b + 1).replace(/^\{\s*(return\s+)?|\s*;?\s*\}$/g, '').replace(/\s+/g, ' ').trim(); const w = words(f.name); return body.length <= 170 && !body.includes('`') ? `In code: \`${body}\`` : `${w[0].toUpperCase()}${w.slice(1)} (${text.slice(f.a, f.b).split('\n').length === 1 ? 'one long line' : `${text.slice(f.a, f.b).split('\n').length} lines`}, pure calculation).`; }
function valueOf(text, m, a) {
  while (/\s/.test(text[a])) a++;
  const fz = m.slice(a).match(/^Object\.freeze\s*\(\s*(?:new\s+Set\s*\(\s*)?|^new\s+(?:Set|Map)\s*\(\s*/); if (fz) a += fz[0].length;
  const c = m[a];
  if (c === '"' || c === "'" || c === '`') { const e = text.indexOf(c, a + 1); return `= "${clip(text.slice(a + 1, e), 110)}"`; }
  if (/[\d-]/.test(c)) return `= ${clip(text.slice(a, a + 60).match(/^[^;,\n]+/)?.[0] ?? '', 50)}`;
  if (c === '[') { const e = closing(m, a); const items = splitTop(text, m, a + 1, e); const strs = items.map(([x, y]) => text.slice(x, y).trim().match(/^['"`]([^'"`]+)['"`]$/)?.[1]); if (strs.every(Boolean) && strs.length) return `is a list: ${some(strs, 14)}`; const ids = items.map(([x, y]) => text.slice(x, y).match(/\b(?:id|name|key|code)\s*:\s*['"`]([^'"`]+)/)?.[1]).filter(Boolean); return `is a list of ${items.length}${ids.length ? `: ${some(ids, 10)}` : ''}`; }
  if (c === '{') { const e = closing(m, a); return `is a table: ${some(splitTop(text, m, a + 1, e).map(([x, y]) => text.slice(x, y).trim().match(/^(?:'([^']+)'|"([^"]+)"|([\w$]+))/)?.slice(1).find(Boolean)).filter(Boolean), 14)}`; }
  return 'is worked out when the module loads';
}

function javascript(file, text) {
  const m = mask(text), d = depths(m); const line = i => { let k = 1; for (let j = text.indexOf('\n'); j >= 0 && j < i; j = text.indexOf('\n', j + 1)) k++; return k; };
  const imports = []; for (const x of m.matchAll(/\bimport\s+([^;]*?)\bfrom\s*['"]/g)) { const q = x.index + x[0].length; const from = text.slice(q, text.indexOf(text[q - 1], q)); const c = x[1]; for (const nm of (c.match(/\{([^}]*)\}/)?.[1] ?? '').split(',')) { const w = nm.trim().split(/\s+as\s+/).pop(); if (w) imports.push([w, from]); } const def = c.replace(/\{[^}]*\}/, '').replace(/\*\s+as\s+/, '').split(',').map(s => s.trim()).filter(Boolean); for (const w of def) imports.push([w, from]); }
  const own = imports.filter(([, f]) => f.startsWith('.')); const packs = uniq(imports.filter(([, f]) => !f.startsWith('.') && !f.startsWith('node:')).map(([, f]) => f));
  const found = [];
  for (const x of m.matchAll(/(?<![\w$.])(export\s+)?(default\s+)?(async\s+)?function\s*\*?\s*([\w$]*)\s*\(/g)) { if (d[x.index] !== 0) continue; const p = x.index + x[0].length - 1, e = closing(m, p); const b = m.indexOf('{', e); if (b < 0) continue; found.push({ kind: 'function', name: x[4] || 'default', exported: !!x[1], at: x.index, params: parameters(text, m, p + 1, e), a: b, b: closing(m, b) }); }
  for (const x of m.matchAll(/(?<![\w$.])(export\s+)?(?:const|let|var)\s+([\w$]+)\s*=\s*/g)) {
    if (d[x.index] !== 0) continue; let p = x.index + x[0].length; const as = m.slice(p).match(/^async\s*/); if (as) p += as[0].length;
    let e = -1, params = '';
    if (m[p] === '(') { const q = closing(m, p); if (/^\s*=>/.test(m.slice(q + 1, q + 12))) { params = parameters(text, m, p + 1, q); e = m.indexOf('=>', q) + 2; } } else { const w = m.slice(p, p + 80).match(/^([\w$]+)\s*=>/); if (w) { params = w[1]; e = p + w[0].length; } else { const g = m.slice(p, p + 40).match(/^function\s*\w*\s*\(/); if (g) { const o = p + g[0].length - 1, q = closing(m, o); params = parameters(text, m, o + 1, q); e = q + 1; } } }
    if (e >= 0) { while (/\s/.test(m[e])) e++; let b; if (m[e] === '{') b = closing(m, e); else { b = e; while (b < m.length && !(d[b] === 0 && (m[b] === ';' || (m[b] === '\n' && !/^\s*[.?:&|+)]/.test(m.slice(b + 1, b + 30)))))) b++; } found.push({ kind: 'function', name: x[2], exported: !!x[1], at: x.index, params, a: e, b }); } else if (x[1]) found.push({ kind: 'value', name: x[2], exported: true, at: x.index, value: valueOf(text, m, p) });
  }
  for (const x of m.matchAll(/(?<![\w$.])(export\s+)?(?:default\s+)?class\s+([\w$]+)[^{]*\{/g)) {
    if (d[x.index] !== 0) continue; const o = x.index + x[0].length - 1, e = closing(m, o); const c = { kind: 'class', name: x[2], exported: !!x[1], at: x.index, methods: [] };
    for (const y of m.slice(o + 1, e).matchAll(/(?:^|[\n;}])\s*(?:static\s+)?(?:async\s+)?\*?\s*(#?[\w$]+)\s*\(/g)) { const at = o + 1 + y.index + y[0].length - 1; if (d[at] !== 1 || /^(if|for|while|switch|catch|return)$/.test(y[1])) continue; const q = closing(m, at); if (!/^\s*\{/.test(m.slice(q + 1, q + 20))) continue; const b = m.indexOf('{', q); c.methods.push({ name: y[1], params: parameters(text, m, at + 1, q), at: o + 1 + y.index + y[0].search(/[#\w$]/), a: b, b: closing(m, b) }); }
    found.push(c);
  }
  found.sort((a, b) => a.at - b.at);
  const named = m.match(/(?<![\w$.])export\s*\{([^}]*)\}\s*;?(?!\s*from)/g) ?? []; const listed = new Set(named.flatMap(s => s.replace(/export\s*\{|\}.*/g, '').split(',').map(w => w.trim().split(/\s+as\s+/)[0])));
  const locals = found.filter(f => f.kind === 'function').map(f => f.name);
  const L = []; const inner = [];
  for (const f of found) {
    const pub = f.exported || listed.has(f.name); const note = clip(commentAbove(text, f.at), 420);
    if (f.kind === 'value') { L.push(`- \`${f.name}\` (line ${line(f.at)}) ${cell(f.value)}.${note ? ` ${cell(note)}` : ''}`); continue; }
    if (f.kind === 'class') { L.push(`- \`class ${f.name}\` (line ${line(f.at)}): ${note || `${f.methods.length} methods.`}`); for (const g of f.methods) { if (g.name === 'constructor') continue; const k = facts(text, m, g.a, g.b, own, [], g.name); L.push(`  - \`${g.name}(${clip(g.params, 90)})\` ${cell(clip(commentAbove(text, g.at), 240)) || phrase(g.name)} ${sentence(k)}`.trimEnd()); } continue; }
    const k = facts(text, m, f.a, f.b, own, locals, f.name);
    for (const h of k.helpers) { const g = found.find(x => x.name === h && x.kind === 'function' && !x.exported); if (g) k.no = uniq([...k.no, ...facts(text, m, g.a, g.b, [], [], h).no]); }
    if (pub) { const said = sentence(k), body = plain(text, f); L.push(`- \`${f.name}(${clip(f.params, 150)})\` (line ${line(f.at)}): ${note || said ? `${cell(note) || phrase(f.name)} ${said}`.trim() : body.startsWith('In code') ? `${phrase(f.name)} ${body}`.trim() : phrase(f.name) || body}`); }
    else inner.push(note ? `\`${f.name}\` (${cell(clip(note, 130))})` : `\`${f.name}\``);
  }
  const re = [...m.matchAll(/(?<![\w$.])export\s*(\*(?:\s+as\s+\w+)?|\{[^}]*\})\s*from\s*['"]/g)].map(x => { const q = x.index + x[0].length; return `${x[1].replace(/\s+/g, ' ')} from \`${text.slice(q, text.indexOf(text[q - 1], q))}\``; });
  if (re.length) L.push(`- Passes on: ${some(re, 8)}.`);
  if (inner.length) L.push(`- Inner helpers: ${some(inner, 16)}.`);
  const run = !found.some(f => f.exported) && !listed.size ? facts(text, m, 0, text.length, own, [], '') : null;
  if (run) { const args = uniq([...text.matchAll(/['"`](--[a-z][\w-]+)/g)].map(x => x[1])); L.unshift(`- When run: ${`${args.length ? `accepts ${some(args.map(a => `\`${a}\``), 10)}. ` : ''}${sentence(run)}`.trim() || 'plain script.'}`); }
  const head = clip(text.replace(/^#!.*\n/, '').match(/^\s*((?:\/\/[^\n]*\n)+|\/\*[\s\S]*?\*\/)/)?.[1]?.replace(/^\s*(\/\/+|\/\*\*?|\*\/|\*)\s?/gm, '').replace(/\*\//g, '') ?? '', 700);
  return { head, lines: L, packs };
}

function python(text) {
  const L = []; const head = clip(text.replace(/^#!.*\n/, '').match(/^\s*(?:from __future__[^\n]*\n\s*)?[rRuU]?("""|''')([\s\S]*?)\1/)?.[2] ?? text.match(/^\s*((?:#(?!!)[^\n]*\n)+)/)?.[1]?.replace(/^#\s?/gm, '') ?? '', 700);
  for (const x of text.matchAll(/^([ \t]*)(?:async\s+)?(def|class)\s+(\w+)\s*(\(([\s\S]*?)\))?[^:\n]*:[^\n]*\n(\s*[rRuU]?("""|''')([\s\S]*?)\7)?/gm)) {
    if (x[1].length > 4 || (x[3].startsWith('__') && x[3] !== '__init__') || x[3] === '__init__') continue; const n = text.slice(0, x.index).split('\n').length;
    const args = x[2] === 'def' ? `(${clip((x[5] ?? '').split(',').map(a => a.trim().split(/[:=]/)[0].trim()).filter(a => a && a !== 'self' && a !== 'cls').join(', '), 110)})` : '';
    L.push(`${x[1] ? '  ' : ''}- \`${x[2] === 'class' ? 'class ' : ''}${x[3]}${args}\` (line ${n + (text[x.index] === '\n' ? 1 : 0)}): ${cell(clip(x[8]?.trim() || phrase(x[3].replace(/_(\w)/g, (_, c) => c.toUpperCase())) || words(x[3]), 260))}`);
  }
  if (!L.length || /^if __name__/m.test(text)) { const args = uniq([...text.matchAll(/add_argument\(\s*['"]([\w-]+)/g)].map(x => x[1])), libs = uniq([...text.matchAll(/^(?:import|from)\s+(\w+)/gm)].map(x => x[1])).filter(x => !/^(__future__|os|sys|re|json|typing|pathlib|time|math|dataclasses)$/.test(x)); L.unshift(`- When run:${args.length ? ` accepts ${some(args, 10)}.` : ''}${libs.length ? ` Uses ${some(libs, 8)}.` : ''}${!args.length && !libs.length ? ' plain script.' : ''}`); }
  return { head, lines: L, packs: [] };
}
function jvm(file, text) {
  const kt = file.endsWith('.kt'); const L = []; const m = mask(text);
  const re = kt ? /^([ \t]*)((?:(?:private|internal|public|override|suspend|inline|open|abstract|operator|data|sealed|enum|companion)\s+)*)(fun|class|object|interface)\s+(?:<[^>]*>\s*)?(?:[\w<>?.]+\.)?(\w+)\s*(\()?/gm : /^([ \t]*)((?:(?:public|private|protected|static|final|abstract|synchronized|native)\s+)+)(class|interface|enum|record|(?:<[^>]*>\s*)?[\w<>[\],.? ]+?)\s+(\w+)\s*(\()?/gm;
  for (const x of m.matchAll(re)) {
    const isType = /^(class|object|interface|enum|record)$/.test(x[3].trim()); if (!isType && !x[5]) continue; if (x[1].length > 8 || /\bprivate\b/.test(x[2])) continue;
    let args = ''; if (x[5]) { const p = x.index + x[0].length - 1; args = splitTop(text, m, p + 1, closing(m, p)).map(([a, b]) => { const s = text.slice(a, b).trim(); return kt ? s.replace(/^(val|var|private|vararg)\s+/g, '').split(':')[0].trim() : s.split(/\s+/).pop(); }).join(', '); }
    const n = text.slice(0, x.index).split('\n').length; const note = commentAbove(text, x.index + x[0].search(/\S/));
    L.push(`${x[1] && !isType ? '  ' : ''}- \`${isType ? `${x[3].trim()} ` : ''}${x[4]}${isType && !args ? '' : `(${clip(args, 110)})`}\` (line ${n}): ${cell(clip(note || phrase(x[4]) || words(x[4]), 240))}`);
  }
  return { head: '', lines: L, packs: [] };
}
function sql(text) { const L = []; for (const x of text.matchAll(/create\s+(?:or\s+replace\s+)?(table|index|unique index|function|trigger|view|type|schema)\s+(?:if\s+not\s+exists\s+)?([\w."]+)\s*(\(([\s\S]*?)\n\s*\))?/gi)) { const cols = x[1].toLowerCase() === 'table' && x[4] ? x[4].split('\n').map(l => l.trim().match(/^"?([a-z_][\w]*)"?\s+\w/i)?.[1]).filter(c => c && !/^(primary|unique|check|constraint|foreign)$/i.test(c)) : []; if (/index/i.test(x[1])) continue; L.push(`- Creates ${x[1].toLowerCase()} \`${x[2]}\`${cols.length ? ` with ${some(cols, 16)}` : ''}.`); } for (const x of text.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?([\w."]+)\s+add\s+column\s+(?:if\s+not\s+exists\s+)?(\w+)/gi)) L.push(`- Adds column \`${x[2]}\` to \`${x[1]}\`.`); return { head: clip([...text.matchAll(/^--\s?(.*)$/gm)].slice(0, 6).map(x => x[1]).join(' '), 400), lines: uniq(L), packs: [] }; }
function shell(text) {
  const code = text.replace(/^\s*#.*$/gm, ''); const tools = uniq([...code.matchAll(/(?:^|[;&|(]|\bsudo|\bexec|\bthen|\bdo)\s*(docker|podman|systemctl|curl|wget|git|node|npm|python3?|psql|apt-get|pkg|adb|gradle|\.\/gradlew|cmake|make|javac|java|kotlinc|aapt2?|zipalign|apksigner|clang\+?\+?|ssh|scp|rsync|openssl|wg|ufw|tar|kill|pkill|nohup|termux-[\w-]+)\b/gm)].map(x => x[1]));
  const need = uniq([...code.matchAll(/\$\{([A-Z][A-Z0-9_]+):?\?/g)].map(x => x[1])), opt = uniq([...code.matchAll(/\$\{([A-Z][A-Z0-9_]+):?-/g)].map(x => x[1]));
  const L = [...text.matchAll(/^(?:function\s+)?(\w+)\s*\(\)\s*\{/gm)].map(x => `- \`${x[1]}\`: shell function.`);
  if (tools.length || need.length || opt.length) L.unshift(`- When run:${tools.length ? ` uses ${some(tools, 10)}.` : ''}${need.length ? ` Must be given ${some(need, 8)}.` : ''}${opt.length ? ` Can be changed with ${some(opt, 8)}.` : ''}`);
  if (!L.length) L.push(`- When run: ${code.split('\n').filter(l => l.trim()).length} simple shell lines.`);
  return { head: clip(text.replace(/^#!.*\n/, '').match(/^\s*((?:#[^\n]*\n)+)/)?.[1]?.replace(/^#\s?/gm, '') ?? '', 500), lines: L, packs: [] };
}
function workflow(text) { const on = text.match(/^on:\s*([\s\S]*?)^\w/m)?.[1] ?? ''; const when = uniq([...on.matchAll(/\b(push|pull_request(?:_target)?|schedule|workflow_dispatch|workflow_run|workflow_call|issues|issue_comment|repository_dispatch)\b/g)].map(x => x[1])); const cron = [...text.matchAll(/cron:\s*['"]([^'"]+)/g)].map(x => x[1]); const runs = [...text.matchAll(/(?:run:\s*|&&\s*|^\s+)((?:npm run|npm ci|node|python3?)\s[^\n|]{3,80})/gm)].map(x => x[1].trim()); return { head: '', lines: [when.length || cron.length ? `- Starts on: ${some(when, 6)}${cron.length ? ` (timetable ${cron.join('; ')})` : ''}.` : null, runs.length ? `- Runs: ${some(runs.map(r => `\`${cell(clip(r, 80))}\``), 6)}.` : null].filter(Boolean), packs: [] }; }

/** head: the author's own opening note. lines: one bullet per function, class or value. */
export function explain(file, text) {
  if (/\.min\.\w+$/.test(file)) return { head: '', lines: [], packs: [] };
  if (/\.(mjs|js|cjs|ts|tsx)$/.test(file)) return javascript(file, text);
  if (/\.py$/.test(file)) return python(text);
  if (/\.(java|kt)$/.test(file)) return jvm(file, text);
  if (/\.sql$/.test(file)) return sql(text);
  if (/\.sh$/.test(file)) return shell(text);
  if (/^\.github\/workflows\//.test(file)) return workflow(text);
  if (/\.(cpp|cc|h)$/.test(file)) { const m = mask(text); return { head: clip(commentAbove(`${text.match(/^\s*(\/\/[^\n]*\n)+/)?.[0] ?? ''}\n`, (text.match(/^\s*(\/\/[^\n]*\n)+/)?.[0] ?? '').length), 400), lines: [...m.matchAll(/^[\w:*&<>~ ,]+?[\s*&]([\w:~]+)\s*\([^;{}]*\)\s*(?:const\s*)?\{/gm)].filter(x => !/^(if|for|while|switch|else)$/.test(x[1])).map(x => `- \`${x[1]}\` (line ${text.slice(0, x.index).split('\n').length}): ${cell(clip(commentAbove(text, x.index), 220)) || words(x[1])}`), packs: [] }; }
  return { head: '', lines: [], packs: [] };
}

/** The names of the tests in a file: the clearest list of promises the code keeps. */
export function testTitles(file, text) {
  if (/\.py$/.test(file)) return [...text.matchAll(/^\s*(?:async\s+)?def\s+test_(\w+)/gm)].map(x => x[1].replaceAll('_', ' '));
  if (/\.(java|kt)$/.test(file)) return [...text.matchAll(/@Test[\s\S]{0,120}?(?:fun\s+(?:`([^`]+)`|(\w+))|void\s+(\w+))\s*\(/g)].map(x => x[1] ?? words(x[2] ?? x[3]));
  return [...text.matchAll(/(?<![\w$.])(?:test|it)(?:\.\w+)?\(\s*(['"`])((?:\\.|(?!\1)[^\\\n])+)\1/g)].map(x => x[2].replace(/\\(['"`])/g, '$1'));
}
