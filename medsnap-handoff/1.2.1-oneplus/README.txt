MedSnap 1.2.1-oneplus — final defect-closure build (supersedes 1.2-oneplus)

What changed from 1.2 (one fix, nothing else):
  The AI address in Settings can be edited, and the app allows plain http:// traffic because the
  Wi-Fi camera needs it. If that address ever started with http://, 1.2 would have sent your AI key
  unencrypted. 1.2.1 only sends the key over https:// (or to this phone itself). Otherwise the answer
  stops with "AI address must start with https:// (Settings)". It also no longer follows a server
  redirect from https to http. The default OpenRouter address is already https, so normal use is unchanged.

Install: same as 1.2. It installs OVER 1.2 ("MedSnap Final") and keeps settings, key and data
(same package com.medsnap.app.sxs, same signing key, higher version 10). Your original MedSnap app is not touched.

Putting the parts back together (Drive limits each file to about 7 MB, so the APK is in 42 parts):
  Windows:   copy /b MedSnap-1.2.1-oneplus.apk.part* MedSnap-1.2.1-oneplus.apk
             certutil -hashfile MedSnap-1.2.1-oneplus.apk SHA256
  Mac/Linux: cat MedSnap-1.2.1-oneplus.apk.part* > MedSnap-1.2.1-oneplus.apk && shasum -a 256 MedSnap-1.2.1-oneplus.apk
  Expected APK SHA-256: 7687702eba4433087dfa7eaba65e8b8aceb8c8113a917d777cc8183486bfa6cf

Checks run on this build (in the cloud, NOT on your phone): unit tests 23 pass / 1 skipped (the live
test runs only with explicit setup); the new key-safety test fails on 1.2 and passes on 1.2.1; lint 0 errors;
release build OK; signature verified; 16 KB alignment OK. Still not tested on a physical OnePlus 15.
Source change: 1.2-to-1.2.1.patch (applies to the 1.2 source in the 1.2 folder).
