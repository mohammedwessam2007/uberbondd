#!/usr/bin/env node
// Alter Ego CLI. State is AES-256-GCM encrypted at ~/.uberbond-private/alter-ego-state.json
// (outside the repository; the private store refuses repo paths).
//
//   export UBERBOND_PRIVATE_LIFE_KEY=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
//   npm run alter-ego -- capture "thought"            remember a thought (voice transcript or text)
//   npm run alter-ego -- commit "rule" --when "w1,w2"  a calm-self rule and the words that trigger it
//   npm run alter-ego -- seed <file.md> [...]          learn from your own writing
//   npm run alter-ego -- recall "query"                search your mind
//   npm run alter-ego -- reflect                       nightly reflection (offline unless ALTER_EGO_LIVE=1)
//   npm run alter-ego -- morning                       the morning message from you, to you
//   npm run alter-ego -- profile | confirm <id> | reject <id> "what is true" | forget <id> | stats | export

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadPrivateState, savePrivateState, founderAuthorization, PRIVATE_LIFE_KEY_ENV } from '../src/personal-civilization-private-operator.mjs';
import * as H from '../src/alter-ego/heartbeat.mjs';
import { pickModel } from '../src/alter-ego/model.mjs';

const FILE = process.env.ALTER_EGO_STATE_FILE || path.join(os.homedir(), '.uberbond-private', 'alter-ego-state.json');
const key = process.env[PRIVATE_LIFE_KEY_ENV];

function die(msg, code = 1) { console.error(msg); process.exit(code); }
function flag(args, name) {
  const i = args.indexOf(name);
  if (i < 0) return null;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
}

function load() {
  const r = loadPrivateState({ filePath: FILE, authorization: founderAuthorization(), privateKey: key });
  if (!r.ok) die(`Cannot open your private state (${r.status}: ${r.reasonCodes?.join(', ')}).${r.status === 'PRIVATE_STATE_KEY_REQUIRED' ? `\nSet ${PRIVATE_LIFE_KEY_ENV} to 64 hex characters (see the top of this file).` : ''}`);
  return r.state;
}
function save(state) {
  const r = savePrivateState({ state, filePath: FILE, authorization: founderAuthorization(), privateKey: key });
  if (!r.ok) die(`Could not save (${r.status}: ${r.reasonCodes?.join(', ')})`);
}

const [cmd, ...args] = process.argv.slice(2);
const out = v => console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));

switch (cmd) {
  case 'capture': {
    const r = H.capture(load(), args.join(' '));
    if (!r.ok) die(r.status);
    save(r.state);
    out(`Remembered [${r.id}].`);
    for (const rem of r.reminders) out(`⚠ ${rem.say}`);
    for (const rel of r.related) out(`↪ connects to [${rel.id}] (${rel.at.slice(0, 10)}): ${rel.text.slice(0, 140)}`);
    break;
  }
  case 'commit': {
    const when = (flag(args, '--when') || '').split(',');
    const r = H.commit(load(), args.join(' '), { when });
    if (!r.ok) die(`${r.status} — usage: commit "rule" --when "word1,word2"`);
    save(r.state); out(`Committed [${r.id}]. I'll remind you in your own words when these come up.`);
    break;
  }
  case 'seed': {
    if (!args.length) die('usage: seed <file> [...]');
    let state = load(), total = 0;
    for (const f of args) {
      const chunks = H.seedChunks(fs.readFileSync(f, 'utf8'), path.basename(f));
      const r = H.seed(state, chunks); state = r.state; total += r.added;
    }
    save(state); out(`Learned ${total} new passages from ${args.length} file(s).`);
    break;
  }
  case 'recall': out(H.recall(load(), args.join(' '))); break;
  case 'reflect': {
    const state = load();
    const r = await H.reflect(state, pickModel(state));
    if (!r.ok) die(r.status);
    save(r.state); out(H.renderMorning(r.state));
    break;
  }
  case 'morning': out(H.renderMorning(load())); break;
  case 'profile': out(H.profile(load())); break;
  case 'confirm': { const r = H.confirmHypothesis(load(), args[0]); if (!r.ok) die(r.status); save(r.state); out('Confirmed.'); break; }
  case 'reject': { const r = H.rejectHypothesis(load(), args[0], args.slice(1).join(' ')); if (!r.ok) die(r.status); save(r.state); out('Got it. That guess is retired and your words are what I keep.'); break; }
  case 'forget': { const r = H.forget(load(), args[0]); if (!r.ok) die(r.status); save(r.state); out(`Forgotten, plus ${r.removedHypotheses} guess(es) that relied on it.`); break; }
  case 'stats': out(H.stats(load())); break;
  case 'export': out(load()); break;
  default:
    out(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n'));
}
