#!/usr/bin/env node
// Runs the phone engine. On the phone this is one file: `node engine.mjs start`.
//   start   keep working, and show the page on http://127.0.0.1:8787
//   once    do one round and stop
//   status  print the numbers
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { AREAS, openEngine, overview, pageHandler, runRound } from '../src/phone-engine.mjs';

const PORT = 8787; const ROUND_EVERY_MS = 30 * 60 * 1000;
const args = process.argv.slice(2);
const command = args.find(arg => !arg.startsWith('--')) ?? 'help';
const option = name => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : null; };
const dir = path.resolve(option('--folder') ?? process.env.UBERBOND_ENGINE_DIR ?? path.join(os.homedir(), 'uberbond-engine'));

const online = () => dns.lookup('www.openstreetmap.org').then(() => true, () => false);
// Termux tools are optional. Without them the page still shows everything.
const phone = (tool, ...values) => new Promise(resolve => { const child = spawn(tool, values, { stdio: 'ignore' }); child.once('error', () => resolve(false)); child.once('close', code => resolve(code === 0)); });
const say = text => console.log(`${new Date().toLocaleTimeString('en-GB')}  ${text}`);

/** Two engines on one folder would overwrite each other. */
function lock() {
  const file = path.join(dir, 'running.pid');
  const alive = pid => { try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; } };
  if (fs.existsSync(file)) {
    const pid = Number(fs.readFileSync(file, 'utf8'));
    if (pid && pid !== process.pid && alive(pid)) throw new Error(`The engine is already running (process ${pid}).`);
    fs.rmSync(file, { force: true });
  }
  fs.writeFileSync(file, String(process.pid), { flag: 'wx' });
  process.on('exit', () => { fs.rmSync(file, { force: true }); });
}

async function main() {
  if (!['start', 'once', 'status'].includes(command)) {
    console.log(`Phone engine. It reads public websites and contracts, and sends nothing.\n\n  start    keep working and show the page\n  once     one round\n  status   the numbers\n\nPrivate folder: ${dir}\nAreas: ${Object.keys(AREAS).join(', ')}`);
    return;
  }
  const engine = openEngine(dir);
  if (command === 'status') {
    const view = overview(engine);
    console.log(`${engine.state.lastNote}\n${view.decision}\nRead ${view.read}, waiting ${view.waitingToCheck}, to judge ${view.toJudge.length}, real ${view.real.length}, builders ${view.builders.length}, open contracts ${view.tenders.length}.`);
    return;
  }
  lock();
  let stopping = false;
  const round = async () => {
    const result = await runRound(engine, { online, stopped: () => stopping });
    say(result.note);
    const news = [result.newTenders && `${result.newTenders} new contract${result.newTenders > 1 ? 's' : ''}`, result.newProblems.length && `${result.newProblems.length} website problem${result.newProblems.length > 1 ? 's' : ''}`].filter(Boolean);
    if (news.length) await phone('termux-notification', '--id', 'uberbond-engine', '--title', news.join(', '), '--content', 'Tap to open', '--action', `termux-open-url http://127.0.0.1:${PORT}/`);
  };
  if (command === 'once') { await round(); return; }

  const server = http.createServer(pageHandler(engine, { token: crypto.randomBytes(24).toString('hex'), port: PORT }));
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(PORT, '127.0.0.1', resolve); });
  await phone('termux-wake-lock');
  say(`Open http://127.0.0.1:${PORT}/ in the phone's browser. Press Ctrl+C to stop.`);
  let wake = () => {};
  const stop = () => { if (stopping) process.exit(0); stopping = true; say('Stopping after this website. Press again to stop now.'); wake(); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  while (!stopping) {
    await round().catch(error => say(`This round failed: ${error.message}`));
    if (!stopping) await new Promise(resolve => { const timer = setTimeout(resolve, ROUND_EVERY_MS); wake = () => { clearTimeout(timer); resolve(); }; });
  }
  server.close(); server.closeAllConnections();
  await phone('termux-wake-unlock');
}
main().then(() => {}, error => { console.error(error.message); process.exitCode = 1; });
