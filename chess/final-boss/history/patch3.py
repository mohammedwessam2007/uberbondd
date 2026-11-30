import pathlib
SP = pathlib.Path(__file__).parent
path = SP / "work" / "chimera.py"
src = path.read_text()


def once(old, new):
    global src
    n = src.count(old)
    assert n == 1, (n, old[:90])
    src = src.replace(old, new)


def region(start, end, new):
    global src
    assert src.count(start) == 1, start[:60]
    i = src.index(start)
    j = src.index(end, i + 1)
    src = src[:i] + new.rstrip("\n") + "\n\n" + src[j:]


# numerically stable form of the same Lichess sigmoid (50 + 50 * (2 / (1 + e) - 1) == 100 / (1 + e))
once('''def lichess_wp(cp: float) -> float:
    return 50.0 + 50.0 * (2.0 / (1.0 + math.exp(-WP_SLOPE * clamp_cp(cp))) - 1.0)''',
     '''def lichess_wp(cp: float) -> float:
    """root_wp = 50 + 50 * (2 / (1 + exp(-0.00368208 * clamp(cp))) - 1), evaluated as 100 / (1 + exp(...)) - the
    same value, without cancellation far from equality."""
    return 100.0 / (1.0 + math.exp(-WP_SLOPE * clamp_cp(cp)))''')

once('''    "TAIL_DEPTH": 8,                 # the shared shallow pass for tail candidates (pressure / bait / blind spot / governor)
''', '''    "TAIL_DEPTH": 8,                 # the shared shallow pass for tail candidates (pressure / bait / blind spot / governor)
    # ── single-stage bounded utility U(m) = move_root_wp + sum of weighted Win% terms ──
    "DRAW_VETO_WP": 45.0,            # hard veto 2: no immediate repetition / stalemate while root Win% >= 45
    "PROGRESS_NPM": 13,              # progress rule only in pawnless or locked endgames (own non-pawn material <= 13)
    "U_STYLE_CAP": 400.0,            # |Artist contribution| to U(m), in Win%
    "U_TERMS": {"continue": -8.0, "shuffle": -12.0},  # item 4 (continue the idea) and the progress rule, in Win%
    # Bounded tier terms (Win%) that carry the old stage precedence inside U(m): a move a stage rule used to delete
    # now ranks below every move the rule kept, but stays in the ranking as a fallback.
    "U_TIERS": {"governor": 4000.0, "top1_force": 3000.0, "showstopper": 2000.0, "tal": 1500.0, "event": 1000.0,
                "unpromo": 1000.0, "threshold": -800.0, "rule16": -800.0, "rule25": -800.0, "band": -600.0,
                "rule17": -600.0, "draw_refused": -700.0, "top1_suppress": -1000.0,
                "stage1_6": -1000.0, "stage1_27": -2000.0, "stage1_10": -4000.0, "refuted": -6000.0},
''')

once('''def progress_filter(board: chess.Board, cands: list, best_cp: float) -> list:
    """Winning and drifting: drop moves that only shuffle our own pieces back to an earlier placement, as long as
    sound alternatives remain. Breaks the king-dance repetition draws that the per-position check cannot see."""
    if not CONFIG["PROGRESS"] or best_cp < CONFIG["PROGRESS_AHEAD"] or board.halfmove_clock < CONFIG["PROGRESS_CLOCK"]:
        return cands''', '''def progress_gate(board: chess.Board) -> bool:
    """The progress rule only applies in pawnless or locked endgames (own non-pawn material <= PROGRESS_NPM) or
    against a bare king; it never touches middlegame piece rerouting."""
    us = board.turn
    return non_pawn_material(board, us) <= CONFIG["PROGRESS_NPM"] or chess.popcount(board.occupied_co[not us]) == 1


def progress_filter(board: chess.Board, cands: list, best_cp: float) -> list:
    """Winning and drifting: drop moves that only shuffle our own pieces back to an earlier placement, as long as
    sound alternatives remain. Breaks the king-dance repetition draws that the per-position check cannot see."""
    if not CONFIG["PROGRESS"] or best_cp < CONFIG["PROGRESS_AHEAD"] or board.halfmove_clock < CONFIG["PROGRESS_CLOCK"]:
        return cands
    if not progress_gate(board):
        return cands''')

region("    def _decide(", "    def governor(", (SP / "p3_decide.py").read_text())
region("    def governor(", "    def decide_master(", (SP / "p3_gov.py").read_text())

path.write_text(src)
print("patch3 ok")
