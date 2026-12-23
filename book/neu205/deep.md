# NEU205 ONE: how it really works

Written on 22 December 2026 after reading the source in `neu205-one/` and `src/adaptive-mastery-engine.mjs`. Read in full: `EvidenceIndex.java`, `Bm25.java`, `AtlasReranker.java`, `DenseIndex.java`, `ColbertIndex.java`, `Dialogue.java`, `KnowledgeBase.java`, `McqSolver.java`, `Conversation.java`, `bridge.py`, `evidence_adapter.py`, `frozen_bm25.py`, `launch_local.py`, `active_memory_v11.py`, `sealed_source_eval.py`, `qwen_eval.py`, `run_frozen_predictions.py`, `triage_results.py`, `NativeBrain.java`, `NativeQwen.java`, `qwen_jni.cpp` (first 120 lines), `VerifiedPackStore.java`, `RuntimePolicy.java`, `TurnMemory.java`, `LocalTransport.java`, `ConversationState.java`, `adaptive-mastery-engine.mjs`. Read in part: `ConversationService.java` (about 90 percent), `WhisperOnnx.java`, `UtteranceSegmenter.java`, `Engine.java`, `VoiceService.java`, `tournament.py`, and the one-line purpose of the small tools. Not read: the Gradle files, `ImportController` beyond its buttons, the unit tests, the 40 documents. [Back to the chapter](README.md).

## The short truth

**There are three different apps in this folder, and the 88.1 percent number belongs to none of the code that would run on your phone.**

| Generation | Where | What it is |
|---|---|---|
| 0.3 | `app/` plus `core/` (`Dialogue`, `KnowledgeBase`, `McqSolver`) | No language model. It finds a sentence in a pre-cut study pack and reads it out. Built by `tools/build_apk.sh`. Still compiles, no longer the plan. |
| 11 | `android/` plus `backend/` | The phone app talks to a small Python server on the same phone (Termux) or on a laptop, which runs Qwen. |
| 12 and 13b | `android/` (`NativeBrain`, `NativeQwen`, `qwen_jni.cpp`) | Qwen runs inside the app through a C++ bridge. This is the current one: `versionName` is `1.2.0-v12-reconstructed` in `android/app/build.gradle`. |

The sealed result of 296 of 336 right came from the **Python server on a computer** (`bridge.py`), with the model, the book index and a gate that were frozen by another agent. The in-app version was ported afterwards and its answers "are not yet re-measured" (`docs/V12_CLAUDE_SEALED_RESULT_AND_COMBINED_HANDOFF_2026-11-06.md`). A different 437-question set run through the in-app path gave 275 of 336 (81.8 percent), 22 wrong. The two sets cannot be compared. No number here comes from a phone.

**The refusal is two layers, and the first is not intelligent.** `EvidenceIndex.search` counts how much of the question's words, weighted by rarity, appear in the best passage. Below 0.25 the status is `NONE`, no passage goes to the model, and the app speaks a fixed "could not find sufficient evidence" sentence (`NativeBrain.answer`). From 0.25 to 0.50 it is `WEAK` and the model gets one extra warning sentence. Above that it is `OK`. Only then does Qwen see the text, and the prompt tells it to say it could not find the answer. The sealed run had 41 of its 437 refusals from the first layer.

## What happens to one spoken question (current path)

1. `ConversationService` records 16 kHz audio and cuts it into one question after about 700 ms of quiet (`UtteranceSegmenter`).
2. `WhisperOnnx` turns it into text on the phone.
3. `NativeBrain.answer` sends the text and the earlier questions (from the last six kept messages) to `EvidenceIndex.search`. Only a short or pronoun question gets the earlier questions added to the search.
4. BM25 returns the best 5 passages. Dense and ColBERT search exist in the code but the app never attaches them.
5. `NativeBrain.prompt` writes a Qwen chat prompt. `qwen.tokens` counts it. If it plus 212 does not fit in 2048 tokens, the oldest two history messages go first, then the last passage. If one passage still does not fit, the turn fails.
6. `qwen_jni.cpp` clears memory, reads the whole prompt (prefill), then makes at most 180 tokens. Each clause goes to Android speech as soon as it is complete.

