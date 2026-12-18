#!/usr/bin/env python3
"""HYPER-NOUS oracle: Layer [1] radar, Layer [3] arena, Layer [7] sieve.

Engines, chosen per call and always reported in the output's `engine` field:

  gemini-decision-2       Live, when GEMINI_API_KEY is set and NOUS_ORACLE_OFFLINE
                          is not 1. Uses the Gemini Decisions API through
                          google-genai: `client.decisions.create(model=,
                          input=, questions=)` on api_version v1beta. The
                          shared context is the `input` prefix, evaluated
                          once per call; probes are packed into batches
                          (NOUS_ORACLE_BATCH, default 250) per call.
  openrouter:google/gemini-decision-2
                          Live, preferred when OPENROUTER_API_KEY is set (or
                          NOUS_ORACLE_PROVIDER=openrouter, for a key the
                          network proxy injects). Plain-stdlib HTTPS POST to
                          OpenRouter's Decisions endpoint
                          https://openrouter.ai/api/v1/decisions with
                          {model, state, questions}; no SDK needed.
  deterministic-fallback  Otherwise. Every probe is answered by a feature
                          detector over the causal cone / diff text, with a
                          calibrated confidence from evidence margin.

The fallback is a structured heuristic: its probes are deterministic feature
checks, not independent model judgements, and its confidences are calibrated
to evidence strength rather than learned from outcomes. A failing live call
never crashes the pipeline; it falls back and records why.

Probe kinds mirror the Decisions API question types: `choice` (one label from
named criteria), `score` (graded against an ordered criteria list), and `noul`
(a true/false question answered with the probability of `true`). Every answer
carries a model confidence, which drives the 0.90 spread gate.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from nous_common import (  # noqa: E402
    REPO_ROOT, STATE_DIR, emit, estimate_tokens, git, language_of,
    parse_hook_payload, read_json, read_stdin_text, write_json,
)

MODEL = os.environ.get("NOUS_ORACLE_MODEL", "gemini-decision-2")
OPENROUTER_MODEL = os.environ.get("NOUS_OPENROUTER_MODEL", "google/gemini-decision-2")
OPENROUTER_URL = os.environ.get("NOUS_OPENROUTER_URL", "https://openrouter.ai/api/v1/decisions")
# A placeholder bearer is sent when the real key is a network secret the proxy injects.
OPENROUTER_PLACEHOLDER_KEY = "sk-or-proxy-injected"
GATE = 0.90
SEAL = 0.992
QUARANTINE_TOKENS = 220

# --------------------------------------------------------------------------
# Feature detectors (shared by every probe family)
# --------------------------------------------------------------------------

FEATURES: dict[str, list[str]] = {
    "concurrency": [r"\bPromise\.(all|race|any|allSettled)\b", r"\basync\b", r"\bawait\b", r"\bsetTimeout\b",
                    r"\bsetInterval\b", r"\bWorker\b", r"\bthreading\b", r"\basyncio\b", r"\bmutex\b|\block\b",
                    r"\bqueue\b", r"\bconcurren", r"\brace\b", r"\bparallel\b", r"\bgoroutine|\bgo\s+func", r"\bspawn\b"],
    "shared_state": [r"\bthis\.\w+\s*=", r"\bglobal\b", r"\bglobalThis\b", r"\bstatic\s+\w+\s*=", r"\.push\(",
                     r"\.splice\(", r"\bdelete\s+\w", r"\bcache\b", r"\bsingleton\b", r"\bnonlocal\b", r"\bMap\(\)"],
    "io": [r"\bfetch\(", r"\breadFile|writeFile|appendFile", r"\bopen\(", r"\bhttp", r"\bsocket\b", r"\bdb\b|\bsql\b|query\(",
           r"\bpostgres|\bpg\b|\bneon\b", r"\bfs\.", r"\brequest\("],
    "auth_security": [r"\bauth", r"\btoken\b", r"\bsecret", r"\bpassword", r"\bcrypto\b|\bhmac\b|\bsign(ature)?\b",
                      r"\bsession\b", r"\bcookie\b", r"\bpermission", r"\bcredential", r"\bapi[_-]?key", r"\bjwt\b",
                      r"\bconsent\b", r"\bsuppression\b"],
    "code_exec": [r"\beval\(", r"\bnew Function\(", r"\bchild_process\b", r"\bexec(Sync)?\(", r"\bspawn(Sync)?\(",
                  r"\bsubprocess\b", r"\bos\.system\b", r"\bvm\.run"],
    "money": [r"\bpayment", r"\binvoice", r"\brefund", r"\bcharge", r"\bpaypal|\bstripe", r"\bcurrency|\bcents?\b",
              r"\bledger\b", r"\bpayout", r"\bcleared\b"],
    "external_effect": [r"\bsend(Email|Message|Mail)?\(", r"\bdeploy", r"\bpublish", r"\bwebhook", r"\bsmtp\b|\bgmail\b",
                        r"\bpost\(", r"\bnotify"],
    "time": [r"\bDate\.now\(|\bnew Date\(", r"\btime\.time\(|\bdatetime\b", r"\btimezone|\btz\b", r"\bclock\b",
             r"\bttl\b|\bexpir", r"\btimestamp", r"\bschedule|\bcron\b"],
    "numeric_boundary": [r"\[\s*\w+\s*[-+]\s*1\s*\]", r"\blength\s*-\s*1\b", r"<=\s*\w+\.length", r"\bMath\.(floor|ceil|round)",
                         r"\bparseInt|\bparseFloat|\bNumber\(", r"%\s*\w", r"\boverflow|\bMAX_SAFE_INTEGER", r"/\s*\w+"],
    "error_handling": [r"\btry\b", r"\bcatch\b", r"\bexcept\b", r"\bthrow\b|\braise\b", r"\.catch\(", r"\bfinally\b"],
    "null_risk": [r"\?\.", r"\?\?", r"\bnull\b|\bNone\b|\bundefined\b", r"\.\w+\.\w+\.\w+", r"\[0\]"],
    "parsing": [r"JSON\.parse|json\.loads", r"\bparse\w*\(", r"\bsplit\(", r"\bregex|\bRegExp|re\.compile|new RegExp",
                r"\bdecode\(", r"\bschema\b"],
    "resource": [r"\bopen\(", r"\bconnect\(", r"\bstream\b", r"\bsetInterval\b", r"\baddEventListener\b|\.on\(",
                 r"\bbuffer\b", r"\bpool\b", r"\bsubscribe\b"],
    "idempotency": [r"\bidempoten", r"\bretry|\bretries\b", r"\bdedupe|\bdedup", r"\breplay\b", r"\bupsert\b",
                    r"\boccurrence", r"\bnonce\b"],
    "mutation_scope": [r"\b(let|var)\s+\w+", r"\+\+|--", r"\+=|-=|\*=", r"\.sort\(\)", r"\.reverse\(\)",
                       r"Object\.assign\(", r"\.fill\("],
    "recursion": [r"\brecurs", r"\bwalk\(|\bvisit\(", r"\bdepth\b"],
}
FEATURE_RE = {k: [re.compile(p, re.I) for p in v] for k, v in FEATURES.items()}

PROMPT_INTENT = {
    "refactor": r"\brefactor|rename|extract|clean ?up|simplif",
    "feature": r"\badd|implement|build|create|support|new\b",
    "bugfix": r"\bfix|bug|broken|fail|error|crash|regress|wrong",
    "perf": r"\bperf|fast|slow|latency|optimi[sz]e|memory",
    "security": r"\bsecur|vuln|auth|permission|inject|xss|csrf|secret",
    "concurrency": r"\brace|deadlock|concurren|parallel|lock|atomic",
    "data": r"\bmigrat|schema|database|sql|ledger|reconcil",
    "test": r"\btest|coverage|assert|spec\b",
}


def feature_vector(text: str) -> dict[str, dict]:
    out = {}
    for name, rxs in FEATURE_RE.items():
        hits = []
        for rx in rxs:
            n = len(rx.findall(text))
            if n:
                hits.append((rx.pattern, n))
        total = sum(n for _, n in hits)
        out[name] = {"distinct": len(hits), "total": total, "patterns": len(rxs)}
    return out


def complexity_metrics(text: str) -> dict:
    branches = len(re.findall(r"\b(if|elif|else if|case|while|for|catch|except)\b|\?[^?.:]|&&|\|\|", text))
    depth = max_depth = 0
    for ch in text:
        if ch in "{(":
            depth += 1
            max_depth = max(max_depth, depth)
        elif ch in "})":
            depth = max(0, depth - 1)
    lines = [l for l in text.splitlines() if l.strip()]
    return {"branches": branches, "nesting": max_depth, "lines": len(lines), "tokens": estimate_tokens(text)}


# --------------------------------------------------------------------------
# Calibrated deterministic answers
# --------------------------------------------------------------------------

def calibrated(evidence: float, prior: float = 0.5, n: float = 1.0) -> tuple[float, float]:
    """(probability of risk, confidence) from evidence in [0,1] seen n times.

    Absence of any signal in a non-empty cone is itself informative: it yields a
    confident "no". Partial signal yields probabilities near the decision line
    and therefore low confidence, which is what trips the proof-mode gate.
    """
    weight = 1 - math.exp(-1.2 * max(n, 0))
    p = prior * (1 - weight) + evidence * weight
    confidence = 0.5 + abs(p - 0.5)
    if evidence == 0.0 and n == 0:
        p, confidence = 0.03, 0.97
    return round(p, 4), round(min(confidence, 0.999), 4)


CORE_RISKS = ("concurrency", "shared_state", "auth_security", "code_exec", "money", "external_effect", "idempotency")


def answer_probe(probe: dict, ctx: dict) -> dict:
    """Deterministic answer. The prompt states intent, so prompt evidence dominates
    and the surrounding causal cone can only nudge the estimate; a family absent from both is a
    confident "no"."""
    fam = probe["family"]
    facet = probe["facet_weight"]
    if fam in PROMPT_INTENT:
        hits = ctx["intent"].get(fam, 0)
        p, c = calibrated(1.0 if hits else 0.0, 0.5, 2.0 if hits else 0.0)
    else:
        pf = ctx["prompt_features"][fam]
        cf = ctx["features"][fam]
        pe = min(1.0, pf["distinct"] / 2.0)
        ce = min(1.0, (cf["distinct"] / max(1, cf["patterns"])) * 2.5)
        # Cone-only signal is context, not intent: it may nudge p, never flip it.
        evidence = min(1.0, (0.6 + 0.4 * facet) * pe + 0.08 * ce)
        n = 2.0 * pf["total"] + 0.3 * facet * cf["total"]
        p, c = calibrated(evidence, 0.05, n)
    if probe["kind"] == "score":
        return {"id": probe["id"], "score": p, "confidence": c}
    if probe["kind"] == "noul":
        return {"id": probe["id"], "noul": p, "confidence": c}
    opts = probe["options"]
    idx = min(len(opts) - 1, int(p * len(opts)))
    return {"id": probe["id"], "choice": opts[idx], "confidence": c}


# --------------------------------------------------------------------------
# Probe batteries
# --------------------------------------------------------------------------

RADAR_FACETS = [
    ("present in the changed region", 1.0), ("on a hot path", 0.8), ("crossing a module boundary", 0.7),
    ("under retry", 0.6), ("under partial failure", 0.9), ("with adversarial input", 0.9),
    ("at first run / cold start", 0.5), ("after a restart / replay", 0.7), ("under load", 0.6),
    ("across a process boundary", 0.6), ("during shutdown", 0.4), ("with stale cache", 0.6),
    ("with clock skew", 0.5), ("with empty input", 0.8), ("with maximal input", 0.7),
    ("with concurrent callers", 0.9), ("in error paths", 0.8), ("in config defaults", 0.4),
    ("in serialization", 0.6), ("in a migration", 0.5),
]


def radar_probes(task: str) -> list[dict]:
    families = list(FEATURES) + list(PROMPT_INTENT)
    probes = []
    kinds = ("noul", "score", "choice")
    i = 0
    target = 1000
    while len(probes) < target:
        fam = families[i % len(families)]
        facet, weight = RADAR_FACETS[(i // len(families)) % len(RADAR_FACETS)]
        kind = kinds[(i // (len(families) * len(RADAR_FACETS))) % len(kinds)]
        probe = {"id": f"R{len(probes) + 1:04d}", "family": fam, "facet": facet, "facet_weight": weight,
                 "kind": kind,
                 "question": f"Is {fam.replace('_', ' ')} risk {facet} for this task? Task: {task[:160]}"}
        if kind == "choice":
            probe["options"] = ["none", "low", "medium", "high"]
        probes.append(probe)
        i += 1
    return probes


FAILURE_UNIVERSES = [
    ("deadlock", ["lock-free", "single-writer", "actor", "event-sourc", "immutable", "no shared", "message passing", "lock ordering", "timeout"]),
    ("race_condition", ["atomic", "compare-and-swap", "cas", "single-writer", "serializ", "transaction", "immutable", "actor", "version"]),
    ("null_cascade", ["option", "maybe", "validat", "schema", "non-null", "guard", "total function", "refin", "parse, don't validate"]),
    ("partial_write", ["transaction", "atomic", "journal", "write-ahead", "wal", "idempot", "two-phase", "rename", "event-sourc", "append-only"]),
    ("clock_skew", ["monotonic", "logical clock", "lamport", "vector clock", "hybrid logical", "server time", "lease", "no wall clock"]),
    ("memory_leak", ["bounded", "ttl", "evict", "weak", "lru", "backpressure", "stream", "pool", "dispose", "finaliz"]),
    ("byzantine_input", ["validat", "schema", "signature", "quorum", "parse", "allowlist", "sanitiz", "type", "refin"]),
    ("retry_storm", ["backoff", "jitter", "circuit breaker", "idempot", "rate limit", "budget", "dedup"]),
    ("duplicate_delivery", ["idempot", "dedup", "exactly-once", "nonce", "occurrence", "upsert", "event-sourc"]),
    ("out_of_order", ["sequence", "version", "ordering", "event-sourc", "vector clock", "monotonic", "reorder buffer"]),
    ("crash_recovery", ["journal", "checkpoint", "replay", "event-sourc", "durable", "write-ahead", "state machine", "resum"]),
    ("resource_exhaustion", ["bounded", "quota", "backpressure", "limit", "pool", "budget", "stream", "timeout"]),
    ("overflow_boundary", ["bigint", "checked", "saturat", "range", "bound", "refin", "decimal", "invariant"]),
    ("illegal_state", ["state machine", "fsm", "typestate", "algebraic", "sum type", "tagged union", "unrepresentable", "exhaustive"]),
    ("auth_bypass", ["capabilit", "zero-trust", "authoriz", "least privilege", "deny by default", "signature", "policy"]),
    ("injection", ["parameteriz", "escape", "allowlist", "schema", "typed", "sanitiz", "prepared"]),
    ("silent_failure", ["typed error", "result type", "explicit error", "fail closed", "fail-closed", "exhaustive", "audit", "receipt"]),
    ("thundering_herd", ["jitter", "coalesc", "single-flight", "lease", "lock", "queue", "backoff"]),
    ("schema_drift", ["version", "schema", "migration", "contract", "compat", "validat"]),
    ("cascading_timeout", ["deadline", "timeout", "cancel", "circuit breaker", "bulkhead", "budget"]),
]
SEVERITIES = [0.2, 0.35, 0.5, 0.65, 0.8, 0.9, 1.0]
CONTEXTS = ["single node", "multi node", "mobile client", "cold start", "high load", "network partition",
            "operator error", "malicious caller", "upgrade in flight", "long-running", "replayed log",
            "empty dataset", "huge dataset", "flaky dependency", "slow disk", "low memory", "time jump",
            "duplicate events", "concurrent deploy", "rollback"]


def arena_universes() -> list[dict]:
    out = []
    for fi, (failure, _) in enumerate(FAILURE_UNIVERSES):
        for ci in range(20):
            ctx = CONTEXTS[ci]
            sev = SEVERITIES[(fi + ci) % len(SEVERITIES)]
            out.append({"id": f"U{len(out) + 1:03d}", "failure": failure, "context": ctx, "severity": sev})
    return out  # 20 failure classes x 20 contexts = 400 universes


def paradigm_defense(paradigm: dict, failure: str) -> float:
    text = " ".join(str(paradigm.get(k, "")) for k in ("name", "description", "mechanism", "invariants", "laws")).lower()
    mitigations = dict(FAILURE_UNIVERSES)[failure]
    hits = sum(1 for m in mitigations if m in text)
    return min(1.0, hits / 2.5)


# --------------------------------------------------------------------------
# Live engine
# --------------------------------------------------------------------------

CHOICE_RISK = {"none": 0.05, "low": 0.3, "medium": 0.6, "high": 0.9}
SCORE_LEVELS = ["no risk at all", "low risk", "moderate risk", "high risk", "near-certain defect"]


def answer_risk(a: dict) -> float:
    """Risk in [0, 1] from any normalized answer (score, noul or choice)."""
    for key in ("score", "noul"):
        if a.get(key) is not None:
            return float(a[key])
    return CHOICE_RISK.get(str(a.get("choice")).strip().lower(), 0.5)


def live_provider() -> str:
    """'openrouter', 'gemini' or 'offline', from NOUS_ORACLE_PROVIDER (auto by default)."""
    if os.environ.get("NOUS_ORACLE_OFFLINE") == "1":
        return "offline"
    choice = os.environ.get("NOUS_ORACLE_PROVIDER", "auto").strip().lower()
    if choice in ("openrouter", "gemini", "offline"):
        return choice
    if os.environ.get("OPENROUTER_API_KEY"):
        return "openrouter"
    if os.environ.get("GEMINI_API_KEY"):
        return "gemini"
    return "offline"


def engine_label() -> str:
    return f"openrouter:{OPENROUTER_MODEL}" if live_provider() == "openrouter" else MODEL


def live_available() -> tuple[bool, str]:
    if os.environ.get("NOUS_ORACLE_OFFLINE") == "1":
        return False, "NOUS_ORACLE_OFFLINE=1"
    provider = live_provider()
    if provider == "openrouter":
        return True, "ok"
    if provider == "offline":
        return False, "no OPENROUTER_API_KEY or GEMINI_API_KEY set"
    if not os.environ.get("GEMINI_API_KEY"):
        return False, "GEMINI_API_KEY not set"
    try:
        from google import genai  # noqa: F401
    except ImportError:
        return False, "google-genai not installed"
    return True, "ok"


def to_question(p: dict) -> dict:
    """One probe as a Decisions API question (TypedDict-shaped plain dict)."""
    if p["kind"] == "noul":
        return {"type": "noul", "instructions": p["question"],
                "criteria": {"true_description": p.get("true_description", "the risk is present for this task"),
                             "false_description": p.get("false_description", "the risk is absent or negligible for this task")}}
    if p["kind"] == "choice":
        labels = p.get("options") or list(CHOICE_RISK)
        return {"type": "choice", "instructions": p["question"],
                "criteria": {lab: f"{lab} risk" for lab in labels}}
    return {"type": "score", "instructions": p["question"], "criteria": list(SCORE_LEVELS)}


def _make_client():
    from google import genai
    return genai.Client(api_key=os.environ["GEMINI_API_KEY"], http_options={"api_version": "v1beta"})


def live_decide(context: str, probes: list[dict], client=None) -> tuple[list[dict] | None, str]:
    """Answer probes with gemini-decision-2 through the Decisions API.

    Returns (answers, note). answers is None when the live engine is unusable;
    the caller then uses the deterministic engine and records the note.
    """
    if client is None:
        ok, why = live_available()
        if not ok:
            return None, why
        if live_provider() == "openrouter":
            return openrouter_decide(context, probes)
        client = _make_client()
    decisions = getattr(client, "decisions", None)
    if decisions is None or not hasattr(decisions, "create"):
        return None, "installed google-genai has no client.decisions.create (Decisions API unavailable in this SDK)"
    batch = max(1, int(os.environ.get("NOUS_ORACLE_BATCH", "250")))
    answers: list[dict] = []
    calls = 0
    usage_in = 0
    for start in range(0, len(probes), batch):
        chunk = probes[start:start + batch]
        try:
            resp = decisions.create(model=MODEL, input=context or "(empty context)",
                                    questions={p["id"]: to_question(p) for p in chunk})
        except Exception as exc:  # any SDK/transport/quota error degrades to the offline engine
            return None, f"live decisions.create failed: {type(exc).__name__}: {str(exc)[:200]}"
        calls += 1
        parsed, why = _parse_decisions(resp, chunk)
        if parsed is None:
            return None, why
        answers.extend(parsed)
        usage = _field(resp, "usage")
        tok = _field(usage, "total_input_tokens") or _field(usage, "input_tokens") or 0
        usage_in += int(tok or 0)
    return answers, f"{len(answers)} live answers from {MODEL} in {calls} call(s); input tokens reported: {usage_in or 'n/a'}"


def to_openrouter_question(p: dict) -> dict:
    """A probe in OpenRouter's Decisions question shape (noul criteria use true/false keys)."""
    q = to_question(p)
    if q["type"] == "noul":
        c = q["criteria"]
        q["criteria"] = {"true": c["true_description"], "false": c["false_description"]}
    return q


