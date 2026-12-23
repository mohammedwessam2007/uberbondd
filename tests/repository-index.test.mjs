import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { extractSymbols } from '../scripts/repository-index-specialized.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { classifyUnmerged } from '../scripts/repository-index-branches.mjs';
import { bookSections, score, search, searchBook } from '../scripts/repository-find.mjs';
import { stateOf, tokens, written } from '../scripts/repository-book.mjs';
import { explain, testTitles } from '../scripts/repository-book-code.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AREAS, DOMAINS, PROJECTS, projectsFor, buildIndex, classifyArea, classifyDomain, dateFromName, describe, normaliseName, renderAll } from '../scripts/repository-index.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const domainIds = new Set(DOMAINS.map(d => d[0]));

test('names normalise across code and document conventions', () => {
  assert.equal(normaliseName('tests/uberwarm2-pg-ledger.test.mjs'), 'uberwarm2-pg-ledger');
  assert.equal(normaliseName('docs/PHOENIX_CONTEXT_SURVIVAL_PROTOCOL.md'), 'phoenix-context-survival-protocol');
});

test('a module, its test and its document land in the same domain', () => {
  for (const [files, domain] of [
    [['src/uberwarm2-pg-ledger.mjs', 'tests/uberwarm2-pg-ledger.test.mjs', 'docs/reports/UBERWARM_NODE_PRESET_ROUTING_20261019.md'], 'email-infrastructure'],
    [['src/capability-genome-runtime.mjs', 'scripts/capability-genome-doctor.mjs', 'docs/CAPABILITY_GENOME_CANON.md'], 'capability-genome'],
    [['src/personal-civilization-kernel.mjs', 'docs/PERSONAL_CIVILIZATION_ENGINE_NORTH_STAR.md', 'NORTH_STAR.md'], 'north-star-life'],
    [['src/genesis-ontology.mjs', 'src/founder-moonshot-literal-corpus.mjs', 'docs/FOUNDER_890_UNIVERSAL_CROSS_CHAT_INTEGRATION.md'], 'genesis-frontier']
  ]) for (const f of files) assert.equal(classifyDomain(f), domain, f);
});

test('specific rules win over broader prefixes', () => {
  assert.equal(classifyDomain('src/gamechanger-for-life.mjs'), 'north-star-life');
  assert.equal(classifyDomain('src/uberbond-self-maintainer.mjs'), 'self-maintenance');
  assert.equal(classifyDomain('src/memory-sovereignty.mjs'), 'north-star-life');
  assert.equal(classifyDomain('docs/forensics/daily/DAILY_SEP_16_20_2026.md'), 'history-forensics');
  assert.equal(classifyDomain('zzz-never-seen-before.bin'), 'core-misc');
});

test('areas, dates and descriptions are extracted deterministically', () => {
  assert.equal(classifyArea('server.mjs'), 'root');
  assert.equal(classifyArea('open router/README.md'), 'open router');
  assert.equal(classifyArea('winnr/README.md'), 'other');
  assert.equal(dateFromName('docs/X_2026-09-30.md'), '2026-09-30');
  assert.equal(dateFromName('docs/X_20261019.md'), '2026-10-19');
  assert.equal(dateFromName('docs/NORTH_STAR_PRECEDENCE.md'), null);
  assert.equal(describe('a.md', '# Title\n\nStatus: **DRAFT**\n'), 'Title — Status: DRAFT');
  assert.equal(describe('a.mjs', '// Does one thing.\nexport const A = 1;\n'), 'Does one thing.');
  assert.equal(describe('a.mjs', 'export const A = 1;\nexport function b() {}\n'), 'exports A, b');
});

test('every tracked file is indexed exactly once with a known area and domain', () => {
  const index = buildIndex(root);
  const areaIds = new Set(AREAS.map(a => a[0]));
  assert.equal(new Set(index.files.map(f => f.path)).size, index.files.length);
  for (const f of index.files) {
    assert.ok(areaIds.has(f.area), f.path);
    assert.ok(domainIds.has(f.domain), f.path);
  }
  assert.equal(Object.values(index.totals.byDomain).reduce((a, b) => a + b, 0), index.totals.files);
  const outputs = renderAll(index);
  assert.ok(outputs.has('REPOSITORY_INDEX.md') && outputs.has('docs/index/DOMAINS.md'));
  assert.deepEqual([...renderAll(buildIndex(root))], [...outputs], 'rendering is deterministic');
});

