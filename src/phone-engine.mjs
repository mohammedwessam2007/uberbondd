// The phone engine: a distribution engine small enough to live on a phone.
//
// It joins parts that were built apart: the map search, the read-only site
// checker and the agency scan. Nobody has to give it a list:
//   1. it asks a free map for businesses with a website, once a day (after a
//      busy answer it waits three hours), or reads your own `sites.txt`;
//   2. it reads a few of those websites every half hour, slowly;
//   3. a problem counts only when a second check, at least an hour later, sees it again;
//   4. it reads "Website by ..." at the bottom of the page, so problems group
//      under the company that built the sites;
//   5. a person marks each problem real or not real on the phone;
//   6. only then does it write a message, for the person to copy.
//
// While it reads a page it also notes smaller problems, each with a ready fix.
// Once a day it looks for open public contracts and for the companies that won
// the same kind before (tender-engine.mjs).
//
// It sends nothing. It fills in no form, uses no account, no key and no model.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { discoverBusinesses } from './discovery.mjs';
import { decodeEntities, visibleText } from './inquiry-path-coherence.mjs';
import { claimKeyOf } from './inquiry-findings.mjs';
import { probeInquiryPath } from './inquiry-path-probe.mjs';
import { FIX_TITLES, mailFixes, pageFixes } from './site-fixes.mjs';
import { TENDER_DEFAULTS, daysLeft, findTenders } from './tender-engine.mjs';
import { addAwards } from './contract-graph.mjs';
import { contactPaths, deadPaths, generalEmail, joinPaths, pageFacts } from './contact-paths.mjs';
import { forgetOldRequests } from './buyer-desk.mjs';
import { PROBLEM_FIX } from './proof-pages.mjs';
import { orphanScore, scanAddons, scanPlugins } from './orphan-radar.mjs';
import { scanChrome } from './chrome-radar.mjs';
import { filmProblem } from './leak-video.mjs';
import { CITIES, noteLand, scanCity } from './land-radar.mjs';
import { studyGaps } from './market-gaps.mjs';
import { recordLook, snapshot, watchDue } from './site-watch.mjs';
import { politeEnd } from './mail-rules.mjs';

export const PHONE_ENGINE_VERSION = 'uberbond.phone-engine.v1';
// Wrong-number labels are left out on purpose: call tracking causes them.
export const COUNTED_CODES = Object.freeze(['FORM_SUBMITS_TO_NONEXISTENT_HOST', 'STRUCTURED_DATA_UNPARSEABLE', 'TEL_LINK_MALFORMED', 'BOOKING_PAGE_GONE', 'WHATSAPP_NUMBER_BROKEN']);
export const RECHECK_AFTER_MS = 60 * 60 * 1000;
/** Two looks closer together than this count as one look. */
export const MIN_LOOK_GAP_MS = 10 * 60 * 1000;
export const REPAIR_PRICE_USD = 250;
export const MAP_AGAIN_AFTER_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// south, west, north, east
export const AREAS = Object.freeze({
  austin: [30.0, -98.1, 30.6, -97.4], houston: [29.5, -95.9, 30.1, -95.0], phoenix: [33.2, -112.5, 33.8, -111.6],
  denver: [39.5, -105.3, 40.0, -104.6], seattle: [47.3, -122.5, 47.8, -122.0], chicago: [41.6, -88.0, 42.1, -87.5],
  atlanta: [33.5, -84.7, 34.1, -84.0], tampa: [27.6, -82.9, 28.2, -82.2], toronto: [43.5, -79.7, 43.9, -79.1],
  portland: [45.3, -122.9, 45.7, -122.4], 'san-diego': [32.5, -117.3, 33.1, -116.8], minneapolis: [44.7, -93.6, 45.2, -92.9]
});
/** The country of a website from the map. Null for your own list. */
export const countryOfArea = area => area === 'toronto' ? 'CAN' : Object.hasOwn(AREAS, area) ? 'USA' : null;
export const DEFAULT_CONFIG = Object.freeze({
  areas: Object.keys(AREAS), categories: ['trades', 'dentist', 'lawyer', 'veterinary', 'real_estate'],
  sitesPerDay: 40, sitesPerRound: 4, senderName: 'Mohamed', mapServer: 'https://overpass.private.coffee/api/interpreter', websites: true, tenders: true, films: true, plugins: true, markets: true, land: true, landCities: Object.keys(CITIES),
  messagesPerDay: 10, postalAddress: '', contact: '', payLink: '', publicAddress: '', shareTools: false, toolCallsPerDay: 200, repairPriceUsd: REPAIR_PRICE_USD, ...TENDER_DEFAULTS
});

