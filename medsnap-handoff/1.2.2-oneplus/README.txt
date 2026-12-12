MedSnap 1.2.2-oneplus — connect the AI without typing a key (supersedes 1.2.1)

Setting up the AI (once):
  1. Open MedSnap -> Settings -> "Connect OpenRouter (sign in, no typing)".
  2. Your browser opens OpenRouter. Sign in and tap Authorize.
  3. Tap "Back to MedSnap" (or just switch back). MedSnap says "Connected ... tested: it works".
  The key is created on your OpenRouter account and goes straight into MedSnap. Nobody types, copies or sees it.
  You can delete it any time on openrouter.ai under Keys (it is labelled "MedSnap").

If you type or paste a key instead: spaces and line breaks are removed and the key is tested the moment you tap
Save. A wrong key is reported straight away, not in the middle of studying.

Also in 1.2.1 (kept): the key is never sent over plain http://.

Install: installs OVER 1.2 / 1.2.1 ("MedSnap Final") and keeps your settings and data (same package
com.medsnap.app.sxs, same signing key, version 11). Your original MedSnap app is not touched.

Putting the parts back together (Drive limits each file to about 7 MB, so the APK is in 42 parts):
  Windows:   copy /b MedSnap-1.2.2-oneplus.apk.part* MedSnap-1.2.2-oneplus.apk
             certutil -hashfile MedSnap-1.2.2-oneplus.apk SHA256
  Mac/Linux: cat MedSnap-1.2.2-oneplus.apk.part* > MedSnap-1.2.2-oneplus.apk && shasum -a 256 MedSnap-1.2.2-oneplus.apk
  Expected APK SHA-256: 98375b6d44098ee2400c07bed01124ba0e4016d4d09d1eaa6b7860a6b53ac52a

Checks run (in the cloud, NOT on your phone): 31 unit tests pass, 1 skipped (the live test runs only with explicit
setup), including 8 new sign-in tests; lint 0 errors; release build, signature and 16 KB alignment OK. OpenRouter's
code-exchange endpoint accepted MedSnap's request format. The full sign-in (your OpenRouter login in a phone browser)
has not been run, because it needs your account.
