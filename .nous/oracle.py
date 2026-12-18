"""Typed decisions. CLI network access requires an explicit provider."""

import argparse
import itertools
import json
import os
import random
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from causal_kernel import HOME, RUN, clip, cone, load, root, save


def decisions(provider, state, qs):
    if provider == "offline" or not qs:
        return {}, "offline"
    router = provider == "openrouter"
    key = os.getenv("OPENROUTER_API_KEY" if router else "GEMINI_API_KEY")
    if not key:
        return {}, "offline:missing_key"
    url = (
        "https://openrouter.ai/api/v1/decisions"
        if router
        else "https://generativelanguage.googleapis.com/v1beta/decisions"
    )
    body = {
        "model": ("google/" if router else "") + "gemini-decision-2",
        "state" if router else "input": state,
        "questions": qs,
    }
    headers = {"Authorization": "Bearer " + key} if router else {"x-goog-api-key": key}
    headers["Content-Type"] = "application/json"
    try:
        request = urllib.request.Request(url, json.dumps(body).encode(), headers)
        with urllib.request.urlopen(request, timeout=25) as response:
            answers = json.load(response)["answers"]
        if set(answers) != set(qs):
            raise ValueError("incomplete")
        for k, v in answers.items():
            kind = qs[k]["type"]
            if v["type"] != kind or kind not in v:
                raise ValueError("wrong type")
            if kind == "noul":
                if not 0 <= v[kind] <= 1:
                    raise ValueError("probability")
                v.setdefault("confidence", max(v[kind], 1 - v[kind]))
            elif kind == "choice" and v[kind] not in qs[k]["criteria"]:
                raise ValueError("choice")
            elif kind == "score" and not 0 <= v[kind] < len(qs[k]["criteria"]):
                raise ValueError("score")
            if not 0 <= v["confidence"] <= 1:
                raise ValueError("confidence")
        return answers, provider
    except (OSError, KeyError, TypeError, ValueError, AttributeError) as exc:
        return {}, "offline:" + type(exc).__name__


def probes():
    axes = [
        "ordering",
        "bounds",
        "identity",
        "ownership",
        "allocation",
        "latency",
        "rollback",
        "typing",
        "precision",
        "authorization",
    ]
    faults = [
        "retry",
        "timeout",
        "overflow",
        "empty input",
        "reentry",
        "crash",
        "duplication",
        "cancellation",
        "stale read",
        "partial write",
    ]
    steps = [
        "parse",
        "validate",
        "plan",
        "allocate",
        "read",
        "compute",
        "merge",
        "persist",
        "publish",
        "recover",
    ]
    for i, (axis, fault, step) in enumerate(itertools.product(axes, faults, steps)):
        q = dict(
            type=("choice", "score", "noul")[i % 3],
            instructions=f"Is review needed for {axis} under {fault} at {step}?",
        )
        if i % 3 == 0:
            q["criteria"] = {"yes": "review", "no": "safe"}
        elif i % 3 == 1:
            q["criteria"] = ["safe", "uncertain", "review"]
        yield "p" + str(i), q


def radar(prompt, context, provider, turn):
    if not prompt.strip() or len(json.dumps(context)) >= 600:
        raise ValueError("empty prompt or oversized cone")
    qs = dict(probes())
    answers, source = decisions(provider, json.dumps([prompt, context]), qs)
    text = prompt.lower()
    risks = set(
        re.findall(
            r"concurr\w*|race|async|auth\w*|payment|distributed|lock.free|crypto\w*|parallel|unsafe",
            text,
        )
    )
    values = []
    for key, q in qs.items():
        if answers:
            values.append(answers[key]["confidence"])
        else:
            hits = len(set(q["instructions"].lower().split()) & set(text.split()))
            values.append(
                max(
                    0.1,
                    0.98
                    - 0.08 * bool(risks)
                    - 0.03 * hits
                    - 0.1 * (len(text) > 500)
                    - 0.09 * (len(text) < 8),
                )
            )
    deep = (
        min(values) < 0.93
        or bool(risks)
        or any(
            v.get("choice") == "yes" or v.get("score", 0) >= 1 or v.get("noul", 0) > 0.5
            for v in answers.values()
        )
    )
    cards = load(HOME / "vault_axioms.json")
    tags = {
        "C41": "distance graph geometry path",
        "C42": "local grow biology network",
        "C44": "topology cluster phase",
        "C28": "shock risk failure",
        "C46": "prove proof invariant math",
        "C45": "survival probability loss",
        "C27": "feedback control state",
        "C36": "trust secure auth input",
    }
    pool = (
        (["C41", "C42", "C44", "C28"] if turn % 2 else ["C46", "C45", "C27", "C36"])
        if deep
        else list(tags)
    )
    card = max(pool, key=lambda k: len(set(tags[k].split()) & set(text.split())))
    clauses = [x.strip() for x in re.split(r"[\n;]+|\bthen\b", prompt) if x.strip()]
    if not clauses:
        raise ValueError("no clauses")
    atoms = [
        dict(
            id="?" + f"A{i}",
            task=x,
            signature=f"atom_{i}(x: number): number",
            depends=["?" + f"A{i - 1}"] if i > 1 else [],
            lines=10,
        )
        for i, x in enumerate(clauses, 1)
    ]
    if deep:
        # Compact architecture packet for the executable revision-order domain.
        designs = [
            {"name": "ordered replay", "algorithm": "sort"},
            {"name": "join semilattice", "algorithm": "max"},
            {"name": "occupancy spectrum", "algorithm": "bitmap"},
        ]
        save(
            RUN / "architect.json",
            {
                "card": card,
                "designs": designs,
                "law": "(assert (= result (ite (> revA revB) valA valB)))",
                "kill": [[0, 2, 7], [1, 1, 9], [2, 1, 9]],
            },
        )
    return dict(
        source=source,
        probes=len(values),
        minimum=min(values),
        spread=max(values) - min(values),
        mode="SINGULARITY_DAG" if deep else "DIRECT",
        card=card,
        lens=cards[card],
        seed=clip(" ".join(prompt.split()), 120),
        atoms=atoms,
    )