const PLAIN = {
  FORM_SUBMITS_TO_NONEXISTENT_HOST: ['The contact form points to a web address that does not exist.', 'Do not fill in the form. A script on the page can still send it another way, so only the owner can be fully sure: ask when the last message from this form arrived.'],
  STRUCTURED_DATA_UNPARSEABLE: ['The business details written for Google are broken code, so Google cannot read them.', 'Paste the page address into Google\'s Rich Results Test. If it shows no error, tap Not real.'],
  TEL_LINK_MALFORMED: ['A call button is written wrongly.', 'Open the page on your phone and tap the call button. If your dialer opens with the right number, tap Not real. Do not place the call.'],
  BOOKING_PAGE_GONE: ['The booking link opens a page that does not exist.', 'Open the page and tap the booking link. If you can see free times, tap Not real. Do not book.'],
  WHATSAPP_NUMBER_BROKEN: ['The WhatsApp button has a number that cannot work.', 'Open the page and tap the WhatsApp button. If the right chat opens, tap Not real. Do not write.']
};
export const howToCheck = code => PLAIN[code]?.[1] ?? 'Open the page and look.';
export const plainProblem = code => PLAIN[code]?.[0] ?? FIX_TITLES[code] ?? 'A contact path on the website is broken.';

const hostOf = url => new URL(url).hostname.toLowerCase().replace(/^www\./, '');
const dayOf = now => new Date(now).toISOString().slice(0, 10);

/* ---------- private files ---------- */

/** Refuse a folder inside any git repository: the results name real businesses. */
export function assertPrivateFolder(dir) {
  let at = path.resolve(dir);
  while (!fs.existsSync(at)) at = path.dirname(at);
  for (at = fs.realpathSync(at); ; at = path.dirname(at)) {
    if (fs.existsSync(path.join(at, '.git'))) throw new Error('This folder is inside a git repository. Choose a private folder outside it.');
    if (path.dirname(at) === at) return;
  }
}
function saveJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  // Written to the disk in full first, then swapped. A phone that dies in the
  // middle keeps the old file.
  const handle = fs.openSync(temporary, 'w', 0o600); try { fs.writeFileSync(handle, `${JSON.stringify(value, null, 1)}\n`); fs.fsyncSync(handle); } finally { fs.closeSync(handle); }
  fs.renameSync(temporary, file);
}
const readJson = file => { try { const value = JSON.parse(fs.readFileSync(file, 'utf8')); return value && typeof value === 'object' && !Array.isArray(value) ? value : null; } catch { return null; } };
/** The saved state, or yesterday's copy when the file is damaged. The damaged file is kept. */
function readState(dir) {
  const file = path.join(dir, 'state.json'); const copy = path.join(dir, 'state.backup.json'); if (!fs.existsSync(file)) return { state: null, repaired: false }; const state = readJson(file); if (state) return { state, repaired: false };
  const backup = readJson(copy); fs.renameSync(file, path.join(dir, `state.broken-${Date.now()}.json`)); if (backup) saveJson(file, backup); return { state: backup, repaired: true };
}
const newState = () => ({ version: PHONE_ENGINE_VERSION, day: null, checkedToday: 0, mapAskedAt: 0, areaIndex: 0, lastNote: 'Not started yet.', sites: {}, tendersAskedAt: 0, tenders: {}, renewals: {}, sent: {}, requests: {}, watch: {}, builderMail: {}, plugins: {}, pluginPage: 1, pluginShop: 'wordpress', pluginsDoneAt: 0, land: {}, landAt: 0, studies: [], studiedAt: 0, keys: {} });

export function openEngine(dir) {
  assertPrivateFolder(dir);
  const read = name => { const file = path.join(dir, name); return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null; };
  const saved = read('config.json');
  if (!saved) saveJson(path.join(dir, 'config.json'), DEFAULT_CONFIG);
  const config = { ...DEFAULT_CONFIG, ...saved };
  const bounded = (value, fallback, max) => Math.max(1, Math.min(max, Math.floor(Number(value)) || fallback));
  config.sitesPerDay = bounded(config.sitesPerDay, 40, 200);
  config.sitesPerRound = bounded(config.sitesPerRound, 4, 10);
  config.areas = config.areas.filter(name => AREAS[name]);
  if (!config.areas.length) throw new Error(`No known area in config.json. Choose from: ${Object.keys(AREAS).join(', ')}`);
  config.tendersPerDay = bounded(config.tendersPerDay, 5, 10);
  config.tenderMinDays = bounded(config.tenderMinDays, 14, 60);
  config.messagesPerDay = bounded(config.messagesPerDay, 10, 25);
  config.toolCallsPerDay = bounded(config.toolCallsPerDay, 200, 2000);
  const kept = readState(dir); const state = { ...newState(), ...kept.state };
  const backup = () => { const file = path.join(dir, 'state.json'); if (readJson(file)) { fs.copyFileSync(file, path.join(dir, 'state.backup.tmp')); fs.renameSync(path.join(dir, 'state.backup.tmp'), path.join(dir, 'state.backup.json')); } };
  // The map of awards is large and changes once a day, so it has its own file.
  let graph = null;
  return { dir, config, state, repaired: kept.repaired, backup, get graph() { return graph ??= { awards: {}, ...read('graph.json') }; }, saveGraph: () => saveJson(path.join(dir, 'graph.json'), graph), save: () => saveJson(path.join(dir, 'state.json'), state) };
}