def openrouter_decide(context: str, probes: list[dict], post=None) -> tuple[list[dict] | None, str]:
    """Answer probes with google/gemini-decision-2 through OpenRouter's Decisions endpoint.

    `post(url, headers, body_bytes, timeout) -> (status, body_text)` is injectable for tests;
    the default uses urllib through the environment's HTTPS proxy.
    """
    post = post or _http_post
    key = os.environ.get("OPENROUTER_API_KEY") or OPENROUTER_PLACEHOLDER_KEY
    headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json",
               "X-Title": "HYPER-NOUS oracle"}
    batch = max(1, int(os.environ.get("NOUS_ORACLE_BATCH", "250")))
    timeout = float(os.environ.get("NOUS_ORACLE_TIMEOUT", "45"))
    answers: list[dict] = []
    calls, tokens_in, cost = 0, 0, 0.0
    for start in range(0, len(probes), batch):
        chunk = probes[start:start + batch]
        body = {"model": OPENROUTER_MODEL, "state": context or "(empty context)",
                "questions": {p["id"]: to_openrouter_question(p) for p in chunk}}
        try:
            status, text = post(OPENROUTER_URL, headers, json.dumps(body).encode("utf-8"), timeout)
        except Exception as exc:  # transport failure degrades to the offline engine
            return None, f"openrouter POST failed: {type(exc).__name__}: {str(exc)[:200]}"
        calls += 1
        try:
            data = json.loads(text)
        except json.JSONDecodeError:
            return None, f"openrouter HTTP {status}: non-JSON body {text[:160]!r}"
        if status != 200 or "error" in data:
            err = data.get("error") if isinstance(data, dict) else None
            msg = (err or {}).get("message", text[:160]) if isinstance(err, dict) else text[:160]
            return None, f"openrouter HTTP {status}: {str(msg)[:200]}"
        parsed, why = _parse_decisions(data, chunk)
        if parsed is None:
            return None, why
        answers.extend(parsed)
        usage = data.get("usage") or {}
        tokens_in += int(usage.get("input_tokens") or 0)
        cost += float(usage.get("cost") or 0.0)
    return answers, (f"{len(answers)} live answers from openrouter:{OPENROUTER_MODEL} in {calls} call(s); "
                     f"input tokens {tokens_in}; cost reported {cost:.6f} credits")


