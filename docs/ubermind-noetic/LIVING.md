# UberMind as a living organism: how to use it every day

UberMind now does more than answer. It remembers what you decided and asks later what actually happened. It learns which lenses really help *you*, and it brings that evidence back the next time you face something similar.

```
you ask ─► routed through doctrines, Greene, EQ, 890 ideas, library ─► an AI answers (your subscription)
   ▲                                                                       │
   │                                                                  auditor checks it
   │                                                                       │
similar question later ◄─ "YOUR HISTORY" evidence ◄─ learning ◄─ outcome you record ◄─ 3 weeks later: "what happened?"
```

## Where you use it

| Place | How the answer is written | What you do |
|---|---|---|
| **Claude Code** (either Claude subscription) | Claude, inside the session | Start the message with `um:` (or create `~/.ubermind/ACTIVE` to make every real question go through UberMind). Recording, history and the once-a-day follow-up question are automatic. Tell Claude what happened in plain words, and it records the outcome (skill `ubermind-living`). |
| **Terminal, any subscription** | Claude Code, Codex CLI (ChatGPT Plus login) or Gemini CLI (Google login) | `node scripts/ubermind-ask.mjs "question"` uses the first one installed. If one hits its usage limit, it moves to the next. Choose one with `--with codex` or `--with gemini`. `node scripts/ubermind-ask.mjs doctor` shows what is installed. |
| **Browser or phone, any subscription** | You paste it from the Claude, ChatGPT or Gemini app | In Reason, press **Claude**, **ChatGPT** or **Gemini**: the protocol is copied and the app opens. Paste the answer back and press Audit answer. It is recorded with that subscription's name. |
| **Browser or phone, API key** (optional, off by default) | OpenRouter with your key | Living → Answers. Free models by default. |

Subscriptions do not come with API keys, so a web page cannot call them by itself. That is why the page uses copy and paste, and the terminal uses each company's own command-line tool, which signs in with your subscription. Nothing here switches between accounts to get around a usage limit. Moving from one company's tool to another when one is out of quota is ordinary fallback across your own logins.

## Set up in one command

```
node scripts/ubermind-setup.mjs --pack <corpus pack folder>   # first time: builds the vault, then a checklist
node scripts/ubermind-setup.mjs                               # any time: what is ready and what is missing
node scripts/ubermind-setup.mjs --always-on | --only-um       # every real question, or only "um:" messages
```

It installs nothing, makes no network calls and touches no accounts. Each ✗ line says the exact fix.

## Bring your past thinking (chat and note import)

1. Export your history:
   - ChatGPT: Settings → Data controls → Export.
   - Claude: Settings → Privacy → Export data.
   Unzip the file you receive; it contains `conversations.json`.
2. Import:
   - `node scripts/ubermind-living.mjs import-chats --chatgpt <conversations.json> --claude <conversations.json> --notes <Obsidian or notes folder> --dry-run` (then again without `--dry-run`);
   - or Living → Notes → **Import chats or notes** on the page or phone.

Only **your own messages** come in. Assistant replies are never filed as your thoughts. Each message keeps the date you wrote it, is linked to the doctrines and founder ideas that share its words, and appears in the universe. Duplicates are skipped, and very short messages ("ok thanks") are not counted as thoughts. Importing the same export on two devices merges without duplicates. Nothing leaves the machine.

## Your own forecasts (calibration)

After asking, say what you expect and how sure you are, before it plays out:
- open the decision → **Your forecast**; or
- `node scripts/ubermind-living.mjs expect <id> better 70`; or
- simply tell Claude ("I think it'll go as expected, 70 %"), and the hook asks for it.

When you record the outcome, your forecasts are scored with a Brier score (0 is perfect, 0.25 is coin-flip guessing). After five, UberMind tells you whether you tend to be overconfident or underconfident, and shows that as evidence on similar future questions. `calibration` (or Learned → Your forecasts) shows it. A forecast made after the outcome is refused, because it would not be a forecast.

## The daily loop

- **Morning:** `node scripts/ubermind-living.mjs brief` (or Living → Brief) shows:
  - decisions waiting for "what happened?";
  - the lenses helping you most and the ones misleading you;
  - an idea of the day from the 890, picked from ideas that share words with your recent questions and notes.
- **When something real comes up:** ask it with `um:`, `ubermind-ask` or Reason. It becomes a decision (`D-…`) with a follow-up date 21 days later.
- **When it plays out:** record the outcome: better, as expected, worse or unknown. Add which lenses helped and which misled, and what happened in your words. If it hasn't played out yet, snooze it a week.
- **Any time:** save a thought as a note. It appears in the universe next to the doctrines and founder ideas that share its words.

## What "learning" means here (and what it does not)

- For each lens, its helped and misled counts become a lift between −1 and +1, starting from a neutral prior and shrunk toward 0 until about 5 outcomes exist. Two lucky results cannot dominate.
- Lift is shown as evidence ("YOUR HISTORY …") on similar future questions. The answering AI must engage it. It does not silently reorder routing, and it never decides for you.
- Similar past decisions are found by shared situation (for example, partner conflict) and are shown with what actually happened.
- Nothing is inferred from silence: no outcome recorded means no learning from that decision.

## Your data

- **Claude Code and terminal:** `~/.ubermind/living.json`. Browser or phone: that browser's local storage.
- **Moving it between devices:**
  - Same Wi-Fi: run `node scripts/ubermind-serve.mjs` on the computer. On the phone, open Living → Sync → **Sync with computer** and type the 6-digit pairing code it prints. Both sides end with every record.
  - Anywhere: export, then import and merge (Living → Sync → Export / Import).
  - Terminal: `node scripts/ubermind-living.mjs export file.json` and `… import file.json`.
  - Merging keeps every record; where the same decision was edited on two devices, the newest edit wins.
- Never in git, never uploaded. The optional API mode sends the protocol to OpenRouter only when you switch it on.

## Phone setup (once)

1. On the computer that has the vault: `node scripts/ubermind-serve.mjs`. It prints an address such as `http://192.168.1.20:8765/Noetic/`.
2. On the phone, on the same Wi-Fi, open that address and choose *Add to Home screen*.
3. From then on it opens like an app and works offline: the server and network are no longer needed. Living → Sync → "Keep the whole library on this device" caches every passage.

The server is local to your Wi-Fi and stops with Ctrl+C. Nothing is published. Files are served read-only. The single write, the ledger merge:
- needs the pairing code;
- accepts only requests from the page itself;
- locks after 5 wrong codes;
- never deletes a record.

`--no-sync` turns it off.

## Commands

```
node scripts/ubermind-living.mjs brief | due | list | show <id> | learned | path
node scripts/ubermind-living.mjs ask "question"
node scripts/ubermind-living.mjs outcome <id> better --helped C01,E22 --misled C14 --note "what happened"
node scripts/ubermind-living.mjs snooze <id> 7
node scripts/ubermind-living.mjs note "a thought" --tags partner,money
node scripts/ubermind-living.mjs export <file> | import <file>
node scripts/ubermind-living.mjs expect <id> <better|as-expected|worse> <percent> | calibration
node scripts/ubermind-living.mjs import-chats [--chatgpt f] [--claude f] [--notes dir] [--file f] [--dry-run]
node scripts/ubermind-setup.mjs [--pack dir] [--always-on | --only-um]
node scripts/ubermind-ask.mjs [--with claude|codex|gemini] "question" | doctor
node scripts/ubermind-serve.mjs [--port 8765] [--local] [--no-sync]
```
