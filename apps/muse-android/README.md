# Muse: private, offline, creative brainstorming for Android

Built for a OnePlus 15 (16 GB RAM, ColorOS 17); works on any arm64 phone running Android 12 or newer.

## Privacy by construction
- **No internet permission.** The APK requests none (verify: `aapt2 dump permissions` lists only biometric permissions), so Android blocks every network connection.
- Ideas and settings stay in the app's private storage; `allowBackup=false` plus data-extraction rules keep them out of cloud backup and device transfer.
- Optional: hide content from screenshots and the recent-apps preview (on by default) and require fingerprint/PIN to open.

## Brain
Any GGUF chat model that llama.cpp (pinned at `ee46715`) supports. Pick the file with the system file picker; it is memory-mapped in place, with a "copy into app" fallback. Suggested: Mistral Nemo 12B Instruct Q4_K_M, Gemma 4 12B Q4_K_M, Qwen3 8B Q4_K_M.

## Creativity engine (`Prompts.kt`)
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
Verified: engine generate/stop/UTF-8/error paths on a host CPU with a real model; 7 JVM unit tests; APK builds, is v2-signed, and contains arm64 libs with no network permission.
Not verified: running on a real phone (no device or emulator was available), speed on a OnePlus 15, quality of any specific model.
The release APK is signed with a local debug key; an update signed with a different key needs an uninstall, so export the Vault first.
