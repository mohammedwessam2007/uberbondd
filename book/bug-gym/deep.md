# Bug gym, read from the source

Date: 2026-12-26. Written by the session that built it.

## The gate, in order

| Reason for a no | Meaning |
|---|---|
| `NEW_FILE` | the commit created the code, so there was no bug before |
| `NEEDS_OTHER_PACKAGES` | a file or package is missing without the rest of the repository |
| `TOO_LARGE`, `TOO_SLOW` | above 60 files, 1.5 MB or 30 seconds |
| `PRIVATE_DATA` | an email address or something that looks like a key |
| `DOES_NOT_LOAD_BEFORE` | the test crashed on the old code, so nobody could know the wanted name |
| `TEST_DOES_NOT_SEE_THE_BUG` | the test passes on the broken code |
| `ANSWER_FAILS`, `NOT_STEADY` | the real answer does not pass, or not every time |
| `CHEAT_PASSES` | leaving at once or an empty file is enough |

## What the verifier can and cannot stop

It copies its own tests over whatever the agent left, runs them, and wants every expected name to pass. An agent that prints fake test lines from inside the code it repairs could still fool it. Nobody has tried that yet.

## Watch out

- The titles of the failing tests become the task text. A vague title makes an unfair task, so a person must read each one.
- `unshare` cuts the internet off on Linux. Where it is missing, the result says `offline: false`.
- Security contests were looked at on the same day as another use for this gate. The official list of Sherlock showed no running contest. Others were not confirmed.
