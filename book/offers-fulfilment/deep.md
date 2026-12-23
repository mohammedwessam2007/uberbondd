# Offers and fulfilment: how it really works

Written on 23 December 2026 after reading the source. Read in full: `offer-compiler.mjs`, `lead-path-sprint-fulfillment.mjs`, `first-cash-fulfillment-runtime.mjs`, `delivery-loop.mjs`, `self-verifying-findings.mjs`, `service-fulfillment.mjs`, `service-sku.mjs`, `offer-market-maker.mjs`, `programmatic-fulfillment-router.mjs`, `staging-content-repository.mjs`, `delivery-transport-contract.mjs`. Read in part: `booking-calendar-contract.mjs`, `commercial-signature-contract.mjs`, `creator-ai-automation-service-bundle.mjs`, `inquiry-findings.mjs`, `first-cash-prospect-completion.mjs`, the price areas of `public/storefront.html` and `public/admin.html`. [Back to the chapter](README.md).

## The short truth

**Two things to fix before a sale.**

**1. The same offers have different prices in different places.**

| Offer | Admin screen (`public/admin.html`) | Offer code (`uberreply-four-offer-genome.mjs`) |
|---|---|---|
| Lead-to-booking leak audit | $450 | $1,500 |
| AI agent release gate | $900 | $3,000 |
| Client proof sprint | $950 | $2,500 |
| Arabic and English booking audit | $750 | $1,750 |

The second column is what `contra-payment-step.mjs` writes into a Contra project after a yes. So you can choose "$450" on screen and receive a prepared project for $1,500. The public shop page shows a third set: $49, $299, $99 a month, and from $1,000.

**2. A paid $450 sprint may start no work.** After payment, a research job is queued for the buyer's website. But the job can only take a prospect whose status is `queued`, `new`, `retry` or `error` (`claimProspect` in `store.mjs`). A buyer whose site was already scanned has another status. The job then finishes with nothing done, and the sprint stays at `INPUT_READY`. This is read from the code. I did not run a whole payment.

## What happens to the $450 sprint

1. PayPal confirms the payment (see the payments chapter).
2. `enqueueFirstCashFulfillment` recomputes the payment truth from the stored records. It accepts only PayPal, one order, and exactly $450.
3. `createLeadPathSprint` opens the sprint as `PAID` and moves it to `INPUT_READY`. It queues `research.batch`.
4. When research completes, `routeProspectCompletion` (in the worker) runs a quality check. A pass gives `DELIVERY_READY`. A fail asks you to look.
5. **You deliver by hand.** Nothing here sends the result.
6. `DELIVERED` needs a file reference. `CUSTOMER_ACCEPTED` needs proof from that same customer. Silence is not acceptance. The sprint allows one revision and has no support period.

## The other product: pay per proven defect

`inquiry-findings.mjs` and `self-verifying-findings.mjs` are used by the Apify actor in `actors/verified-inquiry-defects`. For each website it looks for defects, then checks each one again at the moment of sale. Only a defect found again is delivered and charged. Before charging, it reserves a key for this buyer, this defect and this day, so the same thing is not charged twice. If the charge result is unclear, it stops charging and never retries. The price is set on Apify, not in this repository. The delivery report mentions a $99 direct pilot.

## Rules worth knowing

- `offer-compiler.mjs` never invents a price. A missing price or checkout link means "not ready to offer". It also says that no refund policy exists anywhere.
- `delivery-loop.mjs` goes one way: paid, delivering, delivered, accepted, permission to show the case, referral, renewal, expansion. It stops at the first missing proof. It reports a state; it saves nothing.
- `service-fulfillment.mjs` is the common state machine. It refuses secrets, repeated event ids with different content, and events that go back in time.
- `offer-market-maker.mjs` proposes changing one thing about an offer. It cannot create a fifth offer.

## Watch out

- No running program uses `programmatic-fulfillment-router.mjs`, `staging-content-repository.mjs`, `delivery-transport-contract.mjs` (only its doctor script) or `creator-ai-automation-service-bundle.mjs`.
- The booking and signature files are only contracts. No calendar or signing service is connected. They appear in a capability list only.
- The $14,750 a month in the creator bundle is a claim from a social media post, not a market price.
- `delivery-transport-contract.mjs` remembers past attempts only from the list the caller gives it.

## If you want to change something

- One price list: choose the prices, then change `public/admin.html`, `UBERREPLY_OFFER_PORTFOLIO`, and the shop variables in `config.mjs` (`FULL_AUDIT_PRICE_USD` and the others).
- The sprint price or name: `lead-path-sprint-fulfillment.mjs` (and the PayPal files).
- The paid-sprint gap: let `runBatch` in `pipeline.mjs` take a prospect that carries a paid sprint, whatever its status, and test it.
