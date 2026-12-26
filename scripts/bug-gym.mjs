#!/usr/bin/env node
// Makes practice tasks for AI agents from the bug fixes in a git history.
//   node scripts/bug-gym.mjs --out FOLDER [--repo DIR] [--from N] [--count N] [--jobs N]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { auditTask, judge, readHistory, writeTask } from '../src/bug-gym.mjs';
import { assertPrivateFolder } from '../src/phone-engine.mjs';

const args = process.argv.slice(2); const option = (name, fallback) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : fallback; };
const out = option('--out', null); if (!out) { console.log('Write where the tasks go: --out FOLDER. Choose a folder outside every git repository.'); process.exit(1); }
const repo = path.resolve(option('--repo', process.cwd())); const from = Number(option('--from', 0)); const count = Number(option('--count', 40)); const jobs = Math.max(1, Math.min(8, Number(option('--jobs', Math.max(1, Math.floor(os.cpus().length / 2))))));
// Tasks in a public repository are worthless, because every model may have read them.
assertPrivateFolder(out); fs.mkdirSync(out, { recursive: true });
const git = list => execFileSync('git', ['-C', repo, ...list], { encoding: 'utf8', maxBuffer: 256e6, stdio: ['ignore', 'pipe', 'ignore'] });
const known = new Map(); const show = (ref, file) => { const key = `${ref}:${file}`; if (!known.has(key)) { try { known.set(key, git(['show', key])); } catch { known.set(key, null); } } return known.get(key); };
const fixes = readHistory(git(['log', '--no-merges', '--diff-filter=AM', '--pretty=@%H %s', '--name-only'])); const chosen = fixes.slice(from, from + count); const work = fs.mkdtempSync(path.join(os.tmpdir(), 'bug-gym-')); const reasons = {}; const made = []; let next = 0;
try {
  await Promise.all(Array.from({ length: jobs }, async () => {
    while (next < chosen.length) {
      const fix = chosen[next]; next += 1; const task = await judge(fix, { show, work }).catch(error => ({ ok: false, reason: `ERROR ${error.message.slice(0, 60)}` }));
      if (!task.ok) { reasons[task.reason] = (reasons[task.reason] ?? 0) + 1; continue; }
      const { id, dir } = writeTask(task, out); const wrong = auditTask(dir);
      if (wrong.length) { fs.rmSync(dir, { recursive: true, force: true }); reasons[`AUDIT: ${wrong[0]}`] = (reasons[`AUDIT: ${wrong[0]}`] ?? 0) + 1; continue; }
      made.push({ id, changed_lines: task.changed, hidden_tests: task.passing.length, offline: task.offline });
    }
  }));
} finally { fs.rmSync(work, { recursive: true, force: true }); }
console.log(JSON.stringify({ fixes_in_history: fixes.length, tried: chosen.length, good: made.length, refused: reasons, tasks: made.slice(0, 12) }, null, 1));
