// UberMind executor: makes an AI *apply* the doctrines, not just see them.
//
//   route   -> which situation is this, which lenses must be applied in depth,
//              which counter-lenses must be weighed, and the full 133-lens sweep
//   protocol-> the exact answer contract the AI must follow
//   audit   -> deterministic check of the AI's answer against that contract:
//              every lens given a verdict, primary lenses really applied with
//              their falsifier run, counter-lens weighed, decision stated, and
//              every quotation verified against the library (fabricated
//              quotes are flagged).
//
// No imports and no I/O on purpose: the same file is inlined into the UberMind
// Brain page, so the browser and the Claude Code hooks run identical logic.

export const EXECUTOR_VERSION = 'uberbond.ubermind-executor.v2';

/**
 * Situation archetypes: everyday triggers -> the doctrines (card numbers),
 * Greene topic slots and Ω46 sources that situation demands. DERIVED routing
 * table written for the executor; it decides what must be applied, not what
 * any author said.
 */
export const SITUATIONS = Object.freeze([
  { name: 'Negotiation', triggers: 'negotiat deal offer counteroffer supplier salary terms bargain agree walk away vendor contract raise', cards: [3, 7, 11, 20, 40, 18], greene: ['G33-21', 'G48-13', 'G48-44', 'G48-19', 'G33-15', 'G48-31', 'G33-28'], o46: [3, 4, 2], eq: ['E17', 'E18', 'E15', 'E27'] },
  { name: 'Competition', triggers: 'competitor rival undercut market share compete competing copy copied clone price war', cards: [6, 7, 16, 49, 19, 17], greene: ['G33-08', 'G33-18', 'G48-41', 'G33-09', 'G33-11', 'G48-23'], o46: [5], eq: ['E15', 'E29', 'E40'] },
  { name: 'Pricing and value', triggers: 'price pricing charge discount expensive cheap value margin fee rate premium', cards: [4, 49, 7, 48], greene: ['G48-16', 'G48-08', 'G48-40'], o46: [5], eq: ['E15', 'E27', 'E40'] },
  { name: 'Partner or cofounder conflict', triggers: 'cofounder partner equity split shares betray betrayal loyalty disagree disagreement friend business', cards: [1, 14, 11, 40, 3], greene: ['G48-02', 'G48-14', 'G48-11', 'G33-27', 'G48-15', 'G48-26'], o46: [2, 3], eq: ['E22', 'E20', 'E41', 'E17', 'E32'] },
  { name: 'Investing and risk', triggers: 'invest investing savings trade trading stock crypto bet all-in risk money portfolio leverage gamble', cards: [28, 45, 52, 47, 51, 50], greene: ['G48-28', 'G48-36', 'G33-19', 'G48-47'], o46: [], eq: ['E15', 'E10', 'E11'] },
  { name: 'Persuasion and influence', triggers: 'persuade convince influence pitch sell selling audience buyer customer client marketing', cards: [2, 20, 29, 40], greene: ['G48-37', 'G48-09', 'G48-04', 'G48-43', 'G33-30', 'G48-34'], o46: [4, 5, 2], eq: ['E27', 'E23', 'E43', 'E26'] },
  { name: 'Reputation under attack', triggers: 'reputation rumor rumour attack slander criticism criticized image review blame accused smear', cards: [2, 1, 25], greene: ['G48-05', 'G48-39', 'G33-23', 'G33-33', 'G48-15', 'G33-32'], o46: [2], eq: ['E32', 'E13', 'E30', 'E38'] },
  { name: 'Leadership and team', triggers: 'team hire hiring employee manage manager lead leader staff boss culture fire firing', cards: [1, 27, 15, 18], greene: ['G33-06', 'G33-07', 'G33-05', 'G48-27', 'G48-26', 'G48-24'], o46: [2], eq: ['E41', 'E21', 'E24', 'E29'] },
  { name: 'Law and contracts', triggers: 'lawsuit sue sued legal law lawyer contract clause court liability regulation regulator compliance', cards: [8, 9, 11, 30, 31, 32, 10], greene: ['G33-26', 'G48-03'], o46: [], eq: ['E18', 'E33', 'E15'] },
  { name: 'Security threat', triggers: 'hacked hack security breach password phishing attack data privacy leak leaked stolen scam', cards: [36, 35, 37, 39, 34, 33], greene: ['G33-31', 'G48-33', 'G33-26'], o46: [], eq: ['E32', 'E33', 'E10'] },
  { name: 'Long-term strategy', triggers: 'strategy strategic plan future long term vision career decision direction goal choose', cards: [6, 18, 28, 27, 33, 41], greene: ['G33-12', 'G33-02', 'G48-29', 'G33-01', 'G48-35'], o46: [], eq: ['E11', 'E15', 'E12'] },
  { name: 'Crisis and pressure', triggers: 'crisis panic emergency pressure stuck failing urgent deadline collapse losing', cards: [18, 28, 27, 45], greene: ['G33-03', 'G33-04', 'G33-33', 'G48-22', 'G33-14'], o46: [2], eq: ['E10', 'E11', 'E13', 'E06'] },
  { name: 'Startup and fundraising', triggers: 'startup fundraise fundraising investor investors raise vc pitch valuation funding', cards: [14, 49, 4, 29], greene: ['G48-08', 'G48-16', 'G33-27'], o46: [5], eq: ['E27', 'E15', 'E31'] },
  { name: 'Invention and creativity', triggers: 'idea ideas invent invention creative new product innovate design build original', cards: [41, 42, 43, 44, 49], greene: ['G33-24', 'G33-18', 'G48-25'], o46: [5], eq: ['E16', 'E05'] },
  { name: 'People and relationships', triggers: 'friend friends family relationship love trust people social respect parents wife husband', cards: [5, 40, 1], greene: ['G48-43', 'G48-12', 'G48-10', 'G48-38', 'G48-18'], o46: [2], eq: ['E22', 'E42', 'E24', 'E19', 'E25'] },
  { name: 'Tax and structure', triggers: 'tax taxes structure entity holding offshore jurisdiction residency incorporate', cards: [13, 10, 12, 23, 24, 38], greene: ['G33-26'], o46: [], eq: ['E15'] },
  { name: 'Emotion and manipulation', triggers: 'feel feeling emotion emotional upset overreact overreacting guilty angry anger sad anxious anxiety fear jealous guilt shame hurt manipulat gaslight toxic narcissist lying lie trust insult ignored', cards: [40, 5, 1], greene: ['G48-43', 'G48-12', 'G33-23'], o46: [2, 3], eq: ['E01', 'E10', 'E32', 'E17', 'E19'] }
]);

