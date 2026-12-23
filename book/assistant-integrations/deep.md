# Assistant integrations, read from the source

Read on 2026-12-23.

Read fully: `src/chatgpt-project-importer.mjs`, `.mcp.json`, `GEMINI.md`, `llms.txt`. Read in part: `scripts/uberbond-mcp.mjs`.
Tested: the tool server was asked for its tool list. It returned 8 tools. No tool was called.

## The short truth

**A new Claude Code session loads about 345 KB of text before you say anything.** `CLAUDE.md` is 23,619 bytes and it imports 25 more files with 321,280 bytes. That is roughly 80,000 tokens or more (an estimate, not measured). This is the biggest thing to fix in this chapter.

## The doors

- `CLAUDE.md` for Claude Code, `AGENTS.md` for Codex and others, `GEMINI.md` for Gemini, `llms.txt` for any tool.
- `.mcp.json` starts a small local tool server with 8 tools: state, relay rules, prepare a task, four relay actions (look, claim, keep alive, submit) and run a check.
- The relay tools work only if the relay address, password and on-switch are set.

## The ChatGPT importer

It takes an exported ChatGPT history. It keeps conversations that mention "uberbond" or belong to a chosen project. It cuts them into parts of at most 18,000 characters and 80 messages, and stores them in [Uber Socket](../uber-socket/README.md). It does not contact ChatGPT.

## Watch out

- The match is a word search in the title, project name and first 80 messages. A private conversation that mentions the word is imported too.
- A conversation with no readable text is skipped without being listed.

## What is worth keeping

The short files (`GEMINI.md`, `llms.txt`) show the right size for a pointer. `BOOK.md` first, then one chapter.

## If you want to change something

- What is always loaded: the lines that start with `@` in `CLAUDE.md`. Changing it needs the owner's yes.
