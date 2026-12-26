# Alter Ego: how it really works

Written on 22 December 2026 after reading the source. On 26 December the script `scripts/alter-ego.mjs` was removed; its commands are in `src/alter-ego/cli.mjs` and start through `scripts/personal-civilization-private.mjs`, which checks that a person is present. Read in full: `src/alter-ego/heartbeat.mjs`, `src/alter-ego/model.mjs`, `scripts/alter-ego.mjs`, `src/personal-civilization-private-operator.mjs`, `scripts/personal-civilization-private.mjs` (the parts that open the store), `tests/reachability-ratchet.test.mjs` (the privacy rule). Read in part: `alter-ego/app/index.html` (storage and start-up code only), `tests/alter-ego.test.mjs` (test titles). Tested: the command line and the functions, with made-up data in a scratch folder, no network, no model. [Back to the chapter](README.md).

## The short truth

**Alter Ego is a small, honest notebook with a strict fact filter. It is not yet a Jarvis, and its page is a different program from its command line.**

Three things are worth knowing first:

1. **The "morning message" is mostly your own sentences read back.** With no live model (the default), `offlineModel` in `model.mjs` picks your three newest thoughts and prints each one as "Still on my mind: ...". It adds a few "this connects to that" lines found by word matching. It does not think. The real voice comes only when `ALTER_EGO_LIVE=1`, and then the notes are sent to a model through `openrouter.ai`. This path was not tested, because no network calls were allowed.
2. **The command line and the page do not share memory.** The command line keeps one encrypted file on your computer. The page in `alter-ego/app/index.html` is separate code. It saves memories in a database that the Claude app provides (`self.claude.use('db')`, line 722), and it loads the 3D library and fonts from the internet (lines 8 and 139). Nothing in the page reads or writes the encrypted file. If you capture on one, the other does not know.
3. **"Founder present" is not checked by Alter Ego.** See the privacy section below.

## What happens, step by step (command line)

1. `scripts/alter-ego.mjs` picks the file: `ALTER_EGO_STATE_FILE`, or `alter-ego-state.json` in the private folder of your home directory. The key is the 64-character hex text in `UBERBOND_PRIVATE_LIFE_KEY`.
2. Every command calls `load()`, which calls `loadPrivateState`. The file is refused if the path is inside the repository (tested: it said `private-state-may-not-enter-repository`), if the file is a link, if its permissions allow anyone else to read it, or if the key is wrong (tested: `private-state-authentication-failed`). With no key it says the key is required.
3. `capture "text"` (`heartbeat.mjs`) makes a short id from a hash of the text, so the same sentence is not stored twice. It also returns any calm-self rule whose trigger words appear in the new text, and up to three older thoughts that match well (a score above 0.8).
4. `commit "rule" --when "a,b"` stores a rule with trigger words. It is refused without trigger words. Tested: committing a "never buy a new tool" rule, then capturing "thinking to buy another tool", printed the rule back with its date.
5. `seed file.md` cuts a document into passages of at most 700 characters, ignoring passages shorter than five real words, and stores them marked `document`.
6. `reflect` builds a question from the last 7 days (up to 40 thoughts, your own words first). It sends that to the model, expects JSON, and runs every returned line through `verifyLines`. Then it saves the result as a `reflection` record.
7. `morning` prints the newest reflection: lines, one "pushback", unfinished threads, and new guesses about you to confirm or reject.
8. `confirm`, `reject "what is true"`, `forget` and `profile` manage the guesses.
9. Each command saves the whole state again. Saving writes a new temporary file and renames it, with owner-only permissions. The file on disk is an AES-256-GCM envelope. I searched the saved file for a captured sentence and found nothing, so the text is not stored in plain form.

## The fact filter (the part that works best)

`verifyLines` keeps a line only if it cites at least one record that exists, and every number written as digits in the line also appears in the cited records. I fed it a fake model with four lines. "You said 5 km" was kept. "You ran 7 km" was dropped (`NUMBER_NOT_IN_SOURCES`). A line with no source and a line citing a record that does not exist were dropped (`UNCITED`). A guess citing a missing record was dropped (`NO_VALID_SOURCE`). The morning text ends with a count of what was blocked.

