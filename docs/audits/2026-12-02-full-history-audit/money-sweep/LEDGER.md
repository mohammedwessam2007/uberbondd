# Money sweep ledger (wave 1: Sonnet archaeologists over day reports)
Checkpointed as each lane lands so a usage cut loses nothing.

## Slice 7 (Sep 18–27)
- NEW GEM: recipient eligibility compiler `src/uberoutbound-recipient-eligibility.mjs` (427 lines, 14/14 tests, jurisdiction rules US/GB/CA/AU/DE/CH/SA/EG with regulator URLs) → rail E "can I email this person?" API/MCP. Readiness 60.
- NEW GEM: consent-bridge cards/letters + lawful channel router (`consent-bridge-letter.mjs`, `evidence-beacon.mjs`, `lawful-channel-router.mjs`) → the $0, no-cold-email first-touch path (prospect types a code). Readiness 55.
- Market data (dated 26–27 Sep): Cold Mail Server ~$2.50/seat, EmailPal $69/50 mailboxes, Maildoso $2.50, OutInfra/Mailpool/Google AUPs forbid unsolicited bulk (`docs/OUTREACH_PROVIDER_REALITY_2026-09-27.md`).
- RISK: Egypt-based sender → every cold recipient HOLD under the eligibility rules (PDPL Arts 17–18); 28 GoDaddy lookalike domains = 0/30 MX/SPF/DKIM; founder name hard-coded in mail-cell bootstrap; reply-taxonomy bug ("Yes, send me more details" → objection).
- DEAD: UberMail/AgentMail clone (in-memory only), UberWatt, 890 "realization closure" (self-attested).

## Slice 8 (Sep 28 – Oct 1)
- Priced 4-offer ladder is wired into the live send pipeline (`uberreply-four-offer-genome.mjs` 730 lines + `uberreply-prework-artifact.mjs`; 29/29 tests). Only offer 1 has a fulfillment engine (the defect engine). Offers 2 (AI agent release gate $3–4k) and 4 (GCC Arabic booking parity) are unbuilt → sell as concierge pilots first.
- Winnr stack (adapter, encrypted credential import, procurement gate, webhooks `api/webhooks/winnr.mjs`): 41/41 tests, wired. Winnr facts recorded: Startup $69/mo for 50 mailboxes, warming $0.60/mailbox, Egypt cards accepted, no KYC.
- Spend-capped OpenAI-compatible gateway `/api/typingmind/infinite-opus/v1/chat/completions` (routes in server.mjs, 44/44 tests) → internal cost saver; possible "budget-capped LLM gateway" product (crowded market).
- Deferred-compute planner (219 lines, 6/6, 0 importers) → small npm/MCP "LLM batch/flex cost planner".
- RISKS: `scripts/infinite-opus-crown-autofinish.mjs:345` falls back to a literal approval string `'owner-approved-usd20-runtime'` when no paid authorization object is passed; `server.mjs` ~1291/1314 has an env-triggered paid startup path and trigger endpoint with no test. One 1 Oct Opus charge unreconciled ($0.01347 recorded). Never use the circular "33,333x" in buyer-facing claims.
- DEAD: Crown/APEX/scoreboard cognition modules (self-scored), decision-franchise "million benchmark".

## Slice 3 (Sep 2–5)
- NEW GEM: ServiceTitan-ecosystem agency prospect list `artifacts/world-brain-field-mission-2026-09-01/` — 12 ranked US home-service marketing agencies (first five: Kickcharge, Lemon Seed, Hook, Footbridge, Titan Wizards) + 9 rejected competitors with sources, plus a compliance decision file (SPF/DKIM/DMARC, footer, suppression, CAN-SPAM, Gmail/Yahoo 0.3% complaint ceiling).
- Only real buyer-signal log: 3 emails on 4 Sep (Lemon Seed, Moovsoon, Driive) from a Gmail account → 0 replies, $0 (`artifacts/commercial/first-money-partner-canary-2026-09-04.json`).
- Free-ESP registry: 16 providers, 14 PROHIBIT cold B2B.
- Proposal acceptance engine (278 lines, tests pass) → small "AI-slop email linter" utility (E).
- DEAD: Gamechanger mesh (0 signals, substring scoring), open-model universe, frontier/GENESIS layers, mutation war (repo-specific).

