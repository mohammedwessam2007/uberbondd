import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { EMAIL_RULES_READ, beat, healthReport, lastRun, runTool, writeBoot } from '../src/phone-health.mjs';
import { openEngine, readTargets, runRound } from '../src/phone-engine.mjs';
import { POLICY_FRESHNESS_DAYS } from '../src/global-policy-evidence.mjs';

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'phone-')); const NOW = Date.parse('2026-12-26T12:00:00Z'); const root = path.join(import.meta.dirname, '..'); const wait = ms => new Promise(resolve => { setTimeout(resolve, ms); });

test('health names what stops the phone, and what can wait', async () => {
  const dir = folder(); const all = { tool: name => `/bin/${name}`, browser: () => '/bin/chromium', run: async () => ({ ok: true, text: '{"percentage":80,"plugged":"UNPLUGGED"}' }), space: () => 9e9, home: folder(), now: NOW }; const lines = async extra => Object.fromEntries((await healthReport(dir, { ...all, ...extra })).list.map(item => [item.name, item]));
  assert.equal((await healthReport(dir, all)).ready, true); assert.match((await lines())['Termux:API app'].text, /80%, not charging/);
  assert.equal((await healthReport(dir, { ...all, tool: name => name === 'termux-wake-lock' ? null : 'x' })).ready, false); assert.match((await lines({ tool: () => null }))['Keep awake'].text, /termux-api/); assert.equal((await lines({ space: () => 1e6 })).Storage.ok, false); assert.equal((await lines({ node: '18.1.0' })).Node.ok, false); assert.equal((await lines({ run: async () => ({ ok: false, text: '' }) }))['Termux:API app'].ok, false);
  const slow = Date.now(); assert.equal((await runTool('sleep', ['30'], 200)).ok, false); assert.ok(Date.now() - slow < 5000, 'a tool that hangs does not hang the check');
});

