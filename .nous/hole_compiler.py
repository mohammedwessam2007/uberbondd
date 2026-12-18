#!/usr/bin/env python3
"""HYPER-NOUS Layer [4]: zero-token skeleton and typed-hole compiler.

Input: a hole DAG, either JSON

    {"module": "src/duration-format.mjs", "lang": "js", "laws": ["..."],
     "holes": [{"id": "?H<n>", "name": "formatDuration",
                "params": [{"name": "seconds", "type": "int"}], "returns": "string",
                "requires": ["seconds >= 0"], "ensures": ["result >= 0"],
                "deps": [], "lines": [12, 20], "doc": "h:mm:ss"}],
     "properties": [{"hole": "?H<n>", "input": {"seconds": 3600}, "expect": "'1:00:00'"}]}

or the architect's terse line form, one hole per line:

    ?H<n> formatDuration(seconds:int) -> string | req: seconds >= 0 | ens: result >= 0 | deps: ?H<m>

Output: a typed module whose public functions validate @requires/@ensures at
runtime and delegate to one private `<name>Body` function per hole. Each body
holds only a hole marker and a throwing sentinel, so the anti-lazy gate keeps
failing until the builder collapses it. A seeded property-test harness is
generated next to the repository's tests.

Commands: compile, status, next, check.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from nous_common import REPO_ROOT, STATE_DIR, emit, read_json, read_stdin_text, write_json  # noqa: E402

HOLE_MARK = "?" + "H"  # assembled so this source never reads as an uncollapsed hole
HOLE_RE = re.compile(r"\?H(\d+)\b")
TYPE_JS = {"int": "integer", "integer": "integer", "number": "number", "float": "number", "string": "string",
           "str": "string", "bool": "boolean", "boolean": "boolean", "array": "Array<unknown>",
           "list": "Array<unknown>", "object": "Object", "dict": "Object", "void": "void"}
TYPE_PY = {"int": "int", "integer": "int", "number": "float", "float": "float", "string": "str", "str": "str",
           "bool": "bool", "boolean": "bool", "array": "list", "list": "list", "object": "dict", "dict": "dict",
           "void": "None"}
JS_RUNTIME_TYPE = {"integer": "Number.isInteger(result)", "number": "Number.isFinite(result)",
                   "string": "typeof result === 'string'", "boolean": "typeof result === 'boolean'",
                   "Array<unknown>": "Array.isArray(result)", "Object": "result !== null && typeof result === 'object'"}
PY_RUNTIME_TYPE = {"int": "isinstance(result, int) and not isinstance(result, bool)", "float": "isinstance(result, (int, float))",
                   "str": "isinstance(result, str)", "bool": "isinstance(result, bool)", "list": "isinstance(result, list)",
                   "dict": "isinstance(result, dict)"}


class DagError(ValueError):
    pass


def parse_terse(text: str) -> dict:
    holes = []
    for line in text.splitlines():
        line = line.strip()
        m = re.match(r"^\?H(\d+)\s+([A-Za-z_$][\w$]*)\s*\(([^)]*)\)\s*(?:->|:)\s*([\w<>\[\]]+)\s*(.*)$", line)
        if not m:
            continue
        params = []
        for raw in [p.strip() for p in m.group(3).split(",") if p.strip()]:
            name, _, typ = raw.partition(":")
            params.append({"name": name.strip(), "type": (typ.strip() or "number")})
        hole = {"id": f"?H{m.group(1)}", "name": m.group(2), "params": params, "returns": m.group(4),
                "requires": [], "ensures": [], "deps": [], "lines": [12, 20]}
        for part in m.group(5).split("|"):
            key, _, val = part.strip().partition(":")
            key = key.strip().lower()
            if key in {"req", "requires", "pre"} and val.strip():
                hole["requires"] += [v.strip() for v in val.split("&&") if v.strip()] if "||" not in val else [val.strip()]
            elif key in {"ens", "ensures", "post"} and val.strip():
                hole["ensures"].append(val.strip())
            elif key == "deps":
                hole["deps"] = re.findall(r"\?H\d+", val)
            elif key == "doc":
                hole["doc"] = val.strip()
        holes.append(hole)
    laws = [l.strip()[4:].strip() for l in text.splitlines() if l.strip().upper().startswith("LAW:")]
    return {"holes": holes, "laws": laws}


def load_dag(raw: str) -> dict:
    raw = raw.strip()
    if not raw:
        raise DagError("empty hole DAG")
    try:
        dag = json.loads(raw)
    except ValueError:
        dag = parse_terse(raw)
    if not isinstance(dag, dict) or not dag.get("holes"):
        raise DagError("hole DAG has no holes")
    ids = set()
    for h in dag["holes"]:
        for key in ("id", "name"):
            if not h.get(key):
                raise DagError(f"hole missing {key}: {h}")
        if not re.match(r"^\?H\d+$", h["id"]):
            raise DagError(f"bad hole id {h['id']}")
        if not re.match(r"^[A-Za-z_$][\w$]*$", h["name"]):
            raise DagError(f"bad identifier {h['name']}")
        if h["id"] in ids:
            raise DagError(f"duplicate hole {h['id']}")
        ids.add(h["id"])
        h.setdefault("params", [])
        h.setdefault("returns", "void")
        h.setdefault("requires", [])
        h.setdefault("ensures", [])
        h.setdefault("deps", [])
        lo, hi = (h.get("lines") or [12, 20])[:2]
        if not (1 <= lo <= hi <= 20):
            raise DagError(f"{h['id']} line budget must satisfy 1 <= lo <= hi <= 20, got {lo}-{hi}")
        h["lines"] = [lo, hi]
    for h in dag["holes"]:
        for d in h["deps"]:
            if d not in ids:
                raise DagError(f"{h['id']} depends on unknown hole {d}")
    topo_order(dag["holes"])  # raises on cycles
    return dag


def topo_order(holes: list[dict]) -> list[dict]:
    by_id = {h["id"]: h for h in holes}
    state: dict[str, int] = {}
    order: list[dict] = []

    def visit(hid: str, path: list[str]) -> None:
        if state.get(hid) == 2:
            return
        if state.get(hid) == 1:
            raise DagError("cycle in hole DAG: " + " -> ".join(path + [hid]))
        state[hid] = 1
        for d in sorted(by_id[hid]["deps"], key=lambda x: int(x[2:])):
            visit(d, path + [hid])
        state[hid] = 2
        order.append(by_id[hid])

    for h in sorted(holes, key=lambda x: int(x["id"][2:])):
        visit(h["id"], [])
    return order


def js_quote(s: str) -> str:
    return json.dumps(s)


def label(hid: str) -> str:
    """Persistent name of a hole ("H3"). Only the open-hole marker inside a body
    uses the open "?H<n>" form, so collapsing the body clears every gate finding."""
    return hid.lstrip("?")


def compile_js(dag: dict, module_rel: str) -> tuple[str, list[str]]:
    holes = topo_order(dag["holes"])
    out = [
        "// Generated by .nous/hole_compiler.py (HYPER-NOUS layer 4). Do not hand-edit the contract wrappers;",
        "// collapse each typed hole body (12-20 lines), then run: python3 .nous/gauntlet.py",
    ]
    for law in dag.get("laws", []):
        out.append(f"// LAW: {law}")
    out += [
        "",
        "export class NousContractError extends Error {",
        "  constructor(kind, hole, detail) {",
        "    super(`${kind} violated in ${hole}: ${detail}`);",
        "    this.name = 'NousContractError';",
        "    this.kind = kind;",
        "    this.hole = hole;",
        "  }",
        "}",
        "",
        "function nousCheck(condition, kind, hole, detail) {",
        "  if (!condition) throw new NousContractError(kind, hole, detail);",
        "}",
        "",
    ]
    exported = []
    for h in holes:
        params = [p["name"] for p in h["params"]]
        ret_t = TYPE_JS.get(str(h["returns"]).lower(), h["returns"])
        doc = ["/**", f" * {label(h['id'])} {h['name']}" + (f" -- {h['doc']}" if h.get("doc") else "")]
        for p in h["params"]:
            doc.append(f" * @param {{{TYPE_JS.get(str(p['type']).lower(), p['type'])}}} {p['name']}")
        doc.append(f" * @returns {{{ret_t}}}")
        for r in h["requires"]:
            doc.append(f" * @requires {r}")
        for e in h["ensures"]:
            doc.append(f" * @ensures {e}")
        if h["deps"]:
            doc.append(f" * depends on: {', '.join(label(d) for d in h['deps'])}")
        doc.append(" */")
        out += doc
        out.append(f"export function {h['name']}({', '.join(params)}) {{")
        for p in h["params"]:
            jt = TYPE_JS.get(str(p["type"]).lower())
            if jt in JS_RUNTIME_TYPE:
                check = JS_RUNTIME_TYPE[jt].replace("result", p["name"])
                detail = js_quote(p["name"] + " is " + jt)
                out.append(f"  nousCheck({check}, 'requires', {js_quote(label(h['id']))}, {detail});")
        for r in h["requires"]:
            out.append(f"  nousCheck({r}, 'requires', {js_quote(label(h['id']))}, {js_quote(r)});")
        out.append(f"  const result = {h['name']}Body({', '.join(params)});")
        if ret_t in JS_RUNTIME_TYPE:
            out.append(f"  nousCheck({JS_RUNTIME_TYPE[ret_t]}, 'ensures', {js_quote(label(h['id']))}, {js_quote('result is ' + ret_t)});")
        for e in h["ensures"]:
            out.append(f"  nousCheck({e}, 'ensures', {js_quote(label(h['id']))}, {js_quote(e)});")
        out.append("  return result;")
        out.append("}")
        out.append("")
        body_doc = ["/**", f" * Body of {label(h['id'])}."]
        body_doc += [f" * @requires {r}" for r in h["requires"]]
        body_doc += [f" * @ensures {e}" for e in h["ensures"]]
        body_doc.append(" */")
        out += body_doc
        out.append(f"function {h['name']}Body({', '.join(params)}) {{")
        out.append(f"  // {h['id']} [{h['lines'][0]}-{h['lines'][1]} lines] collapse this hole with complete code; return the value.")
        out.append(f"  throw new NousContractError('hole', {js_quote(label(h['id']))}, 'typed hole not collapsed yet');")
        out.append("}")
        out.append("")
        exported.append(h["name"])
    return "\n".join(out).rstrip() + "\n", exported


def compile_py(dag: dict, module_rel: str) -> tuple[str, list[str]]:
    holes = topo_order(dag["holes"])
    out = ['"""Generated by .nous/hole_compiler.py (HYPER-NOUS layer 4).',
           "", "Collapse each typed hole body (12-20 lines), then run: python3 .nous/gauntlet.py"]
    out += [f"LAW: {law}" for law in dag.get("laws", [])]
    out += ['"""', "from __future__ import annotations", "", "",
            "class NousContractError(AssertionError):",
            "    def __init__(self, kind: str, hole: str, detail: str) -> None:",
            "        super().__init__(f\"{kind} violated in {hole}: {detail}\")",
            "        self.kind = kind",
            "        self.hole = hole", "", "",
            "def _nous_check(condition: bool, kind: str, hole: str, detail: str) -> None:",
            "    if not condition:",
            "        raise NousContractError(kind, hole, detail)", "", ""]
    exported = []
    for h in holes:
        params = [(p["name"], TYPE_PY.get(str(p["type"]).lower(), str(p["type"]))) for p in h["params"]]
        ret_t = TYPE_PY.get(str(h["returns"]).lower(), str(h["returns"]))
        sig = ", ".join(f"{n}: {t}" for n, t in params)
        args = ", ".join(n for n, _ in params)
        contract = [f"    @requires {r}" for r in h["requires"]] + [f"    @ensures {e}" for e in h["ensures"]]
        out.append(f"def {h['name']}({sig}) -> {ret_t}:")
        out.append(f'    """{label(h["id"])} {h["name"]}' + (f" -- {h['doc']}" if h.get("doc") else ""))
        if contract:
            out.append("")
            out += contract
        out.append('    """')
        for n, t in params:
            if t in PY_RUNTIME_TYPE:
                out.append(f"    _nous_check({PY_RUNTIME_TYPE[t].replace('result', n)}, 'requires', {label(h['id'])!r}, {n + ' is ' + t!r})")
        for r in h["requires"]:
            out.append(f"    _nous_check({r}, 'requires', {label(h['id'])!r}, {r!r})")
        out.append(f"    result = _{h['name']}_body({args})")
        if ret_t in PY_RUNTIME_TYPE:
            out.append(f"    _nous_check({PY_RUNTIME_TYPE[ret_t]}, 'ensures', {label(h['id'])!r}, {'result is ' + ret_t!r})")
        for e in h["ensures"]:
            out.append(f"    _nous_check({e}, 'ensures', {label(h['id'])!r}, {e!r})")
        out += ["    return result", "", ""]
        out.append(f"def _{h['name']}_body({sig}) -> {ret_t}:")
        out.append(f'    """Body of {label(h["id"])}.')
        if contract:
            out.append("")
            out += contract
        out.append('    """')
        out.append(f"    # {h['id']} [{h['lines'][0]}-{h['lines'][1]} lines] collapse this hole with complete code; return the value.")
        out.append(f"    raise NousContractError('hole', {label(h['id'])!r}, 'typed hole not collapsed yet')")
        out += ["", ""]
        exported.append(h["name"])
    return "\n".join(out).rstrip() + "\n", exported


