# MedSnap: what the handoff files really show

Written on 22 December 2026 after reading the files in `medsnap-handoff/`. The app source is not in this repository, so the source here is the set of patches. Read in full: `final/MedSnap-FINAL.patch` (code and tests, all 13 code files), `1.2.6-oneplus/1.2.5-to-1.2.6.patch`, `1.2.7-oneplus/1.2.6-to-1.2.7.patch`, `OPUS_MISSION.md`, `README.md`, `final/VERIFICATION.md`, `final/UPGRADE-AND-INSTALL.md`, `final/REASSEMBLE.txt`, `1.2-oneplus/VERIFICATION.md`, the version notes for 1.2.5 to 1.2.7, `parakeet_latency_bench.py` and the three score tables. Read in part: `1.2-oneplus` patch and the other small patches (only their file lists), `SHA256SUMS` files. Not read: the two reference texts of 0.5 and 1.1 MB, and `MedSnap-FINAL-AI-READABLE.txt` (796 KB). [Back to the chapter](README.md).

## The short truth

MedSnap is an Android app. It reads a question from the camera (text recognition on the phone), hears spoken questions (speech recognition on the phone), sends the text to a cloud model, and speaks the answer. This repository holds no app code. It holds patches that turn one version into the next, plus notes and checksums. The apps and the source are in a private Drive folder in many small parts.

**Nothing in these files was measured on a phone.** Every version note says so ("Not run on a real OnePlus 15"). All numbers come from a Linux test computer or an emulator. The cloud model that the app uses by default was never tested either; its answer quality is marked blocked because it costs money.

## What happens, step by step (as the patches show it)

1. A service on the phone (`SnapService`) takes a photo, from the phone camera or from a Wi-Fi camera stream (`MjpegReader`, `WifiCamera`).
2. Text recognition (`PpOcr`, ONNX Runtime) reads the page. A reading with confidence 0.9 or more and at least 40 letters goes on as text; otherwise the photo goes to the model as well (`1.2-oneplus/ocr_score.txt`).
3. A spoken question is heard by `Conversation`. In 1.2.5 and later, a large recogniser, Parakeet, writes the words. A small one, Moonshine, handles commands such as "snap it" and "stop talking" and takes over while Parakeet loads (`1.2.5-oneplus/README.txt`). `MedTranscript.correct` then snaps wrong words to known medical terms.
4. `DeepSeekClient` sends the text to the model with a prompt and reads the answer as a stream.
5. `MedSpeech` and `Chunker.clean` turn symbols into spoken words ("5.5" to "five point five", ">" to "more than"). The voice (`NeuralVoice`, Supertonic) reads each sentence as it arrives.

## Numbers and rules worth knowing

- Final 1.1 patch: version code 8. Versions 1.2 to 1.2.7 are codes 9 to 16 (`build.gradle.kts` lines in each patch).
- Because the original signing key is missing, 1.2.x installs next to the old app as package `com.medsnap.app.sxs`, label "MedSnap Final" (`1.2-oneplus/VERIFICATION.md`). Setting `-Pmedsnap.upgrade=true` builds a version that would replace the original, but only if signed with the original key.
- OCR test on 8 pages in 8 conditions: character error 5.4 percent overall, numbers 295 of 304 right. The 24 wrong numbers are all in the motion-blur set, and none of those pages passed the confidence gate.
- Voice round trip on the host: word error 19.2 percent, numbers 18 of 19.
- Speech recognisers on 44 synthetic utterances, after correction (`1.2.5-oneplus/asr_compare_1.2.5.txt`): drug-heavy set of 8: Moonshine 11.1 percent wrong, Parakeet 4.4 percent. Held-out set of 20: both 16.7 percent. The file itself warns that these sets are small and give about plus or minus 5 points.
- Parakeet timing on the test computer with 4 threads: 262 ms for a median utterance of 3.67 s. The phone figure of 0.1 to 0.25 s is an estimate scaled from other devices' published results (`phone_latency_estimate.txt`).
- The 1.2.7 change is only a shorter settings screen: seven options move under a button "Advanced".

## What the 1.1 patch fixed, and how it is tested

The patch has 13 code files and two test files (17 tests). The author reports that on the original code 6 of 17 fail. The fixes are:
- A leading decimal point (".5 mg") was spoken as "five" (ten times too much). Now "zero point five".
- The ">" and "<" signs were removed as markdown, so "K > 5.5" lost its meaning.
- A minus sign before a number is now spoken as "minus".
- The transcript corrector turned "is not rate given" into "is nitrate given". Words like "not", "no", numbers and units are now protected.
- A stream that ends without `[DONE]` or a finish reason is now an error ("CUT OFF"), not a short answer. Nothing is spoken after an error.
- Several background loops could run twice after stop and start. Each loop now exits when it is no longer the current thread.
- If the earpiece is removed while speaking, the answer stops instead of coming out of the loudspeaker.

## Watch out

- **The "20% to 7%" claim has no source in the files.** The 1.2.5 note says "11% to 4%". The comparison table says 11.1 to 4.4 on only 8 sentences. The 1.2.6 and 1.2.7 notes repeat "20% to 7%", and the chapter text, `book/SHIPPING.md` and `config/finish-lines/medsnap.json` copy it. I found no table with those two numbers. The raw, uncorrected figures in the table are 42.2 and 17.8 percent. Treat "20 to 7" as unverified until its test is found.
- The chapter's evidence link points to `1.2-oneplus/VERIFICATION.md`, which exists. It describes 1.2, not 1.2.7. Versions 1.2.1 to 1.2.7 have only short notes and one-line results.
- The README of each later version says it installs over earlier ones, "same signing key". That is true only for the side-by-side package. No file shows the signing key (it is a build-host debug key, whose fingerprint starts 768f8270). It cannot update the original app.
- `parakeet_latency_bench.py` has a hard-coded path from another computer's temporary folder and needs `asrbench/wav/items.json`, which is not in this repository. I did not run it.
- The 1.1 lint step shows four errors, called false positives in 1.1. The 1.2 report says they were fixed by guards.
- The mission file requires open, user-controlled use and forbids hidden use in an exam. The patches add nothing that checks this. It is a rule, not a feature.
- The evidence level is host or emulator only. The emulator could not run the AI engines at all (ONNX Runtime crashed under ARM translation).
- The chapter needs a real test: install 1.2.7, press "Check this phone", paste the report.

## If you want to change something

You need the private source. The patches here show where: speech wording in `MedSpeech.kt`, term snapping in `MedTranscript.kt`, the model prompt and stream in `DeepSeekClient.kt`, the settings in `dialog_settings.xml`, the version in `app/build.gradle.kts`. Rebuild checks: the SHA-256 lists in each folder.
