// The parts of the phone engine that other people meet: messages, proof pages,
// requests, client reports and the tool for AI agents.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { contactPaths, deadPaths, generalEmail, joinPaths, pageFacts } from '../src/contact-paths.mjs';
import { mailLink, markAnswer, markSent, whyNot, deskSummary } from '../src/message-desk.mjs';
import { addRequest, forgetOldRequests, introduce, offerText } from '../src/buyer-desk.mjs';
import { CONFIRM_AFTER_MS, recordLook, snapshot, watchDue, watchReport } from '../src/site-watch.mjs';
import { badge, proofPage, reportNumbers, reportPage } from '../src/proof-pages.mjs';
import { publicHandler } from '../src/public-desk.mjs';
import { baskets, buyerFee, dateOf, fillBasket, gapVerdict, studyGaps } from '../src/market-gaps.mjs';
import { landLine, landReport, noteLand, readCity } from '../src/land-radar.mjs';
import { WRITABLE, mailRule, politeEnd } from '../src/mail-rules.mjs';
import { openTenderQuery } from '../src/tender-engine.mjs';
import { isOrphan, orphanMessage, readAddon, readPlugin, scanAddons, scanPlugins } from '../src/orphan-radar.mjs';
import { cell, checkRows, exportDataset } from '../src/dataset-export.mjs';
import { answerAgent, makeKey, serveAgent } from '../src/engine-mcp.mjs';
import { addAwards, GRAPH_LIMIT, profile, searchNames } from '../src/contract-graph.mjs';
import { businessMessage, checkOnce, openEngine, overview, plainProblem, removeProof, runRound, setVerdict } from '../src/phone-engine.mjs';
import { pageHandler, renderPage } from '../src/phone-page.mjs';
import { findBrowser } from '../src/phone-browser.mjs';
import { filmProblem, frameList } from '../src/leak-video.mjs';

const HOUR = 3_600_000; const DAY = 24 * HOUR; const START = Date.parse('2026-12-26T08:00:00Z');
function engineWith(config = {}, files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-desk-'));
  for (const [name, text] of Object.entries({ 'config.json': JSON.stringify({ areas: ['austin'], tenders: false, plugins: false, markets: false, land: false, senderName: 'Mohamed', ...config }), ...files })) fs.writeFileSync(path.join(dir, name), text);
  return openEngine(dir);
}
const problemSite = (host = 'a.example', extra = {}) => ({ host, url: `https://${host}/`, name: 'Blue <Pipe>', kind: 'trades', area: 'austin', status: 'problem', verdict: null, checkedAt: START, confirmedAt: START + HOUR, builder: null, fixes: [], found: [{ code: 'BOOKING_PAGE_GONE', key: 'https://calendly.com/gone', title: 'The booking page answers 404', page: `https://${host}/`, excerpt: '</script><b>x' }], ...extra });
const listen = async handler => { const server = http.createServer(handler); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); return { base: `http://127.0.0.1:${server.address().port}`, close: () => { server.close(); server.closeAllConnections(); } }; };
const reading = html => async ({ website, onPage }) => { onPage({ url: website, html }); return { ok: true, pages: [{ status: 200 }], analysis: { findings: [] }, refusals: [] }; };

test('contact paths are read from real links only, and personal addresses are left alone', () => {
  const paths = contactPaths('<!-- <a href="tel:1"> --><a href="tel:+1 (512) 555-0100">x</a><a href=mailto:jane.doe@a.example>j</a><a href="mailto:Info@A.example?subject=x">i</a><a href="https://wa.me/0100">w</a><a href="https://calendly.com/shop/visit">b</a><a href="https://calendly.com.evil.example/x">e</a><a href="https://calendly.com/">home</a><form><input type="search"></form><form><textarea></textarea></form><script>fbq("init","1")</script>', 'https://a.example/');
  assert.deepEqual(paths, { phones: ['+15125550100'], emails: ['info@a.example', 'jane.doe@a.example'], booking: ['https://calendly.com/shop/visit'], whatsapp: ['https://wa.me/0100'], forms: 1, adTags: ['Meta ads'] });
  assert.equal(generalEmail(paths), 'info@a.example'); assert.equal(generalEmail(contactPaths('<a href="mailto:jane@a.example">', 'https://a.example/')), null);
});

test('a booking page counts as dead only when it says so', async () => {
  const paths = { ...joinPaths([]), booking: ['https://calendly.com/a'], whatsapp: ['https://wa.me/0100555', 'https://wa.me/15125550100', 'https://wa.me/message/ABC123', 'https://wa.me/123'] };
  const codes = async answer => (await deadPaths(paths, { fetchImpl: answer })).map(item => item.code);
  const whatsapp = ['WHATSAPP_NUMBER_BROKEN', 'WHATSAPP_NUMBER_BROKEN'];
  for (const status of [200, 302, 403, 429, 500, 503]) assert.deepEqual(await codes(async () => new Response(null, { status })), whatsapp, String(status));
  for (const status of [404, 410]) assert.deepEqual(await codes(async () => new Response(null, { status })), [...whatsapp, 'BOOKING_PAGE_GONE']);
  assert.deepEqual(await codes(async () => { throw new Error('timeout'); }), whatsapp);
});

