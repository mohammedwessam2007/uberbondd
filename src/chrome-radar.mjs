// Finds Chrome extensions that many people use and nobody looks after.
//
// Google publishes a list of all extensions and allows reading the page of
// each one. It forbids the pages for reviews, support and search, so this
// program never opens them. Every page names about twelve related extensions
// with their number of users, which leads quickly to the useful ones.
import fs from 'node:fs';
import { badEmail, isLargeOwner, niche } from './orphan-radar.mjs';

const HOME = 'https://chromewebstore.google.com'; const DAY_MS = 86_400_000; const ID = /^[a-p]{32}$/; const HEADERS = { 'user-agent': 'UberBondPluginRadar/1.0', 'accept-language': 'en' };
export const SEEDS = Object.freeze(['/category/extensions', ...['productivity/workflow', 'productivity/developer', 'productivity/communication', 'productivity/tools', 'productivity/education', 'lifestyle/shopping'].map(name => `/category/extensions/${name}`), ...['ai_assistants', 'deep_work_collection', 'spring_cleaning', 'tabs_control'].map(name => `/collection/${name}`)]);
/** Words in the address of a page that hint at work people pay for. */
const MONEY = /(^|-)(salesforce|hubspot|pipedrive|crm|lead|leads|analytics|ga4|seo|serp|keyword|backlink|notion|gmail|sheets?|excel|shopify|amazon|ebay|etsy|fiverr|upwork|linkedin|freelance|transcri\w*|meetings?|recorder|recruit\w*|scrap\w*|xpath|selenium|playwright|invoic\w*|jira|trello|asana|zendesk|airtable|stripe|quickbooks|wordpress|woocommerce|dropship\w*)(-|$)/i;
const xmlText = value => String(value ?? '').replace(/&amp;/g, '&');
/** The list of the parts of Google's sitemap. */
export const readSitemapIndex = xml => [...String(xml).matchAll(/<sitemap>\s*<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]*)<\/lastmod>)?/g)].flatMap(([, loc, lastmod]) => { const shard = xmlText(loc).match(/^https:\/\/chromewebstore\.google\.com\/sitemap\?shard=(\d{1,3})$/)?.[1]; return shard === undefined ? [] : [{ shard: Number(shard), lastmod: lastmod ?? null }]; });
/** The extensions of one part: id and the words of the address. */
export const readSitemapShard = xml => [...new Map([...String(xml).matchAll(/<loc>https:\/\/chromewebstore\.google\.com\/detail\/([^<\/]*)\/([a-p]{32})<\/loc>/g)].map(([, slug, id]) => [id, { id, slug }])).values()];
/** Only pages that robots.txt allows. */
export const allowed = path => /^\/(?:category|collection)\/[\w/]+$/.test(path) || /^\/detail\/[a-p]{32}$/.test(path) || /^\/sitemap(?:\?shard=\d{1,3})?$/.test(path);
const blocks = html => [...html.matchAll(/AF_initDataCallback\(\{key: '[^']+', hash: '[^']*', data:([\s\S]*?), sideChannel: \{\}\}\);<\/script>/g)].flatMap(match => { try { return [JSON.parse(match[1])]; } catch { return []; } });
const time = value => Array.isArray(value) && Number.isFinite(value[0]) ? value[0] * 1000 : null; const clean = (value, size = 200) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, size);
const card = row => { let manifest = null; try { manifest = JSON.parse(row[18] ?? 'null'); } catch { /* some are not valid */ } return { id: row[0], name: clean(row[2], 120), rating: Number(row[3]) || null, votes: Number(row[4]) || 0, summary: clean(row[6]), category: row[11]?.[0] ?? null, version: clean(manifest?.version, 30) || null, users: Number(row[14]) || 0, created: time(row[17]), manifest: Number(manifest?.manifest_version ?? String(row[18] ?? '').match(/"manifest_version"\s*:\s*(\d)/)?.[1]) || null, sites: manifest ? [...new Set([...(manifest.host_permissions ?? []), ...(manifest.permissions ?? []), ...(manifest.content_scripts ?? []).flatMap(item => item.matches ?? [])].filter(item => typeof item === 'string' && /:\/\/|<all_urls>/.test(item)))].slice(0, 12) : [] }; };
/** All extensions that a page shows. */
export function readCards(html) { const found = new Map(); const walk = value => { if (!Array.isArray(value)) return; if (typeof value[0] === 'string' && ID.test(value[0]) && typeof value[2] === 'string' && value.length > 14) { if (!found.has(value[0])) found.set(value[0], card(value)); } value.forEach(walk); }; blocks(html).forEach(walk); return [...found.values()]; }
/** The page of one extension: the facts, the owner and the related ones. */
export function readDetail(html, id, now = Date.now()) {
  const data = blocks(html).find(block => block?.[0]?.[0] === id); if (!data) return null; const cards = readCards(html); const main = cards.find(item => item.id === id); const updated = time(data[14]); const owner = data[10] ?? []; if (!main || !updated) return null;
  const mail = /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(owner[0] ?? '') ? owner[0] : null; const web = value => /^https?:\/\//.test(value ?? '') ? value : null;
  // Field 34 is 1 when the page shows "Offers in-app purchases" (compared on 33 live pages on 26.12.2026:
  // 3 with the line, such as Chat to Notion, had 1; 30 without it, such as Grammarly, had nothing).
  return { ...main, offersInAppPurchases: data[34] === 1, version: clean(data[13], 30) || main.version, updated: new Date(updated).toISOString().slice(0, 10), days: Math.floor((now - updated) / DAY_MS), owner: clean(owner[5] ?? owner[6], 80), company: clean(owner[7], 80) || null, trader: owner[3] === 1, email: mail, website: web(data[26]) ?? web(data[0]?.[7]), page: `${HOME}/detail/${id}`, related: cards.filter(item => item.id !== id) };
}
/** Many users, a year without an update, and one person or a small team behind it. */
export const isTarget = (item, { least = 15_000, most = 300_000, days = 365 } = {}) => item.users >= least && item.users <= most && item.days >= days && !isLargeOwner(item.owner, item.name, { company: item.company, website: item.website, email: item.email });
/** Walk from page to page, always to the most useful extension first. `shards` is how many parts of the sitemap to read in all. */
export async function crawl({ state = { seen: {}, queue: {}, pages: 0 }, budget = 200, jobs = 3, pauseMs = 350, shards = 0, fetchImpl = fetch, now = Date.now(), least = 15_000, most = 300_000, save = () => {}, stopped = () => false } = {}) {
  const pause = ms => new Promise(resolve => { setTimeout(resolve, ms); }); let refused = null; let left = budget;
  const get = async path => { if (!allowed(path)) throw new Error('This page is not allowed'); const response = await fetchImpl(`${HOME}${path}`, { headers: HEADERS, signal: AbortSignal.timeout(60_000) }); if ([403, 429].includes(response.status)) { refused = `Chrome Web Store answered ${response.status}`; return null; } return response.ok ? response.text() : null; };
  // In the range first, work tools before the rest, then poor ratings and old ones.
  const note = list => { for (const item of list) if (!state.seen[item.id] && item.users >= least / 3 && item.users <= most * 4 && !(item.created && now - item.created < 365 * DAY_MS)) { const fit = (niche(item)?.boost ?? 0) / 40; state.queue[item.id] = item.users >= least && item.users <= most ? 2 + fit + (item.rating ? (5 - item.rating) / 5 : 0) + (item.created && now - item.created > 3 * 365 * DAY_MS ? 0.3 : 0) : 1 + fit / 10; } };
  /** Only the ids whose address has a money word are kept, never the big file. */
  const readSitemap = async () => {
    const map = state.sitemap ??= { shards: null, proof: [] }; for (const item of map.proof) item.url ??= `${HOME}/sitemap?shard=${item.shard}`; if (map.proof.length >= shards) return;
    try {
      if (!map.shards) { const xml = await get('/sitemap'); const list = xml ? readSitemapIndex(xml).map(item => item.shard) : []; if (!list.length) return; map.shards = list; await pause(pauseMs); }
      for (const shard of map.shards) {
        if (refused || stopped() || map.proof.length >= shards) break; if (map.proof.some(item => item.shard === shard)) continue;
        const xml = await get(`/sitemap?shard=${shard}`); if (!xml) continue; const ids = readSitemapShard(xml); const matched = ids.filter(item => MONEY.test(item.slug));
        for (const { id } of matched) if (!state.seen[id] && !Object.hasOwn(state.queue, id)) state.queue[id] = 2.6;
        map.proof.push({ shard, url: `${HOME}/sitemap?shard=${shard}`, ids: ids.length, matched: matched.length, at: new Date().toISOString() }); save(state); await pause(pauseMs);
      }
    } catch { /* the walk goes on without the sitemap */ }
  };
  if (!state.pages) for (const seed of SEEDS) { const html = await get(seed); if (html) note(readCards(html)); if (refused) break; await pause(pauseMs); }
  if (!refused) await readSitemap();
  const worker = async () => {
    while (left > 0 && !refused && !stopped()) {
      let id = null; let best = -1; for (const key in state.queue) if (state.queue[key] > best) { id = key; best = state.queue[key]; }
      if (!id) { await pause(pauseMs); if (!Object.keys(state.queue).length) return; continue; }
      delete state.queue[id]; state.seen[id] = 1; left -= 1; try { const html = await get(`/detail/${id}`); state.pages += 1; const item = html && readDetail(html, id, now); if (item) { const { related, ...facts } = item; note(related); state.seen[id] = facts; } else if (refused) { delete state.seen[id]; state.queue[id] = best; } } catch { /* one page that fails is no reason to stop */ }
      if (state.pages % 100 === 0) save(state); await pause(pauseMs);
    }
  };
  await Promise.all(Array.from({ length: jobs }, worker)); save(state); return { state, refused, targets: Object.values(state.seen).filter(item => item !== 1 && isTarget(item, { least, most })) };
}

