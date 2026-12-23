# Model routing, read from the source

Read on 2026-12-23.

Read completely: `src/agent-model-router.mjs`, `src/agent-model-routing-integration.mjs`, `src/agent-model-routing-config.mjs`, `src/agent-model-failover.mjs`, `src/ai.mjs`, `src/openrouter-local-request-gate.mjs`.
Read in part: the executor factory, the mesh control plane, the UberSocket runtime, the TypingMind live file. For the open-model, foundry and single-provider files only the public functions were read. The `open router/` copies were not read.

## The short truth

There is no one router. Different parts choose a model in different ways, and **none of them learns from results by itself**.

Two surprises:

1. **The product's own AI calls cannot run.** `src/ai.mjs` (lines 15 and 22) requires a special admission value before calling Anthropic or OpenAI. No code passes it to the product's settings. So with `AI_PROVIDER=anthropic` or `openai`, the website audit logs `ai_audit_failed` and keeps the rule-based result, and reply classification keeps the rule-based answer. Tested with made-up data and no network: the function refused before any call.
2. **The fallback machine is never used.** `executeWithFailover` can move to the next model when one is full. No code calls it.

## Who decides, in each place

| Place | What decides the model | Uses measured results? |
|---|---|---|
| Website audit and reply reading | `AI_PROVIDER` and a model name in settings (`src/config.mjs`) | No. And blocked, see above |
| Agent workers (mesh) | each worker names its provider and model; routing only if `AGENT_MODEL_ROUTE_ENABLED=true` | Only scores that a person types into an environment variable |
| TypingMind chat (Infinite Opus) | fixed model names in the code, then estimated price per path, sometimes with the Jev model's opinion | Prices yes, quality results no |
| UberSocket | `UBER_SOCKET_MODEL`, else `gpt-5` | No. It also asks for the admission value, and the server does not pass it |

## What happens step by step (the agent router)

1. `routeActivationPermittedWorkers` reads the environment. When routing is off (the default), workers pass through unchanged.
2. `routeWorkersByTargetAgent` groups workers by the agent queue they serve, so one winner cannot empty another queue.
3. `routePermittedWorkers` drops benchmarks older than 30 days, then calls `routeModel`.
4. `routeModel` scores each model: quality 35%, reliability 25%, economic effect 20%, speed 10%, price 10%, all multiplied by the confidence of the evidence (at least 0.5 to count). A known weakness could subtract points.
5. A model without a benchmark is refused, unless `AGENT_MODEL_ROUTE_ALLOW_UNBENCHMARKED=true`.
6. `createModelExecutorFactory` builds the real caller. It needs a key, a switch such as `OPENAI_AGENT_ENABLED=true`, and prices with their source and date. With `INFINITE_OPUS_CASH_ROUTE_MODE=OPENROUTER_ONLY`, paid calls must go through OpenRouter.

The mesh is started by the command `mesh:tick` and similar scripts. The server and worker do not import the mesh control plane.

## Where measured results would come from

- The router takes benchmarks as input. It does not produce them.
- `AGENT_MODEL_ROUTE_BENCHMARKS` is JSON written by hand. `frontier-cognitive-fabric.mjs` and `avengers-squad-planner.mjs` also turn supplied records into benchmarks. No code was found that records real task outcomes into them.
- The router accepts a "failure map" of known weaknesses (line 147). No caller supplies one.

## Watch out

- **A newer bad score can lose to an older good one.** For plain benchmark rows, `routeModel` (line 171) rewrites their date to now, then keeps the first of equal dates (line 175). Tested: an old 0.9 and a newer 0.1 for the same model gave 0.9. The 30-day filter still uses the real date.
- A wrong or empty benchmark list with routing on blocks the queue (`fresh-evidence-backed-route-required`). Tested. This is deliberate.
- Failover refuses to retry after an unclear result unless the task is declared safe to repeat, and never moves on after a rejected key. These rules are good, but nothing runs them.
- `src/config.mjs` still defaults to `claude-sonnet-4-6` and `gpt-5-mini`. The Vercel executor defaults to `openai/gpt-5.4`.
- The open-model files (registry crawler, universe, foundry) are catalogues and plans. No importer was found for `open-model-registry-crawler`, `open-model-source-coverage` or `model-foundry-control-plane`.
- `open router/` holds numbered copies of some of these files. Edit `src`.

## If you want to change something

- To make the audit AI work: decide first whether it should spend money, then pass the admission value in `src/config.mjs` or where the pipeline is built. Better, send it through the governed OpenRouter adapter so it is budgeted.
- To fix the date bug: in `routeModel`, pass `raw.observedAt` to `normalizeModelBenchmark`.
- To route by real results: save for each task the model, pass or fail, cost and time, and build the benchmark rows from those records.
- To get fallback: call `executeWithFailover` where the mesh runs a worker.
