// Thought Ocean commands. Everything runs locally; no network, no model call.
// It reads private life data, so it has no door of its own: it runs only behind
// scripts/personal-civilization-private.mjs, which checks that a person is there.
//
//   npm run thought-ocean -- import --out /abs/private/dir \
//        [--chatgpt conversations.json] [--claude conversations.json] [--notes /vault/dir]
//        [--do-not-model]   (store and prove these, but keep them off the map)
//
//   npm run thought-ocean -- demo --out /abs/dir   (invented person, for showing the viewer)
//
// Output: store.jsonl, meta.json, graph.json, proof.json, vault/*.md and
// viewer.html (the graph embedded; open it in any browser, works offline).
// --out must be outside this repository: private life data never enters git.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseChatGPTExport, parseClaudeExport, parseMarkdownNotes, importUtterances,
  buildThoughtGraph, buildPriorThoughtProof, renderVault, oceanDestinationAllowed
} from './thought-ocean.mjs';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
class Refused extends Error {}

function readNotes(dir) {
  const files = [];
  const walk = d => {
    for (const name of readdirSync(d)) {
      if (name.startsWith('.')) continue;
      const p = join(d, name);
      const st = statSync(p);
      if (st.isDirectory()) walk(p);
      else if (name.toLowerCase().endsWith('.md')) files.push({ path: relative(dir, p), content: readFileSync(p, 'utf8'), modifiedAt: st.mtime.toISOString() });
    }
  };
  walk(dir);
  return files;
}

function demoUtterances() {
  // An invented person: a medical student who also builds software and plays oud.
  let seed = 42;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const pick = list => list[Math.floor(rnd() * list.length)];
  const themes = [
    ['chatgpt', 18, ['Why do Arabic-speaking patients drop off clinic booking forms at night?', 'Clinic booking form only works in English, Arabic patients give up halfway through booking', 'Could a bilingual booking checker find revenue leaks for clinics in Riyadh?', 'Arabic booking parity: compare the English and Arabic clinic booking flows step by step', 'Clinic booking leaks again: the Arabic booking confirmation SMS never arrives']],
    ['claude', 16, ['Spaced repetition for pharmacology: which Anki intervals work for drug classes?', 'Pharmacology Anki deck keeps growing and spaced repetition retention is dropping', 'Pharmacology: learn drug mechanisms first, drug names second, compress the Anki deck', 'Spaced repetition burnout before exams: cap new pharmacology Anki cards per day']],
    ['notes', 14, ['Oud practice: maqam bayati scales slowly with a metronome', 'Maqam hijaz on oud sounds sad, why does the oud make that interval feel like that', 'Recorded oud improvisation in maqam bayati, my oud timing drifts', 'Oud teacher says listen to maqam recordings before practicing oud scales']],
    ['chatgpt', 12, ['Should I move abroad for residency or stay near family?', 'Residency abroad in Germany: language exam timeline versus staying near family', 'Talked to a resident in Germany, residency abroad seems harder but bigger', 'Family dinner, residency abroad came up again, still undecided']],
    ['claude', 14, ['Build a small app that turns my lecture notes into a knowledge graph', 'Knowledge graph of lecture notes: link symptoms to mechanisms automatically', 'Second brain app: my own chats plus lecture notes as a knowledge graph shaped like a brain', 'Knowledge graph app prototype works locally, the lecture notes links look meaningful']],
    ['notes', 10, ['Sleep under six hours before anatomy exams again, exam memory is worse', 'Tracked sleep for two weeks: exam scores follow sleep, not study hours', 'Sleep schedule broke during exams, exam morning focus gone']],
    ['chatgpt', 9, ['Freelance web work to pay for books: freelance price per site or per hour?', 'Freelance client wants a booking page, quote a fixed freelance price', 'Freelance income covered textbooks this month']],
    ['claude', 7, ['Trip to Siwa oasis with friends: budget and route', 'Siwa oasis trip photos, the salt lakes at sunset', 'Want another desert trip, Siwa oasis changed something']]
  ];
  const start = Date.UTC(2024, 8, 1);
  const span = 820 * 86400000;
  const utterances = [];
  themes.forEach(([source, count, lines], ti) => {
    for (let i = 0; i < count; i += 1) {
      const conv = source === 'notes' ? `note:${ti}-${i}` : `demo-${ti}-${Math.floor(i / 2)}`;
      const t = start + Math.floor(((i + rnd() * 0.8) / count) * span);
      const extra = pick(['', '', ' Write this down.', ' Need to think more.', ' Ask someone who has done it.']);
      utterances.push({ source, conversationId: conv, title: source === 'notes' ? lines[0].split(':')[0] : null, sequence: i % 2, body: lines[i % lines.length] + extra + (i >= lines.length ? ` (${Math.floor(i / lines.length) + 1})` : ''), occurredAt: new Date(t).toISOString(), links: [], tags: [] });
    }
  });
  return utterances;
}