def _bounds(requires: list[str], name: str, lang: str) -> tuple[float, float]:
    from gauntlet import ParseError, _bounds_from, parse_expr
    lo, hi = -1e6, 1e6
    for r in requires:
        try:
            l2, h2 = _bounds_from(parse_expr(r, lang), name)
        except (ParseError, IndexError, ValueError):
            continue
        lo, hi = max(lo, l2), min(hi, h2)
    return lo, hi


def js_tests(dag: dict, module_rel: str, test_rel: str, exported: list[str], cases: int) -> str:
    rel_import = Path("../" * (len(Path(test_rel).parts) - 1) + module_rel).as_posix()
    if not rel_import.startswith("."):
        rel_import = "./" + rel_import
    lines = [
        "// Generated by .nous/hole_compiler.py: seeded property tests for the typed holes.",
        "import test from 'node:test';",
        "import assert from 'node:assert/strict';",
        f"import {{ NousContractError, {', '.join(exported)} }} from {js_quote(rel_import)};",
        "",
        "function rng(seed) {",
        "  let s = seed >>> 0 || 0x9e3779b9;",
        "  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };",
        "}",
        "const gen = {",
        "  integer: (r, lo, hi) => { const edges = [lo, hi, lo + 1, hi - 1, 0, 1, -1]; return r() < 0.2 ? edges[Math.floor(r() * edges.length)] : Math.floor(lo + r() * (hi - lo + 1)); },",
        "  number: (r, lo, hi) => (r() < 0.2 ? [lo, hi, 0, -0, 0.5][Math.floor(r() * 5)] : lo + r() * (hi - lo)),",
        "  string: (r) => String.fromCharCode(...Array.from({ length: Math.floor(r() * 24) }, () => 32 + Math.floor(r() * 0x2fff))),",
        "  boolean: (r) => r() < 0.5,",
        "  'Array<unknown>': (r) => Array.from({ length: Math.floor(r() * 8) }, () => Math.floor(r() * 100)),",
        "  Object: (r) => ({ id: Math.floor(r() * 1000), name: String(r()) }),",
        "};",
        "",
    ]
    for h in topo_order(dag["holes"]):
        decls = []
        for p in h["params"]:
            jt = TYPE_JS.get(str(p["type"]).lower(), "number")
            lo, hi = _bounds(h["requires"], p["name"], "js")
            lo, hi = max(lo, -1e6), min(hi, 1e6)
            g = f"gen[{js_quote(jt)}] ?? gen.number"
            decls.append(f"    const {p['name']} = ({g})(r, {int(lo) if jt == 'integer' else lo}, {int(hi) if jt == 'integer' else hi});")
        args = ", ".join(p["name"] for p in h["params"])
        pre = " && ".join(f"({r})" for r in h["requires"]) or "true"
        post = " && ".join(f"({e})" for e in h["ensures"]) or "true"
        seed = 0x1000 + int(h["id"][2:])
        lines += [
            f"test({js_quote(label(h['id']) + ' ' + h['name'] + f' honours its contract on {cases} seeded inputs')}, () => {{",
            f"  const r = rng({seed});",
            "  let admitted = 0;",
            f"  for (let i = 0; i < {cases}; i += 1) {{",
            *decls,
            f"    if (!({pre})) {{",
            f"      assert.throws(() => {h['name']}({args}), NousContractError);",
            "      continue;",
            "    }",
            f"    const result = {h['name']}({args});",
            f"    assert.ok({post}, `ensures failed for ${{JSON.stringify([{args}])}}`);",
            "    admitted += 1;",
            "  }",
            "  assert.ok(admitted > 0, 'no generated input satisfied @requires; widen the generator bounds');",
            "});",
            "",
        ]
    for prop in dag.get("properties", []):
        h = next((x for x in dag["holes"] if x["id"] == prop.get("hole")), None)
        if not h or "input" not in prop:
            continue
        args = ", ".join(json.dumps(prop["input"].get(p["name"])) for p in h["params"])
        if "throws" in prop:
            lines += [f"test({js_quote(label(h['id']) + ' kill-test: ' + str(prop.get('name', prop['input'])))}, () => {{",
                      f"  assert.throws(() => {h['name']}({args}));", "});", ""]
        elif "expect" in prop:
            lines += [f"test({js_quote(label(h['id']) + ' kill-test: ' + str(prop.get('name', prop['input'])))}, () => {{",
                      f"  assert.deepEqual({h['name']}({args}), {prop['expect']});", "});", ""]
    return "\n".join(lines).rstrip() + "\n"


