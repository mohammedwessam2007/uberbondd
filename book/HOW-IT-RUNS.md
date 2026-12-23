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