test('nobody is written to twice, after a no, or above the daily number', () => {
  const engine = engineWith({ messagesPerDay: 2 }); const about = 'contract';
  assert.equal(markSent(engine, { name: 'Sample Ltd.', about }, START), true); assert.equal(markSent(engine, { name: 'SAMPLE LTD', about }, START), false);
  assert.equal(markSent(engine, { name: 'B', about }, START), true); assert.match(whyNot(engine, 'C', START), /2 messages are done/); assert.equal(whyNot(engine, 'C', START + DAY), null);
  assert.equal(markAnswer(engine, 'sample ltd', 'stop', START), true); assert.match(whyNot(engine, 'Sample Ltd', START + 400 * DAY), /no more messages/);
  assert.equal(markAnswer(engine, 'B', 'constructor', START), false); assert.equal(markAnswer(engine, 'constructor', 'yes', START), false); assert.equal(markSent(engine, { name: '  ', about }, START + DAY), false);
  for (let index = 0; index < 18; index += 1) markSent(engine, { name: `x${index}`, about }, START + (index + 1) * 2 * DAY);
  assert.match(deskSummary(engine).warnings[0], /20 sent and nobody/); markAnswer(engine, 'x3', 'paid', START); assert.deepEqual(deskSummary(engine).warnings, []);
  const link = mailLink({ to: 'info@a.example', subject: 'A & B', body: 'one\ntwo?&cc=x@y.example' }); assert.equal(link, 'mailto:info@a.example?subject=A%20%26%20B&body=one%0D%0Atwo%3F%26cc%3Dx%40y.example');
});

test('a request needs a yes, hides the person, reaches three businesses and is deleted', () => {
  const engine = engineWith(); const fields = { need: 'New roof, call Sara Ali on +1 512 555 0100 or sara@mail.example', area: 'Austin', name: 'Sara Ali', contact: 'sara@mail.example', consent: 'yes' };
  assert.match(addRequest(engine, { ...fields, consent: '' }, START).refused, /Without your yes/); assert.match(addRequest(engine, { ...fields, contact: 'x' }, START).refused, /email address/); assert.equal(addRequest(engine, { ...fields, website: 'spam' }, START).refused, 'spam');
  assert.equal(Object.keys(engine.state.requests).length, 0);
  const saved = addRequest(engine, fields, START); assert.match(saved.consent.text, /up to 3 businesses/); assert.match(addRequest(engine, fields, START).refused, /already/);
  const offer = offerText(saved, 'M'); assert.doesNotMatch(offer, /Sara|Ali|512|mail\.example/); assert.match(offer, /New roof/);
  assert.match(introduce(engine, saved.id, 'Roof One', START), /sara@mail\.example/); assert.equal(introduce(engine, saved.id, 'roof one', START), null);
  introduce(engine, saved.id, 'Two', START); introduce(engine, saved.id, 'Three', START); assert.equal(introduce(engine, saved.id, 'Four', START), null); assert.equal(introduce(engine, 'constructor', 'X', START), null);
  assert.equal(forgetOldRequests(engine, START + 29 * DAY), 0); assert.equal(forgetOldRequests(engine, START + 30 * DAY), 1);
});

test('a client hears about a change only after a second look', () => {
  const good = snapshot({ readable: true, paths: { phones: ['1'], emails: [], booking: [], forms: 1 }, problems: [], fixes: [] }); const bad = { ...good, phones: [], forms: false }; const item = { host: 'c.example' };
  assert.deepEqual(recordLook(item, good, START), []); assert.equal(watchDue(item, START + HOUR), false); assert.equal(watchDue(item, START + DAY), true);
  assert.deepEqual(recordLook(item, { up: false }, START + DAY), []); assert.equal(watchDue(item, START + DAY + CONFIRM_AFTER_MS), true);
  assert.deepEqual(recordLook(item, good, START + DAY + HOUR), [], 'a short break is no news'); assert.equal(item.maybe, undefined);
  recordLook(item, bad, START + 2 * DAY); const changed = recordLook(item, bad, START + 2 * DAY + HOUR);
  assert.deepEqual(changed.map(change => [change.worse, change.text]), [[true, 'The phone number 1 is gone from the website.'], [true, 'The contact form is gone.']]);
  const report = watchReport(item, { senderName: 'M', now: START + 3 * DAY }); assert.match(report, /2026-12-28: The contact form is gone/); assert.match(report, /cannot see if a form message arrives/);
});

test('watched clients are read before others, and a page that failed to load is not a change', async () => {
  const engine = engineWith({ websites: false }, { 'watch.txt': 'https://c.example/x, 14\n' }); let html = '<a href="tel:+15125550100">x</a>'; let refusals = [];
  const probe = async ({ website, onPage }) => { onPage({ url: website, html }); return { ok: true, pages: [{ status: 200 }], analysis: { findings: [] }, refusals }; }; const tools = { probe, mail: async () => [], dead: async () => [] };
  await runRound(engine, { ...tools, now: () => START }); html = ''; refusals = [{ reason: 'FETCH_FAILED' }];
  await runRound(engine, { ...tools, now: () => START + DAY }); assert.equal(engine.state.watch['c.example'].maybe, undefined);
  refusals = []; await runRound(engine, { ...tools, now: () => START + DAY }); const result = await runRound(engine, { ...tools, now: () => START + DAY + HOUR }); assert.equal(result.watched[0].host, 'c.example');
  fs.writeFileSync(path.join(engine.dir, 'watch.txt'), ''); await runRound(engine, { ...tools, now: () => START + 2 * DAY }); assert.deepEqual(engine.state.watch, {});
});

