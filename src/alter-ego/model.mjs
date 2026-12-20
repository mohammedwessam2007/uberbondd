// Model adapters for the alter ego. Jobs, not models: the model id is config.
// Real calls go through OpenRouter only when the owner turns them on with
// ALTER_EGO_LIVE=1. Otherwise the offline adapter answers deterministically
// from the records themselves, so the heartbeat runs at $0.

import { recall } from './heartbeat.mjs';

export const DEFAULT_MODEL = process.env.ALTER_EGO_MODEL || 'google/gemini-helium';

export function openRouterModel({ model = DEFAULT_MODEL, apiKey = process.env.OPENROUTER_API_KEY || 'proxy-injected', fetchImpl = fetch, maxTokens = 1200 } = {}) {
  return {
    id: model,
    async complete({ system, user }) {
      const res = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }]
        })
      });
      if (!res.ok) throw new Error(`model call failed: HTTP ${res.status}`);
      const body = await res.json();
      return { text: body.choices?.[0]?.message?.content ?? '', model: body.model || model, usage: body.usage || null };
    }
  };
}

/** Deterministic stand-in: echoes the owner's own recent records back, cited. */
export function offlineModel(state) {
  return {
    id: 'offline-echo',
    async complete({ user }) {
      const ids = [...user.matchAll(/^\[(m_[a-f0-9]{10})\][^\n]*/gm)].map(m => m[1]);
      const recent = ids.slice(0, 3).map(id => state.records.find(r => r.id === id)).filter(Boolean);
      const morning = recent.map(r => ({ text: `Still on my mind: ${r.text.slice(0, 160)}`, sources: [r.id] }));
      const threads = [];
      for (const r of recent) {
        const older = recall(state, r.text, { limit: 3 }).find(h => h.id !== r.id && h.kind === 'memory');
        if (older) threads.push({ text: `"${r.text.slice(0, 80)}" connects to what I said before: "${older.text.slice(0, 80)}"`, sources: [r.id, older.id] });
      }
      return { text: JSON.stringify({ morning, threads, hypotheses: [] }), model: 'offline-echo', usage: null };
    }
  };
}

export function pickModel(state, env = process.env) {
  return env.ALTER_EGO_LIVE === '1' ? openRouterModel({ model: env.ALTER_EGO_MODEL || DEFAULT_MODEL }) : offlineModel(state);
}
