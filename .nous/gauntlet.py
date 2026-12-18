"""Diff-aware guard, algebraic checks, differential schedules and mutation tests."""

import argparse
import ast
import copy
import json
import random
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from causal_kernel import (
    GENOME,
    JS,
    RUN,
    clip,
    digest,
    fingerprint,
    git,
    javascript,
    load,
    root,
    save,
)

BLOCK = re.compile(
    r"\b(?:TO"
    r"DO|FIX"
    r"ME|X{3}|HA"
    r"CK|NotImplemented"
    r"Error)\b|"
    r'(?:to[d]o|unimplemented)!\s*\(|throw\s+new\s+Error\(\s*["\x27]not\s+implemented|'
    r"(?:#|//)\s*(?:existing code|rest\b|implement\b|omitted\b)|\.\.\.\s*//|"
    r"\b(?:as\s+|:\s*)any\b|:\s*any\b|@ts[-]ignore|#\s*type:\s*ignore|\?[A]\d*\b|"
    r"catch\s*(?:\([^)]*\))?\s*\{\s*\}|except[^:]*:\s*pass\b",
    re.IGNORECASE,
)
SOURCE = JS | {
    ".py",
    ".ts",
    ".tsx",
    ".jsx",
    ".rs",
    ".go",
    ".java",
    ".sh",
    ".sql",
    ".c",
    ".cpp",
    ".txt",
}


def changes(paths=(), base="HEAD"):
    explicit = bool(paths)
    if not explicit:
        paths = [
            Path(p)
            for p in (
                git("diff", "--name-only", "-z", base, "--")
                + git("ls-files", "-z", "--others", "--exclude-standard")
            ).split("\0")
            if p
        ]
    result = {}
    for p in paths:
        if (
            not p.is_file()
            or p.is_symlink()
            or (not explicit and p.suffix not in SOURCE)
        ):
            continue
        lines = p.read_text().splitlines()
        diff = (
            ""
            if explicit
            else git("diff", "--no-ext-diff", "--no-color", "-U0", base, "--", str(p))
        )
        if diff:
            indexes = [
                i
                for start, count in re.findall(
                    r"(?m)^@@ -[\d,]+ \+(\d+)(?:,(\d+))? @@", diff
                )
                for i in range(int(start), int(start) + int(count or "1"))
            ]
        else:
            indexes = range(1, len(lines) + 1)
        result[p] = [(i, lines[i - 1]) for i in indexes if i <= len(lines)]
    return result


def violations(delta):
    genome = load(GENOME)
    patterns = [BLOCK, *map(re.compile, genome["regex"])]
    info = javascript(delta, "check")
    for path, added in delta.items():
        touched = dict(added)
        for i, line in added:
            if any(rx.search(line) for rx in patterns):
                yield path, i, "blocked pattern"
        if str(path) in info:
            result = info[str(path)]
            if "error" in result:
                yield path, 0, result["error"]
            for first, last, reason in result.get("issues", []):
                if any(first <= i <= last for i in touched):
                    yield path, first, reason
        if path.suffix != ".py":
            continue
        try:
            tree = ast.parse(path.read_bytes())
        except SyntaxError as exc:
            yield path, exc.lineno, exc.msg
            continue
        for node in ast.walk(tree):
            if not hasattr(node, "lineno"):
                continue
            if (
                node.lineno in touched
                and genome["ast"]
                and fingerprint(node) in genome["ast"]
            ):
                yield path, node.lineno, "learned subtree"
            if isinstance(
                node,
                (
                    ast.FunctionDef,
                    ast.AsyncFunctionDef,
                    ast.ExceptHandler,
                    ast.ClassDef,
                ),
            ):
                empty = all(
                    isinstance(t, ast.Pass)
                    or isinstance(t, ast.Expr)
                    and isinstance(t.value, ast.Constant)
                    or isinstance(node, ast.ExceptHandler)
                    and isinstance(t, (ast.Continue, ast.Return))
                    and not getattr(t, "value", None)
                    for t in node.body
                )
                if empty and any(node.lineno <= i <= node.end_lineno for i in touched):
                    yield path, node.lineno, "empty body"


def record(path, line):
    if not line:
        return
    lines = path.read_text().splitlines()
    if line > len(lines):
        return
    text = lines[line - 1].strip()
    if len(text) > 160 or not BLOCK.search(text):
        return
    # Store only the offending marker, never the full source line.
    marker = BLOCK.search(text).group()
    entry = {"regex": [re.escape(marker)]}
    if path.suffix == ".py":
        try:
            tree = ast.parse(path.read_bytes())
        except SyntaxError:
            tree = None
        if tree:
            entry["ast"] = [
                fingerprint(n)
                for n in ast.walk(tree)
                if isinstance(n, ast.stmt)
                and n.lineno == line
                and n.end_lineno == line
                and not isinstance(n, ast.Pass)
            ]
    save(RUN / ("failure-" + digest(json.dumps(entry).encode()) + ".json"), entry)


