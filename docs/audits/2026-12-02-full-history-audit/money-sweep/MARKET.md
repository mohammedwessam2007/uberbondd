# Wave 2: market scouts (Haiku, web access, Dec 2026)
Checkpointed as each lands. Claims carry the scout's URLs; UNVERIFIED where the scout could not confirm.

## Scout 5: tracking/funnel audits + GCC bilingual booking
- Tracking audits (GA4/GTM/Meta CAPI) are crowded: about 20 listings each on Upwork and Fiverr; seller-stated $50–200 on Fiverr; AI-positioned audits listed on Upwork at $400–4,500 (e.g. $900 one-day "AI audit for marketing agencies"). Recommended: $250–400 single property; $600–900 multi-platform with fix. Main risk: commoditization at $50–200.
- GCC clinics: Saudi digital health estimates conflict (USD 4.4B vs €1.46B for 2025). Vezeeta, Okadoc (Bupa Arabia-backed) dominate booking; no seller of a bilingual booking-parity audit found (absence ≠ proof). WhatsApp reportedly dominates clinic booking (agency self-report).
- Saudi PDPL enforcement is live: 48 decisions in 2025, unsolicited marketing a frequent violation (clydeco.com 2026/03; iapp.org). MoH suspended licences June 2026 over misleading promotion. → Cold outreach to Saudi clinics is legally risky; route via agencies or inbound.
- Price idea: $750–1,500 single location, $2,500–4,000 for 3+. Demand UNVERIFIED.

## Scout 4: agent-readiness / GEO (AI search visibility)
- Funded, crowded: Profound raised $180M Series D at $1.8B (siliconangle 2026-09-15), self-serve plans removed; Otterly $29/$189/$489 mo; Peec $95/$245/$495 mo.
- Free checkers commoditize the scan: Cloudflare Agent Readiness score, Shopify Agentic Commerce Readiness scanner (31 checks), Alhena.
- Upwork has many GEO/AEO/llms.txt gigs; floor as low as $50 for a "brand visibility audit".
- Agentic commerce is early: Visa Intelligent Commerce Connect pilot (Apr 2026) reported "hundreds" of controlled agent transactions; OpenAI Instant Checkout (Sep 2025) reportedly shifting to merchant SDK (single vendor blog, UNVERIFIED).
- Niche angle that survives: local home services — "can an AI agent book your HVAC visit?" Telnyx survey (n=107) 60.8% prefer AI voice booking over web form (vendor survey). Fix list must target ServiceTitan/Housecall Pro.
- Verdict: do not sell agent readiness alone; bundle it into the local lead-capture defect monitor as an extra finding class. Price idea $149–299 one-time, $39–79/mo monitor.

## Scout 1: verified lead-path defect market
- Form-only monitors are cheap: MoniForm $10–30/mo, FormPulse $12 ($49 agency), Form Cowboy $9–29, FormReceipt $10, DidMyFormSend €2/form. Call tracking/AI receptionists: CallRail from $50–150/mo, Smith.ai $95–800, AnswerBot $129, NextPhone $199, Podium $250–999+.
- No vendor found combining tap-to-call number matching + form delivery + LocalBusiness schema in one monitor (UNVERIFIED gap = the differentiator).
- Apify audit actors $3–35 per 1,000; 100,000+ actors → discovery is hard; generic crawl reports are commodity.
- Failure-rate evidence is weak (one vendor claim: tap-to-call failed on 33% of sites; method unknown) → publish our own measured sample (e.g. 500 sites, checked twice) as proof AND marketing.
- Price idea: $19–29/site/mo monitor; agency white-label $12–18/site/mo (agency resells $35–60).

## Scout 2: lawful-email compliance API + claim linter
- Direct competitors exist: Apify "Cold Email Compliance Check" ($30 per 1,000 checks, PECR/UK GDPR/CAN-SPAM/CASL), Apify "Cold Email Law Checker", Precleared MCP (free tier).
- Enforcement is real: ICO fines Jan 2026 (Allay Claims £120k, ZMLUK £105k), May 2026 (KRA £300k); FTC Operation AI Comply continuing; EU AI Act Art. 50 transparency in force 2 Aug 2026; Gmail bulk-sender enforcement (one-click unsubscribe, SPF/DKIM/DMARC).
- AI SDRs (11x, Artisan, AiSDR $250–2,500/mo) — no evidence they gate claims/routes (UNVERIFIED).
- Risk: it's a feature, AI SDR vendors can bundle it; legal-adjacent liability. Price idea $0.02–0.04/check, $29/$99/$299 tiers.
- Note: this scout made one accidental remote-session call that was denied and created nothing.

## Scout 3: Egypt payout rails (official pages where verified)
- VERIFIED: Lemon Squeezy is "no longer accepting new sign-ups and will shut down on March 31, 2027" (docs.lemonsqueezy.com supported-countries) → the repo's Lite checkout/webhook path on Lemon Squeezy is a dead end.
- VERIFIED: Apify pays via PayPal/Wise ($20 min) or other ($100 min), 20% commission, KYC; Egypt not named.
- Stripe Global Payouts lists Egypt as a recipient country (platform-sent only).
- Paddle: Egypt appears in a sales-country table; payout to Egypt UNVERIFIED.
- PayPal/Payoneer/Wise/Upwork Egypt status UNVERIFIED on official pages; repo records Contra support (6 Oct) confirming Egyptian SWIFT payout.
- FX: export-proceeds rules (Ministerial Decision 235/2013) may require receipt via an Egyptian bank; whether it covers services is UNVERIFIED → ask a bank/lawyer.

## Scout 7: Egypt/Gulf local buyers (resumed after limit)
- Local rails are NOT the easy exit: Paymob/Kashier list 2.75% + EGP 3 per card (startupik 2026 guide) but sole-proprietor onboarding is UNVERIFIED; Fawry is cash/bill-pay; InstaPay is person-to-person (no merchant route for individuals found); Moyasar (KSA) requires a Saudi commercial registration/freelance licence + Saudi bank; Wise reportedly cannot hold/send EGP; Payoneer available in Egypt per a competitor blog (UNVERIFIED on its own site).
- Demand anchors (USD, no local EGP/SAR prices found): Arabic/WhatsApp AI chat apps for Shopify at $4.99–$79.68/mo (Shatr $10, Zellio $19, Trabot $35, Zipchat $49, Karam $79.68); Fiverr WhatsApp-chatbot gigs $50–200.
- Arabic competitors funded: Faheemly, Comniq, Wittify (Riyadh, 25 dialects), DXwand (Cairo), Arabic.AI, OpenCX ($7M, Jan 2026).
- Mandatory-demand hooks: Egypt PDPL executive-regs one-year grace period ended about 31 Oct/1 Nov 2026 (cms.law, kennedyslaw); KSA ZATCA Wave 25 deadline 1 Feb 2027 (EY); UAE e-invoicing pilot Jul 2026, large firms live 1 Jan 2027 (Gulf News, KPMG).
- Scout's ranking: (1) done-for-you Arabic WhatsApp/web lead agent for Gulf-facing Shopify/Zid stores and clinics, $300–500 setup + $99–149/mo; (2) PDPL consent audit for Egyptian SMEs using AI chatbots, $150–300 (demand UNVERIFIED); (3) e-invoice integration needs an accredited-provider partner.
- Failure risk (the scout's and ours): payment receipt — no confirmed lawful inbound rail for an Egypt-resident individual. Confirm with an Egyptian accountant before selling.
