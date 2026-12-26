import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { allowed, asPlugin, crawl, isTarget, readCards, readDetail, readSitemapIndex, readSitemapShard, scanChrome, SEEDS } from '../src/chrome-radar.mjs';
import { orphanMessage, readComplaints } from '../src/orphan-radar.mjs';

const NOW = Date.parse('2026-12-26T00:00:00Z'); const id = letter => letter.repeat(32);
const row = (letter, name, users, extra = {}) => { const list = Array(20).fill(null); Object.assign(list, { 0: id(letter), 2: name, 3: 3.4, 4: 90, 6: 'What it does', 11: ['productivity/tools'], 14: users, 17: [1_500_000_000], 18: JSON.stringify({ manifest_version: 3, host_permissions: ['<all_urls>'] }) }, extra); return list; };
const block = value => `<script>AF_initDataCallback({key: 'ds:0', hash: '1', data:${JSON.stringify(value)}, sideChannel: {}});</script>`;
const detail = (letter, name, users, { updated = '2024-01-02', owner = 'Kim', email = 'kim@example.org', company = null, trader = 2, related = [] } = {}) => { const data = Array(30).fill(null); data[0] = row(letter, name, users); data[10] = [email, null, null, trader, null, owner, null, company]; data[14] = [Date.parse(updated) / 1000]; data[26] = 'https://example.org/'; return block(data) + block([related]); };

test('it opens only the pages that the shop allows for programs', () => {
  assert.ok(SEEDS.every(allowed)); assert.ok(allowed(`/detail/${id('a')}`));
  for (const path of [`/detail/${id('a')}/reviews`, `/detail/${id('a')}/support`, '/search/pdf', `/reviews/${id('a')}`, `/detail/name/${id('a')}/privacy`, '/detail/short']) assert.equal(allowed(path), false, path);
});

test('one page gives the facts, the owner and the related extensions', () => {
  const html = detail('a', 'Old tool', 40_000, { related: [row('b', 'Other', 20_000)] }); const item = readDetail(html, id('a'), NOW);
  assert.deepEqual([item.name, item.users, item.owner, item.email, item.trader, item.updated, item.manifest], ['Old tool', 40_000, 'Kim', 'kim@example.org', false, '2024-01-02', 3]); assert.deepEqual(readCards(html).map(card => card.name).sort(), ['Old tool', 'Other']);
  assert.equal(isTarget(item), true); assert.equal(isTarget({ ...item, users: 300_001 }), false); assert.equal(isTarget({ ...item, users: 14_999 }), false); assert.equal(isTarget({ ...item, days: 364 }), false); assert.equal(isTarget({ ...item, owner: 'Tencent' }), false); assert.equal(readDetail('<html>changed</html>', id('a'), NOW), null);
});

test('the walk stops when the shop says no, and goes on where it was', async () => {
  const pages = { [`/detail/${id('a')}`]: detail('a', 'Old tool', 40_000, { related: [row('b', 'Shop tool', 60_000), row('c', 'Firm tool', 50_000)] }), [`/detail/${id('b')}`]: detail('b', 'Shop tool', 60_000, { trader: 1 }), [`/detail/${id('c')}`]: detail('c', 'Firm tool', 50_000, { company: 'Firm Ltd' }) };
  const asked = []; const fetchImpl = async url => { const { pathname } = new URL(url); asked.push(pathname); return new Response(pages[pathname] ?? (pathname === SEEDS[0] ? block([[row('a', 'Old tool', 40_000)]]) : '')); };
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-')), 'chrome.json'); const options = { file, now: NOW, pauseMs: 0, fetchImpl, jobs: 1 };
  const first = await scanChrome({ ...options, budget: 1 }); assert.equal(first.done, false); const before = asked.length; const second = await scanChrome({ ...options, budget: 9 }); assert.equal(second.done, true); assert.equal(asked.slice(before).includes(`/detail/${id('a')}`), false, 'no page twice');
  assert.deepEqual(second.orphans.map(item => [item.slug, item.shop, item.email, item.everywhere]), [[`chrome/${id('a')}`, 'Chrome', 'kim@example.org', true]], 'no registered traders and no companies'); assert.deepEqual([second.orphans[0].rating, second.orphans[0].votes], [3.4, 90]); assert.match(orphanMessage({ ...second.orphans[0], detail: 'Version 1.2 saves an empty file.' }, 'M'), /^Hi Kim,\n\nVersion 1\.2 saves an empty file\.[\s\S]*Item Manager[\s\S]*40%/);
  const refused = await crawl({ budget: 9, pauseMs: 0, now: NOW, fetchImpl: async () => new Response('', { status: 429 }) }); assert.ok(refused.refused); assert.equal(refused.targets.length, 0); assert.equal(asPlugin({ ...readDetail(pages[`/detail/${id('a')}`], id('a'), NOW), sites: [] }).everywhere, false);
});

