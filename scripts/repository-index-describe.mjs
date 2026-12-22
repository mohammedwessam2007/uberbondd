// Descriptions for files the JavaScript/Markdown reader does not understand: Python, Java, Kotlin, C++, Gradle,
// Android resources, patches, logs, games, fonts and media. Read from the file where possible, otherwise from what
// its type and folder say. Nothing here is hand-kept, so a new file is described the moment it is added.
import path from 'node:path';

export const EXTRA_TEXT_RE = /\.(py|java|kt|kts|cpp|cc|h|scad|css|xml|gradle|properties|webmanifest|svg|jsonl)$/i;
const LICENCE = /copyright|licen[cs]e|spdx|all rights reserved/i;
const sentence = s => {
  const t = String(s).replace(/^\s*\*+\s?/gm, '').replace(/\s+/g, ' ').trim();
  const m = t.match(/^(.{20,}?[.!?])(\s|$)/);
  return m ? m[1] : t;
};
const names = (list, n = 5) => { const u = [...new Set(list)]; return `${u.slice(0, n).join(', ')}${u.length > n ? ` (+${u.length - n})` : ''}`; };

function python(file, text) {
  const body = text.replace(/^(#!.*|#.*coding[:=].*)\n/gm, '');
  const doc = body.match(/^\s*(?:from __future__[^\n]*\n\s*)?[rRuU]?("""|''')([\s\S]*?)\1/);
  if (doc && doc[2].trim()) return sentence(doc[2]);
  const comment = body.match(/^\s*#\s*(\S[^\n]{8,})/);
  if (comment && !LICENCE.test(comment[1])) return comment[1];
  const cases = [...body.matchAll(/^\s+def (test_\w+)/gm)].map(m => m[1].slice(5).replaceAll('_', ' '));
  if (cases.length) return `${cases.length} Python test${cases.length === 1 ? '' : 's'}, e.g. "${cases[0]}"`;
  const defs = [...body.matchAll(/^(?:def|class) (\w+)/gm)].map(m => m[1]);
  return defs.length ? `Python script defining ${names(defs)}` : `Python script in ${path.posix.dirname(file)}`;
}

function jvm(file, text) {
  const lang = file.endsWith('.kt') ? 'Kotlin' : 'Java';
  const main = text.match(/((?:\/\*\*?[\s\S]*?\*\/|(?:^\s*\/\/[^\n]*\n)+)\s*)?(?:@\w+(?:\([^)]*\))?\s*)*(?:(?:public|private|internal|final|abstract|static|data|sealed|open|enum|value|annotation)\s+)*(?:class|interface|object|enum)\s+(\w+)/m);
  const note = main?.[1]?.replace(/^\s*\/\*\*?|\*\/\s*$/g, '').replace(/^\s*\/\/\s?/gm, '');
  if (note?.trim() && !LICENCE.test(note)) return sentence(note);
  const cases = [...text.matchAll(/@Test[\s\S]{0,80}?(?:fun\s+`?([^`(]+)`?|void\s+(\w+))\s*\(/g)].map(m => m[1] ?? m[2]);
  if (cases.length) return `${cases.length} ${lang} test${cases.length === 1 ? '' : 's'}, e.g. "${cases[0]}"`;
  const members = [...text.matchAll(lang === 'Kotlin' ? /^\s*(?:(?:override|private|internal|suspend|inline|public)\s+)*fun\s+(?:[\w<>.]+\.)?(\w+)\s*\(/gm : /^\s+(?:(?:public|private|protected|static|final|synchronized|native)\s+)+[\w<>[\],.? ]+\s+(\w+)\s*\(/gm)].map(m => m[1]);
  const what = main?.[2] ?? path.posix.basename(file).replace(/\.\w+$/, '');
  return members.length ? `${lang} ${what}: ${names(members)}` : `${lang} ${what}`;
}

function cpp(file, text) {
  const c = text.match(/^\s*(?:\/\/\s?([^\n]+)|\/\*+([\s\S]*?)\*\/)/);
  const s = c && (c[1] ?? c[2]);
  if (s && s.trim().length > 8 && !LICENCE.test(s)) return sentence(s);
  const fns = [...text.matchAll(/^[\w:*&<> ,]+?\s[*&]?(\w+)\s*\([^;{]*\)\s*(?:const\s*)?\{/gm)].map(m => m[1]).filter(n => !/^(if|for|while|switch)$/.test(n));
  return fns.length ? `C++ source with ${names(fns)}` : `C++ source in ${path.posix.dirname(file)}`;
}

/** Returns a description, or '' when this module has nothing better to say than the caller. */
export function describeOther(file, text) {
  const base = path.posix.basename(file);
  const dir = path.posix.basename(path.posix.dirname(file));
  const ext = path.posix.extname(base).toLowerCase();
  if (text) {
    if (ext === '.py') return python(file, text);
    if (ext === '.java' || ext === '.kt') return jvm(file, text);
    if (/^\.(cpp|cc|h|scad)$/.test(ext)) return ext === '.scad' ? (text.match(/\/\/\s*(\S[^\n]{8,})/)?.[1] ?? 'OpenSCAD 3D model') : cpp(file, text);
    if (ext === '.jsonl') { const n = text.split('\n').filter(Boolean).length; return `${n} JSON records, one per line`; }
    if (ext === '.json') {
      try { const v = JSON.parse(text); return Array.isArray(v) ? `JSON list of ${v.length} items` : `JSON with ${names(Object.keys(v), 6)}`; } catch { return 'JSON data'; }
    }
    if (ext === '.css') { const c = text.match(/^\s*\/\*+\s*([\s\S]*?)\*\//); if (c && !LICENCE.test(c[1])) return sentence(c[1]); }
  }
  if (base === 'AndroidManifest.xml') return 'Android manifest: permissions, activities and services of the app';
  if (/^build\.gradle(\.kts)?$/.test(base)) return dir === 'app' ? 'Android app build: SDK levels, dependencies, signing' : 'Gradle build for the whole project';
  if (/^settings\.gradle(\.kts)?$/.test(base)) return 'Gradle project name and modules';
  if (base === 'verification-metadata.xml') return 'Gradle checksums that pin every downloaded dependency';
  if (base === 'gradle.properties') return 'Gradle and Android build switches';
  if (/^gradle-wrapper\.|^gradlew/.test(base)) return 'Gradle wrapper: builds without installing Gradle';
  if (base === '.gitignore' || base.endsWith('.dockerignore') || base === '.dockerignore') return 'Files kept out of git or the container image';
  if (base === '.gitattributes') return 'Git line-ending and diff rules';
  if (/^LICENSE/i.test(base)) return `Licence text for bundled ${base.replace(/^LICENSE-?/i, '') || 'code'}`;
  if (/\.min\.(js|css)$/.test(base)) return `Bundled third-party library ${base.replace(/\.min\.\w+$/, '')}`;
  if (ext === '.xml' && /\/res\//.test(file)) return `Android resource: ${dir}/${base.replace(/\.xml$/, '').replaceAll('_', ' ')}`;
  if (ext === '.webmanifest') return 'Web app manifest: name, icons and install behaviour';
  const folder = path.posix.dirname(file).split('/').slice(-2).join('/');
  const kinds = {
    '.woff2': 'Bundled font', '.jar': 'Java archive', '.patch': 'Source patch', '.log': 'Run log', '.pgn': 'Chess games (PGN)', '.pdf': 'PDF document', '.png': 'Image',
    '.jpg': 'Image', '.svg': 'Vector image', '.wav': 'Audio sample', '.mp4': 'Screen recording', '.bat': 'Windows script', '.xml': 'XML data', '.html': 'HTML page',
    '.css': 'Stylesheet', '.js': 'JavaScript', '.mjs': 'JavaScript', '.sh': 'Shell script', '.properties': 'Settings', '.json': 'JSON data', '.jsonl': 'JSON records'
  };
  return kinds[ext] ? `${kinds[ext]}: ${base.replace(/\.\w+$/, '').replace(/[-_]+/g, ' ')} (${folder})` : '';
}