def py_tests(dag: dict, module_rel: str, exported: list[str], cases: int) -> str:
    mod_path = (REPO_ROOT / module_rel).resolve()
    lines = [
        '"""Generated by .nous/hole_compiler.py: seeded property tests for the typed holes."""',
        "import importlib.util", "import random", "import unittest", "",
        f"_SPEC = importlib.util.spec_from_file_location('nous_target', {str(mod_path)!r})",
        "_MOD = importlib.util.module_from_spec(_SPEC)", "_SPEC.loader.exec_module(_MOD)",
        "NousContractError = _MOD.NousContractError", "",
        "def _gen(r, kind, lo, hi):",
        "    if kind == 'int':",
        "        return r.choice([int(lo), int(hi), 0, 1, -1]) if r.random() < 0.2 else r.randint(int(lo), int(hi))",
        "    if kind == 'float':",
        "        return r.uniform(lo, hi)",
        "    if kind == 'str':",
        "        return ''.join(chr(r.randint(32, 0x2fff)) for _ in range(r.randint(0, 24)))",
        "    if kind == 'bool':",
        "        return r.random() < 0.5",
        "    if kind == 'list':",
        "        return [r.randint(0, 100) for _ in range(r.randint(0, 8))]",
        "    return {'id': r.randint(0, 1000)}", "", "",
        "class NousHoleProperties(unittest.TestCase):",
    ]
    for h in topo_order(dag["holes"]):
        params = [(p["name"], TYPE_PY.get(str(p["type"]).lower(), "float")) for p in h["params"]]
        lines.append(f"    def test_{h['name']}_contract(self):")
        lines.append(f"        r = random.Random({0x1000 + int(h['id'][2:])})")
        lines.append("        admitted = 0")
        lines.append(f"        for _ in range({cases}):")
        for n, t in params:
            lo, hi = _bounds(h["requires"], n, "python")
            lines.append(f"            {n} = _gen(r, {t!r}, {max(lo, -1e6)!r}, {min(hi, 1e6)!r})")
        args = ", ".join(n for n, _ in params)
        pre = " and ".join(f"({x})" for x in h["requires"]) or "True"
        post = " and ".join(f"({x})" for x in h["ensures"]) or "True"
        lines += [f"            if not ({pre}):",
                  f"                with self.assertRaises(NousContractError):",
                  f"                    _MOD.{h['name']}({args})",
                  "                continue",
                  f"            result = _MOD.{h['name']}({args})",
                  f"            self.assertTrue({post}, ({args},))",
                  "            admitted += 1",
                  "        self.assertGreater(admitted, 0)", ""]
    lines += ["", "if __name__ == '__main__':", "    unittest.main()"]
    return "\n".join(lines) + "\n"


