    def _score(self, info, color) -> int | None:
        """Root-POV centipawns of one engine line (see eval_root)."""
        cp, _ = eval_root(None, info, color)
        return None if cp is None else int(round(cp))

    # ── one search wrapper + per-ply transposition cache ──
    def begin_ply(self):
        """Start of a root move selection: forget the previous ply's searches."""
        self.ply_cache = {}
        self._cache_owner = self.proc

    def _search(self, board: chess.Board, limit: chess.engine.Limit, multipv: int | None = None,
                root_moves: list | None = None) -> list:
        """Every backend search goes through here. Results are memoised per ply under
        (board.epd(), board.is_repetition(2), depth) - the repetition flag keeps a threefold line from ever being
        served a non-repeating position's evaluation - and stored as the full sorted line list, so a later request
        for fewer lines is a slice with zero backend calls. A real UCI engine is always asked for ROOT_MULTIPV
        lines, so its MultiPV option is set once and never toggled mid-ply; lighter test doubles get the
        requested count."""
        if getattr(self, "_cache_owner", None) is not self.proc:
            self.begin_ply()
        want = 1 if multipv is None else max(1, int(multipv))
        key = (board.epd(), board.is_repetition(2), _limit_depth(limit),
               tuple(sorted(m.uci() for m in root_moves)) if root_moves else None)
        hit = self.ply_cache.get(key)
        if hit is not None and (len(hit[1]) >= want or hit[0] >= want):
            self.cache_hits = getattr(self, "cache_hits", 0) + 1
            return hit[1][:want]
        kwargs = {}
        if root_moves:
            kwargs["root_moves"] = list(root_moves)
        if isinstance(self.proc, chess.engine.SimpleEngine):
            kwargs["multipv"] = max(want, int(CONFIG["ROOT_MULTIPV"]))
        elif multipv is not None:
            kwargs["multipv"] = want
        res = self.proc.analyse(board, limit, **kwargs)
        self.search_calls = getattr(self, "search_calls", 0) + 1
        lines = [i for i in (res if isinstance(res, list) else [res]) if isinstance(i, dict)]
        us = board.turn
        lines.sort(key=lambda i: -(eval_root(board, i, us)[0] if eval_root(board, i, us)[0] is not None else -1e9))
        self.ply_cache[key] = (kwargs.get("multipv", 1), lines)
        return lines[:want]

    def root_rows(self, board: chess.Board, lines: list, root: bool) -> list:
        """(move, root_cp, pv) for every line that starts with a legal move, best first."""
        out = []
        for info in lines:
            pv = info.get("pv")
            sc = self._score(info, root)
            if pv and sc is not None and pv[0] in board.legal_moves:
                out.append((pv[0], sc, pv))
        out.sort(key=lambda c: -c[1])
        return out

    def root_search(self, board: chess.Board, limit: chess.engine.Limit) -> list:
        """The one primary search of a ply: ROOT_MULTIPV lines from the root, as root-POV rows."""
        n = min(int(CONFIG["ROOT_MULTIPV"]), max(1, board.legal_moves.count()))
        return self.root_rows(board, self._search(board, limit, multipv=n), board.turn)

    def tail_limit(self) -> chess.engine.Limit:
        """The shared shallow pass for tail candidates (pressure, bait, blind spot, governor brain-fry)."""
        return chess.engine.Limit(depth=int(CONFIG["TAIL_DEPTH"]))

    def reply_lines(self, post: chess.Board, limit: chess.engine.Limit) -> list:
        """The opponent's replies after one of our moves, best for them first (one cached search per position)."""
        return [i for i in self._search(post, limit, multipv=int(CONFIG["ROOT_MULTIPV"]))
                if i.get("pv") and i["pv"][0] in post.legal_moves]
