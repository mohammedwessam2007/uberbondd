#!/usr/bin/env python3
"""HYPER-NOUS Layer [6]: zero-token verification gauntlet.

Stages (all deterministic, no model calls):

  anti-lazy   Rejects added code containing deferred-work markers, truncation
              markers, swallowed errors, type-system escape hatches or
              uncollapsed ?H hole markers. With --anti-lazy it reads a Claude
              Code PostToolUse payload from stdin and exits 2 on any finding,
              which Claude Code feeds back to the model as a blocking error.
  egraph      Equality saturation over boolean/arithmetic conditions in added
              lines; reports tautologies, contradictions and redundant terms.
  contracts   Proves `@requires` => `@ensures` for straight-line functions with
              Z3 when installed, otherwise a bounded interval/boundary search
              (reported as "no counterexample found", never as a proof).
  native      node --check / py_compile plus the test files that import the
              changed modules.
  fuzz        Hostile-input chaos fuzzing of changed exported functions in a
              sandboxed child (Node permission model + network denial).
  mutation    Injects operator mutants on changed lines in an isolated git
              worktree and verifies the related tests kill each one.

Exit codes: 0 all stages passed, 1 a stage failed, 2 anti-lazy findings.
"""
from __future__ import annotations

import argparse
import ast
import json
import os
import random
import re
import shutil
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from nous_common import (  # noqa: E402
    NOUS_DIR, REPO_ROOT, STATE_DIR, emit, language_of, parse_hook_payload,
    read_stdin_text, run, write_json,
)
from causal_kernel import (  # noqa: E402
    HUNK_RE, index_file, strip_strings_and_comments, tokenize,
)

# ==========================================================================
# 1. Anti-laziness gate
# ==========================================================================
# Pattern words are assembled from fragments so this file never contains the
# literal markers it hunts for (the gate also runs on edits to itself).
_W = {k: "".join(v) for k, v in {
    "todo": ("TO", "DO"), "fixme": ("FIX", "ME"), "xxx": ("X", "XX"), "hack": ("HA", "CK"),
    "nie": ("NotImpl", "ementedError"), "todo_macro": ("to", "do!"), "unimpl": ("unimpl", "emented!"),
    "ts_ignore": ("@ts-", "ignore"), "ts_expect": ("@ts-", "expect-error"), "ts_nocheck": ("@ts-", "nocheck"),
    "type_ignore": ("type:", " ignore"), "hole": ("\\?", "H"),
}.items()}

MARKER_RE = re.compile(r"\b(" + "|".join([_W["todo"], _W["fixme"], _W["xxx"], _W["hack"]]) + r")\b")
RAW_RULES = [
    ("NOT_IMPLEMENTED", re.compile(r"\b" + _W["nie"] + r"\b"), "raise a real error or implement the branch"),
    ("NOT_IMPLEMENTED", re.compile(r"\b(" + re.escape(_W["todo_macro"]) + "|" + re.escape(_W["unimpl"]) + r")\s*\("), "implement the Rust branch"),
    ("NOT_IMPLEMENTED", re.compile(r"throw\s+new\s+\w*Error\s*\(\s*['\"`][^'\"`]*not\s+(yet\s+)?implemented", re.I), "implement the function body"),
    ("TRUNCATION", re.compile(r"(//|#|/\*|<!--)\s*\.{2,}\s*(rest|existing|remaining|more|other|same|etc|unchanged)", re.I), "write the omitted code out in full"),
    ("TRUNCATION", re.compile(r"(//|#|/\*)\s*(\.\.\.\s*)?(rest of (the )?(code|file|function|implementation|logic)|existing code|unchanged code|code (omitted|elided)|implementation (goes )?here|implement (this|me|later|here))", re.I), "write the omitted code out in full"),
    ("TRUNCATION", re.compile(r"^\s*pass\s*#\s*(implement|fill|later)", re.I), "implement the block"),
    ("TYPE_ESCAPE", re.compile(re.escape(_W["ts_ignore"]) + "|" + re.escape(_W["ts_expect"]) + "|" + re.escape(_W["ts_nocheck"])), "fix the type error instead of suppressing it"),
    ("TYPE_ESCAPE", re.compile(r"#\s*" + re.escape(_W["type_ignore"])), "fix the type error instead of suppressing it"),
    ("UNCOLLAPSED_HOLE", re.compile(_W["hole"] + r"\d+\b"), "collapse the typed hole with complete code"),
]
TS_ANY_RE = re.compile(r"(\bas\s+any\b|:\s*any\b(?!\w)|<any>|\bany\[\])")
JS_EMPTY_CATCH_RES = [
    re.compile(r"\bcatch\s*(\([^)]*\))?\s*\{\s*\}"),
    re.compile(r"\.catch\s*\(\s*(async\s*)?(\([^)]*\)|[A-Za-z_$][\w$]*)?\s*=>\s*(\{\s*\}|null|undefined|void 0)\s*\)"),
    re.compile(r"\.catch\s*\(\s*function\s*\([^)]*\)\s*\{\s*\}\s*\)"),
]
RUBY_RESCUE_RE = re.compile(r"\brescue\s+nil\b|\brescue\b[^\n]*\n\s*end\b")
GO_EMPTY_ERR_RE = re.compile(r"if\s+err\s*!=\s*nil\s*\{\s*\}")
PY_BARE_EXCEPT_PASS_RE = re.compile(r"^\s*except\b[^:\n]*:\s*(pass|\.\.\.)\s*(#.*)?$", re.M)


def _line_of(text: str, index: int) -> int:
    return text.count("\n", 0, index) + 1


def _python_findings(text: str) -> list[tuple[str, int, str]]:
    try:
        tree = ast.parse(text)
    except SyntaxError:
        return [("SWALLOWED_ERROR", _line_of(text, m.start()), "handle or re-raise the exception")
                for m in PY_BARE_EXCEPT_PASS_RE.finditer(text)]
    out = []
    for node in ast.walk(tree):
        if isinstance(node, ast.ExceptHandler):
            trivial = all(isinstance(s, ast.Pass) or (isinstance(s, ast.Expr) and isinstance(s.value, ast.Constant))
                          for s in node.body)
            if trivial:
                out.append(("SWALLOWED_ERROR", node.lineno, "handle, log with context, or re-raise"))
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            body = node.body
            if body and isinstance(body[0], ast.Expr) and isinstance(body[0].value, ast.Constant) \
                    and isinstance(body[0].value.value, str):
                body = body[1:]
            decorators = {getattr(d, "id", getattr(d, "attr", "")) for d in node.decorator_list}
            stub_ok = decorators & {"overload", "abstractmethod", "abstractproperty"}
            if len(body) == 1 and not stub_ok:
                s = body[0]
                if isinstance(s, ast.Pass) or (isinstance(s, ast.Expr) and isinstance(s.value, ast.Constant)
                                                 and s.value.value is Ellipsis):
                    out.append(("STUB_BODY", s.lineno, f"implement {node.name}() instead of leaving a stub"))
    return out


def scan_text_for_laziness(text: str, filename: str, line_offset: int = 1) -> list[dict]:
    """Findings for a block of added code. Line numbers are file-absolute."""
    lang = language_of(filename)
    if not lang:
        return []
    findings: list[dict] = []

    def add(rule: str, rel_line: int, hint: str) -> None:
        lines = text.splitlines()
        src = lines[rel_line - 1].strip() if 0 < rel_line <= len(lines) else ""
        findings.append({"rule": rule, "file": filename, "line": rel_line + line_offset - 1,
                         "code": src[:160], "hint": hint})

    clean = strip_strings_and_comments(text, lang)
    no_strings = _blank_strings_only(text, lang)
    for m in MARKER_RE.finditer(no_strings):
        add("DEFERRED_WORK_MARKER", _line_of(no_strings, m.start()), f"remove '{m.group(1)}' by finishing the work")
    for rule, rx, hint in RAW_RULES:
        target = text if rule in {"NOT_IMPLEMENTED", "UNCOLLAPSED_HOLE"} else text
        for m in rx.finditer(target):
            add(rule, _line_of(target, m.start()), hint)
    if lang in {"js", "ts"}:
        for rx in JS_EMPTY_CATCH_RES:
            for m in rx.finditer(clean):
                add("SWALLOWED_ERROR", _line_of(clean, m.start()), "handle the error, rethrow, or record it with context")
    if lang == "ts":
        for m in TS_ANY_RE.finditer(clean):
            add("TYPE_ESCAPE", _line_of(clean, m.start()), "replace `any` with a precise type or `unknown` + narrowing")
    if lang == "python":
        for rule, line, hint in _python_findings(text):
            add(rule, line, hint)
    if lang == "ruby":
        for m in RUBY_RESCUE_RE.finditer(clean):
            add("SWALLOWED_ERROR", _line_of(clean, m.start()), "handle the exception")
    if lang == "go":
        for m in GO_EMPTY_ERR_RE.finditer(clean):
            add("SWALLOWED_ERROR", _line_of(clean, m.start()), "handle or return err")
    if lang == "rust":
        raw_lines = text.splitlines()
        for i, line in enumerate(clean.splitlines()):
            if re.search(r"\bunsafe\b", line):
                window = "\n".join(raw_lines[max(0, i - 3): i + 1])
                if "SAFETY:" not in window:
                    add("TYPE_ESCAPE", i + 1, "add a `// SAFETY:` proof comment or remove `unsafe`")
    dedup = {}
    for f in findings:
        dedup.setdefault((f["rule"], f["line"]), f)
    return sorted(dedup.values(), key=lambda f: (f["line"], f["rule"]))


