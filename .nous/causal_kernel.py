"""Content-addressed metadata, bounded context and reviewed AST rewrites."""

import argparse
import ast
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

HOME = Path(".nous")
RUN = HOME / "run"
INDEX = Path(".shadow/index.json")
GENOME = HOME / "ERROR_GENOME.json"


def git(*args):
    return subprocess.check_output(["git", *args]).decode()


def files():
    names = git("ls-files", "-z", "--cached", "--others", "--exclude-standard")
    return sorted(
        {
            Path(x)
            for x in names.split("\0")
            if x and Path(x).is_file() and not Path(x).is_symlink() and x != "NOUS.lock"
        }
    )


def digest(data):
    return hashlib.sha256(data).hexdigest()


def merkle(nodes):
    while len(nodes) > 1:
        nodes = [
            digest("".join(nodes[i : i + 2]).encode()) for i in range(0, len(nodes), 2)
        ]
    return nodes[0] if nodes else digest(b"")


def root():
    return merkle([digest(os.fsencode(p) + b"\0" + p.read_bytes()) for p in files()])


def save(path, value):
    path.parent.mkdir(exist_ok=True, parents=True)
    with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False) as f:
        f.write(
            value
            if isinstance(value, str)
            else json.dumps(value, sort_keys=True, indent=2) + "\n"
        )
    os.replace(f.name, path)


def load(path, default=None):
    return json.loads(path.read_text()) if path.exists() else default


def clip(text, n):
    return text.encode()[:n].decode(errors="ignore")


def fingerprint(node):
    return digest(ast.dump(node, include_attributes=False).encode())


JS = {".mjs", ".js", ".cjs"}


def javascript(paths, mode):
    paths = [str(p) for p in paths if p.suffix in JS]
    if not paths:
        return {}
    try:
        data = subprocess.check_output(
            ["node", "--expose-internals", ".nous/syntax.cjs", mode],
            input=json.dumps(paths).encode(),
        )
        return dict(json.loads(x) for x in data.splitlines())
    except (OSError, subprocess.CalledProcessError):
        return {p: {"error": "parser unavailable"} for p in paths}


def shadow():
    paths = files()
    old = load(INDEX, {})
    cache = load(RUN / "hashes.json", {})
    parser_id = digest((HOME / "syntax.cjs").read_bytes())
    hashes = {
        str(p): parser_id + digest(p.read_bytes()) for p in paths if p.suffix in JS
    }
    index = {p: old[p] for p, h in hashes.items() if p in old and cache.get(p) == h}
    for p, rows in javascript(
        [Path(p) for p in hashes if p not in index], "shadow"
    ).items():
        if "error" in rows:
            rows = {
                m[1]: {"args": m[2].split(",")}
                for m in re.finditer(
                    r"function\s+(\w+)\s*\(([^)]*)\)", Path(p).read_text()
                )
            }
            hashes.pop(p)
        index[p] = rows
    for path in paths:
        if path.suffix != ".py":
            continue
        try:
            tree = ast.parse(path.read_bytes())
        except SyntaxError:
            hashes.pop(str(path), None)
            continue
        rows = {}
        for n in ast.walk(tree):
            if isinstance(n, ast.ClassDef):
                rows[n.name] = dict(bases=list(map(ast.unparse, n.bases)))
            if not isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)):
                continue
            args = n.args
            params = [
                a.arg + (":" + ast.unparse(a.annotation) if a.annotation else "")
                for a in [
                    *args.posonlyargs,
                    *args.args,
                    *args.kwonlyargs,
                    args.vararg,
                    args.kwarg,
                ]
                if a
            ]
            transitions = {}
            calls, laws = set(), []
            for t in ast.walk(n):
                if isinstance(t, ast.Call):
                    calls.add(ast.unparse(t.func).split(".")[-1])
                if isinstance(t, ast.Assert):
                    laws.append(ast.unparse(t.test))
                if isinstance(t, (ast.Assign, ast.AnnAssign, ast.AugAssign)):
                    for target in (
                        t.targets if isinstance(t, ast.Assign) else [t.target]
                    ):
                        transitions[ast.unparse(target)] = (
                            sorted(
                                {
                                    a.id
                                    for a in ast.walk(t.value)
                                    if isinstance(a, ast.Name)
                                }
                            )
                            if t.value
                            else []
                        )
            rows[n.name + "@" + str(n.lineno)] = dict(
                args=params,
                returns=ast.unparse(n.returns) if n.returns else None,
                edges=sorted(calls),
                state=transitions,
                laws=laws,
            )
        index[str(path)] = rows
    save(INDEX, index)
    save(RUN / "hashes.json", hashes)
    return index


