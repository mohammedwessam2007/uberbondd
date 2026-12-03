import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseChatGPTExport, parseClaudeExport, parseMarkdownNotes, importUtterances,
  buildThoughtGraph, buildPriorThoughtProof, verifyPriorThought, oceanDestinationAllowed,
  renderVault, MAX_UTTERANCE_CHARS
} from '../src/thought-ocean.mjs';

const AUTH = { subject: 'FOUNDER', grant: 'PRIVATE_LIFE_STATE', issuedAt: '2026-12-03T00:00:00Z' };
const DEST = '/home/founder/private/ocean';
const NOW = new Date('2026-12-03T00:00:00Z');

const chatgpt = [{
  conversation_id: 'c1', title: 'Clinic idea', create_time: 1700000000, current_node: 'n4',
  mapping: {
    root: { id: 'root', parent: null, message: null },
    n1: { id: 'n1', parent: 'root', message: { author: { role: 'user' }, create_time: 1700000001, content: { parts: ['Abandoned branch about bookings'] } } },
    n2: { id: 'n2', parent: 'root', message: { author: { role: 'user' }, create_time: 1700000002, content: { parts: ['Clinic booking leaks cost revenue'] } } },
    n3: { id: 'n3', parent: 'n2', message: { author: { role: 'assistant' }, create_time: 1700000003, content: { parts: ['Assistant words are not the founder'] } } },
    n4: { id: 'n4', parent: 'n3', message: { author: { role: 'user' }, create_time: 1700000004, content: { parts: ['Arabic clinic booking parity'] } } }
  }
}];

const claude = [{ uuid: 'k1', name: 'Medicine', created_at: '2024-01-01T00:00:00Z', chat_messages: [
  { sender: 'human', text: 'Clinic booking systems fail at night', created_at: '2024-02-01T00:00:00Z' },
  { sender: 'assistant', text: 'model output', created_at: '2024-02-01T00:01:00Z' }
] }];

test('ChatGPT parser follows the visible thread and keeps only founder words', () => {
  const parsed = parseChatGPTExport(chatgpt);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.utterances.map(u => u.body), ['Clinic booking leaks cost revenue', 'Arabic clinic booking parity']);
  assert.ok(parsed.utterances.every(u => u.source === 'chatgpt' && u.conversationId === 'c1'));
});

test('Claude parser drops assistant messages; malformed exports are refused, not thrown', () => {
  const parsed = parseClaudeExport(claude);
  assert.deepEqual(parsed.utterances.map(u => u.body), ['Clinic booking systems fail at night']);
  assert.equal(parseClaudeExport({}).ok, false);
  assert.equal(parseChatGPTExport('nope').ok, false);
  assert.equal(parseChatGPTExport([{ title: 'no mapping' }]).skipped, 1);
});

test('notes keep wikilinks, tags and frontmatter dates', () => {
  const parsed = parseMarkdownNotes([{ path: 'vault/Ideas.md', content: '---\ndate: 2023-05-01\n---\nSee [[Clinic]] #medicine', modifiedAt: '2026-01-01' }]);
  const [u] = parsed.utterances;
  assert.equal(u.occurredAt, '2023-05-01T00:00:00.000Z');
  assert.deepEqual(u.links, ['clinic']);
  assert.deepEqual(u.tags, ['medicine']);
});

test('import refuses without founder authority and refuses repository destinations', () => {
  const { utterances } = parseClaudeExport(claude);
  assert.equal(importUtterances({ utterances, destination: DEST }).status, 'OCEAN_FOUNDER_AUTHORITY_REQUIRED');
  const inRepo = importUtterances({ utterances, authorization: AUTH, destination: '/repo/my-brain', repoRoot: '/repo' });
  assert.equal(inRepo.status, 'OCEAN_DESTINATION_REFUSED');
  assert.equal(oceanDestinationAllowed('relative/path').allowed, false);
  assert.equal(oceanDestinationAllowed('/repo', { repoRoot: '/repo' }).allowed, false);
  assert.equal(oceanDestinationAllowed('/elsewhere', { repoRoot: '/repo' }).allowed, true);
});

test('re-import is idempotent and long utterances split rather than truncate', () => {
  const utterances = [
    ...parseChatGPTExport(chatgpt).utterances,
    { source: 'notes', conversationId: 'note:x', title: 'x', sequence: 0, body: 'z'.repeat(MAX_UTTERANCE_CHARS + 5), occurredAt: '2025-01-01T00:00:00Z', links: [], tags: [] }
  ];
  const first = importUtterances({ utterances, authorization: AUTH, destination: DEST, now: NOW });
  assert.equal(first.recorded, 4);
  assert.equal(first.store.map(r => r.body).join('').includes('z'.repeat(MAX_UTTERANCE_CHARS + 5)), true);
  const again = importUtterances({ store: first.store, utterances, authorization: AUTH, destination: DEST, now: NOW });
  assert.equal(again.recorded, 0);
  assert.equal(again.duplicates, 4);
  assert.equal(again.store.length, 4);
});