test('project pages: a file joins every project its path names', () => {
  assert.ok(projectsFor('docs/PHOENIX_CONTEXT_SURVIVAL_PROTOCOL.md').includes('phoenix'));
  assert.deepEqual(projectsFor('src/phoenix-owner-vault.mjs'), ['phoenix']);
  assert.ok(projectsFor('src/crown-succession.mjs').includes('crown'));
  assert.ok(projectsFor('src/wallbreaker.mjs').includes('wallbreaker'));
  assert.ok(projectsFor('src/uberwarm2-protected-winnr-runtime.mjs').includes('uberwarm'));
  assert.ok(projectsFor('src/uberwarm2-protected-winnr-runtime.mjs').includes('winnr'));
  assert.ok(projectsFor('docs/architecture/UBERMIND_V7_PROVEN_CROSS_CHAT_CONTINUITY_2026-10-24.md').includes('ubermind'));
  assert.ok(projectsFor('docs/COLD_EMAIL_SYSTEM_V5_10_OF_10_2026-09-28.md').includes('outreach'));
  const outputs = renderAll(buildIndex(root));
  assert.ok(PROJECTS.length >= 70);
  assert.equal(new Set(PROJECTS.map(p => p[0])).size, PROJECTS.length, 'project ids are unique');
  for (const [id] of PROJECTS) assert.ok(outputs.has(`book/${id}/README.md`), id);
});

