# ASTRA-HYPERION Ω∞ // DEMIURGE EDITION

UberBond engineering handoff, 18 December 2026. Base 4201e5a904f5aef068709603da508c332eed4210. No change to production routing, spend permissions, or the business ledger.

## Run from the repository root

Python 3.11+ and the repository's Node runtime (tested on 24) cover the local path. Git supplies diffs and disposable worktrees. Optional packages live in requirements.txt. The standard library handles HTTP. No OpenAI API key is used.

```sh
python3 -m py_compile .nous/*.py
python3 -S .nous/test_engine.py
python3 .nous/causal_kernel.py shadow
python3 .nous/causal_kernel.py slice reserveCompute
python3 .nous/oracle.py radar 'verify concurrent reservation retries'
python3 .nous/oracle.py arena
python3 .nous/gauntlet.py --anti-lazy
python3 .nous/gauntlet.py --budget
python3 .nous/causal_kernel.py distill
```

## Reproduce an end-to-end proof

Use a fresh directory for each candidate. The first command replaces the local working DAG. The compiler emits an intentionally failing module until every hole has a solution. Keep that intermediate file out of commits. The solver checks the generated decision expression only after binding both the module and tests to the plan.

```sh
python3 .nous/oracle.py radar 'Clamp tokens to the safe interval'
python3 .nous/hole_compiler.py trial --bounds 0 10
python3 .nous/hole_compiler.py trial --project
python3 .nous/gauntlet.py --contract trial --court 54
python3 .nous/oracle.py sieve
python3 .nous/hole_compiler.py .nous/run/rival --bounds 0 10
python3 .nous/hole_compiler.py .nous/run/rival --fill '?A1' 'x < 2 ? 0 : x > 10 ? 10 : x'
python3 .nous/worktree_dialectic.py trial .nous/run/rival
```

The rival maps 1 to 0. The court should return that witness. The race uses committed engine code in three detached worktrees. It re-generates candidates, rejects drift, unions compatible laws by atom ID, and checks the synthesis again. Its default output is .nous/run/SYNTHESIS. Supply --out for another run. A race never edits the source branch. Review the result before adopting it.

## Boundaries of the evidence

* The local planner maps ordered clauses to a dependency chain of numeric ESM functions with JSDoc types. Review the provisional contract. It cannot infer arbitrary program semantics. Use --fill with an integer expression for a custom atom. Only safe-integer interval projections in the supported ternary grammar have a formal verifier. The interval fallback checks every piecewise-affine segment at both ends. Only an unsatisfiable Z3 counterexample query qualifies for sealing.
* The default arena benchmarks three real reducers for retrying, reordered revision streams. Work and storage are modeled counts. The optional input is a JSON list of three objects with name and algorithm fields. Algorithms are sort, max, bitmap and the deliberately fragile last. The generated architect packet supplies a two-revision law and a retry witness. Other domains require their own executable laws and comparators.
* The 1,000 local checks combine ten risks, ten faults and ten stages. Local routing scores are heuristics. Local seal scores are binary evidence flags. Neither is an empirically calibrated model probability. The sieve reviews changed source, keeps small incomplete hunks anomalous and writes complete hunks privately to .nous/run/atoms.json. It binds the report to the content root. Reports are local working evidence, with no cryptographic attestation against a malicious workspace.
* The schedule harness uses seeded simulated time. --algorithm last produces a four-line, deletion-minimized witness. --budget independently drives the existing UberBond compute ledger without spending. --mutate accepts a module and sibling self-contained test. Mutants run in a temporary directory. Only use trusted tests. A survivor fails the check. Algebraic suggestions assume pure expressions and are never silently applied.
* Shadow covers Git-visible JS and Python. Static call-name matching can overapproximate dispatch. Node's bundled Acorn is an internal interface. On unsupported runtimes shadow falls back to signature scanning and the JS gate fails closed. The cone uses a conservative UTF-8 byte budget. Neither the timing of parsing nor provider accounting is guaranteed.
* Replay previews exact expression matches. For example, use python3 .nous/causal_kernel.py replay path.py on a reviewed Python file. Add --write to modify it. Use distill --learn BEFORE AFTER with quoted expressions and --language js for JavaScript. Review the transformation first. Learned patterns are data. Distill consumes marker fingerprints and escaped regexes from failed edits. Review the genome diff before committing. The lock excludes itself and ignored caches. Regenerate after any tracked change.
* The supplied eight card IDs follow the request. The named Obsidian directory was absent. See config/ubermind-omega52-frontier-atoms.json and the Omega 50 and 51 indexes for related repository material. These short prompts are seeded interpretations.
* The repository declares npm run check:syntax and npm test. It has no root lint or typecheck script. --native runs available scripts under the Linux libseccomp socket filter. This blocks local HTTP fixtures too. npm ci is needed for repository integration tests. Use separate authorized environments for integrations requiring network access.

## Provider and host controls

All hooks default to offline. Only after approving spend and the exact input, choose --provider google or --provider openrouter with GEMINI_API_KEY or OPENROUTER_API_KEY respectively. That option transmits the request context, which may contain code or prompt text. The adapters use the typed Decisions endpoints and fall back locally on provider errors. The response identifies its source. There is no automatic cross-provider failover.

Codex must trust the project and enable the hooks. PostToolUse reports edits after they happen. Stop repeats the check. Exit 2 asks the host for a repair. Profiles and instructions request agent routing, response limits, memory and persistence. The CLI controls support, delegation and session lifecycle. The lock is a shared checkpoint with CLAUDE.md and GEMINI.md. It does not clear a chat or synchronize clients remotely. The 272000 setting is a context configuration. Subscription usage, model entitlements and costs require separate measurement.

## Verification handoff

The CLI available during implementation was 0.172.0-alpha.2. All three model slugs were present in its catalog. The hook commands were exercised with local payloads. No live provider request was used to validate the adapters. Repository syntax passed for 2,988 files. All 38 constitution tests passed after regeneration, retaining the original directive IDs. In the isolated deterministic run, 10,442 passed, 45 failed and 61 skipped. Replaying the 17 affected files gave 45 failures on main and 44 here, with no new failing names. Live provider calibration, target-client hook behavior, and network-dependent integration checks remain unverified.
