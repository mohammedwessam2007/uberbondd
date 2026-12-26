// UberMind vault compiler: turns the UberMind source pack into a lossless,
// interlinked markdown vault (Obsidian-compatible, but plain files) plus a
// retrieval index an AI session can query before answering.
//
// Three rules govern every function here:
// 1. Original text is copied, never rewritten. Every derived note quotes its
//    source slice byte-for-byte and records file + line range, and the
//    validator re-reads the archived file to prove the quote still matches.
// 2. Anything this code adds (lexical relations, theme maps, comparison
//    notes) is labelled DERIVED_ANALYSIS. It never sits inside an original
//    block and never replaces one.
// 3. Absence stays visible. A work without full text in the pack gets a
//    missing-source record, never an invented summary or quotation.
//
// No network, no model calls. The corpus is private to the founder: this
// module never decides where output goes; the CLI refuses repository paths.
import { createHash } from 'node:crypto';
import { tokenize } from './chat-export-parsers.mjs';
import { EQ_LENSES } from './ubermind-eq.mjs';
import { stemWord } from './ubermind-executor.mjs';

export const UBERMIND_VAULT_VERSION = 'uberbond.ubermind-vault.v1';
export const OMEGA_GROUPS = Object.freeze({ 'Ω47': [1, 16], 'Ω49': [17, 26], 'Ω50': [27, 32], 'Ω51': [33, 40], 'Ω52': [41, 52] });
export const EVIDENCE_LEVELS = Object.freeze(['SOURCE_TEXT_PRESENT', 'REFERENCE_ONLY', 'SOURCE_GUIDE_ONLY', 'DERIVED_ANALYSIS', 'HYPOTHESIS', 'REPORTED_TEST', 'VERIFIED_LOCAL_TEST', 'EXTERNAL_EVIDENCE', 'UNKNOWN']);

export const SOURCE = Object.freeze({
  v7: 'sources/UBERMIND_V7_SINGLE_PROJECT_SOURCE_890_PLUS_52.txt',
  atlas: 'sources/UBERMIND_V8_52_DOCTRINE_EXECUTION_ATLAS.txt',
  greene: 'sources/UBERMIND_V8_GREENE_81_TOPIC_ROUTER_NOT_FULL_BOOK.txt',
  reader: 'sources/UBERMIND_05_GREENE_81_LAWS_STRATEGY_READER_AND_MODERN_BOOK_QUEUE.txt',
  manifest: 'sources/UBERMIND_V8_BOOK_SOURCE_MANIFEST.json',
  research: 'sources/UBERMIND_MODERN_RESEARCH_OMEGA46_52.md',
  v9: 'sources/UBERMIND_V9_COMPARISON_AND_FULL_LEGACY.md',
  lab: 'sources/UBERMIND_04_GAME_THEORY_APPLIED_LAB.txt',
  books: [
    'sources/UBERMIND_01_ACTUAL_BOOKS_STATECRAFT_SUN_TZU_MACHIAVELLI.txt',
    'sources/UBERMIND_02_ACTUAL_BOOKS_POWER_RHETORIC_STIRNER_SCHOPENHAUER.txt',
    'sources/UBERMIND_03_ACTUAL_BOOKS_HOLMES_SMITH_LAW_ECONOMICS.txt'
  ],
  proposed: 'PROPOSED_READING_EXTENSIONS.md'
});

export const sha256 = data => createHash('sha256').update(data).digest('hex');
const lines = text => text.split('\n');
/** Lines a..b (1-based, inclusive) exactly as in the file. */
export const slice = (text, a, b) => lines(text).slice(a - 1, b).join('\n');
const trimEnd = (arr, from, to) => { let end = to; while (end > from && arr[end - 1].trim() === '') end -= 1; return end; };

// ---------------------------------------------------------------------------
// Parsers. Each returns line-addressed records; text fields are exact slices.
// ---------------------------------------------------------------------------

