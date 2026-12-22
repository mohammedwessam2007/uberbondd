#!/usr/bin/env node
// UberMind vault CLI. Local only: no network, no model call.
//
//   node scripts/ubermind-vault.mjs build --pack /abs/unzipped/pack --out /abs/vault/dir [--library /abs/my-books]
//     --library: a folder of books you own (EPUB, PDF, TXT, MD), indexed locally into your private vault
//   node scripts/ubermind-vault.mjs ask --vault /abs/vault/dir "question"
//
// build: copies the pack byte-for-byte into "13 Source Archive", writes every
// note, re-reads what it wrote and validates it, then writes the validation
// report and recovery checkpoint. Exits non-zero if any check fails.
// ask: prints the doctrine cards, founder ideas, Greene slots and Ω46 sources
// most relevant to a question (the retrieval step before an AI answers).
//
// The corpus contains licensed and private material, so --out must be
// outside this repository.
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { installBrainVisuals } from '../src/ubermind-brain-visuals.mjs';
import { installVaultIntelligence } from '../src/ubermind-vault-intelligence.mjs';
import { join, dirname, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPersonalLibrary } from '../src/ubermind-personal-library.mjs';
import { buildNoeticApp } from './ubermind-noetic.mjs';
import { buildVault, validateVault, retrieve, sha256, buildBrainData, UBERMIND_VAULT_VERSION } from '../src/ubermind-vault.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const command = args[0];
const opt = name => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : null; };
const die = message => { console.error(message); process.exit(1); };
const insideRepo = p => { const r = relative(repoRoot, resolve(p)); return r === '' || (!r.startsWith('..') && !isAbsolute(r)); };

if (command === 'ask') {
  const vault = opt('vault');
  const query = args.filter((a, i) => i > 0 && !a.startsWith('--') && args[i - 1] !== '--vault').join(' ');
  if (!vault || !query) die('usage: ubermind-vault.mjs ask --vault /abs/vault "question"');
  const router = JSON.parse(readFileSync(join(vault, 'ROUTER.json'), 'utf8'));
  console.log(JSON.stringify(retrieve(router, query), null, 2));
  process.exit(0);
}

if (command !== 'build') die('usage: ubermind-vault.mjs build --pack /abs/pack --out /abs/vault | ask --vault /abs/vault "question"');
const pack = opt('pack');
const out = opt('out');
if (!pack || !out || !isAbsolute(pack) || !isAbsolute(out)) die('--pack and --out must be absolute paths');
if (insideRepo(out)) die('refused: --out is inside the repository; the corpus must not enter git');
if (existsSync(join(out, '13 Source Archive')) && !args.includes('--replace')) die(`refused: ${out} already holds a vault; pass --replace to rebuild it`);

const readPack = p => readFileSync(join(pack, p));
const inventory = JSON.parse(readPack('SOURCE_INVENTORY.json').toString('utf8'));
const builtAt = new Date().toISOString();
const libraryDir = opt('library');
if (libraryDir && !isAbsolute(libraryDir)) die('--library must be an absolute path');
if (libraryDir && insideRepo(libraryDir)) die('refused: --library is inside the repository; keep your books out of git');
const personal = libraryDir ? loadPersonalLibrary(libraryDir, { log: m => console.log(`library: ${m}`) }) : [];
if (libraryDir) console.log(`library: ${personal.length} books read from ${libraryDir} (local only, never uploaded)`);
const { files, model } = buildVault({ read: readPack, inventory, builtAt, personal });

if (args.includes('--replace')) rmSync(out, { recursive: true, force: true });
for (const [path, body] of files) { const p = join(out, path); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, body); }
const readOut = p => readFileSync(join(out, p));
const result = validateVault({ model, files, inventory, readPack, readOut });

const { counts } = model;
const mark = c => (c.ok === true ? 'PASS' : c.ok === false ? 'FAIL' : 'INFO');
const report = [
  '---', 'id: "validation-report"', 'type: "report"', `built_at: "${builtAt}"`, `compiler: "${UBERMIND_VAULT_VERSION}"`, `result: "${result.ok ? 'PASS' : 'FAIL'}"`, '---', '',
  '# Validation report', '',
  `Built ${builtAt} by \`${UBERMIND_VAULT_VERSION}\`. Every check below re-read the files written to disk.`, '',
  `**${result.passed} passed · ${result.failed} failed · ${result.informational} informational.**`, '',
  '| Result | Check | Detail |', '|---|---|---|',
  ...result.checks.map(c => `| ${mark(c)} | ${c.name} | ${String(c.detail).replace(/\|/g, '/')} |`), '',
  '## Counts', '', ...Object.entries(counts).map(([k, v]) => `- ${k}: ${v}`), `- notes written: ${[...files.keys()].filter(p => p.endsWith('.md') && !p.startsWith('13 Source Archive/')).length}`, `- archived files: ${[...files.keys()].filter(p => p.startsWith('13 Source Archive/')).length}`, '',
  '## Not checked', '',
  '- Whether the founder ideas or doctrines are true, legal or effective. The vault preserves them; it does not certify them.',
  '- Redistribution rights outside the United States for the Gutenberg editions.',
  '- Full text of the modern works listed in the [[Missing sources ledger]]: they are not in the pack.',
  '- Lexical relations (DERIVED_ANALYSIS) are word overlap, not a judged connection.', ''
].join('\n');
writeFileSync(join(out, '15 Validation/Validation report.md'), report);
writeFileSync(join(out, '15 Validation/validation.json'), JSON.stringify({ builtAt, compiler: UBERMIND_VAULT_VERSION, counts, ...result }, null, 2));

