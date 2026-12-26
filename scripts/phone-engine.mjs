#!/usr/bin/env node
// Runs the phone engine. On the phone this is one file: `node engine.mjs start`.
//   start   keep working, and show the page on http://127.0.0.1:8787
//   share   the same, and give proof pages a public address
//   once    do one round and stop
//   check   look at one website and print what is wrong
//   status  print the numbers
//   export  write the contract data as files for a data buyer
//   key     make a key for an agent that paid for calls
//   mcp     be a tool for an AI agent on this phone
//   health  say what this phone still needs
//   boot    start again after a restart of the phone
//   shop    set up card payments (Paddle) and Contra for software
//   paid    open a buyer's key after you saw the money on Contra
//   lookup  find the lost key of a buyer
//   reset   forget the devices of a key
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { AREAS, checkOnce, openEngine, overview, runRound } from '../src/phone-engine.mjs';
import { pageHandler } from '../src/phone-page.mjs';
import { publicHandler } from '../src/public-desk.mjs';
import { makeKey, serveAgent } from '../src/engine-mcp.mjs';
import { CITIES, landReport } from '../src/land-radar.mjs';
import { exportDataset } from '../src/dataset-export.mjs';
import { deskSummary } from '../src/message-desk.mjs';
import { beat, healthReport, lastRun, writeBoot } from '../src/phone-health.mjs';
import { confirmSpare, lookupKeys, openShop, resetDevices, startShop } from '../src/plugin-shop.mjs';

const PORT = 8787; const PUBLIC_PORT = 8788; const ROUND_EVERY_MS = 30 * 60 * 1000;
const args = process.argv.slice(2);
const command = args.find(arg => !arg.startsWith('--')) ?? 'help';
const option = name => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : null; };
const dir = path.resolve(option('--folder') ?? process.env.UBERBOND_ENGINE_DIR ?? path.join(os.homedir(), 'uberbond-engine'));

const online = () => dns.lookup('www.openstreetmap.org').then(() => true, () => false);
// Termux tools are optional. Without them the page still shows everything.
const phone = (tool, ...values) => new Promise(resolve => { const child = spawn(tool, values, { stdio: 'ignore' }); child.once('error', () => resolve(false)); child.once('close', code => resolve(code === 0)); });
const notify = (id, title, text) => phone('termux-notification', '--id', id, '--title', title, '--content', text, '--action', `termux-open-url http://127.0.0.1:${PORT}/`);
const say = text => console.log(`${new Date().toLocaleTimeString('en-GB')}  ${text}`);
const many = (count, word) => count ? `${count} ${word}${count > 1 ? 's' : ''}` : null;

/** Two engines on one folder would overwrite each other. */
function lock() {
  const file = path.join(dir, 'running.pid');
  const alive = pid => { try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; } };
  if (fs.existsSync(file)) {
    const pid = Number(fs.readFileSync(file, 'utf8'));
    if (pid && pid !== process.pid && alive(pid)) throw Object.assign(new Error(`The engine is already running (process ${pid}).`), { exitCode: 3 });
    fs.rmSync(file, { force: true });
  }
  fs.writeFileSync(file, String(process.pid), { flag: 'wx' });
  process.on('exit', () => { fs.rmSync(file, { force: true }); });
}

const listen = (handler, port) => new Promise((resolve, reject) => { const server = http.createServer(handler); server.once('error', reject); server.listen(port, '127.0.0.1', () => resolve(server)); });

