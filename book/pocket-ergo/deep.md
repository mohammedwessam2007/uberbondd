# Pocket-Ergo: what the code really does

Written on 22 December 2026 after reading the source. Read in full: `pocket-ergo/router.py`, `budget.py`, `bench_flash.py`, `install.sh`, `start.sh`, `stop.sh`, `research/analyze.py`, `research/fetch.py`, `research/ERGO_EXPERT_STRUCTURE_2026-12-02.md`, `pocket.config.json`. Read in part: `ergo-config.json` and `tests/test_pocket.py` (test names and a few tests; I ran all 10). [Back to the chapter](README.md).

## The short truth

There are two separate things here.

1. **A working router** (`router.py`, 249 lines, Python standard library only). It listens on the phone at `127.0.0.1:8088` and looks like an OpenAI-style chat address. Each message goes either to a small local model (a llama.cpp server on port 8080) or to a paid cloud model, `amazon/ergo-1.0`, through OpenRouter.
2. **A calculator and a test for a plan that does not exist yet**: running the 1.1 trillion parameter Ergo on the phone by reading pieces ("experts") from flash storage as needed. `budget.py` does arithmetic. `bench_flash.py` measures how fast the storage reads. No code loads or runs Ergo on the phone.

## What happens, step by step (router)

1. A chat app posts to `/v1/chat/completions`.
2. `decide` chooses the route in this order: the text starts with `/local` (local), starts with `/ergo` (remote), the model name is `local` or `ergo`, the prompt is over 6,000 characters (remote), a keyword is present ("architecture", "refactor the whole", "hard bug", "prove", "design a system") (remote), otherwise local.
3. For remote, `remote_blocker` refuses if there is no `OPENROUTER_API_KEY`, or if the worst-case cost of this request is more than what is left of the monthly cap (5 dollars). On refusal it uses the local model.
4. `forward` sends the request on. A remote call that fails to connect, or fails with an HTTP error, falls back to the local model.
5. After a remote answer, the real token use is read and a line is added to a ledger file (`~/.pocket-ergo/ledger.jsonl`). If the cloud did not report usage, the router books a worst-case estimate (8,000 output tokens, about 2.4 cents) so the cap is never under-counted.

## Numbers and rules worth knowing

- Prices in the config: 1 dollar per million input tokens, 3 dollars per million output tokens. These are config values; I did not check them against OpenRouter.
- Input tokens are estimated as characters divided by 3 (`estimate_usd`). Not measured.
- Budget model for Ergo: 1,105 billion parameters total and 56.8 billion active, against the published 1,100 and 55 (`python3 budget.py`; a test also checks this). RAM need 15.6 GB of 16 GB, so only 0.4 GB spare. Each token needs 4.99 GB of flash reads.
- I changed the storage speed in the model to see the effect. Tokens per second and minutes for 3,000 reasoning tokens: 1.2 GB/s gives 0.14 and 362 min. 2.5 GB/s gives 0.27 and 182 min. 4 GB/s (the assumed value) gives 0.42 and 119 min. 12 GB/s gives 1.0 and 50 min.
- Measured weight study (`research/ERGO_EXPERT_STRUCTURE_2026-12-02.md`): 3 layers and 32 experts each. The experts are almost at right angles to each other, so there is no shared core to compress. The note's own verdict is FALSIFIED for the idea of large hidden redundancy. It says activation-aware methods were not tried.

## Tested by me

- All 10 tests in `tests/test_pocket.py` pass (10.5 s). They use a fake local and a fake remote server.
- `budget.py` runs and prints the figures above.
- `bench_flash.run` with a 0.2 GB file and 6 seconds in my scratch folder gave 1.6 GB/s. This is a container disk, not a phone, and not the real test. The battery temperature file does not exist there, so it printed "?".
- I started the router against a fake local server. A plain request went local (`X-Pocket-Route: local:default`).
- Not tested: a real OpenRouter call, `install.sh`, `start.sh`, `stop.sh`, the research scripts (they need large downloads), and anything on a phone.

## Watch out

- **Any web page can use the router.** Every reply carries `Access-Control-Allow-Origin: *`, and there is no password. I sent a request with a foreign `Origin` header and it was accepted (`router.py`, method `cors` of class `H`). A page open in the phone's browser could ask for model `ergo` and use the cap (5 dollars a month) if the key is set.
- **Newer chat apps send message text as a list of parts.** `decide` finds a `/ergo` prefix inside such a list, but `strip_prefix` only edits plain strings, so the words "/ergo" reach the model. The 6,000 character rule counts only plain strings, so a 7,000 character list message stayed local in my test.
- **The storage verdict does not match the budget.** `bench_flash.py` says "PROMISING" at 2.5 GB/s and above, but `budget.py` at 2.5 GB/s predicts about 3 hours per answer. Even 12 GB/s gives about 50 minutes. "Promising" only describes the disk, not a usable assistant.
- The README says the storage number "decides whether the research continues". The numbers above and the weight study suggest the plan stays slow at any realistic speed, and the weight study already ruled out compression by merging experts. The storage test is cheap, but it is not the only deciding fact.
- `bench_flash.py` reads with one thread and one request at a time, and tries to clear the page cache with `posix_fadvise`. That may not work on Android, so the figure may be too high or too low. A 16 MB read is also close to one expert (about 21 MB at 2.5 bits per weight), which is reasonable.
- `bench_flash.py --save` stores the result in `pocket.config.json`, a tracked file.
- The ledger has no lock. Two answers finishing at the same time could both pass the cap check. The cap is a soft limit.
- `install.sh` clones llama.cpp from GitHub and downloads a 4.7 GB model with no hash check. `research/fetch.py` downloads parts of Ergo from Hugging Face. Neither ran here.

## If you want to change something

- Routing rules and cap: `pocket.config.json`, section `router`.
- Local model: section `local_model` (used by `install.sh` and `start.sh`).
- To test a different storage speed: set `device.flash_read_gbps` and run `budget.py`.
