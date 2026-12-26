// Finds sentences in long contracts and always says on which page.
//
// It uses word patterns and no AI model, so nothing leaves the computer and
// the same paper gives the same answer. It can miss a clause that is written
// in an unusual way, so "not found" never means "not there".
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const MIN_PAGE = 25;
/** Pages of a text. PDF tools put a form feed between pages. */
export const pagesOf = text => { const pages = String(text).replace(/\r/g, '').split('\f'); if (pages.length > 1 && !pages.at(-1).trim()) pages.pop(); return pages; };
/** Read a .txt or .pdf file. Pages without text are scans and are reported, never skipped in silence. */
export function readPaper(file) {
  let text; if (/\.pdf$/i.test(file)) { const run = spawnSync('pdftotext', ['-enc', 'UTF-8', '--', path.resolve(file), '-'], { encoding: 'utf8', maxBuffer: 200_000_000, timeout: 120_000 }); if (run.error) throw new Error('Install pdftotext first (package poppler).'); if (run.status !== 0) throw new Error(`${path.basename(file)} could not be read.`); text = run.stdout; } else text = fs.readFileSync(file, 'utf8');
  const pages = pagesOf(text); return { name: path.basename(file), pages, scans: pages.flatMap((page, index) => page.replace(/\s/g, '').length < MIN_PAGE ? [index + 1] : []) };
}
const flat = text => text.replace(/-\n\s*(?=[a-z])/g, '').replace(/\s+/g, ' ').trim();
/** Short words whose dot does not end a sentence. */
const SHORT = /(?:^|[^\p{L}])(?:No|Inc|Ltd|Co|Corp|Art|Sec|vs|St|Mr|Mrs|Ms|Dr|\p{Lu})$/u;
/** Sentences with their page. A sentence that runs over a page end belongs to the page where it starts. */
export function sentences(pages) {
  const marks = []; let all = ''; pages.forEach((page, index) => { marks.push([all.length, index + 1]); all += `${flat(page)} `; });
  const found = []; let start = 0; const add = end => { const part = all.slice(start, end); const text = part.trim(); if (text.length >= 8) { const at = start + part.search(/\S/); found.push({ text, page: marks.findLast(([begin]) => begin <= at)[1] }); } start = end; };
  for (const match of all.matchAll(/[.;](?=\s)/g)) { const next = all.slice(match.index + 1).trimStart()[0] ?? ''; if (match[0] === '.' && (SHORT.test(all.slice(Math.max(0, match.index - 12), match.index)) || /\p{Ll}/u.test(next))) continue; add(match.index + 1); }
  add(all.length);
  return found;
}
export const quote = (text, size = 400) => text.length > size ? `${text.slice(0, size)}…` : text;
/** Every sentence that fits a pattern and does not fit its exception. */
export const findClauses = (list, pattern, except = null) => list.filter(item => pattern.test(item.text) && !(except && except.test(item.text))).map(item => ({ page: item.page, quote: quote(item.text) }));
