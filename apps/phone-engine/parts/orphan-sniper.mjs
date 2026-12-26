#!/usr/bin/env node
// Built from UberBond by scripts/build-phone-engine.mjs. Do not edit. Source 61adb4301cb5a373712977821c9dc5ef

// packages/orphan-sniper/index.mjs
import fs2 from "node:fs";
import path from "node:path";

// src/chrome-radar.mjs
import fs from "node:fs";

// src/orphan-radar.mjs
var API = "https://api.wordpress.org/plugins/info/1.2/";
var DAY_MS = 24 * 60 * 60 * 1e3;
var COMPANIES = /\b(automattic|wordpress\.org|woocommerce|woothemes|wordpress contributors|sakurainternet|yoast|google|facebook|meta|microsoft|paypal|stripe|mailchimp|godaddy|hubspot|elementor|syed balkhi|awesome motive|wpdeveloper|themeisle|jetpack|godaddy|cloudflare|bluehost|siteground|hostinger|firefox|mozilla|capital one|cisco|norton\w*|honey|apple|bosa|qwant|mendeley|logitech|avira|avast|avg|mcafee|kaspersky|bitdefender|adobe|amazon|ebay|yahoo|duckduckgo|dropbox|evernote|vue\.js|phantom|metamask|opera|samsung|ibm|oracle|zoom|slack|ghostery|grammarly|workona|blackbox ai|zhipu\w*|baidu|tencent|bytedance|alibaba|naver|kakao|yandex)\b|阿里巴巴|百度|腾讯|\b(inc|ltd|llc|gmbh|corp|corporation|limited)\b\.?$/i;
var SEARCH_CHANGER = /custom web search|(&|and) (web )?search$/i;
var isLargeOwner = (owner, name) => COMPANIES.test(owner) || SEARCH_CHANGER.test(name);
var plain = (value) => String(value ?? "").replace(/<[^>]*>/g, "").replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
function readPlugin(item, now) {
  const updated = Date.parse(String(item.last_updated ?? "").slice(0, 10));
  if (!/^[a-z0-9-]{1,200}$/.test(item.slug ?? "") || !Number.isFinite(updated)) return null;
  const votes = Number(item.num_ratings) || 0;
  const bad = Object.entries(item.ratings ?? {}).filter(([stars]) => Number(stars) <= 2).reduce((sum, [, count]) => sum + Number(count), 0);
  return { slug: item.slug, name: plain(item.name).slice(0, 120), author: plain(item.author).slice(0, 80), profile: /^https:\/\/profiles\.wordpress\.org\//.test(item.author_profile ?? "") ? item.author_profile : null, unit: "websites", shop: "WordPress", installs: Number(item.active_installs) || 0, days: Math.floor((now - updated) / DAY_MS), updated: String(item.last_updated).slice(0, 10), tested: String(item.tested ?? "").slice(0, 12), votes, bad, unanswered: Math.max(0, (Number(item.support_threads) || 0) - (Number(item.support_threads_resolved) || 0)), wanted: Object.hasOwn(item.tags ?? {}, "adopt-me"), page: `https://wordpress.org/plugins/${item.slug}/` };
}
var isOrphan = (plugin) => plugin.wanted ? plugin.installs >= 200 : plugin.installs >= 5e3 && plugin.days >= 365 && !COMPANIES.test(plugin.author) && !SEARCH_CHANGER.test(plugin.name);
var orphanScore = (plugin) => Math.log10(plugin.installs + 1) * 20 + Math.min(plugin.days / 365, 4) * 8 + Math.min(plugin.unanswered, 10) * 2 + (plugin.wanted ? 40 : 0);
async function scanPlugins({ page, fetchImpl = fetch, now = Date.now() }) {
  const ask = async (fields) => {
    const query = new URLSearchParams({ action: "query_plugins", "request[per_page]": "100", ...Object.fromEntries(["description", "sections", "icons", "banners", "versions", "screenshots"].map((name) => [`request[fields][${name}]`, "0"])), ...fields });
    const response = await fetchImpl(`${API}?${query}`, { headers: { accept: "application/json", "user-agent": "UberBondPluginRadar/1.0" }, signal: AbortSignal.timeout(3e4) });
    if (!response.ok) throw new Error(`WordPress answered ${response.status}`);
    return (await response.json()).plugins ?? [];
  };
  const found = await ask({ "request[browse]": "popular", "request[page]": String(page) });
  const wanted = page === 1 ? await ask({ "request[tag]": "adopt-me" }) : [];
  const read = [...wanted.map((item) => ({ ...item, tags: { ...item.tags, "adopt-me": "adopt-me" } })), ...found].map((item) => readPlugin(item, now)).filter(Boolean);
  return { orphans: read.filter(isOrphan), read: read.length, smallest: found.length ? Math.min(...found.map((item) => Number(item.active_installs) || 0)) : 0 };
}
function readAddon(item, now) {
  const updated = Date.parse(item.last_updated ?? "");
  if (!/^[\p{L}\p{N}._~%-]{1,200}$/u.test(item.slug ?? "") || !Number.isFinite(updated) || item.is_disabled) return null;
  const word = (value) => typeof value === "string" ? value : value?.["en-US"] ?? Object.values(value ?? {})[0] ?? "";
  const promoted = Array.isArray(item.promoted) ? item.promoted.length > 0 : Boolean(item.promoted);
  const author = item.authors?.[0];
  return { slug: `firefox/${item.slug}`, name: plain(word(item.name)).slice(0, 120), email: /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(word(item.support_email)) ? word(item.support_email) : null, website: /^https?:\/\//.test(word(item.homepage?.url ?? item.homepage)) ? word(item.homepage?.url ?? item.homepage) : null, author: plain(author?.name).slice(0, 80), profile: /^https:\/\/addons\.mozilla\.org\//.test(author?.url ?? "") ? author.url : null, unit: "daily users", shop: "Firefox", installs: Number(item.average_daily_users) || 0, days: Math.floor((now - updated) / DAY_MS), updated: item.last_updated.slice(0, 10), tested: null, votes: Number(item.ratings?.count) || 0, bad: 0, rating: Number(item.ratings?.average) || null, unanswered: 0, wanted: false, promoted, page: `https://addons.mozilla.org/en-US/firefox/addon/${encodeURIComponent(item.slug)}/` };
}
async function scanAddons({ page, fetchImpl = fetch, now = Date.now() }) {
  const response = await fetchImpl(`https://addons.mozilla.org/api/v5/addons/search/?type=extension&app=firefox&sort=users&page_size=50&page=${page}`, { headers: { accept: "application/json", "user-agent": "UberBondPluginRadar/1.0" }, signal: AbortSignal.timeout(3e4) });
  if (!response.ok) throw new Error(`Firefox answered ${response.status}`);
  const found = (await response.json()).results ?? [];
  const read = found.map((item) => readAddon(item, now)).filter(Boolean);
  return { orphans: read.filter((item) => !item.promoted && isOrphan(item)), read: read.length, smallest: found.length ? Math.min(...found.map((item) => Number(item.average_daily_users) || 0)) : 0 };
}
function orphanMessage(plugin, senderName) {
  const shop2 = plugin.shop ?? "WordPress";
  const said = plugin.complaints?.find((item) => item.broken);
  const quote = said ? `\u201C${said.text.length > 90 ? `${said.text.slice(0, 90).replace(/\s\S*$/, "")}\u2026` : said.text.replace(/[.\s]+$/, "")}\u201D` : "";
  const stars = plugin.rating && plugin.votes ? `${plugin.rating.toFixed(1)} stars from ${plugin.votes.toLocaleString("en-US")} votes` : "";
  return ["Hi,", "", `${plugin.name} still has about ${plugin.installs.toLocaleString("en-US")} ${plugin.unit ?? "websites"}, and its last update was on ${plugin.updated}.`, plugin.wanted ? "I saw that you look for someone to take it over, and I would like to." : quote ? `A recent user wrote: ${quote}.` : stars ? `It stands at ${stars}, so there are users who would be glad about a repair.` : "Some users still wait for answers.", `If you no longer have time for it, I would take over the work: first a version that runs well in today\u2019s ${shop2}, then the open questions.`, "There is no payment up front in either direction. You would get 30% of whatever a paid version earns, in writing, and stay named as the first author; users would be told about the change.", "Is that something you would talk about? If not, a short no is enough and I will not write again.", "", senderName].join("\n");
}
async function readComplaints(plugin, { fetchImpl = fetch, now = Date.now(), most = 3 } = {}) {
  const headers = { accept: "application/json", "user-agent": "UberBondPluginRadar/1.0" };
  const ask = async (url) => {
    const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(3e4) });
    return response.ok ? response.json() : null;
  };
  let list2 = [];
  if (plugin.shop === "Firefox") {
    const data = await ask(`https://addons.mozilla.org/api/v5/ratings/rating/?addon=${encodeURIComponent(plugin.slug.slice(8))}&score=1,2&page_size=25`);
    list2 = (data?.results ?? []).map((item) => ({ stars: item.score, date: String(item.created ?? "").slice(0, 10), text: plain(item.body) }));
  } else {
    const data = await ask(`${API}?action=plugin_information&request[slug]=${encodeURIComponent(plugin.slug)}&request[fields][reviews]=1&request[fields][sections]=1`);
    const html = data?.sections?.reviews ?? "";
    list2 = html.split(/<div class="review">/).slice(1).map((part) => ({ stars: Number(part.match(/data-rating="(\d)"/)?.[1] ?? 5), date: Number.isFinite(Date.parse(part.match(/review-date">([^<]+)/)?.[1] ?? "")) ? new Date(Date.parse(part.match(/review-date">([^<]+)/)[1])).toISOString().slice(0, 10) : "", text: plain((part.match(/review-title">([^<]*)/)?.[1] ?? "") + ". " + (part.match(/review-body">([\s\S]*?)<\/div>/)?.[1] ?? "")) })).filter((item) => item.stars <= 2);
  }
  const broken = /not work|doesn.?t work|stopped|broke|bug|crash|error|useless|fail|no longer|dead|outdated|abandon|update|incompatib|fatal/i;
  return list2.filter((item) => item.text.length > 8 && item.date && now - Date.parse(item.date) < 3 * 365 * DAY_MS).sort((a, b) => Number(broken.test(b.text)) - Number(broken.test(a.text)) || b.date.localeCompare(a.date)).slice(0, most).map((item) => ({ ...item, text: item.text.slice(0, 220), broken: broken.test(item.text) }));
}

