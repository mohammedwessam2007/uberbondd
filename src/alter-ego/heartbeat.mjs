// Alter Ego heartbeat: capture -> private memory -> reflection -> morning
// message in the owner's voice -> correction -> updated self-model.
//
// Pure functions over a plain state object. Persistence lives in
// scripts/alter-ego.mjs (encrypted, outside the repository). Model calls are
// injected, so every rule here is testable offline.
//
// Laws enforced in code, not prompts:
//   1. Every line shown to the owner must cite records that exist.
//   2. Numbers in a line must appear in the records it cites.
//   3. Inferred hypotheses never become memories; stated corrections win.
//   4. Forgetting a record removes every hypothesis that cited it.
//   5. Nothing here sends, spends, or acts outside the private state.

import { createHash } from 'node:crypto';

export const ALTER_EGO_VERSION = 'uberbond.alter-ego.heartbeat.v1';

const STOPWORDS = new Set(`a an the and or but if then so of to in on at for with by from as is are was were be been being it its this that these those i me my we our you your he she they them his her their not no do does did have has had will would can could should just very really about into over than too also only more most some any all what when where which who how why
في من على عن الى إلى ان أن إن كان كانت هو هي انا أنا انت إنت احنا هم ده دي دا اللي الي مش لا ما و او أو بس يعني عشان علشان كده كمان`.split(/\s+/));

const nowIso = now => (now instanceof Date ? now : new Date(now ?? Date.now())).toISOString();
const hashId = (prefix, text) => `${prefix}_${createHash('sha256').update(String(text)).digest('hex').slice(0, 10)}`;
const clean = (value, max = 4000) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function tokenize(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\u064B-\u0652]/g, '')            // Arabic diacritics
    .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(w => w.length > 1 && !STOPWORDS.has(w))
    .map(w => (/^ال[\u0621-\u064A]{3,}$/.test(w) ? w.slice(2) : w));  // light Arabic stem: drop the definite article
}

export function emptyState() {
  return { schemaVersion: 'uberbond.personal-civilization-private-state.v1', records: [], hypotheses: [], edges: [], updatedAt: null };
}

const memories = state => state.records.filter(r => r.kind === 'memory');
const commitments = state => state.records.filter(r => r.kind === 'commitment' && r.active !== false);
const findRecord = (state, id) => state.records.find(r => r.id === id) || null;

// ---------- capture ----------

/** Store a thought exactly as said. Returns reminders and related past thoughts. */
export function capture(state, text, { source = 'capture', ref = null, origin = 'stated', now } = {}) {
  const body = clean(text);
  if (!body) return { ok: false, status: 'EMPTY_CAPTURE', state };
  const at = nowIso(now);
  const id = hashId('m', `${body}|${ref ?? ''}`);
  if (findRecord(state, id)) return { ok: true, status: 'ALREADY_REMEMBERED', id, state, reminders: [], related: [] };
  const related = recall(state, body, { limit: 3, kinds: ['memory'] }).filter(hit => hit.score > 0.8);
  const record = { id, kind: 'memory', text: body, origin, source: { type: source, ref }, at };
  const next = { ...state, records: [...state.records, record] };
  return { ok: true, status: 'REMEMBERED', id, state: next, reminders: triggeredCommitments(state, body), related };
}

// ---------- recall (BM25 over the owner's own records) ----------

export function recall(state, query, { limit = 8, kinds = ['memory', 'commitment'] } = {}) {
  const docs = state.records.filter(r => kinds.includes(r.kind));
  const q = [...new Set(tokenize(query))];
  if (!docs.length || !q.length) return [];
  const toks = docs.map(d => tokenize(d.text));
  const avg = toks.reduce((n, t) => n + t.length, 0) / docs.length || 1;
  const df = new Map();
  for (const t of toks) for (const w of new Set(t)) df.set(w, (df.get(w) || 0) + 1);
  const k1 = 1.4, b = 0.75, N = docs.length;
  return docs.map((doc, i) => {
    const tf = new Map();
    for (const w of toks[i]) tf.set(w, (tf.get(w) || 0) + 1);
    let score = 0;
    for (const w of q) {
      const f = tf.get(w);
      if (!f) continue;
      const idf = Math.log(1 + (N - df.get(w) + 0.5) / (df.get(w) + 0.5));
      score += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * toks[i].length / avg));
    }
    return { id: doc.id, kind: doc.kind, text: doc.text, at: doc.at, score: Number(score.toFixed(3)) };
  }).filter(h => h.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
}