test('specialized indexes: symbols are extracted and every lookup page is produced', () => {
  const syms = extractSymbols("export const A_POLICY_VERSION = 'x-1';\nexport async function run(a, b) {}\nexport const pick = (x) => x;\nexport class Store {}\nexport { helper as renamed } from './h.mjs';\n");
  assert.deepEqual(syms.map(s => `${s.kind}:${s.name}`), ['function:run', 'function:pick', 'class:Store', 'const:A_POLICY_VERSION', 're-export:renamed']);
  const outputs = renderAll(buildIndex(root));
  for (const f of ['README', 'COMMANDS', 'ROUTES', 'ENV', 'DATA', 'JOBS', 'PROVIDERS', 'VERSIONS', 'CONCEPTS', 'MOONSHOTS-890', 'FOUNDER-52', 'CANON', 'CHRONOLOGY', 'UNWIRED', 'TESTS', 'SYMBOLS-AZ-A-C'])
    assert.ok(outputs.has(`docs/index/specialized/${f}.md`), f);
  const ideas = outputs.get('docs/index/specialized/MOONSHOTS-890.md');
  assert.equal((ideas.match(/^\| `founder-moonshot-\d{4}` \|/gm) ?? []).length, 890, 'all 890 ideas listed exactly once');
  assert.match(ideas, /founder-moonshot-0625[\s\S]*founder-moonshot-0683/);
  assert.equal((outputs.get('docs/index/specialized/FOUNDER-52.md').match(/^\| \d+ \| `/gm) ?? []).length, 52);
  assert.doesNotMatch(outputs.get('docs/index/specialized/ENV.md'), /=\S*(sk-|ghp_|-----BEGIN)/, 'no credential-shaped values');
});

test('every file has a description, so an agent never meets a bare filename', () => {
  const bare = buildIndex(root).files.filter(f => !f.what && !f.title).map(f => f.path);
  assert.deepEqual(bare, []);
});

test('branch catalogue: new paths, changed files and content already in main are told apart', () => {
  const r = classifyUnmerged([['src/a.mjs', 'x1'], ['src/new.mjs', 'x2'], ['src/b.mjs', 'x3']], new Set(['x1']), new Set(['src/a.mjs', 'src/b.mjs']));
  assert.deepEqual(r, { only: ['src/new.mjs'], changed: ['src/b.mjs'] });
});

test('find: every word must match, names beat descriptions, and files already here are not shown as branch-only', () => {
  assert.equal(score(['uberwarm', 'missing'], [['src/uberwarm.mjs', 5]]), 0);
  assert.ok(score(['uberwarm'], [['uberwarm.mjs', 6]]) > score(['uberwarm'], [['about uberwarm', 3]]));
  const res = search(['payment'], { files: [{ path: 'src/payment.mjs', what: 'x' }, { path: 'docs/z.md', what: 'payment notes' }], branchProjects: [], branchFiles: [{ p: 'src/payment.mjs', b: 'old', d: '2026-01-01' }, { p: 'src/payment-two.mjs', b: 'old', d: '2026-01-01' }], branches: [], pulls: [{ n: 7, t: 'Payment truth', s: 'open', c: '2026-01-01', h: 'b' }], issues: [] });
  assert.deepEqual(res.files.map(x => x.r.path), ['src/payment.mjs', 'docs/z.md']);
  assert.deepEqual(res.branchFiles.map(x => x.r.p), ['src/payment-two.mjs']);
  assert.equal(res.pulls[0].r.n, 7);
});

test('branch projects: every summary names a branch and the paths it covers', () => {
  const { projects } = JSON.parse(fs.readFileSync(path.join(root, 'config/repository-branch-projects.json'), 'utf8'));
  assert.equal(new Set(projects.map(p => p.id)).size, projects.length);
  const known = new Set(fs.readFileSync(path.join(root, 'artifacts/repository-index/branches.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l).b));
  for (const p of projects) { assert.ok(p.what && p.status && p.prefixes.length, p.id); assert.ok(known.has(p.branch), `${p.id}: ${p.branch}`); }
});

// ---------------------------------------------------------------- the book
const book = (() => { const index = buildIndex(root); const outputs = renderAll(index); return { index, outputs, pages: [...outputs].filter(([f]) => f === 'BOOK.md' || f.startsWith('book/')) }; })();
const HAND = ['book/STORY.md', 'book/HOW-IT-RUNS.md', 'book/WORDS.md'];

test('the book lists every tracked file exactly once', () => {
  const seen = new Map();
  for (const [f, body] of book.pages) if (/\/(code|tests|papers|data|history)-\d+\.md$/.test(f)) {
    for (const m of body.matchAll(/^(?:## |- )\[`([^`]+)`\]\([^)]*\)(, continued)?/gm)) if (!m[2]) seen.set(m[1], (seen.get(m[1]) ?? 0) + 1);
  }
  const missing = book.index.files.filter(e => !seen.has(e.path)).map(e => e.path);
  assert.deepEqual(missing.slice(0, 10), [], `${missing.length} files are not in the book`);
  assert.deepEqual(book.index.files.filter(e => seen.get(e.path) !== 1).map(e => e.path).slice(0, 10), [], 'listed more than once');
});