// src/chrome-radar.mjs
var HOME = "https://chromewebstore.google.com";
var DAY_MS2 = 864e5;
var ID = /^[a-p]{32}$/;
var HEADERS = { "user-agent": "UberBondPluginRadar/1.0", "accept-language": "en" };
var SEEDS = Object.freeze(["/category/extensions", ...["2025_favorites", "ai_assistants", "deep_work_collection", "games_retro", "spring_cleaning", "tabs_control", "weather_extensions"].map((name) => `/collection/${name}`)]);
var allowed = (path2) => /^\/(?:category|collection)\/[\w/]+$/.test(path2) || /^\/detail\/[a-p]{32}$/.test(path2) || /^\/sitemap(?:\?shard=\d{1,3})?$/.test(path2);
var blocks = (html) => [...html.matchAll(/AF_initDataCallback\(\{key: '[^']+', hash: '[^']*', data:([\s\S]*?), sideChannel: \{\}\}\);<\/script>/g)].flatMap((match) => {
  try {
    return [JSON.parse(match[1])];
  } catch {
    return [];
  }
});
var time = (value) => Array.isArray(value) && Number.isFinite(value[0]) ? value[0] * 1e3 : null;
var clean = (value, size = 200) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, size);
var card = (row) => {
  let manifest = null;
  try {
    manifest = JSON.parse(row[18] ?? "null");
  } catch {
  }
  return { id: row[0], name: clean(row[2], 120), rating: Number(row[3]) || null, votes: Number(row[4]) || 0, summary: clean(row[6]), category: row[11]?.[0] ?? null, users: Number(row[14]) || 0, created: time(row[17]), manifest: Number(manifest?.manifest_version ?? String(row[18] ?? "").match(/"manifest_version"\s*:\s*(\d)/)?.[1]) || null, sites: manifest ? [...new Set([...manifest.host_permissions ?? [], ...manifest.permissions ?? [], ...(manifest.content_scripts ?? []).flatMap((item) => item.matches ?? [])].filter((item) => typeof item === "string" && /:\/\/|<all_urls>/.test(item)))].slice(0, 12) : [] };
};
function readCards(html) {
  const found = /* @__PURE__ */ new Map();
  const walk = (value) => {
    if (!Array.isArray(value)) return;
    if (typeof value[0] === "string" && ID.test(value[0]) && typeof value[2] === "string" && value.length > 14) {
      if (!found.has(value[0])) found.set(value[0], card(value));
    }
    value.forEach(walk);
  };
  blocks(html).forEach(walk);
  return [...found.values()];
}
function readDetail(html, id, now = Date.now()) {
  const data = blocks(html).find((block) => block?.[0]?.[0] === id);
  if (!data) return null;
  const cards = readCards(html);
  const main = cards.find((item) => item.id === id);
  const updated = time(data[14]);
  const owner = data[10] ?? [];
  if (!main || !updated) return null;
  const mail = /^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(owner[0] ?? "") ? owner[0] : null;
  const web = (value) => /^https?:\/\//.test(value ?? "") ? value : null;
  return { ...main, updated: new Date(updated).toISOString().slice(0, 10), days: Math.floor((now - updated) / DAY_MS2), owner: clean(owner[5] ?? owner[6], 80), company: clean(owner[7], 80) || null, trader: owner[3] === 1, email: mail, website: web(data[26]) ?? web(data[0]?.[7]), page: `${HOME}/detail/${id}`, related: cards.filter((item) => item.id !== id) };
}
var isTarget = (item, { least = 15e3, most = 3e5, days = 365 } = {}) => item.users >= least && item.users <= most && item.days >= days && !isLargeOwner(`${item.owner} ${item.company ?? ""}`, item.name);
async function crawl({ state = { seen: {}, queue: {}, pages: 0 }, budget = 200, jobs = 3, pauseMs = 350, fetchImpl = fetch, now = Date.now(), least = 15e3, most = 3e5, save = () => {
}, stopped = () => false } = {}) {
  const pause = (ms) => new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
  let refused = null;
  let left = budget;
  const get = async (path2) => {
    if (!allowed(path2)) throw new Error("This page is not allowed");
    const response = await fetchImpl(`${HOME}${path2}`, { headers: HEADERS, signal: AbortSignal.timeout(3e4) });
    if ([403, 429].includes(response.status)) {
      refused = `Chrome Web Store answered ${response.status}`;
      return null;
    }
    return response.ok ? response.text() : null;
  };
  const note = (list2) => {
    for (const item of list2) if (!state.seen[item.id] && item.users >= least / 3 && item.users <= most * 4 && !(item.created && now - item.created < 365 * DAY_MS2)) state.queue[item.id] = item.users >= least && item.users <= most ? 2 + (item.rating ? (5 - item.rating) / 5 : 0) : 1;
  };
  if (!state.pages) for (const seed of SEEDS) {
    const html = await get(seed);
    if (html) note(readCards(html));
    if (refused) break;
    await pause(pauseMs);
  }
  const worker = async () => {
    while (left > 0 && !refused && !stopped()) {
      const id = Object.keys(state.queue).reduce((best, key) => best === null || state.queue[key] > state.queue[best] ? key : best, null);
      if (!id) {
        await pause(pauseMs);
        if (!Object.keys(state.queue).length) return;
        continue;
      }
      delete state.queue[id];
      state.seen[id] = 1;
      left -= 1;
      try {
        const html = await get(`/detail/${id}`);
        state.pages += 1;
        const item = html && readDetail(html, id, now);
        if (item) {
          const { related, ...facts } = item;
          note(related);
          state.seen[id] = facts;
        }
      } catch {
      }
      if (state.pages % 25 === 0) save(state);
      await pause(pauseMs);
    }
  };
  await Promise.all(Array.from({ length: jobs }, worker));
  save(state);
  return { state, refused, targets: Object.values(state.seen).filter((item) => item !== 1 && isTarget(item, { least, most })) };
}
var asPlugin = (item) => ({ slug: `chrome/${item.id}`, name: item.name, author: item.owner, email: item.email, website: item.website, profile: null, unit: "users", shop: "Chrome", installs: item.users, days: item.days, updated: item.updated, tested: null, votes: item.votes, rating: item.rating, bad: 0, unanswered: 0, wanted: false, everywhere: item.sites.some((site) => ["<all_urls>", "*://*/*", "http://*/*", "https://*/*"].includes(site)), page: item.page });
async function scanChrome({ file, budget = 40, wholeWalk = 1600, now = Date.now(), ...rest }) {
  let state = null;
  try {
    state = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
  }
  if (!state?.seen || state.done) state = { seen: {}, queue: {}, pages: 0 };
  const walked = await crawl({ state, budget, now, jobs: 2, ...rest });
  state.done = Boolean(walked.refused) || state.pages >= wholeWalk || !Object.keys(state.queue).length;
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(state));
  fs.renameSync(`${file}.tmp`, file);
  return { orphans: walked.targets.filter((item) => item.email && !item.trader && !item.company).map(asPlugin), read: state.pages, done: state.done, refused: walked.refused };
}

