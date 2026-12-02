ROLE: You are a MONEY ARCHAEOLOGIST on the UberBond repository (/home/user/uberbondd, read-only; do NOT modify files, do NOT install packages, do NOT make network calls except git). Months of founder work happened in the days assigned to you. Your job: find EVERY asset from those days that could produce money (directly or as a building block), and check its truth in the CURRENT code.

ALREADY KNOWN (do not re-report unless you add NEW facts): defect engine (src/inquiry-path-*.mjs, inquiry-findings, self-verifying-findings), Apify actor actors/verified-inquiry-defects, agency leak pipeline (branch ccr-0338b026), Cash Engine Lite (lite/), payment-truth classifier, deliverability/reply-taxonomy MCP idea, apex sealed tournament, Winnr fleet, NEU205, CHIMERA.

STEPS for each day report assigned to you (docs/audits/2026-12-02-full-history-audit/day-reports/<date>.md):
1. Read the WHOLE day report (not just the summary).
2. For every item with any money angle — product, offer, buyer/price evidence, dataset, prospect list, research with external facts, reusable engine, account/infrastructure, partnership, content, dormant asset, or legal/security RISK to money — verify at HEAD: does the file exist (ls/grep), size, who imports it (grep), tests (try `node --test tests/<x>.test.mjs` on at most 3 key ones; dependency failures like missing 'pg'/'playwright' are not code failures), is it wired to a script/API/cron.
3. Read key code for the top items; don't trust commit subjects.
4. Look specifically for HIDDEN GEMS: things built and forgotten, real external evidence (observed prices, Upwork/buyer signals, provider receipts), data files with real records (count them; never print emails/phones/secrets), and engines that are generic enough to sell outside UberBond.

OUTPUT (markdown, max 900 words):
A) TABLE rows: day | asset | files | what it really does (1 line) | HEAD status (alive/dead, tests pass/fail, wired yes/no) | money angle | rail (A=Apify/marketplace, B=agency outbound, C=self-serve funnel, D=recurring monitor, E=developer product/API/MCP, F=new rail — name it) | readiness 0-100 | effort to cash (days).
B) TOP 3 NEW GEMS from your slice with 3-5 lines each of evidence (paths, test results, numbers).
C) REAL MARKET EVIDENCE found (prices, buyer signals, receipts) with file path.
D) RISKS (exposed secrets by location only, legal/ToS issues, broken money paths).
E) DEAD ENDS (tested and failed — so nobody repeats them).
Be honest: mark anything unverified as UNVERIFIED.
