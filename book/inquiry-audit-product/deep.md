# Inquiry-path audits: how they really work

Written on 22 December 2026 after reading the source. Read in full: `inquiry-path-probe.mjs`, `inquiry-path-coherence.mjs`, `inquiry-path-runtime-witness.mjs`, `inquiry-findings.mjs`, `verified-defect-evidence.mjs`, `verified-inquiry-report.mjs`, `inquiry-public-http.mjs`, `inquiry-probe-budget.mjs`, `audit-rules.mjs`, `browser-crawler.mjs`, `browser-runtime-pool.mjs`, `artifacts.mjs`, `revenue.mjs`, `revenue-offers.mjs`. Read only where needed: `pipeline.mjs` (lines 185 to 205), `server-core.mjs` (the public routes). Tested with made-up pages: the robots reader, the link picker, and every finding rule in the coherence file. Not tested: the real network, the real browser, the Apify actor, payments. [Back to the chapter](README.md).

## The short truth

**The defect engine is good code, but the outreach pipeline never turns it on.** `pipeline.mjs:190` runs the "verified defect" step only when `cfg.evidence.verifiedDefects === true`. Nothing in `config.mjs` creates a setting called `evidence`, and no file outside one test sets it. So in a normal run the pipeline uses only the older rule-based audit (`audit-rules.mjs`). The README says step `m1` (feed the engine into the pipeline) is done. The wiring is done; the switch is not reachable without a code change.

The second surprise: the "second probe" is not independent. `verifiedDefectAuditItems` calls the same function twice. If a site is read the same way twice, the defect "reproduces". The Python parser in `scripts/independent-inquiry-html.py` is a separate measuring script, run only by `scripts/independent-inquiry-quality.mjs`. It is not part of the pipeline test.

## What happens to one site

1. `probeInquiryPath` downloads `robots.txt`. If it fails, times out or says 5xx or 429, the program treats the whole site as closed.
2. It reads the home page, then up to four more pages whose link text or address says contact, book, schedule, appointment, quote, estimate, request, call, emergency, service area, locations, get started or free. Same site only. 1.2 seconds between pages. At most 2 MB per page, 5 redirects, 90 seconds and about 750 MB of memory for the whole site.
3. Every address, also each redirect, must point to a public IP. `fetchPublicPinned` looks up the name once and connects to that exact IP, so a site cannot change its DNS answer between the check and the connection.
4. `extractInquirySurface` reads each page's HTML with text patterns (not a browser) and records: tap-to-call links, printed US/Canada numbers, phone numbers in JSON-LD (structured data for search engines), forms, opening hours, and traces of call-tracking or booking tools.
5. `analyzeInquiryCoherence` compares them and makes findings. Each has a class, a confidence, evidence with a hash of the page, and a "prove it wrong in 30 seconds" sentence.
6. Only for a mismatch between the number on a call button and the number it dials, the probe may open the page in a phone-sized browser (`witnessRuntimeTelLinks`) to see if scripts change it. The browser is read-only: it does not click or type, and every request is fetched by the same pinned code.
7. A finding is "assertable" (`MAY_STATE_AS_OBSERVED_FACT`) only if it is not an observation, has confidence 0.85 or more, and has no call-tracking warning. Everything else is `ASK_DONT_ASSERT`.

## The nine rules (tested)

| Finding | Confidence | Assertable alone |
|---|---|---|
| Button label shows number A, dials number B | 0.97 (0.92 if one digit off) | yes, unless a call-tracking script is on the page (then 0.6) |
| Same, but B is also printed as the business's own number | 0.9, class observation | never |
| Call link that cannot dial (letters, too few digits) | 0.95 | yes |
| Number printed, no tap-to-call link anywhere | 0.9 | yes |
| JSON-LD phone differs from every visible phone | 0.88 | yes, unless call tracking |
| Form posts to a host that does not exist (one DNS lookup) | 0.9 | yes |
| JSON-LD is invalid JSON | 0.95 | yes |
| "24/7" claimed, but JSON-LD hours are limited | 0.72 | never |
| Form with 7 or more required fields, or 3 or more numbers | 0.8, 0.85 | never (observation) |

Numbers outside North America are counted and skipped. The fictional range 555-0100 to 555-0199 is ignored, and so are numbers after words like fax, licence, board or P.O. box.

## Watch out

- **A page built by JavaScript can look broken.** The static reader sees only the delivered HTML. A page with more than 200 characters of text and no tap link, whose phone link is added by a script, would give "printed but not tappable" at 0.9 and count as assertable. The witness runs only for button-label mismatches, not for this rule. Reasoned from the code, not tested on a real site.
- **Robots reading is simple.** It merges the `*` group and any group with `uberbond` in the name instead of preferring the specific group (tested: both groups apply). `Crawl-delay` is ignored by the probe, but the older crawler honours it.
- **Links with `#` are skipped.** `inquiryLinks` ignores `href="/contact#form"` entirely (tested). The same link without `#` is found.
- **The product price in the report is a draft.** `verified-inquiry-report.mjs` prints "Proposed $99 direct pilot" when the caller gives no price. It says business impact is UNKNOWN and that payment is NOT EVIDENCED. That honesty is deliberate.
- **Two crawlers, two safety levels.** `browser-crawler.mjs` (the old audit) opens a real Chromium with `--no-sandbox` always, lets page scripts run, and checks only the host name of each request. The coherence probe is stricter. The crawler's broken-link check says "12" in its call but cuts to 4 links (`Math.min(4,max)`).
- **The HTML fallback of the crawler guesses.** In `html-fetch` mode every control counts as "above the fold" and mobile overflow is always false, so the rules "cta-below-fold" and "mobile-overflow" cannot fire there.
- `scoreProspect` weights: visible problem 25, service fit 20, ability to pay 15, contact 15, evidence 15, market advantage 10. Tier A at 85, B at 70, C at 55, otherwise Reject.

## The inbound product (`revenue.mjs`)

This is a different path: a business types its own site and email on the public form (`POST /api/public/audit`, on by default, 8 requests an hour per address). A lead and a prospect are saved, the same pipeline researches the site, and the person gets a private link. Free: one finding. Paid unlock prices: $49 full audit, $299 strategy, $99 a month monitoring, implementation from $1,000 (`config.mjs:283-289`), paid through Lemon Squeezy. The webhook is signature-checked and answers 401 on a forgery. Refunds are tracked as cumulative amounts, so a repeated refund event adds nothing. The dashboard counts only money that matches a stored order as "cleared"; other money is shown as "unwitnessed". The report email is off by default (`AUTO_EMAIL_REPORTS`) and once a send is uncertain it is never retried. The test unlock route is refused unless `ALLOW_TEST_PAYMENT_UNLOCK` is set, and production refuses to start with it set. Not tested: payments and email.

## If you want to change something

- Turn the verified-defect step on: add an `evidence` block to `config.mjs`, then check `pipeline.mjs:190`.
- Make the second probe truly independent: change the verifier in `inquiry-findings.mjs` to use a different reader.
- Add or loosen a rule: `inquiry-path-coherence.mjs`, function `analyzeInquiryCoherence`. Keep the confidence below 0.85 for anything that is a guess.
- Change prices: environment values read in `config.mjs`.
