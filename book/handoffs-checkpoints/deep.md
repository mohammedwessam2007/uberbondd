# Handoffs and checkpoints, read from the source

Read on 2026-12-23.

Read in part: the dates and first lines of the three "current" files, and the top of `scripts/pr-reconcile.mjs`. The dated handoffs were not read; see [papers-1.md](papers-1.md) for one line about each.
Tested: nothing.

## The short truth

**Three files are called "current", and they give three different dates.** None is current today.

| File | Its own date |
|---|---|
| `docs/memory/UBERBOND_CHECKPOINT_CURRENT.md` | points to a checkpoint of 2026-09-04 |
| `docs/CURRENT_HANDOFF.json` | 2026-09-29, with a later block of 2026-10-23 added |
| `docs/CURRENT_SYSTEM_STATE.md` | reconciled 2026-10-24 |

So an assistant that trusts the first one it meets starts weeks or months in the past. Read the newest merged commits first.

## The one tool

`scripts/pr-reconcile.mjs` tries to merge each open pull request into main in a throwaway copy. It says whether a conflict is mechanical (both sides added lines in one place) or real (the sides disagree, and a person must choose). It never pushes. It asks GitHub, so it needs the network. It was not run.

## Watch out

- Dated files describe their own day. Do not take a blocker from an old one without checking it.
- Older handoffs name open pull requests that may be merged or closed since.

## What is worth keeping

The handoff shape: what was finished, what was proved, what blocks, what is next. And the split between mechanical and real conflicts.

## If you want to change something

- Make one "current" file and turn the other two into pointers to it.
