# Agent mesh and autonomy loop: deep page

Written on 23 December 2026. Read completely (comment lines skipped): `agent-mesh-control-plane.mjs`, `agent-mesh-tick.mjs`, `agent-mesh-activation-gate.mjs` and its evidence and mission-seed files, `agent-autonomy-loop.mjs`, `agent-worker-job.mjs`, `agent-worker-runtime.mjs`, the model executor factory, the relay adapter factory and client, `agent-mesh-cycle-receipts.mjs`, `scheduler.mjs`. Read in part (main functions or key lines): the run stores, the code-change, sandbox and Claude Code files, the OpenAI executor, task universe, job handlers, and the sovereign and seed scripts.

## The short truth

The parts are careful, but the two halves of the mesh do not meet. The part that writes tasks sends them to GitHub issues (through a relay address). The part that makes workers looks for tasks in the local database. A task written by the first half never reaches a worker of the second half. (A task posted by hand to the web server's relay does land in the database; see the relay chapter.)

Also, a worker refuses to start without a saved spending budget, and no program in `src`, `scripts` or `api` creates that first budget. A test with an empty store answered `compute-budget-not-found`.

## What happens, step by step

1. `npm run mesh:tick` starts `agent-mesh-tick.mjs`. It stops at once unless `AGENT_MESH_ENABLED` is exactly `true`. It also needs a time-slot key (`AGENT_MESH_OCCURRENCE_KEY`).
2. `evaluateAgentMeshActivation` reads an evidence file that the operator writes. It allows no workers, one trial worker, or all workers.
3. `seedScheduledMission` saves a run from `AGENT_MESH_MISSION`, if one is given. The same slot never creates it twice.
4. `runAgentMeshCycle` writes a start receipt. It moves runs forward with `tickActiveAutonomyRuns`: a waiting task is sent through the relay, and a returned reply is checked by `ingestAgentResult`.
5. Each permitted worker runs `runAgentWorkerTick`: load budget, resend any saved unsent result, claim one local task, require a role on it, call the model, book the cost, hand back the result.
6. Runs are moved again, and an end receipt is written.

A reply must name one next action. Research, engineering, review and repair create a follow-up task automatically. Deploy-like steps and outside blockers stop for the owner.

## Numbers and rules worth knowing

- At most 4 workers and 10 runs per sweep (5 by default).
- A cycle with a start and no end for more than one hour is closed as degraded by a later cycle.
- A session has at most 32 rounds, 64 tasks and 10 million tokens (the units models are billed in).
- A child task can only add limits, never remove them.
- A code change holds at most 20 files and 180,000 bytes, and cannot touch protected files.
- The Claude Code executor may only read, write and edit files. Shell and web tools are blocked.

## Can two AI workers really cooperate today?

No, not as written. What is missing:

1. **One task store.** `createRelayAdapterFactory` builds a web client for `/api/agent-relay` with GitHub issues behind it (`api/agent-relay.mjs`, a Vercel file). `runAgentWorkerTick` claims jobs from the local store. The Node web server's `/api/agent-relay` has a different shape.
2. **A first budget**, as said above.
3. **A reply in the right form.** The one unattended relay worker (`.github/workflows/agent-relay-worker.yml`) only runs three test commands. Its answer has no "next action" field. I fed such an answer to `normalizeCoordination`; it was refused.
4. **Someone for "chatgpt".** A seeded mission goes to `chatgpt` by default. The GitHub worker picks up tasks for `claude-code` only. I found no program that picks up the others.
5. **Settings and keys**: the relay address and token, a model key, verified prices, and an evidence file.

## Can it spend money or contact people?

It contacts no customers: every task is "local preparation", with send, spend, deploy and merge forbidden. It can create GitHub issues through the relay.

It could spend money on a model. That needs a provider key, the provider switched on, price evidence, the operator's evidence file, a budget and a reservation inside it. The evidence file is the operator's own statement; the code does not check it against the provider.

## What starts by itself

- The Vercel schedule (`17 12 * * *`) calls `api/agent-mesh-cron.mjs`. It runs only a test cycle that writes "idle" and does no work.
- On each push to `main`, the self-maintainer workflow runs the finite-completion seed script, which may open one task issue.
- On an owner-run Linux machine, files in `ops/sovereign` can start the initiative host and the local model worker. I found no proof that such a machine is installed.

## Watch out

- With the mesh on, a mission seeded and no relay settings, the tick **crashed** in my test (`relay adapter requested but UBERBOND_RELAY_ENDPOINT is absent`). The start receipt was left open. The comment in `agent-relay-adapter-factory.mjs` expects the failure to be attributed, not to end the whole tick.
- `agent-mesh-tick.mjs` does not initialise the store: with a data folder that did not exist it stopped with a "no such file" error.
- **Look finished, but no running entry point uses them:** `durable-claude-engineering-executor.mjs` (and through it the engineering orchestrator), `claude-code-sandbox-provisioner.mjs`, and `agent-provider-execution.mjs` (and through it the provider worker).
- The activation gate only checks `openai` and `anthropic`. A trial worker on another provider is never chosen.

## If you want to change something

- To make the mesh work, first pick one task store for both halves, then add a command that creates a budget, then give the relay worker a reply with a next action.
- The list of forbidden files is in `agent-code-change-contract.mjs`; the forbidden actions are in `agent-autonomy-loop.mjs`.