test('Real makes a proof page; a repaired website loses it', async () => {
  const engine = engineWith({ sitesPerDay: 1 }); engine.state.sites = { 'a.example': problemSite(), 'b.example': problemSite('b.example') }; engine.state.mapAskedAt = START;
  for (const host of ['a.example', 'b.example']) assert.equal(setVerdict(engine, host, 'real'), true);
  const filmed = []; const dead = async () => []; const film = async options => { filmed.push(options); fs.mkdirSync(path.dirname(options.output), { recursive: true }); fs.writeFileSync(options.output, 'x'); return { ok: true, film: options.output, bytes: 1, filmedTarget: true, covered: [], missing: [], errors: [], sideways: 0, adTags: [] }; };
  const probe = reading('<p>We repair roofs in Austin every day of the week.</p>');
  await runRound(engine, { probe, film, dead: async () => [{ code: 'BOOKING_PAGE_GONE', key: 'https://calendly.com/gone', title: 't', excerpt: 'e' }], mail: async () => [], now: () => START });
  const { proof } = engine.state.sites['a.example']; assert.deepEqual([proof.state, proof.film.bytes, proof.facts.length], ['ready', 1, 1]); assert.deepEqual(filmed[0].target, { link: 'https://calendly.com/gone' });
  engine.state.sites['b.example'].proof.state = 'wanted'; await runRound(engine, { probe, film, dead, mail: async () => [], now: () => START }); assert.deepEqual([engine.state.sites['b.example'].status, engine.state.sites['b.example'].proof], ['fine', undefined]);
  assert.match(businessMessage(engine.state.sites['a.example'], 'M'), /booking link opens a page that does not exist/); assert.equal(removeProof(engine, 'a.example'), true); assert.equal(fs.existsSync(filmed[0].output), false); assert.equal(removeProof(engine, 'constructor'), false);
});

