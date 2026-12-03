// Thought Ocean: the founder's own words from AI chats and notes, held
// privately, linked into a map, and provable in time.
//
// This composes the private core and the capture layer; it does not replace
// them. Every imported utterance goes through captureWillEvent, so founder
// authority, the private-destination refusal, content-addressed dedupe and the
// consent envelope all apply unchanged. What this module adds is the three
// things a raw capture layer has no opinion about:
//
// 1. Parsing real exports. A ChatGPT export is a tree of message nodes, not a
//    list; a Claude export is a list of conversations; notes are markdown with
//    wikilinks. Only the founder's own words become thoughts. Assistant output
//    is context the founder read, not something the founder thought, and
//    filing it as a thought is how a model's phrasing becomes a self-model.
// 2. A map. Deterministic, model-free linking (term overlap, conversation
//    sequence, explicit wikilinks) and recurring-theme detection across
//    separate conversations and months. No provider call is made: the founder
//    can run it offline and nothing leaves the machine. Records the founder
//    marked DO_NOT_MODEL are withheld before the map is built, not filtered
//    out of it afterwards.
// 3. Proof of prior thought. A Merkle tree over the records gives one root
//    hash. Publishing or timestamping that root (e.g. OpenTimestamps) proves
//    every included thought existed by then without revealing any of them.
//    This module computes and verifies; it never publishes. Stamping is an
//    external effect and stays the founder's act.
import { createHash } from 'node:crypto';
import { resolve, relative, isAbsolute } from 'node:path';
import { captureWillEvent, recordsEligibleFor } from './personal-civilization-capture.mjs';
import { founderAuthorized } from './personal-civilization-core.mjs';

export const THOUGHT_OCEAN_VERSION = 'uberbond.thought-ocean.v1';
export const MAX_UTTERANCE_CHARS = 20000;

const sha256 = value => createHash('sha256').update(value).digest('hex');

const iso = value => {
  if (value === null || value === undefined || value === '') return null;
  const date = typeof value === 'number'
    ? new Date(value < 1e12 ? value * 1000 : value)
    : new Date(String(value));
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
};

const fail = (status, reasonCodes, extra = {}) => ({
  ok: false, status, reasonCodes: [...new Set(reasonCodes.filter(Boolean))],
  businessEffectAuthority: 'NONE', ...extra
});

const cleanText = value => String(value ?? '').replace(/\r\n/g, '\n').trim();

// ---------------------------------------------------------------------------
// Parsers. Each returns { ok, utterances, skipped } and never throws on a
// malformed export: a bad file is reported, not a crashed import.
// ---------------------------------------------------------------------------

function chatgptPartsText(content) {
  if (!content || typeof content !== 'object') return '';
  if (Array.isArray(content.parts)) {
    return content.parts.map(part => (typeof part === 'string' ? part : (typeof part?.text === 'string' ? part.text : ''))).join('\n');
  }
  if (typeof content.text === 'string') return content.text;
  return '';
}

/**
 * ChatGPT `conversations.json`: an array of conversations whose messages live
 * in a `mapping` tree. The visible thread is the path from `current_node` back
 * to the root; branches the founder abandoned by editing are not on it and are
 * not imported, because they are not what the founder ended up saying.
 */
