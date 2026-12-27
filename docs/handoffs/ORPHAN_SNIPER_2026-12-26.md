# Orphan sniper, state on 26 December 2026 (UTC)

Follows `CLAUDE_ACCOUNT_HANDOFF_2026-12-26.txt`. Branch `claude/elegant-mccarthy-uhw9r4`. No pull request.

## Rebuilt on 27 December 2026 (read this first)

- Branch `ccr-f573ab66-v7c374`. The two private zips of the other account were lost, so every proof was made again from the packages that the store serves today. More than 20 extensions now have a fault seen in Chromium and a tested patch. The best 15 have letters. The counts below are from the lost set.
- New private folder: every extension has `repro.mjs` (one test for the published and the patched code), `card.json`, `proof.log`; all use one bench, `crx-work/_bench/bench.mjs`, with commands prove, diff and verify and no way to the internet.
- Mohamed has both files again: private-handoff-ready.zip and private-proof-kit.zip. Before a new gate run, unzip both into one folder outside git and unpack each package.crx into `original/` beside it.
- License kit: six repairs with tests (paid time offline, two keys at once, full storage, a missing place, no throw on remove, marks in the send page follow the owner). A card in cards.json can no longer claim its own proof.

## Gate

- 24/24 PASS on commit 1e4a2de2176b1d5d49864772547d39acefb439b8: 1,438 test files, 11,189 passed, 0 failed, 6 not run (they need private UberMind files). Later commits only add this note and generated files.
- The gate needs the private folder. Without it the checks of the list, letters, proofs, patches, send page and zip (M9 to M12, M15, M17, M19, M20, M22 to M24) cannot pass. Ask Mohamed for two files: private-handoff-ready.zip (letters, patches, logs) and private-proof-kit.zip (the list, the published packages and every test script). Unzip both into one folder outside git, unpack each package.crx into `original/` beside it, and copy private-handoff-ready.zip in there too.

## Open

- Mohamed sends the letters himself, at most 10 a day. An agent must not send them.
- The eBay fault was seen on a test page only; the live site refused the visit.
- Paddle is not set up. Do it after an owner says yes.

## What is true

- 15 extensions have a fault that was seen while the published package ran in Chromium, a small patch, and a test that shows before and after.
- Two older claims were false and are deleted: the second panel of the GA4 debugger, and the dead lint address of the Salesforce tool (no screen reaches it). Reading code was not enough.
- 28 more targets wait. They get no letter until somebody proves a fault.
- No message was sent. Revenue is $0.

## How it works

1. node packages/orphan-sniper/index.mjs --folder F --sender NAME       the list
2. facts by hand in F/cards.json, proofs in F/crx-work, patches in F/ready-patches
3. node packages/orphan-sniper/battle-cards.mjs --folder F --sender NAME   letters, send-pack.html, zip
4. node scripts/flawless-gate.mjs --data F --full --postgres URL           24 checks
packages/mv3-license-kit goes into an extension after its owner says yes. The shop is packages/payments.

## Private, never in git

F has addresses of developers and their code. Keep both zips.

## Lesson for the next proof

A debugger (also Playwright) keeps the background worker of an extension awake. To see what users see, start Chrome without attaching to the worker and wait.
