// UberMind personal library: lets the owner add books they legally own
// (EPUB, PDF, TXT, MD) to their local vault. Nothing is downloaded and
// nothing leaves the machine: the files are read from a folder the owner
// points at, archived inside the vault (which must live outside git), and cut
// into quotable passages like every other work.
//
// Rights status of every work is PERSONAL_COPY_LOCAL_ONLY: the vault that
// contains them must not be shared or published.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, extname, basename } from 'node:path';
import { createHash } from 'node:crypto';

export const PERSONAL_RIGHTS = 'PERSONAL_COPY_LOCAL_ONLY: owner-supplied copy; do not share or publish this vault.';
const sha256 = b => createHash('sha256').update(b).digest('hex');

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…' };
/** HTML/XHTML to plain text with paragraph breaks kept. */
export function htmlToText(html) {
  return String(html)
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<(br|\/p|\/div|\/h[1-6]|\/li|\/blockquote|\/tr)\b[^>]*>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e.toLowerCase()] ?? m))
    .replace(/[ \t\r]+/g, ' ')
    .replace(/\n /g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const unzipList = file => execFileSync('unzip', ['-Z1', file], { maxBuffer: 1 << 28 }).toString('utf8').split('\n').filter(Boolean);
const unzipRead = (file, entry) => execFileSync('unzip', ['-p', file, entry], { maxBuffer: 1 << 28 }).toString('utf8');

/** EPUB text in reading (spine) order, plus title/author from the OPF. */
export function epubToText(file) {
  const entries = new Set(unzipList(file));
  const opfPath = (unzipRead(file, 'META-INF/container.xml').match(/full-path="([^"]+)"/) || [])[1];
  if (!opfPath || !entries.has(opfPath)) throw new Error(`${basename(file)}: no OPF package`);
  const opf = unzipRead(file, opfPath);
  const base = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const items = new Map([...opf.matchAll(/<item\b[^>]*>/g)].map(m => [(m[0].match(/\bid="([^"]+)"/) || [])[1], (m[0].match(/\bhref="([^"]+)"/) || [])[1]]));
  const spine = [...opf.matchAll(/<itemref\b[^>]*idref="([^"]+)"/g)].map(m => items.get(m[1])).filter(Boolean);
  const parts = [];
  for (const href of spine) { const p = decodeURIComponent(base + href.split('#')[0]); if (entries.has(p)) parts.push(htmlToText(unzipRead(file, p))); }
  const meta = tag => htmlToText((opf.match(new RegExp(`<dc:${tag}[^>]*>([\\s\\S]*?)</dc:${tag}>`)) || [])[1] || '');
  return { text: parts.filter(Boolean).join('\n\n'), title: meta('title'), author: meta('creator') };
}

export function pdfToText(file) {
  return { text: execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', file, '-'], { maxBuffer: 1 << 28 }).toString('utf8').replace(/\f/g, '\n\n'), title: '', author: '' };
}

const slug = t => t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'book';

/**
 * Reads every supported book under `dir` (recursively). Filenames like
 * "Author - Title.epub" give author/title when the book has no metadata.
 * Returns [{id, title, author, source, format, bytes, sha256, text, file}].
 */
export function loadPersonalLibrary(dir, { log = () => {} } = {}) {
  const files = [];
  const walk = d => { for (const f of readdirSync(d).sort()) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(epub|pdf|txt|md)$/i.test(f)) files.push(p); } };
  walk(dir);
  const works = []; const seen = new Set();
  for (const file of files) {
    const raw = readFileSync(file); const ext = extname(file).slice(1).toLowerCase();
    let parsed;
    try { parsed = ext === 'epub' ? epubToText(file) : ext === 'pdf' ? pdfToText(file) : { text: raw.toString('utf8'), title: '', author: '' }; } catch (e) { log(`skipped ${basename(file)}: ${e.message}`); continue; }
    const text = parsed.text.replace(/\r\n?/g, '\n');
    if (text.replace(/\s/g, '').length < 2000) { log(`skipped ${basename(file)}: too little extractable text (scanned PDF or DRM-protected file?)`); continue; }
    const stem = basename(file, extname(file)); const [fa, ft] = stem.includes(' - ') ? stem.split(' - ', 2) : [null, stem];
    const title = parsed.title || ft; const author = parsed.author || fa || 'Unknown';
    let id = `U:${slug(title)}`; for (let k = 2; seen.has(id); k += 1) id = `U:${slug(title)}-${k}`; seen.add(id);
    works.push({ id, title, author, source: basename(file), format: ext, bytes: raw.length, sha256: sha256(raw), text, file: `personal/${id.slice(2)}.txt` });
  }
  return works;
}
