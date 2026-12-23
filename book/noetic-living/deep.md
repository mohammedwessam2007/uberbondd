# UberMind Living and Noetic, read from the source

Date read: 2026-12-22.

Files read completely: `src/ubermind-living.mjs`, `src/noetic-autocompiler.mjs`, `scripts/ubermind-living.mjs`, `scripts/ubermind-hook.mjs`, `scripts/ubermind-ask.mjs`, `scripts/ubermind-serve.mjs`, `scripts/ubermind-setup.mjs`, `scripts/ubermind-noetic.mjs`, `src/ubermind-personal-library.mjs` (first 60 lines plus the PDF reader), `.claude/settings.json`.
Files read in part: `src/ubermind-executor.mjs` (all but the last scoring lines), `src/ubermind-meaning.mjs` (the main function; the word lists were not read), `src/ubermind-vault-intelligence.mjs` (the installer and the AGENTS text), `tools/ubermind-vault-tool.mjs` (search, eval, cards), `src/thought-ocean.mjs` (header, parsers and the folder check only).
Not read: `src/ubermind-vault.mjs` (the vault builder), the Noetic browser page, the phone folder.
Tested with made-up data in a scratch folder: the ledger, the meaning reader, the folder check of the server, the drift check. The test files `ubermind-living`, `ubermind-executor` and `noetic-autocompiler` gave 24 pass, 0 fail, 2 skipped.

## The short truth

This chapter is two products with one name. The first is a small, honest decision notebook: `src/ubermind-living.mjs`, 241 lines, plain JSON, no model. It works, and its score check is correct. The second is a very large "protocol" that is pasted into Claude's context when you start a message with `um:`. It needs a vault of books and cards that is not in this repository and does not exist on this machine (`~/.ubermind` is missing). Until you build it, the hook installed in `.claude/settings.json` does nothing.

The notebook can show overconfidence. Test: 10 forecasts at 90 percent where 5 came true gave "overconfident" (confidence 0.9, hit rate 0.5, Brier 0.41). The forecast engine chapter's own ledger cannot do this. If you want a real calibration check today, use this one.

## What happens step by step

1. You type `um: should I ...` in Claude Code. The `UserPromptSubmit` hook runs `scripts/ubermind-hook.mjs prompt`.
2. It stops at once if `~/.ubermind/vault/brain.json` is missing, or if the message does not start with `um:` and the file `~/.ubermind/ACTIVE` is missing.
3. The question is read for meaning (`understandQuestion`): Arabic words, Latin-letter Arabic and English are turned into concept words. A negated feeling is removed ("I am not angry" becomes "I am not").
4. `routeQuestion` matches the question to one of 17 situations (negotiation, pricing, tax and so on). It picks cards, book topics and lenses, plus up to 6 book passages.
5. `buildProtocol` writes a long instruction with parts 0 to 6: understanding, an emotional read of each party, one block per lens, counter-lenses, founder ideas, a one-letter verdict for every lens code, and a decision.
6. The hook also creates a decision record in the ledger and asks Claude to request your own forecast.
7. When Claude finishes, the `Stop` hook runs `auditAnswer`. If the answer fails, it blocks the reply and asks for a repair, at most 2 times (`MAX_REVISIONS`, hook line 27).
8. 21 days later the next `um:` message (once a day) asks you what happened. You record it with `outcome`.

## Numbers and rules worth knowing

- Follow-up after 21 days (`FOLLOW_UP_DAYS`). Results allowed: better, as-expected, worse, unknown.
- Your forecast confidence is clamped to 0.34 to 1. A forecast of 10 percent became 0.34. You cannot set a forecast after the outcome is recorded (tested, refused with a clear message).
- Lens "lift" comes from the lenses you say helped or misled you. In a test with 10 decisions where 5 turned out worse, lens C01 still showed lift +0.83, because I marked it as helpful every time. It is your opinion, not a measured effect.
- The imported chat notes: shorter than 40 characters are dropped; duplicates are found after lowercase and spaces are removed (a test of "aaa..." and "AAA..." gave 1 added, 1 duplicate).
- `assessRealityDrift` needs at least 20 recent outcomes, then calls drift on any drop in accuracy at all. A drop of 0.0001 gave "decompile".
- `proposeCognitiveCompilation` demands accuracy exactly 1, calibration error exactly 0, 3 stable windows, 100 outcomes and a certificate from another module. With none given, it listed 7 reasons and said keep the frontier tier.
- Only two programs call `executeSemanticProgram`: `src/system-one-routing-shadow.mjs` and `scripts/uberlit-jev-shadow-canary.mjs`. Its `SHADOW` mode needs an adapter you provide.

## Watch out

- The ledger is not encrypted. `scripts/ubermind-living.mjs:30` puts it in `~/.ubermind/living.json` as readable JSON, with your questions and notes. Alter Ego encrypts its file; this does not. Unreadable files are renamed, not deleted.
- `scripts/ubermind-serve.mjs:22`: the phone server binds to every network address by default (`0.0.0.0`). Anyone on the same Wi-Fi can read the whole vault folder, with no code. Only the ledger sync needs the 6-digit code, which locks after 5 wrong tries. Use `--local` unless you need the phone. The personal books folder is marked "do not share" (`ubermind-personal-library.mjs`), and it sits in that vault.
- The audit checks form, not truth: headings, word counts, overlap with other blocks, whether a quoted passage exists in the library. A confident, well-shaped answer can pass and still be wrong.
- `ubermind-ask.mjs` runs `claude`, `codex` or `gemini` on your own logins, one after another if one fails. It never switches accounts. It sets `UBERMIND_HOOK_OFF=1` so the hook does not add a second protocol.
- Arabic support is real for Arabic script. My one Latin-letter test ("ana msh 3ayez a3mel el deal") found no concepts, so do not rely on it for Arabizi before you test your own sentences.
- `pdfToText` needs the `pdftotext` program; EPUB needs `unzip`. Scanned PDFs are skipped as too short.
- In the path check of `scripts/ubermind-serve.mjs`, `resolveSafe` refused `../` and `%2e%2e` in my test. It does not look at symbolic links.

## If you want to change something

For the notebook, edit `src/ubermind-living.mjs` and run `tests/ubermind-living.test.mjs`. For the long protocol, change `src/ubermind-executor.mjs` and keep `auditAnswer` in step, since the audit is built from the same text. If you want the notebook private, move `LEDGER_PATH` to an encrypted store and keep the hook failing quietly. Change the server default to `--local` first. That is one line and costs nothing.
