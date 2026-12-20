# Alter-Ego Concept Inventory (recovered from repo canon)

Scope: docs/, root *.md, artifacts canon JSON and recovery addenda, config/, .claude/skills, src headers and docs/projects/personal-civilization.md. Not covered: the founder-moonshot-literal-corpus and the huge recovery/history dumps.

Headline finding: the canon never uses the words "alter ego", "second self" or "voice". The same idea exists under other names. It is the Sovereign Cognitive Continuum, the Living Mohamed Model `Mohamed(t)`, the Thought Ocean, and the Personal Civilization Engine with its Council of Future Selves. Much of the life layer exists as small, tested, private-by-design source modules, and no agent that speaks as him exists. The nearest thing to "speaking as Mohamed" is guarded against. See section 4.

Status words: IMPL = code module exists with tests (internal evidence only, not proof of lived use); PARTIAL; SPEC = canon/search-space text only; UNKNOWN. The coverage matrix `artifacts/sovereign/implementation-coverage-matrix.json` says every row "IS AN ACCOUNT OF WHAT THE REPOSITORY CONTAINS. IT IS NOT PROOF THAT ANY CONCEPT WORKS". Its counts: 307 VERIFIED_CURRENT, 30 PARTIAL, 18 EXTERNAL_BLOCKED, 13 OWNER_BOUNDARY, 2 UNKNOWN. Its matcher is conservative and may understate real implementation.

## 1. Concept inventory

Paths are relative to the repo root. TNS = docs/SOVEREIGN_COGNITIVE_CONTINUUM_TOTAL_NORTH_STAR.md. PCE = docs/PERSONAL_CIVILIZATION_ENGINE_NORTH_STAR.md.

### A. Mirror of his mind: memory, thoughts, model of him

| Concept | Plain meaning | Source | Status | Alter-ego function |
|---|---|---|---|---|
| Thought Ocean / "Thoughtstream" | Private lifelong stream of ideas, obsessions, fears, contradictions, half-ideas, kept before any classification. Purpose is to spot patterns that only show across years. | TNS:80-84; appendix:26 | IMPL: `src/personal-civilization-capture.mjs` | Perfect memory of his thoughts, finishing them, mirroring |
| Will Kernel / Will Events | Raw thought is a Will Event, not a goal or task. Promotion to a goal needs his own commitment wording. | TNS:70; capture.mjs header | IMPL (capture, consent flags, `DO_NOT_PERSIST`) | Capture without hijacking |
| Living Mohamed Model `Mohamed(t)` / "Mohamed World Model" | Competing, time-versioned hypotheses about his interests, values, skills and fears. Never a fixed identity. | TNS:92-98; appendix:27 | IMPL: `src/living-self-model.mjs`, `personal-civilization-model-graph.mjs` | Evolves as he changes; mirror |
| Preference Provenance | Records where each desire came from, whether it persists across contexts, and whether he endorses it now. | TNS:102 | IMPL (in living-self-model; CLI `scripts/volitional-integrity-review.mjs`) | Argues from his values, with lineage |
| Value Genesis / Meta-Volition | Models values as evolving, and what he wants to want (strengthen, weaken, leave alone a desire). | TNS:118 | IMPL (meta-volition in living-self-model) | Holds his reflective values, not only impulses |
| Volitional Integrity | Shows how a choice was formed (pressure, fear, habit, manipulation) without declaring a "true" desire. Needs fresh explicit endorsement. | TNS (sec 9); `src/volitional-integrity.mjs` | IMPL | Guards the calm-self against impulse and outside influence |
| Temporal Civilization | Lifetime memory across decades, with tense kept and long-range themes found. It does not pretend all his ages are one person. | appendix:21; `src/temporal-civilization.mjs` | IMPL | Lifetime memory without an identity prison |
| Lifetime Context Memory | Typed memory classes (EPISODIC, SEMANTIC, WESSAM...) with privacy tiers including `WESSAM_INNERMOST` and truth classes. | `src/lifetime-context-memory.mjs:3-7` | IMPL (code); no wiring to a chat agent found | Perfect recall with privacy tiers |
| Memory Sovereignty / Strategic Forgetting | Record vs identity relevance. He may keep a fact but tell it not to define the present. Active salience decays. | TNS (sec 17-18); `src/memory-sovereignty.mjs` | IMPL | Forgetting by choice |
| Soul Archive | Private human texture: voice, writing, jokes, stories, photos, spontaneous thoughts. Meant for continuity of personhood, not analytics. | TNS:1007 | PARTIAL: modeled inside `src/embodied-reality.mjs` | Voice and texture (the closest canon item to "his voice") |
| Meaning Archaeology | Surfaces which past experiences stayed meaningful from his own history. | TNS:999 | SPEC (no dedicated module found) | Mirror |
| Life Knowledge Graph / Reality Lattice | Provenance-carrying graph of his goals, people, decisions, skills, with contradictions stored. | PCE:§2; `src/life-knowledge-graph.mjs` | IMPL | Structured memory |
| Personal Civilization Core / Private Operator | Encrypted private store, outside git, with export and delete that propagates to derived data. | `src/personal-civilization-core.mjs`, `...-private-operator.mjs` | IMPL | Privacy; delete means delete |
| N-of-1 Personal Science | Learns from his own data without pooling different past selves. | `src/n-of-1-personal-science.mjs` | IMPL | Learns him as one person |

