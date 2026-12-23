# Readiness, reachability and coverage audits, read from the source

Read on 2026-12-23.

Read completely: `scripts/system-readiness.mjs`. In part (long lines cut): every other listed function, and the state rules of `src/sovereign-coverage-matrix.mjs`. The doctors' helpers, the 29 test files and the papers were not read.
Tested: readiness was built in memory, and the coverage matrix was compiled in memory. Nothing was written. The `v7-*` scripts were not run, because they write files.

## The short truth

**These tools measure the repository, not the world.** They answer "does a file exist, is it imported, is there a test". They cannot answer "did it help a customer". The readiness script says so itself: level 4 is the highest that the repository can prove.

One exception asks the running system: the health matrix reads the database (queue, sender health, unprocessed payment messages). It is used by the running program.

## What happens, step by step

**Reachability.** `measureReachability` starts at `server.mjs`, `worker.mjs`, one tick script and `api/`, and follows every `import`. Today: 1,175 modules, 431 reached by the running program, 500 only by operator scripts, 242 by nothing. It also reports 5 stale entries in its classification list, so `allClassified` is false.

**Coverage.** `extractConcepts` collects names from the North Star files. For each name the matrix looks for a module with a matching name, or for a hand-written entry in the manifest (a list saying "this concept is in these files"). Today it compiles 1,041 rows:

- 336 "verified current"
- 1 partial, **0 "specification only"**
- the rest are categories, aliases, old donors, parts of a parent, or blocked.

"Verified current" means: a matching or declared file, a test file, and the file is reachable. It does not mean the concept works. For a hand-written entry the script checks only that the named files exist (188 entries in the main manifest).

**Truth regeneration.** `executeCurrentTruthRegeneration` refuses a dirty checkout, runs three generators, and checks that every output names the same commit.

**Capability graph.** 73 abilities typed by hand: 64 "tested", 1 "verified live" (the GitHub message relay), 1 live but unproven, 2 partial, 2 research, 3 missing.

## Numbers and rules worth knowing

- Levels: 0 absent, 4 integration proof, 7 economically proven.
- The committed readiness file is dated 24 October 2026 and counts 1,141 modules. The committed coverage matrix is dated 14 September. Both are old.

## Watch out

- The level cap is easy to pass. `buildReadiness` caps at 4 only when `externalEvidence` is empty. Tested: the text "made up" gave level 7. In `config/system-readiness-input.json` one of 33 entries has external evidence.
- "Zero specification only" looks like everything is built. It comes from moving rows into other classes (214 structural, 208 historical, 121 covered by parent).
- Many "doctors" only import modules and count their exports (`inspectGovernanceOrgans`, `inspectOvernightFoundations`, `compileOrganismFoundationsDoctor`). Loading a file is not using it. Each says this in its `truthBoundary`.
- `runUberSovereignExpansionDoctor` feeds itself synthetic evidence.

## What is worth keeping

The reachability walk. It is short, honest and finds dead code. Then the health matrix. The percentages and state counts can be ignored.

## If you want to change something

- What counts as reached: the entry lists at the top of `scripts/system-readiness.mjs`.
- How a concept gets a state: `classifyState` in `src/sovereign-coverage-matrix.mjs`.
- Why a module is allowed to be unused: `config/reachability-classification.json`.
