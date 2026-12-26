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
import { TENDER_DEFAULTS, bidTask, daysLeft, findTenders, money, tenderMessage } from './tender-engine.mjs';

export const PHONE_ENGINE_VERSION = 'uberbond.phone-engine.v1';
// Wrong-number labels are left out on purpose: call tracking causes them.
export const COUNTED_CODES = Object.freeze(['FORM_SUBMITS_TO_NONEXISTENT_HOST', 'STRUCTURED_DATA_UNPARSEABLE', 'TEL_LINK_MALFORMED']);
export const RECHECK_AFTER_MS = 60 * 60 * 1000;
export const MAP_AGAIN_AFTER_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// south, west, north, east
export const AREAS = Object.freeze({
  austin: [30.0, -98.1, 30.6, -97.4], houston: [29.5, -95.9, 30.1, -95.0], phoenix: [33.2, -112.5, 33.8, -111.6],
  denver: [39.5, -105.3, 40.0, -104.6], seattle: [47.3, -122.5, 47.8, -122.0], chicago: [41.6, -88.0, 42.1, -87.5],
  atlanta: [33.5, -84.7, 34.1, -84.0], tampa: [27.6, -82.9, 28.2, -82.2], toronto: [43.5, -79.7, 43.9, -79.1],
  portland: [45.3, -122.9, 45.7, -122.4], 'san-diego': [32.5, -117.3, 33.1, -116.8], minneapolis: [44.7, -93.6, 45.2, -92.9]
});
export const DEFAULT_CONFIG = Object.freeze({
  areas: Object.keys(AREAS), categories: ['trades', 'dentist', 'lawyer', 'veterinary', 'real_estate'],
  sitesPerDay: 40, sitesPerRound: 4, senderName: 'Mohamed', mapServer: 'https://overpass.private.coffee/api/interpreter', websites: true, tenders: true, ...TENDER_DEFAULTS
});

const PLAIN = {
  FORM_SUBMITS_TO_NONEXISTENT_HOST: ['The contact form points to a web address that does not exist.', 'Do not fill in the form. A script on the page can still send it another way, so only the owner can be fully sure: ask when the last message from this form arrived.'],
  STRUCTURED_DATA_UNPARSEABLE: ['The business details written for Google are broken code, so Google cannot read them.', 'Paste the page address into Google\'s Rich Results Test. If it shows no error, tap Not real.'],
  TEL_LINK_MALFORMED: ['A call button is written wrongly.', 'Open the page on your phone and tap the call button. If your dialer opens with the right number, tap Not real. Do not place the call.']
};
export const plainProblem = code => PLAIN[code]?.[0] ?? 'A contact path on the website is broken.';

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
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 1)}\n`, { mode: 0o600 });
  fs.renameSync(temporary, file);
}
const newState = () => ({ version: PHONE_ENGINE_VERSION, day: null, checkedToday: 0, mapAskedAt: 0, areaIndex: 0, lastNote: 'Not started yet.', sites: {}, tendersAskedAt: 0, tenders: {} });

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
  const state = { ...newState(), ...read('state.json') };
  return { dir, config, state, save: () => saveJson(path.join(dir, 'state.json'), state) };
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

/* ---------- one site ---------- */

export const countedFindings = receipt => (receipt?.analysis?.findings ?? [])
  .filter(finding => finding.firstTouchUse === 'MAY_STATE_AS_OBSERVED_FACT' && COUNTED_CODES.includes(finding.code));

async function look(site, probe) {
  let credit = null; let fixes = null;
  const receipt = await probe({ website: site.url, maxPages: 4, onPage: page => { credit ??= builderCredit(page.html, page.url); fixes ??= pageFixes(page.html); } });
  return { receipt, credit, fixes: fixes ?? [], readable: receipt.ok === true && receipt.pages.some(page => page.status >= 200 && page.status < 300) };
}

async function firstCheck(site, probe, now, mail) {
  const { receipt, credit, fixes, readable } = await look(site, probe);
  site.checkedAt = now;
  if (!readable) { site.status = 'unreadable'; site.reason = receipt.refusals?.[0]?.reason ?? 'UNREADABLE'; return; }
  site.builder = credit;
  site.fixes = [...fixes, ...await mail(site.host)];
  const findings = countedFindings(receipt);
  site.status = findings.length ? 'recheck' : 'fine';
  site.found = findings.map(finding => ({ code: finding.code, key: claimKeyOf(finding), title: finding.title, page: finding.evidence?.[0]?.url ?? site.url, excerpt: String(finding.evidence?.[0]?.excerpt ?? '').slice(0, 300) }));
}

async function secondCheck(site, probe, now) {
  const { receipt, credit, readable } = await look(site, probe);
  if (!readable) { site.status = 'unreadable'; site.reason = 'SECOND_CHECK_UNREADABLE'; return false; }
  site.builder ??= credit;
  const again = new Set(countedFindings(receipt).map(finding => `${finding.code}|${claimKeyOf(finding)}`));
  site.found = site.found.filter(item => again.has(`${item.code}|${item.key}`));
  site.confirmedAt = now;
  site.status = site.found.length ? 'problem' : 'fine';
  if (site.status === 'problem') site.verdict = null;
  return site.status === 'problem';
}

/* ---------- one round ---------- */

/** Your own websites, one address on each line of `sites.txt`. New ones are added. */
export function readOwnList(engine) {
  const file = path.join(engine.dir, 'sites.txt'); let added = 0;
  if (!fs.existsSync(file)) return 0;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/).map(text => text.trim()).filter(text => text && !text.startsWith('#')).slice(0, 5000)) {
    let url; try { url = new URL(/^https?:\/\//i.test(line) ? line : `https://${line}`); } catch { continue; }
    const host = hostOf(url.href);
    if (!host.includes('.') || Object.hasOwn(engine.state.sites, host)) continue;
    engine.state.sites[host] = { host, url: `${url.origin}/`, name: host, kind: 'your list', area: 'your list', status: 'new' }; added += 1;
  }
  return added;
}

