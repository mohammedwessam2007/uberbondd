# Phone engine, read from the source

Date: 2026-12-26. Written by the session that built it. Contracts, plugins and market prices were tested with the real services, websites with made-up pages and three public ones.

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
- business details for Google that are broken code;
- a booking link whose page answers "not found";
- a WhatsApp link with an impossible number.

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

On 26 December Mohamed brought four sets of ideas from Gemini and asked for them to be made real.

| Idea | Here now | What was changed, and why |
|---|---|---|
| Tender sniper | contracts, checklist, earlier winners, contracts that end soon | earlier winners instead of guesses; no claim that a bid is "80% written" |
| Compliance scanner | mail records and four page checks, with fixes | it states what is missing, never a threat |
| Live upgraded copy | proof page with an example form and answers from the own website | no copy of a brand: it looks like a fake website |
| Public score list | report without names after 40 websites, and a badge for those who passed | nobody is shamed in public |
| Industry data graph | the map of awards, and `export` | public contracts, because their reuse is allowed |
| Tool for AI agents, paid oracle | `mcp`, `/mcp`, free calls and paid keys | payment is arranged by hand until someone pays |
| Mystery shopper | the film: it opens, looks and scrolls | no fake customers, forms or calls |
| Selling ready buyers | request page with a clear yes, three businesses at most, deleted after 30 days | nobody is collected without knowing |
| Leak factory | all five parts, on the phone | Chromium and FFmpeg from Termux instead of six paid or online services; a person presses send |
| Neglected plugins | the radar for WordPress, and a message to the owner | WordPress has an official list; other shops have none |
| Council and zoning news | the land radar | Chicago, Austin, Seattle, San Francisco and Calgary publish decisions as open data, so no video is needed. Names of persons are dropped. Others sell this for many cities, so a client must want these cities |
| Prediction markets | the study | reads prices only; measured no gap; it has no way to trade |

## Who may get an email

`mail-rules.mjs` knows 30 countries. The page hides a message where companies must agree first, such as Germany and Italy, and the contract search looks only at countries where a first message can be allowed. Change that with `openCountriesOnly` or `tenderCountries`. American messages need `postalAddress`. The table follows one dated comparison and was not checked against the laws, so it can only say no with some trust, never yes.

## The film

`phone-browser.mjs` speaks to Chromium directly. Each visit uses an empty profile that is deleted. It blocks the calls that count visitors and addresses inside the home network. It marks the form or link in red, and `leak-video.mjs` puts the words on a strip above the picture, so nothing of the page is hidden. The time to load is measured but never used as a problem, because it depends on your own connection.

## Two servers

| Address | Who | What |
|---|---|---|
| `127.0.0.1:8787` | only you | everything |
| `127.0.0.1:8788`, with `share` | the public, through a tunnel | proof pages with a secret address, film, report, badge, request form, tool |

The public one can only show a proof that you marked Real. It counts openings, and the page says so.

## A mistake to remember

The first market study "found" 67,000 dollars without risk. A market for "December 31" closes on January 1 in universal time, so the program put it a year too late and compared the dates in the wrong order. Now the words and the closing time must agree. When a program finds free money, look for the mistake first.

## The stop rule

After 40 websites, and when nothing waits for your tap: 4 or more real problems in 40 is worth selling, 2 or 3 only to agencies, fewer means stop. The rate counts, so more websites do not hide a weak result.

## Watch out

- A script on a page can still save a form with a dead address. Only the owner can be sure.
- Only some websites name their builder. The others still count for the stop rule.
- Some builders use a platform's credit. Known platforms are left out by a list in `PLATFORM`; add new ones there.
- The page answers on `127.0.0.1` only. Other apps on the phone could open it; they cannot change an answer without its secret value unless they read the page first.
- Large companies and add-ons that change your search page are left out of the plugin list by name. New names will slip through, so check the owner.
- `engine.mjs` is a built file. A test fails when it is older than the code.