const STOP = new Set('the and for with that this from your you are was were will into not but how what who why when can should its our their they them his her has have had been being all any each more most than then there these those about over under only also just like need want make does did doing one get got very much many some would could out own same such too use used way where which while'.split(' '));
const SUFFIXES = [['ational', 'ate'], ['ization', 'ize'], ['fulness', 'ful'], ['iveness', 'ive'], ['ousness', 'ous'], ['ations', 'ate'], ['ation', 'ate'], ['ments', ''], ['ment', ''], ['ances', ''], ['ance', ''], ['ences', ''], ['ence', ''], ['ness', ''], ['ings', ''], ['ing', ''], ['ions', ''], ['ion', ''], ['ivities', 'iv'], ['ivity', 'iv'], ['ities', ''], ['ity', ''], ['atives', 'at'], ['ative', 'at'], ['ives', 'iv'], ['ive', 'iv'], ['ous', ''], ['als', ''], ['al', ''], ['ies', 'y'], ['ied', 'y'], ['edly', ''], ['ed', ''], ['ers', ''], ['er', ''], ['ly', ''], ['es', ''], ['s', '']];
/** Small suffix stemmer shared by the executor, the hooks, the vault and the brain page: negotiate/negotiating/negotiation -> negotiat; overreacting stays apart from overreached. */
export const stemWord = w => {
  if (w.length <= 3) return w;
  for (let pass = 0; pass < 2; pass += 1) {
    let hit = false;
    for (const [suf, rep] of SUFFIXES) {
      if (!w.endsWith(suf) || w.length - suf.length + rep.length < (suf === 's' ? 3 : 4) || (suf === 's' && /(ss|us|is)$/.test(w))) continue;
      w = w.slice(0, w.length - suf.length) + rep; hit = true; break;
    }
    if (!hit) break;
  }
  if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1);
  if (w.length > 3 && /([b-df-hj-np-tv-z])\1$/.test(w) && !/(ll|ss|zz)$/.test(w)) w = w.slice(0, -1);
  return w;
};
export const words = t => String(t || '').toLowerCase().split(/[^a-z0-9À-ɏ-]+/).filter(w => w.length > 2 && !STOP.has(w)).map(stemWord);

