#!/usr/bin/env python3
"""Pocket-Ergo router: one OpenAI-compatible endpoint on the phone.

Point any chat app at http://127.0.0.1:8088/v1 . Each request goes either to the local
model (llama.cpp, offline, free) or to real Amazon Ergo on OpenRouter (online, paid,
hard monthly cap). Choose per message:
  model "local" / "ergo" / "pocket-auto"   or prefix a message with /local or /ergo.
In pocket-auto, long or hard prompts escalate to Ergo; everything else stays local.
Standard library only, so it runs in plain Termux Python.
"""
import datetime, json, os, sys, urllib.error, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS = ["pocket-auto", "ergo", "local"]


def load_cfg(path=None):
    with open(path or os.path.join(HERE, "pocket.config.json")) as f:
        return json.load(f)


class Ledger:
    def __init__(self, path):
        self.path = os.path.expanduser(path)
        os.makedirs(os.path.dirname(self.path), exist_ok=True)

    def month_spend(self, month=None):
        month = month or datetime.date.today().strftime("%Y-%m")
        total = 0.0
        if os.path.exists(self.path):
            with open(self.path) as f:
                for line in f:
                    try:
                        e = json.loads(line)
                    except ValueError:
                        continue
                    if e.get("month") == month:
                        total += e.get("usd", 0.0)
        return total

    def add(self, usd, tokens_in, tokens_out, model):
        e = {"ts": datetime.datetime.now().isoformat(timespec="seconds"),
             "month": datetime.date.today().strftime("%Y-%m"),
             "usd": round(usd, 6), "in": tokens_in, "out": tokens_out, "model": model}
        with open(self.path, "a") as f:
            f.write(json.dumps(e) + "\n")


def last_user_text(body):
    for m in reversed(body.get("messages", [])):
        if m.get("role") == "user":
            c = m.get("content")
            if isinstance(c, str):
                return c
            if isinstance(c, list):
                return " ".join(p.get("text", "") for p in c if isinstance(p, dict))
    return ""


def strip_prefix(body, prefix):
    for m in reversed(body.get("messages", [])):
        if m.get("role") == "user" and isinstance(m.get("content"), str):
            if m["content"].lstrip().startswith(prefix):
                m["content"] = m["content"].lstrip()[len(prefix):].lstrip()
            return


def decide(body, rc):
    """Return 'local' or 'remote' and why."""
    model = body.get("model", "pocket-auto")
    text = last_user_text(body).lstrip()
    if text.startswith(rc["force_local_prefix"]):
        strip_prefix(body, rc["force_local_prefix"])
        return "local", "prefix"
    if text.startswith(rc["escalate_prefix"]):
        strip_prefix(body, rc["escalate_prefix"])
        return "remote", "prefix"
    if model == "local":
        return "local", "model"
    if model == "ergo":
        return "remote", "model"
    total_chars = sum(len(m.get("content", "")) for m in body.get("messages", []) if isinstance(m.get("content"), str))
    if total_chars > rc["escalate_if_prompt_chars_over"]:
        return "remote", "long-prompt"
    low = text.lower()
    if any(k.lower() in low for k in rc["escalate_keywords"]):
        return "remote", "keyword"
    return "local", "default"


def estimate_usd(body, rc):
    chars = sum(len(json.dumps(m)) for m in body.get("messages", []))
    tin = chars / 3.0
    tout = body.get("max_tokens") or rc["default_max_tokens_for_estimate"]
    return tin / 1e6 * rc["price_in_per_m"] + tout / 1e6 * rc["price_out_per_m"]


def usage_usd(usage, rc):
    tin = usage.get("prompt_tokens", 0)
    tout = usage.get("completion_tokens", 0)
    return tin, tout, tin / 1e6 * rc["price_in_per_m"] + tout / 1e6 * rc["price_out_per_m"]


