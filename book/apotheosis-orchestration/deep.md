# APOTHEOSIS and orchestration, read from the source

Read on 2026-12-23.

Read in part: the first lines of every exported function in the five modules (long lines cut), `docs/APOTHEOSIS_IMPLEMENTATION_STATE.md` and the gate 4 notes. The large checkpoint paper was not read through. The tests were not run.
Tested: nothing.

## The short truth

**This is a rule book for managing AI workers, with no worker ever run under it for proof.** The code can build a small work order, pick who gets the hard thinking, and check what comes back. The project's own note says the code is complete and the runtime evidence is missing. Gate 4, one real run on the current code, was never earned.

## What happens to a job

1. `compileApotheosisWorkerPacket` writes a work order: goal, source version, files the worker owns, allowed attempts, what to return. It carries no permission to act.
2. `allocateScarceReasoning` decides if the task deserves the strong model. It keeps a part in reserve.
3. `selectApotheosisContextPolicy` picks what the worker gets to see: quality first, then fewer tokens.
4. `evaluateWorkerPacketOutcome` refuses a result the worker approved itself.
5. `compileApotheosisContinuityHandoff` saves the state so another worker can continue.
6. `evaluateDownroutingPromotion` allows a cheaper model only if quality stays and cost falls.

`validateOrchestrationGraph` and `readyOrchestrationNodes` check that the job graph has no hidden problems and list what can start now.

## Numbers and rules worth knowing

- Cheaper route: quality may drop at most 0.02 and cost must fall at least 10% (defaults).
- Three levels of continuity: saved, resumed by a fleet, and observed running unattended.
- A changed source version cancels the old handoff.

## Watch out

- "Source implementation 100%" counts three code gates. The fourth is evidence.
- Receipts are objects supplied by the caller. The functions check their shape and links.
- Only `orchestration-frontier.mjs` is reached by the server. It scores a fixed list of outside skills and plans searches; it installs nothing.

## What is worth keeping

The work order format, the rule that a worker cannot approve itself, and "quality first, then cost" when choosing a cheaper model. Claude Code already does the running of workers, so use these as a checklist.

## If you want to change something

- Work order fields: `src/apotheosis-orchestration-runtime.mjs`.
- Layer order of the whole stack: `src/uber-orchestration-control-plane.mjs`.
