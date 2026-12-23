# Temporal Foundry and timeline topology, read from the source

Read on 2026-12-23.

Read in part: the first lines of every exported function in the four modules (long lines cut). The canon paper and tests were not read.
Tested: nothing.

## The short truth

**These are two thinking tools written as code.** One asks: which part of a future ability could we build now? The other asks: which step in a plan could disappear? Both only do arithmetic on the lists you type in. They find nothing by themselves. Nothing runs them in the server.

## Tool 1: pull a future ability closer

1. `analyzeFutureCapability` splits an ability into weighted functions. Each is: here and proven, here by combining, missing inside our reach, blocked by the outside or physics, or unknown.
2. It reports what share is available now.
3. `compileTemporalFoundryRaid` takes one proposed building block. It accepts it only if it unlocks missing internal functions whose needs are met, and the captured share goes up.

## Tool 2: change the shape of a plan

1. `analyzeTimelineTopology` finds the longest chain of steps and lists those worth attacking.
2. `buildTimelineCannibalismPacket` gives ten orders, for example "delete the step before you speed it up".
3. `evaluateWormholeCandidate` accepts a shortcut only if the goal stays the same and every change has a reference.

`evaluateAncestorAblation` asks how many of the 890 ideas depend on one building block, by marking it as not ready and counting again.

## Numbers and rules worth knowing

- A step marked as a proven floor gets attack priority zero.
- Priority of other steps: duration times one plus the number of steps it unlocks.
- "Six months" as a label is not proof that six months are needed.

## Watch out

- Weights, durations and states are your guesses. The outputs look precise and are only as good as those.
- References are text. They are not opened or checked.

## What is worth keeping

The questions in the ten orders. Use them on paper when a plan looks long.

## If you want to change something

- The orders: `buildTimelineCannibalismPacket` in `src/timeline-topology-engine.mjs`.
- The function states: `src/temporal-foundry.mjs`.
