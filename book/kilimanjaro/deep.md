# Kilimanjaro and founder absence, read from the source

Read on 2026-12-23.

Read in part: the first lines of the exported functions in the eight modules and scripts (long lines cut). The papers and tests were not read.
Tested: `scripts/founder-absence-doctor.mjs` was run once on this code. It reads only.

## The short truth

**The doctor's answer is "not ready", and the first thing in the way is a missing credential.** The run showed about two dozen rows still open in its list: no payment account, no activated mail provider, no mail DNS records, no model provider, no customers, and no days of unattended running.

The list is written by hand inside the code. A probe closes some rows by looking for a file or a line of source. So some rows may be out of date in both directions. Read it as a checklist, not as a live measurement.

## How "it ran without me" is judged

1. Only cycles that finished count (`deriveFounderAbsenceObservationProof`).
2. The history must belong to the current code version. An open-ended cycle older than one hour is "abandoned".
3. An alarm that reached nobody counts against the result.
4. The target is 7 days by default, 1 to 30 allowed. The next step after "ready" is still only a supervised trial.

## The alarm problem

`operator-escalation.mjs` finds trouble and saves it once per episode. `operator-escalation-transport.mjs` defines what a delivery is, and only a real human device counts. I found no delivery route that reaches a phone, and the chapter says none ships.

## Other pieces

- `compileAutonomyCompressionMeasurement`: how much accepted work was done by fixed code instead of a strong model. More defects or hidden help cancel any gain.
- `evaluateSovereignMoneyMachineProof`: a long list of receipts needed before anyone says the business runs itself.

## Watch out

- `scripts/compile-founder-outcome-mission.mjs` sets Cairo time as a fixed +3 hours. Today Cairo is +2, so deadlines in winter are one hour off.

## What is worth keeping

The rule that only finished, real days count, and that a silent alarm is a failure. To move forward, build one channel to your phone first.

## If you want to change something

- The blocker list: `src/founder-absence-blocker-doctor.mjs`.
- What counts as a delivered alarm: `src/operator-escalation-transport.mjs`.
