// Says whether this phone can keep the engine alive, in words a person can act
// on, and remembers how the last run ended. Android stops programs without a
// warning, so the engine leaves a sign of life every minute.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { findBrowser } from './phone-browser.mjs';

const MINUTE = 60_000; const BEAT = 'alive.json';
/** When a person last read the rules. A test keeps both equal to their source: src/mail-rules.mjs and policy/outreach/global-policy-evidence.json. */
export const EMAIL_RULES_READ = Object.freeze({ countryGuide: '2026-12-26', emailProvider: '2026-10-03', validDays: 30 });
function emailRules(now) {
  const { countryGuide, emailProvider, validDays } = EMAIL_RULES_READ;
  // A date after today means a wrong clock, so the age cannot be trusted.
  const old = [['country guide', countryGuide], ['email provider rules', emailProvider]].filter(([, day]) => { const age = (now - Date.parse(`${day}T00:00:00Z`)) / 86_400_000; return !(age >= 0 && age <= validDays); });
  return { ok: !old.length, good: `The country guide was read on ${countryGuide}, the email provider rules on ${emailProvider}.`,
    bad: `WARNING: do not send cold email in bulk or by program now. Too old or dated after today: ${old.map(([name, day]) => `${name} (read ${day})`).join(', ')}. They count for ${validDays} days. UberBond's own sender refuses to send on old rules; your email app does not. Before you send a letter by hand, read the country guide for that person's country. A person must read the old rules again and record the new date.` };
}
const write = (file, text, mode = 0o600) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(`${file}.tmp`, text, { mode }); fs.renameSync(`${file}.tmp`, file); };
export const findTool = (name, places = process.env.PATH ?? '') => places.split(path.delimiter).filter(Boolean).map(place => path.join(place, name)).find(file => { try { fs.accessSync(file, fs.constants.X_OK); return true; } catch { return false; } }) ?? null;
const readBeat = dir => { try { return JSON.parse(fs.readFileSync(path.join(dir, BEAT), 'utf8')); } catch { return null; } };
export const beat = (dir, { startedAt, clean = false, now = Date.now() }) => write(path.join(dir, BEAT), JSON.stringify({ startedAt, at: now, clean, pid: process.pid }));

/** How the last run ended. Call it before the first new sign of life. */
export function lastRun(dir, now = Date.now()) {
  const last = readBeat(dir); if (!last?.at) return { state: 'first', text: 'This is the first run.' }; if (last.clean) return { state: 'clean', text: 'The last run was stopped by you.' };
  if (now - last.at < 3 * MINUTE) return { state: 'running', text: 'The engine gave a sign of life in the last three minutes.' };
  const hours = (now - last.at) / 3_600_000; return { state: 'killed', at: last.at, text: `The last run was cut off on ${new Date(last.at).toISOString().slice(0, 16).replace('T', ' ')} (UTC), ${hours < 1 ? 'less than an hour' : `about ${Math.round(hours)} hour${Math.round(hours) === 1 ? '' : 's'}`} ago. Nothing is lost: it goes on where it was.` };
}

/** The Termux tools wait for ever when the Termux:API app is missing, so there is a limit. */
export const runTool = (tool, args = [], limitMs = 5000) => new Promise(resolve => {
  let text = ''; const child = spawn(tool, args, { stdio: ['ignore', 'pipe', 'ignore'] }); const timer = setTimeout(() => child.kill('SIGKILL'), limitMs);
  child.stdout.on('data', chunk => { text += chunk; }); child.once('error', () => { clearTimeout(timer); resolve({ ok: false, text: '' }); }); child.once('close', code => { clearTimeout(timer); resolve({ ok: code === 0, text }); });
});

export async function healthReport(dir, { now = Date.now(), tool = findTool, run = runTool, browser = findBrowser, home = os.homedir(), node = process.versions.node, space = () => { const { bavail, bsize } = fs.statfsSync(dir); return bavail * bsize; } } = {}) {
  const list = []; const add = (name, good, bad, ok, must = false) => { list.push({ name, ok: Boolean(ok), must, text: ok ? good : bad }); return Boolean(ok); };
  const rules = emailRules(now); add('Email rules', rules.good, rules.bad, rules.ok);
  add('Node', `Version ${node}.`, `Version ${node} is too old. Run: pkg upgrade nodejs`, Number(node.split('.')[0]) >= 20, true);
  let canWrite = false; try { fs.mkdirSync(dir, { recursive: true }); write(path.join(dir, 'health.test'), 'x'); fs.rmSync(path.join(dir, 'health.test')); canWrite = true; } catch { /* reported below */ } add('Folder', `I can write in ${dir}.`, `I cannot write in ${dir}.`, canWrite, true);
  let free = null; try { free = space(); } catch { /* unknown on this system */ } if (free !== null) add('Storage', `${(free / 1e9).toFixed(1)} GB free.`, `Only ${(free / 1e6).toFixed(0)} MB free. Delete something, or no film and no data can be saved.`, free > 500e6, true);
  if (add('Keep awake', 'termux-wake-lock is installed.', 'Missing. The phone will sleep and stop the engine. Run: pkg install termux-api', tool('termux-wake-lock'), true)) {
    const answer = await run('termux-battery-status'); let battery = null; try { battery = JSON.parse(answer.text); } catch { /* no answer */ }
    add('Termux:API app', battery ? `It answers. Battery ${battery.percentage}%${battery.plugged && battery.plugged !== 'UNPLUGGED' ? ', charging' : ', not charging'}.` : '', 'It does not answer, so you get no notifications. Install the app Termux:API from F-Droid.', battery);
  }
  let film = null; try { film = browser(); } catch { /* none */ } add('Films', 'Browser and ffmpeg are installed.', 'No films yet. Run: pkg install -y x11-repo && pkg install -y chromium ffmpeg', film && tool('ffmpeg'));
  add('Public address', 'cloudflared is installed.', 'Only needed for "share". Run: pkg install cloudflared', tool('cloudflared'));
  add('Start after a restart', 'The start file is there. It works with the app Termux:Boot.', 'Not set up. Run: node engine.mjs boot', fs.existsSync(path.join(home, '.termux', 'boot', 'uberbond.sh')));
  const last = lastRun(dir, now); add('Last run', last.text, `${last.text} To stop Android from doing this: Settings, Apps, Termux, Battery, Unrestricted. Then Developer options, switch on "Disable child process restrictions".`, last.state !== 'killed');
  return { ready: list.every(item => item.ok || !item.must), warnings: rules.ok ? [] : [rules.bad], list };
}

/** A file that Termux:Boot runs when the phone has restarted. It starts the engine again when it falls over. */
export function writeBoot({ engine, dir, home = os.homedir(), node = process.execPath }) {
  const quote = value => `'${String(value).replaceAll("'", "'\\''")}'`; const file = path.join(home, '.termux', 'boot', 'uberbond.sh');
  write(file, `#!/data/data/com.termux/files/usr/bin/sh\n# Made by the phone engine. Delete this file to switch it off.\ntermux-wake-lock\nwhile :; do\n  ${quote(node)} ${quote(engine)} start --folder ${quote(dir)} >> ${quote(path.join(dir, 'engine.log'))} 2>&1\n  code=$?\n  # 0: you stopped it. 3: it runs already.\n  [ $code -eq 0 ] && exit 0\n  [ $code -eq 3 ] && exit 0\n  sleep 30\ndone\n`, 0o700); return file;
}
