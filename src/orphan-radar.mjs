// Finds WordPress plugins that many websites use and nobody looks after.
//
// It uses the official public list. It ranks what is worth a talk with the
// owner. Taking over works only with the owner's yes, or through the official
// team when an owner no longer answers. People trust an update from a plugin
// they installed, so a new owner must tell them and may not hide advertising.
const API = 'https://api.wordpress.org/plugins/info/1.2/'; const DAY_MS = 24 * 60 * 60 * 1000;
const COMPANIES = /\b(automattic|wordpress\.org|woocommerce|woothemes|wordpress contributors|sakurainternet|yoast|google|facebook|meta|microsoft|paypal|stripe|mailchimp|godaddy|hubspot|elementor|syed balkhi|awesome motive|wpdeveloper|themeisle|jetpack|godaddy|cloudflare|bluehost|siteground|hostinger)\b/i;
const plain = value => String(value ?? '').replace(/<[^>]*>/g, '').replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

export function readPlugin(item, now) {
  const updated = Date.parse(String(item.last_updated ?? '').slice(0, 10)); if (!/^[a-z0-9-]{1,200}$/.test(item.slug ?? '') || !Number.isFinite(updated)) return null;
  const votes = Number(item.num_ratings) || 0; const bad = Object.entries(item.ratings ?? {}).filter(([stars]) => Number(stars) <= 2).reduce((sum, [, count]) => sum + Number(count), 0);
  return { slug: item.slug, name: plain(item.name).slice(0, 120), author: plain(item.author).slice(0, 80), profile: /^https:\/\/profiles\.wordpress\.org\//.test(item.author_profile ?? '') ? item.author_profile : null, installs: Number(item.active_installs) || 0, days: Math.floor((now - updated) / DAY_MS), updated: String(item.last_updated).slice(0, 10), tested: String(item.tested ?? '').slice(0, 12), votes, bad, unanswered: Math.max(0, (Number(item.support_threads) || 0) - (Number(item.support_threads_resolved) || 0)), wanted: Object.hasOwn(item.tags ?? {}, 'adopt-me'), page: `https://wordpress.org/plugins/${item.slug}/` };
}
/** Many users, no care for a year, and no large company behind it. */
export const isOrphan = plugin => plugin.wanted ? plugin.installs >= 200 : plugin.installs >= 5000 && plugin.days >= 365 && !COMPANIES.test(plugin.author);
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
export function orphanMessage(plugin, senderName) {
  return ['Hi,', '', `Your plugin ${plugin.name} still runs on more than ${plugin.installs.toLocaleString('en-US')} websites. The last update was on ${plugin.updated}.`, '', plugin.wanted ? 'I saw that you look for someone to take it over. I would like to.' : 'If you no longer have time for it, I would like to look after it: first a version that works with the current WordPress, then the open support questions.', '', 'You keep the credit as the first author. If a paid version ever earns money, we can agree on a share for you in writing. Users would be told about the new owner.', '', 'Would you like to talk about it?', '', senderName].join('\n');
}
