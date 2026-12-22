import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { emptyLedger, normalizeLedger, createDecision, recordAnswer, recordOutcome, snooze, addNote, dueFollowUps, learnedLenses, historyForRoute, mergeLedgers, dailyBrief, briefText, seededPick } from '../src/ubermind-living.mjs';

const DAY = 86400000;
const route = (codes, sit = 'Partner or cofounder conflict') => ({ situations: [{ name: sit }], primary: codes.map(code => ({ code })), counter: [{ code: 'C28' }], ideas: [{ id: 'FM0001' }], passages: [{ ref: 'x.txt:1-2' }] });

test('a routed question becomes a decision with what was selected and a follow-up date', () => {
  const L = emptyLedger(); const t = Date.UTC(2026, 11, 1);
  const d = createDecision(L, { question: '  my partner wants more equity  ', route: route(['C01', 'E22']), source: 'test', now: t });
  assert.equal(d.question, 'my partner wants more equity');
  assert.deepEqual([d.lenses, d.counter, d.ideas, d.passages], [['C01', 'E22'], ['C28'], ['FM0001'], ['x.txt:1-2']]);
  assert.equal(Date.parse(d.followUpAt) - t, 21 * DAY);
  assert.equal(createDecision(L, { question: '   ', route: route([]) }), null, 'empty questions are not recorded');
});

test('answers store the audit and an excerpt, not a claim of correctness', () => {
  const L = emptyLedger(); const d = createDecision(L, { question: 'q', route: route(['C01']) });
  recordAnswer(L, d.id, { answer: 'x'.repeat(2000), audit: { pass: false, score: 40, findings: ['a', 'b'] }, model: 'm' });
  assert.equal(d.answer.pass, false); assert.equal(d.answer.score, 40); assert.equal(d.answer.problems, 2);
  assert.ok(d.answer.excerpt.length <= 600); assert.equal(d.answer.chars, 2000);
  assert.equal(recordAnswer(L, 'D-nope', { answer: 'a' }), null);
});

test('outcomes validate their result and normalise lens codes', () => {
  const L = emptyLedger(); const d = createDecision(L, { question: 'q', route: route(['C01']) });
  assert.throws(() => recordOutcome(L, d.id, { result: 'great' }));
  recordOutcome(L, d.id, { result: 'better', rating: '9', helped: ['c01', ' e22 ', 'C01'], note: 'it worked' });
  assert.deepEqual(d.outcome.helped, ['C01', 'E22']); assert.equal(d.outcome.rating, 5);
});

test('follow-ups come due, can be snoozed, and disappear once an outcome exists', () => {
  const L = emptyLedger(); const t = Date.UTC(2026, 0, 1);
  const a = createDecision(L, { question: 'a', route: route(['C01']), now: t });
  createDecision(L, { question: 'b', route: route(['C01']), now: t + 20 * DAY });
  assert.deepEqual(dueFollowUps(L, t + 22 * DAY).map(d => d.id), [a.id]);
  snooze(L, a.id, 7, t + 22 * DAY); assert.equal(dueFollowUps(L, t + 22 * DAY).length, 0);
  recordOutcome(L, a.id, { result: 'worse' }); assert.equal(dueFollowUps(L, t + 400 * DAY).filter(d => d.id === a.id).length, 0);
});

test('learning is shrunk toward zero until enough outcomes exist', () => {
  const L = emptyLedger();
  const add = (codes, helped, misled = []) => { const d = createDecision(L, { question: `q${L.decisions.length}`, route: route(codes) }); recordOutcome(L, d.id, { result: 'better', helped, misled }); };
  add(['C01', 'E22'], ['C01']);
  const one = learnedLenses(L).find(s => s.code === 'C01');
  assert.ok(one.lift > 0 && one.lift < 0.2, `one lucky outcome stays small: ${one.lift}`);
  for (let i = 0; i < 6; i += 1) add(['C01', 'E22'], ['C01'], ['E22']);
  const L2 = learnedLenses(L); const c01 = L2.find(s => s.code === 'C01'); const e22 = L2.find(s => s.code === 'E22');
  assert.ok(c01.lift > 0.6, `consistent help shows: ${c01.lift}`); assert.ok(e22.lift < -0.6, `consistent harm shows: ${e22.lift}`);
  assert.equal(c01.evidence, 7);
});

