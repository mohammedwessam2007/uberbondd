#!/usr/bin/env node
// Shows how deep the book really goes. `npm run repo:depth` lists every chapter; `npm run repo:depth -- <chapter>`
// lists the functions of that chapter that have no real explanation yet, file by file, so a reader knows what to open.
import fs from 'node:fs';
import path from 'node:path';
import { factsOnly, hollow, noted, notesOf } from './repository-book.mjs';

const root = process.cwd(); const book = path.join(root, 'book');
/** Counts explained and unexplained functions on the code pages of one chapter. */
export function depthOf(dir) {
  const out = { entries: 0, missing: [], named: 0 }; let file = '';
  const own = path.join(root, 'config/book-notes', `${path.basename(dir)}.txt`), notes = notesOf(fs.existsSync(own) ? fs.readFileSync(own, 'utf8') : '');
  for (const f of fs.readdirSync(dir).filter(x => /^code-\d+\.md$/.test(x)).sort((a, b) => parseInt(a.slice(5), 10) - parseInt(b.slice(5), 10))) {
    for (const l of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) {
      const h = l.match(/^## \[`([^`]+)`\]/); if (h) { file = h[1]; continue; }
      if (!/^\s*- `/.test(l)) continue; out.entries++; if (noted(l, file, notes)) continue; if (hollow(l)) out.named++; if (hollow(l) || factsOnly(l)) out.missing.push([file, l.match(/`(?:class |interface |object |enum )?([\w$]+)/)?.[1] ?? '?']);
    }
  }
  return out;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const id = process.argv[2];
  if (id) {
    const d = depthOf(path.join(book, id)); const by = new Map(); for (const [f, n] of d.missing) by.set(f, [...(by.get(f) ?? []), n]);
    console.log(`${id}: ${d.missing.length} of ${d.entries} entries have no sentence that says what they do (${d.named} have only a name, the rest also list facts). Deep page: ${fs.existsSync(path.join(book, id, 'deep.md')) ? 'yes' : 'no'}.`);
    for (const [f, n] of by) console.log(`# ${f}\n  ${n.join(', ')}`);
  } else {
    let deep = 0, miss = 0, all = 0; const ids = fs.readdirSync(book).filter(d => fs.existsSync(path.join(book, d, 'README.md')));
    for (const d of ids) { const x = depthOf(path.join(book, d)); const yes = fs.existsSync(path.join(book, d, 'deep.md')); deep += yes; miss += x.missing.length; all += x.entries; console.log(`${yes ? 'deep' : '    '}  ${d.padEnd(28)} ${x.missing.length} of ${x.entries} without a sentence`); }
    console.log(`\n${deep} of ${ids.length} chapters have a deep page. ${all - miss} of ${all} entries are explained in words.`);
  }
}
