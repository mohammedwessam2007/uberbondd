# Replies and closing: how it really works

Written on 23 December 2026 after reading the source. Read in full: `uberreply-taxonomy.mjs`, `reply-radar.mjs`, `inbound-classify.mjs`, `inbound-feedback-kernel.mjs`, `ai.mjs`, `decision-twin.mjs`, `contra-payment-step.mjs`, `gmail-inbound.mjs`, `proof-factory.mjs`, `uberreply-prework-artifact.mjs`, `proposal-acceptance-engine.mjs`. Read in part: `uberreply-four-offer-genome.mjs` (almost all), `uberreply-tournament.mjs`, `evidence-beacon.mjs`, and the reply parts of `pipeline.mjs`, `send-safety.mjs`, `uberimap.mjs` and `server-core.mjs`. Tested with made-up sentences. No mailbox was read and nothing was sent. [Back to the chapter](README.md).

## The short truth

**No code here answers a buyer. That part is safe. The stop list is not safe enough.** Fix this before the first real message.

1. **Many clear stop requests are not recognised.** "Please stop", "STOP please", "stop sending me these", "Don't email me again", "never contact me again", "remove my address", "Leave me alone", and in Arabic "توقف", "لا تتواصل معي", "متبعتش تاني", "احذف ايميلي", "اوقفوا الرسائل" all came out as `neutral`. They do not reach the stop list.
2. **Two refusals are read as interest.** "لست مهتما" (I am not interested) and "yes please stop" came out as `positive`. For a named offer the program then prepares a Contra project for that person.
3. **An absence note hides an unsubscribe.** "I am out of office next week. Please unsubscribe me." is labelled `automatic`. The address is not blocked, and a follow-up is planned 7 days later. The cause is `classifyDeliverySignal` (`send-safety.mjs`, line 166). It runs first, reads the whole body including quoted text, and its answer wins.

The same function calls a reply a bounce if the text merely contains "address not found" or "postmaster". A real buyer who writes about an error page on their website would be blocked and counted as a failed delivery.

One thing limits the damage: any reply that is not `automatic` or `out_of_office` ends the follow-ups of that prospect. But without a stop list entry, the same address can still be contacted through another prospect record or campaign. The stop list also compares exact text, so `name+tag@` does not match `name@`.

## What happens to one reply

1. The job `replies.poll` runs on a timer (`scheduler.mjs`), or by hand. It calls `Pipeline.pollReplies`.
2. Only two kinds of mailbox are read: Gmail through Google, and `imap-forwarding`. **Mailboxes imported as `smtp-relay` are never read.** Their replies must be forwarded to a mailbox of the other two kinds.
3. The reply is matched to a prospect. IMAP can match the message it answers. Gmail is matched by the sender's address only, because the reply headers are not passed on. A reply from a colleague's address is then dropped.
4. The label comes from `classifyDeliverySignal`, and if that says nothing, from `classifyReply` in `ai.mjs`. The fixed rules decide. A model is asked only when they are unsure and a model provider is configured. The default is `rules`, so no model.
5. The reply is stored. `automatic` or `out_of_office` waits 7 days. Anything else marks the prospect `replied`.
6. `optout`, `negative`, `bounce` and `complaint` add the address to the stop list.

## What happens after a yes

Nothing is sent. If the prospect has one of the four named offers, `compileUberReplyAsyncCloseDecision` writes down the next step: send the prepared document, then offer scope and price. `buildContraPaymentStep` adds a title, a scope and a price for a Contra project, which you create by hand. Both are saved on the reply and the prospect. I found no screen that shows them by name, and no notice to you.

What you can see is the reply queue: `GET /api/revenue/reply-radar`, used by the constellation page. It sorts stop requests first, then positive replies and objections. It classifies the stored text again, without the model.

`compileUberClose` (`decision-twin.mjs`) suggests your next action for one deal. It moves a deal back to "payment requested" if it claims payment without a provider transaction id.

## Numbers and rules worth knowing

- Prices of the four offers: $1,500, $3,000 ($4,000 for complex work), $2,500, $1,750. All are untested guesses; the code says demand is not proven.
- An offer is picked only if its fit score is at least 0.55. The score comes from words in the prospect's tags.
- A first message may have a subject of 2 to 5 words, one question and no meeting request.
- The message critics can only reject or ask for a rewrite. They never approve what the rules refused.
- Proof older than 30 days is stale.
- The evidence packet for letters keeps at most 5 findings, confidence 0.72 or more.

## Watch out

- On forwarding mailboxes, Arabic in quoted-printable encoding arrives as unreadable signs (`uberimap.mjs` `decodeQp`), so even a known Arabic stop word can be missed.
- The full reader in `inbound-classify.mjs` (`classifyInboundEvent`) catches more stop phrases, but the live path does not use it. Only its `ownWords` function is used. Its only caller, `inbound-feedback-kernel.mjs`, is started by nothing.
- `reply-radar.mjs` says it stops automation. It only returns a list. Its guard `assertProspectNotHalted` is called nowhere in the source, scripts or server.
- The queue and the pipeline can disagree, because only the pipeline uses `classifyDeliverySignal`.
- The 100,000-a-day target (25,000 per offer) is a constant in the offer file, not a real ability.
- `proposal-acceptance-engine.mjs` scores proposals and is started by nothing.
- The offer experiments (`uberreply-tournament.mjs`) do not run in the server.

## If you want to change something

- Stop requests: `uberreply-taxonomy.mjs`. Add the missing English and Arabic phrases, test "not interested" before "interested", and add the sentences above as tests.
- Absence notes and false bounces: in `pipeline.mjs`, check for a stop request first, and give `classifyDeliverySignal` only the sender's own words.
- Replies from bought mailboxes: add their forwarding mailbox as `imap-forwarding`.
- Prices and offers: `UBERREPLY_OFFER_PORTFOLIO` in the offer file.