/** Run one command with the authorization that the protected door gave. Returns true when it worked. */
export async function runThoughtOcean(args, { authorization, print = console.log } = {}) {
  try {
    const command = args[0];
    const opt = name => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : null; };
    const flag = name => args.includes(`--${name}`);
    const die = message => { throw new Refused(message); };

    const out = opt('out');
    if (!['import', 'demo'].includes(command) || !out) die('usage: import|demo --out /absolute/private/dir [--chatgpt f] [--claude f] [--notes dir] [--do-not-model]');
    const routing = oceanDestinationAllowed(out, { repoRoot });
    if (!routing.allowed) die(`refused: ${routing.reasonCodes.join(', ')} (choose a folder outside the repository)`);

    const now = new Date();
    let utterances = [];
    if (command === 'demo') {
      utterances = demoUtterances();
    } else {
      const sources = [];
      if (opt('chatgpt')) sources.push(parseChatGPTExport(JSON.parse(readFileSync(opt('chatgpt'), 'utf8'))));
      if (opt('claude')) sources.push(parseClaudeExport(JSON.parse(readFileSync(opt('claude'), 'utf8'))));
      if (opt('notes')) sources.push(parseMarkdownNotes(readNotes(opt('notes'))));
      if (!sources.length) die('nothing to import: pass --chatgpt, --claude and/or --notes');
      for (const s of sources) {
        if (!s.ok) die(`refused ${s.source ?? 'export'}: ${s.reasonCodes.join(', ')}`);
        print(`${s.source}: ${s.utterances.length} of your messages${s.skipped ? `, ${s.skipped} skipped` : ''}`);
        utterances.push(...s.utterances);
      }
    }

    mkdirSync(out, { recursive: true });
    const storePath = join(out, 'store.jsonl');
    const metaPath = join(out, 'meta.json');
    const store = existsSync(storePath) ? readFileSync(storePath, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
    const priorMeta = existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, 'utf8')) : {};

    const imported = importUtterances({ store, utterances, consent: flag('do-not-model') ? ['DO_NOT_MODEL'] : null, authorization, destination: out, repoRoot, now });
    if (imported.refused.length) print(`${imported.refused.length} refused: ${[...new Set(imported.refused.flatMap(r => r.reasonCodes))].join(', ')}`);
    const meta = { ...priorMeta, ...imported.meta };
    const graph = buildThoughtGraph({ store: imported.store, meta, authorization, now });
    const proof = buildPriorThoughtProof({ store: imported.store, now });
    const view = { ...graph, demo: command === 'demo', proof: proof.ok ? { root: proof.root, leafCount: proof.leafCount, computedAt: proof.computedAt } : null };

    writeFileSync(storePath, imported.store.map(row => JSON.stringify(row)).join('\n') + '\n');
    writeFileSync(metaPath, JSON.stringify(meta));
    writeFileSync(join(out, 'graph.json'), JSON.stringify(view));
    if (proof.ok) {
      writeFileSync(join(out, 'proof.json'), JSON.stringify(proof));
      writeFileSync(join(out, 'proof-root.txt'), `${proof.root}\n`);
    }
    const vault = renderVault({ graph });
    for (const [file, body] of Object.entries(vault.files)) { mkdirSync(dirname(join(out, 'vault', file)), { recursive: true }); writeFileSync(join(out, 'vault', file), body); }
    const template = readFileSync(join(repoRoot, 'public', 'thought-ocean.html'), 'utf8');
    const embedded = JSON.stringify(view).replace(/</g, '\\u003c');
    writeFileSync(join(out, 'viewer.html'), template.replace('<script id="ocean-data" type="application/json">null</script>', () => `<script id="ocean-data" type="application/json">${embedded}</script>`));

    const recurring = graph.themes.filter(t => t.recurring);
    print(`${imported.recorded} new, ${imported.duplicates} already held, ${imported.store.length} total thoughts`);
    print(`${graph.themes.length} themes, ${recurring.length} recurring${recurring.length ? `: ${recurring.slice(0, 5).map(t => t.label).join(' | ')}` : ''}`);
    if (graph.withheldFromModel) print(`${graph.withheldFromModel} kept off the map (DO_NOT_MODEL)`);
    if (proof.ok) print(`proof root ${proof.root} (stamp proof-root.txt yourself to anchor it in time)`);
    print(`open ${join(out, 'viewer.html')}`);
    return true;
  } catch (error) { if (!(error instanceof Refused)) throw error; print(error.message); return false; }
}
