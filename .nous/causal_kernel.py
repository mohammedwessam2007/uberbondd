#!/usr/bin/env python3
"""HYPER-NOUS Layer [0] Causal-Cone Slicer and Layer [9] Reflex Distiller.

Commands
--------
slice    Build (or reuse a cached) program-dependence index of the repository
         and emit the minimal causal cone for a prompt / symbol set, capped at
         a token budget (default 1,000). Reads a Claude Code hook payload or
         plain prompt text on stdin. Emits JSON (format nous.cone.v1) unless
         --text is given.
replay   Match normalized structural reflexes (.nous/reflexes/*.json) against
         files and, with --apply, rewrite matches in place. No model calls.
distill  Learn rewrite reflexes from committed, anti-lazy-clean replacement
         hunks, compute the repository Merkle root and write the 3-line
         NOUS.lock checkpoint.
index    Rebuild and summarise the symbol index (diagnostics).

What the slicer is and is not: edges are resolved by *name* (an identifier
followed by "(" inside a definition body that matches an indexed symbol), with
Python using its real AST and the other languages using a string/comment-aware
brace-depth scanner. That is a sound over-approximation of a call graph for
ranking context, not a type-resolved PDG; ambiguous same-name symbols are all
kept and labelled with their files.
"""
from __future__ import annotations

import argparse
import ast
import os
import re
import sys
import time
from dataclasses import dataclass, field, asdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from nous_common import (  # noqa: E402
    CACHE_DIR, REFLEX_DIR, REPO_ROOT, STATE_DIR, NOUS_DIR, IDENT_RE, emit,
    estimate_tokens, git, language_of, merkle_root, parse_hook_payload,
    read_json, read_stdin_text, run, sha256_hex, split_identifier,
    tracked_code_files, write_json,
)

INDEX_VERSION = 7
DEFAULT_BUDGET = 1000

JS_KEYWORDS = {
    "if", "for", "while", "switch", "catch", "function", "return", "typeof",
    "new", "await", "yield", "delete", "void", "in", "of", "instanceof", "do",
    "else", "try", "finally", "throw", "case", "default", "break", "continue",
    "const", "let", "var", "class", "extends", "super", "this", "import",
    "export", "from", "as", "async", "static", "get", "set", "true", "false",
    "null", "undefined", "with", "debugger", "constructor",
}
PY_KEYWORDS = {
    "if", "for", "while", "with", "def", "class", "return", "lambda", "not",
    "and", "or", "in", "is", "elif", "else", "try", "except", "finally",
    "raise", "assert", "yield", "await", "async", "import", "from", "as",
    "global", "nonlocal", "pass", "break", "continue", "del", "True", "False",
    "None", "print", "self", "cls",
}
ALL_KEYWORDS = JS_KEYWORDS | PY_KEYWORDS | {
    "fn", "func", "impl", "pub", "struct", "enum", "trait", "type", "interface",
    "package", "mut", "match", "loop", "where", "use", "mod", "crate", "dyn",
    "go", "defer", "chan", "select", "range", "map", "final", "late", "required",
}

STOPWORDS = {
    "the", "and", "for", "with", "that", "this", "from", "into", "make", "add",
    "fix", "use", "using", "should", "would", "could", "please", "code", "file",
    "files", "function", "functions", "implement", "write", "build", "create",
    "change", "update", "new", "all", "any", "some", "when", "then", "than",
    "are", "was", "were", "has", "have", "not", "but", "can", "will", "our",
    "your", "there", "their", "them", "what", "which", "where", "how", "why",
    "also", "just", "only", "very", "more", "most", "each", "every", "about",
    "test", "tests", "repo", "repository", "project", "claude", "sure",
    "same", "two", "one", "other", "like", "does", "done", "need", "needs",
    "into", "onto", "over", "under", "after", "before", "while", "label", "text",
}


# --------------------------------------------------------------------------
# Lexing helpers shared by the brace scanner and the reflex normaliser.
# --------------------------------------------------------------------------

TOKEN_RE = re.compile(
    r"""
    (?P<ws>\s+)
  | (?P<comment>//[^\n]*|/\*.*?\*/|\#[^\n]*)
  | (?P<str>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)
  | (?P<num>\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)
  | (?P<ident>[A-Za-z_$][A-Za-z0-9_$]*)
  | (?P<op>===|!==|=>|==|!=|<=|>=|&&|\|\||\?\?|\?\.|::|->|\+\+|--|[^\s])
    """,
    re.VERBOSE | re.DOTALL,
)


def tokenize(line: str, lang: str) -> list[tuple[str, str, int, int]]:
    """Tokens as (kind, text, start, end); '#' is only a comment in hash-comment languages."""
    out = []
    pos = 0
    hash_comments = lang in {"python", "ruby", "shell"}
    while pos < len(line):
        m = TOKEN_RE.match(line, pos)
        if not m:
            out.append(("op", line[pos], pos, pos + 1))
            pos += 1
            continue
        kind = m.lastgroup
        text = m.group(0)
        if kind == "comment" and text.startswith("#") and not hash_comments:
            out.append(("op", "#", pos, pos + 1))
            pos += 1
            continue
        out.append((kind, text, m.start(), m.end()))
        pos = m.end()
    return out


