"""Run from final-boss/: positions from real games, Trojan vs final boss, violence of the chosen move
relative to the sound candidate pool, for several BOSS_GAIN values. Needs Stockfish at /usr/games/stockfish."""
import sys, os, tempfile, random, collections, io, contextlib
sys.path.insert(0, "engine")
import chimera as C, chess, chess.pgn, chess.engine
os.environ.pop("CHIMERA_OPTIONS", None)
pos = []
with open("results/v2-boss-soft-terms/maia_boss2400.pgn") as fh:
    while (g := chess.pgn.read_game(fh)):
        col = chess.WHITE if g.headers["White"] == "CHIMERA" else chess.BLACK
        b = g.board()
        for i, mv in enumerate(g.mainline_moves()):
            if b.turn == col and 24 <= b.ply() <= 90 and i % 4 == 0 and not b.is_game_over():
                pos.append(b.copy())
            b.push(mv)
random.Random(3).shuffle(pos); pos = pos[:80]
sf = chess.engine.SimpleEngine.popen_uci("/usr/games/stockfish")
pools = []
for b in pos:
    infos = sf.analyse(b, chess.engine.Limit(depth=8), multipv=12)
    sc = [(i["pv"][0], i["score"].pov(b.turn).score(mate_score=10000)) for i in infos if i.get("pv")]
    best = sc[0][1]
    pools.append([m for m, s in sc if s >= -90 and best - s <= 140] or [sc[0][0]])
sf.quit()
def run(boss, gain=None):
    eng = C.default_engine(); eng.options.update(MemoryFile=os.path.join(tempfile.mkdtemp(), "m.json"), ClipFile="", Chameleon=False)
    eng.memory = C.load_memory(None); eng.set_option("Profile", "finalboss" if boss else "showman"); eng.set_option("Trojan", "true")
    if gain is not None: C.CONFIG["BOSS_GAIN"] = gain
    eng.persona = None; eng.start(); xs = []; kings = trades = loud = 0
    for b, pool in zip(pos, pools):
        eng.rng.seed(5); eng.new_game()
        lim, vl = C.budget(b, {"movetime": "300"})
        mv, rep = eng.choose(b, lim, vl)
        vs = [C.violence(b, m) for m in pool]
        xs.append(C.violence(b, mv) - sum(vs) / len(vs))
        kings += b.piece_type_at(mv.from_square) == chess.KING and not b.is_castling(mv)
        trades += C.even_trade(b, mv); loud += b.is_capture(mv) or b.gives_check(mv)
    eng.stop()
    return "in-pool violence %+.2f | king moves %d | even trades %d | captures/checks %d of %d" % (sum(xs)/len(xs), kings, trades, loud, len(pos))
print("trojan      :", run(False), flush=True)
for gain in (0.5, 2.0, 6.0):
    print(f"boss gain {gain}:", run(True, gain), flush=True)
