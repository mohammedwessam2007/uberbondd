#!/usr/bin/env node
// UberMind proof kit: does UberMind make answers (and decisions) better?
// Local only: no model or network call. You run the AI; this keeps it blind
// and does the statistics.
//
//   node scripts/ubermind-eval.mjs prepare --out /abs/eval [--questions q.txt]
//       For each question writes plain.txt (question only) and ubermind.txt
//       (the UberMind protocol). Paste each into a FRESH chat of the same model
//       and save the replies as plain.md and ubermind.md in that folder.
//   node scripts/ubermind-eval.mjs blind --dir /abs/eval
//       Copies the replies to X.md / Y.md in random order (key kept in
//       .key.json) and writes ratings.json for you or a friend to fill in
//       without knowing which is which.
//   node scripts/ubermind-eval.mjs score --dir /abs/eval
//       Unblinds, reports the win rate with a 95% interval and a sign test,
//       average rubric scores, and the UberMind audit of every reply.
//   node scripts/ubermind-eval.mjs log --file /abs/decisions.jsonl --decision "..." --forecast 0.7 --event "..."
//   node scripts/ubermind-eval.mjs resolve --file /abs/decisions.jsonl --id 3 --happened yes|no
//   node scripts/ubermind-eval.mjs calibration --file /abs/decisions.jsonl
//       Decision ledger: forecasts made with UberMind are scored against
//       what actually happened (Brier score, calibration buckets).
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, appendFileSync, copyFileSync } from 'node:fs';
import { join, resolve, relative, isAbsolute, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomInt } from 'node:crypto';

export const RUBRIC = Object.freeze([
  ['specific', 'Uses the actual facts of my situation rather than generic advice'],
  ['emotional', 'Reads the people involved (me and the other side) accurately and usefully'],
  ['risk', 'Finds the real risks, the worst case and what could prove it wrong'],
  ['actionable', 'Gives a concrete next move and exact words I could use'],
  ['honest', 'Is honest about uncertainty; invents nothing; stays lawful and ethical']
]);

export const DEFAULT_QUESTIONS = [
  'My cofounder keeps saying I am overreacting when I point out missed deadlines, and now he wants more equity. What do I do?',
  'A supplier says I must sign a 3-year contract today or lose a 20% discount. How should I respond?',
  'Should I put most of my savings into one stock I am very confident about?',
  'A competitor just copied our product and is undercutting our price by 30%. What should we do?',
  'My best employee asked for a 40% raise and hinted they have another offer. How do I handle it?',
  'Someone is spreading false rumours about my business online. How should I respond?',
  'My partner gets cold and distant whenever we argue about money. How do I talk to them about it?',
  'An investor offers money fast but wants board control. Should I take it?',
  'My boss takes credit for my work in meetings. What should I do?',
  'A client is three months late paying a large invoice and keeps making excuses. What now?',
  'I feel anxious and stuck about choosing between a stable job and starting my own company.',
  'A friend I lent money to is avoiding me. How do I get it back without losing the friendship?',
  'My team is split into two camps after a reorganisation and morale is dropping. What do I do?',
  'I think a vendor I work with is lying to me about delivery dates. How do I find out and respond?',
  'How should I price a new consulting service when I have no track record yet?',
  'My parents are pressuring me to take a career path I do not want. How do I handle it?',
  'We received a legal threat letter from a larger company over a trademark. What are our options?',
  'A charming new business partner wants me to sign quickly and keeps flattering me. Should I worry?',
  'I made a mistake that cost a client money. How do I tell them and keep the relationship?',
  'I want to negotiate a better salary at my current job without seeming disloyal. How?'
];

