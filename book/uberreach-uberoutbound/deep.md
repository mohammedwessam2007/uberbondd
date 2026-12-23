# UberReach, UberOutbound and UberLaunch: how they really work

Written on 23 December 2026 after reading the source. Read in full: the recipient eligibility, genome, promotion gate, research import, universal transport, objective substitution, control plane, postal identity, the three UberLaunch files and the Postal webhook. Read in part: the policy registry (its four functions, not its tables), the live Postal send, the scale frontier, `postal.mjs`. Not read: the `uberwarm`, capacity and lookalike modules that the control plane calls, the doctor scripts, the tests. [Back to the chapter](README.md).

## The short truth

- **Most of this is advice that the send path never asks.** The normal send (see [Outreach](../outreach/deep.md)) does not call the genome decision, UberReach or UberLaunch. Only the check scripts call `compileUberReachReadiness`, and nothing at all calls `pressUberLaunchButton`.
- **The one part with real weight is recipient eligibility.** It is used by prospect preflight (through `outreach-cold-route-policy.mjs`), prospect verification and the green lane router. `outreach-governance.mjs` takes only its list of sender countries.
- **A sender based in Egypt, Saudi Arabia or the Emirates is held for review on every unsolicited message** in the full check, whatever the recipient's country. Tested with made-up data: the same United States business address passed with a United States sender and was held with an Egyptian sender. The "recipient side only" scope passed it, because it leaves the sender's own law as a separate question.

## How eligibility decides one address

`compileRecipientEligibility` asks in this order; the first answer wins:

1. Invalid address, stop list, system address (such as noreply) or guessed address: reject.
2. No source, no link to where it was found, or older than 180 days: hold.
3. A real relationship (opt-in, inbound, customer) with evidence: allowed, with duties.
4. Otherwise it is cold mail. The sending service must be known to allow it, and the sender's country must be one that adds nothing (US, UK, Canada, Australia).
5. Then the recipient's country: United States allows business mail with a postal address and unsubscribe; UK allows companies, not sole traders; Canada and Australia need a published address and no "no solicitation" notice; Germany, Switzerland and Saudi Arabia reject; Emirates, Singapore, Egypt, the EU and unknown countries hold.

An "allow" becomes `PASSED` only when every duty is met. The function says itself that it is not legal advice and does not check the facts you give it.

## What the genome is

It does not write a message. You give it candidates, and it ranks them with small bonuses: under 100 words, 3 to 4 sentences, subject of 4 words or less, problem before product, no meeting request in the first message. The file calls these guesses "probable" or "speculative". It refuses to recommend sending without legal proof, a verified address, a healthy and authenticated sender, a separate approval and a test group.

Its own sample table says how far from learning this is: to see a 20% better reply rate on a 2% base needs about 21,000 recipients for each variant.

## The UberLaunch button

`compileUberLaunchManifest` can say READY_TO_PRESS only with proof of a running server of your own (`UBERCLOUD`, `UBERLIT` or `UBERCEL`), discovered businesses, the launch gate and your fresh approval. The press function then hands one message to the governed dispatch. No screen, script or job calls it.

## Watch out

- The overview used to say the genome "builds a message". It does not.
- `compileOutboundLegalEvidence` believes the status it is given.
- The Postal webhook is a Vercel function only. If the main server is your only host, Postal reports do not arrive.
- The Postal send (`postal-live-send.mjs`) refuses follow-ups and threaded messages.
- The research tables are a report from 14 September 2026; rows it mentions but did not include are marked as missing.

## If you want to change something

- Country rules: `src/uberoutbound-recipient-eligibility.mjs` (`COLD_RULES`, `SENDER_RULES`). Change them only with legal advice.
- Message priors: `strategyPrior` in `src/uberoutbound-genome.mjs`.
- Footer address: `src/uberpostal-identity.mjs`.