def cmd_compile(args: argparse.Namespace) -> int:
    raw = Path(args.dag).read_text(encoding="utf-8") if args.dag else read_stdin_text()
    try:
        dag = load_dag(raw)
    except DagError as exc:
        sys.stderr.write(f"[nous hole_compiler] {exc}\n")
        return 1
    module_rel = args.module or dag.get("module")
    if not module_rel:
        sys.stderr.write("[nous hole_compiler] --module or dag.module is required\n")
        return 1
    lang = args.lang or dag.get("lang") or ("python" if module_rel.endswith(".py") else "js")
    module_path = (REPO_ROOT / module_rel).resolve()
    if Path(module_rel).is_absolute() or not module_path.is_relative_to(REPO_ROOT.resolve()):
        sys.stderr.write(f"[nous hole_compiler] module must be a repository-relative path: {module_rel}\n")
        return 1
    if module_path.exists() and not args.force:
        sys.stderr.write(f"[nous hole_compiler] {module_rel} exists; pass --force to regenerate\n")
        return 1
    if lang == "python":
        source, exported = compile_py(dag, module_rel)
        test_rel = args.tests or str(Path(".nous/tests") / f"test_{Path(module_rel).stem}_holes.py") \
            if module_rel.startswith(".nous/") else (args.tests or f"tests/test_{Path(module_rel).stem}_holes.py")
        test_src = py_tests(dag, module_rel, exported, args.cases)
    else:
        source, exported = compile_js(dag, module_rel)
        test_rel = args.tests or f"tests/{Path(module_rel).stem}.nous.test.mjs"
        test_src = js_tests(dag, module_rel, test_rel, exported, args.cases)
    module_path.parent.mkdir(parents=True, exist_ok=True)
    module_path.write_text(source, encoding="utf-8")
    test_path = (REPO_ROOT / test_rel).resolve()
    if not test_path.is_relative_to(REPO_ROOT.resolve()):
        sys.stderr.write(f"[nous hole_compiler] tests must be a repository-relative path: {test_rel}\n")
        return 1
    test_path.parent.mkdir(parents=True, exist_ok=True)
    test_path.write_text(test_src, encoding="utf-8")
    state = {"module": module_rel, "tests": test_rel, "lang": lang,
             "holes": [{"id": h["id"], "name": h["name"], "deps": h["deps"], "lines": h["lines"]} for h in topo_order(dag["holes"])]}
    write_json(STATE_DIR / "holes.json", state)
    inv = read_json(STATE_DIR / "invariants.json", []) or []
    for law in dag.get("laws", []) + [f"{label(h['id'])}: {e}" for h in dag["holes"] for e in h["ensures"]]:
        if law not in inv:
            inv.append(law)
    write_json(STATE_DIR / "invariants.json", inv[-40:])
    emit({"format": "nous.holes.v1", "module": module_rel, "tests": test_rel, "holes": len(dag["holes"]),
          "order": [h["id"] for h in topo_order(dag["holes"])], "model_tokens": 0}, True)
    return 0


