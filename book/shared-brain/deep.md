# Shared brain, read from the source

Date: 2026-12-23. Read completely: `src/shared-brain.mjs`, `scripts/shared-brain.mjs`, `src/chatgpt-project-importer.mjs`, `src/uber-socket-shared-content-fabric.mjs`. Tested with made-up data only.

## What is in the folder

| File | What it holds |
|---|---|
| `BRAIN.md` | the rules for assistants |
| `NOW.md` | where the work stands; made by the program |
| `CHATS.md`, `TASKS.md` | lists; made by the program |
| `chats/` | one readable file for each chat |
| `notes/` | one small file for each note |
| `tasks/` | one small file for each task, with its answer |

Do not edit the three made pages. Every command writes them again.

## Adding chats

1. A zip is opened and only `conversations.json` (or `conversations-000.json` and so on) is read.
2. Both formats are understood. ChatGPT stores a tree with every answer you regenerated; only the branch you ended on is kept. Claude stores a plain list.
3. Tool and system lines are dropped.
4. Anything shaped like a password or key becomes `[REDACTED]`. The same list of shapes protects the rest of the repository.
5. A chat that is already there is updated. An older export never replaces a newer copy.

## Searching

Every message is compared with your words. Rare words count more than common ones. A result has at least one of your words, so "Nothing found" really means that.

Arabic is folded first: vowel marks are dropped, أ إ آ count as ا, ة as ه, ى as ي, and "ال" at the start is ignored. So المكتبة finds مكتبه. It does not know word families: "كتب" does not find "مكتبة".

## Tasks

A task is for one name, or for `any`. The one who takes it holds it for two hours. An answered task cannot be changed. The holder is only a name in a file, so this keeps order between helpers you trust; it is not a lock against a stranger.

## Limits

- 2,000 chats with 60,000 messages: about 2.5 seconds to add, 4 seconds to search (measured here).
- The rule for keys knows many shapes, not all. A normal word used as a password stays in.
- Names, health and other private talk are kept as they are. That is why the folder must be private.
- Two assistants that change the folder in two places must join their copies with git. Notes and tasks are separate files, so this is rarely a clash.

## Not included on purpose

- Nothing loads the page at the start of a session. That needs a change in the Claude settings, which is the owner's choice.
- Nothing copies the folder to the internet.
