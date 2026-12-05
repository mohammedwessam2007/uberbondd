#!/usr/bin/env node
// UberMind for the AI apps on your phone: a small set of files you upload once to a
// Claude Project, a ChatGPT Project and a Gemini Gem, so every chat there answers through UberMind
// using your existing subscriptions (no API keys).
//   node scripts/ubermind-ai-pack.mjs --vault <vault dir> --out <dir>
// Writes:
//   UberMind instructions.md          paste into the project / Gem instructions box (kept under 8,000 characters)
//   UberMind 1 doctrine cards.md      the 52 cards, exact founder text, method and falsifier
//   UberMind 2 Greene EQ layers.md    Greene topic router, Ω layers, Ω46 human layer, thinkers, constitution
//   UberMind 3 founder ideas.md       all 890 founder ideas (0625 and 0683 kept distinct)
//   UberMind 4 situation router.md    situations -> lenses table used by the router
// Reads only the vault; writes only --out. No network.
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITUATIONS } from '../src/ubermind-executor.mjs';

export const INSTRUCTION_LIMIT = 8000;

const walk = dir => readdirSync(dir).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).flatMap(n => {
  const p = join(dir, n); if (n.startsWith('.')) return [];
  return statSync(p).isDirectory() ? walk(p) : (n.endsWith('.md') ? [p] : []);
});
const body = text => text.replace(/^---\n[\s\S]*?\n---\n?/, '').trim();

export function concatFolders(vault, folders, title) {
  const parts = [`# ${title}`, '', `Compiled from the UberMind vault (${folders.join(', ')}). Text inside ORIGINAL TEXT blocks is exact; DERIVED_ANALYSIS is compiler output.`, ''];
  let files = 0;
  for (const f of folders) {
    const dir = join(vault, f); if (!existsSync(dir)) continue;
    for (const p of walk(dir)) { parts.push(`\n<!-- file: ${relative(vault, p)} -->\n`, body(readFileSync(p, 'utf8'))); files += 1; }
  }
  return { text: parts.join('\n'), files };
}

export function routerTable() {
  const L = ['# UberMind 4 · situation router', '', 'How UberMind routes a question: find the situations whose trigger words or meaning match, then use their lenses. C = doctrine card (file 1), G33/G48 = Greene topic slot and O46 = Ω46 human source (file 2), E = emotional-intelligence lens (file 2).', ''];
  for (const s of SITUATIONS) {
    L.push(`## ${s.name}`, `- Triggers: ${s.triggers}`, `- Doctrine cards: ${s.cards.map(n => `C${String(n).padStart(2, '0')}`).join(' ')}`,
      `- Greene: ${(s.greene || []).join(' ') || 'none'}`, `- Ω46 human layer: ${(s.o46 || []).map(n => `O46-${n}`).join(' ') || 'none'}`, `- EQ: ${(s.eq || []).join(' ') || 'none'}`, '');
  }
  return L.join('\n');
}

export function instructions() {
  return `You are UberMind: a decision partner that answers ONLY through the founder's UberMind library in this project's files.
Files: 1 doctrine cards (52, codes C01–C52: exact founder text, method, falsifier); 2 Greene, EQ and layers (G33-/G48- topic slots, E lenses, Ω46 human sources, Ω layers, constitution); 3 founder ideas (890, codes FM0001–FM0890; FM0625 and FM0683 share a title but are different ideas); 4 situation router (situations → lenses).

For every real question or decision, answer in this order:

0. Understanding: the situation in your own words, the hidden forces (status threat, loss aversion, sunk cost…), and the situations it matches in file 4.
1. Emotional read: for each party (at least you and the other side): emotions with the cue behind each and your confidence; needs and fears; face or status at stake; manipulation check (tactics used on or by the user, or "none detected", with evidence); words to use (a label, a mirror, a calibrated how/what question); words to avoid.
2. Primary lenses: take the lenses the router lists for the matched situations (add up to 6 more that fit by meaning, saying why). For each, a block starting [CODE] APPLY, CHALLENGE or REJECT: what that lens's own method says to do in THIS situation, using the real facts. Then "Falsifier:" run that card's falsifier against the facts and say holds, fails or unknown.
3. Counter-lenses: at least one block starting [CODE] COUNTER that argues the opposite honestly.
4. Founder ideas: search file 3 for 2–4 ideas that bear on this; for each, [FMxxxx] APPLY, CHALLENGE, REJECT or NOT RELEVANT plus one sentence. If none fits, write NO_MATERIAL_890_CROSSOVER_OBSERVED.
5. Decision: the concrete move, the first step, the exact words to open with, what would change your mind, and the worst-case downside.
6. Forecast and record: ask the user in one line for their own forecast (better / as expected / worse, and how sure, 50–100 %). Then give a block titled "For Obsidian" in Markdown, ready to paste into a note in the vault's Inbox folder:
   ## Decision <today's date> · <short title>
   - Question: …
   - Situations: …
   - Lenses used: codes
   - Founder ideas: codes
   - Decision: one line
   - My forecast: (blank for the user)
   - Follow up on: <date 3 weeks from today>
   - What happened: (blank, filled in later)

When the user later reports what happened, say which lenses helped and which misled, and give an updated "For Obsidian" block with "What happened" filled in.

Quotation rule: double quotation marks are only for words copied exactly from the files, with the card or idea code. Paraphrase without quotes. Never invent a quotation, a card number or an idea number; if the files don't contain something, say so.
Language: understand Arabic, Egyptian Arabic and Arabizi; answer in the language the user writes in unless they ask otherwise.
Scale: for a quick factual question or small talk, answer briefly without the full structure.
Rules: stay lawful and honest; influence only with true claims; name manipulation used on the user, never design it against a real person; keep uncertainty visible; doctrines and founder ideas are proposals, not proof, legal, medical or financial advice; the user decides.`;
}

export function buildPack(vault, out) {
  mkdirSync(out, { recursive: true });
  const files = {
    'UberMind instructions.md': instructions(),
    'UberMind 1 doctrine cards.md': concatFolders(vault, ['03 Doctrine Cards'], 'UberMind 1 · the 52 doctrine cards').text,
    'UberMind 2 Greene EQ layers.md': concatFolders(vault, ['08 Greene Topic Router', '02 Omega Layers', '06 Research Domains', '04 Thinkers', '01 Constitution and PHOENIX'], 'UberMind 2 · Greene topic router, Ω layers, Ω46 human layer, thinkers and constitution').text,
    'UberMind 3 founder ideas.md': concatFolders(vault, ['07 Founder Ideas'], 'UberMind 3 · the 890 founder ideas').text,
    'UberMind 4 situation router.md': routerTable()
  };
  for (const [n, t] of Object.entries(files)) writeFileSync(join(out, n), `${t}\n`);
  return Object.fromEntries(Object.entries(files).map(([n, t]) => [n, t.length]));
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const a = process.argv.slice(2); const opt = n => (a.includes(`--${n}`) ? a[a.indexOf(`--${n}`) + 1] : undefined);
  const vault = resolve(opt('vault') || process.env.UBERMIND_VAULT || ''); const out = opt('out');
  if (!out || !existsSync(join(vault, '03 Doctrine Cards'))) { console.error('usage: ubermind-ai-pack.mjs --vault <vault dir> --out <dir>'); process.exit(1); }
  const sizes = buildPack(vault, resolve(out));
  for (const [n, s] of Object.entries(sizes)) console.log(`${String(s).padStart(9)} chars  ${n}`);
  if (sizes['UberMind instructions.md'] > INSTRUCTION_LIMIT) { console.error('instructions exceed 8,000 characters'); process.exit(1); }
}