### B. Council, futures and unchosen lives

| Concept | Plain meaning | Source | Status | Function |
|---|---|---|---|---|
| Personal Council of Future Selves | Future-self lenses (near-term, 5-year, creative, family, freedom-seeking...). Disagreement is shown, never resolved by vote. | TNS:1219; PCE:§14; `src/reachable-futures.mjs:194-199` | IMPL (as lenses) | Past/future selves council |
| Adversarial Future Selves | Counterfactual Mohameds who chose differently attack each other's assumptions to extract shared regrets. | TNS:649 | SPEC | Council |
| Regret Intelligence | Models how plausible future selves would read today's decision. | TNS:641 | SPEC / partial in life-decision-dimensions | Council |
| Personal Counterfactual Universe / Infinite Counterfactual Mohamed | Many structured alternative lives; extract invariants and shared "ancestor" capabilities. | TNS:687; appendix:17 | IMPL: `src/personal-civilization-possibility.mjs`, `reachable-futures.mjs` | Explores unchosen lives |
| Future-Ancestor Compiler, Reachable Future Geometry, Personal Time Telescope | Work backward from good futures to prerequisites; show delayed consequences. | PCE:§44; TNS (sec 72-73, 102); `reachable-futures.mjs` | IMPL | Unchosen lives and consequences |
| Destiny Market, Great Life Experiment | Competing future-self paths as revisable experiments. | recovery/UBERBOND_CHAT_LINEAGE_RECOVERED_20260920.md:~446-456 | SPEC (named donors) | Council and exploration |
| Personal Synthetic Society | Persistent internal roles, institutions and "markets" for deliberation, critique and option generation. Founder stays sovereign. | LINEAGE_RECOVERED:~453 | SPEC (donor name only) | Closest canon match to an internal "inner cabinet" |
| Unknown-Self Engine | Searches for parts of him that reality has not yet exposed. | TNS:771; `living-self-model.mjs`, `genesis-for-life.mjs` | IMPL (probes) | Explores the unchosen |
| Identity Branch-and-Merge / Identity Evolution Engine | Several identities (scientist, artist, founder) coexist without collapsing to one label. | TNS:1015, 1023 | IMPL (branches in life-knowledge-graph) | Evolves with him |
| GENESIS for Life, Life Possibility Engine | Generate and compare materially different life paths; imagined paths never count as evidence. | PCE:§4, 6; `src/genesis-for-life.mjs`, `life-possibility-engine.mjs` | IMPL | Unchosen lives |
| Option Universe + Outcome Forecast Engine | For big decisions, generate distinct options with outcome ranges, regret, tails, and "what would change my mind". Ends at his choice. | docs/SOVEREIGN_OPTION_FORECAST_ENGINE.md | IMPL (decision packet: `personal-civilization-decision-loop.mjs`, `forecast-*`) | Argues the case, then returns the choice |

### C. Commitments, will and admin

