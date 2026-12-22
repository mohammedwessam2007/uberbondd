# MedSnap 1.1-final — verification evidence

Evidence levels: L0 claim · L1 source read · L2 build · L3 host test · L4 emulator · L5 real device · L6 real use over time.

| Check | Result | Level | Evidence |
|---|---|---|---|
| Original archive integrity | PASS | L2 | 25/25 part SHA-256 OK; 216,577,363 bytes; SHA-256 40a384ae…56ca matches |
| OMEGA reference extraction | PASS | L1 | 93/93 file hashes match the OMEGA index |
| Original v9 builds unmodified | PASS | L2 | assembleRelease exit 0 (baseline-original.apk) |
| Final release build | PASS | L2 | assembleRelease exit 0; 285,933,360 bytes |
| Clean rebuild from MedSnap-FINAL-source.zip | PASS | L2/L3 | fresh extract → testReleaseUnitTest + assembleRelease exit 0 |
| APK signature valid | PASS | L2 | apksigner v2 verified; signer = this build host's debug key 768f8270… |
| zipalign (16 KB pages for .so) | PASS | L2 | zipalign -c -P 16 4 OK |
| Manifest surface unchanged vs original | PASS | L2 | aapt2 badging identical except version (permissions, SDKs, ABI) |
| 24 model assets intact | PASS | L2 | APK assets = source bytes; 24/24 match OMEGA MODEL_MANIFEST SHA-256 |
| Native libs present (arm64-v8a) | PASS | L2 | onnxruntime, QNN HTP V81, sherpa-onnx JNI, CameraX JNI |
| Speech meaning fidelity (8 tests) | PASS | L3 | `>` spoken, `.5`→0.5, −5→minus five, ranges/markdown/negation intact |
| Transcript negation protection | PASS | L3 | "is not rate given" no longer becomes "is nitrate given"; drug corrections still work |
| ASR WER regression (transcript-jvm bench) | PASS (no change) | L3 | 19.5% all / 18.6% merged, identical before/after; small synthetic set |
| Provider stream (9 MockWebServer tests) | PASS | L3 | complete, truncated→CUT OFF, finish_reason, 401, malformed, mid-stream 502, cancel, supersede, no push after failure |
| Tests fail on original code (falsifier) | CONFIRMED | L3 | original v9: 6/17 fail (leading decimal, comparison, sign, negation, truncation, push-after-failure) |
| Lint | 4 errors, pre-existing, false positive | L2 | NewApi in unchanged Perf.kt; calls only reachable when SDK ≥ 31 (pm/session null otherwise) |
| OCR accuracy bench | NOT TESTED | — | bench needs lab script dbt/lab2.py absent from archive; OCR logic unchanged (only resource close on failure) |
| Live DeepSeek V4.1 Flash answer quality / latency | BLOCKED | — | needs your OpenRouter key + spend approval |
| On-device run (OnePlus 15, ColorOS 17), camera, headset, NPU | NOT TESTED | — | no device attached; no NPU claim made |
| In-place upgrade over existing install | BLOCKED | — | original signing key not in archive (see UPGRADE-AND-INSTALL.md) |
