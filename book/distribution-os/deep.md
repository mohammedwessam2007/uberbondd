# Distribution, read from the code

Read on 23 December 2026. Read fully: the 12 channel and contract modules, `distribution-concentration.mjs`, `lawful-channel-router.mjs`, `partner-multiplier.mjs` and the three consent-bridge scripts (long lines were cut at 200 characters). Not read: `consent-bridge.mjs` and the letter builder beyond a few lines.

## The short truth

1. **The shortest real path is a printed page handed to a business.** `npm run outreach:bridge-letters` reads a list of up to 50 businesses, reads their public pages, keeps checkable findings and writes one HTML file to print. It sends and spends nothing.
2. **Most of this chapter is a description of future channels.** Voice, forms, CRM, browser, social, journeys and content each check a plan and return it. None of them calls a provider. All adapters are "not configured".
3. **The channel ranking has nothing to rank.** Only a channel with a cleared payment can be ranked.
4. **Nothing schedules the ranking job.** The job `prometheus.distribution.allocate` exists. The scheduler does not queue it.

## What happens with the printed page

1. You write the business list in your home folder, outside the repository.
2. You need your launch facts (name, postal address, permission to print them) and a secret of 32 characters or more in `UBERBOND_INVITATION_SECRET`.
3. The channel is `IN_PERSON` by default. `POSTAL_LETTER` needs a postal budget and, for a sender in Egypt, Saudi Arabia or the Emirates, a written lawyer confirmation.
4. Each page carries a 12 character code.
5. A business types the code on your website. The request is saved with the source `bridge:CODE`. Ticking the boxes gives consent. The code alone does not.
6. `npm run outreach:bridge-attribute` matches your exported leads with the codes.

## How one prospect gets a channel

The router checks seven routes: email they asked for, cold email, letter, partner, your own network, in person, and public content. A permission already given wins. Then the cheapest targeted route. Founder time is counted at 1 dollar per minute. Suppressed means no channel at all. Public content is always allowed, so it is the last choice.

## Numbers and rules worth knowing

- One channel may take at most half. In the router this is only a warning, from 10 routed prospects.
- Paid ads need a budget permission, proof of profit and 3 cleared payments.
- Money evidence older than 90 days is stale.
- Sender mesh stops at a 0.3% spam rate and prefers 0.1% or lower.
- An unconfirmed partner counts at 0.35. A client shared by two partners is counted once.
- 45 tests passed.

## Watch out

- `lawful-channel-router.mjs` allows an in-person route whenever any "opportunity" text exists, and the letters script fills that text itself (`founder-hand-delivery`). The country rules are not checked for hand delivery. Check the local rule yourself.
- `consent-bridge-plan.mjs` reads the secret from `CONSENT_BRIDGE_SECRET`. `consent-bridge-letters.mjs` reads `UBERBOND_INVITATION_SECRET`.
- The partner list is read from the setting `revenuePartners`. I found no screen or route that writes it, so the partner page is empty unless someone edits the settings by hand.
- In `agent-native-commerce.mjs` a command marked destructive can only ever be a dry run. There is no second step. The agent identity is also not verified when a command runs.
- `redeemInvitation` in `consent-bridge.mjs` is not called by the server or any script.

## If you want to change something

To try distribution now: fill the launch facts, make a list of 5 local businesses, run the letters script, hand the pages over, and record what happens. Leave the other modules until there is a first payment to measure.
