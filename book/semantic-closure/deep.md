# Semantic closure and execution-leaf kernel, read from the source

Read on 2026-12-23.

Read fully or almost fully: the closure kernel, the certifier, interpretation closure, the evidence graph, the reuse foundry, the instruction checker, the leaf continuation, the leaf materializer, the cut-set audit, the evidence overlays, the blackout planner, both terminal convergence modules and the refusal handoff. Read partly: the leaf graph compiler, the finite closure tribunal, the requirement tribunal, the terminal realization script, the semantic closure host and the server routes. Some long lines were cut on screen. Tests were not read or run.

## The short truth

This chapter holds two different things.

- A small checker for meaning and reusable decisions. It is real and it is wired into admin routes of the web server.
- A set of completion checks that ask whether every requirement of the project is closed. The Vercel build runs the main one.

Both check that records agree with each other. They do not check that the records are true.

## The meaning checker

A "closure" is a list of claims, each tied to a node. A node is either a trusted record or a value computed from other nodes. Only six operations exist: copy, pick a field, integer sum, equal, all, and table lookup. Every required claim must be present. If a source hash has changed, the closure is refused.

The trusted records are whatever the caller hands in. I typed one record by hand with the value "the sky is green". The checker answered verified. With no records it refused. With a changed source hash it refused.

So the checker catches change and missing pieces. It cannot catch a false record.

## Decision franchises

A "franchise" is a table: for each possible input, one answer. When a task matches a row exactly, the answer comes from the table with no model call. An unknown input, an expired table or a changed source is refused.

The server can admit such a table through `/api/admin/infinite-opus/franchises/certify`. The certifier wants one answer per input state from one named Opus model, and a receipt reference for each. But the same request also carries the fingerprints that the certifier compares with, and the receipt reference is only checked to be a non-empty text. I made two answers by hand and the certifier accepted them. Only an admin can call the route.

## Does it save model calls?

By design, yes: an exact table hit uses none. In a measured real way, I found no proof.

- I ran the million benchmark. It answered 2,352,942 made-up tasks from a two-row table in about 14 seconds with no provider call. There were only 2 different inputs.
- Its "1,000,000 dollars" figure multiplies the task count by an assumed price. The script says this itself.
- A stored demand receipt from 2026-09-29 says `SYNTHETIC_DEMAND_SCALE_ONLY`, with avoided calls and realized savings both empty.

The semantic host behind `/api/admin/infinite-opus/semantic-closure` also makes no provider call. It validates, plans and calculates.

## The completion checks

The coverage file holds 1,040 requirement rows. I built the leaf graph from it in memory: 1,040 requirements, 1,040 leaves, no dependencies, no orphans. Each leaf is filled from a template with the row's own name and files. So "zero orphan" means every row got a leaf. It does not mean any work was done.

The terminal realization script regenerates the truth files, runs a requirement check, an effect authority audit and a single-point-of-failure audit, then a final tribunal. It can pass only when every finite requirement is marked verified or enforced by code. It writes its report into `artifacts/sovereign`. I did not run it, so its current result is not known here.

The leaf continuation is stricter than most of this chapter. A result needs a signature from an Ed25519 key that was fixed when the state was made. Still, whoever chooses the key and holds it can sign anything.

## Numbers and rules worth knowing

- A decision table holds at most 4,096 states.
- A leaf can be tried 3 times by default, 20 at most.
- Agreement between two readings of a request is not enough to choose one.
- Five outside items (messaging, payment, deployment, key custody, identity) close only with a receipt file. Its fingerprint has no secret key.

## Watch out

- `scripts/vercel-command-center-build.mjs` runs `scripts/terminal-realization.mjs`, which ends with exit code 2 when it refuses. That fails the build.
- `open router/63_SEMANTIC_CLOSURE_KERNEL_2026-09-30.mjs` is an older copy that nothing imports. The live file in `src` has more.
- `src/terminal-convergence-adjudicator.mjs` believes the words "observed" and "independent verifier" as given in the input.

## If you want to change something

- To change what counts as proof: `src/semantic-closure-kernel.mjs`.
- To stop hand-made decision tables: the certifier must take its fingerprints from somewhere the request cannot write.
- To measure real savings: count franchise hits on real tasks and compare them with real bills. I found no such record.
