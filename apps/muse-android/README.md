# Muse: private, offline, creative brainstorming for Android

Built for a OnePlus 15 (16 GB RAM, ColorOS 17); works on any arm64 phone running Android 12 or newer.

## Privacy
- **The AI runs on the phone.** Model inference never uses the network.
- **Web search is the only network use** (`WebSearch.kt`, the only file that opens connections). Only the search query and plain GET requests for result pages leave the phone; ideas, vault, conversation and settings never do. Master switch Off / Auto / Always, plus optional "ask before each search" with an editable query.
- Sources: Wikipedia API, GDELT news API (≤1 request per 5 s), Hacker News Algolia API, and optionally Brave Search (your key) or your own SearXNG. DuckDuckGo is deliberately not used: it answers automated requests with a CAPTCHA.
- Ideas and settings stay in the app's private storage; `allowBackup=false` plus data-extraction rules keep them out of cloud backup and device transfer.
- Optional: hide content from screenshots and the recent-apps preview (on by default) and require fingerprint/PIN to open.

## Fresh information
In Auto mode the on-phone model first decides (one line, `SEARCH: …` or `NO_SEARCH`, with today's date in the prompt) whether the message needs current facts. The app searches, reads the top pages, keeps the paragraphs most relevant to the query (about 5,000 characters), and gives them to the model as numbered sources to cite. Sources appear under the answer and open in the browser.

## Brain
Any GGUF chat model that llama.cpp (pinned at `ee46715`) supports. Pick the file with the system file picker; it is memory-mapped in place, with a "copy into app" fallback. Suggested: Mistral Nemo 12B Instruct Q4_K_M, Gemma 4 12B Q4_K_M, Qwen3 8B Q4_K_M.

## Creativity engine (`engine.cpp`, `Antislop.kt`, `Evolve.kt`, `Prompts.kt`)
Muse 2 stacks everything that makes open models creative instead of relying on one model:

**1. Brain.** The recommended brain is Gemma 4 12B Heretic: the strongest creative-writing model in the 12B class, with refusals removed by abliteration (Heretic). An optional **critic** model from a different family (Qwen 3.5 9B) judges Evolve's ideas, so the brain never grades its own homework. Only one model is in RAM at a time; Evolve swaps them.

**2. Sampler stack in the native engine.** It applies, in order: penalties, then **DRY** (kills repeated phrasing), then **top-nσ** (keeps very hot sampling coherent), then min-p, then **XTC** (skips the most predictable token), then temperature. All of it is driven by the Chaos dial.

**3. Anti-slop backtracking** (Paech et al., Antislop, arXiv 2510.15061). Banned phrases are never emitted: when the model starts one, the engine rewinds the KV cache to where the phrase began, bans that token there and resamples. There are two lists:
- **Prose slop**: tapestry, delve, game-changer, and similar.
- **Idea tropes**: blockchain, AR, nanobots, quantum, space mirrors, and similar.

The trope list comes straight from our bench, where 12B models drifted into exactly those clichés. Terms that appear in your own topic are allowed, and you can add your own.

**4. Evolve v2** (quality-diversity search):
  0. Mine real, little-known mechanisms from 3 random distant fields as raw material (at low temperature, so the facts stay accurate).
  1. Seed with Verbalized Sampling (only ideas a typical AI would give with p < 0.05) plus grounding rules: a real mechanism, buildable today, no sci-fi, no generic "an app that…".
  2. The critic scores Originality / Value / Coherence, with harsh rules (seen before → originality at most 4; sci-fi → coherence at most 3).
  3. Near-duplicates are culled, and diverse elites are selected.
  4. Breeding uses 14 mechanism-level operators (who pays vs who gets paid, waste streams, laws as engines, no screen…) plus far crossovers through a named real mechanism.
  5. **Web prior-art check**: each finalist's content is searched, and the critic says EXISTS / PARTIAL / NEW. Ideas that already exist drop to the back. No frontier chatbot checks its own ideas against the live web.
  6. The champion is developed in depth.

Scores are model judgements, a sorting aid rather than proof.
- **Storm**: names the 3 obvious ideas, skips them, then gives 12 ordered from bold to insane.
- **Collide**: two random distant domains out of 130+ built in, plus any you add; fuses deep mechanisms from both.
- **Invert**: flips 6 hidden assumptions.
- **Mutate**: 12 playful operators (×1000, opposite customer, no electricity, merge with an organism…).
- **Council**: five specialists answer in sequence, then a synthesis builds hybrids.
- **Chat**: open conversation.
- **Chaos dial**: raises temperature, loosens min-p, and turns up XTC (which excludes the most predictable next word) and the presence penalty. Advanced mode exposes every knob.

## Build
```
./gradlew testReleaseUnitTest assembleRelease          # fetches the pinned llama.cpp
./gradlew assembleRelease -PmuseLlamaDir=/path/llama.cpp   # or use a local checkout
```
Host engine test (real tiny model): `cmake -S hosttest -B /tmp/ht -DLLAMA_DIR=/path/llama.cpp && cmake --build /tmp/ht && /tmp/ht/hosttest model.gguf`.

## Verified vs not verified
Verified: engine generate/stop/UTF-8/error paths on a host CPU with a real model; 24 JVM unit tests (7 for the Evolve loop with a scripted model) (prompts, decision parsing, real HN and Wikipedia responses, HTML extraction, passage selection); a live test (`-PmuseLive=true`) fetched Hacker News results and read a real article page; APK builds and is v2-signed with arm64 libs.
Not verified: running on a real phone (no device or emulator was available), speed on a OnePlus 15, quality of any specific model, and how reliably a given model follows the SEARCH/NO_SEARCH format. Wikipedia and GDELT rate-limited this cloud machine's shared IP, so their live calls were not exercised here.
The release APK is signed with a local debug key; an update signed with a different key needs an uninstall, so export the Vault first.