test('the public website shows only what is meant for others', async () => {
  const engine = engineWith({ contact: 'me@m.example', payLink: 'javascript:alert(1)' }); engine.state.sites['a.example'] = problemSite(); setVerdict(engine, 'a.example', 'real'); engine.state.sites['b.example'] = problemSite('b.example');
  const { proof } = engine.state.sites['a.example']; Object.assign(proof, { state: 'ready', facts: ['</script><script>alert(1)</script>', 'We open at nine every day.', 'We repair all kinds of roofs.', 'Our office is in Austin, Texas.', 'Every quote is free of charge.'] });
  fs.mkdirSync(path.join(engine.dir, 'films')); fs.writeFileSync(path.join(engine.dir, 'films', `${proof.id}.mp4`), '0123456789'); const alerts = [];
  const { base, close } = await listen(publicHandler(engine, { alert: (site, what) => alerts.push(`${site?.host ?? ''} ${what}`) }));
  try {
    const page = await fetch(`${base}/p/${proof.id}/`); const html = await page.text(); assert.equal(page.status, 200); assert.match(html, /noindex/); assert.match(html, /not a page of Blue &#60;Pipe&#62;/); assert.doesNotMatch(html, /<script>alert|<b>x|javascript:alert/); assert.match(page.headers.get('content-security-policy'), /default-src 'none'/);
    for (const address of ['/', '/more', '/state.json', '/p/', '/p/000000000000000000000000/', `/p/${proof.id}/../../state.json`, '/badge/a.example.svg', '/badge/constructor.svg', '/mcp', '//x', '/%2e%2e/config.json']) assert.equal((await fetch(base + address)).status, 404, address);
    assert.equal((await fetch(`${base}/p/null/`)).status, 404);
    const part = await fetch(`${base}/p/${proof.id}/film.mp4`, { headers: { range: 'bytes=2-4' } }); assert.deepEqual([part.status, await part.text(), part.headers.get('content-range')], [206, '234', 'bytes 2-4/10']);
    assert.equal(await (await fetch(`${base}/p/${proof.id}/film.mp4`, { headers: { range: 'bytes=-3' } })).text(), '789'); assert.equal((await fetch(`${base}/p/${proof.id}/film.mp4`, { headers: { range: 'bytes=99-' } })).status, 416);
    for (const what of ['open', 'open', 'play', 'hack']) await fetch(`${base}/p/${proof.id}/seen`, { method: 'POST', body: what }); assert.deepEqual(alerts, ['a.example open', 'a.example play']); assert.equal(proof.seen.open.times, 2); assert.equal(proof.seen.hack, undefined);
    const ask = body => fetch(`${base}/request`, { method: 'POST', body: new URLSearchParams(body) }); const fields = { need: 'A new roof <b>please</b>', area: 'Austin', name: 'Sara', contact: '+1 512 555 0100' };
    const refused = await ask(fields); assert.equal(refused.status, 422); assert.match(await refused.text(), /A new roof &#60;b&#62;/); assert.equal((await ask({ ...fields, consent: 'yes' })).status, 200); assert.equal(alerts.at(-1), ' request'); assert.equal((await ask({ need: 'x'.repeat(7000) })).status, 413);
    removeProof(engine, 'a.example'); assert.equal((await fetch(`${base}/p/${proof.id}/`)).status, 404);
  } finally { close(); }
  const slow = await listen(publicHandler(engine, { perMinute: 2, now: () => START })); try { assert.deepEqual([(await fetch(slow.base)).status, (await fetch(slow.base)).status, (await fetch(slow.base)).status], [404, 404, 429]); } finally { slow.close(); }
});

test('the report needs forty websites, names nobody and leaves out rare problems', () => {
  const engine = engineWith(); for (let index = 0; index < 39; index += 1) engine.state.sites[`s${index}.example`] = problemSite(`s${index}.example`, { status: 'fine', verdict: undefined, found: [], fixes: index < 4 ? [{ code: 'NO_SPF', count: 1, fix: 'f' }] : [] });
  assert.equal(reportNumbers(engine), null); engine.state.sites['z.example'] = problemSite('z.example'); assert.equal(reportNumbers(engine), null, 'a problem that nobody judged is not counted'); engine.state.sites['z.example'].verdict = 'real';
  const numbers = reportNumbers(engine); assert.deepEqual([numbers.websites, numbers.clean, numbers.rows.map(row => [row.code, row.percent])], [40, 88, [['NO_SPF', 10]]]);
  assert.doesNotMatch(reportPage({ numbers, senderName: 'M', nonce: 'n', plain: plainProblem }), /\.example|Blue/);
  assert.match(badge(engine.state.sites['s9.example']), /26 December 2026/); assert.equal(badge(engine.state.sites['s1.example']), null); assert.equal(badge(engine.state.sites['z.example']), null);
});

test('an agent gets clear answers and cannot break the tool', async () => {
  const engine = engineWith({ toolCallsPerDay: 2 }); engine.state.tenders['1-2026'] = { number: '1-2026', title: 'Translation', buyer: 'City', country: 'IRL', value: null, deadline: '2027-02-01', page: 'https://ted.europa.eu/x', documents: null, winners: [], status: 'open', details: null };
  const call = (method, params, options) => answerAgent(engine, JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), { now: START, ...options }); const use = (name, input, options) => call('tools/call', { name, arguments: input }, options);
  assert.equal((await call('initialize', { protocolVersion: '2025-06-18' })).result.protocolVersion, '2025-06-18'); assert.equal((await call('initialize', { protocolVersion: '1900' })).result.protocolVersion, '2025-11-25');
  const names = async options => (await call('tools/list', {}, options)).result.tools.map(tool => tool.name); assert.equal((await names({ check: async () => 1 })).includes('check_website'), true); assert.equal((await names({ check: async () => 1, visitor: true })).includes('check_website'), false);
  assert.match((await use('open_contracts', { words: 'transl' })).result.content[0].text, /1-2026/); assert.match((await use('bid_checklist', { number: '1-2026' })).result.content[0].text, /FIRST: CAN YOU BID/);
  for (const input of [{ number: '../x' }, {}, { number: 1 }, { number: '1-2026', extra: 'x' }, []]) assert.equal((await use('bid_checklist', input)).result.isError, true);
  assert.equal((await use('constructor', {})).error.code, -32602); assert.equal((await answerAgent(engine, '{')).error.code, -32700); assert.equal((await answerAgent(engine, '[]')).error.code, -32600); assert.equal(await answerAgent(engine, '{"jsonrpc":"2.0","method":"notifications/initialized"}'), null);
  const visits = []; for (let index = 0; index < 3; index += 1) visits.push((await use('open_contracts', {}, { visitor: true })).result.isError); assert.deepEqual(visits, [false, false, true]);
  const input = new PassThrough(); const output = new PassThrough(); const done = serveAgent(engine, { input, output }); input.write('{"jsonrpc":"2.0","id":7,'); input.end('"method":"ping"}\n'); await done; assert.deepEqual(JSON.parse(output.read()), { jsonrpc: '2.0', id: 7, result: {} });
});

test('the map of awards joins names, stays small and never guesses', () => {
  const award = (number, winners, buyer, extra = {}) => ({ number, day: '2026-01-01', type: '79530000', country: 'IRL', title: 't', buyer, winners, bids: 1, ends: null, ...extra }); const graph = { awards: {} };
  assert.equal(addAwards(graph, [award('1-2026', ['Café Ltd'], 'City'), award('2-2026', ['CAFE LTD.'], 'Town'), award('2-2026', ['x'], 'y'), award('3-2026', ['Other'], 'City')]), 3);
  const found = profile(graph, 'cafe ltd'); assert.deepEqual([found.won, found.alone, found.rivals.map(item => item.name)], [2, 2, ['Other']]); assert.equal(profile(graph, 'caf'), null); assert.equal(searchNames(graph, 'caf')[0].name, 'Café Ltd'); assert.equal(profile(graph, 'City').suppliers.length, 2);
  addAwards(graph, Array.from({ length: GRAPH_LIMIT }, (_, index) => award(`${index}-2027`, ['n'], 'b', { day: '2027-01-01' }))); assert.equal(Object.keys(graph.awards).length, GRAPH_LIMIT);
});

test('every view of the private page works, escapes, and asks for the secret', async () => {
  const engine = engineWith(); const evil = '"><script>alert(1)</script>'; engine.address = 'https://x.example';
  engine.state.sites = { 'a.example': problemSite('a.example', { name: evil }), 'b.example': problemSite('b.example', { name: evil, builder: { host: 'w.example', url: 'https://w.example/', name: evil }, fixes: [{ code: 'NO_SPF', count: 1, fix: evil }] }), 'c.example': problemSite('c.example') }; setVerdict(engine, 'b.example', 'real'); setVerdict(engine, 'c.example', 'real'); engine.state.sites['c.example'].proof.state = 'ready';
  const company = { name: evil, wins: 1, small: true, website: 'https://w.example', proof: [], last: '2026-01-01' }; const item = { number: '1-2026', title: evil, buyer: evil, country: 'IRL', value: 5, currency: 'EUR', page: 'https://t.example', status: 'open' };
  engine.state.tenders['1-2026'] = { ...item, deadline: '2027-02-01', documents: null, winners: [company], details: null }; engine.state.renewals['2-2026'] = { ...item, number: '2-2026', winners: [evil], ends: '2027-05-01', bids: 1, rivals: [company] };
  const { id } = addRequest(engine, { need: evil, area: evil, name: evil, contact: 'a@b.example', consent: 'yes' }, START); markSent(engine, { name: evil, about: 'contract' }, START); engine.state.watch['d.example'] = { host: 'd.example' };
  for (const view of ['', 'contracts', 'websites', 'messages', 'more']) { const { html } = renderPage(engine, 'secret', START, view, { search: evil, note: evil }); assert.doesNotMatch(html, /<script>alert/, view); assert.doesNotMatch(html, />undefined|undefined</, view); }
  const server = http.createServer((request, response) => handler(request, response)); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const { port } = server.address(); let woke = 0; const handler = pageHandler(engine, { token: 'secret', port, wake: () => { woke += 1; }, now: () => START });
  try {
    const post = async fields => { const response = await fetch(`http://127.0.0.1:${port}/do`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ token: 'secret', ...fields }) }); return [response.status, response.headers.get('location'), await response.text()]; };
    assert.equal((await post({ token: 'x', action: 'delete-request', id }))[0], 403); assert.equal((await post({ action: 'constructor' }))[0], 409);
    assert.deepEqual((await post({ action: 'verdict', host: 'a.example', verdict: 'real', view: 'websites' })).slice(0, 2), [303, '/websites']); assert.equal(woke, 1);
    const shown = await post({ action: 'introduce', id, business: 'Roof One', view: 'more' }); assert.equal(shown[0], 200); assert.match(shown[2], /a@b\.example/);
    assert.equal((await post({ action: 'delete-request', id, view: '//evil.example' }))[1], '/'); assert.equal((await fetch(`http://127.0.0.1:${port}/film/${'0'.repeat(24)}.mp4`)).status, 404); assert.equal((await fetch(`http://127.0.0.1:${port}/film/../state.json`)).status, 404);
  } finally { server.close(); server.closeAllConnections(); }
});

