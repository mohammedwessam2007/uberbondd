import pathlib
path = pathlib.Path(__file__).parent / "work" / "chimera.py"
src = path.read_text()
def once(old, new):
    global src
    assert src.count(old) == 1, (src.count(old), old[:80]); src = src.replace(old, new)

# ── config ──
once('''    "BOSS_TERM_MULT": {"king_ring": 1.5, "pawn_storm": 1.5, "rook_lift": 1.5, "king_hunt": 1.5, "double_check": 1.5,
                       "king_vanguard": 1.5},''', '''    "BOSS_TERM_MULT": {"king_ring": 1.5, "pawn_storm": 1.5, "rook_lift": 1.5, "king_hunt": 1.5, "double_check": 1.5,
                       "king_vanguard": 1.5, "sacrifice": 2.0, "queen_sac": 2.0, "greek_gift": 2.0, "clearance_sac": 2.0,
                       "exchange_sac": 2.0, "sac_chain": 2.0},
    "BOSS_SAC_CAP": 10,              # sacrifices per game (Trojan/base: 3)
    # The practical gate: while the game is roughly level, a violent move Trojan would refuse (too far below the best
    # engine move) is still allowed when Maia-2's likely human replies leave it good for us and the refutation is rare.
    "BOSS_UNLEASH": (-150, 300),     # only between these root evals; clearly winning -> sound conversion, zero mercy
    "BOSS_MAX_DROP": 350,            # never more than this many cp below the best engine move ...
    "BOSS_FLOOR": -300,              # ... and never below this eval, however practical it looks
    "BOSS_PRACTICAL_SLACK": 40,      # expected result over human replies must stay within this of the best move's eval
    "BOSS_PRACTICAL_MIN": -50,       # ... and above this
    "BOSS_REFUTE_CP": -150,          # a human reply that leaves us below this is a refutation ...
    "BOSS_REFUTE_P": 0.30,           # ... and its probability may not exceed this
    "BOSS_TRADE_OK": 600,            # no queen trades / queen-trade offers unless winning by this much (or it mates)''')
once('''    "BOSS_KING_MIDDLEGAME": 0.1, ''', '''    "BOSS_KING_MIDDLEGAME": 0.5, ''')
once('''"unpromo": 2000.0, "boss_calm": -2000.0,''', '''"unpromo": 2000.0, "boss_calm": -2000.0, "boss_trade": -2000.0,''')

# ── profile: sac cap ──
once('''        record = {"added_trojan": not self.has("trojan"), "terms": {k: base.terms[k] for k in keys}}''',
     '''        record = {"added_trojan": not self.has("trojan"), "terms": {k: base.terms[k] for k in keys},
                  "sac_cap": base.config["SAC_CAP"]}''')
once('''        return base._push("finalboss", record, terms=terms, config={**_thaw(base.config), "BOSS": True})''',
     '''        return base._push("finalboss", record, terms=terms, config={**_thaw(base.config), "BOSS": True,
                                                                     "SAC_CAP": max(base.config["SAC_CAP"], base.config["BOSS_SAC_CAP"])})''')
once('''                      config={**_thaw(self.config), "BOSS": False})''',
     '''                      config={**_thaw(self.config), "BOSS": False, "SAC_CAP": rec["sac_cap"]})''')

# ── helpers ──
once('''def boss_utility(board: chess.Board, mv: chess.Move, best_cp: float, shortlist) -> float:''', '''def offers_queen_trade(board: chess.Board, mv: chess.Move) -> bool:
    """The move trades queens (QxQ) or puts our queen where their queen attacks it and we defend it (an offer)."""
    if board.piece_type_at(mv.from_square) != chess.QUEEN:
        return False
    if board.piece_type_at(mv.to_square) == chess.QUEEN:
        return True
    post = board.copy(stack=False)
    post.push(mv)
    if post.is_checkmate():
        return False
    us, sq = board.turn, mv.to_square
    return any(post.piece_type_at(a) == chess.QUEEN for a in post.attackers(not us, sq)) and post.is_attacked_by(us, sq)


def boss_utility(board: chess.Board, mv: chess.Move, best_cp: float, shortlist) -> float:''')