// packages/orphan-sniper/index.mjs
var option = (name, fallback) => {
  const at = process.argv.indexOf(name);
  return at > 0 ? process.argv[at + 1] : fallback;
};
var wait = (ms) => new Promise((resolve) => {
  setTimeout(resolve, ms);
});
var folder = path.resolve(option("--folder", "orphan-sniper-data"));
var pages = Math.max(10, Math.min(3e3, Number(option("--pages", 300)) || 300));
fs2.mkdirSync(folder, { recursive: true });
var shop = async (scan) => {
  const found = [];
  for (let page = 1; page <= 20; page += 1) {
    const part = await scan({ page });
    found.push(...part.orphans);
    if (part.smallest < 15e3) break;
    await wait(400);
  }
  return found;
};
var settled = await Promise.allSettled([scanChrome({ file: path.join(folder, "chrome.json"), budget: pages }).then((result) => result.orphans), shop(scanAddons), shop(scanPlugins)]);
settled.forEach((result, index) => {
  if (result.status === "rejected") console.error(`${["Chrome", "Firefox", "WordPress"][index]}: ${result.reason.message}`);
});
var list = settled.flatMap((result) => result.status === "fulfilled" ? result.value : []).filter((item) => item.installs >= 15e3 && item.installs <= 3e5).sort((a, b) => orphanScore(b) - orphanScore(a)).slice(0, 200);
for (const item of list) if (item.shop !== "Chrome") {
  item.complaints = await readComplaints(item).catch(() => []);
  await wait(250);
}
var rows = list.map((item) => ({ ...item, message: orphanMessage(item, "[YOUR NAME]") }));
var cell = (value) => `"${String(value ?? "").replace(/^([=+@-])/, "'$1").replaceAll('"', '""')}"`;
var columns = ["shop", "name", "author", "email", "website", "page", "installs", "updated", "rating", "votes", "message"];
fs2.writeFileSync(path.join(folder, "targets.json"), JSON.stringify(rows, null, 1));
fs2.writeFileSync(path.join(folder, "targets.csv"), `\uFEFF${[columns.join(","), ...rows.map((row) => columns.map((name) => cell(row[name] ?? (name === "shop" ? "WordPress" : ""))).join(","))].join("\r\n")}`);
console.log(`${rows.length} plugins, ${rows.filter((row) => row.email).length} with a public email address.
${folder}`);