## Slice 4 (Sep 6–9)
- PayPal first-cash spine is BUILT end to end: order → capture → webhook signature verified via PayPal API → enqueue paid-sprint fulfillment (`paypal-payment-truth-core.mjs` 1122 lines; 7/7, 6/6, 6/6, 9/9, 2/2 tests). Needs PayPal live credentials/KYC; Egypt merchant receiving NOT_PROVEN; `vercel.json` has no route for `api/webhooks/paypal.mjs` (portable-server mounts it).
- Portable backend (Docker Compose: Postgres, web, worker, PayPal routes) — never run.
- Durable scheduler occurrence cursor (7/7) → enables recurring monitors (rail D).
- HIDDEN, BRANCH-ONLY: marketplace inbound research (Upwork Project Catalog + Contra) in commit 1256872b0 `artifacts/cash-first/inbound-marketplace-route-research-2026-09-07.json` — absent at HEAD. Idea: list the sprint on marketplaces instead of cold email.
- RISK: self-maintainer can auto-merge to the repo; branch-only artifacts lost if branches pruned.
- DEAD: Ultimate Graph, Deep Atlas, Wessam, C11–C26 tribunals, PCE organs (no consumers).

## Slice 10 (Oct 17 – Nov 15)
- FALSIFIER for the defect engine (from `inquiry-path-coherence-field-2026-10-21.json`): 2/8 random calibration sites had assertable defects, BUT the 5 agency candidates and their named clients showed NONE; the receipt itself says no defect-based first touch is supported for the top candidate. Market: audited prospect data sells at $7/1,000 on Apify (2 users); audit SaaS €99/mo, $49–79/mo, $5/site. → Do not sell "audit data"; sell verified loss + fix/monitor to the business, and measure yield at scale first.
- Wealth Atlas: 225 DIRECT+buildable-now ideas, 196 with a stated price ($19–$2,000). `realityCatalogue` = 48 lawful mechanisms with crowding/capital/solo-feasibility and dated sources.
- Money-entry rails for Egypt (`src/money-entry-rails.mjs`): Stripe UNSUPPORTED, crypto LEGALLY_BLOCKED, Apify/PayPal/Upwork PLAUSIBLE, Payoneer/Paddle UNVERIFIED. Apify: 20% fee, PayPal/Wise $20 min, KYC.
- Single Audit radar (5/5 tests): real public-data engine; tournament p50 $0/mo; next step = hand-resolved 15-entity list + CPA willingness probe.
- uberwarm-callback sidecar (signed webhook → suppression, RFC 8058 unsubscribe) + send gate/one-shot ledger (69/69, 5/5).
- BobWork: 12 of 20 mailboxes enrolled in free warmup; readiness snapshot 0/53 eligible to send.
- RISKS: `artifacts/receipts/uberwarm-bobwork-12-enrolled-2026-10-21.json` has the account email + 12 mailbox addresses + a Railway deployment ID in a PUBLIC repo; NEU205 docs reference private exam/book ZIPs (copyright); `src/uberwarm-ingress-fence.mjs:95` staleness check can never fire.
- DEAD: crypto carry (17 experiments rejected), selling audit leads on price, breakage-arbitrage actors, novation radar, Stripe/crypto rails.

