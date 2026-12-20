# 01 - Existing code audit for the "alter ego" agent

Audited 2026-12-20, read-only. Repo: /home/user/uberbondd. Scope: src/ modules plus tests/ for the personal-civilization / sovereign-life family.

## Headline

- About 8,300 LOC across 37 modules. All are single-commit imports from PR #1469 (2026-10-19). There is no incremental git history to mine.
- Tests: 449 run, 448 pass. The one failure is `tests/founder-command-center.test.mjs`. It fails with `ERR_MODULE_NOT_FOUND: 'pg'`, an uninstalled dependency, not a logic bug. That module is commercial anyway.
- Nearly everything is pure, deterministic validation and governance code. Functions take plain objects and return `{ok, status, reasonCodes, businessEffectAuthority:'NONE'}`.
- No module calls a language model on the user's own data. The only model call anywhere in scope is `api/founder-center.mjs`. It chats with canon excerpts through the Vercel AI Gateway on a free model. It has no personal memory and no voice.
- There is no data ingestion, no style or voice model, no retrieval over the user's own writing, no interface for personal use, and no approval-gated admin actions.
- One real persistence path exists: `personal-civilization-private-operator.mjs`, an encrypted private state file with a CLI.

## Test commands run

- Per file: `node --test tests/<file>.test.mjs` for each of the 36 test files listed below. All were green except founder-command-center.
- Combined: `node --test <all 37 test files>` gave `# tests 449 / # pass 448 / # fail 1`.
- Repo shortcut: `npm run test:personal-civilization` (package.json line 143) bundles the core life tests.
- `npm run life:doctor` runs `scripts/personal-civilization-doctor.mjs`.

## Module table

LOC is source lines. Tests show pass/fail counts from per-file `node --test`. "Real vs stub": PURE means real logic, no I/O. PERSIST means it touches disk. "Stub" is only used where the module is shape-checking with no behavior.