class EGraph:
    """Congruence closure on the pure integer and boolean fragment."""

    def __init__(self):
        self.parent = {}
        self.nodes = {}

    def find(self, k):
        if self.parent[k] != k:
            self.parent[k] = self.find(self.parent[k])
        return self.parent[k]

    def merge(self, a, b):
        a, b = self.find(a), self.find(b)
        if a == b:
            return False
        self.parent[a] = b
        return True

    def add(self, n):
        k = ast.unparse(n)
        if k in self.nodes:
            return k
        self.parent[k] = k
        op, args = k, []
        if isinstance(n, ast.BinOp):
            op, args = type(n.op).__name__, [n.left, n.right]
        elif isinstance(n, ast.BoolOp):
            op, args = type(n.op).__name__, n.values
        elif isinstance(n, ast.IfExp):
            op, args = "If", [n.test, n.body, n.orelse]
        self.nodes[k] = (op, [self.add(x) for x in args])
        return k

    def simplify(self, n):
        base = self.add(n)
        changed = True
        while changed:
            changed = False
            seen = {}
            for k, (op, children) in self.nodes.items():
                args = tuple(map(self.find, children))
                key = op, args
                changed |= self.merge(k, seen.setdefault(key, k))
                if (
                    op in ("Add", "Sub", "Mult")
                    and args
                    and args[-1] == ("1" if op == "Mult" else "0")
                ):
                    changed |= self.merge(k, args[0])
                if op in ("And", "Or") and len(set(args)) == 1:
                    changed |= self.merge(k, args[0])
                if (
                    op == "If"
                    and args
                    and (args[0] in ("True", "False") or args[1] == args[2])
                ):
                    changed |= self.merge(k, args[2 if args[0] == "False" else 1])
        return self.find(base)


def schedule(rng, i):
    # Entries are (delivery tick, revision, value). Retries preserve event identity.
    n = 1 + i % 8
    events = []
    for rev in range(n):
        value = rng.choice([0, -1, 2**53 - 1, rng.randrange(-99999, 99999)])
        events.append((rng.randrange(13), rev, value))
        if rng.randrange(3) == 0:
            events.append((rng.randrange(19), rev, value))
    events.sort()
    return events, value


def reduce_events(algorithm, events):
    n = len(events)
    if algorithm == "sort":
        return sorted(events, key=lambda e: e[1])[-1][2], n, n * n.bit_length()
    if algorithm == "max":
        return max(events, key=lambda e: e[1])[2], 1, n
    if algorithm == "bitmap":
        bits = 0
        values = {}
        for _, rev, v in events:
            bits |= 1 << rev
            values[rev] = v
        return values[bits.bit_length() - 1], len(values), 2 * n
    if algorithm == "last":
        return events[-1][2], 1, n
    raise ValueError(algorithm)


def chaos(count, seed, algorithm):
    rng = random.Random(seed)
    for i in range(count):
        events, expected = schedule(rng, i)
        if reduce_events(algorithm, events)[0] != expected:

            def broken(xs):
                return (
                    xs
                    and reduce_events(algorithm, xs)[0]
                    != max(xs, key=lambda e: e[1])[2]
                )

            for j in reversed(range(len(events))):
                sub = events[:j] + events[j + 1 :]
                if broken(sub):
                    events = sub
            return [
                f"seed={seed} case={i}",
                f"events={events}",
                f"want={max(events, key=lambda e: e[1])[2]}",
                f"got={reduce_events(algorithm, events)[0]}",
            ]
    return []


