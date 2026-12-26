#!/usr/bin/env node
// Compares an old program with its new version: job.json holds
// { "old": { "dir", "command": [] }, "fresh": { "dir", "command": [] }, "examples": [] }
import fs from 'node:fs';
import path from 'node:path';
import { compare, parityReport } from '../src/parity-harness.mjs';

const args = process.argv.slice(2); const option = (name, other) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : other; };
try {
  const file = args[0]; if (!file || file.startsWith('--')) throw new Error('Use: job.json [--count 10000] [--seed 1]'); const job = JSON.parse(fs.readFileSync(file, 'utf8')); const side = value => ({ ...value, dir: path.resolve(path.dirname(file), value.dir) });
  const result = await compare({ old: side(job.old), fresh: side(job.fresh), examples: job.examples, count: Number(option('--count', 10_000)), seed: option('--seed', 1) }); console.log(parityReport(result)); if (result.different.length || result.unsteady.length) process.exitCode = 2;
} catch (error) { console.error(error.message); process.exitCode = 1; }