/** The same shape as the other two shops, so one list and one message serve all three. */
export const asPlugin = item => ({ slug: `chrome/${item.id}`, name: item.name, author: item.owner, email: item.email, website: item.website, profile: null, unit: 'users', shop: 'Chrome', installs: item.users, days: item.days, updated: item.updated, tested: null, votes: item.votes, rating: item.rating, bad: 0, unanswered: 0, wanted: false, everywhere: item.sites.some(site => ['<all_urls>', '*://*/*', 'http://*/*', 'https://*/*'].includes(site)), page: item.page, manifest: item.manifest, offersInAppPurchases: item.offersInAppPurchases === true, category: item.category, sites: item.sites, summary: item.summary, version: item.version ?? null, company: item.company, trader: item.trader });
/** A small part of the walk. The place where it stopped is kept in a file of its own. */
export async function scanChrome({ file, budget = 40, wholeWalk = 1600, shards = 2, now = Date.now(), ...rest }) {
  let state = null; try { state = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* the first time, or a broken file: start again */ }
  if (!state?.seen || state.done) state = { seen: {}, queue: {}, pages: 0 };
  const walked = await crawl({ state, budget, now, shards, jobs: 2, ...rest }); state.done = Boolean(walked.refused) || state.pages >= wholeWalk || !Object.keys(state.queue).length;
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(state)); fs.renameSync(`${file}.tmp`, file);
  return { orphans: walked.targets.filter(item => !badEmail(item.email) && !item.trader && !item.company).map(asPlugin), read: state.pages, done: state.done, refused: walked.refused };
}
