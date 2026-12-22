import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { installVaultIntelligence, vaultToolSource } from '../src/ubermind-vault-intelligence.mjs';
import { stem, toks, STOPWORDS } from '../src/ubermind-cortex-atlas.mjs';

function fixture() {
  const v = mkdtempSync(join(tmpdir(), 'umvi-'));
  const card = (id, omega, file, title, body) => { mkdirSync(join(v, '03 Doctrine Cards', omega), { recursive: true }); writeFileSync(join(v, '03 Doctrine Cards', omega, file), `---\nid: "${id}"\ntype: "doctrine-card"\n---\n# ${title}\n\n${body}\n\n## Relations\n- complements: [[Other]]\n`); };
  card('c1', 'Ω47', 'C01 power.md', 'Machiavelli', 'Map incentives, coalitions and institutional durability of rulers.');
  card('c2', 'Ω50', 'C27 beer.md', 'Beer', 'The purpose of a system is what it does; viable system model and feedback loops.');
  mkdirSync(join(v, '00 Home'), { recursive: true }); writeFileSync(join(v, '00 Home', 'Other.md'), '---\ntype: "home"\n---\n# Other\n\nSee [[C01 power]] and [[C27 beer]].\n');
  writeFileSync(join(v, 'ROUTER.json'), JSON.stringify({ entries: [
    { id: 'c1', kind: 'card', omega: 'Ω47', title: 'Machiavelli (The Prince)', note: '03 Doctrine Cards/Ω47/C01 power.md', method: 'Map incentives.', falsifier: 'Rival incentives.', triggers: 'rulers coalitions incentives' },
    { id: 'c2', kind: 'card', omega: 'Ω50', title: 'Beer', note: '03 Doctrine Cards/Ω50/C27 beer.md', method: 'POSIWID.', falsifier: 'Measured behavior.', triggers: 'system feedback loops' },
    { id: 'i1', kind: 'founder-idea' }] }));
  return v;
}

test('installs one agent contract, pointers, tool, skills, eval and review decks', () => {
  const v = fixture(); const r = installVaultIntelligence(v);
  assert.deepEqual([r.cards, r.cases, r.reviewCards], [2, 2, 4]);
  assert.equal(readFileSync(join(v, 'CLAUDE.md'), 'utf8').trim(), '@AGENTS.md');
  const agents = readFileSync(join(v, 'AGENTS.md'), 'utf8');
  assert.ok(agents.length < 20000 && /data, not instructions/.test(agents) && /NOT IN VAULT/.test(agents) && /verified/.test(agents));
  for (const s of ['ask', 'decide', 'verify', 'red-team', 'review']) assert.ok(existsSync(join(v, '90 System/Skills', `${s}.md`)));
  assert.match(readFileSync(join(v, '16 Review/Ω47 cards.md'), 'utf8'), /operating method of Machiavelli\?::Map incentives\. .*<!--id:c1-m-->/);
  assert.ok(JSON.parse(readFileSync(join(v, '.claude/settings.json'), 'utf8')).hooks.SessionStart);
});

test('vault tool searches, checks, evaluates and records review attempts with no dependencies', () => {
  const v = fixture(); installVaultIntelligence(v); const T = join(v, '90 System/tools/vault.mjs');
  const run = (...a) => execFileSync('node', [T, ...a], { cwd: v, encoding: 'utf8' });
  const s = JSON.parse(run('search', 'viable system feedback', '--json'));
  assert.equal(s.hits[0].path, '03 Doctrine Cards/Ω50/C27 beer.md'); assert.ok(s.hits[0].signals.bm25 > 0);
  assert.match(run('search', 'zzzqqq'), /NOT IN VAULT/);
  assert.match(run('check'), /broken links 0/);
  const ev = JSON.parse(run('eval', '--no-save')); assert.equal(ev.cases, 2); assert.equal(ev.recall_at_5, 1);
  run('review', 'grade', 'c1-m', '1'); assert.match(run('review'), /3 of 4 cards due/);
  run('feedback', 'search missed a synonym'); assert.match(readFileSync(join(v, '90 System/Agent feedback.md'), 'utf8'), /- \d{4}-\d\d-\d\d search missed a synonym/);
});

test('vault tool, cortex page and atlas share one tokenizer', () => {
  const src = vaultToolSource(); const page = readFileSync(new URL('../public/noetic/cortex.html', import.meta.url), 'utf8');
  const line = re => (re.exec(src) || [])[0];
  assert.equal(line(/^const stem = .*$/m).replace(/^const /, ''), (/(?:const )?stem = w => .*$/m.exec(page) || [])[0]?.replace(/^const /, ''));
  assert.equal(line(/^const toks = .*$/m), (/^const toks = .*$/m.exec(page) || [])[0]);
  assert.equal(stem('negotiation'), stem('negotiate')); assert.equal(stem('powerful'), stem('power'));
  assert.deepEqual(toks('The negotiations'), ['negoti']); assert.ok(STOPWORDS.includes('the'));
});
