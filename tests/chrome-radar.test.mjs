import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { allowed, asPlugin, crawl, isTarget, readCards, readDetail, scanChrome, SEEDS } from '../src/chrome-radar.mjs';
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
  assert.deepEqual(second.orphans.map(item => [item.slug, item.shop, item.email, item.everywhere]), [[`chrome/${id('a')}`, 'Chrome', 'kim@example.org', true]], 'no registered traders and no companies'); assert.match(orphanMessage(second.orphans[0], 'M'), /40,000 users[\s\S]*3\.4 stars from 90 votes[\s\S]*today’s Chrome/);
  const refused = await crawl({ budget: 9, pauseMs: 0, now: NOW, fetchImpl: async () => new Response('', { status: 429 }) }); assert.ok(refused.refused); assert.equal(refused.targets.length, 0); assert.equal(asPlugin({ ...readDetail(pages[`/detail/${id('a')}`], id('a'), NOW), sites: [] }).everywhere, false);
});

test('complaints are recent, low and without the name of the writer', async () => {
  const fetchImpl = async () => Response.json({ results: [{ score: 1, created: '2026-05-01T00:00:00Z', body: 'It stopped working', user: { name: 'Secret Person' } }, { score: 2, created: '2026-06-01T00:00:00Z', body: 'I do not like the colour' }, { score: 1, created: '2019-01-01T00:00:00Z', body: 'It is broken' }] });
  const list = await readComplaints({ shop: 'Firefox', slug: 'firefox/x' }, { fetchImpl, now: NOW }); assert.deepEqual(list.map(item => [item.date, item.broken]), [['2026-05-01', true], ['2026-06-01', false]]); assert.doesNotMatch(JSON.stringify(list), /Secret/);
  const html = '<div class="review"><div class="review-title">Broken</div><div data-rating="1"></div><span class="review-date">May 3, 2026</span><div class="review-body">Fatal error after the update</div></div>'; const word = await readComplaints({ shop: undefined, slug: 'x' }, { now: NOW, fetchImpl: async () => Response.json({ sections: { reviews: html } }) }); assert.equal(word[0].text, 'Broken. Fatal error after the update');
});