test('old email rules are said first and loudly, and never stop the engine', async () => {
  const report = now => healthReport(folder(), { now: Date.parse(now), tool: name => `/bin/${name}`, browser: () => '/bin/chromium', run: async () => ({ ok: true, text: '{}' }), space: () => 9e9, home: folder() });
  const old = await report('2026-12-26T12:00:00Z'); assert.equal(old.ready, true); assert.equal(old.list[0].name, 'Email rules'); assert.equal(old.list[0].ok, false); assert.equal(old.warnings.length, 1); assert.match(old.warnings[0], /do not send cold email.*email provider rules \(read 2026-10-03\).*read the old rules again/s); assert.doesNotMatch(old.warnings[0], /country guide \(read/);
  for (const wrong of ['2020-01-01T00:00:00Z', '2030-01-01T00:00:00Z']) assert.match((await report(wrong)).warnings[0], /country guide.*email provider/s, wrong);
  assert.equal((await report('2026-12-26T12:00:00Z')).list.filter(item => item.name === 'Email rules').length, 1);
});

test('the dates of the rules are the dates in their sources', () => {
  const [, day, month, year] = /read on\s*(?:\/\/\s*)?(\d{1,2}) (\w+) (\d{4})/.exec(fs.readFileSync(path.join(root, 'src', 'mail-rules.mjs'), 'utf8'));
  assert.equal(new Date(`${day} ${month} ${year} UTC`).toISOString().slice(0, 10), EMAIL_RULES_READ.countryGuide);
  const rows = JSON.parse(fs.readFileSync(path.join(root, 'policy', 'outreach', 'global-policy-evidence.json'), 'utf8')).rows.filter(row => row.authorityType === 'PROVIDER_POLICY' && row.ruleId.startsWith('provider:'));
  assert.ok(rows.length); assert.equal(rows.map(row => row.lastVerifiedAt.slice(0, 10)).sort()[0], EMAIL_RULES_READ.emailProvider, 'the oldest provider reading counts');
  assert.equal(EMAIL_RULES_READ.validDays, POLICY_FRESHNESS_DAYS.PROVIDER_POLICY);
});

test('it knows if you stopped it or Android did', () => {
  const dir = folder(); assert.equal(lastRun(dir, NOW).state, 'first'); beat(dir, { startedAt: 1, now: NOW - 5 * 3_600_000 }); assert.match(lastRun(dir, NOW).text, /cut off on 2026-12-26 07:00.*about 5 hours/); assert.equal(lastRun(dir, NOW - 5 * 3_600_000 + 1000).state, 'running'); beat(dir, { startedAt: 1, now: NOW, clean: true }); assert.equal(lastRun(dir, NOW + 1e9).state, 'clean'); fs.writeFileSync(path.join(dir, 'alive.json'), '{'); assert.equal(lastRun(dir, NOW).state, 'first');
});

test('damaged data is replaced by the last good copy and kept for you', () => {
  const dir = folder(); const engine = openEngine(dir); engine.state.sites['a.example'] = { host: 'a.example', status: 'fine' }; engine.save(); engine.backup(); engine.state.sites['b.example'] = { host: 'b.example', status: 'fine' }; engine.save();
  const file = path.join(dir, 'state.json'); fs.writeFileSync(file, fs.readFileSync(file, 'utf8').slice(0, 40)); engine.backup(); const again = openEngine(dir); assert.equal(again.repaired, true); assert.deepEqual(Object.keys(again.state.sites), ['a.example'], 'a damaged file never replaces the good copy'); assert.ok(fs.readdirSync(dir).some(name => name.startsWith('state.broken-'))); assert.equal(openEngine(dir).repaired, false);
  fs.writeFileSync(file, ''); fs.rmSync(path.join(dir, 'state.backup.json')); assert.deepEqual(openEngine(dir).state.sites, {}, 'without a copy it starts new and does not crash');
});

test('a hard stop in the middle of saving loses nothing', async () => {
  const dir = folder(); const code = `import { openEngine } from ${JSON.stringify(path.join(root, 'src', 'phone-engine.mjs'))}; const e = openEngine(${JSON.stringify(dir)}); console.log('go'); for (let n = 1; ; n += 1) { e.state.sites = Object.fromEntries(Array.from({ length: 3000 }, (_, i) => ['s' + i, { host: 's' + i, n }])); e.save(); }`;
  for (let round = 0; round < 4; round += 1) { const child = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise(resolve => { child.stdout.once('data', resolve); }); await wait(120 + round * 53); child.kill('SIGKILL'); await new Promise(resolve => { child.once('close', resolve); }); if (!fs.existsSync(path.join(dir, 'state.json'))) continue; const engine = openEngine(dir); assert.equal(engine.repaired, false); assert.equal(new Set(Object.values(engine.state.sites).map(site => site.n)).size, 1, 'one whole version, never half of two'); }
  assert.ok(fs.existsSync(path.join(dir, 'state.json')));
});

test('the start file runs again after a crash and stops when you stop it', () => {
  const home = folder(); const dir = path.join(folder(), "it's here"); fs.mkdirSync(dir); const engine = path.join(home, 'engine.mjs'); const count = path.join(home, 'count'); fs.writeFileSync(engine, `import fs from 'node:fs'; const n = fs.existsSync(${JSON.stringify(count)}) ? Number(fs.readFileSync(${JSON.stringify(count)}, 'utf8')) + 1 : 1; fs.writeFileSync(${JSON.stringify(count)}, String(n)); process.exit(n < 3 ? 1 : 0);`);
  const file = writeBoot({ engine, dir, home }); const bin = path.join(home, 'bin'); fs.mkdirSync(bin); for (const tool of ['termux-wake-lock', 'sleep']) { fs.writeFileSync(path.join(bin, tool), '#!/bin/sh\n', { mode: 0o755 }); } execFileSync('sh', [file], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` }, timeout: 20_000 }); assert.equal(fs.readFileSync(count, 'utf8'), '3');
});

test('your own lists replace the map, and a bad list breaks nothing', async () => {
  const dir = folder(); openEngine(dir); const config = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8')); fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ ...config, tenders: false, plugins: false, markets: false, land: false })); fs.writeFileSync(path.join(dir, 'sites.txt'), '# none yet\n'); const engine = openEngine(dir);
  let asked = 0; await runRound(engine, { askMap: async () => { asked += 1; return []; }, now: () => NOW }); assert.equal(asked, 0);
  const file = path.join(dir, 'targets.json'); fs.writeFileSync(file, '{'); assert.equal(readTargets(engine), 0); fs.writeFileSync(file, JSON.stringify([{ slug: 'chrome/abc', name: 'Tool', installs: 5, page: 'https://example.org/', profile: 'javascript:x' }, { slug: '__proto__', name: 'x', installs: 5, page: 'https://example.org/' }, { slug: 'x', name: 'x', installs: 5, page: 'javascript:x' }, null])); assert.equal(readTargets(engine), 1); assert.equal(engine.state.plugins['chrome/abc'].profile, null); engine.state.plugins['chrome/abc'].status = 'hidden'; assert.equal(readTargets(engine), 0); assert.equal(engine.state.plugins['chrome/abc'].status, 'hidden');
});

test('the outreach package stops at ten and never writes twice', () => {
  const dir = folder(); const list = path.join(dir, 'targets.json'); fs.writeFileSync(list, JSON.stringify(Array.from({ length: 14 }, (_, index) => ({ slug: `tool-${index}`, name: `Tool <${index}>`, email: `a${index}@example.org`, installs: 20_000, unit: 'users', updated: '2024-01-01', page: 'https://example.org/', message: 'Hi\n[YOUR NAME]' }))));
  const run = (...args) => spawnSync(process.execPath, [path.join(root, 'apps', 'phone-engine', 'parts', 'outreach.mjs'), list, ...args], { encoding: 'utf8', env: { ...process.env, SENDER_NAME: 'Sam' } }); assert.match(run().stdout, /^10 messages/); const page = fs.readFileSync(path.join(dir, 'today.html'), 'utf8'); assert.match(page, /mailto:a0@example\.org/); assert.match(page, /Tool &#60;0&#62;/); assert.match(page, /Sam/);
  assert.equal(run('sent', '1').status, 0); assert.equal(run('sent', '1').status, 1); assert.equal(run('stop', '1').status, 0); assert.match(run().stdout, /^9 messages/); assert.doesNotMatch(fs.readFileSync(path.join(dir, 'today.html'), 'utf8'), /mailto:a0@/); for (let number = 2; number <= 10; number += 1) run('sent', String(number)); assert.equal(run('sent', '11').status, 1, 'ten a day'); assert.match(run().stdout, /^0 messages/);
});