test('history for a route states evidence, suggests proven unrouted lenses and similar decisions', () => {
  const L = emptyLedger();
  for (let i = 0; i < 4; i += 1) { const d = createDecision(L, { question: `partner q${i}`, route: route(['C01', 'G48-02']) }); recordOutcome(L, d.id, { result: 'better', helped: ['G48-02'], note: 'talked first' }); }
  const h = historyForRoute(L, route(['C01', 'E22']));
  assert.match(h.lines[0], /YOUR HISTORY/);
  assert.ok(h.elsewhere.some(s => s.code === 'G48-02'), 'a lens that kept helping is surfaced even when not routed');
  assert.ok(h.lines.some(l => /Similar past decision/.test(l) && /talked first/.test(l)));
  assert.deepEqual(historyForRoute(emptyLedger(), route(['C01'])).lines, [], 'no history, no section');
});

test('merging two devices keeps every record and the newest version of each', () => {
  const A = emptyLedger(); const t = Date.UTC(2026, 5, 1);
  const d = createDecision(A, { question: 'shared', route: route(['C01']), now: t });
  const B = JSON.parse(JSON.stringify(A));
  recordOutcome(B, d.id, { result: 'better', now: t + DAY });
  addNote(A, { text: 'phone thought', now: t + 2 * DAY });
  createDecision(B, { question: 'laptop only', route: route(['E22']), now: t + 3 * DAY });
  const M = mergeLedgers(A, B);
  assert.equal(M.decisions.length, 2); assert.equal(M.notes.length, 1);
  assert.equal(M.decisions.find(x => x.id === d.id).outcome.result, 'better');
  assert.deepEqual(mergeLedgers(M, M).decisions.length, 2, 'idempotent');
  assert.equal(normalizeLedger('garbage').decisions.length, 0);
  assert.equal(normalizeLedger({ decisions: [{ id: 1 }, null, { id: 'D-x', question: 'ok' }] }).decisions.length, 1);
});

test('daily brief is deterministic per day and says so when empty', () => {
  const items = [{ id: 'FM1', title: 'risk', text: 'tail risk' }, { id: 'FM2', title: 'love', text: 'repair' }, { id: 'FM3', title: 'power', text: 'prince' }];
  const pick = (terms, day) => seededPick(items, it => (terms.includes('risk') && it.text.includes('risk') ? 1 : 0), day);
  const L = emptyLedger(); createDecision(L, { question: 'tail risk on a bet', route: route(['C28']) });
  const b1 = dailyBrief(L, { pickIdea: pick }); const b2 = dailyBrief(L, { pickIdea: pick });
  assert.equal(b1.idea.id, 'FM1'); assert.deepEqual(b1, b2);
  assert.match(briefText(dailyBrief(emptyLedger())), /Nothing recorded yet/);
});

// End to end through the real Claude Code hook, when a vault is available.
const VAULT = process.env.UBERMIND_VAULT;
test('hook loop: prompt records a decision, stop records the audit, history returns next time', { skip: !VAULT || !existsSync(join(VAULT || '', 'brain.json')) }, () => {
  const home = mkdtempSync(join(tmpdir(), 'um-living-')); const ledger = join(home, 'living.json');
  const env = { ...process.env, HOME: home, UBERMIND_VAULT: VAULT, UBERMIND_LIVING: ledger };
  const hook = (mode, input) => spawnSync(process.execPath, ['scripts/ubermind-hook.mjs', mode], { input: JSON.stringify(input), env, encoding: 'utf8' });
  const p = hook('prompt', { prompt: 'um: my cofounder wants a bigger equity share and keeps lying to me', session_id: 's1' });
  assert.equal(p.status, 0, p.stderr);
  const ctx = JSON.parse(p.stdout).hookSpecificOutput.additionalContext;
  assert.match(ctx, /Decision record: D-/);
  let L = JSON.parse(readFileSync(ledger, 'utf8')); assert.equal(L.decisions.length, 1); const id = L.decisions[0].id;
  const transcript = join(home, 't.jsonl');
  writeFileSync(transcript, [JSON.stringify({ type: 'user', message: { content: 'q' } }), JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'Short answer without the protocol.' }] } })].join('\n'));
  const s = hook('stop', { session_id: 's1', transcript_path: transcript }); assert.equal(s.status, 0, s.stderr);
  L = JSON.parse(readFileSync(ledger, 'utf8')); assert.equal(L.decisions[0].answer.pass, false);
  // founder records what happened; the next similar question carries that history
  const cli = spawnSync(process.execPath, ['scripts/ubermind-living.mjs', 'outcome', id, 'better', '--helped', L.decisions[0].lenses[0], '--note', 'we talked first'], { env, encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr);
  const p2 = hook('prompt', { prompt: 'um: my business partner is hiding money from me', session_id: 's2' });
  assert.match(JSON.parse(p2.stdout).hookSpecificOutput.additionalContext, /YOUR HISTORY[\s\S]*we talked first/);
  const brief = spawnSync(process.execPath, ['scripts/ubermind-living.mjs', 'brief'], { env, encoding: 'utf8' });
  assert.equal(brief.status, 0, brief.stderr); assert.match(brief.stdout, /2 decisions · 1 with outcomes/); assert.match(brief.stdout, /Idea of the day: FM\d{4}/);
});

