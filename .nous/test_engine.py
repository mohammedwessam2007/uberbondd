import subprocess
import shutil
import ast
import io
import json
import os
import tempfile
import tomllib
import unittest
from pathlib import Path
from unittest.mock import patch

import causal_kernel as k
import gauntlet as g
import hole_compiler as compiler
import oracle as o


class Engine(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        self.plan = o.radar("project a number", [], "offline", 0)
        self.plan["atoms"][0]["bounds"] = [0, 10]
        self.key = self.plan["atoms"][0]["id"]

    def test_limits(self):
        self.assertTrue(
            all(
                len(x.encode()) <= 70
                for x in k.load(k.HOME / "vault_axioms.json").values()
            )
        )
        self.assertLess(len(Path("AGENTS.md").read_bytes()), 16384)
        for p in Path(".codex").rglob("*.toml"):
            tomllib.loads(p.read_text())
        self.assertEqual(len(k.load(Path(".codex/hooks.json"))["hooks"]), 3)
        self.assertLessEqual(len(k.clip("Ω" * 160, 120).encode()), 120)

    def test_provider_shapes(self):
        for provider, field in [("google", "input"), ("openrouter", "state")]:
            with (
                patch.dict(
                    os.environ,
                    {"OPENROUTER_API_KEY": "local", "GEMINI_API_KEY": "local"},
                ),
                patch("urllib.request.urlopen") as send,
            ):
                send.return_value.__enter__.return_value = io.BytesIO(
                    b'{"answers":{"q":{"type":"noul","noul":0.999}}}'
                )
                ans, source = o.decisions(provider, "subject", {"q": {"type": "noul"}})
                self.assertEqual(source, provider)
                self.assertEqual(
                    json.loads(send.call_args.args[0].data)[field], "subject"
                )
                self.assertEqual(ans["q"]["confidence"], 0.999)
                send.return_value.__enter__.return_value = io.BytesIO(b'{"answers":{}}')
                self.assertFalse(
                    o.decisions(provider, "subject", {"q": {"type": "noul"}})[0]
                )

    def test_deep(self):
        a, b = [o.radar("async race then validate", [], "offline", i) for i in range(2)]
        self.assertNotEqual(a["card"], b["card"])
        self.assertEqual(a["mode"], "SINGULARITY_DAG")
        self.assertEqual(len(dict(o.probes())), 1000)
        self.assertEqual(a["atoms"][1]["depends"], [self.key])
        self.assertEqual(self.plan["mode"], "DIRECT")

    def test_arena(self):
        result = o.arena(
            [dict(algorithm=x, name=x) for x in ["last", "max", "bitmap"]], "offline"
        )
        self.assertEqual(result["winner"]["name"], "max")
        self.assertLess(result["scores"][0]["correct"], 600)
        self.assertEqual(len(g.chaos(100, 1, "last")), 4)

    def test_staged_and_untracked(self):
        d = self.folder
        shutil.copytree(
            ".nous", d / ".nous", ignore=shutil.ignore_patterns("run", "__pycache__")
        )
        shutil.copy(".gitignore", d)

        def run(*args, code=0):
            result = subprocess.run(args, cwd=d, capture_output=True, text=True)
            self.assertEqual(result.returncode, code, result.stderr[:400])

        run("git", "init", "-q")
        run("git", "add", ".")
        run(
            "git",
            "-c",
            "user.name=Test",
            "-c",
            "user.email=test@localhost",
            "commit",
            "-qm",
            "fixture",
        )
        bad = d / "bad.mjs"
        bad.write_text("// TO" + "DO\\ntry { f() } catch(e) {\\n}\\n")
        run("python3", ".nous/gauntlet.py", "--anti-lazy", code=2)
        run("git", "add", "bad.mjs")
        run("python3", ".nous/gauntlet.py", "--anti-lazy", code=2)
        run("git", "rm", "-qf", "bad.mjs")
        run("python3", ".nous/causal_kernel.py", "distill")
        self.assertTrue(k.load(d / ".nous/ERROR_GENOME.json")["regex"])
        run("python3", ".nous/gauntlet.py", "--anti-lazy")

    def test_gate(self):
        bad = self.folder / "bad.mjs"
        bad.write_text("// TO" + "DO\ntry { f() } catch(e) {\n}\n")
        with patch.object(g, "RUN", self.folder):
            self.assertEqual(len(list(g.violations(g.changes([bad])))), 2)
        py = self.folder / "bad.py"
        py.write_text("try:\n    f()\nexcept Exception:\n    " + "pa" + "ss\n")
        self.assertTrue(list(g.violations(g.changes([py]))))
        for text in [
            "x as " + "any",
            "FIX" + "ME",
            "?" + "A22",
            "NotImple" + "mentedError",
            "// exis" + "ting code",
        ]:
            self.assertTrue(g.BLOCK.search(text))

    def test_contract(self):
        compiler.build(self.plan, self.folder, {})
        self.assertTrue(list(g.violations(g.changes([self.folder / "atoms.mjs"]))))
        compiler.build(
            self.plan, self.folder, {self.key: "x < 1 ? 0 : x > 10 ? 10 : x"}
        )
        self.assertIn(g.proof(self.folder)[0], ["unsat", "interval-proof"])
        compiler.build(
            self.plan, self.folder, {self.key: "x < 2 ? 0 : x > 10 ? 10 : x"}
        )
        self.assertIn(g.proof(self.folder)[0], ["sat", "counterexample"])
        (self.folder / "atoms.mjs").write_text("export const x=0")
        self.assertEqual(g.proof(self.folder)[0], "unbound")

    def test_mutant_types(self):
        path = self.folder / "a.py"
        path.write_text("async def f(x):\n    return await x() == 0 or 1 < 2\n")
        self.assertEqual(len(list(g.mutants(path))), 3)
        path = self.folder / "b.mjs"
        path.write_text("async function f(x){return await x() === 0 || 1 < 2}")
        self.assertEqual(len(list(g.mutants(path))), 3)

    def test_algebra(self):
        n = ast.parse("(x+0)*1", mode="eval").body
        self.assertEqual(g.EGraph().simplify(n), "x")
        self.assertEqual(
            g.EGraph().simplify(ast.parse("x if False else y", mode="eval").body), "y"
        )

    def test_reflex(self):
        path = self.folder / "source.py"
        path.write_text("y = 3 + 0  # keep\n")
        node = ast.parse("3+0", mode="eval").body
        k.save(
            self.folder / "reflexes" / (k.fingerprint(node) + ".json"), {"after": "3"}
        )
        with patch.object(k, "HOME", self.folder):
            self.assertEqual(k.replay(path), "y = (3)  # keep\n")
            self.assertIn("+", path.read_text())

    def test_sieve(self):
        p = Path("sample.mjs")
        with (
            patch.object(o, "root", return_value="verified"),
            patch.object(o, "RUN", self.folder),
            patch.object(
                g, "changes", return_value={p: list(enumerate(["x"] * 10, 1))}
            ),
            patch.object(g, "violations", return_value=[]),
        ):
            k.save(
                self.folder / "report.json",
                dict(
                    ok=True,
                    root="verified",
                    cases=250000,
                    smt="unsat",
                    covered=[str(p)],
                ),
            )
            self.assertEqual(o.sieve("offline")["SEALED"], 1)
            with patch.object(o, "root", return_value="drift"):
                self.assertEqual(o.sieve("offline")["SEALED"], 0)

    def test_chunks(self):
        for size in range(8, 500):
            chunks = list(o.chunks(list(range(size))))
            self.assertEqual(sum(map(len, chunks)), size)
            self.assertTrue(all(8 <= len(c) <= 15 for c in chunks))


if __name__ == "__main__":
    unittest.main()
