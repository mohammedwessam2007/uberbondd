#!/usr/bin/env node
// Ask UberMind and get the answer from YOUR subscriptions, audited and recorded.
//
//   node scripts/ubermind-ask.mjs "question"                     auto: first engine that is installed and answers
//   node scripts/ubermind-ask.mjs --with gemini "question"       claude | codex | gemini (or a name from engines.json)
//   node scripts/ubermind-ask.mjs doctor                         which engines are installed
//
// Engines are the official command-line tools that run on a subscription login:
//   claude  Claude Code     (Claude Pro/Max login)        claude -p
//   codex   OpenAI Codex    (ChatGPT Plus login)          codex exec -
//   gemini  Gemini CLI      (Google account / Gemini sub) gemini -p
// Override or add engines in ~/.ubermind/engines.json: { "name": { "cmd": "...", "args": [...], "stdin": true } }
//
// Flow: route -> protocol (+ your history) -> engine -> auditor -> one repair round if it fails
//       -> decision recorded in the living ledger with the engine that actually answered.
// In auto mode a failing engine (not installed, usage limit, error) falls through to the next one.
// This is cross-provider fallback over your own logins; it never switches accounts to dodge a limit.
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { routeQuestion, loadLibrary } from './ubermind-hook.mjs';
import { loadLedger, saveLedger } from './ubermind-living.mjs';
import { buildProtocol, auditAnswer, quoteVerifier, repairInstruction } from '../src/ubermind-executor.mjs';
import { createDecision, recordAnswer, historyForRoute, answerMessages } from '../src/ubermind-living.mjs';

export const DEFAULT_ENGINES = Object.freeze({
  claude: { cmd: 'claude', args: ['-p'], stdin: true, label: 'Claude (subscription via Claude Code)' },
  codex: { cmd: 'codex', args: ['exec', '--skip-git-repo-check', '--sandbox', 'read-only', '-'], stdin: true, label: 'ChatGPT (subscription via Codex CLI)' },
  gemini: { cmd: 'gemini', args: ['-p', 'Answer the UberMind protocol given on standard input, exactly as it instructs.'], stdin: true, label: 'Gemini (subscription via Gemini CLI)' }
});
export const AUTO_ORDER = ['claude', 'codex', 'gemini'];

export function loadEngines(home = join(homedir(), '.ubermind')) {
  const f = join(home, 'engines.json'); let extra = {};
  if (existsSync(f)) { try { extra = JSON.parse(readFileSync(f, 'utf8')); } catch { console.error(`ignoring unreadable ${f}`); } }
  return { ...DEFAULT_ENGINES, ...extra };
}

export const installed = cmd => spawnSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { encoding: 'utf8' }).status === 0;

/** Runs one engine on a prompt. Returns { ok, text, error }. Never throws. */
export function runEngine(engine, prompt, { timeoutMs = 15 * 60000, env = process.env } = {}) {
  if (!installed(engine.cmd)) return { ok: false, error: `${engine.cmd} is not installed` };
  const args = engine.stdin ? engine.args : [...engine.args, prompt];
  // UBERMIND_HOOK_OFF stops Claude Code's own UberMind hook from injecting a second protocol into this call
  const r = spawnSync(engine.cmd, args, { input: engine.stdin ? prompt : undefined, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, env: { ...env, UBERMIND_HOOK_OFF: '1' } });
  if (r.error) return { ok: false, error: r.error.code === 'ETIMEDOUT' ? 'timed out' : r.error.message };
  const text = String(r.stdout || '').trim();
  if (r.status !== 0) return { ok: false, error: `exit ${r.status}: ${String(r.stderr || text).trim().split('\n').slice(-3).join(' ').slice(0, 400)}` };
  if (!text) return { ok: false, error: 'empty answer' };
  return { ok: true, text };
}

const asPrompt = messages => messages.map(m => (m.role === 'system' ? `INSTRUCTIONS: ${m.content}` : m.role === 'assistant' ? `YOUR PREVIOUS ANSWER:\n${m.content}` : m.content)).join('\n\n');

