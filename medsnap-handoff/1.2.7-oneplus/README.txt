MedSnap 1.2.7-oneplus (supersedes 1.2.6; includes everything from it)

New in 1.2.7: Settings is now short (voice, language, conversation, keep alive, phone check, AI sign-in).
  Camera link, AI model, scanner options and tune-up moved under "Advanced ▸". Nothing else changed.

From 1.2.6: the "Check this phone" button (Settings) now also tests the precise speech recogniser (Parakeet):
  - confirms it loaded on this phone (if not, spoken questions still work through the quick recogniser),
  - checks it understood a spoken test sentence,
  - reports the real time it takes on this phone, and how long a typical 3.7 s question takes.
  Nothing else changed.

From 1.2.5: speech AND camera input. Spoken questions are heard by NVIDIA Parakeet (on the phone, offline).
  - Drug-heavy test questions: 20% -> 7% words wrong vs the old recogniser (after medical-term correction).
  - Speed: 262 ms per typical question measured on a 4-core test computer. Estimated for the OnePlus 15
    (Snapdragon 8 Elite Gen 5) from published results on two other devices: about 0.1-0.25 s. Not measured on
    the phone; the phone check above reports the real number.
  - Moonshine still handles commands and interruptions instantly, and stands in while Parakeet loads or if it fails.
  - 947 MB app (speech model 660 MB). Model: NVIDIA parakeet-tdt-0.6b-v2, CC BY 4.0.

Install: installs OVER 1.2 - 1.2.6 ("MedSnap Final"), keeps settings and data (same package com.medsnap.app.sxs,
same signing key, version 16). The original MedSnap app is not touched.

Join the 139 parts:
  Windows:   copy /b MedSnap-1.2.7-oneplus.apk.part* MedSnap-1.2.7-oneplus.apk
  Mac/Linux: cat MedSnap-1.2.7-oneplus.apk.part* > MedSnap-1.2.7-oneplus.apk
Check: SHA-256 must equal SHA256SUMS.txt.
Not run on a real OnePlus 15 (none available to the builder).
