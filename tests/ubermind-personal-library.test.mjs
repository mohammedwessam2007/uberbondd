import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { htmlToText, loadPersonalLibrary } from '../src/ubermind-personal-library.mjs';

const has = cmd => { try { execFileSync('which', [cmd]); return true; } catch { return false; } };

test('htmlToText keeps paragraphs and decodes entities', () => {
  assert.equal(htmlToText('<h1>A &amp; B</h1><p>One&#8217;s <i>own</i></p><p>Two&nbsp;x</p>'), "A & B\n\nOne’s own\n\nTwo x");
});

test('EPUB books are read in spine order with their metadata; short or junk files are skipped', { skip: !has('zip') || !has('unzip') }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'um-lib-')); const ep = join(dir, 'src');
  mkdirSync(join(ep, 'META-INF'), { recursive: true }); mkdirSync(join(ep, 'OEBPS'));
  writeFileSync(join(ep, 'mimetype'), 'application/epub+zip');
  writeFileSync(join(ep, 'META-INF/container.xml'), '<container><rootfiles><rootfile full-path="OEBPS/c.opf"/></rootfiles></container>');
  writeFileSync(join(ep, 'OEBPS/c.opf'), '<package><metadata><dc:title>Real Title</dc:title><dc:creator>Real Author</dc:creator></metadata><manifest><item id="b" href="b.xhtml"/><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/></spine></package>');
  writeFileSync(join(ep, 'OEBPS/a.xhtml'), `<p>FIRST ${'alpha '.repeat(400)}</p>`);
  writeFileSync(join(ep, 'OEBPS/b.xhtml'), `<p>SECOND ${'beta '.repeat(400)}</p>`);
  const books = join(dir, 'books'); mkdirSync(books);
  execFileSync('zip', ['-qrX', join(books, 'x - y.epub'), 'mimetype', 'META-INF', 'OEBPS'], { cwd: ep });
  writeFileSync(join(books, 'Ann - Notes.txt'), 'word '.repeat(600));
  writeFileSync(join(books, 'tiny.txt'), 'too short');
  const skipped = []; const works = loadPersonalLibrary(books, { log: m => skipped.push(m) });
  rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(works.map(w => [w.title, w.author, w.format]), [['Notes', 'Ann', 'txt'], ['Real Title', 'Real Author', 'epub']]);
  const ep1 = works[1].text; assert.ok(ep1.indexOf('FIRST') < ep1.indexOf('SECOND'), 'spine order, not manifest order');
  assert.equal(skipped.length, 1); assert.match(skipped[0], /tiny\.txt/);
});
