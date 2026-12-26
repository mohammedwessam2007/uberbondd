#!/usr/bin/env node
// Finds plugins with many users and nobody who looks after them.
//   node orphan-sniper.mjs [--folder F] [--pages 300]
// Writes targets.json (for the phone engine) and targets.csv.
import fs from 'node:fs';
import path from 'node:path';
import { scanChrome } from '../../src/chrome-radar.mjs';
import { orphanMessage, orphanScore, readComplaints, scanAddons, scanPlugins } from '../../src/orphan-radar.mjs';

const option = (name, fallback) => { const at = process.argv.indexOf(name); return at > 0 ? process.argv[at + 1] : fallback; }; const wait = ms => new Promise(resolve => { setTimeout(resolve, ms); });
const folder = path.resolve(option('--folder', 'orphan-sniper-data')); const pages = Math.max(10, Math.min(3000, Number(option('--pages', 300)) || 300)); fs.mkdirSync(folder, { recursive: true });
const shop = async scan => { const found = []; for (let page = 1; page <= 20; page += 1) { const part = await scan({ page }); found.push(...part.orphans); if (part.smallest < 15_000) break; await wait(400); } return found; };
const settled = await Promise.allSettled([scanChrome({ file: path.join(folder, 'chrome.json'), budget: pages }).then(result => result.orphans), shop(scanAddons), shop(scanPlugins)]);
settled.forEach((result, index) => { if (result.status === 'rejected') console.error(`${['Chrome', 'Firefox', 'WordPress'][index]}: ${result.reason.message}`); });
const list = settled.flatMap(result => result.status === 'fulfilled' ? result.value : []).filter(item => item.installs >= 15_000 && item.installs <= 300_000).sort((a, b) => orphanScore(b) - orphanScore(a)).slice(0, 200);
// Google does not allow reading its review pages, so only the other two shops have complaints.
for (const item of list) if (item.shop !== 'Chrome') { item.complaints = await readComplaints(item).catch(() => []); await wait(250); }
const rows = list.map(item => ({ ...item, message: orphanMessage(item, '[YOUR NAME]') })); const cell = value => `"${String(value ?? '').replace(/^([=+@-])/, "'$1").replaceAll('"', '""')}"`; const columns = ['shop', 'name', 'author', 'email', 'website', 'page', 'installs', 'updated', 'rating', 'votes', 'message'];
fs.writeFileSync(path.join(folder, 'targets.json'), JSON.stringify(rows, null, 1)); fs.writeFileSync(path.join(folder, 'targets.csv'), `\ufeff${[columns.join(','), ...rows.map(row => columns.map(name => cell(row[name] ?? (name === 'shop' ? 'WordPress' : ''))).join(','))].join('\r\n')}`);
console.log(`${rows.length} plugins, ${rows.filter(row => row.email).length} with a public email address.\n${folder}`);
