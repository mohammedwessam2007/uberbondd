// Turns real bug fixes from a git history into practice tasks for AI agents.
//
// A commit that changed code together with its test holds a whole task: the
// broken code, the right behaviour, and a check. Most commits still make bad
// tasks, so each one must pass the gate:
//   - the new test fails on the old code, by a wrong result and not by a crash
//     of the import;
//   - it passes on the repaired code, three times in a row, without internet;
//   - doing nothing, leaving at once and emptying the file all fail;
//   - the files need nothing that is missing, and hold no address or secret.
// The format is the open Harbor task format.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';

const SECRET = /\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,}|apify_api_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,})|-----BEGIN [A-Z ]*PRIVATE KEY-----/;
const EMAIL = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g;
const SAFE_HOST = /(^|\.)(example\.(com|org|net)|example|test|invalid|localhost|local)$|^(x|a|b|c)\.[a-z]+$/i;
export const LIMITS = Object.freeze({ files: 60, bytes: 1_500_000, testMs: 30_000 });

/** Commits that changed one or two code files and at least one test. Newest first. */
export function readHistory(log) {
  const found = []; let now = null;
  const close = () => { if (now && now.src.length >= 1 && now.src.length <= 2 && now.tests.length >= 1 && now.tests.length <= 2) found.push(now); };
  for (const line of log.split('\n')) {
    if (line.startsWith('@')) { close(); now = { commit: line.slice(1, 41), title: line.slice(42), src: [], tests: [] }; } else if (/^src\/[\w./-]+\.mjs$/.test(line)) now?.src.push(line); else if (/^tests\/[\w./-]+\.test\.mjs$/.test(line)) now?.tests.push(line);
  }
  close(); return found;
}
const importsOf = code => [...code.matchAll(/(?:^|[\n;}])\s*(?:import|export)\s[^'"`;]*?from\s*(['"])([^'"]+)\1|(?:^|[\n;}])\s*import\s*(['"])([^'"]+)\3|\bimport\(\s*(['"])([^'"]+)\5\s*\)/g)].map(match => match[2] ?? match[4] ?? match[6]);
/** Every file that the start files need. `outside` names packages that are not part of Node. */
export function closure(starts, read) {
  const files = new Map(); const outside = new Set(); const queue = [...starts];
  while (queue.length) {
    const file = queue.pop(); if (files.has(file)) continue;
    const code = read(file); if (code === null) { outside.add(file); continue; } files.set(file, code);
    if (/\.mjs$|\.js$/.test(file)) for (const name of importsOf(code)) { if (name.startsWith('.')) queue.push(path.posix.normalize(path.posix.join(path.posix.dirname(file), name))); else if (!name.startsWith('node:') && !/^(fs|path|os|http|https|crypto|url|util|stream|events|assert|child_process|dns|net|tls|zlib|buffer|timers|perf_hooks|worker_threads|readline|fs\/promises|dns\/promises|timers\/promises)$/.test(name)) outside.add(name); }
  }
  return { files, outside: [...outside] };
}
/** What must never be sold: keys and addresses of people. */
export function privateParts(files) {
  const found = []; for (const [name, code] of files) { if (SECRET.test(code)) found.push(`${name}: looks like a secret`); for (const match of code.matchAll(EMAIL)) if (!SAFE_HOST.test(match[1])) { found.push(`${name}: an email address`); break; } }
  return found;
}

let offline = null;
/** `unshare` gives a process without any network. Without it the result says so. */
const canGoOffline = () => { if (offline === null) { try { execFileSync('unshare', ['-rn', 'true'], { stdio: 'ignore' }); offline = true; } catch { offline = false; } } return offline; };

/** Run a command in a folder with no keys, no home and, where the computer allows it, no internet. */
export function runAlone(dir, command, { timeoutMs = LIMITS.testMs, input = null, maxText = 4_000_000 } = {}) {
  return new Promise(resolve => {
    const cut = canGoOffline(); const args = cut ? ['unshare', '-rn', ...command] : command; const home = path.join(dir, '.home'); fs.mkdirSync(home, { recursive: true });
    const child = spawn(args[0], args.slice(1), { cwd: dir, detached: true, stdio: [input === null ? 'ignore' : 'pipe', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: home, TMPDIR: home, TZ: 'UTC', LANG: 'C.UTF-8' } }); let text = ''; let out = ''; let late = false; if (input !== null) { child.stdin.on('error', () => {}); child.stdin.end(input); }
    const timer = setTimeout(() => { late = true; try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ } }, timeoutMs);
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8'); const add = chunk => { if (text.length < maxText) text += chunk; }; child.stdout.on('data', chunk => { if (out.length < maxText) out += chunk; add(chunk); }); child.stderr.on('data', add);
    child.once('error', () => { clearTimeout(timer); resolve({ code: 127, text: 'could not start', out: '', late, offline: cut }); });
    child.once('close', code => { clearTimeout(timer); resolve({ code: code ?? 1, text, out, late, offline: cut }); });
  });
}
/** Run the test files. Returns each test name with true or false. */
export async function runTests(dir, tests, options) {
  const { code, text, late } = await runAlone(dir, ['node', '--test', '--test-reporter=tap', ...tests], options); const results = new Map();
  for (const line of text.split('\n')) { const match = line.match(/^\s*(not )?ok \d+ - (.+?)(?: # (SKIP|TODO).*)?$/); if (match && !match[3] && !tests.some(file => match[2].endsWith(file))) results.set(match[2], !match[1] && results.get(match[2]) !== false); }
  return { ok: code === 0 && !late, results, text, late };
}
const names = (run, value) => [...run.results].filter(([, good]) => good === value).map(([name]) => name).sort();

/**
 * Put one fix through the gate. `show(ref, file)` returns a file at a commit or
 * null. Returns a refusal with its reason, or the finished task.
 */
export async function judge(fix, { show, work }) {
  const refuse = reason => ({ ok: false, commit: fix.commit, reason }); const before = `${fix.commit}^`;
  const readOld = file => fix.tests.includes(file) ? show(fix.commit, file) : show(before, file); const readNew = file => show(fix.commit, file);
  if (fix.src.some(file => show(before, file) === null)) return refuse('NEW_FILE');
  const old = closure([...fix.tests, ...fix.src], readOld); const repaired = closure([...fix.tests, ...fix.src], readNew);
  if (old.outside.length || repaired.outside.length) return refuse('NEEDS_OTHER_PACKAGES');
  // The task holds the old files. Only the listed code files may differ in the answer.
  const files = new Map([...old.files]); for (const [name, code] of repaired.files) if (!files.has(name)) files.set(name, code);
  if (files.size > LIMITS.files || [...files.values()].reduce((sum, code) => sum + code.length, 0) > LIMITS.bytes) return refuse('TOO_LARGE');
  if (privateParts(files).length || privateParts(new Map(fix.src.map(name => [name, readNew(name)]))).length) return refuse('PRIVATE_DATA');
  const dir = fs.mkdtempSync(path.join(work, 'case-')); const put = (name, code) => { fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), code); };
  try {
    put('package.json', '{"type":"module","private":true}\n'); for (const [name, code] of files) put(name, code);
    const broken = await runTests(dir, fix.tests); const failing = names(broken, false);
    if (broken.late) return refuse('TOO_SLOW'); if (!broken.results.size) return refuse('DOES_NOT_LOAD_BEFORE'); if (!failing.length) return refuse('TEST_DOES_NOT_SEE_THE_BUG');
    for (const name of fix.src) put(name, readNew(name));
    const expected = await runTests(dir, fix.tests); const passing = names(expected, true); if (!expected.ok || names(expected, false).length) return refuse('ANSWER_FAILS');
    const proves = failing.filter(name => passing.includes(name)); if (!proves.length) return refuse('TEST_DOES_NOT_SEE_THE_BUG');
    for (let again = 0; again < 2; again += 1) { const repeat = await runTests(dir, fix.tests); if (!repeat.ok || names(repeat, true).join('\n') !== passing.join('\n')) return refuse('NOT_STEADY'); }
    const cheats = { 'leave at once': code => `process.exit(0);\n${code}`, 'empty file': () => 'export {};\n' };
    for (const cheat of Object.values(cheats)) { for (const name of fix.src) put(name, cheat(readOld(name))); const run = await runTests(dir, fix.tests); if (passing.every(name => run.results.get(name) === true)) return refuse('CHEAT_PASSES'); }
    return { ok: true, commit: fix.commit, title: fix.title, src: fix.src, tests: fix.tests, files, answer: new Map(fix.src.map(name => [name, readNew(name)])), proves, passing, offline: canGoOffline(), changed: fix.src.reduce((sum, name) => { const was = new Set(readOld(name).split('\n')); return sum + readNew(name).split('\n').filter(line => !was.has(line)).length; }, 0) };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/** The program that gives the reward. It uses its own copy of the tests and wants every name to pass. */
export const VERIFIER = `import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const [app, tests, reward] = process.argv.slice(2); const plan = JSON.parse(fs.readFileSync(path.join(tests, 'expected.json'), 'utf8'));
for (const file of plan.files) { const from = path.join(tests, 'files', file); const to = path.join(app, file); fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); }
const run = spawnSync('node', ['--test', '--test-reporter=tap', ...plan.run], { cwd: app, encoding: 'utf8', timeout: 120000, maxBuffer: 64e6, env: { PATH: process.env.PATH, HOME: '/tmp', TMPDIR: '/tmp', TZ: 'UTC', LANG: 'C.UTF-8' } });
const seen = new Map(); for (const line of (run.stdout ?? '').split('\\n')) { const match = line.match(/^\\s*(not )?ok \\d+ - (.+?)(?: # (SKIP|TODO).*)?$/); if (match && !match[3]) seen.set(match[2], !match[1] && seen.get(match[2]) !== false); }
const missing = plan.must_pass.filter(name => seen.get(name) !== true); const score = run.status === 0 && missing.length === 0 ? 1 : 0;
fs.mkdirSync(path.dirname(reward), { recursive: true }); fs.writeFileSync(reward, String(score)); console.log(score ? 'PASS' : 'FAIL: ' + (missing.slice(0, 5).join(' | ') || 'the test run ended with an error'));
`;
export function instruction(task) {
  return ['# Repair the behaviour', '', `The code in \`/app\` has a mistake. It is in ${task.src.map(name => `\`${name}\``).join(' or ')}, or it must be repaired there.`, '', 'After your change, all of this must be true:', '', ...task.proves.map(name => `- ${name}`), '', 'Everything that works today must still work. Do not change what a function is called or how it is used. No packages can be installed and there is no internet. Node.js is ready.', '', 'Your work is checked with tests that you cannot see.', ''].join('\n');
}
/** Write one task folder. The hidden test and the answer never go into the part that the agent sees. */
export function writeTask(task, folder) {
  const id = `node-repair-${task.commit.slice(0, 10)}`; const dir = path.join(folder, id); fs.rmSync(dir, { recursive: true, force: true });
  const put = (name, text) => { const file = path.join(dir, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }; const helpers = [...task.files.keys()].filter(name => name.startsWith('tests/'));
  put('instruction.md', instruction(task));
  put('task.toml', `version = "1.0"\n\n[metadata]\ncategory = "bug-repair"\ntags = ["javascript", "node", "real-fix"]\nchanged_lines = ${task.changed}\nhidden_tests = ${task.passing.length}\ndifficulty = "not measured"\n\n[verifier]\ntimeout_sec = 180.0\n\n[agent]\ntimeout_sec = 900.0\n\n[environment]\nbuild_timeout_sec = 300.0\ncpus = 1\nmemory_mb = 1024\nallow_internet = false\n`);
  put('environment/Dockerfile', 'FROM node:22-bookworm-slim\nWORKDIR /app\nCOPY app/ /app/\n'); put('environment/app/package.json', '{"type":"module","private":true}\n');
  for (const [name, code] of task.files) if (!name.startsWith('tests/')) put(`environment/app/${name}`, code);
  put('tests/verify.mjs', VERIFIER); put('tests/test.sh', '#!/bin/sh\nnode /tests/verify.mjs /app /tests /logs/verifier/reward.txt\n'); put('tests/expected.json', `${JSON.stringify({ run: task.tests, files: helpers, must_pass: task.passing }, null, 1)}\n`); for (const name of helpers) put(`tests/files/${name}`, task.files.get(name));
  for (const [name, code] of task.answer) put(`solution/files/${name}`, code); put('solution/solve.sh', '#!/bin/sh\ncp -r /solution/files/. /app/\n');
  return { id, dir };
}
/** Check a written task again from its files alone, the way a buyer would. */
export function auditTask(dir) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'bug-gym-audit-')); const wrong = [];
  const grade = prepare => { const app = path.join(work, crypto.randomBytes(4).toString('hex')); fs.cpSync(path.join(dir, 'environment', 'app'), app, { recursive: true }); prepare(app); const reward = path.join(work, 'reward.txt'); fs.rmSync(reward, { force: true }); execFileSync('node', [path.join(dir, 'tests', 'verify.mjs'), app, path.join(dir, 'tests'), reward], { stdio: 'ignore' }); return fs.readFileSync(reward, 'utf8'); };
  try {
    const answers = fs.readdirSync(path.join(dir, 'solution', 'files'), { recursive: true }).filter(name => name.endsWith('.mjs'));
    if (grade(() => {}) !== '0') wrong.push('the untouched code gets the reward'); if (grade(app => fs.cpSync(path.join(dir, 'solution', 'files'), app, { recursive: true })) !== '1') wrong.push('the answer gets no reward');
    if (grade(app => { for (const name of answers) fs.writeFileSync(path.join(app, name), 'process.exit(0);\n'); }) !== '0') wrong.push('leaving at once gets the reward');
    if (grade(app => { fs.mkdirSync(path.join(app, 'tests'), { recursive: true }); for (const name of JSON.parse(fs.readFileSync(path.join(dir, 'tests', 'expected.json'), 'utf8')).run) { fs.mkdirSync(path.dirname(path.join(app, name)), { recursive: true }); fs.writeFileSync(path.join(app, name), "import test from 'node:test'; test('x', () => {});\n"); } }) !== '0') wrong.push('a replaced test gets the reward');
    const shown = fs.readdirSync(path.join(dir, 'environment'), { recursive: true }); if (shown.some(name => /test|solution|expected/i.test(name) && /(^|\/)(tests|solution)\//.test(name))) wrong.push('the agent can see a hidden file');
  } catch (error) { wrong.push(String(error.message).slice(0, 120)); } finally { fs.rmSync(work, { recursive: true, force: true }); }
  return wrong;
}
