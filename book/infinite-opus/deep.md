# Infinite Opus, read from the source

Read on 2026-12-23.

Read completely: `src/infinite-opus-store.mjs`, `src/provable-reference-economics.mjs`, `src/provable-execution-ledger.mjs`, `src/ubermind-33k-reality-gate.mjs`, `src/infinite-opus-scoreboard.mjs`.
Read in part: the native runtime, the TypingMind live file and gateway, the Crown autofinish script, the canary scripts, the routes and boot block in `server.mjs`, two receipts in `docs/receipts`, and only the first lines of the other listed modules (their sentences in the chapter rest on those lines). The `open router/` folder was mostly not read.

## The short truth

Infinite Opus is a careful spending guard around paid AI calls, plus a large set of calculators. The guard is real. A saving is not proven by anything in the repository.

The most important surprise: **starting the server can spend money without anybody asking.** If an OpenRouter key and a current paid authorization are in the environment, the boot block of `server.mjs` (from line 1047) runs small live test calls and a queue job (lines 1147 to 1181). The amounts are tiny (limits of 0.001 dollar per test and 0.005 for the queue). Each test is claimed in storage first, so it runs once. Whether the live server has these values was not checked.

## What happens step by step

1. **A chat request arrives.** TypingMind (a chat app) calls the gateway route in `server.mjs` with a secret token. `compileTypingMindChatRequest` accepts text only, no tools, and only the model name `ubermind/auto`.
2. **Readiness.** `inspectTypingMindLiveReadiness` needs the key, a paid authorization for this month with a cap of exactly 20 dollars, a current "Crown admission", and fresh prices. The Crown is the model trusted to give the final answer (here an Opus model). If anything is missing, the request is refused, not sent to a cheaper model.
3. **Choosing the path.** `createTypingMindLiveOrchestrator` estimates costs. It either asks the Crown directly, or lets a cheaper model write a draft, sometimes lets a second model criticise it, and then the Crown reviews. The Crown can answer ACCEPT or send exact text patches (`applyCrownReview`).
4. **Every paid call.** The runtime reserves money in a ledger first, marks the call as sent, then calls (`dispatchPaidCall`, line 577). If the provider does not report the bill, the reservation stays. It does not retry by itself.
5. **The other entrance.** `execute` (line 108) takes a typed task. It tries a stored certified decision, then a stored exact answer, then checks whether the task is already closed. If not, it queues it (`CROWN_PAGE_FAULT_QUEUED`). It never calls a model. The worker registers this job, but no code was found that puts such a job in the queue.

## Numbers and rules worth knowing

- Ledger (`createCognitionLedger`): monthly cap at most 30 dollars; at least 15 dollars stays reserved for the Crown. In a 20 dollar month, cheaper models get at most 5 dollars.
- The runtime accepts a paid cap from 15 to 20 dollars.
- The "authorization" is a JSON value in an environment variable: a reference text, a month, a cap, an expiry. Nothing is signed. It stops being valid when the month ends.
- Price records live at most 24 hours; the exact-answer cache too.
- The Crown autofinish (a small model contest that decides who is Crown) may spend up to 0.45 dollar. It runs from a protected route, or at boot when `INFINITE_OPUS_AUTOFINISH_STARTUP_ONCE` is `1`.
- A Crown admission made by the autofinish expires after **6 hours** (`scripts/infinite-opus-crown-autofinish.mjs`, line 376). After that the gateway refuses again.

## Does it save money?

Not in any measured way that the repository shows.

- `proveReferenceEconomics` divides "what Opus would have cost" by the real cost. The caller supplies the Opus price and the number of executions. In a test with made-up input it returned a factor of 200,000,000,000. It labels the result arithmetic only and keeps `target33333xMet` false.
- `audit33kEvidencePrerequisites` always refuses to confirm 33,333x.
- `server.mjs` (around line 975) contains a real comparison of Sol and Opus on two hidden tasks, stored under `infinite_opus_measured_reference_dominance_20261007_v1`. No stored result is in the repository. The receipt `UBERMIND_CROWN_INTERRUPTED_CONTINUATION_2026-10-02.md` reports the contest stopped with a missing bill. The live database was not checked.
- That same receipt shows one Sol call at 0.0186 dollar and one Opus call at 0.0269. One pair of calls is not a saving.

Real money was spent. The receipts list several paid calls, for example nine recovered bills of 0.158 dollar in total.

## Watch out

- Paid calls at boot, described above. A restart of the server is enough to reach that code.
- The TypingMind route keeps its repeat protection in memory (`server.mjs`, lines 68 to 69). A restart or a second server forgets it. Each paid call gets a new random id (function `call` in the live file), so the ledger would pay for a repeated request again.
- `open router/` holds numbered copies of source files. Several have drifted from `src` (the runtime copy differs in hundreds of lines). Edit `src`.
- No importer was found in the server, worker, `src` or `scripts` for: `cognitive-superoptimizer`, `frontier-deferred-compute-planner`, `frontier-quality-market-compiler`, `frontier-vm-burnin`, `frontier-vm-longitudinal-evaluator`, `infinite-opus-runtime` (an older runtime) and `infinite-opus-store` (a SQLite ledger). Tests may use them.
- The "zero quality loss" functions in `absolute-frontier-quality-invariant.mjs` are used by evaluation and tournament modules. The live chat path was not found to call them.
- `scripts/infinite-opus-achieved-equivalence-doctor.mjs` fails today: its Opus price file expired on 2026-10-08.
- The month keys and canary names carry fixed October 2026 dates.

## If you want to change something

- To stop all automatic spending: remove `INFINITE_OPUS_PAID_AUTHORIZATION_JSON`, or put an environment switch in front of the boot block in `server.mjs`.
- To change caps: `src/cognition-ledger.mjs` and the checks in `src/infinite-opus-native-runtime.mjs`.
- To change which models are used: the constants at the top of `src/infinite-opus-typingmind-live.mjs`.
- To claim a saving: record the same real tasks answered both ways, with both provider bills and a blind quality grade. The repository does not yet hold such a record.
