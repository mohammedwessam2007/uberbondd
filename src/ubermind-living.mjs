// UberMind living ledger: decisions -> answers -> audits -> real outcomes -> learning.
// Pure functions over a plain JSON ledger, shared verbatim by Claude Code (Node), the
// Noetic page and the phone (export-stripped). No I/O here; callers load and save.
//
// Ledger: { version, decisions: [Decision], notes: [Note], meta: { lastReminderDay } }
// Learning is derived from outcomes every time; it is never stored, so it cannot drift.

export const LIVING_VERSION = 'uberbond.ubermind-living.v1';
export const FOLLOW_UP_DAYS = 21;
export const RESULTS = Object.freeze(['better', 'as-expected', 'worse', 'unknown']);

const DAY = 86400000;
const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
const iso = t => new Date(t).toISOString();
const clip = (s, n) => { s = String(s ?? ''); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

export function emptyLedger() { return { version: LIVING_VERSION, decisions: [], notes: [], meta: {} }; }

/** Accepts anything parsed from disk or an import file; returns a valid ledger without throwing. */
export function normalizeLedger(x) {
  const l = emptyLedger();
  if (!x || typeof x !== 'object') return l;
  l.decisions = (Array.isArray(x.decisions) ? x.decisions : []).filter(d => d && typeof d.id === 'string' && typeof d.question === 'string');
  l.notes = (Array.isArray(x.notes) ? x.notes : []).filter(n => n && typeof n.id === 'string' && typeof n.text === 'string');
  l.meta = x.meta && typeof x.meta === 'object' ? { ...x.meta } : {};
  return l;
}

/** A routed question becomes a decision record (what UberMind selected, not what was applied). */
export function createDecision(ledger, { question, route, source = 'unknown', now = Date.now(), followUpDays = FOLLOW_UP_DAYS }) {
  const q = String(question ?? '').trim(); if (!q) return null;
  const d = {
    id: `D-${fnv(`${q}|${now}`)}`, question: clip(q, 4000), source, createdAt: iso(now), updatedAt: iso(now),
    followUpAt: iso(now + followUpDays * DAY),
    situations: (route?.situations || []).map(s => s.name),
    lenses: (route?.primary || []).map(p => p.code),
    counter: (route?.counter || []).map(c => c.code),
    ideas: (route?.ideas || []).map(i => i.id),
    passages: (route?.passages || []).map(p => p.ref).filter(Boolean),
    answer: null, outcome: null
  };
  ledger.decisions.push(d);
  return d;
}

export const findDecision = (ledger, id) => ledger.decisions.find(d => d.id === id || d.id === `D-${id}`) || null;

/** Stores the answer's audit, an excerpt and a hash; the full answer stays where it was written. */
export function recordAnswer(ledger, id, { answer, audit, model = null, now = Date.now() }) {
  const d = findDecision(ledger, id); if (!d) return null;
  const text = String(answer ?? '');
  d.answer = { at: iso(now), model, hash: fnv(text), chars: text.length, excerpt: clip(text, 600), pass: !!audit?.pass, score: audit?.score ?? null, problems: (audit?.problems || audit?.findings || []).length };
  d.updatedAt = iso(now);
  return d;
}

/** What actually happened, in the founder's words. helped/misled are lens codes. */
export function recordOutcome(ledger, id, { result, rating = null, helped = [], misled = [], note = '', now = Date.now() }) {
  const d = findDecision(ledger, id); if (!d) return null;
  if (!RESULTS.includes(result)) throw new Error(`result must be one of ${RESULTS.join(', ')}`);
  const codes = list => [...new Set((list || []).map(c => String(c).trim().toUpperCase()).filter(Boolean))];
  const r = rating == null || rating === '' ? null : Math.max(1, Math.min(5, Math.round(Number(rating))));
  d.outcome = { at: iso(now), result, rating: Number.isFinite(r) ? r : null, helped: codes(helped), misled: codes(misled), note: clip(note, 4000) };
  d.updatedAt = iso(now);
  return d;
}

/** Postpones a follow-up (the decision has not played out yet). */
export function snooze(ledger, id, days = 7, now = Date.now()) {
  const d = findDecision(ledger, id); if (!d) return null;
  d.followUpAt = iso(now + days * DAY); d.updatedAt = iso(now); return d;
}

export function addNote(ledger, { text, tags = [], links = [], source = 'unknown', now = Date.now() }) {
  const t = String(text ?? '').trim(); if (!t) return null;
  const n = { id: `N-${fnv(`${t}|${now}`)}`, text: clip(t, 8000), tags: [...new Set(tags.map(String))], links: links.slice(0, 12), source, createdAt: iso(now), updatedAt: iso(now) };
  ledger.notes.push(n);
  return n;
}

export const dueFollowUps = (ledger, now = Date.now()) => ledger.decisions.filter(d => !d.outcome && Date.parse(d.followUpAt) <= now).sort((a, b) => Date.parse(a.followUpAt) - Date.parse(b.followUpAt));

/**
 * What the founder's own outcomes say about each lens. Beta(1,1) prior: one helped and one
 * misled cancel out; evidence counts only from recorded outcomes. `lift` in [-1, 1] is
 * shrunk toward 0 until 5 outcomes exist, so two lucky results cannot dominate.
 */
export function learnedLenses(ledger) {
  const stats = new Map();
  const get = c => { if (!stats.has(c)) stats.set(c, { code: c, helped: 0, misled: 0, selected: 0, outcomes: 0, better: 0, worse: 0 }); return stats.get(c); };
  for (const d of ledger.decisions) {
    for (const c of d.lenses || []) get(c).selected += 1;
    if (!d.outcome) continue;
    for (const c of d.lenses || []) { const s = get(c); s.outcomes += 1; if (d.outcome.result === 'better') s.better += 1; if (d.outcome.result === 'worse') s.worse += 1; }
    for (const c of d.outcome.helped) get(c).helped += 1;
    for (const c of d.outcome.misled) get(c).misled += 1;
  }
  return [...stats.values()].map(s => {
    const n = s.helped + s.misled; const mean = (1 + s.helped) / (2 + n);
    return { ...s, evidence: n, mean: Number(mean.toFixed(3)), lift: Number(((mean - 0.5) * 2 * Math.min(1, n / 5)).toFixed(3)) };
  }).sort((a, b) => b.lift - a.lift || b.evidence - a.evidence || (a.code < b.code ? -1 : 1));
}

/**
 * The founder's history for this route, as text the answering AI must weigh. It never
 * reorders routing silently: it states the evidence and lets the answer engage it.
 */
export function historyForRoute(ledger, route, { max = 6 } = {}) {
  const learned = new Map(learnedLenses(ledger).map(s => [s.code, s]));
  const routed = (route?.primary || []).map(p => learned.get(p.code)).filter(s => s && s.evidence > 0);
  const elsewhere = [...learned.values()].filter(s => s.evidence >= 3 && s.lift >= 0.3 && !(route?.primary || []).some(p => p.code === s.code));
  const sit = new Set((route?.situations || []).map(s => s.name));
  const similar = ledger.decisions.filter(d => d.outcome && d.situations.some(s => sit.has(s) && !/^General/.test(s))).slice(-3);
  if (!routed.length && !elsewhere.length && !similar.length) return { lines: [], routed, elsewhere, similar };
  const fmt = s => `${s.code}: helped ${s.helped}, misled ${s.misled} (lift ${s.lift >= 0 ? '+' : ''}${s.lift})`;
  const lines = ['YOUR HISTORY (from outcomes you recorded; evidence, not a rule):'];
  if (routed.length) lines.push(`- Routed lenses with a track record: ${routed.slice(0, max).map(fmt).join('; ')}.`);
  if (elsewhere.length) lines.push(`- Lenses that repeatedly helped you but were not routed this time (consider them in Lens selection): ${elsewhere.slice(0, 3).map(fmt).join('; ')}.`);
  for (const d of similar) lines.push(`- Similar past decision ${d.id} (${d.situations.join(' + ')}): "${clip(d.question, 120)}" → ${d.outcome.result}${d.outcome.note ? `: ${clip(d.outcome.note, 160)}` : ''}`);
  const cal = calibration(ledger); if (cal.n >= 3) lines.push(`- ${calibrationText(cal)}.`);
  return { lines, routed, elsewhere, similar };
}

/** Union of two ledgers by id; the record updated last wins. Used to sync phone, browser and Claude Code. */
export function mergeLedgers(a, b) {
  const A = normalizeLedger(a); const B = normalizeLedger(b); const out = emptyLedger();
  const merge = (x, y) => { const m = new Map(); for (const r of [...x, ...y]) { const prev = m.get(r.id); if (!prev || Date.parse(r.updatedAt || r.createdAt) > Date.parse(prev.updatedAt || prev.createdAt)) m.set(r.id, r); } return [...m.values()].sort((p, q) => Date.parse(p.createdAt) - Date.parse(q.createdAt)); };
  out.decisions = merge(A.decisions, B.decisions); out.notes = merge(A.notes, B.notes);
  out.meta = { ...A.meta, ...B.meta };
  return out;
}


const normBody = t => String(t ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * Imports the founder's own words from chat exports and note folders (see chat-export-parsers.mjs)
 * as notes. Deterministic ids, so importing the same export on two devices merges cleanly;
 * duplicates by text are skipped; very short messages ("ok thanks") are not thoughts.
 */
export function importThoughts(ledger, utterances, { link = null, minChars = 40, max = 20000, now = Date.now() } = {}) {
  const have = new Set(ledger.notes.map(n => n.hash || fnv(normBody(n.text))));
  const r = { added: 0, duplicates: 0, tooShort: 0, overLimit: 0, bySource: {} };
  for (const u of utterances || []) {
    const body = String(u?.body ?? '').trim();
    if (body.length < minChars) { r.tooShort += 1; continue; }
    const hash = fnv(normBody(body));
    if (have.has(hash)) { r.duplicates += 1; continue; }
    if (r.added >= max) { r.overLimit += 1; continue; }
    have.add(hash);
    const at = Number.isFinite(Date.parse(u.occurredAt)) ? u.occurredAt : iso(now);
    ledger.notes.push({
      id: `N-${fnv(`import|${hash}`)}`, hash, text: clip(body, 8000), title: u.title ? clip(u.title, 160) : null,
      tags: [...new Set([u.source || 'import', ...(u.tags || []).map(String)])].slice(0, 12), links: link ? link(body).slice(0, 12) : [],
      source: `import:${u.source || 'unknown'}`, createdAt: at, updatedAt: at
    });
    r.added += 1; r.bySource[u.source || 'unknown'] = (r.bySource[u.source || 'unknown'] || 0) + 1;
  }
  ledger.notes.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  return r;
}

/** The founder's own forecast for a decision, made before the outcome: which result, how sure (50–100 %). */
export function setExpectation(ledger, id, { result, confidence, now = Date.now() }) {
  const d = findDecision(ledger, id); if (!d) return null;
  if (!RESULTS.includes(result) || result === 'unknown') throw new Error(`expected result must be one of ${RESULTS.filter(x => x !== 'unknown').join(', ')}`);
  let c = Number(confidence); if (!Number.isFinite(c)) throw new Error('confidence must be a number');
  if (c > 1) c /= 100; c = Math.min(1, Math.max(0.34, c));
  if (d.outcome) throw new Error('outcome already recorded: a forecast made afterwards would not be a forecast');
  d.expect = { result, p: Number(c.toFixed(2)), at: iso(now) }; d.updatedAt = iso(now);
  return d;
}

/**
 * How well the founder's own forecasts match what happened (Brier score; lower is better,
 * 0.25 = coin-flip guessing at 50 %). Only decisions with a forecast and a known outcome count.
 */
export function calibration(ledger) {
  const scored = ledger.decisions.filter(d => d.expect && d.outcome && d.outcome.result !== 'unknown').map(d => ({ p: d.expect.p, hit: d.outcome.result === d.expect.result ? 1 : 0 }));
  const n = scored.length;
  if (!n) return { n: 0, brier: null, meanConfidence: null, hitRate: null, verdict: 'no-data', pending: ledger.decisions.filter(d => d.expect && !d.outcome).length };
  const mean = f => scored.reduce((a, x) => a + f(x), 0) / n;
  const brier = mean(x => (x.p - x.hit) ** 2), meanConfidence = mean(x => x.p), hitRate = mean(x => x.hit);
  const gap = meanConfidence - hitRate;
  const verdict = n < 5 ? 'too-few' : gap > 0.1 ? 'overconfident' : gap < -0.1 ? 'underconfident' : 'calibrated';
  return { n, brier: Number(brier.toFixed(3)), meanConfidence: Number(meanConfidence.toFixed(2)), hitRate: Number(hitRate.toFixed(2)), verdict, pending: ledger.decisions.filter(d => d.expect && !d.outcome).length };
}

export const calibrationText = c => (c.n
  ? `Your forecasts: ${c.n} scored · you were ${Math.round(c.meanConfidence * 100)} % sure on average and right ${Math.round(c.hitRate * 100)} % of the time · Brier ${c.brier} (0 perfect, 0.25 coin-flip) · ${{ 'too-few': 'too few to judge yet (5+)', overconfident: 'overconfident: widen your ranges', underconfident: 'underconfident: you know more than you think', calibrated: 'well calibrated' }[c.verdict]}`
  : c.pending ? `Your forecasts: ${c.pending} waiting for outcomes.` : '');

/**
 * Daily brief. `pickIdea(seedTerms, dayKey)` is supplied by the caller (it knows the library);
 * it returns { id, title, text } or null. Deterministic per day.
 */
export function dailyBrief(ledger, { now = Date.now(), pickIdea = null } = {}) {
  const day = iso(now).slice(0, 10);
  const due = dueFollowUps(ledger, now);
  const recent = ledger.decisions.filter(d => now - Date.parse(d.createdAt) < 14 * DAY);
  const learned = learnedLenses(ledger).filter(s => s.evidence > 0);
  const terms = [...recent.map(d => d.question), ...ledger.notes.slice(-5).map(n => n.text)].join(' ');
  const idea = pickIdea ? pickIdea(terms, day) : null;
  const withOutcome = ledger.decisions.filter(d => d.outcome);
  const better = withOutcome.filter(d => d.outcome.result === 'better').length;
  return {
    day, due: due.map(d => ({ id: d.id, question: clip(d.question, 160), askedOn: d.createdAt.slice(0, 10), lenses: d.lenses.slice(0, 8) })),
    idea, topLenses: learned.slice(0, 3), weakLenses: learned.filter(s => s.lift < 0).slice(-3).reverse(),
    stats: { decisions: ledger.decisions.length, withOutcome: withOutcome.length, better, notes: ledger.notes.length, recent: recent.length },
    calibration: calibration(ledger)
  };
}

export function briefText(b) {
  const L = [`UberMind brief · ${b.day}`, `${b.stats.decisions} decisions · ${b.stats.withOutcome} with outcomes (${b.stats.better} better) · ${b.stats.notes} notes`];
  if (b.due.length) { L.push('', `Follow-ups due (${b.due.length}): what actually happened?`); for (const d of b.due.slice(0, 5)) L.push(`- ${d.id} (asked ${d.askedOn}): ${d.question}`); }
  if (b.topLenses.length) L.push('', `Helping you most: ${b.topLenses.map(s => `${s.code} (+${s.lift}, ${s.evidence} outcomes)`).join(', ')}`);
  if (b.weakLenses.length) L.push(`Misleading you so far: ${b.weakLenses.map(s => `${s.code} (${s.lift})`).join(', ')}`);
  const cal = b.calibration ? calibrationText(b.calibration) : ''; if (cal) L.push('', cal);
  if (b.idea) L.push('', `Idea of the day: ${b.idea.id} ${b.idea.title}`, clip(b.idea.text, 420));
  if (!b.stats.decisions) L.push('', 'Nothing recorded yet. Ask a real question with um: in Claude Code, or in Reason mode, and it starts learning.');
  return L.join('\n');
}

/** Deterministic day-seeded pick, weighted toward ideas that share vocabulary with recent life. */
export function seededPick(items, scoreFn, dayKey) {
  if (!items.length) return null;
  const seed = parseInt(fnv(dayKey), 36);
  const scored = items.map((it, i) => [it, scoreFn(it), (Math.imul(seed ^ (i * 2654435761), 1597334677) >>> 0) / 4294967296]);
  const top = scored.filter(s => s[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 12);
  const pool = top.length ? top : scored;
  return pool.reduce((best, s) => (s[2] > best[2] ? s : best))[0];
}

/** Answer-engine prompt: the protocol plus the founder's history; the auditor checks the reply. */
export function answerMessages(protocol, history) {
  return [
    { role: 'system', content: 'You answer through the UberMind protocol exactly. Follow every PART in order. Quote only the exact library text given. Answer in the language the user wrote in.' },
    { role: 'user', content: [protocol, history?.lines?.length ? `\n${history.lines.join('\n')}` : ''].join('') }
  ];
}
