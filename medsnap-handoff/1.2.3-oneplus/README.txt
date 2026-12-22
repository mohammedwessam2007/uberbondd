MedSnap 1.2.3-oneplus — tailored to OnePlus 15 / ColorOS 17 (supersedes 1.2.2; includes everything from it)

New in 1.2.3:
  - Keep-alive checklist (Settings -> Keep MedSnap alive) adds "Never pause MedSnap if unused", checked automatically.
    Android's "Pause app activity if unused" can take back camera and microphone after a few weeks without use,
    so a hands-free snap would silently do nothing. The phone check (self-test) now reports it too.
  - Plus Key: ColorOS cannot send the OnePlus 15 Plus Key to other apps by itself. Settings now names the free
    open-source "Plus Key" app (github.com/hiddemoens/PlusKey, Apache-2.0, tested on OnePlus 15 / Android 17).
    In it, set single press -> app shortcut "Snap" (MedSnap Final). It is set up on the phone (wireless debugging
    pairing), no computer needed.

First-time setup of the AI: Settings -> "Connect OpenRouter (sign in, no typing)" -> sign in -> Authorize.

Install: installs OVER 1.2 / 1.2.1 / 1.2.2 ("MedSnap Final"), keeps settings and data (same package
com.medsnap.app.sxs, same signing key, version 12). The original MedSnap app is not touched.

Join the 42 parts:
  Windows:   copy /b MedSnap-1.2.3-oneplus.apk.part* MedSnap-1.2.3-oneplus.apk
             certutil -hashfile MedSnap-1.2.3-oneplus.apk SHA256
  Mac/Linux: cat MedSnap-1.2.3-oneplus.apk.part* > MedSnap-1.2.3-oneplus.apk && shasum -a 256 MedSnap-1.2.3-oneplus.apk
  Expected APK SHA-256: d7e74baa47776fb448cfd531e0448ac7515e53fa79b35941151e5df2106c96b3

Checks (cloud, NOT your phone): 31 unit tests pass, 1 skipped; lint 0 errors; release build, signature, 16 KB
alignment OK. Not run on a physical OnePlus 15.
