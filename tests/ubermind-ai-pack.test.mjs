import test from 'node:test';
import assert from 'node:assert/strict';
import { instructions, routerTable, INSTRUCTION_LIMIT } from '../scripts/ubermind-ai-pack.mjs';
import { SITUATIONS } from '../src/ubermind-executor.mjs';

test('AI-app instructions fit a project/Gem instructions box and keep the UberMind contract', () => {
  const t = instructions();
  assert.ok(t.length < INSTRUCTION_LIMIT, `${t.length} chars`);
  for (const must of ['Emotional read', 'Falsifier', 'COUNTER', 'NO_MATERIAL_890_CROSSOVER_OBSERVED', 'For Obsidian', 'FM0625 and FM0683', 'Never invent a quotation', 'the user decides']) assert.ok(t.includes(must), must);
});

test('router table lists every situation with its lenses', () => {
  const r = routerTable();
  for (const s of SITUATIONS) assert.ok(r.includes(`## ${s.name}`), s.name);
  assert.match(r, /Doctrine cards: C03 C07/);
});
