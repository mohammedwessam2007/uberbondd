// Old program and new program on the same inputs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compare, dice, makeInputs, parityReport, vary } from '../src/parity-harness.mjs';

const side = code => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'parity-')); fs.writeFileSync(path.join(dir, 'run.mjs'), `import readline from 'node:readline';\nconst f = value => { ${code} };\nfor await (const line of readline.createInterface({ input: process.stdin })) console.log(String(f(JSON.parse(line))));\n`); return { dir, command: ['node', 'run.mjs'], timeoutMs: 8000 }; };
const examples = [{ price: 19.99, name: 'Ali' }, { price: 3, name: 'Zoë' }]; const run = (old, fresh, more = {}) => compare({ old: side(old), fresh: side(fresh), examples, count: 1500, jobs: 2, ...more }); const GOOD = 'return `${Number(value.price ?? 0).toFixed(2)} ${String(value.name).length}`;';

test('equal programs give a limit and not a promise', async () => {
  const result = await run(GOOD, 'const n = Number(value.price ?? 0); return n.toFixed(2) + " " + String(value.name).length;'); assert.deepEqual([result.different.length, result.unsteady.length, result.same], [0, 0, 1500]); assert.ok(result.limit > 0.0019 && result.limit < 0.0021);
  const text = parityReport(result); assert.match(text, /Equal on all 1,500/); assert.match(text, /fewer than 1 in 50\d/); assert.match(text, /says nothing about/);
});

test('a rare difference is found, with short examples', async () => {
  const result = await run(GOOD, 'return `${(Math.round(Number(value.price ?? 0) * 100) / 100).toFixed(2)} ${[...String(value.name)].length}`;'); assert.ok(result.different.length > 0); assert.equal(result.limit, null); assert.match(parityReport(result), /Different on/); assert.ok(result.different[0].input.length <= result.different.at(-1).input.length);
});

test('chance, crashes and empty tests do not pass as success', async () => {
  const [random, crash, flat] = await Promise.all([run('return Math.random();', GOOD, { count: 60 }), run('if (value.name === "") process.exit(3); return 1;', 'if (value.name === "") process.exit(3); return 1;', { count: 80 }), run('return 1;', 'return 1;', { count: 1100 })]);
  assert.equal(random.unsteady.length, 60); assert.match(parityReport(random), /Not good enough/); assert.ok(crash.crashes > 0 && crash.crashes < 20, `${crash.crashes}`); assert.doesNotMatch(parityReport(crash), /Equal on all/); assert.match(parityReport(flat), /Only 1 different answers/);
});

test('the same seed gives the same inputs, and real examples come first', () => {
  assert.deepEqual(makeInputs(examples, 200, 7), makeInputs(examples, 200, 7)); assert.notDeepEqual(makeInputs(examples, 200, 7), makeInputs(examples, 200, 8)); assert.deepEqual(makeInputs(examples, 5).slice(0, 2), examples.map(value => JSON.stringify(value))); assert.throws(() => makeInputs([], 5)); const roll = dice(1); for (let index = 0; index < 500; index += 1) JSON.stringify(vary({ a: [1, 'x', null], b: true }, roll));
});