def proof(folder):
    from hole_compiler import LIMIT, bounds, build

    plan = load(folder / "plan.json")
    solutions = load(folder / "solutions.json")
    with tempfile.TemporaryDirectory() as tmp:
        build(plan, Path(tmp), solutions)
        for name in ("atoms.mjs", "atoms.test.mjs"):
            if (Path(tmp) / name).read_bytes() != (folder / name).read_bytes():
                return "unbound", name
    try:
        import z3
    except ImportError:
        z3 = None
    for a in plan["atoms"]:
        if "bounds" not in a or a["id"] not in solutions:
            return "unsupported", a["id"]
        lo, hi = bounds(a)
        expr = solutions[a["id"]]
        m = re.fullmatch(
            r"x (<|<=) (-?\d+) \? (-?\d+) : x (>|>=) (-?\d+) \? (-?\d+) : x", expr
        )
        if not m:
            return "unsupported", a["id"]
        lt, l, v, gt, h, w = m.groups()
        l, v, h, w = map(int, (l, v, h, w))
        if any(abs(t) > LIMIT for t in (l, v, h, w)):
            return "unsafe", a["id"]

        def calc(x, ite):
            return ite(
                x < l if lt == "<" else x <= l,
                v,
                ite(x > h if gt == ">" else x >= h, w, x),
            )

        if z3:
            x = z3.Int("x")
            solver = z3.Solver()
            solver.set(timeout=3000)
            solver.add(
                x >= -LIMIT,
                x <= LIMIT,
                calc(x, z3.If) != z3.If(x < lo, lo, z3.If(x > hi, hi, x)),
            )
            result = solver.check()
            if result != z3.unsat:
                return str(result), str(
                    solver.model()
                ) if result == z3.sat else solver.reason_unknown()
        else:
            # Each interval is affine. Check its two endpoints and every breakpoint.
            for x in sorted(
                {
                    b + d
                    for b in (-LIMIT, LIMIT, l, h, lo, hi)
                    for d in (-1, 0, 1)
                    if abs(b + d) <= LIMIT
                }
            ):
                if calc(x, lambda c, t, f: t if c else f) != min(hi, max(lo, x)):
                    return "counterexample", str(x)
    return ("unsat" if z3 else "interval-proof"), None


def mutants(path):
    if path.suffix in JS:
        source = path.read_bytes()
        for line, start, end, replacement in javascript([path], "check")[str(path)][
            "mutations"
        ]:
            yield line, source[:start] + replacement.encode() + source[end:]
    else:
        tree = ast.parse(path.read_bytes())
        switches = {
            ast.Lt: ast.LtE,
            ast.LtE: ast.Lt,
            ast.Eq: ast.NotEq,
            ast.NotEq: ast.Eq,
        }
        for i, node in enumerate(ast.walk(tree)):
            if isinstance(node, ast.Compare):
                for j, op in enumerate(node.ops):
                    if type(op) in switches:
                        other = copy.deepcopy(tree)
                        list(ast.walk(other))[i].ops[j] = switches[type(op)]()
                        yield node.lineno, ast.unparse(other).encode()
            if isinstance(node, ast.Await):
                other = copy.deepcopy(tree)
                target = list(ast.walk(other))[i]

                class Drop(ast.NodeTransformer):
                    def visit_Await(self, n):
                        return n.value if n is target else self.generic_visit(n)

                yield node.lineno, ast.unparse(Drop().visit(other)).encode()