def hole_spans(text: str) -> dict[str, list[int]]:
    spans: dict[str, list[int]] = {}
    for i, line in enumerate(text.splitlines(), start=1):
        for m in HOLE_RE.finditer(line):
            spans.setdefault(f"?H{m.group(1)}", []).append(i)
    return spans


def body_lines(text: str, name: str, lang: str) -> int | None:
    lines = text.splitlines()
    if lang == "python":
        import ast
        try:
            tree = ast.parse(text)
        except SyntaxError:
            return None
        for node in ast.walk(tree):
            if isinstance(node, ast.FunctionDef) and node.name == f"_{name}_body":
                body = node.body[1:] if (node.body and isinstance(node.body[0], ast.Expr)
                                         and isinstance(node.body[0].value, ast.Constant)) else node.body
                if not body:
                    return 0
                seg = lines[body[0].lineno - 1: node.end_lineno]
                return sum(1 for l in seg if l.strip() and not l.strip().startswith("#"))
        return None
    start = next((i for i, l in enumerate(lines) if re.match(rf"^\s*function\s+{re.escape(name)}Body\s*\(", l)), None)
    if start is None:
        return None
    depth, count = 0, 0
    for i in range(start, len(lines)):
        stripped = lines[i].strip()
        depth += lines[i].count("{") - lines[i].count("}")
        if i > start and stripped and not stripped.startswith(("//", "*", "/*")) and not (depth == 0 and stripped == "}"):
            count += 1
        if i > start and depth <= 0:
            break
    return count