export function parseChatGPTExport(data) {
  if (!Array.isArray(data)) return fail('EXPORT_INVALID', ['chatgpt-export-must-be-an-array']);
  const utterances = [];
  let skipped = 0;
  for (const conversation of data) {
    const mapping = conversation?.mapping;
    if (!mapping || typeof mapping !== 'object') { skipped += 1; continue; }
    const conversationId = String(conversation.conversation_id ?? conversation.id ?? sha256(JSON.stringify(conversation.title ?? '')).slice(0, 16));
    const path = [];
    const seen = new Set();
    let nodeId = conversation.current_node;
    if (!nodeId || !mapping[nodeId]) {
      // No current pointer: fall back to every node, in time order.
      path.push(...Object.keys(mapping));
    } else {
      while (nodeId && mapping[nodeId] && !seen.has(nodeId)) {
        seen.add(nodeId);
        path.unshift(nodeId);
        nodeId = mapping[nodeId].parent;
      }
    }
    let sequence = 0;
    const nodes = path.map(id => mapping[id]?.message).filter(Boolean);
    if (!conversation.current_node) nodes.sort((a, b) => (a.create_time ?? 0) - (b.create_time ?? 0));
    for (const message of nodes) {
      if (message?.author?.role !== 'user') continue;
      const body = cleanText(chatgptPartsText(message.content));
      if (!body) continue;
      const occurredAt = iso(message.create_time) || iso(conversation.create_time);
      if (!occurredAt) { skipped += 1; continue; }
      utterances.push({
        source: 'chatgpt', conversationId, title: cleanText(conversation.title) || null,
        sequence: sequence++, body, occurredAt, links: [], tags: []
      });
    }
  }
  return { ok: true, status: 'EXPORT_PARSED', source: 'chatgpt', utterances, skipped };
}

/** Claude `conversations.json`: conversations with a flat `chat_messages` list. */
export function parseClaudeExport(data) {
  if (!Array.isArray(data)) return fail('EXPORT_INVALID', ['claude-export-must-be-an-array']);
  const utterances = [];
  let skipped = 0;
  for (const conversation of data) {
    const messages = conversation?.chat_messages;
    if (!Array.isArray(messages)) { skipped += 1; continue; }
    const conversationId = String(conversation.uuid ?? conversation.id ?? sha256(JSON.stringify(conversation.name ?? '')).slice(0, 16));
    let sequence = 0;
    for (const message of messages) {
      if (message?.sender !== 'human') continue;
      let body = cleanText(message.text);
      if (!body && Array.isArray(message.content)) {
        body = cleanText(message.content.filter(part => part?.type === 'text').map(part => part.text).join('\n'));
      }
      if (!body) continue;
      const occurredAt = iso(message.created_at) || iso(conversation.created_at);
      if (!occurredAt) { skipped += 1; continue; }
      utterances.push({
        source: 'claude', conversationId, title: cleanText(conversation.name) || null,
        sequence: sequence++, body, occurredAt, links: [], tags: []
      });
    }
  }
  return { ok: true, status: 'EXPORT_PARSED', source: 'claude', utterances, skipped };
}

/**
 * Markdown notes (an Obsidian vault or any folder). Input is a list of
 * `{ path, content, modifiedAt }`; reading the disk is the script's job.
 * Wikilinks and #tags are kept as the founder's own explicit structure.
 */