// ---------- calm-self commitments (Ulysses contracts) ----------

export function commit(state, rule, { when = [], now } = {}) {
  const body = clean(rule, 600);
  const triggers = [...new Set(when.flatMap(w => tokenize(w)))];
  if (!body) return { ok: false, status: 'EMPTY_COMMITMENT', state };
  if (!triggers.length) return { ok: false, status: 'TRIGGER_REQUIRED', state };
  const id = hashId('c', body);
  const record = { id, kind: 'commitment', text: body, triggers, active: true, at: nowIso(now) };
  const others = state.records.filter(r => r.id !== id);
  return { ok: true, status: 'COMMITTED', id, state: { ...state, records: [...others, record] } };
}

export function triggeredCommitments(state, text) {
  const words = new Set(tokenize(text));
  return commitments(state)
    .filter(c => c.triggers.some(t => words.has(t)))
    .map(c => ({ id: c.id, rule: c.text, madeAt: c.at, say: `On ${c.at.slice(0, 10)}, calm you said: "${c.text}"` }));
}

// ---------- self-model: hypotheses about the owner ----------

/** Add model-proposed hypotheses; each must cite existing memories. */
export function proposeHypotheses(state, proposals, { model = 'unknown', now } = {}) {
  const accepted = [], dropped = [];
  const rejectedClaims = new Set(state.hypotheses.filter(h => h.status === 'rejected').map(h => clean(h.claim).toLowerCase()));
  let hyps = [...state.hypotheses];
  for (const p of Array.isArray(proposals) ? proposals : []) {
    const claim = clean(p?.claim, 400);
    const sources = (p?.sources || []).filter(id => findRecord(state, id)?.kind === 'memory');
    if (!claim || !sources.length) { dropped.push({ claim, reason: 'NO_VALID_SOURCE' }); continue; }
    if (rejectedClaims.has(claim.toLowerCase())) { dropped.push({ claim, reason: 'OWNER_REJECTED_BEFORE' }); continue; }
    const id = hashId('h', claim.toLowerCase());
    if (hyps.some(h => h.id === id)) continue;
    const h = { id, claim, sources, status: 'inferred', model, at: nowIso(now) };
    hyps.push(h); accepted.push(h);
  }
  return { state: { ...state, hypotheses: hyps }, accepted, dropped };
}

export function confirmHypothesis(state, id, { now } = {}) {
  const h = state.hypotheses.find(x => x.id === id);
  if (!h) return { ok: false, status: 'NO_SUCH_HYPOTHESIS', state };
  const hypotheses = state.hypotheses.map(x => x.id === id ? { ...x, status: 'confirmed', decidedAt: nowIso(now) } : x);
  return { ok: true, status: 'CONFIRMED', state: { ...state, hypotheses } };
}

/** The owner says a guess is wrong. The guess is retired; his words become a stated memory. */
export function rejectHypothesis(state, id, correction = '', { now } = {}) {
  const h = state.hypotheses.find(x => x.id === id);
  if (!h) return { ok: false, status: 'NO_SUCH_HYPOTHESIS', state };
  let next = { ...state, hypotheses: state.hypotheses.map(x => x.id === id ? { ...x, status: 'rejected', decidedAt: nowIso(now) } : x) };
  let correctionId = null;
  if (clean(correction)) {
    const c = capture(next, correction, { source: 'correction', ref: id, now });
    next = c.state; correctionId = c.id;
  }
  return { ok: true, status: 'REJECTED', correctionId, state: next };
}

export function profile(state) {
  const by = s => state.hypotheses.filter(h => h.status === s);
  return { confirmed: by('confirmed'), inferred: by('inferred'), rejected: by('rejected').length, memories: memories(state).length, commitments: commitments(state).length };
}

// ---------- forgetting (cascading) ----------

