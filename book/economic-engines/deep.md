# Economic engines: a closer look

Date read: 2026-12-23. All the source files of this chapter and the three scripts named below were read, with long lines cut at about 260 characters. Tests used made-up data. No production server or queue was looked at.

## The short truth

No number in these engines comes from a measured sale. Probabilities, prices and success counts are typed in by whoever calls the function, or they are invented. One engine invents them from a hash (a fixed scramble of a text, used here as a random number). In one test run of the resident job with no input file, it reported an expected 48.86 dollars for one night in its middle scenario and 758.03 in its high one. The report itself labels these as synthetic. They are not forecasts.

The strict part is good: without evidence, an engine says "not proven". The weak part is that "evidence" is a list of text references that nothing opens. In a test, four routes with a typed probability of 0.999 and the reference "made-up" reached the target of 99.999999999 percent.

## What happens, step by step

There are three separate paths.

1. **The every-second job.** When autopilot (the setting that turns on scheduled work) is on, the scheduler adds `universal.wealth.pulse` every second. Only `worker.mjs` has a handler for it. It reads `private/universal-wealth-input.json`, builds search cells and simulations, and writes `artifacts/universal-wealth-latest.json`. With no input file it selects nothing; one run took 90 milliseconds. If an execution path in the input is blocked, it queues `economic.repair.process`, which turns the block into internal tasks.
2. **The founder mission.** A message such as "make money in the next 2 hours" is recognised by two word patterns. The web function `api/founder-center.mjs` can create a mission and queue a supervisor that runs again every 60 seconds. It queues existing jobs: reading replies, checking payments, listing and ranking offers. A separate timer on a self-hosted machine runs `scripts/founder-economic-mission-pulse.mjs`, if it is installed.
3. **The reliability model.** The pulse script turns the 439 catalog ideas into 439 routes. A route counts only with a dependency record (seven things it depends on, such as buyer group and payment rail), policy clearance, readiness to run, and at least 20 recent trials read back from a provider. Routes that share even one of the seven count as one. With no state file, all 439 ask first for the dependency record. The repository holds no trial file.

## Numbers and rules worth knowing

- Target: at most one chance in 100 billion of earning nothing.
- 20 successes out of 20 trials is counted as only 0.787 (a cautious lower limit). About 17 fully unrelated routes of that strength would be needed.
- Trials older than 30 days, or from another "regime" (market period), do not count.
- An idea with fewer than 5 observed trials is capped at 0.05 in the eight-hour engine.
- The capital allocator says `DO_NOT_ALLOCATE` without at least 3 verified payments per model. The payment count is typed by the caller.
- Every engine states that it may not spend, send or move money.

## Watch out

- **Trials can expire at midnight.** With no regime name in the state file, `src/economic-reliability-input-builder.mjs` (`defaultRegimeId`) uses today's date. Tested: 20 good trials named for yesterday gave 0 counted trials today.
- **The same preparation is queued again.** The pulse script picks up to 8 preparation jobs and never passes the list of routes already prepared. The memory module built for this, `src/economic-reliability-preparation-memory.mjs`, is imported by nothing.
- **A finished mission does not close by itself.** In `src/founder-outcome-mission.mjs`, `compileFounderEconomicPulsePlan` checks the mission without any money figure. Tested: a week after the deadline it still plans a payment check, and will keep doing so.
- **The web server can queue jobs it cannot run.** `server-core.mjs` uses the plain handler list, which lacks `universal.wealth.pulse`. In the "all" role with autopilot on, the queue would fail each one as "No handler registered". This is from reading the code, not from a run. `render.yaml` sets autopilot to false; `ops/sovereign/uberlit-worker.service` sets it to true.
- **Not connected.** Nothing queues the capital plan or business fitness jobs. The metabolism, creator, wealth-bridge and weight-update functions have no job or route that runs them.
- **The release check cannot pass.** `scripts/commercialization-release-gates.mjs` returns `HOLD_NOT_READY` in every case; the status is written into the code.

## If you want to change something

- Decide where real trials will come from before improving any formula. Without them, the reliability model can only list missing records.
- To quiet the every-second job, edit the `universal.wealth.pulse` line in `src/scheduler.mjs` or raise `WEALTH_HEARTBEAT_MS`.
- Treat any dollar figure from the simulator as a calculation on assumptions. Do not copy it into a business decision.
- The one-hand question worth keeping is in `src/economic-route-dependency.mjs`: which two plans fail for the same reason?