test('one look at one website for an agent', async () => {
  const seen = await checkOnce('a.example/contact', { probe: reading('<html><a href="tel:+15125550100">x</a></html>'), mail: async () => [], dead: async () => [{ code: 'BOOKING_PAGE_GONE', key: 'k', title: 't', excerpt: 'e' }] });
  assert.deepEqual([seen.website, seen.problems.length, seen.small_problems.length, seen.contact_paths.phones], ['a.example', 1, 1, 1]); await assert.rejects(checkOnce(''));
});

test('sentences for the answers example come from the visible page', () => {
  assert.deepEqual(pageFacts('<nav>Home About us and the team</nav><p>We open at nine. Our team is in Austin, Texas.</p><script>var a = "We never sleep at all here";</script><p>Short.</p>'), ['Our team is in Austin, Texas.']);
  assert.deepEqual(frameList([{ file: 'a', at: 0 }, { file: 'b', at: 9000 }]).map(item => item.seconds), [4, 3.5]);
});

test('the film shows the real problem and leaves nothing behind', { skip: findBrowser() ? false : 'no browser here' }, async () => {
  const posts = []; const site = await listen((request, response) => { if (request.method !== 'GET') posts.push(request.url); response.writeHead(request.url === '/' ? 200 : 404, { 'content-type': 'text/html' }); response.end(request.url === '/' ? '<html><head><meta name="viewport" content="width=device-width"></head><body><p>Pipes</p><div style="position:relative"><a href="tel:+15125550100">Call</a><div style="position:absolute;inset:0"></div></div><script src="/gone.js"></script><script>alert(1);nope()</script><form action="https://dead-form.example/send"><input name="x"><button>Send</button></form></body></html>' : ''); });
  const before = fs.readdirSync(os.tmpdir()).filter(name => /^uberbond-(film|browser)-/.test(name)).length; const output = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'phone-film-')), 'o.mp4');
  try {
    const seen = await filmProblem({ url: `${site.base}/`, guard: async () => {}, settleMs: 300, output, day: '26 December 2026', target: { formText: '<form action="https://dead-form.example/send">' }, say: { name: 'A', problem: 'p', fix: 'f' } });
    assert.deepEqual([seen.ok, seen.filmedTarget, seen.covered.length, seen.missing.length, seen.errors.length, posts], [true, true, 1, 1, 1, []]); assert.equal(fs.readFileSync(output).subarray(4, 8).toString(), 'ftyp');
    const lost = await filmProblem({ url: 'http://127.0.0.1:1/', guard: async () => {}, output, day: '', target: null, say: {} }); assert.deepEqual([lost.ok, lost.film], [false, null]);
  } finally { site.close(); }
  assert.equal(fs.readdirSync(os.tmpdir()).filter(name => /^uberbond-(film|browser)-/.test(name)).length, before);
});

const market = (question, date, end, bid, ask, id, extra = {}) => ({ question, groupItemTitle: date, endDate: end, active: true, closed: false, outcomes: '["Yes", "No"]', clobTokenIds: JSON.stringify([`${id}y`, `${id}n`]), bestBid: bid, bestAsk: ask, feesEnabled: true, feeSchedule: { rate: 0.05 }, ...extra });
const book = (asset_id, asks) => ({ asset_id, asks: asks.map(([price, size]) => ({ price: String(price), size: String(size) })) });

test('December 31 comes before June 30 of the next year', () => {
  // The first version read the closing time in January as the next year and "found" 67,000 dollars.
  assert.ok(dateOf('December 31', '2027-01-01T04:59:00Z') < dateOf('June 30', '2027-07-01T03:59:00Z')); assert.equal(dateOf('June 30, 2026', '2027-07-01T03:59:00Z'), null, 'words and closing time disagree'); assert.equal(dateOf('Trump', '2027-01-01T04:59:00Z'), null); assert.equal(dateOf('June 30', null), null);
  const event = { title: 't', slug: 's', markets: [market('Out by December 31?', 'December 31', '2027-01-01T04:59:00Z', 0.1, 0.12, 'a'), market('Out by June 30?', 'June 30', '2027-07-01T03:59:00Z', 0.4, 0.45, 'b')] };
  assert.deepEqual(baskets(event)[0].legs.map(leg => [leg.token, leg.side]), [['an', 'No'], ['by', 'Yes']]);
});

