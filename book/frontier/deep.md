# Frontier intelligence runtime, read from the source

Read on 2026-12-23.

Read completely or almost completely: `frontier-callability-provenance.mjs`, `frontier-council-runtime.mjs`, the learning files (job, cycle, autopilot) and the two smallest modules. Partly (the start of each function): the other 25 modules. Tests: 63 frontier test files, 348 passed, 0 failed. No model was called.

## The short truth

**The council is carefully built and, as far as this repository shows, has never produced a measured result.** The strictest rule makes it hard to use: proof that a model is really callable, and proof that it scored well, are remembered only in the memory of the running program. A saved file cannot replace them. One program must probe, test, plan and run.

**Much of the rest is checkers.** Parity, replacement, routing, loop and artifact "proofs" check that typed fields are present, fresh and consistent. They do not run the tool they judge.

## How a council would run

1. **Probe.** After explicit approval, call each model once. Accept it only if the provider returns the exact model name, the exact version and a request number. A receipt typed by hand is marked "simulation".
2. **Admit.** Join the probes with benchmark results from sealed trials.
3. **Plan.** Choose responders and one judge who is not a responder.
4. **First answers.** Each responder works alone.
5. **Critique.** Each sees all answers with the names removed, including its own.
6. **Judge.** Sees answers and critiques, names removed. Keeps the disagreement.

For N responders that is 2N + 1 paid calls. One money limit covers them all. A "degraded" council with missing members is refused.

The receipt says the process was checked, not that the answer is true.

## The part that does run

The server schedules `frontier.learning.process` every 5 minutes. It reads `artifacts/gamechanger-mesh-latest.json`, keeps the items that passed policy, groups them by mechanism and writes `artifacts/frontier-learning-latest.json`. No model, no network, no action. If the input file never changes, the same items are read again each time. See the [Gamechanger chapter](../gamechanger/README.md) for where that file comes from.

## Other pieces

- **Intelligence foundry:** rules for public research. Leaked material and attempts to extract a provider's hidden parts are refused.
- **VM:** breaks a task into typed nodes and says which need a strong model. It keeps money aside so cheap tries cannot spend the fallback.
- **Context spine:** picks what fits in a token budget.
- **1,000-record canary:** all records are invented test data.

## Watch out

- The mechanism catalog is a list of hypotheses. It says so: nothing is benchmarked.
- "Frontier" is used for two things here: the strongest models, and new public techniques. They are different code.
- The README word "parked" fits the council. The learning job is scheduled.

## If you want to use it

Ask one question worth several models. Compare the best single model with a small group on the same sealed tasks. Do that before adding any new checker.

## Not checked

No provider was called, so it is not tested whether any provider returns the exact version that the probe demands. If one does not, its model can never be admitted.
