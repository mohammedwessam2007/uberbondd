# Pocket-Ergo — Amazon Ergo on a OnePlus 15 (ColorOS 17)

Truth class: **WORKING TOOLKIT + UNMEASURED RESEARCH TARGET.** The router, benchmark and budget
calculator are tested. A literal on-phone Ergo build does not exist yet.

## What is ready now

| Piece | What it does | Cost |
|---|---|---|
| `router.py` | One OpenAI-compatible endpoint on the phone (`http://127.0.0.1:8088/v1`). Each message goes to the **local model** (offline) or **real Amazon Ergo** (`amazon/ergo-1.0` on OpenRouter), with a hard monthly cap. | local free; Ergo $1 / $3 per M tokens |
| `bench_flash.py` | 10-minute sustained random-read test of the phone's storage, the make-or-break number for running Ergo itself on the phone. | free |
| `budget.py` | Uses Ergo's real `config.json` to predict RAM, storage and tokens/s for your settings. | free |
| `pocket.config.json` | Every setting: model, threads, context, routing rules, keywords, spend cap, compression bits, expert counts. | — |

## Install (about 20 minutes, mostly downloading)

1. Install **Termux from F-Droid or its GitHub releases**, not the Play Store version, which is outdated.
2. ColorOS keeps Termux alive only if you allow it. In Settings → Battery, find Termux, allow background activity and turn off automatic optimization for it. Then lock Termux in the recent-apps screen. Exact menu names vary between ColorOS versions.
3. In Termux:
   ```bash
   pkg install -y git
   git clone -b ccr-74c20644-fgzf1s https://github.com/mohammedwessam2007/uberbondd
   cd uberbondd/pocket-ergo
   bash install.sh
   ./start.sh
   ```
4. In any chat app that supports an OpenAI-compatible endpoint, set the base URL to `http://127.0.0.1:8088/v1`. Any API key works for the local endpoint. Choose a model:
   - `pocket-auto` decides per message
   - `ergo` always uses real Ergo
   - `local` always stays offline

## Using real Ergo
```bash
export OPENROUTER_API_KEY=sk-or-...   # your key; never commit it
./stop.sh && ./start.sh
```
- Start a message with `/ergo` to force Ergo, or `/local` to force the local model.
- In `pocket-auto` mode, a message goes to Ergo automatically if the conversation is longer than 6000 characters or the last message contains a keyword from `escalate_keywords`.
- `monthly_cap_usd` (default **$5**) is enforced from a local ledger. Before each call the router estimates the worst-case cost. If that would break the cap, or if no key is set, the message silently goes to the local model instead.
- Check spending with `curl http://127.0.0.1:8088/status`.

## Running Ergo itself on the phone (Phase 2 research)

Ergo has 1.1T parameters, of which 55B are used per token. It has 64 layers; 63 of them choose 8 of 256 experts per token, plus 1 shared expert. Only 16 layers look at the whole conversation; the other 48 look back 512 tokens. The plan:

1. Calibrate on your own tasks.
2. Remove about half of the experts.
3. Compress unevenly: about 2.5 bits for always-on parts and frequently used experts, about 1.5 bits for rarely used ones.
4. Use 6 experts per token instead of 8.
5. Repair the quality loss by fine-tuning on full Ergo's answers.
6. Read the experts from phone storage as needed.

`budget.py` with default settings: **15.6 / 16 GB RAM, about 126 GB of storage, about 0.4 tokens/s** at an *assumed* 4 GB/s with a 0.6 slowdown factor for heat. Ergo always reasons before answering, so expect **1–2 hours per answer**. That makes it an overnight offline worker, not a chat.

Steps, each with a point where we stop if it fails:
1. `python bench_flash.py --save`, then `python budget.py`. If the sustained speed is below about 1.2 GB/s, the on-phone plan is dead; use the router only.
2. Build the pruned, compressed weights on a rented large-memory or GPU machine. **This needs a spending decision.**
3. Add Ergo support (alternating whole-conversation and 512-token attention layers, sigmoid top-k routing, expert output norm) to llama.cpp, and stream experts from storage.
4. Score the result against full Ergo on held-out tasks before trusting it.

License, per the model card's summary: you may run, fine-tune, modify and redistribute it, including commercially, under Amazon's acceptable use policy. Read the full `LICENSE.md` on Hugging Face before step 2.

## Tests
`python -m unittest tests/test_pocket.py`: 10 tests covering Ergo size reproduction, routing, prefixes, spend cap, missing key, remote failure, streaming usage and the model list. Upstream servers are faked; the tests make no real API calls.