def cone(query):
    idx = load(INDEX) if INDEX.exists() else shadow()
    terms = set(re.findall(r"\w+", query.lower()))
    rows = [(p, k, r) for p, m in idx.items() for k, r in m.items()]

    def rank(item):
        p, k, r = item
        return 10 * (k.split("@")[0].lower() in terms) + len(
            terms.intersection(re.findall(r"\w+", p.lower().replace("_", " ")))
        )

    by_name = {}
    for x in rows:
        by_name.setdefault(x[1].split("@")[0], []).append(x)
    queue = sorted(filter(rank, rows), key=rank, reverse=True)[:64] or rows[:1]
    seen, out = set(), []
    while queue and len(out) < 20:
        p, k, r = queue.pop(0)
        if (p, k) in seen:
            continue
        seen.add((p, k))
        for group in (["args", "returns", "bases"], ["laws"], ["edges"], ["state"]):
            row = [p, k, {s: r[s] for s in group if r.get(s)}]
            if row[2] and len(json.dumps(out + [row])) < 599:
                out.append(row)
        queue[:0] = [
            x
            for edge in r.get("edges", [])
            for x in by_name.get(edge, [])[:2]
            if (x[0], x[1]) not in seen
        ][:8]
        if len(json.dumps(out)) > 500 or len(seen) >= 64:
            break
    return out


def js_reflex(**data):
    return json.loads(
        subprocess.check_output(
            ["node", "--expose-internals", ".nous/reflex.cjs"],
            input=json.dumps(data).encode(),
        )
    )


def replay(path, write=False):
    rules = {p.stem: load(p) for p in (HOME / "reflexes").glob("*.json")}
    if path.suffix in JS:
        result = js_reflex(source=path.read_text(), rules=rules)
        if write:
            if path.is_symlink():
                raise ValueError("refusing symlink")
            path.write_text(result)
        return result

    class Rewrite(ast.NodeTransformer):
        def visit(self, node):
            if isinstance(node, ast.expr):
                rule = rules.get(fingerprint(node))
                if rule and isinstance(getattr(node, "ctx", ast.Load()), ast.Load):
                    return ast.copy_location(
                        ast.parse(rule["after"], mode="eval").body, node
                    )
            return super().visit(node)

    source = path.read_text()
    tree = ast.parse(source)
    edits = []
    for node in ast.walk(tree):
        if isinstance(node, ast.expr) and fingerprint(node) in rules:
            value = Rewrite().visit(node)
            if value is not node:
                edits.append((node, value))
    lines = source.encode().splitlines(keepends=True)
    offsets = [0]
    for line in lines:
        offsets.append(offsets[-1] + len(line))
    data = source.encode()
    spans = sorted(
        (
            offsets[n.lineno - 1] + n.col_offset,
            offsets[n.end_lineno - 1] + n.end_col_offset,
            ("(" + ast.unparse(v) + ")").encode(),
        )
        for n, v in edits
    )
    for (start, end, _), (next_start, _, _) in zip(spans, spans[1:]):
        if end > next_start:
            raise ValueError("overlapping reflexes")
    for start, end, new in reversed(spans):
        data = data[:start] + new + data[end:]
    compile(data, str(path), "exec")
    if write and spans:
        if path.is_symlink():
            raise ValueError("refusing symlink")
        path.write_bytes(data)
    return data.decode()


def distill(pair=None, language="py"):
    if pair and language == "js":
        rule = js_reflex(pair=pair)
        save(HOME / "reflexes" / (rule["key"] + ".json"), rule)
    elif pair:
        before, after = [ast.parse(s, mode="eval").body for s in pair]
        save(
            HOME / "reflexes" / (fingerprint(before) + ".json"),
            dict(after=ast.unparse(after)),
        )
    genome = load(GENOME)
    for event in sorted(RUN.glob("failure-*.json")):
        entry = load(event)
        for key in genome:
            genome[key] = sorted(set(genome[key] + entry.get(key, [])))
        save(GENOME, genome)
        event.unlink()
    idx = shadow()
    laws = [
        law
        for mod in idx.values()
        for row in mod.values()
        for law in row.get("laws", [])
    ]
    holes = [
        f"{p}:{m}"
        for p in files()
        if p.suffix in JS | {".py"}
        for m in re.findall(r"(?m)^\s*(?:#|//) (\?[A]\d+)\b", p.read_text())
    ]

    def compact(items):
        preview = []
        for item in dict.fromkeys(items):
            if len(json.dumps(preview + [item])) <= 1350:
                preview.append(item)
            if len(json.dumps(preview)) > 1250:
                break
        return (
            json.dumps(preview)
            + " count="
            + str(len(items))
            + " sha256="
            + digest(json.dumps(items).encode())
        )

    save(
        Path("NOUS.lock"),
        f"MERKLE_ROOT {root()}\nACTIVE_INVARIANTS {compact(laws)}\nOPEN_ATOMS {compact(holes)}\n",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["shadow", "slice", "replay", "distill"])
    parser.add_argument("target", nargs="?")
    parser.add_argument("--learn", nargs=2)
    parser.add_argument("--language", choices=["py", "js"], default="py")
    parser.add_argument("--write", action="store_true")
    a = parser.parse_args()
    if a.mode == "shadow":
        shadow()
    elif a.mode == "slice":
        query = a.target if a.target is not None else json.load(sys.stdin)["prompt"]
        print(
            json.dumps(dict(prompt=query, shadow=cone(query)))
            if a.target is None
            else json.dumps(cone(query))
        )
    elif a.mode == "replay":
        print(replay(Path(a.target), a.write), end="")
    else:
        distill(a.learn, a.language)
