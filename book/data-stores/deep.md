# The database: the deep page

Written after reading `src/store.mjs`, `src/queue.mjs`, `src/durable-scheduler-occurrence.mjs`, the import, backup and cleanup code, and the heads of the 23 migrations. Lines marked **measured** come from a run on throwaway data.

## Two stores, one set of functions

`createStore` answers one of two objects with the same functions:

- **`JsonStore`**: one file, `data/db.json`. Good for your own machine and for tests. It writes the whole file on every change. Changes wait in a line, and a failed change is undone.
- **`PostgresStore`**: for real use. Every record is saved twice in its row: as one JSON value called `data`, and as normal columns for the fields that are searched. The code reads `data`; the columns are for filters and for rules such as "only one per address".

There are 32 collections. The important ones: `prospects`, `campaigns`, `jobs`, `messages`, `replies`, `suppressions` (the stop list), `accounts` (mailboxes, encrypted), `outboundReservations` (who was already written to), `senderHealth`, `leads`, `orders`, `revenueEvents`, `auditLog`.

A wrong collection name or filter is an error in both stores. That matters: an empty answer from the stop list would read as "nobody is on it".

## The queue

1. `enqueue` saves a job. Two words stop duplicates: `dedupeKey` (never twice) and `singletonKey` (not while one is waiting or running). A duplicate gets the first job back.
2. `runOnce` looks once a second, takes at most two jobs, and marks them with its name. On Postgres two workers can never take the same one.
3. While a job runs, the worker reports every 15 seconds that it still lives. If another worker took the job over, the running one is told to stop.
4. A failed job is tried again after 30 seconds, then 60, 120 and so on, at most one hour apart. After the last try it goes to the **dead letters**.
5. A job may run 15 minutes. After that nobody knows what it did, so it is not repeated by itself.

**The safety idea:** a job that can touch the outside world is saved with `recoveryPolicy: 'reconcile'`. It gets one try. After a crash it is parked until someone hands in a receipt that proves nothing was sent (`validateQueueReconciliationReceipt`). This is how the system avoids writing to the same person twice.

`reconcileScheduledOccurrence` keeps the timetable. It cuts time into blocks, saves the last block it did, and after a break catches up on two blocks at most.

## Sending a message, in the database

`reserveOutboundSend` runs in one transaction with a lock per mailbox. It refuses when sending is paused, the mailbox is paused, the same message was reserved before, the day or hour limit is reached, or the gap is too short. Only then does it write the reservation. `recordOutboundEvent` counts bounces, complaints and failures, and pauses the mailbox at 2, 1 and 3.

## What is wrong

- **The worker reads the whole job table every second.** `quarantineUncertainStaleJobs` (`src/queue.mjs`) lists all jobs, finished ones too, before each look. **Measured** on a real Postgres: 4 ms with an empty table, about 80 ms with 3,600 finished jobs, about 190 ms with 14,400. With autopilot on, 14,400 jobs is four hours. After a day a look would take more than a second (my estimate from those numbers). Ask only for active jobs, and delete old ones.
- **Finished jobs and log lines are never deleted.** The weekly cleanup removes only old public evidence and used-up staged content, and only when `MAINTENANCE_ENABLED` is `true` on Vercel.
- **A damaged `db.json` is replaced by an empty one.** `JsonStore.init` treats unreadable text like a missing file and saves an empty database over it. **Measured**: one missing end of the file, and the stop list went from 1 to 0 with no copy left. Only the file version has this; Postgres does not.
- **`npm run seed` overwrites `db.json`** with one demo campaign and does not ask. **Measured.** Use it only in an empty folder.
- **Moving from file to Postgres loses half of the collections.** `src/json-import.mjs` copies 16 of 32. Left behind without a word in the report: `outboundReservations`, `senderHealth`, `outboundEvents`, lead lists, signals and others. **Measured.** After such a move the system no longer knows whom it already wrote to by that record, and a paused mailbox is no longer paused.
- The connection to Postgres is encrypted but does not check the server's certificate (`rejectUnauthorized: false`).

## The migrations

`init` applies each file in `migrations/` once, in name order, under a lock.

| Files | What they add |
|---|---|
| 001 to 004 | all base tables, the queue, stored pictures, reservations and mailbox health |
| 005 to 011 | the OMNIA V9 proof and approval tables |
| 100 to 106 | evidence cache, prepared content, payment inbox, contact guard, Postal events, lead collections |
| 20261004 | a missing column in `outbound_events`; without it, writing down a sent message failed |
| 20261005, 20261006 | not structure but data: your permission to show the postal address in mail, and one decision about one prospect |
| 20261008, 20261019 | the PHOENIX vault, Winnr bounce and complaint messages |

On a fresh database the two data migrations change no records; the first also adds a rule that keeps your permission when the address is saved again.

## Backup

`npm run` has no backup command that keeps a copy. `scripts/postgres-backup-restore-rehearsal.mjs` is a rehearsal: it dumps the database, restores it into a second one, compares both, tries a write, and then deletes the dump and the copy. It proves that a backup would work. It leaves you without one. Render's own backups are the real safety net; check that they are on.

## If you change something here

- Change both stores, and add the column to `MAP` and to a new migration. Never edit an old migration.
- Run `node scripts/with-real-postgres.mjs npm run test:postgres-real`. It starts a throwaway Postgres; no server is needed.
- `scripts/run-real-postgres-tests.mjs` gives each test file its own database, because the tests clean up broadly and would take each other's rows.

## Not read for this page

The bodies of the OMNIA migrations 005 to 011 (see [OMNIA](../omnia/README.md)) and most smoke scripts.
