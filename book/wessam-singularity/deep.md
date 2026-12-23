# Wessam Singularity, read from the source

Read on 2026-12-23.

Read fully: `src/wessam-continuity.mjs`. Read in part: the canon paper (lines cut). The tests were not read.
Tested: one made-up task packet.

## The short truth

**The secret filter misses a plain password.** I built a task packet with a memory item named `password` and an ordinary made-up word as its value. The item was included. The filter looks for secret-like field names inside objects and for a few key shapes (such as `sk-` or bearer tokens). It does not look at the item's own name. Do not rely on it before sending a packet anywhere.

## The paper

The canon sets a personal research question: can the way the founder's next choices are produced change in kind? It says plainly that this has not happened, and keeps the simpler explanation alive (normal growth plus better tools). Claims climb a ladder: guess, hypothesis, tested in reality, repeated, durable.

It also records a working rule for the AI part: about 30 dollars a month, at least 15 of them kept for the strongest model, and no automatic spending.

## The code

- `compileWessamState`: a record with fingerprints of memory and state, and removed devices and providers.
- `compileRecoveryCapsule`: a restore ticket. It carries fingerprints only, no memory text.
- `compileExternalTaskPacket`: the smallest set of requested items for an outside helper. The innermost privacy class is never sent.
- `verifyRestoredWessamState`: fails if the restored copy changed owner or memory, or lost a removal.

## Watch out

- "Owner authorization" is an object the caller writes: owner name, any text as a fingerprint, and a number. It is not a signature.
- Nothing here stores or moves memory. It only checks the descriptions given to it.

## What is worth keeping

The claim ladder and the rule "never send the innermost class".

## If you want to change something

- The filter: `inspectSecrets`, `SECRET_KEY` and `SECRET_VALUE` in `src/wessam-continuity.mjs`.
