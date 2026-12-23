# Consent, authority, proof and effect ledgers, read from the source

Read on 2026-12-23. Read in full or nearly: the consent receipt, proof chain, charge guard, evidence reference check, proof router, reality check, renderer check, runtime attestation, source identity, verifier trust, resource admission, composed audit, exit drill script, shadow contract and redaction modules. Read in part: the effect ledger vocabulary, the recipient eligibility module, the exit drill judge and the report email in `src/revenue.mjs`. The tests were not read.

## The short truth

This chapter is a set of small record makers and checkers. They are good at one thing: noticing that a record is incomplete or was changed by accident. Most of them cannot tell whether a record is true.

Two of them protect something real today: the consent receipt made by the public report form, and the charge guard used by the paid Apify actor (`actors/verified-inquiry-defects`).

## What happens, step by step

**Consent.** When a visitor ticks the box on the public form, `src/revenue.mjs` makes a receipt: the hash of the email, the exact wording, the place, the time and a hashed IP address. A second box makes a second receipt for follow up.

A marketing consent starts as "waiting for confirmation". The function that confirms it has no caller. The function that withdraws a receipt also has no caller. So in this repository a marketing receipt can never become active through the code, and unsubscribing does not change a receipt. Unsubscribe works through the suppression list, which is a different mechanism.

**Proof chain.** `compileProofDag` links proofs to parents by hash. A change in a parent changes the child hash. Status scripts and planning modules use it.

**Charging once.** `charge-reservations.mjs` takes a database row before charging. A unique key means only one run gets it. An unclear result stays as "unknown" and is never charged again. The actor refuses to run paid checks without this database.

**Effect ledgers.** `effect-ledgers.mjs` gives one set of counters: messages, spend, deployments and so on. Many modules attach a zero ledger to their answer. That zero is a fixed value written by the module. Nothing measures it. Read it as "this function is not meant to act", not as proof that nothing happened.

## Numbers and rules worth knowing

- A marketing confirmation window is 168 hours.
- A consent is stale after 730 days. A permit from consent lasts at most 90 days.
- A withdrawal beats every earlier grant.
- The exit drill covers 11 files. It proves local copy and restore only. I ran it and it passed.

## Can a record be made by hand?

Yes, for most of them.

- A consent receipt's digest has no secret. In a test I took a waiting marketing receipt, changed its state to active, hashed it again, and it was accepted. The code comment says this openly: who can write the database can write the receipt.
- A proof marked observed with an invented evidence reference passed `assertObservedProof`. It checks the labels and the parents only.
- The reality check, the verifier trust check and the resource admission believe the true or false values and numbers they are given.

The exception is the runtime attestation. It needs an Ed25519 signature that matches a public key given by the receiver. Its strength depends on who holds that key.

## Watch out

- `src/consent-receipt.mjs`, `confirmConsentReceipt` and `revokeConsentReceipt`: built, never called. Do not tell anyone that double opt in works end to end.
- `src/revenue.mjs`, `sendReportEmail`: sends through Gmail without an OMNIA check. It has its own claim step that prevents a second send.
- `src/composed-effect-authority-audit.mjs`: a pass means certain words are in certain files. It is a change alarm, not a security test.
- `src/uberoutbound-recipient-eligibility.mjs`: used by planning and status code. The send path in `src/pipeline.mjs` does not call its decision function.
- `src/shadow-canary-contract.mjs`: nothing outside the file calls it.

## If you want to change something

For a consent you can show to another party, sign the receipt with a secret key, add the confirmation and withdrawal routes to the server, and call withdrawal from the unsubscribe route. For proof that money was not charged twice elsewhere, reuse the charge reservation store; do not write a new one.
