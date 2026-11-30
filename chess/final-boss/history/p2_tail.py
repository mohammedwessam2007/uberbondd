    def bait(self, board: chess.Board, move: chess.Move, limit: chess.engine.Limit) -> dict:
        """An engineered blunder: leave something hanging where the obvious, greedy capture loses for them.
        Returns {"bait": swing in pawns} when grabbing the bait is much worse for the opponent than their best move.
        Their best reply comes from the shared (cached) reply search; only the grab itself needs its own look."""
        post = board.copy()
        post.push(move)
        us = board.turn
        hanging = _en_prise(post, us)
        if not hanging or post.is_game_over():
            return {}
        grabs = [m for m in post.legal_moves if m.to_square in hanging and post.is_capture(m)]
        if not grabs:
            return {}
        greedy = max(grabs, key=lambda m: VALUE[post.piece_type_at(m.to_square)])
        after_grab = post.copy()
        after_grab.push(greedy)
        try:
            if after_grab.is_checkmate():
                grab_cp = MATE_CP
            elif after_grab.is_game_over():
                grab_cp = 0
            else:
                grab_cp = self._score(self._search(after_grab, limit)[0], us)
            replies = self.reply_lines(post, limit)
            best_reply_cp = self._score(replies[0], us) if replies else None
        except Exception:
            return {}
        if grab_cp is None or best_reply_cp is None:
            return {}
        swing = grab_cp - best_reply_cp
        if swing >= 150:
            return {"bait": min(swing, 1000) / 100.0}
        return {}

    def pressure(self, board: chess.Board, move: chess.Move, limit: chess.engine.Limit) -> dict:
        """How hard is the position for the opponent after `move`? (codex 109 seen from their side). Uses the
        opponent's top 8 replies, sliced from the shared cached reply search."""
        post = board.copy()
        post.push(move)
        if post.is_game_over():
            return {}
        try:
            infos = self.reply_lines(post, limit)[:8]
        except Exception:
            return {}
        them = post.turn
        sc = sorted((x for x in (self._score(i, them) for i in infos) if x is not None), reverse=True)
        if len(sc) < 2 or abs(sc[0]) >= MATE_CP // 2:
            return {}
        out = {}
        if co_author(sc):
            out["co_author"] = 1  # item 11
        replies = [(i["pv"][0], self._score(i, them)) for i in infos if self._score(i, them) is not None]
        ev = expected_reply_loss(replies, self.reply_probs(post, replies))
        if ev > 0.5:
            out["trap_ev"] = round(ev, 2)  # brain-fry: the win% a human is expected to throw away right here
        losing = sum(1 for x in sc[1:] if sc[0] - x >= 150)
        if losing:
            out["trap_density"] = 10.0 * losing / (len(sc) - 1)
        gap = sc[0] - sc[1]
        if gap >= 100:
            out["only_move"] = min(gap, 400) / 100.0
        scored_replies = [(cp, m) for m, cp in replies]
        if scored_replies:
            best_s, best_m = max(scored_replies, key=lambda t: t[0])
            natural = [x for x, m in scored_replies if post.is_capture(m) or post.gives_check(m)]
            if natural and not (post.is_capture(best_m) or post.gives_check(best_m)) and best_s - max(natural) >= 150:
                out["magic"] = min(best_s - max(natural), 600) / 100.0  # the saving move is the one nobody looks at
        return out