export function parseMarkdownNotes(files) {
  if (!Array.isArray(files)) return fail('EXPORT_INVALID', ['notes-must-be-a-list']);
  const utterances = [];
  let skipped = 0;
  for (const file of files) {
    let body = cleanText(file?.content);
    const path = cleanText(file?.path);
    if (!body || !path) { skipped += 1; continue; }
    let frontmatterDate = null;
    const fm = body.match(/^---\n([\s\S]*?)\n---\n?/);
    if (fm) {
      const date = fm[1].match(/^(?:date|created):\s*["']?([^"'\n]+)["']?\s*$/m);
      frontmatterDate = date ? iso(date[1].trim()) : null;
      body = body.slice(fm[0].length).trim();
    }
    if (!body) { skipped += 1; continue; }
    const occurredAt = frontmatterDate || iso(file.modifiedAt);
    if (!occurredAt) { skipped += 1; continue; }
    const links = [...body.matchAll(/\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]/g)].map(m => m[1].trim().toLowerCase());
    const tags = [...body.matchAll(/(?:^|\s)#([\p{L}\p{N}_/-]{2,40})/gu)].map(m => m[1].toLowerCase());
    const title = path.split('/').pop().replace(/\.md$/i, '');
    utterances.push({
      source: 'notes', conversationId: `note:${path}`, title, sequence: 0,
      body, occurredAt, links: [...new Set(links)], tags: [...new Set(tags)]
    });
  }
  return { ok: true, status: 'EXPORT_PARSED', source: 'notes', utterances, skipped };
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

/**
 * Whether an output directory is safe for private life data. The core refuses
 * known repository folder names; this also refuses anywhere inside the
 * repository root itself, so `<repo>/my-brain` cannot slip past by name.
 */
export function oceanDestinationAllowed(destination, { repoRoot = null } = {}) {
  const target = cleanText(destination);
  if (!target || !isAbsolute(target)) return { allowed: false, reasonCodes: ['absolute-private-destination-required'] };
  if (repoRoot) {
    const rel = relative(resolve(repoRoot), resolve(target));
    if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) {
      return { allowed: false, reasonCodes: ['private-data-may-not-enter-repository-path'] };
    }
  }
  return { allowed: true, reasonCodes: [] };
}

/**
 * Captures parsed utterances into the private store via the capture layer.
 * Re-importing the same export is idempotent: ids are content-addressed.
 * An utterance longer than the core accepts is split into numbered parts
 * rather than silently truncated.
 */
export function importUtterances({ store = [], utterances = [], consent = null, authorization = null, destination = null, repoRoot = null, now = new Date() } = {}) {
  if (!founderAuthorized(authorization)) return fail('OCEAN_FOUNDER_AUTHORITY_REQUIRED', ['founder-authorization-required']);
  const routing = oceanDestinationAllowed(destination, { repoRoot });
  if (!routing.allowed) return fail('OCEAN_DESTINATION_REFUSED', routing.reasonCodes);

  let current = store;
  const meta = {};
  let recorded = 0;
  let duplicates = 0;
  const refused = [];
  for (const utterance of utterances) {
    const parts = [];
    for (let i = 0; i < utterance.body.length; i += MAX_UTTERANCE_CHARS) parts.push(utterance.body.slice(i, i + MAX_UTTERANCE_CHARS));
    parts.forEach((part, index) => {
      const result = captureWillEvent({
        store: current, utterance: part, consent, authorization, destination,
        occurredAt: utterance.occurredAt, now
      });
      if (!result.ok) { refused.push({ status: result.status, reasonCodes: result.reasonCodes }); return; }
      if (!result.persisted) return;
      current = result.store;
      if (result.duplicate) duplicates += 1; else recorded += 1;
      meta[result.record.id] = {
        source: utterance.source,
        conversationId: utterance.conversationId,
        title: utterance.title,
        sequence: utterance.sequence,
        part: parts.length > 1 ? index + 1 : null,
        links: utterance.links,
        tags: utterance.tags
      };
    });
  }
  return {
    ok: refused.length === 0,
    status: refused.length ? 'OCEAN_IMPORT_PARTIAL' : 'OCEAN_IMPORTED',
    recorded, duplicates, refused, store: current, meta,
    businessEffectAuthority: 'NONE', externalEffects: []
  };
}

// ---------------------------------------------------------------------------
// The map
// ---------------------------------------------------------------------------

const STOPWORDS = new Set(`a about above after again against all am an and any are aren't as at be because been before being below between both but by can can't cannot could couldn't did didn't do does doesn't doing don't down during each few for from further had hadn't has hasn't have haven't having he her here hers herself him himself his how i i'd i'll i'm i've if in into is isn't it it's its itself let's me more most mustn't my myself no nor not of off on once only or other ought our ours ourselves out over own same she should shouldn't so some such than that that's the their theirs them themselves then there there's these they they're this those through to too under until up very was wasn't we we're were weren't what what's when where which while who whom why will with won't would wouldn't you you'd you'll you're you've your yours yourself yourselves also just like get got make want need know think really thing things one way use using used can could would please thanks thank yes okay ok hi hello help tell give write show explain lot much many even still well good new now going go see say said also maybe something anything everything im dont`.split(/\s+/));

export function tokenize(body) {
  return (String(body).toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}][\p{L}\p{N}'_-]{2,}/gu) || [])
    .map(token => token.replace(/^'+|'+$/g, ''))
    .filter(token => token.length >= 3 && token.length <= 40 && !STOPWORDS.has(token) && !/^\d+$/.test(token));
}

function cosine(a, b) {
  let dot = 0;
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  for (const [term, weight] of small) {
    const other = large.get(term);
    if (other) dot += weight * other;
  }
  return dot;
}

/**
 * Builds the brain map from records the founder allowed to be modelled.
 * Deterministic: same store, same map. No model or network call.
 */
export function buildThoughtGraph({ store = [], meta = {}, authorization = null, neighbours = 4, minSimilarity = 0.12, mergeSimilarity = 0.22, now = new Date() } = {}) {
  if (!founderAuthorized(authorization)) return fail('OCEAN_FOUNDER_AUTHORITY_REQUIRED', ['founder-authorization-required']);
  const eligible = recordsEligibleFor(store, 'MODEL').filter(row => row?.kind === 'THOUGHT');
  const withheld = store.length - eligible.length;
  const records = [...eligible].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.id.localeCompare(b.id));

  // TF-IDF vectors, L2-normalised.
  const termLists = records.map(row => tokenize(row.body));
  const df = new Map();
  for (const terms of termLists) for (const term of new Set(terms)) df.set(term, (df.get(term) || 0) + 1);
  const n = Math.max(records.length, 1);
  const vectors = termLists.map(terms => {
    const tf = new Map();
    for (const term of terms) tf.set(term, (tf.get(term) || 0) + 1);
    const vec = new Map();
    let norm = 0;
    for (const [term, count] of tf) {
      const docFreq = df.get(term);
      if (docFreq < 2 && n > 3) continue; // a term only one thought uses links nothing
      const weight = (1 + Math.log(count)) * Math.log(1 + n / docFreq);
      vec.set(term, weight);
      norm += weight * weight;
    }
    norm = Math.sqrt(norm) || 1;
    for (const [term, weight] of vec) vec.set(term, weight / norm);
    return vec;
  });

  const edgeMap = new Map();
  const addEdge = (i, j, kind, weight) => {
    if (i === j) return;
    const [a, b] = i < j ? [i, j] : [j, i];
    const key = `${a}:${b}`;
    const existing = edgeMap.get(key);
    if (!existing || existing.weight < weight) edgeMap.set(key, { a, b, kind: existing && existing.kind !== kind ? 'mixed' : kind, weight });
  };

  // Similarity: top-k neighbours above the floor. O(n^2) is fine for personal
  // scale (tens of thousands); an inverted index keeps it practical.
  const index = new Map();
  vectors.forEach((vec, i) => { for (const term of vec.keys()) { if (!index.has(term)) index.set(term, []); index.get(term).push(i); } });
  vectors.forEach((vec, i) => {
    const candidates = new Set();
    for (const term of vec.keys()) {
      const posting = index.get(term);
      if (posting.length > 400) continue; // ubiquitous terms add noise, not signal
      for (const j of posting) if (j !== i) candidates.add(j);
    }
    const scored = [...candidates].map(j => [j, cosine(vec, vectors[j])]).filter(([, s]) => s >= minSimilarity).sort((x, y) => y[1] - x[1]).slice(0, neighbours);
    for (const [j, s] of scored) addEdge(i, j, 'similar', Number(s.toFixed(4)));
  });

  // Conversation flow and explicit wikilinks.
  const byConversation = new Map();
  records.forEach((row, i) => {
    const m = meta[row.id];
    if (!m) return;
    if (!byConversation.has(m.conversationId)) byConversation.set(m.conversationId, []);
    byConversation.get(m.conversationId).push(i);
  });
  for (const members of byConversation.values()) {
    members.sort((x, y) => (meta[records[x].id].sequence - meta[records[y].id].sequence) || records[x].occurredAt.localeCompare(records[y].occurredAt));
    for (let k = 1; k < members.length; k += 1) addEdge(members[k - 1], members[k], 'flow', 0.5);
  }
  const titleIndex = new Map();
  records.forEach((row, i) => { const t = meta[row.id]?.source === 'notes' ? String(meta[row.id].title).toLowerCase() : null; if (t) titleIndex.set(t, i); });
  records.forEach((row, i) => { for (const link of meta[row.id]?.links || []) { const j = titleIndex.get(link); if (j !== undefined) addEdge(i, j, 'link', 1); } });

  const edges = [...edgeMap.values()];

  // Clusters: weighted label propagation, deterministic order and tie-break.
  const adjacency = records.map(() => []);
  for (const e of edges) { adjacency[e.a].push([e.b, e.weight]); adjacency[e.b].push([e.a, e.weight]); }
  let labels = records.map((_, i) => i);
  for (let round = 0; round < 20; round += 1) {
    let changed = false;
    const next = [...labels];
    for (let i = 0; i < records.length; i += 1) {
      if (!adjacency[i].length) continue;
      const votes = new Map();
      for (const [j, w] of adjacency[i]) votes.set(labels[j], (votes.get(labels[j]) || 0) + w);
      let best = labels[i];
      let bestScore = votes.get(best) ?? -1;
      for (const [label, score] of votes) if (score > bestScore + 1e-12 || (Math.abs(score - bestScore) <= 1e-12 && label < best)) { best = label; bestScore = score; }
      if (best !== labels[i]) { next[i] = best; changed = true; }
    }
    labels = next;
    if (!changed) break;
  }
  // Label propagation over k-nearest neighbours leaves near-duplicate cliques
  // as separate islands. Merge clusters whose centroids overlap, most similar
  // pair first, so one subject discussed in different words becomes one theme.
  {
    const groups = new Map();
    labels.forEach((label, i) => { if (!groups.has(label)) groups.set(label, []); groups.get(label).push(i); });
    const centroid = members => {
      const sum = new Map();
      for (const i of members) for (const [term, w] of vectors[i]) sum.set(term, (sum.get(term) || 0) + w);
      let norm = 0; for (const w of sum.values()) norm += w * w; norm = Math.sqrt(norm) || 1;
      for (const [term, w] of sum) sum.set(term, w / norm);
      return sum;
    };
    const live = new Map([...groups].map(([label, members]) => [label, { members, c: centroid(members) }]));
    for (;;) {
      let best = null;
      const keys = [...live.keys()].sort((a, b) => a - b);
      for (let x = 0; x < keys.length; x += 1) for (let y = x + 1; y < keys.length; y += 1) {
        const s = cosine(live.get(keys[x]).c, live.get(keys[y]).c);
        if (s >= mergeSimilarity && (!best || s > best.s + 1e-12)) best = { a: keys[x], b: keys[y], s };
      }
      if (!best) break;
      const merged = [...live.get(best.a).members, ...live.get(best.b).members];
      live.delete(best.b);
      live.set(best.a, { members: merged, c: centroid(merged) });
    }
    for (const [label, { members }] of live) for (const i of members) labels[i] = label;
  }

  const clusterIds = new Map();
  const clusterMembers = new Map();
  labels.forEach((label, i) => {
    if (!clusterIds.has(label)) clusterIds.set(label, clusterIds.size);
    const c = clusterIds.get(label);
    if (!clusterMembers.has(c)) clusterMembers.set(c, []);
    clusterMembers.get(c).push(i);
  });

  // Theme names and recurrence: a cluster the founder returned to across
  // several separate conversations, spread over time.
  const DAY = 86400000;
  const themes = [];
  for (const [c, members] of clusterMembers) {
    // Name a theme by terms that are common inside it and rare outside it.
    const weight = new Map();
    const inside = new Map();
    for (const i of members) for (const term of vectors[i].keys()) inside.set(term, (inside.get(term) || 0) + 1);
    for (const [term, count] of inside) {
      const coverage = count / members.length;
      const exclusivity = count / df.get(term);
      weight.set(term, coverage * exclusivity * Math.log(1 + count));
    }
    for (const i of members) for (const tag of meta[records[i].id]?.tags || []) weight.set(tag, (weight.get(tag) || 0) + 2);
    const keywords = [...weight.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, 5).map(([t]) => t);
    const conversations = new Set(members.map(i => meta[records[i].id]?.conversationId ?? records[i].id));
    const times = members.map(i => Date.parse(records[i].occurredAt));
    const spanDays = Math.round((Math.max(...times) - Math.min(...times)) / DAY);
    const recurring = members.length >= 3 && conversations.size >= 3 && spanDays >= 30;
    themes.push({
      id: c, size: members.length, keywords, label: keywords.slice(0, 3).join(' · ') || 'unlabelled',
      conversations: conversations.size, firstAt: records[members[0]].occurredAt,
      lastAt: records[members[members.length - 1]].occurredAt, spanDays, recurring
    });
  }
  themes.sort((x, y) => y.size - x.size || x.id - y.id);

  const nodes = records.map((row, i) => {
    const m = meta[row.id] || {};
    const top = [...vectors[i].entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).slice(0, 4).map(([t]) => t);
    return {
      id: row.id, t: row.occurredAt, cluster: clusterIds.get(labels[i]),
      source: m.source || 'capture', title: m.title || null, conversationId: m.conversationId || null,
      keywords: [...new Set([...(m.tags || []), ...top])].slice(0, 5),
      degree: adjacency[i].length, body: row.body
    };
  });

  return {
    ok: true, status: 'OCEAN_GRAPH_BUILT', version: THOUGHT_OCEAN_VERSION,
    builtAt: iso(now), nodes,
    links: edges.map(e => ({ source: nodes[e.a].id, target: nodes[e.b].id, kind: e.kind, weight: e.weight })),
    themes, withheldFromModel: withheld,
    method: 'TF-IDF cosine + conversation flow + wikilinks, label propagation; no model or network call',
    truthBoundary: 'A map of word overlap and sequence. Themes are lexical clusters, not interpretations of what a thought means.',
    businessEffectAuthority: 'NONE', externalEffects: []
  };
}

