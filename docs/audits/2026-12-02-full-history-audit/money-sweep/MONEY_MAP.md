# UberBond Money Map: what the code has × what the market says (Dec 2026)

Inputs:
- `LEDGER.md`: 10 Sonnet archaeologists read all 41 day reports and checked them against today's code.
- `MARKET.md`: 5 Haiku scouts with web access.
- `../GEM_REPORT.md`: the earlier gem report.
- Lead checks done directly: the Actor Dockerfile, the field receipt, the atlas, the founder-center code, and the opt-out classifier.

Truth boundary: cleared revenue is $0, customers 0, real replies 0. Every price below is a hypothesis, backed only by competitor prices.

## 1. Verdict in one paragraph

Months of work produced **one engine that survives contact with the market**: a deterministic checker that proves a local business's lead path is broken. It catches:
- a call button that dials a different number than the one shown;
- a form that posts to a dead host;
- LocalBusiness data that Google cannot read;
- (cheap to add) whether an AI agent can find the business and book with it.

Each of these is sold elsewhere **separately**: form monitors at $9–30/month, call tracking at $50–150/month, AI-visibility tools at $29–495/month. The scouts found **nobody combining them** in one evidence-backed monitor; that gap is not fully verified. Around this engine the repo already has everything else:
- lead discovery (OSM);
- a lawful-route engine (17 jurisdiction rules);
- claim-checking critics;
- a sending fleet (11 domains with healthy DNS, in warm-up);
- a fulfilment kernel;
- a $450 offer package;
- a ranked list of agencies.

**The one unknown that decides everything:** how often these defects really occur. The evidence conflicts:
- 2 of 8 random sites had a defect;
- 0 of 5 agencies' clients did;
- one vendor claims 33%.

So the first move is measurement, not selling.

## 2. What to build and sell, ranked

| # | Money line | Built from (verified in code) | Market reality (scouts) | Price | Rail |
|---|---|---|---|---|---|
| 1 | **Local Lead-Path Monitor**: weekly check of call link + form delivery + schema + AI-bookability, alerting on change | defect engine (28/29 tests), runtime witness, durable scheduler cursor (7/7), Lite worker | form-only tools $9–30; no combined monitor found | $19–29/site/month | direct SaaS, payout via Paddle/Contra (to confirm) |
| 2 | **Agency white-label** of #1: reports and alerts under the agency's brand | agency leak pipeline (8/8), ranked agency lists (ServiceTitan ecosystem; Leadhub, BxB, Hibu, 1SEO never contacted) | agencies resell local tools at 2–3× | $12–18/site/month wholesale | outbound to agencies (US/UK) |
| 3 | **"State of Local Lead Paths 2026" study**: 500+ sites, every finding checked twice, published | discovery + defect engine | the evidence base is weak (one vendor's 33% claim), so original data stands out | free (marketing and proof) | inbound, PR, the hook for #1 and #2 |
| 4 | **Apify Actor: pay per verified finding** | `actors/verified-inquiry-defects/` (build verified) | generic audits sell at $3–35 per 1,000; 100k+ Actors; payout via PayPal/Wise | per verified finding | passive marketplace |
| 5 | **One-off evidence sprint** for agencies or businesses | $450 offer package, fulfilment kernel, PayPal order/capture/webhook spine | AI-positioned audits listed at $400–4,500 on Upwork | $450–1,500 | Contra (Egypt SWIFT payout confirmed by Contra support), Upwork catalog |
| 6 | **Compliance gate Actor/MCP** ("can I email this contact?") plus the claim linter | eligibility engine (~3,500 lines, all tests pass), proof critics (30/30) | direct competitors exist (Apify $30 per 1,000); ICO/FTC/EU enforcement is real; it is a feature | $0.02–0.04/check | side product; also protects our own outbound |

**Not worth it (the scouts falsified them):**
- Standalone tracking/GA4 audits: $50–200 commodity.
- Standalone GEO/agent-readiness: Profound has $1.8B, and Cloudflare and Shopify offer free scanners.
- Cold outreach to Saudi clinics: PDPL enforcement is live.
- Selling audit data: $7 per 1,000.
- Crypto: 17 experiments rejected.

## 3. The automated machine

```text
DISCOVER   OSM Overpass + agency portfolios (free, robots-respecting)
SCAN       deterministic engine, every finding checked twice ($0 AI cost)
PUBLISH    the study (#3) → inbound
SELL       • self-serve monitor signup (#1)
           • agency outbound: proof email from warmed fleet, capped, suppression, opt-out (#2, #5)
           • Apify Actor (#4)
DELIVER    weekly re-scan + alert (durable scheduler) → report
LEARN      which defect / segment / price converts → re-allocate
```

**Who does what:**
- DeepSeek API: personalisation and reply drafts.
- Claude/Codex: building.
- Haiku: bulk checks.
- You: approve send batches and answer real replies.

## 4. Must fix before any send or sale (verified)
1. `api/founder-center.mjs` has no authentication. A request without an Origin header can spend AI credit and create GitHub tasks.
2. The opt-out classifier misses "Not interested, please remove me from your list" (it returns `unknown`).
3. **Lemon Squeezy is shutting down (31 Mar 2027)**, so the Lite checkout and webhook need a different rail.
4. PII in the public repo: your account email, 12 mailbox addresses, a Railway deployment ID, and your PayPal.me handle.
5. `infinite-opus-crown-autofinish.mjs:345` falls back to a hard-coded approval string for paid calls.
6. Rotate the Apify token that was exposed in a chat.
7. The Oct 4 database migration bug (schema before send).

## 5. Owner-only blockers (max 3)
1. **Payment rail:** log into Contra; apply to Paddle; open Payoneer. Plus one Egyptian bank question on FX for service exports.
2. **Send authority:** a standing policy for agency outreach in the US/UK. Egypt-side legal review is optional; a lawyer quote of $1,200 is on record.
3. **Accounts:** Apify KYC (and the token rotation).

## 6. The decisive experiment (do this first)
1. Scan **500 local service sites** (HVAC, plumbing, roofing, dental) twice, read-only.
2. Measure the verified defect rate by type.

**Decision rule:**
- **≥10% verified:** build #1–#3 at full speed.
- **3–10%:** sell only to agencies (#2), where volume per buyer is high.
- **<3%:** kill the monitor and pivot to the compliance gate and sprint lines.

Cost: about $0 (deterministic engine). Time: 1–2 days.
