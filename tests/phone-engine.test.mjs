// The phone engine, run with the real website checker on made-up websites.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { probeInquiryPath } from '../src/inquiry-path-probe.mjs';
import { builderCredit, builderMessage, decide, openEngine, overview, pageHandler, renderPage, runRound, setVerdict, RECHECK_AFTER_MS } from '../src/phone-engine.mjs';

const HOUR = 60 * 60 * 1000; const START = Date.parse('2026-12-26T08:00:00Z');
const page = (body, credit = '') => `<html><head><title>Pipes</title></head><body><p>Plumbing</p>${body}<footer>${credit}</footer></body></html>`;
const DEAD_FORM = '<form method="post" action="https://dead-form.example/send"><input name="email" type="email"><input name="phone" type="tel"><textarea name="message"></textarea></form>';
const CREDIT = 'Website by <a href="https://www.good-web.example/hello?x=1">Good Web Co</a>';
const temporary = () => fs.mkdtempSync(path.join(os.tmpdir(), 'phone-engine-'));

function world(pages, options = {}) {
  const requests = [];
  const probe = settings => probeInquiryPath({
    ...settings, delayMs: 0, sleep: async () => {}, urlGuard: async url => new URL(url),
    lookupImpl: async host => { if (host.startsWith('dead-')) throw Object.assign(new Error('no such host'), { code: 'ENOTFOUND' }); return { address: '203.0.113.5' }; },
    fetchImpl: async url => {
      requests.push(url); const address = new URL(url);
      if (options.down?.()) throw Object.assign(new Error('down'), { code: 'ENETUNREACH' });
      if (address.pathname === '/robots.txt') return new Response('', { status: 200 });
      const body = pages[address.hostname];
      return new Response(body ?? 'missing', { status: body ? 200 : 404 });
    }
  });
  return { probe, requests };
}
const businesses = hosts => hosts.map(host => ({ website: `https://${host}/`, company: `Shop ${host}`, niche: 'trades' }));
function engineWith(config = {}) {
  const dir = temporary();
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ areas: ['austin'], ...config }));
  return openEngine(dir);
}

test('the whole path: map, check, second check, tap, message', async () => {
  const engine = engineWith();
  const { probe } = world({ 'a.example': page(DEAD_FORM, CREDIT), 'b.example': page('<a href="tel:+15125550100">(512) 555-0100</a>', CREDIT) });
  const first = await runRound(engine, { probe, askMap: async () => businesses(['a.example', 'b.example']), now: () => START });
  assert.deepEqual([first.asked, first.added, first.checked, first.newProblems.length], [true, 2, 2, 0]);
  assert.equal(engine.state.sites['a.example'].status, 'recheck'); assert.equal(engine.state.sites['b.example'].status, 'fine');

  const early = await runRound(engine, { probe, now: () => START + RECHECK_AFTER_MS - 1 });
  assert.equal(early.rechecked, 0, 'one look is never enough, and the second is not rushed');
  const second = await runRound(engine, { probe, now: () => START + RECHECK_AFTER_MS });
  assert.equal(second.newProblems[0].host, 'a.example');

  let [builder] = overview(engine).builders;
  assert.deepEqual([builder.host, builder.name, builder.url, builder.sites, builder.waiting], ['good-web.example', 'Good Web Co', 'https://www.good-web.example/', 2, 1]);
  assert.equal(builderMessage(builder, 'M'), null, 'no message before a person says it is real');
  assert.equal(setVerdict(engine, 'a.example', 'real'), true);
  [builder] = overview(engine).builders;
  const message = builderMessage(builder, 'Mohamed');
  assert.match(message, /Hi Good Web Co team/); assert.match(message, /a\.example: The contact form points to a web address that does not exist/); assert.doesNotMatch(message, /b\.example|\$/);
  assert.equal(openEngine(engine.dir).state.sites['a.example'].verdict, 'real', 'the answer survives a restart');
});

test('a problem that is gone at the second check is dropped', async () => {
  const pages = { 'a.example': page(DEAD_FORM) }; const { probe } = world(pages); const engine = engineWith();
  await runRound(engine, { probe, askMap: async () => businesses(['a.example']), now: () => START });
  pages['a.example'] = page('');
  await runRound(engine, { probe, now: () => START + 2 * HOUR });
  assert.equal(engine.state.sites['a.example'].status, 'fine'); assert.equal(overview(engine).toJudge.length, 0);
});

test('a button that dials another number than it shows is never counted', async () => {
  const { probe } = world({ 'a.example': page('<a href="tel:5125550111">(512) 555-0199</a>') }); const engine = engineWith();
  await runRound(engine, { probe, askMap: async () => businesses(['a.example']), now: () => START });
  assert.equal(engine.state.sites['a.example'].status, 'fine');
});

test('the map gets one question a day, also after a failure or a restart', async () => {
  const engine = engineWith(); let questions = 0; const askMap = async () => { questions += 1; throw new Error('busy'); };
  const first = await runRound(engine, { askMap, now: () => START });
  assert.match(first.note, /busy/);
  for (const hours of [0.5, 1, 12, 23]) await runRound(openEngine(engine.dir), { askMap, now: () => START + hours * HOUR });
  assert.equal(questions, 1);
  await runRound(openEngine(engine.dir), { askMap, now: () => START + 24 * HOUR });
  assert.equal(questions, 2);
});

