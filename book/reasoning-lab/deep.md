# Reasoning architecture and evaluation, read from the source

Read on 2026-12-23.

Read completely: the six `src` modules and `scripts/nullstar-omega-generalization.mjs`. Partly: the three doctor scripts (run, not read line by line). Not read: `scripts/uberbond-metacognitive-synthesis.mjs`.
Tests: the test files run for this chapter all passed. No model was called.

## The short truth

**These are judges with no examiner.** Each one takes scores and labels that somebody types in, and checks that they are consistent. None runs a task, calls a model or watches a test happen. Made-up numbers pass.

Tested with invented data:

- three families with scores 0.2 to 0.9 gave "cross-domain transfer feasibility supported";
- an invented mechanism with invented scores gave "fresh context retention proven".

The top tribunal says this itself in its result: it "does not witness" the runs.

## The four judges

1. **Transfer.** Three or more task families. Each has an old, current and new score with the same compute and tools. At least two thirds must improve. A protected family may not get worse.
2. **Independence and memory.** The one who makes may not be the one who grades. Test cases must not be shown to the maker. A learned mechanism must be reloaded from a file in a new context and still beat the old score.
3. **Novelty.** A "new" task is compared with old ones, output by output. A dataset where one answer is almost always right is flagged.
4. **Tribunal.** Joins the first two and adds: the strongest available baseline, no counting of related models as separate votes, a fresh list of withdrawn parts, and gains that survive the error bars.

Around them, the architecture lab keeps a list of design variants and refuses any variant that widens authority or lowers the quality rule. It plans a search but runs none.

## One real use, and what it shows

In September 2026 a script measured whether a new working habit carried over to two other kinds of task. Result: correct on the first try in 1 of 3 families. It recorded "did not generalize". That is honest.

But the same record says the transfer judge refused because the three score arms were missing. Its own reason code says something else: a required field was rejected first. The joined digests are longer than the 200 characters allowed. The judge never looked at the arms.

## Watch out

- The "global prior top K" in `invariant-cognition-compiler.mjs` is not a ranking. It filters a numbered space of one million and returns the lowest numbers (tested: 1, 2, 3, 4).
- Its batch functions compute once and copy the answer to every row. A speed measure built on them measures the copying.
- A different model name is not treated as independence. A different lineage label is, and the label is typed in.

## If you want to use one

The cheapest useful part is the rule, not the code: write the test and the pass mark before the attempt, and let a person or a test run give the score. Use `compareBehavioralSignatures` when you want to know if a new test is really new.
