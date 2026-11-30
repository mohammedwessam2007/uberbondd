"""Run from final-boss/: same positions with the boss on vs off; shows which moves change and why."""
import sys, os, tempfile, random, collections
sys.path.insert(0, "engine")
import chimera as C, chess, chess.pgn
C.os.environ.pop("CHIMERA_OPTIONS", None)
pos = []
with open("results/v2-boss-soft-terms/maia_boss2400.pgn") as fh:
    while (g := chess.pgn.read_game(fh)):
        col = chess.WHITE if g.headers["White"] == "CHIMERA" else chess.BLACK
        b = g.board()
        for i, mv in enumerate(g.mainline_moves()):
            if b.turn == col and 24 <= b.ply() <= 90 and i % 5 == 0 and not b.is_game_over():
                pos.append(b.copy())
            b.push(mv)
random.Random(3).shuffle(pos); pos = pos[:60]
def run(boss):
    eng = C.default_engine(); eng.options.update(MemoryFile=os.path.join(tempfile.mkdtemp(), "m.json"), ClipFile="", Chameleon=False)
    eng.memory = C.load_memory(None); eng.set_option("Profile", "finalboss" if boss else "showman"); eng.set_option("Trojan", "true")
    eng.persona = None; eng.start(); out = []
    for b in pos:
        eng.rng.seed(5)
        eng.new_game()
        lim, vl = C.budget(b, {"movetime": "400"})
        mv, rep = eng.choose(b, lim, vl)
        u = {"boss": rep["boss"]} if "boss" in rep else {}
        out.append((mv, rep["source"], u, b))
    eng.stop(); return out
off, on = run(False), run(True)
diff = sum(1 for a, c in zip(off, on) if a[0] != c[0])
def vperc(rows):
    vals = []
    for mv, src, u, b in rows:
        vs = sorted(C.violence(b, m) for m in b.legal_moves); v = C.violence(b, mv)
        vals.append(sum(1 for x in vs if x <= v) / len(vs))
    return sum(vals) / len(vals)
print("positions", len(pos), "different move:", diff)
print("violence percentile of chosen move  off %.2f  on %.2f" % (vperc(off), vperc(on)))
print("sources off", collections.Counter(r[1] for r in off)); print("sources on ", collections.Counter(r[1] for r in on))
has = [r for r in on if "boss" in r[2]]
print("moves with a boss term:", len(has), " mean boss term %.1f" % (sum(r[2]["boss"] for r in has) / max(1, len(has))))
print("quiet-eval chosen as best-engine move (on):", sum(1 for r in on if r[1] in ("engine", "only-move", "finisher", "finisher-art")))
print("---- differing positions ----")
k = 0
for a, c in zip(off, on):
    if a[0] != c[0] and k < 8:
        b = a[3]; k += 1
        print(b.fen()[:40], "| off", b.san(a[0]), "viol %.1f" % C.violence(b, a[0]), a[1], "| on", b.san(c[0]), "viol %.1f" % C.violence(b, c[0]), c[1], {kk: round(v, 1) for kk, v in c[2].items()})
print("---- in-pool violence (vs the sound candidate set) ----")
import chess.engine
sf = chess.engine.SimpleEngine.popen_uci("/usr/games/stockfish")
def excess(rows):
    xs, qt = [], 0
    for mv, src, u, b in rows:
        infos = sf.analyse(b, chess.engine.Limit(depth=8), multipv=12)
        sc = [(i["pv"][0], i["score"].pov(b.turn).score(mate_score=10000)) for i in infos if i.get("pv")]
        best = sc[0][1]
        pool = [m for m, s in sc if s >= -90 and best - s <= 140] or [sc[0][0]]
        vs = [C.violence(b, m) for m in pool]
        xs.append(C.violence(b, mv) - sum(vs) / len(vs))
        qt += C.even_trade(b, mv)
    return sum(xs) / len(xs), qt
print("mean violence above pool average:  off %.2f (even trades %d)   on %.2f (even trades %d)" % (*excess(off), *excess(on)))
sf.quit()
