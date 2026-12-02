#!/data/data/com.termux/files/usr/bin/bash
for p in llama router; do
  f="$HOME/.pocket-ergo/$p.pid"
  [ -f "$f" ] && kill "$(cat "$f")" 2>/dev/null && rm -f "$f"
done
command -v termux-wake-unlock >/dev/null && termux-wake-unlock || true
echo "Stopped."
