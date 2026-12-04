# Startup, offline use and mobile

## Start (desktop)

Fastest: `node scripts/ubermind-setup.mjs --pack <corpus pack folder>` builds everything and prints a checklist. Otherwise:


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

- **Opening and installing:** on the computer run `node scripts/ubermind-serve.mjs` (read-only, your Wi-Fi only). Open the printed `http://<computer-ip>:8765/Noetic/` on the phone and choose *Add to Home screen*. After the first visit it works offline as an app, and your living ledger stays on the phone. Details: LIVING.md.
- **Gestures:** one-finger drag orbits, two-finger pinch zooms, tap selects, double-tap flies in.
- **Layout below 820 px:** instruments become a bottom sheet, the inspector becomes a sheet, and the modes become a horizontally scrolling strip (it fades at the edge to show there are more).
- **Performance:** run Control → **Measure this device** once. It measures each rendering profile on the phone's own GPU and recommends one. Or choose Control → Rendering profile → **light** on older phones. It caps pixel density and stops background passage prefetch, so passages load only when needed.

Mobile verification in this release: a 390 × 844 touch viewport in headless Chromium (screenshots `mob-*.png`). It has not been tried on a physical phone; see KNOWN_LIMITATIONS.
