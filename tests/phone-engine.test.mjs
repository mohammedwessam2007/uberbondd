// The phone engine, run with the real website checker on made-up websites.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { probeInquiryPath } from '../src/inquiry-path-probe.mjs';
import { mailFixes, pageFixes, publicDns } from '../src/site-fixes.mjs';
import { bidChecklist, bidTask, renewalMessage, findTenders, openTenderQuery, readTender, readWinners, tenderMessage, TENDER_DEFAULTS } from '../src/tender-engine.mjs';
import { profile } from '../src/contract-graph.mjs';
import { builderCredit, builderMessage, decide, fixSheet, hideTender, openEngine, overview, runRound as realRound, setVerdict, RECHECK_AFTER_MS } from '../src/phone-engine.mjs';
import { pageHandler, renderPage } from '../src/phone-page.mjs';

const runRound = (engine, options) => realRound(engine, { mail: async () => [], dead: async () => [], film: async () => ({ ok: true, film: null, reason: 'test', covered: [], missing: [], errors: [] }), tenders: async () => { throw new Error('not in this test'); }, ...options });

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
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ areas: ['austin'], tenders: false, plugins: false, markets: false, land: false, ...config }));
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

test('after a busy answer the map gets one question in three hours, also after a restart', async () => {
  const engine = engineWith(); let questions = 0; const askMap = async () => { questions += 1; throw new Error('busy'); };
  const first = await runRound(engine, { askMap, now: () => START });
  assert.match(first.note, /busy/);
  for (const hours of [0.5, 1, 2, 2.9]) await runRound(openEngine(engine.dir), { askMap, now: () => START + hours * HOUR });
  assert.equal(questions, 1);
  await runRound(openEngine(engine.dir), { askMap, now: () => START + 3 * HOUR });
  assert.equal(questions, 2);
});

test('after a good answer the map waits a day, and your own list needs no map', async () => {
  const engine = engineWith(); let questions = 0; const askMap = async () => { questions += 1; return []; };
  for (const hours of [0, 5, 23]) await runRound(openEngine(engine.dir), { askMap, now: () => START + hours * HOUR });
  assert.equal(questions, 1);
  fs.writeFileSync(path.join(engine.dir, 'sites.txt'), '# mine\nwww.a.example/contact\nhttps://a.example\nnot a site\nlocalhost\n');
  const { probe } = world({ 'www.a.example': page('') }); const again = openEngine(engine.dir);
  const result = await runRound(again, { probe, askMap, now: () => START + 23 * HOUR });
  assert.deepEqual([result.added, result.checked, Object.keys(again.state.sites)], [1, 1, ['a.example']]);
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
  assert.doesNotMatch(renderPage(engine, 'secret', Date.now(), 'websites').html, /<script>alert/);
  const server = http.createServer((request, response) => handler(request, response)); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address(); const handler = pageHandler(engine, { token: 'secret', port }); const base = `http://127.0.0.1:${port}`;
  const post = fields => fetch(`${base}/do`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ action: 'verdict', host: 'a.example', verdict: 'real', token: 'secret', ...fields }) }).then(response => response.status);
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

const notice = (extra = {}) => ({ 'publication-number': '100-2026', 'notice-title': { eng: 'Ireland – Translation' }, 'buyer-name': { eng: ['City Council'] }, 'buyer-country': ['IRL'], 'main-classification-proc': ['79530000'], 'deadline-receipt-tender-date-lot': ['2027-03-01+01:00', '2027-02-01+01:00'], 'estimated-value-proc': '250000', 'estimated-value-cur-proc': 'EUR', 'document-url-lot': ['javascript:alert(1)', 'https://docs.example/1'], ...extra });
const won = (number, names, extra = {}) => ({ 'publication-number': number, 'publication-date': '2026-05-01+02:00', 'winner-name': { eng: names }, ...extra });

test('contracts: the earliest closing day, only safe links, incomplete notices left out', () => {
  const tender = readTender(notice());
  assert.deepEqual([tender.deadline, tender.value, tender.documents], ['2027-02-01', 250000, 'https://docs.example/1']);
  assert.equal(readTender(notice({ 'deadline-receipt-tender-date-lot': [] })), null); assert.equal(readTender(notice({ 'publication-number': '../x' })), null);
  assert.match(openTenderQuery(TENDER_DEFAULTS), /submission-language=ENG/);
  assert.doesNotMatch(openTenderQuery({ ...TENDER_DEFAULTS, tenderCountries: ['IRL', 'X) OR (a=b'] }), /\bOR\b/, 'settings cannot change the question');
});

