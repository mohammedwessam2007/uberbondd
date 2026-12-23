# Wallbreaker, read from the source

Read on 2026-12-23.

Read in part: `wallbreaker.mjs` (the failure sorting and scoring parts closely), and the listed functions of the three other modules (long lines cut). The canon paper is part of the repository instructions. The tests were not read.
Tested: three calls with made-up data.

## The short truth

**It is a good checklist for being stuck, and it trusts what you tell it.** It plans and ranks. It never acts.

One gap: if the caller names the failure type and says "safe to retry", it answers yes, even when the caller also says the outcome is uncertain. In my test a provider failure with both flags returned "safe". Without the override the same case returned "not safe".

## What happens

1. `compileWallProblem` writes the goal, success tests, limits, assumptions, unknowns and budgets.
2. `scoreWallCandidate` blocks an idea that breaks a hard rule, money, time or risk limit, or has no method. Then it scores it.
3. `classifyWallFailure` names the failure: wrong assumption, missing evidence, provider down, no permission, and more.
4. `deriveCountermoves` gives moves for that type. A missing permission never becomes a way around it.
5. `planWallbreakerCycle` removes ideas that failed before or rest on a disproved assumption.
6. `compileConstraintMutationPlan` demands a different method when the same one failed again with no new evidence.

## Numbers and rules worth knowing

- Score: expected gain per founder minute, lowered by risk, plus small bonuses for reversible, evidence, novelty and robustness.
- The money part is not bounded. A guess of a huge gain swamps everything else.
- Compute level: "cheap", "standard", "deep" or "extreme", rising with failures and unknowns.
- Only provider and random failures can ever be retried as they are.

## Watch out

- Rule violations are listed by the candidate itself (`constraintViolations`). A candidate that does not confess them passes.
- Expected gain and success probability are guesses typed by the caller. Do not read the ranking as a forecast.

## What is worth keeping

The habit: name the wall, list different families of moves, sort the failure, never repeat the same move without new evidence. The `/wallbreaker` skill carries it.

## If you want to change something

- Failure types and their moves: `FAILURE_COUNTERS` in `src/wallbreaker.mjs`.
- The retry override: `classifyWallFailure`, at `const safeToRetrySameMechanism`, line 189.
