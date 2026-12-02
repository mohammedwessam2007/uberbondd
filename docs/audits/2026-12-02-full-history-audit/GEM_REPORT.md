# Gem Report: money hidden in months of code

Date: 2026-12-02. Method:
- Four parallel code-reading lanes: lead/scanner stack, commercial knowledge plus the 890 atlas, sellable infrastructure, side branches.
- Tests were run where no package install was needed.
- Live read-only Winnr checks.
- The lead verified the top claims directly: the Actor Dockerfile, the field receipt, and the atlas count.

**Truth boundary:** cleared revenue $0, customers 0, replies to prospects 0. The 3-email canary on 4 Sep got 0 replies. Every price below is a hypothesis unless it is marked "observed".

---

## The core discovery

Without anyone saying it plainly, the repo built one **deterministic defect engine**. It proves, with evidence, that a business is losing customers:
- a call button that dials a different number than the one shown;
- a form that posts to a host that does not exist;
- broken LocalBusiness data that Google cannot read.

Every finding is **probed twice** and charged only if it reproduces. It needs **no AI and no API keys** to run, so it costs nearly nothing per scan.

This one engine is the same thing as founder idea **#0058 Error Economy** ("Reward people and systems for finding important errors before those errors become expensive"). It can feed **four separate cash rails at the same time**.

| Evidence | Source |
|---|---|
| About 25% of random home-service sites showed a sellable defect (2 of 8 calibration sites; 3 of the 8 were bot-walled, so not observable) | `artifacts/receipts/inquiry-path-coherence-field-2026-10-21.json` |
| A rehearsal on 4 public sites found 5 defects, all re-verified | `scripts/verified-defects-rehearsal.mjs` receipts |
| A real sample: a plumber whose phone label and tel: link differ by one digit, so every mobile tap dials a wrong number | branch `docs/first-money-activation-20261022` |
| Tests: inquiry-path + self-verifying-findings pass 28/29 (the failure is only missing Playwright); lead-gen 16/16; qualification 11/11 | lane run |

## The gems

### GEM 1: Verified Inquiry-Defects Apify Actor (ship-ready)
- **What exists:** `actors/verified-inquiry-defects/` contains `actor.json`, an input schema, a Dockerfile that vendors `src/` (verified), and a 38-line `main.mjs`. It already does pay-per-event `Actor.charge`, dedupes charges across runs, and bills only for findings that reproduced.
- **Why it is a gem:**
  - Apify handles billing and pays out through **PayPal or Wise ($20 minimum)**. That gets around the "no payment rail in Egypt" blocker.
  - It sells globally and needs no outreach.
- **Honest limit:** the repo's own Apify study says only about 0.33% of young Actors reach 50 users in 30 days. Treat it as the payment rail and the proof engine, not the whole income.
- **To launch:**
  1. Owner: Apify account and set the event price.
  2. **Rotate the Apify token that was pasted into a chat** (15 Nov doc).
  3. Publish.

### GEM 2: Agency Revenue Leak autopilot (branch `ccr-0338b026-8du80h`)
- **The pipeline:** agency homepage → its published role inbox only → its portfolio clients → home-service clients → probe → **re-probe, so the defect must reproduce** → email draft plus a 30-second "check it yourself" evidence file.
- **The sender:**
  - Dry run by default.
  - A row is sent only if you typed `SEND` on it.
  - Suppression list, and an address is never emailed twice.
  - 10/day per mailbox (hard max 15), 20 per run (hard max 30).
  - Random 90–240 s gaps between messages; CAN-SPAM footer.
- **Tests:** 8/8.
- **The gap is yield, not code.** The 4-agency smoke test produced 0 drafts: 3 agencies hid their email behind forms, and 1 had no hard defect. It needs a list of 150+ agencies. `src/discovery.mjs` (free OSM Overpass, 13 categories) can feed it.
- **Sending capacity:** all 10 `uberbond*` domains have healthy DNS and are receiving warm-up traffic today (pre-warmed subscription, since 12–13 Oct). This **corrects** my earlier "49 idle mailboxes": the fleet appears to be warming. Confirm per mailbox before the first send.

### GEM 3: Cash Engine Lite, a self-serve funnel (on main)
- **What exists:** a public page → `lite/api/request-audit.mjs` (SSRF guard, rate limits, token links) → a Neon queue.
  - A GitHub Actions worker runs every 30 minutes.
  - It does a Playwright desktop and mobile crawl against about 24 rules, including Arabic and medical heuristics.
  - The report is served at `/r/<token>`.
  - Offers are defined in `src/revenue-offers.mjs`.
