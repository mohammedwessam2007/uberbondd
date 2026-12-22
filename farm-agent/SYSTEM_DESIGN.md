# Adleya Mango Orchard Agent — System Design v1

Date: 2026-12-20 · Status: DESIGN (nothing built or deployed) · Sources: `research/01`–`06`, `FEATURES.md`.

## 0. Laws
1. **Voice-only front, invisible engine.** People touch only WhatsApp voice notes, photos, short videos, a phone call, paper.
2. **Jobs, not models.** Every AI task is a job with a quality bar; the router picks the cheapest model that passes the farm exam.
3. **Safety is code, not AI.** Spray rules, pre-harvest interval, residue lock, money limits are deterministic.
4. **Humans hold money and final say.** The system never moves money; the owner approves anything that sells, spends or sprays.
5. **The farm owns its data.** Postgres + object storage under family control; switching models loses nothing.
6. **Truthful.** Every statement traceable to a record; no invented news; the bot admits it is a system if asked.
7. **Budget cap** (default $15/month) with graceful downgrade of routine jobs only.

## 1. People and channels
| Person | Role | Channel | Style |
|---|---|---|---|
| the owner | Boss, final decisions | WhatsApp voice in/out, photos, end-of-season video, printed book | Warm Egyptian Arabic, playful mafia-boss framing aimed at pests/thieves/lowballers |
| Uncle | Engineer, Saturday visits | WhatsApp voice + short text, Friday brief, Saturday list | Reservoir-engineering language, P10/P50/P90 |
| Ghafeer | Ground operator | Voice notes, photos, videos only | Simple, respectful, landmarks he knows |
| Admin (you) | Setup, monitoring | WhatsApp + logs | Technical |
| Traders/buyers | Market | Same business number, opt-in only, business-purpose templates | Formal-polite |

One WhatsApp Business number via **Meta Cloud API direct** ("مكتب متابعة الجنينة"). Business-purpose bot only (general-purpose AI chatbots banned since 2026-01-15).

## 2. Architecture
```
WhatsApp Cloud API ──webhook──► Ingress service (Render, Python/FastAPI)
                                   │  verify signature, store media → R2, enqueue job
                                   ▼
                          Job queue (Postgres table, Neon)
          ┌────────────────────────┼─────────────────────────────┐
          ▼                        ▼                             ▼
  Understanding            Perception (nightly batch)     External data (scheduled)
  STT → normalize →        frames → tree re-ID →          weather, Sentinel-2 NDVI,
  extract typed events     stage / fruit / pest obs       Obour prices from Arabic news
          └────────────────────────┼─────────────────────────────┘
                                   ▼
                        FARM MEMORY (Postgres)
                                   ▼
                 BRAIN: rules engine + statistical models + LLM planner
                                   ▼
                 DECISIONS (typed, with stakes + reversibility)
                     │ routine → ghafeer   │ money/sell/spray → the owner yes/no   │ technical → uncle
                                   ▼
                 COMPOSER (persona style, length cap) → TTS → WhatsApp
                 (24h-window manager: free-form while open, template when closed)

   Cross-cutting: MODEL ROUTER + FARM EXAM · receipts · cost meter · backups · kill switch
```

### 2.1 Farm memory (core tables)
`people, blocks, trees(id, block, variety, landmark, embedding), media, events, observations(tree, stage, panicles, fruit_count, malformation, pest, source_media), tasks, sprays(product, dose, date, phi_until), irrigation, traps, soil_water_leaf_tests, weather_daily, ndvi_block, prices_obour(variety, date, low, high, source), offers, auctions, bids, orders, payments(manual confirm), harvest_lots, losses, forecasts(target, value, interval, made_at, model), decisions(type, stakes, approver, outcome), unknowns (gaps ledger), stories (the owner's memories), model_runs (job, model, cost, latency, result), exam_items.`

### 2.2 Understanding pipeline
1. Voice note → STT job → Egyptian-Arabic normalizer (farm vocabulary: tree names, landmarks, product names).
2. Extractor (cheap LLM, strict JSON schema) → typed events: `observation | task_done | expense | trader_offer | order | answer | command | story`.
3. Missing slot → one natural follow-up question to the same person.
4. Onboarding engine: walks the gaps ledger, one question per person per day, routes "مش عارفة" to the next best person.