const inventoryNote = [
  '---', 'id: "source-inventory"', 'type: "inventory"', '---', '', '# Source inventory', '',
  `Pack scope: ${inventory.scope ?? 'not stated'}. ${inventory.files.length} source files, ${inventory.source_bytes} bytes. Each is archived byte-for-byte under \`13 Source Archive/\`.`, '',
  '| File | Bytes | SHA-256 |', '|---|---|---|', ...inventory.files.map(f => `| \`${f.path}\` | ${f.bytes} | \`${f.sha256}\` |`), ''
].join('\n');
writeFileSync(join(out, '15 Validation/Source inventory.md'), inventoryNote);

const checkpoint = [
  '---', 'id: "recovery-checkpoint"', 'type: "checkpoint"', `built_at: "${builtAt}"`, '---', '',
  '# Recovery checkpoint', '',
  `Vault built ${builtAt}; validation ${result.ok ? 'PASSED' : 'FAILED'} (${result.passed} passed, ${result.failed} failed).`, '',
  '## To restore in a new session', '',
  '1. Open `00 Home/START HERE.md`.',
  '2. The source of truth is `13 Source Archive/` (byte-identical to the pack; hashes in [[Source inventory]]). Notes quote it by file and line.',
  `3. Rebuild from the pack with \`node scripts/ubermind-vault.mjs build --pack <unzipped pack> --out <folder outside the repo>\` from the uberbondd repository (compiler \`${UBERMIND_VAULT_VERSION}\`).`,
  '4. Before answering a strategy question, run `node scripts/ubermind-vault.mjs ask --vault <vault> "question"`, open the returned notes, and say which lenses were applied, challenged or rejected.', '',
  '## Known open items', '',
  ...result.checks.filter(c => c.ok !== true).map(c => `- ${mark(c)}: ${c.name}: ${c.detail}`),
  '- Modern works named by cards 2, 3, 4, 7, 8, 17-19, 27-29, 47, 49, 50, 52 and the Greene books have no full text in the pack.',
  '- Gutenberg #59024 is an index of Schopenhauer works, not the essays.', '',
  `Archive manifest hash (sha256 of SOURCE_INVENTORY.json): \`${sha256(readPack('SOURCE_INVENTORY.json'))}\``, ''
].join('\n');
writeFileSync(join(out, '15 Validation/Recovery checkpoint.md'), checkpoint);

const brain = buildBrainData(model, { read: readPack });
const { migration } = brain; delete brain.migration;
writeFileSync(join(out, '15 Validation/passage-id-migration.tsv'), `# Passage ID migration. Old title-based IDs collided (the same old ID could name passages of different editions);\n# occurrence = the old ID's nth appearance in build order. Columns: old_id\toccurrence\tnew_id\n${(() => { const seen = new Map(); return migration.map(([o, n]) => { const k = (seen.get(o) || 0) + 1; seen.set(o, k); return `${o}\t${k}\t${n}`; }).join('\n'); })()}\n`);
const brainTemplate = readFileSync(join(repoRoot, 'public', 'ubermind-brain.html'), 'utf8');
const brainJson = JSON.stringify(brain).replace(/</g, '\\u003c');
const meaningJs = readFileSync(join(repoRoot, 'src', 'ubermind-meaning.mjs'), 'utf8').replace(/^export /gm, '').replace(/<\/script/gi, '<\\/script');
const executorJs = readFileSync(join(repoRoot, 'src', 'ubermind-executor.mjs'), 'utf8').replace(/^export /gm, '').replace(/<\/script/gi, '<\\/script');
writeFileSync(join(out, 'UberMind Brain.html'), brainTemplate
  .replace('<script id="ubermind-data" type="application/json">null</script>', () => `<script id="ubermind-data" type="application/json">${brainJson}</script>`)
  .replace(/<script id="ubermind-executor">[^<]*<\/script>/, () => `<script id="ubermind-executor">${executorJs}</script>`)
  .replace(/<script id="ubermind-meaning">[^<]*<\/script>/, () => `<script id="ubermind-meaning">${meaningJs}</script>`));
writeFileSync(join(out, 'brain.json'), JSON.stringify(brain));
console.log(`brain: ${brain.nodes.length} nodes, ${brain.links.length} links -> ${join(out, 'UberMind Brain.html')}`);
const { cortex } = buildNoeticApp(out, { brain });
installBrainVisuals(out, { cortex });
const intelligence = installVaultIntelligence(out);
for (const c of result.checks) console.log(`${mark(c)}  ${c.name} — ${c.detail}`);
console.log(`\n${result.passed} passed, ${result.failed} failed, ${result.informational} informational`);
console.log(`counts: ${JSON.stringify(counts)}`);
console.log(`intelligence: ${JSON.stringify(intelligence)}`);
console.log(`vault: ${out}`);
process.exit(result.ok ? 0 : 1);
