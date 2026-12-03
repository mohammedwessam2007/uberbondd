# Money Line build plan (resume here after any cutoff)

Goal: one pipeline built from the parts that already work, controlled from the founder's phone; dry-run until the owner approves sending.
Branch: ccr-f573ab66-v7c374. Hosting default: free (GitHub Actions) until the owner approves an always-on server.

## Done
- Step 1 security (commit c9ab04d): founder-center POST needs ADMIN_TOKEN (deploys must set ADMIN_TOKEN or POST returns 503); human opt-outs caught in inbound-classify (EN/AR, quoted history stripped); fake approval label removed from crown autofinish.
- Live reply path (commit 8eb01a5): positive replies quoting our footer were suppressed as opt-outs; "STOP"/Arabic opt-outs crashed into an unauthorized AI call. Fixed in uberreply-taxonomy + ai.classifyReply fallback.

## Already wired in src/pipeline.mjs (verified by imports + green tests)
crawl/audit → UberReply offer genome + prework artifact → UberTruth copy guard → send-safety + deliverability guard → outreach-governance (recipient eligibility) → domain/mailbox gate + UberFleet → OMNIA V9 admission/consequence gate → Postal/Gmail send → UberIMAP replies → reply taxonomy → suppression.
Baseline tests: pipeline-deliverability-guard 18/18, v9-admission 6/6, smtp-fleet 2/2, domain-mailbox-gate 3/3, revenue-singularity core 19/19, evidence bridge 8/8, lead-signal bridge 6/6.

## Next (in order, each with tests, dry-run only)
1. DONE (commit 89616d8): Evidence: feed the verified-defect engine (inquiry-path-probe + self-verifying-findings) into the pipeline as the issue/evidence source instead of the generic audit, behind a flag; keep re-probe-before-claim.
2. DONE (already wired, verified): Winnr credential import builds encrypted smtp-relay accounts that UberFleet sends through (src/uberwinnr-credential-import.mjs → uberfleet; winnr-runtime-bootstrap + server-core). Activation = host config (outbound.provider=smtp-relay, useEffectAdapter=true, imported creds) + owner approval. Original note: route sends through the UberWinnr adapter (3 healthy mailboxes as of Oct 4; re-verify) with the existing caps; fake transport in tests.
3. PARTLY DONE: after YES/PRICE the pipeline attaches a ready-to-paste Contra project (src/contra-payment-step.mjs, owner creates it in the Contra app; no API, no payment authority). Remaining: UberEconomics per-stage snapshot. Original note: Contra invoice/project link step after a positive reply (contra-collection-readiness exists); UberEconomics snapshot per stage.
4. End-to-end dry-run harness: fake prospect → evidence → eligibility → draft → gated (not sent) → simulated reply → suppression or invoice; one test proving the whole chain.
5. Phone cockpit: extend the existing PWA (public/command-center.* + webmanifest + service worker) with a Money Queue: approve drafts, see replies, see cost per reply; installable on Android from the browser.
6. Only then: owner-approved capped sending (start ~10/day).

## Owner-only
- Make the GitHub repo private (the 890 transcript, account email, mailbox addresses and PayPal.me handle are public; history keeps them even if files change).
- Rotate the Apify token pasted in a chat.
- Contra login + payout check.
- Set ADMIN_TOKEN wherever founder-center is deployed.
- Decide hosting: free GitHub Actions vs ~$7/mo always-on.

## Known pre-existing failures (not caused by this work)
- tests/crown-financial-replacement.test.mjs 14/2 (appears date-bound to an October authorization month).
- 3 UberMind doctrine tests (CLAUDE.md import-count assertions).
