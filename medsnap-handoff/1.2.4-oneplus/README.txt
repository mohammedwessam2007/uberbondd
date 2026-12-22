MedSnap 1.2.4-oneplus (supersedes 1.2.3; includes everything from it)

New in 1.2.4: your spoken questions reach the AI more accurately.
  - Doses and ranges stay exact: "0.5 mg" used to reach the AI as "0 5 mg", "2-3" as "2 3".
  - The answer letter stays ("Option C"), and small words like "to" or "not" are no longer swallowed.
  - Correct medical words are no longer "fixed" into a look-alike (intramuscular -> intravascular).
  - Measured (host, synthetic voice): word errors 25% -> 16% when asking about the page in view, 25% -> 19% otherwise.

Install: installs OVER 1.2 - 1.2.3 ("MedSnap Final"), keeps settings and data (same package com.medsnap.app.sxs,
same signing key, version 13). The original MedSnap app is not touched.
First-time AI setup: Settings -> "Connect OpenRouter (sign in, no typing)".

Join the 42 parts:
  Windows:   copy /b MedSnap-1.2.4-oneplus.apk.part* MedSnap-1.2.4-oneplus.apk
  Mac/Linux: cat MedSnap-1.2.4-oneplus.apk.part* > MedSnap-1.2.4-oneplus.apk
  Android:   any file manager that can join split files, or open the folder on a computer.
Check: SHA-256 must equal SHA256SUMS.txt.
Not tested on a real OnePlus 15 (none available to the builder).
