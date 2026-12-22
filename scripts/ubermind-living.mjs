#!/usr/bin/env node
// UberMind living ledger CLI (Claude Code, terminal, any AI with a shell).
//
//   node scripts/ubermind-living.mjs brief                       today's brief: follow-ups due, what helps you, idea of the day
//   node scripts/ubermind-living.mjs due                         decisions waiting for "what actually happened?"
//   node scripts/ubermind-living.mjs list [n]                    recent decisions
//   node scripts/ubermind-living.mjs show <id>                   one decision in full
//   node scripts/ubermind-living.mjs ask "question"              record a decision now (also done automatically by the hook)
//   node scripts/ubermind-living.mjs outcome <id> <better|as-expected|worse|unknown> [--rating 1-5] [--helped C28,E22] [--misled G48-02] [--note "..."]
//   node scripts/ubermind-living.mjs snooze <id> [days]          not played out yet
//   node scripts/ubermind-living.mjs note "text" [--tags a,b]    add your own thought; it is linked to ideas and doctrines
//   node scripts/ubermind-living.mjs learned                     what your outcomes say about each lens
//   node scripts/ubermind-living.mjs export <file> | import <file>   sync with the Noetic page / phone (merge, newest wins)
//   node scripts/ubermind-living.mjs expect <id> <better|as-expected|worse> <confidence %>   your own forecast, scored later
//   node scripts/ubermind-living.mjs calibration                 how well your forecasts match what happened
//   node scripts/ubermind-living.mjs import-chats [--chatgpt conversations.json] [--claude conversations.json] [--notes <folder>] [--file <any export>] [--dry-run]
//                                                                your own messages from ChatGPT/Claude exports and markdown notes become notes
//   node scripts/ubermind-living.mjs path
// Ledger: $UBERMIND_LIVING or ~/.ubermind/living.json. Vault: $UBERMIND_VAULT or ~/.ubermind/vault.
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { emptyLedger, normalizeLedger, createDecision, recordOutcome, snooze, addNote, dueFollowUps, learnedLenses, mergeLedgers, dailyBrief, briefText, seededPick, findDecision, RESULTS, importThoughts, setExpectation, calibration, calibrationText } from '../src/ubermind-living.mjs';
import { parseChatGPTExport, parseClaudeExport, parseMarkdownNotes, parseAnyExport } from '../src/chat-export-parsers.mjs';
import { words } from '../src/ubermind-executor.mjs';
import { retrieve } from '../src/ubermind-vault.mjs';

const HOME = join(homedir(), '.ubermind');
export const LEDGER_PATH = () => process.env.UBERMIND_LIVING || join(HOME, 'living.json');
const VAULT = () => process.env.UBERMIND_VAULT || join(HOME, 'vault');

