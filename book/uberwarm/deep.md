# UberWarm and UberWarm2: how it really works

Written on 23 December 2026 after reading the source. Read in full: the ingress fence, the stop-list and unsubscribe files with their `api` handlers, the public router, the warm-up orchestrator, the live activation gate, the reputation lab, and the UberWarm2 seed executor (except a few imports), send capability, template, HTTPS bridge, Gmail and IMAP receiver readers, attested readers, one-shot runtime and operator tool, sovereign ramp and observer, cycle gate and cycle script, free fleet, journal, registry bridge, DNS and event-log observers, Bobwork observer, ingress reconciler and the two small callback entries. Read in part: the PostgreSQL ledger, SMTP bridge, delegated custody, donor files, the Supabase and Railway callback bundles. Not read: the migration scripts, enrolment and verify scripts, the read monitor, the database health and consent suppliers, the tests. [Back to the chapter](README.md).

## The short truth

- **It does not warm mailboxes by sending a lot of mail.** Most of it only plans, checks and records.
- **One narrow path can send.** It sends one fixed test text to a mailbox you control, after your signed approval. No server process calls it.
- **The older warm-up (`warmup-orchestrator.mjs`) cannot start anything.** It asks a vendor to warm the mailbox, and the zero-paid lock refuses those requests. The Winnr adapter answers "unsupported". The hourly job in `scheduler.mjs` has no mailbox in it, so it only reports blocked.
- **Stop requests by link or bounce are saved. Stop requests written as a reply are not.** A reply that reaches the Winnr webhook is only marked "needs review". Nothing here reads its words.

## The one-shot test, step by step

1. A batch is compiled. Only mailboxes marked as your own, consenting and ready to receive can be targets. The batch lives 45 minutes.
2. You sign one approval for one test in that batch (a secret key only the server holds).
3. `operator-tools/uberwarm2-execute-approved-once.mjs` is run by hand with the exact test id. It refuses if commercial sending is switched on. `scripts/uberwarm2-zero-paid-cycle.mjs` can call it from a timer when every setting is present.
4. Six kinds of signed evidence are read fresh (route, sender hold, DNS, consent, ready to receive, stop list).
5. The database reserves the test once. Limits: 2 a day per sender, 1 a day per test mailbox, 100 a day in total.
6. Sender and consent are checked again. A one-use permit is created, and the mail goes through Winnr's web address.
7. If the answer is unclear, the result is "uncertain" and it is never sent again.
8. Where it landed (inbox or spam) is read separately from the receiving mailbox, without changing anything.

This path does not use the normal send guard (`decideOutboundSend`). It has its own gates, listed above.

## Numbers in the reputation lab

| Rule | Value |
|---|---|
| Warm-up days before normal caps | 14 |
| Cap while evidence is missing | 5 a day (2 in evidence ramp) |
| Highest cold cap | 40 a day |
| Quarantine above | complaints 0.2%, hard bounces 3%, spam 20% |
| Quarantine below | inbox 75% |

These are advice. They do not change what the worker may send.

## Watch out

- **The ingress fence guards only the 100k outreach path and the launch evidence** (`outreach-100k-runtime-control.mjs`, `uberlaunch-runtime-evidence.mjs`). The normal `maybeSend` does not ask it.
- **Nobody creates an UberWarm unsubscribe link.** `createUberWarmUnsubscribeToken` is used only by a check script. Only the receiving side is wired.
- **"No data" can still give a cap.** With warm-up marked complete and no bounce, complaint or placement numbers at all, the lab answers 5 a day. The numbers are whatever the caller supplies.
- `compileUberWarm2Plan` sets "evidence ramp authorised" by itself, so that lock in the lab does not stop it. It still cannot send.
- With `UBERWARM_ONE_SHOT_EVIDENCE_MODE=OWNER_DELEGATED_SOURCE_CUSTODY`, one delegate signs all six kinds of evidence. That is weaker than six separate signers.
- The unsubscribe on the Railway copy answers success only when the second database also confirms.
- The database tables for the one-shot test are in `docs/migrations-pending/`. They do not install by themselves.

## If you want to change something

- Test text: `uberwarm2-seed-template.mjs`. Daily limits: `uberwarm2-pg-ledger.mjs`.
- Ramp numbers: `DEFAULT_UBERWARM_POLICY` in `uberwarm-reputation-lab.mjs`.
- Bounce and complaint handling: `uberwarm-winnr-webhook-suppression.mjs` (there is a second copy under `services/uberwarm-callback/src/`; change both).