once('''    def boss_carnage(self, board: chess.Board, mv: chess.Move) -> float:''', '''    def practical_eval(self, board: chess.Board, mv: chess.Move):
        """What our move is worth against a human: (expected root cp over Maia-2's reply distribution at BS_ELO,
        probability of a refuting reply). Reply scores come from the shared cached tail search; probability mass on
        replies the engine did not score is counted at the opponent's best reply (pessimistic)."""
        cache = self.ply_cache.setdefault(("practical",), {})
        if mv in cache:
            return cache[mv]
        post = board.copy()
        post.push(mv)
        out = None
        if post.is_checkmate():
            out = (float(MATE_CP), 0.0)
        elif post.is_game_over():
            out = (0.0, 0.0)
        else:
            try:
                lines = self.reply_lines(post, self.tail_limit())
                ours = [(i["pv"][0], self._score(i, board.turn)) for i in lines]
                ours = [(m, c) for m, c in ours if c is not None]
                if ours:
                    worst = min(c for _, c in ours)
                    legal = {m.uci() for m in post.legal_moves}
                    if self.human_model() is not None:
                        probs = {u: p for u, p in self.reply_probs(post, [], CONFIG["BS_ELO"]).items() if u in legal}
                    else:
                        probs = heuristic_reply_probs(post, [(m, -c) for m, c in ours[:8]])
                    sc = {m.uci(): c for m, c in ours}
                    covered = sum(p for u, p in probs.items() if u in sc)
                    rest = max(0.0, 1.0 - covered)
                    exp = sum(p * sc[u] for u, p in probs.items() if u in sc) + rest * worst
                    ref_cp = CONFIG["BOSS_REFUTE_CP"]
                    refute = sum(p for u, p in probs.items() if u in sc and sc[u] < ref_cp) + (rest if worst < ref_cp else 0.0)
                    out = (exp, refute)
            except Exception:
                out = None
        cache[mv] = out
        return out

    def boss_gate(self, board: chess.Board, mv: chess.Move, cp: float, best_cp: float):
        """The final boss's admissibility for a violent move. None = the normal (Trojan) rules decide; True/False =
        the practical gate decided: only while roughly level, never past BOSS_MAX_DROP / BOSS_FLOOR, and only when
        the expected result against a human stays good and the refutation is improbable."""
        lo, hi = CONFIG["BOSS_UNLEASH"]
        if not lo <= best_cp <= hi:
            return None  # clearly winning (or losing): no gambling, Trojan converts
        if best_cp - cp > CONFIG["BOSS_MAX_DROP"] or cp < CONFIG["BOSS_FLOOR"]:
            return False
        if best_cp - cp <= CONFIG["M_MAX_DROP"] and cp >= CONFIG["M_FLOOR"]:
            return None  # already Trojan-sound: the normal path
        pe = self.practical_eval(board, mv)
        if pe is None:
            return False
        exp, refute = pe
        return exp >= max(best_cp - CONFIG["BOSS_PRACTICAL_SLACK"], CONFIG["BOSS_PRACTICAL_MIN"]) \
            and refute <= CONFIG["BOSS_REFUTE_P"]

    def boss_carnage(self, board: chess.Board, mv: chess.Move) -> float:''')

# ── wire: the practical gate inside admissible() + queen-trade ban ──
once('''            gate = immortal_gate(board, mv, cp)
            if gate is not None:
                return gate  # material is an illusion: no loss limits, only a forced mate against us stops it
            if CONFIG.get("TROJAN") and not master_admissible(best_cp, cp):''', '''            gate = immortal_gate(board, mv, cp)
            if gate is not None:
                return gate  # material is an illusion: no loss limits, only a forced mate against us stops it
            if boss_short is not None and mv in boss_short:
                gate = self.boss_gate(board, mv, cp, best_cp)
                if gate is not None:
                    return gate  # final boss: practical (human-reply) soundness instead of the engine's 140 cp
            if CONFIG.get("TROJAN") and not master_admissible(best_cp, cp):''')
