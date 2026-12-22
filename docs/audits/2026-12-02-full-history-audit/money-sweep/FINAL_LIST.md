# Final checked list (2 Dec 2026)

Sources:
- 10 code archaeologists over all 41 day reports
- 9 market and fact scouts
- 5 readers of all 890 idea bodies
- 1 official-source verifier
- Direct checks by the lead: test runs, code reads, quote and module checks

Rule used for every row: **CONFIRMED** means checked directly or on an official source. **PARTLY** means secondary sources only. **UNVERIFIED** means no source found.

## 1. What is confirmed, partly confirmed, unverified

| Claim | Status | Basis |
|---|---|---|
| Lemon Squeezy takes no new sign-ups and shuts down 31 Mar 2027 | CONFIRMED | vendor docs (quote) |
| ZATCA Wave 25 integration deadline is 1 Feb 2027, for taxpayers with VAT revenue above SAR 187,500 (2022–2025) | CONFIRMED | zatca.gov.sa, page dated 24 Jul 2026 |
| EU AI Act Art. 50 applies since 2 Aug 2026; marking duty for legacy systems moved to 2 Dec 2026 | PARTLY | law-firm summaries; one says 2027 (likely an error); penalty figure not found |
| UAE e-invoicing: ASP appointment deadline 30 Oct 2026 (already passed), large taxpayers go live 1 Jan 2027 | PARTLY | KPMG, Deloitte; not the official site |
| Egypt PDPL grace period ends about 31 Oct 2026 (already passed) | PARTLY | Clyde & Co, CMS, Baker McKenzie; not the gazette |
| Contra: Egypt local bank transfer at 1.00% | PARTLY | help.contra.com summary; Contra support confirmed Egyptian SWIFT payout on 6 Oct (repo record) |
| Apify: PayPal/Wise payout minimum $20, other methods $100, about 20% commission | PARTLY | only summaries read; country eligibility NOT FOUND |
| Paddle onboarding or payouts for Egypt | UNVERIFIED | the page showed 25 of 229 rows |
| Payoneer for Egypt | UNVERIFIED | the official country page returned 404 |
| Egypt ETA e-invoice phase for small businesses | UNVERIFIED | secondary only |
| Founder PayPal is permanently deactivated | CONFIRMED | commit 826ecb973 + repo evidence from 5–8 Oct |

**Consequence for payment:** the only route with provider confirmation is **Contra**. Apify's PayPal payout is closed to you, and Wise reportedly cannot hold EGP. All first sales should therefore go through Contra invoices or projects.

## 2. What the 890 ideas gave (5 readers, every body read, quotes re-checked against the corpus)
- About **110 of 890 plausible** as software or services (30 + 12 + 22 + 28 + 18), about **780 unbuildable now**. These are the readers' judgments.
- The readers converged independently on three engines.

## 3. The three engines, each graded

### E1: Signed evidence receipts, "prove what the agent or business actually did"
- **Ideas:** #306 Proof-of-Value, #464–466 Reality Permission/Proof/Ledger, #653 Self-Falsifying, #161/162 Consent/Delegation, #449 Reality Type System.
- **Code, verified:** `effect-ledgers` (337 lines, 374 importers), `consent-receipt` (231), `content-addressed-proof-dag` (69), `causal-attribution-spine` (260), `evidence-beacon` (88), `commercial-reconciliation` (169), `reality-calibration-ledger` (200).
- **Tests:** payment-truth 7/7 and 7/7, proof-factory 8/8.
- **Market:**
  - Agent governance is crowded: Microsoft, Gravitee, Okta, Permit, AgentTrail (open source).
  - EU AI Act audit-trail tools sell at $49, $229 and $997.
  - Nobody was found selling the **receipt as the client deliverable** (UNVERIFIED).
- **Wedge:** the receipt an agency hands to its client so the client renews, in Arabic and English.
- **Price guess:** $150–500 per receipt pack, then a monthly plan.
- **Test:** one receipt for a real delivery, then offer 15 agencies a free one. **Kill:** fewer than 3 of 15 reply.

