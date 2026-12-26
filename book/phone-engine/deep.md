# Phone engine, read from the source

Date: 2026-12-26. Written by the session that built it. The contracts were tested with the real service, the websites with made-up pages.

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
- One map question a day, or one in three hours after a busy answer. The time is saved before it asks, so a restart does not give another one.
- When the internet stops in the middle, the website goes back to its old state.

## Contracts

- Source: the search service of TED, without a key. Its notices may be reused, also commercially.
- "Won 13" counts notices among the newest 100 of that type and country in three years. The real number can be higher.
- The closing day is the earliest day of all lots.
- A company is called small only when TED gives exactly one size for each name.
- It does not read the tender documents. `bidTask` hands them to an assistant, because a bid needs the company's own facts.

## The ideas behind it, and what became of them

On 26 December Mohamed brought eight ideas from Gemini and asked for them to be made real.

| Idea | Here now | Next, or changed |
|---|---|---|
| Tender sniper | yes, for Europe | add other countries when a first bid is sold |
| Compliance scanner | mail records and four page checks, with fixes | it states what is missing, never a threat of a lawsuit or "your mail goes to spam" |
| Live upgraded copy | the ready fix | no copy of a brand on another address: it looks like a fake site |
| Public score list | private results for each builder | a public report without names after 40 websites |
| Industry data graph | who built which website | grows by itself; publish only after a check of the map licence |
| Tool for AI agents | no | wrap the checker when people already use it |
| Mystery shopper | only passive reading | no fake customers, forms or calls: it wastes the time of real staff and breaks platform rules |
| Selling ready buyers | no | needs real consent of each buyer; the last to try |

## The stop rule

After 40 websites, and when nothing waits for your tap: 4 or more real problems in 40 is worth selling, 2 or 3 only to agencies, fewer means stop. The rate counts, so more websites do not hide a weak result.

## Watch out

- A script on a page can still save a form with a dead address. Only the owner can be sure.
- Only some websites name their builder. The others still count for the stop rule.
- Some builders use a platform's credit. Known platforms are left out by a list in `PLATFORM`; add new ones there.
- The page answers on `127.0.0.1` only. Other apps on the phone could open it; they cannot change an answer without its secret value unless they read the page first.
- `engine.mjs` is a built file. A test fails when it is older than the code.
