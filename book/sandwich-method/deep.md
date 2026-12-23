# Sandwich Method, read from the source

Read on 2026-12-23.

Read in part: the first lines of every exported function in the six modules and the seed script (long lines cut), the start of the canon paper and of the workflow. The tests were not read.
Tested: nothing.

## The short truth

**It is a planning method with honest bookkeeping.** You list what is true now, with proof, and a stronger target. The gap is the work. The code picks one next piece and will not call it done without independent evidence.

A GitHub workflow can start the loop, but only by hand (`workflow_dispatch`). It stops if a pause label is set, or if it cannot read it.

## One fold, step by step

1. `compileSandwichMethod` takes the current source version and a target made of items. Each item is verified, partial, missing or unknown.
2. It ranks the gaps whose earlier items are verified. Higher priority: more value, more items unlocked, less effort.
3. `compileEvidenceBoundSandwich` demands real evidence of the right kind for every item marked verified.
4. `buildSandwichFoldMission` and `compileSandwichAgentTask` write one task, only for internal code or research work.
5. `admitSandwichFoldResult` accepts "verified" or "blocked" only with independent evidence.
6. The target may grow (`proposeSandwichBlueprintRevision`). Removing an unfinished item needs proof that it was wrong.

## Numbers and rules worth knowing

- One gap per fold.
- Priority: (value + 2 times unlocked items) with weights, divided by the square root of effort.
- A bigger gap list can be progress: a better target shows things nobody saw before.
- A target marked only "hypothetical" can never create work.

## Watch out

- "Independently verified" is a true or false field given by the caller.
- The target is only as complete as the person who wrote it. Binding evidence proves the listed items, nothing more.

## What is worth keeping

The method itself. You can use it on paper: today with proof, the target, one next gap, proof, repeat.

## If you want to change something

- Ranking: `compileSandwichMethod` in `src/sandwich-method.mjs`.
- What counts as evidence for each kind of work: `src/sandwich-evidence-binding.mjs`.