test('past winners: counted once per notice, joined by name, size only when it is certain', () => {
  const winners = readWinners([won('1-2025', ['Sample Words Ltd', 'Sample Words Ltd']), won('2-2026', ['SAMPLE WORDS LTD.'], { 'winner-size': ['sme'], 'winner-internet-address': ['www.words.example'] }), won('3-2026', ['Big Corp'], { 'winner-size': ['large'] }), won('4-2026', ['A', 'B'], { 'winner-size': ['sme'] })]);
  assert.deepEqual(winners.map(company => [company.name, company.wins, company.small]), [['Sample Words Ltd', 2, true], ['A', 1, null], ['B', 1, null], ['Big Corp', 1, false]]);
  assert.equal(winners[0].website, 'https://www.words.example');
});

test('contracts are looked for once a day, saved, shown, and hidden with a tap', async () => {
  const engine = engineWith({ websites: false, tenders: true }); const questions = [];
  const past = won('1-2025', ['Sample Words Ltd'], { 'winner-size': ['sme'], 'buyer-country': ['IRL'], 'main-classification-proc': ['79530000'], 'buyer-name': { eng: ['City Council'] } });
  const ending = { ...past, 'publication-number': '7-2026', 'winner-name': { eng: ['Old Holder Ltd'] }, 'contract-duration-end-date-lot': ['2027-05-01Z'], 'received-submissions-type-code': ['tenders'], 'received-submissions-type-val': ['1'] };
  const ask = async question => { questions.push(question.query);
    if (question.query.startsWith('publication-number IN')) return [{ 'publication-number': '100-2026', 'award-criterion-description-lot': { eng: ['Quality of the team'] }, 'identifier-lot': ['LOT-1', 'LOT-2'], 'selection-criteria-source': ['epo-sub-espd'], 'submission-url-lot': ['javascript:x', 'https://bids.example/'] }];
    if (question.query.includes('contract-duration-end-date-lot>=')) return [ending];
    return question.query.includes('can-standard') ? [past] : [notice(), notice({ 'publication-number': '101-2026', 'deadline-receipt-tender-date-lot': ['2026-12-30Z'] })]; };
  const tenders = options => findTenders({ ...options, ask, pause: async () => {} });
  const first = await runRound(engine, { tenders, now: () => START });
  assert.deepEqual([first.newTenders, first.newRenewals, first.tenderError], [1, 1, undefined], 'a contract that closes in 4 days is too late');
  await runRound(openEngine(engine.dir), { tenders, now: () => START + 23 * HOUR }); assert.equal(questions.length, 4, 'open, details, past winners once, ending soon');
  const [tender] = overview(engine).tenders; const message = tenderMessage(tender, tender.winners[0], 'Mohamed');
  assert.match(message, /you won a public contract of this kind in the last three years/); assert.match(message, /EUR 250,000/);
  const list = bidChecklist(tender); assert.match(list, /Quality of the team/); assert.match(list, /2 lots/); assert.match(list, /ESPD/); assert.match(list, /https:\/\/bids\.example/); assert.doesNotMatch(list, /javascript/); assert.match(list, /The must-haves\. The notice does not list them/);
  assert.match(bidTask(tender, tender.winners[0]), /Never invent a certificate/);
  const [renewal] = overview(engine).renewals; assert.deepEqual([renewal.bids, renewal.ends, renewal.rivals.map(item => item.name)], [1, '2027-05-01', ['Sample Words Ltd']], 'the holder is not its own rival');
  assert.match(renewalMessage(renewal, renewal.rivals[0], 'M'), /If the buyer offers it again/);
  const record = profile(openEngine(engine.dir).graph, 'sample words LTD.'); assert.deepEqual([record.won, record.buyers[0].name, record.rivals[0].name], [1, 'City Council', 'Old Holder Ltd']);
  assert.match(renderPage(engine, 'secret', START, 'contracts').html, /36 days left[\s\S]*Companies that won this kind before: 1[\s\S]*Ending soon \(1\)/);
  assert.equal(hideTender(engine, 'constructor'), false); assert.equal(hideTender(engine, tender.number), true);
  assert.equal(overview(engine).tenders.length, 0); assert.equal((await runRound(engine, { tenders, now: () => START + 25 * HOUR })).newTenders, 0, 'a hidden contract does not come back');
  await runRound(engine, { tenders, now: () => Date.parse('2027-05-02T00:00:00Z') }); assert.deepEqual([Object.keys(engine.state.tenders), Object.keys(engine.state.renewals).filter(key => key !== '7-2026')], [[], []], 'closed contracts are removed');
});