## Numbers and rules worth knowing

- Gate: `NONE` below 0.25, `WEAK` below 0.50 (`EvidenceIndex.java:25`, same in `evidence_adapter.py:12`). The sealed run used 0.45 for the second line; the tree was later changed to 0.50 so the Java and Python routes agree. This changes only the extra prompt sentence, not refusals.
- Context 2048 tokens, answer at most 180 tokens, 4 CPU threads, no GPU (`qwen_jni.cpp`).
- Speed is mostly prefill. A synthetic test on a laptop: 71 tokens took 2.5 s, 423 tokens took 14.2 s (`tools/native-probe/C2_STAGE_RECEIPT_2026-11-07.md`). Real prompts are larger.
- The app only accepts a Qwen file whose architecture is `qwen35` and whose SHA-256 matches the signed pack. Packs are accepted only if signed by the key that signed the app (`AssetRepository.signer`), with at most 48 files and 512 MB.
- The book is 299 digital pages. The checks demand exactly pages 1 to 299 and reject chunks whose text does not match their stored hash.

## Tested by me, with made-up data

- A 3-chunk corpus through `EvidenceIndex`: a question using the chunk's words gave `OK`, a partly matching one gave `WEAK`, an insulin question and a Paris question gave `NONE`, and mixing one real term with three foreign terms gave `NONE`.
- A dense encoder that slept 200 ms with the 150 ms budget the app uses gave `BUDGET_EXCEEDED`.
- The old `Dialogue`: "what does insulin do" gave `NOT_FOUND`; asking for a relation the book lacks gave a clarify question; "repeat that" repeated the clarify text. `McqSolver` abstained on a negative stem ("EXCEPT") and when no option had support.
- `triage_results.py` with the sealed numbers reports 7 more correct answers needed.
- Python backend tests: 60 passed. Four small tool tests: 8 passed.

Not tested: any model, any audio, the Android code, the C++ bridge, the real book (it is private).

## Watch out

- **A slow search ends the turn.** `NativeBrain` asks for a 150 ms search budget and stops with "Book retrieval failed" for any status except `OK`, `WEAK` or `NONE`. `BUDGET_EXCEEDED` is therefore a failed turn (`NativeBrain.java`, check after `index.search`). Plain BM25 over a few hundred chunks is quick, so this is a risk on a loaded phone, not a measured fault.
- The "confidently wrong 4 of 336" is counted by reviewers, not by the system. The model gives no confidence, so the planned check in `sealed_source_eval.py` reports "unavailable" (`grade`).
- `triage_results.py` names a field `host_first_clause_speedup_vs_2500ms`, but it is the first-clause time divided by 2500. A value of 3.31 means 3.3 times slower than the target, not faster.
- `sealed_source_eval.py freeze` demands at least 400 supported questions, but both sets used (336 and 101) are smaller, so they used the older schema with floor 300.
- The grading is by AI reviewers. Nothing here is clinician review.
- `src/adaptive-mastery-engine.mjs` is a separate study scheduler (spaced review, prerequisite repair). Only a test imports it; the NEU205 app does not. In `compileLearningQueue` a prerequisite that is not in the list of states is silently dropped, so an unknown prerequisite never appears in the queue (tested).
- Two separate `UtteranceSegmenter` classes exist (`core` waits 600 ms and allows 15 s, `android` waits 700 ms and allows 30 s). Two `WhisperOnnx` classes also exist. Change the one in the generation you build.
- The Termux companion path is optional. `ConversationService.preflight` uses it only when no native model is configured.

## If you want to change something

- The refusal line: `EvidenceIndex.java` `OK_COVERAGE`, `WEAK_COVERAGE`, and `backend/evidence_adapter.py` (keep both equal; `tools/test_evidence_gate_parity.py` checks this).
- What Qwen is told: `NativeBrain.SYSTEM` and `backend/bridge.py` `SYSTEM`. They must stay identical.
- How passages are found: `Bm25.java` and `backend/frozen_bm25.py` (a Java port of a Python file, tested for parity).
- A new sealed test: `evaluation/` scripts, then `tools/run_frozen_predictions.py` or `NativeFrozenEvaluation.java`. Never reuse the exposed sets.
