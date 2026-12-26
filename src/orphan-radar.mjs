// Finds WordPress plugins and Firefox add-ons that many people use and nobody
// looks after.
//
// It uses the official public lists. Chrome has its own file, chrome-radar.mjs.
// It ranks what is worth a talk with the owner. Taking over works only with the owner's yes, or through the official
// team when an owner no longer answers. People trust an update from a plugin
// they installed, so a new owner must tell them and may not hide advertising.
const API = 'https://api.wordpress.org/plugins/info/1.2/'; const DAY_MS = 24 * 60 * 60 * 1000;
const COMPANIES = /\b(automattic|wordpress\.org|woocommerce|woothemes|wordpress contributors|sakurainternet|yoast|google|facebook|meta|microsoft|paypal|stripe|mailchimp|godaddy|hubspot|elementor|syed balkhi|awesome motive|wpdeveloper|themeisle|jetpack|godaddy|cloudflare|bluehost|siteground|hostinger|firefox|mozilla|capital one|cisco|norton\w*|honey|apple|bosa|qwant|mendeley|logitech|avira|avast|avg|mcafee|kaspersky|bitdefender|adobe|amazon|ebay|yahoo|duckduckgo|dropbox|evernote|vue\.js|phantom|metamask|opera|samsung|ibm|oracle|zoom|slack|ghostery|grammarly|workona|blackbox ai|zhipu\w*|baidu|tencent|bytedance|alibaba|naver|kakao|yandex)\b|阿里巴巴|百度|腾讯|\b(inc|ltd|llc|gmbh|corp|corporation|limited)\b\.?$/i;
/** Add-ons that move your searches to another search page. Nobody should want to inherit them. */
const SEARCH_CHANGER = /custom web search|(&|and) (web )?search$/i;
export const isLargeOwner = (owner, name) => COMPANIES.test(owner) || SEARCH_CHANGER.test(name);
const plain = value => String(value ?? '').replace(/<[^>]*>/g, '').replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

