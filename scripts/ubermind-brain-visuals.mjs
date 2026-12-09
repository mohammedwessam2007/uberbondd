#!/usr/bin/env node
// Draw an existing UberMind vault as a brain and spinal cord for Obsidian.
//   node scripts/ubermind-brain-visuals.mjs --vault <vault dir>
// Writes inside the vault only: 00 Home/UberMind Brain.md and .canvas, 00 Home/Brain/* (SVGs and
// one hub note per region), .obsidian/graph.json colour groups (merged), .obsidian/appearance.json
// (snippet enabled, merged) and .obsidian/snippets/ubermind-neural.css. No network. Safe to re-run.
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { installBrainVisuals } from '../src/ubermind-brain-visuals.mjs';

const a = process.argv.slice(2);
const vault = resolve(a.includes('--vault') ? a[a.indexOf('--vault') + 1] : (process.env.UBERMIND_VAULT || ''));
if (!existsSync(join(vault, '00 Home'))) { console.error('usage: ubermind-brain-visuals.mjs --vault <vault dir containing "00 Home">'); process.exit(1); }
const { counts } = installBrainVisuals(vault);
for (const [id, n] of Object.entries(counts)) console.log(`${String(n).padStart(5)}  ${id}`);
console.log(`brain visuals written to ${vault} (open "00 Home/UberMind Brain" in Obsidian)`);
