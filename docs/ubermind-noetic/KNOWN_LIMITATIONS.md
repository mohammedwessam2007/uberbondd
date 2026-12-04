# Known limitations (stated, not hidden)

## Environment of verification
- All rendering tests ran in **headless Chromium with SwiftShader** (software WebGL) in a cloud container. Frame rates there (6–14 fps) say nothing about a real GPU, and real-GPU frame rates were **not measured**.
- No physical phone or tablet was used. Mobile means a 390 × 844 touch-emulated viewport.
- Sound was implemented but could not be heard in a headless browser; only that it raises no errors was verified.
- The recorded demonstration is a headless screen recording (`demo.webm`), so it is software-rendered and slow.

## Understanding and retrieval
- Retrieval is **lexical** (stems, TF-IDF, BM25) plus a hand-built meaning layer for Arabic, Egyptian Arabizi, everyday English phrasing and negation. There is no neural model: the user declined neural engines. Paraphrases that share no vocabulary and are not in the meaning lexicon will be missed.
- Known homograph: Arabizi `gama3a` can mean "group" or "university"; the current tie-break picks university.
- Understanding benchmark (fixture `tests/fixtures/ubermind-understanding-bench.json`): it measures situation hits, not answer quality.

## Visual-semantic limits
- The **Manifold** explains only 5.6% of vocabulary variance in three axes. It is offered as an alternate view with that number printed on screen, not as a map of meaning.
- Orrery angles, tilts and radii are deterministic assignments, not similarity.
- **Temporal archaeology** is limited to provenance order (idea numbers, passage reading order). The archive holds no reliable dates per record, so no timeline of when ideas arose is drawn. Inventing one would be fabrication.
- **Counterfactual observatory** is implemented only as the collider's "what would show this combination is worse than either alone?" template questions and the falsification prism. No model simulates counterfactual outcomes.
- Lexical links (`complements`, `applies-to`) show vocabulary overlap, not demonstrated relationships. The inspector labels every link with its origin.

## Reasoning
- UberMind does not write answers. Reason mode builds the protocol, and an external AI writes the answer. The auditor checks structure: required parts, quotation fidelity against the library, boilerplate, falsifier results. An auditor PASS is not proof that the answer is correct.
- Auditor false positives were **not** retuned in this release. A conservative stance was chosen: loosening checks without a labelled false-positive set would trade unknown errors for others.
- The protocol is still about 25 k characters for a rich question (down from about 33 k). The lens catalogue was compacted, but the 19 primary lenses keep full method and falsifier text on purpose.

## Data
- Passage IDs changed from title-based (`War·1`, which collided ×3) to work-scoped (`PG1232·120`). Old links into passages written outside the vault must be mapped with `15 Validation/passage-id-migration.tsv`.
- One shard that fails to load (simulated in adversarial tests) leaves that work's passages out of search; the Control panel shows `passages loaded x / y` so the gap is visible.
- Pre-existing, unrelated repository test failures (3, in startup-context audit tests over CLAUDE.md imports) fail identically without this release's changes.

## Rights
Edition licence notices stay with each source file in `13 Source Archive`. This release is for private local use. Redistribution rights were not re-verified, and nothing was published.
