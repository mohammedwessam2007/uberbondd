// The commands of Alter Ego. This file has no door of its own.
//
// It opens the private life store, so it may only run behind
// scripts/personal-civilization-private.mjs, which checks that a person sits
// at the keyboard. The state is encrypted and stays outside the repository.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadPrivateState, savePrivateState, PRIVATE_LIFE_KEY_ENV } from '../personal-civilization-private-operator.mjs';
import * as H from './heartbeat.mjs';
import { pickModel } from './model.mjs';

export const HELP = `  capture "thought"            remember a thought (voice transcript or text)
  commit "rule" --when "w1,w2"  a calm-self rule and the words that trigger it
  seed <file.md> [...]          learn from your own writing
  recall "query"                search your mind
  reflect                       nightly reflection (offline unless ALTER_EGO_LIVE=1)
  morning                       the morning message from you, to you
  profile | confirm <id> | reject <id> "what is true" | forget <id> | stats | export`;
export const ALTER_EGO_STATE = path.join(os.homedir(), '.uberbond-private', 'alter-ego-state.json');
class Refused extends Error {}
const fail = message => { throw new Refused(message); };
function flag(args, name) { const at = args.indexOf(name); if (at < 0) return null; const value = args[at + 1]; args.splice(at, 2); return value; }

/** Run one command. Returns true when it worked. The caller must bring the authorization of a present person. */
export async function runAlterEgo([cmd, ...args], { authorization, privateKey, file = process.env.ALTER_EGO_STATE_FILE || ALTER_EGO_STATE, print = console.log, model = pickModel } = {}) {
  const out = value => print(typeof value === 'string' ? value : JSON.stringify(value, null, 2));
  const load = () => { const r = loadPrivateState({ filePath: file, authorization, privateKey }); if (!r.ok) fail(`Cannot open your private state (${r.status}: ${r.reasonCodes?.join(', ')}).${r.status === 'PRIVATE_STATE_KEY_REQUIRED' ? `\nSet ${PRIVATE_LIFE_KEY_ENV} to 64 hex characters (type help).` : ''}`); return r.state; };
  const save = state => { const r = savePrivateState({ state, filePath: file, authorization, privateKey }); if (!r.ok) fail(`Could not save (${r.status}: ${r.reasonCodes?.join(', ')})`); };
  try {
    switch (cmd) {
      case 'capture': {
        const r = H.capture(load(), args.join(' '));
        if (!r.ok) fail(r.status);
        save(r.state);
        out(`Remembered [${r.id}].`);
        for (const rem of r.reminders) out(`⚠ ${rem.say}`);
        for (const rel of r.related) out(`↪ connects to [${rel.id}] (${rel.at.slice(0, 10)}): ${rel.text.slice(0, 140)}`);
        break;
      }
      case 'commit': {
        const when = (flag(args, '--when') || '').split(',');
        const r = H.commit(load(), args.join(' '), { when });
        if (!r.ok) fail(`${r.status} — usage: commit "rule" --when "word1,word2"`);
        save(r.state); out(`Committed [${r.id}]. I'll remind you in your own words when these come up.`);
        break;
      }
      case 'seed': {
        if (!args.length) fail('usage: seed <file> [...]');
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
        const r = await H.reflect(state, model(state));
        if (!r.ok) fail(r.status);
        save(r.state); out(H.renderMorning(r.state));
        break;
      }
      case 'morning': out(H.renderMorning(load())); break;
      case 'profile': out(H.profile(load())); break;
      case 'confirm': { const r = H.confirmHypothesis(load(), args[0]); if (!r.ok) fail(r.status); save(r.state); out('Confirmed.'); break; }
      case 'reject': { const r = H.rejectHypothesis(load(), args[0], args.slice(1).join(' ')); if (!r.ok) fail(r.status); save(r.state); out('Got it. That guess is retired and your words are what I keep.'); break; }
      case 'forget': { const r = H.forget(load(), args[0]); if (!r.ok) fail(r.status); save(r.state); out(`Forgotten, plus ${r.removedHypotheses} guess(es) that relied on it.`); break; }
      case 'stats': out(H.stats(load())); break;
      case 'export': out(load()); break;
      default:
        out(HELP);
    }
    return true;
  } catch (error) { if (!(error instanceof Refused)) throw error; print(error.message); return false; }
}
/** Split a typed line into words. Quotes keep words together. */
export const words = line => [...String(line).matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(match => match[1] ?? match[2] ?? match[3]);
