import pathlib
path = pathlib.Path(__file__).parent / "work" / "chimera.py"
src = path.read_text()
def once(old, new):
    global src
    assert src.count(old) == 1, (src.count(old), old[:80]); src = src.replace(old, new)

once('''    "BOSS_CALM": 6.0, ''', '''    "BOSS_ROLLOUT": 5,               # Bloodbath's carnage rollout (Maia-2 reply, then our most violent follow-up) for the top 5
    "BOSS_CARNAGE_GAIN": 4.0,        # carnage cp -> Win% (x 0.08) -> x this, a bounded U(m) term
    "BOSS_CALM": 6.0, ''')
once('''"unpromo": 2000.0, "threshold": -2000.0,''', '''"unpromo": 2000.0, "boss_calm": -2000.0, "threshold": -2000.0,''')

# 1. Bloodbath's front end: the violent shortlist (+ the engine's best) is checked together; Trojan's gate comes later
once('''        self._root_pvs = root_pvs
        if not cands:''', '''        self._root_pvs = root_pvs
        if CONFIG.get("BOSS") and not infos and root_pvs:
            # Bloodbath front end: the top 30% most violent legal moves, plus the engine's best, checked together at
            # BB_DEPTH. Trojan's guardrails, the Skeptic and the Immortal gates decide below which of them may be played.
            try:
                roots = list(dict.fromkeys(bloodbath_shortlist(board) + [root_pvs[0][0]]))
                lines = self._search(board, chess.engine.Limit(depth=int(CONFIG["BB_DEPTH"])), multipv=len(roots),
                                     root_moves=roots)
                rows_bb = self.root_rows(board, lines, root)
                if rows_bb:
                    cands = rows_bb
            except Exception:
                pass
        if not cands:''')

# 2. outside the violent set = bottom tier (a fallback, exactly Bloodbath's filter, but guarded)
once('''            if boss_short is not None:  # the final boss: Bloodbath's ranking, in the Artist's own currency''',
     '''            if boss_short is not None and mv not in boss_short:
                terms["boss_calm"] = T["boss_calm"]  # Bloodbath's filter: a quiet move only when no violent one is allowed
            if boss_short is not None:  # the final boss: Bloodbath's ranking, in the Artist's own currency''')

# 3. Bloodbath's carnage rollout on the top candidates
once('''        # stages 3-5 (threshold, 16, 25, 13, 19, forced events, top-1 band) as bounded tier terms''',
     '''        if boss_short is not None:  # Bloodbath's maximum-carnage rollout, for the best few that passed every gate
            rows.sort(key=lambda s: -s[0])
            for x in [r for r in rows if "boss_calm" not in terms_of[r[2]] and clean(r)][:int(CONFIG["BOSS_ROLLOUT"])]:
                terms_of[x[2]]["carnage"] = saturate(WP_PER_CP * CONFIG["BOSS_CARNAGE_GAIN"] * self.boss_carnage(board, x[2]), cap)
            rescore()
        # stages 3-5 (threshold, 16, 25, 13, 19, forced events, top-1 band) as bounded tier terms''')
once('''    def _boss_report(self, report, mv, boss_of):''', '''    def boss_carnage(self, board: chess.Board, mv: chess.Move) -> float:
        """Bloodbath's 'maximum carnage' rollout in cp: our move, the opponent's most human reply (Maia-2 at
        BB_ROLLOUT_ELO, or our own most violent move if Maia-2 is not installed), then our most violent follow-up;
        scored by pieces on attacked squares and open files near the enemy king."""
        line = board.copy()
        line.push(mv)
        if line.is_game_over():
            return 0.0
        reply, hm = None, self.human_model()
        if hm is not None:
            try:
                pr, _ = hm[2].inference_each(hm[0], hm[1], line.fen(), CONFIG["BB_ROLLOUT_ELO"], CONFIG["BB_ROLLOUT_ELO"])
                legal = {x.uci(): x for x in line.legal_moves}
                u = max((u for u in pr if u in legal), key=lambda u: pr[u], default=None)
                reply = legal[u] if u else None
            except Exception:
                reply = None
        line.push(reply or max(line.legal_moves, key=lambda x: violence(line, x)))
        if not line.is_game_over():
            line.push(max(line.legal_moves, key=lambda x: violence(line, x)))
        t_w, f_w = CONFIG["BOSS_CARNAGE"]
        return t_w * tension(line) + f_w * open_files_near_king(line, not board.turn)

    def _boss_report(self, report, mv, boss_of):''')

# tests
new_tests = r'''

class _BossBackend:
    """Fake backend that honours root_moves: the violent shortlist is checked together with the engine's best."""

    def __init__(self, scores, default=-30):
        self.scores, self.default = scores, default

    def analyse(self, board, limit, multipv=None, root_moves=None):
        moves = list(root_moves) if root_moves else list(board.legal_moves)
        info = [{"pv": [m], "score": chess.engine.PovScore(chess.engine.Cp(self.scores.get(m.uci(), self.default)), board.turn)}
                for m in moves]
        info.sort(key=lambda i: -i["score"].pov(board.turn).score())
        if multipv is None:
            return info[0]
        return info[:multipv]


def _test_finalboss_pipeline():
    board = chess.Board("r1bq1rk1/ppp2ppp/2n5/3pP1NQ/1b1P4/2NB4/PPP2PPP/R1B1K2R w KQ - 0 10")
    lim = chess.engine.Limit(nodes=1)
    short = bloodbath_shortlist(board)
    quiet = chess.Move.from_uci("a2a3")
    assert quiet not in short
    with _with({"TROJAN": True, "BLINDSPOT": False, "BOSS": True, "M_FLOOR": -90.0, "M_MAX_DROP": 140.0}):
        # the engine's best is quiet; a violent move is almost as good: Bloodbath's filter wins
        scores = {m.uci(): -40 for m in short}
        scores["a2a3"] = 20
        scores["h5h7"] = 5
        eng = _fake_engine([], {})
        eng.proc = _BossBackend(scores)
        eng.options["MultiPV"] = 3
        mv, rep = eng.choose(board, lim, lim)
        assert mv in short and mv != quiet, (mv, rep.get("source"))
        # every violent move is unsound (past Trojan's 140 cp drop): the quiet engine move is the fallback
        scores = {m.uci(): -300 for m in short}
        scores["a2a3"] = 20
        eng = _fake_engine([], {})
        eng.proc = _BossBackend(scores)
        mv, rep = eng.choose(board, lim, lim)
        assert mv == quiet, (mv, rep.get("source"))
    eng = _fake_engine([], {})
    assert eng.boss_carnage(board, chess.Move.from_uci("h5h7")) >= 0.0               # rollout runs without Maia-2


TESTS = TESTS + (_test_finalboss_pipeline,)
'''
anchor = "\n\ndef run_tests() -> bool:"
assert src.count(anchor) == 1
src = src.replace(anchor, new_tests.replace("\\'\\'\\'", "'''") + anchor)
path.write_text(src); print("patch8 ok")