## Slice 6 (Sep 14–17)
- NEW GEM: native lead-list stack (`uberbond-native-lead-ops.mjs` 413 lines on `lead-generation.mjs`, `discovery.mjs` OSM Overpass, robots/SSRF-safe auditor; 6/6 tests, server routes `/api/leadgen/*`) → free lawful "local-business list with website evidence" (A/B). No vendor integration (subject line "Apollo-style" overstates).
- Self-serve ladder `src/revenue-offers.mjs` + `/api/public/checkout`, `/offer-interest`, `/webhooks/lemonsqueezy` wired; checkout URL configuration UNVERIFIED.
- Constitution compiler (rule prose → directives → untested-rule finder) → generic "agent-policy coverage doctor" (E), needs parametrizing.
- Capacity governor + dated cold-infra vendor facts (Icemail $29–30/domain, DigitalOcean blocks SMTP ports) → planner/lead-magnet content.
- RISKS: UberSocket extension drives chatgpt.com tabs (likely OpenAI ToS violation — do not ship); mail foundry plans 100 founder-persona mailboxes per root (farm risk); GoDaddy adapter can lose receipts/duplicate records; two unreconciled offer catalogs; price drift ($450/$900 canaries vs $1,500/$3,000 in code).
- DEAD: V9 carrier (unrecoverable), Nullstar/Omega, Lawspace/wormholes, UBER/OS Gen-0, synthetic 2,000-recipient supply.

## Slice 5 (Sep 10–13)
- REAL BUYER SIGNALS: `src/commercial-opportunity-catalog.mjs` (439 entries; only 3 carry `observedBuyerSignals`): 5 Upwork requests observed 18 Aug — TikTok Ads audit $600, Google Ads/GA4/GTM tracking audit $250, process automation $3,000, automation pilot $350, ManyChat audit $150. Tracking/funnel audits cluster at $150–600.
- NEW RAIL F idea: "Agent-readiness audit" (can an AI agent discover/auth/operate your site) — `src/agent-native-commerce.mjs` (108 lines, 7/7) + one rule in `audit-rules.mjs`. No buyer evidence.
- Security-header verifier (`owned-target-security-verifier.mjs`, refuses non-owned targets) → possible add-on finding class, needs authorization model first.
- SECURITY (LEAD-VERIFIED by reading code): `api/founder-center.mjs` has NO inbound auth; `sameOrigin()` returns true when the Origin header is absent (line 92), so a plain curl POST can run `chat` (spends AI Gateway credit) and `keep-working` (creates GitHub relay tasks with GITHUB_TOKEN). Routed in `vercel.json`. Deployment state UNVERIFIED. Also `providerCalls:0` reported on a path that calls a provider.
- PII: PayPal.me handle committed in several prompt/artifact files.
- DEAD: commercial-execution-path-materializer (offer chosen by hash), revenue-method-exchange, wealth simulator, Contabo actuator (no caller), UberStatic.

## Slice 9 (Oct 2–8)
- GEM (strongest legal asset): lawful-route eligibility engine — `global-green-lane-router.mjs` (553) + `global-policy-evidence.mjs` + `uberoutbound-recipient-eligibility.mjs` + Companies House adapter etc., ~3,500 lines, 17 rules across US/GB/CA/AU/DE/CH/SA/AE/EG/SG/EU citing FTC/ICO/CRTC/ACMA; all test files pass (14+58+23+14+13+11+9+10+13); served at `/api/outreach/green-lane/status`, `/api/prospect-preflight`. Product: "is this contact lawful to email?" API/MCP (framed as compliance tooling, not legal advice).
- GEM: Proof Factory + 6 adversarial message critics (`proof-factory.mjs`, `prospect-message-tournament.mjs`, 30/30) → "AI cold-email claim linter" MCP in ~3 days.
- PAYMENT RAIL: Contra — support confirmed 6 Oct invoices/projects/payment links work and Egyptian SWIFT payout is supported; collection-readiness state machine 9/9; two reusable contract schedules (Powerhouse draft = $2,500 fixed escrow). Owner login never done.
- Winnr evidence: human-phenotype canary 2/3 Gmail inbox; 2 of 3 pilot mailboxes usable, 1 quarantined. 4 UK Companies-House-verified agency candidates.
- Egypt sender legal status (PDPL 151/2020, EDM licensing) unresolved; a lawyer quote of $1,200 is recorded.
- RISKS: personal Gmail addresses hard-coded in 4 files; blind tunnel token in WebSocket subprotocol; Oct 4 Intelo send UNKNOWN_0_OR_1.

