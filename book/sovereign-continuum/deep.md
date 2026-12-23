# Sovereign Cognitive Continuum, read from the source

Read on 2026-12-23.

Read fully: `sovereignty-type-system.mjs`, and the functions listed in `context-privacy`, `sovereign-expansion-kernel` and `sovereign-privacy-firewall` (long lines cut). Read in part: the continuity and runtime files. The other large modules (self model, salience, memory, intent, world intelligence) were not read; their lines in the code pages come from another reader.
Tested: three made-up calls to the type system.

## The short truth

**One guard in this chapter does real work in the mail path: the privacy firewall.** `src/gmail.mjs` uses it so that private founder material is not sent out unless there is an exact release for that message and that recipient.

**The type system guards against accidents, not against a determined caller.** It says only a human can turn a recommendation into a choice. In code, the "human act" is a fixed text that any caller can pass. In my test a script passed it and got a choice. It also built an "authority" claim directly, and got permission from a delegation object it wrote itself.

This is normal for a library. It means these rules help honest code stay honest. They do not prove that a person acted.

## What the parts do

1. `sovereignty-type-system.mjs`: a ladder of nine kinds of statement, from observation to outcome. No skipping steps. Permission must come from a delegation, must expire, and can only be passed on smaller.
2. `context-privacy.mjs`: you can hide one remembered event. It needs your confirmation, makes a fingerprinted receipt, and the view then leaves that event out. The original record stays.
3. `sovereign-expansion-kernel.mjs`: lists questions to widen a search, and simple scores for options and bottlenecks.
4. `century-grade-continuity.mjs`: plans copies and keys so private data survives for many years, and checks a practice restore.
5. `api/sovereign-control.mjs`: a read-only admin view over several guards.

## Numbers and rules worth knowing

- Three steps only a human may cross: prediction to value, recommendation to choice, choice to permission.
- Unknown variables mean "ignorance", not "risk" (`classifyUncertainty`).
- "Possibility" score: unlocked options times 4, plus domains times 2, plus reversibility times 10, plus evidence times 8, plus a bonus for fast feedback. A search hint only.

## Watch out

- A hidden event is left out of views, not erased from the journal.
- I found no route to the control view in `server.mjs` or `server-core.mjs`. It is a file in `api/`, so it may be served only by the other host. Not tested.
- The initiative runtime writes under `/var/lib/uberbond-control` and needs a real host.

## What is worth keeping

The privacy firewall on outgoing mail, the rule that delegation can only shrink, and the exit check: can you export everything, delete everything, and work without the system?

## If you want to change something

- What counts as private in outgoing mail: `src/sovereign-privacy-firewall.mjs`.
- The ladder and permission rules: `src/sovereignty-type-system.mjs`.
