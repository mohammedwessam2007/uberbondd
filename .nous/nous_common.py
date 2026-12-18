"""Shared plumbing for the HYPER-NOUS engines.

Everything here is deterministic and dependency-free. The engines import it
by path (they are run as scripts, not as an installed package), so this file
must stay importable on a bare Python 3.9+.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any, Iterable

NOUS_DIR = Path(__file__).resolve().parent
REPO_ROOT = NOUS_DIR.parent
STATE_DIR = Path(os.environ["NOUS_STATE_DIR"]) if os.environ.get("NOUS_STATE_DIR") else NOUS_DIR / "state"
CACHE_DIR = NOUS_DIR / "cache"
REFLEX_DIR = NOUS_DIR / "reflexes"

CODE_EXTENSIONS = {
    ".py": "python",
    ".mjs": "js", ".cjs": "js", ".js": "js", ".jsx": "js",
    ".ts": "ts", ".tsx": "ts", ".mts": "ts", ".cts": "ts",
    ".rs": "rust", ".go": "go", ".dart": "dart",
    ".java": "java", ".kt": "kotlin", ".swift": "swift",
    ".rb": "ruby", ".c": "c", ".h": "c", ".cc": "cpp", ".cpp": "cpp", ".hpp": "cpp",
    ".cs": "csharp", ".php": "php", ".sh": "shell",
}

# Directories that hold history, vendored code or generated data. Slicing
# them would only dilute the causal cone.
SKIP_DIRS = {
    "node_modules", ".git", "historical-archive", "lite", "artifacts",
    "data", ".cache", "__pycache__", "worktrees", "cache", "state",
}


def language_of(path: str | Path) -> str | None:
    return CODE_EXTENSIONS.get(Path(path).suffix.lower())


def estimate_tokens(text: str) -> int:
    """Conservative token estimate.

    Code tokenises denser than prose, so instead of the usual chars/4 rule we
    take the larger of chars/3.5 and the count of word-or-symbol pieces. Over
    estimating keeps the <=1,000 token promise honest.
    """
    if not text:
        return 0
    pieces = len(re.findall(r"[A-Za-z_][A-Za-z0-9_]*|\d+|[^\sA-Za-z0-9_]", text))
    return max(int(len(text) / 3.5 + 0.999), pieces)


def sha256_hex(data: bytes | str) -> str:
    if isinstance(data, str):
        data = data.encode("utf-8")
    return hashlib.sha256(data).hexdigest()


def merkle_root(leaves: Iterable[str]) -> str:
    """Binary SHA-256 Merkle root over hex leaf digests (odd node promoted)."""
    level = [bytes.fromhex(x) for x in leaves]
    if not level:
        return sha256_hex(b"")
    while len(level) > 1:
        nxt = []
        for i in range(0, len(level), 2):
            if i + 1 < len(level):
                nxt.append(hashlib.sha256(level[i] + level[i + 1]).digest())
            else:
                nxt.append(level[i])
        level = nxt
    return level[0].hex()


def read_json(path: Path, default: Any = None) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def read_stdin_text() -> str:
    if sys.stdin is None or sys.stdin.isatty():
        return ""
    try:
        import select
        # A hook writes its payload immediately; an interactive caller with an
        # inherited, never-closed pipe would otherwise block forever.
        ready, _, _ = select.select([sys.stdin], [], [], float(os.environ.get("NOUS_STDIN_WAIT", "1.0")))
        if not ready:
            return ""
        return sys.stdin.read()
    except (OSError, ValueError):
        return ""


def parse_hook_payload(raw: str) -> dict:
    """Claude Code hooks send one JSON object on stdin. Plain text is a prompt."""
    raw = raw.strip()
    if not raw:
        return {}
    try:
        payload = json.loads(raw)
    except ValueError:
        return {"prompt": raw}
    return payload if isinstance(payload, dict) else {"prompt": str(payload)}


def run(cmd: list[str], cwd: Path | None = None, timeout: float = 120,
        env: dict | None = None, stdin: str | None = None) -> subprocess.CompletedProcess:
    try:
        return subprocess.run(
            cmd, cwd=str(cwd or REPO_ROOT), capture_output=True, text=True,
            timeout=timeout, env=env, input=stdin,
        )
    except subprocess.TimeoutExpired as exc:
        out = exc.stdout.decode() if isinstance(exc.stdout, bytes) else (exc.stdout or "")
        err = exc.stderr.decode() if isinstance(exc.stderr, bytes) else (exc.stderr or "")
        return subprocess.CompletedProcess(cmd, 124, out, err + f"\n[nous] timeout after {timeout}s")
    except FileNotFoundError as exc:
        return subprocess.CompletedProcess(cmd, 127, "", f"[nous] {exc}")


def git(args: list[str], cwd: Path | None = None, timeout: float = 60) -> str:
    res = run(["git", *args], cwd=cwd, timeout=timeout)
    return res.stdout if res.returncode == 0 else ""


def tracked_code_files(root: Path = REPO_ROOT) -> list[Path]:
    listing = git(["ls-files", "-co", "--exclude-standard"], cwd=root)
    names = listing.splitlines() if listing else [
        str(p.relative_to(root)) for p in root.rglob("*") if p.is_file()
    ]
    files = []
    for name in names:
        parts = Path(name).parts
        if any(part in SKIP_DIRS for part in parts[:-1]):
            continue
        if language_of(name) is None:
            continue
        files.append(root / name)
    return sorted(files)


IDENT_RE = re.compile(r"[A-Za-z_$][A-Za-z0-9_$]*")


def split_identifier(word: str) -> list[str]:
    """`fetchUserById` / `fetch_user_by_id` -> ['fetch', 'user', 'by', 'id']."""
    spaced = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", word.replace("$", " "))
    spaced = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1 \2", spaced)
    return [p.lower() for p in re.split(r"[\s_\-]+", spaced) if p]


def emit(obj: Any, as_json: bool) -> None:
    if as_json:
        sys.stdout.write(json.dumps(obj, indent=2, sort_keys=True) + "\n")
    else:
        sys.stdout.write(str(obj).rstrip("\n") + "\n")
