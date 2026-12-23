# Personal Civilization Engine: how it really works

Written on 22 December 2026 after reading the source. Read in full: `personal-civilization-core.mjs`, `-capture.mjs`, `-decision-loop.mjs`, `-model-graph.mjs`, `-kernel.mjs`, `-job-handler.mjs`, `-private-operator.mjs`, `scripts/personal-civilization-private.mjs` (not every line of the reality-cycle code), `health-recommendation-boundary.mjs`, `legacy-institution-engine.mjs`, `relationship-opportunity-graph.mjs`, `possibility-civilization-kernel.mjs`, `life-decision-dimensions.mjs`. Read in part: `geographic-sovereignty-engine.mjs`, `human-capability-genome.mjs` (the listed functions and the start of `findBottleneck`), `personal-civilization-possibility.mjs`, `-scientific-experiment.mjs`. Not read: `gamechanger-for-life`, `genesis-for-life`, `life-compression-engine`, `life-possibility-engine`, `life-autopoiesis`, `life-knowledge-graph`, `n-of-1-personal-science`, `reachable-futures`, `temporal-civilization`, `experience-compiler`, the doctor script. Tested with made-up data in a scratch folder, no network. [Back to the chapter](README.md).

## The short truth

**This chapter is two different things under one name.** One part is a careful private notebook with strong privacy rules (core, capture, model graph, private operator). The other part is a set of small calculators that turn numbers you type in into rankings (the kernel, the possibility files, the decision loop). Neither holds any real life data today. The calculators know only what you give them; they cannot observe anything.

Four facts matter most:

1. **The worker runs a Personal Civilization job every 15 minutes** when autopilot is on (`src/scheduler.mjs:37`, handler in `src/founder-outcome-job-handlers.mjs:45`). It looks for a file `private/personal-civilization-input.json` under the runtime folder. That file does not exist, so today the job returns "no private snapshot" and does nothing. If someone made the file, the job would read it with no person present and write a digest receipt to `artifacts/personal-civilization-latest.json`. The folder `private/` is not in `.gitignore`.
2. **"Founder authorization" is an object anyone can build.** `founderAuthorized` (`personal-civilization-core.mjs:60`) checks three fields: subject `FOUNDER`, grant `PRIVATE_LIFE_STATE` and a date. I passed a hand-made object and the private operator accepted it (`PRIVATE_STATUS_READY`). The real protection is who can call the code (the reachability test), not this check.
3. **`DO_NOT_PERSIST` cannot be used through the private operator.** A capture with this flag must carry no destination (`personal-civilization-capture.mjs:212`), but the operator always passes its file path (`private-operator.mjs:350`). Tested: the result was `CAPTURE_DESTINATION_REFUSED`. The capture module's own tests pass because they call it directly.
4. **Deleting through the private operator does not clean Alter Ego's guesses.** The operator's `delete` removes records and what has `derivedFrom` pointing at them, and prunes guesses by `recordId` or `derivedFrom`. Alter Ego guesses use a `sources` list. I saved an Alter Ego state, deleted a memory through the operator, and the guess that cited it stayed. Alter Ego's own `forget` does cascade. Use that one for Alter Ego data.

## What happens: one private thought

1. You type exactly `OPEN MY PRIVATE LIFE STATE` in a real terminal (`runFounderInteractiveSession`). The script then creates the authorization object for that process.
2. A command such as `{"action":"capture","utterance":"..."}` goes to `runPrivateCommand`. It loads the encrypted file with `loadPrivateState` (AES-256-GCM; refuses repository paths, links, open file permissions, wrong key).
3. `captureWillEvent` checks consent flags first. An unknown flag name (I tried `DO_NOT_TRAIN`) is refused, not ignored. Then it stores a `THOUGHT` record with `promotion: NONE`. The record id is a hash of kind, time, text and subject, so the same thought is stored once.
4. `promoteCapture` can turn a thought into a goal, task or commitment only if you write the commitment text yourself (tested: refused with `founder-stated-commitment-body-required`). The new record points back to the thought through `derivedFrom`.
5. Deletion walks `derivedFrom` links in a loop (`derivedClosure`) and removes everything downstream. The receipt lists ids, not text.
6. `export` writes a second encrypted file, with a hash of the whole state, to a path you give.

