# Prometheus: a closer look

Date read: 2026-12-23. All ten module files of this chapter were read completely (import lines were skipped on screen). The job handlers and scheduler were read only where they touch these modules. The tests and papers were not read.

## The short truth

Prometheus collects nothing by itself. It has no program that reads news, websites or prices. A caller must give it each signal.

Two links that look connected are not.

1. A signal does not change the ranking. The reconciliation step turns signals into a business description, then ranks the fixed catalog. The new description is not in that ranking. In a test, two different made-up ideas produced the same top three, and the idea was not among the results.
2. The founder report counts log entries named `market_signal`. The registry writes `market_signal_ingest`. In a test, one signal was saved and the report still said no market signals were observed.

## What happens, step by step

1. A signal is checked: source kind, subject, type, date and evidence class. A "verified fact" needs an address. A test example may not carry one.
2. The registry rejects duplicates and marks signals older than 30 days. It keeps a fingerprint of the content, not the content.
3. Signals become a description of a possible business. Its evidence class is the weakest among them. Unknown fields stay empty.
4. The economic spine can join a signal, an idea and a prospect into an offer draft and a test plan. It is "prepared" only with buyer-level evidence, enough data and an approved campaign.
5. Outcome receipts with a payment reference are summed. Observations are counted but never become money.

## Which parts ever start

The background worker queues four jobs only when autopilot and `PROMETHEUS_SCHEDULING_ENABLED` are both on. The setting is off by default. The private host installer turns it on.

- every 6 hours, a summary of what the code can do;
- every day, a capability discovery plan (nothing is fetched);
- every day, a search for contradictions in commercial memory;
- every day, a compile of the hand-written opportunity catalog.

The contradiction search has nothing to read, because no source file records a memory entry.

An active founder mission on the private host can also list catalog, ranking and contradiction jobs, and a preparation module can list one idea preparation job. This answers the question from the opportunity factory page: those jobs can be queued, but only on these paths.

Signal intake, business extraction and reconciliation have handlers, but I found nothing that queues them. The founder report is built when the founder operations page asks for it.

## Numbers and rules worth knowing

- A batch holds 100 signals by default, at most 1,000.
- Duplicate checking looks at the latest 500 log rows of all types, so an old signal can be accepted again.
- A source in a rehearsal can only be marked as checked if the caller gives a reference to a receipt. The receipt itself is not opened.

## Watch out

- `src/prometheus-control-tower.mjs:87` counts the wrong entry name.
- `src/commercial-reconciliation.mjs` returns `RECONCILED` even though the new idea was not ranked.
- A saved rehearsal or report is not buyer demand or income.

## If you want to change something

Fix the report's entry name first; it is a small change with a test. Before adding a signal reader, decide how a signal should change the ranking, because today it cannot. Run the Prometheus tests afterwards (not run for this page).