def _blank_strings_only(text: str, lang: str) -> str:
    """Remove string literal contents but keep comments (markers live in comments)."""
    out = []
    pos = 0
    for kind, tok, start, end in tokenize(text, lang):
        out.append(text[pos:start])
        if kind == "str":
            out.append(tok[0] + "".join("\n" if c == "\n" else " " for c in tok[1:-1]) + tok[-1])
        else:
            out.append(tok)
        pos = end
    out.append(text[pos:])
    return "".join(out)


def added_blocks_from_hook(payload: dict) -> list[tuple[str, str, int]]:
    """(file, added_text, first_line) triples for a PostToolUse Edit/Write/MultiEdit payload."""
    tool = payload.get("tool_name", "")
    tin = payload.get("tool_input") or {}
    path = tin.get("file_path") or tin.get("path") or ""
    if not path:
        return []
    p = Path(path)
    if not p.is_absolute():
        p = Path(payload.get("cwd") or REPO_ROOT) / p
    rel = str(p)
    try:
        rel = str(p.resolve().relative_to(REPO_ROOT))
    except ValueError:
        rel = str(p)
    disk = ""
    try:
        disk = p.read_text(encoding="utf-8", errors="replace")
    except OSError:
        disk = ""
    pieces: list[str] = []
    if tool == "Write" or "content" in tin:
        pieces = [tin.get("content", "")]
    elif tool == "MultiEdit" or "edits" in tin:
        pieces = [e.get("new_string", "") for e in tin.get("edits", [])]
    else:
        pieces = [tin.get("new_string", "")]
    out = []
    for piece in pieces:
        if not piece:
            continue
        idx = disk.find(piece) if disk else -1
        first = _line_of(disk, idx) if idx >= 0 else 1
        out.append((rel, piece, first))
    return out


def anti_lazy_hook() -> int:
    payload = parse_hook_payload(read_stdin_text())
    findings = []
    for rel, text, first in added_blocks_from_hook(payload):
        findings.extend(scan_text_for_laziness(text, rel, first))
    if not findings:
        return 0
    lines = [f"NOUS ANTI-LAZY GATE: {len(findings)} violation(s). Fix them now; Opus is not consulted for this."]
    for f in findings[:25]:
        lines.append(f"  {f['file']}:{f['line']} [{f['rule']}] {f['code']}  -> {f['hint']}")
    if len(findings) > 25:
        lines.append(f"  ... {len(findings) - 25} more")
    sys.stderr.write("\n".join(lines) + "\n")
    return 2


# ==========================================================================
# 2. Expression language shared by the e-graph and the contract prover
# ==========================================================================

class ParseError(Exception):
    pass


BIN_PREC = {
    "or": 1, "and": 2, "eq": 4, "ne": 4, "lt": 5, "le": 5, "gt": 5, "ge": 5,
    "add": 6, "sub": 6, "mul": 7, "div": 7, "mod": 7,
}
OP_MAP = {
    "||": "or", "or": "or", "&&": "and", "and": "and", "==": "eq", "===": "eq",
    "!=": "ne", "!==": "ne", "<": "lt", "<=": "le", ">": "gt", ">=": "ge",
    "+": "add", "-": "sub", "*": "mul", "/": "div", "%": "mod",
}
COMPARISONS = {"eq", "ne", "lt", "le", "gt", "ge"}
FUNC_MAP = {"Math.max": "max", "Math.min": "min", "Math.abs": "abs", "max": "max", "min": "min", "abs": "abs"}


class ExprParser:
    """Pratt parser for the JS/Python condition subset. Terms are nested tuples."""

    def __init__(self, text: str, lang: str):
        toks = [t for t in tokenize(text, "python" if lang == "python" else "js") if t[0] not in {"ws", "comment"}]
        self.toks = [(k, v) for k, v, _, _ in toks]
        self.i = 0
        self.python = lang == "python"

    def peek(self) -> tuple[str, str]:
        return self.toks[self.i] if self.i < len(self.toks) else ("eof", "")

    def take(self) -> tuple[str, str]:
        tok = self.peek()
        self.i += 1
        return tok

    def expect(self, value: str) -> None:
        if self.take()[1] != value:
            raise ParseError(f"expected {value}")

    def parse(self) -> tuple:
        term = self.expr(0)
        if self.peek()[0] != "eof":
            raise ParseError("trailing tokens")
        return term

    def prec(self, op: str) -> int:
        # Python gives every comparison operator the same precedence (they chain).
        return 5 if self.python and op in COMPARISONS else BIN_PREC[op]

    def expr(self, min_prec: int) -> tuple:
        left = self.unary()
        chain_right = None  # right operand of the previous comparison in a Python chain
        while True:
            kind, val = self.peek()
            if val == "?" and min_prec <= 0:
                self.take()
                a = self.expr(0)
                self.expect(":")
                b = self.expr(0)
                left = ("ite", left, a, b)
                chain_right = None
                continue
            if val == "if" and min_prec <= 0:  # python conditional expression
                self.take()
                cond = self.expr(1)
                self.expect("else")
                other = self.expr(0)
                left = ("ite", cond, left, other)
                chain_right = None
                continue
            op = OP_MAP.get(val)
            if not op or self.prec(op) < min_prec:
                return left
            self.take()
            right = self.expr(self.prec(op) + 1)
            if self.python and op in COMPARISONS and chain_right is not None:
                left = ("and", left, (op, chain_right, right))  # a < b <= c == (a < b) and (b <= c)
            else:
                left = (op, left, right)
            chain_right = right if (self.python and op in COMPARISONS) else None

    def unary(self) -> tuple:
        kind, val = self.peek()
        if val in {"!", "not"}:
            self.take()
            return ("not", self.unary())
        if val == "-":
            self.take()
            inner = self.unary()
            if inner[0] == "num":
                return ("num", -inner[1])
            return ("sub", ("num", 0), inner)
        if val == "+":
            self.take()
            return self.unary()
        return self.primary()

    def primary(self) -> tuple:
        kind, val = self.take()
        if val == "(":
            term = self.expr(0)
            self.expect(")")
            return term
        if kind == "num":
            return ("num", float(val) if any(c in val for c in ".eE") else int(val))
        if val in {"true", "True"}:
            return ("bool", True)
        if val in {"false", "False"}:
            return ("bool", False)
        if kind == "ident":
            name = val
            while self.peek()[1] == "." and self.i + 1 < len(self.toks) and self.toks[self.i + 1][0] == "ident":
                self.take()
                name += "." + self.take()[1]
            if self.peek()[1] == "(":
                fn = FUNC_MAP.get(name)
                if not fn:
                    raise ParseError(f"unsupported call {name}")
                self.take()
                args = [self.expr(0)]
                while self.peek()[1] == ",":
                    self.take()
                    args.append(self.expr(0))
                self.expect(")")
                if fn == "abs" and len(args) == 1:
                    return ("abs", args[0])
                term = args[0]
                for a in args[1:]:
                    term = (fn, term, a)
                return term
            return ("var", name)
        raise ParseError(f"unexpected token {val!r}")


def parse_expr(text: str, lang: str) -> tuple:
    return ExprParser(text, lang).parse()


def term_size(t: tuple) -> int:
    if t[0] in {"var", "num", "bool"}:
        return 1
    return 1 + sum(term_size(c) for c in t[1:])


def render(t: tuple) -> str:
    op = t[0]
    if op == "var":
        return t[1]
    if op == "num":
        return repr(t[1])
    if op == "bool":
        return "true" if t[1] else "false"
    if op == "not":
        return f"!({render(t[1])})"
    if op == "abs":
        return f"abs({render(t[1])})"
    if op == "ite":
        return f"({render(t[1])} ? {render(t[2])} : {render(t[3])})"
    if op in {"max", "min"}:
        return f"{op}({render(t[1])}, {render(t[2])})"
    sym = {"or": "||", "and": "&&", "eq": "==", "ne": "!=", "lt": "<", "le": "<=", "gt": ">", "ge": ">=",
           "add": "+", "sub": "-", "mul": "*", "div": "/", "mod": "%"}[op]
    return f"({render(t[1])} {sym} {render(t[2])})"


def evaluate(t: tuple, env: dict) -> object:
    op = t[0]
    if op == "var":
        return env[t[1]]
    if op in {"num", "bool"}:
        return t[1]
    if op == "not":
        return not evaluate(t[1], env)
    if op == "and":
        return bool(evaluate(t[1], env)) and bool(evaluate(t[2], env))
    if op == "or":
        return bool(evaluate(t[1], env)) or bool(evaluate(t[2], env))
    if op == "ite":
        return evaluate(t[2], env) if evaluate(t[1], env) else evaluate(t[3], env)
    if op == "abs":
        return abs(evaluate(t[1], env))
    a = evaluate(t[1], env)
    b = evaluate(t[2], env)
    if op == "div":
        if b == 0:
            raise ZeroDivisionError("division by zero")
        return a / b
    if op == "mod":
        if b == 0:
            raise ZeroDivisionError("modulo by zero")
        return a % b
    return {
        "eq": lambda: a == b, "ne": lambda: a != b, "lt": lambda: a < b, "le": lambda: a <= b,
        "gt": lambda: a > b, "ge": lambda: a >= b, "add": lambda: a + b, "sub": lambda: a - b,
        "mul": lambda: a * b, "max": lambda: max(a, b), "min": lambda: min(a, b),
    }[op]()


