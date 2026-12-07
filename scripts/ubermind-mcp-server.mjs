#!/usr/bin/env node
// UberMind as a connector (remote MCP server) for the Claude and ChatGPT apps, on your normal subscriptions.
// Once it is reachable over HTTPS, add it in claude.ai → Settings → Connectors → Add custom connector
// (and in ChatGPT → Settings → Apps/Plugins → add an MCP server), then it works in the phone apps too.
//
//   UBERMIND_MCP_TOKEN=<long random secret> node scripts/ubermind-mcp-server.mjs [--port 8787] [--host 0.0.0.0]
//   connector URL:  https://<your host>/mcp/<UBERMIND_MCP_TOKEN>
//
// Tools: route a decision through the real router (protocol + your history), audit the answer,
// search the library, read any card/idea/passage, record forecasts, outcomes and notes, the daily brief,
// list decisions, and render a decision as an Obsidian note.
// Storage: the living ledger at $UBERMIND_LIVING (default ~/.ubermind/living.json). With
// $UBERMIND_OBSIDIAN_DIR set, every decision and note is also mirrored as Markdown into that folder
// (point it at a vault folder that syncs to your phone).
// No outbound network calls. The token in the URL path is the only key: keep the URL private.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { timingSafeEqual } from 'node:crypto';
import { buildProtocol, repairInstruction } from '../src/ubermind-executor.mjs';
import { retrieve } from '../src/ubermind-vault.mjs';
import { createDecision, recordAnswer, recordOutcome, setExpectation, addNote, findDecision, historyForRoute, dailyBrief, briefText, dueFollowUps, calibration, calibrationText, RESULTS } from '../src/ubermind-living.mjs';
import { loadLibrary, routeQuestion, hear, searchPassages, auditWithLibrary } from './ubermind-hook.mjs';
import { loadLedger, saveLedger, linkText, pickIdeaFromVault } from './ubermind-living.mjs';

export const MCP_VERSION = '2025-06-18';
const SUPPORTED = ['2025-06-18', '2025-03-26', '2024-11-05'];
const HOME = join(homedir(), '.ubermind');
const MAX_BODY = 2 * 1024 * 1024;