def arena(designs, provider):
    if len(designs) != 3:
        raise ValueError("three designs required")
    # Each candidate supplies an executable reducer for repeated versioned writes.
    from gauntlet import reduce_events, schedule

    rng = random.Random(213)
    results = []
    qs = {}
    for i in range(600):
        events, expected = schedule(rng, i)
        budget = 1 + i % 12
        qs[f"u{i}"] = dict(
            type="choice",
            criteria={f"d{j}": d["name"] for j, d in enumerate(designs)},
            instructions=f"Best correct design for {events} within {budget} slots? Prefer simpler ties.",
        )
        results.append(
            [
                (value == expected, space <= budget, work)
                for value, space, work in (
                    reduce_events(d["algorithm"], events) for d in designs
                )
            ]
        )
    votes, source = decisions(provider, json.dumps(designs), qs)
    scores = []
    for i, col in enumerate(zip(*results)):
        scores.append(
            dict(
                name=designs[i]["name"],
                correct=sum(x[0] for x in col),
                fits=sum(x[1] for x in col),
                work=sum(x[2] for x in col),
                votes=sum(v["choice"] == f"d{i}" for v in votes.values()),
            )
        )
    winner = max(
        (s for s in scores if s["correct"] == 600),
        key=lambda s: (s["fits"], s["votes"], -s["work"]),
        default=None,
    )
    return dict(source=source, universes=len(results), scores=scores, winner=winner)


def chunks(lines):
    while len(lines) > 15:
        n = min(10, len(lines) - 8)
        yield lines[:n]
        lines = lines[n:]
    if lines:
        yield lines


def sieve(provider):
    from gauntlet import changes, violations

    report = load(RUN / "report.json", {})
    verified = (
        report.get("root") == root()
        and report.get("ok")
        and report.get("smt") == "unsat"
        and report.get("cases", 0) >= 250000
    )
    atoms = {}
    for path, added in changes().items():
        for _, group in itertools.groupby(enumerate(added), lambda x: x[1][0] - x[0]):
            for chunk in chunks([v for _, v in group]):
                atoms["a" + str(len(atoms))] = (
                    str(path),
                    chunk[0][0],
                    "\n".join(v for _, v in chunk),
                )
    qs = {
        k: dict(
            type="noul",
            instructions=f"Does {k} satisfy all supplied laws without omissions?",
        )
        for k in atoms
    }
    if provider != "offline" and len(qs) > 1000:
        raise ValueError("review fewer than 1001 hunks per online batch")
    answers, source = decisions(provider, json.dumps([report.get("laws"), atoms]), qs)
    bad = {str(p) for p, _, _ in violations(changes())}

    def grade(k):
        p, start, body = atoms[k]
        covered = (
            p in report.get("covered", [])
            and p not in bad
            and 8 <= len(body.splitlines()) <= 15
        )
        score = (
            answers[k]["noul"] if answers else (1.0 if verified and covered else 0.0)
        )
        if (
            verified
            and covered
            and score >= 0.995
            and answers.get(k, {}).get("confidence", 1) >= 0.995
        ):
            return None
        return clip(f"{k} {p}:{start} {body}", 149)

    with ThreadPoolExecutor(4) as pool:
        anomalies = [x for x in pool.map(grade, atoms) if x]
    save(RUN / "atoms.json", atoms)
    return dict(
        source=source, SEALED=len(atoms) - len(anomalies), astra_court=anomalies
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["radar", "arena", "sieve"])
    parser.add_argument("prompt", nargs="?")
    parser.add_argument(
        "--provider", choices=["offline", "google", "openrouter"], default="offline"
    )
    parser.add_argument("--turn", type=int, default=0)
    parser.add_argument("--hook", action="store_true")
    args = parser.parse_args()
    if args.mode == "radar":
        data = (
            json.load(sys.stdin)
            if args.prompt is None
            else dict(prompt=args.prompt, shadow=cone(args.prompt))
        )
        out = radar(
            data["prompt"],
            data["shadow"],
            args.provider,
            load(RUN / "turn.json", 0) if args.hook else args.turn,
        )
        save(RUN / "dag.json", out)
        if args.hook:
            if out["mode"] == "SINGULARITY_DAG":
                save(RUN / "turn.json", 1 - load(RUN / "turn.json", 0))
            out.pop("atoms")
            out["dag"] = ".nous/run/dag.json"
            out = dict(
                hookSpecificOutput=dict(
                    hookEventName="UserPromptSubmit", additionalContext=json.dumps(out)
                )
            )
    elif args.mode == "arena":
        designs = (
            load(Path(args.prompt)) if args.prompt else load(RUN / "architect.json", {})
        )
        if isinstance(designs, dict):
            designs = designs.get(
                "designs",
                [dict(name=x, algorithm=x) for x in ("sort", "max", "bitmap")],
            )
        out = arena(designs, args.provider)
    else:
        out = sieve(args.provider)
    print(json.dumps(out))