def cmd_status(args: argparse.Namespace) -> int:
    state = read_json(STATE_DIR / "holes.json", {}) or {}
    module = args.module or state.get("module")
    if not module or not (REPO_ROOT / module).is_file():
        sys.stderr.write("[nous hole_compiler] no compiled module recorded; pass --module\n")
        return 1
    text = (REPO_ROOT / module).read_text(encoding="utf-8")
    open_spans = hole_spans(text)
    lang = state.get("lang") or ("python" if module.endswith(".py") else "js")
    rows = []
    for h in state.get("holes", []):
        n = body_lines(text, h["name"], lang)
        rows.append({"id": h["id"], "name": h["name"], "open": h["id"] in open_spans, "body_lines": n,
                     "within_budget": n is not None and n <= h["lines"][1], "deps": h["deps"]})
    emit({"module": module, "holes": rows, "open": [r["id"] for r in rows if r["open"]]}, True)
    return 0


def cmd_next(args: argparse.Namespace) -> int:
    state = read_json(STATE_DIR / "holes.json", {}) or {}
    module = state.get("module")
    if not module or not (REPO_ROOT / module).is_file():
        sys.stderr.write("[nous hole_compiler] no compiled module recorded\n")
        return 1
    open_ids = set(hole_spans((REPO_ROOT / module).read_text(encoding="utf-8")))
    for h in state["holes"]:
        if h["id"] in open_ids and not any(d in open_ids for d in h["deps"]):
            emit(f"NEXT {h['id']} {h['name']}Body in {module} ({h['lines'][0]}-{h['lines'][1]} lines)", False)
            return 0
    emit("ALL_HOLES_COLLAPSED" if not open_ids else "BLOCKED: open holes have open dependencies", False)
    return 0 if not open_ids else 1


