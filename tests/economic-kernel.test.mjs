import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { LEDGER_FILE, PODS, definePod, formatReport, kernelReport, leakAuditor, orphanSniper, recordSpend } from '../src/economic-kernel.mjs';

const DAY = 86_400_000; const NOW = Date.parse('2026-12-26T12:00:00Z'); const root = path.join(import.meta.dirname, '..');
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'kernel-'));
const put = (dir, name, value) => fs.writeFileSync(path.join(dir, name), typeof value === 'string' ? value : JSON.stringify(value));
const pod = (report, name) => report.pods.find(item => item.name === name);
const targets = count => Array.from({ length: count }, (_, i) => ({ slug: `t${i}`, name: `Tool <${i}>`, page: 'https://example.org/', email: `a${i}@example.org`, message: 'Hi' }));
const sent = (count, at, extra = {}) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`k${i}`, { name: `plugin t${i}`, about: 'plugin', at, status: 'sent', ...extra }]));
const sale = (id, total, at = NOW - DAY) => ({ id, total, currency: 'USD', at: new Date(at).toISOString() });
const key = (product, sales, extra = {}) => ({ product, status: 'active', sales, ...extra });
const context = (dir, extra = {}) => ({ folder: dir, now: NOW, warnings: new Set(), ...extra });

test('a pod needs a name, products and all five parts', () => {
  assert.deepEqual(PODS.map(item => item.name), ['orphan-sniper', 'leak-auditor']);
  const good = { name: 'x-pod', products: [], hunt() {}, prove() {}, produce() {}, deliver() {}, measure() {} }; assert.equal(definePod(good).name, 'x-pod');
  for (const bad of [{ ...good, name: 'X' }, { ...good, products: null }, { ...good, deliver: 1 }, null]) assert.throws(() => definePod(bad));
  assert.equal(new Set(PODS.flatMap(item => item.products)).size, PODS.flatMap(item => item.products).length, 'no product earns for two pods');
});

test('an empty folder reports zeros and is private', () => {
  const dir = folder(); const report = kernelReport(dir, { now: NOW });
  for (const item of report.pods) assert.deepEqual([item.verifiedTargets, item.sent, item.replies, item.yes, item.spentCents, item.state, item.return14], [0, 0, 0, 0, 0, 'not started', null]);
  assert.deepEqual([report.unassignedCents, report.warnings], [{}, []]); assert.equal(fs.statSync(path.join(dir, LEDGER_FILE)).mode & 0o777, 0o600);
  assert.match(formatReport(report), /result of the first 14 days: too early/);
  assert.throws(() => kernelReport(path.join(root, 'kernel-data'), { now: NOW }), /git repository/); assert.equal(fs.existsSync(path.join(root, 'kernel-data')), false);
});

test('targets and messages come from files; deliver only prepares', () => {
  const dir = folder(); put(dir, 'targets-monetizable.json', [...targets(12), targets(1)[0], { name: 'no page' }]); put(dir, 'sent.json', { 'plugin t0': { at: NOW - DAY, status: 'stop', about: 'plugin', answeredAt: NOW } });
  const report = pod(kernelReport(dir, { now: NOW }), 'orphan-sniper'); assert.deepEqual([report.verifiedTargets, report.sent, report.replies, report.yes, report.state], [12, 1, 1, 0, 'too early']);
  const before = fs.readFileSync(path.join(dir, 'sent.json'), 'utf8'); const ready = orphanSniper.deliver(context(dir));
  assert.equal(ready.length, 10); assert.ok(!ready.some(item => item.to === 'a0@example.org'), 'who said stop is not prepared again'); assert.equal(fs.readFileSync(path.join(dir, 'sent.json'), 'utf8'), before); assert.deepEqual(orphanSniper.deliver(context(dir, { paused: true })), []);
});

test('a website counts only with two looks far enough apart', () => {
  const dir = folder(); const row = (site, checks, first, second) => `"${site}","p","https://${site}/","e","${checks}","${first}","${second}"`; const at = minutes => new Date(NOW - DAY + minutes * 60_000).toISOString();
  put(dir, 'results.csv', ['"website","problem","page","evidence","checks","first_look","second_look"', row('a.example', 2, at(0), at(60)), row('a.example', 2, at(0), at(60)), row('b.example', 1, at(0), at(60)), row('c.example', 2, at(0), at(1)), row('d.example', '', at(0), ''), row('e.example', 2, at(0), new Date(NOW + DAY).toISOString()), 'half a row "'].join('\n'));
  assert.equal(pod(kernelReport(dir, { now: NOW }), 'leak-auditor').verifiedTargets, 1); assert.deepEqual(leakAuditor.deliver(context(dir)).map(item => item.website), ['a.example']);
  put(dir, 'results.csv', '"website","result","problem","page","evidence"\n"a.example","problem","p","x","e"\n'); const old = kernelReport(dir, { now: NOW }); assert.equal(pod(old, 'leak-auditor').verifiedTargets, 0); assert.match(old.warnings.join(), /no checks column/);
});

test('money is counted once, by product, and the rest is shown apart', () => {
  const dir = folder(); put(dir, 'sales.json', { adjustments: { s2: { a: { amount: 1000 } }, s3: { b: { full: true, amount: 25000 } } }, keys: {
    one: key('plugin-care', [sale('s1', 5000), sale('s1', 5000)]), copy: key('site-repair', [sale('s1', 5000)]), part: key('plugin-rescue', [sale('s2', 9000)]),
    back: key('site-repair', [sale('s3', 25000)], { status: 'refunded' }), again: key('site-repair', [sale('s3', 25000)]), test: key('site-repair', [sale('s4', 100)], { test: true }), other: key('something-else', [sale('s5', 700)]), broken: { product: 'plugin-care' } } });
  const report = kernelReport(dir, { now: NOW });
  assert.equal(pod(report, 'orphan-sniper').revenueCents.USD, 13000); assert.deepEqual(pod(report, 'leak-auditor').revenueCents, {}); assert.deepEqual(report.unassignedCents, { USD: 700 });
  put(dir, 'sales.json', '{'); const broken = kernelReport(dir, { now: NOW }); assert.match(broken.warnings.join(), /sales\.json is damaged/); assert.deepEqual(pod(broken, 'orphan-sniper').revenueCents, {});
});

