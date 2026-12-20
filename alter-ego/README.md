# Alter Ego — the heartbeat (v1)

The living loop: **capture → private memory → reflection → morning message as you → your correction → updated self-model.**

- Core: `src/alter-ego/heartbeat.mjs` (pure, tested). Models: `src/alter-ego/model.mjs`. CLI: `scripts/alter-ego.mjs`.
- Storage: AES-256-GCM via the existing private store, at `~/.uberbond-private/alter-ego-state.json`. Paths inside the repo are refused.
- Laws in code: every line shown must cite real records; numbers must appear in the cited records; your corrections beat its guesses forever; forgetting cascades; nothing is sent or spent.
- Offline by default ($0). `ALTER_EGO_LIVE=1` turns on a real model via OpenRouter (`ALTER_EGO_MODEL`, default `google/gemini-helium`).

```bash
export UBERBOND_PRIVATE_LIFE_KEY=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")  # keep it safe
npm run alter-ego -- seed NORTH_STAR.md
npm run alter-ego -- commit "Never drop the alter ego for a shiny new project" --when "pivot,new project"
npm run alter-ego -- capture "thinking of a new project again"
npm run alter-ego -- reflect && npm run alter-ego -- morning
npm run test:alter-ego
```

Next: a chat/voice channel (Telegram or WhatsApp), nightly schedule, council of selves, approval queue.