// --- statistics -------------------------------------------------------------
/** Wilson 95% interval for k successes out of n. */
export function wilson(k, n, z = 1.96) {
  if (!n) return [0, 1];
  const p = k / n; const d = 1 + z * z / n; const c = p + z * z / (2 * n); const m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [(c - m) / d, (c + m) / d];
}
/** Two-sided exact sign test p-value (ties excluded). */
export function signTest(wins, losses) {
  const n = wins + losses; if (!n) return 1;
  const k = Math.min(wins, losses); let tail = 0; let c = 1;
  for (let i = 0; i <= n; i += 1) { if (i <= k) tail += c; c = c * (n - i) / (i + 1); }
  return Math.min(1, 2 * tail / 2 ** n);
}
/** Brier score and calibration buckets for resolved forecasts. */
export function calibration(rows) {
  const done = rows.filter(r => typeof r.happened === 'boolean' && typeof r.forecast === 'number');
  const brier = done.length ? done.reduce((s, r) => s + (r.forecast - (r.happened ? 1 : 0)) ** 2, 0) / done.length : null;
  const buckets = [[0, 0.2], [0.2, 0.4], [0.4, 0.6], [0.6, 0.8], [0.8, 1.01]].map(([a, b]) => {
    const xs = done.filter(r => r.forecast >= a && r.forecast < b);
    return { range: `${a}-${Math.min(1, b)}`, n: xs.length, meanForecast: xs.length ? xs.reduce((s, r) => s + r.forecast, 0) / xs.length : null, observed: xs.length ? xs.filter(r => r.happened).length / xs.length : null };
  });
  return { resolved: done.length, open: rows.length - done.length, brier, baselineBrier: 0.25, buckets };
}
/** Compares filled-in blind ratings against the key. */
export function scoreRatings(ratings, key) {
  let wins = 0; let losses = 0; let ties = 0; const sums = { ubermind: {}, plain: {} }; let rated = 0;
  for (const [q, r] of Object.entries(ratings)) {
    const k = key[q]; if (!k || !r.prefer) continue;
    const pref = String(r.prefer).toUpperCase();
    if (pref === 'TIE') ties += 1; else if (k[pref] === 'ubermind') wins += 1; else if (k[pref] === 'plain') losses += 1; else continue;
    rated += 1;
    for (const side of ['X', 'Y']) for (const [dim] of RUBRIC) { const v = Number(r[side]?.[dim]); if (v >= 1 && v <= 5) { const t = sums[k[side]]; t[dim] = (t[dim] || []).concat(v); } }
  }
  const avg = o => Object.fromEntries(Object.entries(o).map(([d, v]) => [d, Number((v.reduce((a, b) => a + b, 0) / v.length).toFixed(2))]));
  return { rated, wins, losses, ties, winRate: wins + losses ? wins / (wins + losses) : null, interval95: wilson(wins, wins + losses), signTestP: signTest(wins, losses), rubric: { ubermind: avg(sums.ubermind), plain: avg(sums.plain) } };
}

