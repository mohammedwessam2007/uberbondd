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

## Creativity engine (`Prompts.kt`, `Evolve.kt`)
- **Evolve** (quality-diversity search, all on the phone):
  1. Seed with Verbalized Sampling: the model must list only ideas a typical AI would propose with p < 0.05 (Zhang et al., ICML 2026, report 1.6-2.1x more creative diversity).
  2. A harsh low-temperature judge scores Originality / Value / Coherence; incoherent ideas are dropped.
  3. An archive culls near-duplicates.
  4. Diverse elites breed: mostly local mutations, plus a few far crossovers through a random distant domain.
  5. After N generations, a final ranking picks a champion, which is developed in depth.
  It takes minutes and keeps the screen on while it runs. The scores come from the model judging its own ideas, so treat them as a sorting aid, not proof of quality.
- **Storm**: names the 3 obvious ideas, skips them, then gives 12 ordered from bold to insane.
- **Collide**: two random distant domains out of 130+ built in, plus any you add; fuses deep mechanisms from both.
- **Invert**: flips 6 hidden assumptions.
- **Mutate**: 12 operators (×1000, opposite customer, no electricity, merge with an organism…).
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
