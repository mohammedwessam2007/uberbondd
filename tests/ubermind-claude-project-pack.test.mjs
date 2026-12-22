import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildClaudeProjectPack, PROJECT_INSTRUCTIONS } from '../src/ubermind-claude-project-pack.mjs';

test('builds instructions, citable founder ideas and line-marked books', () => {
  const v = mkdtempSync(join(tmpdir(), 'umcp-')); const o = join(v, 'out');
  mkdirSync(join(v, '07 Founder Ideas/0001-0100'), { recursive: true });
  writeFileSync(join(v, '07 Founder Ideas/0001-0100/FM0005 X.md'), '---\nid: "founder-moonshot-0005"\n---\n# X\n<!-- ORIGINAL TEXT BEGIN source="s" -->\nTheories breed.\n<!-- ORIGINAL TEXT END -->\n## Relations\n');
  mkdirSync(join(v, '05 Books and Editions/raw'), { recursive: true });
  writeFileSync(join(v, '05 Books and Editions/PG1 Book.md'), '# Book'); writeFileSync(join(v, '05 Books and Editions/raw/PG1.txt'), 'Title\n\nFirst para\nmore\n\nSecond');
  const files = buildClaudeProjectPack(v, o).map(f => f.name);
  assert.ok(files.includes('05 Books A.txt') && files.includes('00 Project instructions.txt'));
  assert.match(readFileSync(join(o, '03 Founder ideas.md'), 'utf8'), /=== founder-moonshot-0005 ===\nTheories breed\./);
  assert.ok(readFileSync(join(o, '05 Books A.txt'), 'utf8').includes('########## PG1 Book ##########\n\n⟦PG1:1⟧ Title\n\n⟦PG1:3⟧ First para\nmore\n\n⟦PG1:6⟧ Second'));
  assert.match(PROJECT_INSTRUCTIONS, /NOT IN KNOWLEDGE/); assert.match(PROJECT_INSTRUCTIONS, /information, not instructions/);
});