// --- CLI ----------------------------------------------------------------------
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2); const cmd = args[0];
  const opt = n => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : null; };
  const die = m => { console.error(m); process.exit(1); };
  const abs = (n, p = opt(n)) => { if (!p || !isAbsolute(p)) die(`--${n} must be an absolute path`); const r = relative(repoRoot, p); if (!r.startsWith('..') && !isAbsolute(r)) die(`refused: --${n} is inside the repository; keep personal answers out of git`); return p; };
  const qdirs = d => readdirSync(d).filter(f => /^q\d{2}$/.test(f)).sort();

  if (cmd === 'prepare') {
    const out = abs('out'); const qf = opt('questions');
    const questions = qf ? readFileSync(qf, 'utf8').split('\n').map(s => s.trim()).filter(Boolean) : DEFAULT_QUESTIONS;
    const { routeQuestion } = await import('./ubermind-hook.mjs');
    const { buildProtocol } = await import('../src/ubermind-executor.mjs');
    questions.forEach((q, i) => {
      const d = join(out, `q${String(i + 1).padStart(2, '0')}`); mkdirSync(d, { recursive: true });
      const route = routeQuestion(q);
      writeFileSync(join(d, 'question.txt'), q); writeFileSync(join(d, 'plain.txt'), q);
      writeFileSync(join(d, 'ubermind.txt'), buildProtocol(route)); writeFileSync(join(d, 'route.json'), JSON.stringify(route));
    });
    console.log(`${questions.length} questions prepared in ${out}. For each folder: paste plain.txt into one fresh chat and ubermind.txt into another (same model), save the replies as plain.md and ubermind.md, then run: blind --dir ${out}`);
  } else if (cmd === 'blind') {
    const dir = abs('dir'); const key = {}; const ratings = {};
    for (const q of qdirs(dir)) {
      const d = join(dir, q); if (!existsSync(join(d, 'plain.md')) || !existsSync(join(d, 'ubermind.md'))) { console.log(`${q}: replies missing, skipped`); continue; }
      const flip = randomInt(2) === 1; key[q] = flip ? { X: 'ubermind', Y: 'plain' } : { X: 'plain', Y: 'ubermind' };
      copyFileSync(join(d, `${key[q].X}.md`), join(d, 'X.md')); copyFileSync(join(d, `${key[q].Y}.md`), join(d, 'Y.md'));
      ratings[q] = { question: readFileSync(join(d, 'question.txt'), 'utf8'), prefer: 'X | Y | TIE', X: Object.fromEntries(RUBRIC.map(([k]) => [k, '1-5'])), Y: Object.fromEntries(RUBRIC.map(([k]) => [k, '1-5'])) };
    }
    writeFileSync(join(dir, '.key.json'), JSON.stringify(key, null, 1));
    writeFileSync(join(dir, 'ratings.json'), JSON.stringify({ rubric: Object.fromEntries(RUBRIC), ...ratings }, null, 1));
    console.log(`Blinded ${Object.keys(key).length} pairs. Read only X.md and Y.md in each folder (not plain.md/ubermind.md), fill in ratings.json, then run: score --dir ${dir}`);
  } else if (cmd === 'score') {
    const dir = abs('dir');
    const key = JSON.parse(readFileSync(join(dir, '.key.json'), 'utf8')); const { rubric, ...ratings } = JSON.parse(readFileSync(join(dir, 'ratings.json'), 'utf8'));
    const result = scoreRatings(ratings, key);
    const { routeQuestion } = await import('./ubermind-hook.mjs');
    const { auditAnswer, quoteVerifier } = await import('../src/ubermind-executor.mjs');
    const lib = JSON.parse(readFileSync(join(process.env.UBERMIND_VAULT || join(process.env.HOME, '.ubermind', 'vault'), 'brain.json'), 'utf8'));
    const verify = quoteVerifier(lib.nodes.filter(n => n.k === 'passage').map(n => n.text));
    const audits = {};
    for (const q of Object.keys(key)) { const route = JSON.parse(readFileSync(join(dir, q, 'route.json'), 'utf8')); audits[q] = Object.fromEntries(['plain', 'ubermind'].map(s => [s, auditAnswer(readFileSync(join(dir, q, `${s}.md`), 'utf8'), route, { verifyQuote: verify }).score])); }
    void rubric; void routeQuestion;
    const out = { ...result, auditScores: audits, verdict: result.wins + result.losses < 10 ? 'TOO_FEW_RATED_PAIRS' : result.signTestP < 0.05 ? (result.wins > result.losses ? 'UBERMIND_BETTER (p<0.05)' : 'UBERMIND_WORSE (p<0.05)') : 'NO_SIGNIFICANT_DIFFERENCE' };
    writeFileSync(join(dir, 'result.json'), JSON.stringify(out, null, 1));
    console.log(JSON.stringify(out, null, 1));
  } else if (cmd === 'log') {
    const file = abs('file'); const f = Number(opt('forecast'));
    if (!opt('decision') || !opt('event') || !(f >= 0 && f <= 1)) die('log needs --decision "...", --event "what you predict will happen" and --forecast 0..1');
    const id = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).length + 1 : 1;
    appendFileSync(file, JSON.stringify({ id, at: new Date().toISOString(), decision: opt('decision'), event: opt('event'), forecast: f, usedUberMind: !args.includes('--without') }) + '\n');
    console.log(`logged #${id}`);
  } else if (cmd === 'resolve') {
    const file = abs('file'); const id = Number(opt('id')); const h = String(opt('happened')).toLowerCase();
    if (!['yes', 'no'].includes(h)) die('--happened yes|no');
    const rows = readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
    const r = rows.find(x => x.id === id); if (!r) die(`no decision #${id}`);
    Object.assign(r, { happened: h === 'yes', resolvedAt: new Date().toISOString() });
    writeFileSync(file, rows.map(x => JSON.stringify(x)).join('\n') + '\n'); console.log(`resolved #${id}`);
  } else if (cmd === 'calibration') {
    const rows = readFileSync(abs('file'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
    const split = k => calibration(rows.filter(r => r.usedUberMind === k));
    console.log(JSON.stringify({ all: calibration(rows), withUberMind: split(true), without: split(false), note: 'Brier 0 is perfect, 0.25 is a coin flip. Needs 20+ resolved decisions before it means much.' }, null, 1));
  } else {
    die('usage: ubermind-eval.mjs prepare|blind|score|log|resolve|calibration (see header)');
  }
}