/** Situations whose triggers appear in the question, strongest first. */
export function detectSituations(question) {
  const q = new Set(words(question));
  return SITUATIONS.map(s => ({ s, hits: words(s.triggers).filter(w => q.has(w)) }))
    .filter(x => x.hits.length).sort((a, b) => b.hits.length - a.hits.length)
    .map(x => ({ name: x.s.name, hits: [...new Set(x.hits)], cards: x.s.cards, greene: x.s.greene, o46: x.s.o46, eq: x.s.eq || [] }));
}

const code = n => `C${String(n).padStart(2, '0')}`;
const TAG = /\[(C\d{2}|G(?:48|33)-\d{2}|E\d{2}|FM\d{4})\]/g;
const SWEEP = /\b(C\d{2}|G(?:48|33)-\d{2}|E\d{2})\s*[:=]\s*([ACRNX])\b/g;
export const PARTY_FIELDS = Object.freeze([['Emotions', /emotion/i], ['Needs/fears', /need|fear/i], ['Face/status', /face|status/i], ['Manipulation check', /manipulat/i], ['Words to use', /words? to use/i], ['Words to avoid', /words? to avoid/i]]);

/**
 * Builds the execution route.
 * cards:   [{num, title, method, falsifier}] all 52
 * greene:  [{key, title}] all 81
 * o46:     [{n, title}]
 * eq:      [{code, name, method, falsifier, source, evidence}] emotional-intelligence lenses
 * lexical: {cards:[num], greene:[key], o46:[n], eq:[code], ideas:[{id,title,text}], passages:[{work, text, ref}]} from retrieval
 * tensions:[[title, [nums], [nums], basis]]
 */
export function routeExecution({ question, understood = '', cards, greene, o46 = [], eq = [], lexical = {}, tensions = [] }) {
  const situations = detectSituations(`${question} ${understood}`).slice(0, 3);
  if (!situations.length) {
    const fallback = SITUATIONS.find(s => s.name === 'Long-term strategy');
    situations.push({ name: 'General (no specific situation detected)', hits: [], cards: fallback.cards, greene: fallback.greene, o46: [], eq: ['E01', 'E10', 'E15'] });
  }
  const why = new Map();
  const note = (k, reason) => { if (!why.has(k)) why.set(k, []); why.get(k).push(reason); };
  for (const s of situations) { for (const n of s.cards) note(code(n), s.name); for (const g of s.greene) note(g, s.name); for (const e of s.eq || []) note(e, s.name); }
  // word matches only add their strongest few: a lone shared word must not crowd out the situation's lenses
  (lexical.cards || []).slice(0, 3).forEach(n => note(code(n), 'word match'));
  (lexical.greene || []).slice(0, 2).forEach(g => note(g, 'word match'));
  (lexical.eq || []).slice(0, 3).forEach(e => note(e, 'word match'));
  const byCode = new Map(cards.map(c => [code(c.num), c]));
  const byKey = new Map(greene.map(g => [g.key, g]));
  const byEq = new Map(eq.map(e => [e.code, e]));
  const rank = [...why.entries()].sort((a, b) => b[1].length - a[1].length);
  const primaryCards = rank.filter(([k]) => byCode.has(k)).slice(0, 8).map(([k, r]) => ({ code: k, ...byCode.get(k), why: [...new Set(r)] }));
  const primaryGreene = rank.filter(([k]) => byKey.has(k)).slice(0, 6).map(([k, r]) => ({ code: k, title: byKey.get(k).title, why: [...new Set(r)] }));
  const primaryEq = rank.filter(([k]) => byEq.has(k)).slice(0, 5).map(([k, r]) => { const e = byEq.get(k); return { code: k, title: e.name, method: e.method, falsifier: e.falsifier, source: e.source, evidence: e.evidence, why: [...new Set(r)] }; });
  const primarySet = new Set(primaryCards.map(c => c.num));
  const counter = [];
  for (const [title, a, b, basis] of tensions) {
    const inA = a.some(n => primarySet.has(n)); const inB = b.some(n => primarySet.has(n));
    if (inA !== inB) { const n = (inA ? b : a).find(x => !primarySet.has(x)); if (n && byCode.has(code(n))) counter.push({ code: code(n), ...byCode.get(code(n)), tension: title, basis }); }
  }
  const o46Ids = [...new Set([...situations.flatMap(s => s.o46), ...(lexical.o46 || [])])];
  return {
    version: EXECUTOR_VERSION, question, understood: understood || question, situations,
    primary: [...primaryCards, ...primaryGreene, ...primaryEq],
    counter: counter.slice(0, 2),
    o46: o46Ids.map(n => o46.find(x => x.n === n)).filter(Boolean),
    ideas: (lexical.ideas || []).slice(0, 3),
    passages: (lexical.passages || []).slice(0, 6),
    sweep: [...cards.map(c => code(c.num)), ...greene.map(g => g.key), ...eq.map(e => e.code)],
    catalog: [...cards.map(c => ({ code: code(c.num), title: c.title, method: c.method })), ...greene.map(g => ({ code: g.key, title: g.title })), ...eq.map(e => ({ code: e.code, title: e.name, method: e.method }))]
  };
}

