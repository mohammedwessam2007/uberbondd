# Gamechanger mesh and frontier sensing, read from the source

Read on 2026-12-23.

Read completely: the workflow, the tick script, the search adapters, the learning adapter and `autonomous-frontier-intelligence.mjs`. Partly (very long lines cut): the mesh and the smaller modules. The test files for the mesh and search passed, as did the two larger test groups the workflow runs first. No network call was made, so no source was tried.

## The short truth

**The one collection saved in the repository is empty.** `artifacts/gamechanger-mesh-latest.json` is dated 4 September 2026. All 15 page reads and all 17 searches in it failed with "403 forbidden". It does not show why.

The hourly workflow does not commit what it collects. It may only read the repository. Its results go to a GitHub artifact kept for 14 days, and to caches. So the server, which reads the committed file every 5 minutes, gets nothing from it (tested: 0 observations).

I could not check the real workflow runs from here.

## What the hourly workflow does

1. Runs tests. If one fails, nothing is collected.
2. Builds maps of the repository itself and runs several health checks.
3. Reads public sources: Hacker News, arXiv, GitHub, Hugging Face, several changelogs, and 17 news searches through GDELT. Two files in `data/gamechanger-mesh/` list 34 sources.
4. Removes repeats and items seen before.
5. Scores each item and raises at most 25.
6. Feeds them to the Genesis steps and the "whole brain" summary, then uploads everything.

## How an item is scored

By **keywords**. "New" or "launch" raises novelty. "Agent" or "API" raises power. "Free" or "pricing" raises economy. Nobody reads the article and no model is asked.

Tested with invented titles: "company picnic photos" got "watch". "New free open source agent API launch cuts price 90%" got "atomize". A headline written to please these words will pass.

Levels: ignore, watch, research, atomize, experiment candidate. A raised item becomes a "packet": a list of questions and ten thinker roles. **Nothing runs those roles.**

## Who reads the results

- the later steps of the same workflow run;
- the self-maintainer workflow, which restores the summary file from the cache;
- the server's study queue and status page, which look at the committed file.

No step sends a message to a person. "Shout only when something changes your options" is not built.

## Not connected

`public-research-adapter-mesh.mjs` (GitHub, Hacker News, npm search) is started by nothing. The social-post harvester needs posts given to it as input.

## Watch out

An hourly job with a 45 minute limit spends GitHub Actions minutes. Check that somebody opens its artifact.

## If you want to change it

To get value: keep the source list, run it once a day, and write the five highest items to a short file or message that a person reads. To check that it works at all: run `npm run gamechanger:tick` on a machine with internet and look at the failure count.

## Not checked

The cause of the 403 answers, and whether a source still exists at its listed address, are not tested.
