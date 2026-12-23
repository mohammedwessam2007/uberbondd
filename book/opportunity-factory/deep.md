# Opportunity factory, Event Horizon and World Brain, read from the source

Date read: 2026-12-23.

Files read completely: `opportunity-factory.mjs` (functions; the constant tables at the top were only searched), `opportunity-registry.mjs`, `opportunity-tournament.mjs`, `mechanism-lab.mjs`, `event-horizon.mjs`, `event-horizon-cognitive-adapter.mjs`, `world-brain-field-mission.mjs`, `scripts/opportunity-factory-dry-run.mjs`.
Files read in part: `commercial-opportunity-catalog.mjs` (builder and functions, not every catalog row), `ai-access-opportunity-registry.mjs` (functions, not the rows), `thread-opportunity-universe.mjs` (the record builder, not the rows).
Tested: the tournament, the factory dry run (output to a temporary folder), the Event Horizon doctor, the two registry counts. No network.

## The short truth

**Nothing here finds an opportunity.** No file searches the web or reads a market. Every idea was typed into the code or into a data file by a person or an AI session. The code ranks, filters and formats what was typed.

**The ranking is almost empty.** `rankCanonicalOpportunities` scores 439 ideas. Test result:

- 4 ideas have scores 42, 41, 34 and 31. These are the only ones with hand-written estimates such as days to first cash and founder burden.
- 435 ideas are marked `INSUFFICIENT`. In the top 100, all of the others scored 3 with confidence 0, so their order is alphabetical.

The reason: 435 of the ideas come from `thread-opportunity-universe.mjs`. Their number fields are `UNRESOLVED`. Only the word "there is a recurring trigger" counts, worth 40 points on 1 of 15 criteria, which becomes 3.

The four leading scores are also opinions. The numbers inside them (for example "21 days", tagged `ESTIMATE`) were written by the author of the catalog. None was measured.

## What happens, step by step

**The catalog.** `commercial-opportunity-catalog.mjs` joins a few hand-written rows with the 435 thread rows. `makeOpportunity` gives every thread row the same seven-day plan and empty prices.

**One shared record shape.** `normalizeCanonicalOpportunityRecord` turns each row into 33 fields. A missing fact stays `UNRESOLVED`. `validateCanonicalOpportunityRegistry` checks that ids are unique, fields exist and the plan has at least 7 steps.

**Scoring.** `scoreOpportunity` uses 15 criteria with equal weight. A criterion with no data adds nothing and lowers the confidence.

**Solicited opportunities** (a different thing: a real page that asks for suppliers). `evaluateOpportunity` in `opportunity-factory.mjs` checks in this order: earlier contact with the same domain, address, page or text; evidence older than 7 days; mandatory requirements; unproven claims or banned phrases; missing files; a permitted sending route; a score below 60. Only then does it say `READY_FOR_OWNER_REVIEW`. Every answer says `externalActionAuthorized: false`.

The data file holds 7 such opportunities. Dry run: 4 wait for an outside requirement, 2 are rejected, 1 is blocked because of an earlier contact. No packet and no draft was produced. The dry run uses the date written in the file, not today, so their pages are never found stale there.

**Event Horizon.** A contest of 5 hand-rated candidates. The score is the ratings times the weights times an "evidence multiplier", all read from a JSON file. The doctor recalculates it and refuses a file that claims customers or revenue. It reported healthy, champion `lead-path-evidence-sprint` with 71.

**Mechanism lab.** `extractMechanismAtoms` cuts a typed business description into parts. `recombineMechanismAtoms` pairs the parts. Each pair is only an id and two references, marked `UNPROVEN_COMBINATION`. It writes no new idea. `redTeamMechanismCandidate` does not attack anything: it collects the risks the caller passes in.

**AI access list.** 57 rows about free plans and student offers, with a date of last check (2026-08-21 for the rows seen). It never applies or signs up, and refuses requests that ask for several accounts.

## What runs where

The job handlers `prometheus.commercial.*` in `src/job-handlers.mjs` call the tournament, the catalog and the reconciliation. Whether any of those jobs is ever queued is described in the [Prometheus chapter](../prometheus/deep.md). The hourly GitHub workflow runs the Event Horizon doctor. `opportunity-factory.mjs` is used only by its dry-run command and tests. The AI access list is not started by anything; another file only names its path.

## Numbers and rules worth knowing

- Data sufficiency: more than half the criteria missing is `INSUFFICIENT`; confidence under 0.3 is `WEAK`, under 0.6 `MODERATE`.
- Fit score of a solicited opportunity: nine yes/no and time signals, maximum 100, threshold 60.
- The funnel advises a change after 10 sent with 0 replies, or 3 replies with 0 payments. It never changes price or volume itself.
- States `SUBMITTED`, `PAID_DIAGNOSTIC`, `DELIVERED` and `ACCEPTED` need a 64-character proof digest. The code checks the format only.

## Watch out

- The "build distance" in the tournament is computed with the same two lists for every row, so it is identical for all ideas (0 in the test). It cannot separate them.
- `scoreOpportunity` rounds after multiplying by the answered share, so missing data lowers both the score and the confidence. So a row with only one good number scores very low.
- The validator needs a source for each row. For thread rows the source is the chat thread itself.
- The seed data file contains the founder's personal profile.
- `digestWorldBrainFieldMission` and its doctor check that one frozen file of 2026-09-01 still says what it said, including exactly 92 candidates and a fixed price.

## If you want to change something

- To get a useful ranking: give the thread ideas real values in `thread-opportunity-universe.mjs`, or drop them from the tournament.
- Criteria and weights: `opportunity-registry.mjs`.
- Rules for answering a real request for suppliers: `evaluateOpportunity`.
- To add such a request: `data/opportunity-factory/seed-register.json`, then `node scripts/opportunity-factory-dry-run.mjs`.
