#!/usr/bin/env node
// Packs the phone engine into one file that needs only Node, and each of the
// four packages into a small file of its own.
//   node scripts/build-phone-engine.mjs          build it (uses npx esbuild)
//   node scripts/build-phone-engine.mjs --check  say whether it matches the code
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUILDS = [['scripts/phone-engine.mjs', 'apps/phone-engine/engine.mjs'], ...['orphan-sniper', 'leak-auditor', 'payments', 'outreach'].map(name => [`packages/${name}/index.mjs`, `apps/phone-engine/parts/${name}.mjs`])].map(([entry, output]) => ({ entry, output: path.join(root, output) }));

/** Every file the engine imports, found by following its imports. */
export function sourcesOf(entry, found = new Set()) {
  if (found.has(entry)) return found;
  found.add(entry);
  for (const [, target] of fs.readFileSync(entry, 'utf8').matchAll(/^\s*(?:import|export)\b[^;]*?\bfrom\s+['"](\.[^'"]+)['"]/gm)) sourcesOf(path.resolve(path.dirname(entry), target), found);
  return found;
}
const markOf = entry => {
  const hash = crypto.createHash('sha256');
  for (const file of [...sourcesOf(path.join(root, entry))].sort()) hash.update(path.relative(root, file)).update(fs.readFileSync(file));
  return `// Built from UberBond by scripts/build-phone-engine.mjs. Do not edit. Source ${hash.digest('hex').slice(0, 32)}`;
};

if (process.argv.includes('--check')) {
  if (BUILDS.some(({ entry, output }) => !fs.existsSync(output) || !fs.readFileSync(output, 'utf8').includes(markOf(entry)))) { console.error('The phone file is older than the code. Run: npm run phone:build'); process.exit(1); }
  console.log('The phone file matches the code.');
} else {
  for (const { entry, output } of BUILDS) {
    fs.mkdirSync(path.dirname(output), { recursive: true });
    execFileSync('npx', ['--yes', 'esbuild@0.28.2', path.join(...entry.split('/')), '--bundle', '--platform=node', '--format=esm', '--target=node20', '--legal-comments=none', `--outfile=${output}`], { cwd: root, stdio: 'inherit' });
    const [first, ...rest] = fs.readFileSync(output, 'utf8').split('\n');
    fs.writeFileSync(output, first.startsWith('#!') ? [first, markOf(entry), ...rest].join('\n') : [markOf(entry), first, ...rest].join('\n'));
  }
}