const str = (d, max = 8000) => ({ type: 'string', description: d, maxLength: max });
const RESULT_ENUM = { type: 'string', enum: RESULTS };
export const TOOLS = [
  { name: 'ubermind_route', title: 'Route a decision through UberMind',
    description: 'Call FIRST for any real decision, conflict, negotiation, plan or dilemma the user brings. Returns the UberMind execution protocol (situations, primary and counter lenses with method and falsifier, founder ideas, exact library passages, the user\'s own history) and records the decision. Answer by following the protocol exactly, then call ubermind_audit with your full answer.',
    inputSchema: { type: 'object', properties: { question: str('The user\'s question in their own words (any language).', 4000) }, required: ['question'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } },
  { name: 'ubermind_audit', title: 'Audit an UberMind answer',
    description: 'Checks your full answer against the protocol (required parts, lens blocks, falsifiers, exact quotations, boilerplate) and records the result. If it fails, revise the answer once using the repair instructions, then audit again.',
    inputSchema: { type: 'object', properties: { decision_id: str('The D-… id returned by ubermind_route.', 40), answer: str('Your complete answer text.', 60000) }, required: ['decision_id', 'answer'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: 'ubermind_search', title: 'Search the UberMind library',
    description: 'Finds doctrine cards, founder ideas and exact book passages for any concepts (English or Arabic). Quote passages only exactly as returned.',
    inputSchema: { type: 'object', properties: { query: str('Concepts to search for.', 1000), limit: { type: 'integer', minimum: 1, maximum: 12 } }, required: ['query'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: 'ubermind_get', title: 'Read one UberMind record',
    description: 'Full text of one record by code: doctrine card (C01–C52), founder idea (FM0001–FM0890; FM0625 and FM0683 are different), Greene slot (G33-xx, G48-xx), EQ lens (E01…), Ω46 source (O46-n), book (PG…) or passage (PG1232·120).',
    inputSchema: { type: 'object', properties: { id: str('Record code.', 40) }, required: ['id'], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: 'ubermind_forecast', title: 'Record the user\'s forecast',
    description: 'Before the outcome is known: the user\'s own forecast for a decision (which result, how sure 50–100). Scored later against what happens.',
    inputSchema: { type: 'object', properties: { decision_id: str('D-… id', 40), result: { type: 'string', enum: RESULTS.filter(r => r !== 'unknown') }, confidence: { type: 'number', minimum: 50, maximum: 100 } }, required: ['decision_id', 'result', 'confidence'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: 'ubermind_outcome', title: 'Record what actually happened',
    description: 'When the user says how a past decision turned out. Use only lens codes from that decision, and only the ones the user says helped or misled; never guess. Their words go in note.',
    inputSchema: { type: 'object', properties: { decision_id: str('D-… id', 40), result: RESULT_ENUM, helped: { type: 'array', items: str('lens code', 20), maxItems: 30 }, misled: { type: 'array', items: str('lens code', 20), maxItems: 30 }, note: str('What happened, in the user\'s words.', 4000), rating: { type: 'integer', minimum: 1, maximum: 5 } }, required: ['decision_id', 'result'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: 'ubermind_note', title: 'Save a thought',
    description: 'Saves a thought or idea the user wants to keep; it is linked by shared vocabulary to doctrines and founder ideas.',
    inputSchema: { type: 'object', properties: { text: str('The thought, in the user\'s words.', 8000), tags: { type: 'array', items: str('tag', 40), maxItems: 12 } }, required: ['text'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } },
  { name: 'ubermind_brief', title: 'Today\'s brief',
    description: 'Decisions waiting for "what happened?", the lenses helping or misleading the user, forecast calibration, and an idea of the day.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: 'ubermind_decisions', title: 'List decisions',
    description: 'Recent decisions with their status; due_only lists those waiting for an outcome.',
    inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 50 }, due_only: { type: 'boolean' } }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false } },
  { name: 'ubermind_obsidian', title: 'Decision as an Obsidian note',
    description: 'Markdown for one decision (or the 20 most recent), ready to paste or share into the user\'s Obsidian vault.',
    inputSchema: { type: 'object', properties: { decision_id: str('D-… id; omit for recent decisions.', 40) }, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false } }
];

/** Markdown for Obsidian: one note per decision, links to vault notes by code. */
export function decisionMarkdown(d) {
  const L = ['---', `id: ${d.id}`, `asked: ${d.createdAt.slice(0, 10)}`, `follow_up: ${d.followUpAt.slice(0, 10)}`, `status: ${d.outcome ? d.outcome.result : 'open'}`, 'tags: [ubermind/decision]', '---', '',
    `# ${d.question.slice(0, 120).replace(/\n/g, ' ')}`, '', `- Situations: ${d.situations.join(' + ') || '—'}`, `- Lenses: ${d.lenses.join(' ')}`, `- Counter: ${(d.counter || []).join(' ') || '—'}`, `- Founder ideas: ${d.ideas.join(' ') || '—'}`];
  if (d.answer) L.push(`- Answer: ${d.answer.model || 'unknown'} · audit ${d.answer.pass ? 'PASS' : 'FAIL'} ${d.answer.score ?? ''}`, '', '> ' + String(d.answer.excerpt || '').split('\n').join('\n> '));
  L.push('', '## Forecast', d.expect ? `${d.expect.result} at ${Math.round(d.expect.p * 100)} % (${d.expect.at.slice(0, 10)})` : '(none yet)');
  L.push('', '## What happened', d.outcome ? `**${d.outcome.result}** (${d.outcome.at.slice(0, 10)})${d.outcome.note ? `: ${d.outcome.note}` : ''}\n- Helped: ${d.outcome.helped.join(' ') || '—'}\n- Misled: ${d.outcome.misled.join(' ') || '—'}` : '(not yet)');
  return L.join('\n');
}

function mirror(ledger, dir) {
  if (!dir) return;
  const safe = s => String(s).replace(/[\\/:*?"<>|#^[\]\n\r]+/g, ' ').trim().slice(0, 60);
  mkdirSync(join(dir, 'Decisions'), { recursive: true }); mkdirSync(join(dir, 'Notes'), { recursive: true });
  for (const d of ledger.decisions) writeFileSync(join(dir, 'Decisions', `${d.createdAt.slice(0, 10)} ${d.id} ${safe(d.question)}.md`), `${decisionMarkdown(d)}\n`);
  for (const n of ledger.notes.filter(x => !String(x.source).startsWith('import:'))) writeFileSync(join(dir, 'Notes', `${n.createdAt.slice(0, 10)} ${n.id}.md`), `---\nid: ${n.id}\ntags: [ubermind/note${n.tags.map(t => `, ${t}`).join('')}]\n---\n\n${n.text}\n\nLinks (lexical): ${n.links.map(x => x.id).join(' ') || '—'}\n`);
}

/** The tool implementations, over an injectable library/ledger store (tests use temp files). */
export function makeTools({ lib = null, ledgerPath, routesDir = join(HOME, 'state', 'mcp-routes'), obsidianDir = process.env.UBERMIND_OBSIDIAN_DIR || '', now = () => Date.now() } = {}) {
  let L_ = lib; const library = () => (L_ ||= loadLibrary());
  const load = () => loadLedger(ledgerPath); const save = L => { saveLedger(L, ledgerPath); try { mirror(L, obsidianDir); } catch { /* the ledger is saved; the mirror is a convenience */ } };
  const routeFile = id => join(routesDir, `${String(id).replace(/[^\w-]/g, '')}.json`);
  const text = t => ({ content: [{ type: 'text', text: t }] });
  const fail = t => ({ content: [{ type: 'text', text: t }], isError: true });
  const need = (L, id) => findDecision(L, id) || null;
  const nodeById = id => library().brain.nodes.find(n => n.id === String(id).trim().toUpperCase().replace(/^PG(\d+)[·.:](\d+)$/, 'PG$1·$2')) || library().brain.nodes.find(n => n.id === String(id).trim());
  return {
    ubermind_route({ question }) {
      const q = String(question || '').trim(); if (!q) return fail('question is empty');
      const route = routeQuestion(q, library()); const L = load();
      const d = createDecision(L, { question: q, route, source: 'mcp', now: now() }); const h = historyForRoute(L, route);
      mkdirSync(routesDir, { recursive: true }); writeFileSync(routeFile(d.id), JSON.stringify(route)); save(L);
      return text([buildProtocol(route), h.lines.length ? `\n${h.lines.join('\n')}` : '', `\nDecision record: ${d.id}. After answering, call ubermind_audit with decision_id "${d.id}" and your full answer. Then ask the user, in one line, for their own forecast (better / as-expected / worse, and how sure) and record it with ubermind_forecast.`].join('\n'));
    },
    ubermind_audit({ decision_id, answer }) {
      if (!existsSync(routeFile(decision_id))) return fail(`no routed decision ${decision_id}: call ubermind_route first`);
      const route = JSON.parse(readFileSync(routeFile(decision_id), 'utf8')); const report = auditWithLibrary(String(answer || ''), route, library());
      const L = load(); if (recordAnswer(L, decision_id, { answer, audit: report, model: 'mcp-client', now: now() })) save(L);
      return text(report.pass ? `PASS (${report.score}/100). Recorded on ${decision_id}.` : `FAIL (${report.score}/100). Revise once, then audit again:\n${repairInstruction(report)}`);
    },
    ubermind_search({ query, limit = 6 }) {
      const lib2 = library(); const heard = hear(String(query || '')); const r = retrieve(lib2.router, heard.text, { cards: 4, ideas: 4, greene: 2, omega46: 1 });
      const ps = searchPassages(lib2, heard.text, Math.min(12, limit));
      const out = [];
      for (const c of r.cards.filter(x => x.score >= 0.05)) { const n = nodeById(`C${String(c.id.split('-').pop()).padStart(2, '0')}`); if (n) out.push(`[${n.id}] ${n.title} — ${n.method}`); }
      for (const i of r.ideas.filter(x => x.score >= 0.06)) { const n = nodeById(`FM${i.id.split('-').pop()}`); if (n) out.push(`[${n.id}] ${n.title} — ${n.text.slice(0, 300)}`); }
      for (const p of ps) out.push(`- ${p.work}: "${p.text}" (${p.ref})`);
      return text(out.length ? out.join('\n') : 'Nothing matched. Try other concept words.');
    },
    ubermind_get({ id }) {
      const n = nodeById(id); if (!n) return fail(`no record ${id}`);
      const f = [`[${n.id}] ${n.title}`, n.sub, n.founder && `Founder text (exact): ${n.founder}`, n.method && `Method: ${n.method}`, n.falsifier && `Falsifier: ${n.falsifier}`, n.text && `Text (exact): ${n.text}`, n.status && `Book status: ${n.status}`, n.ref && `Source: ${n.ref}`].filter(Boolean);
      if (n.id === 'FM0625' || n.id === 'FM0683') f.push('Note: FM0625 and FM0683 share a title but are different ideas.');
      return text(f.join('\n'));
    },
    ubermind_forecast({ decision_id, result, confidence }) {
      const L = load(); try { const d = setExpectation(L, decision_id, { result, confidence, now: now() }); if (!d) return fail(`no decision ${decision_id}`); save(L); return text(`${d.id} forecast: ${d.expect.result} at ${Math.round(d.expect.p * 100)} %.`); } catch (e) { return fail(e.message); }
    },
    ubermind_outcome({ decision_id, result, helped = [], misled = [], note = '', rating = null }) {
      const L = load(); const d0 = need(L, decision_id); if (!d0) return fail(`no decision ${decision_id}`);
      const allowed = new Set([...d0.lenses, ...(d0.counter || [])]); const bad = [...helped, ...misled].filter(c => !allowed.has(c));
      if (bad.length) return fail(`not lenses of ${decision_id}: ${bad.join(' ')}. Its lenses: ${[...allowed].join(' ')}`);
      const d = recordOutcome(L, decision_id, { result, helped, misled, note, rating, now: now() }); save(L);
      const c = calibrationText(calibration(L));
      return text(`${d.id} outcome: ${d.outcome.result}. It now counts as evidence on similar questions.${c ? `\n${c}` : ''}`);
    },
    ubermind_note({ text: t, tags = [] }) {
      const L = load(); const n = addNote(L, { text: t, tags, links: linkText(String(t || '')), source: 'mcp', now: now() }); if (!n) return fail('note is empty');
      save(L); return text(`${n.id} saved${n.links.length ? ` · linked (shared vocabulary) to ${n.links.map(x => x.id).join(' ')}` : ''}.`);
    },
    ubermind_brief() { return text(briefText(dailyBrief(load(), { now: now(), pickIdea: pickIdeaFromVault }))); },
    ubermind_decisions({ limit = 15, due_only = false } = {}) {
      const L = load(); const list = due_only ? dueFollowUps(L, now()) : L.decisions.slice(-limit).reverse();
      return text(list.slice(0, limit).map(d => `${d.id} · ${d.createdAt.slice(0, 10)} · ${d.outcome ? d.outcome.result : d.answer ? `audit ${d.answer.pass ? 'PASS' : 'FAIL'}` : 'open'}${d.expect ? ` · forecast ${d.expect.result} ${Math.round(d.expect.p * 100)}%` : ''} · ${d.question.slice(0, 120)}\n   lenses: ${d.lenses.join(' ')}`).join('\n') || (due_only ? 'No follow-ups due.' : 'No decisions yet.'));
    },
    ubermind_obsidian({ decision_id } = {}) {
      const L = load(); if (decision_id) { const d = need(L, decision_id); return d ? text(decisionMarkdown(d)) : fail(`no decision ${decision_id}`); }
      return text(L.decisions.slice(-20).reverse().map(decisionMarkdown).join('\n\n---\n\n') || 'No decisions yet.');
    }
  };
}

const rpcResult = (id, result) => ({ jsonrpc: '2.0', id, result });
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

/** One JSON-RPC message -> response object, or null for notifications. */
export function handleRpc(msg, impl) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return rpcError(msg?.id, -32600, 'invalid request');
  const isNote = msg.id === undefined || msg.id === null;
  switch (msg.method) {
    case 'initialize': {
      const asked = msg.params?.protocolVersion; const v = SUPPORTED.includes(asked) ? asked : MCP_VERSION;
      return rpcResult(msg.id, { protocolVersion: v, capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'ubermind', title: 'UberMind', version: '1.0.0' },
        instructions: 'UberMind is the user\'s decision library: 52 doctrine cards, 890 founder ideas, Greene topics, EQ lenses and 109 books. For any real decision call ubermind_route first and follow its protocol; then ubermind_audit. Record forecasts, outcomes and notes only with the user\'s own words. The user decides.' });
    }
    case 'notifications/initialized': case 'notifications/cancelled': return null;
    case 'ping': return rpcResult(msg.id, {});
    case 'tools/list': return rpcResult(msg.id, { tools: TOOLS });
    case 'tools/call': {
      const name = msg.params?.name; const fn = impl[name];
      if (!fn) return rpcError(msg.id, -32602, `unknown tool ${name}`);
      try { return rpcResult(msg.id, fn(msg.params?.arguments || {})); } catch (e) { return rpcResult(msg.id, { content: [{ type: 'text', text: `UberMind error: ${e.message}` }], isError: true }); }
    }
    default: return isNote ? null : rpcError(msg.id, -32601, `method not found: ${msg.method}`);
  }
}

const sameSecret = (a, b) => { const x = Buffer.from(String(a ?? '')); const y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };

export function makeMcpServer({ token, impl }) {
  if (!token || String(token).length < 24) throw new Error('UBERMIND_MCP_TOKEN must be at least 24 characters');
  return createServer((req, res) => {
    const url = new URL(req.url, 'http://x'); const send = (status, body, headers = {}) => { res.writeHead(status, { 'Cache-Control': 'no-store', ...headers }); res.end(body); };
    if (url.pathname === '/health') return send(200, 'ok', { 'Content-Type': 'text/plain' });
    const m = url.pathname.match(/^\/mcp\/([^/]+)\/?$/); const bearer = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!m && url.pathname !== '/mcp') return send(404, 'not found');
    if (!sameSecret(m ? decodeURIComponent(m[1]) : bearer, token)) return send(401, 'unauthorized');
    if (req.method === 'GET' || req.method === 'DELETE') return send(405, '', { Allow: 'POST' });
    if (req.method !== 'POST') return send(405, '', { Allow: 'POST' });
    const chunks = []; let size = 0; let over = false;
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { over = true; req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (over) return send(413, 'too large');
      let msg; try { msg = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return send(400, JSON.stringify(rpcError(null, -32700, 'parse error')), { 'Content-Type': 'application/json' }); }
      const out = Array.isArray(msg) ? msg.map(x => handleRpc(x, impl)).filter(Boolean) : handleRpc(msg, impl);
      if (out === null || (Array.isArray(out) && !out.length)) return send(202, '');
      send(200, JSON.stringify(out), { 'Content-Type': 'application/json' });
    });
    req.on('error', () => {});
  });
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const a = process.argv.slice(2); const opt = n => (a.includes(`--${n}`) ? a[a.indexOf(`--${n}`) + 1] : undefined);
  const token = process.env.UBERMIND_MCP_TOKEN; const port = Number(opt('port') || process.env.PORT || 8787); const host = opt('host') || '0.0.0.0';
  let server; try { server = makeMcpServer({ token, impl: makeTools({ ledgerPath: process.env.UBERMIND_LIVING || join(HOME, 'living.json') }) }); } catch (e) { console.error(e.message); process.exit(1); }
  server.listen(port, host, () => console.log(`UberMind connector listening on ${host}:${port}. Connector URL: https://<your host>/mcp/<UBERMIND_MCP_TOKEN> (keep it private).`));
}
