import pathlib
path = pathlib.Path(__file__).parent / "work" / "chimera.py"
src = path.read_text()
def once(old, new):
    global src
    assert src.count(old) == 1, (src.count(old), old[:80]); src = src.replace(old, new)

# defaults = the most aggressive sweep setting (f_max: 10-0-0 vs Maia-2 2400)
once('''    "BOSS_SAC_CP": 0.0, ''', '''    "BOSS_SAC_CP": 500.0, ''')
once('''    "BOSS_STORM_CP": 0.0, ''', '''    "BOSS_STORM_CP": 300.0, ''')
once('''    "BOSS_UNLEASH": (-150, 300), ''', '''    "BOSS_UNLEASH": (-250, 350), ''')
once('''    "BOSS_MAX_DROP": 350, ''', '''    "BOSS_MAX_DROP": 600, ''')
once('''    "BOSS_FLOOR": -300, ''', '''    "BOSS_FLOOR": -400, ''')
once('''    "BOSS_REFUTE_P": 0.30, ''', '''    "BOSS_REFUTE_P": 0.55, ''')
once('''    "BOSS_TRADE_OK": 600, ''', '''    "BOSS_TRADE_OK": 600, ''' + '''
    # Killer instinct: once clearly winning, Bloodbath keeps attacking - any violent move is allowed as long as the
    # win survives it (we stay at or above BOSS_WIN_KEEP and lose at most BOSS_WIN_DROP); the Skeptic verifies.
    "BOSS_WIN_KEEP": 350,
    "BOSS_WIN_DROP": 500,''')

once('''        lo, hi = CONFIG["BOSS_UNLEASH"]
        if not lo <= best_cp <= hi:
            return None  # clearly winning (or losing): no gambling, Trojan converts''', '''        lo, hi = CONFIG["BOSS_UNLEASH"]
        if best_cp > hi and best_cp < MATE_CP // 2:
            # killer instinct: winning - keep the violence as long as the win survives it
            return True if cp >= max(CONFIG["BOSS_WIN_KEEP"], best_cp - CONFIG["BOSS_WIN_DROP"]) else None
        if not lo <= best_cp <= hi:
            return None  # clearly losing: no gambling, the normal rules decide''')

# the executioner normally scales style to 30% once winning; the boss keeps its full appetite while winning
once('''            executioner = best_cp >= EXECUTIONER_CP
            if executioner:
                art = art * 2.0 if "mate_art" in feats else art * 0.3''', '''            executioner = best_cp >= EXECUTIONER_CP
            if executioner and boss_short is not None:
                art = art * 2.0 if "mate_art" in feats else (art * reck if art > 0 else art)  # killer instinct
            elif executioner:
                art = art * 2.0 if "mate_art" in feats else art * 0.3''')

# my test: the winning case is now the killer-instinct gate, no longer "None"
once('''        assert eng.boss_gate(board, sac, -220, 500) is None                         # winning: no gambling''',
     '''        assert eng.boss_gate(board, sac, 400, 800) is True                          # winning: violence while the win survives
        assert eng.boss_gate(board, sac, 200, 800) is None                          # ... but never below +350''')
once('''        assert eng.boss_gate(board, sac, -450, 20) is False                         # past BOSS_MAX_DROP: never''',
     '''        assert eng.boss_gate(board, sac, -650, 20) is False                         # past BOSS_MAX_DROP: never''')
path.write_text(src); print("patch12 ok")