test('ask runner: falls through a usage-limited engine to the next subscription, audits, repairs once, records who answered', { skip: !VAULT || !existsSync(join(VAULT || '', 'brain.json')) }, () => {
  const home = mkdtempSync(join(tmpdir(), 'um-ask-')); const bin = join(home, 'bin'); mkdirSync(bin);
  const stub = (name, body) => { writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 }); };
  stub('claude', 'echo "Claude usage limit reached" >&2; exit 1');
  stub('codex', `cat > /dev/null; echo "$UBERMIND_HOOK_OFF" >> "${home}/codex-calls"; echo "Understanding: a short answer from codex."`);
  stub('gemini', `echo called >> "${home}/gemini-calls"; echo "gemini answer"`);
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, HOME: home, UBERMIND_VAULT: VAULT, UBERMIND_LIVING: join(home, 'living.json') };
  const r = spawnSync(process.execPath, ['scripts/ubermind-ask.mjs', 'my cofounder wants a bigger equity share'], { env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /short answer from codex/);
  assert.match(r.stderr, /claude: exit 1: Claude usage limit reached/);
  assert.match(r.stderr, /codex · audit FAIL .* 1 repair round · recorded D-/);
  assert.deepEqual(readFileSync(join(home, 'codex-calls'), 'utf8').trim().split('\n'), ['1', '1'], 'answer + one repair round, hook guard set');
  assert.ok(!existsSync(join(home, 'gemini-calls')), 'stops at the first engine that answers');
  const L = JSON.parse(readFileSync(join(home, 'living.json'), 'utf8'));
  assert.equal(L.decisions[0].source, 'ask:codex'); assert.match(L.decisions[0].answer.model, /ChatGPT/);
  const g = spawnSync(process.execPath, ['scripts/ubermind-ask.mjs', '--with', 'gemini', 'should I take the job'], { env, encoding: 'utf8' });
  assert.equal(g.status, 0, g.stderr); assert.match(g.stdout, /gemini answer/);
  const none = spawnSync(process.execPath, ['scripts/ubermind-ask.mjs', '--with', 'nope', 'q'], { env, encoding: 'utf8' });
  assert.equal(none.status, 2); assert.match(none.stderr, /nope: unknown engine/);
  const off = spawnSync(process.execPath, ['scripts/ubermind-hook.mjs', 'prompt'], { input: JSON.stringify({ prompt: 'um: partner fight', session_id: 'x' }), env: { ...env, UBERMIND_HOOK_OFF: '1' }, encoding: 'utf8' });
  assert.equal(off.stdout, '', 'hook stays silent inside a runner call');
});

test('phone server never serves outside the vault, whatever the URL encoding', async () => {
  const { resolveSafe } = await import('../scripts/ubermind-serve.mjs');
  const root = '/srv/vault';
  assert.equal(resolveSafe(root, '/Noetic/index.html'), '/srv/vault/Noetic/index.html');
  for (const bad of ['/../etc/passwd', '/%2e%2e/%2e%2e/etc/passwd', '/Noetic/..%2f..%2f..%2fetc/passwd', '/..%5c..%5cetc', '/a%00b', '/%E0%A4%A']) {
    const r = resolveSafe(root, bad); assert.ok(r === null || r === root || r.startsWith(`${root}/`), `${bad} -> ${r}`);
  }
  assert.equal(resolveSafe(root, '/vault-other/x') , '/srv/vault/vault-other/x');
  assert.equal(resolveSafe('/srv/vault', '/../vault-evil/x'), null, 'sibling folder with a shared prefix is refused');
});