def strip_strings_and_comments(text: str, lang: str) -> str:
    """Blank out string/comment contents (keeping newlines) so braces can be counted."""
    out = []
    i, n = 0, len(text)
    hash_comments = lang in {"python", "ruby", "shell"}
    while i < n:
        c = text[i]
        nxt = text[i + 1] if i + 1 < n else ""
        if c == "/" and nxt == "/" or (hash_comments and c == "#"):
            j = text.find("\n", i)
            j = n if j == -1 else j
            out.append(" " * (j - i))
            i = j
        elif c == "/" and nxt == "*":
            j = text.find("*/", i + 2)
            j = n if j == -1 else j + 2
            out.append("".join("\n" if ch == "\n" else " " for ch in text[i:j]))
            i = j
        elif c in "\"'`":
            quote = c
            j = i + 1
            while j < n and text[j] != quote:
                if text[j] == "\\":
                    j += 1
                elif text[j] == "\n" and quote != "`":
                    break
                j += 1
            j = min(j + 1, n)
            out.append(quote + "".join("\n" if ch == "\n" else " " for ch in text[i + 1:j - 1]) + (quote if j - 1 > i else ""))
            i = j
        else:
            out.append(c)
            i += 1
    return "".join(out)


# --------------------------------------------------------------------------
# Symbol index
# --------------------------------------------------------------------------

@dataclass
class Symbol:
    name: str
    kind: str
    file: str
    line: int
    end: int
    signature: str
    lang: str
    calls: list[str] = field(default_factory=list)
    contracts: list[str] = field(default_factory=list)

    @property
    def uid(self) -> str:
        return f"{self.file}:{self.line}:{self.name}"


JS_DEF_PATTERNS = [
    ("function", re.compile(r"^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*[(<]")),
    ("function", re.compile(r"^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s+)?(?:function\b[^(]*\(|\([^)]*\)\s*(?::[^=]+)?=>|[A-Za-z_$][\w$]*\s*=>)")),
    ("class", re.compile(r"^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)")),
    ("interface", re.compile(r"^\s*(?:export\s+)?interface\s+([A-Za-z_$][\w$]*)")),
    ("type", re.compile(r"^\s*(?:export\s+)?type\s+([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*=")),
    ("method", re.compile(r"^\s+(?:static\s+)?(?:async\s+)?(?:get\s+|set\s+)?\*?\s*(#?[A-Za-z_$][\w$]*)\s*\([^;]*\)\s*(?::\s*[^{]+)?\{\s*$")),
]
OTHER_DEF_PATTERNS = {
    "rust": [
        ("function", re.compile(r"^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:unsafe\s+)?fn\s+([A-Za-z_]\w*)")),
        ("type", re.compile(r"^\s*(?:pub\s+)?(?:struct|enum|trait|union)\s+([A-Za-z_]\w*)")),
    ],
    "go": [
        ("function", re.compile(r"^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)\s*[(\[]")),
        ("type", re.compile(r"^type\s+([A-Za-z_]\w*)\s+(?:struct|interface)")),
    ],
    "dart": [
        ("class", re.compile(r"^\s*(?:abstract\s+)?class\s+([A-Za-z_]\w*)")),
        ("function", re.compile(r"^\s*(?:static\s+)?(?:Future<[^>]*>|void|int|double|bool|String|dynamic|[A-Z]\w*(?:<[^>]*>)?)\??\s+([a-z_]\w*)\s*\([^;]*\)\s*(?:async\s*)?\{")),
    ],
}
for _lang in ("java", "kotlin", "swift", "csharp", "c", "cpp", "php", "ruby", "shell"):
    OTHER_DEF_PATTERNS.setdefault(_lang, [
        ("class", re.compile(r"^\s*(?:public\s+|private\s+|final\s+|abstract\s+)*(?:class|struct|interface|protocol)\s+([A-Za-z_]\w*)")),
        ("function", re.compile(r"^\s*(?:def|func|fun|function)\s+([A-Za-z_]\w*[!?]?)")),
    ])

IMPORT_RE = re.compile(r"""(?:import\s[^'"]*?from\s*|import\s*\(\s*|require\s*\(\s*|export\s[^'"]*?from\s*)['"]([^'"]+)['"]""")
CALL_RE = re.compile(r"(?<![\w$.])([A-Za-z_$][\w$]*)\s*\(|\.\s*([A-Za-z_$][\w$]*)\s*\(")


