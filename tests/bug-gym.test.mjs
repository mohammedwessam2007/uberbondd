// The task factory: only fixes that prove themselves become tasks.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { auditTask, closure, judge, privateParts, readHistory, writeTask } from '../src/bug-gym.mjs';

const OLD = "import { one } from './one.mjs';\nexport const sum = (a, b) => a - b + one - one;\n"; const NEW = OLD.replace('a - b', 'a + b'); const ONE = 'export const one = 1;\n';
const TEST = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { sum } from '../src/sum.mjs';\ntest('adds two numbers', () => { assert.equal(sum(2, 3), 5); });\ntest('keeps zero', () => { assert.equal(sum(4, 0), 4); });\n";
const fix = { commit: 'c'.repeat(40), title: 'fix: sum', src: ['src/sum.mjs'], tests: ['tests/sum.test.mjs'] };
const world = (changes = {}) => { const before = { 'src/sum.mjs': OLD, 'src/one.mjs': ONE, ...changes.before }; const after = { 'src/sum.mjs': NEW, 'src/one.mjs': ONE, 'tests/sum.test.mjs': TEST, ...changes.after }; return (ref, file) => (ref.endsWith('^') ? before : after)[file] ?? null; };
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bug-gym-test-'));

test('a real fix becomes a task that a buyer can check alone', async () => {
  const work = folder(); const task = await judge(fix, { show: world(), work }); assert.equal(task.ok, true, task.reason); assert.deepEqual([task.proves, task.passing.length, task.changed], [['adds two numbers'], 2, 1]); assert.deepEqual(fs.readdirSync(work), []);
  const { dir } = writeTask(task, work); assert.deepEqual(auditTask(dir), []);
  const seen = fs.readdirSync(path.join(dir, 'environment'), { recursive: true }).join(' '); assert.doesNotMatch(seen, /test|solution/); assert.equal(fs.readFileSync(path.join(dir, 'environment/app/src/sum.mjs'), 'utf8'), OLD); assert.doesNotMatch(fs.readFileSync(path.join(dir, 'instruction.md'), 'utf8'), /a \+ b|keeps zero/);
  fs.writeFileSync(path.join(dir, 'solution/files/src/sum.mjs'), OLD); assert.deepEqual(auditTask(dir), ['the answer gets no reward'], 'the audit notices a broken task');
});

test('fixes that prove nothing are refused, each with its reason', async () => {
  const reason = async changes => (await judge(fix, { show: world(changes), work: folder() })).reason;
  const cases = [['TEST_DOES_NOT_SEE_THE_BUG', { before: { 'src/sum.mjs': NEW } }], ['ANSWER_FAILS', { after: { 'src/sum.mjs': OLD.replace('a - b', 'a * b') } }], ['NEW_FILE', { before: { 'src/sum.mjs': undefined } }], ['DOES_NOT_LOAD_BEFORE', { before: { 'src/sum.mjs': 'export const other = 1;\n' } }],
    ['NEEDS_OTHER_PACKAGES', { before: { 'src/sum.mjs': `import x from 'express';\n${OLD}` } }], ['PRIVATE_DATA', { after: { 'src/sum.mjs': `${NEW}// jane@realcompany.com\n` } }], ['NOT_STEADY', { after: { 'src/sum.mjs': `import fs from 'node:fs';\nlet n = 0; try { n = Number(fs.readFileSync('count', 'utf8')); } catch {}\nfs.writeFileSync('count', String(n + 1));\nexport const sum = (a, b) => n > 1 ? 0 : a + b;\n` } }]];
  const found = await Promise.all(cases.map(([, changes]) => reason(changes))); assert.deepEqual(found.map(text => text === 'ANSWER_FAILS' ? text : text), cases.map(([name]) => name));
});

test('the history gives small fixes that have a test', () => {
  const at = letter => `@${letter.repeat(40)} title`; const log = [at('a'), '', 'src/x.mjs', 'tests/x.test.mjs', 'docs/x.md', at('b'), 'src/x.mjs', at('c'), 'src/1.mjs', 'src/2.mjs', 'src/3.mjs', 'tests/x.test.mjs'].join('\n');
  assert.deepEqual(readHistory(log).map(item => item.commit[0]), ['a']);
});

test('needed files are followed, private parts are found', () => {
  const code = { 'src/a.mjs': "import './b.mjs';\nexport { x } from \"./c/d.mjs\";\nconst y = await import('./e.mjs');\nimport fs from 'fs';", 'src/b.mjs': '', 'src/c/d.mjs': "import '../b.mjs'; import z from 'zod';" }; const { files, outside } = closure(['src/a.mjs'], name => code[name] ?? null);
  assert.deepEqual([[...files.keys()].sort(), outside.sort()], [['src/a.mjs', 'src/b.mjs', 'src/c/d.mjs'], ['src/e.mjs', 'zod']]);
  assert.equal(privateParts(new Map([['a', 'me@shop.example x@test.com']])).length, 1); assert.equal(privateParts(new Map([['a', 'me@shop.example']])).length, 0); assert.equal(privateParts(new Map([['a', `ghp_${'a'.repeat(30)}`]])).length, 1);
});
