# Phone engine, read from the source

Date: 2026-12-26. Written by the session that built it. Tested with made-up websites only.

## One website, step by step

| State | Meaning |
|---|---|
| `new` | from the map, not read yet |
| `fine` | read, no counted problem |
| `recheck` | a possible problem; read again after one hour |
| `problem` | seen twice; waits for your tap |
| `unreadable` | closed by `robots.txt`, down, or not a normal page |

Your answer is saved as `real` or `not_real`. All of it is in `~/uberbond-engine/state.json`.

## What it counts

- a form that points to an address that does not exist;
- a call button that is written wrongly;
- business details for Google that are broken code.

It does not count a button that shows one number and dials another. In October the same button dialled different numbers in two runs, which looks like call tracking.

## Limits

- 40 websites a day and 4 in each half hour. The settings cannot go above 200 and 10. A second check counts as one more.
- One map question a day, saved before it is asked. A restart does not give another one.
- When the internet stops in the middle, the website goes back to its old state.

## The stop rule

After 40 websites, and when nothing waits for your tap: 4 or more real problems in 40 is worth selling, 2 or 3 only to agencies, fewer means stop. The rate counts, so more websites do not hide a weak result.

## Watch out

- A script on a page can still save a form with a dead address. Only the owner can be sure.
- Only some websites name their builder. The others still count for the stop rule.
- Some builders use a platform's credit. Known platforms are left out by a list in `PLATFORM`; add new ones there.
- The page answers on `127.0.0.1` only. Other apps on the phone could open it; they cannot change an answer without its secret value unless they read the page first.
- `engine.mjs` is a built file. A test fails when it is older than the code.