test('a question that fails in the middle keeps what was found before it', async () => {
  let count = 0; const ask = async () => { count += 1; if (count === 4) throw new Error('TED answered 429'); return count === 1 ? [notice()] : []; };
  const found = await findTenders({ config: TENDER_DEFAULTS, ask, pause: async () => {}, now: START });
  assert.deepEqual([found.tenders.length, found.problem], [1, 'TED answered 429']);
});

test('a tender service that fails does not stop the websites', async () => {
  const engine = engineWith({ tenders: true }); const { probe } = world({ 'a.example': page('') });
  const result = await runRound(engine, { probe, tenders: async () => { throw new Error('TED answered 429'); }, askMap: async () => businesses(['a.example']), now: () => START });
  assert.equal(result.checked, 1); assert.match(result.tenderError, /429/);
});

test('small fixes: only what the code really lacks', () => {
  const codes = html => pageFixes(html).map(item => `${item.code}:${item.count}`);
  assert.deepEqual(codes('<html><meta name=viewport content="width=device-width, user-scalable=no"><img src=a><img src=b alt=""><img src=p width="1"><input name=q></html>'), ['PAGE_WITHOUT_LANGUAGE:1', 'IMAGE_WITHOUT_TEXT:1', 'FIELD_WITHOUT_NAME:1', 'ZOOM_BLOCKED:1']);
  assert.deepEqual(codes('<html lang=en><meta name="viewport" content="width=device-width, maximum-scale=5"><label for="e">Email</label><input id="e"><label>Name <input name="n"></label><input type="hidden"><input type="submit"><input placeholder="Phone"><input aria-label="Zip"><img alt src=x><script>"<img src=y>"</script><!-- <input> --></html>'), []);
});

test('mail records: missing, double, inherited, and silent when DNS fails', async () => {
  const dns = records => async (name, type) => { const value = records[`${type} ${name}`]; if (value instanceof Error) throw value; return value ?? []; };
  const codes = async (host, records) => (await mailFixes(host, dns(records))).map(item => item.code);
  assert.deepEqual(await codes('a.example', { 'MX a.example': ['1 smtp.google.com.'] }), ['NO_DMARC', 'NO_SPF']);
  assert.deepEqual(await codes('a.example', { 'MX a.example': ['1 m.'], 'TXT a.example': ['v=spf1 -all', 'v=spf1 ~all'], 'TXT _dmarc.a.example': ['v=DMARC1; p=none'] }), ['TWO_SPF']);
  assert.deepEqual(await codes('shop.a.example', { 'MX shop.a.example': ['1 m.'], 'TXT shop.a.example': ['v=spf1 -all'], 'TXT _dmarc.a.example': ['v=DMARC1; p=reject'] }), []);
  assert.deepEqual(await codes('a.example', {}), [], 'a domain without mail needs nothing'); assert.deepEqual(await codes('a.example', { 'MX a.example': ['0 .'] }), []);
  assert.deepEqual(await codes('a.example', { 'MX a.example': ['1 m.'], 'TXT _dmarc.a.example': new Error('timeout') }), [], 'no answer is not a missing record');
  const reply = body => async () => new Response(JSON.stringify(body));
  assert.deepEqual(await publicDns('a.example', 'TXT', reply({ Status: 0, Answer: [{ type: 5, data: 'x.' }, { type: 16, data: '"v=spf1 include:a" " ~all"' }] })), ['v=spf1 include:a ~all']);
  await assert.rejects(publicDns('a.example', 'TXT', reply({ Status: 2 })), /status 2/);
});

test('the fix sheet of a builder', async () => {
  const engine = engineWith(); const { probe } = world({ 'a.example': page('', CREDIT) });
  await runRound(engine, { probe, mail: async () => [{ code: 'NO_DMARC', count: 1, fix: 'Add a TXT record.' }], askMap: async () => businesses(['a.example']), now: () => START });
  const [builder] = overview(engine).builders; const sheet = fixSheet(builder);
  assert.match(sheet, /a\.example\n- a page that does not say its language/); assert.match(sheet, /no DMARC record/);
  assert.equal(builderMessage(builder, 'M'), null, 'small fixes alone do not count as a real problem');
});
