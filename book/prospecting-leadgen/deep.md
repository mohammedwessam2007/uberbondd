# Prospecting and lead generation: what the code really does

Date: 2026-12-22. Read completely: `src/discovery.mjs`, `src/discovery-runner.mjs`, `src/overpass-throttle.mjs`, `src/contacts.mjs`, `src/contact-verification-trust.mjs`, `src/recipient-address-classifier.mjs`, `src/prospect-import.mjs`, `src/prospect-contact-history.mjs`, `src/prospect-evidence-reconciliation.mjs`, `src/prospect-qualification-gate.mjs`, `src/prospect-qualification-pipeline.mjs`, `src/prospect-enrichment-planner.mjs`, `src/prospect-enrichment-budget-gate.mjs`, `src/enrichment-cost-tier-composer.mjs`, `src/cost-aware-public-evidence-tier.mjs`, `src/prospect-identity-ledger.mjs`, `src/prospect-identity-repository.mjs`, `src/company-registry-adapter.mjs`, `src/corporate-legal-form-verifier.mjs`, `src/lead-generation.mjs`, `src/leadgen-live-snapshot.mjs`, `src/uberprospect-forge.mjs`. Read in part (top comments, main rules, exports): `src/lead-intelligence-v3.mjs`, `src/lead-operations.mjs`, `src/uberbond-native-lead-ops.mjs`, `src/companies-house-adapter.mjs`, `src/egypt-corporate-role-scope.mjs`, `src/uberlead-launch-fusion.mjs`, `src/uberlookalike-account-expander.mjs`, `src/ubersupply-public-contact-capacity.mjs`, `src/uberverify-contact-hygiene.mjs`, `src/prospect-preflight-handoff.mjs`, `src/profile-discovery-provenance.mjs`, `src/web-context-extraction-contract.mjs`, `src/lead-generation-benchmark.mjs`, `public/prospect-preflight-ui.js`.

Tested with made-up data and no network: the scorer, the address classifier, the email route decision, the contact history check and the map parser (script `t5.mjs` in the scratch folder). Not tested: the real map service, Hunter, Companies House, the database tables, and the server routes.

## The short truth

The chapter finds businesses, but it almost never finds a person you may write to. The reason is a rule in the code, not a shortage of sources.

A business found on the map has a website and no email. Its only "evidence" is a built-in line saying it has a public website (`src/uberlead-launch-fusion.mjs`, `compilePublicDiscoveryLeadCorpus`). A site crawl may then find an email on the company's own pages (`src/contacts.mjs`). Hunter lookups are off by default: both `LEAD_PROVIDER_CALLS_ENABLED` and `HUNTER_ENRICHMENT_ENABLED` must be set (`src/pipeline.mjs:210`, `src/config.mjs:156`). So the found address is stored as `unverified`. The lead search then blocks it with `contact-route-unverified` (`src/lead-generation.mjs:334`). I tested this: a good prospect with a website address scored 37 with "unverified" and 41 with "valid", and both fell under the default minimum of 55.

Even a `valid` check does not pass by itself. `isTrustedContactVerification` accepts only a Hunter result with a signature made from the admin token, or one saved ClearBounce observation file for one address (`src/contact-verification-trust.mjs`). I tested it: a Hunter result without that signature gave NEEDS_VERIFICATION.

## What happens, step by step