test('a gap counts after fees, for the shares that are really offered', async () => {
  const event = { title: 't', slug: 's', markets: [market('Out by December 31?', 'December 31', '2027-01-01T04:59:00Z', 0.5, 0.52, 'a'), market('Out by June 30?', 'June 30', '2027-07-01T03:59:00Z', 0.3, 0.4, 'b')] }; const [basket] = baskets(event);
  const books = asks => new Map(asks.map(item => [item.asset_id, item])); const good = fillBasket(basket, books([book('an', [[0.7, 500], [0.5, 100]]), book('by', [[0.4, 60], [0.45, 100]])]));
  const gap = (one, two) => 1 - one - two - buyerFee(one, 0.05) - buyerFee(two, 0.05); assert.equal(good.shares, 100); assert.ok(Math.abs(good.profit - (gap(0.5, 0.4) * 60 + gap(0.5, 0.45) * 40)) < 1e-9); assert.ok(Math.abs(good.cost + good.profit - 100) < 1e-9);
  assert.equal(fillBasket(basket, books([book('an', [[0.5, 100]]), book('by', [[0.49, 100]])])).profit, 0, 'one cent is less than the fee'); assert.equal(fillBasket(basket, books([book('an', [[0.5, 100]])])), null);
  const choice = (extra, all = {}) => baskets({ negRisk: true, ...all, markets: ['a', 'b', 'c'].map(id => market(`${id} wins?`, id, '2027-01-01T04:59:00Z', 0.3, 0.31, id, extra?.[id])) }).map(item => [item.kind, item.pays]);
  assert.deepEqual(choice(), [['ONE_WINNER_BUY_ALL_NO', 2], ['ONE_WINNER_BUY_ALL_YES', 1]]); assert.deepEqual(choice(null, { negRiskAugmented: true }), [['ONE_WINNER_BUY_ALL_NO', 2]], 'an open list can have another winner'); assert.deepEqual(choice({ c: { closed: true } }).map(([kind]) => kind), ['ONE_WINNER_BUY_ALL_NO']);
  const study = await studyGaps({ pause: async () => {}, now: 5, fetchImpl: async url => new Response(JSON.stringify(url.includes('/books') ? [book('an', [[0.5, 100]]), book('by', [[0.4, 60]])] : [event])) }); assert.deepEqual([study.baskets, study.real.length, study.real[0].shares], [1, 1, 60]);
  assert.match(gapVerdict([study]), /Too early/); assert.match(gapVerdict(Array(7).fill({ total: 2 })), /Not a business/); await assert.rejects(studyGaps({ fetchImpl: async () => new Response('', { status: 429 }) }), /429/);
});

test('a plugin is an orphan only when many use it, nobody updates it and no company owns it', async () => {
  const item = extra => ({ slug: 'old-one', name: 'Old &#8211; One', author: '<a href="x">Jane</a>', active_installs: 6000, last_updated: '2024-01-01 9:00am GMT', num_ratings: 3, ratings: { 1: 2, 5: 1 }, support_threads: 4, support_threads_resolved: 1, tags: [], author_profile: 'javascript:x', ...extra }); const orphan = extra => isOrphan(readPlugin(item(extra), START));
  assert.deepEqual([orphan(), orphan({ active_installs: 4000 }), orphan({ last_updated: '2026-06-01' }), orphan({ author: 'Automattic' }), orphan({ active_installs: 300, tags: { 'adopt-me': 'x' } })], [true, false, false, false, true]);
  const plugin = readPlugin(item(), START); assert.deepEqual([plugin.name, plugin.author, plugin.unanswered, plugin.bad, plugin.profile], ['Old – One', 'Jane', 3, 2, null]); assert.equal(readPlugin(item({ slug: '../x' }), START), null); assert.match(orphanMessage(plugin, 'M'), /^Hi Jane,\n\n\[Use Old – One once and write here the exact fault you saw, with the version\.\][\s\S]*first, free[\s\S]*committer on WordPress\.org[\s\S]*40% of net Pro revenue/);
  const engine = engineWith({ plugins: true, markets: true, websites: false }); const pages = []; const plugins = options => { pages.push(options.page); return scanPlugins({ ...options, fetchImpl: async () => new Response(JSON.stringify({ plugins: [item({ active_installs: options.page === 2 ? 4000 : 6000 })] })) }); }; const study = async () => ({ at: 1, events: 1, baskets: 1, real: [], total: 0 });
  const addon = extra => ({ slug: 'old-addon', name: { 'en-US': 'Old add-on' }, authors: [{ name: 'Kim', url: 'https://addons.mozilla.org/x' }], average_daily_users: 7000, last_updated: '2023-01-01T00:00:00Z', ratings: { count: 9, average: 2.9 }, promoted: [], ...extra }); const good = extra => isOrphan(readAddon(addon(extra), START));
  assert.deepEqual([good(), good({ authors: [{ name: 'Cisco WebEx' }] }), good({ authors: [{ name: 'Small Ltd.' }] }), good({ name: 'Maps & Custom Web Search' }), readAddon(addon({ slug: '../x' }), START)], [true, false, false, false, null]); assert.match(orphanMessage(readAddon(addon(), START), 'M'), /^Hi Kim,\n\n\[Use Old add-on once and write here the exact fault you saw, with the version\.\][\s\S]*developer on the add-on page/);
  const firefox = []; const addons = options => { firefox.push(options.page); return scanAddons({ ...options, fetchImpl: async () => Response.json({ results: [addon(), addon({ slug: 'p', promoted: [{ category: 'recommended' }], average_daily_users: options.page === 2 ? 900 : 9000 })] }) }); };
  let walks = 0; const chrome = async () => { walks += 1; return { orphans: [], done: walks === 2 }; };
  for (let step = 0; step < 7; step += 1) await runRound(engine, { plugins, addons, chrome, study, now: () => START + step * HOUR }); assert.deepEqual([pages, firefox], [[1, 2], [1, 2]], 'both shops, and each stops where it gets small'); assert.equal(walks, 2, 'then Chrome, until its walk is done'); assert.deepEqual(Object.keys(engine.state.plugins ?? {}).filter(slug => slug.startsWith('firefox')), ['firefox/old-addon']); assert.equal(engine.state.studies.length, 1); assert.ok(overview(engine).plugins.some(item => item.slug === 'old-one'));
  const { html } = renderPage(engine, 's', START, 'more'); assert.match(html, /Old – One/); assert.match(html, /Too early: 1 of 7 studies/);
});