/** A free temporary address from Cloudflare, or your own fixed one. */
async function publicAddress(engine) {
  if (engine.config.publicAddress) { engine.address = engine.config.publicAddress.replace(/\/$/, ''); return null; }
  const tunnel = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${PUBLIC_PORT}`], { stdio: ['ignore', 'ignore', 'pipe'] });
  const address = await new Promise(resolve => {
    let text = ''; const timer = setTimeout(() => resolve(null), 40_000);
    tunnel.once('error', () => { clearTimeout(timer); say('No cloudflared. In Termux run: pkg install cloudflared'); resolve(null); }); tunnel.once('exit', () => { clearTimeout(timer); engine.address = null; resolve(null); });
    tunnel.stderr.on('data', chunk => { text = (text + chunk).slice(-8000); const found = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/); if (found) { clearTimeout(timer); resolve(found[0]); } });
  });
  engine.address = address; if (!address) tunnel.kill();
  return tunnel;
}

async function main() {
  if (!['start', 'share', 'once', 'check', 'status', 'export', 'key', 'mcp', 'health', 'boot', 'shop', 'paid', 'lookup', 'reset'].includes(command)) {
    console.log(`Phone engine. It reads public websites and contracts. It sends no message by itself.\n\n  start          keep working and show the page\n  share          the same, with a public address for proof pages\n  once           one round\n  check WEBSITE  look at one website\n  status         the numbers\n  export         the contract data as files\n  key NAME CALLS a key for an agent that paid\n  mcp            a tool for an AI agent\n  health         what this phone still needs\n  boot           start again after a restart of the phone\n  shop           card payments and Contra for your software\n  paid ORDER     open a key after you saw the money on Contra\n  lookup QUERY   find a lost key by email, transaction, customer or order\n  reset KEY      the buyer has new devices\n\nPrivate folder: ${dir}\nAreas: ${Object.keys(AREAS).join(', ')}`);
    return;
  }
  if (command === 'check') { console.log(JSON.stringify(await checkOnce(args.filter(arg => !arg.startsWith('--'))[1] ?? ''), null, 1)); return; }
  if (command === 'health') { const { ready, list } = await healthReport(dir); for (const item of list) console.log(`${item.ok ? 'OK  ' : item.must ? 'FIX ' : 'LATER'} ${item.name}: ${item.text}`); console.log(ready ? 'This phone is ready.' : 'Repair the lines with FIX first.'); if (!ready) process.exitCode = 1; return; }
  const engine = openEngine(dir); if (engine.repaired) console.log('The saved data was damaged. I use the copy from the last good day and kept the damaged file.');
  if (command === 'boot') { console.log(`Written: ${writeBoot({ engine: path.resolve(process.argv[1]), dir })}\nInstall the app Termux:Boot from F-Droid and open it one time.`); return; }
  if (command === 'shop') { const file = startShop(dir); const desk = openShop(dir); console.log(`Your shop: ${file}\nPages: ${Object.keys(desk.shop.products).map(id => `/buy/${id}`).join(', ')}\nPaddle sends its messages to: YOUR ADDRESS/paddle/webhook\nKeys sold: ${Object.values(desk.books.keys).filter(item => !item.test).length}, test keys: ${Object.values(desk.books.keys).filter(item => item.test).length}, orders by hand that wait for you: ${Object.entries(desk.books.orders).map(([id, order]) => `${id} (${order.product}, $${desk.shop.products[order.product]?.priceUsd ?? '?'})`).join(', ') || 'none'}\n${desk.problems.length ? `To repair:\n- ${desk.problems.join('\n- ')}` : 'Nothing to repair.'}`); return; }
  if (command === 'paid') { const id = String(args.filter(arg => !arg.startsWith('--'))[1] ?? '').toUpperCase(); const desk = openShop(dir); const key = desk && confirmSpare(desk, id); console.log(key ? `Done. The buyer sees the key on the page now:\n${key}` : 'I do not know this order number.'); if (!key) process.exitCode = 1; return; }
  if (command === 'lookup') { const desk = openShop(dir); const found = desk ? lookupKeys(desk, args.filter(arg => !arg.startsWith('--'))[1]) : []; console.log(found.map(item => `${item.key}\n  ${item.product}, ${item.active ? 'active' : `closed: ${item.reason}`}, ${item.devices} devices, ${item.email ?? item.customerId ?? 'no customer known'}`).join('\n') || 'Nothing found.'); if (!found.length) process.exitCode = 1; return; }
  if (command === 'reset') { const desk = openShop(dir); const done = Boolean(desk) && resetDevices(desk, args.filter(arg => !arg.startsWith('--'))[1] ?? ''); console.log(done ? 'All devices are forgotten. The buyer can start again.' : 'I do not know this key.'); if (!done) process.exitCode = 1; return; }
  if (command === 'mcp') { await serveAgent(engine, { input: process.stdin, output: process.stdout, check: checkOnce }); return; }
  if (command === 'status') {
    const view = overview(engine); const desk = deskSummary(engine);
    console.log(`${engine.state.lastNote}\n${view.decision}\nRead ${view.read}, waiting ${view.waitingToCheck}, to judge ${view.toJudge.length}, real ${view.real.length}, builders ${view.builders.length}.\nOpen contracts ${view.tenders.length}, ending soon ${view.renewals.length}.\nMessages sent ${desk.sent}, interested ${desk.yes}, paid ${desk.paid}.`);
    return;
  }
  if (command === 'export') {
    const folder = path.join(dir, 'export'); fs.mkdirSync(folder, { recursive: true }); let written = 0;
    for (const { name } of Object.values(CITIES)) { const items = Object.values(engine.state.land).filter(item => item.city === name); if (items.length) { fs.writeFileSync(path.join(folder, `land-${name.toLowerCase().replace(/\W+/g, '-')}.md`), landReport(items, { city: name, days: 30 })); written += 1; } }
    try { const facts = exportDataset(engine, folder); console.log(`${facts.rows} rows from ${facts.notices} notices, ${facts.from} to ${facts.to}.`); } catch (error) { console.log(error.message); if (!written) { process.exitCode = 1; return; } }
    console.log(`${written} land reports.\nFiles: ${folder}`); return;
  }
  lock();
  if (command === 'key') { const [, name, calls] = args.filter(arg => !arg.startsWith('--')); console.log(`Give this key to ${name}. I show it only now:\n${makeKey(engine, name, Number(calls))}`); return; }
  let stopping = false;
  const round = async () => {
    const result = await runRound(engine, { online, stopped: () => stopping });
    say(result.note); if (result.tenderError) say(`The contract service did not answer everything: ${result.tenderError}`);
    const news = [many(result.newTenders, 'new contract'), many(result.newProblems.length, 'website problem')].filter(Boolean);
    if (news.length) await notify('uberbond-engine', news.join(', '), 'Tap to open');
    const bad = result.watched.filter(item => item.changes.some(change => change.worse));
    if (bad.length) await notify('uberbond-watch', `Client website: ${bad[0].host}`, bad[0].changes.find(change => change.worse).text);
  };
  if (command === 'once') { await round(); return; }

  let wake = () => {}; let again = false;
  const servers = [await listen(pageHandler(engine, { token: crypto.randomBytes(24).toString('hex'), port: PORT, wake: () => { again = true; wake(); } }), PORT)]; let tunnel = null;
  const awake = await phone('termux-wake-lock'); const startedAt = Date.now(); const last = lastRun(dir); if (last.state === 'killed') say(last.text); if (!awake) say('I cannot keep the phone awake. Run: node engine.mjs health');
  const alive = clean => { try { beat(dir, { startedAt, clean }); } catch { /* a full disk is reported by health */ } }; alive(false); setInterval(() => alive(false), 60_000).unref();
  say(`Open http://127.0.0.1:${PORT}/ in the phone's browser. Press Ctrl+C to stop.`);
  const stop = () => { if (stopping) process.exit(0); stopping = true; say('Stopping after this website. Press again to stop now.'); wake(); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop); process.on('exit', () => tunnel?.kill());
  if (command === 'share') {
    const words = { open: 'opened your proof page', play: 'played the film', try: 'tried the example form', ask: 'asked a question', request: 'Someone wants an offer', sale: 'A sale or a refund arrived' };
    servers.push(await listen(publicHandler(engine, { alert: (site, what) => { const text = site ? `Someone ${words[what]}: ${site.host}` : words[what]; say(text); void notify('uberbond-visit', text, 'Tap to open'); } }), PUBLIC_PORT));
    tunnel = await publicAddress(engine); say(engine.address ? `Your public address: ${engine.address}` : 'No public address. Everything else works.');
  }
  while (!stopping) {
    again = false; await round().catch(error => say(`This round failed: ${error.message}`));
    if (!stopping && !again) await new Promise(resolve => { const timer = setTimeout(resolve, ROUND_EVERY_MS); wake = () => { clearTimeout(timer); resolve(); }; });
  }
  tunnel?.kill(); for (const server of servers) { server.close(); server.closeAllConnections(); }
  alive(true); await phone('termux-wake-unlock');
}
main().then(() => {}, error => { console.error(error.message); process.exitCode = error.exitCode ?? 1; });