def _http_post(url: str, headers: dict, body: bytes, timeout: float) -> tuple[int, str]:
    req = urllib.request.Request(url, data=body, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read().decode("utf-8", "replace")


def _field(obj, name):
    if obj is None:
        return None
    if isinstance(obj, dict):
        return obj.get(name)
    return getattr(obj, name, None)


def _parse_decisions(resp, chunk: list[dict]) -> tuple[list[dict] | None, str]:
    feedback = _field(resp, "prompt_feedback")
    if feedback is not None and _field(feedback, "block_reason"):
        return None, f"input blocked by prompt_feedback: {_field(feedback, 'block_reason')}"
    raw = _field(resp, "answers")
    if not isinstance(raw, dict):
        return None, "live response had no answers map"
    out = []
    for p in chunk:
        a = raw.get(p["id"])
        kind = _field(a, "type")
        conf = _field(a, "confidence")
        if a is None or kind in ("UNKNOWN", "refusal") or _field(a, "is_unknown"):
            # A missing or UNKNOWN answer carries zero confidence, which forces the
            # SINGULARITY route / quarantine downstream rather than a silent pass.
            out.append({"id": p["id"], "noul": 0.5, "confidence": 0.0, "unknown": True})
            continue
        entry = {"id": p["id"], "confidence": float(conf) if conf is not None else 0.0}
        if kind == "noul":
            entry["noul"] = float(_field(a, "noul"))
        elif kind == "choice":
            entry["choice"] = _field(a, "choice")
        elif kind == "score":
            # `score` is the expected bucket index on 0..N-1 (N = criteria levels); map to [0, 1].
            score = float(_field(a, "score"))
            legend = _field(a, "legend")
            levels = len(legend) if isinstance(legend, dict) and legend else len(SCORE_LEVELS)
            top = max(1, levels - 1)
            entry["score"] = min(1.0, max(0.0, score / top))
        else:
            return None, f"unrecognised answer type {kind!r} for {p['id']}"
        out.append(entry)
    return out, "ok"


CODE_TOKEN_RE = re.compile(
    r"`[^`]+`|\b[\w./-]+\.(?:py|mjs|cjs|js|ts|tsx|jsx|json|go|rs|rb|java|sql|sh|ya?ml|md)\b"
    r"|\b[a-z]+_[a-z0-9_]+\b|\b[a-z]+[A-Z][A-Za-z0-9]*\b|\w\(\)|=>|::")


def is_code_task(task: str, ctx: dict) -> bool:
    """True when the prompt shows coding intent or code-shaped text (paths, identifiers, backticks)."""
    return any(ctx.get("intent", {}).values()) or bool(CODE_TOKEN_RE.search(task))


def select_live_probes(probes: list[dict], offline: list[dict], limit: int) -> list[dict]:
    """The `limit` probes with the least offline confidence, at least one per family.

    Spending the paid calls where the free engine is least sure is where a live
    answer can change the route; confident offline answers are kept as they are.
    """
    if limit >= len(probes):
        return list(probes)
    conf = {a["id"]: float(a.get("confidence", 0.0)) for a in offline}
    order = sorted(probes, key=lambda p: (conf.get(p["id"], 0.0), p["id"]))
    chosen, seen_family = [], set()
    for p in order:
        if p["family"] not in seen_family:
            seen_family.add(p["family"])
            chosen.append(p)
    picked = {p["id"] for p in chosen}
    for p in order:
        if len(chosen) >= limit:
            break
        if p["id"] not in picked:
            picked.add(p["id"])
            chosen.append(p)
    return chosen[:max(limit, len(seen_family))]


def decide_all(context: str, probes: list[dict], ctx: dict, task: str = "") -> tuple[list[dict], str, str]:
    offline = [answer_probe(p, ctx) for p in probes]
    if live_provider() == "offline":
        _, why = live_available()
        return offline, "deterministic-fallback", why
    if os.environ.get("NOUS_ORACLE_LIVE_ALWAYS") != "1" and not is_code_task(task, ctx):
        return offline, "deterministic-fallback", "no coding intent in prompt; live call skipped ($0)"
    limit = max(1, int(os.environ.get("NOUS_ORACLE_LIVE_PROBES", "250")))
    chosen = select_live_probes(probes, offline, limit)
    answers, note = live_decide(context, chosen)
    if answers is None or len(answers) != len(chosen):
        if answers is not None:
            note = f"live returned {len(answers)}/{len(chosen)} answers; used deterministic engine"
        return offline, "deterministic-fallback", note
    live = {a["id"]: a for a in answers}
    merged = [live.get(a["id"], a) for a in offline]
    engine = engine_label() if len(chosen) == len(probes) else f"{engine_label()}+deterministic"
    return merged, engine, f"{note}; {len(probes) - len(chosen)} confident probes answered by the deterministic engine"


# --------------------------------------------------------------------------
# Layer [1] radar
# --------------------------------------------------------------------------

def _read_cone(raw: str) -> dict:
    raw = raw.strip()
    if not raw:
        return {"prompt": "", "text": "", "seeds": [], "edges": []}
    try:
        data = json.loads(raw)
    except ValueError:
        return {"prompt": raw, "text": raw, "seeds": [], "edges": []}
    if data.get("format") == "nous.cone.v1":
        return data
    if "prompt" in data:  # raw hook payload piped straight in
        return {"prompt": data["prompt"], "text": data["prompt"], "seeds": [], "edges": []}
    return {"prompt": json.dumps(data)[:2000], "text": "", "seeds": [], "edges": []}


def _seed_name(uid: str) -> str:
    return uid.rsplit(":", 1)[-1]


def decompose_holes(cone: dict, risk: dict[str, float]) -> list[dict]:
    """Typed program holes: one per seed symbol (12-20 line budget), DAG by call edges."""
    seeds = [_seed_name(u) for u in cone.get("seeds", [])]
    prompt = cone.get("prompt", "")
    holes = []
    if not seeds:
        clauses = [c.strip() for c in re.split(r"[.;\n]|\band then\b|\bthen\b", prompt) if len(c.strip()) > 8][:6]
        seeds = [re.sub(r"\W+", "_", c.lower())[:40].strip("_") or "task" for c in clauses] or ["task"]
    seeds = list(dict.fromkeys(seeds))
    edges = {(a, b) for a, b, *_ in cone.get("edges", [])}
    named = [s for s in seeds if re.search(rf"\b{re.escape(s)}\b", prompt)]
    if named:
        # The prompt names its targets: holes cover them and the seeds they call, nothing else.
        seeds = [s for s in seeds if s in named or any((n, s) in edges for n in named)]
    else:
        seeds = seeds[:3]
    hot = max(risk.values()) if risk else 0.0
    for i, name in enumerate(seeds):
        deps = [f"?H{j + 1}" for j, other in enumerate(seeds) if j != i and (name, other) in edges]
        holes.append({"id": f"?H{i + 1}", "target": name, "lines": [12, 20], "deps": deps,
                      "class": "SINGULARITY" if hot >= 0.5 else "ZERO_ENTROPY"})
    # Remove cycles deterministically: a hole may only depend on lower-numbered holes.
    for h in holes:
        idx = int(h["id"][2:])
        h["deps"] = [d for d in h["deps"] if int(d[2:]) < idx]
    return holes


def cmd_radar(args: argparse.Namespace) -> int:
    t0 = time.perf_counter()
    cone = _read_cone(read_stdin_text() if not args.task else json.dumps({"prompt": " ".join(args.task)}))
    task = cone.get("prompt", "")
    text = (cone.get("text") or "") + "\n" + task
    ctx = {
        "features": feature_vector(text),
        "metrics": complexity_metrics(cone.get("text") or task),
        "intent": {k: len(re.findall(v, task, re.I)) for k, v in PROMPT_INTENT.items()},
        "prompt_features": feature_vector(task),
    }
    probes = radar_probes(task)
    answers, engine, note = decide_all(text, probes, ctx, task)
    by_id = {a["id"]: a for a in answers}
    fam_conf: dict[str, list[float]] = {}
    fam_risk: dict[str, list[float]] = {}
    for p in probes:
        a = by_id.get(p["id"], {"confidence": 0.0})
        fam_conf.setdefault(p["family"], []).append(float(a.get("confidence", 0.0)))
        risk = answer_risk(a)
        fam_risk.setdefault(p["family"], []).append(float(risk))
    min_conf = min((min(v) for v in fam_conf.values()), default=0.0)
    low = sorted({p["family"] for p in probes if float(by_id.get(p["id"], {}).get("confidence", 0)) < GATE})
    risk_by_family = {k: round(sum(v) / len(v), 3) for k, v in fam_risk.items()}
    m = ctx["metrics"]
    hazards = sorted(k for k in CORE_RISKS if risk_by_family.get(k, 0) >= 0.5)
    singular = bool(low) or bool(hazards) or m["branches"] > 25 or m["nesting"] > 8
    route = "SINGULARITY_DAG" if singular else "ZERO_ENTROPY_HOLE"
    holes = decompose_holes(cone, risk_by_family)
    if route == "ZERO_ENTROPY_HOLE":
        for h in holes:
            h["class"] = "ZERO_ENTROPY"
    result = {
        "format": "nous.radar.v1", "engine": engine, "engine_note": note, "model_tokens_claude": 0,
        "probes": len(probes), "min_confidence": round(min_conf, 4), "gate": GATE,
        "low_confidence_families": low, "route": route,
        "top_risks": sorted(((k, v) for k, v in risk_by_family.items() if k not in PROMPT_INTENT),
                            key=lambda kv: -kv[1])[:6],
        "hazards": hazards,
        "intent": sorted(k for k, v in ctx["intent"].items() if v),
        "metrics": m, "holes": holes, "elapsed_ms": round((time.perf_counter() - t0) * 1000, 1),
        "prompt_sha": __import__("hashlib").sha256(task.encode()).hexdigest()[:16],
    }
    write_json(STATE_DIR / "radar.json", result)
    if args.json:
        emit(result, True)
    else:
        emit(render_radar(result, cone), False)
    return 0


def render_radar(r: dict, cone: dict) -> str:
    risks = ", ".join(f"{k}={v}" for k, v in r["top_risks"][:4])
    lines = [
        f"[NOUS L1 RADAR] engine={r['engine']} probes={r['probes']} min_conf={r['min_confidence']} route={r['route']}",
        f"  risks: {risks}",
    ]
    if r["hazards"]:
        lines.append(f"  hazards: {', '.join(r['hazards'])}")
    if r["low_confidence_families"]:
        lines.append(f"  confidence<{r['gate']} in: {', '.join(r['low_confidence_families'][:8])} -> proof mode (architect -> arena -> holes -> gauntlet)")
    else:
        lines.append("  all probes >= gate -> builder may collapse holes directly, then gauntlet")
    for h in r["holes"][:8]:
        dep = f" after {','.join(h['deps'])}" if h["deps"] else ""
        lines.append(f"  {h['id']} {h['target']} [{h['class']}] {h['lines'][0]}-{h['lines'][1]} lines{dep}")
    if cone.get("text"):
        lines.append(cone["text"])
    lines.append(f"  (engine note: {r['engine_note']})")
    return "\n".join(lines)


# --------------------------------------------------------------------------
# Layer [3] arena
# --------------------------------------------------------------------------

def parse_paradigms(raw: str) -> list[dict]:
    raw = raw.strip()
    try:
        data = json.loads(raw)
    except ValueError:
        data = None  # not JSON: fall through to the architect's P1:/P2:/P3: text form
    if isinstance(data, dict):
        data = data.get("paradigms", [])
    if isinstance(data, list):
        return [p if isinstance(p, dict) else {"name": str(p), "description": str(p)} for p in data]
    # Architect's terse text form: lines starting with P1:/P2:/P3: (or A)/B)/C)).
    out = []
    for line in raw.splitlines():
        m = re.match(r"^\s*(?:P\d|[A-C]\)|\d\.)\s*[:\-]?\s*(.+)$", line)
        if m:
            name, _, desc = m.group(1).partition("—")
            out.append({"name": name.strip()[:80], "description": m.group(1)})
    return out


def cmd_arena(args: argparse.Namespace) -> int:
    t0 = time.perf_counter()
    raw = Path(args.input).read_text(encoding="utf-8") if args.input else read_stdin_text()
    paradigms = parse_paradigms(raw)
    if len(paradigms) < 2:
        emit({"format": "nous.arena.v1", "error": "need >= 2 paradigms (JSON list or P1:/P2:/P3: lines)"}, True)
        return 1
    universes = arena_universes()
    probes = []
    for pi, p in enumerate(paradigms):
        for u in universes:
            probes.append({"id": f"A{pi + 1}-{u['id']}", "kind": "noul", "family": u["failure"], "facet_weight": u["severity"],
                           "true_description": "the paradigm keeps every invariant in this failure universe",
                           "false_description": "the paradigm deadlocks, corrupts state, leaks or otherwise fails here",
                           "question": f"Does paradigm '{p.get('name')}' survive {u['failure']} "
                                       f"(severity {u['severity']}) in context '{u['context']}'?",
                           "paradigm": pi, "universe": u})
    context = json.dumps(paradigms)[:20000]
    answers, note = live_decide(context, probes)
    engine = engine_label()
    if answers is None or len(answers) != len(probes):
        engine = "deterministic-fallback"
        answers = []
        for pr in probes:
            p = paradigms[pr["paradigm"]]
            u = pr["universe"]
            defense = paradigm_defense(p, u["failure"])
            survive = max(0.0, min(1.0, 1.0 - u["severity"] * (1.0 - defense)))
            answers.append({"id": pr["id"], "noul": round(survive, 4), "confidence": round(0.55 + 0.4 * abs(survive - 0.5) * 2, 4)})
    by_id = {a["id"]: a for a in answers}
    table = []
    for pi, p in enumerate(paradigms):
        scores = [answer_risk(by_id[f"A{pi + 1}-{u['id']}"]) for u in universes]  # noul = P(survives)
        per_fail: dict[str, list[float]] = {}
        for u, sc in zip(universes, scores):
            per_fail.setdefault(u["failure"], []).append(sc)
        worst = sorted(((k, sum(v) / len(v)) for k, v in per_fail.items()), key=lambda kv: kv[1])[:4]
        killed_in = sum(1 for sc in scores if sc < 0.5)
        table.append({"paradigm": p.get("name"), "survival": round(sum(scores) / len(scores), 4),
                      "worst_case": round(min(scores), 4), "killed_in": killed_in, "weakest": worst})
    # Lexicographic: fewest killing universes, then mean survival, then worst case.
    ranked = sorted(range(len(table)), key=lambda i: (table[i]["killed_in"], -table[i]["survival"], -table[i]["worst_case"]))
    winner = ranked[0]
    cutoff = table[winner]["killed_in"] * 1.5 + 20
    for i, row in enumerate(table):
        row["verdict"] = "WINNER" if i == winner else ("KILLED" if row["killed_in"] > cutoff else "DOMINATED")
    constraints = [f"MUST mitigate {k} (survival {v:.2f}); add: {', '.join(dict(FAILURE_UNIVERSES)[k][:3])}"
                   for k, v in table[winner]["weakest"] if v < 0.85]
    result = {"format": "nous.arena.v1", "engine": engine, "engine_note": note, "universes": len(universes),
              "probes": len(probes), "table": table, "winner": table[winner]["paradigm"],
              "tightened_constraints": constraints, "elapsed_ms": round((time.perf_counter() - t0) * 1000, 1)}
    write_json(STATE_DIR / "arena.json", result)
    inv = read_json(STATE_DIR / "invariants.json", []) or []
    for c in constraints:
        if c not in inv:
            inv.append(c)
    write_json(STATE_DIR / "invariants.json", inv[-40:])
    if args.json:
        emit(result, True)
    else:
        lines = [f"[NOUS L3 ARENA] engine={engine} universes={len(universes)} winner={result['winner']}"]
        for row in table:
            lines.append(f"  {row['verdict']:9} {row['paradigm']}: survival={row['survival']} worst={row['worst_case']} killed_in={row['killed_in']}/400")
        lines += [f"  {c}" for c in constraints]
        emit("\n".join(lines), False)
    return 0


# --------------------------------------------------------------------------
# Layer [7] sieve
# --------------------------------------------------------------------------

HUNK_HEADER = re.compile(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$")


def split_hunks(diff: str) -> list[dict]:
    hunks, cur, file = [], None, None
    for line in diff.splitlines():
        if line.startswith("+++ "):
            file = line[6:] if line.startswith("+++ b/") else None
            continue
        if line.startswith("--- ") or line.startswith("diff --git") or line.startswith("index "):
            continue
        m = HUNK_HEADER.match(line)
        if m:
            if cur:
                hunks.append(cur)
            cur = {"file": file, "new_start": int(m.group(3)), "context": m.group(5).strip(), "lines": []}
            continue
        if cur is not None and line[:1] in {"+", "-", " "}:
            cur["lines"].append(line)
    if cur:
        hunks.append(cur)
    out = []
    for i, h in enumerate(hunks):
        if not h["file"] or not language_of(h["file"]):
            continue
        h["id"] = f"S{i + 1:03d}"
        h["added"] = [l[1:] for l in h["lines"] if l.startswith("+")]
        out.append(h)
    return out


def hunk_confidence(h: dict, laws: list[str], gauntlet: dict) -> tuple[float, list[str]]:
    text = "\n".join(h["added"])
    reasons = []
    if not text.strip():
        return 1.0, ["deletion-only"]
    feats = feature_vector(text)
    metrics = complexity_metrics(text)
    risk = 0.0
    for name in ("concurrency", "shared_state", "auth_security", "code_exec", "money", "external_effect", "resource"):
        if feats[name]["total"]:
            risk += 0.004 * feats[name]["total"] + 0.002 * feats[name]["distinct"]
            reasons.append(f"{name}x{feats[name]['total']}")
    risk += 0.0004 * max(0, metrics["branches"] - 2) + 0.0003 * max(0, metrics["lines"] - 20)
    if metrics["lines"] > 20:
        reasons.append(f"hunk {metrics['lines']} lines > 20-line hole budget")
    law_words = {w.lower() for law in laws for w in re.findall(r"[A-Za-z_]{5,}", law)}
    touched = {w.lower() for w in re.findall(r"[A-Za-z_]{5,}", text)}
    overlap = law_words & touched
    if overlap:
        risk += 0.002 * min(len(overlap), 5)
        reasons.append("touches law terms: " + ",".join(sorted(overlap)[:4]))
    status = (gauntlet.get("files") or {}).get(h["file"])
    if status != "pass":
        risk += 0.5
        reasons.append(f"gauntlet status for file: {status or 'NOT RUN'}")
    return round(max(0.0, 1.0 - risk), 4), reasons


def compact_hunk(h: dict, budget: int = QUARANTINE_TOKENS) -> str:
    head = f"{h['file']}:{h['new_start']} {h['context'][:60]}"
    body = []
    for line in h["lines"]:
        if line.startswith(" "):
            continue
        candidate = "\n".join([head, *body, line])
        if estimate_tokens(candidate) > budget:
            body.append("…(truncated to stay within the quarantine budget)")
            break
        body.append(line)
    return "\n".join([head, *body])


def cmd_sieve(args: argparse.Namespace) -> int:
    t0 = time.perf_counter()
    if args.diff_file:
        diff = Path(args.diff_file).read_text(encoding="utf-8")
    else:
        diff = read_stdin_text() if args.stdin else git(["diff", "-U2", "--no-color", args.base, "--", "."])
    hunks = split_hunks(diff)
    laws = read_json(STATE_DIR / "invariants.json", []) or []
    if args.laws:
        laws += [l.strip() for l in Path(args.laws).read_text(encoding="utf-8").splitlines() if l.strip()]
    gauntlet = read_json(STATE_DIR / "gauntlet.json", {}) or {}
    probes = []
    offline = {}
    for h in hunks:
        conf, reasons = hunk_confidence(h, laws, gauntlet)
        offline[h["id"]] = (conf, reasons)
        probes.append({"id": h["id"], "kind": "noul", "family": "hunk", "facet_weight": 1.0,
                       "true_description": "the hunk satisfies every law and introduces no defect",
                       "false_description": "the hunk violates a law or introduces a defect",
                       "question": "Does this hunk satisfy every law: " + "; ".join(laws)[:600]
                                   + "\n" + compact_hunk(h, 400)})
    answers, note = live_decide("\n".join(laws)[:4000], probes) if probes else (None, "no hunks to judge")
    live = {a["id"]: a for a in answers} if answers and len(answers) == len(probes) else None
    engine = engine_label() if live else "deterministic-fallback"
    sealed, quarantined = [], []
    for h in hunks:
        conf, reasons = offline[h["id"]]
        if live:
            a = live[h["id"]]
            live_conf = min(answer_risk(a), float(a.get("confidence") or 0))  # P(satisfies), discounted by model confidence
            conf = min(conf, live_conf)
        gauntlet_ok = (gauntlet.get("files") or {}).get(h["file"]) == "pass"
        entry = {"id": h["id"], "file": h["file"], "line": h["new_start"], "confidence": conf, "reasons": reasons}
        if conf >= SEAL and gauntlet_ok:
            sealed.append(entry)
        else:
            entry["packet"] = compact_hunk(h)
            entry["packet_tokens"] = estimate_tokens(entry["packet"])
            entry["broken_laws"] = [l for l in laws if any(w.lower() in "\n".join(h["added"]).lower()
                                                           for w in re.findall(r"[A-Za-z_]{5,}", l))][:3]
            quarantined.append(entry)
    result = {"format": "nous.sieve.v1", "engine": engine, "engine_note": note, "hunks": len(hunks),
              "sealed": sealed, "sealed_ids": [s["id"] for s in sealed], "quarantined": quarantined,
              "seal_threshold": SEAL, "gauntlet_ran": bool(gauntlet),
              "elapsed_ms": round((time.perf_counter() - t0) * 1000, 1)}
    write_json(STATE_DIR / "sieve.json", result)
    if args.json:
        emit(result, True)
    else:
        lines = [f"[NOUS L7 SIEVE] engine={engine} hunks={len(hunks)} sealed={len(sealed)} quarantined={len(quarantined)}"]
        if not gauntlet:
            lines.append("  no gauntlet report yet: run python3 .nous/gauntlet.py first (nothing can seal without it)")
        for q in quarantined:
            lines.append(f"  -> @grandmaster {q['id']} conf={q['confidence']} {'; '.join(q['reasons'][:3])}")
            lines.append("     " + q["packet"].replace("\n", "\n     "))
        emit("\n".join(lines), False)
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("radar")
    r.add_argument("task", nargs="*")
    r.add_argument("--json", action="store_true")
    r.set_defaults(fn=cmd_radar)
    a = sub.add_parser("arena")
    a.add_argument("--input", help="paradigms file (JSON or P1:/P2:/P3: lines); default stdin")
    a.add_argument("--json", action="store_true")
    a.set_defaults(fn=cmd_arena)
    s = sub.add_parser("sieve")
    s.add_argument("--base", default="HEAD")
    s.add_argument("--diff-file")
    s.add_argument("--stdin", action="store_true", help="read a unified diff from stdin")
    s.add_argument("--laws", help="file with one formal law per line")
    s.add_argument("--json", action="store_true")
    s.set_defaults(fn=cmd_sieve)
    args = ap.parse_args(argv)
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
