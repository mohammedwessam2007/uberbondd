# Lead-verified checks (run directly, 2 Dec 2026)

## Tests re-run with dependencies installed (`npm ci --ignore-scripts`)
| Suite | Result | Note |
|---|---|---|
| inquiry-path-coherence | 22/22 | earlier 21/22 was only a missing browser dependency |
| self-verifying-findings | 7/7 | |
| send-safety | 11/11 | earlier blocked by `pg` |
| deliverability-guard | 25/25 | earlier blocked by `pg` |
| uberoutbound-recipient-eligibility | 14/14 | |
| proof-factory | 8/8 | |
| paypal-payment-truth | 7/7 | the code works, but see PayPal below |
| payment-truth-double-count | 7/7 | |
| agency-leak-pipeline (branch ccr-0338b026-8du80h, in a throwaway worktree) | 8/8 | scanner + gated sender tests |

## Direct code/data checks
- Apify Actor `actors/verified-inquiry-defects/`: Dockerfile vendors `src/`; `main.mjs` uses Actor.charge with charge-key dedupe.
- Field receipt `inquiry-path-coherence-field-2026-10-21.json`: prospectsContacted 0, messagesSent 0, paidOrders 0, clearedRevenueCents 0.
- `api/founder-center.mjs`: no inbound authentication; sameOrigin() allows requests with no Origin header; `chat` and `keep-working` actions run without a token.
- `classifyInboundEvent("Not interested, please remove me from your list")` → `unknown / low` (opt-out missed).
- Atlas JSON holds 890 records.
- Swarm A01–A20 specs (branch swarm/A16-…): lanes forbid external contact, spend and public posting; checkpoint says only 2 workers ran, 18 queued.

## Corrections to earlier claims
1. **PayPal is permanently deactivated for the founder** (commit 826ecb973, citing repo evidence of 5–8 Oct: WORK_CONTRA_CURRENT_2026-10-06.md, WORK_LAUNCH_TODAY_CURRENT_2026-10-06.md). The PayPal order/capture/webhook spine is working code with no live account. Contra is the selected route; support confirmed invoices, payment links and Egyptian SWIFT payout on 6 Oct; the account, KYC, payout and fees are still unobserved.
2. **Apify's PayPal payout is therefore unavailable to the founder.** Apify's other payout methods carry a $100 minimum; Wise eligibility in Egypt is UNVERIFIED. Rail A's payout path is unresolved.
3. **Defect-yield evidence is weaker than reported.** The swarm baseline (source f9b423a0…, PR #1537): 40 sites, 34 observed, 7 raw candidates, 4 parser-corroborated JSON-LD, 3 original-hash matches, **0 independently human-accepted defects**. The field receipt's "2 of 8" is machine-assertable, not human-accepted.
4. **Lemon Squeezy stops new sign-ups and shuts down on 31 Mar 2027** (official supported-countries page, per scout). The repo's checkout/webhook path depends on it.
