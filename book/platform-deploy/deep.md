# Platform deployment and providers, read from the source

Read on 2026-12-23. Read in full or nearly: `render.yaml`, `vercel.json`, both Railway files, `Dockerfile`, `docker-compose.yml`, the Vercel build and install scripts, the build bypass script, the receipt modules and the two adapter files. Read in part: the workflows (mainly triggers and main steps), the Cloudflare worker, `Dockerfile.sovereign` and `lite/vercel.json`. What is live today was checked afterwards and is in [How it runs](../HOW-IT-RUNS.md): the Render server is down because its database is gone.

## The short truth

The repository holds settings for Render, Vercel (two projects), Railway, Docker Compose, Cloudflare and a sealed Linux host. It does not say which one you use. The saved health records, dated 17 September 2026, show a healthy Render probe and Vercel build badges. That is old evidence.

## What each file does

| File | What it starts |
|---|---|
| `render.yaml` | Postgres, a web service (`node server.mjs`) and a worker. Auto deploy is off. |
| `railway.json`, `railway-worker.json` | The same Docker image as web and as worker. No database is described. |
| `docker-compose.yml` | Postgres, migration, web (`portable-server.mjs`) and worker on one machine. |
| `Dockerfile` | The image. It runs `server.mjs`. |
| `vercel.json` | Pages and `api/` functions, one daily and one weekly cron job. |
| `lite/vercel.json` | A second, separate Vercel project. |
| `deploy/cloudflare-free-runtime` | A small timer that only counts ticks. |

## Places where the files disagree

- **PayPal routes.** `portable-server.mjs` adds them. `server.mjs` does not. So Compose and the sealed host have them, and Render, Railway and the plain image do not.
- **Install command.** `package.json` has a `vercel-build` script, but `vercel.json` sets its own `buildCommand`, which wins on Vercel.
- **The Vercel build is a test run.** It runs about thirty steps, including tests and a restart drill with a real Postgres on Linux. The first failure stops the deployment. A red badge can therefore mean a failed test, not a broken service.

## Scheduled jobs on GitHub

- Every 5 minutes: `uberlit-free-runtime.yml` writes a "still alive" file. It does nothing else.
- Every 30 minutes: `lite-audits.yml` runs the Lite audit worker.
- Every hour: the agent relay worker and the gamechanger reports.

The Lite job first calls an outside "heartbeat" function. The service answers, but the job accepts only one exact answer and refuses the healthy one it gets. So no audit has run since 20 July 2026, and the hourly relay worker has no good run on record. The proof is in [How it runs](../HOW-IT-RUNS.md).

## The receipts

The restart, move, provider loss and second host modules check reported values and add an unkeyed hash. I compiled a "second web host" receipt from made-up values. It passed, and its integrity check also passed. A receipt shows the form is complete, not that the event happened. The one stronger step is `verifyProviderNeutralRuntimeAcceptance`, which also asks for a signature checked against a public key you set.

## Watch out

- `deploy/cloudflare-free-runtime/src/index.js` has no login check on `/start` and `/stop`. If it is deployed, anyone with the address can start or stop the timer. It can do nothing else.
- `scripts/render-temp-build-bypass.cjs` ends a Node process early when one environment variable is set. Nothing in the repository loads it. It only matters if the Render dashboard does. Check there and remove it.
- `adapter-contracts.mjs` never connects to anything. `provider-adapter-contract.mjs` is the one that picks a real email or domain adapter.

## If you want to change something

Choose one host and write its name in one place. Then delete or clearly mark the other settings files. If you keep Render and want PayPal there, start `portable-server.mjs` instead of `server.mjs`, and test it first.