| Module (src/) | LOC | Tests (pass/fail) | Real vs stub | Maps to alter-ego function |
|---|---|---|---|---|
| personal-civilization-capture.mjs | 466 | 26/0 | PURE, real | Thought capture (Will Events) with per-record consent flags such as do-not-model. Captures are never auto-promoted to goals. Promotion needs the founder's own words. Also `deriveLivingModelFromCaptures`. **Best front door.** |
| personal-civilization-core.mjs | 305 | 22/0 | PURE, real | Private record store with append, export, delete and derived-closure (deleting a record also deletes summaries derived from it). Founder-authorization gate. Privacy and right of exit. |
| personal-civilization-private-operator.mjs | 516 | 9/0 (+ 5 hostile/crypto/path test files) | PERSIST, real | Encrypted-at-rest state file (`UBERBOND_PRIVATE_LIFE_KEY`). Commands: status, list, capture, promote, hypothesis, delete, export. Path guard keeps the file out of the repo. **The only real persistence.** |
| scripts/personal-civilization-private.mjs | 112 | no direct test | CLI, real | Terminal readline front end over the operator, with decision-packet commands. The closest thing to an interface today. |
| personal-civilization-model-graph.mjs | 352 | 18/0 | PURE | Competing hypotheses about the self (Mohamed(t), not Mohamed=X). Registers, revises and falsifies hypotheses. Mirrors patterns and evolves over time. |
| personal-civilization-decision-loop.mjs | 444 | 21/0 | PURE | Decision packet, forecast, regret/option value, outcome closure, calibration. Refuses to pick a winner at a value boundary (`NO_RECOMMENDATION__VALUE_BOUNDARY_REACHED`). Argues from the user's values. |
| personal-civilization-possibility.mjs | 363 | 18/0 | PURE | Possibility and branch handling, with life-decision-dimensions. Unchosen paths. |
| personal-civilization-scientific-experiment.mjs | 111 | 11/0 | PURE | Experiment policy for N-of-1 tests on oneself. |
| personal-civilization-kernel.mjs / -job-handler.mjs | 34 / 45 | 10/0 (personal-civilization.test) | Thin wiring | Scheduler seam. Zero-effect. |
| living-self-model.mjs | 195 | 12/0 | PURE | Typed observations (state vs habit vs durable preference vs chosen value). `preferenceProvenance` tracks where a preference came from. `metaVolition` separates "I want" from "I want to want". `unknownSelfProbes`. This is the schema for "evolves as I change". |
| temporal-civilization.mjs | 216 | 13/0 | PURE | Past/present selves across ages. `longRangeThemes`, `recordTransformation`, `applyToPresent`. Models past selves. |
| reachable-futures.mjs | 229 | 10/0 | PURE | `projectFuture`, `futureAncestors`, `timeTelescope`, `councilOfFutureSelves` (perspective lenses, not authorities). Future selves. |
| life-possibility-engine.mjs | 237 | 14/0 | PURE | Branches, `evaluateDecision` by futures opened and closed, `crossFutureValue`. Unchosen paths. |
| genesis-for-life.mjs | 195 | 18/0 | PURE | `generatePath/Batch` and unknown-self probes. Validates and structures candidate life paths. It does not invent them with a model. |
| life-knowledge-graph.mjs | 246 | 12/0 | PURE | Typed provenance-aware graph of the life. Data structure only, with no extraction. |
| life-compression-engine.mjs | 196 | 14/0 | PURE | Compresses facts into causal principles (checks structure). |
| life-autopoiesis.mjs | 273 | 15/0 | PURE | Reinforcing-loop detection. Low priority. |
| life-decision-dimensions.mjs | 154 | 11/0 | PURE | Multi-dimension tradeoff with no scalar total. Helps with values-based argument. |
| gamechanger-for-life.mjs | 258 | 15/0 | PURE | Classifies world-change signals against reachable futures. No sensing. |
| volitional-integrity.mjs | 214 | 11/0 | PURE | Checks whether a desire has present endorsement. Detects preference feedback loops from recommendations. The calm-self vs reactive-self check. |
| present-free-will.mjs | 172 | 11/0 | PURE | Authority hierarchy: present choice over commitments over model. `deferralDrift`. |
| free-will-amplification.mjs | 166 | 11/0 | PURE | Scores a cycle and its trend. Metric-only. |
| salience-sovereignty.mjs | 218 | 16/0 | PURE | Ledger of what was shown or omitted, frame-dependence tests, unchosen-universe check, preference-drift detection. Guards against the agent steering you. |
| memory-sovereignty.mjs | 275 | 12/0 | PURE | retain/forgetFromUse/rediscover, `mayInferFrom`, `noUberBondView`. Privacy, do-not-infer, forgetting. |
| lifetime-context-memory.mjs | 254 | 12/0 | PURE | Memory index with classes and privacy tiers (including WESSAM_INNERMOST), contradiction health, task context packets. Closest thing to memory retrieval, but it only compiles and validates in-memory items. No vectors, no disk. |
| n-of-1-personal-science.mjs | 219 | 16/0 | PURE | Evidence strength of self-experiments. |
| sovereignty-type-system.mjs | 280 | 16/0 | PURE | Type separation of observation, belief, prediction, value, recommendation, choice, authority and action. The guardrail that stops "approval-gated admin" from drifting into autonomy. |
| sovereign-privacy-firewall.mjs | 64 | 6/0 | PURE | Classifies outbound messages for private disclosure. Directly reusable as an egress filter. |
| sovereign-decision-packet.mjs | 265 | 16/0 | PURE | Option universe, forecast, packet (a second implementation beside the decision-loop one). |
| possibility-civilization-kernel.mjs | 244 | 6/0 | PURE | Human-authority kernel plus possibility-set measures. Metric and governance. |
| inter-sovereign.mjs | 223 | 11/0 | PURE | Models other minds with uncertainty, mutuality, influence boundaries. For relationships and negotiation. |
| value-of-information-governor.mjs | 22 | 14/0 (c03-transfer-voi) | PURE | "Is more research worth it?" function. |
| sovereign-founder-console.mjs / -private-gateway.mjs | 56 / 55 | 8/0, 5/0 | PURE | Token-gated, loopback or private-network binding policy. Reusable for keeping the alter ego private. |
| decision-twin.mjs | 57 | 8/0 | PURE | Misnamed. It is a **buying-group/sales model** for closing deals, not a twin of Mohamed. Ignore. |
| founder-command-center.mjs | 197 | 0/1 (missing `pg`) | Commercial | Revenue/outreach founder dashboard. Not personal. Ignore. |
| api/founder-center.mjs | 460 | n/a | Real, I/O | HTTP chat endpoint: canon in the system prompt, Vercel AI Gateway, free model `inclusionai/ling-3.0-flash-sante-free`, GitHub relay. The only model call, and generic. |

## Searched and not found

I grepped src/ for Thought Ocean, Will Kernel, Mohamed(t), future self, persona and voice. The concepts exist only as vocabulary in `living-self-model`, `temporal-civilization`, `reachable-futures` and the capture layer. There is no `persona`, `style` or `voice` module, no embedding code for personal text, and no journal or diary ingestion. `voice-telephony-contract.mjs` is for phone calls, not his voice. The cognitive-event-journal and context-journal files are system/agent logs, not personal. The `mind activation/` and `docs` folders hold specs and mission text, not code.

## What actually works today