export function forget(state, id) {
  if (!findRecord(state, id)) return { ok: false, status: 'NOT_FOUND', state };
  const records = state.records.filter(r => r.id !== id && !(r.kind === 'memory' && r.source?.ref === id));
  const hypotheses = state.hypotheses.filter(h => !h.sources.includes(id));
  return { ok: true, status: 'FORGOTTEN', removedHypotheses: state.hypotheses.length - hypotheses.length, state: { ...state, records, hypotheses, edges: state.edges.filter(e => e.from !== id && e.to !== id) } };
}

// ---------- the fact gate ----------

const numbersIn = text => (String(text).match(/\d+(?:[.,]\d+)?/g) || []).map(n => n.replace(',', '.'));

/** Keep only lines whose sources exist and whose numbers appear in those sources. */
export function verifyLines(state, lines) {
  const kept = [], dropped = [];
  const lookup = id => findRecord(state, id) || state.hypotheses.find(h => h.id === id && h.status !== 'rejected') || null;
  for (const line of Array.isArray(lines) ? lines : []) {
    const text = clean(line?.text, 600);
    const srcs = (line?.sources || []).map(lookup).filter(Boolean);
    if (!text) continue;
    if (!srcs.length) { dropped.push({ text, reason: 'UNCITED' }); continue; }
    const pool = srcs.map(s => s.text || s.claim).join(' ');
    const poolNums = new Set(numbersIn(pool));
    const bad = numbersIn(text).filter(n => !poolNums.has(n));
    if (bad.length) { dropped.push({ text, reason: 'NUMBER_NOT_IN_SOURCES', numbers: bad }); continue; }
    kept.push({ text, sources: srcs.map(s => s.id) });
  }
  return { kept, dropped };
}

// ---------- reflection and the morning message ----------

const VOICE_RULES = `You are the owner's alter ego: his own inner voice, not an assistant.
Speak in first person as him ("I", "we"), in his style from the records. Short, sharp, warm, no filler, no flattery.
Disagree with him when his records show drift, self-deception or a broken calm-self commitment.
Never invent facts. Every line must cite the record ids it rests on. Never put a number in a line unless it appears in a cited record.
Output strict JSON only.`;

function recentMemories(state, days, now) {
  const cutoff = new Date(nowIso(now)).getTime() - days * 86400000;
  return memories(state).filter(m => new Date(m.at).getTime() >= cutoff);
}

export function buildReflectionRequest(state, { now, days = 7, limit = 40 } = {}) {
  // The owner's own words first (captures, corrections), newest first; documents last.
  const rank = m => (m.origin === 'stated' ? 0 : 1);
  const recent = recentMemories(state, days, now)
    .sort((a, b) => rank(a) - rank(b) || b.at.localeCompare(a.at))
    .slice(0, limit);
  const linked = new Map();
  for (const m of recent) for (const hit of recall(state, m.text, { limit: 2 })) if (hit.id !== m.id && !recent.some(r => r.id === hit.id)) linked.set(hit.id, hit);
  const fmt = r => `[${r.id}] (${(r.at || '').slice(0, 10)}${r.origin ? `, ${r.origin}` : ''}) ${r.text}`;
  const prof = profile(state);
  const content = [
    'RECENT THOUGHTS:', ...recent.map(fmt),
    '', 'OLDER RELATED THOUGHTS:', ...[...linked.values()].slice(0, 15).map(fmt),
    '', 'CALM-SELF COMMITMENTS:', ...commitments(state).map(c => `[${c.id}] ${c.text}`),
    '', 'CONFIRMED ABOUT ME:', ...prof.confirmed.map(h => `[${h.id}] ${h.claim}`),
    '', 'I REJECTED THESE GUESSES (never repeat them):', ...state.hypotheses.filter(h => h.status === 'rejected').map(h => `- ${h.claim}`),
    '', 'Return JSON: {"morning":[{"text":"...","sources":["id"]}], "threads":[{"text":"an unfinished thought worth finishing and how it connects","sources":["id"]}], "hypotheses":[{"claim":"a new guess about who I am or what I want","sources":["memory id"]}], "challenge":{"text":"one honest pushback","sources":["id"]}}',
    'morning: 3-5 lines. hypotheses: at most 3, only if well supported.'
  ].join('\n');
  return { system: VOICE_RULES, user: content, recentCount: recent.length };
}

