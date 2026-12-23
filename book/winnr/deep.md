# Winnr: how it really works

Written on 23 December 2026 after reading the source. No call was made to Winnr. Read in full: `uberwinnr-adapter.mjs`, `uberwinnr-provider-adapter.mjs`, `uberwinnr-credential-import.mjs`, `uberwinnr-postpurchase.mjs`, `uberwinnr-procurement-frontier.mjs`, `winnr-expansion-planner.mjs`, the runtime and sealed bootstraps, the placement canary, quarantine, reply-canary verifier, both readiness probes, the IMAP diagnostic, the webhook, the token check, the small event file and the doctor script. Read in part: `server.mjs`, `server-core.mjs`, `worker.mjs`, `uberfleet.mjs`. [Back to the chapter](README.md).

## The short truth

- **This code has no way to buy from Winnr.** Purchase, billing, warm-up and pre-warm routes are refused before any request. Nothing calls a delete.
- **It can change things.** The admin can export mailbox passwords. The general adapter can create mailboxes and connect domains, but only with an owner approval that names the action and a spend limit. No screen uses that today.
- **The test emails in the Winnr files cannot leave today.** All three go through `dispatchSmtpFleetAccount`, which now asks the send guard first. The canaries give it no approval, so it answers `REFUSED`. I tried this with a made-up mailbox: no connection was opened. The guard was added on 17 October, after the 4 October send.

## What happens, step by step

1. You buy domains and mailboxes on Winnr's own site and download a list with passwords.
2. **Bootstrap.** The runtime version takes the list from a setting. The sealed version takes an encrypted file (`config/winnr-bootstrap-sealed.json` is in the repository). It first checks that the domain is really in your Winnr account.
3. It records the domain and mailboxes, encrypts the passwords, and saves each mailbox twice: once for sending, once for reading.
4. It tests reading (IMAP) and then sending. The sending test is now refused, so the result is "partial" unless you set `WINNR_SMTP_CONFIRMED_ORDINALS`.
5. **Every hour** the worker signs in to each sending mailbox and leaves without sending. A failed sign-in pauses that mailbox. A later success removes only this pause, never a pause for bad inbox placement or one you set.
6. `WINNR_PLACEMENT_QUARANTINE_ORDINALS` pauses mailboxes 1, 2 or 3 at server start.
7. Winnr sends bounce and complaint notices to the webhook. The signature must be correct and newer than 5 minutes. If the address cannot be saved to the stop list, it answers 503 so that Winnr tries again.

## Numbers and rules worth knowing

| Rule | Value |
|---|---|
| Daily limit given to an imported mailbox | 2 (hourly 1) |
| Public price written in the code, dated 2 October | Startup $69 a month, pre-warmed $3 a mailbox a month, at least 3 |
| Pilot spending ceiling in the planner | $15 |
| Sending ramp in the expansion planner | 0, 2, 5, 10 a day |

The two planners (`uberwinnr-procurement-frontier.mjs` and `winnr-expansion-planner.mjs`) are shown on admin addresses and only give advice. Old prices must be checked again.

## Watch out

- **"ONCE" is only a name** for `WINNR_RUNTIME_BOOTSTRAP_ONCE` (`server.mjs`). The bootstrap keeps no memory, so every restart would import and test again. Remove the setting after use.
- **The placement canary can repeat.** It saves its record after the send, and it retries anything that was not `ACCEPTED`. In a test with a fake sender answering "uncertain", three starts made three attempts. Today the guard stops the real send. The personal canary is safer: it reserves first and never retries.
- Two canaries have fixed private addresses written in the code, and so does the sealed bootstrap's default.
- The result of the hourly sign-in test is stored, but no other program reads it. Only the pause has an effect.
- Zero-paid protection is by words in the address. `POST /domains` and `POST /email-users` contain none of them; they are protected only by the "write allowed" flag and, in the adapter, by the approval.
- `probeWinnrImapReadiness` has no caller.
- The IMAP diagnostic reads the content of up to three recent messages (it does not mark them read or keep them).

## If you want to change something

- Which routes are blocked: `zeroPaidRouteDenial` in `provider-http-adapters.mjs`.
- To send a test email again: the canaries must carry a real approval that `outbound-send-authorization.mjs` accepts. Do not remove the guard.
- Pause behaviour: `winnr-smtp-readiness.mjs` and `winnr-placement-quarantine.mjs`.