test('every chapter is explained by hand: a state, the idea, how it works, what is true, what is left', () => {
  for (const [id, title] of PROJECTS) {
    const top = written(root, `book/${id}/README.md`);
    assert.ok(top.startsWith(`# ${title}\n`), `${id}: heading`);
    for (const h of ['The idea', 'How it works', 'What is true today', 'What is left']) assert.ok(top.includes(`\n## ${h}\n`), `${id}: ${h}`);
    assert.ok(stateOf(top), `${id}: state`);
    for (const m of top.matchAll(/`((?:src|scripts|docs|config|api|apps|actors|lite|public|ops|chess|medsnap-handoff|neu205-one)\/[^`\s*<]+)`/g)) assert.ok(fs.existsSync(path.join(root, m[1])), `${id} names a file that does not exist: ${m[1]}`);
  }
});

test('no page is too big to open: chapters and pages stay near 9,000 tokens', () => {
  for (const [f, body] of book.pages) if (f !== 'book/ONE-FILE.md') assert.ok(tokens(body) < 10_500, `${f} is ${tokens(body)} tokens`);
  assert.ok(tokens(book.outputs.get('BOOK.md')) < 8_500, 'the contents page must stay short');
});

test('every link in the book leads somewhere', () => {
  const have = new Set([...book.outputs.keys()]);
  const all = [...book.pages, ...HAND.map(f => [f, fs.readFileSync(path.join(root, f), 'utf8')])];
  const broken = [];
  for (const [f, body] of all) for (const m of body.matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)(?:#[^)]*)?\)/g)) {
    const t = path.posix.normalize(path.posix.join(path.posix.dirname(f), decodeURIComponent(m[1])));
    if (!have.has(t) && !fs.existsSync(path.join(root, t))) broken.push(`${f} -> ${t}`);
  }
  assert.deepEqual(broken.slice(0, 10), [], `${broken.length} broken links`);
});

test('what is left to ship: every product has steps, evidence that exists, and names real chapters', () => {
  const ids = new Set(PROJECTS.map(p => p[0]));
  const dir = path.join(root, 'config/finish-lines');
  for (const f of fs.readdirSync(dir)) {
    const p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    assert.equal(`${p.id}.json`, f); assert.ok(p.finish && p.today && p.kill && p.steps.length, p.id);
    for (const x of p.programs) assert.ok(ids.has(x), `${p.id}: unknown chapter ${x}`);
    for (const x of [...p.evidence, ...p.home, ...(p.check ? [p.check] : [])]) assert.ok(fs.existsSync(path.join(root, x)), `${p.id}: ${x}`);
    const steps = new Set(p.steps.map(s => s.id));
    for (const s of p.steps) { assert.ok(['agent', 'you'].includes(s.who), `${p.id}/${s.id}`); for (const a of s.after ?? []) assert.ok(steps.has(a), `${p.id}/${s.id} waits for ${a}`); if (s.done) assert.ok(s.done.on && s.done.proof, `${p.id}/${s.id} needs proof`); }
  }
});

test('the reader explains what code takes, answers, refuses and touches', () => {
  const src = "import { store } from './s.mjs';\n// Sends one letter.\nexport async function send({ to, body = '{' }, now) {\n  if (!to) return { ok: false, reasonCodes: ['recipient-missing'] };\n  await fetch('https://x.test');\n  return { status: 'LETTER_SENT', to };\n}\nexport const LIMITS = Object.freeze({ day: 5, hour: 2 });\nconst inner = x => x / 2;\n";
  const { lines } = explain('a.mjs', src);
  assert.match(lines[0], /^- `send\(\{ to, body \}, now\)` \(line 3\): Sends one letter\. _Answers:_ LETTER_SENT\. _Reason codes and errors:_ recipient-missing\. _Touches:_ the network\.$/);
  assert.match(lines[1], /^- `LIMITS` \(line 8\) is a table: day, hour\.$/);
  assert.match(lines[2], /Inner helpers: `inner`/);
  assert.match(explain('a.py', 'def add(a, b=1):\n    """Adds two numbers."""\n    return a + b\n').lines[0], /`add\(a, b\)` \(line 1\): Adds two numbers\./);
  assert.deepEqual(testTitles('t.test.mjs', "test('a \\'quoted\\' promise', () => {});\nit(`second`, () => {});"), ["a 'quoted' promise", 'second']);
});

test('find opens the right page of the book', () => {
  const sections = bookSections(root);
  const top = q => searchBook(q.split(' '), sections).slice(0, 5).map(x => x.r.page);
  for (const [q, page] of [['alter ego', 'book/alter-ego/README.md'], ['arabic stop request', 'book/reply-closing/README.md'], ['dry run', 'book/HOW-IT-RUNS.md'], ['chess sacrifices', 'book/chimera-final-boss/README.md'], ['prices budget guard', 'book/infinite-opus/README.md'], ['mango', 'book/farm-agent/README.md'], ['contra payout', 'book/client-engagements/README.md']])
    assert.ok(top(q).includes(page), `${q}: ${top(q).join(', ')}`);
});

test('git keeps every notes file, so a rebuild on another machine loses no explanation', () => {
  const ignored = spawnSync('git', ['ls-files', '--others', '--ignored', '--exclude-standard', 'config/book-notes'], { encoding: 'utf8' });
  assert.equal(ignored.status, 0);
  assert.equal(ignored.stdout.trim(), '', 'these notes are ignored by git and would be lost');
});