def variables(t: tuple) -> set[str]:
    if t[0] == "var":
        return {t[1]}
    if t[0] in {"num", "bool"}:
        return set()
    out: set[str] = set()
    for c in t[1:]:
        out |= variables(c)
    return out


def substitute(t: tuple, env: dict[str, tuple]) -> tuple:
    if t[0] == "var":
        return env.get(t[1], t)
    if t[0] in {"num", "bool"}:
        return t
    return (t[0], *[substitute(c, env) for c in t[1:]])


# ==========================================================================
# 3. E-graph equality saturation
# ==========================================================================

class EGraph:
    def __init__(self, node_limit: int = 4000):
        self.parent: dict[int, int] = {}
        self.classes: dict[int, set[tuple]] = {}
        self.memo: dict[tuple, int] = {}
        self.node_limit = node_limit
        self.dirty = False

    def find(self, x: int) -> int:
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def canon(self, node: tuple) -> tuple:
        if node[0] in {"var", "num", "bool"}:
            return node
        return (node[0], *[self.find(c) for c in node[1:]])

    def add_node(self, node: tuple) -> int:
        node = self.canon(node)
        if node in self.memo:
            return self.find(self.memo[node])
        cid = len(self.parent)
        self.parent[cid] = cid
        self.classes[cid] = {node}
        self.memo[node] = cid
        return cid

    def add_term(self, t: tuple) -> int:
        if t[0] in {"var", "num", "bool"}:
            return self.add_node(t)
        return self.add_node((t[0], *[self.add_term(c) for c in t[1:]]))

    def union(self, a: int, b: int) -> bool:
        a, b = self.find(a), self.find(b)
        if a == b:
            return False
        if len(self.classes[a]) < len(self.classes[b]):
            a, b = b, a
        self.parent[b] = a
        self.classes[a] |= self.classes.pop(b)
        self.dirty = True
        return True

    def rebuild(self) -> None:
        while self.dirty:
            self.dirty = False
            new_memo: dict[tuple, int] = {}
            for node, cid in list(self.memo.items()):
                cn = self.canon(node)
                cid = self.find(cid)
                if cn in new_memo and self.find(new_memo[cn]) != cid:
                    self.union(new_memo[cn], cid)
                new_memo[cn] = self.find(cid)
            self.memo = new_memo
            for cid in list(self.classes):
                if cid in self.classes:
                    self.classes[cid] = {self.canon(n) for n in self.classes[cid]}

    def consts(self, cid: int) -> tuple | None:
        for n in self.classes[self.find(cid)]:
            if n[0] in {"num", "bool"}:
                return n
        return None

    def saturate(self, iterations: int = 10) -> None:
        """Apply every rewrite to every e-node until a fixpoint or the node cap."""
        for _ in range(iterations):
            if len(self.memo) > self.node_limit:
                break
            pending = [(cid, new) for cid, nodes in list(self.classes.items())
                       for n in list(nodes) for new in self._rewrites(n)]
            changed = False
            for cid, new in pending:
                cid = self.find(cid)
                target = self.find(new[1]) if new[0] == "ref" else self.add_node(new)
                changed |= self.union(cid, target)
            self.rebuild()
            if not changed:
                break

    def _rewrites(self, n: tuple) -> list[tuple]:
        op = n[0]
        out: list[tuple] = []
        T, F = ("bool", True), ("bool", False)
        if op in {"var", "num", "bool"}:
            return out
        kids = [self.find(c) for c in n[1:]]
        kc = [self.consts(k) for k in kids]
        if op in {"and", "or", "eq", "ne", "add", "mul", "max", "min"}:
            out.append((op, kids[1], kids[0]))
        if op == "not":
            for inner in self.classes[kids[0]]:
                if inner[0] == "not":
                    out.append(("ref", inner[1]))
                neg = {"lt": "ge", "le": "gt", "gt": "le", "ge": "lt", "eq": "ne", "ne": "eq"}.get(inner[0])
                if neg:
                    out.append((neg, inner[1], inner[2]))
            if kc[0] and kc[0][0] == "bool":
                out.append(("bool", not kc[0][1]))
        if op in {"and", "or"}:
            a, b = kids
            ident, absorb = (T, F) if op == "and" else (F, T)
            if kc[1] == ident:
                out.append(("ref", a))
            if kc[1] == absorb:
                out.append(absorb)
            if a == b:
                out.append(("ref", a))
            for nb in self.classes[b]:
                if nb[0] == "not" and self.find(nb[1]) == a:
                    out.append(absorb)
                other = "or" if op == "and" else "and"
                if nb[0] == other and a in {self.find(nb[1]), self.find(nb[2])}:
                    out.append(("ref", a))  # absorption law
        if op in {"eq", "le", "ge"} and kids[0] == kids[1]:
            out.append(T)
        if op in {"ne", "lt", "gt"} and kids[0] == kids[1]:
            out.append(F)
        if op == "sub" and kids[0] == kids[1]:
            out.append(("num", 0))
        if op == "add" and kc[1] == ("num", 0):
            out.append(("ref", kids[0]))
        if op == "sub" and kc[1] == ("num", 0):
            out.append(("ref", kids[0]))
        if op == "mul" and kc[1] == ("num", 1):
            out.append(("ref", kids[0]))
        if op == "mul" and kc[1] == ("num", 0):
            out.append(("num", 0))
        if op == "ite":
            if kc[0] and kc[0][0] == "bool":
                out.append(("ref", kids[1] if kc[0][1] else kids[2]))
            if kids[1] == kids[2]:
                out.append(("ref", kids[1]))
        if all(c is not None for c in kc) and op != "ite":
            divides_by_zero = op in {"div", "mod"} and kc[1][1] == 0
            if not divides_by_zero:  # folding x/0 would hide a real defect; leave it for the prover
                val = evaluate((op, *kc), {})
                out.append(("bool", val) if isinstance(val, bool) else ("num", val))
        return out

    def extract(self, root: int) -> tuple:
        best: dict[int, tuple[int, tuple]] = {}
        for _ in range(len(self.classes) + 2):
            changed = False
            for cid, nodes in self.classes.items():
                for n in nodes:
                    if n[0] in {"var", "num", "bool"}:
                        cost, term = 1, n
                    elif n[0] == "ref":
                        continue
                    else:
                        subs = [best.get(self.find(c)) for c in n[1:]]
                        if any(s is None for s in subs):
                            continue
                        cost = 1 + sum(s[0] for s in subs)
                        term = (n[0], *[s[1] for s in subs])
                    if cid not in best or (cost, render(term)) < (best[cid][0], render(best[cid][1])):
                        best[cid] = (cost, term)  # ties broken by rendered text: hash-order independent
                        changed = True
            if not changed:
                break
        return best[self.find(root)][1]


def simplify(term: tuple) -> tuple:
    """Smallest equivalent term; the input itself when nothing is strictly smaller."""
    eg = EGraph()
    root = eg.add_term(term)
    eg.saturate()
    best = eg.extract(root)
    return best if term_size(best) < term_size(term) else term


COND_RES = {
    "js": [re.compile(r"\b(?:if|while)\s*\("), re.compile(r"\breturn\s+(?=[^;]*(?:&&|\|\||[<>]=?|[!=]==?))")],
    "python": [re.compile(r"^\s*(?:if|elif|while|assert)\s+(?P<e>.+?):\s*(#.*)?$", re.M),
               re.compile(r"^\s*return\s+(?P<e>.+)$", re.M)],
}


def _balanced_from(text: str, open_idx: int) -> str | None:
    depth = 0
    for i in range(open_idx, len(text)):
        if text[i] == "(":
            depth += 1
        elif text[i] == ")":
            depth -= 1
            if depth == 0:
                return text[open_idx + 1:i]
    return None


def condition_expressions(text: str, lang: str) -> list[tuple[int, str]]:
    out = []
    if lang == "python":
        for rx in COND_RES["python"]:
            for m in rx.finditer(text):
                out.append((_line_of(text, m.start()), m.group("e").strip()))
        return out
    clean = strip_strings_and_comments(text, "js")
    for m in COND_RES["js"][0].finditer(clean):
        body = _balanced_from(clean, m.end() - 1)
        if body:
            out.append((_line_of(clean, m.start()), body.strip()))
    for m in COND_RES["js"][1].finditer(clean):
        end = clean.find(";", m.end())
        line_end = clean.find("\n", m.end())
        stop = min(x for x in (end, line_end, len(clean)) if x >= 0)
        out.append((_line_of(clean, m.start()), clean[m.end():stop].strip()))
    return out


def egraph_stage(added: dict[str, dict]) -> dict:
    findings, analysed, unparsed = [], 0, 0
    for rel, info in added.items():
        lang = language_of(rel)
        if lang not in {"js", "ts", "python"}:
            continue
        for line, expr in info["conditions"]:
            if not expr or len(expr) > 400:
                continue
            try:
                term = parse_expr(expr, lang)
            except (ParseError, IndexError, ValueError):
                unparsed += 1
                continue
            if term[0] in {"bool", "num", "var"}:
                continue  # `while True`, `return x`: nothing to simplify, intent is explicit
            analysed += 1
            simp = simplify(term)
            if simp[0] == "bool":
                findings.append({"file": rel, "line": line, "kind": "TAUTOLOGY" if simp[1] else "CONTRADICTION",
                                 "expr": expr[:160], "simplified": render(simp)})
            elif term_size(simp) < term_size(term):
                findings.append({"file": rel, "line": line, "kind": "REDUNDANT", "expr": expr[:160],
                                 "simplified": render(simp)})
    return {"stage": "egraph", "status": "fail" if any(f["kind"] != "REDUNDANT" for f in findings) else "pass",
            "analysed": analysed, "unparsed": unparsed, "findings": findings}


