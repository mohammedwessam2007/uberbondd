# Founder 890 moonshots, read from the source

Read on 2026-12-23.

Read in part: every listed function of the 19 modules was opened (long lines cut, long bodies shortened); helpers mostly not. The 890 ideas were loaded and counted by program; only a few were read. The tests and papers were not read.
Tested: the corpus was loaded and checked, and the triage ledger was built in memory. Nothing was written.

## The short truth

**890 short idea notes, safely stored. Very few have become code, and none has been proven.** The middle idea is about 117 characters of text: a title and a few lines. The "IQ" number on each entry is part of the story, not a measurement.

The code around them mostly sorts and packages. It does not research.

## What the ideas are in practice

The loader checks all 890 and passes. It keeps two entries with the same title separate. The triage step then routes each one by words in its text:

- by surface: biological 213, physical 182, software 160, civilization 98, human 86, institutional 76, formal 51, mixed 24;
- 679 would need outside permission to test; 211 could start inside the computer.

These are word-matching routes. The saved closure file of 20 September gives a slightly different split (697 and 193).

## What became working code

The overlay file `config/moonshot-realization-state-overlay.json` lists 12 ideas: number 1 and numbers 880 to 890. Eleven are "constraint mapped", one is "formalized". None is higher.

- Idea 1, the Causal Compiler, has a small real descendant: it finds the fewest switches to flip in a small true/false model. See [the Omega lab](../omega-lab/deep.md).
- Ideas 880 to 890 point to functions such as `extractRecursionGenome`. These are software miniatures that score what the caller types in.

## What happens to an idea

1. `triageFounderMoonshot` gives it a number, domains and a surface.
2. `compileMoonshotTechnologyTree` links it to shared "ancestors" (building blocks many ideas need).
3. `compileMoonshotRealityPackets` makes a packet; `compileAllMoonshotExecutionPrograms` makes an empty program shell for each.
4. `atomizeMoonshotLiteralSource` cuts the original text into sentences. It derives no claim by itself.
5. A person writes a claim with a falsifier; `admitDerivedClaim` accepts it as a hypothesis only.

Step 5 is where real work would start. The atomization layer records zero derived claims.

## Numbers and rules worth knowing

- Exactly 890 entries in 10 files, or the closure functions refuse.
- A child result never raises the parent idea's state (`foldMoonshotEvidence`).
- A simulation is at most 1,000 steps and 4,096 world and policy pairs, and is labelled "not real-world evidence".

## Watch out

- "Zero internal blockers" and "zero ancestor frontier" mean the routing is complete. They do not mean anything was achieved.
- The ancestor check `verifyMoonshotInternalAncestorDonors` tests three UberBond modules with made-up receipts.
- Nothing in the server or worker uses this chapter. One workflow mentions the corpus.

## What is worth keeping

The literal text with its fingerprints, and the habit "claim, rival claim, falsifier, baseline, measurement" in `admitDerivedClaim`. If you want value from the list, choose ideas by hand and run one small test each.

## If you want to change something

- How ideas are routed: `src/moonshot-realization-factory.mjs`.
- What an idea's state is: the overlay file in `config/`.
- Where the text lives: `artifacts/research/founder-moonshot-literal-corpus/`. Do not edit it.
