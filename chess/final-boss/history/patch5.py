import pathlib
path = pathlib.Path(__file__).parent / "work" / "chimera.py"
src = path.read_text()

def once(old, new):
    global src
    n = src.count(old)
    assert n == 1, (n, old[:90])
    src = src.replace(old, new)

# ── config ──
once('    "MASTER2500": False,', '''    # ── Profile "finalboss": Trojan's soundness + Bloodbath's violence, as bounded Win% terms of U(m) ──
    "BOSS": False,                   # set by StyleProfile.with_finalboss() (UCI Profile=finalboss); implies TROJAN
    "BOSS_CANDS": 12,                # root lines the boss may choose among (violent moves hide below the top 8)
    "BOSS_VIOLENCE": 20.0,           # cp per unit of violence() - the Bloodbath ranking weight
    "BOSS_CARNAGE": (8.0, 25.0),     # cp per piece on an attacked square / per open file near the enemy king
    "BOSS_CALM": 6.0,                # Win% off a move outside the violent shortlist
    "BOSS_MERCY": 10.0,              # Win% off a quiet move once winning by BB_ENDGAME_CP (zero mercy)
    "BOSS_TERM_MULT": {"king_ring": 1.5, "pawn_storm": 1.5, "rook_lift": 1.5, "king_hunt": 1.5, "double_check": 1.5,
                       "king_vanguard": 1.5},
    "MASTER2500": False,''')

# ── profile transforms ──
once('''    # ── Immortal: material is an illusion (stackable) ──
    def with_immortal(''', '''    # ── Final boss: Trojan x Bloodbath (stacks on Trojan, which it switches on if needed) ──
    def with_finalboss(self) -> "StyleProfile":
        if self.has("finalboss"):
            return self
        base = self if self.has("trojan") else self.with_trojan()
        keys = list(base.config["BOSS_TERM_MULT"])
        record = {"added_trojan": not self.has("trojan"), "terms": {k: base.terms[k] for k in keys}}
        terms = _thaw(base.terms)
        for k, m in base.config["BOSS_TERM_MULT"].items():
            terms[k] = (terms[k][0], terms[k][1] * m, terms[k][2])
        return base._push("finalboss", record, terms=terms, config={**_thaw(base.config), "BOSS": True})

    def without_finalboss(self) -> "StyleProfile":
        if not self.has("finalboss"):
            return self
        rec = self.layer("finalboss")
        p = self._pop("finalboss", terms={**_thaw(self.terms), **_thaw(rec["terms"])},
                      config={**_thaw(self.config), "BOSS": False})
        return p.without_trojan() if rec["added_trojan"] else p

    # ── Immortal: material is an illusion (stackable) ──
    def with_immortal(''')

# Trojan off also retires the boss (it has no soundness guardrails of its own)
once('''    elif not on and p.has("trojan"):
        saved = p.layer("trojan").get("options")
        activate_style(p.without_trojan())''', '''    elif not on and p.has("trojan"):
        if p.has("finalboss"):
            p = activate_style(p.without_finalboss())  # the boss needs Trojan's guardrails: it leaves with them
        saved = active_style().layer("trojan").get("options") if active_style().has("trojan") else None
        activate_style(active_style().without_trojan())''')

once('''def apply_master2500(on: bool, options: dict | None = None):''', '''def apply_finalboss(on: bool, options: dict | None = None):
    """Compatibility wrapper for UCI Profile=finalboss: Trojan (guardrails, blind spot, book) is switched on first,
    then the Bloodbath layer. Switching off removes only the boss; a Trojan the user had on stays on."""
    if on:
        apply_trojan(True, options)
        activate_style(active_style().with_finalboss())
    else:
        activate_style(active_style().without_finalboss())


def apply_master2500(on: bool, options: dict | None = None):''')

once('''                    apply_master2500(str(value).lower() == "master2500", self.options)
''', '''                    apply_master2500(str(value).lower() == "master2500", self.options)
                    apply_finalboss(str(value).lower() == "finalboss", self.options)
''')
once('var master2500 var bloodbath var berserk")', 'var master2500 var bloodbath var berserk var finalboss")')

# ── the boss term ──
once('def bloodbath_bonus(board: chess.Board, mv: chess.Move, best_cp: float) -> float:', '''def boss_utility(board: chess.Board, mv: chess.Move, best_cp: float, shortlist) -> float:
    """Final boss: the Bloodbath ranking as ONE Win% term of U(m): violence, the Bloodbath bonuses (scorched-earth
    pushes, king march, trade ban, zero-mercy endgame), carnage left on the board (tension and open files near the
    enemy king), a nudge off moves outside the violent shortlist and, once winning, off quiet moves. It only ever
    ranks moves that already passed Trojan's guardrails."""
    us = board.turn
    post = board.copy(stack=False)
    post.push(mv)
    t_w, f_w = CONFIG["BOSS_CARNAGE"]
    cp = (CONFIG["BOSS_VIOLENCE"] * violence(board, mv) + bloodbath_bonus(board, mv, best_cp)
          + t_w * tension(post) + f_w * open_files_near_king(post, not us))
    wp = WP_PER_CP * cp
    if mv not in shortlist:
        wp -= CONFIG["BOSS_CALM"]
    loud = board.is_capture(mv) or board.gives_check(mv) or mv.promotion is not None
    if best_cp >= CONFIG["BB_ENDGAME_CP"] and not loud and not post.is_checkmate():
        wp -= CONFIG["BOSS_MERCY"]
    return wp


def bloodbath_bonus(board: chess.Board, mv: chess.Move, best_cp: float) -> float:''')