## Slice 1 (Jul 14 – Aug 22)
- Catalog ranked offers with Upwork signals: paid-media revenue assurance ($99/$250/$600), AI-automation reliability ($150/$350/$3,000), conversational-funnel audit ($75/$150/$99 mo); each with 7-day experiment + kill conditions. No code yet for the GA4/GTM/pixel audit itself → small build next to the defect engine.
- Evidence-first lead-qualification library (lead-generation 635, evidence reconciliation 391, planner, qualification, gate; 87 tests pass without pg) → library/API (E); model verdict can never promote a prospect.
- 57-program AI/compute credit directory `src/ai-access-opportunity-registry.mjs` (1,633 lines, 22/22) → dataset/newsletter (F) and cuts own compute cost; data dated 21 Aug (stale).
- Creator price anchors (CREATOR_CLAIM): voice receptionist $2,500/mo, missed-call text-back $500, review mgmt $750, estimate follow-up $700…
- OMNIA V9 exactly-once external-effect engine (~1,000 lines + Gmail/Postal adapters 15/15) → publishable library (E), effort 15+ days.
- RISK (lead should re-check): `classifyInboundEvent("Not interested, please remove me from your list")` without List-Unsubscribe header → unknown/low → missed opt-out = compliance risk in `inbound-feedback-kernel.mjs`.
- DEAD: service-sku-compiler, delivery-acceptance-truth, 08-17 spine (deleted), capital allocator, agent-model-router (caller numbers).
- LEAD-VERIFIED: `classifyInboundEvent({text:"Not interested, please remove me from your list"})` returns `{"category":"unknown","confidence":"low"}` → plain-language opt-outs are missed. Must fix before any send.

## Slice 2 (Aug 23 – Sep 1)
- $450 "White-label Lead-Path Revenue Leak Evidence Sprint" is a complete offer package (`artifacts/offer-factory-research-packet.json`: 5-day SLA, 180 founder-min ceiling, acceptance criteria, kill conditions; fallback "AI Agent Acceptance Evidence Sprint" $900) + fulfilment kernel (`lead-path-sprint-fulfillment.mjs`, `service-fulfillment.mjs` 419 lines; tests 6/6, 9/9).
- Ranked partner list `artifacts/partner-canary-public-evidence-20260829.json`: 10 agencies; owner-review qualified Leadhub (10 named clients), BxB Media, Lemon Seed (9), Hibu, 1SEO. Only Lemon Seed was emailed (4 Sep) → Leadhub/BxB/Hibu/1SEO never contacted.
- Research assets: `docs/KILIMANJARO_COMMERCIAL_EVIDENCE_CLOSURE_2026-08-28.md` (490 lines, 30 sources, 13-vertical scorecard: HVAC/plumbing/electrical 95/100; Egypt payment-route analysis). Competitor prices: HighLevel $97–497, Instantly $47–358, Smith.ai $150–500, Retell $0.07–0.31/min, AgencyAnalytics $20/client. Lemon Squeezy lists Egypt bank payouts (5% + $0.50, 13-day hold); Stripe not available for Egypt.
- Free-email registry (16 providers): none permits cold B2B.
- RISKS: `capability-genome.test.mjs` test 10 red since 31 Aug; only PayPal sandbox verifier wired for reconciliation; enrichment spend caps unwired.
- DEAD: generic CRM/dashboard/"10 automations" bundle (commodity), free-tier cold email, SMS to Egypt, Capability Genome as revenue.
