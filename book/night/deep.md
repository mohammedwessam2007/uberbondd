# Night Shift, Nightfall and overnight lanes: deep page

Written on 23 December 2026. Read completely (comment lines skipped): the partner, referral and policy files in `src/overnight/distribution`, and the start of the three night workflows. Read in part (main functions or key lines): the six files in `src/overnight/control`, `overnight-upgrade-plan.mjs`, the journey and mutation files. Not opened: `src/overnight/intent` and `account-overlap.mjs` beyond their imports.

## The short truth

No program in this chapter runs on a clock at night. "Night" is the name of build campaigns. What is left is a set of planning functions that take data you give them and return a list. They look nothing up, send nothing and spend nothing.

## What happens, step by step

1. `npm run overnight:plan` is the one command. You must give it a file of abilities, a commit, a money limit and a limit of founder minutes. Without them it prints the usage text.
2. `runCapabilityTournament` scores each ability with `scoreCapabilityPrimitive` and picks some for owner review.
3. `compileUpgradeTaskPlan` turns the picks into a task list (build, test, review). The plan is marked "plan only". Nothing runs it.

The automation files do the same kind of work on a list of outside software that is typed into the file, with a fixed observation date in August 2026.

The distribution files check partners, referrals and commission. The journey files turn a made-up test visit of a website into findings and an offer text. The offer is marked "not authorized" to send. `src/offer-compiler.mjs`, used by the command center, is a different file.

## What starts by itself

- `night-verification.yml` and `night-postal-focused.yml` run on every pull request to `main`. They are tests, not night work.
- `founder-outcome-overnight-worker.yml` is not listed in this chapter, but its name says overnight. It starts when the file `.github/overnight/founder-outcome-arm` changes on `main`, or by hand. It runs the **real background worker** twice, about five and a half hours each, against the shared database. It has keys for email and payment services in its settings. Sending is off and dry-run unless repository settings say otherwise, and scheduled jobs are off (`AUTOPILOT_ENABLED: 'false'`). It still handles jobs already waiting in the queue. I could not see the repository settings.

## Numbers and rules worth knowing

- A tournament looks at most at 100 abilities and selects at most 20.
- Four numbers are required for a score: expected income, delivery cost, chance of sale and founder minutes.
- A plan allows at most 2 repair rounds, then asks the owner.
- Partner fit counts only verified facts and buyer signals.

## Watch out

- **Commission can be earned from invented proof.** In `referral-ledger.mjs`, `validateCommercialProof` only checks that the outcome id equals a hash of the event id. Anyone can compute that hash. My made-up "cleared payment" of 1,000 dollars was accepted and produced 200 dollars of commission in the list. No running program calls this ledger, and it moves no money. Do not connect it to payouts as it is.
- `emitOvernightUpgradeArtifacts` writes no file, although "emit" suggests it.
- The only real use of this folder by other code that I found: the command above, and `src/enrichment-cost-tier-composer.mjs`, which imports the enrichment planner.

## If you want to change something

- Scoring rules are in `capability-tournament.mjs` and `automation-acquisition-loop.mjs`.
- For real overnight work, look at the background worker and its scheduler, not at this folder.
