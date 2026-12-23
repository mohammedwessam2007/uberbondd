# Agency leak scanner: how it really works

Written on 22 December 2026 after reading the source. Read in full: `scripts/agency-leak-scan.mjs` and `scripts/agency-leak-send.py`. Tested with made-up pages and a made-up probe: the page finders, the home-service test, `scanAgency` end to end, and `draftEmail`. Not tested: the real network, the real probe, sending mail. [Back to the chapter](README.md).

## The short truth

**This is two separate programs, and the second one sends mail on a path that has none of the app's send rules.** The scanner (`agency-leak-scan.mjs`) only reads and writes files. The sender (`agency-leak-send.py`) is a stand-alone Python script that logs in to any SMTP mailbox and sends. It does not use `send-safety.mjs`, the deliverability guard, the launch phases, the domain warm-up check, or the app's stop list. It has its own, smaller rules (below). Its stop list is a text file, `suppression.txt`, inside the output folder, and nothing in the repository writes to that file. You must put addresses there by hand.

## What happens, step by step

1. You give `scanAgency` the home page of a marketing agency.
2. `politeFetcher` reads robots.txt of each site first (a missing robots file means allowed; an error or a 5xx means closed), then waits one second before each page. It follows at most five redirects and checks each address is public.
3. `companyInboxes` looks for an email address printed on the agency's own pages and asks `classifyRecipientInbox` (prospecting chapter) if it is a generic company inbox such as info@ or hello@. Personal-looking addresses are skipped. In my test the address of a named person was skipped and `info@` was chosen. If the home page has none, up to two contact pages are tried. No inbox means `NO_PUBLISHED_COMPANY_INBOX` and the agency is dropped.
4. `portfolioPages` picks up to three pages of the agency whose address or link text says portfolio, our work, clients, case study, projects, showcase, examples, results or success. `projectPages` goes one level deeper, up to ten pages. `externalSites` collects links to other hosts, ignoring social sites, Google, review sites and similar.
5. Up to 12 candidate sites are fetched. A site is a "client" if its title or the first 4,000 characters of text match a word list: hvac, heating, cooling, furnace, plumbing, drain, sewer, water heater, electrician, roofing, garage door, pest control, septic, insulation, gutter. At most 4 clients are kept.
6. Each client is probed with `probeInquiryPath` (4 pages). Only three defect codes are kept: a form that posts to a host that does not exist, invalid JSON-LD, and a broken phone link. They must be assertable (see the inquiry chapter).
7. The client is probed a second time. A defect counts only if the same code and the same defect identity appear again. The first client with at least one repeated defect ends the search ("one solid defect is enough").
8. The agency becomes `SEND_CANDIDATE`. Otherwise `DO_NOT_SEND` with a reason: bad URL, unreadable site, no inbox, no client sites, or no verified defect.
9. `writeOutputs` writes `review.csv`, one draft text per candidate, one evidence file, and `scan.jsonl`. The CSV has an empty `approve` column.

## The message

`draftEmail` gives a fixed 60-word text: a greeting to "the {agency} team", one sentence saying what is broken on the client's host, an offer of a written proof with a 30-second check, and "Want me to send it?". The subject is "{client host} contact issue". The agency name is the first part of the home page title before a dash or bar, cut to 60 characters, so a title like "Home | Bright Web" would give the name "Home". Not tested on real sites.

## The sender

`agency-leak-send.py` sends only rows with `status == SEND_CANDIDATE` and `approve == SEND`, typed by hand in the CSV. By default it is a dry run; `--send` is needed for a real send. Rules in the code:

- 10 messages a day per mailbox by default, 15 at most. 20 a run by default, 30 at most.
- 90 to 240 seconds of random pause between messages.
- An address already in `sent-log.jsonl` as SENT, or in `suppression.txt`, is skipped. Matching is exact text in lower case.
- Each message gets a footer with the sender's postal address and "Reply stop and I won't email you again". The Python program does not read replies. A "stop" answer must be copied into `suppression.txt` by a person.
- It stops at the first login failure. Any other error is logged as FAILED and the run continues.

## Watch out

- **A FAILED send can be sent twice.** A timeout after the mail server has accepted the message is logged as FAILED, and only SENT rows block a later send (`already` is built from SENT only). Reasoned from the code, not tested.
- **The home-service word list is loose.** A "rooftop bar" page and a page that says "we drain your budget" both pass (tested). A person must still read the review file.
- **The page size limit comes late.** `politeFetcher` reads the whole response and then cuts it to 2 MB, so a huge page is still downloaded.
- **Two separate send rule sets exist.** The outreach chapter's finding that a bought mailbox cannot send applies to the app pipeline only. This script can send from any mailbox you put in its config file. The owner approves each row, but no other gate checks the domain or the legal basis.
- The scan uses the plain probe without the browser witness, so a phone button that call-tracking scripts rewrite is not checked in a browser. Only the three listed defect types are used, and none of them depends on that.
- A "second witness" here is the same probe run again. See the inquiry chapter.

## If you want to change something

- Which defects count: `PITCHABLE_CODES` at the top of the scan file.
- Who counts as a client: `HOME_SERVICE` and `NOT_CLIENT`.
- The wording of the message: `PLAIN` and `draftEmail`.
- The send limits: `HARD_PER_MAILBOX` and `HARD_PER_RUN` in the Python file, and the config file in your home folder.
