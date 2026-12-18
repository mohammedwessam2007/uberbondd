#!/usr/bin/env python3
"""HYPER-NOUS Layer [5]: thesis / antithesis / synthesis git-worktree race.

  start   --hole H3 [--base REF]   create two isolated worktrees on new local
                                   branches nous/<hole>/thesis and .../antithesis
  judge   --hole H3                run the gauntlet in both worktrees in parallel
                                   and score them
  merge   --hole H3                build nous/<hole>/synthesis from the winner,
                                   graft the loser's surviving guard hunks that
                                   apply cleanly, re-run the gauntlet, and keep
                                   the graft only if synthesis still passes
  cleanup --hole H3 [--keep-synthesis]
  status

Nothing here pushes, merges into the user's branch, or deletes anything outside
.nous/worktrees and the nous/<hole>/* branches it created. The synthesis branch
is left for the caller to inspect and merge.
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from nous_common import NOUS_DIR, REPO_ROOT, STATE_DIR, emit, read_json, run, write_json  # noqa: E402

WT_ROOT = NOUS_DIR / "worktrees"
SIDES = ("thesis", "antithesis")
GUARD_RE = re.compile(r"^\+\s*(if\s*\(.*\)\s*(throw|return)|if\s+.+:\s*$|raise\s|assert\b|throw\s|"
                      r"nousCheck\(|_nous_check\(|invariant\(|Object\.freeze\(|if\s*\(!)")


class DialecticError(RuntimeError):
    pass


def _hole_key(hole: str) -> str:
    key = hole.lstrip("?").upper()
    if not re.match(r"^H\d+$", key):
        raise DialecticError(f"hole must look like H3 (or its ?H<n> form), got {hole!r}")
    return key


def _git(args: list[str], cwd: Path = REPO_ROOT, timeout: float = 240, check: bool = True):
    res = run(["git", *args], cwd=cwd, timeout=timeout)
    if check and res.returncode != 0:
        raise DialecticError(f"git {' '.join(args)} failed: {res.stderr.strip()[-400:]}")
    return res


def _state_path(key: str) -> Path:
    return STATE_DIR / f"dialectic-{key}.json"


def cmd_start(args: argparse.Namespace) -> dict:
    key = _hole_key(args.hole)
    base = _git(["rev-parse", args.base]).stdout.strip()
    WT_ROOT.mkdir(parents=True, exist_ok=True)
    out = {"hole": key, "base": base, "worktrees": {}}
    for side in SIDES:
        path = WT_ROOT / f"{key}-{side}"
        branch = f"nous/{key}/{side}"
        if path.exists():
            raise DialecticError(f"{path} already exists; run cleanup --hole {key} first")
        if _git(["rev-parse", "--verify", "-q", branch], check=False).returncode == 0:
            raise DialecticError(f"branch {branch} already exists; run cleanup --hole {key} first")
        _git(["worktree", "add", "-b", branch, str(path), base])
        out["worktrees"][side] = {"path": str(path), "branch": branch}
    out["brief"] = {
        "thesis": "clean algorithmic elegance: smallest correct total function, no defensive noise",
        "antithesis": "paranoid zero-trust: validate every input, fail closed, guard every boundary",
    }
    write_json(_state_path(key), out)
    return out


def _side_paths(key: str) -> dict:
    state = read_json(_state_path(key))
    if not state:
        raise DialecticError(f"no dialectic recorded for {key}; run start first")
    return state


def _commit_if_dirty(path: Path, message: str) -> None:
    if _git(["status", "--porcelain"], cwd=path).stdout.strip():
        _git(["add", "-A"], cwd=path)
        _git(["-c", "user.name=nous", "-c", "user.email=nous@localhost", "commit", "-q", "-m", message], cwd=path)


def _gauntlet(path: Path, base: str, extra: list[str]) -> dict:
    cmd = [sys.executable, str(NOUS_DIR / "gauntlet.py"), "--root", str(path), "--base", base, "--json", *extra]
    res = run(cmd, cwd=path, timeout=1800)
    try:
        report = json.loads(res.stdout)
    except ValueError:
        report = {"status": "error", "stages": [], "files": {}, "log": (res.stdout + res.stderr)[-800:]}
    report["exit_code"] = res.returncode
    return report


def score_report(report: dict, diff_lines: int) -> dict:
    stages = {s["stage"]: s for s in report.get("stages", [])}
    score = 0.0
    notes = []
    hard_fail = report.get("exit_code") == 2 or stages.get("anti-lazy", {}).get("status") == "fail"
    if hard_fail:
        notes.append("anti-lazy failed (disqualified)")
    for name, weight in (("native", 40), ("contracts", 25), ("egraph", 5), ("fuzz", 10)):
        st = stages.get(name)
        if st is None:
            continue
        if st["status"] == "pass":
            score += weight
        else:
            notes.append(f"{name} failed")
    mut = stages.get("mutation")
    if mut and mut.get("total"):
        score += 20 * float(mut.get("score", 0))
    elif mut:
        score += 10
    proved = sum(1 for r in stages.get("contracts", {}).get("results", []) if r.get("result") == "PROVED")
    score += 2 * proved
    score -= min(10, diff_lines / 40)
    return {"score": round(-1 if hard_fail else score, 2), "disqualified": hard_fail, "proved": proved, "notes": notes}


def cmd_judge(args: argparse.Namespace) -> dict:
    key = _hole_key(args.hole)
    state = _side_paths(key)
    base = state["base"]
    extra = [] if not args.fast else ["--skip-mutation", "--fuzz-inputs", "5000", "--fuzz-seconds", "5"]
    for side in SIDES:
        _commit_if_dirty(Path(state["worktrees"][side]["path"]), f"nous {key} {side}")
    with ThreadPoolExecutor(max_workers=2) as pool:
        futs = {side: pool.submit(_gauntlet, Path(state["worktrees"][side]["path"]), base, extra) for side in SIDES}
        reports = {side: f.result() for side, f in futs.items()}
    verdicts = {}
    for side in SIDES:
        path = Path(state["worktrees"][side]["path"])
        diff = _git(["diff", "--numstat", base, "HEAD"], cwd=path).stdout
        lines = sum(int(a) + int(b) for a, b, *_ in (row.split("\t") for row in diff.splitlines()) if a.isdigit() and b.isdigit())
        verdicts[side] = {**score_report(reports[side], lines), "status": reports[side].get("status"),
                          "diff_lines": lines, "files": reports[side].get("files", {})}
    if all(v["disqualified"] for v in verdicts.values()):
        winner = None
    else:
        winner = max(SIDES, key=lambda s: (not verdicts[s]["disqualified"], verdicts[s]["score"], -verdicts[s]["diff_lines"]))
    state["judgement"] = {"verdicts": verdicts, "winner": winner}
    write_json(_state_path(key), state)
    return {"hole": key, "winner": winner, "verdicts": verdicts}


def guard_hunks(diff: str) -> list[str]:
    """Split a unified diff into per-hunk patches and keep the ones adding guards."""
    patches = []
    header: list[str] = []
    hunk: list[str] = []
    file_header: list[str] = []

    def flush() -> None:
        if hunk and any(GUARD_RE.match(l) for l in hunk if l.startswith("+")):
            patches.append("\n".join(file_header + hunk) + "\n")

    for line in diff.splitlines():
        if line.startswith("diff --git"):
            flush()
            hunk = []
            header = [line]
            file_header = header
            continue
        if line.startswith(("index ", "--- ", "+++ ", "new file mode", "deleted file mode")) and not hunk:
            header.append(line)
            continue
        if line.startswith("@@"):
            flush()
            hunk = [line]
            continue
        if hunk:
            hunk.append(line)
    flush()
    return patches


def cmd_merge(args: argparse.Namespace) -> dict:
    key = _hole_key(args.hole)
    state = _side_paths(key)
    judgement = state.get("judgement")
    if not judgement:
        raise DialecticError("run judge before merge")
    winner = judgement["winner"]
    if not winner:
        raise DialecticError("both sides were disqualified by the anti-lazy gate; nothing to synthesize")
    loser = "antithesis" if winner == "thesis" else "thesis"
    base = state["base"]
    synth_path = WT_ROOT / f"{key}-synthesis"
    synth_branch = f"nous/{key}/synthesis"
    if synth_path.exists():
        raise DialecticError(f"{synth_path} exists; cleanup first")
    win_branch = state["worktrees"][winner]["branch"]
    _git(["worktree", "add", "-b", synth_branch, str(synth_path), win_branch])
    loser_path = Path(state["worktrees"][loser]["path"])
    loser_diff = _git(["diff", "--no-color", base, "HEAD"], cwd=loser_path).stdout
    grafted, rejected = [], []
    with tempfile.TemporaryDirectory(prefix="nous-graft-") as tmp:
        for i, patch in enumerate(guard_hunks(loser_diff)):
            pfile = Path(tmp) / f"g{i}.patch"
            pfile.write_text(patch, encoding="utf-8")
            check = run(["git", "apply", "--check", "--3way", str(pfile)], cwd=synth_path)
            if check.returncode != 0:
                rejected.append({"patch": i, "reason": check.stderr.strip()[-200:]})
                continue
            applied = run(["git", "apply", "--3way", str(pfile)], cwd=synth_path)
            (grafted if applied.returncode == 0 else rejected).append({"patch": i, "reason": applied.stderr.strip()[-200:]})
    report = None
    kept_graft = False
    if grafted:
        _commit_if_dirty(synth_path, f"nous {key} synthesis: graft {len(grafted)} antithesis guard hunk(s)")
        report = _gauntlet(synth_path, base, ["--skip-mutation"] if args.fast else [])
        if report.get("status") == "pass":
            kept_graft = True
        else:
            _git(["reset", "-q", "--hard", win_branch], cwd=synth_path)
            report = _gauntlet(synth_path, base, ["--skip-mutation"] if args.fast else [])
    else:
        report = _gauntlet(synth_path, base, ["--skip-mutation"] if args.fast else [])
    head = _git(["rev-parse", "HEAD"], cwd=synth_path).stdout.strip()
    state["synthesis"] = {"path": str(synth_path), "branch": synth_branch, "head": head, "winner": winner,
                          "grafted": len(grafted) if kept_graft else 0, "rejected": rejected,
                          "status": report.get("status")}
    write_json(_state_path(key), state)
    return {"hole": key, **state["synthesis"],
            "next": f"inspect then merge {synth_branch} into your branch yourself (git merge --no-ff {synth_branch})"}


def cmd_cleanup(args: argparse.Namespace) -> dict:
    key = _hole_key(args.hole)
    removed = []
    sides = list(SIDES) + ([] if args.keep_synthesis else ["synthesis"])
    for side in sides:
        path = WT_ROOT / f"{key}-{side}"
        if path.exists():
            _git(["worktree", "remove", "--force", str(path)], check=False)
            if path.exists():
                shutil.rmtree(path, ignore_errors=True)
            removed.append(str(path))
        branch = f"nous/{key}/{side}"
        if _git(["rev-parse", "--verify", "-q", branch], check=False).returncode == 0:
            _git(["branch", "-D", branch], check=False)
            removed.append(branch)
    _git(["worktree", "prune"], check=False)
    if not args.keep_synthesis:
        _state_path(key).unlink(missing_ok=True)
    return {"hole": key, "removed": removed}


def cmd_status(args: argparse.Namespace) -> dict:
    out = []
    for p in sorted(STATE_DIR.glob("dialectic-*.json")) if STATE_DIR.is_dir() else []:
        s = read_json(p, {})
        out.append({"hole": s.get("hole"), "winner": (s.get("judgement") or {}).get("winner"),
                    "synthesis": (s.get("synthesis") or {}).get("branch")})
    return {"dialectics": out}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("start")
    s.add_argument("--hole", required=True)
    s.add_argument("--base", default="HEAD")
    s.set_defaults(fn=cmd_start)
    for name, fn in (("judge", cmd_judge), ("merge", cmd_merge)):
        p = sub.add_parser(name)
        p.add_argument("--hole", required=True)
        p.add_argument("--fast", action="store_true", help="skip mutation testing and shorten fuzzing")
        p.set_defaults(fn=fn)
    c = sub.add_parser("cleanup")
    c.add_argument("--hole", required=True)
    c.add_argument("--keep-synthesis", action="store_true")
    c.set_defaults(fn=cmd_cleanup)
    st = sub.add_parser("status")
    st.set_defaults(fn=cmd_status)
    args = ap.parse_args(argv)
    try:
        emit(args.fn(args), True)
    except DialecticError as exc:
        sys.stderr.write(f"[nous dialectic] {exc}\n")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