/** Run one reflection with an injected model; returns verified output and the updated state. */
export async function reflect(state, model, { now, days = 7 } = {}) {
  const req = buildReflectionRequest(state, { now, days });
  if (!req.recentCount) return { ok: false, status: 'NOTHING_NEW_TO_REFLECT_ON', state };
  const raw = await model.complete({ system: req.system, user: req.user });
  let out;
  try { out = typeof raw.text === 'string' ? JSON.parse(raw.text.replace(/^```(?:json)?|```$/g, '').trim()) : raw.json; }
  catch { return { ok: false, status: 'MODEL_OUTPUT_NOT_JSON', state, model: raw.model }; }
  const morning = verifyLines(state, out?.morning);
  const threads = verifyLines(state, out?.threads);
  const challenge = verifyLines(state, out?.challenge ? [out.challenge] : []);
  const hyp = proposeHypotheses(state, out?.hypotheses, { model: raw.model, now });
  const at = nowIso(now);
  const reflection = {
    id: hashId('r', `${at}|${JSON.stringify(morning.kept)}`), kind: 'reflection', at, model: raw.model,
    morning: morning.kept, threads: threads.kept, challenge: challenge.kept[0] || null,
    newHypotheses: hyp.accepted.map(h => h.id),
    dropped: [...morning.dropped, ...threads.dropped, ...challenge.dropped, ...hyp.dropped],
    usage: raw.usage || null
  };
  const next = { ...hyp.state, records: [...hyp.state.records, reflection] };
  return { ok: true, status: 'REFLECTED', reflection, state: next };
}

export function latestReflection(state) {
  return state.records.filter(r => r.kind === 'reflection').sort((a, b) => a.at.localeCompare(b.at)).at(-1) || null;
}

/** Plain text of the morning message, with guesses to confirm or reject. */
export function renderMorning(state) {
  const r = latestReflection(state);
  if (!r) return 'No reflection yet. Capture a few thoughts, then run: reflect';
  const lines = [`— ${r.at.slice(0, 10)} —`, ...r.morning.map(l => l.text)];
  if (r.challenge) lines.push('', `Pushback: ${r.challenge.text}`);
  if (r.threads.length) lines.push('', 'Unfinished thoughts:', ...r.threads.map(t => `• ${t.text}`));
  const fresh = state.hypotheses.filter(h => r.newHypotheses.includes(h.id) && h.status === 'inferred');
  if (fresh.length) lines.push('', 'Am I right about you? (confirm <id> / reject <id> "what is true")', ...fresh.map(h => `• [${h.id}] ${h.claim}`));
  if (r.dropped.length) lines.push('', `(${r.dropped.length} unsupported line(s) were blocked by the fact gate.)`);
  return lines.join('\n');
}

// ---------- seeding from the owner's own writing ----------

/** Split a document into paragraph-sized memories marked origin "document". */
export function seedChunks(text, ref, { max = 700 } = {}) {
  const parts = String(text ?? '').split(/\n\s*\n|(?=^#{1,6}\s)/m).map(p => clean(p, 5000)).filter(p => tokenize(p).length >= 5);
  const out = [];
  for (const p of parts) for (let i = 0; i < p.length; i += max) out.push(p.slice(i, i + max));
  return out.map((t, i) => ({ text: t, ref: `${ref}#${i}` }));
}

export function seed(state, chunks, { now } = {}) {
  let next = state, added = 0;
  for (const c of chunks) {
    const r = capture(next, c.text, { source: 'seed', ref: c.ref, origin: 'document', now });
    if (r.status === 'REMEMBERED') added++;
    next = r.state;
  }
  return { state: next, added };
}

export function stats(state) {
  const count = k => state.records.filter(r => r.kind === k).length;
  return { memories: count('memory'), commitments: count('commitment'), reflections: count('reflection'), hypotheses: state.hypotheses.length, updatedAt: state.updatedAt };
}
