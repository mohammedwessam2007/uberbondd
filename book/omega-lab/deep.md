# Omega private-evidence lab and canaries, read from the source

Read on 2026-12-23.

Read in part: every module was opened at its exported functions (long lines cut, long bodies shortened). Helpers below them were mostly not read. The saved receipts were read at their head only. The 30 test files were not run.
Tested: all 16 canary `run` functions were executed again today. No network, no model, no file written.

## The short truth

**This is a careful notebook of small puzzles, not a thinking machine.** The programs choose among options that a person wrote in advance. The most useful thing in it is the habit: write the pass mark first, and keep the failures.

Re-run today: 13 canaries report "supported" and 3 report that their own falsifier was triggered (causal compiler v1, cube-free v7, ontological v3). A falsifier is the result that was declared in advance to mean "my idea was wrong".

## The two families

**1. Constraint puzzles (`omega-*`).** A puzzle is a list of variables, allowed values and rules (different, equal, before, sum, all different). The solver tries values one by one. A "policy" says which variable to try first. A "crystal" is the policy that did best on training puzzles. A "holdout" is a test set whose fingerprint is saved before the training, so it cannot be changed later.

The saved story, from `artifacts/`:

- A first version moved one policy to another kind of puzzle and did worse: 405 units of work instead of 55.
- Version 2 chose a policy by similarity. On four sealed sets it used far less work. On a kind of puzzle it had never seen, it used about 14.8 times more work than doing nothing, on all 20 tasks.
- Version 4 therefore refuses when a puzzle looks unlike its training. On 40 unseen puzzles it abstained 40 times. It reports grade E8 of E10.

**2. Canaries.** A canary is a small early warning test. Most ask whether a fixed set of formulas can separate numbers into two groups. Later versions add memory of how deeply a prime factor repeats.

## What "supported" means here

- The first canary's tasks are "is even", "bit 2 is set" and similar. Its list of building blocks contains those exact operations (`src/ontological-representation-canary.mjs`). Success was nearly certain.
- The later ones are stronger: training, validation and held-out numbers are split, and a random-looking "negative" target must fail. It did.
- Even so, the right answer is inside the grammar (the set of allowed programs). Nothing new is invented. Each file says this in its `claimBoundary`.
- The "independent replication" is a second implementation by the same project.

## Numbers and rules worth knowing

- Grades run E0 to E10 (`docs/OMEGA_PRIVATE_EVIDENCE_STANDARD.md`). E10 needs hidden tests, a separate verifier, replication and one result checked by reality.
- A holdout needs a secret "salt" of at least 16 characters. A commitment takes at most 512 tasks.
- The arithmetic canaries use the numbers 2 to 4,097.
- Every result carries "no authority" and a ledger of zero external effects.

## Watch out

- The very large savings (over 95%) are measured against trying variables in the order given, which is a weak baseline. A real solver was not compared.
- "Work" means counted steps, not time or money.
- `commitHoldout` exists twice with different behaviour: the lab version throws an error and fingerprints the whole task, the protocol version returns a refusal and fingerprints each task.
- `compileControlledLanguage` and `compileControlledIntent` read two different small grammars. Neither understands free language.
- The long speculative papers (lawspace computing, a "cognitive transcompiler", renting outside hardware) are designs. The code here does not build them.

## If you want to use one

For a future model test, take the puzzle generator, the sealed holdout and the independent checker (`omega-independent-csp-verifier.mjs`), and let someone outside write the tasks.
