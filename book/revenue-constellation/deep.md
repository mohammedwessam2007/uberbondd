# Revenue Constellation and G-SPOT, read from the code

Read on 23 December 2026. Read fully: the service, `gspot.mjs`, `money-queue.mjs`, `revenue-constellation.mjs`, `revenue-reliability.mjs`, `owner-session.mjs`, the terminal effect file, the two one-time canary files and the `/api/revenue/` routes (long lines were cut at 200 characters). Not read: the browser screen files, beyond a search.

## The short truth

1. **The numbers are real, not samples.** Every screen is built from stored records. I found no demo or sample data in the builder or the two screen scripts. With an empty store you see an almost empty map.
2. **The one button cannot send.** The server binds no sender to `/gspot/dispatch`, so it is always a dry run. After you authorise a batch, nothing goes out from here.
3. **Two real companies are written into the code.** `revenue-observed-fuel.mjs` and `revenue-real-prospect-canary.mjs` each import one fixed company. The worker runs them only when `REVENUE_REAL_CANARY=1`. I did not find that setting in the repository's deploy files.
4. **One warning can be false.** The "priced" stage is not measured and is always 0. With 30 or more positive replies the screen would call pricing "broken". Tested: 40 positive replies and 5 payments gave `ATTACK_EARLIEST_BROKEN_STAGE` at `PRICED`.

## What happens when you press the button

1. **Plan.** It takes the top of the money queue (25 by default, 50 at most). The same input gives the same run.
2. **Advance.** Each prospect moves through demand, qualified, proof, message and ready. It stops at the first missing piece and says which one. A human reply halts it.
3. **Prepare a batch.** At most 5 (3 by default), one per healthy sender. The batch gets a fingerprint and lasts 30 minutes.
4. **Authorise.** You confirm that exact fingerprint, once.
5. **Dispatch.** Dry run today.

A prospect needs a stored preflight record and message slots to get past "proof". Without them it stays blocked.

## The money queue

To be listed, a prospect needs: qualified, clean contact history, an offer that fits, and a buyer with an email and a role. Demand signals only change the order. Signals fade: an inbound request halves in 14 days, a tender in 21, a funding event in 60. Before 30 sends the chance of payment is a small guess (0.1% to 1.1%), and it is labelled as a guess.

## Other numbers

- Owner sign in lasts 30 days at most, 14 days without use. Changing the admin token signs everyone out. A change needs a special header and the same origin.
- The map groups prospects into clusters above 400.
- Payment screens list Contra as the selected route, PayPal as closed, others as backup or dormant. This is written in code, not read from the providers.
- 123 of 124 tests passed, none failed.

## Watch out

- `localizeFailure` needs "not measured" to differ from zero (`src/revenue-singularity-service.mjs`, `reliabilityFromSnapshot`).
- "Delivered" is only sends minus hard bounces.
- Historical replay rebuilds payments, replies and sends, but not old qualification.
- `gspot.mjs` has `resume` and `reconcile`, but no server route calls them.

## If you want to change something

Fix the false warning first: leave `PRICED` and `ACCEPTED` out until something records them. Do not bind a sender to the button until the send problems in the UberMail chapter are fixed.
