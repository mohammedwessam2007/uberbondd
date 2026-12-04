---
name: ubermind-living
description: Use UberMind as a living decision partner. Use when the founder asks a real life/business/relationship decision with um:, tells you what happened after an earlier decision, wants his daily brief, wants to save a thought or idea, asks what UberMind has learned about him, or wants to sync with the Noetic page or his phone.
---

# UberMind living ledger

UberMind learns from what actually happens to the founder, not from what it predicted. Every routed question becomes a decision record (`D-…`). Weeks later the founder says what happened, and his outcomes become evidence the router shows on similar future questions.

Ledger: `~/.ubermind/living.json` (or `$UBERMIND_LIVING`). CLI: `node scripts/ubermind-living.mjs <command>`.

## When the founder…
- **asks a real decision with `um:`**: the prompt hook already records the decision and injects `YOUR HISTORY` when he has relevant outcomes. Engage that history in the answer: say which past outcome supports or contradicts your advice.
- **tells you what happened** (even casually: "the talk with my partner went well, the Taleb thing was useless"):
  1. Find the decision with `list` or `due`.
  2. Run `outcome <id> <better|as-expected|worse|unknown> --helped <codes> --misled <codes> --note "<his words>"`.
  3. Use only lens codes that were in that decision (`show <id>`).
  4. Ask him which lenses helped if it isn't clear. Never guess helped or misled.
- **gives his own forecast** ("I think it'll go well, 70 %"): run `expect <id> <better|as-expected|worse> <percent>`. Only before the outcome; afterwards it is not a forecast. `calibration` shows how often his confidence matches reality (Brier score).
- **wants his past chats or notes in UberMind**: he exports from ChatGPT (Settings → Data controls → Export) or Claude (Settings → Privacy → Export data), unzips, then run `import-chats --chatgpt <conversations.json> --claude <conversations.json> --notes <folder>`. Use `--dry-run` first. Only his own messages are imported.
- **says it hasn't played out yet**: run `snooze <id> <days>`.
- **wants his brief / "what's up today"**: run `brief` and present it. When follow-ups are due, ask him about them.
- **shares a thought or idea to keep**: run `note "<text>" --tags a,b`. The note is linked lexically to doctrines and founder ideas. Say the links are vocabulary overlap, not proof.
- **asks what UberMind has learned**: run `learned`. Explain that lift is shrunk toward 0 until about 5 outcomes exist.
- **wants it on the phone or in the browser**: run `export <file>`, then import that file in the Noetic page under Living → Sync. To bring phone records back, export them there, then run `import <file>` here. Merging keeps everything; the newest version of each record wins.

## Rules
- Record his words, not your interpretation. A ledger entry is his evidence, not yours.
- An outcome is never inferred from silence. Unknown stays `unknown`.
- Learning shows evidence on later routes; it never silently overrides the router or his choice.
- Private by default: the ledger stays on his machines. Never commit it to git or send it anywhere.
