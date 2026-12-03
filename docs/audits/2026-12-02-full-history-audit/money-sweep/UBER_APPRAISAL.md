# Uber family appraisal (191 src modules, ~63 families; 3 Sonnet appraisers; tests run with deps installed)
Grades: A sellable/earns within weeks · B building block for a revenue line · C saves money/internal · D dead, duplicate, ceremony or risky.

## Group 2: infra / runtime / economy (25 families, 32 test files, all pass, 0 fail)
No A. No receipt of earning; no proof of live operation (only plan-only verification JSONs of 19 Sep and a Vercel signal showing "not serving").
| Family | Grade | Note |
|---|---|---|
| ubereconomics | B | cost per verified contact / reply / cleared dollar by funnel stage — the readout that says if outreach pays |
| ubertruth | B | live in `src/pipeline.mjs`: blocks invented loss claims, fake familiarity, unsupported performance claims |
| ubersupply | B- | live in server-core: is the funnel supplied with enough verified, eligible contacts? (scraping/ToS exposure) |
| uberbuy | B- | live in server-core: internal vs bought tool bill of materials |
| uberskills | B- | core plumbing, 27 importers |
| ubercel, uberlit, uberstatic, ubercloud, uberocean, uberwatt, ubersubstrate, ubergrant | C | hosting/compute/cost savers; uberlit = free 24/7 runtime plan (unproven live); uberwatt 593 lines and ubersubstrate orphaned |
| uberos, uberzero, uberdepin, uberattention, uberworm, uberswarm, uber-sovereign-stack/substrate, uber-orchestration-control-plane, uberdna, uber-genesis-orchestrator/foundry | D | thin validators or aggregators (uberzero 41 lines, uberdepin 24, genesis-orchestrator 3); uberos never booted |
Risks: root install scripts (`ops/sovereign/*`), Contabo actuator can spend (owner-gated), `uberlit-free-runtime.yml` */5 cron on GitHub Actions (check ToS usage), `ubersupply-public-contact-capacity.mjs` harvests public emails (CAN-SPAM/PECR/ToS).

## Group 3: UberMind / UberSocket / UberBond core
| Family | Size | Tests | Grade | Note |
|---|---|---|---|---|
| ubermind (27 files; ~55 counting siblings) | 2,813 lines | 378/381 (3 failures = CLAUDE.md import-count doctrine drift) | B- machinery, D savings claim | Deployed counter: `certifiedPolicyWorkCompleted=0`, `independentlyAuditedEconomicMultiplier=null`, "real task throughput is still zero" (W12 handoff 8 Oct). Real Jev calls were on synthetic tasks; cache-reuse proof used mocked providers. Possible narrow product: "API usage-cost audit and routing report" for agencies spending $500–5,000/mo — needs real customer logs, before/after bill, validated quality rubric. Never market "33,333x". |
| uber-socket (8 src modules, ~700 lines) | | 9/9 | C/D | server side uses the official OpenAI API with the owner's key (ToS-clean) but is a generic multi-chat router, no buyer |
| tools/uber-socket-extension | Chrome MV3 | none | D | programmatically types into chatgpt.com and clicks Send, looping bot-to-bot (content.js) → high ToS/account-ban risk; never distribute |
| uberbond-* (23 files) | 4,919 lines | 150/150 | C (native-lead-ops B-) | atlas, bus, graph, synaptic map, self-maintainer: internal meta-infrastructure |
Risks: repo is public and exposes the 890 transcript (IP exposure, per `mind activation/PRIVACY_AND_AUTHORITY.md`); Supabase project URL + publishable key embedded in the extension.
