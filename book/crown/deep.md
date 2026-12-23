# Crown, read from the source

Read on 2026-12-23.

Read completely: all `src/crown-*.mjs` files, `src/certified-frontier-residual.mjs`, and the scripts `infinite-opus-crown-autofinish`, `-financial-recovery`, `-interrupted-recovery`, `-recovery-diagnostic`, `-tournament-adjudicate` and `-admission-mint`.
Read in part: the Crown blocks of `server.mjs`, the receipts in `docs/receipts`. The `open router/61_...` file is an identical copy of `src/crown-admission.mjs`.
Tested with made-up data, no network.

## The short truth

**"Crown" is the seat of the final judge. No model has a proven right to it.** A measured contest exists in the code, but the repository holds no completed result. The last receipt (2 October 2026) says: three answers kept, one answer and the grader missing, "Crown unadmitted".

Much of the code is not a general machine. It repairs one interrupted night. The recovery files contain the exact identity numbers and costs of particular paid calls.

## What makes a model the Crown

A "Crown admission" receipt: a record with the model, the provider, hashes (digital fingerprints) of the question and the answer, the bill, and an expiry time.

The receipt is protected only by a plain hash. **There is no secret key or signature.** A test filled it with made-up words and `true` for "bill observed" and "tournament verified". It was issued and then verified as valid. So it protects against accidents, not against somebody who can write the environment or the database. The server also checks that some fields match what it expects (`currentCrownExpected`).

## The contest, step by step

`runCrownAutoFinish` does this:

1. It needs an OpenRouter key, a paid authorization for the current month with a cap of exactly 20 dollars, and a private encryption key.
2. A Gemini model writes 2 hidden tasks with rubrics (marking rules).
3. Opus 5.5 and Sol answer both.
4. Gemini grades the 4 answers without knowing which model wrote them.
5. `adjudicateCrownTournament` picks the highest average score; a tie goes to the cheaper one.
6. Only if Opus wins, an admission is issued, valid for 6 hours. If Sol wins, no admission is made.

Every call is limited in advance by a worst-case price, new spend at most 0.45 dollar, and no automatic retry. Answers are stored encrypted before the bill is looked up.

Two tasks and one grader model is a very small test. It could not show which model is better in general.

## It cannot start on a clean system

Tested with an empty store: the answer was `AUTOFINISH_V7_PRIOR_STATE_REFUSED`. The normal path demands an earlier failed attempt ("v6") with one exact error text and one exact spend. The other paths need an even more specific old state. To run a new contest, this code has to be changed first.

## Where Crown is used

- The TypingMind chat gateway refuses to answer without a current admission (`resolveDurableCrownAdmission`).
- `server.mjs` has a protected route that starts the contest, and boot switches (`INFINITE_OPUS_AUTOFINISH_STARTUP_ONCE`, `UBERMIND_REPLAY_MEASURED_DOMINANCE`, `INFINITE_OPUS_RECOVERY_DIAGNOSTIC_ONCE`).
- The replay switch re-reads stored answers and grades and writes a Sol against Opus comparison. It makes no model call.

## Numbers and rules worth knowing

- Contest cap: 0.45 dollar. Owner resume: at most 0.30 dollar, 2 paid calls, approval valid 10 minutes (15 at most).
- Model identity is exact: one revision string and one provider per model (`verifyCrownProviderModel`). Opus must come from Amazon Bedrock, Sol from Azure.
- `executeBoundedCircuit` accepts a decision table only if it lists every possible input, at most 4096.

## Watch out

- `scripts/infinite-opus-crown-admission-mint.mjs` demands the provider "Anthropic", but the identity check and the contest use Amazon Bedrock. The two paths do not agree.
- The two failing tests in `tests/crown-financial-replacement.test.mjs` use a payment authorization for October 2026. That month is over, so they stop earlier than expected. This is an expired date, not a proven logic fault.
- `checkCrownClosure` and `renderAuthorizedJson` (in `crown-closure.mjs`) are used only by the older `infinite-opus-runtime.mjs`, which the server does not import.
- Succession (`planCrownSuccession`, `applySuccession`) and the capital audit run only when somebody calls them through the semantic closure host.
- The 450,000 microdollar limits and October dates are fixed in code.

## If you want to change something

- A new contest: remove the v6 and v7 preconditions in `runCrownAutoFinish`, use more tasks, and use fresh dates.
- Which models compete: the constants at the top of the autofinish script and `crown-model-identity.mjs`.
- Stronger admissions: sign the receipt with a private key in `crown-admission.mjs`.
- Stop boot actions: leave the three environment switches unset.
