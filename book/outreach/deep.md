# Outreach: how it really works

Written on 22 December 2026 after reading the source. Read in full: `pipeline.mjs`, `send-safety.mjs`, `deliverability-guard.mjs`, `outreach-governance.mjs`, `outreach-launch-gate.mjs`, `outbound-send-authorization.mjs`, `governed-outreach-dispatch.mjs`, `prospect-preflight.mjs`, `prospect-effect-package.mjs`, `frozen-prospect-effect.mjs`, `copy.mjs`. Read in part: `frozen-prospect-effect-runtime.mjs`, the workbench, operator, tournament and 100K files. [Back to the chapter](README.md).

## The short truth

**No path in this code can send an ordinary cold email from a bought mailbox today.** It is not only switched off; three separate rules stop it, and you would meet them one after another:

1. The daily limit exists only for two mailboxes named `A` and `B`, 20 a day each. A bought mailbox is named `winnr:…` or `smtp:…`, so its limit is zero and `deliverability-guard.mjs` always answers `daily-volume-ceiling-exceeded`. This was tested by running the guard: `A` passes, a bought mailbox is refused.
2. In the only live phase, `canary`, `outreach-governance.mjs` accepts four kinds of contact: an application you were invited to make, explicit consent, information they asked for, and a business that publicly invites proposals. A normal published address is refused.
3. The October path for one exact message is hard-wired to one recipient and one sender. See lines 111 and 114 of `frozen-prospect-effect-runtime.mjs`.

Two more locks were found later the same day. Both were confirmed in the source:

- **The domain check cannot pass.** It is on by default and covers Gmail too. It wants a saved "owner authorised this domain" and "mailbox authenticated". The two functions that save them (`recordOutreachAuthorized`, `recordMailboxAuthentication`) are called only by tests. See [DNS and domains](../dns-domains/deep.md).
- **Bought mailboxes are refused a second time.** `pipeline.mjs` builds the message without the permission package that `dispatchSmtpFleetAccount` in `uberfleet.mjs` demands first. The answer is always "refused", and the pipeline then marks the prospect as unclear. See [UberMail and UberDoso](../ubermail-uberdoso/deep.md).

## What happens to one prospect

`Pipeline.processProspect` does this in order:

1. The campaign must be approved and the company must not be on the stop list.
2. It opens the website with a browser, keeps screenshots, and runs the rule-based audit. A model may add findings, but only with a page address, a quote and at least 0.65 confidence.
3. If `cfg.evidence.verifiedDefects` is on, defects found twice by the inquiry probe go to the top.
4. It looks for a contact address, scores the company, picks the best problem and writes the text.
5. The result is `ready`, `research-complete` (good, but not allowed to send) or `rejected`. It also creates a small manual task for Instagram, LinkedIn or X.

## What happens before one message leaves

`Pipeline.maybeSend` asks these questions in order. The first "no" ends it, and every answer is logged.

| Step | Asks | Where |
|---|---|---|
| 1 | Is every fact in place, read fresh from the database? | `evaluateDeliverabilityGuard` |
| 2 | Is the address on the stop list? | `suppressionLookup` |
| 3 | Is sending on, the country allowed, the evidence at least 0.75 sure, and is it 9 to 17 on a weekday where they live? | `evaluateSendEligibility` |
| 4 | Is the domain warmed for 14 days, with mail settings checked in the last 24 hours? | `evaluateDomainMailboxSendGate` |
| 5 | In `canary`: is there a permitted reason to write, and your signed approval of this exact text? | `evaluateOutreachGovernance` |
| 6 | Is there room under the daily and hourly limits? One place is reserved so that two workers cannot send twice. | `store.reserveOutboundSend` |
| 7 | The guard from step 1 again, because something may have changed. | `evaluateDeliverabilityGuard` |
| 8 | Optional OMNIA check, and the final permission for exactly this payload. | `evaluateConsequenceBoundary`, `enforceOutboundConsequence` |

Then the message goes to Gmail, an SMTP mailbox or Postal. If the answer is unclear, the prospect becomes `send-uncertain` and nothing is retried. If it was sent, a follow-up is planned after 4 days, then every 5 days. For the four named offers a follow-up needs a new finding; without one the sequence ends.

The worker asks for this every 5 minutes when autopilot is on (`scheduler.mjs`). By hand it starts from the launch page: `startOutreachCanary` in `server-core.mjs` needs exactly one ready prospect and queues one job.

## What happens to an answer

`pollReplies` reads the inbox and matches the answer by the message it replies to (forwarded IMAP mailboxes only), or by the sender's address. An answer from a colleague at another address, without that link, is dropped without a trace. A recognised "no" or "stop", a bounce or a complaint puts the address on the stop list. Common phrases are still missed: "Please stop", "Don't email me again" and the Arabic "توقف" were not recognised in a test. See [replies](../reply-closing/deep.md). An automatic reply moves the next message by 7 days. For a named offer it also prepares the next closing step and, when it fits, the Contra payment step.

## Numbers worth knowing

- Stop after 2 hard bounces, 1 complaint or 3 failures. Minimum 90 seconds between messages.
- Real limits today: 20 messages a day and 5 an hour for each of the mailboxes `A` and `B`, or less if the campaign says so.
- An approval lasts at most 24 hours, works once, and breaks if one letter changes.
- The words "guarantee", "100%", "risk-free" and "proven to" block a message.

## Watch out

- **The careful `canary` limits are not enforced.** `config.mjs` promises 3 messages a day, 1 an hour, the same person at most once a year and the same company once in 90 days. The launch page shows the first two, but `maybeSend` never checks them, and nothing in the repository reads the two cool-down settings. Only the pause between messages is used, when bought mailboxes are set up.
- **Outside `canary` nobody asks you about each text.** With sending on, dry run off and the phase left at `off`, campaign approval plus `autoSend` is enough for Gmail mailboxes. The startup check does not refuse this. Always set `OUTBOUND_LAUNCH_PHASE=canary` first.
- The stop list compares addresses exactly in `suppressionLookup`. Only the later SMTP check also understands `name+tag@` and dots in Gmail addresses.
- `outreach-cold-route-policy.mjs` says "nothing imports this module". That is out of date: `prospect-preflight.mjs` uses it to check American routes.
- The 100K program refuses anything other than exactly 100,000 prepared recipients. It cannot be used for a small start.
- The workbench, operator and automation files plan and compare; they never send. The scores against Instantly in `outreach-operator.mjs` are the author's own opinion, not measurements.

## If you want to change something

- To use bought mailboxes: give the guard the mailbox's own limit, as `maybeSend` already does in step 6. The two places disagree today.
- To allow a new kind of contact: `outreach-governance.mjs`, the three `ALLOWED_ROUTE_TYPES` sets. This is a legal decision, not a technical one.
- To change the text: `copy.mjs` for the pipeline, `prospect-message-tournament.mjs` for the one-message path.
