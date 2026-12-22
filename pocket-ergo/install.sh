#!/data/data/com.termux/files/usr/bin/bash
# Pocket-Ergo installer for Termux on Android (built for OnePlus 15 / ColorOS 17).
# Installs build tools, compiles llama.cpp's server, downloads the local model named in
# pocket.config.json. Free; downloads ~5 GB. Safe to re-run.
set -euo pipefail
cd "$(dirname "$0")"

pkg update -y
pkg install -y git cmake clang python curl termux-api || pkg install -y git cmake clang python curl

LLAMA="$HOME/llama.cpp"
if [ ! -d "$LLAMA" ]; then
  git clone --depth 1 https://github.com/ggml-org/llama.cpp "$LLAMA"
fi
cmake -S "$LLAMA" -B "$LLAMA/build" -DCMAKE_BUILD_TYPE=Release -DLLAMA_CURL=OFF
cmake --build "$LLAMA/build" --config Release -j "$(nproc)" --target llama-server

read_cfg() { python -c "import json,os;c=json.load(open('pocket.config.json'));print(os.path.expanduser(c['local_model']['$1']))"; }
MODEL_FILE="$(read_cfg file)"
MODEL_URL="$(read_cfg url)"
mkdir -p "$(dirname "$MODEL_FILE")"
if [ ! -s "$MODEL_FILE" ]; then
  echo "Downloading local model (~4.7 GB)..."
  curl -L --fail -C - -o "$MODEL_FILE.part" "$MODEL_URL"
  mv "$MODEL_FILE.part" "$MODEL_FILE"
fi

chmod +x start.sh stop.sh
echo
echo "Installed. Next:"
echo "  1) ./start.sh                      (local AI, offline)"
echo "  2) python bench_flash.py --save    (10-min storage test for Pocket-Ergo)"
echo "  3) python budget.py                (fit + speed prediction)"