test('the data files pass the checks of a buyer', () => {
  const engine = engineWith(); assert.throws(() => exportDataset(engine, path.join(engine.dir, 'x')), /no contract data/);
  const award = (number, extra) => ({ number, day: '2026-01-02', type: '79530000', country: 'IRL', title: 'a, "b"\nc', buyer: 'City', winners: ['=cmd()', 'Two'], bids: 2, value: 5, currency: 'EUR', ends: null, ...extra }); addAwards(engine.graph, [award('2-2026'), award('1-2026', { day: '2026-01-01', winners: ['Old'], value: 3, currency: null }), award('3-2026', { buyer: '' })]);
  const facts = exportDataset(engine, path.join(engine.dir, 'x'), START); assert.deepEqual([facts.rows, facts.notices, facts.left_out, facts.from, facts.filled_percent.value], [3, 2, 2, '2026-01-01', 67]);
  const csv = fs.readFileSync(path.join(engine.dir, 'x', 'awards.csv'), 'utf8'); assert.match(csv, /,'=cmd\(\),/); assert.match(csv, /"a, ""b""\nc"/); assert.equal(fs.readFileSync(path.join(engine.dir, 'x', 'awards.jsonl'), 'utf8').trim().split('\n').length, 3);
  assert.equal(cell(-5), '-5'); assert.equal(cell(null), ''); const row = { notice: 'a', winner_position: 1, published: '2026-01-01', winner_key: 'x', buyer_key: 'y', bids: null, value: null, currency: null }; assert.deepEqual(checkRows([row, row]), ['a/1 appears twice']);
});

test('a paid key counts down, is saved only as a fingerprint, and works over the public address', async () => {
  const engine = engineWith({ shareTools: true }); const key = makeKey(engine, 'Acme', 1); assert.doesNotMatch(fs.readFileSync(path.join(engine.dir, 'state.json'), 'utf8'), new RegExp(key)); assert.throws(() => makeKey(engine, 'x', 0)); assert.throws(() => makeKey(engine, '', 5));
  const { base, close } = await listen(publicHandler(engine)); const call = async (authorization, name = 'open_contracts', input = {}) => { const { result } = await (await fetch(`${base}/mcp`, { method: 'POST', headers: { authorization }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }) })).json(); return [result.isError, result.content[0].text]; };
  try { assert.equal((await call(`Bearer ${key}`, 'bid_checklist', { number: '9-2026' }))[0], true, 'a failed call is not charged'); assert.equal((await call(`Bearer ${key}`))[0], false); assert.match((await call(`Bearer ${key}`))[1], /no calls left/); assert.match((await call(`Bearer ube_${'x'.repeat(30)}`))[1], /not known/); assert.equal((await call(''))[0], false, 'the free calls still work'); assert.equal((await fetch(`${base}/mcp`)).status, 405); } finally { close(); }
});

test('the country decides if a first email may be shown', () => {
  assert.deepEqual(['IRL', 'PRT', 'DEU', 'ITA', 'XXX', 'constructor', null].map(code => mailRule(code).state), ['open', 'check', 'closed', 'closed', 'unknown', 'unknown', 'unknown']);
  assert.equal(mailRule('USA').state, 'closed'); assert.equal(mailRule('USA', { postalAddress: 'Box 1, Cairo' }).state, 'address'); assert.match(politeEnd('Hi', { postalAddress: 'Box 1, Cairo' }), /^Hi\nBox 1, Cairo\n\nIf you do not want/);
  assert.ok(WRITABLE.includes('IRL')); assert.ok(!WRITABLE.includes('DEU') && !WRITABLE.includes('USA'));
  const query = config => openTenderQuery({ tenderCpv: ['72000000'], tenderTypes: ['cn-standard'], tenderCountries: [], openCountriesOnly: true, ...engineWith().config, ...config }); assert.match(query({}), /IRL/); assert.doesNotMatch(query({}), /DEU/); assert.match(query({ tenderCountries: ['DEU'] }), /DEU/); assert.doesNotMatch(query({ openCountriesOnly: false }), /IRL/);
});