# ==========================================================================
# 4. Contract verification (Z3 when available, bounded search otherwise)
# ==========================================================================

try:
    import z3
    HAVE_Z3 = True
except ImportError:  # the built-in solver below covers this path
    z3 = None
    HAVE_Z3 = False


def _js_body(text: str, start_line: int, end_line: int) -> str:
    lines = text.splitlines()[start_line - 1:end_line]
    joined = "\n".join(lines)
    open_idx = joined.find("{")
    close_idx = joined.rfind("}")
    return joined[open_idx + 1:close_idx] if 0 <= open_idx < close_idx else ""


def symbolic_return_js(body: str, params: list[str]) -> tuple | None:
    """Straight-line JS: const/let bindings, guarded returns, final return."""
    clean = strip_strings_and_comments(body, "js")
    stmts = [s.strip() for s in re.split(r";|\n", clean) if s.strip()]
    env: dict[str, tuple] = {}
    guards: list[tuple[tuple, tuple]] = []
    final = None
    i = 0
    while i < len(stmts):
        s = stmts[i]
        m = re.match(r"^(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(.+)$", s)
        if m:
            env[m.group(1)] = substitute(parse_expr(m.group(2), "js"), env)
            i += 1
            continue
        m = re.match(r"^if\s*\((.+)\)\s*\{?\s*return\s+(.+?)\s*\}?$", s)
        if m:
            guards.append((substitute(parse_expr(m.group(1), "js"), env), substitute(parse_expr(m.group(2), "js"), env)))
            i += 1
            continue
        m = re.match(r"^if\s*\((.+)\)\s*\{?$", s)
        if m and i + 1 < len(stmts) and stmts[i + 1].startswith("return "):
            ret = stmts[i + 1][7:].rstrip("}").strip()
            guards.append((substitute(parse_expr(m.group(1), "js"), env), substitute(parse_expr(ret, "js"), env)))
            i += 2
            while i < len(stmts) and stmts[i] == "}":
                i += 1
            continue
        m = re.match(r"^return\s+(.+)$", s)
        if m:
            final = substitute(parse_expr(m.group(1).rstrip("}").strip(), "js"), env)
            break
        if s in {"}", "{"}:
            i += 1
            continue
        return None
    if final is None:
        return None
    for cond, val in reversed(guards):
        final = ("ite", cond, val, final)
    return final


def symbolic_return_py(fn: ast.FunctionDef) -> tuple | None:
    env: dict[str, tuple] = {}

    def conv(node: ast.AST) -> tuple:
        return substitute(parse_expr(ast.unparse(node), "python"), env)

    def walk(stmts: list[ast.stmt]) -> tuple | None:
        for idx, st in enumerate(stmts):
            if isinstance(st, ast.Expr) and isinstance(st.value, ast.Constant):
                continue
            if isinstance(st, ast.Assign) and len(st.targets) == 1 and isinstance(st.targets[0], ast.Name):
                env[st.targets[0].id] = conv(st.value)
                continue
            if isinstance(st, ast.AnnAssign) and isinstance(st.target, ast.Name) and st.value is not None:
                env[st.target.id] = conv(st.value)
                continue
            if isinstance(st, ast.Return) and st.value is not None:
                return conv(st.value)
            if isinstance(st, ast.If):
                cond = conv(st.test)
                saved = dict(env)
                then_v = walk(st.body)
                env.clear(); env.update(saved)
                else_v = walk(st.orelse) if st.orelse else walk(stmts[idx + 1:])
                if then_v is None or else_v is None:
                    return None
                return ("ite", cond, then_v, else_v)
            return None
        return None

    try:
        return walk(fn.body)
    except (ParseError, IndexError, ValueError):
        return None


def _bounds_from(requires: tuple, var: str) -> tuple[float, float]:
    lo, hi = -1e6, 1e6

    def visit(t: tuple) -> None:
        nonlocal lo, hi
        if t[0] == "and":
            visit(t[1]); visit(t[2])
            return
        if t[0] in {"lt", "le", "gt", "ge"}:
            a, b = t[1], t[2]
            if a == ("var", var) and b[0] == "num":
                if t[0] in {"gt", "ge"}:
                    lo = max(lo, b[1])
                else:
                    hi = min(hi, b[1])
            elif b == ("var", var) and a[0] == "num":
                if t[0] in {"lt", "le"}:
                    lo = max(lo, a[1])
                else:
                    hi = min(hi, a[1])
    visit(requires)
    return lo, hi


def bounded_search(requires: tuple, ensures: tuple, names: list[str], integral: set[str],
                   samples: int = 20000, seed: int = 7) -> dict:
    rng = random.Random(seed)
    cands: dict[str, list[float]] = {}
    for v in names:
        lo, hi = _bounds_from(requires, v)
        base = [lo, hi, lo + 1, hi - 1, 0, 1, -1, 0.5, -0.5, (lo + hi) / 2, lo + 0.5, hi - 0.5]
        vals = sorted({x for x in base if lo <= x <= hi})
        if v in integral:
            vals = sorted({int(round(x)) for x in vals if lo <= round(x) <= hi})
        cands[v] = vals or [0]
    checked = 0
    combos = 1
    for v in names:
        combos *= len(cands[v])

    def check(env: dict) -> dict | None:
        nonlocal checked
        try:
            if not evaluate(requires, env):
                return None
        except (ZeroDivisionError, KeyError, TypeError, OverflowError):
            return None
        checked += 1
        try:
            ok = evaluate(ensures, env)
        except ZeroDivisionError as exc:
            return {"counterexample": env, "reason": str(exc)}
        except (KeyError, TypeError, OverflowError) as exc:
            return {"counterexample": env, "reason": f"evaluation error: {exc}"}
        return None if ok else {"counterexample": env, "reason": "ensures is false"}

    if combos <= samples:
        import itertools
        for combo in itertools.product(*[cands[v] for v in names]):
            hit = check(dict(zip(names, combo)))
            if hit:
                return {"result": "COUNTEREXAMPLE", **hit, "checked": checked}
    for _ in range(samples):
        env = {}
        for v in names:
            lo, hi = _bounds_from(requires, v)
            x = rng.choice(cands[v]) if rng.random() < 0.3 else rng.uniform(lo, hi)
            env[v] = int(round(x)) if v in integral else x
        hit = check(env)
        if hit:
            return {"result": "COUNTEREXAMPLE", **hit, "checked": checked}
    return {"result": "NO_COUNTEREXAMPLE_IN_BOUNDED_SEARCH", "checked": checked}


def _z3_term(t: tuple, vars_: dict):
    op = t[0]
    if op == "var":
        return vars_[t[1]]
    if op == "num":
        return z3.RealVal(t[1]) if isinstance(t[1], float) else z3.IntVal(t[1])
    if op == "bool":
        return z3.BoolVal(t[1])
    if op == "not":
        return z3.Not(_z3_bool(t[1], vars_))
    if op in {"and", "or"}:
        f = z3.And if op == "and" else z3.Or
        return f(_z3_bool(t[1], vars_), _z3_bool(t[2], vars_))
    if op == "ite":
        return z3.If(_z3_bool(t[1], vars_), _z3_term(t[2], vars_), _z3_term(t[3], vars_))
    if op == "abs":
        x = _z3_term(t[1], vars_)
        return z3.If(x >= 0, x, -x)
    a, b = _z3_term(t[1], vars_), _z3_term(t[2], vars_)
    return {
        "eq": lambda: a == b, "ne": lambda: a != b, "lt": lambda: a < b, "le": lambda: a <= b,
        "gt": lambda: a > b, "ge": lambda: a >= b, "add": lambda: a + b, "sub": lambda: a - b,
        "mul": lambda: a * b, "div": lambda: a / b, "mod": lambda: a % b,
        "max": lambda: z3.If(a >= b, a, b), "min": lambda: z3.If(a <= b, a, b),
    }[op]()


def _z3_bool(t: tuple, vars_: dict):
    e = _z3_term(t, vars_)
    return e if z3.is_bool(e) else e != 0


def _divisors(t: tuple) -> list[tuple]:
    if t[0] in {"var", "num", "bool"}:
        return []
    out = [t[2]] if t[0] in {"div", "mod"} else []
    for c in t[1:]:
        out.extend(_divisors(c))
    return out


def prove_contract(requires: tuple, ensures: tuple, names: list[str], integral: set[str]) -> dict:
    if HAVE_Z3:
        vars_ = {n: (z3.Int(n) if n in integral else z3.Real(n)) for n in names}
        solver = z3.Solver()
        solver.set("timeout", 5000)
        pre = _z3_bool(requires, vars_)
        solver.add(pre)
        if solver.check() == z3.unsat:
            return {"engine": "z3", "result": "VACUOUS_REQUIRES"}
        for d in _divisors(ensures):
            s2 = z3.Solver()
            s2.add(pre, _z3_term(d, vars_) == 0)
            if s2.check() == z3.sat:
                m = s2.model()
                return {"engine": "z3", "result": "COUNTEREXAMPLE", "reason": f"division by zero: {render(d)} == 0",
                        "counterexample": {n: str(m.eval(v, model_completion=True)) for n, v in vars_.items()}}
        solver.add(z3.Not(_z3_bool(ensures, vars_)))
        verdict = solver.check()
        if verdict == z3.unsat:
            return {"engine": "z3", "result": "PROVED"}
        if verdict == z3.sat:
            m = solver.model()
            return {"engine": "z3", "result": "COUNTEREXAMPLE", "reason": "ensures is false",
                    "counterexample": {n: str(m.eval(v, model_completion=True)) for n, v in vars_.items()}}
        return {"engine": "z3", "result": "UNKNOWN", "reason": str(solver.reason_unknown())}
    out = bounded_search(requires, ensures, names, integral)
    out["engine"] = "builtin-interval-boundary"
    return out


