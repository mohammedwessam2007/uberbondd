# C21 and ASI evidence, read from the source

Read on 2026-12-23.

Read fully: the system-level evaluator, the literal claim court, the current-head court, the ledger, both workload files and `PRIVATE_ASI_STATUS.md`. Read in part: the other modules and scripts, and the saved result files.
Tested: I ran two "critical" workloads and one "breadth" workload myself, with and without the cache.

## The short truth

**The saved "20 of 20 areas" evidence is a speed test, not an intelligence test.** An area is called, for example, "causal reasoning" or "strategy". The workload for it is a small made-up graph puzzle written for this test. The "before" version sorts the graph again for every question. The "after" version sorts it once and reuses it. Both give the same answers. The score is `1 - 0.5 / speed-up`.

So "scientific discovery improved" means: a loop that flips bits in a graph ran faster. My own run confirmed identical answers and speed-ups of about 3.5 and 6.4 times on two of them.

The courts themselves stay strict at the end: the final status is "not established".

## What happens, step by step

1. `compileC21EvidenceCampaign` freezes 20 areas, their test surfaces and task fingerprints for one code version.
2. Benchmark scripts run the old and new version 21 times and compare times.
3. `evaluateSystemLevelAsiEvidence` counts the areas. It rejects repeated receipts and verifier names that differ only by a prefix. It never changes the status from "not established".
4. `evaluateLiteralAsiClaim` needs, for each of 20 areas, outside hidden tasks and the best human, AI and human with AI results, with the candidate above all of them.
5. `compileLiteralAsiExternalCampaign` writes the 20 requests for those outside tests. No answer was received.

## Numbers and rules worth knowing

- 20 areas, 7 of them "critical". At least 3 independent verifiers.
- Evidence older than 30 days does not count.
- The saved twenty-area result reports 20 "independent verifier identities". In the contract files the verifiers are names of checking programs, not separate people or companies.
- Saved status: 20 of 20 internal, 0 of 20 external, literal claim refused.

## Watch out

- The court for outside comparisons trusts fields the caller fills in (`independent`, `observed`). It cannot check them itself.
- `PRIVATE_ASI_STATUS.md` tells new sessions to treat a private milestone as 100% done. The same file says it is not scientific proof. Do not repeat the 100% as a fact.
- The evidence belongs to one old code version (`c40843d`). It says nothing about today's code.

## What is worth keeping

The rules against cloned evidence, the frozen task fingerprints, and the demand for outside comparisons. Also a small true lesson: compute a graph order once.

## If you want to change something

- What counts as an area: `src/c21-evidence-factory.mjs` and `src/system-level-asi-evidence.mjs`.
- What a score means: `scripts/c21-breadth-evaluator-core.mjs`. A real change would compare answer quality on tasks where quality can differ.