/* ---------- who built the site ---------- */

const PLATFORM = /(^|\.)(wordpress|wix|squarespace|shopify|godaddy|weebly|webflow|google|facebook|instagram|twitter|x|linkedin|youtube|tiktok|yelp|elementor|cloudflare|automattic|duda|hibu|yext|bbb|w3|schema|jotform|calendly|housecallpro|servicetitan|recaptcha|gstatic|apple|bing|microsoft)\.[a-z.]+$/i;
const CREDIT = /\b(?:web\s?sites?|web|sites?|designed|design|built|developed|development|created|crafted|made|managed|marketing|seo|powered)\b[^.<>|]{0,40}\bby\b[\s:–—-]*$/i;
const CREDIT_INSIDE = /^\s*(?:(?:web\s?site|web|site|designed|design|built|developed|created|powered|marketing)\b[^.]{0,40}\bby\b[\s:–—-]*)(.{2,60})$/i;

/** The company named in "Website by ...", with its link. Null when the page does not say. */
export function builderCredit(html, siteUrl) {
  const site = hostOf(siteUrl);
  const text = String(html ?? '');
  const links = [...text.matchAll(/<a\b[^>]*?href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a\s*>/gi)];
  // The credit is at the bottom of the page, so read from the end.
  for (const link of links.reverse()) {
    let url; try { url = new URL(decodeEntities(link[2]).trim(), siteUrl); } catch { continue; }
    if (!/^https?:$/.test(url.protocol)) continue;
    const host = hostOf(url.href);
    if (host === site || host.endsWith(`.${site}`) || PLATFORM.test(host)) continue;
    const image = (link[3].match(/<img\b[^>]*?\balt\s*=\s*(["'])(.*?)\1/i) ?? [])[2] ?? '';
    const label = (visibleText(link[3]) || decodeEntities(image)).replace(/\s+/g, ' ').trim();
    const before = visibleText(text.slice(Math.max(0, link.index - 400), link.index)).replace(/\s+/g, ' ').slice(-90);
    const inside = label.match(CREDIT_INSIDE);
    if (!inside && !CREDIT.test(before)) continue;
    return { host, url: `${url.protocol}//${url.hostname}/`, name: (inside ? inside[1] : label).trim().slice(0, 60) || host };
  }
  return null;
}

/* ---------- two looks ---------- */

/** Only what was seen twice. Anything unclear is dropped: one look, a missing time, two looks close together, or a second look after `now`. */
export function verifiedOnly(findings, now = null) {
  return (Array.isArray(findings) ? findings : []).filter(item => Number.isFinite(item?.checks) && item.checks >= 2 && Number.isFinite(item.firstAt) && Number.isFinite(item.secondAt)
    && item.secondAt - item.firstAt >= MIN_LOOK_GAP_MS && (now === null || item.secondAt <= now));
}
// A site keeps its first look in `checkedAt` and its second in `confirmedAt`.
const twoLooks = site => verifiedOnly([{ checks: 2, firstAt: site?.checkedAt, secondAt: site?.confirmedAt }]).length === 1;

/* ---------- one site ---------- */

export const countedFindings = receipt => (receipt?.analysis?.findings ?? [])
  .filter(finding => finding.firstTouchUse === 'MAY_STATE_AS_OBSERVED_FACT' && COUNTED_CODES.includes(finding.code));

async function look(site, probe, dead) {
  let credit = null; let fixes = null; const seen = []; let facts = [];
  const receipt = await probe({ website: site.url, maxPages: 4, onPage: page => { credit ??= builderCredit(page.html, page.url); fixes ??= pageFixes(page.html); seen.push(contactPaths(page.html, page.url)); facts = [...new Set([...facts, ...pageFacts(page.html)])].slice(0, 80); } });
  const paths = joinPaths(seen); const readable = receipt.ok === true && receipt.pages.some(page => page.status >= 200 && page.status < 300);
  const findings = countedFindings(receipt).map(finding => ({ code: finding.code, key: claimKeyOf(finding), title: finding.title, page: finding.evidence?.[0]?.url ?? site.url, excerpt: String(finding.evidence?.[0]?.excerpt ?? '').slice(0, 300) }));
  if (readable) findings.push(...(await dead(paths)).map(item => ({ ...item, page: site.url })));
  // Without every page, a missing phone number proves nothing.
  const whole = !(receipt.refusals ?? []).some(item => ['FETCH_FAILED', 'SITE_RATE_LIMITED_OR_UNAVAILABLE'].includes(item.reason));
  return { receipt, credit, fixes: fixes ?? [], paths, facts, findings, readable, whole };
}

async function firstCheck(site, { probe, mail, dead, now }) {
  const { receipt, credit, fixes, paths, findings, readable } = await look(site, probe, dead);
  site.checkedAt = now();
  if (!readable) { site.status = 'unreadable'; site.reason = receipt.refusals?.[0]?.reason ?? 'UNREADABLE'; return; }
  site.builder = credit; site.email = generalEmail(paths); site.adTags = paths.adTags;
  site.fixes = [...fixes, ...await mail(site.host)];
  site.status = findings.length ? 'recheck' : 'fine';
  site.found = findings;
}

async function secondCheck(site, { probe, dead, now }) {
  const { credit, findings, readable } = await look(site, probe, dead);
  if (!readable) { site.status = 'unreadable'; site.reason = 'SECOND_CHECK_UNREADABLE'; return false; }
  site.builder ??= credit;
  const again = new Set(findings.map(finding => `${finding.code}|${finding.key}`));
  site.found = site.found.filter(item => again.has(`${item.code}|${item.key}`));
  site.confirmedAt = now();
  site.status = site.found.length ? 'problem' : 'fine';
  if (site.status === 'problem') site.verdict = null;
  return site.status === 'problem';
}

/** One look at a website for another program. Sends and saves nothing. */
export async function checkOnce(website, { probe = probeInquiryPath, mail = mailFixes, dead = deadPaths } = {}) {
  const url = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`); const site = { host: hostOf(url.href), url: `${url.origin}/` };
  const { receipt, findings, fixes, paths, readable } = await look(site, probe, dead);
  if (!readable) return { website: site.host, readable: false, reason: receipt.refusals?.[0]?.reason ?? 'UNREADABLE' };
  return { website: site.host, readable: true, problems: findings.map(item => ({ id: `${item.code}|${item.key}`, problem: plainProblem(item.code), seen: item.title, page: item.page, evidence: item.excerpt })), small_problems: [...fixes, ...await mail(site.host)].map(item => ({ problem: FIX_TITLES[item.code], times: item.count, fix: item.fix })), contact_paths: { phones: paths.phones.length, emails: paths.emails.length, booking_links: paths.booking.length, forms: paths.forms } };
}

/** What the film should end on. */
export function filmTarget(item) {
  if (['BOOKING_PAGE_GONE', 'WHATSAPP_NUMBER_BROKEN'].includes(item.code)) return { link: item.key };
  if (item.code === 'TEL_LINK_MALFORMED') return { linkStart: 'tel:', text: item.excerpt };
  return item.code === 'FORM_SUBMITS_TO_NONEXISTENT_HOST' ? { formText: `${item.key} ${item.excerpt} ${item.title}` } : null;
}

/** Collect what the proof page needs, and film the problem when the phone can. */
async function makeProof(engine, site, { probe, dead, film, now }) {
  const { state, config } = engine; const { facts, readable, findings } = await look(site, probe, dead);
  // The owner may have repaired it since. Then there is nothing left to show.
  if (readable && !site.found.some(item => findings.some(found => found.code === item.code && found.key === item.key))) { site.status = 'fine'; site.repairedAt = now(); delete site.proof; delete site.verdict; return 'repaired'; }
  site.proof.facts = facts;
  if (site.builder && !Object.hasOwn(state.builderMail, site.builder.host)) {
    const paths = []; await probe({ website: site.builder.url, maxPages: 2, onPage: page => paths.push(contactPaths(page.html, page.url)) }).catch(() => {});
    state.builderMail[site.builder.host] = generalEmail(joinPaths(paths));
  }
  site.proof.state = 'ready'; if (!config.films) return 'ready';
  try {
    const item = site.found[0]; const done = await film({ url: item.page, target: filmTarget(item), day: new Date(now()).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }), say: { name: site.name, problem: plainProblem(item.code), fix: PROBLEM_FIX[item.code] }, output: path.join(engine.dir, 'films', `${site.proof.id}.mp4`) });
    if (done.film) site.proof.film = { bytes: done.bytes, at: now(), marked: done.filmedTarget }; else site.proof.noFilm = `The browser could not open the page (${done.reason ?? 'no picture'}).`;
    if (done.ok) site.phone = { covered: done.covered.map(link => link.label), sideways: done.sideways, missing: done.missing.length, errors: done.errors.length, adTags: done.adTags };
  } catch (error) { site.proof.noFilm = String(error?.message ?? error).slice(0, 160); }
  return 'ready';
}

/* ---------- one round ---------- */

/** Website addresses from a text file, one on each line. */
function listFile(engine, name) {
  const file = path.join(engine.dir, name); if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).map(text => text.split(/[,;\t]/)[0].trim()).filter(text => text && !text.startsWith('#')).slice(0, 5000).flatMap(line => {
    try { const url = new URL(/^https?:\/\//i.test(line) ? line : `https://${line}`); const host = hostOf(url.href); return host.includes('.') ? [{ host, url: `${url.origin}/` }] : []; } catch { return []; }
  });
}
/** Your own list in `sites.txt`. New websites are added. */
export function readOwnList(engine) {
  let added = 0;
  for (const { host, url } of listFile(engine, 'sites.txt')) { if (Object.hasOwn(engine.state.sites, host)) continue; engine.state.sites[host] = { host, url, name: host, kind: 'your list', area: 'your list', status: 'new' }; added += 1; }
  return added;
}
/** Plugins in `targets.json`, a list that was made somewhere else. */
export function readTargets(engine) {
  const file = path.join(engine.dir, 'targets.json'); if (!fs.existsSync(file)) return 0; let list; try { list = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return 0; } let added = 0;
  for (const item of Array.isArray(list) ? list.slice(0, 1000) : []) {
    if (!/^[a-z0-9][\w./-]{1,120}$/i.test(item?.slug ?? '') || !item.name || !(item.installs > 0) || !/^https:\/\//.test(item.page ?? '') || Object.hasOwn(engine.state.plugins, item.slug)) continue;
    engine.state.plugins[item.slug] = { wanted: false, unanswered: 0, bad: 0, votes: 0, days: 365, author: '', updated: '', ...item, profile: /^https:\/\//.test(item.profile ?? '') ? item.profile : null, status: 'open' }; added += 1;
  }
  return added;
}
/** Clients in `watch.txt`. A name that you remove is no longer watched. */
export function readWatchList(engine) {
  const listed = listFile(engine, 'watch.txt'); const { watch } = engine.state;
  for (const host of Object.keys(watch)) if (!listed.some(item => item.host === host)) delete watch[host];
  for (const { host, url } of listed) if (!Object.hasOwn(watch, host)) watch[host] = { host, url };
  return Object.values(watch);
}

/**
 * One small piece of work. Returns what happened; it never throws for a
 * website or map that fails, and it does nothing without internet.
 */
export async function runRound(engine, { probe = probeInquiryPath, askMap = null, mail = mailFixes, dead = deadPaths, tenders = findTenders, film = filmProblem, plugins = scanPlugins, addons = scanAddons, chrome = scanChrome, land = scanCity, study = studyGaps, online = async () => true, now = () => Date.now(), stopped = () => false } = {}) {
  const { config, state } = engine;
  const result = { asked: false, added: 0, checked: 0, rechecked: 0, newProblems: [], newTenders: 0, newRenewals: 0, watched: [], proofs: 0, note: '' };
  const tools = { probe, mail, dead, film, now };
  const finish = note => { result.note = note; state.lastNote = note; state.lastRoundAt = now(); engine.save(); return result; };
  if (!await online()) return finish('No internet. I will try again later.');
  forgetOldRequests(engine, now()); readTargets(engine);
  if (state.day !== dayOf(now())) { engine.backup?.(); state.day = dayOf(now()); state.checkedToday = 0; }

  const sites = () => Object.values(state.sites);
  const left = () => config.sitesPerDay - state.checkedToday;
  // A network that drops in the middle must not mark good websites as unreadable.
  const attempt = async (site, check) => {
    const before = structuredClone(site);
    const outcome = await check(site, tools).catch(error => { site.status = 'unreadable'; site.reason = String(error?.message ?? error).slice(0, 80); return false; });
    if (site.status === 'unreadable' && !await online()) { for (const key of Object.keys(site)) delete site[key]; Object.assign(site, before); return 'offline'; }
    state.checkedToday += 1;
    engine.save();
    return outcome;
  };

  for (const [number, tender] of Object.entries(state.tenders)) if (daysLeft(tender, now()) < 0) delete state.tenders[number];
  for (const [number, renewal] of Object.entries(state.renewals)) if (renewal.ends < dayOf(now())) delete state.renewals[number];
  if (config.tenders && now() - state.tendersAskedAt >= DAY_MS) {
    state.tendersAskedAt = now(); engine.save();
    try {
      const found = await tenders({ config, known: state.tenders, knownRenewals: state.renewals, now: now() });
      for (const tender of found.tenders) { state.tenders[tender.number] = tender; result.newTenders += 1; }
      for (const renewal of found.renewals) { state.renewals[renewal.number] = renewal; result.newRenewals += 1; }
      if (found.awards.length && addAwards(engine.graph, found.awards)) engine.saveGraph();
      if (found.problem) result.tenderError = found.problem;
    } catch (error) { result.tenderError = String(error?.message ?? error).slice(0, 120); }
    engine.save();
  }
  const newContracts = [result.newTenders && `${result.newTenders} new contracts`, result.newRenewals && `${result.newRenewals} that end soon`].filter(Boolean).join(' and ');
  const contracts = newContracts ? `Found ${newContracts}.` : '';

  // Paying clients come first, and do not use up the daily number.
  for (const item of readWatchList(engine).filter(entry => watchDue(entry, now())).slice(0, 10)) {
    if (stopped()) break;
    const seen = await look(item, probe, dead).catch(() => ({ readable: false, whole: true }));
    if (!seen.readable && !await online()) return finish('The internet stopped. I will try again later.');
    if (seen.readable && !seen.whole) continue;
    const fixes = seen.readable ? [...seen.fixes, ...await mail(item.host)] : [];
    const changed = recordLook(item, snapshot({ ...seen, problems: seen.findings ?? [], fixes }), now(), plainProblem);
    if (changed.length) result.watched.push({ host: item.host, changes: changed });
    engine.save();
  }
  // One page of the plugin list in each round, and the whole list again after a month.
  if (config.plugins && now() - state.pluginsDoneAt >= 30 * DAY_MS && now() - (state.pluginsAskedAt ?? 0) >= 20 * 60 * 1000) {
    state.pluginsAskedAt = now();
    try {
      const file = path.join(engine.dir, 'chrome.json'); const found = state.pluginShop === 'chrome' ? await chrome({ file, now: now(), stopped }) : await (state.pluginShop === 'firefox' ? addons : plugins)({ page: state.pluginPage, now: now() });
      for (const plugin of found.orphans) state.plugins[plugin.slug] = { ...plugin, status: state.plugins[plugin.slug]?.status ?? 'open' };
      state.pluginPage += 1; if (state.pluginShop === 'chrome' ? found.done : found.smallest < 5000 || state.pluginPage > 40) { state.pluginPage = 1; state.pluginShop = { wordpress: 'firefox', firefox: 'chrome', chrome: 'wordpress' }[state.pluginShop]; if (state.pluginShop === 'wordpress') state.pluginsDoneAt = now(); }
    } catch (error) { result.pluginError = String(error?.message ?? error).slice(0, 120); }
    engine.save();
  }
  // Every city once a day. One city that does not answer does not stop the others.
  if (config.land && now() - state.landAt >= DAY_MS) {
    state.landAt = now();
    for (const key of config.landCities.filter(key => Object.hasOwn(CITIES, key))) { try { noteLand(state.land, await land({ key, now: now() }), now()); } catch (error) { result.landError = String(error?.message ?? error).slice(0, 120); } }
    engine.save();
  }
  // Seven daily studies answer the question. After that once a week is enough.
  if (config.markets && now() - state.studiedAt >= (state.studies.length < 7 ? 1 : 7) * DAY_MS) {
    state.studiedAt = now();
    try { state.studies = [...state.studies, await study({ now: now() })].slice(-60); } catch (error) { result.marketError = String(error?.message ?? error).slice(0, 120); }
    engine.save();
  }
  if (!config.websites) return finish(contracts || 'Nothing new right now.');

  for (const site of sites().filter(item => item.status === 'recheck' && now() - item.checkedAt >= RECHECK_AFTER_MS)) {
    if (left() <= 0 || stopped()) break;
    const outcome = await attempt(site, secondCheck);
    if (outcome === 'offline') return finish('The internet stopped. I will try again later.');
    result.rechecked += 1;
    if (outcome) result.newProblems.push(site);
  }

  for (const site of sites().filter(item => item.verdict === 'real' && item.proof?.state === 'wanted').slice(0, 2)) {
    if (stopped()) break;
    await makeProof(engine, site, tools).catch(error => { site.proof.state = 'ready'; site.proof.noFilm = String(error?.message ?? error).slice(0, 160); });
    result.proofs += 1; engine.save();
  }

  // Your own list replaces the free map, which is often too busy to answer.
  result.added += readOwnList(engine); const ownList = fs.existsSync(path.join(engine.dir, 'sites.txt'));
  if (!ownList && !sites().some(site => site.status === 'new') && now() - state.mapAskedAt >= (state.mapWasBusy ? MAP_AGAIN_AFTER_MS : DAY_MS)) {
    // Save the time first, so that a restart never asks again sooner.
    state.mapAskedAt = now(); state.mapWasBusy = true; result.asked = true;
    const area = config.areas[state.areaIndex % config.areas.length];
    engine.save();
    try {
      const found = await (askMap ?? askFreeMap)({ area, bbox: AREAS[area], config });
      state.areaIndex += 1; state.mapWasBusy = false;
      for (const item of found) {
        const host = hostOf(item.website);
        if (state.sites[host]) continue;
        state.sites[host] = { host, url: `${new URL(item.website).origin}/`, name: item.company, kind: item.niche, area, status: 'new' };
        result.added += 1;
      }
    } catch (error) {
      result.mapError = String(error?.message ?? error).slice(0, 120);
    }
    engine.save();
  }

  for (const site of sites().filter(item => item.status === 'new').slice(0, config.sitesPerRound)) {
    if (left() <= 0 || stopped()) break;
    if (await attempt(site, firstCheck) === 'offline') return finish('The internet stopped. I will try again later.');
    result.checked += 1;
  }

  if (result.mapError) return finish(`The free map was busy. I will ask again in three hours. ${contracts}`.trim());
  if (left() <= 0) return finish(`Today's ${config.sitesPerDay} checks are done. I continue tomorrow.`);
  if (!result.checked && !result.rechecked) return finish(contracts || (result.proofs ? 'The proof is ready.' : 'Nothing to check right now.'));
  return finish(`Checked ${result.checked + result.rechecked} websites in this round. ${contracts}`.trim());
}

// The film maker is loaded only when it is needed.

export async function askFreeMap({ area, bbox, config }) {
  const answer = await discoverBusinesses({
    endpoint: config.mapServer, categories: config.categories, bbox, maxBboxSpan: 2, dailyCap: 400, timeoutMs: 60_000,
    retryAttempts: 1, minIntervalMs: 10_000, city: area, userAgent: 'UberBondPhoneEngine/1.0 (one question a day)'
  });
  return answer.prospects;
}

/* ---------- what the person sees ---------- */

export function setVerdict(engine, host, verdict) {
  const site = Object.hasOwn(engine.state.sites, host) ? engine.state.sites[host] : null;
  if (site?.status !== 'problem' || !['real', 'not_real'].includes(verdict)) return false;
  site.verdict = verdict;
  if (verdict === 'real') site.proof ??= { id: crypto.randomBytes(12).toString('hex'), state: 'wanted', facts: [] };
  engine.save();
  return true;
}

/** Take a proof page and its film away for good. */
export function removeProof(engine, host) {
  const site = Object.hasOwn(engine.state.sites, host) ? engine.state.sites[host] : null; if (!site?.proof) return false;
  fs.rmSync(path.join(engine.dir, 'films', `${site.proof.id}.mp4`), { force: true }); site.proof = { id: null, state: 'removed', facts: [] }; engine.save();
  return true;
}
/** Hide a contract or a renewal. It stays known, so it does not come back. */
export function hideTender(engine, number) {
  const list = [engine.state.tenders, engine.state.renewals, engine.state.plugins].find(item => Object.hasOwn(item, number)); if (!list) return false;
  list[number].status = 'hidden'; engine.save();
  return true;
}

/** Counts, the problems waiting for a tap, and the builders, best first. */
export function overview(engine) {
  const sites = Object.values(engine.state.sites);
  // The message needs the price and the pay link. Not enumerable, so it is never saved.
  for (const site of sites) Object.defineProperty(site, 'offer', { value: engine.config, configurable: true, writable: true });
  const seen = sites.filter(site => ['fine', 'recheck', 'problem'].includes(site.status));
  const problems = sites.filter(site => site.status === 'problem');
  const real = problems.filter(site => site.verdict === 'real');
  const builders = new Map();
  for (const site of seen) {
    if (!site.builder) continue;
    const entry = builders.get(site.builder.host) ?? { ...site.builder, sites: 0, waiting: 0, real: [], fixable: [] };
    entry.sites += 1;
    if (site.status === 'problem' && site.verdict === null) entry.waiting += 1;
    if (site.verdict === 'real') entry.real.push(site);
    if (site.fixes?.length) entry.fixable.push(site);
    builders.set(site.builder.host, entry);
  }
  return {
    waitingToCheck: sites.filter(site => site.status === 'new').length, read: seen.length, unreadable: sites.filter(site => site.status === 'unreadable').length,
    secondCheckDue: sites.filter(site => site.status === 'recheck').length, credited: seen.filter(site => site.builder).length,
    toJudge: problems.filter(site => site.verdict === null), real, notReal: problems.length - real.length - problems.filter(site => site.verdict === null).length,
    builders: [...builders.values()].sort((a, b) => b.real.length - a.real.length || b.waiting - a.waiting || b.fixable.length - a.fixable.length || b.sites - a.sites || a.host.localeCompare(b.host)),
    tenders: Object.values(engine.state.tenders).filter(tender => tender.status === 'open').sort((a, b) => a.deadline.localeCompare(b.deadline)),
    renewals: Object.values(engine.state.renewals).filter(item => item.status === 'open').sort((a, b) => a.ends.localeCompare(b.ends)), watch: Object.values(engine.state.watch), plugins: Object.values(engine.state.plugins).filter(item => item.status === 'open').sort((a, b) => orphanScore(b) - orphanScore(a)), requests: Object.values(engine.state.requests).sort((a, b) => b.at - a.at),
    alone: real.filter(site => !site.builder),
    decision: decide(seen.length, real.length, problems.some(site => site.verdict === null))
  };
}

/** The stop rule, so that the numbers decide and not the mood. */
export function decide(read, real, unjudged) {
  if (read < 40) return `Too early to decide: ${read} of 40 websites read.`;
  if (unjudged) return 'Mark every problem below first. Then I can say if this is worth selling.';
  const per40 = real / read * 40;
  if (per40 >= 4) return `Worth selling: ${real} real problems in ${read} websites.`;
  if (per40 >= 2) return `Sell only to web agencies: ${real} real problems in ${read} websites.`;
  return `Not enough: ${real} real problems in ${read} websites. Stop this idea.`;
}

/** A message for the company that built the sites. Null until a person marked a problem real. */
export function builderMessage(builder, senderName) {
  const real = builder.real.filter(twoLooks);
  if (!real.length) return null;
  const lines = real.map(site => `- ${site.host}: ${site.found.map(item => plainProblem(item.code)).join(' ')}`);
  const many = real.length > 1;
  return [`Hi ${builder.name} team,`, '', `I checked ${builder.sites === 1 ? 'a website that names' : `${builder.sites} websites that name`} you as the builder. ${many ? `${real.length} have` : 'One has'} a problem in how customers find or reach them:`, '', ...lines, '',
    `I saw ${many ? 'each one' : 'it'} twice, at least an hour apart, and I have the proof for each page. Do you want me to send it?`, '', senderName].join('\n');
}

/** The price of the check and repair: `repairPriceUsd` from 250 to 497, else 250. */
export const repairPrice = config => { const price = Number(config?.repairPriceUsd); return price >= 250 && price <= 497 ? Math.round(price) : REPAIR_PRICE_USD; };

/**
 * A message for the business itself, when its website names no builder. Null
 * unless a person said it is real and it was seen twice. The page of the phone
 * adds the address and the stop sentence itself; every other caller gets them here.
 */
export function businessMessage(site, senderName, link = null, config = null) {
  if (site.verdict !== 'real' || !twoLooks(site) || !site.found?.length) return null;
  const settings = config ?? site.offer ?? {}; const when = at => new Date(at).toISOString().slice(0, 16).replace('T', ' '); const more = site.found.length - 2;
  const body = ['Hi,', '', `On ${site.host}: ${site.found.slice(0, 2).map(item => plainProblem(item.code)).join(' ')}${more > 0 ? ` Plus ${more} more.` : ''}`, '',
    `Seen twice: ${when(site.checkedAt)} and ${when(site.confirmedAt)} UTC.${site.proof?.film ? ' I have a short film of it.' : ''}`, '',
    `Fixed price $${repairPrice(settings)}: I check all phone, form and booking paths on phones and repair what is broken.`,
    ...(link ? ['', `Proof: ${link}`] : []), ...(/^https:\/\/\S+$/.test(settings.payLink ?? '') ? ['', `Pay: ${settings.payLink}`] : []), '', 'Want it? Just reply.', '', senderName].join('\n');
  return site.offer && !config ? body : politeEnd(body, settings);
}

/** Every small problem on the websites of one builder, with the fix to paste. */
export function fixSheet(builder) {
  if (!builder.fixable.length) return null;
  return [`Small fixes for ${builder.fixable.length} website${builder.fixable.length > 1 ? 's' : ''} that name${builder.fixable.length > 1 ? '' : 's'} ${builder.name} as the builder`, '',
    ...builder.fixable.flatMap(site => [site.host, ...site.fixes.map(item => `- ${item.count > 1 ? `(${item.count}) ` : ''}${FIX_TITLES[item.code]}. Fix: ${item.fix}`), '']),
    'Seen in the public page code and public DNS records. Check each one before you change anything.'].join('\n');
}