/**
 * One small piece of work. Returns what happened; it never throws for a
 * website or map that fails, and it does nothing without internet.
 */
export async function runRound(engine, { probe = probeInquiryPath, askMap = null, mail = mailFixes, tenders = findTenders, online = async () => true, now = () => Date.now(), stopped = () => false } = {}) {
  const { config, state } = engine;
  const result = { asked: false, added: 0, checked: 0, rechecked: 0, newProblems: [], newTenders: 0, note: '' };
  const finish = note => { result.note = note; state.lastNote = note; state.lastRoundAt = now(); engine.save(); return result; };
  if (!await online()) return finish('No internet. I will try again later.');
  if (state.day !== dayOf(now())) { state.day = dayOf(now()); state.checkedToday = 0; }

  const sites = () => Object.values(state.sites);
  const left = () => config.sitesPerDay - state.checkedToday;
  // A network that drops in the middle must not mark good websites as unreadable.
  const attempt = async (site, check) => {
    const before = structuredClone(site);
    const outcome = await check(site, probe, now(), mail).catch(error => { site.status = 'unreadable'; site.reason = String(error?.message ?? error).slice(0, 80); return false; });
    if (site.status === 'unreadable' && !await online()) { for (const key of Object.keys(site)) delete site[key]; Object.assign(site, before); return 'offline'; }
    state.checkedToday += 1;
    engine.save();
    return outcome;
  };

  for (const [number, tender] of Object.entries(state.tenders)) if (daysLeft(tender, now()) < 0) delete state.tenders[number];
  if (config.tenders && now() - state.tendersAskedAt >= DAY_MS) {
    state.tendersAskedAt = now(); engine.save();
    try {
      for (const tender of await tenders({ config, known: state.tenders, now: now() })) { state.tenders[tender.number] = tender; result.newTenders += 1; }
    } catch (error) { result.tenderError = String(error?.message ?? error).slice(0, 120); }
    engine.save();
  }
  if (!config.websites) return finish(result.newTenders ? `Found ${result.newTenders} new contracts.` : 'Nothing new right now.');

  for (const site of sites().filter(item => item.status === 'recheck' && now() - item.checkedAt >= RECHECK_AFTER_MS)) {
    if (left() <= 0 || stopped()) break;
    const outcome = await attempt(site, secondCheck);
    if (outcome === 'offline') return finish('The internet stopped. I will try again later.');
    result.rechecked += 1;
    if (outcome) result.newProblems.push(site);
  }

  result.added += readOwnList(engine);
  if (!sites().some(site => site.status === 'new') && now() - state.mapAskedAt >= (state.mapWasBusy ? MAP_AGAIN_AFTER_MS : DAY_MS)) {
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

  if (result.mapError) return finish(`The free map was busy. I will ask again in three hours.${result.newTenders ? ` Found ${result.newTenders} new contracts.` : ''}`);
  if (left() <= 0) return finish(`Today's ${config.sitesPerDay} checks are done. I continue tomorrow.`);
  if (!result.checked && !result.rechecked) return finish(result.newTenders ? `Found ${result.newTenders} new contracts.` : 'Nothing to check right now.');
  return finish(`Checked ${result.checked + result.rechecked} websites in this round.${result.newTenders ? ` Found ${result.newTenders} new contracts.` : ''}`);
}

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
  site.verdict = verdict; engine.save();
  return true;
}

