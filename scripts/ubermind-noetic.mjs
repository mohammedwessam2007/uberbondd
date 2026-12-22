#!/usr/bin/env node
// Builds the Noetic Singularity application into <vault>/Noetic from <vault>/brain.json.
// Usage: node scripts/ubermind-noetic.mjs --vault <vault dir>
// Offline: open <vault>/Noetic/index.html directly (file://). No server, no network.
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, copyFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileNoetic, asLoader } from '../src/ubermind-noetic-build.mjs';
import { buildCortexData, cortexLoader } from './ubermind-cortex-data.mjs';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

export function buildNoeticApp(vault, { brain = null, log = console.log } = {}) {
  const t0 = Date.now();
  const b = brain || JSON.parse(readFileSync(join(vault, 'brain.json'), 'utf8'));
  const { core, shardFiles, report } = compileNoetic(b);
  const out = join(vault, 'Noetic');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'data', 'p'), { recursive: true }); mkdirSync(join(out, 'lib'), { recursive: true });
  for (const [r, body] of shardFiles) writeFileSync(join(out, 'data', 'p', `${r}.js`), asLoader('shard', r, body));
  writeFileSync(join(out, 'data', 'core.js'), asLoader('core', 'core', JSON.stringify(core)));
  // the live cortex (cortex.html): one light per record; passage text stays in the shards
  const cortex = buildCortexData(core, r => (shardFiles.has(r) ? JSON.parse(shardFiles.get(r)) : null));
  writeFileSync(join(out, 'data', 'cortex.js'), cortexLoader(cortex));
  const strip = f => readFileSync(join(repoRoot, 'src', f), 'utf8').replace(/^export /gm, '').replace(/^import .*$/gm, '');
  writeFileSync(join(out, 'lib', 'meaning.js'), `// generated from src/ubermind-meaning.mjs\n${strip('ubermind-meaning.mjs')}`);
  writeFileSync(join(out, 'lib', 'executor.js'), `// generated from src/ubermind-executor.mjs\n${strip('ubermind-executor.mjs')}`);
  // the living core is wrapped so its helper names cannot collide with the executor's globals
  const livingSrc = readFileSync(join(repoRoot, 'src', 'ubermind-living.mjs'), 'utf8');
  const exported = [...livingSrc.matchAll(/^export (?:const|function) (\w+)/gm)].map(m => m[1]);
  const chatSrc = readFileSync(join(repoRoot, 'src', 'chat-export-parsers.mjs'), 'utf8');
  const chatExported = [...chatSrc.matchAll(/^export (?:const|function) (\w+)/gm)].map(m => m[1]);
  writeFileSync(join(out, 'lib', 'chatimport.js'), `// generated from src/chat-export-parsers.mjs\nwindow.UMChat = (() => {\n${chatSrc.replace(/^export /gm, '')}\nreturn { ${chatExported.join(', ')} };\n})();\n`);
  writeFileSync(join(out, 'lib', 'living.js'), `// generated from src/ubermind-living.mjs\nwindow.UMLiving = (() => {\n${livingSrc.replace(/^export /gm, '')}\nreturn { ${exported.join(', ')} };\n})();\n`);
  const app = join(repoRoot, 'public', 'noetic');
  for (const f of readdirSync(app)) copyFileSync(join(app, f), join(out, f));
  // service worker cache name changes with every build so phones pick up new versions
  writeFileSync(join(out, 'sw.js'), readFileSync(join(app, 'sw.js'), 'utf8').replace('__NOETIC_BUILD__', `${Date.now().toString(36)}-${core.shardHashes[Object.keys(core.shardHashes)[0]]?.slice(0, 8) || 'x'}`));
  const docs = join(repoRoot, 'docs', 'ubermind-noetic');
  if (existsSync(docs)) { mkdirSync(join(out, 'docs'), { recursive: true }); for (const f of readdirSync(docs)) copyFileSync(join(docs, f), join(out, 'docs', f)); }
  writeFileSync(join(out, 'data', 'build-report.json'), JSON.stringify({ builtAt: new Date().toISOString(), ms: Date.now() - t0, ...report, shardHashes: core.shardHashes }, null, 2));
  log(`noetic: ${report.nodes} nodes (${report.knowledge} knowledge + ${report.passages} passages in ${report.works} shards), ${report.links} links, unique ids ${report.uniqueIds} -> ${out} (${Date.now() - t0} ms)`);
  return { out, report, cortex };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const a = process.argv.slice(2); const vault = a.includes('--vault') ? a[a.indexOf('--vault') + 1] : null;
  if (!vault) { console.error('usage: node scripts/ubermind-noetic.mjs --vault <vault dir>'); process.exit(1); }
  if (resolve(vault).startsWith(repoRoot)) { console.error('refusing to write the vault inside the repository'); process.exit(1); }
  buildNoeticApp(vault);
}
