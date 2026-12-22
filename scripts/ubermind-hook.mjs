#!/usr/bin/env node
// UberMind enforcement for Claude Code, plus a CLI for any other AI.
//
//   node scripts/ubermind-hook.mjs route "question"      print the execution protocol
//   node scripts/ubermind-hook.mjs audit route.json answer.md   audit an answer
//   node scripts/ubermind-hook.mjs prompt   (UserPromptSubmit hook; reads JSON on stdin)
//   node scripts/ubermind-hook.mjs stop     (Stop hook; reads JSON on stdin)
//
// The hooks are inert unless the vault exists and either ~/.ubermind/ACTIVE
// exists (every prompt) or the prompt starts with "um:" (that prompt only).
// When active, the prompt hook injects the protocol; the stop hook audits the
// reply and, if it fails, blocks the stop so the AI must revise (at most two
// revisions per question). Vault: $UBERMIND_VAULT or ~/.ubermind/vault.
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { routeExecution, buildProtocol, auditAnswer, quoteVerifier, repairInstruction, words } from '../src/ubermind-executor.mjs';
import { retrieve } from '../src/ubermind-vault.mjs';
import { understandQuestion } from '../src/ubermind-meaning.mjs';
import { createDecision, recordAnswer, historyForRoute, dueFollowUps } from '../src/ubermind-living.mjs';
import { loadLedger, saveLedger } from './ubermind-living.mjs';

const HOME = join(homedir(), '.ubermind');
const VAULT = process.env.UBERMIND_VAULT || join(HOME, 'vault');
const STATE = join(HOME, 'state');
const MAX_REVISIONS = 2;