### 2.3 Perception (nightly, batch prices)
- Ghafeer row-walk videos → key frames (keep frames, delete raw after 30 days).
- **Tree re-ID:** row order + GPS + visual embedding of trunk/canopy; ambiguous matches ask the ghafeer one question.
- Per tree: phenology stage, panicle count (Jan–Mar), malformation marks, fruit count (Apr–Jun) with occlusion correction calibrated to harvested crates.
- Trap photos → fly counts; leaf close-ups → scale %, mildew signs.
- Freshness check: random codeword spoken in video (STT verifies).

### 2.4 External data
- Weather: NASA POWER + ECMWF open forecasts (licence to confirm); Open-Meteo paid plan only if needed (commercial use).
- Sentinel-2 NDVI per block (10 m; blocks, not trees) via Copernicus Data Space.
- Obour prices: daily fetch of Arabic news price articles → LLM extraction → validation (range checks, two-source agreement) → `prices_obour`.

### 2.5 Brain
**Rules engine (deterministic):** variety-aware calendar (Ewais early, Keitt Aug–Oct), stage-triggered tasks (post-harvest pruning, induction window Oct–Dec, flowering), alerts (bloom heat/cold Feb–Apr, khamasin, mildew risk Feb–May, trap threshold, scale ≈10%), spray lock (APC list + PHI + export MRL once lists are loaded), pre-sale cap, money limits.
**Statistical models:** hierarchical Bayesian yield per tree/block; alternate-bearing state; season price forecaster (regional bloom weather → supply → price); sell/hold; fair-price for ضمان; cash-flow P10/P50/P90; adaptive row-vs-row trials; scoreboard of every forecast vs outcome.
**LLM planner:** turns state into decisions and messages; daily (mid tier) and weekly deep review (top tier); never overrides rules.

### 2.6 Decisions and approvals
Each decision: `type, recommendation, evidence, money_at_stake, reversible?, deadline, approver`. Routine field tasks go straight to the ghafeer in the owner's name; selling, spending, spraying, pre-sale terms need her آه/لأ; technical anomalies go to the uncle. Unanswered by deadline → safe default (do nothing / wait).

### 2.7 Composer and voice
Persona style guides + hard caps (owner 30–60 s brief, uncle 25 s, ghafeer ≤10 s commands). TTS voice chosen by the owner herself from 3 samples. Quiet hours. Window manager keeps conversations inside the free 24-h service window.

### 2.8 Market module
Obour price log + alerts · fair-price checker for on-tree sale · offer comparison (net/kg) · variety-to-buyer routing · **sealed-bid auction** among invited, opted-in real traders · pre-orders with InstaPay deposit (humans receive money; system reconciles screenshots) capped below P10 yield, weather-aware cap, written shortfall rule (lawyer review vs Law 181/2018) · seconds channel · repeat-customer list.

### 2.9 Model router and farm exam
Job registry: `job, quality_bar, candidates, champion, fallbacks, budget_share`. Weekly scout of OpenRouter `/models`; nightly batch exam on `exam_items` (50 voice notes with verified transcripts, 100 tree photos with IDs/counts, 20 price articles, 30 decisions with known answers); promotion path shadow (7 days) → canary 10% → champion; automatic rollback on scoreboard drop; every message records the model that produced it.

### 2.10 Safety, privacy, resilience
Deterministic locks (above) · system holds no payment credentials · providers that do not train on inputs · Meta webhook signature checks · secrets in Render env only · Neon branch backups + weekly export · admin kill switch (message "وقف") · cost meter with hard cap · audit log of every outbound message and decision.

## 3. Model lineup (2026-12-20) — lean, 4 models + a voice
| Job | Model | Why this one |
|---|---|---|
| Ears (voice → text) | Cohere Transcribe Arabic; challenger Gemini Transcribe 1 | Only verified Egyptian score (WER 19.16) |
| Hands (extraction, routine messages, ghafeer commands) | DeepSeek V4.1 Flash; challenger Muse Ember 1.1 | AA 38 at $0.034 in; the job is easy |
| Eyes (fruit counts, tree re-ID, pests) | Gemini Helium batch; Qwen4 35B only to drop blurry frames | strongest affordable vision+video tier |
| Brain (daily decisions, weekly review, season plan) | Gemini Helium (batch for weekly); challengers Gemini Hydrogen, GPT-6.2 Sol | AA 55 at $1.50/$7.50, reads voice/photo/video; watch its reported ~18% AA-Omniscience hallucination rate (Hydrogen ~8%); Sol has widespread late-Nov 2026 user reports of laziness |
| Voice out | the owner picks by ear | no Arabic TTS ranking exists |

Rule for the brain: every number and fact in a message must point to a record ID; a code check rejects any message whose facts are not in the database.

