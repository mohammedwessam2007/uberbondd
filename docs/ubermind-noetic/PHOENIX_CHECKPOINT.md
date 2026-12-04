# PHOENIX recovery checkpoint: UberMind Noetic Singularity

- Checkpoint: PHX-NOETIC-2026-12-04
- Branch: `ccr-958f3bc2-b1awpo` (mohammedwessam2007/uberbondd)
- Truth class: implemented and locally verified (headless); not deployed, not published.

## Source-backed state
- Vault compiler emits work-scoped passage IDs (106,842 unique / 106,842) plus `15 Validation/passage-id-migration.tsv`.
- Noetic app: `public/noetic/` (index.html, noetic.css, noetic.js), compiler `src/ubermind-noetic-build.mjs`, builder `scripts/ubermind-noetic.mjs`, tests `tests/ubermind-noetic.test.mjs` (7/7).
- Meaning layer: layered Arabic stems, negation masking, Arabizi sense tie-break; the understanding benchmark floor is enforced in `tests/ubermind-meaning.test.mjs`.
- Hook: `needsProtocol` gate. Executor: compact lens catalogue (protocol −25%).
- Counts preserved: 52 cards · 890 ideas (#0625 ≠ #0683) · 81 Greene · 50 EQ · 6 Ω46 · 109 works · 105,657 passages · 4,930 links.

## Living loop (2026-12-04, second commit)
- `src/ubermind-living.mjs`: pure ledger (decisions, answers, outcomes, notes, learned lift, history, merge, brief), shared by Node and the page.
- Hook records decisions and audits, injects YOUR HISTORY and a once-a-day follow-up; `scripts/ubermind-living.mjs` CLI; skill `.claude/skills/ubermind-living`.
- `scripts/ubermind-ask.mjs`: answers through the founder's subscriptions (Claude Code, Codex/ChatGPT, Gemini CLI) with fallback, audit, one repair round and recording.
- Noetic Living mode (brief, journal, outcome form, notes as points, learned, sync, optional API); subscription copy-and-paste buttons in Reason; PWA (manifest, service worker, icons) plus `scripts/ubermind-serve.mjs`.
- Tests: `tests/ubermind-living.test.mjs` 11/11, including the end-to-end hook loop and fallback via stand-in CLIs.

## Gap closure (2026-12-04, third commit)
- `src/chat-export-parsers.mjs`: browser-safe ChatGPT/Claude/notes parsers (the Thought Ocean re-exports them with SHA-256 ids, unchanged). `importThoughts` turns your own messages into dated, deduped, linked notes (CLI `import-chats`, page Notes → Import).
- Forecasts: `setExpectation` / `calibration` (Brier, verdict after 5). Recorded by CLI `expect`, the page's decision view, or the hook's one-line prompt; shown in brief, Learned and YOUR HISTORY.
- `scripts/ubermind-setup.mjs` (one command and a checklist); `ubermind-serve.mjs` pairing-code LAN ledger merge (same-origin, locks after 5 wrong codes, `--no-sync`); Living onboarding card; Control → Measure this device.
- Fixed: `ubermind-living.mjs ask` deadlocked on a circular import (top-level await).
- Tests: `tests/ubermind-living-gaps.test.mjs` 6/6. Browser: `gaps-flow` desktop and mobile, with 0 errors apart from the deliberate wrong-code 403 and 0 off-device requests.

## Not in git (by rule)
The corpus, the vault and the release zip live outside the repository. The release zip carries the vault, the previous version, screenshots, the demo video, verification JSON and the preservation manifest.

## Resume instructions for a new session
1. Refresh the branch and run `UBERMIND_PACK=<pack> UBERMIND_VAULT=<vault> node --test tests/ubermind-noetic.test.mjs tests/ubermind-meaning.test.mjs tests/ubermind-executor.test.mjs`.
2. Rebuild with `node scripts/ubermind-vault.mjs build --pack <pack> --out <vault> --replace`.
3. Read KNOWN_LIMITATIONS and QUALITY_RUBRIC. The next highest-value work:
   - measure on the founder's real GPU and phone;
   - add a screen-reader navigation path;
   - build a labelled false-positive set before touching the auditor.

## CHAT_ONLY facts not recovered
None material. The mission text is in the session transcript, and its requirements are mapped in VERIFICATION_AND_PERFORMANCE and QUALITY_RUBRIC.
