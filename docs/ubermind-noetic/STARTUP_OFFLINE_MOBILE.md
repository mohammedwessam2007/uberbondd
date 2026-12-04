# Startup, offline use and mobile

## Start (desktop)

1. Unzip the release anywhere.
2. Open `UberMind-Vault/Noetic/index.html` in Chrome, Edge, Firefox or Safari (double-click works; there is no server, install or account).
3. The universe appears after about 1 s. Passages stream in as you use them.

Requirement: a browser with WebGL2 (any browser from 2021 or later). Without WebGL2 the page says so and points to the Markdown vault and the original `UberMind Brain.html`, both of which still work.

## Offline operation

Everything runs from local files: no network calls, no CDN, no fonts to download, no analytics. You can verify this by disconnecting the network and opening the file. Nothing in `index.html`, `noetic.js` or `noetic.css` references an external URL. The vault's Markdown opens in any editor or as an Obsidian vault. Synthesis records stay in this browser's local storage until you export them.

## Rebuilding from the pack

```
node scripts/ubermind-vault.mjs build --pack <pack dir> --out <vault dir> --replace   # whole vault + Noetic
node scripts/ubermind-noetic.mjs --vault <vault dir>                                  # Noetic only, ~2 s
```

Both refuse to write the vault inside the git repository. The corpus never goes into git.

## Mobile and tablets (Android, iPhone, iPad)

- **Opening:** phones cannot open `file://` HTML from the files app reliably. Two working options:
  - Android: copy the `UberMind-Vault` folder to the phone and open `Noetic/index.html` with a file-browser app that can launch local HTML in Chrome. Alternatively, serve it on your own Wi-Fi from a computer with `python3 -m http.server` inside the vault folder and open `http://<computer-ip>:8000/Noetic/`. That is local only and nothing is published.
  - iPhone/iPad: use the local Wi-Fi server method, or a local-file browser app.
- **Gestures:** one-finger drag orbits, two-finger pinch zooms, tap selects, double-tap flies in.
- **Layout below 820 px:** instruments become a bottom sheet, the inspector becomes a sheet, and the modes become a horizontally scrolling strip (it fades at the edge to show there are more).
- **Performance:** choose Control → Rendering profile → **light** on older phones. It caps pixel density and stops background passage prefetch, so passages load only when needed.

Mobile verification in this release: a 390 × 844 touch viewport in headless Chromium (screenshots `mob-*.png`). It has not been tried on a physical phone; see KNOWN_LIMITATIONS.
