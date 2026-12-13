MedSnap 1.2.5-oneplus (supersedes 1.2.4; includes everything from it)

New in 1.2.5: speech AND camera input. Spoken questions are now heard by NVIDIA Parakeet (runs on the phone, offline).
  - Measured on the same test audio: drug-heavy questions 11% -> 4% words wrong; about half a second per question
    on a test computer (phone speed not measured). Whisper large-v3-turbo was equally accurate but ~5x slower.
  - The quick model (Moonshine) still handles "stop talking", "snap it" and interruptions instantly, and takes over
    while Parakeet loads (a few seconds after the app starts listening) or if it ever fails.
  - The app is now 947 MB (the speech model is 660 MB). Model: NVIDIA parakeet-tdt-0.6b-v2, CC BY 4.0.

Install: installs OVER 1.2 - 1.2.4 ("MedSnap Final"), keeps settings and data (same package com.medsnap.app.sxs,
same signing key, version 14). The original MedSnap app is not touched.

Join the 139 parts:
  Windows:   copy /b MedSnap-1.2.5-oneplus.apk.part* MedSnap-1.2.5-oneplus.apk
  Mac/Linux: cat MedSnap-1.2.5-oneplus.apk.part* > MedSnap-1.2.5-oneplus.apk
Check: SHA-256 must equal SHA256SUMS.txt.
Not tested on a real OnePlus 15 (none available to the builder).
