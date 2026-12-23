# Global green lane, read from the code

Read on 23 December 2026. Read fully: `global-green-lane-router.mjs`, `global-policy-evidence.mjs`, `global-route-tournament.mjs`, `global-route-economics.mjs`, `invited-contact-classifier.mjs`, `green-lane-activation-truth.mjs`, `provider-activation-receipt.mjs`, the two Cloudflare workers and the free runtime files. Read in part: `green-lane-discovery.mjs`, `prospect-preflight.mjs`, the two scripts.

## The short truth

1. **Today no cold route can turn green.** The rule for the mail provider was last checked on 3 October. A provider rule stays fresh for 30 days. A test with a complete made-up US company gave `ROUTE_GREEN` on 5 October and `POLICY_REFRESH_REQUIRED` today.
2. **Only one provider is known.** The router has a rule only for Winnr over SMTP. Any other provider ends as `provider-policy-not-encoded`, so it can never be green.
3. **The router advises. It does not send.** The preflight check and the admin page call it. The send path (`pipeline.mjs`) does not. `sendReady` is always false.
4. **The other half of this chapter is a different thing.** Free runtime, swarm and "zero cost" files are about free computers, not about contacting people.

## What happens, step by step

1. **Country.** All claims and the company registry must agree. Two different countries means "unknown". It never picks the easier one.
2. **Company type.** Only Great Britain needs proof of legal form, from the free Companies House register.
3. **Address and source.** A guessed, system or personal address is refused. The page where it was found must show the address in a saved quote.
4. **History.** Old contact or suppression means do not send.
5. **Law.** The recipient rules are applied. The sender's side is only reported, in a separate field. A route can be green while the sender facts are still missing.
6. **Invitation.** A dated quote from their own site, at most 90 days old, can raise the route to "invited". A "no unsolicited offers" line wins. It is never legal consent.
7. **Fresh evidence.** Every rule behind a green route must be fresh.
8. **Ranking.** Only allowed routes get a score. Reply and payment rates are guesses, and the code labels them as guesses.

## Numbers and rules worth knowing

| Kind of evidence | Fresh for |
|---|---|
| Law | 365 days |
| Regulator guidance | 180 days |
| Provider terms | 30 days |

Today 5 of 9 "permissive" rules are fresh. The other four: the Winnr rule (stale), the Companies House terms (stale, so Great Britain also needs it), Canada and Australia (never recorded).

At best, only the United States and Great Britain can go green now, after the refresh. Canada and Australia first need evidence. Singapore, the Emirates and Egypt stay "conditional". 193 green lane tests passed.

## Watch out

- **The preflight assumes the company is a company.** For every country except Great Britain it tells the router the recipient is `CORPORATE` (`src/prospect-preflight.mjs:208`). It does not check this.
- **The preflight also always says the provider vendor is Winnr** (`src/prospect-preflight.mjs:216`).
- **Route money report is empty by design.** `global-route-economics.mjs` needs a route stamp on each prospect. Nothing writes it, so all actual results are "unknown".
- **The free job coordinator can stick forever.** In `runtime/free-mesh/cloudflare-worker.mjs`, if a GitHub run never calls back, `inflight` stays true. No new run starts, and there is no timeout (`alarm`, lines near the end). Tested with a fake: two wakes, 500 ticks, one dispatch, one job still waiting. Whether this worker is deployed was not checked.
- **`UberLit Free Runtime Mesh`** is set to run every 5 minutes. It only writes a small "I ran" file.
- The second worker (`deploy/cloudflare-free-runtime/src/index.js`) checks no token on `/start` and `/stop`. Anyone who knows its address can start or stop the tick clock. It can do nothing else.
- There are two Cloudflare workers and two copies of the mission clock rule.

## If you want to change something

To unlock a US route: read the Winnr terms or support answer again, save the text in a file, then run `npm run outreach:green-lane:record` with `--rule provider:smtp-relay:winnr:cold-b2b-lawful-use`, `--authority PROVIDER_POLICY`, `--evidence-file` and `--param coldB2BRule=ALLOWED` (only if the text still says so). Check with `npm run outreach:green-lane:doctor`. A green route still does not fix the send problems described in the UberMail chapter.
