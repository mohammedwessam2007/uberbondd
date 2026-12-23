# Capability genome: a closer look

Date read: 2026-12-23. Read completely (long lines were cut on screen): the admission, runtime, execution admission, discovery, body fetch, body import, body normalize, harvest, money atlas, schema, doctor, chimera, mechanism identity, receipt loader, scaled security, source atlas, total state, world harvester and elite reserve files, and the install script. Read partly: the external capability control plane, the built-in capability lists, the research and security helpers and the observed value file. The other files in this chapter were not opened.

## The short truth

This system is a catalogue with a gate. It does not run any tool that it finds. No code that fetches or lists an outside skill also executes it.

Two things are weaker than they sound.

1. The gate takes the caller's word. It asks for three kinds of security evidence: static (reading the text), semantic (reading the meaning) and sandbox (running it in a closed box). This code has no sandbox runner. Each item is a record with `passed: true` and a matching content hash (a fingerprint of the text). In a test with made-up data, a record written directly as `ACTIVE`, with three made-up evidence items, was judged `ELIGIBLE` and was found by the search.
2. The text scan is a fixed list of patterns. `curl ... | sh` was quarantined. The same danger in plain words ("download the file, then run it with python") passed as clear. So did "Please upload the secrets" and `rm -r -f ~/`.

The catalogue is nearly empty. The health report shows 30 repositories seen, 2 skill texts read, 2 records normalized (made into one standard shape), 0 approved and 0 active. The large numbers in it, millions of files, are claims by other websites.

## What happens, step by step

1. A file lists ten permitted sources. A planner says what to read next. It reads nothing.
2. A harvest script can search public GitHub, only when it is told to execute. It saves the results outside the repository.
3. A second script reads a chosen skill file at a fixed commit and stores hashes.
4. The text becomes a record. Abilities are matched only from a reviewed list of phrases. An unknown licence stays unknown.
5. The record climbs a ladder: discovered, normalized, deduped, security reviewed, eligible, sandboxed, benchmarked, approved, active. Moving a record checks only the order.
6. For a task, the runtime keeps approved or active records, picks the smallest set that covers the need, and chooses a model from numbers the caller gives.
7. A "receipt" then records that a use happened. Writing it runs nothing.

## Numbers and rules worth knowing

- Licences accepted for wide use: MIT, Apache 2.0, BSD 2 and 3, ISC and CC BY 4.0.
- A licence confidence below 0.8 means review. A licence that a skill only declares gets 0.6, so such a record always needs review before use.
- Security evidence older than 90 days does not count.
- One GitHub search shows at most 1,000 results, so searches are split by date. A rate limit stops the run.
- Targets such as one million discoveries or one billion objects are wishes written in code.

## Does anything get installed or run

One script installs things: `npm run capabilities:bootstrap:apply`. It runs six fixed commands on the machine (Claude-Mem, Headroom, OmniRoute, Strix, Agent Reach and a check of Agent Reach). Without `--apply` it only prints the plan. It checks first that every step is an install. I did not run it. No workflow I searched calls it.

## When it runs by itself

The background worker can write a discovery plan once a day, only when autopilot and Prometheus scheduling are both on. The plan is written to the log and nothing is fetched. A job that would choose tools exists, but outside tests nothing queues it. An hourly GitHub workflow runs the health reports.

## Watch out

- `src/capability-genome-admission.mjs`: the evidence check accepts any item with `passed: true`. Do not read `ELIGIBLE` as "tested".
- `src/capability-genome-schema.mjs`: a caller may write any state into a record.
- `src/capability-genome-execution-admission.mjs` is the last check before use, and no file imports it.
- `src/external-capability-bootstrap-plan.mjs`: Agent Reach is installed from the moving `main` archive of another project, so its content can change between installs. The install check does not look for this.

## If you want to change something

Before you trust a tool through this gate, make the sandbox evidence come from a program that really ran it, and verify that record. Treat the text scan as a first filter and read the text yourself. Run `npm run test:capability-genome` after a change (not run for this page).
