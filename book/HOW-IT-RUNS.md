# How it runs

What actually happens when UberBond is switched on. Read this before changing the server, the worker or anything that sends.

## The pieces

- `server.mjs` starts the web service. Its pages and routes are in `server-core.mjs`. The full list is in [the routes page](../docs/index/specialized/ROUTES.md).
- `worker.mjs` takes jobs from the queue and does them. In production it must run as its own process.
- `src/scheduler.mjs` adds the repeating jobs, but only when autopilot is on.
- `src/store.mjs` saves everything, in a JSON file or in Postgres.
- `src/queue.mjs` hands out jobs with a time limit. It repeats safe jobs and stops unclear ones for a person to check.
- `src/config.mjs` reads all settings and refuses to start with a dangerous mix.

Everything else is a library, a command or a separate app. The phone apps, the chess engine, Alter Ego and the lite website do not need the server.

## What is alive right now

Checked on 23 December 2026 in Render, Neon, Vercel and GitHub, by reading only.

**The main server is down.** `uberbond-control-plane` on Render is meant to run the web service and the worker together. It crashes at every start with `getaddrinfo ENOTFOUND`: the database it was given no longer exists. Render lists no Postgres database at all in the account. The old one was a free database with an end date of 16 October 2026, and the crashes in the record start on 17 October. The code on it is from 9 October, and it does not update by itself.

**The data was copied first.** An October session copied the database to a Neon project named `uberbond-render-rescue-20261013`. Its receipts, on October branches that never reached this one, say that 57 tables and 1,259 rows matched the snapshot of 14 October. The project still exists and holds four databases, and tables with content were seen in a restored copy today. Anything written after 14 October may be lost. Two things were never proven: that the saved account keys can still be read with the old `TOKEN_ENCRYPTION_KEY`, and that the app starts on the copy.

**To bring it back:** test the app against a copy first, then set `DATABASE_URL` on Render to that database. Before any start, keep outreach off and read "paid calls at boot" in [Infinite Opus](infinite-opus/deep.md), because a start can make small paid test calls. This changes a live setting, so it needs Mohamed's yes.

**Vercel:** the connected Vercel account shows no project and no deployment. The website may be in another account; that is unknown.

**GitHub:** four programs start by a clock there.

| Program | Set to run | What the history shows | What it does for you |
|---|---|---|---|
| UberLit Free Runtime Mesh | every 5 minutes | the last 20 runs passed, but only about five a day really start | writes a note that says "I ran". Nothing else |
| Gamechanger Mesh | every hour | the last 20 runs passed | collects public signals and reports, kept as a download for 14 days |
| Cash Engine Lite Audits | every 30 minutes | 74 good runs, the last on 20 July. The last 300 all failed | **nothing: it stops before it looks for a customer request** |
| Agent relay worker | every hour | no good run has ever been recorded | nothing: its GitHub key is refused |

**Why the lite audits stop.** Their first step calls a small heartbeat service on Supabase. That service is alive (166,288 pulses). The step accepts only the exact answer `CONTINUITY_ACTIVE`. The service now answers `CONTINUITY_ACTIVE_SOURCE_DRIFT` or `DEDUPED_RECENT_PULSE`, both with `ok: true`. So a healthy answer counts as a failure and the real work is skipped. The failed runs sampled from October, November and December all stopped at this step. The step was added on 14 September; runs were already failing in August for another reason that is no longer recorded.

**To bring it back:** in `.github/workflows/lite-audits.yml`, accept every answer with `ok: true`, or remove the first step. Then see what fails next: the database and email keys were not tested. The source of the heartbeat service is not in this repository.

**Why the relay worker stops.** `scripts/github-relay-worker.mjs` asks GitHub "who am I". The automatic GitHub key may not ask that, so it refuses to take any task. It needs a personal key saved as a secret, or a different check.

## A prospect, from start to finish

All of this is in `src/pipeline.mjs`.

1. **Find.** `discovery.run` looks for businesses, or a list is imported.
2. **Look.** `processProspect` crawls the site, and applies the audit rules. The defect probe is connected here but switched off.
3. **Prove.** Only a defect that shows up in a second check becomes evidence. No setting turns this step on yet, so today the older audit rules are used alone.
4. **Write.** A draft is built from that evidence.
5. **Ask.** The draft waits for approval. The approval is tied to the exact text.
6. **Check.** `maybeSend` goes through every gate listed below.
7. **Reserve.** A place in the daily limit is reserved, so two workers cannot send the same message.
8. **Send.** If the result is unclear, that sender is paused and nothing is repeated.
9. **Read.** `pollReplies` reads the mailbox. A stop request goes to the stop list. A human answer stops all automation and waits for Mohamed.
10. **Collect.** After a yes or a question about price, a Contra payment step is prepared. Income counts only when the payment provider confirms it.

## The gates before a message

In plain words: is outreach on, is it a real send or a dry run, is the person on the stop list, is the address published by the company, is the evidence fresh and strong, is the country allowed, is it office hours there, is there a legal name, address and one-click stop link, is the sender connected and healthy, is its domain registered and checked, is the daily limit free, does the approval match the text. If one answer is no, nothing is sent, and the reason is saved.

## The safety switches

| Setting | Default | Meaning |
|---|---|---|
| `OUTBOUND_ENABLED` | off | no outreach at all |
| `OUTBOUND_DRY_RUN` | on | goes through the steps but sends nothing |
| `DOMAIN_MAILBOX_GATE_REQUIRED` | on | the sender must be in the register |
| `OUTBOUND_V9_ADMISSION_REQUIRED` | off | the extra OMNIA gate |
| `AUTOPILOT_ENABLED` | off | no repeating jobs |

Changing any of these on a live service needs Mohamed's yes.

## What autopilot starts

With autopilot on, these jobs repeat:

- every second: the wealth engine's planning pulse. It plans and does nothing outside, but it adds about 86,000 finished jobs a day that nothing deletes, and the worker reads all of them on every look. Slow it down before you switch autopilot on;
- every 5 minutes: the outbound queue, frontier learning and the mail registry check;
- every 15 minutes: research, follow-ups, recovery of stuck reservations, the Personal Civilization pulse;
- every few minutes, as set: reading replies;
- every hour: monitoring; every day: cleaning old files.

Leave it off unless there is something real to process.

## What the worker does at startup

It checks the settings, opens the store, deletes expired files and runs one small self-check job for UberMind that makes no paid call.

## Running it yourself

- `npm test` runs all tests. On 22 December 2026, 8 of 1,432 test files failed. The same 8 failed before the December merges, so nothing new is broken:
  - `capability-genome`, `neural-exocortex-admission` and `frozen-prospect-effect-route` fail because dates written in them have expired. With the clock set to 15 October they pass.
  - `ubermind-startup-context-audit` and `ubermind-ultralean-skill` say that `CLAUDE.md` loads too many files into every chat: 25 instead of 18.
  - `canon-freshness` says that `docs/CURRENT_SYSTEM_STATE.md` describes an older version. `npm run readiness` rewrites it.
  - `crown-financial-replacement` expects one reason for refusing a paid call and gets another. The call is still refused.
  - `reachability-ratchet` reports the open privacy decision about [Alter Ego](alter-ego/README.md).
- `node --test tests/<name>.test.mjs` runs one file.
- `npm run brain` prints a starting packet. `npm run repo:find -- <words>` searches.
- `npm run repo:index` rebuilds this book. `npm run repo:index:check` says whether it is current.

Not checked for this book: which hosted services are running now, and whether every database change was applied to the live database.
