# First cash, read from the code

Read on 23 December 2026. Read fully: the six first-cash modules, the payment packet, the readiness file and the command script (long lines were cut at 200 characters), plus the claim and batch code they call. Not read: the two PayPal API handlers and the lead-path sprint module.

## The short truth

1. **After a payment, the paid work would not start.** The payment bridge queues a research job for the buyer's prospect (`src/first-cash-fulfillment-runtime.mjs`). But the batch can only claim a prospect whose status is `queued`, `new`, `retry` or `error` (`src/pipeline.mjs`, `runBatch`; `claimProspect` in both stores). A buyer who came through the public audit was already researched, so the status is `research-complete`, `ready` or `rejected`. Tested: those three are not claimed. The job can finish with nothing done, and the sprint stays at "input ready". I did not run a whole payment through.
2. **The payment route is PayPal**, which the chapter says is not available.
3. **Nobody may be contacted.** `npm run firstcash:packet` prints `canContact: false`, with all gates closed. The command uses a fixed date of 2 September 2026.
4. **The first-payment limits are advice.** The "at most five conversations" rule is only used inside the packet. I found no send path that asks it.

## What happens, step by step

1. **The packet** answers nineteen questions. Contact needs all six gates: a provider that allows cold business mail, your written permission with an end date, a sending identity with a green DNS reading less than 24 hours old, consent and suppression evidence, a live payment route, and a legal statement less than 180 days old.
2. **The seven day packet** lists steps and stop rules. It opens no checkout.
3. **A PayPal payment** is checked again from the store. Only the exact 450 dollar product creates a sprint. Event names that look like test data are refused.
4. **After research**, a paid prospect needs a finish time, a dossier and at least one finding with a link, a quote and a score. Then it reaches "delivery ready". That is not delivered and not accepted.
5. **The readiness report** sorts the answers into: ready, needs you, needs setup, needs outside proof. It refuses a packet that claims any customer or money.

## Numbers and rules worth knowing

- 450 dollars, paid before work, fixed scope.
- Five conversations without a paid pilot means stop or rethink.
- 37 tests passed, none failed.

## Watch out

- The payment code still carries an old personal payment link, marked historical and unable to open any gate.
- An older builder in the core file returns `canContact: true` when a caller simply says every gate is true, while its status still says no contact is permitted. Tested. Only tests use it.

## If you want to change something

Decide the payment route first. If you keep this bridge, let it set the prospect back to `retry` before queueing, then test a payment for an already researched prospect.
