# Cognition ledger, read from the source

Read on 2026-12-23.

Read completely: the ledger, the economic perimeter, the transport guard, the route inventory, the unified ledger and its bridge, the capital ledger, the compute budget, decision franchise and its batch file, the two System One files, and the efficiency scorer. `open router/62_...` is an identical copy of `src/cognition-ledger.mjs`.
Read in part: the paid-call code in `src/infinite-opus-native-runtime.mjs`, `src/ai.mjs`, parts of `server.mjs`.
Tested with made-up data, no network.

## The short truth

**The ledger can count a real bill, but it only sees calls that are sent through it.** It does not ask the provider what your account was charged. In the main runtime a call is settled with the cost that OpenRouter reports for that call. If no observed cost comes back, the money stays reserved.

## One paid call, step by step

1. **Reserve.** The highest possible price is held back first. If it does not fit, the answer is `QUEUED_FOR_BUDGET`. The system waits; it does not switch to a weaker model.
2. **Price check.** Before sending, the ceiling is computed again from a dated price list that has not expired. It assumes no cache discount.
3. **Dispatch.** A "sent" mark is saved before the network call. If the call crashes, the reservation stays and there is no automatic retry.
4. **Settle.** The observed cost is written. If it is above the reservation, or the model or provider differs from what was reserved, an "incident" is recorded.
5. **Freeze.** Any incident turns the state to `BLACK`, and then every new reservation is refused. Tested: a bill one millionth of a dollar above the reservation froze the ledger.

## The limits

- Monthly cap: at most 30 dollars in the ledger. The paid runtime allows at most 20.
- At least 15 dollars are kept for the Crown (the judge model). Tested: with a 20 dollar cap, a worker asking for 6 dollars is queued. So workers share only 5 dollars.
- A ledger belongs to one month. Old months are archived, and an old unsettled call marks the new month as blocked.

## What it does not do

- `compileCognitionEconomicPerimeter` **checks a plan, it does not enforce it.** The server health route gives it fixed numbers (20, 0, 28 dollars). Real limits must be set on the provider's own key.
- The "admission" that other code must pass is a fixed public text string. It stops accidents, not a programmer who wants to skip it.
- The unified ledger is a read-only view of the same events. It says itself that it cannot claim the true all-in cost (card fees, tax, top-ups).

## A dead path worth knowing

The outreach pipeline has an AI helper (`src/ai.mjs`) for audits and reply labels. It asks for the admission string in its settings, and **no code puts it there.** So with a provider and key configured, it still refuses to call. Reply labels fall back to the fixed rules, and the audit step continues without AI.

## Around it

- **Exact response cache.** The same complete request can be answered again for a short time (5 minutes by default, 1 day at most) without paying. "Live" requests are never cached.
- **Decision franchise.** A certified table of answers for a narrow question. A hit costs no model call. `ghost-agent` uses it. The million-item fan-out is only a benchmark, and its dollar figures are modeled, not earned.
- **System One (Jev).** A small typed judging service. Only scripts and the noetic autocompiler import it.
- **Compute budget** (`ai-compute-budget.mjs`) is a second, separate budget in cents for agent workers.

## Watch out

- One incident stops all paid work, and I found no command that clears a current incident.
- Two budget systems exist. Neither one knows about the other.
- The cost of platform fees is added to the estimate only when a fee rate is configured.

## If you want to change something

- Limits: `createCognitionLedger` defaults, and `paidMonthlyCapMicrousd` in the native runtime.
- Before the first paid use: set a hard limit on the provider key, make one tiny call, and compare the recorded cost with the bill.
- To switch on the AI helper: pass `cognitionPerimeterAdmission` in `cfg.ai`, and first decide how that spend is counted, because `ai.mjs` does not write to the ledger.