## What happens: one decision

`composeDecisionPacket` takes at least two options, each with scores from 0 to 1 on up to 20 named dimensions (`life-decision-dimensions.mjs`). It never adds the scores up. It only finds domination: A beats B when A is at least as good on every dimension both scored and better on one. Costs (time, money, risk, downside) count in reverse. I ran five cases:

- A dominates B: recommends A.
- A wins on joy, B wins on risk: `NO_RECOMMENDATION__VALUE_BOUNDARY_REACHED`. This is the designed result for a real tradeoff.
- Options scored on different dimensions, equal scores, or no scores at all: the recommendation is the text "A AND B". This reads like approval of both, but really means "these cannot be compared." Nothing warns about it.

`recordPacketOutcomeForecast` and `closePacketLoop` then store your forecast before the event and score it after (uses the forecast ledger and forecast stack modules, not read here).

## The kernel and the possibility files

`personal-civilization-kernel.mjs` has 27 builder functions. Each takes a plain list, clamps numbers to 0 to 1, drops entries without id and title, adds a ranking and a fixed `law` sentence. Examples: a counterfactual future scores `probability x (joy + contribution + optionValue + reversibility - regretRisk)`. A life signal scores `impact x (0.5 + novelty) x (0.5 + urgency) / (1 + downside)`. The constitutional check vetoes an action if any forbidden phrase appears anywhere in its JSON text, by plain substring. These are tidy formulas over numbers you invent, not evidence about a life. `possibility-civilization-kernel.mjs` is a stricter set of formulas: value x reachability x truth weight x agency x reversibility, and it refuses a change that closes a valuable future without a consent flag.

## Numbers and rules worth knowing

- A hypothesis may not move from `SKILL_DEFICIT`, `ENVIRONMENT_EFFECT`, `TEMPORARY_STATE` or `INSUFFICIENT_EXPOSURE` to `TRAIT`. A capability level needs a stated basis, and "durable limit" needs varied or long-term evidence (`human-capability-genome.mjs`).
- A health recommendation of class medical decision or treatment is never approved, only marked `PROFESSIONAL_REVIEW_REQUIRED`.
- A geographic pathway with stale or missing evidence has its ranking multiplied by 0.35.
- A private record body is limited to 20,000 characters; the reality-cycle records to about 19,000.
- Truth weights: observed 1, reproduced 0.95, strongly supported 0.85, supported inference 0.65, simulated 0.35, hypothesis 0.15, unknown 0.

## Watch out

- The destination check in the core only refuses paths that contain a folder named `src`, `docs`, `tests`, `config`, `scripts`, `artifacts` or `.git`. A folder `/home/me/src/notes` is refused though it is outside the repository, and `/home/user/uberbondd/private/x.json` passes the core and capture checks. The private operator adds the true repository test, so the encrypted file is safe, but a direct caller of the core is not.
- `geographic-sovereignty-engine`, `relationship-opportunity-graph` and `legacy-institution-engine` have no caller outside tests (searched `src`, `api`, `scripts`, `server*.mjs`, `worker.mjs`). Several others are reached only from the read-only route `api/sovereign-control.mjs`, which says it does not import the private core.
- Reachability test: 2 of 13 tests fail today, on purpose, because Alter Ego imports the private operator (see the Alter Ego page).
- `NO_RECOMMENDATION` wording and "A AND B" are the only two ways a packet ends without a clear winner. Read the tradeoff list, not the headline.

## If you want to change something

- Privacy rules and what counts as authorization: `personal-civilization-core.mjs`.
- What a thought may become: `personal-civilization-capture.mjs`.
- How options are compared: `life-decision-dimensions.mjs`, then `personal-civilization-decision-loop.mjs`.
- What the scheduled job reads and writes: `personal-civilization-job-handler.mjs` and the line in `src/scheduler.mjs`.
