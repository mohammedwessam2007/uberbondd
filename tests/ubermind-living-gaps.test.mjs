import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { emptyLedger, createDecision, recordOutcome, importThoughts, setExpectation, calibration, calibrationText, mergeLedgers, dailyBrief, briefText, historyForRoute } from '../src/ubermind-living.mjs';
import { parseAnyExport, parseChatGPTExport } from '../src/chat-export-parsers.mjs';
import { parseChatGPTExport as oceanChatGPT } from '../src/thought-ocean.mjs';

const route = { situations: [{ name: 'Partner or cofounder conflict' }], primary: [{ code: 'C01' }], counter: [], ideas: [], passages: [] };
const gpt = [{ title: 'Partner', current_node: 'c', create_time: 1700000000, mapping: {
  a: { message: null, parent: null },
  b: { parent: 'a', message: { author: { role: 'user' }, create_time: 1700000100, content: { parts: ['My business partner keeps delaying the contract and I cannot tell whether to push or walk away.'] } } },
  c: { parent: 'b', message: { author: { role: 'assistant' }, create_time: 1700000200, content: { parts: ['ASSISTANT TEXT that must never become a founder thought.'] } } } } }];
const claude = [{ uuid: 'u1', name: 'Clinic', created_at: '2025-05-01T10:00:00Z', chat_messages: [
  { sender: 'human', created_at: '2025-05-01T10:00:00Z', text: 'ok thanks' },
  { sender: 'human', created_at: '2025-05-01T10:01:00Z', text: 'عايز أعمل مشروع حجوزات للعيادات بس خايف من الشريك' },
  { sender: 'assistant', created_at: '2025-05-01T10:02:00Z', text: 'ASSISTANT TEXT again, long enough to be a thought if it leaked.' }] }];

test('chat import: only the founder\'s own words, original dates, deduped, deterministic across devices', () => {
  const g = parseAnyExport(gpt); const c = parseAnyExport(claude);
  assert.equal(g.source, 'chatgpt'); assert.equal(c.source, 'claude');
  const L = emptyLedger();
  const r = importThoughts(L, [...g.utterances, ...c.utterances], { link: () => [{ id: 'C01', score: 0.1, how: 'lexical' }], minChars: 20 });
  assert.deepEqual([r.added, r.tooShort, r.duplicates], [2, 1, 0]);
  assert.ok(L.notes.every(n => !/ASSISTANT/.test(n.text)), 'assistant output is never imported');
  assert.equal(L.notes[0].createdAt, '2023-11-14T22:15:00.000Z', 'keeps when it was said');
  assert.ok(L.notes.some(n => n.tags.includes('claude') && /عيادات/.test(n.text)), 'Arabic kept verbatim, tagged by source');
  const again = importThoughts(L, g.utterances, { minChars: 20 }); assert.deepEqual([again.added, again.duplicates], [0, 1]);
  const phone = emptyLedger(); importThoughts(phone, g.utterances, { minChars: 20 });
  assert.equal(mergeLedgers(L, phone).notes.length, 2, 'the same export imported on two devices merges without duplicates');
  assert.equal(parseAnyExport({ nope: 1 }).ok, false);
});

test('browser-safe parsers keep the Thought Ocean\'s SHA-256 conversation ids unchanged', () => {
  const noId = [{ title: 'x', mapping: { m: { message: { author: { role: 'user' }, create_time: 1700000000, content: { parts: ['hello there my friend'] } } } } }];
  assert.match(oceanChatGPT(noId).utterances[0].conversationId, /^[0-9a-f]{16}$/);
  assert.match(parseChatGPTExport(noId).utterances[0].conversationId, /^[0-9a-f]{8}$/);
});

test('forecasts: made before the outcome only, scored with Brier, verdict after five', () => {
  const L = emptyLedger(); const ids = [];
  for (let i = 0; i < 6; i += 1) ids.push(createDecision(L, { question: `decision ${i}`, route, now: Date.UTC(2026, 0, 1 + i) }).id);
  assert.throws(() => setExpectation(L, ids[0], { result: 'unknown', confidence: 70 }));
  assert.equal(setExpectation(L, ids[0], { result: 'better', confidence: 250 }).expect.p, 1, 'clamped to 100 %');
  for (const id of ids) setExpectation(L, id, { result: 'better', confidence: 90 });
  assert.equal(calibration(L).n, 0); assert.equal(calibration(L).pending, 6);
  ['better', 'worse', 'worse', 'better', 'worse'].forEach((res, i) => recordOutcome(L, ids[i], { result: res }));
  recordOutcome(L, ids[5], { result: 'unknown' });
  assert.throws(() => setExpectation(L, ids[1], { result: 'worse', confidence: 90 }), /outcome already recorded/);
  const c = calibration(L);
  assert.equal(c.n, 5, 'unknown outcomes are not scored');
  assert.equal(c.hitRate, 0.4); assert.equal(c.meanConfidence, 0.9);
  assert.equal(c.brier, Number(((2 * 0.01 + 3 * 0.81) / 5).toFixed(3)));
  assert.equal(c.verdict, 'overconfident');
  assert.match(calibrationText(c), /90 % sure .* right 40 %/);
  assert.match(briefText(dailyBrief(L)), /Your forecasts: 5 scored/);
  createDecision(L, { question: 'new partner question', route }); // so history has a similar past decision
  assert.ok(historyForRoute(L, route).lines.some(l => /Your forecasts/.test(l)), 'calibration is shown as evidence on later routes');
});

