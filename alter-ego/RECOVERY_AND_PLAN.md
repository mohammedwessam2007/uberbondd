# Alter Ego — Recovery Synthesis and Build Plan

Date: 2026-12-20 · Sources: `recovery/01_existing_code.md`, `02_concept_inventory.md`, `03_moonshots_and_history.md`.

## 1. What was recovered
**Vision (canon):** the alter ego already exists in the canon under other names:
- Sovereign Cognitive Continuum, with the Personal Civilization Engine inside it, under the Wessam Singularity.
- Living Mohamed Model `Mohamed(t)`: time-versioned, competing hypotheses about who he is.
- Thought Ocean, Will Kernel / Will Events, Preference Provenance, Soul Archive.
- Personal Council of Future Selves, Adversarial Future Selves, Personal Counterfactual Universe, Unknown-Self Engine.
- Intertemporal Sovereignty, Meta-Volition, Volitional Integrity.
- Intent Compiler, Consequence Ledger, Non-Action Engine.

**Founder 890 ideas:** no literal "alter ego"; the idea is spread across a cluster:
- #0276 Human-AI Organism, #0270 Personal Civilization, #0275 One-Person Research Civilization
- #0282 Longitudinal Self-Model, #0280 Externalized Metacognition, #0278 Cognitive Continuum, #0467 Reality Memory
- #0081 Future-Self Parliament, #0290/#0291 Multi-Life / Impossible-Life, #0080 Identity Compiler, #0079 Life Laboratory
- Guardrails: #0885 Human Authority Kernel, #0350 Rights-Preserving Self-Improvement

**Closest written spec:** issue #385, "Sovereign Companion Layer" (2026-09-04, open, doctrine only). It covers:
- an encrypted vault outside git,
- 16 typed memory classes,
- loyalty rules,
- inferred facts never overwriting stated ones.

**Code:** about 37 modules, ~8,300 lines; 448 of 449 tests pass (the one failure is an unrelated revenue dashboard). The useful pieces:
- an encrypted private life store with a command-line interface (`personal-civilization-private-operator`),
- thought capture with consent,
- a self-model with state vs trait and meta-volition,
- volitional integrity and present-will checks,
- temporal and future-self modules, reachable futures,
- a privacy firewall and the sovereignty type system.

Naming traps: `decision-twin` (a sales buying-group model) and `founder-command-center` (a revenue dashboard).

## 2. Why it never came alive
1. **Guardrails were built before the core loop.** The modules check and score inputs; nothing thinks, talks, or remembers in use.
2. **No real data was ever fed in.** PRs #438 and #534 record that no real personal data was used.
3. **No interface** beyond a terminal command line, plus a generic chat in `api/founder-center.mjs`.
4. **No voice or style layer.** Nothing defines "thinks or speaks like me."
5. **The spec outran the runtime.** On 2026-09-07 the runtime was about 12% of canon. PRs churned: #432 and #433 closed, #616 re-landed as #621.
6. **Work pivoted to revenue and outreach** from October.

## 3. The fix: build the living loop first
`capture → private memory → nightly reflection → morning message as you → your correction → model update`

Everything else hangs off this loop. The loop must run on **real data from day 1**.

## 4. Build plan
| Phase | Delivers | Reuses |
|---|---|---|
| **v0 Seed (week 1)** | Ingest the owner's own writing (repo founder docs, chat exports, notes) into the encrypted store. Draft a "you as I understand you" profile for the owner to correct. | private-operator, capture, core, living-self-model |
| **v1 Living loop (weeks 2–3)** | A chat/voice channel; capture by voice or text; retrieval over memory; nightly reflection; a morning message in his voice; correction loop | lifetime-context-memory taxonomy, privacy firewall, new model + retrieval layer |
| **v2 Calm-self contracts** | Commitment registry written in calm moments; triggers (time, context, mood words); reminders in his own words | volitional-integrity, present-free-will, decision-loop |
| **v3 Council and mirror** | Past/future-self council for big decisions; unchosen-path explorer; pattern mirror (themes, drift, energy) | temporal-civilization, reachable-futures, life-possibility-engine, model-graph |
| **v4 Hands** | Approval queue: drafts emails, forms, plans; nothing outward without a yes per item | sovereignty-type-system, private gateway |
| **v5 Growth** | Proposes self-model updates from new evidence; scoreboard of its predictions about him | living-self-model, n-of-1 later |

**Model lineup** (from the farm work; reconfirm before building):
- Brain: Gemini Helium.
- Fact checker: Claude Haiku 5.5.
- Routine work: DeepSeek V4.1 Flash.
- Speech-to-text: Cohere Transcribe Arabic or Gemini Transcribe.
- Decisions and rules stay in code.

## 5. Rules (from canon)
- Present choice outranks every model.
- Simulated selves are lenses and never vote.
- Inferred facts never overwrite stated ones.
- Private data stays encrypted outside git, with cascading delete and export.
- Rights of opacity, exit and being unmodeled.
- Never speaks to another person as him without approval of that message.
- Nothing is spent without approval.

## 6. Owner decisions needed
1. Channel: WhatsApp, Telegram, or Claude.
2. Seed sources allowed: founder docs, chat exports, notes, voice notes.
3. Where private data lives: the encrypted file store (existing) or Neon.
