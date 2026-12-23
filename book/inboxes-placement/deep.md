# Inboxes, placement and providers: how it really works

Written on 23 December 2026 after reading the source. Read in full (a few import lines skipped): the IMAP reader, placement, the fleet builder (`uberinboxes.mjs`), the scale profiles, the Gmail reader, the infrastructure events, the quality capacity rule, the attention, stake, reputation and laptop-command files. Read in part: the reply poll in `pipeline.mjs`, the provider adapters, ClayInbox, AgentMail, the inbox factory, the apply script and the laptop agent. Not read: the tests. [Back to the chapter](README.md).

## The short truth

- **Reading replies works for simple emails, but Arabic can break.** In one common encoding (quoted-printable) Arabic letters become unreadable signs. A test with the Arabic word for "stop" came out as garbage. A stop word like that will not be seen.
- **Placement is only measured when someone feeds the results.** It never sends and never looks by itself. The one-shot test in [uberwarm](../uberwarm/deep.md) is the user.
- **The mailbox-buying code exists and is guarded by settings and approval, not by the zero-paid word lock.** ClayInbox orders go to an `/order` route that the word filter allows.

## What happens, step by step

1. The worker asks each forwarding mailbox for new mail (`pipeline.mjs` `pollReplies`, `uberimap.mjs`). It uses `BODY.PEEK`, so mail stays unread.
2. Each message is cut into sender, subject, reply-to id and plain text. Quoted lines that start with `>` are removed.
3. The text goes to the reply classifier (see [reply-closing](../reply-closing/deep.md)). The mailbox remembers the last message number.
4. Placement: a plan lists test messages from each sender to your own test inboxes. Observations are matched by test id, sender and recipient. A wrong match is dropped.
5. Providers: one shared contract speaks to several mailbox sellers. Many actions answer "unsupported" instead of guessing.
6. Provider notices (mailbox active, failed, deleted) count only when the signature was checked.

## Numbers and rules worth knowing

- One mail read takes at most 100 messages (500 is the hard top).
- One inbox result out of 4 tests gives "100% inbox" with 25% coverage. The warm-up lab wants at least 50% coverage before it trusts it.
- Fleet builder: 8 addresses per domain, all aliases of the founder. Buying needs explicit approval. An unknown result stops the run and is never retried.
- Capacity rule: the daily number is the smallest of mailboxes, domains, sending servers, recipients and good leads. Unknown counts as zero. Lead score at least 0.82, one person per company per day.
- Scale profiles carry a date. After 30 days they are refused as stale, so the September 2026 figures are stale now.

## Watch out

- `uberimap.mjs` `decodeQp` turns each byte into its own letter. This breaks Arabic and other non-English text.
- `uberimap.mjs` `fetchRecent` takes the newest 100 and saves the highest number. With more than 100 new messages, the older ones are skipped for good. Tested with 150: the first 50 were never read.
- A nested multipart email (for example with an attachment) comes through as raw email source. A base64 part inside it stays unreadable.
- `uberinboxes-apply.mjs` creates its own approval when `UBERINBOXES_APPLY=YES`. So that setting is the real owner switch.
- `uberinbox-factory.mjs`, `uberinboxes-scale-profiles.mjs` and `gmail-inbound.mjs` are imported by no server code or script.
- Attention permits, stakes and reputation credentials are models. They move no mail and no money, and only a doctor script and consent receipts use them.

## If you want to change something

- Mail decoding and how many messages are read: `uberimap.mjs`. Add an Arabic test first.
- Mailbox sellers: `provider-http-adapters.mjs`, `uberclayinbox.mjs`, `agentmail-adapter.mjs`, listed in `provider-adapter-contract.mjs`.
- Blocked paid routes: `zeroPaidRouteDenial` in `provider-http-adapters.mjs`.
