#!/usr/bin/env node
// Packs the phone engine into one file that needs only Node.
//   node scripts/build-phone-engine.mjs          build it (uses npx esbuild)
//   node scripts/build-phone-engine.mjs --check  say whether it matches the code
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'apps', 'phone-engine', 'engine.mjs');

/** Every file the engine imports, found by following its imports. */
export function sourcesOf(entry, found = new Set()) {
  if (found.has(entry)) return found;
  found.add(entry);
  for (const [, target] of fs.readFileSync(entry, 'utf8').matchAll(/^\s*(?:import|export)\b[^;]*?\bfrom\s+['"](\.[^'"]+)['"]/gm)) sourcesOf(path.resolve(path.dirname(entry), target), found);
  return found;
}
const fingerprint = () => {
  const hash = crypto.createHash('sha256');
  for (const file of [...sourcesOf(path.join(root, 'scripts', 'phone-engine.mjs'))].sort()) hash.update(path.relative(root, file)).update(fs.readFileSync(file));
  return hash.digest('hex').slice(0, 32);
};
const mark = `// Built from UberBond by scripts/build-phone-engine.mjs. Do not edit. Source ${fingerprint()}`;

if (process.argv.includes('--check')) {
  if (!fs.existsSync(output) || !fs.readFileSync(output, 'utf8').includes(mark)) { console.error('The phone file is older than the code. Run: npm run phone:build'); process.exit(1); }
  console.log('The phone file matches the code.');
} else {
  fs.mkdirSync(path.dirname(output), { recursive: true });
  execFileSync('npx', ['--yes', 'esbuild@0.28.2', path.join('scripts', 'phone-engine.mjs'), '--bundle', '--platform=node', '--format=esm', '--target=node20', '--legal-comments=none', `--outfile=${output}`], { cwd: root, stdio: 'inherit' });
  const [first, ...rest] = fs.readFileSync(output, 'utf8').split('\n');
  fs.writeFileSync(output, first.startsWith('#!') ? [first, mark, ...rest].join('\n') : [mark, first, ...rest].join('\n'));
}