# boss_short must exist before admissible() can be called
once('''        def delta_wp(mv: chess.Move) -> float:''', '''        boss_short = set(bloodbath_shortlist(board)) if CONFIG.get("BOSS") else None

        def delta_wp(mv: chess.Move) -> float:''')
once('''        boss_short = set(bloodbath_shortlist(board)) if CONFIG.get("BOSS") else None
        boss_of: dict = {}''', '''        boss_of: dict = {}''')
once('''            if boss_short is not None and mv not in boss_short:
                terms["boss_calm"] = T["boss_calm"]''', '''            if boss_short is not None and mv not in boss_short:
                terms["boss_calm"] = T["boss_calm"]
            if boss_short is not None and best_cp < CONFIG["BOSS_TRADE_OK"] and offers_queen_trade(board, mv):
                terms["boss_trade"] = T["boss_trade"]  # the queens stay on''')
# the governor never spends on a queen trade either
once('''            if draws_now(board, mv):
                continue  # anti-draw: a spend never steps into a draw''', '''            if draws_now(board, mv):
                continue  # anti-draw: a spend never steps into a draw
            if CONFIG.get("BOSS") and best_cp < CONFIG["BOSS_TRADE_OK"] and offers_queen_trade(board, mv):
                continue  # final boss: the queens stay on''')

# ── tests (mine): fallback now needs a move past the practical limits; add practical-gate tests ──
once('''        scores = {m.uci(): -300 for m in short}
        scores["a2a3"] = 20
        eng = _fake_engine([], {})
        eng.proc = _BossBackend(scores)
        mv, rep = eng.choose(board, lim, lim)
        assert mv == quiet, (mv, rep.get("source"))''', '''        scores = {m.uci(): -400 for m in short}                                       # past BOSS_MAX_DROP
        scores["a2a3"] = 20
        eng = _fake_engine([], {})
        eng.proc = _BossBackend(scores)
        mv, rep = eng.choose(board, lim, lim)
        assert mv == quiet, (mv, rep.get("source"))''')
new_tests = r'''

def _test_finalboss_practical_gate():
    board = chess.Board("r1bq1rk1/ppp2ppp/2n5/3pP1NQ/1b1P4/2NB4/PPP2PPP/R1B1K2R w KQ - 0 10")
    sac = chess.Move.from_uci("h5h7")
    with _with({"TROJAN": True, "BOSS": True, "M_FLOOR": -90.0, "M_MAX_DROP": 140.0}):
        eng = _fake_engine([], {})
        eng.proc = _BossBackend({}, default=-120)       # every human reply leaves us +120: the sac works in practice
        eng.begin_ply()
        assert eng.boss_gate(board, sac, -220, 20) is True                          # Trojan alone would refuse 240 cp
        eng.proc = _BossBackend({}, default=300)        # the natural replies refute it: we end up -300
        eng.begin_ply()
        assert eng.boss_gate(board, sac, -220, 20) is False
        assert eng.boss_gate(board, sac, -450, 20) is False                         # past BOSS_MAX_DROP: never
        assert eng.boss_gate(board, sac, 0, 20) is None                             # already sound: normal rules
        assert eng.boss_gate(board, sac, -220, 500) is None                         # winning: no gambling
    q = chess.Board("4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1")
    assert offers_queen_trade(q, chess.Move.from_uci("d1d5"))                       # QxQ
    off = chess.Board("4k3/3q4/8/8/8/8/3R4/3QK3 w - - 0 1")
    assert offers_queen_trade(off, chess.Move.from_uci("d1d3"))                     # walks into Qxd3 Rxd3
    assert not offers_queen_trade(off, chess.Move.from_uci("d1e2"))
    assert active_style().with_finalboss().config["SAC_CAP"] == 10
    assert active_style().with_finalboss().without_finalboss().config["SAC_CAP"] == active_style().config["SAC_CAP"]


TESTS = TESTS + (_test_finalboss_practical_gate,)
'''
anchor = "\n\ndef run_tests() -> bool:"
src = src.replace(anchor, new_tests.replace("\\'\\'\\'", "'''") + anchor)
path.write_text(src); print("patch9 ok")