export function loadLibrary() {
  const brain = JSON.parse(readFileSync(join(VAULT, 'brain.json'), 'utf8'));
  const router = JSON.parse(readFileSync(join(VAULT, 'ROUTER.json'), 'utf8'));
  const nodes = brain.nodes;
  const cards = nodes.filter(n => n.k === 'card').map(n => ({ num: Number(n.id.slice(1)), title: n.title, method: n.method, falsifier: n.falsifier }));
  const greene = nodes.filter(n => n.k === 'greene').map(n => ({ key: n.id, title: n.title }));
  const o46 = nodes.filter(n => n.k === 'o46').map(n => ({ n: Number(n.id.split('-')[1]), title: n.title }));
  const num = i => Number(nodes[i].id.slice(1));
  const tensions = brain.tensions.map(t => [t.title, t.a.map(num), t.b.map(num), t.basis]);
  const passages = nodes.filter(n => n.k === 'passage');
  const eq = nodes.filter(n => n.k === 'eq').map(n => ({ code: n.id, name: n.title, method: n.method, falsifier: n.falsifier, source: n.source, evidence: n.evidence, trig: n.trig, library: (n.sub.match(/full text #(\d+)/) || [])[1] }));
  const ideas = new Map(nodes.filter(n => n.k === 'idea').map(n => [n.id, n]));
  return { brain, router, cards, greene, o46, eq, ideas, tensions, passages };
}

/** Inverted index over passages, cached next to the vault. */
function passageIndex(lib) {
  const cache = join(HOME, 'passages.idx.json');
  const stamp = statSync(join(VAULT, 'brain.json')).mtimeMs;
  if (existsSync(cache)) { const c = JSON.parse(readFileSync(cache, 'utf8')); if (c.stamp === stamp) return { stamp, idf: Object.assign(Object.create(null), c.idf), post: Object.assign(Object.create(null), c.post) }; }
  const df = new Map(); const docs = lib.passages.map(p => words(p.text));
  for (const d of docs) for (const w of new Set(d)) df.set(w, (df.get(w) || 0) + 1);
  const N = docs.length; const post = Object.create(null);
  docs.forEach((d, i) => {
    const tf = new Map(); for (const w of d) tf.set(w, (tf.get(w) || 0) + 1);
    let norm = 0; const v = [];
    for (const [w, c] of tf) { const f = df.get(w); if (f > N * 0.12) continue; const x = (1 + Math.log(c)) * (Math.log((N + 1) / (f + 1)) + 1); v.push([w, x]); norm += x * x; }
    norm = Math.sqrt(norm) || 1; for (const [w, x] of v) (post[w] ||= []).push(i, Number((x / norm).toFixed(4)));
  });
  const idf = Object.assign(Object.create(null), Object.fromEntries([...df].filter(([, f]) => f <= N * 0.12).map(([w, f]) => [w, Math.log((N + 1) / (f + 1)) + 1])));
  const out = { stamp, idf, post };
  mkdirSync(HOME, { recursive: true }); writeFileSync(cache, JSON.stringify(out));
  return out;
}

/**
 * Passage search: the question's own words count double; the routed lenses'
 * trigger words widen recall; passages from works that a routed lens is built
 * on (its library edition) get a boost. Exact text is returned unchanged.
 */
export function searchPassages(lib, question, k = 6, { expand = '', boostWorks = new Set() } = {}) {
  const ix = passageIndex(lib);
  const qv = new Map();
  for (const w of words(question)) if (ix.idf[w]) qv.set(w, (qv.get(w) || 0) + 2 * ix.idf[w]);
  for (const w of words(expand)) if (ix.idf[w]) qv.set(w, (qv.get(w) || 0) + 0.5 * ix.idf[w]);
  let qn = 0; for (const x of qv.values()) qn += x * x; qn = Math.sqrt(qn) || 1;
  const scores = new Map();
  for (const [w, x] of qv) { const p = ix.post[w]; if (p) for (let i = 0; i < p.length; i += 2) scores.set(p[i], (scores.get(p[i]) || 0) + (x / qn) * p[i + 1]); }
  for (const [i, s] of scores) if (boostWorks.has(lib.brain.regions[lib.passages[i].r]?.id)) scores.set(i, s * 1.35);
  const out = []; const perWork = new Map();
  for (const [i, s] of [...scores].sort((a, b) => b[1] - a[1])) {
    if (s <= 0.1 || out.length >= k) break;
    const p = lib.passages[i]; const n = perWork.get(p.r) || 0; if (n >= 2) continue; perWork.set(p.r, n + 1);
    out.push({ work: `${p.title} (${p.sub.split(' · ')[0]})`, text: p.text, ref: p.ref });
  }
  return out;
}

/** Emotional-intelligence lenses whose triggers or name share words with the question. */
function matchEq(lib, question) {
  const q = new Set(words(question));
  return lib.eq.map(e => ({ code: e.code, s: words(`${e.trig} ${e.trig} ${e.name}`).filter(w => q.has(w)).length })).filter(x => x.s).sort((a, b) => b.s - a.s).slice(0, 4).map(x => x.code);
}

/** What the router hears: the question plus its Arabic and everyday-phrasing concepts. */
export function hear(question) {
  const u = understandQuestion(question);
  return { ...u, all: u.text };
}

export function routeQuestion(question, lib = loadLibrary()) {
  const heard = hear(question);
  const r = retrieve(lib.router, heard.all, { cards: 5, greene: 4, omega46: 2, ideas: 3 });
  const lexical = {
    cards: r.cards.filter(c => c.score >= 0.08).map(c => Number(c.id.split('-').pop())),
    greene: r.greene.filter(g => g.score >= 0.08).map(g => g.id.replace('greene-', '').toUpperCase()),
    o46: r.omega46.filter(o => o.score >= 0.04).map(o => Number(o.id.split('-').pop())),
    eq: matchEq(lib, heard.text),
    ideas: r.ideas.filter(i => i.score >= 0.1).map(i => { const n = lib.ideas.get(`FM${i.id.split('-').pop()}`); return n ? { id: n.id, title: n.title, text: n.text } : null; }).filter(Boolean),
    passages: []
  };
  const route = routeExecution({ question, understood: heard.text, cards: lib.cards, greene: lib.greene, o46: lib.o46, eq: lib.eq, lexical, tensions: lib.tensions });
  const eqRouted = route.primary.filter(p => p.code.startsWith('E')).map(p => lib.eq.find(e => e.code === p.code)).filter(Boolean);
  const boostWorks = new Set(eqRouted.map(e => e.library && `W:PG${e.library}`).filter(Boolean));
  route.passages = searchPassages(lib, heard.text, 6, { expand: eqRouted.map(e => e.trig).join(' '), boostWorks });
  route.heard = { arabicConcepts: heard.arabicConcepts, impliedConcepts: heard.impliedConcepts };
  return route;
}

/**
 * Light-touch gate for always-on mode: a short question that matches no
 * situation (e.g. "what time is it in Tokyo") does not get the full lens
 * protocol. A forced `um:` prompt is always executed in full.
 */
export function needsProtocol(question, route, { forced = false } = {}) {
  if (forced) return true;
  return route.situations.some(s => !/^General/.test(s.name)) || words(question).length > 12;
}

export function auditWithLibrary(answer, route, lib = loadLibrary()) {
  return auditAnswer(answer, route, { verifyQuote: quoteVerifier(lib.passages.map(p => p.text)) });
}

const readStdin = () => { try { return JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { return {}; } };
const stateFile = id => join(STATE, `${String(id || 'default').replace(/[^\w-]/g, '_')}.json`);

function lastAssistantText(transcriptPath) {
  const rows = readFileSync(transcriptPath, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const isHumanTurn = r => r.type === 'user' && (typeof r.message?.content === 'string' || (Array.isArray(r.message?.content) && r.message.content.some(c => c.type === 'text')));
  let start = 0; rows.forEach((r, i) => { if (isHumanTurn(r)) start = i + 1; });
  return rows.slice(start).filter(r => r.type === 'assistant').flatMap(r => (Array.isArray(r.message?.content) ? r.message.content : [])).filter(c => c.type === 'text').map(c => c.text).join('\n');
}

const isMain = process.argv[1] && resolvePath(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [mode, ...rest] = process.argv.slice(2);
  if (mode === 'route') {
    console.log(buildProtocol(routeQuestion(rest.join(' '))));
  } else if (mode === 'search') {
    // meaning-guided passage search for the answering AI: pass your understood concepts in English
    const lib = loadLibrary(); const heard = hear(rest.join(' '));
    const found = searchPassages(lib, heard.text, 8);
    console.log(found.length ? found.map(p => `- ${p.work}: "${p.text}" (${p.ref})`).join('\n') : 'No passage matched. Try other concept words.');
  } else if (mode === 'route-json') {
    console.log(JSON.stringify(routeQuestion(rest.join(' '))));
  } else if (mode === 'audit') {
    const route = JSON.parse(readFileSync(rest[0], 'utf8'));
    const report = auditWithLibrary(readFileSync(rest[1], 'utf8'), route);
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.pass ? 0 : 1);
  } else if ((mode === 'prompt' || mode === 'stop') && process.env.UBERMIND_HOOK_OFF) {
    process.exit(0); // a call made by ubermind-ask.mjs already carries the protocol
  } else if (mode === 'prompt') {
    const input = readStdin();
    const prompt = String(input.prompt || '');
    const forced = /^\s*(um:|\/um\b)/i.test(prompt);
    if (!existsSync(join(VAULT, 'brain.json')) || (!forced && !existsSync(join(HOME, 'ACTIVE')))) process.exit(0);
    const question = prompt.replace(/^\s*(um:|\/um\b)\s*/i, '');
    const route = routeQuestion(question);
    if (!needsProtocol(question, route, { forced })) process.exit(0);
    mkdirSync(STATE, { recursive: true });
    // living ledger: every routed question becomes a decision; the founder's recorded outcomes come back as evidence
    const extra = []; let decisionId = null;
    try {
      const L = loadLedger(); const d = createDecision(L, { question, route, source: 'claude-code' }); decisionId = d?.id || null;
      const h = historyForRoute(L, route); if (h.lines.length) extra.push('', ...h.lines);
      const today = new Date().toISOString().slice(0, 10); const due = dueFollowUps(L);
      if (due.length && L.meta.lastReminderDay !== today) {
        L.meta.lastReminderDay = today;
        extra.push('', `UBERMIND FOLLOW-UP (once a day): ${due.length} past decision(s) are due. At the end of your answer, ask the user in one line what actually happened with: ${due.slice(0, 2).map(x => `${x.id} "${x.question.slice(0, 90)}"`).join('; ')}. Record the reply with: node scripts/ubermind-living.mjs outcome <id> <better|as-expected|worse|unknown> --helped <codes> --misled <codes> --note "<their words>".`);
      }
      if (decisionId) extra.push('', `Decision record: ${decisionId} (UberMind living ledger). After your answer, ask the user in one line for their own forecast before it plays out (better / as-expected / worse, and how sure, 50-100 %). If they give one, record it with: node scripts/ubermind-living.mjs expect ${decisionId} <result> <percent>. Their forecasts are scored against outcomes so they learn their own calibration.`);
      saveLedger(L);
    } catch (e) { extra.push('', `(living ledger unavailable: ${e.message})`); }
    writeFileSync(stateFile(input.session_id), JSON.stringify({ route, revisions: 0, decisionId }));
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: buildProtocol(route) + extra.join('\n') } }));
  } else if (mode === 'stop') {
    const input = readStdin();
    const file = stateFile(input.session_id);
    if (!existsSync(file) || !input.transcript_path) process.exit(0);
    const state = JSON.parse(readFileSync(file, 'utf8'));
    const report = auditWithLibrary(lastAssistantText(input.transcript_path), state.route);
    writeFileSync(file.replace(/\.json$/, '.audit.json'), JSON.stringify(report, null, 2));
    if (state.decisionId) { try { const L = loadLedger(); if (recordAnswer(L, state.decisionId, { answer: lastAssistantText(input.transcript_path), audit: report, model: 'claude-code' })) saveLedger(L); } catch { /* the audit still applies */ } }
    if (report.pass || state.revisions >= MAX_REVISIONS) { rmSync(file, { force: true }); process.exit(0); }
    state.revisions += 1; writeFileSync(file, JSON.stringify(state));
    console.log(JSON.stringify({ decision: 'block', reason: repairInstruction(report) }));
  } else {
    console.error('usage: ubermind-hook.mjs route "question" | search "concepts" | route-json "question" | audit route.json answer.md | prompt | stop');
    process.exit(1);
  }
}
