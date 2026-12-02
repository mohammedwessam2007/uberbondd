#!/data/data/com.termux/files/usr/bin/bash
# Starts the local model server and the Pocket-Ergo router in the background.
# To enable real Ergo, first:  export OPENROUTER_API_KEY=sk-or-...   (spend is capped in pocket.config.json)
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p "$HOME/.pocket-ergo"
command -v termux-wake-lock >/dev/null && termux-wake-lock || true

cfg() { python -c "import json,os;c=json.load(open('pocket.config.json'));print(os.path.expanduser(str(c['local_model']['$1'])))"; }
"$HOME/llama.cpp/build/bin/llama-server" -m "$(cfg file)" --host 127.0.0.1 --port "$(cfg port)" \
  -c "$(cfg ctx)" -t "$(cfg threads)" --alias local > "$HOME/.pocket-ergo/llama.log" 2>&1 &
echo $! > "$HOME/.pocket-ergo/llama.pid"

python router.py > "$HOME/.pocket-ergo/router.log" 2>&1 &
echo $! > "$HOME/.pocket-ergo/router.pid"

sleep 2
echo "Running. Chat app endpoint: http://127.0.0.1:8088/v1   models: pocket-auto | ergo | local"
echo "Spend/status: curl http://127.0.0.1:8088/status     Logs: ~/.pocket-ergo/*.log"
[ -n "${OPENROUTER_API_KEY:-}" ] || echo "(No OPENROUTER_API_KEY: everything stays local and free.)"