test('complaints are recent, low and without the name of the writer', async () => {
  const fetchImpl = async () => Response.json({ results: [{ score: 1, created: '2026-05-01T00:00:00Z', body: 'It stopped working', user: { name: 'Secret Person' } }, { score: 2, created: '2026-06-01T00:00:00Z', body: 'I do not like the colour' }, { score: 1, created: '2019-01-01T00:00:00Z', body: 'It is broken' }] });
  const list = await readComplaints({ shop: 'Firefox', slug: 'firefox/x' }, { fetchImpl, now: NOW }); assert.deepEqual(list.map(item => [item.date, item.broken]), [['2026-05-01', true], ['2026-06-01', false]]); assert.doesNotMatch(JSON.stringify(list), /Secret/);
  const html = '<div class="review"><div class="review-title">Broken</div><div data-rating="1"></div><span class="review-date">May 3, 2026</span><div class="review-body">Fatal error after the update</div></div>'; const word = await readComplaints({ shop: undefined, slug: 'x' }, { now: NOW, fetchImpl: async () => Response.json({ sections: { reviews: html } }) }); assert.equal(word[0].text, 'Broken. Fatal error after the update');
});

test('the page tells if something is already sold, and the version', () => {
  const html = detail('a', 'Old tool', 40_000);
  const data = Array(40).fill(null); data[0] = row('a', 'Old tool', 40_000); data[10] = ['kim@example.org', null, null, null, null, 'Kim']; data[13] = '2.0.1'; data[14] = [Date.parse('2024-01-02') / 1000]; data[34] = 1;
  const item = readDetail(block(data), id('a'), NOW); assert.deepEqual([item.offersInAppPurchases, item.version, item.category, item.summary], [true, '2.0.1', 'productivity/tools', 'What it does']); assert.equal(readDetail(html, id('a'), NOW).offersInAppPurchases, false);
  assert.deepEqual([asPlugin(item).offersInAppPurchases, asPlugin(item).manifest, asPlugin(item).version, asPlugin(item).sites], [true, 3, '2.0.1', ['<all_urls>']]);
});

const loc = (slug, letter) => `<url><loc>https://chromewebstore.google.com/detail/${slug}/${id(letter)}</loc><xhtml:link href="x?hl=en"/></url>`;
const index = `<sitemapindex><sitemap><loc>https://chromewebstore.google.com/sitemap?shard=0</loc><lastmod>2026-12-25</lastmod></sitemap><sitemap><loc>https://evil.example/sitemap?shard=1</loc></sitemap></sitemapindex>`;

test('the sitemap gives only ids, and only money words are queued', async () => {
  const xml = `<urlset>${loc('shopify-price-tool', 'b')}${loc('cat-wallpaper', 'c')}${loc('seoul-clock', 'd')}${loc('meeting-transcriber', 'e')}</urlset>`;
  assert.deepEqual(readSitemapIndex(index), [{ shard: 0, lastmod: '2026-12-25' }]); assert.equal(readSitemapShard(xml).length, 4); assert.deepEqual(readSitemapShard(xml)[0], { id: id('b'), slug: 'shopify-price-tool' });
  const asked = []; const fetchImpl = async url => { const { pathname, search } = new URL(url); asked.push(pathname + search); return new Response(pathname === '/sitemap' ? (search ? xml : index) : ''); };
  const { state } = await crawl({ budget: 0, pauseMs: 0, now: NOW, shards: 3, fetchImpl });
  assert.deepEqual(Object.keys(state.queue).sort(), [id('b'), id('e')]); assert.deepEqual([state.sitemap.proof[0].shard, state.sitemap.proof[0].ids, state.sitemap.proof[0].matched], [0, 4, 2]); assert.ok(asked.every(allowed)); assert.doesNotMatch(JSON.stringify(state), /cat-wallpaper|<url/);
  asked.length = 0; await crawl({ state: { ...state, pages: 1 }, budget: 0, pauseMs: 0, shards: 3, fetchImpl }); assert.deepEqual(asked, [], 'a part that was read is not read again');
});

test('a refusal from the sitemap stops the walk', async () => {
  const asked = []; const walked = await crawl({ budget: 5, pauseMs: 0, now: NOW, shards: 2, state: { seen: {}, queue: { [id('a')]: 2 }, pages: 1 }, fetchImpl: async url => { asked.push(url); return new Response('', { status: 403 }); } });
  assert.match(walked.refused, /403/); assert.equal(asked.length, 1);
});