test('a pod is paused after 14 days with spend or 20 messages and nothing back', () => {
  const state = (messages, days, { spend = 0, reply = false, money = false } = {}) => {
    const dir = folder(); put(dir, 'sent.json', sent(messages, NOW - days * DAY, reply ? { status: 'no', answeredAt: NOW } : {}));
    if (money) put(dir, 'sales.json', { keys: { k: key('plugin-care', [sale('s', 100)]) } }); if (spend) recordSpend(dir, 'orphan-sniper', spend, 'domain', { now: NOW - days * DAY });
    return pod(kernelReport(dir, { now: NOW }), 'orphan-sniper');
  };
  assert.equal(state(25, 13, { spend: 500 }).state, 'too early'); assert.equal(state(25, 14).state, 'paused'); assert.equal(state(19, 30).state, 'running'); assert.equal(state(1, 14, { spend: 500 }).state, 'paused');
  assert.equal(state(25, 30, { reply: true }).state, 'running'); assert.equal(state(25, 30, { money: true }).state, 'running'); assert.equal(state(25, -3, { spend: 1 }).state, 'too early', 'a wrong clock never pauses');
  assert.deepEqual(state(2, 20, { spend: 500 }).return14, { USD: -500 });
});

test('spending is kept, and a damaged ledger is kept aside and said aloud', () => {
  const dir = folder(); recordSpend(dir, 'leak-auditor', 250, 'x', { now: NOW }); recordSpend(dir, 'leak-auditor', 50, '', { now: NOW + DAY });
  assert.equal(pod(kernelReport(dir, { now: NOW + 3 * DAY }), 'leak-auditor').spentCents, 300); assert.equal(pod(kernelReport(dir, { now: NOW + 3 * DAY }), 'leak-auditor').daysWithoutRevenue, 3); assert.equal(pod(kernelReport(dir, { now: NOW - DAY }), 'leak-auditor').daysWithoutRevenue, 0);
  for (const [name, cents] of [['nobody', 1], ['leak-auditor', 0], ['leak-auditor', -5], ['leak-auditor', 1.5], ['leak-auditor', NaN], ['__proto__', 1]]) assert.throws(() => recordSpend(dir, name, cents));
  put(dir, LEDGER_FILE, '{"pods":'); const report = kernelReport(dir, { now: NOW }); assert.match(formatReport(report), /WARNING: The ledger was damaged/); assert.equal(fs.readFileSync(path.join(dir, `kernel-ledger.broken-${NOW}.json`), 'utf8'), '{"pods":');
  put(dir, LEDGER_FILE, { pods: { 'leak-auditor': { spend: [{ cents: -1 }] } } }); assert.match(kernelReport(dir, { now: NOW + 1 }).warnings.join(), /damaged/);
});

test('the status command works on an empty folder', () => {
  const run = (...args) => spawnSync(process.execPath, [path.join(root, 'scripts', 'kernel-status.mjs'), ...args], { encoding: 'utf8' }); const dir = folder();
  const first = run('--folder', dir); assert.equal(first.status, 0); assert.match(first.stdout, /orphan-sniper: not started/);
  assert.match(run('--folder', dir, '--spend', 'orphan-sniper', '1200', 'one', 'domain').stdout, /spent: USD 12\.00/);
  assert.equal(run('--folder', dir, '--spend', 'orphan-sniper', '12.5').status, 1); assert.equal(run('--folder', dir, '--sped').status, 1);
});

test('a sale goes to the worker that its product names, or to the one for its kind', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kernel-pod-')); const put = (name, value) => fs.writeFileSync(path.join(folder, name), JSON.stringify(value)); const at = '2026-12-20T00:00:00Z';
  put('shop.json', { products: { alpha: { kind: 'software' }, beta: { kind: 'service' }, gamma: { kind: 'service', pod: 'orphan-sniper' } } });
  put('sales.json', { keys: Object.fromEntries(['alpha', 'beta', 'gamma', 'lost', '__proto__x'].map((product, n) => [`k${n}`, { product, status: 'active', sales: [{ id: `s${n}`, total: 100 * (n + 1), currency: 'USD', at }] }])) });
  const report = kernelReport(folder, { now: Date.parse('2026-12-26') }); assert.deepEqual(report.pods.map(pod => pod.revenueCents), [{ USD: 400 }, { USD: 200 }]); assert.deepEqual(report.unassignedCents, { USD: 900 });
});
test('a website owner is written to once and the answer is counted', async () => {
  const { noteWebsite } = await import('../src/economic-kernel.mjs'); const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kernel-sent-')); const now = Date.parse('2026-12-26');
  assert.throws(() => noteWebsite(folder, 'a.example', 'yes', { now }), /sent first/); noteWebsite(folder, 'a.example', null, { now }); assert.throws(() => noteWebsite(folder, 'a.example', null, { now })); noteWebsite(folder, 'a.example', 'yes', { now }); const [, pod] = kernelReport(folder, { now }).pods; assert.deepEqual([pod.sent, pod.replies, pod.yes], [1, 1, 1]);
  fs.writeFileSync(path.join(folder, 'leak-sent.json'), '{broken'); assert.throws(() => noteWebsite(folder, 'b.example', null, { now }), /damaged/);
});