1. **Find businesses.** `discoverBusinesses` sends a query to the OpenStreetMap service for up to 13 business types in a box of at most 5 degrees. Discovery is off by default and dry-run by default (`src/config.mjs:137`). A real run needs an approved campaign and takes from a daily cap of 50.
2. **Be polite.** `fetchOverpassWithPolicy` sends one request at a time, waits at least 1 second, and retries only on a few busy codes.
3. **Keep only usable records.** A record needs a name and a web link. One record is kept per domain. In my test, a `tel:` link and a record with no website were dropped, and the same domain with `www.` was dropped as a copy.
4. **Import.** `importProspects` stores each one as `queued`. A repeated domain is skipped.
5. **Crawl and pick an email.** `discoverContacts` keeps only addresses on the company's own domain and prefers named people over `info@` (60 against 35).
6. **Score.** `scoreLeadCandidate` adds fit (up to 40), evidence (30), intent signals (15), contact (10) and safety (5). The default minimum is 55 and evidence must be under 180 days old.
7. **Check the route.** `evaluateContactRoute` blocks suppressed, complaint and invalid routes. A suppression recorded once cannot be overruled by a newer VALID check. Plus-tags and Gmail dots are treated as the same address (tested).
8. **Check history.** `checkContactHistory` reads seven stored lists. A hit in any one blocks. A list that cannot be read gives CHECK_FAILED, never "clean" (tested). A reply or earlier message from anyone at the same domain also blocks (tested).
9. **Qualify.** `qualifyProspect` combines the score and the gate. The gate can only narrow the answer.

## Numbers and rules worth knowing

- Score parts: 40 + 30 + 15 + 10 + 5 = 100. Minimum 55. Evidence age limit 180 days.
- Route check age limit: 30 days. Contact-history receipt age limit: 15 minutes.
- Source weights: first party 100, owner import 90, public site 80, licensed provider 65, search engine 45, model guess 10. A caller cannot claim a stronger class than the source allows (tested: a search result claimed as first-party was lowered to ATTRIBUTED).
- Registry check is for the UK only (`LEGAL_FORM_REQUIRED_JURISDICTIONS`), and Companies House is the only register wired in (`server-core.mjs:1199`). It needs `COMPANIES_HOUSE_API_KEY`.
- The target list builder wants 2,000 prospects, 500 for each of four offers (`uberprospect-forge.mjs`). The supply counter compares usable routes with 1,000 first messages a day for 20 days (`ubersupply-public-contact-capacity.mjs`).

## Watch out

- **Suppression matching is not the same everywhere.** The scorer, the native list builder and the supply counter match only the exact address or the bare domain. A stored `@domain` entry is not matched by them (tested: `@exampledental.test` did not block in `scoreLeadCandidate`). The contact history and the route check do match `@domain`. A real send passes the stricter checks, but a list can show a suppressed prospect as eligible.
- **The inbox classifier over-reads names.** Any local part of 3 to 14 plain letters that is not on the role list counts as a person. In my test `reception@` and `bookings@` came out as NAMED_BUSINESS_PERSON (`recipient-address-classifier.mjs`, near the end).
- **The UI file can start a real send.** `executeFrozenProspect` in `public/prospect-preflight-ui.js:35` posts `executeFrozenEffect: true` to `/api/prospect-preflight`. The file header calls the controls read-only. I did not read the server side that decides whether the send happens.
- **Unused or waiting code.** `prospect-identity-ledger.mjs`, `prospect-identity-repository.mjs` and `enrichment-cost-tier-composer.mjs` have no caller in the app. The repo marks them AWAITING_ACTIVATION (`config/reachability-classification.json`). The identity tables exist in `migrations/101_autonomy_operations_hygiene.sql`. The enrichment planner and budget gate are only listed in the capability registry. `web-context-extraction-contract.mjs` has no provider configured.
- **The benchmark is vendor text.** `lead-generation-benchmark.mjs` has 48 rows. A winner is a documented pattern, not a measured result.
- **Capacity numbers are goals.** `buildNativeCapacityPlan` defaults to 100,000 messages a month, 2 percent replies, 5 percent closes and 450 dollars. It always lists blockers and has no data behind the rates.
- The README says registers (plural). Only one exists.

## If you want to change something

- To make more leads pass, you need a trusted email check, not a looser score. Change `isTrustedContactVerification` only with a real checking source.
- To fix the suppression gap, make `suppressed()` in `lead-generation.mjs` and `suppressionValues()` in `uberbond-native-lead-ops.mjs` use `suppressionMatches` from `prospect-contact-history.mjs`.
- To add a register for another country, write an adapter with `registryId`, `jurisdictions`, `zeroCost: true` and `resolve`, and add it where the server builds the adapter list.
