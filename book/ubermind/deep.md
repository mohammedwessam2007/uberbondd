# UberMind, read from the source

Read on 2026-12-23.

Read completely: `scripts/ubermind-hook.mjs`, `ubermind-mcp-server.mjs`, `ubermind-setup.mjs`, `ubermind-ai-pack.mjs`, `src/ubermind-living.mjs`, `ubermind-exact-source-work.mjs`, the knowledge-archive builder and verifier, and the small route doctors.
Read in part (long lines cut): `src/ubermind-executor.mjs`, `scripts/ubermind-vault.mjs`, the UberMind blocks of `worker.mjs`, and the cost and cognitive-exchange modules.
Not read: `src/ubermind-vault.mjs`, `ubermind-meaning.mjs`, `ubermind-brain-visuals.mjs`, `ubermind-eq.mjs`, and the constitution texts.

## The short truth

**UberMind does not call a model to think, and on a fresh computer it does nothing to a question.** It is four different things under one name:

1. **Text that assistants are told to obey.** `CLAUDE.md` loads long instruction files into each Claude Code session. Nothing checks that a chat follows them.
2. **A Claude Code hook.** `.claude/settings.json` runs `scripts/ubermind-hook.mjs` on every message and at every stop. It stays silent unless a "vault" exists at `~/.ubermind/vault` and either the file `~/.ubermind/ACTIVE` exists or the message starts with `um:`. Tested with an empty home folder: a `um:` message printed nothing.
3. **Planning and cost calculators.** Most `src/ubermind-*.mjs` files add up numbers that the caller supplies.
4. **Small monitors in the running worker.** They count and check. They do not answer anybody.

## Which version is live

For the hook, the live one is the code: executor version 2 (`src/ubermind-executor.mjs`) with the living ledger (a file of your decisions and what happened). For the written rules, several constitutions (V4 to V10) and Omega cards are in the repository together. `CLAUDE.md` calls V10 the current one for ChatGPT Projects, and still loads V4, V5 and the Ω cards. Which text you pasted into ChatGPT cannot be seen from here.

## What happens when it is on

The corpus (the books and ideas) is not in the repository as a vault. `scripts/build-ubermind-knowledge-archives.py` makes four ZIP packs, and downloads public-domain books from Project Gutenberg. `scripts/ubermind-vault.mjs build` turns an unzipped pack into the vault, outside the repository. Then, for one message:

1. `routeQuestion` finds up to three "situations" by matching words (Negotiation, Pricing, Crisis and so on). "Should I lower my price because a competitor undercut me" gave Competition and Pricing.
2. It picks "lenses" (idea cards, book topics, feeling lenses) and library passages.
3. `buildProtocol` writes a long answer contract: understanding, feelings of each side, one block per lens, the opposite side, founder ideas, a one-letter verdict for every lens, and a decision.
4. The assistant you already pay for answers.
5. At the stop, `auditAnswer` checks the answer. If it fails, the hook blocks the stop and asks for a new version, at most two times.

The audit checks **form, not truth**. It looks for headings, word counts, repeated text, words from your question, and whether each quotation really is in the library. It cannot know whether the advice is good.

## The same thing from a phone

`scripts/ubermind-mcp-server.mjs` is a connector with ten tools (route, audit, search, record outcome and others). It needs a secret of at least 24 characters, which sits in the web address. It is not started by the server or worker. `scripts/ubermind-ai-pack.mjs` instead writes files to upload into a Claude or ChatGPT project. There nothing audits the answers.

## What the worker does with it

- At start: reads seven fixed JSON files, re-reads each value by its path, and saves a receipt. This proves only that a file says what it says.
- Every 6 hours: reads 12 fixed issues of this repository from GitHub and saves their hashes (digital fingerprints). It uses `GITHUB_TOKEN` if present.
- Every hour: reconciles stored task counts and re-checks the 890 idea files.

None of these calls a model or spends money.

## Numbers and rules worth knowing

- A follow-up is due after 21 days.
- A lens gets full weight only after 5 recorded outcomes (`learnedLenses`).
- Your own forecasts are scored with the Brier score (0 is perfect, 0.25 is guessing). Fewer than 5 scored gives "too few".
- A lens block needs at least 25 words. Two blocks that share 45% of their three-word groups count as copies.

## Watch out

- The learning needs outcomes that you record. No outcomes, no learning. The ledger is a private file on one machine.
- Startup size tests fail on main (checked here: the W28 and W30 bootstrap tests). The always-loaded instructions grew past their own limits.
- Some vault tests are skipped without a corpus pack, so the full route was not tested here.
- `scripts/ubermind-w41-proof-route-doctor.mjs` uses invented quality receipts on purpose. Its output says so. Do not read it as a measured saving.
- The idea that lenses make answers better is not proven. `scripts/ubermind-eval.mjs` exists to measure it; no result was found or looked for in detail.

## If you want to change something

- When the hook speaks: `scripts/ubermind-hook.mjs` (`needsProtocol`).
- Which situation gets which lens: `SITUATIONS` in `src/ubermind-executor.mjs`.
- What the audit demands: `auditAnswer` in the same file.
- The phone connector: `scripts/ubermind-mcp-server.mjs`.
- What every Claude session must read: the `@` lines in `CLAUDE.md`.
