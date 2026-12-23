#!/usr/bin/env node
// Commands for the shared brain. Run without words to see them.
// Everything here works on local files. Nothing is sent anywhere.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { NOTE_KINDS, addNote, addTask, answerTask, closeNote, findBrain, importChats, initBrain, insidePublicRepo, listTasks, nowPage, readTask, searchBrain, takeTask } from '../src/shared-brain.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HELP = `The shared brain: one private folder for all your assistants.

  start [folder]                   make the folder (without a name: .shared-brain, which git ignores)
  import <export.zip or .json>     add your ChatGPT or Claude export; repeat it any time
         [--only "words"]          keep only chats with all these words
  search <words>                   find something in chats, notes and tasks (Arabic or English)
  now                              where the work stands
  note <kind> <text>               kinds: ${NOTE_KINDS.join(', ')}
  close <note id>                  take a finished note off the front page
  ask <name> <text>                leave a task for claude, chatgpt, codex ...  [--done-when "text"]
  tasks [name]                     open tasks
  take <task id>                   say that you are doing it
  answer <task id> <text>          give the answer  [--file answer.md]
  read <task id>                   read a task with its answer

  --by <name> says who you are (without it: me).
`;

/** Reads a .json export, or the conversation files inside a .zip export. */
export function readExport(file) {
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error(`file-not-found: ${file}`);
  if (!/\.zip$/i.test(file)) return [JSON.parse(fs.readFileSync(file, 'utf8'))];
  const unzip = (...args) => execFileSync('unzip', args, { maxBuffer: 2 ** 29, encoding: 'utf8' });
  const names = unzip('-Z1', file).split('\n').filter(name => /(^|\/)conversations(-\d+)?\.json$/.test(name));
  if (!names.length) throw new Error('no-conversations-file-in-this-zip');
  return names.map(name => JSON.parse(unzip('-p', file, name.replace(/[[\]*?\\]/g, '\\$&'))));
}

export function main(argv, { env = process.env, cwd = process.cwd(), print = text => process.stdout.write(`${text}\n`) } = {}) {
  const args = [...argv];
  const option = name => { const at = args.indexOf(name); if (at < 0) return ''; const [, value = ''] = args.splice(at, 2); return value; };
  const by = option('--by') || env.SHARED_BRAIN_NAME || 'me';
  const only = option('--only'); const doneWhen = option('--done-when'); const file = option('--file');
  const [command, ...rest] = args;
  if (!command || command === 'help') return print(HELP);
  if (command === 'start') {
    const made = initBrain({ dir: rest[0] ? path.resolve(cwd, rest[0]) : path.join(repoRoot, '.shared-brain'), repoRoot });
    return print(`Ready: ${made.dir}`);
  }
  const dir = findBrain({ env, cwd: repoRoot });
  if (!dir) throw new Error('no-shared-brain-yet: run "npm run shared-brain -- start" first');
  if (insidePublicRepo(dir, repoRoot)) throw new Error('shared-brain-must-not-be-inside-the-public-repository');
  const [first, ...more] = rest;
  switch (command) {
    case 'import': {
      if (!first) throw new Error('file-required: import <export.zip or .json>');
      for (const data of readExport(path.resolve(cwd, first))) {
        const r = importChats({ dir, data, match: only });
        const extra = [[r.older, 'kept because the copy here is newer'], [r.empty, 'empty'], [r.noId, 'without an id skipped'], [r.notMatched, 'without your words']].filter(([n]) => n).map(([n, why]) => `, ${n} ${why}`).join('');
        print(`${r.read} chats read: ${r.added} new, ${r.updated} updated, ${r.unchanged} unchanged${extra}. Passwords or keys were removed from ${r.secretsRemoved}. Stored now: ${r.total}.`);
      }
      return undefined;
    }
    case 'search': {
      const { hits } = searchBrain({ dir, query: rest.join(' ') });
      return print(hits.length ? hits.map(hit => `${hit.title} · ${hit.who} · ${String(hit.at).slice(0, 10)}\n  ${hit.excerpt}\n  ${path.join(dir, hit.file)}`).join('\n\n') : 'Nothing found.');
    }
    case 'now': return print(nowPage({ dir }));
    case 'note': return print(`Saved as ${addNote({ dir, kind: first, text: more.join(' '), by }).note.id}.`);
    case 'close': closeNote({ dir, id: first, by }); return print('Closed.');
    case 'ask': { const { task } = addTask({ dir, to: first, ask: more.join(' '), doneWhen, from: by }); return print(`Task ${task.id} is waiting for ${task.to}.`); }
    case 'tasks': { const list = listTasks({ dir, to: first || '', open: true }); return print(list.length ? list.map(task => `${task.id} · for ${task.to} · ${task.status}\n  ${task.ask}`).join('\n') : 'No open tasks.'); }
    case 'take': { const { task } = takeTask({ dir, id: first, by }); return print(`Yours now: ${task.ask}${task.doneWhen ? `\nDone when: ${task.doneWhen}` : ''}\n${task.limits}`); }
    case 'answer': answerTask({ dir, id: first, by, answer: file ? fs.readFileSync(path.resolve(cwd, file), 'utf8') : more.join(' ') }); return print('Answer saved.');
    case 'read': { const task = readTask({ dir, id: first }); return print(`${task.status} · from ${task.from} for ${task.to}\nTask: ${task.ask}\n${task.answer ? `Answer by ${task.takenBy}: ${task.answer}` : 'No answer yet.'}`); }
    default: throw new Error(`unknown-command: ${command}`);
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); }
  catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
}