/** Number of verified library quotations the answer must contain. */
export const quotesRequired = route => Math.min(2, (route.passages || []).length);

/** The answer contract. Plain text so it can be pasted into any AI. */
export function buildProtocol(route) {
  const L = [];
  L.push(`UBERMIND EXECUTION PROTOCOL (${route.version})`, `Question: "${route.question}"`, `Situation: ${route.situations.map(s => s.name).join(' + ')}`, '');
  L.push('You must answer through UberMind: every doctrine, book, philosopher and emotional-intelligence lens below is applied to THIS situation, not listed. Follow this contract exactly; an automatic auditor checks it.', '');
  L.push('PART 0. UNDERSTANDING (before anything else). A heading "Understanding:" with three labelled lines:');
  L.push('  Situation in my words: what is really going on, beneath the wording (the question may be in Arabic or English; understand it, answer in the user\'s preferred language).');
  L.push('  Hidden concepts: the unstated forces at work (e.g. status threat, avoidance, loss aversion, coalition, sunk cost), comma separated.');
  L.push('  Lens selection: the codes of up to 6 MORE lenses from the catalogue at the end that fit by meaning but were not routed, each with a short reason, or "none" with the reason. Every lens you select must then get a full block in Part 2, exactly like the routed ones.');
  L.push('  Library search (Claude Code): run node scripts/ubermind-hook.mjs search "<your hidden concepts in English>" to pull exact passages by meaning; any passage it returns may be quoted.', '');
  L.push('PART 1. EMOTIONAL READ (do this first). A heading "Emotional read:" then one block per party involved (at least two, e.g. you and the other side), each starting "Party: <who>" with these labelled lines:');
  L.push('  Emotions: the likely emotions, the observed cues behind each, and your confidence (low/medium/high). Never state a feeling as fact without a cue.');
  L.push('  Needs/fears: what they need and fear underneath the stated position (autonomy, competence, belonging, safety, money, status).');
  L.push('  Face/status: what this situation threatens about how they see themselves or are seen.');
  L.push('  Manipulation check: tactics being used on you or by you (gaslighting, DARVO, guilt, false urgency, fake scarcity, love-bombing, flattery) or "none detected", with the evidence.');
  L.push('  Words to use: exact wording for a label, a mirror and a calibrated how/what question.');
  L.push('  Words to avoid: phrasing that would trigger defensiveness, shame or escalation.', '');
  L.push('PART 2. PRIMARY LENSES: apply each in depth. One block per lens, starting with its tag:');
  L.push('  [CODE] APPLY | CHALLENGE | REJECT: what this lens concretely says to do in THIS situation (at least two sentences, specific to the facts).');
  L.push('  Falsifier: run the lens\'s falsifier against this situation and state the result in words: holds, fails, or unknown (and why).');
  L.push(`  Quality rules the auditor enforces: each block must use this situation's specifics (${focusTerms(route.question).slice(0, 8).join(', ') || 'the facts given'}), must engage that lens's own method in its own terms, and must not repeat another block's wording. Template text fails.`, '');
  for (const p of route.primary) {
    L.push(`[${p.code}] ${p.title}${p.why?.length ? `  (routed by: ${p.why.join(', ')})` : ''}`);
    if (p.source) L.push(`  Source: ${p.source} · evidence ${p.evidence}`);
    if (p.method) L.push(`  Method: ${p.method}`);
    if (p.falsifier) L.push(`  Falsifier: ${p.falsifier}`);
    if (!p.method) L.push('  Greene topic slot: apply what this law/strategy topic implies here. Do not quote the book (its text is not in the library).');
  }
  if (route.counter.length) {
    L.push('', 'PART 3. COUNTER-LENSES: argue the opposite side honestly before deciding. Start each block with its tag and the word COUNTER.');
    for (const c of route.counter) L.push(`[${c.code}] COUNTER: ${c.title} (${c.tension}: ${c.basis})`, `  Method: ${c.method}`);
  }
  if (route.o46.length) {
    L.push('', 'HUMAN LAYER (Ω46) sources to weigh inside the emotional read:');
    for (const s of route.o46) L.push(`- ${s.title}`);
  }
  L.push('', 'PART 4. FOUNDER IDEAS (890 crossover): for each idea below write a block starting with its tag and APPLY, CHALLENGE, REJECT or NOT RELEVANT plus one sentence why. If none is listed, write NO_MATERIAL_890_CROSSOVER_OBSERVED.');
  for (const i of route.ideas || []) L.push(`[${i.id}] ${i.title}: ${String(i.text || '').slice(0, 260)}`);
  if (route.passages.length) {
    L.push('', `PRIMARY SOURCES. Weave at least ${quotesRequired(route)} of these into the answer as exact quotations in double quotes. Quote ONLY these exact words; any other quotation is flagged as fabricated:`);
    for (const p of route.passages) L.push(`- ${p.work}: "${p.text}" (${p.ref})`);
  }
  L.push('', 'PART 5. FULL SWEEP: give a one-letter verdict for EVERY lens code below, as CODE:LETTER separated by spaces.');
  L.push('Letters: A applied, C challenged, R relevant but evidence missing, N not relevant, X only lawful/defensive analysis. Primary lenses may not be N.');
  for (let i = 0; i < route.sweep.length; i += 13) L.push(route.sweep.slice(i, i + 13).join(' '));
  L.push('', 'PART 6. DECISION: a heading "Decision:" with the concrete recommended move, the first step, the exact words to open with, what would change your mind, and the worst-case downside.');
  if (route.catalog?.length) {
    // Compact: routed lenses are already in full above; doctrine cards keep a short gist because their
    // titles are mostly thinker names; Greene and EQ titles already say what the lens is about.
    const routed = new Set(route.primary.map(p => p.code));
    const rest = route.catalog.filter(c => !routed.has(c.code));
    L.push('', `LENS CATALOGUE (for Lens selection; ${rest.length} not yet routed; the ${routed.size} routed lenses are listed in full above):`);
    const gist = m => { const g = String(m || '').split(/[;.]/)[0]; return g.length > 64 ? `${g.slice(0, 64).replace(/\s+\S*$/, '')}…` : g; };
    const fam = [['C', true], ['O', false], ['G', false], ['E', false]];
    for (const [f, withGist] of fam) {
      const list = rest.filter(c => c.code.startsWith(f) && (f !== 'O' || true)); if (!list.length) continue;
      if (withGist) for (const c of list) L.push(`${c.code} ${c.title}${c.method ? ` — ${gist(c.method)}` : ''}`);
      else for (let i = 0; i < list.length; i += 4) L.push(list.slice(i, i + 4).map(c => `${c.code} ${c.title}`).join(' · '));
    }
    const other = rest.filter(c => !/^[COGE]/.test(c.code)); for (const c of other) L.push(`${c.code} ${c.title}`);
  }
  L.push('', 'Quotation rule: double quotation marks are reserved for exact library quotations. Write suggested wording or paraphrase in italics or single quotes.');
  L.push('', 'Rules: stay lawful and honest; influence only with true claims; name manipulation used on the user, never design it against a real person; uncertainty stays visible; the founder decides.');
  return L.join('\n');
}

