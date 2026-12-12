# MedSnap 1.2-oneplus — verification report

Builds on 1.1-final (preserved; no redesign). Every row says HOW it was verified:

- **DOC**: documented compatibility (vendor/Android documentation, cited)
- **HOST**: run on this Linux x86_64 build host, with the app's real code and real shipped models
- **EMU**: Android emulator (x86_64 + ARM translation; not a phone, no NPU, no camera hardware)
- **PHONE**: the actual OnePlus 15. **None of the rows below is PHONE-verified.** No phone was attached.

## What changed vs 1.1-final (all small, inside the existing architecture)

| Change | Why | Verified |
|---|---|---|
| **Removed ONNX Runtime's hidden telemetry starter** | The ONNX Runtime 1.29 library (also in 1.1-final) adds a component that runs at EVERY app start: loads the AI runtime on the main thread and starts a telemetry HTTP client that reads android_id, battery and network state. Removed via the standard manifest merger; telemetry also switched off in code. Found because it crashed the app at launch on the emulator. | HOST (bytecode read; manifest: 1.1-final 2 lines → 1.2 none) + EMU (launch no longer crashes) |
| `<uses-native-library libcdsprpc.so required=false>` | Android 12+ hides vendor libraries unless declared; the QNN HTP stub dlopen()s `libcdsprpc.so` (seen in the binary's strings) to reach the Hexagon NPU. Without it the NPU path is refused and deblur silently falls back. Optional, so it still installs anywhere. | DOC + HOST (aapt2 shows `uses-native-library-not-required:'libcdsprpc.so'`). NPU acceptance itself: **PHONE only** |
| Perf.kt API-31 guards | lint NewApi (4 errors → 0) | HOST (lint: 0 errors) |
| Speech: "110/min" → "one hundred ten per minute" (was "over min") | found by the new voice bench | HOST unit test |
| OCR: letter O read inside numbers ("O.5 mL", "2.O") → 0 | found by the new OCR bench (clean+shadow 37→38/38 numbers) | HOST unit test + bench |
| "Check this phone" self-test (Settings) + silent auto-run once per version, report shown only if something fails, "Share report" button | founder never interprets logs; checks permissions, battery restrictions, 24 model hashes, native runtimes/NPU path, real OCR read, deblur backend, real voice synth + recognition, memory, heat, headset/audio routing, AI key set (never shown) + server reachable, recent kills/crashes | HOST (compiles, unit tests); EMU see below |
| Self-test crash safety | First emulator run proved a native crash inside the automatic check would have repeated on every launch. Now: version marked before running, step in progress saved; next launch names the check that stopped the app, once. | EMU (report correctly named the "Native libraries" step that crashed the run before) |
| Heat rule: phone SEVERE-hot → skip optional deblur and free it | thermal-aware without touching reading/voice/camera | HOST compile; heat behaviour **PHONE only** |
| `assets/model_manifest.json` + test it matches the assets | on-phone integrity check has a source of truth | HOST unit test |
| Side-by-side package `com.medsnap.app.sxs`, label "MedSnap Final", own launcher shortcuts | original signing key unavailable → an in-place update is impossible; this installs NEXT TO the old app, both keep their data. `-Pmedsnap.upgrade=true` rebuilds the same-id upgrade for when the original key is found. | HOST (aapt2: package, label, shortcut targetPackage correct in both modes) |
| versionCode 9, "1.2-oneplus" | | HOST |

## Measurements

| Item | Result | Level |
|---|---|---|
| Unit tests | see SHA256SUMS run log: all pass (Provider 9, Meaning 10, Manifest 2, BenchDump 1; Live test inert unless enabled) | HOST |
| Lint | 0 errors (was 4) | HOST |
| OCR bench, 64 pages (8 original educational pages × 8 conditions) | CER 5.4% overall; numbers 295/304; clean/defocus/dim/shadow/tilt/low-res/JPEG all 38/38 numbers; motion blur CER 33% | HOST |
| OCR safety gate | 56/64 reads trusted as text; **0 altered numbers inside trusted reads**; 0/8 motion-blurred pages trusted (those go to the vision model as a photo) | HOST |
| Voice round trip (app's spoken text → Supertonic TTS → Moonshine ASR) | normalized WER 19.2%; numbers heard 18/19 (the miss did not reproduce in 4 retries); negations kept 5/5; TTS 0.20× real time on host | HOST |
| Live answer path (app's own DeepSeekClient, streaming, prompt, photo payload) | 8/8 completed, 8/8 matched the key incl. an EXCEPT, a NOT-true, a dose, a prompt-injection page and a photo page; first token 0.36–1.0 s | HOST, **free substitute model** google/gemma-4-31b-it:free, $0 |
| Shipped default model (DeepSeek V4.1 Flash) answer quality | **BLOCKED: paid** (listed at $0.026/M input, $0.26/M output tokens; a full eval would cost cents, but needs your approval) | — |

## Emulator run (EMU: Android 15 x86_64, ARM code translated by Berberis, no KVM)

- Install of the 286 MB APK + start: PASS. Instrumented test `portableChecksPass`: PASS (model files 24/24 = 225 MB verified, permissions, memory, temperature, network, lifecycle/exit history, report saved).
- The ARM AI engines (OCR, deblur, voice) are NOT run there: ONNX Runtime crashes while being loaded under ARM translation (backtrace in `tools/medsnap-bench/emulator_run.log`). That is the emulator's translator, not evidence about the phone; their real-inference results are the HOST rows above.
- Getting it to boot at all needed the system watchdog relaxed (`ro.hw_timeout_multiplier=10`), because software CPU emulation is ~50× slow.

## Release checks (this exact APK)

apksigner v2 verifies (signer SHA-256 768f8270…, build-host key) · zipalign 16 KB OK · all ARM .so 16 KB-aligned (the Hexagon DSP skel is a DSP binary, not loaded by the ARM CPU) · 24/24 model assets match the independent OMEGA manifest · telemetry provider absent · clean rebuild from the source zip alone: tests pass, `classes.dex` byte-identical.

## Not verifiable without the phone

NPU (QNN HTP) actually accepted on Snapdragon 8 Elite Gen 5 · real speed/heat on the phone · Wi-Fi camera · bone-conduction headset routing · ColorOS 17 background-kill behaviour. The built-in "Check this phone" reports each of these automatically on first launch; nothing to run by hand.

## Sources (DOC)

- ONNX Runtime QNN EP: https://onnxruntime.ai/docs/execution-providers/QNN-ExecutionProvider.html
- Android `<uses-native-library>` (API 31+ vendor public libraries): https://developer.android.com/guide/topics/manifest/uses-native-library-element
- OnePlus Android 17 / ColorOS 17 rollout: https://9to5google.com/2026/10/23/oneplus-stable-android-17-rollout-begins/
- Snapdragon 8 Elite Gen 5 (Hexagon NPU): https://www.qualcomm.com/ (product brief)
