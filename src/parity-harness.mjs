// Compares an old program with its rewritten version on thousands of inputs.
//
// Each side gets a small driver: a program that reads one JSON value per line
// and prints one answer per line. Both sides get the same lines, in a folder
// without keys and, where possible, without internet.
//
// Equal answers do not prove that two programs are the same. They give a
// limit on how often they can differ on inputs like these, and the report
// says this limit.
import crypto from 'node:crypto';
import { runAlone } from './bug-gym.mjs';

const BATCH = 500;
/** Random numbers that repeat with the same seed, so a difference can be shown again. */
export function dice(seed) { let state = crypto.createHash('sha256').update(String(seed)).digest().readUInt32LE(0) || 1; return () => { state = (state + 0x6D2B79F5) >>> 0; let mix = Math.imul(state ^ (state >>> 15), 1 | state); mix = (mix + Math.imul(mix ^ (mix >>> 7), 61 | mix)) ^ mix; return ((mix ^ (mix >>> 14)) >>> 0) / 4_294_967_296; }; }
const NUMBERS = [0, -0, 1, -1, 0.5, 1.005, 2.675, 0.1, 99.995, 100, 1e21, 1e-7, 2147483647, 2147483648, -2147483649, 9007199254740991]; const TEXTS = ['', ' ', '0', '00', 'null', 'false', 'é', 'ß', '😀', 'İ', '1e3', ' 7 ', '-', "O'Neil", '<b>', '\t', '2024-02-29', '31/12/1999', 'ﬁ', 'a'.repeat(300)];
const pick = (list, roll) => list[Math.floor(roll() * list.length)];
/** Change one real example a little: edges of numbers, strange letters, missing fields. */
export function vary(value, roll) {
  if (typeof value === 'number') { const kind = roll(); if (kind < 0.35) return pick(NUMBERS, roll); if (kind < 0.7) return Math.round((value + (roll() - 0.5) * (Math.abs(value) + 1) * 2) * 1000) / 1000; return Math.trunc(value * roll() * 3); }
  if (typeof value === 'string') { const kind = roll(); if (kind < 0.5) return pick(TEXTS, roll); const at = Math.floor(roll() * (value.length + 1)); return kind < 0.75 ? value.slice(0, at) + pick(TEXTS, roll) + value.slice(at) : value.slice(0, at); }
  if (typeof value === 'boolean') return roll() < 0.8 ? !value : null; if (value === null) return pick([0, '', false, 'x'], roll);
  if (Array.isArray(value)) { const kind = roll(); if (!value.length || kind < 0.15) return []; const at = Math.floor(roll() * value.length); if (kind < 0.3) return [...value, value[at]]; if (kind < 0.4) return value.filter((_, index) => index !== at); return value.map((item, index) => index === at ? vary(item, roll) : item); }
  const keys = Object.keys(value); if (!keys.length) return value; const key = pick(keys, roll); if (roll() < 0.08) return Object.fromEntries(Object.entries(value).filter(([name]) => name !== key)); return { ...value, [key]: vary(value[key], roll) };
}
export function makeInputs(examples, count, seed = 1) {
  if (!examples.length) throw new Error('Give at least one real example'); const roll = dice(seed); const seen = new Set(); const list = []; const add = value => { const line = JSON.stringify(value); if (!seen.has(line)) { seen.add(line); list.push(line); } };
  examples.forEach(add); for (let tries = 0; list.length < count && tries < count * 20; tries += 1) { let value = pick(examples, roll); const times = 1 + Math.floor(roll() * 3); for (let index = 0; index < times; index += 1) value = vary(value, roll); add(value); } return list.slice(0, Math.max(count, examples.length));
}
/** One answer per line. When a batch breaks, it is cut in halves until the bad line is alone. */
async function answers(side, lines) {
  const run = await runAlone(side.dir, side.command, { timeoutMs: side.timeoutMs ?? 60_000, input: `${lines.join('\n')}\n`, maxText: 200_000_000 }); const out = run.out.split('\n'); if (out.at(-1) === '') out.pop();
  if (run.code === 0 && !run.late && out.length === lines.length) return { out, offline: run.offline }; if (lines.length === 1) return { out: [run.late ? '(no answer in time)' : `(stopped with code ${run.code}, ${out.length} lines)`], offline: run.offline };
  const half = Math.ceil(lines.length / 2); const a = await answers(side, lines.slice(0, half)); const b = await answers(side, lines.slice(half)); return { out: [...a.out, ...b.out], offline: a.offline && b.offline };
}
const spread = async (jobs, limit, work) => { const results = []; let next = 0; await Promise.all(Array.from({ length: limit }, async () => { while (next < jobs.length) { const index = next; next += 1; results[index] = await work(jobs[index]); } })); return results; };
export async function compare({ old, fresh, examples, count = 10_000, seed = 1, jobs = 3 }) {
  const inputs = makeInputs(examples, count, seed); const batches = []; for (let index = 0; index < inputs.length; index += BATCH) batches.push(inputs.slice(index, index + BATCH));
  const parts = await spread(batches, jobs, async lines => { const first = await answers(old, lines); const again = await answers(old, lines); const other = await answers(fresh, lines); return { lines, first: first.out, again: again.out, other: other.out, offline: first.offline && other.offline }; });
  const different = []; const unsteady = []; let same = 0; let crashes = 0; for (const part of parts) part.lines.forEach((input, index) => { if (part.first[index] !== part.again[index]) unsteady.push({ input }); else if (part.first[index] !== part.other[index]) different.push({ input, old: part.first[index], fresh: part.other[index] }); else { same += 1; if (part.first[index].startsWith('(')) crashes += 1; } });
  different.sort((a, b) => a.input.length - b.input.length); const judged = same + different.length;
  return { tried: inputs.length, asked: count, same, different, unsteady, crashes, kinds: new Set(parts.flatMap(part => part.first)).size, seed, offline: parts.every(part => part.offline), limit: different.length || !judged ? null : 1 - 0.05 ** (1 / judged), inputsSha256: crypto.createHash('sha256').update(inputs.join('\n')).digest('hex') };
}
/** Short examples of several kinds, not ten times the same one. */
function assorted(list) { const count = new Map(); return list.filter(item => { const value = JSON.parse(item.input); const kind = value && typeof value === 'object' ? Object.keys(value).sort().join() : typeof value; count.set(kind, (count.get(kind) ?? 0) + 1); return count.get(kind) <= 3; }).slice(0, 10); }
/** The report for the client, with the limit of what it shows. */
export function parityReport(result) {
  const few = result.kinds < Math.min(20, result.tried / 50); const good = !result.different.length && !result.unsteady.length && !few && !result.crashes;
  return ['# Old program and new program', '', good ? `**Equal on all ${result.same.toLocaleString('en-US')} inputs.**` : result.different.length ? `**Different on ${result.different.length.toLocaleString('en-US')} of ${result.tried.toLocaleString('en-US')} inputs.**` : '**Not good enough to judge yet.**', '',
    ...(result.limit !== null ? [`With 95% certainty they differ on fewer than 1 in ${Math.floor(1 / result.limit).toLocaleString('en-US')} inputs of this kind. This says nothing about inputs of another kind, speed, databases or things that happen at the same time.`, ''] : []),
    ...(result.unsteady.length ? [`The old program gave two answers to the same question ${result.unsteady.length} times, for example because of a clock or chance. Fix the clock first.`, ''] : []), ...(result.crashes ? [`Both stopped on ${result.crashes} inputs. That is equal, but look at them.`, ''] : []), ...(few ? [`Only ${result.kinds} different answers came back. The examples may not reach most of the program. Add better ones.`, ''] : []),
    ...assorted(result.different).flatMap(item => ['```', `input  ${item.input.slice(0, 300)}`, `old    ${item.old.slice(0, 300)}`, `new    ${item.fresh.slice(0, 300)}`, '```', '']), `Seed ${result.seed}. Inputs SHA-256 ${result.inputsSha256}.${result.offline ? ' Both ran without internet.' : ''}`].join('\n');
}