def check_consistency(requires: tuple, ensures: tuple, names: list[str], integral: set[str]) -> dict:
    """Without a symbolic body, only the contract itself can be checked: the
    precondition must be satisfiable and the postcondition must be satisfiable
    under it (an unsatisfiable @ensures can never be met by any body)."""
    if HAVE_Z3:
        vars_ = {n: (z3.Int(n) if n in integral else z3.Real(n)) for n in names}
        s1 = z3.Solver()
        s1.set("timeout", 5000)
        s1.add(_z3_bool(requires, vars_))
        if s1.check() == z3.unsat:
            return {"engine": "z3", "result": "VACUOUS_REQUIRES"}
        s1.add(_z3_bool(ensures, vars_))
        verdict = s1.check()
        if verdict == z3.unsat:
            return {"engine": "z3", "result": "UNSATISFIABLE_ENSURES"}
        return {"engine": "z3", "result": "CONSISTENT" if verdict == z3.sat else "UNKNOWN"}
    both = ("and", requires, ensures)
    probe = bounded_search(("bool", True), ("not", both), names, integral)
    if probe["result"] == "COUNTEREXAMPLE":
        return {"engine": "builtin-interval-boundary", "result": "CONSISTENT", "witness": probe["counterexample"]}
    return {"engine": "builtin-interval-boundary", "result": "NO_WITNESS_IN_BOUNDED_SEARCH"}


def _params_of(signature: str) -> list[tuple[str, str]]:
    m = re.search(r"\(([^)]*)\)", signature)
    if not m:
        return []
    out = []
    for raw in m.group(1).split(","):
        raw = raw.strip()
        if not raw or raw in {"self", "cls"}:
            continue
        name = re.split(r"[=:\s]", raw.lstrip("*{["), maxsplit=1)[0]
        typ = raw.split(":", 1)[1].split("=")[0].strip() if ":" in raw else ""
        if re.match(r"^[A-Za-z_$][\w$]*$", name):
            out.append((name, typ))
    return out


def contracts_stage(root: Path, files: list[str]) -> dict:
    results = []
    for rel in files:
        lang = language_of(rel)
        if lang not in {"js", "ts", "python"}:
            continue
        path = root / rel
        if not path.is_file():
            continue
        text = path.read_text(encoding="utf-8", errors="replace")
        if "@requires" not in text and "@ensures" not in text and "@invariant" not in text:
            continue
        data = _index_for(root, path)
        py_tree = None
        if lang == "python":
            try:
                py_tree = ast.parse(text)
            except SyntaxError:
                py_tree = None
        for sym in data["symbols"]:
            reqs = [c.split(None, 1)[1] for c in sym["contracts"] if c.startswith("@requires") and " " in c]
            enss = [c.split(None, 1)[1] for c in sym["contracts"] if c.startswith("@ensures") and " " in c]
            invs = [c.split(None, 1)[1] for c in sym["contracts"] if c.startswith("@invariant") and " " in c]
            if not (reqs or enss or invs):
                continue
            params = _params_of(sym["signature"])
            names = [p for p, _ in params]
            integral = {p for p, t in params if t in {"int", "number:int", "bigint"} or re.search(r"\bint\b", t)}
            for c in sym["contracts"]:
                m = re.match(r"@param\s+\{(int|integer)\}\s+(\w+)", c)
                if m:
                    integral.add(m.group(2))
            entry = {"file": rel, "symbol": sym["name"], "line": sym["line"]}
            try:
                req_t = ("bool", True)
                for r in reqs:
                    req_t = ("and", req_t, parse_expr(r, lang))
                for inv in invs:
                    req_t = ("and", req_t, parse_expr(inv, lang))
                ret = None
                if lang == "python" and py_tree is not None:
                    for node in ast.walk(py_tree):
                        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == sym["name"] \
                                and node.lineno == sym["line"]:
                            ret = symbolic_return_py(node)
                elif lang in {"js", "ts"}:
                    ret = symbolic_return_js(_js_body(text, sym["line"], sym["end"]), names)
                ens_t = ("bool", True)
                for e in enss:
                    ens_t = ("and", ens_t, parse_expr(e, lang))
                for inv in invs:
                    ens_t = ("and", ens_t, parse_expr(inv, lang))
                if ret is not None:
                    ens_t = substitute(ens_t, {"result": ret})
                    entry["mode"] = "body-symbolic"
                else:
                    entry["mode"] = "contract-consistency"
                    if any("result" in variables(parse_expr(e, lang)) for e in enss):
                        names = names + ["result"]
                free = sorted(variables(req_t) | variables(ens_t))
                names_all = sorted(set(names) | set(free))
                if entry["mode"] == "body-symbolic":
                    verdict = prove_contract(req_t, ens_t, names_all, integral)
                else:
                    verdict = check_consistency(req_t, ens_t, names_all, integral)
                entry.update(verdict)
            except (ParseError, IndexError, ValueError, KeyError) as exc:
                entry.update({"result": "UNPARSEABLE_CONTRACT", "reason": str(exc)})
            results.append(entry)
    failed = [r for r in results if (r.get("result") in {"COUNTEREXAMPLE", "VACUOUS_REQUIRES"}
                                     and r.get("mode") == "body-symbolic")
              or r.get("result") in {"UNSATISFIABLE_ENSURES", "VACUOUS_REQUIRES"}]
    return {"stage": "contracts", "status": "fail" if failed else "pass",
            "solver": "z3 " + z3.get_version_string() if HAVE_Z3 else "builtin-interval-boundary",
            "results": results}


_INDEX_CACHE: dict[str, dict] = {}


def _index_for(root: Path, path: Path) -> dict:
    key = str(path)
    if key not in _INDEX_CACHE:
        if root == REPO_ROOT:
            _INDEX_CACHE[key] = index_file(path)
        else:
            # index_file computes paths relative to REPO_ROOT; reuse its parsers on a copy.
            text = path.read_text(encoding="utf-8", errors="replace")
            from causal_kernel import index_generic, index_python
            rel = str(path.relative_to(root))
            lang = language_of(path)
            syms, imports = (index_python(path, rel, text) if lang == "python" else index_generic(path, rel, text, lang))
            from dataclasses import asdict
            _INDEX_CACHE[key] = {"symbols": [asdict(s) for s in syms], "imports": imports}
    return _INDEX_CACHE[key]


# ==========================================================================
# 5. Change discovery
# ==========================================================================

def changed_lines(root: Path, base: str, files: list[str] | None) -> dict[str, set[int]]:
    out: dict[str, set[int]] = {}
    if files:
        for f in files:
            p = (root / f) if not os.path.isabs(f) else Path(f)
            rel = str(p.resolve().relative_to(root.resolve())) if p.resolve().is_relative_to(root.resolve()) else str(p)
            diff = run(["git", "diff", "-U0", "--no-color", base, "--", rel], cwd=root).stdout
            lines = _parse_added(diff).get(rel)
            if lines is None and p.is_file():
                tracked = run(["git", "ls-files", "--error-unmatch", rel], cwd=root).returncode == 0
                lines = set() if tracked else set(range(1, len(p.read_text(errors="replace").splitlines()) + 1))
            out[rel] = lines or set()
        return out
    diff = run(["git", "diff", "-U0", "--no-color", base, "--", "."], cwd=root).stdout
    out.update(_parse_added(diff))
    for name in run(["git", "ls-files", "-o", "--exclude-standard"], cwd=root).stdout.splitlines():
        p = root / name
        if language_of(name) and p.is_file():
            out[name] = set(range(1, len(p.read_text(errors="replace").splitlines()) + 1))
    return {k: v for k, v in out.items() if language_of(k)}


def _parse_added(diff: str) -> dict[str, set[int]]:
    out: dict[str, set[int]] = {}
    cur = None
    new_line = 0
    for line in diff.splitlines():
        if line.startswith("+++ "):
            cur = line[6:] if line.startswith("+++ b/") else None
            if cur:
                out.setdefault(cur, set())
            continue
        m = HUNK_RE.match(line)
        if m:
            new_line = int(m.group(3))
            continue
        if cur is None or line.startswith("---"):
            continue
        if line.startswith("+"):
            out[cur].add(new_line)
            new_line += 1
        elif line.startswith(" "):
            new_line += 1
    return out


def _contiguous(lines: set[int]) -> list[tuple[int, int]]:
    spans = []
    for n in sorted(lines):
        if spans and n == spans[-1][1] + 1:
            spans[-1] = (spans[-1][0], n)
        else:
            spans.append((n, n))
    return spans


def collect_added(root: Path, changes: dict[str, set[int]]) -> dict[str, dict]:
    added = {}
    for rel, lines in changes.items():
        p = root / rel
        if not p.is_file():
            continue
        text_lines = p.read_text(encoding="utf-8", errors="replace").splitlines()
        blocks = []
        conditions = []
        lang = language_of(rel)
        for a, b in _contiguous(lines):
            block = "\n".join(text_lines[a - 1:b])
            blocks.append((a, block))
            for ln, expr in condition_expressions(block, "python" if lang == "python" else "js"):
                conditions.append((a + ln - 1, expr))
        added[rel] = {"lines": sorted(lines), "blocks": blocks, "conditions": conditions}
    return added


