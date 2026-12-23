# Neural Exocortex and Connectome, read from the source

Read on 2026-12-23.

Read completely: all eight `src` files of this chapter, `scripts/neural-repository-harvest.mjs`, `scripts/neural-exocortex-brain-pulse.mjs` and the installer `ops/sovereign/install-neural-exocortex-harvester.sh`. Not read: the compact and atlas command scripts.
Tests: all passed except one (below). No network call was made.

## The short truth

**The "one million capabilities" library is a target number, not a library.** The repository holds no harvested collection. What exists is the machine that would fill one: a list of search phrases, a careful GitHub reader, a merger and a store. Nothing runs it unless it is installed on a Linux server with network reads switched on.

Even a full library could not act. Its records are marked "discovered", with no right to execute.

## The Exocortex, step by step

1. **Plan.** Hundreds of search phrases in many families, each split by star count.
2. **Harvest.** Read-only GitHub searches. If GitHub answers 403 or 429, it stops and does not retry blindly. A result set that is too large is split by date and then by size.
3. **Normalize.** Each public repository becomes a record with a "prior", a guess of usefulness made from stars, freshness, words in the description and licence.
4. **Store and compact.** Batches are written to a folder outside the repository. Compaction keeps the best records, with a share reserved for each family.
5. **Select.** A record is used only if the same source also exists as an approved capability, with fresh security checks and a passed benchmark. Otherwise the answer says what evidence is missing.

The score is a guess about popularity and wording. It does not test whether the software works.

## The Connectome

A fixed list of 21 "these two organs must be directly linked" rules, checked against a hand-written map of the system. Result today (tested): **33 parts, 97 links, no gap.** That is expected, because the same authors wrote both the rules and the links. A link means "information can flow", not "something useful happens". The code says this itself.

If there is a gap, it writes one proposal for a bridge. It cannot change code. The live server reaches this check through the cognitive bus.

## Watch out

- One admission test fails. Its security evidence is dated 14 September 2026, and evidence older than 90 days is refused. This is an expired date.
- `selectActiveNeuralCortex` always returns an empty choice. This is on purpose: discovery records may never become executable by their own flags.
- The installer needs root, a user `uberbond-author`, and it turns on network reads every six hours.

## If you want to use it

- Do not fill a million records. Search for one missing ability when a task needs it, then check that one repository by hand.
- To try the harvest safely, run `scripts/neural-repository-harvest.mjs` without `--execute-github`: it prints only the plan.
- Keep the Connectome as a question for each change: what reads this, and what does it feed?

## Not checked

No real harvest was run, so the number of records one run would bring, and their quality, are not tested.