def make_handler(cfg, ledger):
    rc = cfg["router"]

    class H(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):
            sys.stderr.write("[pocket] " + fmt % args + "\n")

        def cors(self):
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")

        def send_json(self, code, obj, route=None):
            data = json.dumps(obj).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            if route:
                self.send_header("X-Pocket-Route", route)
            self.cors()
            self.end_headers()
            self.wfile.write(data)

        def do_OPTIONS(self):
            self.send_response(204)
            self.cors()
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self):
            if self.path.rstrip("/") in ("/v1/models", "/models"):
                return self.send_json(200, {"object": "list", "data": [
                    {"id": m, "object": "model", "owned_by": "pocket-ergo"} for m in MODELS]})
            if self.path.rstrip("/") == "/status":
                return self.send_json(200, {"month_spend_usd": round(ledger.month_spend(), 4),
                                            "monthly_cap_usd": rc["monthly_cap_usd"],
                                            "remote_model": rc["remote_model"],
                                            "api_key_present": bool(os.environ.get(rc["api_key_env"]))})
            self.send_json(404, {"error": "not found"})

        def do_POST(self):
            if self.path.rstrip("/") not in ("/v1/chat/completions", "/chat/completions"):
                return self.send_json(404, {"error": "not found"})
            try:
                body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
            except ValueError:
                return self.send_json(400, {"error": "bad json"})
            route, why = decide(body, rc)
            if route == "remote":
                problem = self.remote_blocker(body)
                if problem:
                    if rc["fallback_to_local_if_remote_fails"]:
                        self.log_message("ergo blocked (%s); using local", problem)
                        route, why = "local", "fallback:" + problem
                    else:
                        return self.send_json(402, {"error": problem}, "blocked")
            if route == "remote":
                ok = self.forward(body, rc["remote_url"], rc["remote_model"], remote=True, why=why)
                if ok or not rc["fallback_to_local_if_remote_fails"]:
                    return
                why = "fallback:remote-error"
            self.forward(body, rc["local_url"], "local", remote=False, why=why)

        def remote_blocker(self, body):
            if not os.environ.get(rc["api_key_env"]):
                return f"no {rc['api_key_env']} set"
            left = rc["monthly_cap_usd"] - ledger.month_spend()
            if estimate_usd(body, rc) > left:
                return f"monthly cap ${rc['monthly_cap_usd']} would be exceeded (${left:.2f} left)"
            return None

        def forward(self, body, url, model, remote, why):
            out = dict(body)
            out["model"] = model
            headers = {"Content-Type": "application/json"}
            if remote:
                headers["Authorization"] = "Bearer " + os.environ[rc["api_key_env"]]
                headers["X-Title"] = "pocket-ergo"
                if out.get("stream"):
                    out["usage"] = {"include": True}
            req = urllib.request.Request(url, json.dumps(out).encode(), headers)
            route = ("ergo" if remote else "local") + ":" + why
            try:
                resp = urllib.request.urlopen(req, timeout=rc["timeout_s"])
            except (urllib.error.URLError, OSError) as e:
                if remote:
                    self.log_message("ergo error: %s", e)
                    return False
                self.send_json(502, {"error": f"local model not reachable: {e}. Is start.sh running?"}, route)
                return True
            with resp:
                if out.get("stream"):
                    self.send_response(200)
                    self.send_header("Content-Type", "text/event-stream")
                    self.send_header("X-Pocket-Route", route)
                    self.send_header("Transfer-Encoding", "chunked")
                    self.cors()
                    self.end_headers()
                    usage = None
                    for line in resp:
                        if remote and line.startswith(b"data: {") and b'"usage"' in line:
                            try:
                                usage = json.loads(line[6:]).get("usage") or usage
                            except ValueError:
                                pass
                        self.wfile.write(b"%x\r\n%s\r\n" % (len(line), line))
                        self.wfile.flush()
                    self.wfile.write(b"0\r\n\r\n")
                else:
                    data = resp.read()
                    usage = None
                    if remote:
                        try:
                            usage = json.loads(data).get("usage")
                        except ValueError:
                            pass
                    self.send_response(resp.status)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(data)))
                    self.send_header("X-Pocket-Route", route)
                    self.cors()
                    self.end_headers()
                    self.wfile.write(data)
                if remote:
                    if usage:
                        tin, tout, usd = usage_usd(usage, rc)
                    else:  # no usage reported: book the worst-case estimate so the cap stays safe
                        tin, tout, usd = 0, 0, estimate_usd(body, rc)
                    ledger.add(usd, tin, tout, rc["remote_model"])
            return True

    return H


def serve(cfg):
    rc = cfg["router"]
    srv = ThreadingHTTPServer((rc["listen_host"], rc["listen_port"]), make_handler(cfg, Ledger(rc["ledger"])))
    print(f"Pocket-Ergo router on http://{rc['listen_host']}:{rc['listen_port']}/v1  (models: {', '.join(MODELS)})", flush=True)
    return srv


if __name__ == "__main__":
    serve(load_cfg(sys.argv[1] if len(sys.argv) > 1 else None)).serve_forever()