const shingles = t => { const w = String(t).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean); const out = new Set(); for (let i = 0; i + 2 < w.length; i += 1) out.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`); return out; };
const jaccard = (a, b) => { if (!a.size || !b.size) return 0; let n = 0; for (const x of a) if (b.has(x)) n += 1; return n / (a.size + b.size - n); };
const GENERIC = new Set(['want', 'need', 'more', 'get', 'whenever', 'point', 'always', 'never', 'keep', 'say', 'said', 'tell', 'think', 'know', 'now', 'still', 'really', 'thing', 'things', 'time', 'good', 'bad', 'help', 'feel', 'start', 'work'].map(stemWord));
/** Situation-specific word stems from the question. */
export const focusTerms = question => [...new Set(words(question))].filter(w => !GENERIC.has(w) && w.length > 2);
const RESULT = /\b(holds?|held|fails?|failed|pass(?:es|ed)?|survives?|breaks?|shows?|showed|confirms?|refutes?|weakens?|strengthens?|unknown|unclear|depends|cannot|untested|met|not met|true|false|wrong|right)\b/i;
/** Boilerplate threshold: two lens blocks sharing this share of word triples are copies. */
export const BOILERPLATE_JACCARD = 0.45;

/** Double-quoted spans of 40+ characters, pairing quote marks in order on each line (so text between two separate quotes is never read as a quote). */
export function extractQuotes(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    const marks = [...line.matchAll(/[“”"]/g)].map(m => m.index);
    for (let i = 0; i + 1 < marks.length; i += 2) { const q = line.slice(marks[i] + 1, marks[i + 1]); if (q.length >= 40 && q.length <= 600) out.push(q); }
  }
  return out;
}

const norm = s => String(s).toLowerCase().replace(/[“”"‘’'`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Checks the "Emotional read:" section: parties and their labelled fields. */
export function auditEmotionalRead(text) {
  const at = text.search(/Emotional read\s*:/i);
  if (at < 0) return { ok: false, parties: [], why: 'no "Emotional read:" section' };
  const rest = text.slice(at);
  const end = rest.search(/\n\s*(?:#+\s*)?(?:\[(?:C\d{2}|G(?:48|33)-\d{2}|E\d{2})\]|PART\s*2|Primary lenses)/i);
  const section = end > 0 ? rest.slice(0, end) : rest;
  const chunks = section.split(/(?=Party\s*:)/i).filter(c => /^Party\s*:/i.test(c));
  const parties = chunks.map(c => {
    const name = c.match(/^Party\s*:\s*([^\n]{1,60})/i)?.[1]?.trim() || '?';
    const missing = PARTY_FIELDS.filter(([, re]) => !new RegExp(`^\\s*[-*]?\\s*(?:\\*\\*)?(?:${re.source})[^\\n]*:`, 'im').test(c)).map(([f]) => f);
    return { name, missing, words: c.split(/\s+/).length };
  });
  const psh = chunks.map(c => shingles(c.replace(/^Party\s*:[^\n]*/i, '')));
  parties.forEach((p, i) => { p.copy = psh.some((x, j) => j !== i && jaccard(psh[i], x) >= 0.6); });
  const complete = parties.filter(p => !p.missing.length && p.words >= 40 && !p.copy);
  const ok = complete.length >= 2;
  return { ok, parties, why: ok ? null : parties.length < 2 ? `only ${parties.length} party block(s)` : `incomplete party blocks: ${parties.filter(p => p.missing.length || p.copy).map(p => (p.copy ? `${p.name} copies another party's read` : `${p.name} missing ${p.missing.join(', ')}`)).join('; ') || 'too short'}` };
}

/**
 * Audits an answer against its route. verifyQuote(text) -> boolean checks a
 * quotation against the library; without it quotes are reported unchecked.
 */
/** Checks the "Understanding:" section and returns the lens codes the AI selected by meaning. */
export function auditUnderstanding(text, route = {}) {
  const at = text.search(/Understanding\s*:/i);
  if (at < 0) return { ok: false, selected: [], why: 'no "Understanding:" section' };
  const rest = text.slice(at); const end = rest.search(/\n\s*(?:#+\s*)?(?:Emotional read\s*:|PART\s*1)/i);
  const sec = end > 0 ? rest.slice(0, end) : rest.slice(0, 2500);
  const has = re => new RegExp(`^\\s*[-*]?\\s*(?:\\*\\*)?${re}[^\\n]*:`, 'im').test(sec);
  const selLine = (sec.match(/Lens selection[^\n]*:([\s\S]*?)(?:\n\s*\n|$)/i) || [])[1] || '';
  const selected = [...new Set([...selLine.matchAll(/\b(C\d{2}|G(?:48|33)-\d{2}|E\d{2})\b/g)].map(m => m[1]))];
  const none = /\bnone\b/i.test(selLine) && selLine.split(/\s+/).length >= 4;
  const missing = [['Situation in my words', 'Situation in my words'], ['Hidden concepts', 'Hidden concepts'], ['Lens selection', 'Lens selection']].filter(([, re]) => !has(re)).map(([f]) => f);
  const words_ = sec.split(/\s+/).length;
  const why = missing.length ? `missing ${missing.join(', ')}` : words_ < 30 ? 'too short to show understanding' : !selected.length && !none ? 'Lens selection lists no codes and no reasoned "none"' : null;
  void route;
  return { ok: !why, selected, why };
}

export function auditAnswer(answer, route, { verifyQuote = null } = {}) {
  const text = String(answer || '');
  const findings = [];
  const marks = [...text.matchAll(TAG)].map(m => ({ code: m[1], at: m.index }));
  const blocks = new Map();
  marks.forEach((m, i) => { const body = text.slice(m.at, i + 1 < marks.length ? marks[i + 1].at : text.length); blocks.set(m.code, (blocks.get(m.code) || '') + body); });
  const sweep = new Map(); for (const m of text.matchAll(SWEEP)) sweep.set(m[1], m[2]);

  const und = auditUnderstanding(text, route);
  if (!und.ok) findings.push(`understanding: ${und.why}`);
  const catalog = new Map((route.catalog || []).map(c => [c.code, c]));
  const routedCodes = new Set(route.primary.map(p => p.code));
  const selected = und.selected.filter(c => catalog.has(c) && !routedCodes.has(c)).map(c => ({ ...catalog.get(c), why: ['selected by meaning'] }));
  route = { ...route, primary: [...route.primary, ...selected] };
  const focus = focusTerms(route.understood || route.question);
  const needFocus = Math.min(2, focus.length);
  const bodies = route.primary.map(p => (blocks.get(p.code) || '').replace(/^\[[^\]]+\][^\n]*?(APPLY|CHALLENGE|REJECT)\s*:?/, ''));
  const sh = bodies.map(shingles);
  const copies = bodies.map((_, i) => route.primary.filter((q, j) => j !== i && bodies[i] && bodies[j] && jaccard(sh[i], sh[j]) >= BOILERPLATE_JACCARD).map(q => q.code));
  const primary = route.primary.map((p, i) => {
    const b = blocks.get(p.code) || '';
    const verdict = (b.match(/\b(APPLY|CHALLENGE|REJECT)\b/) || [])[1] || null;
    const body = bodies[i];
    const wordsN = body.split(/\s+/).filter(Boolean).length;
    const falsLine = (b.match(/falsif[^\n]*/i) || [''])[0];
    const falsifier = Boolean(falsLine);
    const falsifierResult = RESULT.test(falsLine);
    const bw = new Set(words(body));
    const specific = focus.filter(w => bw.has(w)).length;
    const lensWords = [...new Set(words(`${p.title} ${p.method || ''}`))].filter(w => w.length > 3);
    const grounded = lensWords.filter(w => bw.has(w)).length >= Math.min(p.method ? 2 : 1, lensWords.length);
    const why = !b ? 'no block' : !verdict ? 'no APPLY/CHALLENGE/REJECT verdict' : wordsN < 25 ? `only ${wordsN} words of application`
      : !falsifier ? 'falsifier not run' : !falsifierResult ? 'falsifier run but no result stated (holds / fails / unknown…)'
      : copies[i].length ? `boilerplate: repeats the text of ${copies[i].join(', ')}`
      : specific < needFocus ? `generic: uses ${specific} of the question's specifics (${focus.slice(0, 6).join(', ')})`
      : !grounded ? 'does not engage this lens\'s own method' : null;
    const ok = !why;
    if (!ok) findings.push(`${p.code} ${p.title}: ${why}`);
    if (sweep.get(p.code) === 'N') findings.push(`${p.code} is a primary lens but marked N in the sweep`);
    return { code: p.code, title: p.title, ok, verdict, words: wordsN, falsifier, falsifierResult, specific, grounded, boilerplate: copies[i], why };
  });
  const counter = route.counter.map(c => { const b = blocks.get(c.code) || ''; const ok = /COUNTER/i.test(b) && b.split(/\s+/).length >= 20; if (!ok) findings.push(`${c.code} counter-lens not argued`); return { code: c.code, ok }; });
  const emotional = auditEmotionalRead(text);
  if (!emotional.ok) findings.push(`emotional read: ${emotional.why}`);
  const ideaList = route.ideas || [];
  const ideas = ideaList.map(i => { const b = blocks.get(i.id) || ''; const ok = /\b(APPLY|CHALLENGE|REJECT|NOT RELEVANT)\b/.test(b) && b.split(/\s+/).length >= 8; if (!ok) findings.push(`${i.id} founder idea not given a verdict`); return { id: i.id, ok }; });
  const crossoverOk = ideaList.length ? ideas.every(i => i.ok) : /NO_MATERIAL_890_CROSSOVER_OBSERVED/.test(text) || /\[FM\d{4}\]/.test(text);
  if (!ideaList.length && !crossoverOk) findings.push('no 890 crossover statement');
  const missingSweep = route.sweep.filter(k => !sweep.has(k));
  if (missingSweep.length) findings.push(`sweep missing ${missingSweep.length} of ${route.sweep.length}: ${missingSweep.slice(0, 12).join(' ')}${missingSweep.length > 12 ? ' …' : ''}`);
  const decision = /Decision\s*:/i.test(text);
  if (!decision) findings.push('no "Decision:" section');
  const quotes = extractQuotes(text);
  const quoteResults = quotes.map(q => ({ quote: q, verified: verifyQuote ? Boolean(verifyQuote(q)) : null }));
  const fabricated = quoteResults.filter(q => q.verified === false);
  for (const q of fabricated) findings.push(`unverified quotation: "${q.quote.slice(0, 80)}${q.quote.length > 80 ? '…' : ''}"`);
  const need = verifyQuote ? quotesRequired(route) : 0;
  const verifiedN = quoteResults.filter(q => q.verified).length;
  if (verifiedN < need) findings.push(`only ${verifiedN} verified library quotation(s); ${need} required from the provided passages`);

  const applied = primary.filter(p => p.ok).length;
  const coverage = route.sweep.length ? (route.sweep.length - missingSweep.length) / route.sweep.length : 1;
  const counterOk = counter.every(c => c.ok);
  const quotesOk = !fabricated.length && verifiedN >= need;
  const score = Math.round(100 * (0.35 * (applied / Math.max(1, primary.length)) + 0.2 * coverage + 0.1 * (counterOk ? 1 : 0) + 0.1 * (emotional.ok ? 1 : 0) + 0.05 * (und.ok ? 1 : 0) + 0.1 * (decision ? 1 : 0) + 0.05 * (crossoverOk ? 1 : 0) + 0.05 * (quotesOk ? 1 : 0)));
  const pass = applied === primary.length && coverage >= 0.95 && counterOk && emotional.ok && und.ok && crossoverOk && decision && quotesOk;
  const letters = {}; for (const v of sweep.values()) letters[v] = (letters[v] || 0) + 1;
  return { pass, score, understanding: { ...und, selected: selected.map(x => x.code) }, primary, counter, emotional, ideas, sweep: { covered: route.sweep.length - missingSweep.length, total: route.sweep.length, letters, missing: missingSweep, codes: Object.fromEntries(sweep) }, decision, quotes: quoteResults, findings };
}

/** Builds a quote verifier over library passages (whitespace/punctuation-insensitive). */
export function quoteVerifier(passageTexts) {
  const hay = passageTexts.map(norm).join(' | ');
  return q => { const n = norm(q); return n.length >= 20 && hay.includes(n); };
}

/** Short instruction for the AI when the audit fails. */
export function repairInstruction(report) {
  return `UberMind audit FAILED (score ${report.score}/100). Revise your answer so it satisfies the execution protocol. Fix: ${report.findings.slice(0, 15).join('; ')}.`;
}
