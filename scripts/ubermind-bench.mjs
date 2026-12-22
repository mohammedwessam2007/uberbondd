#!/usr/bin/env node
// Measures situation understanding on tests/fixtures/ubermind-understanding-bench.json.
// Usage: node scripts/ubermind-bench.mjs [--split test|dev|all] [--words-only] [--json]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { detectSituations } from '../src/ubermind-executor.mjs';
import { understandQuestion } from '../src/ubermind-meaning.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export function runBench({ split = 'test', wordsOnly = false } = {}) {
  const bench = JSON.parse(readFileSync(join(root, 'tests/fixtures/ubermind-understanding-bench.json'), 'utf8'));
  const items = bench.items.filter(i => split === 'all' || i.split === split);
  const rows = items.map(i => {
    const got = detectSituations(wordsOnly ? i.q : understandQuestion(i.q).text).map(s => s.name);
    const top2 = got.slice(0, 2);
    const neutral = !i.gold.length;
    return { ...i, got, neutral, top1: neutral ? !got.length : Boolean(got[0] && i.gold.includes(got[0])), hit2: neutral ? !got.length : top2.some(n => i.gold.includes(n)), none: !neutral && got.length === 0, count: got.length };
  });
  const by = k => { const m = {}; for (const r of rows) { (m[r.lang] ||= []).push(r); } return Object.fromEntries(Object.entries(m).map(([l, rs]) => [l, `${rs.filter(r => r[k]).length}/${rs.length}`])); };
  const pct = k => Math.round(100 * rows.filter(r => r[k]).length / rows.length);
  const sit = rows.filter(r => !r.neutral); const neu = rows.filter(r => r.neutral);
  return { avgSituations: +(sit.reduce((a, r) => a + r.count, 0) / (sit.length || 1)).toFixed(1), falseAlarms: `${neu.filter(r => r.count).length}/${neu.length}`, n: rows.length, top1: pct('top1'), hit2: pct('hit2'), unheard: pct('none'), byLang: by('hit2'), misses: rows.filter(r => !r.hit2).map(r => ({ q: r.q, gold: r.gold, got: r.got.slice(0, 3) })) };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2); const split = a.includes('--split') ? a[a.indexOf('--split') + 1] : 'test';
  const r = runBench({ split, wordsOnly: a.includes('--words-only') });
  if (a.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else { console.log(`split=${split} n=${r.n} top-1 correct ${r.top1}% · correct in top-2 ${r.hit2}% · understood nothing ${r.unheard}% · avg situations flagged ${r.avgSituations} · false alarms on neutral ${r.falseAlarms}`); console.log('by language (top-2):', r.byLang); for (const m of r.misses) console.log('  miss:', m.q, '| want', m.gold.join(' / '), '| got', m.got.join(', ') || '—'); }
}
