# OMNIA, read from the source

Read on 2026-12-23. Read in full or nearly: the kernel, the consequence gates, the dispatcher and its stores, the Postal adapters and webhook, the Cedar, constitution and policy files, the four smaller planning modules, and the send path in `src/pipeline.mjs`. Read only in part: the Gmail effect adapter, the proof store, the replay, comparison and owner review files. The database migrations and the tests were not read. No real database and no real provider were used.

## The short truth

OMNIA is a strict checker with many parts. Only a small part stands in front of a real action. That action is email.

With the default settings, the running app sends email through the old Gmail path. No OMNIA check can stop or allow that send. The OMNIA observer can be switched on, but it only writes notes.

One other path sends email with no OMNIA code at all: the report email in `src/revenue.mjs` (function `sendReportEmail`).

## What happens, step by step

The send path in `src/pipeline.mjs` first runs the ordinary guards: the deliverability guard, the suppression list, send eligibility, caps and a one time reservation. These are not OMNIA.

Then come three different things that people may call "the OMNIA gate".

1. **The observer.** It runs on every attempt. It does something only when `OMNIA_V9_MODE` is `shadow` or `compare`. The example setting is `off`. Its answer never changes the send.
2. **The consequence boundary** (`src/consequence-boundary.mjs`, which calls the kernel). It runs only when `OUTBOUND_V9_ADMISSION_REQUIRED` is on. The default is off. The server and the worker do not give it a policy or approvals, so switched on it blocks every send.
3. **The outreach gate** (`outreach-consequence-admission.mjs`). It runs only when `OUTBOUND_USE_EFFECT_ADAPTER` is on. The default is off. This one can say ALLOW. It needs the launch phase `canary`, an approved campaign, a connected sender, proof of how the contact may be reached, and an owner approval signed with a secret. It does not use the OMNIA kernel.

After that the app calls the provider. For Gmail it calls the old send function directly, also when the effect adapter setting is on.

The careful machine in `external-effect-dispatcher.mjs` records a send before it happens, asks for a last ALLOW, calls the provider once and keeps "unknown" as unknown. Only the Postal canary would use it. The server and the worker never give it the needed stores, so Postal refuses with `canonical-durable-execution-and-final-admission-required`. I ran that case and got that answer.

## What the kernel really checks

`admitAction` checks, in order: the action's form and date, a kill switch, revocation, required evidence, approvals, a policy, and the policy and constitution hashes. Missing approval gives REVIEW. Missing policy gives DENY.

The kernel is only as strong as what the caller hands it. The caller supplies the public key lookup, the policy function and the evidence. In a test I made my own key pair, signed my own approval, and passed a policy that says ALLOW. The kernel answered ALLOW. Without the key lookup it answered REVIEW. This is normal for a library, but it means a kernel ALLOW proves nothing unless the caller is trusted.

Evidence is what the caller states. The kernel checks form and hash, not truth.

## Can someone make an approval by hand?

For the outreach gate: not without the secret `OUTREACH_APPROVAL_SECRET` (at least 32 characters). The signature is an HMAC, a keyed hash. A person who has the secret and can write to the database can make a valid one. In a test, an approval whose `approvedBy` was any invented text passed the gate. The gate does not compare it with a configured approver.

Cancelling works in the app because the cancel route removes the stored approval and route from the prospect record.

## Numbers and rules worth knowing

- An outreach approval lives at most 24 hours and has one use.
- The outreach gate accepts only `gmail-api` and `postal`. It denies `smtp-relay`, although the send code has an `smtp-relay` branch behind the same gate. So that branch cannot be reached with this gate. I ran the gate with a complete made up case: `gmail-api` passed, `smtp-relay` was refused.
- The dispatcher's kill switch is `OMNIA_V9_EXTERNAL_EFFECT_KILL_SWITCH=engaged`.
- A business key, the key that stops a double send, is freed only when a send was aborted before dispatch or reconciled as never submitted.
- A Postal refusal such as 400 or 401 is "rejected". A 429, a server error or a 15 second timeout is "uncertain".

## What exists but nothing starts

No code outside their own files calls: the recovery of uncertain sends, the after the fact reconciliation, the receipt projection, and the owner review answer. The Cedar policy binding is used only by shadow evaluation code. The `canary_null` mode does not run anything from the server. "Institution cells", delegation trees and minimax strategy are used by status scripts and planning modules, not by the send path.

The one public entry that does run is `api/webhooks/postal.mjs`. It checks Postal's signature, stores events, and can pause a sender on a DNS error. It never unpauses.

## Watch out

- `src/omnia-v9/kernel.mjs`, `createExecutionReceipt`: the receipt has a hash and no signature. Anyone can build one. Do not show it to a client as proof.
- `src/pipeline.mjs`, near the provider call: turning the effect adapter on does not move Gmail onto the durable dispatcher.
- `src/omnia-v9/integrations/outreach-consequence-admission.mjs`: its "policy" and "constitution" hashes are hashes of a short description, not of the code or the documents.
- `src/omnia-v9/proof-store.mjs`, `putObject`: it does not check signatures. Signatures are checked at reservation time.

## If you want to change something

To put OMNIA really in front of Gmail, decide on one gate first. The outreach gate is the only one that can allow today. Then route Gmail through `dispatchExternalEffect` with its stores, and add a job that runs the recovery of uncertain sends. To sell receipts as proof, sign them with a key the client can check.