export function hideTender(engine, number) {
  if (!Object.hasOwn(engine.state.tenders, number)) return false;
  engine.state.tenders[number].status = 'hidden'; engine.save();
  return true;
}

/** Counts, the problems waiting for a tap, and the builders, best first. */
export function overview(engine) {
  const sites = Object.values(engine.state.sites);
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
  if (!builder.real.length) return null;
  const lines = builder.real.map(site => `- ${site.host}: ${site.found.map(item => plainProblem(item.code)).join(' ')}`);
  const many = builder.real.length > 1;
  return [`Hi ${builder.name} team,`, '', `I checked ${builder.sites === 1 ? 'a website that names' : `${builder.sites} websites that name`} you as the builder. ${many ? `${builder.real.length} have` : 'One has'} a problem in how customers find or reach them:`, '', ...lines, '',
    `I saw ${many ? 'each one' : 'it'} twice, at least an hour apart, and I have the proof for each page. Do you want me to send it?`, '', senderName].join('\n');
}

/** Every small problem on the websites of one builder, with the fix to paste. */
export function fixSheet(builder) {
  if (!builder.fixable.length) return null;
  return [`Small fixes for ${builder.fixable.length} website${builder.fixable.length > 1 ? 's' : ''} that name${builder.fixable.length > 1 ? '' : 's'} ${builder.name} as the builder`, '',
    ...builder.fixable.flatMap(site => [site.host, ...site.fixes.map(item => `- ${item.count > 1 ? `(${item.count}) ` : ''}${FIX_TITLES[item.code]}. Fix: ${item.fix}`), '']),
    'Seen in the public page code and public DNS records. Check each one before you change anything.'].join('\n');
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

export function renderPage(engine, token, now = Date.now()) {
  const view = overview(engine); const { state, config } = engine;
  const form = (host, verdict, label) => `<form method="post" action="/verdict"><input type="hidden" name="token" value="${esc(token)}"><input type="hidden" name="host" value="${esc(host)}"><button class="${verdict}" name="verdict" value="${verdict}">${label}</button></form>`;
  const card = site => `<article><h3>${esc(site.name)}</h3><p class="dim">${esc(site.host)} · ${esc(site.kind)} · ${esc(site.area)}${site.builder ? ` · built by ${esc(site.builder.name)}` : ''}</p>${site.found.map(item => `<p>${esc(plainProblem(item.code))}</p><p class="dim">How to check: ${esc(PLAIN[item.code]?.[1])}</p><details><summary>What I saw</summary><p>${esc(item.title)}</p><code>${esc(item.excerpt)}</code></details><a class="open" rel="noreferrer noopener" target="_blank" href="${esc(item.page)}">Open the page</a>`).join('')}<div class="row">${form(site.host, 'real', 'Real')}${form(site.host, 'not_real', 'Not real')}</div></article>`;
  const builder = item => { const text = builderMessage(item, config.senderName); const sheet = fixSheet(item); return `<article><h3>${esc(item.name)}</h3><p class="dim">${esc(item.host)} · ${item.sites} read · ${item.real.length} real · ${item.waiting} to judge · ${item.fixable.length} with small fixes</p>${text ? copyBox(text, 'Copy message') : ''}${sheet ? `<details><summary>Ready fixes</summary>${copyBox(sheet, 'Copy fix sheet')}</details>` : ''}<a class="open" rel="noreferrer noopener" target="_blank" href="${esc(item.url)}">Open their website</a></article>`; };
  const copyBox = (text, label) => `<textarea readonly rows="9">${esc(text)}</textarea><button type="button" class="copy">${label}</button>`;
  const contract = item => `<article><h3>${esc(item.title)}</h3><p>${esc(money(item))} · ${daysLeft(item, now)} days left</p><p class="dim">${esc(item.buyer)} · ${esc(item.country)} · closes ${esc(item.deadline)}</p>${item.winners.length ? `<details><summary>Companies that won this kind before: ${item.winners.length}</summary>${item.winners.map(company => `<details><summary>${esc(company.name)} · won ${company.wins}${company.small ? ' · small' : ''}</summary>${copyBox(tenderMessage(item, company, config.senderName), 'Copy message')}${copyBox(bidTask(item, company), 'Copy task for Claude')}</details>`).join('')}</details>` : '<p class="dim">No earlier winner found in this country.</p>'}<a class="open" rel="noreferrer noopener" target="_blank" href="${esc(item.page)}">Open the contract</a><form method="post" action="/tender"><input type="hidden" name="token" value="${esc(token)}"><input type="hidden" name="number" value="${esc(item.number)}"><button>Not for me</button></form></article>`;
  const minutes = state.lastRoundAt ? Math.max(0, Math.round((now - state.lastRoundAt) / 60000)) : null;
  const nonce = crypto.createHash('sha256').update(`style:${token}`).digest('base64url').slice(0, 22);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Phone engine</title><style nonce="${nonce}">
:root{color-scheme:light dark;--bg:#f6f5f1;--card:#fff;--ink:#1c1b19;--dim:#66625a;--line:#dcd8ce;--go:#13603f;--on:#fff}
@media(prefers-color-scheme:dark){:root{--bg:#141412;--card:#1f1e1b;--ink:#f0ede5;--dim:#a8a398;--line:#38352f;--go:#7fd0a6;--on:#0d1f16}}
*{box-sizing:border-box}body{margin:0 auto;max-width:640px;padding:20px 16px 60px;background:var(--bg);color:var(--ink);font:17px/1.45 system-ui,sans-serif;overflow-wrap:anywhere}
h1{font-size:24px;margin:0 0 4px}h2{font-size:19px;margin:32px 0 10px}h3{font-size:17px;margin:0}p{margin:6px 0}.dim{color:var(--dim);font-size:14px}
article{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;margin:0 0 12px}.row{display:flex;gap:10px;margin-top:12px}.row form{flex:1}
button,.open{display:block;width:100%;min-height:48px;padding:12px;border-radius:10px;border:1px solid var(--line);background:transparent;color:var(--ink);font:inherit;text-align:center;text-decoration:none;margin-top:8px}
.real,.copy{background:var(--go);color:var(--on);border-color:var(--go)}code{display:block;font-size:13px;white-space:pre-wrap}textarea{width:100%;font:15px/1.4 system-ui,sans-serif;padding:10px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--ink);margin-top:12px}summary{min-height:32px;color:var(--dim)}
</style></head><body><h1>Phone engine</h1><p>${esc(state.lastNote)}${minutes === null ? '' : ` <span class="dim">${minutes} min ago</span>`}</p><p><strong>${esc(view.decision)}</strong></p>
<p class="dim">Read ${view.read} · waiting ${view.waitingToCheck} · second check due ${view.secondCheckDue} · could not read ${view.unreadable} · today ${state.checkedToday} of ${config.sitesPerDay}</p>
<h2>Open contracts (${view.tenders.length})</h2>${view.tenders.slice(0, 20).map(contract).join('') || '<p class="dim">No open contract yet.</p>'}
<h2>Your turn (${view.toJudge.length})</h2>${view.toJudge.slice(0, 20).map(card).join('') || '<p class="dim">No problem is waiting for you.</p>'}
<h2>Who built these websites (${view.builders.length})</h2>${view.builders.slice(0, 20).map(builder).join('') || '<p class="dim">No builder found yet. Only some websites name theirs.</p>'}
<p class="dim">This engine sends nothing. Before you send a message, check the rules for the country you write to. Map data © OpenStreetMap contributors. Contracts from TED, © European Union.</p>
<script nonce="${nonce}">for(const b of document.querySelectorAll('.copy'))b.onclick=async()=>{const t=b.previousElementSibling;try{await navigator.clipboard.writeText(t.value)}catch{t.select();document.execCommand('copy')}b.textContent='Copied'}</script></body></html>`;
  return { html, csp: `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'` };
}

/** Request handler for the page. It answers only on this phone's own address. */
export function pageHandler(engine, { token, port }) {
  const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const send = (response, status, body, headers = {}) => { response.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', ...headers }); response.end(body); };
  return async (request, response) => {
    if (!allowedHosts.has(request.headers.host)) return send(response, 403, 'Refused');
    if (request.method === 'GET' && request.url === '/') { const page = renderPage(engine, token); return send(response, 200, page.html, { 'content-security-policy': page.csp }); }
    if (request.method !== 'POST' || !['/verdict', '/tender'].includes(request.url)) return send(response, 404, 'Not found');
    let body = '';
    for await (const chunk of request) { body += chunk; if (body.length > 4000) return send(response, 413, 'Too large', { connection: 'close' }); }
    const fields = new URLSearchParams(body);
    if (fields.get('token') !== token) return send(response, 403, 'Refused');
    if (request.url === '/tender') return hideTender(engine, fields.get('number') ?? '') ? send(response, 303, '', { location: '/' }) : send(response, 409, 'That contract is gone');
    if (!setVerdict(engine, fields.get('host') ?? '', fields.get('verdict'))) return send(response, 409, 'That problem is no longer waiting');
    return send(response, 303, '', { location: '/' });
  };
}
