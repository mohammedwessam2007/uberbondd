"""Count backend analyse() calls per move for an engine file (real Stockfish).
usage (from final-boss/): python tools/bench_calls.py engine/chimera.py"""
import sys, importlib.util, statistics, tempfile, os
path = sys.argv[1]
spec = importlib.util.spec_from_file_location("chim", path); C = importlib.util.module_from_spec(spec); sys.modules["chim"] = C; spec.loader.exec_module(C)
import chess, chess.engine
tmp = tempfile.mkdtemp()
eng = C.default_engine(); eng.options["MemoryFile"] = os.path.join(tmp, "m.json"); eng.options["ClipFile"] = ""
eng.start()
real = eng.proc.analyse; n = [0]; mpv = []
def counted(*a, **k):
    n[0] += 1; mpv.append(k.get("multipv")); kinds.append(("root" if a[0].epd()==ROOT[0] else ("tail-d8" if a[1].depth==8 else ("verify-time" if a[1].time else str(a[1]))))); return real(*a, **k)
eng.proc.analyse = counted
eng.rng.seed(7)
calls, srcs = [], []
kinds = []; ROOT = [None]
for fen in ["r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 12",
            "r2q1rk1/pp2bppp/2n1pn2/3p4/2PP4/2N2N2/PP2BPPP/R2Q1RK1 w - - 0 11",
            "2r2rk1/pp1q1ppp/2n1pn2/3p4/3P4/2NBPN2/PPQ2PPP/2R2RK1 b - - 0 14"]:
    b = chess.Board(fen)
    for ply in range(6):
        if b.is_game_over(): break
        n[0] = 0; ROOT[0] = b.epd()
        lim, vlim = C.budget(b, {"movetime": "300"})
        eng.accuracy = [95.0] * 10  # make the governor active sometimes
        mv, rep = eng.choose(b, lim, vlim)
        calls.append(n[0]); srcs.append(rep["source"]); b.push(mv)
eng.stop()
print(os.path.basename(path), "calls/ply mean", round(statistics.fmean(calls),1), "max", max(calls), calls)
print("sources", srcs)
print("multipv values sent", sorted(set(str(x) for x in mpv)))
from collections import Counter; print("by kind", Counter(kinds))