def _brace_end(clean_lines: list[str], start: int) -> int:
    """Index of the line closing the definition body opened at or after `start`.

    Braces inside the parameter list (destructuring, default `{}`) are ignored:
    the body is the first `{` seen at parenthesis depth zero.
    """
    depth = 0
    paren = 0
    opened = False
    for idx in range(start, len(clean_lines)):
        line = clean_lines[idx]
        for ch in line:
            if ch == "(":
                paren += 1
            elif ch == ")":
                paren = max(0, paren - 1)
            elif ch == "{":
                if opened or paren == 0:
                    depth += 1
                    opened = True
            elif ch == "}" and opened:
                depth -= 1
                if depth <= 0:
                    return idx
        if not opened and paren == 0 and line.rstrip().endswith((";", ",")):
            return idx
        if not opened and idx > start + 6:
            return start
    return len(clean_lines) - 1 if opened else start


CONTRACT_LINE_RE = re.compile(r"^\s*(?:/\*\*?|\*+|#+|//+|\"\"\")?\s*(@(?:requires|ensures|invariant|throws|param)\b.*?)\s*(?:\*/)?\s*$")


def contract_lines(text: str) -> list[str]:
    """Contracts are lines that START with the tag; prose that mentions one is not a contract."""
    out = []
    for line in text.splitlines():
        m = CONTRACT_LINE_RE.match(line)
        if m:
            out.append(m.group(1).strip())
    return out


def _contracts_above(lines: list[str], line_idx: int) -> list[str]:
    block = []
    j = line_idx - 1
    while j >= 0 and j >= line_idx - 30:
        stripped = lines[j].strip()
        if not stripped:
            if block:
                break
            j -= 1
            continue
        if not (stripped.startswith(("*", "/*", "//", "#", "///")) or stripped.endswith("*/")):
            break
        block.append(lines[j])
        j -= 1
    return contract_lines("\n".join(reversed(block)))


def _calls_in(text: str) -> list[str]:
    names = set()
    for m in CALL_RE.finditer(text):
        name = m.group(1) or m.group(2)
        if name and name not in ALL_KEYWORDS and len(name) > 1:
            names.add(name)
    return sorted(names)