def cmd_check(args: argparse.Namespace) -> int:
    state = read_json(STATE_DIR / "holes.json", {}) or {}
    module = args.module or state.get("module")
    if not module:
        return 1
    text = (REPO_ROOT / module).read_text(encoding="utf-8")
    lang = state.get("lang") or ("python" if module.endswith(".py") else "js")
    bad = []
    for h in state.get("holes", []):
        n = body_lines(text, h["name"], lang)
        if n is None:
            bad.append(f"{h['id']} body function missing")
        elif n > h["lines"][1]:
            bad.append(f"{h['id']} {h['name']} body has {n} lines > budget {h['lines'][1]}: split the hole")
    for hid in hole_spans(text):
        bad.append(f"{hid} still open")
    for b in bad:
        sys.stderr.write(b + "\n")
    return 2 if bad else 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("compile")
    c.add_argument("--dag", help="DAG file (JSON or terse); default stdin")
    c.add_argument("--module")
    c.add_argument("--lang", choices=["js", "python"])
    c.add_argument("--tests")
    c.add_argument("--cases", type=int, default=2000)
    c.add_argument("--force", action="store_true")
    c.set_defaults(fn=cmd_compile)
    for name, fn in (("status", cmd_status), ("check", cmd_check)):
        p = sub.add_parser(name)
        p.add_argument("--module")
        p.set_defaults(fn=fn)
    n = sub.add_parser("next")
    n.set_defaults(fn=cmd_next)
    args = ap.parse_args(argv)
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