1. **Capture a thought privately.** `captureWillEvent` accepts an utterance with consent flags and refuses to turn it into a goal. The private operator persists it encrypted on disk, behind founder authorization. Delete, export and derived-closure work and are tested hostile (path, crypto, sovereignty).
2. **Hold competing hypotheses about the self** and revise or falsify them (model-graph, living-self-model). Typed provenance, state vs trait, and meta-volition are real data structures.
3. **Check structure of a decision.** The decision packet, forecast, regret and calibration loop (decision-loop) works on supplied inputs. It refuses a forced winner on value tradeoffs.
4. **Guardrails:** privacy firewall for outbound text, sovereignty type separation, salience ledger, memory forgetting and rediscovery, present-choice-outranks-model.
5. **Past/future-self and unchosen-path scaffolding** (temporal-civilization, reachable-futures `councilOfFutureSelves`, life-possibility-engine, genesis-for-life). These validate and structure inputs you provide.
6. **CLI** (`scripts/personal-civilization-private.mjs`) gives a text interface to capture, promote, hypothesis, packet, list, export, delete.
7. Tests are real, hostile in places, and green: 448 of 449, the one failure being a missing `pg` install in an unrelated commercial module.

## What is missing (to be a working alter ego)

- **Nothing generates.** There is no model call that writes, argues or completes thoughts. All "engines" check or score inputs that something else must supply. The word "genesis" does not mean generation here.
- **No voice model.** No corpus ingestion of his writing, chats, messages or notes. No style profile. No few-shot or retrieval prompt builder.
- **No ingestion pipelines.** No connectors for journals, Gmail, calendar, notes or chat exports. Capture is manual, one utterance at a time.
- **No retrieval.** `lifetime-context-memory` compiles an index in memory, with no embeddings, search or persistence. The private store has no query beyond list.
- **Calm-self commitments** exist as a concept (volitional integrity, endorsement) but have no store of "what calm Mohamed committed to", no trigger and no surfacing.
- **No admin with approval.** Nothing drafts email, schedules or files tasks with an approve/reject queue. The `sovereignty-type-system` and consequence gates are the right guardrails, but no action layer sits beneath them.
- **No evolution loop.** Hypotheses can be revised, but nothing proposes revisions from new data.
- **No private interface.** The CLI is terminal-only. The gateway modules are policy, not a server for a personal UI. `founder-center` is generic and public-canon oriented.
- **Everything is wrapped in zero-effect and `businessEffectAuthority: 'NONE'` governance** (about 100 stub/zero-effect markers across the family). That is correct for safety but means no module can yet do anything outward.
- **Heavy canon coupling.** Many modules exist to satisfy North Star registries, coverage matrices and doctors, rather than to serve a user flow. Duplicate implementations exist (two decision packets, two `observe` functions).
- **Test failure** in founder-command-center needs `npm install` (pg). It does not affect the personal modules.

## Recommended reuse plan

**Build on (reuse as the kernel/data layer):**
1. `personal-civilization-private-operator` + `-core` + `-capture`: encrypted persistent store, consent flags, delete/export, founder authorization. This is the spine for "stays private" and "finishes my thoughts" (the thoughts to complete live here).
2. `living-self-model` + `personal-civilization-model-graph`: the schema for "mirrors patterns / evolves as I change".
3. `volitional-integrity` + `present-free-will` + `personal-civilization-decision-loop` + `life-decision-dimensions`: calm-self commitments and arguing from his values. Wrap these around a model rather than replacing them.
4. `temporal-civilization`, `reachable-futures`, `life-possibility-engine`, `genesis-for-life`: past and future selves, unchosen paths. Keep the validators and add a model-generated candidate stage in front.
5. `sovereign-privacy-firewall`, `sovereignty-type-system`, `salience-sovereignty`, `memory-sovereignty`, `sovereign-founder-private-gateway`: the safety, egress and approval skeleton. Use them as middleware for the admin-with-approval layer.
6. `lifetime-context-memory`: reuse its class/privacy/truth taxonomy as the memory schema. Add real storage and retrieval under it.

**New work needed:** a model-calling layer (voice prompt, constitution built from his captured values), a corpus ingestion and embedding store, a calm-self commitment registry, an approval queue for admin actions, and a private web or mobile front end.

**Ignore for this goal:** `decision-twin.mjs` (sales buying-group model), `founder-command-center.mjs` (revenue dashboard), `life-autopoiesis`, `free-will-amplification`, `possibility-civilization-kernel`, `gamechanger-for-life`, `n-of-1-personal-science` (metrics and doctors, low value for v1), `inter-sovereign` (later, for relationships), `value-of-information-governor` (22 lines, only if needed), and the duplicate `sovereign-decision-packet` (pick one of the two packet implementations). Treat `api/founder-center.mjs` as a pattern for the gateway call only.

Git note: all files were added in PR #1469 on 2026-10-19 in one commit each, so there is no earlier version history or abandoned attempt to recover for this family.