def anti_lazy_stage(added: dict[str, dict]) -> dict:
    findings = []
    for rel, info in added.items():
        for start, block in info["blocks"]:
            findings.extend(scan_text_for_laziness(block, rel, start))
    return {"stage": "anti-lazy", "status": "fail" if findings else "pass", "findings": findings}


# ==========================================================================
# 6. Native checks and related tests
# ==========================================================================

def related_tests(root: Path, rel: str) -> list[str]:
    p = Path(rel)
    if p.name.endswith((".test.mjs", ".test.js", ".spec.mjs")):
        return [rel]
    if rel.startswith(".nous/") and p.suffix == ".py":
        return [".nous/tests"]
    tests_dir = root / "tests"
    if not tests_dir.is_dir() or p.suffix not in {".mjs", ".js", ".cjs", ".ts"}:
        return []
    needle = re.compile(r"""['"][^'"]*/""" + re.escape(p.stem) + r"""(\.m?[jt]s)?['"]""")
    hits = []
    for t in sorted(tests_dir.glob("*.test.mjs")):
        try:
            if needle.search(t.read_text(encoding="utf-8", errors="replace")):
                hits.append(str(t.relative_to(root)))
        except OSError:
            continue
    return hits


def run_tests(root: Path, tests: list[str], timeout: float = 240) -> tuple[bool, str]:
    js = [t for t in tests if t.endswith((".mjs", ".js"))]
    py = [t for t in tests if t == ".nous/tests"]
    ok, logs = True, []
    if js:
        res = run(["node", "--test", "--test-reporter=dot", *js], cwd=root, timeout=timeout)
        ok &= res.returncode == 0
        logs.append((res.stdout + res.stderr)[-1500:])
    if py:
        res = run([sys.executable, "-m", "unittest", "discover", "-s", ".nous/tests"], cwd=root, timeout=timeout)
        ok &= res.returncode == 0
        logs.append((res.stdout + res.stderr)[-1500:])
    return ok, "\n".join(logs)


def native_stage(root: Path, files: list[str], max_tests: int = 12) -> dict:
    checks = []
    tests: list[str] = []
    for rel in files:
        p = root / rel
        if not p.is_file():
            continue
        lang = language_of(rel)
        if lang == "js":
            res = run(["node", "--check", str(p)], cwd=root, timeout=60)
            checks.append({"file": rel, "check": "node --check", "ok": res.returncode == 0, "log": res.stderr[-400:]})
        elif lang == "python":
            res = run([sys.executable, "-m", "py_compile", str(p)], cwd=root, timeout=60)
            checks.append({"file": rel, "check": "py_compile", "ok": res.returncode == 0, "log": res.stderr[-400:]})
        for t in related_tests(root, rel):
            if t not in tests:
                tests.append(t)
    tests = tests[:max_tests]
    tests_ok, log = (True, "") if not tests else run_tests(root, tests)
    status = "pass" if all(c["ok"] for c in checks) and tests_ok else "fail"
    return {"stage": "native", "status": status, "checks": checks, "tests": tests, "tests_ok": tests_ok,
            "log": log[-2000:] if not tests_ok else ""}


# ==========================================================================
# 7. Chaos fuzzer
# ==========================================================================

JS_NET_DENY = r"""
import net from 'node:net'; import tls from 'node:tls'; import http from 'node:http';
import https from 'node:https'; import dgram from 'node:dgram'; import dns from 'node:dns';
import { syncBuiltinESMExports } from 'node:module';
const deny = (what) => function denied() { throw new Error('NOUS_FUZZ_NETWORK_DENIED:' + what); };
net.connect = net.createConnection = deny('net.connect');
net.Socket.prototype.connect = deny('socket.connect');
net.Server.prototype.listen = deny('listen');
tls.connect = deny('tls.connect');
http.request = http.get = deny('http'); https.request = https.get = deny('https');
dgram.createSocket = deny('udp'); dns.lookup = deny('dns');
globalThis.fetch = async () => { throw new Error('NOUS_FUZZ_NETWORK_DENIED:fetch'); };
syncBuiltinESMExports();
"""

JS_FUZZ_HARNESS = r"""
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
const [target, namesJson, totalArg, secondsArg, seedArg, progressPath] = process.argv.slice(2);
const names = JSON.parse(namesJson);
const total = Number(totalArg); const deadline = Date.now() + Number(secondsArg) * 1000;
let state = (Number(seedArg) >>> 0) || 0x9e3779b9;
const rnd = () => { state ^= state << 13; state >>>= 0; state ^= state >>> 17; state ^= state << 5; state >>>= 0; return state / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const atoms = () => [undefined, null, NaN, Infinity, -Infinity, -0, 0, 1, -1, 2 ** 31 - 1, -(2 ** 31), 2 ** 53,
  Number.MIN_VALUE, Number.EPSILON, 0.1 + 0.2, '', ' ', '0', '-1', 'null', 'undefined', '\u0000', '\ud800',
  '\u{1F600}'.repeat(3), 'a'.repeat(10000), '__proto__', 'constructor', '<script>', "'; DROP TABLE x;--",
  true, false, [], [null], [[[]]], {}, Object.create(null), { __proto__: null, toString: null },
  { length: -1 }, { then: 1 }, () => 1, Symbol('nous'), 10n, new Date(NaN), /x/g, new Map(), new Set()];
let pool = atoms();
function gen(depth = 0) {
  const r = rnd();
  if (depth > 3 || r < 0.5) return pick(pool);
  if (r < 0.65) return Math.floor(rnd() * 2e6 - 1e6);
  if (r < 0.75) return rnd() * 1e9 - 5e8;
  if (r < 0.85) return String.fromCharCode(...Array.from({ length: Math.floor(rnd() * 16) }, () => Math.floor(rnd() * 0xffff)));
  if (r < 0.93) return Array.from({ length: Math.floor(rnd() * 6) }, () => gen(depth + 1));
  const o = {};
  const n = Math.floor(rnd() * 5);
  for (let i = 0; i < n; i++) o[pick(['id', 'name', 'value', 'length', 'type', 'data', 'items', 'x', 'y', 'status'])] = gen(depth + 1);
  return o;
}
const describe = (v) => { try { return typeof v === 'bigint' ? `${v}n` : typeof v === 'symbol' ? v.toString() : JSON.stringify(v)?.slice(0, 80) ?? String(v); } catch (err) { return `<${typeof v}:${err.constructor.name}>`; } };
let unhandled = 0;
process.on('unhandledRejection', () => { unhandled += 1; });
const report = { target, functions: {}, inputs: 0, unhandledRejections: 0, elapsedMs: 0 };
const started = Date.now();
const mod = await import(pathToFileURL(target).href);
const perFn = Math.max(1, Math.floor(total / Math.max(1, names.length)));
for (const name of names) {
  const fn = mod[name];
  if (typeof fn !== 'function' || /^class\b/.test(Function.prototype.toString.call(fn))) continue;
  writeFileSync(progressPath, name);
  const stat = { calls: 0, returned: 0, asyncReturned: 0, threw: {}, samples: [] };
  report.functions[name] = stat;
  const arity = Math.min(Math.max(fn.length, 1), 4);
  for (let i = 0; i < perFn && Date.now() < deadline; i++) {
    if (i % 512 === 0) pool = atoms();
    const args = Array.from({ length: arity }, () => gen());
    stat.calls += 1; report.inputs += 1;
    try {
      const out = fn(...args);
      if (out && typeof out.then === 'function') { stat.asyncReturned += 1; out.then(null, (err) => { stat.threw[`async:${err?.constructor?.name ?? typeof err}`] = (stat.threw[`async:${err?.constructor?.name ?? typeof err}`] ?? 0) + 1; }); }
      else stat.returned += 1;
    } catch (err) {
      const kind = err?.constructor?.name ?? typeof err;
      stat.threw[kind] = (stat.threw[kind] ?? 0) + 1;
      if (stat.samples.length < 3) stat.samples.push({ error: `${kind}: ${String(err?.message ?? err).slice(0, 140)}`, args: args.map(describe) });
    }
  }
}
await new Promise((resolve) => setTimeout(resolve, 50));
report.unhandledRejections = unhandled; report.elapsedMs = Date.now() - started;
process.stdout.write(JSON.stringify(report));
process.exit(0);
"""