// ---------------------------------------------------------------------------
// Proof of prior thought
// ---------------------------------------------------------------------------

/** The leaf for a record commits to its id, time and exact body. */
export function thoughtLeaf(record) {
  return sha256(`thought-ocean-leaf\n${record.id}\n${record.occurredAt}\n${sha256(record.body)}`);
}

const parentHash = (left, right) => sha256(`thought-ocean-node\n${left}\n${right}`);

/**
 * Merkle tree over every THOUGHT in the store (consent does not exclude a
 * record from its own proof: proving is not modelling). Leaves are sorted so
 * the root does not depend on import order.
 */
export function buildPriorThoughtProof({ store = [], now = new Date() } = {}) {
  const leaves = store.filter(row => row?.kind === 'THOUGHT').map(row => ({ id: row.id, leaf: thoughtLeaf(row) }))
    .sort((a, b) => a.leaf.localeCompare(b.leaf));
  if (!leaves.length) return fail('OCEAN_PROOF_EMPTY', ['no-thoughts-to-prove']);
  const levels = [leaves.map(l => l.leaf)];
  while (levels[levels.length - 1].length > 1) {
    const prev = levels[levels.length - 1];
    const next = [];
    for (let i = 0; i < prev.length; i += 2) next.push(parentHash(prev[i], prev[i + 1] ?? prev[i]));
    levels.push(next);
  }
  const proofs = {};
  leaves.forEach((l, index) => {
    const path = [];
    let idx = index;
    for (let level = 0; level < levels.length - 1; level += 1) {
      const row = levels[level];
      const isRight = idx % 2 === 1;
      const sibling = isRight ? row[idx - 1] : (row[idx + 1] ?? row[idx]);
      path.push({ side: isRight ? 'L' : 'R', hash: sibling });
      idx = Math.floor(idx / 2);
    }
    proofs[l.id] = { leaf: l.leaf, path };
  });
  return {
    ok: true, status: 'OCEAN_PROOF_BUILT', root: levels[levels.length - 1][0], leafCount: leaves.length,
    computedAt: iso(now), proofs,
    howToAnchor: 'Timestamp the root yourself (e.g. `ots stamp` on a file containing it). Nothing here publishes it.',
    businessEffectAuthority: 'NONE', externalEffects: []
  };
}

