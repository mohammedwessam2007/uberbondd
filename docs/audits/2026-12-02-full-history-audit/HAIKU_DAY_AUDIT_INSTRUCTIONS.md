# Day audit instructions (read fully before starting)

You audit what happened in the git repo /home/user/uberbondd on one or a few calendar days. You are READ-ONLY for the repo: never edit, commit, checkout, push, npm install, or contact any network service. The only file you write is your report.

Inputs:
- Per-day fact sheets: /tmp/claude-0/-home-user-uberbondd/1b1b9461-1bb9-533e-a8c0-2b05b67f71fa/scratchpad/days/<YYYY-MM-DD>.txt (commit list with short hashes, lines added/deleted per top-level area, files added/deleted in code dirs). Read every sheet for your days completely.
- The repo itself. The checked-out tree equals origin/main (current HEAD, Nov 15 2026). Use git to look at history.

Do this work (budget about 25-40 shell commands):
1. List every distinct piece of work done that day. Group commits into work items (a feature, a fix series, a doc/canon change, churn). Cite short hashes. Do not skip items; small days must be fully covered, big days must cover every theme.
2. Read real code. Pick the 3-6 most important NEW source files of the day (src/, scripts/, api/, ops/). For each:
   - `git show <hash>:<path> | head -200` (the version from that day) and judge the code: clarity, size, error handling, whether it does real work or is mostly constants/strings/ceremony, hard-coded claims.
   - Still alive today? `git cat-file -e HEAD:<path> && echo alive || echo gone`
   - Wired in? `git grep -l "<file basename without .mjs>" HEAD -- src scripts api ops server.mjs package.json | grep -v "<path>" | head` (count importers/users).
   - Has a test? `git ls-tree -r --name-only HEAD tests | grep -i "<basename>"`.
   - Optionally run ONE relevant test: `cd /home/user/uberbondd && timeout 90 node --test <testfile> 2>&1 | tail -15`. node_modules is NOT installed; if it fails on a missing package, record that and move on. Never install anything.
3. Measure from the fact sheet: share of added lines that were code+tests vs docs/artifacts/config; number of commits that look like churn (regenerate canon/readiness, handoff refresh, temp/noop/remove-temp, duplicate subjects, reverts).
4. Judge idea quality: for each major work item, is it (a) aimed at a real user/customer outcome or revenue, (b) internal safety/infra that a product actually needs, (c) speculative/aspirational architecture with no user, or (d) duplicate of something built earlier (say what, if you can tell by grepping). Be blunt and specific; give evidence.

Write the report to /tmp/claude-0/-home-user-uberbondd/1b1b9461-1bb9-533e-a8c0-2b05b67f71fa/scratchpad/reports/<first-day>.md in this exact structure (plain markdown, no filler):

## <date or date range> — <one-line headline>
**Numbers:** commits N · code+tests +X lines · docs/artifacts/config +Y lines · churn commits ~Z
### What happened (chronological, with hashes)
- HH:MM–HH:MM — work item: what it is, concretely (hashes)
...
### Code inspected
| file | what it does | quality (1-10) + why | alive today | used by | tested |
### Idea quality
- item → (a/b/c/d) — reason with evidence
### Red flags / churn / reverts
- ...
### Verdict for the day
2-3 sentences: real progress vs noise, best thing done, weakest thing done. Scores: Code quality X/10, Idea quality Y/10, Product progress Z/10.

Rules: report only what you observed; say "not checked" rather than guess. If the day has multiple dates, include a "What happened" subsection per date. Your final chat reply to the caller should be ONLY three lines: path of the report, the headline, and the three scores.
