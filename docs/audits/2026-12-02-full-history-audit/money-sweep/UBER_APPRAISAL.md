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
