#!/usr/bin/env node
// One search over the whole repository: the book, files, code symbols, unmerged branches, pull requests, issues.
// Files are read live from the working tree, so results never depend on a stale index page.
//
//   npm run repo:find -- payment link           all words must match; falls back to any word
//   npm run repo:find -- --limit 30 uberwarm    more rows per section
//   npm run repo:find -- --json jarvis          machine output
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildIndex, PROJECTS } from './repository-index.mjs';
import { extractSymbols } from './repository-index-specialized.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const norm = s => String(s ?? '').toLowerCase();
const FROZEN = /^(docs\/forensics|artifacts\/recovery|historical-archive|docs\/history|docs\/archive)\//;

// fields: [[text, weight], ...]. Every term must appear somewhere; the best field per term scores.
export function score(terms, fields) {
  let total = 0;
  for (const t of terms) {
    let best = 0;
    for (const [text, weight] of fields) { const i = norm(text).indexOf(t); if (i >= 0) best = Math.max(best, weight * (i === 0 || /[^a-z0-9]/.test(norm(text)[i - 1]) ? 1.5 : 1)); }
    if (!best) return 0;
    total += best;
  }
  return total;
}
export function search(terms, sources) {
  const here = new Set(sources.files.map(f => f.path));
  const rank = (rows, fields) => rows.map(r => ({ r, s: score(terms, fields(r)) })).filter(x => x.s).sort((a, b) => b.s - a.s || norm(b.r.d ?? b.r.c ?? b.r.date).localeCompare(norm(a.r.d ?? a.r.c ?? a.r.date)) || String(a.r.path ?? a.r.p ?? a.r.b ?? a.r.n).localeCompare(String(b.r.path ?? b.r.p ?? b.r.b ?? b.r.n)));
  const title = Object.fromEntries(PROJECTS.map(p => [p[0], p[1]]));
  return {
    projects: rank([...PROJECTS.map(p => ({ id: p[0], title: p[1], what: p[2], page: `book/${p[0]}/README.md` })), ...sources.branchProjects.filter(p => !p.chapter).map(p => ({ id: p.id, title: p.title, what: p.what, page: `branch ${p.branch}${p.start ? ` : ${p.start}` : ''}` }))], r => [[r.id, 6], [r.title, 6], [r.what, 3]]),
    files: rank(sources.files, r => { const k = FROZEN.test(r.path) ? 0.3 : 1; return [[path.posix.basename(r.path), 6 * k], [r.path, 4 * k], [r.what, 3 * k], [r.title, 3 * k], [r.use, 2 * k], [(r.projects ?? []).map(p => `${p} ${title[p]}`).join(' '), 1.5 * k], [r.symbols, 2.5 * k]]; }),
    branchFiles: rank(sources.branchFiles.filter(f => !here.has(f.p)), r => [[path.posix.basename(r.p), 5], [r.p, 4], [r.what, 3], [r.project, 2]]),
    branches: rank(sources.branches, r => [[r.b, 4], [r.s, 3], [r.dirs.join(' '), 1]]),
    pulls: rank(sources.pulls, r => [[`#${r.n}`, 9], [r.t, 4], [r.h, 2]]),
    issues: rank(sources.issues, r => [[`#${r.n}`, 9], [r.t, 4]])
  };
}
export function loadSources(root = ROOT) {
  const jsonl = f => { const p = path.join(root, 'artifacts/repository-index', f); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []; };
  const files = buildIndex(root).files;
  for (const f of files) if (/^(src|scripts|api|services|actors)\/.*\.mjs$|^[^/]+\.mjs$/.test(f.path)) f.symbols = extractSymbols(fs.readFileSync(path.join(root, f.path), 'utf8')).map(s => s.name).join(' ');
  return { files, branchProjects: JSON.parse(fs.readFileSync(path.join(root, 'config/repository-branch-projects.json'), 'utf8')).projects, branchFiles: jsonl('branch-only-files.jsonl'), branches: jsonl('branches.jsonl'), pulls: jsonl('pulls.jsonl'), issues: jsonl('issues.jsonl') };
}
// The book, cut into sections: one per chapter explanation, one per explained file, one per heading of the opening pages.
export function bookSections(root = ROOT) {
  const out = []; const dir = path.join(root, 'book'); if (!fs.existsSync(dir)) return out;
  const pages = fs.readdirSync(dir, { recursive: true }).map(f => `book/${String(f).split(path.sep).join('/')}`).filter(f => f.endsWith('.md') && f !== 'book/ONE-FILE.md').sort();
  for (const page of pages) {
    const text = fs.readFileSync(path.join(root, page), 'utf8');
    if (page.endsWith('/README.md')) { const top = text.split('<!-- Everything below')[0]; out.push({ kind: 'chapter', page, title: top.match(/^# (.*)$/m)?.[1] ?? page, text: top }); continue; }
    for (const part of text.split(/^## /m).slice(1)) { const head = part.split('\n')[0]; const file = head.match(/^\[`([^`]+)`\]/)?.[1]; out.push({ kind: file ? 'file' : page.endsWith('/deep.md') ? 'deep' : 'page', page, title: file ?? head, file, text: part }); }
    if (/\/(papers|data|history)-/.test(page)) for (const m of text.matchAll(/^- \[`([^`]+)`\]/gm)) out.push({ kind: 'listed', page, title: m[1], file: m[1], text: '' });
  }
  return out;
}
export function searchBook(terms, sections) {
  const weight = { chapter: 3, page: 2, deep: 1.5, file: 1 }; // overview pages first, the deep pages right after
  return sections.filter(s => weight[s.kind]).map(s => ({ r: s, s: score(terms, [[s.title, 5], [s.text, 2]]) * weight[s.kind] })).filter(x => x.s).sort((a, b) => b.s - a.s || a.r.page.localeCompare(b.r.page) || a.r.title.localeCompare(b.r.title));
}
// Files whose text holds every word, for terms no description mentions. Frozen exports are skipped.
export function textMatches(terms, root = ROOT) {
  try {
    const out = execFileSync('git', ['grep', '-I', '-i', '-l', '-F', '--untracked', '--all-match', ...terms.flatMap(t => ['-e', t]), '--', '.', ':!docs/forensics', ':!artifacts/recovery', ':!docs/index', ':!book', ':!BOOK.md', ':!artifacts/repository-index', ':!REPOSITORY_INDEX.md'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] });
    return out.split('\n').filter(Boolean);
  } catch { return []; }
}
function newBranches(known) {
  try {
    const refs = execFileSync('git', ['for-each-ref', '--format=%(refname:strip=3) %(objectname:short=12)', 'refs/remotes/origin'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n').map(l => l.split(' ')).filter(([b]) => b && b !== 'HEAD' && b !== 'main');
    const seen = new Map(known.map(b => [b.b, b.sha])); return refs.filter(([b, sha]) => seen.get(b) !== sha).length;
  } catch { return 0; }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2); let limit = 12, json = false; const words = [];
  for (let i = 0; i < args.length; i++) { if (args[i] === '--limit') limit = Math.max(1, Number(args[++i]) || limit); else if (args[i] === '--json') json = true; else words.push(...args[i].split(/\s+/)); }
  const terms = words.map(norm).filter(Boolean);
  if (!terms.length) { console.error('Usage: npm run repo:find -- <words> [--limit N] [--json]'); process.exit(2); }
  const src = loadSources(); let res = search(terms, src);
  const sections = bookSections(), pageOf = new Map(); for (const x of sections) if (x.file && !pageOf.has(x.file)) pageOf.set(x.file, x.page);
  const inBook = searchBook(terms, sections);
  const listed = new Set(res.files.map(x => x.r.path));
  const text = textMatches(terms).filter(f => !listed.has(f));
  let loose = false;
  if (terms.length > 1 && !text.length && !inBook.length && !Object.values(res).some(v => v.length)) {
    loose = true; res = Object.fromEntries(Object.entries(res).map(([k]) => [k, []]));
    for (const t of terms) for (const [k, v] of Object.entries(search([t], src))) for (const x of v) { const id = JSON.stringify([x.r.path ?? x.r.p ?? x.r.b ?? x.r.n ?? x.r.id]); const cur = res[k].find(y => y.id === id); if (cur) cur.s += x.s + 5; else res[k].push({ ...x, id }); }
    for (const v of Object.values(res)) v.sort((a, b) => b.s - a.s);
  }
  if (json) { console.log(JSON.stringify({ match: loose ? 'any word' : 'all words', book: { total: inBook.length, rows: inBook.slice(0, limit).map(x => ({ page: x.r.page, title: x.r.title })) }, text: { total: text.length, rows: text.slice(0, limit) }, ...Object.fromEntries(Object.entries(res).map(([k, v]) => [k, { total: v.length, rows: v.slice(0, limit).map(x => { const { symbols, mentions, ...r } = x.r; return r; }) }])) }, null, 1)); process.exit(0); }
  const cut = (s, n = 170) => { s = String(s ?? '').replace(/\s+/g, ' '); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const section = (name, rows, show) => { if (!rows.length) return; console.log(`\n${name} (${rows.length})`); for (const { r } of rows.slice(0, limit)) console.log(`  ${show(r)}`); if (rows.length > limit) console.log(`  … ${rows.length - limit} more; use --limit`); };
  if (loose) console.log('Nothing holds every word. Showing matches for any word.');
  const said = r => { const lines = r.text.split('\n').map(l => l.replace(/^[-*>#\s]+/, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')).filter(l => l && !l.startsWith('**State')); return cut(lines.map(l => [terms.filter(t => norm(l).includes(t)).length, l]).sort((a, b) => b[0] - a[0])[0]?.[1], 210); };
  section('IN THE BOOK', inBook, r => `${r.page} — ${r.title}\n      ${said(r)}`);
  section('PROJECTS', res.projects, r => `${r.title} — ${cut(r.what, 120)}\n      ${r.page}`);
  section('FILES HERE', res.files, r => { const hit = (r.symbols ?? '').split(' ').filter(s => terms.some(t => norm(s).includes(t))).slice(0, 4); return `${r.path}${r.what || r.title ? ` — ${cut(r.what || r.title)}` : ''}${hit.length ? ` [exports ${hit.join(', ')}]` : ''}${pageOf.has(r.path) ? `\n      explained in ${pageOf.get(r.path)}` : ''}`; });
  section('FILES HERE THAT MENTION IT IN THEIR TEXT', text.map(r => ({ r })), r => r);
  section('FILES ONLY ON A BRANCH', res.branchFiles, r => `${r.p}${r.what ? ` — ${cut(r.what, 110)}` : ''}\n      git show origin/${r.b}:${r.files ? `<path>  (${r.files} files)` : r.p}`);
  section('BRANCHES', res.branches, r => `${r.d} ${r.b} — ${cut(r.s, 100)}${r.only + r.changed ? ` [${r.only} new, ${r.changed} changed vs main]` : ' [all in main]'}`);
  section('PULL REQUESTS', res.pulls, r => `#${r.n} ${r.s} ${r.c} — ${cut(r.t, 130)}`);
  section('ISSUES', res.issues, r => `#${r.n} ${r.s} ${r.c} — ${cut(r.t, 130)}`);
  if (!text.length && !inBook.length && !Object.values(res).some(v => v.length)) console.log('No match. Try fewer or shorter words.');
  const stale = newBranches(src.branches); if (stale) console.log(`\n${stale} fetched branches moved since the branch catalogue was built: npm run repo:index:branches`);
}