| Concept | Plain meaning | Source | Status | Function |
|---|---|---|---|---|
| Present Free Will Outranks the Model / Will Veto | Rungs of authority. Present conscious choice is on top and nothing can promote past it. | appendix:23-24; `src/present-free-will.mjs:28-42` | IMPL | Holds the rule that his current word wins |
| Intertemporal Sovereignty | He may deliberately bind future-him; the system shows the degree of lock-in. This is the canon's version of a Ulysses contract. | TNS (sec 23) | SPEC + partial (`intent-compiler.mjs` lock-in) | Holds calm-self commitments |
| Intent Compiler / Personal Reality Compiler | Will to intent to constraints, plan, permissions, actions, effects, reconciliation. Decisions should not die in chat. | TNS (sec 114); `src/intent-compiler.mjs` | IMPL | Admin with approval |
| Consequence Ledger, Non-Action Engine | Predicted vs observed consequences. "Wait or do nothing" is a real option. | TNS (sec 115-116) | IMPL (in intent-compiler) | Admin with approval |
| Founder Console / Founder First Boot | Direct dialogue with UberBond on an owner-controlled machine, with a local model, LAN token, and separated worker/verifier/promoter. | docs/SOVEREIGN_FOUNDER_FIRST_BOOT.md:1-20 | PARTIAL (runbook and scripts); physical node UNOBSERVED per CURRENT_SYSTEM_STATE.md:88 | Private "front door" to talk to it |
| Attention Constitution / Opportunity Cost | Decides what stays silent, what gets summarized, what interrupts. | TNS (sec 14, 125); `src/salience-sovereignty.mjs` | IMPL | Finishes thoughts and filters noise |
| Relationship Opportunity Graph | Contacts, trust, bridge and mentor candidates. Contact is always owner-gated. | docs/LIFE_ALTERING_FRONTIER_GAP_AUDIT_2026-09-15.md:16; `src/relationship-opportunity-graph.mjs` | IMPL (no static importers) | Admin: people |
| Adaptive Mastery, Geographic Sovereignty, Legacy/Institution Engine | Learning queue, evidence-expiring relocation paths, legacy specs. | gap audit:15-19 | IMPL (no static importers) | Life admin and study |
| DecisionTwin / UberClose | A model of a customer's buying group, not of Mohamed. Drafts nothing that sends. | `src/decision-twin.mjs:1-5` | IMPL (commercial only) | Naming trap: not an alter ego |
| AEGIS / JARVIS | Historical "founder command/proof/action" donor. Current main decides what survived. | docs/UBERBOND_MASTER_MEMORY.md:75-76 | Historical donor; status UNKNOWN | The original "Jarvis" ancestor |

### D. Self-protection and self-knowledge

| Concept | Plain meaning | Source | Status | Function |
|---|---|---|---|---|
| Cognitive Sovereignty Firewall, AI-induced preference drift | The system audits its own influence on him. | TNS (sec 13) | PARTIAL (salience, volitional integrity) | Keeps the mirror honest |
| Epistemic Exit / No-UberBond View | Capture his own intuition before showing the system's view. | TNS:233-241 | SPEC | Anti-anchoring |
| Right to Remain Unmodeled / Cognitive Opacity | He can mark areas as do-not-model, do-not-infer, do-not-persist. | TNS:207 | IMPL (consent flags in capture) | Privacy |
| Existential Checksum | Periodic check: is he still choosing, are predictions becoming commands, would he still endorse this system? Flags `CONSTITUTIONAL_DRIFT`. | TNS:1211 | SPEC / partial | Anti-capture |
| Anti-Narrative, Anti-Goodhart, Meta-Rationality | Stories are not causes. Metrics are suspect. It may answer NO_MODEL / NO_RECOMMENDATION / ENOUGH / UNKNOWN. | TNS (sec 36, 51-54, 111) | IMPL (partial) | Honest reasoning in his name |
| Tool-vs-Companion Boundary | May feel companion-like, must stay clear about what it is. | TNS:1195 | SPEC | Limits the "alter ego" framing |
| Presentness, Preservation of Mystery, Non-Totalization | Not everything should be recorded or optimized. "It surrounds your life; it does not consume it." | TNS:927, 1201 | IMPL (experience-compiler) | Limits on mirroring |
| Right of Exit / Fork Sovereignty / Posthumous Sovereignty | Pause, fork, export or end it. His archive does not become someone else's dataset. | TNS:243, (sec 21, 129) | SPEC | Privacy and ownership |