Cut: Fable 5.2, GPT-6.3 Astra, Gemini 4 Neon, Opus 5.5 (overkill, 2–4× cost, no gain on rule+data work); Sonnet 5.5 and Haiku 5.5 (beaten on score per dollar by Sol and DeepSeek; kept only as fallbacks); Mistral 5 Nano, Inkling Mini, free models (too weak or rate-limited for anything but filtering). The farm exam can still overturn any of this.

## 4. Running cost (estimate)
Models ~$4–8 · STT ~$0.5 · TTS ~$0.5–2 · WhatsApp ~$0–1 · Render $7 (or $0 on Oracle Always Free) · Neon $0 · R2 $0 → **≈ $5–18/month (~250–900 EGP)**. Hard cap $15 by default. Re-check prices after 2027-01-01.

## 5. Build plan
| Phase | When | Delivers |
|---|---|---|
| 0 | Weeks 1–2 | Number + Cloud API webhook, memory schema, STT, extractor, onboarding questions, owner morning brief, uncle Friday brief, ghafeer tasks, admin kill switch, cost meter |
| 1 | By Feb (before flowering) | Rules engine + variety calendar, bloom heat/cold + mildew alerts, trap/scale logs, spray lock skeleton, Obour price log, fair-price checker, router + first farm exam |
| 2 | Mar–Jun | Tree re-ID, panicle/fruit counting, alternate-bearing tracker, pre-orders with caps, season price forecaster, row trials |
| 3 | Jul–Oct | Harvest stretcher, sealed-bid auction, offer comparison, loss tracker, export checklist |
| 4 | Nov–Dec | Season review + calibration, pruning/induction plan, documentary video, printed memoir |

## 6. Owner-only gates (need approval or action)
1. A new SIM/number for the business account; Meta business setup (verification may need documents).
2. Spending: Render $7/month, ~$10 OpenRouter credits, Cohere/Google STT usage; optional phone for ghafeer.
3. Extension office: APC approved mango products, fertilizer schedule, hot-water settings.
4. Lawyer review of pre-sale terms.
5. Farm facts the onboarding will collect: location, feddans, tree count, varieties, water source/EC.

## 7. How this could fail (falsifiers)
- People stop sending voice notes → measure weekly active messages; fix friction first.
- STT misreads the ghafeer → exam WER gate; human-confirm fallback.
- Tree re-ID unreliable → fall back to row/landmark-level records.
- Price extraction wrong → two-source rule; owner confirms before any sale decision.
- Forecasts no better than "same as last year" → scoreboard shows it; drop the model.

## 8. Revision v1.1 — deeper review (2026-12-20)
1. **Code decides, models talk.** All decisions (sell/hold, fair price, spray timing, pre-sale cap, alerts) are computed by rules and statistical models. LLMs only (a) read inputs, (b) phrase outputs, (c) handle genuinely new cases. The "which brain" question shrinks to a few calls a week.
2. **Facts-first messages.** The planner outputs a list of fact IDs from the database; a cheap model phrases them; a checker from a *different model family* verifies every claim maps to a fact; failures are regenerated or dropped. Generator Gemini/DeepSeek, checker Claude Haiku 5.5 (anti-correlated errors).
3. **Painted tree numbers.** Number every trunk with paint (≈0 cost). Vision reads the number (OCR); visual re-ID is only the backup. Far more reliable than tagless matching.
4. **WhatsApp compresses video.** Fruit counting uses still photos from fixed stops, not videos. Videos are only for walk-throughs and freshness checks.
5. **Media expires on Meta's side.** Download every media file to R2 immediately on webhook.
6. **Calibration trees.** 20 trees picked and weighed individually each harvest — the ground truth for fruit-count and yield models.
7. **Farm-gate vs Obour.** News prices are wholesale categories; learn the gap between Obour and the owner's actual sale prices from her real sales.
8. **Baseline scoreboard.** Every recommendation is scored against a naive baseline ("same as last year"). If the system can't beat it, we say so.
9. **Bonus integrity.** Ghafeer bonuses pay only on findings confirmed by photo + later evidence, so they can't be gamed.
10. **Consent and data law.** Tell everyone what is recorded; Egypt's Personal Data Protection Law 151/2020 applies to recordings of people (check obligations).
11. **The real bottleneck is people, not models.** Track weekly: messages from the ghafeer, the owner's replies, uncle's Saturday checks. If those fall, fix friction before touching models.

Updated lineup: Ears Cohere Transcribe Arabic · Hands/phrasing DeepSeek V4.1 Flash · Checker Claude Haiku 5.5 · Eyes + new cases + weekly synthesis Gemini Helium · Decisions: code.