test('the limits per round and per day hold', async () => {
  const hosts = Array.from({ length: 12 }, (_, index) => `s${index}.example`);
  const { probe } = world(Object.fromEntries(hosts.map(host => [host, page('')]))); const engine = engineWith({ sitesPerDay: 6, sitesPerRound: 4 });
  const askMap = async () => businesses(hosts); const counts = [];
  for (let index = 0; index < 4; index += 1) counts.push((await runRound(engine, { probe, askMap, now: () => START + index * HOUR })).checked);
  assert.deepEqual(counts, [4, 2, 0, 0]);
  assert.equal((await runRound(engine, { probe, askMap, now: () => START + 24 * HOUR })).checked, 4);
  assert.equal(openEngine(engineWith({ sitesPerDay: 99999, sitesPerRound: 500 }).dir).config.sitesPerDay, 200, 'the settings cannot turn it into a flood');
});

test('no internet changes nothing, also when it stops in the middle', async () => {
  const engine = engineWith(); let asked = false;
  await runRound(engine, { online: async () => false, askMap: async () => { asked = true; return []; }, now: () => START });
  assert.equal(asked, false);
  let connected = true; const { probe } = world({ 'a.example': page('') }, { down: () => !connected });
  await runRound(engine, { probe, askMap: async () => { connected = false; return businesses(['a.example']); }, online: async () => connected, now: () => START });
  assert.equal(engine.state.sites['a.example'].status, 'new', 'a lost connection is not a bad website'); assert.equal(engine.state.checkedToday, 0);
  connected = true; await runRound(engine, { probe, now: () => START + HOUR });
  assert.equal(engine.state.sites['a.example'].status, 'fine');
});

test('the builder is read only from a real credit', () => {
  const credit = html => builderCredit(html, 'https://shop.example/')?.name ?? null;
  assert.equal(credit('<p>Site by <a href="https://x-web.example">X Web</a></p>'), 'X Web');
  assert.equal(credit('<a href="https://x-web.example">Website Design by X Web</a>'), 'X Web');
  assert.equal(credit('Designed &amp; developed by <a href="https://x-web.example"><img src="l.png" alt="X Web logo"></a>'), 'X Web logo');
  assert.equal(credit('Powered by <a href="https://wordpress.org">WordPress</a>'), null, 'a platform is not an agency');
  assert.equal(credit('Our partner <a href="https://supplier.example">Supplier</a>'), null);
  assert.equal(credit('Website by <a href="/about">us</a>'), null);
  assert.equal(credit('Website by <a href="javascript:alert(1)">X</a>'), null);
});

test('the stop rule', () => {
  assert.match(decide(39, 9, false), /Too early/); assert.match(decide(40, 4, true), /Mark every problem/);
  assert.match(decide(40, 4, false), /Worth selling/); assert.match(decide(40, 2, false), /only to web agencies/);
  assert.match(decide(40, 1, false), /Stop/); assert.match(decide(400, 10, false), /Stop/, 'more websites do not hide a low rate');
});

test('results cannot be saved inside a git repository', () => {
  assert.throws(() => openEngine(path.join(import.meta.dirname, '..', 'engine-results')), /git repository/);
});

test('the page escapes website text and refuses other senders', async () => {
  const engine = engineWith(); const evil = '<script>alert(1)</script>';
  engine.state.sites['a.example'] = { host: 'a.example', url: 'https://a.example/', name: evil, kind: 'trades', area: 'austin', status: 'problem', verdict: null, builder: { host: 'w.example', url: 'https://w.example/', name: evil }, found: [{ code: 'TEL_LINK_MALFORMED', key: 'k', title: evil, page: 'https://a.example/', excerpt: evil }] };
  assert.doesNotMatch(renderPage(engine, 'secret').html, /<script>alert/);
  const server = http.createServer((request, response) => handler(request, response)); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address(); const handler = pageHandler(engine, { token: 'secret', port }); const base = `http://127.0.0.1:${port}`;
  const post = fields => fetch(`${base}/verdict`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ host: 'a.example', verdict: 'real', token: 'secret', ...fields }) }).then(response => response.status);
  try {
    assert.equal((await fetch(base)).status, 200);
    assert.equal(await post({ token: 'guess' }), 403); assert.equal(await post({ host: '__proto__' }), 409); assert.equal(await post({ verdict: 'maybe' }), 409);
    assert.equal(engine.state.sites['a.example'].verdict, null);
    const foreign = await new Promise(resolve => http.get({ host: '127.0.0.1', port, headers: { host: 'evil.example' } }, response => { response.resume(); resolve(response.statusCode); }));
    assert.equal(foreign, 403, 'another website cannot read the page through a renamed address');
    assert.equal(await post({}), 303); assert.equal(engine.state.sites['a.example'].verdict, 'real');
  } finally { server.close(); server.closeAllConnections(); }
});

test('the single file for the phone is built from the current code and starts alone', () => {
  const file = path.join(import.meta.dirname, '..', 'apps', 'phone-engine', 'engine.mjs');
  execFileSync(process.execPath, [path.join(import.meta.dirname, '..', 'scripts', 'build-phone-engine.mjs'), '--check'], { stdio: 'pipe' });
  const dir = temporary(); const alone = path.join(dir, 'engine.mjs'); fs.copyFileSync(file, alone);
  const output = execFileSync(process.execPath, [alone, 'status', '--folder', path.join(dir, 'data')], { cwd: dir, encoding: 'utf8' });
  assert.match(output, /Not started yet/);
});
