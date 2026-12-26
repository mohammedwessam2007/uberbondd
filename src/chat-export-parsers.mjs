// Chat-export parsers shared by the Thought Ocean (Node) and the UberMind living loop
// (Node and the Noetic page). Pure: no I/O, no Node built-ins, so the page can bundle it.
// Only the founder's own messages are returned; assistant output is never filed as a thought.

const fnvId = value => { let h = 0x811c9dc5; for (const ch of String(value)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); };

export const iso = value => {
  if (value === null || value === undefined || value === '') return null;
  const date = typeof value === 'number'
    ? new Date(value < 1e12 ? value * 1000 : value)
    : new Date(String(value));
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
};

export const fail = (status, reasonCodes, extra = {}) => ({
  ok: false, status, reasonCodes: [...new Set(reasonCodes.filter(Boolean))],
  businessEffectAuthority: 'NONE', ...extra
});

export const cleanText = value => String(value ?? '').replace(/\r\n/g, '\n').trim();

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
export function parseChatGPTExport(data, { hashId = fnvId } = {}) {
  if (!Array.isArray(data)) return fail('EXPORT_INVALID', ['chatgpt-export-must-be-an-array']);
  const utterances = [];
  let skipped = 0;
  for (const conversation of data) {
    const mapping = conversation?.mapping;
    if (!mapping || typeof mapping !== 'object') { skipped += 1; continue; }
    const conversationId = String(conversation.conversation_id ?? conversation.id ?? hashId(JSON.stringify(conversation.title ?? '')).slice(0, 16));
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
export function parseClaudeExport(data, { hashId = fnvId } = {}) {
  if (!Array.isArray(data)) return fail('EXPORT_INVALID', ['claude-export-must-be-an-array']);
  const utterances = [];
  let skipped = 0;
  for (const conversation of data) {
    const messages = conversation?.chat_messages;
    if (!Array.isArray(messages)) { skipped += 1; continue; }
    const conversationId = String(conversation.uuid ?? conversation.id ?? hashId(JSON.stringify(conversation.name ?? '')).slice(0, 16));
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


/** Detects ChatGPT, Claude or a list of {path, content} notes and parses it. */
export function parseAnyExport(data, options) {
  if (Array.isArray(data) && data.some(c => c && typeof c === 'object' && c.mapping)) return parseChatGPTExport(data, options);
  if (Array.isArray(data) && data.some(c => c && typeof c === 'object' && Array.isArray(c.chat_messages))) return parseClaudeExport(data, options);
  if (Array.isArray(data) && data.some(f => f && typeof f === 'object' && typeof f.content === 'string' && typeof f.path === 'string')) return parseMarkdownNotes(data);
  return fail('EXPORT_UNRECOGNIZED', ['not-a-chatgpt-claude-or-notes-export']);
}

const STOPWORDS = new Set(`a about above after again against all am an and any are aren't as at be because been before being below between both but by can can't cannot could couldn't did didn't do does doesn't doing don't down during each few for from further had hadn't has hasn't have haven't having he her here hers herself him himself his how i i'd i'll i'm i've if in into is isn't it it's its itself let's me more most mustn't my myself no nor not of off on once only or other ought our ours ourselves out over own same she should shouldn't so some such than that that's the their theirs them themselves then there there's these they they're this those through to too under until up very was wasn't we we're were weren't what what's when where which while who whom why will with won't would wouldn't you you'd you'll you're you've your yours yourself yourselves also just like get got make want need know think really thing things one way use using used can could would please thanks thank yes okay ok hi hello help tell give write show explain lot much many even still well good new now going go see say said also maybe something anything everything im dont`.split(/\s+/));

/** Text to search words. It knows nothing about private data, so other programs may use it. */
export function tokenize(body) {
  return (String(body).toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}][\p{L}\p{N}'_-]{2,}/gu) || [])
    .map(token => token.replace(/^'+|'+$/g, ''))
    .filter(token => token.length >= 3 && token.length <= 40 && !STOPWORDS.has(token) && !/^\d+$/.test(token));
}
