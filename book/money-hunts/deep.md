# Money hunts: what the code really does

Date: 2026-12-22. Read completely: `src/single-audit-hindcast.mjs`, `src/auditor-change-hindcast.mjs`, `src/single-audit-forecast-ledger.mjs`, `src/declared-number-reconciliation.mjs`, `src/apify-store-observatory.mjs`, `src/commercialization/swarm-admission-gate.mjs`, all of `actors/definitive-email-verifier/`, `scripts/apify-store-observatory.mjs`, `scripts/apify-breakage-observatory.mjs`, `scripts/single-audit-radar.mjs`, `scripts/single-audit-hindcast.mjs`, and the three swarm Python scripts. Read in part: the result files under `artifacts/machiavelli/absolute-money-hunt/` (only the decision fields). Tested with made-up data, no network: the swarm gate, the forecast ledger, the hindcast decision rule, the mail-server reply classifier, the verifier with a fake network, and the store analysis. Not tested: any real call to the US government sites, to Apify, or to a mail server. The real runs were not repeated.

## The short truth

This chapter is mostly three finished experiments that said no, plus one product that stopped because of a network port. The surprise is that `declared-number-reconciliation.mjs` is not a money hunt at all. It is part of the inquiry product. It is used only by `scripts/inquiry-path-check.mjs` and `scripts/inquiry-path-check-sample.mjs`. A buyer lists the phone numbers they own, and the code finds call links on their site that dial any other number. See [inquiry-audit-product](../inquiry-audit-product/deep.md).

The saved results back up the README: X1 (single audit radar) gave KILL. S1 (auditor change) gave KILL. X2 (broken Apify tools) was never scored because the listing was incomplete.

## What happens, step by step

**X1, the radar hindcast.** `scripts/single-audit-hindcast.mjs` loads two large files from the federal audit site. It asks the spending site for nonprofits in three states with more than 750,000 dollars of federal awards in fiscal year 2023. It flags those with no earlier audit. Then it checks who really filed in 2023 or 2024. Saved result: 69 core flags, 24 filed, precision 0.348. The rule kills below 0.35, so it missed by a hair (`src/single-audit-hindcast.mjs:120`). My test of the rule: 24 of 69 gives KILL and 25 of 69 gives CONTINUE. The flags came from three states (GA 32, OH 24, AZ 13). The true new filers were GA 8, OH 14 and AZ 2, so the yield per state is thin.

**S1, auditor change.** `src/auditor-change-hindcast.mjs` trains a small model on filing history. Organisations are split into train and test by the first hex digit of their id. Saved result: 15,890 organisations, Brier skill 0.0254, top-decile lift 1.95. The bars are 0.05 and 2.0. Both were missed, so KILL.

**The forecast ledger.** `src/single-audit-forecast-ledger.mjs` is the part that would have survived a yes. It turns each flag into a dated probability that the organisation will spend over 1,000,000 dollars (the rule after 2024). The error model is log-normal with a spread of 0.5. Only organisations estimated between 400,000 and 5,000,000 dollars are kept (`:81`). Each entry is hash-linked. I tested it: a changed probability breaks the chain, a NO answer before the filing window is refused, and a list with an unresolved forecast is marked incomplete. A parent-covered name such as a university foundation is dropped.

**X2, broken Apify tools.** `scripts/apify-breakage-observatory.mjs` reads the public store, which stops at 15,000 items per list. So it crawls many lists. `analyzeStore` looks for leaders with at least 200 users and 1,000 runs in 30 days and a failure share of 0.2 or more. A healthy substitute has a failure share of 0.05 or less. It needs at least 25 broken leaders, and the substitutes must absorb at most 70 percent of their users. Saved result: 13 broken leaders, coverage 83.7 percent, decision INCOMPLETE_NOT_SCORED. My test with two made-up tools returned KILL_H2A_BREAKAGE_NOT_MATERIAL, so the rule works as written.

**The email verifier.** `actors/definitive-email-verifier/` checks addresses without sending mail. It asks DNS with up to three resolvers. A resolver must first answer a known domain correctly. A "no mail" verdict needs two resolvers that agree (`dns.mjs`). Then it opens a mail-server session, asks about the address and about a random address, and stops before any message. If the random address is accepted, the domain is catch-all and the result is only "risky". Three results are charged: mailbox confirmed, mailbox rejected, domain cannot receive mail. My fake-network test gave exactly these outcomes, and a role address such as `info@` is marked risky even when confirmed.

**The Wealth Swarm.** Three Python scripts only manage git folders and branches for 20 worker roles. The gate `evaluateSwarmAdmission` always returns `HOLD_ADMISSION` with zero admitted (`swarm-admission-gate.mjs:50`). I fed it perfect receipts for all 20 workers and it still held, because outside proof is "not verified" and workers A19 and A20 are unreviewed.

## Numbers and rules worth knowing

- X1 kill: precision below 0.35. Thin: median per state below 5. Old threshold 750,000 dollars, core band cap 5,000,000.
- S1: backoff needs 30 cases per group. Pass: skill 0.05 and lift 2.
- X2: 25 broken leaders, absorbed share at most 0.7.
- Mail server probe: at most 8 addresses per session, 2 mail hosts tried, 15 second timeout, concurrency 10 by default (`verify.mjs`).
- Recovery script: 2 parallel workers, 35 minutes each (`wealth-swarm-recover-20261024.py`).

## Watch out

- The chapter README claim "Apify blocks port 25" is not shown by code. The code only detects a closed port and reports "unknown" for free (`main.mjs`, `verify.mjs`). The claim comes from a planning note: `docs/monetization/MONETIZATION_SINGULARITY_2026-11-15.md:17` says the log line "Port 25 is not reachable" appeared. I did not see the run log.
- `scripts/apify-store-observatory.mjs` says its niche figures are superseded for decisions. Use the full-search mode.
- X1 and S1 are single runs on three states and one year. The kill is on a small sample.
- Coverage of X2 is 83.7 percent, so the 13 broken leaders may be too few.
- The swarm scripts contain a fixed commit id and a fixed `/tmp` folder. They can create commits and push when given flags. They were not run.

## If you want to change something

- To change a stop rule, edit `summarizeHindcast` defaults, `evaluate`, or the `DEFINITIONS` in `apify-store-observatory.mjs`. Add a dated amendment as the existing scripts do.
- To use the verifier on a host with open port 25, run it with `dnsOnly` false. Test with addresses you own.
- Do not read the swarm gate as a quality score. It only checks paperwork.