/** V8 atlas: `## 01 | Ω47 | machiavelli` blocks with labelled fields. */
export function parseAtlas(text) {
  const L = lines(text);
  const starts = [];
  L.forEach((line, i) => { const m = line.match(/^## (\d{2}) \| (Ω\d{2}) \| ([a-z0-9-]+)\s*$/); if (m) starts.push({ i, num: Number(m[1]), omega: m[2], id: m[3] }); });
  return starts.map((s, k) => {
    const end = trimEnd(L, s.i, k + 1 < starts.length ? starts[k + 1].i : L.length);
    const field = label => { const row = L.slice(s.i, end).find(l => l.startsWith(`**${label}:**`)); return row ? row.slice(label.length + 5).trim() : null; };
    return {
      num: s.num, omega: s.omega, id: s.id,
      heading: field('Original founder heading'), method: field('Operating method'), falsifier: field('Falsification test'),
      bookStatus: field('Book text status'), realUse: field('Real-use rule'),
      lineStart: s.i + 1, lineEnd: end
    };
  });
}

/** V7 `## Machine-readable 52 conceptual doctrine card index (original JSON)`. */
export function parseCardIndex(v7) {
  const at = v7.indexOf('## Machine-readable 52 conceptual doctrine card index');
  if (at < 0) return null;
  const open = v7.indexOf('```json', at);
  const close = v7.indexOf('```', open + 7);
  try { return JSON.parse(v7.slice(open + 7, close)); } catch { return null; }
}

/** The 890 founder ideas: `## 0001. TITLE` blocks under the verbatim section. */
export function parseIdeas(v7) {
  const L = lines(v7);
  const begin = L.findIndex(l => l.startsWith('# Exact original founder moonshot ideas'));
  const stop = L.findIndex((l, i) => i > begin && l.startsWith('## Full V5 operating constitution'));
  const starts = [];
  for (let i = begin + 1; i < (stop < 0 ? L.length : stop); i += 1) {
    const m = L[i].match(/^## (\d{4})\. (.+?)\s*$/);
    if (m) starts.push({ i, n: Number(m[1]), title: m[2] });
  }
  const hardEnd = stop < 0 ? L.length : stop;
  return starts.map((s, k) => {
    let end = k + 1 < starts.length ? starts[k + 1].i : hardEnd;
    // the last idea is followed by section separators; stop at the first top-level section
    for (let j = s.i + 1; j < end; j += 1) if (/^#{1,2} (?!\d{4}\.)/.test(L[j])) { end = j; break; }
    end = trimEnd(L, s.i, end);
    const block = L.slice(s.i, end);
    const iq = block.find(l => l.startsWith('**Original hypothetical IQ:**'));
    const src = block.find(l => l.startsWith('**Original source lines:**'));
    return {
      n: s.n, id: `founder-moonshot-${String(s.n).padStart(4, '0')}`, title: s.title,
      fictionalIq: iq ? iq.replace('**Original hypothetical IQ:**', '').trim() : null,
      originalLocator: src ? src.replace('**Original source lines:**', '').trim() : null,
      text: block.join('\n'), lineStart: s.i + 1, lineEnd: end
    };
  });
}

/** Greene topic router: `### G48-01: Title` / `### G33-01: Title`. */
export function parseGreene(text) {
  const L = lines(text);
  const starts = [];
  L.forEach((line, i) => { const m = line.match(/^### (G48|G33)-(\d{2}): (.+?)\s*$/); if (m) starts.push({ i, book: m[1], n: Number(m[2]), title: m[3] }); });
  return starts.map((s, k) => {
    let end = k + 1 < starts.length ? starts[k + 1].i : L.length;
    for (let j = s.i + 1; j < end; j += 1) if (/^#{1,2} /.test(L[j])) { end = j; break; }
    end = trimEnd(L, s.i, end);
    return { key: `${s.book}-${String(s.n).padStart(2, '0')}`, book: s.book === 'G48' ? 'The 48 Laws of Power' : 'The 33 Strategies of War', n: s.n, title: s.title, text: L.slice(s.i, end).join('\n'), lineStart: s.i + 1, lineEnd: end };
  });
}

/** Book volumes: navigation table + BEGIN/END FULL ORIGINAL EDITION blocks. */
export function parseEditions(text, file) {
  const L = lines(text);
  const nav = [];
  L.forEach(line => { const m = line.match(/^PG #(\d+) \| (.+?) \| (.+?) \| (https?:\S+) \| SHA256 ([0-9a-f]{64})\s*$/); if (m) nav.push({ pg: Number(m[1]), title: m[2], author: m[3], url: m[4], navSha256: m[5] }); });
  const editions = [];
  for (let i = 0; i < L.length; i += 1) {
    const m = L[i].match(/^BEGIN FULL ORIGINAL EDITION — (.+?)\s*$/);
    if (!m) continue;
    const title = m[1];
    const start = i; // the line after the opening ===== rule
    let endLine = -1;
    for (let j = i + 1; j < L.length; j += 1) if (L[j] === `END FULL EDITION: ${title}`) { endLine = j; break; }
    const pgStart = L.findIndex((l, j) => j > i && l.startsWith('*** START OF'));
    const pgEnd = L.findIndex((l, j) => j > i && l.startsWith('*** END OF'));
    editions.push({ title, file, lineStart: start, lineEnd: endLine + 2, gutenbergStartLine: pgStart + 1, gutenbergEndLine: pgEnd + 1, complete: endLine > 0 });
  }
  return { nav, editions };
}

/** Modern research: `## ORIGINAL SOURCE: \`path\`` blocks. */
export function parseResearch(text) {
  const L = lines(text);
  const starts = [];
  L.forEach((line, i) => { const m = line.match(/^## ORIGINAL SOURCE: `(.+?)`\s*$/); if (m) starts.push({ i, path: m[1] }); });
  return starts.map((s, k) => {
    const end = trimEnd(L, s.i, k + 1 < starts.length ? starts[k + 1].i : L.length);
    const block = L.slice(s.i, end).join('\n');
    const shaLine = L[s.i + 1]?.match(/SHA-256: `([0-9a-f]{64})`/);
    const urls = [...new Set(block.match(/https?:\/\/[^\s)`'"<>]+/g) || [])].map(u => u.replace(/[.,;]+$/, ''));
    const omega = (s.path.match(/OMEGA(\d{2})/) || [])[1];
    return { path: s.path, recordedSha256: shaLine ? shaLine[1] : null, omega: omega ? `Ω${omega}` : null, urls, text: block, lineStart: s.i + 1, lineEnd: end };
  });
}

/** Founder passages for each card from the original directive section of V7. */
export function locateFounderPassages(v7, cards) {
  const L = lines(v7);
  const begin = L.findIndex(l => l.startsWith('# Founder original directives'));
  const stop = L.findIndex((l, i) => i > begin && l.startsWith('## Verbatim founder ideas'));
  const norm = s => s.replace(/[’']/g, "'").toLowerCase().replace(/^\s*(?:•\s*|\d+\.\s+)*/, '').trim();
  const found = cards.map(card => {
    const core = norm(card.sourceHeading).split(' (')[0].replace(/:\s*$/, '').trim();
    for (let i = begin; i < stop; i += 1) {
      const line = norm(L[i]);
      if (line.startsWith(core)) return { id: card.id, i };
    }
    return { id: card.id, i: -1 };
  });
  const startSet = found.filter(f => f.i >= 0).map(f => f.i).sort((a, b) => a - b);
  const structural = /^(Part \d|Add |Nah |But |To make|Operating at|---)/;
  return Object.fromEntries(found.map(f => {
    if (f.i < 0) return [f.id, null];
    let end = startSet.find(x => x > f.i) ?? stop;
    for (let j = f.i + 1; j < end; j += 1) if (structural.test(L[j].trim())) { end = j; break; }
    end = trimEnd(L, f.i, end);
    return [f.id, { text: L.slice(f.i, end).join('\n'), lineStart: f.i + 1, lineEnd: end }];
  }));
}

// ---------------------------------------------------------------------------
// Curated mappings. These are DERIVED from card headings/book statuses in the
// pack; each records the source field it was read from.
// ---------------------------------------------------------------------------

export const THINKERS = Object.freeze([
  ['machiavelli', 'Niccolò Machiavelli', [1]], ['robert-greene', 'Robert Greene', [2]], ['bismarck', 'Otto von Bismarck', [3]],
  ['ayn-rand', 'Ayn Rand', [4]], ['max-stirner', 'Max Stirner', [5]], ['sun-tzu', 'Sun Tzu', [6]],
  ['von-neumann', 'John von Neumann', [7]], ['hla-hart', 'H.L.A. Hart', [8]], ['holmes', 'Oliver Wendell Holmes Jr.', [9]],
  ['luttwak', 'Edward Luttwak', [17]], ['john-boyd', 'John Boyd', [18]], ['liddell-hart', 'B.H. Liddell Hart', [19]],
  ['schopenhauer', 'Arthur Schopenhauer', [20]], ['stafford-beer', 'Stafford Beer', [27]], ['taleb', 'Nassim Nicholas Taleb', [28, 52]],
  ['nick-land', 'Nick Land', [29]], ['soros', 'George Soros', [47]], ['cantillon', 'Richard Cantillon', [48]],
  ['peter-thiel', 'Peter Thiel', [49]], ['ohara', "Maureen O'Hara", [50]], ['thorp', 'Edward O. Thorp', [52]], ['adam-smith', 'Adam Smith', []]
]);

/** Which edition(s) a card's book-status line names as included full text. */
export const CARD_EDITIONS = Object.freeze({ 1: [1232, 10827], 5: [34580], 6: [17405, 132], 9: [2449, 2373], 20: [10731] });
export const THINKER_EDITIONS = Object.freeze({ machiavelli: [1232, 10827, 2464], 'sun-tzu': [17405, 132], 'max-stirner': [34580], schopenhauer: [10731, 59024], holmes: [2449, 2373], 'adam-smith': [3300] });
/** Gutenberg ebooks whose content is an index of other works, not a book. */
export const INDEX_ONLY_EDITIONS = Object.freeze([59024]);

/**
 * Plain-language triggers per card: everyday words a person would use for
 * the situation a card covers. DERIVED routing vocabulary written for the
 * retriever, not founder text; it only decides which card is offered.
 */
export const CARD_TRIGGERS = Object.freeze({
  1: 'power rival ally loyalty betrayal leader reputation fear control politics boss authority enemy',
  2: 'influence status attention image persuade rivalry office politics credit impression court',
  3: 'alliance deal coalition interests diplomacy compromise timing partner pragmatic',
  4: 'value guilt worth price earn independence trade ambition selfish deserve charge',
  5: 'conformity social pressure expectations family own path individual permission rules',
  6: 'competitor compete battle war attack strategy surprise terrain undercut market share',
  7: 'game payoff opponent bid auction price war cooperate defect prisoner incentive',
  8: 'law rule legal regulation statute legitimacy policy',
  9: 'lawsuit court sue judge consequences enforcement breach liable',
  10: 'country jurisdiction abroad relocate residency register company state international',
  11: 'contract clause agreement terms sign nda liability indemnity termination',
  12: 'protect assets savings lawsuit trust llc creditor divorce shield',
  13: 'tax taxes deduction irs vat filing accountant',
  14: 'fundraising investor equity shares cofounder valuation loan debt dilution funding',
  15: 'automate outsource lean productivity workflow hire scale operations time',
  16: 'competitor research market research monitor rivals pricing intel data',
  17: 'takeover chokepoint control point weak point leverage organization',
  18: 'speed fast decide quickly react momentum agility tempo first',
  19: 'indirect flank avoid head on side door workaround bypass misdirect',
  20: 'argument debate win argument rhetoric fallacy discussion convince',
  21: 'hostile takeover shareholders board control minority stake',
  22: 'stake buyback activist investor extortion threat',
  23: 'holding company subsidiary structure entity compliance',
  24: 'transfer pricing intercompany cross border royalties',
  25: 'regulator permit license bureaucracy government lobby red tape',
  26: 'insider information edge data advantage asymmetry secret',
  27: 'system feedback organization structure process broken management purpose',
  28: 'risk uncertainty crash black swan volatility chaos downside fragile robust',
  29: 'trend narrative hype acceleration future technology belief',
  30: 'deadline timeline waiting period filing window delay statute limitations',
  31: 'wording definition ambiguous meaning fine print translation',
  32: 'two regulators gap overlap agency loophole',
  33: 'red team critique stress test opposite view devils advocate plan',
  34: 'dependencies supply chain network single point failure map',
  35: 'encryption keys security privacy protect data passwords',
  36: 'hacked security opsec accounts phishing access breach',
  37: 'anonymity privacy tracking vpn footprint personal data',
  38: 'backup country multiple countries outage data residency relocation',
  39: 'backup power offline outage redundancy self host vendor dependency',
  40: 'predict behavior what will they do psychology motives counterpart react',
  41: 'creative invent imagination brainstorm crazy idea impossible',
  42: 'nature design pattern biology growth evolve organism',
  43: 'translate metaphor sound colour color branding aesthetics',
  44: 'data shape clusters patterns dimensions complex data map',
  45: 'survival ruin gamble bet everything repeated bets long run lose',
  46: 'prove verify correctness logic bugs specification test',
  47: 'sentiment bubble narrative reflexivity hype boom bust',
  48: 'money supply inflation interest rates capital banks early access',
  49: 'monopoly unique differentiation niche moat startup idea competition',
  50: 'order book trading liquidity spread market making',
  51: 'pairs trading correlation arbitrage mean reversion spread',
  52: 'position size how much bet savings all in one trade leverage bankroll invest everything'
});
export const OMEGA46_TRIGGERS = Object.freeze({
  1: 'power prince ruler', 2: 'emotions feelings empathy angry upset relationship friend family calm',
  3: 'negotiate negotiation deal walk away offer salary alternative supplier', 4: 'persuade influence convince sell yes',
  5: 'customer buyer product value proposition offer jobs', 6: 'ai empathy chatbot machine'
});
/** Card pairs in honest tension; written for navigation (DERIVED_ANALYSIS). */
export const TENSIONS = Object.freeze([
  ['Risk versus reward', [28, 45, 52], [14, 47, 49], 'Ruin-avoidance cards argue survival comes before expected return; the asymmetry and monopoly cards push toward concentrated upside.'],
  ['Fast versus careful decisions', [18, 15], [46, 27], 'OODA tempo and hyper-efficient execution favour speed; formal verification and the viable-system model favour checked structure.'],
  ['Competition versus cooperation', [1, 2, 6, 17], [7, 4], 'Power and war cards model rivalry; game theory and willing exchange keep positive-sum options on the table. See the game theory lab\'s "do not assume zero-sum" rule.'],
  ['Source proof versus implementation proof', [9, 8], [46, 34], 'Law-as-practised (Holmes, Hart) and formal proof each certify only what their premises allow; neither proves real-world effect.']
]);


// ---------------------------------------------------------------------------
// Note rendering
// ---------------------------------------------------------------------------

const safe = s => String(s).replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
const yamlStr = v => JSON.stringify(String(v));
function frontmatter(obj) {
  const out = ['---'];
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined) continue;
    if (Array.isArray(v)) { out.push(`${k}:`); for (const item of v) out.push(`  - ${yamlStr(item)}`); }
    else if (typeof v === 'number' || typeof v === 'boolean') out.push(`${k}: ${v}`);
    else out.push(`${k}: ${yamlStr(v)}`);
  }
  out.push('---', '');
  return out.join('\n');
}
const ORIGINAL_OPEN = (file, a, b) => `<!-- ORIGINAL TEXT BEGIN source="${file}" lines="${a}-${b}" -->`;
const ORIGINAL_CLOSE = '<!-- ORIGINAL TEXT END -->';
export const originalBlock = (file, a, b, text) => `${ORIGINAL_OPEN(file, a, b)}\n${text}\n${ORIGINAL_CLOSE}`;
const link = (name, alias) => (alias ? `[[${name}|${alias.replace(/[|\]]/g, ' ')}]]` : `[[${name}]]`);

export const cardName = c => `C${String(c.num).padStart(2, '0')} ${c.id}`;
export const ideaName = i => `FM${String(i.n).padStart(4, '0')} ${safe(i.title)}`;
export const greeneName = g => `${g.key} ${safe(g.title)}`;
export const editionName = e => `PG${e.pg} ${safe(e.title)}`;
const thinkerName = t => `T ${t[1]}`;
const researchName = r => `R ${safe(r.path.split('/').pop().replace(/\.md$/, ''))}`;

// ---------------------------------------------------------------------------
// Derived lexical relations
// ---------------------------------------------------------------------------

const stem = stemWord;
function tfidf(docs, { stems = false } = {}) {
  const toks = docs.map(d => (stems ? tokenize(d).map(stem) : tokenize(d)));
  const df = new Map();
  for (const t of toks) for (const w of new Set(t)) df.set(w, (df.get(w) || 0) + 1);
  const n = docs.length;
  return toks.map(t => {
    const tf = new Map(); for (const w of t) tf.set(w, (tf.get(w) || 0) + 1);
    const v = new Map(); let norm = 0;
    for (const [w, c] of tf) { const d = df.get(w); if (d > Math.max(2, n * 0.25)) continue; const x = (1 + Math.log(c)) * Math.log(n / d); v.set(w, x); norm += x * x; }
    norm = Math.sqrt(norm) || 1; for (const [w, x] of v) v.set(w, x / norm);
    return v;
  });
}
const cos = (a, b) => { let s = 0; const [p, q] = a.size < b.size ? [a, b] : [b, a]; for (const [w, x] of p) { const y = q.get(w); if (y) s += x * y; } return s; };
const topTerms = (v, k) => [...v.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, k).map(([w]) => w);

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

/**
 * Builds the vault in memory. `read(path)` returns a Buffer for a pack file.
 * Returns { files: Map<path, string|Buffer>, model } where model carries the
 * parsed records for validation and the retrieval index.
 */
/** Reads pack/extensions/MANIFEST.json when the pack carries the extension library. */
export function readExtensions(read) {
  let raw;
  try { raw = read('extensions/MANIFEST.json'); } catch { return null; }
  const m = JSON.parse(raw.toString('utf8'));
  if (!Array.isArray(m.works) || !m.works.every(w => Number.isInteger(w.pg) && /^extensions\/pg\d+\.txt$/.test(w.file) && /^[0-9a-f]{64}$/.test(w.sha256))) throw new Error('extensions/MANIFEST.json is malformed');
  return m;
}

export function buildVault({ read, inventory, builtAt, personal = [] }) {
  const text = p => read(p).toString('utf8');
  const v7 = text(SOURCE.v7);
  const atlas = parseAtlas(text(SOURCE.atlas));
  const index = parseCardIndex(v7);
  const indexCards = index?.cards || [];
  const passages = locateFounderPassages(v7, indexCards);
  const ideas = parseIdeas(v7);
  const greene = parseGreene(text(SOURCE.greene));
  const books = SOURCE.books.map(f => ({ file: f, ...parseEditions(text(f), f) }));
  const research = parseResearch(text(SOURCE.research));
  const manifest = JSON.parse(text(SOURCE.manifest));
  const v7Lines = lines(v7);

  // editions joined with navigation rows
  const editions = [];
  for (const b of books) b.editions.forEach((e, k) => {
    const nav = b.nav.find(n => n.title === e.title) || b.nav[k] || {};
    editions.push({ ...e, ...nav, indexOnly: INDEX_ONLY_EDITIONS.includes(nav.pg) });
  });

  const cards = atlas.map(a => {
    const ix = indexCards.find(c => c.id === a.id) || {};
    const navStart = v7Lines.findIndex(l => new RegExp(`^### ${String(a.num).padStart(2, '0')} · Ω\\d{2} · .* · \`${a.id}\`\\s*$`).test(l));
    let navEnd = navStart; if (navStart >= 0) { navEnd = v7Lines.findIndex((l, j) => j > navStart && /^#{2,3} /.test(l)); navEnd = trimEnd(v7Lines, navStart, navEnd < 0 ? v7Lines.length : navEnd); }
    return { ...a, index: ix, founder: passages[a.id] || null, nav: navStart >= 0 ? { lineStart: navStart + 1, lineEnd: navEnd } : null };
  });

  // derived relations: ideas -> cards, ideas -> ideas
  const cardDocs = cards.map(c => [c.heading, c.method, c.falsifier, c.founder?.text || ''].join('\n'));
  const ideaDocs = ideas.map(i => i.text);
  const vecs = tfidf([...cardDocs, ...ideaDocs]);
  const cardVec = vecs.slice(0, cards.length);
  const ideaVec = vecs.slice(cards.length);
  const ideaRelations = ideas.map((idea, i) => {
    const toCards = cards.map((c, j) => [c, cos(ideaVec[i], cardVec[j])]).filter(([, s]) => s >= 0.06).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const toIdeas = ideas.map((o, j) => [o, j === i ? -1 : cos(ideaVec[i], ideaVec[j])]).filter(([, s]) => s >= 0.12).sort((a, b) => b[1] - a[1]).slice(0, 3);
    return { toCards, toIdeas };
  });
  const cardToIdeas = new Map(cards.map(c => [c.num, []]));
  ideaRelations.forEach((r, i) => r.toCards.forEach(([c, s]) => cardToIdeas.get(c.num).push([ideas[i], s])));

  const files = new Map();
  const put = (path, body) => { if (files.has(path)) throw new Error(`duplicate output path ${path}`); files.set(path, body); };
  const derivedNote = '> [!note] DERIVED_ANALYSIS\n> Generated by the vault compiler from word overlap in the source texts. A suggestion for exploration, not a claim by the founder or any author.';

  // 13 Source Archive: byte-for-byte copies
  for (const f of inventory.files) put(`13 Source Archive/${f.path}`, read(f.path));
  for (const extra of ['SOURCE_INVENTORY.json', 'START_HERE.md', 'CLAUDE_MASTER_MISSION.md', 'UBERMIND_FULL_52_AND_BOOKS.md', SOURCE.proposed]) put(`13 Source Archive/${extra}`, read(extra));
  // Optional public-domain extension library (pack/extensions/MANIFEST.json)
  const extensions = readExtensions(read);
  // Owner-supplied books (local only): extracted text archived with its hash.
  const personalWorks = personal.map(w => ({ ...w, textSha256: sha256(w.text), lines: w.text.split('\n').length }));
  for (const w of personalWorks) put(`13 Source Archive/${w.file}`, w.text);
  if (personalWorks.length) put('05 Books and Editions/Personal library.md', [
    '---', 'id: "personal-library"', 'type: "edition-index"', 'evidence_level: "PRIMARY_SOURCE"', 'rights: "PERSONAL_COPY_LOCAL_ONLY"', '---', '',
    '# Personal library', '',
    `${personalWorks.length} books supplied by the owner from their own copies. Extracted text is archived in \`13 Source Archive/personal/\`. **This vault now contains copyrighted text: keep it private; do not share, upload or publish it.**`, '',
    '| Title | Author | From | Original SHA-256 |', '|---|---|---|---|',
    ...personalWorks.map(w => `| ${w.title.replace(/\|/g, '/')} | ${w.author.replace(/\|/g, '/')} | ${w.source.replace(/\|/g, '/')} (${w.format}) | \`${w.sha256.slice(0, 16)}…\` |`), ''
  ].join('\n'));
  if (extensions) {
    put('13 Source Archive/extensions/MANIFEST.json', read('extensions/MANIFEST.json'));
    for (const w of extensions.works) put(`13 Source Archive/${w.file}`, read(w.file));
    put('05 Books and Editions/Extension library.md', [
      '---', 'id: "extension-library"', 'type: "edition-index"', 'evidence_level: "PRIMARY_SOURCE"', '---', '',
      '# Extension library', '',
      `${extensions.works.length} public-domain works added to the original pack for emotion, influence, self-mastery and power. Each is archived byte-for-byte in \`13 Source Archive/extensions/\` with its Project Gutenberg licence notice; hashes are in its MANIFEST.json and re-checked in the [[Validation report]].`, '',
      '| Gutenberg # | Title | Author | SHA-256 |', '|---|---|---|---|',
      ...extensions.works.map(w => `| ${w.pg} | ${w.title.replace(/\|/g, '/')} | ${w.author} | \`${w.sha256.slice(0, 16)}…\` |`), '',
      'Rights: public domain in the USA per Project Gutenberg. Check local law before redistributing outside the USA.', ''
    ].join('\n'));
  }

  // 03 Doctrine Cards
  for (const c of cards) {
    const thinkers = THINKERS.filter(t => t[2].includes(c.num));
    const eds = (CARD_EDITIONS[c.num] || []).map(pg => editions.find(e => e.pg === pg)).filter(Boolean);
    const omegaRange = Object.entries(OMEGA_GROUPS).find(([, [a, b]]) => c.num >= a && c.num <= b)?.[0];
    const rel = [
      ...thinkers.map(t => `- applies-to (thinker): ${link(thinkerName(t))}`),
      ...eds.map(e => `- source-of (full text in pack): ${link(editionName(e))}`),
      `- part-of: ${link(`${omegaRange} layer`)}`,
      ...(c.num === 2 ? ['- complements: [[Greene 81 router]] (48 + 33 independent topic slots; separate from the 52)'] : [])
    ];
    const relIdeas = (cardToIdeas.get(c.num) || []).sort((a, b) => b[1] - a[1]).slice(0, 12);
    put(`03 Doctrine Cards/${omegaRange}/${cardName(c)}.md`, [
      frontmatter({ id: `ubermind-card-${String(c.num).padStart(2, '0')}`, card_number: c.num, card_id: c.id, omega: c.omega, title: c.index.title || c.heading, aliases: [c.id, c.index.title || c.heading].filter(Boolean), type: 'doctrine-card', evidence_level: 'SOURCE_TEXT_PRESENT', book_text_status: c.bookStatus, source_file: SOURCE.atlas, source_lines: `${c.lineStart}-${c.lineEnd}`, founder_passage_lines: c.founder ? `${c.founder.lineStart}-${c.founder.lineEnd}` : 'NOT_LOCATED', tags: ['ubermind/card', `ubermind/${c.omega}`] }),
      `# ${c.num}. ${c.index.title || c.heading}`,
      '',
      `Card **${String(c.num).padStart(2, '0')}** · ${c.omega} · \`${c.id}\``,
      '',
      '## Founder passage (exact)',
      c.founder ? originalBlock(SOURCE.v7, c.founder.lineStart, c.founder.lineEnd, c.founder.text) : '> Founder passage NOT LOCATED in the directive section. Retained only through the card heading.',
      '',
      '## Atlas entry (exact: method, falsifier, book status, real-use rule)',
      originalBlock(SOURCE.atlas, c.lineStart, c.lineEnd, slice(text(SOURCE.atlas), c.lineStart, c.lineEnd)),
      '',
      '## V7 navigation entry (exact)',
      c.nav ? originalBlock(SOURCE.v7, c.nav.lineStart, c.nav.lineEnd, slice(v7, c.nav.lineStart, c.nav.lineEnd)) : '> Not located.',
      '',
      '## Book text status',
      `\`${c.bookStatus}\`${/MISSING/.test(c.bookStatus || '') ? ' — see [[Missing sources ledger]]. No quotation from the missing work appears in this vault.' : ''}`,
      '',
      '## Relations',
      ...rel,
      '',
      '## Founder ideas with overlapping vocabulary',
      derivedNote,
      '',
      ...(relIdeas.length ? relIdeas.map(([i, s]) => `- complements (lexical ${s.toFixed(2)}): ${link(ideaName(i))}`) : ['- none above threshold']),
      ''
    ].join('\n'));
  }

  // 07 Founder Ideas
  ideas.forEach((idea, k) => {
    const bucket = `${String(Math.floor((idea.n - 1) / 100) * 100 + 1).padStart(4, '0')}-${String(Math.min(890, Math.floor((idea.n - 1) / 100) * 100 + 100)).padStart(4, '0')}`;
    const r = ideaRelations[k];
    put(`07 Founder Ideas/${bucket}/${ideaName(idea)}.md`, [
      frontmatter({ id: idea.id, number: idea.n, title: idea.title, aliases: [`${idea.title} (${String(idea.n).padStart(4, '0')})`, idea.id], type: 'founder-idea', evidence_level: 'SOURCE_TEXT_PRESENT', fictional_iq_label: idea.fictionalIq, original_locator: idea.originalLocator, source_file: SOURCE.v7, source_lines: `${idea.lineStart}-${idea.lineEnd}`, body_sha256: sha256(idea.text), tags: ['ubermind/founder-idea'] }),
      `# ${String(idea.n).padStart(4, '0')}. ${idea.title}`,
      '',
      `> [!warning] Fictional label\n> "Original hypothetical IQ: ${idea.fictionalIq ?? 'none'}" is a fictional marker in the original list. It is not a measurement of anything.`,
      ...(idea.n === 625 || idea.n === 683 ? ['', `> [!important] Distinct entry\n> #0625 and #0683 share the title "THE ONTOLOGICAL SINGULARITY" but have different bodies. This is ${idea.n === 625 ? '#0625; see also [[' + ideaName(ideas.find(x => x.n === 683)) + ']]' : '#0683; see also [[' + ideaName(ideas.find(x => x.n === 625)) + ']]'}.`] : []),
      '',
      '## Original text (exact)',
      originalBlock(SOURCE.v7, idea.lineStart, idea.lineEnd, idea.text),
      '',
      '## Overlapping doctrine cards and ideas',
      derivedNote,
      '',
      ...r.toCards.map(([c, s]) => `- applies-to (lexical ${s.toFixed(2)}): ${link(cardName(c))}`),
      ...r.toIdeas.map(([o, s]) => `- complements (lexical ${s.toFixed(2)}): ${link(ideaName(o))}`),
      ...(r.toCards.length + r.toIdeas.length === 0 ? ['- none above threshold'] : []),
      ''
    ].join('\n'));
  });

  // 08 Greene router
  const greeneText = text(SOURCE.greene);
  for (const g of greene) {
    put(`08 Greene Topic Router/${g.key.slice(0, 3)}/${greeneName(g)}.md`, [
      frontmatter({ id: `greene-${g.key.toLowerCase()}`, title: g.title, book: g.book, slot: g.n, type: 'greene-topic-slot', evidence_level: 'SOURCE_GUIDE_ONLY', source_file: SOURCE.greene, source_lines: `${g.lineStart}-${g.lineEnd}`, tags: ['ubermind/greene'] }),
      `# ${g.key}: ${g.title}`,
      '',
      `> [!caution] Router slot, not book text\n> One of ${g.book === 'The 48 Laws of Power' ? 48 : 33} topic slots from *${g.book}*. The topic wording and questions are UberMind's own; the book's chapter text is not in this vault.`,
      '',
      '## Original router entry (exact)',
      originalBlock(SOURCE.greene, g.lineStart, g.lineEnd, slice(greeneText, g.lineStart, g.lineEnd)),
      '',
      '## Relations',
      `- part-of: [[Greene 81 router]]`,
      `- depends-on: ${link(cardName(cards.find(c => c.num === 2)))} (Greene's book titles are the card's heading; the 81 slots are sub-lenses, not part of the 52 count)`,
      ''
    ].join('\n'));
  }
  put('08 Greene Topic Router/Greene 81 router.md', [
    frontmatter({ id: 'greene-81-router', type: 'map', evidence_level: 'SOURCE_GUIDE_ONLY', source_file: SOURCE.greene, tags: ['ubermind/map'] }),
    '# Greene 81 topic router', '',
    `48 slots for *The 48 Laws of Power* and 33 for *The 33 Strategies of War*: ${greene.length} in total. They are routed beneath ${link(cardName(cards.find(c => c.num === 2)))} and are **not** part of the 52. Full book text is not in this vault (see [[Missing sources ledger]]). The full original reader is ${link('R UBERMIND_05_GREENE_81_LAWS_STRATEGY_READER_AND_MODERN_BOOK_QUEUE', 'the Greene reader and modern book queue')}.`, '',
    '## The 48 Laws of Power', ...greene.filter(g => g.key.startsWith('G48')).map(g => `- ${link(greeneName(g))}`), '',
    '## The 33 Strategies of War', ...greene.filter(g => g.key.startsWith('G33')).map(g => `- ${link(greeneName(g))}`), ''
  ].join('\n'));

  // 05 Books and Editions: authority record + exact edition slice
  for (const e of editions) {
    const bookText = text(e.file);
    const raw = slice(bookText, e.lineStart, e.lineEnd);
    put(`05 Books and Editions/raw/PG${e.pg}.txt`, raw);
    const pgBody = slice(bookText, e.gutenbergStartLine, e.gutenbergEndLine);
    const thinker = THINKERS.find(t => (THINKER_EDITIONS[t[0]] || []).includes(e.pg));
    put(`05 Books and Editions/${editionName(e)}.md`, [
      frontmatter({ id: `edition-pg${e.pg}`, title: e.title, author: e.author, edition: `Project Gutenberg #${e.pg}`, translator: 'UNKNOWN (see Gutenberg header in raw text)', source_url: e.url, rights_status: 'Public domain in the United States per Project Gutenberg; jurisdiction not verified for redistribution', full_text_available: !e.indexOnly, evidence_level: e.indexOnly ? 'REFERENCE_ONLY' : 'SOURCE_TEXT_PRESENT', recorded_sha256: e.navSha256, archived_volume: e.file, volume_lines: `${e.lineStart}-${e.lineEnd}`, gutenberg_body_lines: `${e.gutenbergStartLine}-${e.gutenbergEndLine}`, raw_slice_sha256: sha256(raw), gutenberg_body_sha256: sha256(pgBody), type: 'edition', tags: ['ubermind/edition'] }),
      `# ${e.title}`, '',
      `${e.author} · Project Gutenberg #${e.pg} · ${e.url}`, '',
      ...(e.indexOnly ? ['> [!warning] Index, not a book', '> Gutenberg #59024 is an *index of Schopenhauer\'s works on Project Gutenberg*. The pack labels it "Collected Essays (historic compilation)", but it does not contain the essays themselves. Treat as REFERENCE_ONLY.', ''] : []),
      '## Full text',
      `The complete edition, including the original Gutenberg license notice, is preserved as [raw/PG${e.pg}.txt](raw/PG${e.pg}.txt) (an exact slice of lines ${e.lineStart}–${e.lineEnd} of \`${e.file}\`) and inside the untouched volume in the Source Archive.`, '',
      '## Relations',
      ...(thinker ? [`- source-of: ${link(thinkerName(thinker))}`] : []),
      ...Object.entries(CARD_EDITIONS).filter(([, pgs]) => pgs.includes(e.pg)).map(([num]) => `- source-of: ${link(cardName(cards.find(c => c.num === Number(num))))}`),
      ...(e.pg === 17405 || e.pg === 132 ? [`- complements: ${link(editionName(editions.find(x => x.pg === (e.pg === 17405 ? 132 : 17405))))} (the other Sun Tzu edition; kept separate)`] : []),
      ''
    ].join('\n'));
  }

  // 04 Thinkers
  for (const t of THINKERS) {
    const tc = cards.filter(c => t[2].includes(c.num));
    const te = (THINKER_EDITIONS[t[0]] || []).map(pg => editions.find(e => e.pg === pg)).filter(Boolean);
    put(`04 Thinkers/${thinkerName(t)}.md`, [
      frontmatter({ id: `thinker-${t[0]}`, name: t[1], type: 'thinker', evidence_level: 'DERIVED_ANALYSIS', basis: 'Named in a doctrine card heading, founder passage or book-status line of the pack', tags: ['ubermind/thinker'] }),
      `# ${t[1]}`, '',
      '## Cards naming this thinker', ...(tc.length ? tc.map(c => `- applies-to: ${link(cardName(c))}`) : ['- none (appears as the author of an edition in the pack)']), '',
      '## Works with full text in this vault', ...(te.length ? te.map(e => `- source-of: ${link(editionName(e))}${e.indexOnly ? ' (index only)' : ''}`) : ['- none; see [[Missing sources ledger]]']), ''
    ].join('\n'));
  }

  // 10 Research and Evidence (+ V9, lab, reader as exact representations)
  const researchText = text(SOURCE.research);
  for (const r of research) {
    put(`10 Research and Evidence/${researchName(r)}.md`, [
      frontmatter({ id: `research-${sha256(r.path).slice(0, 12)}`, original_path: r.path, omega: r.omega, recorded_sha256: r.recordedSha256, type: 'research-document', evidence_level: 'REPORTED_TEST', note: 'Snapshot of a repository document as captured in the pack; claims about tests or status are dated records, not current verification', source_file: SOURCE.research, source_lines: `${r.lineStart}-${r.lineEnd}`, tags: ['ubermind/research'] }),
      `# ${r.path}`, '',
      ...(r.omega ? [`- part-of: ${link(`${r.omega} layer`)}`, ''] : []),
      ...(r.urls.length ? ['## Source map (URLs cited in this document)', ...r.urls.map(u => `- ${u}`), ''] : []),
      '## Original document (exact)',
      originalBlock(SOURCE.research, r.lineStart, r.lineEnd, slice(researchText, r.lineStart, r.lineEnd)), ''
    ].join('\n'));
  }
  const whole = [
    [SOURCE.v9, '01 Constitution and PHOENIX/V9 comparison and full legacy (V3 kernel).md', 'constitution', 'V9 recovery of the V3 constitution plus V8 source gates'],
    [SOURCE.lab, '09 Game Theory Lab/Game theory applied lab.md', 'game-theory-lab', 'UberMind game theory executable reasoning lab'],
    [SOURCE.reader, '10 Research and Evidence/R UBERMIND_05_GREENE_81_LAWS_STRATEGY_READER_AND_MODERN_BOOK_QUEUE.md', 'reader', 'Greene reader and modern book queue'],
    [SOURCE.proposed, '15 Validation/PROPOSED reading extensions.md', 'proposed', 'PROPOSED reading extensions (not canon)']
  ];
  for (const [file, out, type, title] of whole) {
    const t = text(file); const n = lines(t).length;
    put(out, [frontmatter({ id: `${type}-${sha256(file).slice(0, 8)}`, title, type, evidence_level: type === 'proposed' ? 'HYPOTHESIS' : 'SOURCE_TEXT_PRESENT', status: type === 'proposed' ? 'PROPOSED, NOT CANON' : null, source_file: file, source_lines: `1-${n}`, tags: [`ubermind/${type}`] }), `# ${title}`, '', originalBlock(file, 1, n, t), ''].join('\n'));
  }
  // V5, V4 constitutions and V7 metadata from the V7 file
  const v7Sections = [['## Full V5 operating constitution', '# UBERMIND Ω∞ V4', 'V5 full-spectrum execution engine'], ['# UBERMIND Ω∞ V4', '## Machine-readable 52', 'V4 principle activation and receipts'], ['## V7 mandatory source-use and recovery metadata', null, 'V7 source-use and recovery metadata'], ['# UBERMIND V6', '## Fully enumerated 52-lens', 'V6 project source header and custody hashes']];
  for (const [from, to, title] of v7Sections) {
    const a = v7Lines.findIndex(l => l.startsWith(from)); let b = to ? v7Lines.findIndex((l, i) => i > a && l.startsWith(to)) : v7Lines.length; b = trimEnd(v7Lines, a, b);
    put(`01 Constitution and PHOENIX/${title}.md`, [frontmatter({ id: `v7-section-${sha256(title).slice(0, 8)}`, title, type: 'constitution', evidence_level: 'SOURCE_TEXT_PRESENT', source_file: SOURCE.v7, source_lines: `${a + 1}-${b}`, tags: ['ubermind/constitution'] }), `# ${title}`, '', originalBlock(SOURCE.v7, a + 1, b, slice(v7, a + 1, b)), ''].join('\n'));
  }

  // 02 Omega layers
  const omegaDocs = o => research.filter(r => r.omega === o);
  for (const o of ['Ω42', 'Ω46', 'Ω47', 'Ω48', 'Ω49', 'Ω50', 'Ω51', 'Ω52']) {
    const inGroup = cards.filter(c => c.omega === o);
    const isDoctrine = Boolean(OMEGA_GROUPS[o]);
    put(`02 Omega Layers/${o} layer.md`, [
      frontmatter({ id: `omega-${o.slice(1)}`, omega: o, type: 'omega-layer', role: isDoctrine ? 'doctrine group within the 52' : (o === 'Ω46' ? 'permanent human-intelligence layer outside the 52' : 'architecture, not part of the 52 doctrine roster'), evidence_level: 'SOURCE_TEXT_PRESENT', tags: ['ubermind/omega'] }),
      `# ${o}`, '',
      isDoctrine ? `Doctrine cards ${OMEGA_GROUPS[o][0]}–${OMEGA_GROUPS[o][1]} (${inGroup.length} cards).` : (o === 'Ω46' ? 'Emotional intelligence, negotiation, psychology, culture, mutuality, trust, incentives, reputation and human strategy. A separate permanent layer, **not** counted in the 52.' : 'Architecture stage. Not part of the 52 doctrine roster.'), '',
      ...(inGroup.length ? ['## Cards', ...inGroup.map(c => `- ${link(cardName(c))} — ${c.method}`), ''] : []),
      '## Source documents', ...(omegaDocs(o).length ? omegaDocs(o).map(r => `- source-of: ${link(researchName(r))}`) : ['- none in the pack']), ''
    ].join('\n'));
  }

  // Ω46 authority records from the sourcebook's numbered primary sources
  const ob = research.find(r => r.omega === 'Ω46');
  const omega46Sources = [];
  if (ob) lines(ob.text).forEach((l, k) => { const m = l.match(/^(\d+)\. \*\*(.+?)\*\*\.?\s*(.*)$/); if (m) omega46Sources.push({ n: Number(m[1]), title: m[2], rest: m[3], line: ob.lineStart + k }); });
  for (const s of omega46Sources) {
    const urls = s.rest.match(/https?:\/\/\S+/g) || [];
    put(`06 Research Domains/Ω46/O46-${String(s.n).padStart(2, '0')} ${safe(s.title)}.md`, [
      frontmatter({ id: `omega46-source-${s.n}`, title: s.title, type: 'work-authority-record', layer: 'Ω46', full_text_available: false, evidence_level: 'REFERENCE_ONLY', source_urls: urls.map(u => u.replace(/[.,;]+$/, '')), source_file: SOURCE.research, source_lines: `${s.line}-${s.line}`, tags: ['ubermind/omega46'] }),
      `# ${s.title}`, '', '## Sourcebook entry (exact)', originalBlock(SOURCE.research, s.line, s.line, slice(researchText, s.line, s.line)), '', `- part-of: [[Ω46 layer]]`, '- Full text not in this vault. See [[Missing sources ledger]].', ''
    ].join('\n'));
  }

  // 14 Missing sources ledger
  const missing = Object.entries(manifest.booksStatus || {}).filter(([, s]) => /MISSING/.test(s));
  put('14 Missing Sources/Missing sources ledger.md', [
    frontmatter({ id: 'missing-sources-ledger', type: 'ledger', evidence_level: 'SOURCE_TEXT_PRESENT', source_file: SOURCE.manifest, tags: ['ubermind/missing'] }),
    '# Missing sources ledger', '',
    'Works named by the cards or Ω46 for which this vault holds **no full text**. Nothing in the vault quotes them. To add one, acquire an authorized copy and record its edition, translator, rights and checksum.', '',
    '| Card | Status recorded in the pack | Acquisition requirement |', '|---|---|---|',
    ...missing.map(([num, s]) => `| ${link(cardName(cards.find(c => c.num === Number(num))), `C${String(num).padStart(2, '0')}`)} | ${s.replace(/\|/g, '/')} | Lawfully acquired copy; record edition and rights |`),
    '| [[Greene 81 router]] | Greene 48 + 33: router only, chapter text absent | Lawfully acquired ebook |',
    ...omega46Sources.map(s => `| [[Ω46 layer]] | ${s.title.replace(/\|/g, '/')}: reference only | Authorized access via cited URL |`),
    `| ${link(editionName(editions.find(e => e.pg === 59024) || { pg: 59024, title: 'Collected Essays' }))} | Index of works, not the essays | Fetch the individual essay editions it lists |`,
    '', `Cards without a book-status line in the manifest: ${cards.filter(c => !(manifest.booksStatus || {})[c.num]).map(c => link(cardName(c), `C${String(c.num).padStart(2, '0')}`)).join(', ')}. The pack does not name a book for these; that absence is recorded, not filled in.`, ''
  ].join('\n'));

  // 12 Falsifiers and 11 synthesis (DERIVED)
  put('12 Experiments and Falsifiers/All 52 falsifiers.md', [
    frontmatter({ id: 'falsifier-map', type: 'map', evidence_level: 'SOURCE_TEXT_PRESENT', source_file: SOURCE.atlas, tags: ['ubermind/falsifiers'] }),
    '# All 52 falsification tests', '', 'Each line quotes the card\'s "Falsification test" from the V8 atlas exactly.', '',
    ...cards.map(c => `- ${link(cardName(c))}: ${c.falsifier}`), ''
  ].join('\n'));
  const tensions = TENSIONS;
  for (const [title, a, b, basis] of tensions) put(`11 Cross-Domain Synthesis/${title}.md`, [
    frontmatter({ id: `synthesis-${safe(title).toLowerCase().replace(/ /g, '-')}`, type: 'comparison', evidence_level: 'DERIVED_ANALYSIS', tags: ['ubermind/synthesis'] }),
    `# ${title}`, '', '> [!note] DERIVED_ANALYSIS\n> A comparison note written for navigation. The cards\' own wording is in each card note.', '', basis, '',
    '## One side', ...a.map(n => { const c = cards.find(x => x.num === n); return `- contradicts: ${link(cardName(c))} — ${c.method}`; }), '',
    '## Other side', ...b.map(n => { const c = cards.find(x => x.num === n); return `- contradicts: ${link(cardName(c))} — ${c.method}`; }), ''
  ].join('\n'));

  // 00 Home
  const counts = { cards: cards.length, ideas: ideas.length, greene: greene.length, editions: editions.length, research: research.length, omega46Sources: omega46Sources.length };
  put('00 Home/START HERE.md', [
    frontmatter({ id: 'start-here', type: 'home', built_at: builtAt, compiler: UBERMIND_VAULT_VERSION, tags: ['ubermind/home'] }),
    '# UberMind vault', '',
    `${counts.cards} doctrine cards · ${counts.ideas} founder ideas · ${counts.greene} Greene topic slots · ${counts.editions} historical editions · ${counts.research} research documents · Ω46 layer with ${counts.omega46Sources} primary sources.`, '',
    'Everything inside an `ORIGINAL TEXT` block is copied exactly from the pack, with its file and line range. Anything labelled **DERIVED_ANALYSIS** was generated by the compiler. Founder ideas and doctrines are founder proposals, not proof, legal advice or authorization.', '',
    '## Maps', '- [[All 52 cards]]', '- [[Founder ideas index]]', '- [[Greene 81 router]]', '- [[Books and editions]]', '- [[Missing sources ledger]]', '- [[All 52 falsifiers]]', '- Ω layers: ' + ['Ω42', 'Ω46', 'Ω47', 'Ω48', 'Ω49', 'Ω50', 'Ω51', 'Ω52'].map(o => link(`${o} layer`)).join(' · '), '- Constitution: [[V9 comparison and full legacy (V3 kernel)]] · [[V5 full-spectrum execution engine]] · [[V4 principle activation and receipts]]', '- [[Game theory applied lab]]', '- [[Validation report]] · [[Recovery checkpoint]]', '',
    '## Noetic view', 'Open `Noetic/index.html` in a browser (double-click; works offline from the file, no server). It is the visual interface over this same vault: every point is a stored record, every link shows where it came from, and Reason mode runs the router and auditor in the page. Its Living mode remembers your decisions, asks what happened and learns which lenses help you: see `Noetic/docs/LIVING.md` (and `STARTUP_OFFLINE_MOBILE.md` for the phone).', '',
    '## Opening it', 'Any markdown editor works. In Obsidian: *Open folder as vault* and pick this folder. No plugins are needed. For AI sessions, `ROUTER.json` at the vault root is the retrieval index.', ''
  ].join('\n'));
  put('00 Home/All 52 cards.md', [frontmatter({ id: 'map-52', type: 'map', tags: ['ubermind/map'] }), '# All 52 doctrine cards', '', ...Object.keys(OMEGA_GROUPS).flatMap(o => [`## ${link(`${o} layer`)}`, ...cards.filter(c => c.omega === o).map(c => `- ${link(cardName(c))} — ${c.index.title || c.heading}`), '']), '## Outside the 52', '- [[Ω46 layer]] (human intelligence, permanent)', '- [[Ω42 layer]] and [[Ω48 layer]] (architecture)', ''].join('\n'));
  put('00 Home/Founder ideas index.md', [frontmatter({ id: 'map-890', type: 'map', tags: ['ubermind/map'] }), '# Founder ideas #0001–#0890', '', ...ideas.map(i => `- ${link(ideaName(i))}`), ''].join('\n'));
  for (const [name, id] of [['Validation report', 'validation-report'], ['Recovery checkpoint', 'recovery-checkpoint'], ['Source inventory', 'source-inventory']]) put(`15 Validation/${name}.md`, `${frontmatter({ id, type: 'report', status: 'written after validation' })}# ${name}\n`);
  put('00 Home/Books and editions.md', [frontmatter({ id: 'map-books', type: 'map', tags: ['ubermind/map'] }), '# Books and editions', '', '## Full text in this vault', ...editions.map(e => `- ${link(editionName(e))} — ${e.author}${e.indexOnly ? ' (index only, not a book)' : ''}`), '', '## Named but not present', '- See [[Missing sources ledger]]', ''].join('\n'));

  // Retrieval router
  const routerEntries = [
    ...cards.map(c => ({ id: `ubermind-card-${String(c.num).padStart(2, '0')}`, kind: 'card', omega: c.omega, title: c.index.title || c.heading, note: `03 Doctrine Cards/${Object.entries(OMEGA_GROUPS).find(([, [a, b]]) => c.num >= a && c.num <= b)[0]}/${cardName(c)}.md`, method: c.method, falsifier: c.falsifier, bookStatus: c.bookStatus, triggers: CARD_TRIGGERS[c.num], text: [c.heading, c.method, c.falsifier, c.founder?.text || '', CARD_TRIGGERS[c.num], CARD_TRIGGERS[c.num]].join('\n') })),
    ...ideas.map(i => ({ id: i.id, kind: 'founder-idea', title: i.title, note: `07 Founder Ideas/${String(Math.floor((i.n - 1) / 100) * 100 + 1).padStart(4, '0')}-${String(Math.min(890, Math.floor((i.n - 1) / 100) * 100 + 100)).padStart(4, '0')}/${ideaName(i)}.md`, text: i.text })),
    ...greene.map(g => ({ id: `greene-${g.key.toLowerCase()}`, kind: 'greene-slot', title: `${g.key}: ${g.title}`, note: `08 Greene Topic Router/${g.key.slice(0, 3)}/${greeneName(g)}.md`, text: g.text })),
    ...omega46Sources.map(s => ({ id: `omega46-source-${s.n}`, kind: 'omega46', title: s.title, note: `06 Research Domains/Ω46/O46-${String(s.n).padStart(2, '0')} ${safe(s.title)}.md`, triggers: OMEGA46_TRIGGERS[s.n], text: `${s.title} ${s.rest} ${OMEGA46_TRIGGERS[s.n] || ''} ${OMEGA46_TRIGGERS[s.n] || ''}` }))
  ];
  put('ROUTER.json', JSON.stringify({ version: UBERMIND_VAULT_VERSION, builtAt, counts, entries: routerEntries }));

  if (extensions) counts.extensions = extensions.works.length;
  if (personalWorks.length) counts.personal = personalWorks.length;
  counts.eqLenses = EQ_LENSES.length;
  return { files, model: { cards, ideas, greene, editions, research, omega46Sources, manifest, index, counts, routerEntries, ideaRelations, extensions: extensions?.works || [], personal: personalWorks } };
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/**
 * Deterministic checks over the built vault. `readOut(path)` returns the
 * written file as a Buffer (so the check reads what is on disk, not memory).
 */
export function validateVault({ model, files, inventory, readPack, readOut }) {
  const checks = [];
  const check = (name, ok, detail) => checks.push({ name, ok: Boolean(ok), detail });
  const { cards, ideas, greene, editions } = model;

  // 52 cards
  const nums = cards.map(c => c.num);
  check('52 doctrine cards, numbered 1-52 contiguously', nums.length === 52 && nums.every((n, i) => n === i + 1), `${nums.length} cards`);
  for (const [o, [a, b]] of Object.entries(OMEGA_GROUPS)) check(`${o} has cards ${a}-${b} (${b - a + 1})`, cards.filter(c => c.omega === o).map(c => c.num).join() === Array.from({ length: b - a + 1 }, (_, i) => a + i).join(), `${cards.filter(c => c.omega === o).length} found`);
  check('atlas ids equal the original JSON card index ids', cards.map(c => c.id).join() === (model.index?.cards || []).map(c => c.id).join(), `${model.index?.cards?.length ?? 0} index cards`);
  check('every card has method, falsifier, book status and real-use rule', cards.every(c => c.method && c.falsifier && c.bookStatus && c.realUse), cards.filter(c => !(c.method && c.falsifier && c.bookStatus && c.realUse)).map(c => c.id).join(', ') || 'all present');
  const unlocated = cards.filter(c => !c.founder).map(c => c.id);
  check('founder passage located for every card', unlocated.length === 0, unlocated.length ? `not located: ${unlocated.join(', ')}` : '52/52 located');

  // 890 ideas
  const ids = ideas.map(i => i.n);
  check('890 founder ideas, #0001-#0890 contiguous and distinct', ids.length === 890 && new Set(ids).size === 890 && ids.every((n, i) => n === i + 1), `${ids.length} ideas, ${new Set(ids).size} distinct`);
  const i625 = ideas.find(i => i.n === 625); const i683 = ideas.find(i => i.n === 683);
  check('#0625 and #0683 share a title but have distinct bodies', i625 && i683 && i625.title === i683.title && sha256(i625.text) !== sha256(i683.text), i625 && i683 ? `${i625.title}; body sha ${sha256(i625.text).slice(0, 10)} vs ${sha256(i683.text).slice(0, 10)}` : 'missing');
  check('every idea carries its fictional IQ label', ideas.every(i => i.fictionalIq), `${ideas.filter(i => !i.fictionalIq).length} without label`);

  // Greene
  const g48 = greene.filter(g => g.key.startsWith('G48')).map(g => g.n); const g33 = greene.filter(g => g.key.startsWith('G33')).map(g => g.n);
  check('Greene 48 slots contiguous', g48.length === 48 && g48.every((n, i) => n === i + 1), `${g48.length}`);
  check('Greene 33 slots contiguous', g33.length === 33 && g33.every((n, i) => n === i + 1), `${g33.length}`);

  // Editions
  check('11 historical edition markers, each closed by its END marker', editions.length === 11 && editions.every(e => e.complete), `${editions.length} editions, ${editions.filter(e => e.complete).length} closed`);
  check('two Sun Tzu editions kept separate', editions.filter(e => /Sun Tzu/.test(e.author || '')).length === 2, editions.filter(e => /Sun Tzu/.test(e.author || '')).map(e => `PG${e.pg}`).join(', '));
  check('every edition has a Gutenberg licence notice', editions.every(e => { const t = readPack(e.file).toString('utf8'); const body = slice(t, e.lineStart, e.lineEnd); return /Project Gutenberg License|PROJECT GUTENBERG LICENSE/i.test(body); }), 'searched each edition slice');
  const navMatches = editions.map(e => { const t = readPack(e.file).toString('utf8'); const cands = { slice: slice(t, e.lineStart, e.lineEnd), gutenbergBody: slice(t, e.gutenbergStartLine, e.gutenbergEndLine) }; const hit = Object.entries(cands).find(([, v]) => sha256(v) === e.navSha256 || sha256(v + '\n') === e.navSha256); return { pg: e.pg, method: hit ? hit[0] : null }; });
  checks.push({ name: 'recorded per-edition SHA-256 reproduced from the volume text (informational)', ok: null, detail: navMatches.filter(m => m.method).length ? `${navMatches.filter(m => m.method).length}/11 reproduced` : 'not reproducible from the volume text: the recorded hashes appear to cover the original downloaded Gutenberg files, which are not in the pack. Recorded as dated metadata, not verified.' });

  // Archive integrity
  let archiveOk = 0; const archiveBad = [];
  for (const f of inventory.files) {
    const out = readOut(`13 Source Archive/${f.path}`);
    const pack = readPack(f.path);
    const okHash = sha256(out) === f.sha256 && out.length === f.bytes;
    if (okHash && Buffer.compare(out, pack) === 0) archiveOk += 1; else archiveBad.push(f.path);
  }
  check('archived sources match SOURCE_INVENTORY SHA-256 and bytes, byte-for-byte', archiveBad.length === 0, `${archiveOk}/${inventory.files.length}${archiveBad.length ? `; mismatched: ${archiveBad.join(', ')}` : ''}`);
  if (model.personal?.length) {
    const bad = model.personal.filter(w => sha256(readOut(`13 Source Archive/${w.file}`)) !== w.textSha256);
    check('personal library text archived exactly', bad.length === 0, `${model.personal.length - bad.length}/${model.personal.length}`);
  }
  if (model.extensions?.length) {
    const bad = model.extensions.filter(w => { const out = readOut(`13 Source Archive/${w.file}`); return sha256(out) !== w.sha256 || out.length !== w.bytes || !/START OF (THE|THIS) PROJECT GUTENBERG/i.test(out.toString('utf8')); });
    check('extension library archived byte-for-byte with Gutenberg markers', bad.length === 0, `${model.extensions.length - bad.length}/${model.extensions.length}${bad.length ? `; bad: ${bad.map(w => w.pg).join(', ')}` : ''}`);
  }
  const recordedV7 = model.manifest.originalSourceFiles?.['UBERMIND_V7_SINGLE_PROJECT_SOURCE_890_PLUS_52.txt']?.sha256;
  const actualV7 = sha256(readPack(SOURCE.v7));
  checks.push({ name: 'V8 manifest\'s dated V7 hash vs the V7 file in this pack (informational)', ok: null, detail: recordedV7 === actualV7 ? 'matches' : `differs: manifest records ${recordedV7?.slice(0, 12)}…, pack file is ${actualV7.slice(0, 12)}…. The manifest describes an earlier V7 snapshot; the pack's inventory hash is authoritative here.` });

  // Notes: frontmatter, ids, links, exact original blocks
  const notes = [...files.keys()].filter(p => p.endsWith('.md') && !p.startsWith('13 Source Archive/'));
  const names = new Map(); for (const p of [...files.keys()]) if (p.endsWith('.md')) { const base = p.split('/').pop().replace(/\.md$/, ''); names.set(base, (names.get(base) || 0) + 1); }
  const dupNames = [...names].filter(([, n]) => n > 1).map(([k]) => k);
  check('note names unique (no ambiguous wikilinks)', dupNames.length === 0, dupNames.slice(0, 5).join(', ') || `${names.size} unique`);
  const fmBad = []; const idSeen = new Map(); const brokenLinks = new Set(); let linkCount = 0; let blocks = 0; const blockBad = [];
  for (const p of notes) {
    const body = readOut(p).toString('utf8');
    const fm = body.match(/^---\n([\s\S]*?)\n---\n/);
    if (!fm || !/^id: /m.test(fm[1])) { fmBad.push(p); continue; }
    const id = fm[1].match(/^id: (.+)$/m)[1];
    idSeen.set(id, (idSeen.get(id) || 0) + 1);
    for (const m of body.matchAll(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g)) { linkCount += 1; if (!names.has(m[1].trim())) brokenLinks.add(m[1].trim()); }
    for (const m of body.matchAll(/<!-- ORIGINAL TEXT BEGIN source="([^"]+)" lines="(\d+)-(\d+)" -->\n([\s\S]*?)\n<!-- ORIGINAL TEXT END -->/g)) {
      blocks += 1;
      const expected = slice(readPack(m[1]).toString('utf8'), Number(m[2]), Number(m[3]));
      if (expected !== m[4]) blockBad.push(`${p} (${m[1]}:${m[2]}-${m[3]})`);
    }
  }
  check('every note has YAML frontmatter with an id', fmBad.length === 0, fmBad.length ? fmBad.slice(0, 5).join(', ') : `${notes.length} notes`);
  const dupIds = [...idSeen].filter(([, n]) => n > 1).map(([k]) => k);
  check('canonical note ids unique', dupIds.length === 0, dupIds.slice(0, 5).join(', ') || `${idSeen.size} ids`);
  check('every internal wikilink resolves', brokenLinks.size === 0, brokenLinks.size ? `broken: ${[...brokenLinks].slice(0, 8).join(', ')}` : `${linkCount} links`);
  check('every ORIGINAL TEXT block equals its cited lines in the archived source, byte-for-byte', blockBad.length === 0 && blocks > 0, blockBad.length ? `${blockBad.length} mismatched, e.g. ${blockBad.slice(0, 3).join('; ')}` : `${blocks} blocks verified`);
  const edRaw = editions.filter(e => { const t = readPack(e.file).toString('utf8'); return readOut(`05 Books and Editions/raw/PG${e.pg}.txt`).toString('utf8') === slice(t, e.lineStart, e.lineEnd); });
  check('each edition raw file equals its slice of the archived volume', edRaw.length === editions.length, `${edRaw.length}/${editions.length}`);
  const missingStatuses = Object.entries(model.manifest.booksStatus || {}).filter(([, s]) => /MISSING/.test(s)).length;
  const ledger = readOut('14 Missing Sources/Missing sources ledger.md').toString('utf8');
  check('missing-source ledger lists every FULL_TEXT_MISSING status', Object.entries(model.manifest.booksStatus || {}).filter(([, s]) => /MISSING/.test(s)).every(([, s]) => ledger.includes(s.replace(/\|/g, '/'))), `${missingStatuses} missing statuses`);
  check('index-only edition flagged REFERENCE_ONLY', INDEX_ONLY_EDITIONS.every(pg => /evidence_level: "REFERENCE_ONLY"/.test(readOut(`05 Books and Editions/${editionName(editions.find(e => e.pg === pg))}.md`).toString('utf8'))), INDEX_ONLY_EDITIONS.map(pg => `PG${pg}`).join(', '));

  const failed = checks.filter(c => c.ok === false);
  return { ok: failed.length === 0, passed: checks.filter(c => c.ok === true).length, failed: failed.length, informational: checks.filter(c => c.ok === null).length, checks };
}

// ---------------------------------------------------------------------------
// Retrieval: the step an AI session runs before answering.
// ---------------------------------------------------------------------------

/**
 * Returns the router entries most relevant to a query, by kind. Lexical
 * (TF-IDF cosine) and deterministic; the caller then opens each entry's note
 * for the exact text. Retrieval is not application: the session still has
 * to apply or reject each lens and say which.
 */
export function retrieve(router, query, { cards = 6, ideas = 4, greene = 3, omega46 = 2 } = {}) {
  const entries = router.entries;
  const vecs = tfidf([...entries.map(e => `${e.title}\n${e.title}\n${e.text}`), query], { stems: true });
  const q = vecs[vecs.length - 1];
  const scored = entries.map((e, i) => ({ e, s: cos(q, vecs[i]) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
  const pick = (kind, k) => scored.filter(x => x.e.kind === kind).slice(0, k).map(x => ({ id: x.e.id, title: x.e.title, score: Number(x.s.toFixed(3)), note: x.e.note, method: x.e.method, falsifier: x.e.falsifier, bookStatus: x.e.bookStatus, keyTerms: topTerms(vecs[entries.indexOf(x.e)], 5) }));
  return {
    query, queryTerms: topTerms(q, 8),
    cards: pick('card', cards), ideas: pick('founder-idea', ideas), greene: pick('greene-slot', greene), omega46: pick('omega46', omega46),
    method: 'TF-IDF cosine over the vault router; no model or network call',
    boundary: 'Retrieved lenses are candidates. Apply, challenge or reject each one explicitly; none is proof or authorization.'
  };
}

// ---------------------------------------------------------------------------
// Brain data: the graph the UberMind Brain viewer draws and searches.
// ---------------------------------------------------------------------------

export const BRAIN_REGIONS = Object.freeze([
  { id: 'Ω47', label: 'Power, law & money' }, { id: 'Ω49', label: 'Conflict & control' },
  { id: 'Ω50', label: 'Systems & risk' }, { id: 'Ω51', label: 'Security & resilience' },
  { id: 'Ω52', label: 'Invention & markets' }, { id: 'Ω46', label: 'Human intelligence' },
  { id: 'G', label: 'Greene router' }, { id: 'EQ', label: 'Emotional intelligence' }, { id: 'LIB', label: 'Library' }, { id: 'FM', label: 'Founder universe' }
]);

/**
 * Compact graph for the viewer: one node per card, idea, Greene slot, Ω46
 * source and edition; links are the vault's typed relations. Each node keeps
 * the text the viewer retrieves on and quotes, so the page needs no network.
 */
export function buildBrainData(model, { read = null, passageChars = [160, 340], extensionChars = [380, 760] } = {}) {
  const works = read ? libraryWorks(model, read) : [];
  const regions = [...BRAIN_REGIONS, ...works.map(w => ({ id: w.id, label: w.title, kind: 'work' }))];
  const R = Object.fromEntries(regions.map((r, i) => [r.id, i]));
  const nodes = []; const index = new Map(); const links = [];
  const add = (key, node) => { index.set(key, nodes.length); nodes.push(node); };
  const clip = (t, n) => (t && t.length > n ? `${t.slice(0, n)}…` : t || '');
  for (const c of model.cards) add(`c${c.num}`, { id: `C${String(c.num).padStart(2, '0')}`, k: 'card', r: R[c.omega], title: c.index.title || c.heading, sub: `${c.omega} · ${c.id}`, method: c.method, falsifier: c.falsifier, status: c.bookStatus, founder: c.founder?.text || '', trig: CARD_TRIGGERS[c.num] || '', ref: `${SOURCE.atlas}:${c.lineStart}-${c.lineEnd}` });
  model.ideas.forEach((i, k) => {
    const top = model.ideaRelations[k].toCards[0]?.[0];
    add(`i${i.n}`, { id: `FM${String(i.n).padStart(4, '0')}`, k: 'idea', r: top ? R[top.omega] : R.FM, home: top ? `c${top.num}` : null, title: i.title, sub: `Founder idea #${String(i.n).padStart(4, '0')}`, text: clip(i.text.split('\n').filter(l => !l.startsWith('**Original') && !l.startsWith('## ')).join(' ').trim(), 700), ref: `${SOURCE.v7}:${i.lineStart}-${i.lineEnd}` });
  });
  for (const g of model.greene) add(g.key, { id: g.key, k: 'greene', r: R.G, title: g.title, sub: g.book, text: clip(g.text.split('\n').slice(1).join(' ').replace(/\*\*/g, ''), 500), ref: `${SOURCE.greene}:${g.lineStart}-${g.lineEnd}` });
  for (const s of model.omega46Sources) add(`o${s.n}`, { id: `O46-${s.n}`, k: 'o46', r: R['Ω46'], title: s.title, sub: 'Ω46 primary source (reference only)', text: clip(s.rest, 400), trig: OMEGA46_TRIGGERS[s.n] || '', ref: `${SOURCE.research}:${s.line}` });
  for (const e of model.editions) add(`pg${e.pg}`, { id: `PG${e.pg}`, k: 'book', r: R[`W:PG${e.pg}`] ?? R.LIB, title: e.title, sub: `${e.author} · Gutenberg #${e.pg}${e.indexOnly ? ' · index only' : ''}`, text: `Full public-domain text preserved in the vault (05 Books and Editions/raw/PG${e.pg}.txt).`, ref: `${e.file}:${e.lineStart}-${e.lineEnd}` });
  for (const w of model.extensions || []) add(`pg${w.pg}`, { id: `PG${w.pg}`, k: 'book', r: R[`W:PG${w.pg}`] ?? R.LIB, title: w.title, sub: `${w.author} · Gutenberg #${w.pg} · extension`, text: `Full public-domain text preserved in the vault (13 Source Archive/${w.file}).`, ref: `${w.file}:${w.startLine}-${w.endLine}` });
  for (const w of model.personal || []) add(w.id, { id: w.id, k: 'book', r: R[`W:${w.id}`] ?? R.LIB, title: w.title, sub: `${w.author} · personal copy (local only)`, text: `Owner-supplied ${w.format.toUpperCase()}; extracted text in 13 Source Archive/${w.file}.`, ref: `${w.file}:1-${w.lines}` });
  for (const e of EQ_LENSES) add(e.code, { id: e.code, k: 'eq', r: R.EQ, title: e.name, sub: `${e.source} · evidence ${e.evidence}${e.library ? ` · full text #${e.library}` : ' · reference only'}`, method: e.method, falsifier: e.falsifier, trig: e.triggers, use: e.use, evidence: e.evidence, source: e.source });
  // Passages: every work cut into short, quotable passages with exact line refs.
  const passageStart = nodes.length;
  // Passage IDs are work-scoped (PG132·1): the earlier title-based IDs (War·1)
  // collided across editions of the same title. `migration` maps old -> new.
  const migration = [];
  for (const w of works) {
    const chunks = chunkPassages(w.text, w.firstLine, w.extension ? extensionChars : passageChars);
    chunks.forEach((c, k) => { migration.push([`${w.short}·${k + 1}`, `${w.id.slice(2)}·${k + 1}`]); add(`${w.id}#${k}`, { id: `${w.id.slice(2)}·${k + 1}`, k: 'passage', r: R[w.id], title: w.title, sub: `${w.author} · passage ${k + 1} of ${chunks.length}`, text: c.text, ref: `${w.file}:${c.lineStart}-${c.lineEnd}`, seq: k ? nodes.length - 1 : -1 }); });
  }
  const link = (a, b, w, t) => { if (index.has(a) && index.has(b)) links.push([index.get(a), index.get(b), Number(w.toFixed(3)), t]); };
  model.ideaRelations.forEach((rel, k) => {
    const n = model.ideas[k].n;
    for (const [c, s] of rel.toCards) link(`i${n}`, `c${c.num}`, s, 'applies-to');
    for (const [o, s] of rel.toIdeas) if (o.n > n) link(`i${n}`, `i${o.n}`, s, 'complements');
  });
  for (const g of model.greene) link(g.key, 'c2', 0.5, 'depends-on');
  for (const [num, pgs] of Object.entries(CARD_EDITIONS)) for (const pg of pgs) link(`pg${pg}`, `c${num}`, 0.6, 'source-of');
  for (const [, a, b] of TENSIONS) for (const x of a) for (const y of b) link(`c${x}`, `c${y}`, 0.4, 'contradicts');
  for (const [, [a, b]] of Object.entries(OMEGA_GROUPS)) for (let x = a; x < b; x += 1) link(`c${x}`, `c${x + 1}`, 0.3, 'part-of');
  // passage -> doctrine wiring: lexical similarity, strongest few thousand only
  if (nodes.length > passageStart) {
    const cardIdx = nodes.map((n, i) => (n.k === 'card' || n.k === 'eq' ? i : -1)).filter(i => i >= 0);
    const docs = [...cardIdx.map(i => [nodes[i].title, nodes[i].method, nodes[i].falsifier, nodes[i].founder, nodes[i].trig].join('\n')), ...nodes.slice(passageStart).map(n => n.text)];
    const vecs = tfidf(docs, { stems: true });
    const best = [];
    for (let p = cardIdx.length; p < vecs.length; p += 1) {
      let top = -1; let ts = 0;
      for (let c = 0; c < cardIdx.length; c += 1) { const s = cos(vecs[p], vecs[c]); if (s > ts) { ts = s; top = c; } }
      if (top >= 0 && ts >= 0.07) best.push([passageStart + p - cardIdx.length, cardIdx[top], ts]);
    }
    best.sort((a, b) => b[2] - a[2]);
    for (const [pi, ci, sc] of best.slice(0, 3200)) links.push([pi, ci, Number(sc.toFixed(3)), 'applies-to']);
  }
  for (const n of nodes) if (n.home) { n.home = index.get(n.home); }
  return {
    version: UBERMIND_VAULT_VERSION, regions, nodes, links,
    tensions: TENSIONS.map(([title, a, b, basis]) => ({ title, a: a.map(x => index.get(`c${x}`)), b: b.map(x => index.get(`c${x}`)), basis })),
    counts: { ...model.counts, passages: nodes.length - passageStart, works: works.length },
    migration
  };
}

/** The full-text works the brain cuts into passages. */
export function libraryWorks(model, read) {
  const works = [];
  const short = t => t.split(/[\s,:;(]+/).filter(w => w.length > 2 && !/^(the|and|with|its|his|own|art|of)$/i.test(w)).slice(0, 2).join(' ') || t.slice(0, 12);
  for (const e of model.editions) {
    if (e.indexOnly) continue;
    const text = read(e.file).toString('utf8');
    works.push({ id: `W:PG${e.pg}`, title: e.title, author: e.author, short: short(e.title), file: e.file, firstLine: e.gutenbergStartLine + 1, text: slice(text, e.gutenbergStartLine + 1, e.gutenbergEndLine - 1) });
  }
  for (const w of model.personal || []) works.push({ id: `W:${w.id}`, title: w.title, author: w.author, short: short(w.title), file: w.file, firstLine: 1, text: w.text, extension: true });
  for (const w of model.extensions || []) {
    const text = read(w.file).toString('utf8');
    works.push({ id: `W:PG${w.pg}`, title: w.title, author: w.author, short: short(w.title), file: w.file, firstLine: w.startLine + 1, text: slice(text, w.startLine + 1, w.endLine - 1), extension: true });
  }
  const whole = (id, title, author, file) => { const t = read(file).toString('utf8'); works.push({ id, title, author, short: short(title), file, firstLine: 1, text: t }); };
  whole('W:RES', 'Modern research Ω46–Ω52', 'UberMind research', SOURCE.research);
  whole('W:V9', 'Constitution V3–V9', 'UberMind', SOURCE.v9);
  whole('W:LAB', 'Game theory lab', 'UberMind', SOURCE.lab);
  whole('W:READER', 'Greene reader & book queue', 'UberMind', SOURCE.reader);
  return works;
}

/**
 * Cuts text into passages of roughly [min, max] characters on paragraph and
 * sentence boundaries. Passage text is the source words with whitespace
 * collapsed; lineStart/lineEnd point at the exact source lines.
 */
export function chunkPassages(text, firstLine, [min, max] = [220, 460]) {
  const L = text.split('\n');
  const paras = []; let buf = []; let start = 0;
  L.forEach((line, i) => {
    if (line.trim() === '') { if (buf.length) paras.push({ text: buf.join(' ').replace(/\s+/g, ' ').trim(), a: start, b: i - 1 }); buf = []; }
    else { if (!buf.length) start = i; buf.push(line); }
  });
  if (buf.length) paras.push({ text: buf.join(' ').replace(/\s+/g, ' ').trim(), a: start, b: L.length - 1 });
  const out = []; let cur = null;
  const flush = () => { if (cur && cur.text.length >= 40) out.push({ text: cur.text, lineStart: firstLine + cur.a, lineEnd: firstLine + cur.b }); cur = null; };
  for (const p of paras) {
    const pieces = [];
    if (p.text.length <= max) pieces.push(p.text);
    else { let acc = ''; for (const s of p.text.split(/(?<=[.!?;:])\s+/)) { if (acc && acc.length + s.length > max) { pieces.push(acc); acc = s; } else acc = acc ? `${acc} ${s}` : s; } if (acc) pieces.push(acc); }
    for (const piece of pieces) {
      if (cur && cur.text.length >= min) flush();
      if (!cur) cur = { text: piece, a: p.a, b: p.b };
      else { cur.text = `${cur.text} ${piece}`; cur.b = p.b; }
      if (cur.text.length >= min) flush();
    }
  }
  flush();
  return out;
}