### E2: Arabic/Gulf audit where English-first vendors are weak
- **Ideas:** #626 Concept Horizon Breaker, #802 Adversarial Civilization, #145 Semantic Internet, #58 Error Economy.
- **Founder edge:** Arabic and Egyptian dialect.
- **Code:** `apex-sealed-tournament` (673 lines, 9/9), the defect engine (22/22), `epistemic-immune-system` (342). **There is no Arabic-specific module in the repo, so it must be built.**
- **Market:**
  - Academic Arabic benchmarks exist (HELM Arabic, DialectalArabicMMLU, Jais).
  - Generic red-team engagements start at $8–16K (vendor pages).
  - No commercial Gulf-dialect agent-audit vendor was found, which is not proof that none exists.
- **Price guess:** $500–2,000 for a dialect audit.
- **Test:** needs the owner's OK. It involves testing others' public chatbots or sites.

### E3: Regulatory-change recompiler for Gulf/Egypt, with real deadlines
- **Ideas:** #148/149 Knowledge Router/Recompiler.
- **Code:** `global-policy-evidence` (357 lines, 10 importers, tested, 17 jurisdiction rules). This is for outreach law, **not ZATCA**, so the ZATCA part is new, but small.
- **Deadlines:** ZATCA Wave 25 (1 Feb 2027) is official and **about 8 weeks away**. UAE large taxpayers go live on 1 Jan 2027. Egypt's PDPL grace ended. EU Art. 50 is in force.
- **Market:** no dedicated Arabic change-monitor found (shallow search). The scout said UAE/KSA e-invoicing integration needs an accredited provider partner, so the money may be referral-based (unverified).
- **Test:** a free Arabic "Am I in Wave 25?" checker built from the official threshold, then 30 accounting firms. **Kill:** fewer than 100 uses or fewer than 3 firms interested.

## 4. The earlier engine, downgraded
- **Local lead-path monitor (defect engine):** works (22/22 tests, agency pipeline 8/8).
- **But:** the swarm baseline shows **0 human-accepted defects in 40 sites**, and form-only monitors sell for $9–30/month.
- **Use:** a finding class feeding E1–E3, not a standalone first bet, until a human-checked sample says otherwise.

## 5. Dead ends (tested or sourced)
- Crypto strategies (17 experiments rejected).
- Selling audit data ($7 per 1,000).
- Standalone GA4/tracking audits ($50–200).
- Standalone AI-visibility audits ($1.8B competitor and free scanners).
- Free-tier cold email (14 of 16 providers prohibit it).
- Cold outreach to Saudi clinics (PDPL enforcement is live).
- A generic MCP security scanner (free tools already).
- Apify's email-verifier actor.
- Anything on PayPal.
- Lemon Squeezy as a new checkout.
- UberSocket.

## 6. Must fix before any outbound or sale
1. `api/founder-center.mjs` has no inbound authentication.
2. The opt-out detector misses plain-language opt-outs (`"Not interested, please remove me from your list"` → `unknown`).
3. Public repo exposes your account email, 12 mailbox addresses, a Railway ID and your PayPal.me handle.
4. `infinite-opus-crown-autofinish.mjs:345` falls back to a hard-coded approval string for paid calls.
5. The Apify token pasted in a chat must be rotated.
6. Egypt-based sender: every cold recipient is on HOLD under the repo's own rules, and a lawyer quote of $1,200 is on record.

## 7. The few real-world effects that would unlock revenue (each needs your explicit approval)
1. **Contra:** you log in and confirm payout. Zero risk.
2. **Publish one free Arabic checker or study** (public posting, reversible).
3. **Limited testing of public sites or chatbots** (third-party probing).
4. **A first small, capped batch of outreach**, only after items 1 and 2 of section 6 are fixed and a legal view on the Egypt sender.
