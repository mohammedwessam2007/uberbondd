import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import * as H from '../src/alter-ego/heartbeat.mjs';
import { offlineModel } from '../src/alter-ego/model.mjs';

const T0 = new Date('2026-12-20T08:00:00Z');

function withThoughts() {
  let s = H.emptyState();
  s = H.capture(s, 'I want CHIMERA to play reckless creative chess like a human at 2500', { now: T0 }).state;
  s = H.capture(s, 'Exams scare me but I study best early in the morning', { now: T0 }).state;
  return s;
}

test('capture stores the exact words and dedupes', () => {
  const s = withThoughts();
  assert.equal(H.stats(s).memories, 2);
  const again = H.capture(s, 'Exams scare me but I study best early in the morning', { now: T0 });
  assert.equal(again.status, 'ALREADY_REMEMBERED');
  assert.equal(H.capture(s, '   ').ok, false);
});

test('capture links a new thought to older related ones', () => {
  const r = H.capture(withThoughts(), 'CHIMERA should take reckless sacrifices in chess', { now: T0 });
  assert.ok(r.related.some(h => h.text.includes('CHIMERA')));
});

test('recall finds by meaning words, including Arabic normalisation', () => {
  let s = H.capture(H.emptyState(), 'الامتحان الجاي صعب ومحتاج مذاكرة', { now: T0 }).state;
  assert.equal(H.recall(s, 'امتحان').length, 1); // definite article stripped
  assert.equal(H.recall(s, 'الامتحان مذاكرة')[0].kind, 'memory');
  assert.ok(H.recall(withThoughts(), 'chess reckless')[0].text.includes('CHIMERA'));
});

test('calm-self commitment fires in the owner\'s own words', () => {
  let s = H.commit(withThoughts(), 'Never quit a study plan the week before an exam', { when: ['quit, give up'], now: T0 }).state;
  const r = H.capture(s, 'I want to quit the plan today, too tired', { now: T0 });
  assert.equal(r.reminders.length, 1);
  assert.match(r.reminders[0].say, /calm you said: "Never quit a study plan/);
  assert.equal(H.commit(s, 'rule without trigger').status, 'TRIGGER_REQUIRED');
});

test('fact gate blocks uncited lines and invented numbers', () => {
  const s = withThoughts();
  const [chess] = s.records;
  const { kept, dropped } = H.verifyLines(s, [
    { text: 'CHIMERA aims for 2500', sources: [chess.id] },
    { text: 'CHIMERA aims for 3000', sources: [chess.id] },
    { text: 'You love football', sources: [] },
    { text: 'Ghost source', sources: ['m_0000000000'] }
  ]);
  assert.deepEqual(kept.map(k => k.text), ['CHIMERA aims for 2500']);
  assert.deepEqual(dropped.map(d => d.reason), ['NUMBER_NOT_IN_SOURCES', 'UNCITED', 'UNCITED']);
});

test('hypotheses need real memory sources; rejection is permanent and the correction is kept', () => {
  let s = withThoughts();
  const src = s.records[1].id;
  const p = H.proposeHypotheses(s, [{ claim: 'Mornings are my best study time', sources: [src] }, { claim: 'Unsupported guess', sources: [] }]);
  assert.equal(p.accepted.length, 1);
  assert.equal(p.dropped[0].reason, 'NO_VALID_SOURCE');
  s = p.state;
  const hid = p.accepted[0].id;
  const r = H.rejectHypothesis(s, hid, 'Actually late nights are when I focus', { now: T0 });
  s = r.state;
  assert.equal(s.hypotheses.find(h => h.id === hid).status, 'rejected');
  assert.equal(s.records.find(x => x.id === r.correctionId).source.type, 'correction');
  assert.equal(H.proposeHypotheses(s, [{ claim: 'Mornings are my best study time', sources: [src] }]).dropped[0].reason, 'OWNER_REJECTED_BEFORE');
});

test('forget cascades to hypotheses that cited the memory', () => {
  let s = withThoughts();
  const src = s.records[0].id;
  s = H.proposeHypotheses(s, [{ claim: 'I am building a chess engine', sources: [src] }]).state;
  const r = H.forget(s, src);
  assert.equal(r.removedHypotheses, 1);
  assert.equal(H.stats(r.state).memories, 1);
});

test('reflect with the offline model produces only verified, cited lines', async () => {
  let s = withThoughts();
  s = H.capture(s, 'CHIMERA needs a human-like blunder model too', { now: T0 }).state;
  const r = await H.reflect(s, offlineModel(s), { now: T0 });
  assert.equal(r.ok, true);
  assert.ok(r.reflection.morning.length >= 1);
  for (const line of [...r.reflection.morning, ...r.reflection.threads]) assert.ok(line.sources.length >= 1);
  assert.match(H.renderMorning(r.state), /Still on my mind/);
});

test('reflection puts the owner\'s own words before seeded documents', () => {
  let s = H.seed(H.emptyState(), H.seedChunks('# Doc\n\nA long seeded paragraph about sovereignty and will and reality feedback loops.', 'doc.md'), { now: T0 }).state;
  s = H.capture(s, 'My own thought about finishing the alter ego first', { now: T0 }).state;
  const req = H.buildReflectionRequest(s, { now: T0 });
  assert.match(req.user.split('RECENT THOUGHTS:\n')[1].split('\n')[0], /finishing the alter ego/);
});

test('reflect drops a lying model\'s output', async () => {
  const s = withThoughts();
  const liar = { id: 'liar', complete: async () => ({ model: 'liar', text: JSON.stringify({ morning: [{ text: 'You won 5 tournaments', sources: [s.records[0].id] }, { text: 'No source', sources: [] }], hypotheses: [{ claim: 'You hate chess', sources: ['m_ffffffffff'] }] }) }) };
  const r = await H.reflect(s, liar, { now: T0 });
  assert.equal(r.reflection.morning.length, 0);
  assert.equal(r.reflection.dropped.length, 3);
  assert.equal(r.state.hypotheses.length, 0);
});

test('CLI round trip stores encrypted state outside the repo', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alter-ego-'));
  const env = { ...process.env, ALTER_EGO_STATE_FILE: path.join(dir, 'state.json'), UBERBOND_PRIVATE_LIFE_KEY: 'a'.repeat(64), ALTER_EGO_LIVE: '' };
  const run = (...a) => execFileSync(process.execPath, ['scripts/alter-ego.mjs', ...a], { env, encoding: 'utf8' });
  run('commit', 'Sleep before exams, no all-nighters', '--when', 'all-nighter,allnighter');
  run('capture', 'Thinking of an all-nighter for pharma');
  assert.match(run('capture', 'Maybe one more all-nighter tonight'), /calm you said/);
  assert.match(run('reflect'), /Still on my mind/);
  const raw = fs.readFileSync(path.join(dir, 'state.json'), 'utf8');
  assert.ok(!raw.includes('pharma'), 'state on disk must be encrypted');
  assert.match(raw, /AES-256-GCM/);
  const inRepo = { ...env, ALTER_EGO_STATE_FILE: path.resolve('alter-ego/state.json') };
  assert.throws(() => execFileSync(process.execPath, ['scripts/alter-ego.mjs', 'capture', 'x'], { env: inRepo, encoding: 'utf8', stdio: 'pipe' }));
});