PY_FUZZ_HARNESS = r"""
import importlib.util, json, random, socket, sys, time, math, inspect
target, names_json, total, seconds, seed, progress = sys.argv[1:7]
def _deny(*a, **k):
    raise PermissionError('NOUS_FUZZ_NETWORK_DENIED')
socket.socket.connect = _deny
socket.socket.bind = _deny
socket.create_connection = _deny
socket.getaddrinfo = _deny
import subprocess, os, shutil, builtins
subprocess.Popen = _deny
os.system = _deny
_real_open = builtins.open
def _guarded_open(file, mode='r', *a, **k):
    if any(c in str(mode) for c in 'wax+') and str(file) != progress:
        raise PermissionError('NOUS_FUZZ_WRITE_DENIED')
    return _real_open(file, mode, *a, **k)
builtins.open = _guarded_open
for _name in ('remove', 'unlink', 'rmdir', 'rename', 'replace', 'mkdir', 'makedirs', 'symlink', 'link', 'truncate', 'chmod'):
    if hasattr(os, _name):
        setattr(os, _name, _deny)
for _name in ('rmtree', 'move', 'copy', 'copy2', 'copyfile', 'copytree'):
    setattr(shutil, _name, _deny)
spec = importlib.util.spec_from_file_location('nous_fuzz_target', target)
mod = importlib.util.module_from_spec(spec)
sys.modules['nous_fuzz_target'] = mod
spec.loader.exec_module(mod)
rng = random.Random(int(seed))
ATOMS = [None, 0, -0.0, 1, -1, 2**63, -2**63, math.nan, math.inf, -math.inf, 1e-308, '', ' ', '\x00', '\ud800',
         'a' * 10000, '__class__', True, False, [], [None], {}, {'__proto__': None}, (), set(), b'', b'\xff', object()]
def gen(depth=0):
    r = rng.random()
    if depth > 3 or r < 0.5:
        return rng.choice(ATOMS)
    if r < 0.65:
        return rng.randint(-10**6, 10**6)
    if r < 0.75:
        return rng.uniform(-1e9, 1e9)
    if r < 0.85:
        return ''.join(chr(rng.randint(0, 0xd7ff)) for _ in range(rng.randint(0, 16)))
    if r < 0.93:
        return [gen(depth + 1) for _ in range(rng.randint(0, 5))]
    return {rng.choice(['id', 'name', 'value', 'x', 'y']): gen(depth + 1) for _ in range(rng.randint(0, 4))}
deadline = time.time() + float(seconds)
names = json.loads(names_json)
per_fn = max(1, int(total) // max(1, len(names)))
report = {'target': target, 'functions': {}, 'inputs': 0}
started = time.time()
for name in names:
    fn = getattr(mod, name, None)
    if not callable(fn) or inspect.isclass(fn):
        continue
    with _real_open(progress, 'w') as fh:
        fh.write(name)
    try:
        arity = len([p for p in inspect.signature(fn).parameters.values()
                     if p.default is p.empty and p.kind in (p.POSITIONAL_ONLY, p.POSITIONAL_OR_KEYWORD)]) or 1
    except (TypeError, ValueError):
        arity = 1
    stat = {'calls': 0, 'returned': 0, 'threw': {}, 'samples': []}
    report['functions'][name] = stat
    for _ in range(per_fn):
        if time.time() > deadline:
            break
        args = [gen() for _ in range(min(arity, 4))]
        stat['calls'] += 1
        report['inputs'] += 1
        try:
            fn(*args)
            stat['returned'] += 1
        except RecursionError as exc:
            stat['threw']['RecursionError'] = stat['threw'].get('RecursionError', 0) + 1
        except Exception as exc:
            kind = type(exc).__name__
            stat['threw'][kind] = stat['threw'].get(kind, 0) + 1
            if len(stat['samples']) < 3:
                stat['samples'].append({'error': f'{kind}: {str(exc)[:140]}', 'args': [repr(a)[:80] for a in args]})
report['elapsedMs'] = int((time.time() - started) * 1000)
sys.stdout.write(json.dumps(report))
"""


def _symbols_touching(root: Path, rel: str, lines: set[int]) -> list[str]:
    data = _index_for(root, root / rel)
    names = []
    for s in data["symbols"]:
        if s["kind"] in {"function"} and any(s["line"] <= n <= s["end"] for n in lines):
            names.append(s["name"])
    return sorted(set(names))


def _exported_js(text: str, names: list[str]) -> list[str]:
    out = []
    export_block = " ".join(re.findall(r"export\s*\{([^}]*)\}", text))
    for n in names:
        if re.search(r"export\s+(?:default\s+)?(?:async\s+)?(?:function\s*\*?\s*|const\s+|let\s+|var\s+)" + re.escape(n) + r"\b", text) \
                or re.search(r"(^|[\s,])" + re.escape(n) + r"(\s|,|$)", export_block):
            out.append(n)
    return out


def fuzz_stage(root: Path, changes: dict[str, set[int]], total: int, seconds: float,
               strict: bool, seed: int = 1337) -> dict:
    targets = []
    for rel, lines in changes.items():
        lang = language_of(rel)
        p = root / rel
        if lang not in {"js", "python"} or not p.is_file() or "/tests/" in f"/{rel}" or rel.startswith("tests/"):
            continue
        names = _symbols_touching(root, rel, lines)
        if lang == "js":
            names = _exported_js(p.read_text(encoding="utf-8", errors="replace"), names)
        else:
            names = [n for n in names if not n.startswith("_") and n != "main"]
        if names:
            targets.append((rel, lang, names))
    if not targets:
        return {"stage": "fuzz", "status": "pass", "note": "no changed exported functions to fuzz", "runs": []}
    budget_each = max(1, total // len(targets))
    secs_each = max(2.0, seconds / len(targets))
    runs = []
    with tempfile.TemporaryDirectory(prefix="nous-fuzz-") as tmp:
        tmpdir = Path(tmp)
        (tmpdir / "deny.mjs").write_text(JS_NET_DENY, encoding="utf-8")
        (tmpdir / "harness.mjs").write_text(JS_FUZZ_HARNESS, encoding="utf-8")
        (tmpdir / "harness.py").write_text(PY_FUZZ_HARNESS, encoding="utf-8")
        for rel, lang, names in targets:
            progress = tmpdir / "progress.txt"
            progress.write_text("", encoding="utf-8")
            target = str((root / rel).resolve())
            if lang == "js":
                cmd = ["node", "--permission", "--allow-fs-read=*", f"--allow-fs-write={tmpdir}",
                       "--import", str(tmpdir / "deny.mjs"), str(tmpdir / "harness.mjs"),
                       target, json.dumps(names), str(budget_each), str(secs_each), str(seed), str(progress)]
            else:
                cmd = [sys.executable, "-I", str(tmpdir / "harness.py"), target, json.dumps(names),
                       str(budget_each), str(secs_each), str(seed), str(progress)]
            env = {**os.environ, "NOUS_FUZZ": "1", "NODE_ENV": "test"}
            res = run(cmd, cwd=tmpdir, timeout=secs_each + 20, env=env)
            entry = {"file": rel, "functions": names}
            if res.returncode == 124:
                entry.update({"verdict": "HANG", "in_function": progress.read_text(encoding="utf-8") or "?"})
            elif res.returncode != 0:
                entry.update({"verdict": "CRASH", "log": (res.stderr or res.stdout)[-600:]})
            else:
                try:
                    report = json.loads(res.stdout.strip().splitlines()[-1])
                except (ValueError, IndexError):
                    entry.update({"verdict": "CRASH", "log": res.stdout[-400:] + res.stderr[-400:]})
                else:
                    entry["report"] = report
                    type_errors = sum(v for f in report["functions"].values() for k, v in f["threw"].items()
                                      if k in {"TypeError", "AttributeError"})
                    entry["verdict"] = "FINDINGS" if type_errors else "CLEAN"
                    entry["inputs"] = report["inputs"]
            runs.append(entry)
    bad = [r for r in runs if r["verdict"] in {"HANG", "CRASH"} or (strict and r["verdict"] == "FINDINGS")]
    return {"stage": "fuzz", "status": "fail" if bad else "pass", "inputs": sum(r.get("inputs", 0) for r in runs),
            "requested_inputs": total, "runs": runs}


# ==========================================================================
# 8. Mutation killer
# ==========================================================================

MUTATIONS_JS = {"<": "<=", "<=": "<", ">": ">=", ">=": ">", "===": "!==", "!==": "===",
                "==": "!=", "!=": "==", "&&": "||", "||": "&&"}
MUTATIONS_PY = {"<": "<=", "<=": "<", ">": ">=", ">=": ">", "==": "!=", "!=": "==", "and": "or", "or": "and"}


def _code_token_starts(text: str, lang: str) -> set[tuple[int, int]]:
    """(line, column) of every operator/name token that is real code, never
    inside a string, docstring or comment."""
    starts: set[tuple[int, int]] = set()
    if lang == "python":
        import io
        import tokenize as pytok
        try:
            for tok in pytok.generate_tokens(io.StringIO(text).readline):
                if tok.type in (pytok.OP, pytok.NAME):
                    starts.add(tok.start)
        except (pytok.TokenError, IndentationError, SyntaxError):
            return set()  # unparseable source: mutate nothing rather than mutate prose
        return starts
    clean = strip_strings_and_comments(text, "js").splitlines()
    for n, line in enumerate(text.splitlines(), start=1):
        cl = clean[n - 1] if n - 1 < len(clean) else ""
        for kind, tok, start, end in tokenize(line, "js"):
            if kind in {"op", "ident"} and cl[start:end] == tok:
                starts.add((n, start))
    return starts


def generate_mutants(text: str, lines: set[int], lang: str) -> list[dict]:
    table = MUTATIONS_PY if lang == "python" else MUTATIONS_JS
    src_lines = text.splitlines(keepends=True)
    code = _code_token_starts(text, lang)
    mutants = []
    for n in sorted(lines):
        if n - 1 >= len(src_lines):
            continue
        line = src_lines[n - 1]
        toks = tokenize(line, "python" if lang == "python" else "js")
        for kind, tok, start, end in toks:
            if (n, start) not in code:
                continue
            if tok in table and not (lang != "python" and kind == "ident"):
                new = line[:start] + table[tok] + line[end:]
                mutants.append({"line": n, "op": f"{tok}->{table[tok]}", "text": new})
            if kind == "ident" and tok == "await":
                stop = end
                while stop < len(line) and line[stop] == " ":
                    stop += 1
                mutants.append({"line": n, "op": "drop-await", "text": line[:start] + line[stop:]})
    return mutants


def mutation_stage(root: Path, changes: dict[str, set[int]], max_mutants: int, threshold: float) -> dict:
    plans = []
    for rel, lines in changes.items():
        lang = language_of(rel)
        name = Path(rel).name
        is_test = rel.startswith("tests/") or "/tests/" in f"/{rel}" or ".test." in name or name.startswith("test_")
        if lang not in {"js", "python"} or not lines or is_test:
            continue
        tests = related_tests(root, rel)
        if not tests:
            continue
        text = (root / rel).read_text(encoding="utf-8", errors="replace")
        muts = generate_mutants(text, lines, lang)
        if muts:
            plans.append((rel, tests, text, muts))
    if not plans:
        return {"stage": "mutation", "status": "pass", "note": "no mutable changed lines with related tests", "mutants": []}
    tmp = Path(tempfile.mkdtemp(prefix="nous-mut-"))
    wt = tmp / "wt"
    results = []
    created = run(["git", "worktree", "add", "--detach", str(wt), "HEAD"], cwd=root, timeout=240)
    try:
        if created.returncode != 0:
            return {"stage": "mutation", "status": "error", "note": created.stderr[-400:], "mutants": []}
        overlay = set(changes) | set(run(["git", "ls-files", "-m", "-o", "--exclude-standard"], cwd=root).stdout.splitlines())
        for rel in sorted(overlay):  # the worktree must mirror the working tree, not just the code files
            src = root / rel
            if src.is_file():
                dst = wt / rel
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, dst)
        nm = root / "node_modules"
        if nm.exists() and not (wt / "node_modules").exists():
            os.symlink(nm, wt / "node_modules")
        budget = max_mutants
        for rel, tests, text, muts in plans:
            base_ok, base_log = run_tests(wt, tests)
            if not base_ok:
                results.append({"file": rel, "verdict": "BASELINE_RED", "log": base_log[-600:]})
                continue
            src_lines = text.splitlines(keepends=True)
            target = wt / rel
            try:
                for m in muts:
                    if budget <= 0:
                        break
                    budget -= 1
                    mutated = list(src_lines)
                    mutated[m["line"] - 1] = m["text"]
                    target.write_text("".join(mutated), encoding="utf-8")
                    killed_ok, _ = run_tests(wt, tests, timeout=120)
                    results.append({"file": rel, "line": m["line"], "op": m["op"],
                                    "verdict": "KILLED" if not killed_ok else "SURVIVED"})
            finally:
                target.write_text(text, encoding="utf-8")
    finally:
        run(["git", "worktree", "remove", "--force", str(wt)], cwd=root, timeout=120)
        shutil.rmtree(tmp, ignore_errors=True)
        run(["git", "worktree", "prune"], cwd=root)
    scored = [r for r in results if r["verdict"] in {"KILLED", "SURVIVED"}]
    killed = sum(1 for r in scored if r["verdict"] == "KILLED")
    score = killed / len(scored) if scored else 1.0
    red = any(r["verdict"] == "BASELINE_RED" for r in results)
    status = "fail" if red or score < threshold else "pass"
    return {"stage": "mutation", "status": status, "score": round(score, 4), "threshold": threshold,
            "killed": killed, "total": len(scored), "mutants": results}


