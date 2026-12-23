# Relays: deep page

Written on 23 December 2026. Read completely (comment lines skipped): `api/agent-relay.mjs`, `chatgpt-relay-client.mjs`, `relay/api` and `relay/lib`, the adapter factory, the GitHub worker workflow. Read in part (main functions or key lines): `agent-relay.mjs`, `cloud-agent-relay.mjs`, `github-relay.mjs`, `github-relay-worker.mjs`, `uberbond-mcp.mjs`, the relay routes in `server-core.mjs`, and the deployment files.

## The short truth

There are three things called "relay", and only two move tasks.

1. **The server relay** (`server-core.mjs` and `cloud-agent-relay.mjs`). Tasks are jobs in the database. It works: I ran the server on my machine with a made-up token and did create, claim and submit. All three succeeded.
2. **The GitHub relay** (`github-relay.mjs`, `api/agent-relay.mjs`). Tasks are GitHub issues. Not tested here, because it needs the network.
3. **The `relay/` folder.** A separate small Vercel project. Its health address says it is up. Its task addresses answer "not implemented" (501). It holds no queue.

## What happens, step by step

On the server relay:

1. `POST /api/agent-relay/tasks` calls `createCloudRelayTask`. The task needs an objective, two assistant names, required outputs and acceptance tests.
2. The other assistant calls `POST /api/agent-relay/tasks/claim`.
3. It can send a sign of life (`/heartbeat`). Without one, the hold ends after five minutes.
4. It sends the answer to `/result`. The answer needs six fields, including a list showing zero outside effects.

On the GitHub relay the same steps are labels and comments on one issue. An hourly GitHub workflow takes tasks for `claude-code`.

## Can two AI assistants cooperate today?

**Partly, by hand.** On a running server with the relay switched on, one assistant can post a task and another can take it and answer it.

What is missing:

- **It is off.** `AGENT_RELAY_ENABLED` is false unless set, and `render.yaml` does not set it. It also needs `UBERBOND_AGENT_RELAY_TOKEN`.
- **The sender cannot read the answer with the relay token.** The task list leaves the result out, and there is no "read result" address. My test confirmed the list shows status "completed" and the task, not the answer. The owner can see jobs through `/api/jobs` with the admin password.
- **The connector in this repository cannot create tasks.** `uberbond-mcp.mjs` offers poll, claim, heartbeat and submit. `uberbond_prepare_task` only formats text; it sends nothing.
- **The GitHub worker does not think.** It runs one of three test commands (syntax, deterministic tests, full check). Any other request gets "unsupported objective".
- **The client and the server do not match.** `createChatgptRelayClient` sends everything to `/api/agent-relay`. The Node server has no action at that address. In my test it answered "Unauthorized" there, even with the relay token. The client fits `api/agent-relay.mjs` on Vercel.
- **The mesh worker wants a role on the task.** A task posted by hand has none, so the mesh worker would refuse it (read in code, not tested).

## Numbers and rules worth knowing

- A task is at most 200,000 bytes, a result at most 250,000.
- At most 3 attempts per task on the server relay.
- A dispute has at most 3 rounds, then goes to the owner.
- Every task carries a list of forbidden actions: send, spend, buy, deploy, push, merge and others.
- The ordinary background worker skips relay jobs, so it will not take them by mistake.

## Can it spend money or contact people?

The relay only passes text. It calls no model and no customer. The GitHub routes create issues and comments in the repository. `relay-vercel-api-executor.mjs` can send one preview deployment to Vercel if a program hands it a token. No running program calls it.

## What starts by itself

The workflow `agent-relay-worker.yml` runs every hour and when an issue gets the relay label. It runs tests only. It cannot push or merge. **GitHub's history shows no good run at all** (checked 23 December 2026): the automatic GitHub key may not ask "who am I", so the worker refuses to take a task.

## Watch out

- The deployment files (eligibility, preview proof, runbook, shadow binding, Vercel request) were built for one single preview of the `relay/` stand-in. They look like a working pipeline and are not used.
- `pending-relay-reconciliation.mjs` is not imported by any running program.
- A green health answer from `relay/` does not mean a relay exists.

## If you want to change something

- To let the sender read answers, add a "read one task" address that returns the result, in `server-core.mjs`, and a matching connector tool in `uberbond-mcp.mjs`, plus a create tool.
- To let the GitHub route do real work, change `github-relay-worker.mjs`. Think first: issue text is untrusted, which is why it runs only fixed commands.
