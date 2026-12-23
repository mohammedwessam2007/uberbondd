# Client work notes, read from the code

Read on 23 December 2026. Read fully: the Contra readiness module, the doctor script and the one database change. Read in part (the first 30 lines, long lines cut): the recheck, scope and supplier receipts, the Contra handoff, one project draft and one evidence draft. Not read: the other papers and the pictures.

## The short truth

1. **No client has signed or paid.** The project draft says it was not created in Contra, not sent and not accepted. The supplier packet says no send.
2. **One proof is out of date.** A later receipt says the website wording we planned to quote must be checked again before any use.
3. **This chapter holds real identities in a public repository.** The papers and the database change name real companies and contain contact addresses.
4. **One of these files runs by itself.** `migrations/20261006_powerhouse_sender_scope_resolution.sql` is applied when the Postgres store starts (`src/store.mjs`, about line 667). It changes one exact prospect record. It says itself that it gives no permission to send.

## The Contra check

`src/contra-collection-readiness.mjs` answers one question: can the existing Contra account take a payment now? It reads what you saw in the account and stored. It never asks Contra.

It walks down a list and stops at the first missing thing:

1. A fresh observation (7 days at most), confirmed by you, with a note of the evidence, for an existing account.
2. Signed in.
3. Wallet ready.
4. Identity verified.
5. Tax profile done, or not required.
6. A verified payout to an Egyptian bank in your own name.
7. No blocking warning.
8. The one-time fixed price project is available.

Only then does it say `COLLECTION_READY`. That is still not a client, a request or money. You save the observation through `POST /api/owner/contra-collection-observation`, and the revenue screens read it. After 7 days it goes stale.

`node scripts/contra-collection-doctor.mjs <file.json>` does the same from a file. It suggests a project price of 2,500 dollars.

## Numbers and rules worth knowing

- 27 tests passed, none failed.
- The handoff of 6 October says Contra support confirmed payout to Egyptian banks, and that the account setup was not finished. I did not check the account.

## Watch out

- The readiness answer is only as true as what was typed in.

## If you want to change something

Move names and addresses out of the public repository first. Then finish the account setup and save a new observation.
