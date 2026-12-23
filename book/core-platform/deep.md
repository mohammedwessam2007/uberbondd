# Server core: the deep page

Written after reading `server.mjs`, `server-core.mjs`, `worker.mjs`, `src/config.mjs`, `src/scheduler.mjs`, `src/job-handlers.mjs`, `src/founder-outcome-job-handlers.mjs` and the small tools of this chapter. Lines marked **measured** come from a run on throwaway data, with no network.

## What happens when the web server starts

1. `server.mjs` puts itself in front of `server-core.mjs`. It replaces Node's "create server" function for a moment, so that every request passes its own checks first.
2. `server-core.mjs` checks the settings, opens the database (this also applies missing migrations), and builds the pipeline, the revenue engine and the queue.
3. In production the web server does **not** run jobs. Only `worker.mjs` does. On your own machine one process does both.
4. `server.mjs` then runs a long list of start-up checks for UberMind (Haiku, Jev, Crown). **These can spend money**: when `OPENROUTER_API_KEY` and `INFINITE_OPUS_PAID_AUTHORIZATION_JSON` are both set, starting the server calls the small paid tests without a further switch. Without them nothing is called. The Haiku test saves a mark in the database and does not run a second time there.
5. The Winnr start-up jobs that can send real mail each need their own switch set to `1`.

## Who may call what

| Door | Who gets in |
|---|---|
| `/api/health`, `/api/public/*`, `/unsubscribe`, `/webhooks/lemonsqueezy` | everyone |
| every other `/api/*` | the admin token, or the owner's 30-day login cookie |
| `/api/agent-relay/*` | its own token; off by default |
| `/api/typingmind/infinite-opus/v1/*` | its own token; 30 requests a minute |
| `/v0/*` (UberMail) | UberMail's own keys |

Without an admin token every private door is open. That is only possible on your own machine: production refuses to start without a token of 32 characters or more. A token written in the web address is always refused.

## The routes, by purpose

- **Public shop:** `POST /api/public/audit` takes a free audit request (on by default, 8 an hour per caller), `/api/public/report/<token>` shows it, `/api/public/checkout` answers the payment link, and says "not configured" while the link is empty.
- **Owner:** `/api/owner/setup`, `/business-identity`, `/recipient` (one person with written permission), `/contra-collection-observation`.
- **Leads:** 15 routes under `/api/leadgen/` for target profiles, lists, look-alikes and coverage. All work on saved data and call nobody.
- **Checks before contact:** `/api/prospect-preflight`, `/contact-history`, `/candidates`.
- **Sending:** `/api/outbound/canary/status`, `/approve-prospect`, `/canary/start`, `/pause`, `/resume`. See [Outreach](../outreach/deep.md) for what blocks a send.
- **Mailbox companies:** `/api/providers/winnr/*` and `/maildoso/*`: look, export and import. Passwords are stored encrypted.
- **Revenue views:** `/api/revenue/*`: money queue, reply radar, the map, the G-SPOT button. `gspot/dispatch` is always a rehearsal, because no real sender is connected to it.
- **100K button:** `/api/outreach/100k/start` queues a job only after a certificate for a prepared list of exactly 100,000 recipients.

## The timetable

`AUTOPILOT_ENABLED` is `false` in `render.yaml`. When it is on, the worker repeats this:

| Every | Job | What it does |
|---|---|---|
| **1 second** | `universal.wealth.pulse` | recalculates a plan from a file that is not in the repository |
| 5 min | `outbound.process`, `frontier.learning.process`, `uberdoso.reconcile` | sends what is ready; two planning jobs |
| 10 min | `replies.poll` | reads new mail |
| 15 min | `research.batch`, `followups.process`, `outbound.reservations.recover`, `personal.civilization.pulse` | researches companies, follows up, repairs |
| 1 hour | `monitoring.process` | repeats paid checks |
| 24 hours | `artifacts.cleanup` | removes old screenshots |

With `PROMETHEUS_SCHEDULING_ENABLED` four more run, and with `DISCOVERY_ENABLED` the search for new companies.

The worker also does some things without autopilot: it logs in to each bought mailbox once an hour (without sending), reads the public GitHub issues every 6 hours, and writes proof lines to the log.

## What is wrong

- **38 of the 66 job types are never started** by any code. **Measured** by searching the whole repository. They are most of the `prometheus.*` and `domainMailbox.*` jobs: the handler exists and nothing asks for it. Among them are `prometheus.distribution.allocate`, `prometheus.commercial.first_payment_packet` and `domainMailbox.warmup.request`.
- **Autopilot fills the database.** The one-second job added 19 finished jobs and 19 log lines in 20 seconds. **Measured.** That is about 86,000 of each per day, and nothing deletes them. The worker reads the whole job table on every look, so it gets slower by the hour: see [the database page](../data-stores/deep.md). Change one second to 15 minutes before you ever switch autopilot on.
- **Repair jobs are repeated.** `universal-wealth-overdetermination-job-handler.mjs:53`, `economic-repair-job-handler.mjs:142` and `uberdoso-job-handler.mjs:87` ask the queue to skip duplicates with `idempotencyKey`. The queue only knows `dedupeKey` and ignores the other word. Five identical runs made five identical jobs. **Measured.** It only shows when the wealth input file exists.
- **Payments are not checked by the timetable.** `payment.reconciliation.tick` runs only as part of a founder mission, started from the founder page or its script, and it only knows PayPal's test system.
- `server.mjs` has about 500 lines of UberMind start-up tests from October. They run at every start and belong in a script.

## Settings that matter

`src/config.mjs` holds every setting with a safe default: sending off, rehearsal on, discovery off, paid enrichment off. In production it refuses to start with a file database, without `https`, with test payments allowed, or with live sending but no postal address, country list, encryption key or unsubscribe secret.

| Setting | Default | Note |
|---|---|---|
| `OUTBOUND_ENABLED`, `OUTBOUND_DRY_RUN` | false, true | both must change to send |
| `OUTBOUND_LAUNCH_PHASE` | off | `canary` allows one approved message |
| `OUTBOUND_CANARY_DAILY_CAP` | 3 | shown on a page, not enforced |
| `TRUST_PROXY_HOPS` | 0 | set 1 on Render or Vercel, or all visitors share one limit |
| `AI_PROVIDER` | rules | no paid model |
| `FULL_AUDIT_PRICE_USD`, `STRATEGY_AUDIT_PRICE_USD`, `MONITORING_PRICE_USD` | 49, 299, 99 | prices on the public page |

## If you change something here

- Run `npm run check:syntax`, then the tests of this chapter, then `npm run smoke`.
- A new repeating job needs a line in `src/scheduler.mjs` **and** a handler in `src/job-handlers.mjs`. Use `dedupeKey`, not `idempotencyKey`.
- A new private route must stay under `/api/`, because that is what the login check looks at.

## Not read for this page

`scripts/integration-smoke.mjs` and `scripts/separate-services-smoke.mjs` were only skimmed. I checked the one-time mark of the Haiku start-up test, not of the two Jev tests; see [Jev](../jev-uberlit/README.md).