def index_python(path: Path, rel: str, text: str) -> tuple[list[Symbol], list[str]]:
    try:
        tree = ast.parse(text)
    except SyntaxError:
        return index_generic(path, rel, text, "python")
    lines = text.splitlines()
    symbols: list[Symbol] = []
    imports: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            imports.extend(a.name for a in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            imports.append(("." * node.level) + node.module)
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            kind = "class" if isinstance(node, ast.ClassDef) else "function"
            start = node.lineno
            end = getattr(node, "end_lineno", start) or start
            header = lines[start - 1].strip() if start - 1 < len(lines) else node.name
            calls = set()
            for sub in ast.walk(node):
                if isinstance(sub, ast.Call):
                    fn = sub.func
                    if isinstance(fn, ast.Name):
                        calls.add(fn.id)
                    elif isinstance(fn, ast.Attribute):
                        calls.add(fn.attr)
            contracts = contract_lines(ast.get_docstring(node) or "")
            contracts += _contracts_above(lines, start - 1)
            symbols.append(Symbol(node.name, kind, rel, start, end, header[:200], "python",
                                  sorted(c for c in calls if c not in PY_KEYWORDS), contracts))
    return symbols, imports


def index_generic(path: Path, rel: str, text: str, lang: str) -> tuple[list[Symbol], list[str]]:
    lines = text.splitlines()
    clean = strip_strings_and_comments(text, lang).splitlines()
    while len(clean) < len(lines):
        clean.append("")
    patterns = JS_DEF_PATTERNS if lang in {"js", "ts"} else OTHER_DEF_PATTERNS.get(lang, [])
    symbols: list[Symbol] = []
    for idx, raw in enumerate(lines):
        if len(raw) > 400:
            continue
        probe = clean[idx] if lang not in {"js", "ts"} else raw
        for kind, pat in patterns:
            m = pat.match(probe)
            if not m:
                continue
            name = m.group(1)
            if name in ALL_KEYWORDS:
                break
            end = _brace_end(clean, idx)
            body = "\n".join(clean[idx:end + 1])
            signature = raw.strip()
            if signature.endswith("{"):
                signature = signature[:-1].rstrip() + " {…}"
            symbols.append(Symbol(name, kind, rel, idx + 1, end + 1, signature[:200], lang,
                                  [c for c in _calls_in(body) if c != name],
                                  _contracts_above(lines, idx)))
            break
    imports = IMPORT_RE.findall(text)
    if lang == "rust":
        imports += re.findall(r"^\s*use\s+([\w:]+)", text, re.M)
    elif lang == "go":
        imports += re.findall(r'^\s*"([\w./-]+)"', text, re.M)
    return symbols, imports


def index_file(path: Path) -> dict:
    rel = str(path.relative_to(REPO_ROOT))
    lang = language_of(path) or "text"
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return {"symbols": [], "imports": []}
    if len(text) > 600_000:  # generated bundles: skip bodies, keep nothing
        return {"symbols": [], "imports": []}
    if lang == "python":
        syms, imports = index_python(path, rel, text)
    else:
        syms, imports = index_generic(path, rel, text, lang)
    return {"symbols": [asdict(s) for s in syms], "imports": sorted(set(imports))}


def build_index(root: Path = REPO_ROOT, verbose: bool = False) -> dict:
    cache_path = CACHE_DIR / "index.json"
    cache = read_json(cache_path, {}) or {}
    if cache.get("version") != INDEX_VERSION or cache.get("root") != str(root):
        cache = {"version": INDEX_VERSION, "root": str(root), "files": {}}
    files = cache["files"]
    seen = set()
    changed = 0
    for path in tracked_code_files(root):
        rel = str(path.relative_to(root))
        seen.add(rel)
        try:
            st = path.stat()
        except OSError:
            continue
        stamp = f"{st.st_mtime_ns}:{st.st_size}"
        entry = files.get(rel)
        if entry and entry.get("stamp") == stamp:
            continue
        data = index_file(path)
        data["stamp"] = stamp
        files[rel] = data
        changed += 1
    for rel in list(files):
        if rel not in seen:
            del files[rel]
            changed += 1
    if changed:
        write_json(cache_path, cache)
    if verbose:
        sys.stderr.write(f"[nous] indexed {len(files)} files ({changed} refreshed)\n")
    return cache


def load_symbols(index: dict) -> list[Symbol]:
    out = []
    for data in index["files"].values():
        for s in data["symbols"]:
            out.append(Symbol(**s))
    return out


# --------------------------------------------------------------------------
# Causal cone
# --------------------------------------------------------------------------

def prompt_terms(prompt: str) -> tuple[set[str], set[str], set[str]]:
    """(raw identifiers, lowercase concept parts, mentioned paths)."""
    paths = set(re.findall(r"[\w./-]+\.(?:py|mjs|cjs|js|jsx|ts|tsx|rs|go|dart|java|kt|rb|php|cs|swift)\b", prompt))
    path_words = {w for p in paths for w in IDENT_RE.findall(p)}
    idents = {w for w in IDENT_RE.findall(prompt)
              if len(w) >= 4 and w not in path_words and w.lower() not in STOPWORDS}
    parts = set()
    for w in idents:
        for p in split_identifier(w):
            if len(p) >= 3 and p not in STOPWORDS:
                parts.add(p)
    return idents, parts, paths


def score_symbol(sym: Symbol, idents: set[str], parts: set[str], paths: set[str],
                 idf: dict[str, float] | None = None, wants_tests: bool = False) -> float:
    """Relevance of one symbol. Concept parts are IDF-weighted so that a rare
    word ("wallbreaker") outranks a ubiquitous one ("plan", "model")."""
    idf = idf or {}
    score = 0.0
    if sym.name in idents:
        score += 10.0
    in_path = any(sym.file.endswith(p) or p.endswith(sym.file) for p in paths)
    if in_path:
        score += 1.5
    name_parts = [p for p in split_identifier(sym.name) if len(p) >= 3]
    if name_parts:
        total = sum(idf.get(p, 1.0) for p in name_parts)
        matched = sum(idf.get(p, 1.0) for p in name_parts if p in parts)
        hits = sum(1 for p in name_parts if p in parts)
        score += 1.5 * matched / total + 0.7 * matched + 0.8 * max(0, hits - 1)
    file_parts = set(split_identifier(Path(sym.file).stem))
    score += 0.45 * sum(idf.get(p, 1.0) for p in file_parts & parts)
    if sym.contracts:
        score += 0.3
    if in_path and score > 1.5:
        score += 1.5  # a concept match inside a file the prompt names is the strongest signal
    if sym.end - sym.line < 2 and sym.name not in idents:
        score -= 0.75  # one-line helpers rarely carry the logic a prompt is about
    is_test = sym.file.startswith("tests/") or ".test." in sym.file or "/tests/" in sym.file
    if is_test and not wants_tests:
        score -= 3.0
    return score


def compute_cone(prompt: str, budget: int = DEFAULT_BUDGET, symbols_arg: list[str] | None = None,
                 max_seeds: int = 6, index: dict | None = None) -> dict:
    t0 = time.perf_counter()
    index = index or build_index()
    symbols = load_symbols(index)
    idents, parts, paths = prompt_terms(prompt)
    if symbols_arg:
        idents |= set(symbols_arg)
        for s in symbols_arg:
            parts |= {p for p in split_identifier(s) if len(p) >= 3}
    by_name: dict[str, list[Symbol]] = {}
    for s in symbols:
        by_name.setdefault(s.name, []).append(s)
    callers: dict[str, list[Symbol]] = {}
    for s in symbols:
        for c in s.calls:
            if c in by_name:
                callers.setdefault(c, []).append(s)

    import math
    df: dict[str, int] = {}
    for s in symbols:
        for p in set(split_identifier(s.name)):
            df[p] = df.get(p, 0) + 1
    n_sym = max(1, len(symbols))
    idf = {p: math.log(1 + n_sym / c) for p, c in df.items()}
    wants_tests = bool(re.search(r"\btests?\b|\bspec\b", prompt, re.I))
    scored = sorted(((score_symbol(s, idents, parts, paths, idf, wants_tests), s) for s in symbols),
                    key=lambda t: (-t[0], t[1].file, t[1].line))
    seeds = [s for sc, s in scored[: max_seeds * 3] if sc >= 4.0][:max_seeds]
    seed_ids = {s.uid for s in seeds}

    def imports_of(file: str) -> list[str]:
        return index["files"].get(file, {}).get("imports", [])

    def related(a: Symbol, b: Symbol) -> bool:
        if a.lang != b.lang:
            return False
        if a.file == b.file:
            return True
        stem = Path(b.file).stem
        return any(stem in imp for imp in imports_of(a.file)) or any(Path(a.file).stem in imp for imp in imports_of(b.file))

    edges: list[tuple[str, str, str]] = []
    neighbours: list[tuple[float, Symbol, str]] = []
    for s in seeds:
        for c in s.calls:
            targets = by_name.get(c, [])
            preferred = [t for t in targets if related(s, t)] or \
                ([t for t in targets if t.lang == s.lang][:1] if len(targets) == 1 else [])
            for t in preferred[:2]:
                edges.append((s.name, t.name, "calls"))
                if t.uid not in seed_ids:
                    neighbours.append((2.0 if related(s, t) else 1.0, t, "callee"))
        distinctive = len(by_name.get(s.name, [])) == 1 and len(s.name) >= 8
        for caller in callers.get(s.name, [])[:40]:
            if caller.uid == s.uid or caller.lang != s.lang:
                continue
            if not (related(caller, s) or distinctive):
                continue
            edges.append((caller.name, s.name, "calls"))
            if caller.uid not in seed_ids:
                neighbours.append((1.5 if related(caller, s) else 0.8, caller, "caller"))

    header = f"# NOUS causal cone (budget {budget} tok) for: {prompt.strip()[:140]}"
    lines = [header]
    used = estimate_tokens(header)
    included: list[dict] = []

    def add(line: str) -> bool:
        nonlocal used
        cost = estimate_tokens(line) + 1
        if used + cost > budget:
            return False
        lines.append(line)
        used += cost
        return True

    for s in seeds:
        entry = f"SEED {s.kind} {s.signature} @ {s.file}:{s.line}-{s.end}"
        if not add(entry):
            break
        included.append({"uid": s.uid, "role": "seed"})
        for c in s.contracts[:4]:
            add(f"  LAW {c}")
    seen_edges = set()
    for a, b, rel in edges:
        key = (a, b)
        if key in seen_edges:
            continue
        seen_edges.add(key)
        if not add(f"EDGE {a} -> {b}"):
            break
    seen_nb = set()
    for _, t, role in sorted(neighbours, key=lambda x: -x[0]):
        if t.uid in seen_nb:
            continue
        seen_nb.add(t.uid)
        if not add(f"{role.upper()} {t.kind} {t.signature} @ {t.file}:{t.line}"):
            break
        included.append({"uid": t.uid, "role": role})
        for c in t.contracts[:2]:
            add(f"  LAW {c}")
    if not seeds:
        add("NO_SEED: no indexed symbol matched the prompt; cone is empty (answer from prompt alone).")

    text = "\n".join(lines)
    return {
        "format": "nous.cone.v1",
        "prompt": prompt,
        "budget": budget,
        "tokens": estimate_tokens(text),
        "seeds": [s.uid for s in seeds],
        "included": included,
        "edges": [list(e) for e in edges[:200]],
        "files": sorted({u["uid"].rsplit(":", 2)[0] for u in included}),
        "text": text,
        "elapsed_ms": round((time.perf_counter() - t0) * 1000, 1),
        "indexed_files": len(index["files"]),
        "edge_resolution": "name-based (python: ast; others: brace-depth lexer)",
    }


# --------------------------------------------------------------------------
# Reflexes: normalized structural rewrite rules
# --------------------------------------------------------------------------

def normalize_block(lines: list[str], lang: str) -> tuple[list[str], dict[str, str]]:
    """Alpha-rename free identifiers to $0..$n (property names and keywords stay literal)."""
    mapping: dict[str, str] = {}
    out = []
    for line in lines:
        toks = [t for t in tokenize(line, lang) if t[0] not in {"ws", "comment"}]
        norm = []
        prev = ""
        for kind, text, _, _ in toks:
            if kind == "ident" and text not in ALL_KEYWORDS and prev not in {".", "?."}:
                if text not in mapping:
                    mapping[text] = f"${len(mapping)}"
                norm.append(mapping[text])
            else:
                norm.append(text)
            prev = text
        out.append(" ".join(norm))
    return out, mapping


def block_hash(norm_lines: list[str]) -> str:
    return merkle_root(sha256_hex(l) for l in norm_lines)


def template_after(after_lines: list[str], mapping: dict[str, str], lang: str, base_indent: int) -> list[dict]:
    """Encode the replacement as text with {"$n"} placeholders, preserving spacing."""
    out = []
    for line in after_lines:
        indent = len(line) - len(line.lstrip(" \t"))
        body = line.lstrip(" \t")
        pieces = []
        prev = ""
        for kind, text, _, _ in tokenize(body, lang):
            if kind == "ident" and text in mapping and prev not in {".", "?."}:
                pieces.append("\u27e6" + mapping[text] + "\u27e7")
            else:
                pieces.append(text)
            if kind not in {"ws", "comment"}:
                prev = text
        out.append({"indent": indent - base_indent, "text": "".join(pieces)})
    return out


def load_reflexes() -> list[dict]:
    rules = []
    if REFLEX_DIR.is_dir():
        for p in sorted(REFLEX_DIR.glob("*.json")):
            r = read_json(p)
            if isinstance(r, dict) and r.get("before_norm"):
                rules.append(r)
    return rules


def find_matches(path: Path, rules: list[dict]) -> list[dict]:
    lang = language_of(path)
    if not lang or not rules:
        return []
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except (OSError, UnicodeDecodeError):
        return []
    by_len: dict[int, list[dict]] = {}
    for r in rules:
        if r.get("lang") == lang:
            by_len.setdefault(len(r["before_norm"]), []).append(r)
    matches = []
    for n, group in by_len.items():
        wanted = {r["before_hash"]: r for r in group}
        for i in range(0, len(lines) - n + 1):
            window = lines[i:i + n]
            if any(not w.strip() for w in window):
                continue
            norm, mapping = normalize_block(window, lang)
            h = block_hash(norm)
            rule = wanted.get(h)
            if rule and norm == rule["before_norm"]:
                matches.append({"rule": rule["id"], "file": str(path.relative_to(REPO_ROOT)),
                                "line": i + 1, "length": n, "mapping": {v: k for k, v in mapping.items()}})
    return sorted(matches, key=lambda m: m["line"])


def render_rewrite(rule: dict, inverse_map: dict[str, str], base_indent: str) -> list[str]:
    out = []
    for item in rule["after_template"]:
        text = item["text"]
        text = re.sub("\u27e6(\\$\\d+)\u27e7", lambda m: inverse_map.get(m.group(1), m.group(1)), text)
        pad = base_indent + (" " * max(item["indent"], 0))
        out.append(pad + text if text else "")
    return out


def apply_matches(path: Path, matches: list[dict], rules_by_id: dict[str, dict]) -> int:
    lines = path.read_text(encoding="utf-8").splitlines(keepends=False)
    trailing_newline = path.read_text(encoding="utf-8").endswith("\n")
    applied = 0
    last_end = -1
    plan = []
    for m in matches:
        start = m["line"] - 1
        if start <= last_end:
            continue  # overlapping match: first wins, deterministic
        plan.append(m)
        last_end = start + m["length"] - 1
    for m in reversed(plan):
        start = m["line"] - 1
        base = lines[start][: len(lines[start]) - len(lines[start].lstrip(" \t"))]
        new = render_rewrite(rules_by_id[m["rule"]], m["mapping"], base)
        lines[start:start + m["length"]] = new
        applied += 1
    path.write_text("\n".join(lines) + ("\n" if trailing_newline else ""), encoding="utf-8")
    return applied


def cmd_replay(args: argparse.Namespace) -> int:
    t0 = time.perf_counter()
    payload = parse_hook_payload(read_stdin_text()) if not args.files else {}
    rules = load_reflexes()
    targets: list[Path] = []
    for f in args.files or []:
        p = (REPO_ROOT / f).resolve() if not os.path.isabs(f) else Path(f)
        if p.is_file():
            targets.append(p)
    if not targets:
        prompt = payload.get("prompt", "")
        _, _, paths = prompt_terms(prompt)
        for p in paths:
            cand = (REPO_ROOT / p)
            if cand.is_file():
                targets.append(cand.resolve())
        if args.changed:
            for name in git(["diff", "--name-only", "HEAD"]).splitlines():
                cand = REPO_ROOT / name
                if cand.is_file() and language_of(cand):
                    targets.append(cand)
    all_matches = []
    for t in dict.fromkeys(targets):
        all_matches.extend(find_matches(t, rules))
    applied = 0
    if args.apply and all_matches:
        by_id = {r["id"]: r for r in rules}
        by_file: dict[str, list[dict]] = {}
        for m in all_matches:
            by_file.setdefault(m["file"], []).append(m)
        for f, ms in by_file.items():
            applied += apply_matches(REPO_ROOT / f, ms, by_id)
        for r in rules:
            if any(m["rule"] == r["id"] for m in all_matches):
                r["replays"] = int(r.get("replays", 0)) + 1
                write_json(REFLEX_DIR / f"{r['id']}.json", r)
    elapsed = round((time.perf_counter() - t0) * 1000, 2)
    result = {"format": "nous.replay.v1", "rules": len(rules), "files": len(set(targets)),
              "matches": all_matches, "applied": applied, "elapsed_ms": elapsed, "model_tokens": 0}
    if args.json:
        emit(result, True)
    elif all_matches:
        lines = [f"[NOUS L0 REFLEX] {len(all_matches)} zero-token reflex match(es) in {elapsed}ms:"]
        for m in all_matches[:10]:
            lines.append(f"  {m['rule']} @ {m['file']}:{m['line']} (+{m['length']} lines)"
                         + (" APPLIED" if applied else " -> python3 .nous/causal_kernel.py replay --apply " + m['file']))
        emit("\n".join(lines), False)
    # Silence on no match keeps the prompt context clean.
    return 0


# --------------------------------------------------------------------------
# Distiller + holographic seed
# --------------------------------------------------------------------------

HUNK_RE = re.compile(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@")


def parse_replacement_hunks(diff: str) -> list[dict]:
    hunks = []
    current_file = None
    cur = None
    for line in diff.splitlines():
        if line.startswith("+++ "):
            current_file = line[6:] if line.startswith("+++ b/") else None
            continue
        if line.startswith("--- "):
            continue
        m = HUNK_RE.match(line)
        if m:
            if cur:
                hunks.append(cur)
            cur = {"file": current_file, "old_start": int(m.group(1)), "new_start": int(m.group(3)),
                   "before": [], "after": []}
            continue
        if cur is None:
            continue
        if line.startswith("-"):
            cur["before"].append(line[1:])
        elif line.startswith("+"):
            cur["after"].append(line[1:])
    if cur:
        hunks.append(cur)
    return [h for h in hunks if h["file"]]


def _meaningful(lines: list[str], lang: str) -> bool:
    for l in lines:
        toks = [t for t in tokenize(l, lang) if t[0] not in {"ws", "comment"}]
        if toks:
            return True
    return False


def distill_rules(diff: str, source: str) -> tuple[list[dict], list[str]]:
    sys.path.insert(0, str(NOUS_DIR))
    from gauntlet import scan_text_for_laziness  # local import: avoids a cycle at load time
    created, skipped = [], []
    for h in parse_replacement_hunks(diff):
        lang = language_of(h["file"])
        before, after = h["before"], h["after"]
        if not lang or not before or not after:
            continue
        if len(before) > 12 or len(after) > 16:
            skipped.append(f"{h['file']}:{h['new_start']} too large to generalize")
            continue
        if not _meaningful(before, lang) or not _meaningful(after, lang):
            continue
        if any(not l.strip() for l in before):
            before = [l for l in before if l.strip()]
            if not before:
                continue
        findings = scan_text_for_laziness("\n".join(after), h["file"])
        if findings:
            skipped.append(f"{h['file']}:{h['new_start']} after-side fails anti-lazy ({findings[0]['rule']})")
            continue
        norm_before, mapping = normalize_block(before, lang)
        norm_after, _ = normalize_block(after, lang)
        if norm_before == norm_after:
            continue  # formatting- or comment-only change
        base_indent = min(len(l) - len(l.lstrip(" \t")) for l in before)
        bh = block_hash(norm_before)
        rid = "rx_" + sha256_hex(lang + "\n" + "\n".join(norm_before) + "\n=>\n" + "\n".join(norm_after))[:16]
        path = REFLEX_DIR / f"{rid}.json"
        existing = read_json(path)
        if existing:
            existing["observations"] = int(existing.get("observations", 1)) + 1
            existing.setdefault("sources", []).append(source)
            existing["sources"] = existing["sources"][-10:]
            write_json(path, existing)
            continue
        rule = {
            "id": rid, "lang": lang, "before_norm": norm_before, "before_hash": bh,
            "after_template": template_after(after, mapping, lang, base_indent),
            "placeholders": len(mapping), "observations": 1, "replays": 0,
            "sources": [source], "origin_file": h["file"], "verified": "anti-lazy-clean committed hunk",
        }
        write_json(path, rule)
        created.append(rule)
    return created, skipped


def repository_merkle_root() -> tuple[str, int]:
    leaves = []
    listing = git(["ls-files", "-s"])
    modified = set(git(["diff", "--name-only"]).splitlines())
    for row in listing.splitlines():
        meta, _, name = row.partition("\t")
        parts = meta.split()
        if len(parts) < 2:
            continue
        if name in modified:
            p = REPO_ROOT / name
            digest = sha256_hex(p.read_bytes()) if p.is_file() else sha256_hex(b"<deleted>")
        else:
            digest = sha256_hex(parts[1])
        leaves.append(sha256_hex(name + "\0" + digest))
    for name in git(["ls-files", "-o", "--exclude-standard"]).splitlines():
        p = REPO_ROOT / name
        if p.is_file() and p.stat().st_size < 5_000_000:
            leaves.append(sha256_hex(name + "\0" + sha256_hex(p.read_bytes())))
    return merkle_root(sorted(leaves)), len(leaves)


def write_lock(next_hint: str | None = None) -> dict:
    root, count = repository_merkle_root()
    inv = read_json(STATE_DIR / "invariants.json", []) or []
    inv_text = "; ".join(str(x) for x in inv)[:1200] or "NONE_DECLARED"
    radar = read_json(STATE_DIR / "radar.json", {}) or {}
    sieve = read_json(STATE_DIR / "sieve.json", {}) or {}
    quarantined = [h.get("id") for h in sieve.get("quarantined", [])]
    open_holes = [h["id"] for h in radar.get("holes", []) if h.get("id") not in set(sieve.get("sealed_ids", []))]
    if next_hint:
        nxt = next_hint
    elif quarantined:
        nxt = "GRANDMASTER:" + ",".join(map(str, quarantined[:8]))
    elif open_holes:
        nxt = "FILL:" + ",".join(open_holes[:8]) + f" route={radar.get('route', '?')}"
    else:
        nxt = "IDLE"
    head = git(["rev-parse", "--short", "HEAD"]).strip()
    content = (f"MERKLE_ROOT {root} head={head} files={count}\n"
               f"ACTIVE_INVARIANTS {inv_text}\n"
               f"NEXT_VECTOR {nxt[:600]}\n")
    (NOUS_DIR / "NOUS.lock").write_text(content, encoding="utf-8")
    return {"merkle_root": root, "files": count, "tokens": estimate_tokens(content), "lock": content}


def cmd_distill(args: argparse.Namespace) -> int:
    read_stdin_text()  # drain the Stop hook payload; it carries nothing we need
    state = read_json(STATE_DIR / "distill.json", {}) or {}
    head = git(["rev-parse", "HEAD"]).strip()
    rng = args.range
    if not rng:
        last = state.get("last_head")
        if last and last != head and git(["cat-file", "-t", last]).strip() == "commit" and \
                run(["git", "merge-base", "--is-ancestor", last, head]).returncode == 0:
            count = git(["rev-list", "--count", f"{last}..{head}"]).strip()
            rng = f"{last}..{head}" if count and int(count) <= 25 else f"{head}~1..{head}"
        elif last == head:
            rng = None
        else:
            rng = f"{head}~1..{head}" if git(["rev-parse", "--verify", "-q", f"{head}~1"]).strip() else None
    created, skipped = [], []
    if rng:
        diff = git(["diff", "-U0", "--no-color", rng, "--", "."], timeout=60)
        created, skipped = distill_rules(diff, rng)
    write_json(STATE_DIR / "distill.json", {"last_head": head, "last_range": rng, "created": [r["id"] for r in created]})
    lock = write_lock()
    result = {"format": "nous.distill.v1", "range": rng, "created": [r["id"] for r in created],
              "skipped": skipped[:20], "lock_tokens": lock["tokens"], "merkle_root": lock["merkle_root"]}
    if args.json:
        emit(result, True)
    elif not args.quiet:
        emit(f"[NOUS L9] {len(created)} reflex(es) distilled from {rng or 'nothing new'}; "
             f"NOUS.lock {lock['tokens']} tok root={lock['merkle_root'][:16]}", False)
    return 0


def cmd_slice(args: argparse.Namespace) -> int:
    payload = parse_hook_payload(read_stdin_text())
    prompt = " ".join(args.prompt) if args.prompt else payload.get("prompt", "")
    symbols = [s for s in (args.symbols or "").split(",") if s]
    cone = compute_cone(prompt, budget=args.budget, symbols_arg=symbols)
    if args.text:
        emit(cone["text"], False)
    else:
        emit(cone, True)
    return 0


def cmd_index(args: argparse.Namespace) -> int:
    t0 = time.perf_counter()
    idx = build_index(verbose=True)
    n_sym = sum(len(f["symbols"]) for f in idx["files"].values())
    emit({"files": len(idx["files"]), "symbols": n_sym,
          "elapsed_ms": round((time.perf_counter() - t0) * 1000, 1)}, True)
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("slice")
    s.add_argument("prompt", nargs="*")
    s.add_argument("--symbols", default="")
    s.add_argument("--budget", type=int, default=DEFAULT_BUDGET)
    s.add_argument("--text", action="store_true")
    s.set_defaults(fn=cmd_slice)
    r = sub.add_parser("replay")
    r.add_argument("files", nargs="*")
    r.add_argument("--apply", action="store_true")
    r.add_argument("--changed", action="store_true", help="also scan files changed vs HEAD")
    r.add_argument("--json", action="store_true")
    r.set_defaults(fn=cmd_replay)
    d = sub.add_parser("distill")
    d.add_argument("--range", default=None, help="git revision range, e.g. HEAD~3..HEAD")
    d.add_argument("--json", action="store_true")
    d.add_argument("--quiet", action="store_true")
    d.set_defaults(fn=cmd_distill)
    i = sub.add_parser("index")
    i.set_defaults(fn=cmd_index)
    args = ap.parse_args(argv)
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
