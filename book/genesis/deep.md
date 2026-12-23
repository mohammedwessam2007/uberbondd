# GENESIS, read from the source

Date read: 2026-12-23.

Files read completely: the generators (`uber-genesis-foundry.mjs`, `uber-genesis-orchestrator.mjs`), `genesis-idea-burst.mjs`, `genesis-burst-registry.mjs`, `genesis-cognition-exchange.mjs`, `genesis-escalation-tribunal.mjs`, `genesis-candidate-substrate-bridge.mjs`, `genesis-mechanism-compiler.mjs`, `genesis-evolution-engine.mjs` and `-deepening`, `genesis-ontology.mjs` and `-deepening`, `genesis-scientist.mjs` and `-deepening`, `genesis-metabolism.mjs`, `genesis-system-one-critic.mjs`, `genesis-self-improvement-bridge.mjs`, `genesis-cognitive-adapters.mjs`, `perpetual-frontier-genesis.mjs`, `uberbond-genesis-reactivation.mjs`, `genesis-implementation-evidence-v2.mjs`.
Files read in part (long lines cut): `genesis-economic-physics.mjs`, `genesis-final-frontier.mjs`, `genesis-venture-organism.mjs`, `genesis-world-resilience.mjs`, `genesis-sensing-cognition.mjs`; the four Supabase functions under `runtime/supabase/functions/genesis-*` (searched lines only).
Not read: `genesis-mechanism-compiler-core.mjs`, `genesis-boundary-experiment.mjs`, `genesis-experiment-feasibility.mjs`, the evidence tables.
Tested with made-up data, no network.

## The short truth

**GENESIS does not think of new ideas.** It does three things. It joins pieces of text that are already there into new sentences. It ranks and checks ideas that somebody else wrote. It applies small formulas to numbers you give it. No file in `src` calls a model.

- `compileArtificialImagination` returns rows like "seed 1 with constraint 1, hypothesis". Test with 4 branches: four rows of two references and no idea text at all.
- `buildArtificialSerendipity` pairs two entries from a fixed list of business opportunities and writes "Combine A WITH B". The score rewards pairs whose words differ most, plus a small hash number.
- `compileGenesisIdeaBurst` refuses to run without candidates. The title, hypothesis, mechanism, falsifier (the result that would prove it wrong) and the four scores must all be typed in. It checks them, ranks them and stamps them.

So the "idea burst" files in `artifacts/genesis/` hold ideas that a person or an AI session wrote. The code did not write them.

## The one place that produces text on its own is poor

`buildOntogenesisCycle` is meant to invent new concepts. It turns each open question into two template questions, then cuts each question at the colon. The cut removes the subject. Test: the unknown "why buyers do not reply" gave two concepts named "missing concept, mechanism, measurement, or theory would explain this unknown" and "observation would most efficiently falsify the leading explanation for". Their "fitness" is 80 minus 3 times their place in the list, so both pass the threshold of 70 and are proposed for promotion (`genesis-ontology.mjs`, `buildOntogenesisCycle`). The committed file `artifacts/genesis-ontology-latest.json` (2026-09-04) holds exactly these two names. The evolution file of the same run shows 0 cycles and 0 hypotheses.

## What happens, step by step

1. **On a schedule.** `.github/workflows/gamechanger-mesh-hourly.yml` is set to run every hour: collect public signals, then `genesis:tick`, `genesis:evolve`, `genesis:scientist`, `genesis:ontology`, `genesis:metabolize`. Results are uploaded as a GitHub artifact kept 14 days. Whether the workflow is running on GitHub today was not checked.
2. **A burst.** A writer puts candidates in a JSON file. `compileGenesisBurstRegistry` rechecks every burst and refuses duplicate ids or counts that do not match.
3. **Routing.** `compileGenesisCandidateSubstrateBridge` copies to each candidate the "compute route" of the founder moonshot ids it names. It needs all 890 routes.
4. **Critique.** `compileGenesisCognitionJob` writes a research question for a model. `compileGenesisSystemOneCritique` answers it with no model: the same template counterexamples, chosen by words in the list of needs, and a confidence between 0.35 and 0.72 computed from how many counterexamples it listed.
5. **Decision.** `compileGenesisEscalationDecision` says implement now, wait for real evidence, wait for permission to pay, or hold.

Four Supabase functions in `runtime/` repeat steps 2 to 5 as a hosted loop. A saved record from 2026-09-22 says they ran on a timer, with paid providers off and a daily model budget of 0. Their present state was not checked. That record calls the template critic a "proven" model supplier named `jev-system-one-v1`. It is deterministic text, not a model.

## Numbers and rules worth knowing

- Idea utility: 0.30 leverage + 0.25 testability + 0.20 novelty + 0.15 reversibility + 0.10 for naming a moonshot.
- "Implement now" needs utility 0.93, testability 0.88, reversibility 0.94 and confidence 0.60, or the lower second rule (0.90, 0.84, 0.94) when nothing needs a model.
- A supplier is chosen cheapest layer first: deterministic, local, cheap cloud, frontier. A job's default money cap is 0.
- Every result says it has no business or external authority.

## Watch out

- The registry of 275 ideas: `buildGenesisEvidenceLedger` (version 2) reports 238 "implemented primitive" and 37 partial. The test was only that the listed source and test files exist. Many of the functions behind them are one line, for example a sum, a sort or a list copy (`genesis-final-frontier.mjs`, `genesis-world-resilience.mjs`).
- `mapIncentiveFractures` reports a conflict whenever two actors have different metric names (tested).
- Scores are made from words. `hypothesisHeuristics` (evolution engine) raises "automation" or "safety" when the text contains words such as "api" or "safe". An idea can be ranked higher by wording it that way.
- `runGenesisExperimentFeasibilityDoctor` and the other doctors test made-up examples. A healthy doctor says the rules work, not that an idea is good.

## If you want to change something

- To get real new ideas: ask a strong model, then pass its answers into `compileGenesisIdeaBurst` as candidates.
- Invented concept names: `autogenResearchAgenda` and `buildOntogenesisCycle` in `genesis-ontology.mjs`.
- Who may be paid to think: `genesis-cognition-exchange.mjs` and `genesis-escalation-tribunal.mjs`.
- The hourly run: the workflow file named above.