function sampleOcean(consent = null) {
  const utterances = [];
  const days = [0, 40, 90, 150];
  days.forEach((d, i) => utterances.push({ source: 'chatgpt', conversationId: `conv${i}`, title: null, sequence: 0, body: `arabic clinic booking parity revenue leak variant ${i}`, occurredAt: new Date(Date.UTC(2025, 0, 1) + d * 86400000).toISOString(), links: [], tags: [] }));
  ['guitar chord practice routine', 'guitar chord theory scales', 'guitar practice scales daily'].forEach((b, i) => utterances.push({ source: 'claude', conversationId: 'music', title: 'Music', sequence: i, body: b, occurredAt: `2025-03-0${i + 1}T00:00:00Z`, links: [], tags: [] }));
  const base = importUtterances({ utterances, authorization: AUTH, destination: DEST, now: NOW });
  if (!consent) return base;
  const secret = importUtterances({ store: base.store, utterances: [{ source: 'notes', conversationId: 'note:s', title: 's', sequence: 0, body: 'private arabic clinic booking secret', occurredAt: '2025-02-01T00:00:00Z', links: [], tags: [] }], consent, authorization: AUTH, destination: DEST, now: NOW });
  return { ...secret, meta: { ...base.meta, ...secret.meta } };
}

test('graph is deterministic, clusters themes and flags cross-conversation recurrence', () => {
  const ocean = sampleOcean();
  const a = buildThoughtGraph({ store: ocean.store, meta: ocean.meta, authorization: AUTH, now: NOW });
  const b = buildThoughtGraph({ store: [...ocean.store].reverse(), meta: ocean.meta, authorization: AUTH, now: NOW });
  assert.deepEqual(a, b);
  const clinic = a.themes.find(t => t.keywords.includes('clinic'));
  assert.ok(clinic, 'clinic theme present');
  assert.equal(clinic.recurring, true);
  const music = a.themes.find(t => t.keywords.includes('guitar'));
  assert.equal(music.recurring, false, 'one conversation over three days is not recurrence');
  assert.notEqual(clinic.id, music.id);
  assert.deepEqual(a.externalEffects, []);
  assert.equal(buildThoughtGraph({ store: ocean.store }).status, 'OCEAN_FOUNDER_AUTHORITY_REQUIRED');
});

test('DO_NOT_MODEL thoughts are withheld from the map but still provable', () => {
  const ocean = sampleOcean(['DO_NOT_MODEL']);
  const graph = buildThoughtGraph({ store: ocean.store, meta: ocean.meta, authorization: AUTH, now: NOW });
  assert.equal(graph.withheldFromModel, 1);
  assert.ok(!graph.nodes.some(n => n.body.includes('secret')));
  assert.ok(!JSON.stringify(graph).includes('secret'));
  const proof = buildPriorThoughtProof({ store: ocean.store, now: NOW });
  assert.equal(proof.leafCount, ocean.store.length);
});

test('prior-thought proof verifies and detects any alteration', () => {
  const { store } = sampleOcean();
  const proof = buildPriorThoughtProof({ store, now: NOW });
  const shuffled = buildPriorThoughtProof({ store: [...store].reverse(), now: NOW });
  assert.equal(proof.root, shuffled.root, 'root independent of import order');
  for (const record of store) assert.equal(verifyPriorThought({ record, proof: proof.proofs[record.id], root: proof.root }).ok, true);
  const record = store[0];
  const p = proof.proofs[record.id];
  assert.equal(verifyPriorThought({ record: { ...record, body: record.body + '!' }, proof: p, root: proof.root }).status, 'OCEAN_PROOF_RECORD_ALTERED');
  assert.equal(verifyPriorThought({ record: { ...record, occurredAt: '2020-01-01T00:00:00.000Z' }, proof: p, root: proof.root }).status, 'OCEAN_PROOF_RECORD_ALTERED');
  const forged = { ...p, path: p.path.map((s, i) => (i === 0 ? { ...s, hash: '0'.repeat(64) } : s)) };
  assert.equal(verifyPriorThought({ record, proof: forged, root: proof.root }).status, 'OCEAN_PROOF_ROOT_MISMATCH');
  assert.equal(verifyPriorThought({ record, proof: { leaf: p.leaf, path: [{ side: 'X', hash: 'a' }] }, root: proof.root }).status, 'OCEAN_PROOF_MALFORMED');
  assert.equal(buildPriorThoughtProof({ store: [] }).ok, false);
  assert.equal(buildPriorThoughtProof({ store: [store[0]] }).root.length, 64);
});

test('vault renders an index and one file per theme', () => {
  const ocean = sampleOcean();
  const graph = buildThoughtGraph({ store: ocean.store, meta: ocean.meta, authorization: AUTH, now: NOW });
  const vault = renderVault({ graph });
  assert.ok(vault.files['INDEX.md'].includes('recurring'));
  assert.equal(Object.keys(vault.files).length, graph.themes.length + 1);
});
