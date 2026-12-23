# Cash Engine Lite: how it really works

Written on 23 December 2026 after reading the source. Read in full: the request, report, interest and health handlers, every file in `lite/lib` except `schema.mjs` (compared with the migration), the worker, the workflow, `vercel.json`, `package.json`, the two page scripts, `command-center.mjs`, the build script and `scripts/vercel-immutable-install.mjs`. Read in part: `ultimate-graph.mjs`, the HTML pages, `src/audit-rules.mjs`, the browser crawler. [Back to the chapter](README.md).

## The short truth

**Yes, a visitor could go from request to report, if the worker ran.** This was tested on 23 December with an in-memory database and a made-up website: request, queue, report, request for help, all worked. The real crawl and the live keys were not tested. The 54 tests in `tests/lite*.test.mjs` passed.

Four things would break or surprise you:

1. **The worker stops at its first step** (the heartbeat check, see [How it runs](../HOW-IT-RUNS.md)). While it is stopped, the line fills: after 25 waiting requests every new visitor is told "the free audit queue is full". Tested.
2. **One broken page on the visitor's site hides the main findings.** With the same made-up page, the score was 53, "Critical gaps". With one 404 added to the crawl, it became 88, "Good". The rule in `lite/lib/report.mjs` (line 356 area, `DEGRADED_CRAWL_ABSENCE_CODES`) removes "no primary action", "no heading" and similar findings after any crawl error, and the score then rises. The summary says so in a field the page does not show as a warning.
3. **The visitor is never emailed.** The report link appears once on the screen. If they close the page without saving it, it is lost.
4. **The same small site also carries your private command center**, with no password of its own. See below.

## What happens to one visitor

1. The form (`public/site.js`) makes a secret report key in the browser and posts website, email and key to `/api/request-audit`.
2. The server checks the email and the address. Private and local addresses are refused.
3. Limits: 3 requests an hour from one internet address, 3 a day for one email, 25 waiting in total.
4. Only a fingerprint (SHA-256) of the key is stored. The visitor gets `/r/<key>`. Sending the same form twice returns the same request.
5. Every 30 minutes GitHub should start the worker. It takes up to 3 requests, visits up to 5 pages each with a real browser, and applies the older audit rules (not the engine that checks a defect twice).
6. `buildReport` keeps at most 12 findings with confidence 0.72 or more and safe evidence, picks 3 priorities and up to 3 quick wins, and computes a score from 15 to 96.
7. A failed audit is tried twice, then marked failed. A job locked for 20 minutes is taken again.
8. The report page asks every few seconds until the report is ready.
9. "Request implementation" works only on a finished report. It is stored once, then emailed to you if Resend is set up. If not, the worker tries again on each run and prints only the website and an id.

## The command center inside the same site

`lite/vercel.json` also serves `/uberbond`, `/api/command-center` and `/api/ultimate-graph`. The build copies the big map of the repository into the deployment and sets the page to "deployment-protected", which means the page sends no password and trusts Vercel to lock the whole deployment. A public storefront needs that lock off. **So do not open this Vercel project to visitors as it is:** anyone could read the map. First remove the three command-center routes, or put the storefront in its own project.

The build is also heavy. `scripts/build-visual-cortex.mjs` runs map generators, a database restart drill and several test files. If any of them fails, the form cannot be redeployed.

## Numbers and rules

- Request body at most 8 KB. Name 120 characters, message 2,000.
- About 6 audits an hour at most (3 per run), less because GitHub starts late.
- Score: 96 minus one penalty per family of problems. Under 55 is "Critical gaps", 75 "Good", 90 "Excellent".

## Watch out

- Emails, messages and reports are never deleted, and the two pages say nothing about privacy (no such words found in them). Add a short notice before you invite the public.
- Schema changes run on the first request (`ensureSchema`), against whatever `DATABASE_URL` points to.
- `createLead` and `createAuditRequest` in `lib/db.mjs` are old versions that the live forms do not use.
- The heartbeat key in the workflow is written in the file. It is a public-type key, but it is in a public repository.
- The Lite database exists on Neon and was active on 23 December 2026. No Vercel project was found in the connected account. Whether any visitor is waiting in the queue was not checked.

## If you want to change something

- Limits: `lite/lib/rate-limit.mjs` or the `LITE_MAX_…` settings.
- What the report shows and how it scores: `lite/lib/report.mjs`.
- Why the worker does not run: `.github/workflows/lite-audits.yml`.
- Words on the pages: `lite/public/index.html` and `report.html`.