Limits: only digits are checked. A claim in words ("you skipped many times") or a wrong word is not tested against the source. A line may also cite a guess that is still unconfirmed (`lookup` accepts hypotheses that are not rejected), so a model's own guess can support a model's own line.

Guesses behave as promised: a rejected guess is kept as "rejected", the same claim is refused later (`OWNER_REJECTED_BEFORE`), and your correction becomes a stated memory. Forgetting a thought also removes every guess that cited it, and every correction that referred to it. You cannot forget a guess by its own id (`NOT_FOUND`); you reject it instead.

## How the two paths open the private life store (the open owner decision)

Both programs call the same two functions in `personal-civilization-private-operator.mjs`: `loadPrivateState` and `savePrivateState`. Both check `founderAuthorized(authorization)`. That check only looks at three fields of an object: subject `FOUNDER`, grant `PRIVATE_LIFE_STATE`, and a valid date. Anyone who can call `founderAuthorization()` gets such an object. It checks nothing about a person.

- **The founder command** (`scripts/personal-civilization-private.mjs`, `runFounderInteractiveSession`) is where the presence test lives. It needs a real terminal on input and output, then you must type exactly `OPEN MY PRIVATE LIFE STATE`. Only then it creates the authorization, and it lasts for that process. Its default file is `life-state.json`.
- **Alter Ego** (`scripts/alter-ego.mjs`, lines 34 and 39) calls `founderAuthorization()` itself on every load and save. There is no terminal test and no confirmation phrase. Anything that can run the script with the key set can open the store, including a scheduled job. Its default file is a different one, `alter-ego-state.json`, but it uses the same encryption and the same key variable.

The test `tests/reachability-ratchet.test.mjs` lists exactly one allowed entry, `scripts/personal-civilization-private.mjs` (also in `scripts/system-readiness.mjs:32`). I ran it: 11 pass, 2 fail. Test 3 lists five modules that it says became reachable from an unattended path: the private operator, capture, core, decision loop and model graph. Test 2 fails with the same cause. I did not change anything. Note that the test judges by imports, so it cannot tell whether a person is present at run time. That is why the decision is still yours. The README is right that nobody should switch this off without your decision.

## Numbers and rules worth knowing

- Reflection window 7 days, at most 40 recent thoughts, at most 15 older related ones. A model should return 3 to 5 morning lines and at most 3 guesses (this is only asked in the prompt, not enforced).
- Search is BM25 (a standard word-weighting method) with a light Arabic clean-up: diacritics removed, letter variants merged, the article "ال" cut. Tested: the Arabic word for "buying" is stored as a short stem.
- A model call is capped at 1,200 tokens and asks for JSON. The default model name is written in the code (`google/gemini-helium`, `model.mjs:5`). The key defaults to the text `proxy-injected`, which suits a sandbox that adds the real key.
- `MODEL_OUTPUT_NOT_JSON` and `NOTHING_NEW_TO_REFLECT_ON` end a reflection without saving. After 7 quiet days a reflection says there is nothing new (tested).

## Watch out

- The offline "morning" can look finished and is not: it repeats your words.
- The 14-day goal in the README needs a channel to your phone. Nothing here reaches a phone; `grep` found no other caller of `src/alter-ego/`.
- Every command rewrites the whole file, and two commands at once could overwrite each other. Not tested.
- The page gives no sign that its memory is outside the encrypted store.

## If you want to change something

- Rules for what a line may say: `verifyLines` in `heartbeat.mjs`.
- Which model and how to call it: `model.mjs`; the question text is `buildReflectionRequest` and `VOICE_RULES` in `heartbeat.mjs`.
- The privacy decision: `founderAuthorization` use in `scripts/alter-ego.mjs` and the allowlist in `scripts/system-readiness.mjs`.
