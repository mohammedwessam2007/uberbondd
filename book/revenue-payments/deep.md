# Revenue and payments: how it really works

Written on 23 December 2026 after reading the source. Read in full: all 37 code files of the chapter except the four small doctor scripts, which I only skimmed. `revenue.mjs` (the part that applies a payment) was read around `handleLemonWebhook`; the rest of it is in [the inquiry chapter](../inquiry-audit-product/deep.md). Tested with made-up payments in a throwaway folder. No payment service was contacted. [Back to the chapter](README.md).

## The short truth

**The books are strict, and they do not know the one payment service you can use.** `payment-renewal-truth.mjs` accepts money from exactly two providers: Lemon Squeezy and PayPal. PayPal closed your account and Lemon Squeezy shuts down in March 2027. Contra, the only route that works from Egypt, is not on the list. I gave it the same $499 sale twice, changing only the provider name:

| Provider | Result | Counted |
|---|---|---|
| paypal | `PROVIDER_CLEARED_PAYMENT_PROVEN` | $499 |
| contra | `REVIEW_REQUIRED` | $0 |

So if a stranger pays you through Contra tomorrow, every screen that uses this file will still say zero. This must be repaired before the first sale (step m12 of the money line).

**A new monthly customer is counted twice.** Lemon Squeezy sends several messages for one new subscription. I delivered the usual three for one $99 subscription. The books showed $198 and called the first payment a proven renewal. The cause: `classifyPaymentEvent` counts both `order_created` and `subscription_payment_success`, and nothing ties them together. That Lemon Squeezy really sends both for the first month is from my general knowledge of the service, not checked against its documents today. No subscription was ever sold, so no real number is wrong.

## What happens when a payment message arrives

There are three separate doors. They do not share code or tables.

1. **Lemon Squeezy, main server.** `POST /webhooks/lemonsqueezy` calls `RevenueEngine.handleLemonWebhook`. It checks the signature, ignores repeats, asks `classifyPaymentEvent` what the message means, then writes the order, the revenue row and an audit entry, and unlocks the report. This door works on its own.
2. **Lemon Squeezy, Vercel route.** `api/webhooks/billing.mjs` checks the signature and stores the message in the table `billing_webhook_inbox`. A worker (`payment-reconciliation-worker.mjs`) is meant to confirm each one with the provider. The only confirmer that exists is for the PayPal test environment, so **messages from Lemon Squeezy stay in this inbox and are never processed.** Use door 1, not both.
3. **PayPal.** `paypal-order` creates an order (admin password needed), the buyer approves, `paypal-capture` asks PayPal to take the money, and `api/webhooks/paypal.mjs` waits for the signed message. Only that message, plus two independent look-ups at PayPal, creates revenue. Then the first delivery job is queued.

## The rules that decide "paid"

A payment counts only when three records agree on amount, currency, provider, product and customer: the order, the audit entry with a "cleared" verdict, and the revenue row. One missing or different record gives `REVIEW_REQUIRED` and is not counted.

- `order_created` counts only if the order status is paid, completed or success.
- `subscription_created` counts only if the status is active or paid. A free trial counts as nothing.
- `subscription_updated` never counts. It is a card or plan change.
- Refunds and disputes subtract. A lost dispute blocks the "money kept" stage until PayPal says it is resolved.
- Paying less than the list price goes to review instead of unlocking. Someone can edit the product name in the checkout link, and this stops that. It works only for US dollars; another currency is not compared.
- Two currencies are never added together.
- A PayPal test payment can never become revenue.

## Numbers worth knowing

- The PayPal product is one fixed item: $450, "Lead-Path Revenue Leak Evidence Sprint" (`FIRST_CASH_PAYPAL_AMOUNT_CENTS`). List prices for the others are $49, $299 and $99 a month.
- A message larger than 1 MB is refused. PayPal calls time out after 15 seconds. A call that takes money is tried twice with the same request id, so PayPal can recognise the repeat.
- Inbox worker: a claimed message is taken over after 15 minutes, 5 tries, then marked uncertain for a person.
- A payment route is "live ready" only with a real provider receipt under 7 days old and an identity confirmation under 90 days old.

## Files that are built but never run

- `accounting-ledger-export-contract.mjs` and `receivables-contract.mjs` (accounting entries, quotes, invoices, reminders): good checks, but only a list of capabilities imports them. No accounting or invoice service is connected.
- `commercial-execution-path-materializer.mjs`: nothing imports it. It multiplies offers by channels, payment routes and regions. The offer type and price model of each route are picked from a hash of the offer id, so they are arbitrary, not advice.
- `institutional-financial-sovereignty.mjs`: used only by its own demo script.
- `causal-attribution-spine.mjs`: used by no running program. It would link a signal to a sale, and it refuses a sale whose id cannot be recomputed.
- `revenue-reality-ledger.mjs` and `money-entry-rails.mjs`: used only by the scoreboard script. The ledger is worth keeping: it separates simulated, paper, real trading, collected and cleared money, and never adds them together.

## Watch out

- `money-entry-rails.mjs` still calls PayPal in Egypt "plausible" (written on 21 October). The account has since been closed.
- The Vercel PayPal check in `api/webhooks/paypal.mjs` repeats about 90 lines that are also in `paypal-payment-truth.mjs`. A change to one must be made in both.
- `reconcileRefund` reads the original payment id from `supplementary_data.related_ids.capture_id` of the refund. I did not check that PayPal always sends that field. If it does not, a refund is refused with `paypal-refund-binding-invalid` and the money stays counted.
- Every order, audit row and revenue row is loaded on each PayPal message. Fine for a few hundred, slow for many thousands.

## If you want to change something

- To accept Contra: Contra has no automatic message, so a person must enter the payment. Add an owner-entered record with the Contra project link and payout proof, give it its own label (not "provider confirmed"), and add it to `PAYMENT_WITNESS_PROVIDERS` rules in `payment-renewal-truth.mjs`. Do not simply add the word `contra` to the list, or anyone who can write a row can invent income.
- To fix the double count: for a subscription product, ignore `order_created` and count only `subscription_payment_success`, and mark a renewal only from the second one.
- Prices: `FULL_AUDIT_PRICE_USD` and its sisters in `config.mjs`; the $450 item is fixed in two files.