test('land decisions: no person, no wrong size, and only changes are news', async () => {
  const austin = extra => ({ case_type: 'Zoning', sub_type: 'Zoning/Rezoning', case_number: 'C14-1', site_address: '1 MAIN', description_of_work: 'Rezone 66.27 acres. Call Jo at 512-555-0100 or jo@sample.example', existing_zoning: 'SF-3', proposed_zoning: 'LI', detailed_status: 'In Review', status_date: '2026-12-20T00:00:00', owner_fullname: 'Jane Private', applicant_phone: '5125550100', link: 'javascript:x', ...extra });
  const [item] = readCity('austin', [austin()], START); assert.deepEqual([item.state, item.acres, item.change, item.link], ['open', 66.27, 'SF-3 to LI', null]); assert.doesNotMatch(JSON.stringify(item), /Jane|555-0100|5125550100|jo@/);
  const seattle = extra => ({ permitnum: '1-LU', permitclassmapped: 'Non-Residential', description: 'An 18-story office tower. Parking for 774 vehicles.', housingunitsadded: '774.0', statuscurrent: 'Published', decisiondate: '2026-12-17', originaladdress1: '1 LAKE', ...extra }); assert.equal(readCity('seattle', [seattle()], START)[0].units, 0, 'an office has no homes, whatever the city wrote'); assert.equal(readCity('seattle', [seattle({ permitclassmapped: 'Residential' })], START)[0].units, 774);
  assert.deepEqual(['Denied', 'Withdrawn', 'Approved', 'Scheduled for Hearing'].map(status => readCity('austin', [austin({ detailed_status: status })], START)[0].state), ['refused', 'stopped', 'approved', 'hearing']);
  const engine = engineWith({ land: true, landCities: ['austin', 'nowhere', 'seattle'], websites: false }); let rows = [austin()]; const land = async ({ key, now }) => { if (key === 'seattle') throw new Error('down'); return readCity(key, rows, now); };
  const first = await runRound(engine, { land, now: () => START }); assert.match(first.landError, /down/); assert.equal(engine.state.land['austin/C14-1'].news, false, 'the first look is no news');
  rows = [austin({ detailed_status: 'Denied' }), austin({ case_number: 'C14-2' })]; await runRound(engine, { land, now: () => START + HOUR }); assert.equal(engine.state.land['austin/C14-2'], undefined, 'once a day'); await runRound(engine, { land, now: () => START + DAY + HOUR });
  assert.deepEqual([engine.state.land['austin/C14-1'].was, engine.state.land['austin/C14-1'].news, engine.state.land['austin/C14-2'].news], ['open', true, true]); const { html } = renderPage(engine, 's', START + 2 * DAY, 'more'); assert.match(html, /refused: 1 MAIN, SF-3 to LI, 66.27 acres/); assert.match(html, /New, before: open/); assert.doesNotMatch(html, /javascript:x/);
  assert.match(landReport(Object.values(engine.state.land), { city: 'Austin', now: START + DAY }), /Record number: C14-1/); assert.match(landReport([], {}), /Nothing large/); assert.match(landLine(item), /^in review/); const many = {}; noteLand(many, readCity('austin', Array.from({ length: 30 }, (_, index) => austin({ case_number: `C-${index}` })), START), START, { keep: 10 }); assert.equal(Object.keys(many).length, 10);
});

test('the message to a business is short, honest and only after two looks', () => {
  const site = problemSite('a.example', { verdict: 'real', name: '<script>x</script>' }); const message = businessMessage(site, 'Mohamed', null, { postalAddress: '1 Road, Cairo' });
  assert.match(message, /Seen twice: 2026-12-26 08:00 and 2026-12-26 09:00 UTC\./); assert.match(message, /Fixed price \$250:.*repair/); assert.match(message, /Mohamed\n1 Road, Cairo\n\nIf you do not want to hear from me again/);
  assert.doesNotMatch(message, /free|exact (line|fix)|film|lose|lost|customers|<script|Pay:/i);
  for (const bad of [{ confirmedAt: undefined }, { confirmedAt: NaN }, { confirmedAt: START + 60_000 }, { confirmedAt: START - HOUR }, { checkedAt: undefined }, { verdict: null }, { found: [] }]) assert.equal(businessMessage({ ...site, ...bad }, 'M'), null, JSON.stringify(bad));
  const found = ['STRUCTURED_DATA_UNPARSEABLE', 'FORM_SUBMITS_TO_NONEXISTENT_HOST', 'TEL_LINK_MALFORMED'].map(code => ({ code }));
  const long = businessMessage({ ...site, found, proof: { film: { bytes: 1 } } }, 'Mohamed', 'https://p.example/p/1/', { payLink: 'https://paypal.me/x', repairPriceUsd: 497, postalAddress: '12 Evidence Street, Cairo, 11511, Egypt' });
  assert.match(long, /Plus 1 more\./); assert.match(long, /short film/); assert.match(long, /\$497/); assert.match(long, /Pay: https:\/\/paypal\.me\/x/); assert.ok(long.split(/\s+/).filter(Boolean).length <= 110, String(long.split(/\s+/).length));
  for (const price of [0, 100, 498, 'x', NaN, undefined]) assert.match(businessMessage(site, 'M', null, { repairPriceUsd: price }), /\$250/, String(price));
  assert.doesNotMatch(businessMessage(site, 'M', null, { payLink: 'javascript:alert(1)' }), /javascript/);
});

test('the page of the phone takes price and pay link from the config and ends the message once', () => {
  const engine = engineWith({ repairPriceUsd: 320, payLink: 'https://paypal.me/x', postalAddress: '1 Road, Austin' }); engine.state.sites['a.example'] = problemSite('a.example', { verdict: 'real' });
  const { html } = renderPage(engine, 't', START + DAY, 'websites'); assert.match(html, /\$320/); assert.match(html, /paypal\.me\/x/); assert.equal(html.split('<textarea')[1].split('</textarea>')[0].split('1 Road, Austin').length, 2);
  engine.save(); assert.doesNotMatch(fs.readFileSync(path.join(engine.dir, 'state.json'), 'utf8'), /offer|repairPriceUsd/);
});
