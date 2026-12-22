"""Race two declarative candidate plans, then verify their compatible union."""

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from causal_kernel import RUN, git, load, save
from hole_compiler import build


def run(folder, tree, cases):
    plan = load(folder / "plan.json")
    solutions = load(folder / "solutions.json")
    target = tree / "candidate"
    build(plan, target, solutions)
    for name in ["atoms.mjs", "atoms.test.mjs"]:
        if (target / name).read_bytes() != (folder / name).read_bytes():
            raise ValueError("candidate drift")
    proc = subprocess.run(
        [
            sys.executable,
            ".nous/gauntlet.py",
            "--contract",
            "candidate",
            "--cases",
            str(cases),
        ],
        cwd=tree,
        capture_output=True,
        text=True,
        timeout=180,
    )
    if proc.returncode:
        return {"ok": False, "failure": (proc.stderr + proc.stdout)[-500:]}
    return json.loads(proc.stdout)


def race(left, right, destination, cases):
    if destination.exists():
        raise FileExistsError(destination)
    with tempfile.TemporaryDirectory() as tmp:
        trees = []
        try:
            for name in ("THESIS", "ANTITHESIS", "SYNTHESIS"):
                tree = Path(tmp) / name
                git("worktree", "add", "--quiet", "--detach", str(tree), "HEAD")
                trees.append(tree)
            with ThreadPoolExecutor(2) as pool:
                futures = [
                    pool.submit(run, folder, tree, cases)
                    for folder, tree in zip([left, right], trees)
                ]
                checks = [f.result() for f in futures]
            plans = {}
            selected = {}
            for folder, check in zip([left, right], checks):
                if not check["ok"]:
                    continue
                solutions = load(folder / "solutions.json")
                for atom in load(folder / "plan.json")["atoms"]:
                    key = atom["id"]
                    if key in plans and plans[key] != atom:
                        raise ValueError("conflicting law " + key)
                    plans[key] = atom
                    selected[key] = min(
                        selected.get(key, solutions[key]),
                        solutions[key],
                        key=lambda x: (len(x), x),
                    )
            if not selected:
                raise ValueError(checks)
            out = Path(tmp) / "union"
            build({"atoms": list(plans.values())}, out, selected)
            merged = run(out, trees[2], cases)
            if not merged["ok"]:
                raise ValueError(merged)
            shutil.copytree(out, destination)
            save(
                destination / "race.json",
                dict(THESIS=checks[0], ANTITHESIS=checks[1], SYNTHESIS=merged),
            )
            return [c["ok"] for c in checks] + [True]
        finally:
            for t in reversed(trees):
                git("worktree", "remove", "--force", str(t))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("thesis", type=Path)
    p.add_argument("antithesis", type=Path)
    p.add_argument("--out", type=Path, default=RUN / "SYNTHESIS")
    p.add_argument("--cases", type=int, default=250000)
    args = p.parse_args()
    print(json.dumps(race(args.thesis, args.antithesis, args.out, args.cases)))
