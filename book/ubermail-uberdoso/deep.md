# UberMail and UberDoso: how they really work

Written on 23 December 2026 after reading the source. Read in full: the UberDoso kernel, job handler, activation, delivery policy, DNS publication and verifier contracts; the UberMail runtime, HTTP wrapper, bridge and file store; the Maildoso adapter and evidence sync; the SMTP adapter; the capacity exchange and just-in-time plan. Read in part: the agent API (long lines cut; the short method bodies not checked one by one), the foundry, `uberfleet.mjs`, the two mail cell shell scripts (names and a few lines). [Back to the chapter](README.md).

## The short truth

- **No mail server of your own exists here.** UberDoso plans one. It does not send.
- **The normal pipeline cannot send through a bought SMTP mailbox today.** With `OUTBOUND_PROVIDER=smtp-relay`, `pipeline.mjs` calls `dispatchSmtpFleetAccount` in `uberfleet.mjs`. That function first demands an authorisation package inside the message (consent, approvals, suppression list and more). `pipeline.mjs` (line 714) never adds it. So the answer is `REFUSED` with 16 reasons, before any connection. The pipeline does not know this word, treats it as an unclear result, and marks the prospect `send-uncertain`. Tested with made-up data through the whole pipeline. The existing test replaces the send function, so it does not see this. This is on top of the zero daily limit described in [Outreach](../outreach/deep.md).
- **The UberMail inbox API is switched on in the server (`/v0/…`), but it can neither send nor receive.** The server never passes a send approval, so every send answers 403. No mail server is connected. Nothing calls `ingestReceivedMessage`, so no message arrives.

## Who does what among the similar names

| Name | What it is | Used to send? |
|---|---|---|
| Gmail | the default provider | yes |
| Winnr | rented mailboxes, reached by SMTP | selectable, but refused today (see above) |
| UberSMTP adapter | the code that speaks SMTP | only by paths that bring the authorisation package |
| Postal | a mail server you run; one provider choice | only when chosen and keys exist |
| UberDoso | the plan and records for your own Postal server | no |
| UberMail | a private inbox API | no |
| Maildoso | another rented service, read and managed by API | no |
| UberReach, UberOutbound | advice (see [that chapter](../uberreach-uberoutbound/deep.md)) | no |

## What runs by itself

With autopilot on, the scheduler runs `uberdoso.reconcile` every 5 minutes. Tested with a made-up store: the first run registers two domains and two mailboxes (planned limit 15) in the audit log. Later runs create nothing and report "waiting on physical evidence", because nobody supplies the DNS values. With a Maildoso key, `maildoso.evidence.sync` runs every 15 minutes and only reads from Maildoso.

## Numbers and rules

- UberDoso topology: two owned roots, more only from the checked 28-domain list; at most 8 mailboxes per domain.
- A host must have 2 CPU cores, 4 GiB memory, 25 GiB disk, port 25 both ways, a fixed address and a matching reverse name.
- A sender is chosen only if connected, not paused, authenticated, warmed and under its limit.
- UberMail sends only for transactional, user-started or opt-in relations. It is not for cold mail.
- The SMTP adapter allows unencrypted connections only to the same machine, and needs an authorisation flag, a terms flag and a proof reference. Its probe logs in and leaves; it sends nothing.
- Paid warm-up through Maildoso is refused for every approval. Buying needs a named scope and a spend limit.
- Tests run today: 79 passed, 0 failed (`tests/uberdoso*`, `ubermail*`, `ubersmtp*`, `ubermaildoso*`).

## Watch out

- **A word in a status can be read as its opposite.** `ubermaildoso-evidence-sync.mjs` matches words inside other words. Tested: "incomplete" is read as warm-up **complete**, "inactive" as warm-up active and ready, "unverified" and "broken" as ready. A "complete" result also copies the provider's daily limit into the mailbox. Fix this before using Maildoso.
- The file store for UberMail is one JSON file, safe for one process only.
- The DNS publication code changes no DNS by itself; see [DNS, domains and fleet](../dns-domains/deep.md).

## If you want to change something

- Sending through bought mailboxes: build the authorisation package in `pipeline.mjs` for `uberfleet.mjs`, and handle `REFUSED` as a clean no-send. Do not remove the check.
- Your own server, much later: `ops/sovereign/bootstrap-uberdoso-mail-cell.sh`, then `verify-uberdoso-mail-cell.sh`. Not run here.
