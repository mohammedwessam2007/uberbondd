#!/usr/bin/env node
// One command to get UberMind working on this computer, then a checklist of what is ready.
//   node scripts/ubermind-setup.mjs [--pack <pack dir>] [--always-on | --only-um] [--json]
// --pack        build (or rebuild) the vault from the corpus pack into ~/.ubermind/vault (outside git)
// --always-on   every real question in Claude Code goes through UberMind (creates ~/.ubermind/ACTIVE)
// --only-um     only messages starting with "um:" go through UberMind (removes ~/.ubermind/ACTIVE)
// It changes nothing else: no installs, no network, no accounts.
import { existsSync, writeFileSync, rmSync, readFileSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadEngines, installed } from './ubermind-ask.mjs';
import { loadLedger, LEDGER_PATH } from './ubermind-living.mjs';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function checklist({ home = join(homedir(), '.ubermind'), vault = process.env.UBERMIND_VAULT || join(home, 'vault'), engines = loadEngines(home), has = installed } = {}) {
  const items = [];
  const add = (ok, what, fix = '') => items.push({ ok, what, fix });
  const vaultOk = existsSync(join(vault, 'brain.json')) && existsSync(join(vault, 'ROUTER.json'));
  add(vaultOk, `Vault at ${vault}`, 'node scripts/ubermind-setup.mjs --pack <corpus pack folder>');
  add(vaultOk && existsSync(join(vault, 'Noetic', 'index.html')), 'Noetic universe (browser and phone app)', `open ${join(vault, 'Noetic', 'index.html')} after building the vault`);
  let hook = false; try { hook = readFileSync(join(repo, '.claude', 'settings.json'), 'utf8').includes('ubermind-hook.mjs'); } catch { hook = false; }
  add(hook, 'Claude Code hook (records decisions, history, follow-ups)', 'the repository .claude/settings.json must list scripts/ubermind-hook.mjs');
  const always = existsSync(join(home, 'ACTIVE'));
  add(true, always ? 'Mode: every real question goes through UberMind' : 'Mode: only messages starting with "um:" go through UberMind', always ? 'switch with --only-um' : 'switch with --always-on');
  const eng = Object.entries(engines).map(([n, e]) => ({ n, ok: has(e.cmd) }));
  add(eng.some(e => e.ok), `Subscription engines on this computer: ${eng.map(e => `${e.n} ${e.ok ? '✓' : '·'}`).join(', ')}`, 'install at least one: Claude Code, Codex (ChatGPT login) or Gemini CLI (Google login); see: node scripts/ubermind-ask.mjs doctor');
  let L = null; try { L = loadLedger(process.env.UBERMIND_LIVING || join(home, 'living.json')); } catch { L = null; }
  add(Boolean(L), `Living ledger: ${L ? `${L.decisions.length} decisions, ${L.notes.length} notes` : 'unreadable'} (${process.env.UBERMIND_LIVING || join(home, 'living.json')})`);
  return { ready: items.every(i => i.ok), items };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const a = process.argv.slice(2); const opt = n => (a.includes(`--${n}`) ? a[a.indexOf(`--${n}`) + 1] : undefined);
  const home = join(homedir(), '.ubermind'); mkdirSync(home, { recursive: true });
  const vault = process.env.UBERMIND_VAULT || join(home, 'vault');
  if (opt('pack')) {
    console.log(`Building the vault from ${opt('pack')} into ${vault} (a few minutes)…`);
    const r = spawnSync(process.execPath, [join(repo, 'scripts', 'ubermind-vault.mjs'), 'build', '--pack', opt('pack'), '--out', vault, '--replace'], { stdio: 'inherit' });
    if (r.status !== 0) { console.error('Vault build failed (see above).'); process.exit(1); }
  }
  if (a.includes('--always-on')) writeFileSync(join(home, 'ACTIVE'), 'every real question goes through UberMind\n');
  if (a.includes('--only-um')) rmSync(join(home, 'ACTIVE'), { force: true });
  const c = checklist({ home, vault });
  if (a.includes('--json')) { console.log(JSON.stringify(c, null, 1)); process.exit(c.ready ? 0 : 1); }
  console.log('\nUberMind on this computer');
  for (const i of c.items) console.log(`${i.ok ? '✓' : '✗'} ${i.what}${!i.ok && i.fix ? `\n    → ${i.fix}` : ''}`);
  console.log(`\n${c.ready ? 'Ready.' : 'Fix the ✗ lines above, then run this again.'} Next:
  1. In Claude Code, ask a real decision starting with "um:" (or use --always-on).
  2. Bring your past thinking:  node scripts/ubermind-living.mjs import-chats --chatgpt conversations.json --claude conversations.json --notes <folder> --dry-run
  3. Phone:  node scripts/ubermind-serve.mjs   → open the address on the phone, Add to Home screen, Living → Sync → code.
  4. Each morning:  node scripts/ubermind-living.mjs brief
  Ledger: ${LEDGER_PATH()}`);
}
