    def blind_spot(self, board: chess.Board, move: chess.Move, verify_limit: chess.engine.Limit) -> dict:
        """Human blind-spot trap: after our move, Maia-2 at 2450 (or the heuristic human) predicts the opponent's top
        3 replies; their scores come from the one shared shallow reply search (TAIL_DEPTH). Everything is measured
        from OUR point of view (eval_root), so the floor test reads literally: we stay above BS_SAFE_FLOOR after the
        opponent's best reply. Returns {"blindspot": 1} (+400 cp, i.e. +32 Win%) when a natural reply (p > 25%)
        is worse for them than their best by more than BS_BLUNDER."""
        post = board.copy()
        post.push(move)
        if post.is_game_over() or self.proc is None:
            return {}
        root = board.turn
        try:
            lines = self.reply_lines(post, self.tail_limit())
            ours = [(i["pv"][0], self._score(i, root)) for i in lines]
            ours = [(m, c) for m, c in ours if c is not None]
            if not ours:
                return {}
            root_after_best = min(c for _, c in ours)  # the opponent picks what is worst for us
            if root_after_best <= CONFIG["BS_SAFE_FLOOR"]:
                return {}  # after their best reply we are at or below -80: not sound enough
            legal = {m.uci(): m for m in post.legal_moves}
            if self.human_model() is not None:
                probs = {u: p for u, p in self.reply_probs(post, [], CONFIG["BS_ELO"]).items() if u in legal}
            else:  # no Maia-2 installed: a heuristic human over the engine's own top replies (their point of view)
                probs = heuristic_reply_probs(post, [(m, -c) for m, c in ours[:8]])
            top3 = sorted(probs, key=lambda u: -probs[u])[:3]
            if not top3 or probs[top3[0]] <= CONFIG["BS_NATURAL_P"]:
                return {}  # no reply is natural enough to bank on
            after = {m.uci(): c for m, c in ours}
        except Exception:
            return {}
        trap = any(probs[u] > CONFIG["BS_NATURAL_P"] and u in after and after[u] - root_after_best > CONFIG["BS_BLUNDER"]
                   for u in top3)
        if not trap:
            return {}
        v = self.verify(board, move, verify_limit)  # VerifyFactor 1.4: the deeper check must agree we are sound
        return {"blindspot": 1} if v is not None and v > CONFIG["BS_SAFE_FLOOR"] else {}

    def verify(self, board: chess.Board, move: chess.Move, limit: chess.engine.Limit) -> int | None:
        post = board.copy()
        post.push(move)
        if post.is_game_over():
            return MATE_CP if post.is_checkmate() else 0
        lines = self._search(post, limit)
        return self._score(lines[0], board.turn) if lines else None
