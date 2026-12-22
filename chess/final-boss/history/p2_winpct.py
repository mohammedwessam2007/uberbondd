
# ─────────────────────────────── root point of view + Win% boundary ───────────────────────────────
# Every engine score enters the decision layer through eval_root(): it is turned into (root_cp, root_wp) from the
# point of view of the side CHIMERA is choosing a move for, so no caller ever flips an opponent-POV sign itself.
WP_SLOPE = 0.00368208             # Lichess Win% sigmoid
CP_CLAMP = 10_000


def clamp_cp(cp: float) -> float:
    return max(-CP_CLAMP, min(CP_CLAMP, cp))


def mate_root_cp(mate_in: int, winning: bool) -> int:
    """A forced mate as a root-POV centipawn score: +-(10000 - |mate_in| * 10). Faster mates score higher."""
    v = CP_CLAMP - abs(int(mate_in)) * 10
    return v if winning else -v


def lichess_wp(cp: float) -> float:
    return 50.0 + 50.0 * (2.0 / (1.0 + math.exp(-WP_SLOPE * clamp_cp(cp))) - 1.0)


def root_wp(cp: float | None) -> float | None:
    """Win% of a root-POV centipawn score; anything in the mate band (|cp| >= MATE_CP / 2) is exactly 100 or 0."""
    if cp is None:
        return None
    if cp >= MATE_CP // 2:
        return 100.0
    if cp <= -(MATE_CP // 2):
        return 0.0
    return lichess_wp(cp)


def eval_root(board: chess.Board | None, info, root_color: bool) -> tuple[float, float] | tuple[None, None]:
    """One engine score -> (root_cp, root_wp) from `root_color`'s point of view. Mates map to
    +-(10000 - |mate_in| * 10) with root_wp 100.0 (winning) or 0.0 (losing) and skip the sigmoid; centipawn
    scores are clamped to +-10000 and mapped with the Lichess Win% sigmoid."""
    score = info.get("score") if isinstance(info, dict) else None
    if score is None:
        if board is not None and board.is_checkmate():
            winning = board.turn != root_color          # the side to move is the one that got mated
            return float(mate_root_cp(0, winning)), (100.0 if winning else 0.0)
        return None, None
    pov = score.pov(root_color)
    if pov.is_mate():
        winning = pov.score(mate_score=MATE_CP) > 0
        return float(mate_root_cp(pov.mate() or 0, winning)), (100.0 if winning else 0.0)
    cp = clamp_cp(float(pov.score()))
    return cp, lichess_wp(cp)