# ── wire it into U(m): wider pool + one term ──
once('''            cands = list(root_pvs[:max(1, int(self.options["MultiPV"]))])''',
     '''            width = max(1, int(self.options["MultiPV"]))
            if CONFIG.get("BOSS"):
                width = max(width, int(CONFIG["BOSS_CANDS"]))
            cands = list(root_pvs[:width])''')
once('''        style_cp: dict = {}  # Artist score in centipawns (pre-Win%), kept so tail terms saturate jointly with it
        for mv, cp, pv in pool:''', '''        style_cp: dict = {}  # Artist score in centipawns (pre-Win%), kept so tail terms saturate jointly with it
        boss_short = set(bloodbath_shortlist(board)) if CONFIG.get("BOSS") else None
        for mv, cp, pv in pool:''')
once('''            terms["style"] = saturate(WP_PER_CP * style_cp[mv], cap)''', '''            terms["style"] = saturate(WP_PER_CP * style_cp[mv], cap)
            if boss_short is not None:
                terms["boss"] = saturate(boss_utility(board, mv, best_cp, boss_short), cap)''')

# ── tests ──
new_tests = r'''

def _test_finalboss_profile():
    base = active_style()
    boss = base.with_finalboss()
    assert boss.config["BOSS"] and boss.config["TROJAN"] and boss.has("trojan") and boss.has("finalboss")  # implies Trojan
    assert boss.terms["king_ring"][1] == 1.5 * base.terms["king_ring"][1] and boss.terms["no_trade"][1] == -400
    off = boss.without_finalboss()
    assert dict(off.terms) == dict(base.terms) and dict(off.config) == dict(base.config) and off.mate_bonus == base.mate_bonus
    kept = base.with_trojan().with_finalboss().without_finalboss()                    # a Trojan that was already on stays
    assert kept.config["TROJAN"] and not kept.config["BOSS"]
    assert not base.config["BOSS"]                                                    # base untouched
    eng = Chimera()
    try:
        eng.set_option("Profile", "finalboss")
        assert CONFIG["BOSS"] and CONFIG["TROJAN"] and CONFIG["BLINDSPOT"] and eng.options["OwnBook"] is True
        eng.set_option("Trojan", "false")                                              # the boss leaves with Trojan
        assert not CONFIG["BOSS"] and not CONFIG["TROJAN"]
        eng.set_option("Profile", "finalboss")
        eng.set_option("Profile", "showman")
        assert not CONFIG["BOSS"]
    finally:
        eng.set_option("Profile", "showman")
        eng.set_option("Trojan", "false")
    assert active_style().terms == base.terms and dict(active_style().config) == dict(base.config)


def _test_finalboss_violence_and_guardrails():
    lim = chess.engine.Limit(nodes=1)
    board = chess.Board("r1bq1rk1/ppp2ppp/2n5/3pP1NQ/1b1P4/2NB4/PPP2PPP/R1B1K2R w KQ - 0 10")
    quiet, loud = chess.Move.from_uci("a2a3"), chess.Move.from_uci("h5h7")
    short = set(bloodbath_shortlist(board))
    assert loud in short and quiet not in short
    assert boss_utility(board, loud, 20, short) > boss_utility(board, quiet, 20, short)       # violence ranks higher
    trade = chess.Board("4k3/8/8/8/8/8/3q4/3QK3 w - - 0 1")
    assert boss_utility(trade, chess.Move.from_uci("d1d2"), 0, set(trade.legal_moves)) < -30  # queen trade is -40 Win%
    won = chess.Board("4k3/8/8/8/8/8/8/R3K3 w - - 0 1")
    assert boss_utility(won, chess.Move.from_uci("a1a2"), 700, set()) < boss_utility(won, chess.Move.from_uci("a1a8"), 700, set())
    with _with({"TROJAN": True, "BLINDSPOT": False, "BOSS": True, "M_FLOOR": -90.0, "M_MAX_DROP": 140.0}):
        eng = _fake_engine([("a2a3", 20), ("h5h7", 5)], {"h5h7": 5})                      # equal enough: violence wins
        mv, rep = eng.choose(board, lim, lim)
        assert mv == loud and "boss" in rep["utility"]["terms"], rep
        eng = _fake_engine([("a2a3", 20), ("h5h7", -150)], {"h5h7": -150})                # 170 cp down: Trojan refuses
        mv, rep = eng.choose(board, lim, lim)
        assert mv == quiet, rep
    with _with({"TROJAN": True, "BOSS": False}):
        eng = _fake_engine([("a2a3", 20), ("h5h7", 5)], {"h5h7": 5})
        assert "boss" not in eng.choose(board, lim, lim)[1].get("utility", {}).get("terms", {})  # off: no boss term


TESTS = TESTS + (_test_finalboss_profile, _test_finalboss_violence_and_guardrails)
'''
anchor = "\n\ndef run_tests() -> bool:"
assert src.count(anchor) == 1
src = src.replace(anchor, new_tests.replace("\\'\\'\\'", "'''") + anchor)
path.write_text(src)
print("patch5 ok")
