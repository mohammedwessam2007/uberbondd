# UberMind on your OnePlus: one connector for Claude and ChatGPT, written into Obsidian

Your phone runs UberMind itself. Claude and ChatGPT reach it through a private address and call its tools: route, search, audit, forecast, outcome, note, brief. Every decision is also written as a note into your Obsidian vault's `Inbox`. It uses your normal subscriptions; there are no API keys and no cost.

## 1. Termux (once)
1. Install **Termux** from F-Droid or GitHub. The Play Store version is outdated.
2. In Termux:
   ```
   pkg update && pkg install nodejs-lts
   termux-setup-storage
   ```
   Allow file access when asked.

## 2. UberMind files
1. From Google Drive → `UberMind` → `Phone` folder, download every `UberMind-Phone.tar.gz.part-*` file.
2. In Termux:
   ```
   mkdir -p ~/ubermind && cd ~/ubermind
   cat ~/storage/downloads/UberMind-Phone.tar.gz.part-* | tar xz
   ```

## 3. Obsidian
Have the UberMind vault open in Obsidian at `Documents/UberMind`, from `UberMind-Obsidian-1-notes.zip`. The connector writes into `Documents/UberMind/Inbox`.

## 4. A public address for the phone (pick one)
- **ngrok (recommended: the address never changes)**
  1. Make a free account at ngrok.com and copy your authtoken.
  2. In Termux:
     ```
     pkg install wget
     wget https://bin.equinox.io/c/bNyj1mQVY4c/ngrok-v3-stable-linux-arm64.tgz
     tar xzf ngrok-*.tgz -C $PREFIX/bin
     ngrok config add-authtoken <your authtoken>
     ```
  3. Your free domain is shown on the ngrok dashboard under Domains.
- **cloudflared (no account; the address changes every restart)**: `pkg install cloudflared`.

## 5. Start
```
bash ~/ubermind/start-ubermind.sh
```
It prints your private path `/mcp/<long code>`. Your connector URL is `https://<your ngrok domain>/mcp/<long code>`. **Keep it private**: anyone who has it can use your UberMind.

## 6. Connect the apps (once)
- **Claude**:
  1. Open claude.ai in Chrome, signed in, with *Desktop site* ticked.
  2. Settings → Connectors → **Add custom connector**, name *UberMind*, paste the URL.
  3. It then appears in the Claude Android app too: tap the + or tools menu in a chat and turn on UberMind.
- **ChatGPT**:
  1. Open chatgpt.com in Chrome (Desktop site).
  2. Settings → Apps (or Plugins) → add a custom MCP server with the same URL. You may first need to turn on Developer mode under Settings.
  3. Then use it in chats. If the phone app does not show it yet, use chatgpt.com in Chrome.
- **Gemini**: the Gemini app cannot use custom connectors. Use the *UberMind* Gem with the AI pack files instead.

## Daily use
- Ask in a Claude or ChatGPT chat with UberMind turned on, e.g. *"use UberMind: my partner wants more equity"*. The AI calls `ubermind_route`, answers through the protocol, audits itself, and asks for your forecast. The decision appears in Obsidian → Inbox → Decisions.
- *"UberMind brief"*: what is due and what has been helping you.
- *"That partner thing went well; the Machiavelli lens was useless"*: the outcome is recorded and the note in Obsidian updates.

## Keep it running
- Settings → Apps → Termux → Battery → **Unrestricted**. The script also holds a wake lock.
- After the phone restarts, run step 5 again. The connector URL stays the same with ngrok.
- Termux:Boot (F-Droid) can start it automatically: put `bash ~/ubermind/start-ubermind.sh` in `~/.termux/boot/start.sh`.

## Privacy
- Your ledger is at `~/.ubermind/living.json`, on the phone only.
- The tunnel carries requests from Claude or ChatGPT to your phone.
- The code is checked with a timing-safe comparison: a wrong code gets "unauthorized", and the server makes no outbound calls of its own.
