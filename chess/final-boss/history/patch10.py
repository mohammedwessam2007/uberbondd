import pathlib
path = pathlib.Path(__file__).parent / "work" / "chimera.py"
src = path.read_text()
def once(old, new):
    global src
    assert src.count(old) == 1, (src.count(old), old[:80]); src = src.replace(old, new)

once('''    "BOSS_SAC_CAP": 10, ''', '''    "BOSS_SAC_CP": 0.0,              # extra cp (Artist currency) for a move that gives up >= 2 pawns of material
    "BOSS_STORM_CP": 0.0,            # extra cp for a pawn storm / king march (Bloodbath's avalanche and King General)
    "BOSS_SAC_CAP": 10, ''')

once('''def boss_utility(board: chess.Board, mv: chess.Move, best_cp: float, shortlist) -> float:''', '''def is_storm(board: chess.Board, mv: chess.Move) -> bool:
    """A Bloodbath avalanche move: a pawn advancing on the enemy king's wing (within two files), or our king marching
    up the board (not castling)."""
    us = board.turn
    pt = board.piece_type_at(mv.from_square)
    forward = rel_rank(mv.to_square, us) > rel_rank(mv.from_square, us)
    if pt == chess.KING:
        return forward and not board.is_castling(mv) and not board.is_check()
    ek = board.king(not us)
    if pt != chess.PAWN or ek is None or not forward:
        return False
    return abs(chess.square_file(mv.from_square) - chess.square_file(ek)) <= 2


def boss_shortlist(board: chess.Board) -> list:
    """The final boss's violent set: Bloodbath's top 30% by violence plus every pawn storm and king march, which
    violence() alone ranks too low to survive."""
    out = bloodbath_shortlist(board)
    seen = set(out)
    for m in board.legal_moves:
        if m not in seen and is_storm(board, m):
            out.append(m)
            seen.add(m)
    return out


def boss_utility(board: chess.Board, mv: chess.Move, best_cp: float, shortlist) -> float:''')
once('''          + t_w * tension(post) + f_w * open_files_near_king(post, not us))
    wp = WP_PER_CP * cp''', '''          + t_w * tension(post) + f_w * open_files_near_king(post, not us))
    winning = best_cp >= CONFIG["BB_ENDGAME_CP"]
    if not winning and material_given(board, mv) >= 2:
        cp += CONFIG["BOSS_SAC_CP"]                    # sacrifice hunger
    if not winning and is_storm(board, mv):
        cp += CONFIG["BOSS_STORM_CP"]                  # the avalanche
    wp = WP_PER_CP * cp''')
# use the wider set everywhere the boss builds its shortlist
once('''                roots = list(dict.fromkeys(bloodbath_shortlist(board) + [root_pvs[0][0]]))''',
     '''                roots = list(dict.fromkeys(boss_shortlist(board) + [root_pvs[0][0]]))''')
once('''        boss_short = set(bloodbath_shortlist(board)) if CONFIG.get("BOSS") else None''',
     '''        boss_short = set(boss_shortlist(board)) if CONFIG.get("BOSS") else None
        boss_gated: set = set()  # moves admitted only by the practical (human-reply) gate''')
once('''                gate = self.boss_gate(board, mv, cp, best_cp)
                if gate is not None:
                    return gate''', '''                gate = self.boss_gate(board, mv, cp, best_cp)
                if gate:
                    boss_gated.add(mv)
                if gate is not None:
                    return gate''')
once('''        for u, cp, mv, feats, pv in order[:5]:
            self._boss_report(report, mv, boss_of)''', '''        for u, cp, mv, feats, pv in order[:5]:
            self._boss_report(report, mv, boss_of)
            if mv in boss_gated:
                report["boss_gate"] = True''')
# count gate decisions on the move actually played (choose() sees the final report)
once('''        mv, report = self._decide(board, limit, verify_limit)
''', '''        mv, report = self._decide(board, limit, verify_limit)
        if report.get("boss_gate") and report.get("source") in ("artist", "tal", "showstopper", "engine"):
            self.fire("boss_gate")  # the practical gate decided a move that was actually played
''')
path.write_text(src); print("patch10 ok")
