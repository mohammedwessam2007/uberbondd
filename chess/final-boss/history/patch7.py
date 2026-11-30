import pathlib
path = pathlib.Path(__file__).parent / "work" / "chimera.py"
src = path.read_text()
def once(old, new):
    global src
    assert src.count(old) == 1, (src.count(old), old[:80]); src = src.replace(old, new)

once('def bloodbath_bonus(board: chess.Board, mv: chess.Move, best_cp: float) -> float:',
     'def bloodbath_bonus(board: chess.Board, mv: chess.Move, best_cp: float, king_scale: float = 1.0) -> float:')
once('''        b += CONFIG["BB_KING_MARCH"]  # king_vanguard''', '''        b += CONFIG["BB_KING_MARCH"] * king_scale  # king_vanguard''')
once('''        b += CONFIG["BB_KING_MARCH"] / 10.0  # delayed_castle''', '''        b += CONFIG["BB_KING_MARCH"] * king_scale / 10.0  # delayed_castle''')
once('''    cp = (CONFIG["BOSS_VIOLENCE"] * violence(board, mv) + bloodbath_bonus(board, mv, best_cp)''',
     '''    king_scale = 1.0 if is_endgame(board) else CONFIG["BOSS_KING_MIDDLEGAME"]  # the king general marches in endgames
    cp = (CONFIG["BOSS_VIOLENCE"] * violence(board, mv) + bloodbath_bonus(board, mv, best_cp, king_scale)''')
once('''    "BOSS_CALM": 6.0,''', '''    "BOSS_KING_MIDDLEGAME": 0.1,     # share of Bloodbath's king-march bonus kept in the middlegame
    "BOSS_CALM": 6.0,''')
path.write_text(src); print("patch7 ok")
