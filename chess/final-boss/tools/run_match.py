"""Play a CHIMERA match and save log-ready output + PGNs under ../results/<tag>*.pgn.

usage: python tools/run_match.py <engine.py> <tag> <games> <opponent> [seconds]
  opponent: maia:2400 | maia:2600 | 2400 (Stockfish UCI_Elo)
  profile : set CHIMERA_OPTIONS, e.g. CHIMERA_OPTIONS="Profile=finalboss" (default engine = Trojan)
  tuning  : BOSS_OVERRIDES='{"BOSS_SAC_CP": 300}' overrides CONFIG keys for this run
Run from the final-boss folder so Maia-2 weights land in ./maia2_models. Use OMP_NUM_THREADS=1 when running
several matches in parallel (torch otherwise oversubscribes the CPU and games crawl).
"""
import importlib.util
import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
path, tag, games, opp = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4]
seconds = float(sys.argv[5]) if len(sys.argv) > 5 else 1.0
spec = importlib.util.spec_from_file_location("chim_" + tag, path)
C = importlib.util.module_from_spec(spec)
sys.modules["chim_" + tag] = C          # dataclasses need the module registered
spec.loader.exec_module(C)
eng = C.default_engine()
eng.options.update(MemoryFile=os.path.join(tempfile.mkdtemp(), "m.json"), ClipFile="", Threads=1)
eng.memory = C.load_memory(None)
over = json.loads(os.environ.get("BOSS_OVERRIDES", "{}"))
for k, v in over.items():
    C.CONFIG[k] = tuple(v) if isinstance(v, list) else v
print("overrides", {k: C.CONFIG[k] for k in over}, "BOSS", C.CONFIG.get("BOSS"), flush=True)
print("human model loaded:", eng.human_model() is not None, flush=True)
eng.rng.seed(21)
out = os.environ.get("RESULTS_DIR", os.path.join(HERE, "..", "results"))
os.makedirs(out, exist_ok=True)
elo = opp if opp.startswith("maia") else int(opp)
C.match(games=games, elo=elo, seconds=seconds, max_plies=200, pgn_path=os.path.join(out, f"{tag}.pgn"),
        do_review=True, eng=eng)
hist = eng.memory.get("rule_fire_hist", [])
print("BOSS_GATE played moves:", sum(h.get("boss_gate", 0) for h in hist), "over", len(hist), "games", flush=True)
