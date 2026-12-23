# Command center: the deep page

Written on 23 December 2026 after reading the source. Read in full: the five `api/` handlers of this chapter (`founder-center`, `founder-ops`, `command-center`, `health-check` in cut-off lines, `retry-dead-letter`), `founder-command-center.mjs` (all but the middle of the forecast function), `founder-ops-view.mjs`, `founder-minute-priority.mjs`, `founder-exception-market.mjs`, the autonomy, client-policy, UI-evolution, console and gateway modules, and `owner-session.js`, `outreach-one-button.js`, `constellation-gspot.js`. Read in part: `admin.js`, `command-center.js`, the status compiler and the console server. Not read: the drawing code of the graphs, the HTML layouts. [Back to the chapter](README.md).

## The short truth

**Three of the four owner screens do not work on the Node server.** `uberbond.html`, `command-center.html` and `ops.html` ask for `/api/command-center`, `/api/founder-ops`, `/api/sovereign-control` and `/api/ultimate-graph`. Those exist only as Vercel functions in `api/`. **Measured:** I started `server.mjs` with a made-up password. The three pages loaded, and every one of those addresses answered `404 Not found`. So on Render (or your machine) they stay empty. On Vercel they can work, if the password and database are set there; I could not check the live site.

**Only the admin page (`/admin.html`) changes anything.** The other three are for looking.

## Which buttons really do something

| Screen | Button | What really happens |
|---|---|---|
| admin | campaign, import, discovery, run research | saves data and queues real work |
| admin | pause/resume worker, pause/resume outbound | really stops or restarts it; resume asks you first |
| admin | owner identity, permitted recipient, canary approval | saves the facts that the send gates check |
| admin | connect Gmail, retry job, mark read | real |
| admin | capacity plan, provider preflight | calculates and shows |
| admin | Start UberBond | disabled unless gates pass; can queue one test message (asks again if live) or the 100,000 run; if neither, it records a "council" request |
| admin | Crown resume | can spend money, but only with a model key and a paid-permission setting |
| constellation | G-SPOT | plans and freezes a batch; this script cannot authorize or send |
| command center | refresh, lock, filters | only the screen; "wake" and "review queue" are links to GitHub |
| ops, UberBond graph | all | only reading and drawing |

The mail gates are described in [Outreach](../outreach/deep.md). Nothing on these screens skips them.

## What happens when a status is built

1. `api/command-center.mjs` checks the password and calls `buildUberBondCommandCenterStatus`.
2. That reads a fixed list of 17 report files. A missing file is "unavailable". An old one is "stale".
3. It adds the autonomy report from four more files and renames two tables.

**Measured on this checkout:** 11 files are missing, 6 are stale (dated 4 September), and all four autonomy files are missing. The result is "partial observability". The Vercel build recreates some graph files before deploying, so a deployed copy may show more.

## The founder report

`buildFounderCommandCenter` answers "what can earn first". Read it with care:

- The path is written in the code: one product, one price, paid through **PayPal** (`founder-command-center.mjs`, `canonicalFirstCashPath`). The [revenue page](../revenue-payments/deep.md) records that the PayPal account is closed.
- The two "forecasts" are fixed numbers. The second is always 60/35/5. The first should be 12% or 2%, but it is **always 2%**: the test reads `killSwitch.enabled` and compares `reservations` with 0 (line about 160), while the summary it reads has no `enabled` field and `reservations` is a group of counts. Both tests are always false.
- When nothing is wrong it says "no binding action required". That means no odd payment and no stuck send. It does not mean there is nothing to do.

## The other two ways to command

- **GitHub issue 604.** The owner can write `/status`, `/wake`, `/pause`, `/resume` or `/help`. A workflow checks the writer is the repository owner. This starts or stops engineering pulses only.
- **Private console** (`scripts/sovereign-founder-console-server.mjs`), for your own Linux machine. It can wake, pause and resume through a control program there, and chat with a model running on the same machine (off by default). Without a password it listens only locally.

`api/founder-center.mjs` can chat with a free model, create a GitHub task, and start a "money mission" that queues jobs. **No page in `public/` calls it.**

## Watch out

- `api/admin/health-check.mjs` uses its own password, `ADMIN_HEALTH_SECRET`, not the admin token.
- `vercel.json` sends `/center` to `/center.html`, and that file does not exist.
- The Vercel build runs the whole test suite first (`scripts/vercel-command-center-build.mjs`). One failing test stops the deploy of your screens.
- `command-center-client-policy.mjs`, the rule "old data must not look live", is not used by the screen; `public/command-center.js` has its own code.
- After one good login, `owner-session.js` asks the server for a 30-day cookie, so later visits connect without typing. "Forget this device" ends it.
- `founder-exception-market.mjs` (the limit of three) is not connected to any screen.

## If you want to change something

| You want | Open |
|---|---|
| a button on the working screen | `public/admin.html`, `public/admin.js`, then a route in `server-core.mjs` |
| the graph screens to work on Render | route the `api/` handlers in `server-core.mjs` |
| what "earn first" says | `src/founder-command-center.mjs` |
| the GitHub commands | `src/autonomy-command-center-control.mjs` and its workflow |