def mutate(path, test):
    if path.parent != test.parent or path == test:
        raise ValueError("use sibling module and test")
    with tempfile.TemporaryDirectory() as tmp:
        dest = Path(tmp) / path.name
        (Path(tmp) / test.name).write_bytes(test.read_bytes())
        cmd = (
            ["node", "--test", test.name]
            if path.suffix in JS
            else [sys.executable, "-B", test.name]
        )

        def run(data):
            dest.write_bytes(data)
            result = subprocess.run(cmd, cwd=tmp, capture_output=True, timeout=20)
            return result.returncode, result.stdout + result.stderr

        code, log = run(path.read_bytes())
        if code or not (b"pass " in log or b"Ran " in log or b"# pass " in log):
            raise ValueError(
                "baseline failed or missing tests: "
                + log.decode(errors="replace")[-300:]
            )
        survived = []
        count = 0
        for count, (line, data) in enumerate(mutants(path), 1):
            code, log = run(data)
            if code != 1 or not any(
                s in log for s in (b"ERR_ASSERTION", b"AssertionError", b"failures=")
            ):
                survived.append(line)
        return dict(total=count, survived=survived)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("paths", type=Path, nargs="*")
    p.add_argument("--base", default="HEAD")
    p.add_argument("--anti-lazy", action="store_true")
    p.add_argument("--budget", action="store_true")
    p.add_argument("--native", action="store_true")
    p.add_argument("--cases", type=int, default=250000)
    p.add_argument("--seed", type=int, default=41)
    p.add_argument(
        "--algorithm", default="max", choices=["max", "bitmap", "sort", "last"]
    )
    p.add_argument("--contract", type=Path)
    p.add_argument("--mutate", nargs=2, type=Path)
    p.add_argument("--court", type=int, choices=range(34, 55))
    a = p.parse_args()
    if a.court and a.cases < a.court:
        p.error("each court round needs at least one schedule")
    if a.cases < 1:
        p.error("positive cases required")
    delta = changes(a.paths, a.base)
    issues = list(violations(delta))
    if issues:
        for path, line, reason in issues[:20]:
            record(path, line)
            print(f"luna_builder max | {path}:{line} {reason}", file=sys.stderr)
        return 2
    if a.anti_lazy:
        return 0
    before = root()
    suggestions = []
    for path, added in delta.items():
        if path.suffix == ".py":
            for n in ast.walk(ast.parse(path.read_bytes())):
                if isinstance(
                    n, (ast.BinOp, ast.BoolOp, ast.IfExp)
                ) and n.lineno in dict(added):
                    value = EGraph().simplify(n)
                    if value != ast.unparse(n):
                        suggestions.append([str(path), n.lineno, value])
                if isinstance(n, ast.If) and isinstance(n.test, ast.Constant):
                    suggestions.append([str(path), n.lineno, "dead branch"])
    fork = []
    rounds = a.court or 1
    for i in range(rounds):
        fork = chaos(
            a.cases // rounds + int(i < a.cases % rounds), a.seed + i, a.algorithm
        )
        if fork:
            break
    report = dict(
        root=before,
        ok=not fork,
        cases=a.cases if not fork else 0,
        fork=fork,
        rounds=i + 1,
        simplify=suggestions,
        covered=[],
        laws=["highest revision wins"],
        smt="unrequested",
    )
    if a.contract:
        folder = a.contract
        module = folder / "atoms.mjs"
        report["laws"].append(load(folder / "plan.json")["atoms"])
        report["smt"], witness = proof(folder)
        report["ok"] &= report["smt"] in ("unsat", "interval-proof")
        if report["smt"] == "sat":
            key = digest(json.dumps(report["laws"], sort_keys=True).encode())
            failures = load(RUN / "solver.json", {})
            failures[key] = failures.get(key, 0) + 1
            save(RUN / "solver.json", failures)
            report["request_persistent"] = failures[key] >= 2
        if witness:
            report["court"] = clip(
                f"projection {witness} {load(folder / 'solutions.json')}", 179
            )
        if a.court and report["ok"]:
            # Independent seeded metamorphic checks on the bound ESM implementation.
            trial = """import assert from 'node:assert/strict'
import * as atoms from './atoms.mjs'
import fs from 'node:fs'
const plan=JSON.parse(fs.readFileSync('plan.json','utf8'))
for (let i=0;i<Number(process.argv[1]);i++) {
  let seed = (Number(process.argv[2])+i) >>> 0
  for(const [j,atom] of plan.atoms.entries()) {
    const f=atoms['atom_'+(j+1)]
    const [lo,hi]=atom.bounds
    for(let k=0;k<2048;k++) {
      seed=(Math.imul(1664525,seed)+1013904223)>>>0
      const x=Math.trunc(lo+(hi-lo)*(seed/4294967296))
      if (!Number.isSafeInteger(x)) continue
      const y=f(x)
      assert.equal(f(y),y)
      assert(y>=lo && y<=hi)
      if(x>=lo && x<=hi) assert.equal(y,x)
      if(x<Number.MAX_SAFE_INTEGER) assert(f(x+1)>=y && f(x+1)-y<=1)
    }
  }
}"""
            trial_run = subprocess.run(
                ["node", "--input-type=module", "-e", trial, str(rounds), str(a.seed)],
                cwd=folder,
                capture_output=True,
                text=True,
                timeout=60,
            )
            report["court_passed"] = trial_run.returncode == 0
            report["ok"] &= report["court_passed"]
            if not report["court_passed"]:
                report["court"] = clip(trial_run.stderr, 179)
        if report["ok"]:
            a.mutate = [module, folder / "atoms.test.mjs"]
            report["covered"] = [str(module)]
    if a.mutate:
        result = mutate(*a.mutate)
        report["mutation"] = result
        report["ok"] &= result["total"] > 0 and not result["survived"]
    if a.budget:
        result = subprocess.run(
            ["node", ".nous/budget.mjs", str(a.cases)],
            capture_output=True,
            text=True,
            timeout=300,
        )
        report["budget"] = (
            json.loads(result.stdout)
            if not result.returncode
            else result.stderr.splitlines()[:4]
        )
        report["ok"] &= result.returncode == 0
    if a.native:
        for name in ("check:syntax", "lint", "typecheck", "test"):
            if name in load(Path("package.json"))["scripts"]:
                status = subprocess.run(
                    [sys.executable, ".nous/offline.py", "npm", "run", name],
                    timeout=1200,
                )
                report[name] = status.returncode
                report["ok"] &= status.returncode == 0
    report["ok"] &= before == root()
    save(RUN / "report.json", report)
    print(json.dumps(report))
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