# ==========================================================================
# Orchestration
# ==========================================================================

def run_gauntlet(root: Path, base: str, files: list[str] | None, opts: argparse.Namespace) -> dict:
    t0 = time.perf_counter()
    changes = changed_lines(root, base, files)
    added = collect_added(root, changes)
    stages = [anti_lazy_stage(added), egraph_stage(added), contracts_stage(root, list(changes))]
    if not opts.skip_native:
        stages.append(native_stage(root, list(changes)))
    with ThreadPoolExecutor(max_workers=2) as pool:
        fut_fuzz = pool.submit(fuzz_stage, root, changes, opts.fuzz_inputs, opts.fuzz_seconds, opts.strict_fuzz) \
            if not opts.skip_fuzz else None
        fut_mut = pool.submit(mutation_stage, root, changes, opts.max_mutants, opts.mutation_threshold) \
            if not opts.skip_mutation else None
        if fut_fuzz:
            stages.append(fut_fuzz.result())
        if fut_mut:
            stages.append(fut_mut.result())
    per_file: dict[str, str] = {}
    for rel in changes:
        bad = any(
            any(f.get("file") == rel for f in st.get("findings", []) if st["stage"] in {"anti-lazy"} or f.get("kind") in {"TAUTOLOGY", "CONTRADICTION"})
            or any(r.get("file") == rel and r.get("result") == "COUNTEREXAMPLE" and r.get("mode") == "body-symbolic" for r in st.get("results", []))
            or any(r.get("file") == rel and r.get("verdict") in {"HANG", "CRASH", "SURVIVED", "BASELINE_RED"} for r in st.get("runs", []) + st.get("mutants", []))
            or any(c.get("file") == rel and not c.get("ok") for c in st.get("checks", []))
            for st in stages)
        per_file[rel] = "fail" if bad else "pass"
    status = "pass" if all(s["status"] == "pass" for s in stages) else "fail"
    report = {"format": "nous.gauntlet.v1", "root": str(root), "base": base, "status": status,
              "files": per_file, "stages": stages, "elapsed_s": round(time.perf_counter() - t0, 2)}
    if root.resolve() == REPO_ROOT.resolve():
        write_json(STATE_DIR / "gauntlet.json", report)
    return report


def summarize(report: dict) -> str:
    lines = [f"NOUS GAUNTLET {report['status'].upper()} ({len(report['files'])} file(s), {report['elapsed_s']}s)"]
    for st in report["stages"]:
        extra = ""
        if st["stage"] == "anti-lazy":
            extra = f"{len(st['findings'])} finding(s)"
        elif st["stage"] == "egraph":
            extra = f"{st['analysed']} expr, {len(st['findings'])} finding(s)"
        elif st["stage"] == "contracts":
            extra = f"{len(st['results'])} contract(s) via {st['solver']}"
        elif st["stage"] == "native":
            extra = f"{len(st['checks'])} check(s), tests={'ok' if st['tests_ok'] else 'RED'} {st['tests']}"
        elif st["stage"] == "fuzz":
            extra = st.get("note") or f"{st['inputs']}/{st['requested_inputs']} inputs"
        elif st["stage"] == "mutation":
            extra = st.get("note") or f"score {st['score']} ({st['killed']}/{st['total']})"
        lines.append(f"  [{st['status'].upper():5}] {st['stage']}: {extra}")
        for f in st.get("findings", [])[:8]:
            lines.append(f"      {f.get('file')}:{f.get('line')} {f.get('rule', f.get('kind'))} {f.get('code', f.get('expr', ''))[:100]}")
        for r in st.get("results", [])[:8]:
            if r.get("result") not in {"PROVED", "NO_COUNTEREXAMPLE_IN_BOUNDED_SEARCH", "CONSISTENT"}:
                lines.append(f"      {r['file']}:{r['line']} {r['symbol']} {r.get('result')} {r.get('reason', '')} {r.get('counterexample', '')}")
        survivors = [r for r in st.get("mutants", []) if r.get("verdict") in {"SURVIVED", "BASELINE_RED"}]
        for r in survivors:
            lines.append(f"      {r['file']}:{r.get('line', '')} {r.get('op', '')} {r['verdict']}")
        if any(r.get("verdict") == "SURVIVED" for r in survivors):
            lines.append("      (a survivor is either a missing test or a semantically equivalent mutant: add a "
                         "boundary test, or prove equivalence and lower --mutation-threshold for this run)")
        for r in st.get("runs", []):
            if r.get("verdict") != "CLEAN":
                lines.append(f"      {r['file']} {r['verdict']} {r.get('in_function', '')}")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--anti-lazy", action="store_true", help="hook mode: scan the stdin Edit/Write payload only")
    ap.add_argument("--files", nargs="*", default=None, help="limit to these files (default: changes vs --base)")
    ap.add_argument("--base", default="HEAD")
    ap.add_argument("--root", default=str(REPO_ROOT))
    ap.add_argument("--skip-native", action="store_true")
    ap.add_argument("--skip-fuzz", action="store_true")
    ap.add_argument("--skip-mutation", action="store_true")
    ap.add_argument("--fuzz-inputs", type=int, default=100_000)
    ap.add_argument("--fuzz-seconds", type=float, default=20.0)
    ap.add_argument("--strict-fuzz", action="store_true", help="treat TypeError/AttributeError findings as failures")
    ap.add_argument("--max-mutants", type=int, default=40)
    ap.add_argument("--mutation-threshold", type=float, default=1.0)
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args(argv)
    if args.anti_lazy:
        if args.files:
            findings = []
            for f in args.files:
                p = Path(f)
                if p.is_file():
                    findings.extend(scan_text_for_laziness(p.read_text(encoding="utf-8", errors="replace"), f))
            if findings:
                for f in findings:
                    sys.stderr.write(f"{f['file']}:{f['line']} [{f['rule']}] {f['code']} -> {f['hint']}\n")
                return 2
            return 0
        return anti_lazy_hook()
    report = run_gauntlet(Path(args.root).resolve(), args.base, args.files, args)
    emit(report if args.json else summarize(report), args.json)
    anti = next(s for s in report["stages"] if s["stage"] == "anti-lazy")
    if anti["status"] == "fail":
        return 2
    return 0 if report["status"] == "pass" else 1


if __name__ == "__main__":
    sys.exit(main())