export function loadLedger(path = LEDGER_PATH()) {
  if (!existsSync(path)) return emptyLedger();
  try { return normalizeLedger(JSON.parse(readFileSync(path, 'utf8'))); }
  catch { const bad = `${path}.unreadable-${Date.now()}`; renameSync(path, bad); console.error(`ledger was unreadable; kept as ${bad}, starting a new one`); return emptyLedger(); }
}
export function saveLedger(ledger, path = LEDGER_PATH()) {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}`; writeFileSync(tmp, JSON.stringify(ledger, null, 1)); renameSync(tmp, path); // atomic replace
}

let routerCache = null;
const router = () => { if (routerCache === null) { try { routerCache = JSON.parse(readFileSync(join(VAULT(), 'ROUTER.json'), 'utf8')); } catch { routerCache = false; } } return routerCache || null; };
let ideasCache = null;
const ideas = () => { if (ideasCache === null) { try { ideasCache = JSON.parse(readFileSync(join(VAULT(), 'brain.json'), 'utf8')).nodes.filter(n => n.k === 'idea'); } catch { ideasCache = []; } } return ideasCache; };

/** Links a note to the doctrines and founder ideas that share its vocabulary (lexical, labelled as such). */
export function linkText(text) {
  const R = router(); if (!R) return [];
  const r = retrieve(R, text, { cards: 3, greene: 0, omega46: 0, ideas: 3 });
  return [...r.cards.filter(c => c.score >= 0.06).map(c => ({ id: `C${String(c.id.split('-').pop()).padStart(2, '0')}`, score: Number(c.score.toFixed(3)), how: 'lexical' })),
    ...r.ideas.filter(i => i.score >= 0.08).map(i => ({ id: `FM${i.id.split('-').pop()}`, score: Number(i.score.toFixed(3)), how: 'lexical' }))];
}

export function pickIdeaFromVault(terms, day) {
  const list = ideas(); const t = new Set(words(terms));
  return seededPick(list, n => (t.size ? words(`${n.title} ${n.text}`).filter(w => t.has(w)).length : 0), day);
}

/** Markdown files under a folder (an Obsidian vault or any notes folder); hidden folders are skipped. */
export function readNotesFolder(dir) {
  const files = [];
  const walk = d => { for (const name of readdirSync(d)) { if (name.startsWith('.')) continue; const p = join(d, name); const st = statSync(p); if (st.isDirectory()) walk(p); else if (/\.(md|markdown|txt)$/i.test(name)) files.push({ path: relative(dir, p), content: readFileSync(p, 'utf8'), modifiedAt: st.mtime.toISOString() }); } };
  walk(dir); return files;
}

/** Parses every requested source; returns { utterances, report[] }. A refused source is reported, not fatal. */
export function collectUtterances({ chatgpt, claude, notes, file } = {}) {
  const runs = [];
  const json = f => JSON.parse(readFileSync(f, 'utf8'));
  if (chatgpt) runs.push([chatgpt, () => parseChatGPTExport(json(chatgpt))]);
  if (claude) runs.push([claude, () => parseClaudeExport(json(claude))]);
  if (notes) runs.push([notes, () => parseMarkdownNotes(readNotesFolder(notes))]);
  if (file) runs.push([file, () => parseAnyExport(json(file))]);
  const utterances = []; const report = [];
  for (const [where, run] of runs) {
    let r; try { r = run(); } catch (e) { r = { ok: false, reasonCodes: [e.message] }; }
    if (!r.ok) { report.push(`${where}: refused (${r.reasonCodes.join(', ')})`); continue; }
    report.push(`${where}: ${r.utterances.length} of your own messages (${r.source})${r.skipped ? `, ${r.skipped} skipped` : ''}`);
    utterances.push(...r.utterances);
  }
  return { utterances, report };
}

const flag = (a, name) => { const i = a.indexOf(`--${name}`); return i >= 0 ? a[i + 1] : undefined; };
const csv = v => (v ? String(v).split(',').map(s => s.trim()).filter(Boolean) : []);

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
// main() is called, not awaited: the hook imports this module, so a top-level await here would deadlock `ask`.
if (isMain) main().catch(e => { console.error(e.message); process.exit(1); });
async function main() {
  const [cmd, ...a] = process.argv.slice(2);
  const L = loadLedger();
  const out = s => console.log(s);
  const need = d => { if (!d) { console.error('no decision with that id (see: list)'); process.exit(1); } return d; };
  switch (cmd) {
    case 'brief': { const b = dailyBrief(L, { pickIdea: pickIdeaFromVault }); out(briefText(b)); break; }
    case 'due': { const d = dueFollowUps(L); out(d.length ? d.map(x => `${x.id}  asked ${x.createdAt.slice(0, 10)}  ${x.question.slice(0, 140)}\n   lenses: ${x.lenses.join(' ')}`).join('\n') : 'No follow-ups due.'); break; }
    case 'list': { const n = Number(a[0]) || 15; out(L.decisions.slice(-n).reverse().map(d => `${d.id}  ${d.createdAt.slice(0, 10)}  ${d.outcome ? `[${d.outcome.result}]` : d.answer ? `[audit ${d.answer.pass ? 'PASS' : 'FAIL'} ${d.answer.score ?? ''}]` : '[open]'}  ${d.question.slice(0, 110)}`).join('\n') || 'No decisions yet.'); break; }
    case 'show': out(JSON.stringify(need(findDecision(L, a[0])), null, 2)); break;
    case 'ask': {
      const q = a.join(' ');
      const { routeQuestion } = await import('./ubermind-hook.mjs');
      const d = createDecision(L, { question: q, route: routeQuestion(q), source: 'cli' }); if (!d) { console.error('empty question'); process.exit(1); }
      saveLedger(L); out(`${d.id} recorded · ${d.situations.join(' + ')} · lenses ${d.lenses.join(' ')} · follow-up ${d.followUpAt.slice(0, 10)}`); break;
    }
    case 'outcome': {
      const [id, result] = a;
      if (!RESULTS.includes(result)) { console.error(`usage: outcome <id> <${RESULTS.join('|')}> [--rating 1-5] [--helped C28,E22] [--misled CODE] [--note "..."]`); process.exit(1); }
      const d = need(recordOutcome(L, id, { result, rating: flag(a, 'rating'), helped: csv(flag(a, 'helped')), misled: csv(flag(a, 'misled')), note: flag(a, 'note') || '' }));
      saveLedger(L); out(`${d.id} outcome: ${d.outcome.result}${d.outcome.helped.length ? ` · helped ${d.outcome.helped.join(' ')}` : ''}${d.outcome.misled.length ? ` · misled ${d.outcome.misled.join(' ')}` : ''}`); break;
    }
    case 'snooze': { const d = need(snooze(L, a[0], Number(a[1]) || 7)); saveLedger(L); out(`${d.id} follow-up moved to ${d.followUpAt.slice(0, 10)}`); break; }
    case 'note': {
      const tagsAt = a.indexOf('--tags'); const text = (tagsAt >= 0 ? a.slice(0, tagsAt) : a).join(' ');
      const n = addNote(L, { text, tags: csv(flag(a, 'tags')), links: linkText(text), source: 'cli' }); if (!n) { console.error('empty note'); process.exit(1); }
      saveLedger(L); out(`${n.id} saved${n.links.length ? ` · linked (lexical) to ${n.links.map(x => x.id).join(' ')}` : ''}`); break;
    }
    case 'learned': { const s = learnedLenses(L).filter(x => x.evidence || x.selected); out(s.length ? s.map(x => `${x.code.padEnd(7)} lift ${x.lift >= 0 ? '+' : ''}${x.lift.toFixed(2)}  helped ${x.helped}  misled ${x.misled}  selected ${x.selected}  outcomes ${x.outcomes}`).join('\n') : 'Nothing learned yet: record outcomes first.'); break; }
    case 'export': { if (!a[0]) { console.error('usage: export <file>'); process.exit(1); } writeFileSync(a[0], JSON.stringify(L, null, 1)); out(`exported ${L.decisions.length} decisions, ${L.notes.length} notes -> ${a[0]}`); break; }
    case 'import': { if (!a[0]) { console.error('usage: import <file>'); process.exit(1); } const m = mergeLedgers(L, JSON.parse(readFileSync(a[0], 'utf8'))); saveLedger(m); out(`merged: ${m.decisions.length} decisions, ${m.notes.length} notes`); break; }
    case 'expect': {
      const [id, result, conf] = a;
      let d; try { d = need(setExpectation(L, id, { result, confidence: conf })); } catch (e) { console.error(`${e.message}\nusage: expect <id> <better|as-expected|worse> <confidence 50-100>`); process.exit(1); }
      saveLedger(L); out(`${d.id} forecast: ${d.expect.result} at ${Math.round(d.expect.p * 100)} % (scored when you record the outcome)`); break;
    }
    case 'calibration': { const c = calibration(L); out(calibrationText(c) || 'No forecasts yet. After asking, record yours: expect <id> <better|as-expected|worse> <confidence %>.'); break; }
    case 'import-chats': {
      const src = { chatgpt: flag(a, 'chatgpt'), claude: flag(a, 'claude'), notes: flag(a, 'notes'), file: flag(a, 'file') };
      if (!Object.values(src).some(Boolean)) { console.error('usage: import-chats [--chatgpt conversations.json] [--claude conversations.json] [--notes <folder>] [--file <export>] [--dry-run]'); process.exit(1); }
      const { utterances, report } = collectUtterances(src); for (const line of report) out(line);
      const dry = a.includes('--dry-run'); const target = dry ? normalizeLedger(JSON.parse(JSON.stringify(L))) : L;
      const r = importThoughts(target, utterances, { link: linkText, minChars: Number(flag(a, 'min-chars')) || 40 });
      if (!dry) saveLedger(L);
      out(`${dry ? '(dry run) would add' : 'added'} ${r.added} notes · ${r.duplicates} already there · ${r.tooShort} too short to be a thought${r.overLimit ? ` · ${r.overLimit} over the limit` : ''}`);
      out('Only your own messages are imported; assistant replies are not. Nothing leaves this machine.'); break;
    }
    case 'path': out(LEDGER_PATH()); break;
    default: out(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 22).map(l => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(cmd ? 1 : 0);
  }
}
