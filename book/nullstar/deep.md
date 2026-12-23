# NULLSTAR Omega, read from the source

Read on 2026-12-23.

Read completely or in large part: the task generators, the scripts' saved final reports, and `scripts/nullstar-omega-generalization.mjs`. Partly: the solvers, the bottleneck ranker. Not read: most of the generation candidate files, the other `omega` modules and scripts. Tests: 22 nullstar test files, 267 passed, 0 failed. No model was called.

## The short truth

**NullStar is an exam written and taken by the same author, and it says so.** The "solvers" are hand-written programs, not a model. Its value is the honest record: it found that its first exam measured nothing, and that its later winners were mostly better lookups.

Tested today on 420 fresh tasks: the solvers scored **0.90**, a trivial baseline **0.03**. Tool use and forecasting scored 0.67. One invention question rephrased in other words scored 0.

## Two campaigns

**Omega (G0 to G6).** The first suite compared the repository with itself: the expected answer and the observation came from the same expression. A constant answer got 3 of 6. The suite was retired. The final report says that all these generations measured the instrument, none targeted capability, and that a successor suite was defined but not yet written.

**Terminal (GA1 to GA8).** A new suite with seven seeded task families: planning, science, causality, tool use, research, invention, forecasting. The generator knows the answer; the solver sees only the surface.

- Each generation declares its pass mark before its candidates.
- 6 winners promoted, 2 with none.
- In 5 of the 8 the candidates tied, so the exam did not separate them.
- On new seeds the winners hold. On new sentence patterns the invention solver answers 0 of 3 and invents an answer.
- Under a stricter rule, the report says GA3 would promote nothing.

## Its own stated limits

The same author wrote the probes and the solvers. There is one instrument. Deterministic programs are not models. No model was available to compare with. Revenue and customers: zero.

## What the server uses

Only two small pieces travel elsewhere: sealed-answer scoring (used by the APEX tournament) and the transfer bindings (used by the founder command centre).

## Watch out

- The score "70 of 70" in the baseline file is a ceiling on one suite, not a capability claim.
- Run scripts write into `artifacts/`. They change saved history.
- `omega:generalization` records that the transfer judge refused for missing arms. Its reason code shows another field failed first. See [Reasoning lab](../reasoning-lab/README.md).

## What to keep

The method: declare the pass mark first, hide the answer, rephrase the question, compare with a dumb baseline, and let someone else write the exam.

## In plain numbers

The final report of 15 September lists 336 orders in the original directive: 33 verified, 32 partial, 243 missing, 14 blocked and 14 not justified. So the campaign was closed with most of its directive not built. These figures are copied from the report, not recounted.
Read the report's dates before using a figure.
