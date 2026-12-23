# Self-maintainer: a closer look

Date read: 2026-12-23. Read completely: the two self-maintainer workflows, the tick script, the finite completion script, the authority file, the merge governor, the promotion adapter and the proposal dispatch script. Read partly: the other three workflows that can start it, the local promotion script and its rules, the list of protected paths and the host loop. The sandbox, the proposal endpoint, the mutation war list and the scoring files were seen only in small pieces. The run history was checked afterwards: the five latest runs, all after a push to main, failed.

## The short truth

On its automatic trigger, this system cannot change code, but it can still open issues.

The main workflow starts on every push to main. Its controller accepts only `schedule` or `workflow_dispatch` (a manual or programmed start). The authority check and the signed identity check say the same. So after a push the controller answers `RUNTIME_BLOCKED`, and the run is marked as failed. I reproduced this with made-up values.

One step runs before the controller. It creates a task issue if the project is not proven "closed" for this commit, and it does not look at the event type. In a test with a fake GitHub, three different commits made three issues. A repeated commit reused its issue. This fits the noise the chapter overview describes.

## What happens, step by step

When someone starts the workflow by hand, or another workflow dispatches it:

1. A check reads the last decision, so a failed attempt is not repeated.
2. The task issue is found or created. It forbids merge, deploy, send and spend.
3. A second script sends the file list, then the chosen files, to a web endpoint of the project. A model there proposes edits. The free model named in the code is `minimax/minimax-m2.7-free`.
4. The controller checks the edits, applies them in a Linux sandbox without network, and runs the syntax and deterministic tests.
5. If they pass, it creates one commit on a new branch `uberbond/self-maintain/...` and opens a pull request. This adapter has no way to write main or to merge.

Two other routes to the start exist. A comment by the repository owner on issue 604 can dispatch a wake workflow, which dispatches this one. A second "sandwich" workflow can also dispatch it, and is started by hand.

## Can it merge into main

Yes, by a separate workflow, the merge governor. It admits a pull request only with one commit, at most 20 files, a base equal to current main, no protected path and no change to an existing test. It then runs the tests again without network and merges. No person approves.

It starts when a pull request is opened or updated. GitHub normally does not start workflows for events made with its own built-in token, and the maintainer uses that token. So the automatic start may not happen for its own pull requests. Checked on GitHub on 23 December 2026: no pull request from a `uberbond/self-maintain/` branch was found, and the five latest runs of the merge workflow ended with "startup failure", so it has not merged anything there.

A stranger cannot use it. The governor refuses a pull request that comes from another copy of the repository (`same-repository-pull-request-required`). Someone who can already write to this repository could use it.

## On a private host

A second path exists in `ops/sovereign`. If the host installer is run, a local promoter applies a verified change, tests it, commits it and moves the host's local main forward without a person. I found no push to GitHub in it.

## Numbers and rules worth knowing

- Protected paths include workflows, `package.json`, the lock file, the test runner and the change rules themselves.
- A change may touch at most 20 files. A task may cost 0 cents and 120,000 tokens.
- The write right expires after 30 minutes.
- The mutation war file registers 568 deliberate breaks of safety guards (the overview used to say 58). It runs on pull requests in the Night Verification workflow.

## Watch out

- `.github/workflows/uberbond-self-maintainer.yml` does not check the pause label `uberbond-autonomy-paused`. The wake and sandwich workflows do. Labelling the issue does not stop push runs; disabling the workflow in GitHub would.
- The same file gives the job write rights to contents, issues and pull requests.
- `scripts/uberbond-finite-completion-seed.mjs` searches only the first 50 task issues for a duplicate.

## If you want to change something

To stop the noise, remove the `push` trigger from the main workflow, or disable the workflow. To let it work on push, you would have to widen the allowed events in three places; do not do that without deciding it. Run the self-maintainer tests after any change (not run for this page).