/** Verifies that a record, exactly as given, is included under a root. */
export function verifyPriorThought({ record, proof, root }) {
  if (!record || !proof || !root || !Array.isArray(proof.path)) return { ok: false, status: 'OCEAN_PROOF_MALFORMED' };
  let hash = thoughtLeaf(record);
  if (hash !== proof.leaf) return { ok: false, status: 'OCEAN_PROOF_RECORD_ALTERED' };
  for (const step of proof.path) {
    if (!step || typeof step.hash !== 'string' || (step.side !== 'L' && step.side !== 'R')) return { ok: false, status: 'OCEAN_PROOF_MALFORMED' };
    hash = step.side === 'L' ? parentHash(step.hash, hash) : parentHash(hash, step.hash);
  }
  return hash === root ? { ok: true, status: 'OCEAN_PROOF_VERIFIED' } : { ok: false, status: 'OCEAN_PROOF_ROOT_MISMATCH' };
}

// ---------------------------------------------------------------------------
// Vault export: plain markdown an assistant (Claude Code, Obsidian) can read.
// ---------------------------------------------------------------------------

export function renderVault({ graph }) {
  if (!graph?.ok) return fail('OCEAN_GRAPH_REQUIRED', ['graph-required']);
  const files = {};
  const byCluster = new Map();
  for (const node of graph.nodes) {
    if (!byCluster.has(node.cluster)) byCluster.set(node.cluster, []);
    byCluster.get(node.cluster).push(node);
  }
  const themeFile = theme => `themes/${String(theme.id).padStart(4, '0')}-${theme.keywords.slice(0, 3).join('-').replace(/[^\p{L}\p{N}-]+/gu, '') || 'theme'}.md`;
  const index = ['# Thought Ocean', '', `Built ${graph.builtAt}. ${graph.nodes.length} thoughts, ${graph.themes.length} themes.`, '', '## Themes', ''];
  for (const theme of graph.themes) {
    const file = themeFile(theme);
    index.push(`- [[${file.replace(/\.md$/, '')}|${theme.label}]] — ${theme.size} thoughts${theme.recurring ? `, **recurring** across ${theme.conversations} conversations over ${theme.spanDays} days` : ''}`);
    const lines = [`# ${theme.label}`, '', `Keywords: ${theme.keywords.join(', ')}`, `First: ${theme.firstAt} · Last: ${theme.lastAt}`, ''];
    for (const node of byCluster.get(theme.id) || []) {
      lines.push(`## ${node.t.slice(0, 10)} · ${node.source}${node.title ? ` · ${node.title}` : ''}`, '', node.body, '');
    }
    files[file] = lines.join('\n');
  }
  files['INDEX.md'] = index.join('\n');
  return { ok: true, status: 'OCEAN_VAULT_RENDERED', files };
}