test('CLI: import-chats (dry run, then real) and ask no longer hangs', () => {
  const home = mkdtempSync(join(tmpdir(), 'um-gap-')); const env = { ...process.env, UBERMIND_LIVING: join(home, 'l.json'), UBERMIND_VAULT: join(home, 'no-vault') };
  writeFileSync(join(home, 'gpt.json'), JSON.stringify(gpt)); writeFileSync(join(home, 'claude.json'), JSON.stringify(claude));
  mkdirSync(join(home, 'notes', '.obsidian'), { recursive: true });
  writeFileSync(join(home, 'notes', 'idea.md'), '---\ndate: 2025-03-01\n---\nA booking audit for Arabic-speaking clinic patients #medicine [[Clinic]]');
  writeFileSync(join(home, 'notes', '.obsidian', 'app.md'), 'hidden settings file that is long enough to count as a thought');
  const run = args => spawnSync(process.execPath, ['scripts/ubermind-living.mjs', ...args], { env, encoding: 'utf8', timeout: 20000 });
  const dry = run(['import-chats', '--chatgpt', join(home, 'gpt.json'), '--claude', join(home, 'claude.json'), '--notes', join(home, 'notes'), '--dry-run', '--min-chars', '20']);
  assert.equal(dry.status, 0, dry.stderr); assert.match(dry.stdout, /\(dry run\) would add 3 notes/); assert.ok(!existsSync(join(home, 'l.json')));
  const real = run(['import-chats', '--file', join(home, 'gpt.json')]); assert.match(real.stdout, /added 1 notes/);
  const VAULT = process.env.UBERMIND_VAULT; if (!VAULT || !existsSync(join(VAULT, 'brain.json'))) return; // routing needs the vault
  env.UBERMIND_VAULT = VAULT;
  const ask = run(['ask', 'should I push my partner to sign']); assert.equal(ask.status, 0, ask.stderr || 'timed out'); assert.match(ask.stdout, /^D-\w+ recorded/);
  const id = ask.stdout.split(' ')[0];
  assert.match(run(['expect', id, 'better', '75']).stdout, /better at 75 %/);
  assert.equal(run(['import-chats']).status, 1);
});

test('LAN sync: pairing code, same-origin only, locks after 5 wrong codes, merges both ways', async () => {
  const { makeServer, SYNC_PATH } = await import('../scripts/ubermind-serve.mjs');
  const home = mkdtempSync(join(tmpdir(), 'um-sync-')); mkdirSync(join(home, 'Noetic')); writeFileSync(join(home, 'Noetic', 'index.html'), '<p>hi</p>');
  const computer = emptyLedger(); createDecision(computer, { question: 'asked in Claude Code', route }); writeFileSync(join(home, 'l.json'), JSON.stringify(computer));
  const sync = { code: '123456', ledgerPath: join(home, 'l.json'), failures: 0 };
  const srv = makeServer(home, { sync }); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}`;
  const phone = emptyLedger(); createDecision(phone, { question: 'asked on the phone', route });
  const post = (code, extra = {}) => fetch(base + SYNC_PATH, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-UberMind-Code': code, ...extra }, body: JSON.stringify(phone) });
  try {
    assert.equal((await fetch(`${base}/Noetic/index.html`)).status, 200, 'static files still served');
    assert.equal((await fetch(base + SYNC_PATH)).status, 405);
    assert.equal((await post('123456', { Origin: 'http://evil.example' })).status, 403, 'cross-site refused');
    const ok = await post('123456'); assert.equal(ok.status, 200); const j = await ok.json();
    assert.deepEqual(j.ledger.decisions.map(d => d.question).sort(), ['asked in Claude Code', 'asked on the phone']);
    assert.equal(JSON.parse(readFileSync(join(home, 'l.json'), 'utf8')).decisions.length, 2, 'computer ledger saved');
    for (let i = 0; i < 5; i += 1) assert.equal((await post('000000')).status, 403);
    assert.equal((await post('123456')).status, 423, 'locked even for the right code');
    assert.equal((await fetch(`${base}/Noetic/index.html`, { method: 'POST' })).status, 405, 'no other writes');
  } finally { srv.close(); }
  const off = makeServer(home); await new Promise(r => off.listen(0, '127.0.0.1', r));
  try { assert.equal((await fetch(`http://127.0.0.1:${off.address().port}${SYNC_PATH}`, { method: 'POST', body: '{}' })).status, 404); } finally { off.close(); }
});

test('setup checklist says exactly what is missing', async () => {
  const { checklist } = await import('../scripts/ubermind-setup.mjs');
  const home = mkdtempSync(join(tmpdir(), 'um-setup-'));
  const c = checklist({ home, vault: join(home, 'vault'), engines: { claude: { cmd: 'claude' }, codex: { cmd: 'codex' } }, has: cmd => cmd === 'codex' });
  assert.equal(c.ready, false);
  assert.match(c.items.find(i => !i.ok).fix, /--pack/);
  assert.ok(c.items.some(i => /claude ·, codex ✓/.test(i.what)));
});
