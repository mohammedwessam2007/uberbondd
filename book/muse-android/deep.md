# Muse: how it really works

Written on 2026-12-22 from the source of version 5.5. Read completely: the agent loop, the session, the phone and screen tools, files, shells, storage, model calls, research, plugins, tool servers, idea engine, characters, documents, voice and the C++ engine. The screen layouts were skimmed. The app was not built or started for this page, and its 109 tests were not run.

## The short truth

Muse is two apps in one. The first is a private idea machine that runs on the phone with no cloud model. The second is a working copy of the Claude Code idea for a phone: it plans, uses 27 tools, reads the result and repeats. The code for both is complete. What is missing is the first real run on a phone.

Three things must be known before that run:

1. **The spending limit does not work with every provider.** Muse knows the price of a call only for Venice, OpenRouter and Claude. With DeepSeek, Groq, Gemini, xAI, Mistral or a custom address it records every call as 0 dollars, unless the reply itself contains a cost (`CloudClient.kt:243` and `:270`). The limits of 0.25 dollars per task and 10 dollars per month then never stop anything. Only the limit of 40 steps does.
2. **Agent mode never asks before it acts.** The rule "ask him before purchases, payments, messages to new people" is one sentence in the description of the screen tool. No code checks it. The model may follow it or not.
3. **A web page can talk to the agent.** Muse reads web pages, and the same agent can run commands and open files. With full access on, it can also open its own settings file, where the API key is stored as plain text. Nothing separates the two. This was read in the code, not tried.

## What happens when you send one message

1. `AgentSession.send` checks for a key and for money left this month. It sets the budget for this message: 0.10 dollars at most in Chat, the task limit in Plan and Agent.
2. Attached files are copied into the workspace. Short texts go straight into the message, up to 60,000 characters together. Longer ones are read in pages.
3. The mode decides the tools and the number of steps. Chat: 6 steps, looking only. Plan: 20 steps, nothing may be changed, and it ends with a plan you approve. Agent: 40 steps, everything.
4. `Agent.run` sends the talk to the main model. If the model asks for tools, all of them run at the same time, and their answers go back, cut to 7,000 characters each.
5. At 85 percent of the budget it stops using tools and writes the best answer it can. This last answer may go slightly over.
6. When the talk passes 240,000 characters, old tool results are shortened.
7. A notification keeps the work alive when you leave the app. The chat is saved as a file on the phone.

## What the agent can use

| Group | What it does | Limit in the code |
|---|---|---|
| Web | DuckDuckGo, Marginalia, papers, GitHub, news, Hacker News, Wikipedia, and every page it already read | A crawl respects robots.txt and stops at 25 pages. A single page read does not check robots.txt |
| Helpers | Up to 5 researchers at once, subagents, a coder, a scientist, a writer | A subagent gets 16 steps. They share one budget |
| Files | Read, write, edit, search, delete. Reads PDF, Word, Excel, slides, EPUB | Outside its folder a delete moves the file to `.trash`. A delete with a shell command does not |
| Commands | The phone's own shell, and real Linux through the Termux app | 10 minutes at most for one command |
| Phone | Open apps, alarms, timers, calendar, volume, torch | SMS, email, WhatsApp and calls are only filled in. You press send |
| Screen | Reads the screen as up to 180 numbered items, then taps, types, scrolls | Works only after you switch it on in Android's Accessibility settings. It can press Send buttons |
| Pictures | One picture from a text | Venice only. The price is checked first |
| Plugins | Claude Code plugins from GitHub, and remote tool servers | Texts are kept, scripts are not run, 400 KB per file |

## The offline idea machine

`Evolve.kt` first asks for real mechanisms from three random fields. Then it asks for ideas that a normal assistant would propose less than 5 times in 100. A strict second pass scores originality, value and logic. Near copies are dropped when they share 45 percent of their words. The best four are changed or crossed for four generations, five finalists are checked on the web, and ideas that already exist go to the back. The C++ engine also blocks about 70 worn-out phrases: when the model starts one, the engine goes back and forbids that word at that place.

## Watch out

- "Stop" releases the screen at once, but a command that is already running continues until it ends or reaches its time limit.
- If Android closes the app in the middle of a task, the money of that task is not added to the month.
- "All files access" is on in the settings by default, but Android still asks you once. The phone shell is available even before you agree, with less reach.
- The offline screen says "This app has no internet". That was true for version 1 only. The comment on top of `WebSearch.kt` has the same mistake.
- The README describes version 1 and counts 24 tests.
- The app is signed with a local test key. An update signed with another key needs a new install, which deletes the chats.
- The phone must have Android 12 or newer and a 64-bit ARM chip. A OnePlus 15 has both.

## If you want to change something

- Make the spending limit work for DeepSeek: add its prices next to the Venice ones in `AgentSession.send`, and let `CloudClient` stop when a price is unknown.
- Ask before risky actions: add a check at the start of `execute` in `Agent.kt`, for `bash`, `screen` and `delete_file`.
- Another provider: one line in `Providers.kt`.
- Another tool: describe it in `SPECS`, run it in `execute`, and add its name to the right group, all in `Agent.kt`.
- Keep the key safer: `Store.kt` writes and reads it as plain text in Android's settings storage; an encrypted store would go there.
