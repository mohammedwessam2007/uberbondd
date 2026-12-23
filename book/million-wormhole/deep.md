# Million-branch ideation and Wormhole, read from the source

Read on 2026-12-23.

Read in part: the eight modules (long lines and long lists cut). The doctor scripts, papers and tests were not read.
Tested: nothing.

## The short truth

**The million is a way of numbering, not a million ideas.** A candidate is one choice from five lists: 32 parts, 8 functions, 64 operators, 8 places to run and 8 ways to check. 32 x 8 x 64 x 8 x 8 = 1,048,576.

**The ranking does not judge the idea.** The score starts at 0.5 and adds fixed bonuses when the operator, place, checker or part name is on a favoured list. So the winners are decided before any search starts.

## What happens

1. `decodeMillionWormholeIndex` turns a number into the five choices; `encode` does the reverse.
2. `compileMillionWormholeShard` scores 256 candidates and keeps the best.
3. `compileTopMillionWormholePriors` lists the top ones directly from the favoured lists. The "early exit" version stops as soon as it has enough. It gives the same answer with less work.
4. The older "million-branch" set is 20 subject areas times 50 operators, so 1,000 question templates.

The speed difference between the slow and early-exit versions was used as "self-improvement" evidence in [C21](../c21-asi-evidence/README.md). It shows less work for the same list, not better ideas.

The "billion capability universe" is a target table. Nothing is counted unless a real harvest is reported.

## Numbers and rules worth knowing

- Bonuses: operator 0.18, low-cost place 0.13, strong checker 0.11, favoured part name 0.06.
- A search rule may propose changes to itself but may not score or promote them.

## Watch out

- Do not read a high "prior" as a good idea. It only means the words are favoured.

## What is worth keeping

The list of 64 operators, such as "delete the requirement" or "change the representation". Read it when you are stuck. Pick a few by hand.

## If you want to change something

- The operators: `src/million-wormhole-operators.mjs`.
- The favoured lists: `HIGH`, `LOW_COST` and `STRONG_VERIFY` in `src/million-wormhole-tournament.mjs`.