/**
 * Full loop. `run` is injectable for tests. Returns { decision, engine, answer, audit, repaired, tried }.
 */
export function ask(question, { withEngine = 'auto', engines = loadEngines(), run = runEngine, lib = null, verifyQuote = null, record = true, log = () => {} } = {}) {
  const route = lib ? routeQuestion(question, lib) : routeQuestion(question);
  const L = loadLedger(); const history = historyForRoute(L, route);
  const protocol = buildProtocol(route);
  const order = withEngine === 'auto' ? AUTO_ORDER.filter(n => engines[n]) : [withEngine];
  const tried = [];
  for (const name of order) {
    const engine = engines[name]; if (!engine) { tried.push({ name, error: 'unknown engine' }); continue; }
    log(`asking ${engine.label || name}…`);
    const base = answerMessages(protocol, history);
    let r = run(engine, asPrompt(base)); if (!r.ok) { tried.push({ name, error: r.error }); log(`  ${name}: ${r.error}`); continue; }
    let audit = auditAnswer(r.text, route, { verifyQuote }); let repaired = false;
    if (!audit.pass) {
      log(`  audit ${audit.score}/100, one repair round…`);
      const r2 = run(engine, asPrompt([...base, { role: 'assistant', content: r.text }, { role: 'user', content: repairInstruction(audit) }]));
      if (r2.ok) { const a2 = auditAnswer(r2.text, route, { verifyQuote }); if (a2.score >= audit.score) { r = r2; audit = a2; } repaired = true; }
    }
    tried.push({ name, ok: true });
    let decision = null;
    if (record) { decision = createDecision(L, { question, route, source: `ask:${name}` }); recordAnswer(L, decision.id, { answer: r.text, audit, model: engine.label || name }); saveLedger(L); }
    return { decision, engine: name, answer: r.text, audit, repaired, tried, history };
  }
  return { decision: null, engine: null, answer: null, audit: null, repaired: false, tried, history };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const a = process.argv.slice(2);
  if (a[0] === 'doctor') {
    const E = loadEngines();
    for (const [n, e] of Object.entries(E)) { const ok = installed(e.cmd); const v = ok ? spawnSync(e.cmd, ['--version'], { encoding: 'utf8', timeout: 20000 }) : null; console.log(`${ok ? '✓' : '·'} ${n.padEnd(7)} ${e.label || ''}  ${ok ? String(v?.stdout || '').trim().split('\n')[0] : `not installed (${e.cmd})`}`); }
    console.log('\nInstall: Claude Code (npm i -g @anthropic-ai/claude-code), Codex (npm i -g @openai/codex, then sign in with ChatGPT), Gemini CLI (npm i -g @google/gemini-cli, then sign in with Google).');
    process.exit(0);
  }
  let withEngine = 'auto'; const wi = a.indexOf('--with'); if (wi >= 0) { withEngine = a[wi + 1]; a.splice(wi, 2); }
  const question = a.join(' ').trim(); if (!question) { console.error('usage: ubermind-ask.mjs [--with claude|codex|gemini] "question"  |  doctor'); process.exit(1); }
  const lib = loadLibrary();
  const res = ask(question, { withEngine, lib, verifyQuote: lib ? quoteVerifier(lib.passages.map(p => p.text)) : null, log: s => console.error(s) });
  if (!res.answer) { console.error(`No engine answered:\n${res.tried.map(t => `  ${t.name}: ${t.error}`).join('\n')}\nRun: node scripts/ubermind-ask.mjs doctor`); process.exit(2); }
  console.log(res.answer);
  console.error(`\n— ${res.engine} · audit ${res.audit.pass ? 'PASS' : 'FAIL'} ${res.audit.score}/100${res.repaired ? ' · 1 repair round' : ''} · ${res.decision ? `recorded ${res.decision.id} (follow-up ${res.decision.followUpAt.slice(0, 10)})` : 'not recorded'}`);
  if (!res.audit.pass) console.error('  The auditor checks structure, not truth. Findings:', (res.audit.findings || []).slice(0, 5).join(' | '));
}
