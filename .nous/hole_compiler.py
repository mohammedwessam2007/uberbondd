"""Compile a decision DAG to checked ESM. Integer intervals are exact JS safe integers."""

import argparse
import re
from pathlib import Path

from causal_kernel import RUN, load, save

LIMIT = 2**53 - 1


def validate(plan):
    seen = set()
    if not plan["atoms"]:
        raise ValueError("empty DAG")
    for i, a in enumerate(plan["atoms"], 1):
        if (
            a["id"] != "?" + f"A{i}"
            or not set(a["depends"]) <= seen
            or not 8 <= a["lines"] <= 15
        ):
            raise ValueError("invalid DAG")
        seen.add(a["id"])


def bounds(a):
    lo, hi = a["bounds"]
    if type(lo) != int or type(hi) != int or not -LIMIT <= lo < hi <= LIMIT:
        raise ValueError("invalid interval")
    return lo, hi


def atom(a, solution=None):
    i = a["id"][2:]
    header = f"/** @param {{number}} x @returns {{number}} */\nexport function atom_{i}(x) {{"
    if solution is None:
        body = [f"  // {a['id']} {k}" for k in range(1, a["lines"] - 2)]
        body.append(f"  throw new Error('unresolved {a['id']}')")
    else:
        if len(solution.splitlines()) != 1 or not re.fullmatch(
            r"[x0-9 <>?:()+*-]+", solution
        ):
            raise ValueError("only integer decision expressions")
        if "bounds" not in a:
            return "\n".join(
                [
                    header,
                    "  assert(Number.isSafeInteger(x))",
                    f"  const result = {solution}",
                    "  assert(Number.isSafeInteger(result))",
                    "  assert(result >= Number.MIN_SAFE_INTEGER)",
                    "  assert(result <= Number.MAX_SAFE_INTEGER)",
                    "  return result",
                    "}",
                ]
            )
        lo, hi = bounds(a)
        body = [
            "  assert(Number.isSafeInteger(x))",
            f"  const result = {solution}",
            "  assert(Number.isSafeInteger(result))",
            f"  assert(result >= {lo})",
            f"  assert(result <= {hi})",
            f"  assert(result === Math.max({lo}, Math.min({hi}, x)))",
            "  return result",
        ]
    code = "\n".join([header, *body, "}"])
    if not 8 <= len(code.splitlines()) <= 15:
        raise ValueError("atom size")
    return code


def build(plan, folder, solutions):
    validate(plan)
    folder.mkdir(parents=True, exist_ok=True)
    module = ["import assert from 'node:assert/strict'"]
    tests = [
        "import assert from 'node:assert/strict'",
        "import test from 'node:test'",
        "import * as m from './atoms.mjs'",
    ]
    for a in plan["atoms"]:
        i = a["id"][2:]
        module.append(atom(a, solutions.get(a["id"])))
        if "bounds" in a:
            lo, hi = bounds(a)
            tests.append(f"""test('projection {i}', () => {{
  for (const x of [{-LIMIT},{lo},{lo + 1},0,{hi - 1},{hi},{LIMIT}]) {{
    assert.equal(m.atom_{i}(x), Math.max({lo},Math.min({hi},x)))
  }}
  let seed = 173
  for (let k=0;k<250000;k++) {{
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0
    const x = seed - 2147483648
    assert.equal(m.atom_{i}(x), Math.max({lo},Math.min({hi},x)))
  }}
  assert.throws(() => m.atom_{i}(NaN))
}})""")
        else:
            tests.append(f"""test('typed atom {i}', () => {{
  for(let x=-256;x<=256;x++) assert(Number.isSafeInteger(m.atom_{i}(x)))
}})""")
    save(folder / "atoms.mjs", "\n\n".join(module) + "\n")
    save(folder / "atoms.test.mjs", "\n".join(tests) + "\n")
    save(folder / "plan.json", plan)
    save(folder / "solutions.json", solutions)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path)
    parser.add_argument("--dag", type=Path, default=RUN / "dag.json")
    parser.add_argument("--bounds", type=int, nargs=2)
    parser.add_argument("--project", action="store_true")
    parser.add_argument("--fill", nargs=2, metavar=("ID", "EXPRESSION"))
    args = parser.parse_args()
    if args.project:
        if args.fill:
            parser.error("choose either --project or --fill")
        plan = load(args.folder / "plan.json")
        current = load(args.folder / "solutions.json")
        key = next((a["id"] for a in plan["atoms"] if a["id"] not in current), None)
        if not key:
            parser.error("no open atom")
        args.fill = [key, None]
    if args.fill:
        plan = load(args.folder / "plan.json")
        solutions = load(args.folder / "solutions.json")
        key, value = args.fill
        target = next(a for a in plan["atoms"] if a["id"] == key)
        if set(target["depends"]) - solutions.keys():
            parser.error("dependencies still open")
        if args.project:
            lo, hi = bounds(target)
            value = f"x < {lo + 1} ? {lo} : x > {hi} ? {hi} : x"
        solutions[key] = value
    else:
        if (args.folder / "atoms.mjs").exists():
            parser.error("refusing to replace existing module")
        plan = load(args.dag)
        if args.bounds:
            for a in plan["atoms"]:
                a["bounds"] = args.bounds
        solutions = {}
    build(plan, args.folder, solutions)