- **Why it is a gem:** every cold email or Apify finding can link to "your free full report", which then upsells to a paid audit or monthly Watch.
- **Missing:** checkout links and prices; PDF export (optional).

### GEM 4: Recurring monitoring (founder idea #0013 Observability Engine)
- The same engine re-run weekly is a **$99/month per-site monitor** ("we tell you the day your call button breaks").
- This turns one-off findings into MRR. The pieces exist (probe, runtime witness, scheduler). Only the subscription loop is missing.

### GEM 5: Payment-truth revenue API (developer product)
- `src/payments.mjs` + `paypal-payment-truth-core.mjs` + reconciliation worker, with about 60 hostile tests (double-count 7/7, webhook-auth 2/2).
- It classifies Lemon Squeezy and PayPal webhooks into real cash, refund/dispute, or not-revenue. The code comments measure **$594 of phantom revenue** that naive counting would book.
- Competitors (ChartMogul, Baremetrics) are mostly Stripe-centric, so Lemon Squeezy and PayPal coverage is thin.
- **Angle:** an "accurate revenue" webhook API or library for indie SaaS.

### GEM 6: Agent-safety MCP for AI sales agents
- `dns-verification.mjs` (SPF/DKIM/MX verdicts), `send-safety.mjs` (eligibility, business hours, caps), `uberreply-taxonomy.mjs` (opt-out, positive, objection, referral, out-of-office; 10/10 tests), and a signed Winnr suppression webhook.
- In Nov 2026, autonomous AI sales agents need exactly these guardrails: `check_dns`, `should_send`, `classify_reply`.
- **Angle:** publish an MCP server or API. It needs the `pg` coupling cut from `store.mjs`.

### GEM 7: Sealed-holdout evals (AI Agent Release Gate)
- `apex-sealed-tournament.mjs` (9/9 tests) commits a hash of a hidden test set **before** evaluation. That proves a vendor did not train on the test.
- It is novel, the buyers are AI agencies (offer price $3–4k), and there are Upwork signals of $3,000 (observed 18 Aug). It needs a standalone rewrite, so it is the second wave.

### From the 890 founder ideas
`artifacts/machiavelli/wealth-mechanism-atlas.json` covers all 890 records. **225 are labelled DIRECT money and buildable now with software** (model-labelled, not verified). The strongest of those that already have code behind them:
- #0058 Error Economy → Gems 1–2
- #0013 Observability → Gem 4
- #0305/0306 Proof-of-Value → a $2,500 renewal pack upsell to the same agencies
- #0059 Prediction Accounting → a $19/month calibrated-analyst ledger; the Brier-score code already exists in `single-audit-forecast-ledger.mjs`

## Dead ends: tested, do not repeat
- **Crypto funding-carry / quant lab:** every BTC/ETH/SOL/XRP strategy was rejected or inconclusive on the sealed holdout. There are licence blockers too.
- **Email-verifier Apify Actor:** killed, because Apify blocks port 25.
- **Single Audit radar:** the first live run produced no forecasts.
- **Profit tournament:** all 6 finalists were "wounded", so it recommended an empty portfolio.
- **"Providers" in lead-gen:** a catalog of plans, not integrations. `web-crawl.mjs` is a 4-line stub.

## Security items to fix now
1. Rotate the Apify token that was exposed in a chat (per the 15 Nov doc).
2. Check the hard-coded Supabase key in `.github/workflows/lite-audits.yml`.

## The automated machine: one engine, four cash rails

```text
DISCOVER  Overpass (free) + Maps actor → home-service businesses + agencies
   ↓
SCAN      deterministic defect engine, probed twice ($0 AI cost)
   ↓
├─ Rail A  Apify Store: pay per verified finding        (passive, global, PayPal/Wise payout)
├─ Rail B  Agency autopilot: evidence pack $450–1,500    (Winnr fleet, you approve each batch)
├─ Rail C  Free Lite report → paid audit / Watch         (inbound from A and B)
└─ Rail D  Weekly monitor $99/site/month                 (MRR from every converted finding)
   ↓
LEARN     which defect type, segment and price converts → re-allocate
```

**Who does what:**
- DeepSeek API writes personalisation and handles reply drafting.
- Claude and Codex build.
- Scanning itself needs no LLM.
- Gems 5–7 are the second wave of developer products that sell themselves.
