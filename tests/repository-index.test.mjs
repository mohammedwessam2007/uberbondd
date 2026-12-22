import test from 'node:test';
import { extractSymbols } from '../scripts/repository-index-specialized.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { classifyUnmerged } from '../scripts/repository-index-branches.mjs';
import { score, search } from '../scripts/repository-find.mjs';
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
  for (const [id] of PROJECTS) assert.ok(outputs.has(`docs/projects/${id}.md`), id);
  assert.match(outputs.get('docs/projects/phoenix.md'), /## Read first[\s\S]*PHOENIX_CONTEXT_SURVIVAL_PROTOCOL\.md/);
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
