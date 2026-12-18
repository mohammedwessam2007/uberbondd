"""End-to-end tests for every HYPER-NOUS layer.

Run: python3 -m unittest discover -s .nous/tests

Most tests build a throwaway git repository with its own copy of the .nous
engines, so they exercise the real CLIs (hooks, worktrees, mutation, fuzzing)
without touching the host repository.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
import textwrap
import unittest
from pathlib import Path

NOUS = Path(__file__).resolve().parents[1]
REPO = NOUS.parent
sys.path.insert(0, str(NOUS))

import gauntlet as G  # noqa: E402
import causal_kernel as K  # noqa: E402

MARK = "TO" + "DO"          # assembled so this file passes its own gate
HOLE = "?" + "H1"
EMPTY_CATCH = "catch (e) {" + "}"


def sh(cmd, cwd, stdin=None, env=None, timeout=600):
    return subprocess.run(cmd, cwd=cwd, input=stdin, capture_output=True, text=True, timeout=timeout,
                          env={**os.environ, "NOUS_ORACLE_OFFLINE": "1", **(env or {})})


class TempRepo:
    def __init__(self):
        self.dir = Path(tempfile.mkdtemp(prefix="nous-test-"))
        (self.dir / ".nous").mkdir()
        for f in NOUS.glob("*.py"):
            shutil.copy2(f, self.dir / ".nous" / f.name)
        shutil.copy2(NOUS / ".gitignore", self.dir / ".nous" / ".gitignore")
        (self.dir / ".nous" / "reflexes").mkdir()
        self.git("init", "-q", "-b", "main")
        self.git("config", "user.email", "t@example.invalid")
        self.git("config", "user.name", "nous-test")

    def git(self, *args):
        res = sh(["git", *args], self.dir)
        if res.returncode != 0:
            raise AssertionError(res.stderr)
        return res.stdout

    def write(self, rel, text):
        p = self.dir / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(textwrap.dedent(text).lstrip("\n"), encoding="utf-8")
        return p

    def commit(self, msg="c"):
        self.git("add", "-A")
        self.git("commit", "-q", "-m", msg)

    def py(self, script, *args, stdin=None, env=None):
        return sh([sys.executable, str(self.dir / ".nous" / script), *args], self.dir, stdin=stdin, env=env)

    def close(self):
        sh(["git", "worktree", "prune"], self.dir)
        shutil.rmtree(self.dir, ignore_errors=True)


MATH_SRC = """
export function inRange(x, lo, hi) {
  return x >= lo && x < hi;
}
"""
STRONG_TEST = """
import test from 'node:test';
import assert from 'node:assert/strict';
import { inRange } from '../src/math.mjs';
test('inRange', () => {
  assert.equal(inRange(5, 0, 10), true);
  assert.equal(inRange(0, 0, 10), true);
  assert.equal(inRange(10, 0, 10), false);
  assert.equal(inRange(-1, 0, 10), false);
  assert.equal(inRange(11, 0, 10), false);
});
"""
WEAK_TEST = """
import test from 'node:test';
import assert from 'node:assert/strict';
import { inRange } from '../src/math.mjs';
test('inRange', () => { assert.equal(inRange(5, 0, 10), true); });
"""


class AntiLazyTests(unittest.TestCase):
    def test_hook_blocks_marker_and_empty_catch_with_exit_2(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / "lazy.mjs"
            body = f"export function f() {{\n  // {MARK}: finish\n  try {{ g(); }} {EMPTY_CATCH}\n}}\n"
            target.write_text(body, encoding="utf-8")
            payload = json.dumps({"tool_name": "Write", "tool_input": {"file_path": str(target), "content": body}})
            res = sh([sys.executable, str(NOUS / "gauntlet.py"), "--anti-lazy"], REPO, stdin=payload)
            self.assertEqual(res.returncode, 2, res.stderr)
            self.assertIn("DEFERRED_WORK_MARKER", res.stderr)
            self.assertIn("SWALLOWED_ERROR", res.stderr)
            self.assertIn(":2 ", res.stderr)
            self.assertIn(":3 ", res.stderr)

    def test_hook_passes_clean_code_and_ignores_docs(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / "ok.mjs"
            body = "export const add = (a, b) => a + b;\n"
            target.write_text(body)
            for path, content in ((target, body), (Path(tmp) / "notes.md", f"{MARK} list\n")):
                payload = json.dumps({"tool_name": "Write", "tool_input": {"file_path": str(path), "content": content}})
                res = sh([sys.executable, str(NOUS / "gauntlet.py"), "--anti-lazy"], REPO, stdin=payload)
                self.assertEqual(res.returncode, 0, res.stderr)

    def test_edit_payload_reports_file_absolute_line(self):
        with tempfile.TemporaryDirectory() as tmp:
            target = Path(tmp) / "e.ts"
            target.write_text("const a = 1;\nconst b = 2;\nconst c = x as any;\n")
            payload = json.dumps({"tool_name": "Edit", "tool_input": {"file_path": str(target),
                                  "old_string": "const c = 3;", "new_string": "const c = x as any;"}})
            res = sh([sys.executable, str(NOUS / "gauntlet.py"), "--anti-lazy"], REPO, stdin=payload)
            self.assertEqual(res.returncode, 2)
            self.assertIn("e.ts:3 [TYPE_ESCAPE]", res.stderr)

    def test_rule_catalogue(self):
        cases = {
            "a.py": ("def f():\n    pass\n", "STUB_BODY"),
            "b.py": ("try:\n    x()\nexcept Exception:\n    pass\n", "SWALLOWED_ERROR"),
            "c.mjs": ("p.catch(() => {})\n", "SWALLOWED_ERROR"),
            "d.mjs": ("throw new Error('Not " + "implemented');\n", "NOT_IMPLEMENTED"),
            "e.mjs": ("// ... " + "rest of the code\n", "TRUNCATION"),
            "f.mjs": (f"const h = 1; // {HOLE}\n", "UNCOLLAPSED_HOLE"),
            "g.rs": ("fn f() { unsafe { x() } }\n", "TYPE_ESCAPE"),
            "h.py": ("import y  # " + "type:" + " ignore\n", "TYPE_ESCAPE"),
            "i.mjs": ("// " + "@ts-" + "ignore\nconst a = 1;\n", "TYPE_ESCAPE"),
        }
        for name, (src, rule) in cases.items():
            rules = {f["rule"] for f in G.scan_text_for_laziness(src, name)}
            self.assertIn(rule, rules, name)
        self.assertEqual(G.scan_text_for_laziness("fn f() {\n  // SAFETY: bounds checked\n  unsafe { x() }\n}\n", "ok.rs"), [])
        self.assertEqual(G.scan_text_for_laziness(f"const label = '{MARK}';\n", "s.mjs"), [])


class EGraphAndSmtTests(unittest.TestCase):
    def simp(self, e):
        return G.render(G.simplify(G.parse_expr(e, "js")))

    def test_saturation(self):
        self.assertEqual(self.simp("a && true"), "a")
        self.assertEqual(self.simp("x > 0 || !(x > 0)"), "true")
        self.assertEqual(self.simp("a && !a"), "false")
        self.assertEqual(self.simp("(a || b) && a"), "a")
        self.assertEqual(self.simp("n * 1 + 0 > 3"), "(n > 3)")
        self.assertEqual(self.simp("a && b"), "(a && b)")

    def test_z3_and_builtin_find_the_same_counterexample(self):
        req, ens = G.parse_expr("x >= -5", "js"), G.parse_expr("x * x > 0", "js")
        if G.HAVE_Z3:
            self.assertEqual(G.prove_contract(req, ens, ["x"], {"x"})["result"], "COUNTEREXAMPLE")
            self.assertEqual(G.prove_contract(G.parse_expr("x >= 0", "js"), G.parse_expr("x + 1 > 0", "js"), ["x"], set())["result"], "PROVED")
        saved = G.HAVE_Z3
        G.HAVE_Z3 = False
        try:
            out = G.prove_contract(req, ens, ["x"], {"x"})
            self.assertEqual(out["result"], "COUNTEREXAMPLE")
            self.assertEqual(out["counterexample"], {"x": 0})
        finally:
            G.HAVE_Z3 = saved

    def test_python_chained_comparison_semantics(self):
        t = G.parse_expr("1 <= lo <= hi <= 20", "python")
        self.assertFalse(G.evaluate(t, {"lo": 5, "hi": 3}))
        self.assertTrue(G.evaluate(t, {"lo": 2, "hi": 3}))
        self.assertEqual(G.simplify(G.parse_expr("not (1 <= lo <= hi <= 20)", "python"))[0], "not")

    def test_mutants_never_touch_strings_docstrings_or_comments(self):
        py = '"""doc and or < text"""\ndef f(a, b):\n    # a < b or c\n    return a < b and b <= 3\n'
        self.assertEqual([m["line"] for m in G.generate_mutants(py, {1, 2, 3, 4}, "python")], [4, 4, 4])
        js = "// x < y && z\nconst s = 'a < b';\nexport async function f(a, b) { return a < b && await g(); }\n"
        self.assertEqual({m["line"] for m in G.generate_mutants(js, {1, 2, 3}, "js")}, {3})

    def test_js_body_symbolic_execution(self):
        body = "const y = x * 2;\n if (y > 10) return 10;\n return y;"
        term = G.symbolic_return_js(body, ["x"])
        self.assertEqual(G.evaluate(term, {"x": 3}), 6)
        self.assertEqual(G.evaluate(term, {"x": 9}), 10)


class CausalKernelTests(unittest.TestCase):
    def test_slice_real_repo_under_budget(self):
        payload = json.dumps({"prompt": "fix planWallbreakerCycle candidate ranking in src/wallbreaker.mjs"})
        res = sh([sys.executable, str(NOUS / "causal_kernel.py"), "slice"], REPO, stdin=payload, timeout=300)
        self.assertEqual(res.returncode, 0, res.stderr)
        cone = json.loads(res.stdout)
        self.assertLessEqual(cone["tokens"], 1000)
        self.assertLessEqual(K.estimate_tokens(cone["text"]), 1000)
        self.assertTrue(any("planWallbreakerCycle" in s for s in cone["seeds"]), cone["seeds"])

    def test_distill_then_replay_applies_reflex(self):
        repo = TempRepo()
        try:
            repo.write("src/a.mjs", "export function a(list) {\n  for (var i = 0; i < list.length; i++) use(list[i]);\n}\n")
            repo.commit("base")
            repo.write("src/a.mjs", "export function a(list) {\n  for (const item of list) use(item);\n}\n")
            repo.commit("modernize loop")
            res = repo.py("causal_kernel.py", "distill", "--json")
            self.assertEqual(res.returncode, 0, res.stderr)
            out = json.loads(res.stdout)
            self.assertEqual(len(out["created"]), 1, out)
            lock = (repo.dir / ".nous" / "NOUS.lock").read_text().splitlines()
            self.assertEqual(len(lock), 3)
            self.assertTrue(lock[0].startswith("MERKLE_ROOT "))
            self.assertTrue(lock[2].startswith("NEXT_VECTOR "))
            repo.write("src/b.mjs", "export function b(rows) {\n    for (var j = 0; j < rows.length; j++) use(rows[j]);\n}\n")
            res = repo.py("causal_kernel.py", "replay", "--apply", "src/b.mjs", "--json")
            data = json.loads(res.stdout)
            self.assertEqual(data["applied"], 1, data)
            self.assertEqual(data["model_tokens"], 0)
            self.assertIn("for (const item of rows) use(item);", (repo.dir / "src/b.mjs").read_text())
        finally:
            repo.close()


class LexerTests(unittest.TestCase):
    def test_hash_is_a_comment_only_in_hash_comment_languages(self):
        js = [(k, t) for k, t, _, _ in K.tokenize("this.#count # x", "js") if k != "ws"]
        self.assertEqual(js[:4], [("ident", "this"), ("op", "."), ("op", "#"), ("ident", "count")])
        py = [(k, t) for k, t, _, _ in K.tokenize("x = 1  # note", "python") if k != "ws"]
        self.assertEqual(py[-1], ("comment", "# note"))
        self.assertEqual([k for k, _ in py[:3]], ["ident", "op", "num"])


class OracleTests(unittest.TestCase):
    def setUp(self):
        self.state = Path(tempfile.mkdtemp(prefix="nous-state-"))  # never touch the host's .nous/state

    def tearDown(self):
        shutil.rmtree(self.state, ignore_errors=True)

    def run_oracle(self, *args, stdin=None):
        res = sh([sys.executable, str(NOUS / "oracle.py"), *args], REPO, stdin=stdin,
                 env={"NOUS_STATE_DIR": str(self.state)})
        self.assertEqual(res.returncode, 0, res.stderr)
        return json.loads(res.stdout)

    def test_radar_routes_by_risk(self):
        safe = self.run_oracle("radar", "--json", "add", "a", "helper", "that", "formats", "a", "duration")
        risky = self.run_oracle("radar", "--json", "fix", "the", "race", "when", "two", "workers", "retry", "a", "payment", "concurrently")
        for r in (safe, risky):
            self.assertEqual(r["probes"], 1000)
            self.assertEqual(r["engine"], "deterministic-fallback")
            self.assertEqual(r["model_tokens_claude"], 0)
        self.assertEqual(safe["route"], "ZERO_ENTROPY_HOLE")
        self.assertEqual(risky["route"], "SINGULARITY_DAG")
        self.assertIn("concurrency", risky["hazards"])

    def test_arena_400_universes_kills_brittle_paradigm(self):
        paradigms = json.dumps([
            {"name": "shared mutable map", "description": "a global object updated in place"},
            {"name": "event-sourced log", "description": "append-only journal, idempotent replay, schema validated, bounded, monotonic sequence"},
            {"name": "state machine", "description": "exhaustive fsm with typed transitions and validation"},
        ])
        out = self.run_oracle("arena", "--json", stdin=paradigms)
        self.assertEqual(out["universes"], 400)
        self.assertEqual(out["probes"], 1200)
        self.assertEqual(out["winner"], "event-sourced log")
        verdicts = {r["paradigm"]: r["verdict"] for r in out["table"]}
        self.assertEqual(verdicts["shared mutable map"], "KILLED")

    def test_sieve_quarantines_without_gauntlet_and_seals_with_it(self):
        diff = textwrap.dedent("""\
            diff --git a/src/x.mjs b/src/x.mjs
            --- a/src/x.mjs
            +++ b/src/x.mjs
            @@ -1,2 +1,3 @@ export function x
             export const x = 1;
            +export const y = 2;
            """)
        state = self.state / "gauntlet.json"
        state.write_text(json.dumps({"files": {}}))
        out = self.run_oracle("sieve", "--stdin", "--json", stdin=diff)
        self.assertEqual(len(out["quarantined"]), 1)
        self.assertLessEqual(out["quarantined"][0]["packet_tokens"], 220)
        state.write_text(json.dumps({"files": {"src/x.mjs": "pass"}}))
        out = self.run_oracle("sieve", "--stdin", "--json", stdin=diff)
        self.assertEqual(len(out["sealed"]), 1, out)


class DecisionsApiTests(unittest.TestCase):
    """The live engine against a fake `client.decisions.create` (no network)."""

    def test_live_decide_builds_questions_and_parses_every_answer_type(self):
        sys.path.insert(0, str(NOUS))
        import oracle as O
        from types import SimpleNamespace as NS
        calls = []

        class FakeDecisions:
            def create(self, *, model, input, questions):
                calls.append((model, input, questions))
                return NS(prompt_feedback=None, usage=NS(prompt_token_count=42), answers={
                    "n1": NS(type="noul", noul=0.81, confidence=0.9),
                    "c1": NS(type="choice", choice="HIGH", confidence=0.7, probabilities=None),
                    "s1": NS(type="score", score=3, confidence=0.6, probabilities=None),
                    "u1": NS(type="UNKNOWN", is_unknown=True),
                })

        probes = [
            {"id": "n1", "kind": "noul", "question": "q-n"},
            {"id": "c1", "kind": "choice", "question": "q-c"},
            {"id": "s1", "kind": "score", "question": "q-s"},
            {"id": "u1", "kind": "noul", "question": "q-u"},
            {"id": "m1", "kind": "score", "question": "q-m"},
        ]
        answers, note = O.live_decide("ctx", probes, client=NS(decisions=FakeDecisions()))
        self.assertEqual(len(calls), 1)
        model, inp, questions = calls[0]
        self.assertEqual(model, O.MODEL)
        self.assertEqual(inp, "ctx")
        self.assertEqual(questions["n1"]["type"], "noul")
        self.assertIn("true_description", questions["n1"]["criteria"])
        self.assertEqual(questions["c1"]["type"], "choice")
        self.assertIsInstance(questions["c1"]["criteria"], dict)
        self.assertEqual(questions["s1"]["type"], "score")
        self.assertIsInstance(questions["s1"]["criteria"], list)
        by = {a["id"]: a for a in answers}
        self.assertAlmostEqual(by["n1"]["noul"], 0.81)
        self.assertEqual(by["c1"]["choice"], "HIGH")
        self.assertTrue(0.0 <= by["s1"]["score"] <= 1.0)
        self.assertTrue(by["u1"].get("unknown"))
        self.assertTrue(by["m1"].get("unknown"))
        self.assertGreater(O.answer_risk(by["c1"]), O.answer_risk({"choice": "NONE"}))

    def test_live_decide_falls_back_on_block_or_exception(self):
        sys.path.insert(0, str(NOUS))
        import oracle as O
        from types import SimpleNamespace as NS

        class Blocked:
            def create(self, **kw):
                return NS(prompt_feedback=NS(block_reason="SAFETY"), answers={}, usage=None)

        class Boom:
            def create(self, **kw):
                raise RuntimeError("network down")

        probes = [{"id": "n1", "kind": "noul", "question": "q"}]
        for fake in (Blocked(), Boom()):
            answers, note = O.live_decide("ctx", probes, client=NS(decisions=fake))
            self.assertIsNone(answers)
            self.assertTrue(note)


class OpenRouterDecisionsTests(unittest.TestCase):
    """OpenRouter transport against an injected HTTP poster (no network)."""

    def setUp(self):
        sys.path.insert(0, str(NOUS))
        import oracle
        self.O = oracle
        self.saved = {k: os.environ.get(k) for k in ("OPENROUTER_API_KEY", "GEMINI_API_KEY",
                                                       "NOUS_ORACLE_PROVIDER", "NOUS_ORACLE_OFFLINE")}

    def tearDown(self):
        for k, v in self.saved.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v

    def test_request_shape_and_answer_parsing(self):
        O = self.O
        sent = []

        def post(url, headers, body, timeout):
            sent.append((url, headers, json.loads(body)))
            return 200, json.dumps({"id": "gen-dec-1", "model": O.OPENROUTER_MODEL, "answers": {
                "n1": {"type": "noul", "noul": 0.2, "confidence": 0.8},
                "c1": {"type": "choice", "choice": "high", "probabilities": {"high": 0.9}, "confidence": 0.9},
                "s1": {"type": "score", "score": 3.0, "legend": {str(i): l for i, l in enumerate(O.SCORE_LEVELS)},
                       "confidence": 0.7},
                "r1": {"type": "refusal"},
            }, "usage": {"input_tokens": 120, "output_tokens": 0, "cost": 0.000012}})

        probes = [{"id": "n1", "kind": "noul", "question": "q"}, {"id": "c1", "kind": "choice", "question": "q"},
                  {"id": "s1", "kind": "score", "question": "q"}, {"id": "r1", "kind": "noul", "question": "q"}]
        os.environ["OPENROUTER_API_KEY"] = "sk-or-test"
        answers, note = O.openrouter_decide("ctx", probes, post=post)
        url, headers, body = sent[0]
        self.assertEqual(url, "https://openrouter.ai/api/v1/decisions")
        self.assertEqual(headers["Authorization"], "Bearer sk-or-test")
        self.assertEqual(body["model"], "google/gemini-decision-2")
        self.assertEqual(body["state"], "ctx")
        self.assertEqual(set(body["questions"]["n1"]["criteria"]), {"true", "false"})
        self.assertIsInstance(body["questions"]["s1"]["criteria"], list)
        by = {a["id"]: a for a in answers}
        self.assertAlmostEqual(by["n1"]["noul"], 0.2)
        self.assertAlmostEqual(by["s1"]["score"], 0.75)  # index 3 of 0..4
        self.assertTrue(by["r1"].get("unknown"))
        self.assertIn("cost reported 0.000012", note)

    def test_http_error_falls_back_and_provider_selection(self):
        O = self.O
        answers, note = O.openrouter_decide("ctx", [{"id": "n1", "kind": "noul", "question": "q"}],
                                            post=lambda *a: (402, json.dumps({"error": {"code": 402, "message": "Insufficient credits"}})))
        self.assertIsNone(answers)
        self.assertIn("402", note)
        os.environ.pop("NOUS_ORACLE_OFFLINE", None)
        os.environ.pop("NOUS_ORACLE_PROVIDER", None)
        os.environ.pop("GEMINI_API_KEY", None)
        os.environ["OPENROUTER_API_KEY"] = "sk-or-test"
        self.assertEqual(O.live_provider(), "openrouter")
        self.assertEqual(O.engine_label(), "openrouter:google/gemini-decision-2")
        os.environ["NOUS_ORACLE_OFFLINE"] = "1"
        self.assertEqual(O.live_provider(), "offline")


class LiveBudgetTests(unittest.TestCase):
    """Cost controls: chat prompts stay offline; code prompts send only the least-confident probes."""

    def test_code_task_gate(self):
        sys.path.insert(0, str(NOUS))
        import oracle as O
        no_intent = {"intent": {}}
        self.assertFalse(O.is_code_task("Sure make it cheaper", no_intent))
        self.assertFalse(O.is_code_task("I don't understand is it working", no_intent))
        self.assertTrue(O.is_code_task("look at src/gspot.mjs", no_intent))
        self.assertTrue(O.is_code_task("why does planWallbreakerCycle loop", no_intent))
        self.assertTrue(O.is_code_task("anything", {"intent": {"bugfix": 1}}))

    def test_selection_covers_every_family_and_prefers_low_confidence(self):
        sys.path.insert(0, str(NOUS))
        import oracle as O
        probes = O.radar_probes("fix the race in the billing webhook")
        offline = [{"id": p["id"], "confidence": (0.4 if i % 7 == 0 else 0.97)} for i, p in enumerate(probes)]
        chosen = O.select_live_probes(probes, offline, 250)
        self.assertEqual(len(chosen), 250)
        self.assertEqual({p["family"] for p in chosen}, {p["family"] for p in probes})
        low = {p["id"] for i, p in enumerate(probes) if i % 7 == 0}
        self.assertTrue(low <= {p["id"] for p in chosen})

    def test_chat_prompt_never_calls_live(self):
        sys.path.insert(0, str(NOUS))
        import oracle as O
        saved = {k: os.environ.get(k) for k in ("NOUS_ORACLE_PROVIDER", "NOUS_ORACLE_OFFLINE", "NOUS_ORACLE_LIVE_ALWAYS")}
        try:
            os.environ.pop("NOUS_ORACLE_OFFLINE", None)
            os.environ.pop("NOUS_ORACLE_LIVE_ALWAYS", None)
            os.environ["NOUS_ORACLE_PROVIDER"] = "openrouter"
            original = O.live_decide
            O.live_decide = lambda *a, **k: self.fail("live_decide called for a chat prompt")
            probes = O.radar_probes("Sure make it cheaper")
            ctx = {"features": O.feature_vector("Sure make it cheaper"), "metrics": O.complexity_metrics(""),
                   "intent": {}, "prompt_features": O.feature_vector("Sure make it cheaper")}
            answers, engine, note = O.decide_all("ctx", probes, ctx, "Sure make it cheaper")
            self.assertEqual(engine, "deterministic-fallback")
            self.assertIn("$0", note)
        finally:
            O.live_decide = original
            for k, v in saved.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v


class HoleCompilerAndGauntletTests(unittest.TestCase):
    def test_compile_fill_and_gate(self):
        repo = TempRepo()
        try:
            repo.write("README.md", "x\n")
            repo.commit("base")
            dag = HOLE + " double(n:int) -> int | req: n >= 0 && n <= 1000 | ens: result == n * 2\n"
            res = repo.py("hole_compiler.py", "compile", "--module", "src/double.mjs", stdin=dag)
            self.assertEqual(res.returncode, 0, res.stderr)
            src = (repo.dir / "src/double.mjs").read_text()
            self.assertIn(HOLE, src)
            self.assertEqual(sh(["node", "--test", "tests/double.nous.test.mjs"], repo.dir).returncode, 1)
            self.assertEqual(repo.py("gauntlet.py", "--anti-lazy", "--files", "src/double.mjs").returncode, 2)
            marker = next(l for l in src.splitlines() if HOLE + " [" in l)
            sentinel = "  throw new NousContractError('hole', \"H1\", 'typed hole not collapsed yet');"
            src = src.replace(marker + "\n" + sentinel, "  return n * 2;")
            (repo.dir / "src/double.mjs").write_text(src)
            self.assertEqual(sh(["node", "--test", "tests/double.nous.test.mjs"], repo.dir).returncode, 0)
            self.assertEqual(repo.py("hole_compiler.py", "check").returncode, 0)
            res = repo.py("gauntlet.py", "--json", "--fuzz-inputs", "2000", "--fuzz-seconds", "3")
            report = json.loads(res.stdout)
            stages = {s["stage"]: s for s in report["stages"]}
            self.assertEqual(stages["anti-lazy"]["status"], "pass")
            proved = [r for r in stages["contracts"]["results"] if r["symbol"] == "doubleBody"]
            self.assertEqual(proved[0]["result"], "PROVED" if G.HAVE_Z3 else "NO_COUNTEREXAMPLE_IN_BOUNDED_SEARCH")
            self.assertEqual(stages["native"]["status"], "pass", stages["native"])
        finally:
            repo.close()

    def test_mutation_killer_distinguishes_weak_and_strong_tests(self):
        repo = TempRepo()
        try:
            repo.write("src/math.mjs", "export const placeholder = 0;\n")
            repo.write("tests/math.test.mjs", "import test from 'node:test';\ntest('noop', () => {});\n")
            repo.commit("base")
            repo.write("src/math.mjs", MATH_SRC)
            repo.write("tests/math.test.mjs", WEAK_TEST)
            weak = json.loads(repo.py("gauntlet.py", "--json", "--skip-fuzz").stdout)
            mut = next(s for s in weak["stages"] if s["stage"] == "mutation")
            self.assertEqual(mut["status"], "fail", mut)
            self.assertGreater(mut["total"] - mut["killed"], 0)
            repo.write("tests/math.test.mjs", STRONG_TEST)
            strong = json.loads(repo.py("gauntlet.py", "--json", "--skip-fuzz").stdout)
            mut = next(s for s in strong["stages"] if s["stage"] == "mutation")
            self.assertEqual(mut["status"], "pass", mut)
            self.assertEqual(mut["score"], 1.0)
            self.assertEqual(sh(["git", "worktree", "list"], repo.dir).stdout.count("\n"), 1)
        finally:
            repo.close()

    def test_fuzzer_detects_hang_and_runs_sandboxed(self):
        repo = TempRepo()
        try:
            repo.write("src/a.mjs", "export const z = 0;\n")
            repo.commit("base")
            repo.write("src/a.mjs", textwrap.dedent("""\
                export function spin(n) {
                  while (n !== 42) { n = n; }
                  return n;
                }
                export function net(u) {
                  return fetch(String(u));
                }
                """))
            out = json.loads(repo.py("gauntlet.py", "--json", "--skip-mutation", "--skip-native",
                                     "--fuzz-inputs", "1000", "--fuzz-seconds", "2").stdout)
            fz = next(s for s in out["stages"] if s["stage"] == "fuzz")
            self.assertEqual(fz["status"], "fail")
            self.assertEqual(fz["runs"][0]["verdict"], "HANG")
            self.assertEqual(fz["runs"][0]["in_function"], "spin")
        finally:
            repo.close()


class DialecticTests(unittest.TestCase):
    def test_thesis_antithesis_synthesis(self):
        repo = TempRepo()
        try:
            repo.write("src/math.mjs", "export const placeholder = 0;\n")
            repo.write("tests/math.test.mjs", "import test from 'node:test';\ntest('noop', () => {});\n")
            repo.commit("base")
            repo.write("tests/math.test.mjs", STRONG_TEST)
            repo.commit("tests")
            start = json.loads(repo.py("worktree_dialectic.py", "start", "--hole", "H1").stdout)
            thesis = Path(start["worktrees"]["thesis"]["path"])
            anti = Path(start["worktrees"]["antithesis"]["path"])
            (thesis / "src/math.mjs").write_text(MATH_SRC.lstrip())
            (anti / "src/math.mjs").write_text(textwrap.dedent(f"""\
                export function inRange(x, lo, hi) {{
                  // {MARK}: tighten
                  return x >= lo && x < hi;
                }}
                """))
            judge = json.loads(repo.py("worktree_dialectic.py", "judge", "--hole", "H1", "--fast").stdout)
            self.assertEqual(judge["winner"], "thesis", judge)
            self.assertTrue(judge["verdicts"]["antithesis"]["disqualified"])
            merged = json.loads(repo.py("worktree_dialectic.py", "merge", "--hole", "H1", "--fast").stdout)
            self.assertEqual(merged["status"], "pass", merged)
            self.assertIn("nous/H1/synthesis", repo.git("branch", "--list", "nous/*"))
            cleaned = json.loads(repo.py("worktree_dialectic.py", "cleanup", "--hole", "H1").stdout)
            self.assertTrue(cleaned["removed"])
            self.assertEqual(repo.git("branch", "--list", "nous/*").strip(), "")
        finally:
            repo.close()


class ConfigTests(unittest.TestCase):
    def test_settings_and_agents_are_well_formed(self):
        settings = json.loads((REPO / ".claude" / "settings.json").read_text())
        hooks = settings["hooks"]
        for event in ("UserPromptSubmit", "PostToolUse", "Stop"):
            self.assertIn(event, hooks)
        post = hooks["PostToolUse"][0]
        self.assertEqual(post["matcher"], "Edit|Write|MultiEdit")
        self.assertIn('.nous/gauntlet.py" --anti-lazy', post["hooks"][0]["command"])
        for name, model in (("architect", "opus"), ("builder", "sonnet"), ("grandmaster", "opus")):
            text = (REPO / ".claude" / "agents" / f"{name}.md").read_text()
            self.assertTrue(text.startswith("---\n"))
            front = text.split("---\n")[1]
            fields = dict(line.split(":", 1) for line in front.strip().splitlines())
            self.assertEqual(fields["name"].strip(), name)
            self.assertEqual(fields["model"].strip(), model)
            self.assertIn("tools", fields)
        arch_tools = {t.strip() for t in dict(l.split(":", 1) for l in
                      (REPO / ".claude/agents/architect.md").read_text().split("---\n")[1].strip().splitlines())["tools"].split(",")}
        self.assertEqual(arch_tools, {"Read", "Grep", "Glob"})


if __name__ == "__main__":
    unittest.main()
