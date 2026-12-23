# PHOENIX, read from the source

Read on 2026-12-23.

Read completely: the continuity capsule, the owner vault and its server routes, the runtime doctor, the context modules, the context fabric, the MCP connector and its command bridge, the native CLI check, the Neon zip check, the pull-request overlap tool and the ten-wave files. Read partly: `public/phoenix.js`. Not read: the sovereign context command scripts that use the context modules.
Tests: the 13 PHOENIX test files passed (109 tests). Tried with made-up data.

## The short truth

**PHOENIX does not capture a chat.** It cannot. It keeps the notes that you type, and it can prove they were not changed. A new chat gets them only if you carry the file or the text to it yourself.

## Three separate things share this name

1. **The notes page** (`/phoenix.html`), the part a person uses.
2. **A second capsule format** for the command line (`phoenix-capsule-doctor`).
3. **A research library and a tool connector** (MCP), which are about capabilities, not about memory.

The first two use **different formats**. The command tool cannot open a file exported by the page, and the server vault does not accept a command-line capsule.

## Carrying a project to a new chat

1. On the page, you write short notes: a kind (decision, test, blocker and so on), the text and where it came from. At most 120 notes.
2. You export a file, or press save. Save stores it in the app database, for the owner only (`/api/phoenix/capsules`).
3. You attach the file or paste the rescue message into the new chat.
4. The new chat reads it. Nothing sends it there by itself.

The server can list and return saved notes. I found no code that loads them into a new session.

## The command-line capsule

It records events with a truth level, and refuses dishonest pairs: a "tested" claim must point to a run log, "deployed" to a running system. It refuses text that looks like a password or key. `reconcile` compares what the new chat says it recovered with the list.

**That answer is the chat's own word.** In a test, repeating the identifiers was enough to get `CAPSULE_RECOVERED_SOURCES_REPORTED_CHECKED`, when the notes had only chat sources and there was nothing to check. The file also says that its hash shows integrity, not who wrote it.

## The context modules

They build a sealed "brain state" (goal, current work, blockers, rules) from the repository, then cut a small slice of it for one worker and one task. If the source commit or memory has changed, the state is called stale. A journal keeps events, and a privacy view can hide some of them. Only command scripts and a few worker modules use this. It is a working design for machine workers, not for your chat window.

## The connector and the research library

- The MCP server offers 8 tools. One of them runs any of 15 local functions that change nothing outside. It is not listed in `.mcp.json`, so a session does not start with it.
- "Waves 3 to 10" are 1,560 written ideas and 243 repository addresses. The code labels them research only: not installed, licences not checked. Waves 1 and 2 are reported as not recovered.

## Watch out

- `reconcile` says nothing about truth. Check main and the sources yourself.
- Saved notes are plain text in the database unless the database provider encrypts it (the vault says this).
- The page and the server pin the 890-idea corpus by one hash. A changed corpus makes old files fail.

## If you want to make it useful

- Keep one short handoff file in the repository that every session updates. It does what PHOENIX aims at with less work.
- If you keep the page, give it one format shared with the command tool, and have the session start by reading the latest saved notes.