### E. Larger frame and "Jarvis-like" machinery

| Concept | Plain meaning | Source | Status | Function |
|---|---|---|---|---|
| Wessam Singularity | Founder-level meta goal: a personal regime change that makes the producer of successor Wessams recursively transformable, reality-tested and human-governed. Null hypothesis stays alive. | docs/WESSAM_SINGULARITY_TOTAL_NORTH_STAR.md:14-18 | SPEC / research program | Evolution of the self |
| Personal Big Bang / Personal Singularity | Everything branches from his will and returns via reality feedback. | appendix:13; TNS (sec 38) | SPEC | Frame |
| Free Will Amplification | Raises the resolution of the chooser, not just the option count. | appendix:22; `src/free-will-amplification.mjs` | IMPL | Core purpose |
| Civilization DNA / path-dependent irreproducibility | Two installs with the same code should diverge as his lived history diverges. | recovery/UBERBOND_FOUNDER_INTENT_FINAL_DELTA_20260920.md:23-51 | SPEC (intent preserved) | A true second self accumulates uniquely |
| UberMind / TypingMind gateway / Jev / Crown | Cheap-to-frontier model routing, with a TypingMind iPad cockpit and an OpenAI-compatible gateway. | docs/INFINITE_OPUS_TYPINGMIND_LIVE_GATEWAY_2026-09-30.md; docs/projects/jev-uberlit.md | PARTIAL (backend merged; activation and paid receipts unobserved per Master Memory) | Likely conversational surface and cost engine |

## 2. Founder's own phrasing (short quotes)

- "Mohamed provides will. UberBond provides intelligence. Reality provides feedback." (NORTH_STAR.md; TNS:~30)
- "a private product of my soul": "Private product of my soul | Founder philosophical root" (appendix:46)
- "Present Free Will Outranks the Model" and "Will Veto: Mohamed may reject any recommendation even when UberBond believes another option is optimal." (appendix:23-24)
- "This is no longer an intelligence problem. This is a will problem." (appendix:54)
- "The system surrounds your life; it does not consume it." (appendix:57)
- "Mohamed's only irreducible job is to choose." (NORTH_STAR.md)
- "a private second cognitive layer around the founder's entire life" (PCE:6)
- "a second cognitive layer around the founder's life" (PCE final sentence)
- Rejected reduction to a company: an "ubermensch machine" / sovereign personal cognitive civilization (recovery/UBERBOND_CHAT_LINEAGE_RECOVERED_20260920.md:269; FINAL_SEMANTIC_ADDENDUM:133, dated 2026-09-10)
- "should become progressively path-dependent and historically irreproducible through one lived life" (FOUNDER_INTENT_FINAL_DELTA:27)
- Machine for expanding "the set of valuable futures it can reach" (appendix:45)
- "UberBond has no intrinsic right to continue existing." (appendix:56)
- Founder handoff rule: "Mohamed should not need to reconstruct machine-recoverable UberBond context" (CURRENT_SYSTEM_STATE.md:47)
- Founder-time intent: "founder stops needing ChatGPT, Claude, GitHub or Vercel as the mandatory continuation brainstem and can communicate with UberBond directly" (SOVEREIGN_FOUNDER_FIRST_BOOT.md, last para)

## 3. Past attempts and why they stalled

