# Work, Astra and Sol sessions, read from the source

Read on 2026-12-23.

Read in part: the six Python files of `.nous/` were read almost fully (a few passages of `gauntlet.py` and `hole_compiler.py` were cut by the output limit). `.nous/README.md` was read fully. Of the prompts and checkpoints, only openings were read. The three `.cjs`/`.mjs` helpers were not read.
Tested: nothing was run, because the harness writes files inside the repository.

## The short truth

**This chapter is not only prompts.** It also holds a real checking tool, `.nous/`, built on 18 December to catch lazy edits by a coding assistant. It is careful and honest about its limits. It can prove only one narrow kind of function.

**The "5 MB execution pack" is mostly repetition.** After the first 937 short lines, one single line holds 4.97 million characters. Split at its written line breaks it gives 37,140 pieces, but only 2,060 different ones when numbers are ignored. Do not give it to a model.

## What the harness does

1. `causal_kernel.py` builds a small map of the code and can cut a short slice about one topic (`cone`). `distill` writes `NOUS.lock`, a short checkpoint: a fingerprint of all files, some rules and open items.
2. `oracle.py radar` sorts a task into "direct" or "deep". Offline, the score is a guess from words.
3. `hole_compiler.py` turns a plan into small functions with holes, then fills them.
4. `gauntlet.py` checks changed lines: empty error handlers, unfinished markers, type escapes. It can also prove a "keep the number inside a range" function, and change the code slightly to see whether tests notice.
5. `oracle.py sieve` accepts a piece only if it was proven and fully covered.

Network use needs an explicit `--provider` flag. The default is offline.

## Numbers and rules worth knowing

- The default stress test is 250,000 made-up retry schedules with one law: the highest revision wins.
- A function atom is 8 to 15 lines.
- Proof needs the solver Z3. Without it the result is "interval-proof", and `sieve` will not accept anything.
- The author's own run reported 45 failing repository tests in an isolated setup, the same or more on main.

## Watch out

- The "1,000 probes" are combinations of ten words by ten by ten. They are not 1,000 checks of your code.
- `gauntlet.py --native` runs the repository tests with network sockets blocked, so tests that need local servers fail.
- Dated checkpoints such as `docs/handoffs/WORK_CURRENT.md` describe 11 October. Check live state first.

## What is worth keeping

The changed-lines check for empty handlers and unfinished markers, the mutation check, and the honest "Boundaries of the evidence" section in `.nous/README.md`.

## If you want to change something

- Blocked patterns: `BLOCK` in `.nous/gauntlet.py`.
- When it runs: `.codex/hooks.json`.
- The rules agents are told: the ASTRA section of `AGENTS.md`.
