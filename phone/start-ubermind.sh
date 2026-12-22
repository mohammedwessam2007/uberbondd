#!/data/data/com.termux/files/usr/bin/bash
# Starts the UberMind connector on this phone (Termux). Run: bash ~/ubermind/start-ubermind.sh
# It keeps your ledger on the phone and writes every decision and note into your Obsidian vault's Inbox.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
export UBERMIND_VAULT="$HERE/vault"
export UBERMIND_LIVING="${UBERMIND_LIVING:-$HOME/.ubermind/living.json}"
export UBERMIND_OBSIDIAN_DIR="${UBERMIND_OBSIDIAN_DIR:-$HOME/storage/shared/Documents/UberMind/Inbox}"
mkdir -p "$HOME/.ubermind"
TOKEN_FILE="$HOME/.ubermind/mcp-token"
if [ ! -s "$TOKEN_FILE" ]; then head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$TOKEN_FILE"; chmod 600 "$TOKEN_FILE"; fi
export UBERMIND_MCP_TOKEN="$(cat "$TOKEN_FILE")"
command -v termux-wake-lock >/dev/null && termux-wake-lock || true
[ -d "$(dirname "$UBERMIND_OBSIDIAN_DIR")" ] || echo "Note: Obsidian folder $(dirname "$UBERMIND_OBSIDIAN_DIR") not found; decisions stay in the ledger only. Run termux-setup-storage and check the path."
node "$HERE/app/scripts/ubermind-mcp-server.mjs" --port 8787 --host 127.0.0.1 &
SERVER=$!
sleep 2
echo
echo "UberMind is running on this phone."
echo "Your private connector path:  /mcp/$UBERMIND_MCP_TOKEN"
if command -v ngrok >/dev/null; then
  echo "Starting the tunnel (ngrok). Your connector URL is  https://<your ngrok domain>/mcp/$UBERMIND_MCP_TOKEN"
  ngrok http 8787 --log=stdout >/dev/null &
elif command -v cloudflared >/dev/null; then
  echo "Starting a temporary tunnel (cloudflared): the https://….trycloudflare.com address it prints + /mcp/<token> is your connector URL. It changes on every restart."
  cloudflared tunnel --url http://127.0.0.1:8787 &
else
  echo "No tunnel installed: see README-PHONE.md step 4."
fi
wait $SERVER