export function readPlugin(item, now) {
  const updated = Date.parse(String(item.last_updated ?? '').slice(0, 10)); if (!/^[a-z0-9-]{1,200}$/.test(item.slug ?? '') || !Number.isFinite(updated)) return null;
  const votes = Number(item.num_ratings) || 0; const bad = Object.entries(item.ratings ?? {}).filter(([stars]) => Number(stars) <= 2).reduce((sum, [, count]) => sum + Number(count), 0);
  return { slug: item.slug, name: plain(item.name).slice(0, 120), author: plain(item.author).slice(0, 80), profile: /^https:\/\/profiles\.wordpress\.org\//.test(item.author_profile ?? '') ? item.author_profile : null, unit: 'websites', shop: 'WordPress', installs: Number(item.active_installs) || 0, days: Math.floor((now - updated) / DAY_MS), updated: String(item.last_updated).slice(0, 10), tested: String(item.tested ?? '').slice(0, 12), votes, bad, unanswered: Math.max(0, (Number(item.support_threads) || 0) - (Number(item.support_threads_resolved) || 0)), wanted: Object.hasOwn(item.tags ?? {}, 'adopt-me'), page: `https://wordpress.org/plugins/${item.slug}/` };
}
/** Many users, no care for a year, and no large company behind it. */
export const isOrphan = plugin => plugin.wanted ? plugin.installs >= 200 : plugin.installs >= 5000 && plugin.days >= 365 && !COMPANIES.test(plugin.author) && !SEARCH_CHANGER.test(plugin.name);
export const orphanScore = plugin => Math.log10(plugin.installs + 1) * 20 + Math.min(plugin.days / 365, 4) * 8 + Math.min(plugin.unanswered, 10) * 2 + (plugin.wanted ? 40 : 0);

/** One small piece: the list of plugins whose owners look for someone, and one page of the most used. */
export async function scanPlugins({ page, fetchImpl = fetch, now = Date.now() }) {
  const ask = async fields => {
    const query = new URLSearchParams({ action: 'query_plugins', 'request[per_page]': '100', ...Object.fromEntries(['description', 'sections', 'icons', 'banners', 'versions', 'screenshots'].map(name => [`request[fields][${name}]`, '0'])), ...fields });
    const response = await fetchImpl(`${API}?${query}`, { headers: { accept: 'application/json', 'user-agent': 'UberBondPluginRadar/1.0' }, signal: AbortSignal.timeout(30_000) }); if (!response.ok) throw new Error(`WordPress answered ${response.status}`);
    return (await response.json()).plugins ?? [];
  };
  const found = await ask({ 'request[browse]': 'popular', 'request[page]': String(page) }); const wanted = page === 1 ? await ask({ 'request[tag]': 'adopt-me' }) : [];
  const read = [...wanted.map(item => ({ ...item, tags: { ...item.tags, 'adopt-me': 'adopt-me' } })), ...found].map(item => readPlugin(item, now)).filter(Boolean);
  return { orphans: read.filter(isOrphan), read: read.length, smallest: found.length ? Math.min(...found.map(item => Number(item.active_installs) || 0)) : 0 };
}
/** The same facts for a Firefox add-on. The number is people who use it on a normal day. */
export function readAddon(item, now) {
  const updated = Date.parse(item.last_updated ?? ''); if (!/^[\p{L}\p{N}._~%-]{1,200}$/u.test(item.slug ?? '') || !Number.isFinite(updated) || item.is_disabled) return null;
  const word = value => typeof value === 'string' ? value : value?.['en-US'] ?? Object.values(value ?? {})[0] ?? ''; const promoted = Array.isArray(item.promoted) ? item.promoted.length > 0 : Boolean(item.promoted); const author = item.authors?.[0];
  return { slug: `firefox/${item.slug}`, name: plain(word(item.name)).slice(0, 120), email: /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(word(item.support_email)) ? word(item.support_email) : null, website: /^https?:\/\//.test(word(item.homepage?.url ?? item.homepage)) ? word(item.homepage?.url ?? item.homepage) : null, author: plain(author?.name).slice(0, 80), profile: /^https:\/\/addons\.mozilla\.org\//.test(author?.url ?? '') ? author.url : null, unit: 'daily users', shop: 'Firefox', installs: Number(item.average_daily_users) || 0, days: Math.floor((now - updated) / DAY_MS), updated: item.last_updated.slice(0, 10), tested: null, votes: Number(item.ratings?.count) || 0, bad: 0, rating: Number(item.ratings?.average) || null, unanswered: 0, wanted: false, promoted, page: `https://addons.mozilla.org/en-US/firefox/addon/${encodeURIComponent(item.slug)}/` };
}
export async function scanAddons({ page, fetchImpl = fetch, now = Date.now() }) {
  const response = await fetchImpl(`https://addons.mozilla.org/api/v5/addons/search/?type=extension&app=firefox&sort=users&page_size=50&page=${page}`, { headers: { accept: 'application/json', 'user-agent': 'UberBondPluginRadar/1.0' }, signal: AbortSignal.timeout(30_000) }); if (!response.ok) throw new Error(`Firefox answered ${response.status}`);
  const found = (await response.json()).results ?? []; const read = found.map(item => readAddon(item, now)).filter(Boolean);
  return { orphans: read.filter(item => !item.promoted && isOrphan(item)), read: read.length, smallest: found.length ? Math.min(...found.map(item => Number(item.average_daily_users) || 0)) : 0 };
}
export function orphanMessage(plugin, senderName) {
  const shop = plugin.shop ?? 'WordPress'; const said = plugin.complaints?.find(item => item.broken); const quote = said ? `“${said.text.length > 90 ? `${said.text.slice(0, 90).replace(/\s\S*$/, '')}…` : said.text.replace(/[.\s]+$/, '')}”` : '';
  const stars = plugin.rating && plugin.votes ? `${plugin.rating.toFixed(1)} stars from ${plugin.votes.toLocaleString('en-US')} votes` : '';
  return ['Hi,', '', `${plugin.name} still has about ${plugin.installs.toLocaleString('en-US')} ${plugin.unit ?? 'websites'}, and its last update was on ${plugin.updated}.`, plugin.wanted ? 'I saw that you look for someone to take it over, and I would like to.' : quote ? `A recent user wrote: ${quote}.` : stars ? `It stands at ${stars}, so there are users who would be glad about a repair.` : 'Some users still wait for answers.', `If you no longer have time for it, I would take over the work: first a version that runs well in today’s ${shop}, then the open questions.`, 'There is no payment up front in either direction. You would get 30% of whatever a paid version earns, in writing, and stay named as the first author; users would be told about the change.', 'Is that something you would talk about? If not, a short no is enough and I will not write again.', '', senderName].join('\n');
}

/** What unhappy users wrote lately, from the official services. Names of the writers are dropped. */
export async function readComplaints(plugin, { fetchImpl = fetch, now = Date.now(), most = 3 } = {}) {
  const headers = { accept: 'application/json', 'user-agent': 'UberBondPluginRadar/1.0' }; const ask = async url => { const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(30_000) }); return response.ok ? response.json() : null; }; let list = [];
  if (plugin.shop === 'Firefox') { const data = await ask(`https://addons.mozilla.org/api/v5/ratings/rating/?addon=${encodeURIComponent(plugin.slug.slice(8))}&score=1,2&page_size=25`); list = (data?.results ?? []).map(item => ({ stars: item.score, date: String(item.created ?? '').slice(0, 10), text: plain(item.body) })); }
  else { const data = await ask(`${API}?action=plugin_information&request[slug]=${encodeURIComponent(plugin.slug)}&request[fields][reviews]=1&request[fields][sections]=1`); const html = data?.sections?.reviews ?? ''; list = html.split(/<div class="review">/).slice(1).map(part => ({ stars: Number(part.match(/data-rating="(\d)"/)?.[1] ?? 5), date: Number.isFinite(Date.parse(part.match(/review-date">([^<]+)/)?.[1] ?? '')) ? new Date(Date.parse(part.match(/review-date">([^<]+)/)[1])).toISOString().slice(0, 10) : '', text: plain((part.match(/review-title">([^<]*)/)?.[1] ?? '') + '. ' + (part.match(/review-body">([\s\S]*?)<\/div>/)?.[1] ?? '')) })).filter(item => item.stars <= 2); }
  const broken = /not work|doesn.?t work|stopped|broke|bug|crash|error|useless|fail|no longer|dead|outdated|abandon|update|incompatib|fatal/i; return list.filter(item => item.text.length > 8 && item.date && now - Date.parse(item.date) < 3 * 365 * DAY_MS).sort((a, b) => Number(broken.test(b.text)) - Number(broken.test(a.text)) || b.date.localeCompare(a.date)).slice(0, most).map(item => ({ ...item, text: item.text.slice(0, 220), broken: broken.test(item.text) }));
}
