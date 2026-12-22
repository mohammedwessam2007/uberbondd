import copy, json, os, sys, tempfile, threading, unittest, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import budget, router  # noqa: E402

ROOT = os.path.dirname(HERE)


def fake_upstream(name, calls, usage=None, fail=False):
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            calls.append((name, body, self.headers.get("Authorization")))
            if fail:
                self.send_response(500); self.send_header("Content-Length", "0"); self.end_headers(); return
            if body.get("stream"):
                lines = [b'data: {"choices":[{"delta":{"content":"hi"}}]}\n\n']
                if usage:
                    lines.append(b"data: " + json.dumps({"choices": [], "usage": usage}).encode() + b"\n\n")
                lines.append(b"data: [DONE]\n\n")
                data = b"".join(lines)
                self.send_response(200); self.send_header("Content-Type", "text/event-stream")
            else:
                obj = {"choices": [{"message": {"role": "assistant", "content": name}}]}
                if usage:
                    obj["usage"] = usage
                data = json.dumps(obj).encode()
                self.send_response(200); self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)

    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


class BudgetTest(unittest.TestCase):
    def test_reproduces_published_ergo_size(self):
        b = budget.budget(budget.load(os.path.join(ROOT, "ergo-config.json")),
                          budget.load(os.path.join(ROOT, "pocket.config.json")))
        self.assertAlmostEqual(b["total_params_b"], 1100, delta=30)
        self.assertAlmostEqual(b["active_params_b"], 55, delta=4)
        self.assertTrue(b["ram_ok"])
        self.assertLess(b["storage_gb"], 200)
        self.assertGreater(b["tokens_per_s"], 0.1)
        self.assertLess(b["tokens_per_s"], 5)


class RouterTest(unittest.TestCase):
    def setUp(self):
        self.calls = []
        self.tmp = tempfile.mkdtemp()
        self.local = fake_upstream("local", self.calls)
        self.remote = fake_upstream("ergo", self.calls, usage={"prompt_tokens": 1000, "completion_tokens": 2000})
        os.environ["TEST_OR_KEY"] = "sk-test"
        self.start()

    def start(self, **over):
        cfg = copy.deepcopy(router.load_cfg(os.path.join(ROOT, "pocket.config.json")))
        rc = cfg["router"]
        rc.update(listen_port=0, ledger=os.path.join(self.tmp, "ledger.jsonl"), api_key_env="TEST_OR_KEY",
                  local_url=f"http://127.0.0.1:{self.local.server_port}/v1/chat/completions",
                  remote_url=f"http://127.0.0.1:{self.remote.server_port}/v1/chat/completions")
        rc.update(over)
        self.srv = router.serve(cfg)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.ledger = router.Ledger(rc["ledger"])

    def tearDown(self):
        for s in (self.srv, self.local, self.remote):
            s.shutdown(); s.server_close()

    def chat(self, text, model="pocket-auto", **extra):
        body = {"model": model, "messages": [{"role": "user", "content": text}], **extra}
        req = urllib.request.Request(f"http://127.0.0.1:{self.srv.server_port}/v1/chat/completions",
                                     json.dumps(body).encode(), {"Content-Type": "application/json"})
        with urllib.request.urlopen(req) as r:
            return r.headers.get("X-Pocket-Route"), r.read()

    def test_default_stays_local_and_free(self):
        route, _ = self.chat("hello")
        self.assertTrue(route.startswith("local"))
        self.assertEqual(self.calls[-1][0], "local")
        self.assertEqual(self.ledger.month_spend(), 0)

    def test_prefix_escalates_strips_prefix_and_books_cost(self):
        route, _ = self.chat("/ergo fix this race condition", max_tokens=2000)
        self.assertTrue(route.startswith("ergo"))
        name, body, auth = self.calls[-1]
        self.assertEqual(name, "ergo")
        self.assertEqual(body["model"], "amazon/ergo-1.0")
        self.assertEqual(body["messages"][-1]["content"], "fix this race condition")
        self.assertEqual(auth, "Bearer sk-test")
        self.assertAlmostEqual(self.ledger.month_spend(), 1000 / 1e6 * 1 + 2000 / 1e6 * 3)

    def test_keyword_and_length_escalate(self):
        self.assertTrue(self.chat("please design a system for X", max_tokens=100)[0].startswith("ergo"))
        self.assertTrue(self.chat("x" * 7000, max_tokens=100)[0].startswith("ergo"))

    def test_force_local_beats_ergo_model(self):
        route, _ = self.chat("/local quick one", model="ergo")
        self.assertTrue(route.startswith("local"))
        self.assertEqual(self.calls[-1][1]["messages"][-1]["content"], "quick one")

    def test_cap_blocks_remote_and_falls_back(self):
        self.ledger.add(4.99, 0, 0, "amazon/ergo-1.0")
        route, _ = self.chat("/ergo big task")  # worst-case estimate exceeds the $0.01 left
        self.assertIn("fallback", route)
        self.assertEqual(self.calls[-1][0], "local")
        self.assertAlmostEqual(self.ledger.month_spend(), 4.99)

    def test_no_key_never_calls_remote(self):
        del os.environ["TEST_OR_KEY"]
        route, _ = self.chat("/ergo hi", max_tokens=10)
        self.assertIn("fallback", route)
        self.assertTrue(all(c[0] == "local" for c in self.calls))

    def test_remote_error_falls_back_local(self):
        self.remote.shutdown(); self.remote.server_close()
        self.remote = fake_upstream("ergo", self.calls, fail=True)
        self.srv.shutdown(); self.srv.server_close(); self.start()
        route, _ = self.chat("/ergo hi", max_tokens=10)
        self.assertIn("fallback:remote-error", route)
        self.assertEqual(self.ledger.month_spend(), 0)

    def test_streaming_passthrough_books_usage(self):
        route, data = self.chat("/ergo stream please", stream=True, max_tokens=10)
        self.assertTrue(route.startswith("ergo"))
        self.assertIn(b"[DONE]", data)
        self.assertTrue(self.calls[-1][1]["usage"]["include"])
        self.assertAlmostEqual(self.ledger.month_spend(), 0.007)

    def test_models_endpoint(self):
        with urllib.request.urlopen(f"http://127.0.0.1:{self.srv.server_port}/v1/models") as r:
            ids = [m["id"] for m in json.load(r)["data"]]
        self.assertEqual(ids, ["pocket-auto", "ergo", "local"])


if __name__ == "__main__":
    unittest.main()
