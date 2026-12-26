#!/usr/bin/env node
// Finds plugins with many users, nobody who looks after them, and work that people pay for.
//   node orphan-sniper.mjs [--folder F] [--pages 300] [--shards 3] [--sender "Your Name"]
// A details.json in the folder ({ "<chrome id>": "checked sentences" }) puts your own finding into that letter.
// Writes targets-monetizable.json and .csv (the shortlist), dropped.json (the rest, with reasons),
// sitemap-proof.json, and targets.json (the same shortlist, for the phone engine).
// The walk is kept in chrome.json, so running it again goes on where it stopped.
import fs from 'node:fs';
import path from 'node:path';
import { asPlugin, crawl } from '../../src/chrome-radar.mjs';
import { badEmail, orphanMessage, messageProblems, readComplaints, scanAddons, scanPlugins, shortlist } from '../../src/orphan-radar.mjs';

const option = (name, fallback) => { const at = process.argv.indexOf(name); return at > 0 ? process.argv[at + 1] ?? fallback : fallback; }; const wait = ms => new Promise(resolve => { setTimeout(resolve, ms); });
const folder = path.resolve(option('--folder', 'orphan-sniper-data')); const number = (name, fallback, least, most) => Math.max(least, Math.min(most, Number(option(name, fallback)) || 0));
const pages = number('--pages', 300, 0, 20_000); const shards = number('--shards', 3, 0, 60); const sender = String(option('--sender', '')).trim(); fs.mkdirSync(folder, { recursive: true });
const write = (name, text) => { const file = path.join(folder, name); fs.writeFileSync(`${file}.tmp`, text); fs.renameSync(`${file}.tmp`, file); }; const json = (name, value) => write(name, JSON.stringify(value, null, 1));

const stateFile = path.join(folder, 'chrome.json'); let state; try { state = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
if (!state?.seen) state = { seen: {}, queue: {}, pages: 0 };
const save = () => write('chrome.json', JSON.stringify(state)); let stop = false; process.once('SIGINT', () => { stop = true; });
const walked = await crawl({ state, budget: pages, shards, jobs: 3, pauseMs: 300, save, stopped: () => stop });
if (walked.refused) console.error(`${walked.refused}. I stopped there and did not try again.`);
json('sitemap-proof.json', state.sitemap?.proof ?? []);

const shop = async scan => { const found = []; for (let page = 1; page <= 20; page += 1) { const part = await scan({ page }); found.push(...part.orphans); if (part.smallest < 15_000) break; await wait(400); } return found; };
const others = await Promise.allSettled([shop(scanAddons), shop(scanPlugins)]);
others.forEach((result, index) => { if (result.status === 'rejected') console.error(`${['Firefox', 'WordPress'][index]}: ${result.reason.message}`); });
const rest = others.flatMap(result => result.status === 'fulfilled' ? result.value : []);
// Google does not allow reading its review pages, so only the other two shops have complaints.
for (const item of rest) if (!badEmail(item.email) && item.installs >= 15_000 && item.installs <= 300_000) { item.complaints = await readComplaints(item).catch(() => []); await wait(250); }

// details.json: { "<chrome id>": "checked full sentences" }, written by someone who looked at the tool. It goes into the letter.
let details = {}; try { details = JSON.parse(fs.readFileSync(path.join(folder, 'details.json'), 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
// Or { "<chrome id>": { "detail": "...", "sells": true } } when you saw that it already sells something.
const checked = item => { const note = item.shop === 'Chrome' && Object.hasOwn(details, item.slug.slice(7)) ? details[item.slug.slice(7)] : null; if (!note) return item; const { detail, sells = false } = typeof note === 'string' ? { detail: note } : note; return { ...item, ...(sells ? { alreadySells: true } : {}), ...(detail ? { detail: String(detail).trim(), inspected: true } : {}) }; };
const { kept, dropped } = shortlist([...Object.values(state.seen).filter(item => item !== 1).map(asPlugin).map(checked), ...rest]);
// One owner gets one letter, about the best of their plugins.
const owners = new Set(); const rows = [];
for (const item of kept) { const key = item.email.toLowerCase(); if (owners.has(key)) { dropped.push({ ...item, reasons: ['the owner is already on the list'] }); continue; } owners.add(key);
  // Without a fault that somebody saw there is no letter yet. The target stays on the list and waits.
  if (!item.detail && !item.complaints?.some(complaint => complaint.broken)) { rows.push({ ...item, message: null, waitsFor: 'a proven fault' }); continue; }
  const message = orphanMessage(item, sender || '[YOUR NAME]'); const problems = messageProblems(message, item).filter(text => sender || !text.startsWith('placeholder')); if (problems.length) dropped.push({ ...item, reasons: problems }); else rows.push({ ...item, message }); }
const cell = value => `"${String(value ?? '').replace(/^([=+@\t\r-])/, "'$1").replaceAll('"', '""')}"`; const columns = ['score', 'inspected', 'waitsFor', 'manifest', 'category', 'shop', 'name', 'author', 'email', 'website', 'page', 'installs', 'updated', 'rating', 'votes', 'offersInAppPurchases', 'why', 'message'];
json('targets-monetizable.json', rows); json('targets.json', rows); json('dropped.json', dropped);
write('targets-monetizable.csv', `\ufeff${[columns.join(','), ...rows.map(row => columns.map(name => cell(name === 'why' ? row.why.join('; ') : row[name])).join(','))].join('\r\n')}`);
console.log(`${state.pages} Chrome pages read, ${Object.keys(state.queue).length} waiting. ${rows.length} on the shortlist, ${rows.filter(row => row.message).length} with a letter, ${dropped.length} left out.\n${folder}`);
if (!sender) console.log('The messages end with [YOUR NAME]. Run again with --sender "Your Name" before you send one.');