- 2026-09-07 baseline: canon about 99%, economic software 94%, **Personal Civilization runtime 12%**, Sovereign Continuum runtime 6%, reality calibration 1%, full realization 28% (LINEAGE_RECOVERED:~245; FINAL_SEMANTIC_ADDENDUM:172). These are snapshots from different instruments and were allowed to fall. Later percentages rose as modules landed.
- PRs #432/#433 (Personal Civilization Wave-1) went stale and non-mergeable and had to be harvested, not merged (LINEAGE_RECOVERED:~255).
- Pattern: the repo got much deeper on canon and the commercial/outreach organ than on the life organ. CLAUDE.md startup and the Winnr first-cash mission steer sessions to revenue. The canon itself warns against this narrowing.
- Life modules (adaptive mastery, geographic sovereignty, relationship graph, legacy engine) are written but have "no static importers" (docs/projects/personal-civilization.md). They are tested libraries, not a running assistant.
- The 2026-09-15 gap audit says "much of the dramatic list already exists" and added only five missing edges, so the gap is integration, not missing ideas.
- No document describes a conversational agent that holds his memory, speaks in his voice, or acts for him. The only chat surface is the TypingMind/OpenRouter cockpit, built for cost-optimized model routing.
- Real blockers recorded: owner-controlled founder node "physically unobserved" (CURRENT_SYSTEM_STATE.md:88); longitudinal life outcomes need elapsed time; paid-provider activation, Jev calibration and Crown receipts are unobserved; the 12-point "Personal Civilization" numbers are internal evidence only.
- Contradiction flagged in the repo: older docs call the Personal Civilization Engine "highest-level North Star"; precedence docs demote it to the "highest contained life-system organism" under the Sovereign Cognitive Continuum (docs/NORTH_STAR_PRECEDENCE.md). The Wessam Singularity sits above both (WESSAM:10).
- "Jarvis/AEGIS" appears only as a historical donor to company OS, not as a life assistant.

## 4. Safety and sovereignty rules the canon imposes on an alter-ego system

1. Mohamed's present conscious choice outranks every model, history, forecast and economic score. The authority rungs cannot be promoted by evidence (`src/present-free-will.mjs`; appendix:23-24).
2. Capability, intelligence, prediction and consensus never create authority. Future-self simulations are lenses, never votes; "No simulated future self overrides present Mohamed" (TNS:1219-1225).
3. The council must show disagreement and must not resolve it by majority (`reachable-futures.mjs:194-199`).
4. A simulated Mohamed is not the real Mohamed. Simulation makes questions; reality makes evidence (TNS sec 71, 95).
5. Thoughts stay thoughts. Promotion to a goal needs his own commitment wording (capture.mjs). Rest, joy and mystery need no productivity justification.
6. No identity prison: no fixed label, and past preference is not present authority (TNS:98; FOUNDER_INTENT_FINAL_DELTA:47-51).
7. Privacy: private life data is never repository content. Data lives in encrypted stores outside git, with export and cascading delete (PCE:§2, 4 laws; `personal-civilization-core.mjs`). Right to be unmodeled, not to know, to forget, and to opacity.
8. Right of exit: pause, fork, export, end it. The system must not make itself impossible to leave (TNS:243).
9. Non-totalization: it need not record or optimize everything and should disappear when attention cost exceeds value (CANON founder-experience section).
10. Impersonation and external action are gated. No messages, contact, spend, deploys, account changes or money movement without explicit authority (AGENTS.md "Truth and authority"; ORCHESTRATION_CHECKPOINTS.md:242 lists "Acting as Mohamed or overriding personal decisions" as a forbidden role for life-domain implementers). Relationship recommendations never authorize contact. DecisionTwin and Reply Radar keep human replies under his manual control (.claude/CLAUDE.md).
11. Sensitive areas: health advice is separated from general planning (`health-recommendation-boundary.mjs`); no psychographic dossiers or sparse-trace inference of inner states (ubermind-social-strategy SKILL.md:37, 45).
12. Anti-capture: audit the system's own framing and its drift (TNS sec 13, 133). Keep a null hypothesis and no-AI intervals (WESSAM:29). Must remain "Tool-vs-Companion" honest and never claim consciousness or human mutual relationship (TNS:1195).
13. Truth labels: "UNKNOWN" is preferred over fake precision. Source modules are not proof of lived benefit. Every claim needs its own evidence (TNS sec 139).
14. Zero new spend without owner approval; credentials never in git or chat (WESSAM:90).

## Recovery notes for the builder

- The strongest existing seed is the set of tested modules under `src/personal-civilization-*`, `living-self-model.mjs`, `temporal-civilization.mjs`, `reachable-futures.mjs`, `present-free-will.mjs`, `volitional-integrity.mjs`. They have no conversational layer on top.
- Gaps no canon file fills: a voice/style model of him (only "Soul Archive" and Thoughtstream hint at it), a calm-self commitment registry (only Intertemporal Sovereignty prose), a thought-finishing loop, and an approval-gated personal-admin runner.
- The Founder Console plus TypingMind gateway are the nearest existing chat front doors.
