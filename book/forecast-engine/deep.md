# Forecast engine, read from the source

Date read: 2026-12-22.

Files read completely: `src/reality-calibration-ledger.mjs`, `src/value-of-information-governor.mjs`, `scripts/value-of-information-doctor.mjs`, `src/forecast-stack.mjs`, `src/forecast-parent-organ.mjs`, `src/forecast-adversarial-ensemble.mjs`, `src/sovereign-decision-packet.mjs`, `src/ruin-firewall.mjs`.
Files read in part: `src/forecast-decision-boundary.mjs` (about 80 percent), `src/bounded-experiment-compiler.mjs` (first 120 lines), `api/sovereign-control.mjs` (the packet and handler parts).
Tested with made-up data: the calibration ledger, the ensemble independence count, the decision packet.

## The short truth

The engine refuses to give a number when the evidence is thin. That part works. But the one function that is meant to show if you are overconfident cannot do it. `calibrationSummary` (`reality-calibration-ledger.mjs:171`) groups forecasts into bands by the probability given to the outcome that really happened. It counts a "hit" when that probability is above zero and the Brier score is under 0.5. For a yes/no forecast, that is the same as "you gave the real outcome more than 50 percent". So in any band the rate is 0 or 1. Test: ten forecasts at 0.6 that came true 6 times gave band 0.6 with observed rate 1. Ten at 0.9 that came true 5 times gave band 0.9 with rate 1 and band 0.1 with rate 0. An overconfident forecaster looks perfect.

Also, almost nothing runs this in production. The only route to a person is a read-only admin page, `api/sovereign-control.mjs`. The decision loop uses the ledger, but it is not tested here as a live service. No real forecast is stored in the repository.

## What happens step by step

1. **Record.** `recordForecast` stores the claim, the probabilities, an evidence cut-off date, a method and the assumptions. It adds a SHA-256 seal over those fields. There is no secret in the seal.
2. **Score.** `scoreForecast` checks the seal, then refuses an outcome dated at or before the evidence cut-off, or one not in the forecast's list. The score is the Brier score (sum of squared errors).
3. **Judge the decision.** `decisionQuality` separates a good decision from a lucky result. It says "well made" only if no available evidence was missed and more than one alternative was weighed.
4. **Stack.** `forecast-stack.mjs` holds the methods. A method counts as validated only with at least 5 past test runs and an accuracy figure. `buildForecast` returns "stack unvalidated" with no estimate when no method is validated. Otherwise it passes the caller's own estimate through unchanged. The weights are labels, not maths.
5. **Parent organ.** `compileCalibratedForecast` (`forecast-parent-organ.mjs:596`) chains a reference class (needs 5 or more cases from 2 or more sources), a distribution (no more than 2 decimals, p10 below p50 below p90), hindcasts and a half-life. With two blockers or an unmeasurable outcome it says "unknown" and gives no range. With one blocker it doubles the width of the range.
6. **Ensemble.** `composeEnsemble` groups forecasters that share a source. A group of 3 sharing one source counts as 1 vote. Each extra member with a source of its own adds only 0.25. Tests: 3 forecasters on one source gave 1.0; three with one shared and one own source each gave 1.75.
7. **Packet.** `compileDecisionPacket` makes sure every option has a forecast, then picks the first "quantified" one.
8. **Governor.** `evaluateValueOfInformation` says to observe only if the observation can change the choice, can tell the options apart, fits the budget, and has a net value above waiting.

## Numbers and rules worth knowing

- Five terminal answers exist, such as "no model deserves trust" and "value boundary reached" (`forecast-decision-boundary.mjs:44`).
- An option with an absorbing outcome is never recommended, whatever its expected value (`decisionRobustness`, and `screenForRuin` in `ruin-firewall.mjs`).
- Every result carries `businessEffectAuthority: 'NONE'`.

## Watch out

- `reality-calibration-ledger.mjs:183-186`: the hit rule above. Real calibration needs the probability given to "yes", not to the true outcome.
- The seal is not a lock. Anyone can call `recordForecast` again with edited inputs and get a valid seal. The forecast time and cut-off are supplied by the caller, so back-dating is accepted.
- `sovereign-decision-packet.mjs:219`: the recommendation is the first quantified option in the list you gave. Test: two options, one at 10 percent and one at 90 percent to win. The 10 percent option was recommended when it came first. There is no comparison of values.
- `forecast-adversarial-ensemble.mjs:154`: sources are matched as exact text. "Reuters report", "reuters report" and "reuters-report" count as different sources, so copies can look independent.
- `forecast-parent-organ.mjs:577` re-exports the ledger functions, so there are two ways to reach them.

## If you want to change something

Fix the band rule first: store the probability for the "yes" outcome and the real result per forecast. Then sort the decision packet by a real score. Normalise source names before the independence count. Add a test for each.
