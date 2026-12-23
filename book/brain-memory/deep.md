# Brain and memory, read from the source

Date read: 2026-12-23.

Files read completely: `uberbond-brain-safe.mjs`, `uberbond-brain-context.mjs`, `uberbond-memory-reconciliation.mjs`, `lifetime-context-memory.mjs`, `cognitive-event-journal.mjs`, `uberbond-cognitive-bus.mjs`, `uberbond-cognitive-adapters.mjs`, `sovereign-founder-dialogue-context.mjs`, `scripts/ubermind-hook.mjs`, `.claude/settings.json`.
Files read in part (long lines cut, or main functions only): `uberbond-brain-bootstrap.mjs`, the other `sovereign-context-*` scripts, the journal segment and layered-store modules, the graph, atlas and genome modules, `memory-truth-boundary.mjs`.
Tested on the current repository with temporary files only.

## The short truth

**Memory reaches a new AI session mainly as ordinary files that the session loads.** No program remembers a conversation.

- Claude Code loads `CLAUDE.md` by itself. That file pulls in 25 more files with `@` lines. Together with it they are about 345,000 characters, very roughly 85,000 tokens, before any work starts.
- `npm run brain` prints about 1,500 characters: a commit id, two fingerprints, several counts, and the first sentence of the current mission. It runs only if the AI runs it.
- `npm run brain` **loses the handoff lists**. `docs/CURRENT_HANDOFF.json` holds 43 completed items and 14 blockers. The brain packet shows 0, 0 and 0 next actions. The loader reads fields named `completed`, `blockers` and `nextActions` (`scripts/uberbond-brain-bootstrap.mjs`, `normalizeHandoff`, line 86), but the file now uses `completedSincePreviousCheckpoint`, `genuineBlockers` and `nextExecutor`. The context doctor reads the new names (`scripts/sovereign-context-doctor.mjs`, lines 66 to 69). Read the handoff file itself.
- The event journal is stored outside the repository, by default at `/var/lib/uberbond-control/context/events.jsonl`. In this cloud session that folder does not exist, so the journal carries nothing here.

## What happens, step by step

1. **A new Claude Code session starts.** It reads `CLAUDE.md` and the files it imports. The other instructions ("read these files", "run the brain") depend on the AI obeying.
2. **`npm run brain`.** `loadUberBondBrainFromRepository` reads `UBERBOND_BOOTSTRAP.json`, the memory index, its correction file and the handoff. It stops with an error if a declared file is missing or a status word is unknown. Then it prints the short packet. It writes nothing.
3. **On a self-hosted server.** `ops/sovereign/uberbond-authorctl` runs the context scripts. `checkpointSovereignContext` adds one line to the journal that says "this was the state at this commit". `mountSovereignContext` builds a bundle: the current state plus a few past journal events that match the mission. Test: after one checkpoint in a temporary journal, the mount returned that one event.
4. **The founder console** calls `mountFounderDialogueContext` before answering, with at most 8 past events. The founder's own words are used to search and are not saved.
5. Whether that server exists and runs was not checked.

A checkpoint line holds fingerprints and one sentence, not what was said or decided. To remember a decision, someone must add an event or edit a document.

A second path: `.claude/settings.json` runs `scripts/ubermind-hook.mjs` on every prompt and reply. It does nothing unless a folder `~/.ubermind/vault` exists and it was switched on or the prompt starts with `um:`. When on, it saves each question to a decision ledger and brings earlier outcomes back.

## Numbers and rules worth knowing

- The journal is a chain: each line holds the fingerprint of the line before, so an edit is detected. Limits: 128 MB and 1,000,000 lines.
- The sync script moves the journal to split storage at 512 entries and compacts at 2,048.
- The memory index file has 32 named programs; its correction file raises this to 36.
- The graph is a list typed into `uberbond-cognitive-graph.mjs`: 33 organs, 97 links. Routing an event only names which organs should look at it. Nothing runs.
- `memory:doctor` checked 100 count questions and refused all of them as proof of customers or money.

## Watch out

- The brain says "reconcile against live GitHub" whenever the handoff's commit id differs from the current one (line 256). A committed file cannot contain the id of its own commit, so this is effectively always (seen today).
- `compileTaskContextPacket` (the word-matching memory search in `lifetime-context-memory.mjs`) is not started by the server or worker. It searches only items the caller passes in.
- The server also has UberSocket routes that take in chat text and answer from it (`server.mjs`, around line 315). That path was not read for this page.
- Memory documents say things are preserved or built. The code checks that files exist and words are allowed, not that the statements are true.

## If you want to change something

- What every session loads: the `@` lines in `CLAUDE.md`. This is the biggest cost and the biggest lever.
- Fix the lost lists: `normalizeHandoff` in the bootstrap script.
- What the brain prints: `formatUberBondBrainPacket`, same file.
- What goes into the journal: `checkpointSovereignContext` and `compileCognitiveEvent`.
