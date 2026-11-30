import pathlib
SP = pathlib.Path(__file__).parent
path = SP / "work" / "chimera.py"
src = path.read_text()


def once(old, new):
    global src
    n = src.count(old)
    assert n == 1, (n, old[:90])
    src = src.replace(old, new)


def method(name, new):
    """Replace a Chimera method from `    def name(` up to the next method or section comment."""
    global src
    assert src.count(f"    def {name}(") == 1, name
    start = src.index(f"    def {name}(")
    cands = [j for j in (src.find("\n    def ", start + 10), src.find("\n    # ", start + 10)) if j != -1]
    nxt = min(cands)
    if new:
        src = src[:start] + new.rstrip("\n") + "\n" + src[nxt:]
    else:
        src = src[:start] + src[nxt + 1:]


once("CENTRE = (chess.D4, chess.E4, chess.D5, chess.E5)\n",
     "CENTRE = (chess.D4, chess.E4, chess.D5, chess.E5)\n" + (SP / "p2_winpct.py").read_text())

once("def _scaled(limit: chess.engine.Limit, k: float) -> chess.engine.Limit:",
     '''def _limit_depth(limit: chess.engine.Limit):
    """Cache-key depth of a search limit: its depth, or (for node/time limits) a signature of the limit."""
    if limit is None:
        return None
    if limit.depth is not None:
        return limit.depth
    return ("nodes", limit.nodes, "time", limit.time, "mate", limit.mate)


def _scaled(limit: chess.engine.Limit, k: float) -> chess.engine.Limit:''')

# config: search shape
once('    "MASTER2500": False,', '''    "ROOT_MULTIPV": 20,              # the one primary root search: always 20 lines, sliced in Python
    "TAIL_DEPTH": 8,                 # the shared shallow pass for tail candidates (pressure / bait / blind spot / governor)
    "MASTER2500": False,''')

once('''        self.memory = load_memory(self.options["MemoryFile"])
        self.hole = self.profile_hole()''', '''        self.ply_cache: dict = {}        # per-ply transposition cache of backend searches (see _search)
        self._cache_owner = None
        self.search_calls = 0
        self.cache_hits = 0
        self.memory = load_memory(self.options["MemoryFile"])
        self.hole = self.profile_hole()''')

method("_score", (SP / "p2_methods.py").read_text())
method("bait", "")
method("pressure", (SP / "p2_tail.py").read_text())
method("blind_spot", "")
method("verify", (SP / "p2_blind.py").read_text())

once('''            res = self.proc.analyse(board, chess.engine.Limit(depth=CONFIG["MAIA_CHECK_DEPTH"]),
                                    multipv=len(top), root_moves=top)
        except Exception:
            return None
        return res if isinstance(res, list) else [res]''', '''            res = self._search(board, chess.engine.Limit(depth=CONFIG["MAIA_CHECK_DEPTH"]), multipv=len(top),
                               root_moves=top)
        except Exception:
            return None
        return res''')

once('''            res = self.proc.analyse(board, chess.engine.Limit(depth=CONFIG["BB_DEPTH"]), multipv=len(short),
                                    root_moves=short)
            res = res if isinstance(res, list) else [res]
            cps''', '''            res = self._search(board, chess.engine.Limit(depth=CONFIG["BB_DEPTH"]), multipv=len(short),
                               root_moves=short)
            cps''')

once("activate_style(StyleProfile.build(TERMS, MATE_BONUS, CONFIG, {k: globals()[k] for k in _KNOB_NAMES}))",
     '''activate_style(StyleProfile.build(TERMS, MATE_BONUS, CONFIG, {
    "SPEC_MAX_LOSS": SPEC_MAX_LOSS, "BLACK_TRAP_SCALE": BLACK_TRAP_SCALE, "BLACK_TROLL_SCALE": BLACK_TROLL_SCALE,
    "BLACK_CHAOS_KEEP": BLACK_CHAOS_KEEP, "BLACK_BOOK_FLOOR_SCALE": BLACK_BOOK_FLOOR_SCALE}))''')

path.write_text(src)
print("patch2 ok")
