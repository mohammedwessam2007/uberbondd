# Install MedSnap 1.2-oneplus (side by side — your current MedSnap stays)

1. Open `MedSnap-1.2-oneplus.apk` on the phone → Install (allow "install unknown apps" for the app you opened it with, once).
2. A second icon appears: **MedSnap Final**. Your old **MedSnap** is untouched and keeps its data.
3. Open MedSnap Final, allow Camera, Microphone and Notifications, paste your OpenRouter key in Settings ⚙ (same as before).
4. About 20 seconds after the first launch it quietly checks the phone. You only see a message if something needs fixing, with the fix written in plain words. You can also run it any time: Settings ⚙ → **Check this phone** → **Share report** sends it to whoever helps you.

When you are happy with MedSnap Final you may remove the old MedSnap yourself (that deletes only the old app's own settings). Nothing requires it.

Why side by side: the old app was signed with a key that is not available, and Android refuses to update an app signed with a different key. If that original key (a file called `debug.keystore` from the computer that built it) is ever found, the same source builds an in-place update with `-Pmedsnap.upgrade=true`.

Shortcut / Plus Key: map it to the shortcut **"MedSnap: Snap"** of MedSnap Final. If a key-mapper app uses the raw action `com.medsnap.app.SNAP` while both apps are installed, Android may ask which one to use.
