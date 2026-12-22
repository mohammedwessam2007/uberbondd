# MedSnap 1.1-final — upgrade compatibility and install

## Upgrade compatibility: BLOCKED
The installed MedSnap was signed by the original build computer's debug key (certificate SHA-256 eb05001c…).
That key is not in the source archive. This APK is signed with a different debug key (768f8270…).
Android refuses to install an app over an existing one with a different signature, so it cannot
replace your current install in place. Settings and data stay safe because Android blocks the install and does not overwrite anything.
Uninstalling is not recommended, because it deletes the app's saved settings (including the API key).

To unblock without losing data, either:
1. Find `debug.keystore` from the computer that built the original (usually `~/.android/debug.keystore`, or `C:\Users\<you>\.android\debug.keystore`).
   With that key, the same source rebuilds into an APK that upgrades in place (versionCode 8 > installed). Keep the key private.
2. Or accept a side-by-side install: change the application ID so both apps coexist, then re-enter settings in the new copy.

## Install (when the signing is compatible, or on a phone without MedSnap)
1. Copy `MedSnap-FINAL.apk` to the phone.
2. Open it in Files; allow "install unknown apps" for Files when Android asks.
3. Open MedSnap and grant Camera, Microphone and Notifications. The capture notification stays visible while it runs.
4. In settings, paste your OpenRouter key. Model default: `deepseek/deepseek-v4.1-flash-1017:nitro`.
   Cloud answers cost money per question on your OpenRouter account.
No root, bootloader unlock, Shizuku, developer mode or Google services required.
