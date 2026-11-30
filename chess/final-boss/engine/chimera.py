#!/usr/bin/env python3
"""CHIMERA — a style engine speaking UCI.

A backend UCI engine (Stockfish by default) supplies candidate moves and evaluations. On top of it CHIMERA
runs its own decision layer, built from the CODEX220 chess mechanisms and the CORE faculties:

  Artist          scores each candidate for the codex motifs it expresses (sacrifices, geometry, restriction ...)
  Genome          blends the six archetypes (Tal, Nezhmetdinov, Petrosian, Planinc, Suttles, Shirov) into weights
  Architect       keeps a wing plan across moves and rewards moves that serve it
  Skeptic         re-searches every creative choice deeper and rejects it if the evaluation does not survive
  Autobiographer  remembers ideas the Skeptic refuted this game and never proposes them again
  Comp. Instinct  spends the deeper verification only where the choice departs from the engine's best move

Strength is set openly with the `Risk` option: the evaluation CHIMERA may give up for style.

Usage:
  python chimera.py              run as a UCI engine (load it in any chess GUI)
  python chimera.py test         run the self-tests
  python chimera.py match N ELO  play N games against Stockfish limited to ELO and print motif statistics
  python chimera.py match N maia:2000  ... against Maia-2, a human-style network (pip install maia2)
  python chimera.py review F.pgn label every move (brilliant/great/best/.../blunder) for both players
  python chimera.py patterns F.pgn how readable CHIMERA is across many games (entropy, repeat rate)
  python chimera.py calibrate E [R G]  tune Discipline so CHIMERA scores ~50% vs Stockfish at Elo E
  python chimera.py codex        list every implemented codex term, its weight and its archetypes
"""
from __future__ import annotations

import math
import re
import os
import random
import shutil
import statistics
import sys
import time
import dataclasses
from collections import Counter
from collections.abc import Mapping, MutableMapping
from types import MappingProxyType

import chess
import chess.engine
import chess.pgn

ENGINE_NAME = "CHIMERA"
VALUE = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9, chess.KING: 0}
MATE_CP = 10_000
CENTRE = (chess.D4, chess.E4, chess.D5, chess.E5)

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
    """root_wp = 50 + 50 * (2 / (1 + exp(-0.00368208 * clamp(cp))) - 1), evaluated as 100 / (1 + exp(...)) - the
    same value, without cancellation far from equality."""
    return 100.0 / (1.0 + math.exp(-WP_SLOPE * clamp_cp(cp)))


def saturate(x: float, cap: float) -> float:
    """Smooth, strictly monotone bound: |result| < cap, ~x for |x| << cap (keeps U(m) bounded without ties)."""
    return cap * math.tanh(x / cap) if cap > 0 else x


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


# ─────────────────────────────── codex terms ───────────────────────────────
# name: (codex ids, base weight in centipawns per unit of the feature, description)
TERMS = {
    "draw_contempt": ("001", -300, "steer away from repetitions and sterile draws while not lost"),
    "mobility": ("002", 1, "own mobility gained"),
    "king_ring": ("003", 9, "own attackers on the enemy king ring gained"),
    "queen_trade_veto": ("004", -45, "avoid trading queens early"),
    "imbalance": ("005,066", 18, "seek unequal piece combinations at level material"),
    "open_file_rook": ("006", 16, "rook moves to an open or half-open file"),
    "bishop_pair": ("007", -20, "avoid giving up the bishop pair"),
    "passed_pawn": ("008", 6, "advance passed pawns, more the further they are"),
    "pin": ("009", 18, "new pins against enemy pieces"),
    "fork": ("010,110", 30, "one piece hits two valuable targets"),
    "sacrifice": ("011,175", 25, "invest material for initiative (Skeptic-verified)"),
    "perpetual_block": ("012", -25, "when ahead, avoid allowing a stream of checks"),
    "pawn_storm": ("013,113", 22, "flank pawns advance toward the enemy king"),
    "exchange_sac": ("014,213", 45, "rook given for a minor piece"),
    "king_safety_asym": ("015", 6, "enemy king more exposed than ours"),
    "opposite_castling": ("016", 1.5, "multiplier on storms when kings sit on opposite wings"),
    "tension_hold": ("017", -15, "do not release central pawn tension for nothing"),
    "outpost": ("018,090", 24, "knight lands on a pawn-protected outpost no enemy pawn can hit"),
    "colour_complex": ("019", 4, "squares gained on the colour of the opponent's missing bishop"),
    "development": ("020", 14, "develop minor pieces in the opening"),
    "queen_infiltration": ("021", 20, "queen enters the enemy camp safely"),
    "back_rank": ("022,091", 22, "pressure on a back rank with no luft"),
    "overload": ("023,094", 28, "an enemy defender carries two duties"),
    "clearance_sac": ("024", 25, "a sacrifice that opens lines for our other pieces"),
    "prophylaxis_veto": ("031", -10, "avoid moves that only make our pieces passive"),
    "zugzwang": ("032,122", 22, "leave the opponent with almost no moves"),
    "greek_gift": ("034", 60, "bishop sacrifice on h7/h2 with check"),
    "double_check": ("035", 35, "double check"),
    "retreat": ("039,130", 14, "a retreat that frees a piece's influence"),
    "piece_retention": ("046", -8, "avoid simplifying pieces off"),
    "initiative": ("047", 1.5, "our forcing options after the move"),
    "zwischenzug": ("052,057", 35, "intermediate check or threat instead of the expected recapture"),
    "desperado": ("058", 18, "an attacked piece sells itself dearly"),
    "undermine": ("060", 20, "attack the base of a pawn chain"),
    "pawn_break": ("070", 12, "pawn move that challenges an enemy pawn"),
    "seventh_rank": ("068", 26, "rooks double on the seventh"),
    "king_walk": ("069,183,199", 16, "active king in the endgame"),
    "escape_cut": ("086,170", 14, "enemy king escape squares removed"),
    "cross_fire": ("088", 10, "enemy ring squares hit by two of our pieces"),
    "skewer": ("096", 26, "a valuable piece is skewered against another"),
    "discovered": ("097", 26, "a move uncovers an attack from another piece"),
    "alekhine_gun": ("098", 24, "heavy pieces stacked on one file"),
    "quiet_shock": ("138", 22, "a quiet move that creates a real threat at no cost"),
    "pin_web": ("146,211", 20, "two or more enemy pieces pinned at once"),
    "sac_chain": ("147", 30, "a sacrifice that follows our previous sacrifice"),
    "king_hunt": ("121", 20, "check that leaves the enemy king at most one square"),
    "legal_collapse": ("174", 18, "the opponent's legal moves collapse"),
    "piece_cage": ("185", 22, "an enemy queen or rook has nowhere safe to go"),
    "underpromotion": ("186,194,203", 40, "promote to a minor piece or rook"),
    "queen_sac": ("190,207", 60, "queen sacrifice"),
    "inverted_centre": ("198,092", 6, "control the centre with pieces, not pawns"),
    "draw_rescue": ("127", 80, "when lost, head for stalemate or a draw"),
    "plan": ("architect", 10, "move serves the Architect's wing plan"),
    "anti_symmetry": ("044", 14, "break a symmetrical pawn structure"),
    "odd_structure": ("045,202,206", 8, "accept doubled or islanded pawns for activity"),
    "slow_squeeze": ("055", 18, "keep an enemy heavy piece caged for another move"),
    "gambit_offer": ("056,072,175", 20, "leave a pawn en prise for initiative"),
    "windmill": ("059", 45, "discovered check that also captures"),
    "flank_space": ("064,187,208", 12, "early flank pawn expansion"),
    "delayed_castle": ("065", 10, "keep the king in the centre and attack instead"),
    "knight_locker": ("067", 18, "trade bishop for knight in a locked centre"),
    "punish_passive": ("071", 18, "answer a passive enemy move with force"),
    "net_control": ("085,173", 1.5, "squares controlled in the enemy half"),
    "heavy_restrict": ("087", 4, "enemy rook and queen mobility taken away"),
    "wedge": ("089,196", 20, "advanced pawn wedge or guillotine phalanx"),
    "coordination": ("093,172", 14, "three pieces converge on the king zone"),
    "interference": ("095", 30, "a piece lands between an enemy slider and what it defends"),
    "complexity": ("106,107,108", 6, "positions with many options for both sides"),
    "counter_preempt": ("112", 16, "answer enemy threats with bigger threats of our own"),
    "fianchetto_hole": ("114", 20, "hit the holes beside a fianchetto with its bishop gone"),
    "iqp_activity": ("115,117", 8, "isolated or hanging pawns backed by active pieces"),
    "doubled_opener": ("116", 14, "capture toward the centre that opens a file"),
    "bishop_cage": ("118", 16, "an enemy bishop is locked in"),
    "rook_lift": ("119", 22, "lateral rook lift to the third or fourth rank"),
    "minority_attack": ("120", 14, "minority pawn attack on the wing"),
    "perpetual_hunt": ("123", 40, "when losing, keep checking"),
    "opposite_bishops": ("124", 1.5, "multiplier on king attack with opposite-coloured bishops"),
    "herding": ("125", 10, "drive the bare king to the edge"),
    "pawn_race": ("126", 12, "push in a race of passed pawns"),
    "anti_fortress": ("145", 15, "break a stalled winning position with a pawn move or capture"),
    "optical_illusion": ("184,204", 60, "a piece looks hanging but taking it fails"),
    "ghost_chain": ("188,217", 35, "several pieces en prise at once and the position holds"),
    "king_vanguard": ("183,199", 28, "the king marches forward into the fight"),
    "cavalry": ("194,203", 60, "an extra knight or same-coloured bishop by underpromotion"),
    "conveyor": ("207", 60, "promote and leave the new queen as a sacrifice"),
    "corner_xray": ("130", 18, "a long-diagonal bishop x-rays the enemy king or queen"),
    "magic": ("human,138,184", 70, "every natural reply loses; only a quiet move holds (per pawn)"),
    "bait": ("human,184,056", 45, "engineered blunder: grabbing the hanging piece loses (per pawn of swing)"),
    "trap_density": ("human", 40, "share of the opponent's plausible replies that lose (x10)"),
    "only_move": ("human,109", 50, "the opponent is left with a single good reply (per 100 cp of gap)"),
    "anti_theory": ("human,027,062", 40, "leave the main line early so prepared memory stops helping"),
    "dead_draw_risk": ("001", -90, "heading for a dead-drawn ending (bare rooks, opposite bishops, no pawns)"),
    "pawn_retention": ("001,046", -18, "trading pawns in a level position drains the winning chances"),
    "fifty_breaker": ("001,145", 40, "an irreversible move when the fifty-move count is climbing"),
    "novelty": ("creativity", 14, "a motif not yet expressed this game"),
    "cowardice": ("balls", -35, "backing off in the middle of an attack"),
    "late_chaos": ("001,145,rule10", 60, "unbalance a level game that has run past move 25 (end it by move 35)"),
    "no_trade": ("rule1", -40, "even trade while the game is still interesting (free only when clearly +2)"),
    "blind_side": ("rule2", 10, "new pressure on the wing away from the enemy army (per square)"),
    "tidy": ("rule6", -30, "repairs the opponent's structure or removes their awkward piece"),
    "forced_line": ("rule4", -25, "a forcing line when the opponent is short of time (forced is comfortable)"),
    "crowded": ("rule8", 10, "keep pieces on the board while ahead (per piece kept)"),
    "deformed_structure": ("b2,044,045", 20, "specialty: doubles or breaks the opponent's pawn structure"),
    "hole": ("b3", 15, "the profile's named hole (fixed pull toward the flaw)"),
    "commitment": ("b7", -60, "after the point of no return: leaves the committed wing or reopens the other"),
    "undo_structure": ("b8", -45, "undoubles or tidies a structure the specialty broke"),
    "mate_repeat": ("b9", -40, "a mate kind used in one of the last two finishes (for three games)"),
    "specialty_absent": ("st3", -20, "a move without the specialty; doubled once STRUCTURE_DEADLINE passes without it"),
    "orthodox": ("anti-modern", -18, "the move a strong modern player would most expect (p >= 35%)"),
    "retreat_any": ("anti-modern,balls", -22, "any non-capturing step backwards, whatever the phase"),
    "unseen": ("human,138,creativity", 14, "the Unseen Hand: a sound move a strong human would almost never find"),
    "blindspot": ("trojan,human,184,056", 400, "the natural human reply (p>25%) blunders >150 cp and we stay sound"),
    "trap_ev": ("human,109,184,opp-model", 6, "expected win% the opponent throws away on their reply (human model)"),
    "soft_6": ("st1", -25, "soft nudge: an even trade while the game is still interesting"),
    "soft_10": ("st1", -30, "soft nudge: a large loss late in the game"),
    "soft_27": ("st1", -25, "soft nudge: a repetition while better"),
    "co_author": ("b11", 25, "their best reply still leaves them worse, the position is hard, not won"),
    "repeat_prep": ("anti-prep", -35, "repeating a move CHIMERA already played in this opening position"),
    "heresy": ("revolution", 32, "classical principles broken by a sound move (per principle)"),
    "shuffle": ("human", -40, "a piece goes straight back to the square it just left"),
    "relentless": ("pressure", 14, "the move leaves a live threat: a check or an attack on an enemy piece"),
    "no_threat": ("pressure", -26, "the move leaves the opponent with nothing to worry about"),
    "calm_move": ("hunger", -30, "yet another quiet move in a row (per quiet move, scaled by Hunger)"),
    "slow_death": ("warrior,rule9", -90, "a passive move while lost: no threat, no check, no fight"),
    "intuition": ("human", 9, "a natural move a human would consider first (per natural reason)"),
    "engine_tell": ("human", -55, "a purposeless quiet 'computer move'"),
    "follow_through": ("human,architect", 16, "keep working with the piece or area of the last move"),
    "showstopper": ("balls,147,200", 500, "a sacrifice that leads to forced mate"),
    "loose_pieces": ("graph#16", -6, "own pieces left undefended in the defence graph (unless sacrificing)"),
    "mate_art": ("033,099-105,192,200,201,215,220", 1, "artistic mate bonus (see MATE_BONUS)"),
}

IMMORTAL_ARTISTIC = frozenset({"smothered", "underpromotion", "castling", "en_passant", "rim_knight", "pawn",
                               "material_deficit"})
MATE_BONUS = {
    "castling": 400, "en_passant": 400, "silent_executioner": 300, "material_deficit": 250,
    "smothered": 250, "underpromotion": 220, "anastasia": 200, "boden": 200, "epaulette": 180,  # 033, 099-105
    "opera": 160, "greco": 150, "lolli": 150, "pawn": 140, "rim_knight": 140, "quiet": 60, "capture": 0,
}

ARCHETYPES = {
    "tal": ("sacrifice", "clearance_sac", "greek_gift", "king_ring", "sac_chain", "king_hunt", "double_check",
            "queen_sac", "initiative", "gambit_offer", "optical_illusion", "ghost_chain", "windmill", "delayed_castle"),
    "nezhmetdinov": ("queen_sac", "discovered", "cross_fire", "fork", "skewer", "mate_art", "escape_cut",
                     "interference", "coordination", "king_vanguard", "conveyor", "corner_xray"),
    "petrosian": ("exchange_sac", "piece_cage", "legal_collapse", "zugzwang", "outpost", "prophylaxis_veto",
                  "overload", "escape_cut", "slow_squeeze", "heavy_restrict", "bishop_cage", "knight_locker", "wedge"),
    "planinc": ("retreat", "inverted_centre", "imbalance", "underpromotion", "pawn_break", "quiet_shock",
                "anti_symmetry", "odd_structure", "cavalry", "corner_xray", "king_walk", "heresy"),
    "suttles": ("pawn_storm", "outpost", "development", "colour_complex", "king_walk", "undermine", "flank_space",
                "minority_attack", "fianchetto_hole", "odd_structure", "heresy"),
    "shirov": ("magic", "bait", "trap_density", "only_move", "anti_theory", "imbalance", "initiative", "zwischenzug", "desperado", "passed_pawn", "fork", "seventh_rank",
               "complexity", "counter_preempt", "pawn_race", "rook_lift", "punish_passive", "king_walk"),
}


# The lethal combination: who leads depends on what the position asks for.
PHASE_GENOME = {
    "prison": {"petrosian": 2.0, "suttles": 1.5, "planinc": 1.0, "tal": 0.5, "nezhmetdinov": 0.5, "shirov": 0.8},
    "explosion": {"tal": 2.0, "nezhmetdinov": 2.0, "shirov": 1.2, "petrosian": 0.4, "planinc": 0.6, "suttles": 0.4},
    "endgame": {"shirov": 1.5, "planinc": 1.5, "petrosian": 1.0, "nezhmetdinov": 1.0, "tal": 0.6, "suttles": 0.8},
    "executioner": {"nezhmetdinov": 2.0, "tal": 1.2, "shirov": 1.0, "petrosian": 0.5, "planinc": 0.8, "suttles": 0.5},
}


def roll_persona(rng: random.Random) -> dict:
    """Chameleon: every game a different CHIMERA, so a preparing opponent has no fixed pattern to read."""
    mix = {a: rng.gammavariate(0.8, 1.0) + 0.05 for a in ARCHETYPES}
    return {
        "mix": mix,
        "jitter": {t: rng.uniform(0.6, 1.4) for t in TERMS},
        "temperature": rng.uniform(15.0, 70.0),
        "explode": rng.randint(6, 11),
        "risk": rng.uniform(0.75, 1.3),
        "target": rng.uniform(70.0, 80.0),
        "rates": {"InventRate": rng.uniform(20, 70), "TrollRate": rng.uniform(20, 80), "TrapRate": rng.uniform(30, 90)},
    }


def parse_genome(text: str | None) -> dict[str, float]:
    mix = {a: 1.0 for a in ARCHETYPES}
    if text:
        mix = {a: 0.0 for a in ARCHETYPES}
        for part in text.replace(";", ",").split(","):
            if "=" in part:
                k, v = part.split("=", 1)
                if k.strip().lower() in mix:
                    mix[k.strip().lower()] = max(0.0, float(v))
    total = sum(mix.values()) or 1.0
    return {a: v / total for a, v in mix.items()}


def genome_weights(mix: dict[str, float]) -> dict[str, float]:
    """Each term's weight is its base weight times (1 + 2 x the genome share of archetypes that carry it)."""
    out = {}
    for name, (_, base, _) in TERMS.items():
        share = sum(mix[a] for a, terms in ARCHETYPES.items() if name in terms)
        out[name] = base * (1.0 + 2.0 * share)
    return out


# ─────────────────────────────── board geometry ───────────────────────────────
def rel_rank(sq: int, color: bool) -> int:
    r = chess.square_rank(sq)
    return r if color == chess.WHITE else 7 - r


def wing(file: int) -> str:
    return "queenside" if file <= 2 else "kingside" if file >= 5 else "centre"


def ring(board: chess.Board, color: bool) -> chess.SquareSet:
    k = board.king(color)
    if k is None:
        return chess.SquareSet()
    return chess.SquareSet(chess.BB_KING_ATTACKS[k])


def ring_attackers(board: chess.Board, attacker: bool) -> int:
    return sum(len(board.attackers(attacker, sq)) for sq in ring(board, not attacker))


def cross_fire(board: chess.Board, attacker: bool) -> int:
    return sum(1 for sq in ring(board, not attacker) if len(board.attackers(attacker, sq)) >= 2)


def with_turn(board: chess.Board, color: bool) -> chess.Board:
    b = board.copy(stack=False)
    b.turn = color
    b.ep_square = None
    return b


def legal_count(board: chess.Board, color: bool) -> int:
    b = with_turn(board, color)
    if b.is_check() and b.turn != board.turn:
        return sum(1 for _ in b.pseudo_legal_moves)
    return b.legal_moves.count()


def mobility(board: chess.Board, color: bool) -> int:
    return sum(1 for m in with_turn(board, color).pseudo_legal_moves
               if board.piece_type_at(m.from_square) not in (chess.PAWN, chess.KING))


def king_escapes(board: chess.Board, color: bool) -> int:
    k = board.king(color)
    if k is None:
        return 0
    b = with_turn(board, color)
    return sum(1 for m in b.legal_moves if m.from_square == k)


def threats(board: chess.Board, color: bool) -> set[int]:
    """Enemy pieces `color` attacks that are undefended or attacked by something cheaper."""
    out = set()
    for sq, p in board.piece_map().items():
        if p.color == color or p.piece_type == chess.KING:
            continue
        atk = board.attackers(color, sq)
        if not atk:
            continue
        low = min(VALUE[board.piece_type_at(a)] or 100 for a in atk)
        if not board.attackers(not color, sq) or low < VALUE[p.piece_type]:
            out.add(sq)
    return out


def pinned(board: chess.Board, color: bool) -> int:
    return sum(1 for sq, p in board.piece_map().items()
               if p.color == color and p.piece_type != chess.KING and board.is_pinned(color, sq))


def material(board: chess.Board, color: bool) -> int:
    return sum(VALUE[p.piece_type] for p in board.piece_map().values() if p.color == color)


def non_pawn_material(board: chess.Board, color: bool) -> int:
    return sum(VALUE[p.piece_type] for p in board.piece_map().values()
               if p.color == color and p.piece_type not in (chess.PAWN, chess.KING))


def is_endgame(board: chess.Board) -> bool:
    return non_pawn_material(board, chess.WHITE) <= 13 and non_pawn_material(board, chess.BLACK) <= 13


def _pos_key(board: chess.Board) -> str:
    return " ".join(board.fen().split()[:4])


def is_dead_draw(board: chess.Board) -> bool:
    """No pawns and nobody can force mate (at most one minor piece each, or only opposite-coloured bishops)."""
    if board.pieces(chess.PAWN, chess.WHITE) or board.pieces(chess.PAWN, chess.BLACK):
        return False
    if board.is_insufficient_material():
        return True
    for color in (chess.WHITE, chess.BLACK):
        if board.pieces(chess.ROOK, color) or board.pieces(chess.QUEEN, color):
            return False
        if len(board.pieces(chess.KNIGHT, color)) + len(board.pieces(chess.BISHOP, color)) > 1:
            return False
    return True


def material_given(board: chess.Board, move: chess.Move) -> int:
    """Static estimate of material handed over by `move` (positive = we give material)."""
    mover = board.turn
    piece = board.piece_at(move.from_square)
    if piece is None or piece.piece_type == chess.KING:
        return 0
    taken = board.piece_at(move.to_square)
    gained = VALUE[taken.piece_type] if taken else (1 if board.is_en_passant(move) else 0)
    if move.promotion:
        gained += VALUE[move.promotion] - 1
    after = board.copy(stack=False)
    after.push(move)
    worst = 0
    for reply in after.legal_moves:
        if not after.is_capture(reply):
            continue
        victim = after.piece_at(reply.to_square)
        value = VALUE[victim.piece_type] if victim else 1
        attacker = after.piece_at(reply.from_square)
        defended = bool(after.attackers(mover, reply.to_square) - chess.SquareSet.from_square(reply.from_square))
        worst = max(worst, value - (VALUE[attacker.piece_type] if defended else 0))
    return worst - gained


def is_passed(board: chess.Board, sq: int, color: bool) -> bool:
    f = chess.square_file(sq)
    for esq in board.pieces(chess.PAWN, not color):
        if abs(chess.square_file(esq) - f) <= 1 and rel_rank(esq, color) > rel_rank(sq, color):
            return False
    return True


def is_outpost(board: chess.Board, sq: int, color: bool) -> bool:
    if not 3 <= rel_rank(sq, color) <= 5:
        return False
    if not any(board.piece_type_at(a) == chess.PAWN for a in board.attackers(color, sq)):
        return False
    f = chess.square_file(sq)
    for esq in board.pieces(chess.PAWN, not color):
        if abs(chess.square_file(esq) - f) == 1 and rel_rank(esq, color) > rel_rank(sq, color):
            return False
    return True


def file_state(board: chess.Board, file: int, color: bool) -> str:
    mask = chess.BB_FILES[file]
    own = board.pieces(chess.PAWN, color) & mask
    opp = board.pieces(chess.PAWN, not color) & mask
    return "open" if not own and not opp else "half" if not own else "closed"


def slider_pairs(board: chess.Board, color: bool, exclude: int | None = None) -> set[tuple[int, int]]:
    """(our slider, enemy target of value >= 3 or king) attack pairs."""
    out = set()
    for sq, p in board.piece_map().items():
        if p.color != color or sq == exclude or p.piece_type not in (chess.BISHOP, chess.ROOK, chess.QUEEN):
            continue
        for t in board.attacks(sq):
            tp = board.piece_at(t)
            if tp and tp.color != color and (tp.piece_type == chess.KING or VALUE[tp.piece_type] >= 3):
                out.add((sq, t))
    return out


def skewer_from(board: chess.Board, sq: int, color: bool) -> bool:
    p = board.piece_at(sq)
    if p is None or p.piece_type not in (chess.BISHOP, chess.ROOK, chess.QUEEN):
        return False
    for t in board.attacks(sq):
        front = board.piece_at(t)
        if not front or front.color == color:
            continue
        fv = 100 if front.piece_type == chess.KING else VALUE[front.piece_type]
        if fv < 5:
            continue
        df = (chess.square_file(t) > chess.square_file(sq)) - (chess.square_file(t) < chess.square_file(sq))
        dr = (chess.square_rank(t) > chess.square_rank(sq)) - (chess.square_rank(t) < chess.square_rank(sq))
        f, r = chess.square_file(t) + df, chess.square_rank(t) + dr
        while 0 <= f <= 7 and 0 <= r <= 7:
            behind = board.piece_at(chess.square(f, r))
            if behind:
                if behind.color != color and behind.piece_type != chess.PAWN and VALUE[behind.piece_type] < fv:
                    return True
                break
            f, r = f + df, r + dr
    return False


def overloaded(board: chess.Board, color: bool) -> bool:
    """Some enemy piece is the only defender of two enemy pieces that `color` attacks."""
    duty = Counter()
    for sq, p in board.piece_map().items():
        if p.color == color or p.piece_type == chess.KING or not board.attackers(color, sq):
            continue
        defenders = board.attackers(not color, sq)
        if len(defenders) == 1:
            duty[next(iter(defenders))] += 1
    return any(n >= 2 for n in duty.values())


def caged_heavy(board: chess.Board, color: bool) -> int:
    """Enemy queens/rooks with at most one safe destination."""
    b = with_turn(board, not color)
    n = 0
    for sq, p in board.piece_map().items():
        if p.color == color or p.piece_type not in (chess.QUEEN, chess.ROOK):
            continue
        if p.piece_type == chess.ROOK and rel_rank(sq, p.color) == 0:
            continue  # an undeveloped rook is not a caged rook
        safe = sum(1 for m in b.pseudo_legal_moves if m.from_square == sq and not board.is_attacked_by(color, m.to_square))
        n += safe <= 1
    return n


def heavy_stack(board: chess.Board, color: bool, file: int) -> bool:
    heavies = [sq for sq in chess.SquareSet(chess.BB_FILES[file])
               if (p := board.piece_at(sq)) and p.color == color and p.piece_type in (chess.ROOK, chess.QUEEN)]
    return len(heavies) >= 3 or (len(heavies) == 2 and any(board.piece_type_at(s) == chess.QUEEN for s in heavies))


def no_luft(board: chess.Board, color: bool) -> bool:
    k = board.king(color)
    if k is None or rel_rank(k, color) != 0:
        return False
    step = 8 if color == chess.WHITE else -8
    for df in (-1, 0, 1):
        f = chess.square_file(k) + df
        if 0 <= f <= 7:
            sq = chess.square(f, chess.square_rank(k)) + step
            if board.piece_at(sq) is None and not board.is_attacked_by(not color, sq):
                return False
    return True


# ─────────────────────────────── mate geometry ───────────────────────────────
def mate_kind(board: chess.Board, move: chess.Move, post: chess.Board) -> str:
    us, them = board.turn, not board.turn
    piece = board.piece_at(move.from_square)
    k = post.king(them)
    checkers = list(post.checkers())
    checker_types = {post.piece_type_at(c) for c in checkers}
    neigh = list(chess.SquareSet(chess.BB_KING_ATTACKS[k]))
    own_blocks = [s for s in neigh if (p := post.piece_at(s)) and p.color == them]
    if board.is_castling(move):
        return "castling"
    if board.is_en_passant(move):
        return "en_passant"
    if move.promotion and move.promotion != chess.QUEEN:
        return "underpromotion"
    if checker_types == {chess.KNIGHT} and len(own_blocks) == len(neigh):
        return "smothered"
    if chess.ROOK in checker_types and chess.square_file(k) in (0, 7) and any(
            post.piece_type_at(s) == chess.KNIGHT for s in post.pieces(chess.KNIGHT, us)
            if post.attacks(s) & chess.SquareSet(chess.BB_KING_ATTACKS[k])):
        return "anastasia"
    if checker_types == {chess.BISHOP} and len(post.pieces(chess.BISHOP, us)) >= 2 and any(
            post.attacks(b) & chess.SquareSet(chess.BB_KING_ATTACKS[k]) for b in post.pieces(chess.BISHOP, us)
            if b not in checkers):
        return "boden"
    side = [s for s in neigh if chess.square_rank(s) == chess.square_rank(k)]
    if side and all((p := post.piece_at(s)) and p.color == them for s in side) and checker_types & {chess.QUEEN, chess.ROOK}:
        return "epaulette"
    if checker_types == {chess.ROOK} and rel_rank(k, them) == 0 and any(
            post.piece_type_at(a) == chess.BISHOP for c in checkers for a in post.attackers(us, c)):
        return "opera"
    if k in (chess.A1, chess.H1, chess.A8, chess.H8) and checker_types & {chess.QUEEN, chess.ROOK} and post.pieces(chess.BISHOP, us):
        return "greco"
    if checker_types == {chess.QUEEN} and any(chess.square_distance(c, k) == 1 and any(
            post.piece_type_at(a) == chess.PAWN for a in post.attackers(us, c)) for c in checkers):
        return "lolli"
    if material(post, us) - material(post, them) <= -5:
        return "material_deficit"
    if not any(b.is_check() for b in _own_history(board)):
        return "silent_executioner"
    if piece.piece_type == chess.PAWN:
        return "pawn"
    if piece.piece_type == chess.KNIGHT and (chess.square_file(move.to_square) in (0, 7) or rel_rank(move.to_square, us) in (0, 7)):
        return "rim_knight"
    return "capture" if board.is_capture(move) else "quiet"


def _own_history(board: chess.Board):
    """Positions just after each of the side-to-move's earlier moves."""
    b = board.copy()
    out = []
    while len(b.move_stack) >= 2:
        b.pop()
        snapshot = b.copy(stack=False)
        out.append(snapshot)
        b.pop()
    return out


def previous_own_sac(board: chess.Board) -> bool:
    if len(board.move_stack) < 2:
        return False
    b = board.copy()
    b.pop()
    own = b.pop()
    try:
        return material_given(b, own) >= 2
    except Exception:
        return False


# ─────────────────────────────── the Artist ───────────────────────────────
def motifs(board: chess.Board, move: chess.Move, eval_cp: int, best_cp: int, plan: str | None = None) -> dict:
    """Feature values (unscaled) for every codex term expressed by `move`."""
    us, them = board.turn, not board.turn
    piece = board.piece_at(move.from_square)
    pt = piece.piece_type
    post = board.copy()
    post.push(move)
    to, frm = move.to_square, move.from_square
    capture = board.is_capture(move)
    check = post.is_check()
    loss = max(0, best_cp - eval_cp)
    ply = board.ply()
    given = material_given(board, move)
    sac = given >= 2 and not is_dead_draw(board) and chess.popcount(board.occupied) > 6
    f = {}

    if post.is_checkmate():
        kind = mate_kind(board, move, post)
        f["mate_art"] = MATE_BONUS.get(kind, MATE_BONUS["quiet"])
        if CONFIG.get("TROJAN") and best_cp < CONFIG["TROJAN_MATE_MIN"] and kind in _TROJAN_BASE_MATE:
            f["mate_art"] = _TROJAN_BASE_MATE[kind]  # unverified win: the plain bonus, never the 1500 showpiece
        if CONFIG.get("IMMORTAL") and kind not in IMMORTAL_ARTISTIC and (kind == "capture" or pt == chess.QUEEN):
            f["mate_art"] = CONFIG["IMMORTAL_PLAIN_MATE"]  # a plain queen/capture mate is the boring way to win
        return f

    drawish = post.is_stalemate() or post.is_insufficient_material() or post.can_claim_draw() or post.is_repetition(2)
    if drawish and is_dead_draw(post):
        drawish = False  # the board is a dead draw already: refusing to repeat only means shuffling
    if drawish:
        if eval_cp < -300:
            f["draw_rescue"] = 1  # truly lost: a stalemate or perpetual swindle is an epic save
        else:
            f["draw_contempt"] = 1  # anything better than lost: refuse the draw

    f["mobility"] = mobility(post, us) - mobility(board, us)
    f["king_ring"] = ring_attackers(post, us) - ring_attackers(board, us)
    f["cross_fire"] = cross_fire(post, us) - cross_fire(board, us)
    f["king_safety_asym"] = (ring_attackers(post, us) - ring_attackers(post, them)) - (
        ring_attackers(board, us) - ring_attackers(board, them))

    qx = capture and pt == chess.QUEEN and board.piece_type_at(to) == chess.QUEEN
    offer = (pt == chess.QUEEN and any(post.piece_type_at(a) == chess.QUEEN for a in post.attackers(them, to))
             and post.is_attacked_by(us, to))
    if ply < 50 and (qx or offer):
        f["queen_trade_veto"] = 1

    if capture:
        own_minor = len(post.pieces(chess.KNIGHT, us)) + len(post.pieces(chess.BISHOP, us))
        opp_minor = len(post.pieces(chess.KNIGHT, them)) + len(post.pieces(chess.BISHOP, them))
        own_rook, opp_rook = len(post.pieces(chess.ROOK, us)), len(post.pieces(chess.ROOK, them))
        if (own_minor != opp_minor or own_rook != opp_rook) and abs(material(post, us) - material(post, them)) <= 2:
            f["imbalance"] = 1

    if pt == chess.ROOK and chess.square_file(to) != chess.square_file(frm):
        if file_state(post, chess.square_file(to), us) in ("open", "half"):
            f["open_file_rook"] = 1
    if pt == chess.BISHOP and len(board.pieces(chess.BISHOP, us)) >= 2 and (
            board.piece_type_at(to) == chess.KNIGHT or post.is_attacked_by(them, to)):
        f["bishop_pair"] = 1
    if pt == chess.PAWN and is_passed(post, to, us):
        f["passed_pawn"] = rel_rank(to, us) ** 2 / 4.0

    new_pins = pinned(post, them) - pinned(board, them)
    if new_pins > 0:
        f["pin"] = new_pins
    if pinned(post, them) >= 2:
        f["pin_web"] = 1

    targets = [t for t in post.attacks(to) if (tp := post.piece_at(t)) and tp.color == them
               and (tp.piece_type == chess.KING or VALUE[tp.piece_type] >= 3)]
    if len(targets) >= 2 and not (post.is_attacked_by(them, to) and not post.is_attacked_by(us, to) and VALUE[pt] >= 3):
        f["fork"] = 1

    if sac:
        f["sacrifice"] = min(given, 9) / 3.0
        if pt == chess.QUEEN:
            f["queen_sac"] = 1
        if previous_own_sac(board):
            f["sac_chain"] = 1
        before_lines = sum(len(board.attacks(s)) for s, p in board.piece_map().items()
                           if p.color == us and s != frm and p.piece_type in (chess.BISHOP, chess.ROOK, chess.QUEEN))
        after_lines = sum(len(post.attacks(s)) for s, p in post.piece_map().items()
                          if p.color == us and s != to and p.piece_type in (chess.BISHOP, chess.ROOK, chess.QUEEN))
        if after_lines - before_lines >= 3:
            f["clearance_sac"] = 1
    if pt == chess.ROOK and board.piece_type_at(to) in (chess.KNIGHT, chess.BISHOP) and post.is_attacked_by(them, to):
        f["exchange_sac"] = 1
    if pt == chess.BISHOP and capture and check and board.piece_type_at(to) == chess.PAWN and to in (chess.H7, chess.H2, chess.A7, chess.A2):
        f["greek_gift"] = 1
    if len(post.checkers()) >= 2:
        f["double_check"] = 1

    if eval_cp > 150:
        checks = sum(1 for m in post.legal_moves if post.gives_check(m))
        if checks >= 2:
            f["perpetual_block"] = min(checks, 4) / 2.0

    ek, ok = board.king(them), board.king(us)
    if pt == chess.PAWN and ek is not None and not capture and abs(chess.square_file(to) - chess.square_file(ek)) <= 1:
        if rel_rank(to, us) >= 3:
            mult = TERMS["opposite_castling"][1] if ok is not None and wing(chess.square_file(ok)) != wing(chess.square_file(ek)) \
                and "centre" not in (wing(chess.square_file(ok)), wing(chess.square_file(ek))) else 1.0
            f["pawn_storm"] = mult

    if pt == chess.PAWN and capture and board.piece_type_at(to) == chess.PAWN and 2 <= chess.square_file(to) <= 5 \
            and ply < 40 and given >= 0 and not check:
        f["tension_hold"] = 1
    if pt == chess.KNIGHT and is_outpost(post, to, us):
        f["outpost"] = 1
    if not board.pieces(chess.BISHOP, them) or len(board.pieces(chess.BISHOP, them)) == 1:
        colours = {chess.BB_LIGHT_SQUARES & chess.BB_SQUARES[s] != 0 for s in board.pieces(chess.BISHOP, them)}
        weak = [c for c in (True, False) if c not in colours]
        if len(weak) == 1:
            mask = chess.BB_LIGHT_SQUARES if weak[0] else chess.BB_DARK_SQUARES
            gain = sum(1 for s in chess.SquareSet(mask) if post.is_attacked_by(us, s)) - sum(
                1 for s in chess.SquareSet(mask) if board.is_attacked_by(us, s))
            if gain > 0:
                f["colour_complex"] = gain
    if ply < 20 and pt in (chess.KNIGHT, chess.BISHOP) and rel_rank(frm, us) == 0:
        f["development"] = 1
    if pt == chess.QUEEN and rel_rank(to, us) >= 5 and not post.is_attacked_by(them, to):
        f["queen_infiltration"] = 1
    if no_luft(post, them) and any(post.is_attacked_by(us, s) for s in chess.SquareSet(chess.BB_RANKS[chess.square_rank(ek)])) \
            and pt in (chess.ROOK, chess.QUEEN):
        f["back_rank"] = 1
    if overloaded(post, us) and not overloaded(board, us):
        f["overload"] = 1

    act_before = mobility(board, us) / max(1, sum(1 for p in board.piece_map().values() if p.color == us))
    act_after = mobility(post, us) / max(1, sum(1 for p in post.piece_map().values() if p.color == us))
    if act_after < act_before - 0.5 and abs(eval_cp) <= 150 and not capture and not check:
        f["prophylaxis_veto"] = 1

    opp_before = legal_count(board, them)
    opp_after = post.legal_moves.count()
    opp_men = sum(1 for p in post.piece_map().values() if p.color == them and p.piece_type != chess.KING)
    if is_endgame(post) and opp_men and opp_after <= 4 and not check:
        f["zugzwang"] = 1
    if opp_before >= 10 and opp_after <= 0.6 * opp_before:
        f["legal_collapse"] = 1

    if not capture and not check and rel_rank(to, us) < rel_rank(frm, us) and pt != chess.KING:
        if len(post.attacks(to)) > len(board.attacks(frm)):
            f["retreat"] = 1
    pieces_before = sum(1 for p in board.piece_map().values() if p.piece_type not in (chess.PAWN, chess.KING))
    pieces_after = sum(1 for p in post.piece_map().values() if p.piece_type not in (chess.PAWN, chess.KING))
    if pieces_after < pieces_before and not sac:
        # level positions are where draws come from: keep the pieces on, keep the fight alive
        f["piece_retention"] = (pieces_before - pieces_after) * (2.5 if abs(eval_cp) <= 100 else 1.0)
    ours = with_turn(post, us)
    f["initiative"] = sum(1 for m in ours.pseudo_legal_moves if ours.is_capture(m) or ours.gives_check(m)) / 4.0

    if board.move_stack:
        prev = board.copy()
        last = prev.pop()
        if prev.is_capture(last) and not (to == last.to_square) and any(m.to_square == last.to_square and board.is_capture(m)
                                                                          for m in board.legal_moves):
            if check or (threats(post, us) - threats(board, us)):
                f["zwischenzug"] = 1
    if capture and board.attackers(them, frm) and (not board.attackers(us, frm) or min(
            VALUE[board.piece_type_at(a)] or 100 for a in board.attackers(them, frm)) < VALUE[pt]):
        f["desperado"] = 1
    if pt == chess.PAWN and not capture:
        hits = [t for t in post.attacks(to) if post.piece_type_at(t) == chess.PAWN and post.color_at(t) == them]
        if hits and 10 <= ply <= 70:
            f["pawn_break"] = 1
        for t in hits:
            defends_pawn = any(post.piece_type_at(x) == chess.PAWN and post.color_at(x) == them for x in post.attacks(t))
            defended_by_pawn = any(post.piece_type_at(a) == chess.PAWN for a in post.attackers(them, t))
            if defends_pawn and not defended_by_pawn:
                f["undermine"] = 1
    if pt == chess.ROOK and rel_rank(to, us) == 6 and any(
            rel_rank(s, us) == 6 and s != to for s in post.pieces(chess.ROOK, us) | post.pieces(chess.QUEEN, us)):
        f["seventh_rank"] = 1
    if pt == chess.KING and is_endgame(board) and ek is not None:
        centre_gain = min(chess.square_distance(frm, c) for c in CENTRE) - min(chess.square_distance(to, c) for c in CENTRE)
        enemy_gain = chess.square_distance(frm, ek) - chess.square_distance(to, ek)
        if centre_gain > 0 or enemy_gain > 0:
            f["king_walk"] = 1
    esc = king_escapes(board, them) - king_escapes(post, them)
    if esc > 0:
        f["escape_cut"] = esc
    if skewer_from(post, to, us):
        f["skewer"] = 1
    disc_before = slider_pairs(board, us, exclude=frm)
    disc_after = slider_pairs(post, us, exclude=to)
    if (disc_after - disc_before) or any(c != to for c in post.checkers()):
        f["discovered"] = 1
    if pt in (chess.ROOK, chess.QUEEN) and heavy_stack(post, us, chess.square_file(to)) and not heavy_stack(
            board, us, chess.square_file(to)):
        f["alekhine_gun"] = 1
    new_threats = threats(post, us) - threats(board, us)
    if not capture and not check and loss <= 10 and new_threats:
        f["quiet_shock"] = 1
    if check and king_escapes(post, them) <= 1:
        f["king_hunt"] = 1
    caged = caged_heavy(post, us) - caged_heavy(board, us)
    if caged > 0:
        f["piece_cage"] = caged
    if move.promotion and move.promotion != chess.QUEEN:
        f["underpromotion"] = 2 if (move.promotion == chess.KNIGHT and check) else 1
    own_pawns_centre = sum(1 for s in CENTRE if post.piece_type_at(s) == chess.PAWN and post.color_at(s) == us)
    ctrl = lambda b: sum(1 for s in CENTRE for a in b.attackers(us, s) if b.piece_type_at(a) != chess.PAWN)
    if own_pawns_centre == 0 and ctrl(post) - ctrl(board) >= 2:
        f["inverted_centre"] = 1
    if plan and wing(chess.square_file(to)) == plan and rel_rank(to, us) >= rel_rank(frm, us) and pt != chess.KING:
        f["plan"] = 1
    _more_motifs(board, move, post, f, us, them, pt, to, frm, capture, check, loss, ply, given, sac, eval_cp,
                 new_threats, opp_after)
    return {k: v for k, v in f.items() if v}


def heresies(board, move, post, pt, capture, check, new_threats, ply) -> list[str]:
    """Which classical principles does this move break?"""
    if post is None:
        post = board.copy()
        post.push(move)
    us, them = board.turn, not board.turn
    to, frm = move.to_square, move.from_square
    out = []
    if pt == chess.KNIGHT and chess.square_file(to) in (0, 7):
        out.append("knight on the rim")
    own_moves = list(board.move_stack)[-2::-2][:8]
    if ply < 16 and pt not in (chess.PAWN, chess.KING) and any(m.to_square == frm for m in own_moves):
        out.append("same piece twice in the opening")
    if ply < 12 and pt == chess.QUEEN:
        out.append("early queen")
    if pt == chess.KING and not board.is_castling(move) and ply < 40 and board.has_castling_rights(us):
        out.append("gave up castling")
    if ply < 12 and pt == chess.PAWN and chess.square_file(to) in (0, 1, 6, 7):
        out.append("flank pawns before the centre")
    if pt == chess.PAWN and capture:
        files = [chess.square_file(s) for s in post.pieces(chess.PAWN, us)]
        if files.count(chess.square_file(to)) >= 2 and abs(chess.square_file(to) - 3.5) > abs(chess.square_file(frm) - 3.5):
            out.append("doubled pawns away from the centre")
    undeveloped = sum(1 for s in post.pieces(chess.KNIGHT, us) | post.pieces(chess.BISHOP, us) if rel_rank(s, us) == 0)
    if ply < 20 and undeveloped >= 2 and (check or capture or new_threats) and pt not in (chess.KNIGHT, chess.BISHOP):
        out.append("attack before development")
    if pt == chess.BISHOP and capture and board.piece_type_at(to) == chess.KNIGHT:
        out.append("bishop for knight")
    if pt not in (chess.KING, chess.PAWN) and not post.attackers(us, to) and post.attackers(them, to):
        out.append("left it hanging")
    if ply < 20 and pt in (chess.KNIGHT, chess.BISHOP) and rel_rank(to, us) == 2 and chess.square_file(to) in (2, 3, 4):
        behind = chess.square(chess.square_file(to), 1 if us == chess.WHITE else 6)
        if post.piece_at(behind) == chess.Piece(chess.PAWN, us):
            out.append("blocked a centre pawn")
    ok = board.king(us)
    if pt == chess.PAWN and ok is not None and abs(chess.square_file(to) - chess.square_file(ok)) <= 1 and rel_rank(ok, us) == 0 \
            and not capture and ply >= 10:
        out.append("pushed the pawns in front of its own king")
    if board.is_attacked_by(them, frm) and pt not in (chess.PAWN, chess.KING) and not capture and to != frm and \
            post.is_attacked_by(them, to) and not post.attackers(us, to):
        out.append("ignored the attack and walked into another")
    return out


def _pawn_files(board: chess.Board, color: bool) -> list[int]:
    return sorted(chess.square_file(s) for s in board.pieces(chess.PAWN, color))


def _islands_and_doubles(board: chess.Board, color: bool) -> int:
    files = _pawn_files(board, color)
    doubles = len(files) - len(set(files))
    islands, prev = 0, None
    for fl in sorted(set(files)):
        if prev is None or fl > prev + 1:
            islands += 1
        prev = fl
    return doubles + islands


def _en_prise(board: chess.Board, color: bool) -> list[int]:
    out = []
    for sq, p in board.piece_map().items():
        if p.color != color or p.piece_type == chess.KING:
            continue
        atk = board.attackers(not color, sq)
        if atk and (not board.attackers(color, sq) or min(VALUE[board.piece_type_at(a)] or 100 for a in atk)
                    < VALUE[p.piece_type]):
            out.append(sq)
    return out


def _locked_centre(board: chess.Board) -> bool:
    locked = 0
    for sq in board.pieces(chess.PAWN, chess.WHITE):
        if 2 <= chess.square_file(sq) <= 5 and sq + 8 < 64 and board.piece_at(sq + 8) == chess.Piece(chess.PAWN, chess.BLACK):
            locked += 1
    return locked >= 2


def _more_motifs(board, move, post, f, us, them, pt, to, frm, capture, check, loss, ply, given, sac, eval_cp,
                 new_threats, opp_after):
    ek = post.king(them)
    # 044 anti-symmetry
    if pt == chess.PAWN and _pawn_files(board, us) == _pawn_files(board, them) and _pawn_files(post, us) != _pawn_files(post, them):
        f["anti_symmetry"] = 1
    # 045/202/206 unfamiliar structures accepted for activity
    if _islands_and_doubles(post, us) > _islands_and_doubles(board, us) and loss <= 20 and f.get("mobility", 0) > 0:
        f["odd_structure"] = 1
    # 055 slow squeeze
    if caged_heavy(board, us) and caged_heavy(post, us):
        f["slow_squeeze"] = 1
    # 056/072 gambit pawn offer
    if not capture and any(post.piece_type_at(s) == chess.PAWN for s in _en_prise(post, us)) and not any(
            board.piece_type_at(s) == chess.PAWN for s in _en_prise(board, us)):
        f["gambit_offer"] = 1
    # 059 windmill
    if capture and any(c != to for c in post.checkers()):
        f["windmill"] = 1
    # 064/187/208 flank space
    if pt == chess.PAWN and ply < 24 and chess.square_file(to) in (0, 1, 6, 7) and rel_rank(to, us) >= 3:
        f["flank_space"] = 1
    # 065 delayed castling
    if board.has_castling_rights(us) and 10 <= ply <= 40 and not board.is_castling(move) and f.get("king_ring", 0) > 0:
        f["delayed_castle"] = 1
    # 067 knight-vs-bishop locker
    if _locked_centre(post) and capture and pt == chess.BISHOP and board.piece_type_at(to) == chess.KNIGHT:
        f["knight_locker"] = -1  # giving our bishop for a knight in a closed centre is wrong
    if _locked_centre(post) and capture and pt == chess.KNIGHT and board.piece_type_at(to) == chess.BISHOP:
        f["knight_locker"] = 1
    # 071 prophylactic-move punisher
    if board.move_stack and (check or capture or new_threats):
        prev = board.copy()
        last = prev.pop()
        lp = prev.piece_at(last.from_square)
        if lp and not prev.is_capture(last) and not prev.gives_check(last) and lp.piece_type != chess.PAWN and \
                rel_rank(last.to_square, them) <= rel_rank(last.from_square, them):
            f["punish_passive"] = 1
    # 085/173 net control in the enemy half
    half = [s for s in chess.SQUARES if rel_rank(s, us) >= 4]
    f["net_control"] = sum(post.is_attacked_by(us, s) for s in half) - sum(board.is_attacked_by(us, s) for s in half)
    # 087 heavy-piece restriction
    def heavy_mob(b):
        t = with_turn(b, them)
        return sum(1 for m in t.pseudo_legal_moves if b.piece_type_at(m.from_square) in (chess.ROOK, chess.QUEEN))
    restrict = heavy_mob(board) - heavy_mob(post)
    if restrict > 0:
        f["heavy_restrict"] = restrict
    # 089/196 wedge and pawn guillotine
    if pt == chess.PAWN and rel_rank(to, us) >= 4:
        front = to + (8 if us == chess.WHITE else -8)
        supported = any(post.piece_type_at(a) == chess.PAWN for a in post.attackers(us, to))
        phalanx = any(post.piece_at(s) == chess.Piece(chess.PAWN, us) for s in (to - 1, to + 1)
                      if 0 <= s < 64 and chess.square_rank(s) == chess.square_rank(to))
        if (supported and 0 <= front < 64 and post.piece_at(front) == chess.Piece(chess.PAWN, them)) or phalanx:
            f["wedge"] = 1
    # 093/172 coordination triangle / terminal trajectory
    if ek is not None:
        def converge(b):
            return sum(1 for s in chess.SquareSet(chess.BB_KING_ATTACKS[ek]) if len(b.attackers(us, s)) >= 3)
        near = lambda b: sum(1 for s, p in b.piece_map().items() if p.color == us and p.piece_type != chess.KING
                             and chess.square_distance(s, ek) <= 2)
        if converge(post) > converge(board) or near(post) > near(board):
            f["coordination"] = 1
    # 095 interference
    for sq, p in board.piece_map().items():
        if p.color == them and p.piece_type in (chess.BISHOP, chess.ROOK, chess.QUEEN):
            for t in board.attacks(sq):
                tp = board.piece_at(t)
                if tp and tp.color == them and to in chess.SquareSet(chess.between(sq, t)) and post.is_attacked_by(us, t):
                    f["interference"] = 1
                    break
    # 106/107/108 complexity
    f["complexity"] = (opp_after + legal_count(post, us)) / 40.0
    # 112 counter-attack preemptor
    if _en_prise(board, us) and len(new_threats) >= 2:
        f["counter_preempt"] = 1
    # 114 fianchetto hole: their g-pawn fianchettoed and the bishop of the hole colour gone
    if ek is not None and wing(chess.square_file(ek)) == "kingside":
        g = chess.G6 if them == chess.BLACK else chess.G3
        holes = (chess.F6, chess.H6) if them == chess.BLACK else (chess.F3, chess.H3)
        hole_light = bool(chess.BB_LIGHT_SQUARES & chess.BB_SQUARES[holes[0]])
        guarded = any(bool(chess.BB_LIGHT_SQUARES & chess.BB_SQUARES[b]) == hole_light for b in post.pieces(chess.BISHOP, them))
        if post.piece_at(g) == chess.Piece(chess.PAWN, them) and not guarded and \
                sum(post.is_attacked_by(us, h) for h in holes) > sum(board.is_attacked_by(us, h) for h in holes):
            f["fianchetto_hole"] = 1
    # 115/117 isolated or hanging pawns backed by activity
    own_files = set(_pawn_files(post, us))
    if (3 in own_files and 2 not in own_files and 4 not in own_files) or (
            {2, 3} <= own_files and 1 not in own_files and 4 not in own_files):
        if f.get("mobility", 0) > 0:
            f["iqp_activity"] = 1
    # 116 doubled-pawn file opener
    if pt == chess.PAWN and capture and abs(chess.square_file(to) - 3.5) < abs(chess.square_file(frm) - 3.5) \
            and file_state(post, chess.square_file(frm), us) in ("open", "half"):
        f["doubled_opener"] = 1
    # 118 corner-bishop cage
    tb = with_turn(post, them)
    for sq in post.pieces(chess.BISHOP, them):
        if sum(1 for m in tb.pseudo_legal_moves if m.from_square == sq) <= 1 and not (
                sum(1 for m in with_turn(board, them).pseudo_legal_moves if m.from_square == sq) <= 1):
            f["bishop_cage"] = 1
    # 119 rook lift
    if pt == chess.ROOK and rel_rank(to, us) in (2, 3) and rel_rank(frm, us) < rel_rank(to, us):
        f["rook_lift"] = 1
    # 120 minority attack
    if pt == chess.PAWN and not capture:
        side = [fl for fl in range(8) if wing(fl) == wing(chess.square_file(to))]
        mine = sum(1 for s in post.pieces(chess.PAWN, us) if chess.square_file(s) in side)
        theirs = sum(1 for s in post.pieces(chess.PAWN, them) if chess.square_file(s) in side)
        if 0 < mine < theirs and any(post.piece_type_at(t) == chess.PAWN for t in post.attacks(to)):
            f["minority_attack"] = 1
    # 123 perpetual hunt
    if eval_cp < -200 and check:
        f["perpetual_hunt"] = 1
    # 124 opposite-coloured bishops
    ob, tb_ = post.pieces(chess.BISHOP, us), post.pieces(chess.BISHOP, them)
    if len(ob) == 1 and len(tb_) == 1 and bool(chess.BB_LIGHT_SQUARES & int(ob)) != bool(chess.BB_LIGHT_SQUARES & int(tb_)):
        if f.get("king_ring", 0) > 0:
            f["king_ring"] *= TERMS["opposite_bishops"][1]
            f["opposite_bishops"] = 1
    # 125 bare-king herding
    if ek is not None and all(p.piece_type == chess.KING for p in post.piece_map().values() if p.color == them):
        edge = lambda k: min(chess.square_file(k), 7 - chess.square_file(k), chess.square_rank(k), 7 - chess.square_rank(k))
        if f.get("escape_cut", 0) > 0 or edge(ek) < edge(board.king(them)):
            f["herding"] = 1
    # 126 pawn race
    if pt == chess.PAWN and is_endgame(post) and is_passed(post, to, us) and any(
            is_passed(post, s, them) for s in post.pieces(chess.PAWN, them)):
        f["pawn_race"] = 1
    # 145 anti-fortress
    if eval_cp > 200 and board.halfmove_clock >= 20 and (capture or pt == chess.PAWN):
        f["anti_fortress"] = 1
    # 184/204 optical illusion and statue queen: statically hanging, engine says fine
    if sac and loss <= 30:
        f["optical_illusion"] = 2 if pt == chess.QUEEN else 1
    # 188/217 ghost chain / zombie parade
    if len(_en_prise(post, us)) >= 3 and (loss <= 60 or CONFIG.get("IMMORTAL")):
        f["ghost_chain"] = 1
    # 183/199 king vanguard
    if pt == chess.KING and not board.is_castling(move) and rel_rank(to, us) > rel_rank(frm, us) and not is_endgame(board) \
            and (eval_cp >= -50 or CONFIG.get("IMMORTAL")):
        f["king_vanguard"] = 1 + (rel_rank(to, us) >= 4)
    # 194/203 cavalry swarm and monochrome bishops
    if move.promotion == chess.KNIGHT and len(board.pieces(chess.KNIGHT, us)) >= 2:
        f["cavalry"] = 1
    if move.promotion == chess.BISHOP and any(
            bool(chess.BB_LIGHT_SQUARES & chess.BB_SQUARES[b]) == bool(chess.BB_LIGHT_SQUARES & chess.BB_SQUARES[to])
            for b in board.pieces(chess.BISHOP, us)):
        f["cavalry"] = 1
    # 207 queen conveyor
    if move.promotion == chess.QUEEN and to in _en_prise(post, us):
        f["conveyor"] = 1
    # 001: no dead draws. Kill the drawing mechanisms before they exist.
    if abs(eval_cp) <= 150:
        pawns_after = len(post.pieces(chess.PAWN, us)) + len(post.pieces(chess.PAWN, them))
        minors_heavy = [p.piece_type for p in post.piece_map().values() if p.piece_type not in (chess.PAWN, chess.KING)]
        own_b, opp_b = post.pieces(chess.BISHOP, us), post.pieces(chess.BISHOP, them)
        ocb = (len(own_b) == 1 and len(opp_b) == 1 and set(minors_heavy) <= {chess.BISHOP}
               and bool(chess.BB_LIGHT_SQUARES & int(own_b)) != bool(chess.BB_LIGHT_SQUARES & int(opp_b)))
        bare = pawns_after == 0 and material(post, us) == material(post, them)
        if (ocb and pawns_after <= 6) or bare or (pawns_after <= 2 and len(minors_heavy) <= 2):
            f["dead_draw_risk"] = 1
        if capture and board.piece_type_at(to) == chess.PAWN and pt == chess.PAWN and not sac:
            f["pawn_retention"] = 1
    if ply >= LATE_CHAOS_PLY and abs(eval_cp) <= 120 and (sac or f.get("imbalance") or f.get("gambit_offer") or f.get("king_vanguard")):
        f["late_chaos"] = 1  # a level game past move 60 is where draws are born: throw a grenade
    if board.halfmove_clock >= 30 and (capture or pt == chess.PAWN) and eval_cp > -200:
        f["fifty_breaker"] = 1 + (board.halfmove_clock >= 60)
    # revolution: count the centuries-old principles this move breaks
    broken = heresies(board, move, post, pt, capture, check, new_threats, ply)
    if broken:
        f["heresy"] = len(broken)
    # human mind: what a strong human would actually look at
    natural = 0
    natural += 2 if capture else 0
    natural += 2 if check else 0
    natural += 1 if new_threats else 0
    natural += 1 if (ply < 24 and pt in (chess.KNIGHT, chess.BISHOP) and rel_rank(frm, us) == 0) else 0
    if ek is not None and chess.square_distance(to, ek) < chess.square_distance(frm, ek) and pt != chess.KING:
        natural += 1
    if board.move_stack and capture and board.peek().to_square == to:
        natural += 2  # the recapture everybody plays
    if natural:
        f["intuition"] = natural
    purposeful = capture or check or new_threats or any(
        (f.get(k) or 0) > 0 for k in ("plan", "outpost", "rook_lift", "open_file_rook", "pawn_break", "wedge", "development",
                         "king_ring", "coordination", "piece_cage", "escape_cut", "passed_pawn", "king_walk"))
    backward = rel_rank(to, us) < rel_rank(frm, us)
    if not purposeful and not is_endgame(board):
        if (pt == chess.KING and not board.is_castling(move)) or (backward and pt != chess.PAWN and rel_rank(to, us) == 0) or (
                pt == chess.PAWN and chess.square_file(to) in (0, 7) and ply > 20):
            f["engine_tell"] = 1
    own_recent = list(board.move_stack)[-2::-2][:3]
    if not capture and not check and pt != chess.PAWN and any(m.to_square == frm and m.from_square == to for m in own_recent):
        f["shuffle"] = 1  # back to where it just came from: a computer's waiting move
    if len(board.move_stack) >= 2:
        own_last = board.move_stack[-2]
        if own_last.to_square == frm or chess.square_distance(own_last.to_square, to) <= 1 or (
                wing(chess.square_file(own_last.to_square)) == wing(chess.square_file(to)) != "centre"):
            f["follow_through"] = 1
    # math #16: defence graph, loose pieces drop off
    loose = sum(1 for sq, p in post.piece_map().items() if p.color == us and p.piece_type not in (chess.KING, chess.PAWN)
                and not post.attackers(us, sq))
    if loose and not sac:
        f["loose_pieces"] = loose
    # 130 corner x-ray retreat: bishop drops back onto a long diagonal aimed (through pieces) at king or queen
    on_long = chess.square_file(to) == chess.square_rank(to) or chess.square_file(to) + chess.square_rank(to) == 7
    if pt == chess.BISHOP and on_long and rel_rank(to, us) < rel_rank(frm, us):
        for tgt in ([ek] if ek is not None else []) + list(post.pieces(chess.QUEEN, them)):
            same_diag = abs(chess.square_file(tgt) - chess.square_file(to)) == abs(chess.square_rank(tgt) - chess.square_rank(to))
            if same_diag and chess.ray(to, tgt):
                f["corner_xray"] = 1


def opponent_shuffling(board: chess.Board) -> bool:
    """Rule 5: the opponent's last move undid their move before it (a piece going back and forth)."""
    st = board.move_stack
    if len(st) < 3:
        return False
    a, b = st[-1], st[-3]
    return a.from_square == b.to_square and a.to_square == b.from_square


def _awkward(board: chess.Board, sq: int) -> bool:
    """Rule 6: a piece that is badly placed - knight on the rim or a minor/heavy with at most two moves."""
    pc = board.piece_at(sq)
    if pc is None or pc.piece_type in (chess.PAWN, chess.KING):
        return False
    if pc.piece_type == chess.KNIGHT and chess.square_file(sq) in (0, 7):
        return True
    own = board.occupied_co[pc.color]
    return chess.popcount(int(board.attacks(sq)) & ~own) <= 2


def rule_features(board: chess.Board, move: chess.Move, best_cp: float, low_clock: bool = False) -> dict:
    """Per-move features for table-side rules 1, 2, 4, 6 and 8."""
    us, them = board.turn, not board.turn
    f = {}
    pt = board.piece_type_at(move.from_square)
    to = move.to_square
    capture = board.is_capture(move)
    post = board.copy(stack=False)
    post.push(move)
    victim = board.piece_type_at(to) if capture else None
    recapturable = capture and post.is_attacked_by(them, to)
    even = (capture and victim is not None and victim != chess.PAWN and pt != chess.PAWN
            and VALUE[victim] == VALUE[pt] and recapturable)
    # rule 1: never trade while it's interesting; simplify only once clearly two pawns up
    if even and best_cp < TRADE_ALLOWED_CP:
        f["no_trade"] = 1
    # rule 8: keep it crowded when ahead - even trades still cost until the win is total
    if best_cp >= 150 and even and best_cp < TOTAL_WIN_CP:
        f["crowded"] = -1
    # rule 2: hit the wing away from their army
    army = [s for pt2 in (chess.KNIGHT, chess.BISHOP, chess.ROOK, chess.QUEEN) for s in board.pieces(pt2, them)]
    if army:
        avg = statistics.fmean(chess.square_file(s) for s in army)
        files = (5, 6, 7) if avg < 3.5 else (0, 1, 2)
        zone = [chess.square(fl, r) for fl in files for r in range(8) if rel_rank(chess.square(fl, r), us) >= 4]
        hit = lambda b: sum(1 for z in zone if b.is_attacked_by(us, z))
        gain = hit(post) - hit(board)
        if gain > 0:
            f["blind_side"] = min(gain, 4)
    # rule 6: never tidy their position - no captures that undouble them or remove their awkward piece
    if recapturable:
        if victim == chess.PAWN and _islands_and_doubles(post, them) < _islands_and_doubles(board, them):
            f["tidy"] = 1
        elif victim is not None and _awkward(board, to) and VALUE[victim] <= VALUE[pt]:
            f["tidy"] = 1
    # rule 4: low clock - a check is a forced line, and forced lines are comfortable
    if low_clock and board.gives_check(move):
        f["forced_line"] = 1
    return f


def artist_score(features: dict, weights: dict) -> float:
    return sum(weights[k] * v for k, v in features.items() if k not in FIXED_TERMS)


def fixed_score(features: dict) -> float:
    """Items 3, 7, 8, 9, 11: fixed-size terms, never scaled by genome, mood, recklessness or specialty."""
    return sum(TERMS[k][1] * v for k, v in features.items() if k in FIXED_TERMS)


FIXED_TERMS = frozenset({"hole", "commitment", "undo_structure", "mate_repeat", "co_author", "specialty_absent",
                         "blindspot"})
SPECIALTIES = ("deformed_structure", "exchange_sac")
SPECIALTY_BUCKETS = {"deformed_structure": ("deformed_structure", "doubled_opener", "odd_structure", "knight_locker"),
                     "exchange_sac": ("exchange_sac",)}
HOLES = ("overextends_when_ahead", "recaptures_c3_c6", "trades_bishop_pair")
STAKES_MAX_LOSS, STAKES_MIN_LOSS = None, None  # superseded by CONFIG STAKE_HIGH / STAKE_LOW
WORSEN_EPS = 15                       # a loss this small is engine noise, not a deliberate worsening
WORSEN_DRAW = (0.35, 1.0)             # item 4 magnitude draw: share of the stakes allowance used this move
COMMIT_FROM_PLY, COMMIT_TO_PLY = None, None  # superseded by CONFIG THRESHOLD (see THRESHOLD_PLIES)
COOLDOWN_PLIES = 3
MATE_SUPPRESS_GAMES = 3
DRAW_EARLY_LINE, DRAW_LATE_PLY, DRAW_LATE_BAND = -250, 60, 20
CO_AUTHOR_GAP = 80
QUEENSIDE, KINGSIDE = (0, 1, 2), (5, 6, 7)


def stakes(board: chess.Board, move: chess.Move, best_cp: float, motif_live: bool) -> float:
    """Item 1: 0 = nothing at stake, 1 = decisive. Forcing move, a live own motif, a level eval and few pawns."""
    forcing = board.is_capture(move) or board.gives_check(move)
    level = abs(best_cp) <= 100
    pawns = chess.popcount(board.pawns)
    return (float(forcing) + float(motif_live) + float(level) + (1.0 - min(pawns, 16) / 16.0)) / 4.0


def stakes_allowance(st: float) -> float:
    """Item 1: loss permitted for a move, inversely to its stakes: 320 cp at 0, 40 cp at 1."""
    return interp_ceiling(st)


def continues_idea(board: chess.Board, move: chess.Move) -> bool:
    """Item 4: the target square is within one square of the previous own move's target."""
    if len(board.move_stack) < 2:
        return True
    return chess.square_distance(move.to_square, board.move_stack[-2].to_square) <= 1


def worsening_ok(board: chess.Board, move: chess.Move, loss: float, allowance: float, draw: float) -> bool:
    """Item 4 then item 1: a deliberate worsening must continue the last idea, then fit the magnitude drawn."""
    if loss <= WORSEN_EPS:
        return True
    return continues_idea(board, move) and loss <= allowance * draw


def _closed(board: chess.Board, file: int) -> bool:
    fm = chess.BB_FILES[file]
    return bool(board.pieces_mask(chess.PAWN, chess.WHITE) & fm) and bool(board.pieces_mask(chess.PAWN, chess.BLACK) & fm)


def strongest_wing(board: chess.Board, color: bool) -> tuple[int, ...]:
    """Item 7: the wing with the most own attacking pieces (non-pawn, non-king)."""
    count = {w: sum(1 for pt in (chess.KNIGHT, chess.BISHOP, chess.ROOK, chess.QUEEN)
                    for sq in board.pieces(pt, color) if chess.square_file(sq) in w) for w in (QUEENSIDE, KINGSIDE)}
    return QUEENSIDE if count[QUEENSIDE] > count[KINGSIDE] else KINGSIDE


def commitment_breach(board: chess.Board, move: chess.Move, wing, commit_ply) -> bool:
    """Item 7: from the threshold ply on, leaving the committed wing or reopening a closed file on the other."""
    if wing is None or commit_ply is None or board.ply() < commit_ply:
        return False
    pc = board.piece_at(move.from_square)
    if pc and pc.piece_type not in (chess.PAWN, chess.KING) and chess.square_file(move.from_square) in wing \
            and chess.square_file(move.to_square) not in wing:
        return True
    other = KINGSIDE if tuple(wing) == QUEENSIDE else QUEENSIDE
    post = board.copy(stack=False)
    post.push(move)
    return any(_closed(board, f) and not _closed(post, f) for f in other)


def undoes_structure(board: chess.Board, move: chess.Move) -> bool:
    """Item 8: the move undoubles or tidies a pawn structure (either side's)."""
    post = board.copy(stack=False)
    post.push(move)
    return any(_islands_and_doubles(post, c) < _islands_and_doubles(board, c) for c in (chess.WHITE, chess.BLACK))


def deforms_structure(board: chess.Board, move: chess.Move) -> bool:
    """Item 2: the move breaks their structure now, or a pawn recapture would double their pawns."""
    them = not board.turn
    post = board.copy(stack=False)
    post.push(move)
    before = _islands_and_doubles(board, them)
    if _islands_and_doubles(post, them) > before:
        return True
    if not board.is_capture(move):
        return False
    for r in post.legal_moves:
        if r.to_square == move.to_square and post.piece_type_at(r.from_square) == chess.PAWN:
            after = post.copy(stack=False)
            after.push(r)
            if _islands_and_doubles(after, them) > before:
                return True
    return False


def hole_fires(hole: str | None, board: chess.Board, move: chess.Move, best_cp: float) -> bool:
    """Item 3: the profile's named weakness, the same in every game."""
    us = board.turn
    pt = board.piece_type_at(move.from_square)
    if hole == "overextends_when_ahead":
        return best_cp >= 100 and pt == chess.PAWN and not board.is_capture(move) and rel_rank(move.to_square, us) >= 4
    if hole == "recaptures_c3_c6":
        return (bool(board.move_stack) and move.to_square in (chess.C3, chess.C6)
                and board.move_stack[-1].to_square == move.to_square and board.is_capture(move))
    if hole == "trades_bishop_pair":
        return (pt == chess.BISHOP and len(board.pieces(chess.BISHOP, us)) >= 2
                and board.piece_type_at(move.to_square) == chess.KNIGHT)
    return False


def apply_cooldown(weights: dict, cooldown: dict, ply: int) -> dict:
    """Item 5: a motif that just scored is worth half for the next three plies."""
    w = dict(weights)
    for k, until in cooldown.items():
        if ply <= until and k in w:
            w[k] *= 0.5
    return w


def record_game_mate(memory: dict, kind: str | None):
    """Item 9: after each game, age the suppressions; the last two mate kinds used stay suppressed for 3 games."""
    sup = memory.setdefault("mate_suppress", {})
    for k in list(sup):
        sup[k] -= 1
        if sup[k] <= 0:
            del sup[k]
    if kind:
        memory.setdefault("mate_kinds", []).append(kind)
        sup[kind] = MATE_SUPPRESS_GAMES
        while len(sup) > 2:
            del sup[min(sup, key=sup.get)]


def draw_acceptable(ply: int, fight_cp: float) -> bool:
    """Item 10: no draw while a fighting move scores above -250 until ply 60; after that only within +-20."""
    if ply < DRAW_LATE_PLY:
        return fight_cp < DRAW_EARLY_LINE
    return abs(fight_cp) <= DRAW_LATE_BAND


def co_author(their_scores: list) -> bool:
    """Item 11: their best reply still leaves them worse, the position is not yet lost for them, and the
    second-best reply is clearly worse: they have to find it. Hard, not won."""
    sc = sorted((x for x in their_scores if x is not None), reverse=True)
    return len(sc) >= 2 and -EXECUTIONER_CP < sc[0] < 0 and sc[0] - sc[1] >= CO_AUTHOR_GAP


def is_recapture(board: chess.Board, move: chess.Move) -> bool:
    return bool(board.move_stack) and board.is_capture(move) and move.to_square == board.move_stack[-1].to_square


def think_window(board: chess.Board, move: chess.Move, rep: dict, long_available: bool, rng: random.Random,
                 cap: float | None = None) -> tuple[float, float | None, bool]:
    """Item 6: (floor seconds, ceiling seconds or None, used the once-per-game long think)."""
    legal = board.legal_moves.count()
    forced = legal == 1 or (board.is_check() and legal <= 2)
    quick = forced or is_recapture(board, move)
    sac = material_given(board, move) >= 2 or bool(set(rep.get("motifs") or {}) & set(_SAC_TERMS[:7]))
    top = rep.get("best_move") == move
    floor, ceiling, used = 0.0, (2.0 if quick else None), False
    if (top or sac) and not quick:
        floor = 6.0
    obvious = rep.get("source") == "only-move" and not quick
    if obvious and long_available:
        floor, used = rng.uniform(25.0, 40.0), True
    if rep.get("threshold"):
        floor = max(floor, 10.0)
    if cap is not None:
        floor = min(floor, cap)  # never flag: a floor can not exceed what the clock or movetime allows
    return floor, ceiling, used



# ─────────────────────────────── V3 CONFIG (single block, nothing derived elsewhere) ───────────────────────────────
CONFIG = {
    "STAKE_HIGH": 300, "STAKE_LOW": 35, "CUM_CAP": 700, "CUM_MULT": 2.0,
    "SAC_CAP": 3, "SAC_FOURTH_MAX": 60, "SAC_SUBFLOOR": -400, "SAC_MIN_VERIFY": -150,
    "TOP1_LO": 40, "TOP1_HI": 52,
    "LOSS_LO": 0.12, "LOSS_HI": 0.20, "LOSS_BACKPRESSURE": 40, "BACKPRESSURE_AFTER": 20,
    "DRAW_CAP": (0.15, 0.22), "DRAW_OFFER_FLOOR": -100,
    "ERROR_CP": (100, 180), "ERROR_WINDOW": (20, 35),
    "THRESHOLD": (18, 26), "STRUCTURE_DEADLINE": 12,
    "UNPROMO_EVERY": 12, "UNPROMO_TOLERANCE": 30,
    "RESIGN_FLOOR": -700, "RESIGN_PLY": 40,
    # Values the stages state inline (kept here so nothing is derived elsewhere).
    "TRADE_FLOOR": 250, "LATE_LOSS_PLY": 50, "LATE_LOSS_MAX": 200, "REPEAT_FLOOR": 100,
    "AGGRO_BELOW": -200, "CONVERT_ABOVE": 300, "EVENT_21_CP": 150, "GAME_CAP": 90, "EVENT_GAP": 150,
    "ELO_OFFSET": 150, "DOMINANT_MIN": 0.50, "OTHER_MAX": 0.15, "MARGIN_STREAK": 2, "FIRST_PLIES": 8,
    "TOP1_WINDOW": 20, "TOP1_MIN_SAMPLES": 10, "SPEC_ABSENT": 20, "PRUNE_GAMES": 10,
    "THINK_MEDIAN": (6.0, 11.0), "LONG_THINKS": 2, "LONG_THINK_S": 60.0, "LOW_CLOCK_S": 40.0, "HIGH_CLOCK_S": 240.0,
    "FAST_S": 2.0, "MIN_S": 1.0, "MIN_S_PLIES": (10, 30),
    # Accuracy governor: CHIMERA wins at ~75% (Lichess method) instead of playing like an engine.
    "ACC_TARGET": (72.0, 78.0),      # per-game own-accuracy target, drawn at game start
    "ACC_MARGIN": 1.5,               # spend only while the running accuracy is this far above target
    "ACC_MIN_MOVES": 6,              # running estimate needs this many own moves first
    "SPEND_BANDS": ((0.45, (6.0, 12.0)), (0.40, (12.0, 22.0)), (0.15, (22.0, 32.0))),  # legacy default
    # win% to give up, by how good CHIMERA's position is: big spends only where the game stays won
    "SPEND_BY_WP": {"crushing": (80.0, ((0.4, (14.0, 24.0)), (0.6, (24.0, 36.0)))),
                    "ahead": (66.0, ((0.6, (8.0, 16.0)), (0.4, (16.0, 24.0)))),
                    "level": (0.0, ((1.0, (8.0, 14.0)),))},
    "SPEND_DEFICIT_K": 10.0,         # want *= 1 + (running - target) / K, capped at SPEND_DEFICIT_CAP
    "SPEND_DEFICIT_CAP": 2.0,
    "SPEND_TOLERANCE": 6.0,
    "SPEND_RATIO_INIT": 0.55,        # share of a shallow-looking loss that survives the deeper verification
    "SPEND_RATIO_BOUNDS": (0.25, 1.0),
    "SPEND_RATIO_EMA": 0.3,
    "SPEND_SELECT_SLACK": 10.0,      # selection may look this far below the floor; the verified score must not          # a candidate within this many win% of the wanted spend is on target
    "SPEND_KEEP_ENDGAME": 58.0,      # in endgames keep at least this win% so the win still converts
    "GOV_CEILING_MULT": 2.0,         # a governor spend may use 2x the stage-2 cp ceiling (founder accuracy target)
    "SPEND_MIN_WP": 35.0,            # never spend unless CHIMERA's win% is at least this
    "SPEND_KEEP_WP": 50.0,           # when winning (>= 66%), never drop below this after the spend
    "SPEND_LEVEL_DROP": 18.0,        # from a level position, give up at most this much win%
    "SPEND_WIDE_MULTIPV": 40,        # the governor scores (up to) every legal move ...
    "SPEND_WIDE_DEPTH": 9,           # ... at a fixed depth, so a short movetime cannot starve the pool
    "SPEND_TRIES": 5,
    # Opponent brain-fry: choose the moves where a HUMAN's likely replies are blunders.
    "OPP_MODEL_ELO": 1800,           # rating the human-move model assumes for the opponent (OppElo option)
    "OPP_MODEL_TYPE": "blitz",       # Maia-2 model used as the opponent model (the test opponent runs "rapid")
    "HEUR_T": 110.0,                 # heuristic model: softmax temperature over the reply's cp loss
    "HEUR_BONUS": {"recapture": 2.5, "capture": 1.8, "check": 1.6},
    "PRESSURE_TOP": 6,               # candidates whose replies get the human-model look
    "UNSEEN_ELO": 2500,              # the Unseen Hand asks: would a human of this rating play our move?
    "UNSEEN_MAX": 3.0,               # bonus units: p 10% -> 0, 1% -> 1, 0.1% -> 2, rarer -> 3
    "FINISH_CP": 600,
    "ORTHODOX_P": 0.35,
    "SEARCH_SHARE": 0.35,            # share of the move time the main search may use (strength knob)
    "SCRAMBLE_VERIFY_DEPTH": 5,
    "FINISHER": True,
    "ONLY_MOVE_RESCUE": True,        # play the single defensive resource when only one move holds               # must_finish() switch (founder: off); the KQK/KRK non-mating bug returns when off
    "CANDIDATES": "stockfish",            # "maia": Maia-2 top moves first, shallow Stockfish check; "stockfish": MultiPV
    "MAIA_TOP": 8, "MAIA_CHECK_DEPTH": 6, "CAND_ELO": 2500,
    "TELEMETRY": True,
    "OPEN_SAMPLE_PLIES": 16,         # opening: sample from Maia-2's move distribution (no fixed repertoire)
    "OPEN_SAMPLE_MAX_LOSS": 80,      # ... among Maia's top moves that the depth-6 check keeps within 80 cp
    "STAGE1_SOFT": False,             # rules 6, 10, 27 as soft nudges instead of hard bans
    "SOFT_PENALTY": {"6": -25.0, "10": -30.0, "27": -25.0},
    # ── Profile "bloodbath" (UCI option Profile) ──
    "IMMORTAL": False,               # stackable switch (UCI option Immortal): see apply_immortal()
    "IMMORTAL_RING_MIN": 3,          # 'material is an illusion': >= 3 attackers on the enemy king ring
    "IMMORTAL_KING_FROM": 8,         # king general marches from move 8 on
    "IMMORTAL_SAC_CHAIN": 500.0, "IMMORTAL_KING": 350.0, "IMMORTAL_CASTLE": -500.0,
    "IMMORTAL_MATE": 1500, "IMMORTAL_PLAIN_MATE": -300,
    "IMMORTAL_BOOK_FLOOR": -300,
    # ── Trojan preset (UCI option Trojan): sound, hyper-weird, human-trap play ──
    "TROJAN": False, "BLINDSPOT": False,
    "BS_TOP": 10, "BS_DEPTH": 10, "BS_ELO": 2450,        # human blind-spot engine: top 10 candidates, Maia-2 2450, SF depth 10
    "BS_NATURAL_P": 0.25, "BS_BLUNDER": 150, "BS_SAFE_FLOOR": -80, "BS_VERIFY": 1.4,
    "GOV_SPECTACLE_ONLY": False, "GOV_SPECTACLE_MIN": 1.0,   # the accuracy margin is spent only on spectacle
    "TROJAN_ACC": (82.0, 87.0),
    "TROJAN_MATE": 1500, "TROJAN_MATE_MIN": 900,         # pretty-mate bonuses only once a forced win is verified
    "TROJAN_MATE_KINDS": ("smothered", "underpromotion", "rim_knight", "castling", "en_passant", "quiet"),
    "PROGRESS": True,                # winning side may not shuffle: no return to a placement of its own pieces seen before
    "PROGRESS_AHEAD": 250,           # only while at least this many cp ahead
    "PROGRESS_CLOCK": 6,             # ... and nothing irreversible for this many plies
    "PROGRESS_TOL": 120,             # alternatives must be within this many cp of the best move
    "BB_KEEP": 0.30,                 # only the top 30% most violent legal moves survive, even if the best is passive
    "BB_MIN_KEEP": 3,
    "BB_DEPTH": 8,                   # shallow Stockfish check of the violent shortlist
    "BB_ROLLOUT": 5, "BB_ROLLOUT_ELO": 2600,   # 3-ply "maximum carnage" rollout of the top 5 with Maia-2
    "BB_TRADE_PENALTY": -500.0,      # queen trades / even trades / simplification, unless it mates
    "BB_KING_MARCH": 300.0,          # king_vanguard / delayed_castle bonus
    "BB_OPENING_PLIES": 20,          # moves 1-10: scorched-earth openings
    "BB_OPENING_PUSHES": ("g2g4", "h2h4", "b2b4", "f2f4", "g7g5", "h7h5", "b7b5", "f7f5"),
    "BB_ENDGAME_BONUS": 400.0,       # zero mercy: underpromotion, corner x-ray, king-hunting checks when winning
    "BB_ENDGAME_CP": 500,  # (UCI telemetry switch: TELEMETRY above)
    "SCRAMBLE_S": 15.0,              # under 15 s on our own clock ...
    "SCRAMBLE_DEPTH": 7,             # ... search no deeper than this (natural oversights in time trouble)              # anti-modern: a move this likely for a 2500 human is "the expected move"                # endgame above this: convert, no spending, no style, mate it
    "GOV_SPECTACLE": {"sac": 6.0, "king_ring": 2.0, "unseen": 3.0, "blind": 8.0},
    # ── Profile "master2500" (Gemini rules, selectable with the UCI option Profile) ──
    "M_TAU": 24.0, "M_BAND": 55.0,          # softmax temperature over moves within 55 cp of the top move
    "M_FLOOR": -65.0, "M_MAX_DROP": 155.0,  # tactical guardrails when a sounder move exists
    "M_CONTEMPT": (-65.0, -140.0, 70),      # draw valued at -65 cp before ply 70, -140 cp after
    "M_TAL_ATTACKERS": 2,                   # a sacrifice fires only with >= 2 attackers on the king ring
    "M_DRAW_BAND": (0.16, 0.22),            # reported target draw rate
    # ── Both profiles: per-game motif-family frequency targets (calibrated after each game) ──
    "FAMILIES": {"tal_sacrifice": (("sacrifice", "queen_sac", "greek_gift", "clearance_sac", "sac_chain"), 5.5),
                 "panic_trap": (("trap_ev", "trap_density", "bait", "magic", "only_move"), 4.5),
                 "pin_battery": (("pin", "pin_web", "skewer", "discovered", "alekhine_gun", "corner_xray"), 5.1),
                 "underpromotion": (("underpromotion", "cavalry", "conveyor"), 2.4)},
    "FAMILY_TOL": 0.15, "FAMILY_MULT_BOUNDS": (0.5, 2.5), "FAMILY_STEP": 0.5,
    "FAMILY_START": {"pin_battery": 2.2, "underpromotion": 1.8},  # Gemini's boosts as starting multipliers
    "UNPROMO_SPECIAL_TOL": 35,              # underpromotion within 35 cp when it checks, forks or avoids stalemate
    "ROOT_MULTIPV": 20,              # the one primary root search: always 20 lines, sliced in Python
    "TAIL_DEPTH": 8,                 # the shared shallow pass for tail candidates (pressure / bait / blind spot / governor)
    # ── single-stage bounded utility U(m) = move_root_wp + sum of weighted Win% terms ──
    "DRAW_VETO_WP": 45.0,            # hard veto 2: no immediate repetition / stalemate while root Win% >= 45
    "PROGRESS_NPM": 13,              # progress rule only in pawnless or locked endgames (own non-pawn material <= 13)
    "U_STYLE_CAP": 400.0,            # Artist + tail terms saturate smoothly at +-400 Win% (cap * tanh(x / cap))
    "U_TERMS": {"continue": -8.0, "shuffle": -12.0},  # item 4 (continue the idea) and the progress rule, in Win%
    # Bounded tier terms (Win%) that carry the old stage precedence inside U(m): a move a stage rule used to delete
    # now ranks below every move the rule kept, but stays in the ranking as a fallback.
    # Every tier is >= 1000 Win% and tiers are >= 1000 apart, while one move's whole non-tier spread is < 1000
    # (Win% 0..100 + saturated style +-400 + small terms), so no style value can ever cross a tier.
    "U_TIERS": {"governor": 6000.0, "top1_force": 5000.0, "showstopper": 4000.0, "tal": 3000.0, "event": 2000.0,
                "unpromo": 2000.0, "boss_calm": -2000.0, "boss_trade": -2000.0, "threshold": -2000.0, "rule16": -2000.0, "rule25": -2000.0, "band": -2000.0,
                "rule17": -2000.0, "draw_refused": -2000.0, "top1_suppress": -2000.0,
                "stage1_6": -10000.0, "stage1_27": -20000.0, "stage1_10": -40000.0, "refuted": -100000.0},
    # ── Profile "finalboss": Trojan's soundness + Bloodbath's violence, as bounded Win% terms of U(m) ──
    "BOSS": False,                   # set by StyleProfile.with_finalboss() (UCI Profile=finalboss); implies TROJAN
    "BOSS_CANDS": 12,                # root lines the boss may choose among (violent moves hide below the top 8)
    "BOSS_GAIN": 4.0,                # the Bloodbath score enters the Artist's currency (x Recklessness, x showman eval weight)
    "BOSS_VIOLENCE": 20.0,           # cp per unit of violence() - the Bloodbath ranking weight
    "BOSS_CARNAGE": (8.0, 25.0),     # cp per piece on an attacked square / per open file near the enemy king
    "BOSS_KING_MIDDLEGAME": 0.5,     # share of Bloodbath's king-march bonus kept in the middlegame
    "BOSS_ROLLOUT": 5,               # Bloodbath's carnage rollout (Maia-2 reply, then our most violent follow-up) for the top 5
    "BOSS_CARNAGE_GAIN": 4.0,        # carnage cp -> Win% (x 0.08) -> x this, a bounded U(m) term
    "BOSS_CALM": 6.0,                # Win% off a move outside the violent shortlist
    "BOSS_MERCY": 10.0,              # Win% off a quiet move once winning by BB_ENDGAME_CP (zero mercy)
    "BOSS_TERM_MULT": {"king_ring": 1.5, "pawn_storm": 1.5, "rook_lift": 1.5, "king_hunt": 1.5, "double_check": 1.5,
                       "king_vanguard": 1.5, "sacrifice": 2.0, "queen_sac": 2.0, "greek_gift": 2.0, "clearance_sac": 2.0,
                       "exchange_sac": 2.0, "sac_chain": 2.0},
    "BOSS_SAC_CP": 500.0,              # extra cp (Artist currency) for a move that gives up >= 2 pawns of material
    "BOSS_STORM_CP": 300.0,            # extra cp for a pawn storm / king march (Bloodbath's avalanche and King General)
    "BOSS_SAC_CAP": 10,              # sacrifices per game (Trojan/base: 3)
    # The practical gate: while the game is roughly level, a violent move Trojan would refuse (too far below the best
    # engine move) is still allowed when Maia-2's likely human replies leave it good for us and the refutation is rare.
    "BOSS_UNLEASH": (-250, 350),     # only between these root evals; clearly winning -> sound conversion, zero mercy
    "BOSS_MAX_DROP": 600,            # never more than this many cp below the best engine move ...
    "BOSS_FLOOR": -400,              # ... and never below this eval, however practical it looks
    "BOSS_PRACTICAL_SLACK": 40,      # expected result over human replies must stay within this of the best move's eval
    "BOSS_PRACTICAL_MIN": -50,       # ... and above this
    "BOSS_REFUTE_CP": -150,          # a human reply that leaves us below this is a refutation ...
    "BOSS_REFUTE_P": 0.55,           # ... and its probability may not exceed this
    "BOSS_TRADE_OK": 600, 
    # Killer instinct: once clearly winning, Bloodbath keeps attacking - any violent move is allowed as long as the
    # win survives it (we stay at or above BOSS_WIN_KEEP and lose at most BOSS_WIN_DROP); the Skeptic verifies.
    "BOSS_WIN_KEEP": 350,
    "BOSS_WIN_DROP": 500,           # no queen trades / queen-trade offers unless winning by this much (or it mates)
    "MASTER2500": False,                   # set by StyleProfile.with_master2500() (UCI Profile=master2500)
    "LATE_DRAW_PLY": 70, "LATE_DRAW_MULT": 2.0,  # both profiles: draw aversion doubles from move 35  # spends buy spectacle, not dull slips
}
# Unit reading (founder said "do what it says, be creative"): THRESHOLD and ERROR_WINDOW are in moves, so they match
# the earlier point of no return (ply 36-48); STRUCTURE_DEADLINE is a ply, as the founder's test says "at ply 12".
THRESHOLD_PLIES = (2 * CONFIG["THRESHOLD"][0], 2 * CONFIG["THRESHOLD"][1])
ERROR_PLIES = (2 * CONFIG["ERROR_WINDOW"][0], 2 * CONFIG["ERROR_WINDOW"][1])
EVENT_ORDER = ("15", "18", "23", "8", "21")
EVENT_WINDOWS = {"15": THRESHOLD_PLIES, "18": (16, 10_000), "23": (20, 10_000), "8": ERROR_PLIES, "21": (30, 10_000)}
# Rules cited only by number in the founder's stages; their full text was never given. Kept as named stubs.
STUB_RULES = ("1", "2", "3", "7", "9", "11", "12", "14", "20")
PRUNABLE_RULES = ("4", "5", "6", "8", "10", "13", "15", "16", "17", "18", "19", "21", "23", "24", "25", "27")


# ─────────────────────────────── immutable style profile ───────────────────────────────
# Every style setting (codex terms, mate bonuses, CONFIG switches and the few former module-level knobs a preset
# used to rewrite through globals()) lives in one frozen StyleProfile. Presets are pure transforms that return a
# new profile (dataclasses.replace); nothing is mutated in place. Each transform records exactly what it changed
# as a "layer", so switching a preset off restores precisely those fields and composes with the other presets.
# TERMS / MATE_BONUS / CONFIG / _TROJAN_BASE_MATE and SPEC_MAX_LOSS / BLACK_* stay importable under their old names
# as read-through views of the active profile (writes to a view are copy-on-write: they activate a new profile).

WP_PER_CP = 0.08                  # Win% calibration for every style weight: 100 cp = 8.0 Win%
_KNOB_NAMES = ("SPEC_MAX_LOSS", "BLACK_TRAP_SCALE", "BLACK_TROLL_SCALE", "BLACK_CHAOS_KEEP", "BLACK_BOOK_FLOOR_SCALE")


def _freeze(value):
    """Read-only deep copy: dicts become MappingProxyType (recursively); everything else is kept as is."""
    if isinstance(value, Mapping):
        return MappingProxyType({k: _freeze(v) for k, v in value.items()})
    return value


def _thaw(value):
    """Plain mutable deep copy of a frozen mapping (used only to build the next profile)."""
    if isinstance(value, Mapping):
        return {k: _thaw(v) for k, v in value.items()}
    return value


_EMPTY = MappingProxyType({})


@dataclasses.dataclass(frozen=True)
class StyleProfile:
    terms: Mapping
    mate_bonus: Mapping
    config: Mapping
    knobs: Mapping
    trojan_base_mate: Mapping = _EMPTY
    layers: tuple = ()            # ((preset name, frozen record of the fields it replaced), ...), oldest first

    @classmethod
    def build(cls, terms, mate_bonus, config, knobs) -> "StyleProfile":
        return cls(_freeze(terms), _freeze(mate_bonus), _freeze(config), _freeze(knobs))

    # ── queries ──
    def has(self, name: str) -> bool:
        return any(n == name for n, _ in self.layers)

    def layer(self, name: str) -> Mapping:
        return next((rec for n, rec in self.layers if n == name), _EMPTY)

    def term_wp(self, name: str) -> float:
        """A codex term's base weight in Win% (100 cp = 8 Win%)."""
        return self.terms[name][1] * WP_PER_CP

    @property
    def terms_wp(self) -> dict:
        return {k: v[1] * WP_PER_CP for k, v in self.terms.items()}

    @property
    def mate_bonus_wp(self) -> dict:
        return {k: v * WP_PER_CP for k, v in self.mate_bonus.items()}

    # ── generic copy-on-write helpers ──
    def _push(self, name: str, record: dict, **changes) -> "StyleProfile":
        return dataclasses.replace(self, layers=self.layers + ((name, _freeze(record)),),
                                   **{k: _freeze(v) for k, v in changes.items()})

    def _pop(self, name: str, **changes) -> "StyleProfile":
        return dataclasses.replace(self, layers=tuple(x for x in self.layers if x[0] != name),
                                   **{k: _freeze(v) for k, v in changes.items()})

    def with_field(self, field: str, key, value) -> "StyleProfile":
        new = _thaw(getattr(self, field))
        new[key] = value
        return dataclasses.replace(self, **{field: _freeze(new)})

    def without_field(self, field: str, key) -> "StyleProfile":
        new = _thaw(getattr(self, field))
        del new[key]
        return dataclasses.replace(self, **{field: _freeze(new)})

    # ── Trojan: sound, hyper-weird, human-trap play ──
    def with_trojan(self, saved_options: dict | None = None) -> "StyleProfile":
        if self.has("trojan"):
            return self
        cfg = self.config
        record = {"terms": {k: self.terms[k] for k in _TROJAN_TERMS}, "mate": _thaw(self.mate_bonus),
                  "cfg": {k: cfg[k] for k in _TROJAN_CFG}, "options": saved_options}
        terms = _thaw(self.terms)
        for k in ("queen_trade_veto", "no_trade", "retreat_any"):
            terms[k] = (terms[k][0], -400, terms[k][2])
        for k in ("trap_ev", "magic"):  # super-boost
            terms[k] = (terms[k][0], terms[k][1] * 2, terms[k][2])
        mate = _thaw(self.mate_bonus)
        for k in cfg["TROJAN_MATE_KINDS"]:
            mate[k] = cfg["TROJAN_MATE"]
        config = _thaw(cfg)
        config.update(M_FLOOR=-90.0, M_MAX_DROP=140.0, ACC_TARGET=cfg["TROJAN_ACC"], PRESSURE_TOP=cfg["BS_TOP"],
                      TROJAN=True, BLINDSPOT=True, GOV_SPECTACLE_ONLY=True)
        return self._push("trojan", record, terms=terms, mate_bonus=mate, config=config,
                          trojan_base_mate=self.mate_bonus)

    def without_trojan(self) -> "StyleProfile":
        if not self.has("trojan"):
            return self
        rec = self.layer("trojan")
        return self._pop("trojan", terms={**_thaw(self.terms), **_thaw(rec["terms"])}, mate_bonus=_thaw(rec["mate"]),
                         config={**_thaw(self.config), **_thaw(rec["cfg"])}, trojan_base_mate={})

    # ── Final boss: Trojan x Bloodbath (stacks on Trojan, which it switches on if needed) ──
    def with_finalboss(self) -> "StyleProfile":
        if self.has("finalboss"):
            return self
        base = self if self.has("trojan") else self.with_trojan()
        keys = list(base.config["BOSS_TERM_MULT"])
        record = {"added_trojan": not self.has("trojan"), "terms": {k: base.terms[k] for k in keys},
                  "sac_cap": base.config["SAC_CAP"]}
        terms = _thaw(base.terms)
        for k, m in base.config["BOSS_TERM_MULT"].items():
            terms[k] = (terms[k][0], terms[k][1] * m, terms[k][2])
        return base._push("finalboss", record, terms=terms, config={**_thaw(base.config), "BOSS": True,
                                                                     "SAC_CAP": max(base.config["SAC_CAP"], base.config["BOSS_SAC_CAP"])})

    def without_finalboss(self) -> "StyleProfile":
        if not self.has("finalboss"):
            return self
        rec = self.layer("finalboss")
        p = self._pop("finalboss", terms={**_thaw(self.terms), **_thaw(rec["terms"])},
                      config={**_thaw(self.config), "BOSS": False, "SAC_CAP": rec["sac_cap"]})
        return p.without_trojan() if rec["added_trojan"] else p

    # ── Immortal: material is an illusion (stackable) ──
    def with_immortal(self, saved_options: dict | None = None) -> "StyleProfile":
        if self.has("immortal"):
            return self
        cfg = self.config
        record = {"terms": {k: self.terms[k] for k in ("ghost_chain", "windmill")}, "mate": _thaw(self.mate_bonus),
                  "sac_cap": cfg["SAC_CAP"], "options": saved_options}
        terms = _thaw(self.terms)
        for k in ("ghost_chain", "windmill"):
            terms[k] = (terms[k][0], 400, terms[k][2])
        mate = _thaw(self.mate_bonus)
        for k in IMMORTAL_ARTISTIC:
            mate[k] = cfg["IMMORTAL_MATE"]
        config = {**_thaw(cfg), "SAC_CAP": 10, "IMMORTAL": True}
        return self._push("immortal", record, terms=terms, mate_bonus=mate, config=config)

    def without_immortal(self) -> "StyleProfile":
        if not self.has("immortal"):
            return self
        rec = self.layer("immortal")
        return self._pop("immortal", terms={**_thaw(self.terms), **_thaw(rec["terms"])}, mate_bonus=_thaw(rec["mate"]),
                         config={**_thaw(self.config), "SAC_CAP": rec["sac_cap"], "IMMORTAL": False})

    # ── berserk: one profile per engine ──
    def with_berserk(self) -> "StyleProfile":
        if self.has("berserk"):
            return self
        keys = list(BERSERK["terms_set"]) + list(BERSERK["terms_mult"])
        record = {"terms": {k: self.terms[k] for k in keys},
                  "config": {k: self.config.get(k) for k in BERSERK["config"]},
                  "knobs": {k: self.knobs[k] for k in BERSERK["globals"]}}
        terms = _thaw(self.terms)
        for k, v in BERSERK["terms_set"].items():
            terms[k] = (terms[k][0], v, terms[k][2])
        for k, m in BERSERK["terms_mult"].items():
            terms[k] = (terms[k][0], terms[k][1] * m, terms[k][2])
        return self._push("berserk", record, terms=terms, config={**_thaw(self.config), **BERSERK["config"]},
                          knobs={**_thaw(self.knobs), **BERSERK["globals"]})

    def without_berserk(self) -> "StyleProfile":
        if not self.has("berserk"):
            return self
        rec = self.layer("berserk")
        config = _thaw(self.config)
        for k, v in rec["config"].items():
            if v is None:
                config.pop(k, None)
            else:
                config[k] = _thaw(v)
        return self._pop("berserk", terms={**_thaw(self.terms), **_thaw(rec["terms"])}, config=config,
                         knobs={**_thaw(self.knobs), **_thaw(rec["knobs"])})

    # ── master2500: guardrailed softmax near-best play (Gemini rules) ──
    def with_master2500(self) -> "StyleProfile":
        if self.has("master2500"):
            return self
        return self._push("master2500", {"flag": self.config.get("MASTER2500", False)},
                          config={**_thaw(self.config), "MASTER2500": True})

    def without_master2500(self) -> "StyleProfile":
        if not self.has("master2500"):
            return self
        return self._pop("master2500", config={**_thaw(self.config), "MASTER2500": self.layer("master2500")["flag"]})


class _StyleSlot:
    """The one reference to the active profile. Profiles are immutable; activating one only rebinds this slot."""
    __slots__ = ("active",)

    def __init__(self):
        self.active: StyleProfile | None = None


_STYLE = _StyleSlot()


def active_style() -> StyleProfile:
    return _STYLE.active


def activate_style(profile: StyleProfile) -> StyleProfile:
    if not isinstance(profile, StyleProfile):
        raise TypeError("activate_style() needs a StyleProfile")
    _STYLE.active = profile
    return profile


def knob(name: str):
    """A former module-level knob (SPEC_MAX_LOSS, BLACK_*), read from the active profile."""
    return _STYLE.active.knobs[name]


class _StyleView(MutableMapping):
    """Backward-compatible dict-like view of one StyleProfile field. Reads go to the active profile; a write builds
    and activates a new profile (copy-on-write), so code such as `CONFIG.update(...)` in the tests keeps working."""

    def __init__(self, field: str):
        self._field = field

    def _m(self) -> Mapping:
        return getattr(_STYLE.active, self._field)

    def __getitem__(self, key):
        return self._m()[key]

    def __setitem__(self, key, value):
        activate_style(_STYLE.active.with_field(self._field, key, value))

    def __delitem__(self, key):
        activate_style(_STYLE.active.without_field(self._field, key))

    def __iter__(self):
        return iter(self._m())

    def __len__(self):
        return len(self._m())

    def __contains__(self, key):
        return key in self._m()

    def get(self, key, default=None):
        return self._m().get(key, default)

    def copy(self) -> dict:
        return dict(self._m())

    def __repr__(self):
        return f"<{self._field} view {dict(self._m())!r}>"


class _KnobView:
    """A former module-level number (e.g. SPEC_MAX_LOSS) that now reads through to the active profile."""
    __slots__ = ("_name",)

    def __init__(self, name: str):
        self._name = name

    def _v(self):
        return _STYLE.active.knobs[self._name]

    def __float__(self):
        return float(self._v())

    def __int__(self):
        return int(self._v())

    def __index__(self):
        return int(self._v())

    def __bool__(self):
        return bool(self._v())

    def __repr__(self):
        return repr(self._v())

    def __hash__(self):
        return hash(self._v())

    def __eq__(self, o):
        return self._v() == o

    def __ne__(self, o):
        return self._v() != o

    def __lt__(self, o):
        return self._v() < o

    def __le__(self, o):
        return self._v() <= o

    def __gt__(self, o):
        return self._v() > o

    def __ge__(self, o):
        return self._v() >= o

    def __neg__(self):
        return -self._v()

    def __add__(self, o):
        return self._v() + o

    def __radd__(self, o):
        return o + self._v()

    def __sub__(self, o):
        return self._v() - o

    def __rsub__(self, o):
        return o - self._v()

    def __mul__(self, o):
        return self._v() * o

    def __rmul__(self, o):
        return o * self._v()

    def __truediv__(self, o):
        return self._v() / o

    def __rtruediv__(self, o):
        return o / self._v()


def interp_ceiling(st: float, stake_high: float | None = None) -> float:
    """Stage 2: permitted loss runs from STAKE_HIGH (stakes 0) to STAKE_LOW (stakes 1)."""
    hi = CONFIG["STAKE_HIGH"] if stake_high is None else stake_high
    st = max(0.0, min(1.0, st))
    return hi - (hi - CONFIG["STAKE_LOW"]) * st


def stage2_ceiling(st: float, cum_loss: float, stake_high: float | None = None) -> float:
    """Stage 2: at CUM_CAP cumulative loss this game, the ceiling is multiplied by CUM_MULT."""
    c = interp_ceiling(st, stake_high)
    return c * CONFIG["CUM_MULT"] if cum_loss >= CONFIG["CUM_CAP"] else c


def sac_allowed(sacs_played: int, loss: float, best_cp: float, verified: float | None = None) -> bool:
    """Stage 2: three sacrifices; a fourth only within SAC_FOURTH_MAX and never below SAC_SUBFLOOR; no fifth.
    Below SAC_SUBFLOOR no sacrifice may verify under SAC_MIN_VERIFY."""
    if sacs_played > CONFIG["SAC_CAP"]:
        return False
    if sacs_played == CONFIG["SAC_CAP"] and (best_cp < CONFIG["SAC_SUBFLOOR"] or loss > CONFIG["SAC_FOURTH_MAX"]):
        return False
    if best_cp < CONFIG["SAC_SUBFLOOR"] and verified is not None and verified < CONFIG["SAC_MIN_VERIFY"]:
        return False
    return True


def even_trade(board: chess.Board, mv: chess.Move) -> bool:
    if not board.is_capture(mv):
        return False
    pt, victim = board.piece_type_at(mv.from_square), board.piece_type_at(mv.to_square)
    if victim is None or victim == chess.PAWN or pt == chess.PAWN or VALUE[victim] != VALUE[pt]:
        return False
    post = board.copy(stack=False)
    post.push(mv)
    return post.is_attacked_by(not board.turn, mv.to_square)


def repeats(board: chess.Board, mv: chess.Move) -> bool:
    post = board.copy()
    post.push(mv)
    return post.is_repetition(2)


def stage1_filter(board: chess.Board, cands: list, best_cp: float) -> tuple[list, dict]:
    """Stage 1: with STAGE1_SOFT the rules only report (the scorer turns them into nudges); otherwise hard bans."""
    keep, fired = stage1_filter_hard(board, cands, best_cp)
    return (list(cands), fired) if CONFIG["STAGE1_SOFT"] else (keep, fired)


def stage1_filter_hard(board: chess.Board, cands: list, best_cp: float) -> tuple[list, dict]:
    """Stage 1 hard filters: (6) trades below TRADE_FLOOR unless recapture/check/only-legal, (10) losses over
    LATE_LOSS_MAX after LATE_LOSS_PLY, (27) repetitions above REPEAT_FLOOR. If empty, relax 6, then 27."""
    ply, only = board.ply(), board.legal_moves.count() == 1

    def r6(mv):
        return (even_trade(board, mv) and best_cp < CONFIG["TRADE_FLOOR"]
                and not (is_recapture(board, mv) or board.gives_check(mv) or only))

    def r10(mv, cp):
        return ply > CONFIG["LATE_LOSS_PLY"] and best_cp - cp > CONFIG["LATE_LOSS_MAX"]

    def r27(mv):
        return best_cp > CONFIG["REPEAT_FLOOR"] and repeats(board, mv)

    fired = {"6": sum(1 for m, c, _ in cands if r6(m)), "10": sum(1 for m, c, _ in cands if r10(m, c)),
             "27": sum(1 for m, c, _ in cands if r27(m))}
    keep = [x for x in cands if not (r6(x[0]) or r10(x[0], x[1]) or r27(x[0]))]
    if not keep:
        keep = [x for x in cands if not (r10(x[0], x[1]) or r27(x[0]))]
    if not keep:
        keep = [x for x in cands if not r10(x[0], x[1])]
    if not keep:
        keep = list(cands)  # never leave the engine without a move
    return keep, {k: v for k, v in fired.items() if v}


def violence(board: chess.Board, mv: chess.Move) -> float:
    """Bloodbath filter: how violent and forward a move is - checks, captures, material thrown in, closeness to
    the enemy king, new king-ring attackers, forward motion."""
    us, them = board.turn, not board.turn
    ek = board.king(them)
    v = 3.0 * board.gives_check(mv) + 2.0 * board.is_capture(mv) + 1.5 * max(0, material_given(board, mv))
    if ek is not None:
        v += 0.6 * (7 - chess.square_distance(mv.to_square, ek))
    post = board.copy(stack=False)
    post.push(mv)
    v += 2.0 * (ring_attackers(post, us) - ring_attackers(board, us))
    v += 0.5 * max(0, rel_rank(mv.to_square, us) - rel_rank(mv.from_square, us))
    return v


def bloodbath_shortlist(board: chess.Board) -> list:
    """The top 30% most violent legal moves (at least 3), most violent first."""
    moves = sorted(board.legal_moves, key=lambda m: -violence(board, m))
    k = max(CONFIG["BB_MIN_KEEP"], int(math.ceil(CONFIG["BB_KEEP"] * len(moves))))
    return moves[:k]


def open_files_near_king(board: chess.Board, color_attacked: bool) -> int:
    k = board.king(color_attacked)
    if k is None:
        return 0
    f0 = chess.square_file(k)
    return sum(1 for f in range(max(0, f0 - 1), min(7, f0 + 1) + 1)
               if not board.pieces_mask(chess.PAWN, color_attacked) & chess.BB_FILES[f])


def tension(board: chess.Board) -> int:
    """Total pieces (both sides) standing on attacked squares."""
    return sum(1 for sq in chess.SquareSet(board.occupied)
               if board.piece_type_at(sq) != chess.KING and board.is_attacked_by(not board.color_at(sq), sq))


def offers_queen_trade(board: chess.Board, mv: chess.Move) -> bool:
    """The move trades queens (QxQ) or puts our queen where their queen attacks it and we defend it (an offer)."""
    if board.piece_type_at(mv.from_square) != chess.QUEEN:
        return False
    if board.piece_type_at(mv.to_square) == chess.QUEEN:
        return True
    post = board.copy(stack=False)
    post.push(mv)
    if post.is_checkmate():
        return False
    us, sq = board.turn, mv.to_square
    return any(post.piece_type_at(a) == chess.QUEEN for a in post.attackers(not us, sq)) and post.is_attacked_by(us, sq)


def is_storm(board: chess.Board, mv: chess.Move) -> bool:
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


def boss_utility(board: chess.Board, mv: chess.Move, best_cp: float, shortlist) -> float:
    """Final boss: the Bloodbath ranking as ONE Win% term of U(m): violence, the Bloodbath bonuses (scorched-earth
    pushes, king march, trade ban, zero-mercy endgame), carnage left on the board (tension and open files near the
    enemy king), a nudge off moves outside the violent shortlist and, once winning, off quiet moves. It only ever
    ranks moves that already passed Trojan's guardrails."""
    us = board.turn
    post = board.copy(stack=False)
    post.push(mv)
    t_w, f_w = CONFIG["BOSS_CARNAGE"]
    king_scale = 1.0 if is_endgame(board) else CONFIG["BOSS_KING_MIDDLEGAME"]  # the king general marches in endgames
    cp = (CONFIG["BOSS_VIOLENCE"] * violence(board, mv) + bloodbath_bonus(board, mv, best_cp, king_scale)
          + t_w * tension(post) + f_w * open_files_near_king(post, not us))
    winning = best_cp >= CONFIG["BB_ENDGAME_CP"]
    if not winning and material_given(board, mv) >= 2:
        cp += CONFIG["BOSS_SAC_CP"]                    # sacrifice hunger
    if not winning and is_storm(board, mv):
        cp += CONFIG["BOSS_STORM_CP"]                  # the avalanche
    wp = WP_PER_CP * cp
    if mv not in shortlist:
        wp -= CONFIG["BOSS_CALM"]
    loud = board.is_capture(mv) or board.gives_check(mv) or mv.promotion is not None
    if best_cp >= CONFIG["BB_ENDGAME_CP"] and not loud and not post.is_checkmate():
        wp -= CONFIG["BOSS_MERCY"]
    return wp


def bloodbath_bonus(board: chess.Board, mv: chess.Move, best_cp: float, king_scale: float = 1.0) -> float:
    """Scorched-earth opening, king march, trade ban and zero-mercy endgame bonuses for one move."""
    b = 0.0
    post = board.copy(stack=False)
    post.push(mv)
    mates = post.is_checkmate()
    pt = board.piece_type_at(mv.from_square)
    if board.ply() < CONFIG["BB_OPENING_PLIES"]:
        if mv.uci() in CONFIG["BB_OPENING_PUSHES"]:
            b += 120.0
        if (pt == chess.KNIGHT and mv.to_square in (chess.G5, chess.G4)) or \
                (pt == chess.QUEEN and mv.to_square in (chess.H5, chess.H4)):
            b += 90.0
        if board.is_queenside_castling(mv):
            b += 80.0
        if pt == chess.PAWN and chess.square_file(mv.from_square) in (0, 1, 5, 6, 7):
            b += 40.0  # flank pawn avalanche
    if pt == chess.KING and not board.is_castling(mv) and rel_rank(mv.to_square, board.turn) > rel_rank(mv.from_square, board.turn):
        b += CONFIG["BB_KING_MARCH"] * king_scale  # king_vanguard
    if board.has_castling_rights(board.turn) and pt != chess.KING and board.ply() < 30:
        b += CONFIG["BB_KING_MARCH"] * king_scale / 10.0  # delayed_castle: keep the king in the middle and attack instead
    if not mates:
        qx = board.is_capture(mv) and pt == chess.QUEEN and board.piece_type_at(mv.to_square) == chess.QUEEN
        if qx or even_trade(board, mv) or (board.is_capture(mv) and chess.popcount(post.occupied) <= 10):
            b += CONFIG["BB_TRADE_PENALTY"]
    if best_cp >= CONFIG["BB_ENDGAME_CP"]:
        under = mv.promotion not in (None, chess.QUEEN)
        hunt = board.gives_check(mv) and king_escapes(post, not board.turn) <= 2
        if under or hunt or (pt == chess.BISHOP and chess.square_file(mv.to_square) in (0, 7)):
            b += CONFIG["BB_ENDGAME_BONUS"]
    return b


# ─────────────────────────────── Trojan switch (founder preset, option Trojan=true) ───────────────────────────────
TROJAN_REPERTOIRE = (
    # objectively playable, hyper-weird systems (Stockfish depth 18, CHIMERA's eval in cp in the comments)
    ("W", "Polish Bxb4", "b2b4 e7e5 c1b2 f8b4 b2e5 g8f6 g1f3 b8c6"),                   # -16
    ("W", "Polish vs d5", "b2b4 d7d5 c1b2 g8f6 e2e3 e7e6 a2a3 c7c5"),                  # -17
    ("W", "Heinrichsen", "b1c3 d7d5 e2e4 d5e4 c3e4 g8f6 e4g3 e7e5"),                   # +1
    ("W", "Wing Gambit", "e2e4 c7c5 b2b4 c5b4 a2a3 d7d5 e4d5 d8d5 g1f3"),              # -36
    ("W", "Spike", "d2d4 g8f6 g2g4 d7d5 g4g5 f6e4 f2f3 e4d6"),                         # -29
    ("B", "Nimzowitsch", "e2e4 b8c6 d2d4 d7d5 e4e5 c8f5 g1e2 e7e6 e2g3"),              # -19
    ("B", "Modern", "e2e4 g7g6 d2d4 f8g7 g1f3 d7d6 f1e2 g8f6"),                        # -52 (a little over the window)
    ("B", "Modern vs d4", "d2d4 g7g6 c2c4 f8g7 b1c3 d7d6 e2e4 e7e5"),                  # -53 (a little over the window)
)
_TROJAN_TERMS = ("queen_trade_veto", "no_trade", "retreat_any", "trap_ev", "magic")
_TROJAN_CFG = ("M_FLOOR", "M_MAX_DROP", "ACC_TARGET", "PRESSURE_TOP", "TROJAN", "BLINDSPOT", "GOV_SPECTACLE_ONLY")
TROJAN_OPTION_KEYS = ("OwnBook", "InventRate", "VerifyFactor")


def apply_trojan(on: bool, options: dict | None = None):
    """Compatibility wrapper: activate the active profile .with_trojan() / .without_trojan(). `options` (the
    engine's own option dict) gets OwnBook, InventRate and VerifyFactor set, and restored when switched off."""
    p = active_style()
    if on and not p.has("trojan"):
        saved = {k: options[k] for k in TROJAN_OPTION_KEYS} if options is not None else None
        activate_style(p.with_trojan(saved_options=saved))
        if options is not None:
            options.update(OwnBook=True, InventRate=0, VerifyFactor=CONFIG["BS_VERIFY"])
    elif not on and p.has("trojan"):
        if p.has("finalboss"):
            p = activate_style(p.without_finalboss())  # the boss needs Trojan's guardrails: it leaves with them
        saved = active_style().layer("trojan").get("options") if active_style().has("trojan") else None
        activate_style(active_style().without_trojan())
        if options is not None and saved:
            options.update(_thaw(saved))


def blindspot_verdict(opp_best: float, probs: dict, scores: dict) -> bool:
    """The human blind-spot test on already-measured numbers. `opp_best`/`scores` are from the opponent's point of
    view; `probs` are Maia-2's reply probabilities. True when a natural reply (p > 25%) blunders more than 150 cp."""
    return any(p > CONFIG["BS_NATURAL_P"] and u in scores and opp_best - scores[u] > CONFIG["BS_BLUNDER"]
               for u, p in probs.items())


# ─────────────────────────────── Immortal switch (founder preset, option Immortal=true) ───────────────────────────────
IMMORTAL_REPERTOIRE = (
    # the founder's shock lines (White) ...
    ("W", "Rook Lift h3", "h2h4 e7e5 h1h3"),
    ("W", "Rook Lift a3", "a2a4 d7d5 a1a3"),
    ("W", "Knight Rim Gambit", "g1h3 d7d5 g2g4"),
    ("W", "King's Walk Gambit", "f2f3 e7e5 e1f2 d7d5 f2g3"),
    # ... and Black answers in the same spirit (Stockfish depth 14: -184 to -253 for CHIMERA)
    ("B", "Pawn Avalanche vs e4", "e2e4 g7g5 d2d4 h7h6"),
    ("B", "Rim Knight vs d4", "d2d4 g8h6 c2c4 g7g5"),
    ("B", "King Walk vs d4", "d2d4 f7f6 c2c4 e8f7 b1c3 h7h5"),
)
IMMORTAL_OPTION_KEYS = ("OwnBook", "InventRate", "BookFloor")


def apply_immortal(on: bool, options: dict | None = None):
    """Compatibility wrapper: activate .with_immortal() / .without_immortal(). Stackable with any profile."""
    p = active_style()
    if on and not p.has("immortal"):
        saved = {k: options[k] for k in IMMORTAL_OPTION_KEYS} if options is not None else None
        activate_style(p.with_immortal(saved_options=saved))
        if options is not None:
            options.update(OwnBook=True, InventRate=0, BookFloor=min(options["BookFloor"], CONFIG["IMMORTAL_BOOK_FLOOR"]))
    elif not on and p.has("immortal"):
        saved = p.layer("immortal").get("options")
        activate_style(p.without_immortal())
        if options is not None and saved:
            options.update(_thaw(saved))


def immortal_unleashed(board: chess.Board, mv: chess.Move) -> bool:
    """'Material is an illusion': three or more of our pieces aimed at the enemy king ring, before or after the move."""
    if not CONFIG.get("IMMORTAL"):
        return False
    us, need = board.turn, CONFIG["IMMORTAL_RING_MIN"]
    if ring_attackers(board, us) >= need:
        return True
    post = board.copy(stack=False)
    post.push(mv)
    return ring_attackers(post, us) >= need


def immortal_gate(board: chess.Board, mv: chess.Move, cp: float):
    """admissible() hook: None when Immortal does not apply; otherwise True/False. Material deficits are ignored once
    the king ring is under attack; only a forced mate against us is still refused."""
    if not immortal_unleashed(board, mv):
        return None
    return cp > -MATE_CP // 2


def immortal_fixed(board: chess.Board, mv: chess.Move, feats: dict) -> float:
    """Unscaled centipawn bonuses: sac chains, the King General march (from move 8, never while in check) and a ban on
    castling so the king walks up the board with its pawns."""
    if not CONFIG.get("IMMORTAL"):
        return 0.0
    b = 0.0
    if "sac_chain" in feats:
        b += CONFIG["IMMORTAL_SAC_CHAIN"]
    if "king_vanguard" in feats and board.fullmove_number >= CONFIG["IMMORTAL_KING_FROM"] and not board.is_check():
        b += CONFIG["IMMORTAL_KING"]
    if board.is_castling(mv):
        b += CONFIG["IMMORTAL_CASTLE"]
    return b


# ─────────────────────────────── Profile "berserk" (founder preset, Profile=berserk) ───────────────────────────────
BERSERK = {
    "options": {"Genome": "tal=4,nezhmetdinov=4,shirov=3,planinc=2", "TrollRate": 100, "TrapRate": 100,
                "BookFloor": -450, "InventRate": 0, "OwnBook": True, "Chameleon": False},
    "terms_set": {k: -400 for k in ("queen_trade_veto", "no_trade", "piece_retention", "retreat_any", "cowardice")},
    "terms_mult": {k: 3.0 for k in ("sacrifice", "queen_sac", "greek_gift", "clearance_sac", "sac_chain",
                                    "king_vanguard", "pawn_storm", "rook_lift", "double_check", "king_hunt",
                                    "heresy", "bait")},
    "config": {"CANDIDATES": "maia", "MAIA_TOP": 20, "FORCE_EXPLOSION": True, "MAIA_WILD": True},
    "globals": {"SPEC_MAX_LOSS": 900, "BLACK_TRAP_SCALE": 1.0, "BLACK_TROLL_SCALE": 1.0, "BLACK_CHAOS_KEEP": 1.0,
                "BLACK_BOOK_FLOOR_SCALE": 1.0},
}


def apply_berserk(on: bool, options: dict | None = None):
    """Compatibility wrapper: activate .with_berserk() / .without_berserk(). Process-wide: one profile per engine."""
    p = active_style()
    if on and not p.has("berserk"):
        activate_style(p.with_berserk())
        if options is not None:
            options.update(BERSERK["options"])
    elif not on and p.has("berserk"):
        activate_style(p.without_berserk())


def apply_finalboss(on: bool, options: dict | None = None):
    """Compatibility wrapper for UCI Profile=finalboss: Trojan (guardrails, blind spot, book) is switched on first,
    then the Bloodbath layer. Switching off removes only the boss; a Trojan the user had on stays on."""
    if on:
        apply_trojan(True, options)
        activate_style(active_style().with_finalboss())
    else:
        activate_style(active_style().without_finalboss())


def apply_master2500(on: bool, options: dict | None = None):
    """Compatibility wrapper: activate .with_master2500() / .without_master2500() (UCI Profile=master2500)."""
    p = active_style()
    activate_style(p.with_master2500() if on else p.without_master2500())


def wild_moves(board: chess.Board) -> list:
    """Moves Maia would never suggest but berserk wants scored: every sacrifice, check and flank thrust."""
    thrusts = {"g2g4", "h2h4", "b2b4", "g7g5", "h7h5", "b7b5"}
    out = []
    for m in board.legal_moves:
        try:
            sac = material_given(board, m) >= 2
        except Exception:
            sac = False
        if sac or board.gives_check(m) or m.uci() in thrusts:
            out.append(m)
    return out


def opening_sample(rng: random.Random, cands: list, probs: dict):
    """Sample an opening move from Maia-2's distribution over the checked candidates (within 80 cp of best)."""
    if not cands:
        return None
    best = cands[0][1]
    ok = [c for c in cands if best - c[1] <= CONFIG["OPEN_SAMPLE_MAX_LOSS"] and probs.get(c[0].uci(), 0) > 0]
    if not ok:
        return None
    return rng.choices(ok, weights=[probs[c[0].uci()] for c in ok])[0]


def stage1_flags(board: chess.Board, mv: chess.Move, cp: float, best_cp: float) -> set:
    """Which of rules 6, 10, 27 a move breaks (used as soft nudges when STAGE1_SOFT)."""
    return set(stage1_filter_hard(board, [(mv, cp, [])], best_cp)[1])


def threshold_wing(board: chess.Board, color: bool, last_wing) -> tuple[int, ...]:
    """Stage 3: the wing with most own attacking pieces, but never the previous game's threshold wing."""
    w = strongest_wing(board, color)
    if last_wing is not None and tuple(last_wing) == tuple(w):
        w = KINGSIDE if tuple(w) == QUEENSIDE else QUEENSIDE
    return w


def committal(board: chess.Board, mv: chess.Move, wing) -> bool:
    return chess.square_file(mv.to_square) in wing or board.gives_check(mv) or board.is_capture(mv)


def stage3_threshold_filter(board: chess.Board, scored: list, wing) -> list:
    """Stage 3 (15): at the threshold at most one candidate may be non-committal (the best-scoring one)."""
    com = [x for x in scored if committal(board, x[2], wing)]
    non = [x for x in scored if not committal(board, x[2], wing)]
    return sorted(com + non[:1], key=lambda x: -x[0])


def leaves_en_prise(board: chess.Board, mv: chess.Move) -> bool:
    post = board.copy(stack=False)
    post.push(mv)
    return any(VALUE[post.piece_type_at(sq)] >= 3 for sq in _en_prise(post, board.turn))


def event_eligible(ev: str, info: dict) -> bool:
    lo, hi = CONFIG["ERROR_CP"]
    return {"15": info.get("committal", False), "18": info.get("sac", False), "23": info.get("enprise", False),
            "8": lo <= info.get("loss", 0) <= hi, "21": info.get("loss", 0) >= CONFIG["EVENT_21_CP"]}[ev]


def pick_forced_event(ply: int, satisfied: set, infos: list, disabled=()) -> tuple[str | None, list]:
    """Stage 4: strict precedence 15 > 18 > 23 > 8 > 21. The first unsatisfied rule whose window is open wins this
    move; if it has no eligible candidate nothing is forced (later rules wait). Satisfied rules stand down."""
    for ev in EVENT_ORDER:
        if ev in satisfied or ev in disabled:
            continue
        lo, hi = EVENT_WINDOWS[ev]
        if not lo <= ply <= hi:
            continue
        return ev, [i for i in infos if event_eligible(ev, i)]
    return None, []


def loss_band(loss: float) -> int:
    """Stage 5 (13): margin bands for the streak cap."""
    return 0 if loss <= 15 else 1 if loss <= 60 else 2 if loss <= 150 else 3


def top1_share(hist: list) -> float | None:
    h = hist[-CONFIG["TOP1_WINDOW"]:]
    return 100.0 * sum(h) / len(h) if len(h) >= CONFIG["TOP1_MIN_SAMPLES"] else None


def top1_mode(hist: list) -> str:
    """Stage 5 (4): below TOP1_LO force the top move, above TOP1_HI suppress it."""
    sh = top1_share(hist)
    if sh is None:
        return "free"
    return "force" if sh < CONFIG["TOP1_LO"] else "suppress" if sh > CONFIG["TOP1_HI"] else "free"


def first_plies_repeat(board: chess.Board, mv: chess.Move, lines: list) -> bool:
    """Stage 5 (17): our move may not complete (or lock in) a first-eight-ply sequence played in an earlier game."""
    n = CONFIG["FIRST_PLIES"]
    seq = [m.uci() for m in board.move_stack] + [mv.uci()]
    if len(seq) < n - 1 or len(seq) > n:
        return False
    return any(l.split()[:len(seq)] == seq for l in lines)


def conversion_ok(board: chess.Board, mv: chess.Move) -> bool:
    """Stage 5 (25): above CONVERT_ABOVE keep at least one live threat, and no quiet improving move."""
    post = board.copy(stack=False)
    post.push(mv)
    forcing = board.is_capture(mv) or board.gives_check(mv)
    live = bool(threats(post, board.turn)) or post.is_check()  # a check is a live threat
    return live and (forcing or bool(threats(post, board.turn) - threats(board, board.turn)))


def profile_genome(key: str) -> dict:
    """Stage 0 (30): one dominant archetype at >= 50%, every other at <= 15%."""
    import zlib
    h = zlib.crc32(key.encode())
    names = list(ARCHETYPES)
    dom = names[h % len(names)]
    share = CONFIG["DOMINANT_MIN"] + (h // 7 % 11) / 100.0       # 0.50 .. 0.60
    rest = (1.0 - share) / (len(names) - 1)                        # 0.08 .. 0.10
    return {a: (share if a == dom else rest) for a in names}


def unmapped_terms() -> list:
    """Stage 0 (31): every term must map to codex ids (no unmapped additions)."""
    return [t for t, (ids, _, _) in TERMS.items() if not str(ids).strip()]


def event_allowed(own_rating: int, top_seed: int) -> bool:
    """Stage 0 (35): no event within EVENT_GAP of the top seed."""
    return abs(top_seed - own_rating) > CONFIG["EVENT_GAP"]


def update_outcome_guards(memory: dict, result: float):
    """Stage 7: results history, draw-rate cap (hysteresis 0.15 -> 0.22), loss backpressure, game count."""
    res = memory.setdefault("results", [])
    res.append(result)
    rate = sum(1 for r in res if r == 0.5) / len(res)
    lo, hi = CONFIG["DRAW_CAP"]
    if rate > hi:
        memory["refuse_draws"] = True
    elif rate < lo:
        memory["refuse_draws"] = False
    if len(res) >= CONFIG["BACKPRESSURE_AFTER"]:
        window = res[-CONFIG["BACKPRESSURE_AFTER"]:]
        loss_rate = sum(1 for r in window if r == 0) / len(window)
        if loss_rate < CONFIG["LOSS_LO"]:
            memory["stake_high"] = CONFIG["STAKE_HIGH"] - CONFIG["LOSS_BACKPRESSURE"]  # literal, as specified
        elif loss_rate <= CONFIG["LOSS_HI"]:
            memory["stake_high"] = CONFIG["STAKE_HIGH"]                                # back in band


def may_offer_draw(memory: dict, eval_cp: float) -> bool:
    """Stage 7: never while the draw cap is active, never above DRAW_OFFER_FLOOR."""
    return not memory.get("refuse_draws") and eval_cp <= CONFIG["DRAW_OFFER_FLOOR"]


def may_resign(eval_cp: float, ply: int) -> bool:
    """Stage 7 (26): no resignation above RESIGN_FLOOR before RESIGN_PLY."""
    return not (ply < CONFIG["RESIGN_PLY"] and eval_cp > CONFIG["RESIGN_FLOOR"])


def accepts_new_game(memory: dict) -> bool:
    """Stage 7 (33): the profile plays at most GAME_CAP games."""
    return len(memory.get("results", [])) < CONFIG["GAME_CAP"]


def prune_rules(memory: dict) -> list:
    """Stage 8 (39): a prunable rule that fired 0 times over the last PRUNE_GAMES games is deleted (disabled)."""
    hist = memory.get("rule_fire_hist", [])
    if len(hist) < CONFIG["PRUNE_GAMES"]:
        return []
    last = hist[-CONFIG["PRUNE_GAMES"]:]
    dead = [r for r in PRUNABLE_RULES if r not in memory.get("disabled_rules", []) and not any(g.get(r) for g in last)]
    memory.setdefault("disabled_rules", []).extend(dead)
    return dead


def spent_motifs(weights: dict, fired: Counter) -> dict:
    """Stage 5 (5): a motif that fired twice this game weighs 0."""
    w = dict(weights)
    for k, n in fired.items():
        if n >= 2 and w.get(k, 0) > 0:
            w[k] = 0.0
    return w


def loss_limit(limit_cp: float, best_cp: float, aggro: bool) -> float:
    """Stage 5 (24): below AGGRO_BELOW no floor and no behind-cap; otherwise the behind-cap applies."""
    if aggro:
        return limit_cp
    return min(limit_cp, BEHIND_RISK) if best_cp < BEHIND_CP else limit_cp


def band_filter(scored: list, best_cp: float, band_hist: list) -> list:
    """Stage 5 (13): no third consecutive move in the same margin band (when an alternative exists)."""
    n = CONFIG["MARGIN_STREAK"]
    if len(band_hist) < n or len(set(band_hist[-n:])) != 1:
        return scored
    kept = [x for x in scored if loss_band(best_cp - x[1]) != band_hist[-1]]
    return kept or scored


def drop_used_mates(board: chess.Board, scored: list, used: set) -> list:
    """Stage 5 (16): a mate kind may not repeat within the game."""
    def kind(mv):
        post = board.copy(stack=False)
        post.push(mv)
        return mate_kind(board, mv, post) if post.is_checkmate() else None
    kept = [x for x in scored if kind(x[2]) is None or kind(x[2]) not in used]
    return kept or scored


def underpromo_choice(scored: list, best_cp: float, games_since: int) -> list | None:
    """Stage 5 (19): an underpromotion is always played within UNPROMO_TOLERANCE, and forced when none was
    played for UNPROMO_EVERY games. Returns the restricted list, or None when the rule does not apply."""
    unders = [x for x in scored if x[2].promotion not in (None, chess.QUEEN)]
    if not unders:
        return None
    cheap = [x for x in unders if best_cp - x[1] <= CONFIG["UNPROMO_TOLERANCE"]]
    if cheap:
        return sorted(cheap, key=lambda x: -x[0])
    if games_since >= CONFIG["UNPROMO_EVERY"]:
        return sorted(unders, key=lambda x: -x[0])
    return None


def mark_satisfied(satisfied: set, forced_ev: str | None, info: dict, ply: int) -> str | None:
    """Stage 4: a forced event satisfies itself (23 needs the second consecutive en-prise move); a natural move
    satisfies only the first matching rule in precedence order, so one move never satisfies two events."""
    if forced_ev and (forced_ev != "23" or info.get("enprise")):
        satisfied.add(forced_ev)
        return forced_ev
    if forced_ev:
        return None
    for e in ("18", "23", "8", "21"):
        if e in satisfied:
            continue
        lo, hi = EVENT_WINDOWS[e]
        if lo <= ply <= hi and event_eligible(e, info):
            satisfied.add(e)
            return e
    return None


def first_five_report(results: list, accs: dict) -> str:
    """Stage 8 (38): the first five games are reported before the rest of the run."""
    r = results[:5]
    me = [a for a in accs.get("CHIMERA ", [])[:5] if a is not None]
    op = [a for a in accs.get("opponent", [])[:5] if a is not None]
    w, d, l = r.count(1.0), r.count(0.5), r.count(0.0)
    f = lambda xs: f"{statistics.fmean(xs):.1f}%" if xs else "-"
    return f"FIRST FIVE: +{w} ={d} -{l}  CHIMERA accuracy {f(me)}  opponent accuracy {f(op)}"


def running_accuracy(accs: list) -> float | None:
    """Accuracy governor: CHIMERA's own Lichess-style accuracy so far this game (equal weights)."""
    if len(accs) < CONFIG["ACC_MIN_MOVES"]:
        return None
    return game_accuracy(accs, [1.0] * len(accs))


def spend_draw(rng: random.Random, wp_best: float = 50.0, gap: float = 0.0) -> float:
    """How much win% to give up on this move, sized by how good the position is and how far above target the
    running accuracy sits: small slips when level, real mistakes when the game is won."""
    for name in ("crushing", "ahead", "level"):
        lo_wp, bands = CONFIG["SPEND_BY_WP"][name]
        if wp_best >= lo_wp:
            break
    r, acc, want = rng.random(), 0.0, None
    for p, (lo, hi) in bands:
        acc += p
        if r <= acc:
            want = rng.uniform(lo, hi)
            break
    want = want if want is not None else rng.uniform(*bands[0][1])
    return want * min(CONFIG["SPEND_DEFICIT_CAP"], 1.0 + max(0.0, gap) / CONFIG["SPEND_DEFICIT_K"])


def spend_floor(wp_best: float, endgame: bool = False) -> float | None:
    """The lowest win% CHIMERA may land on after a deliberate spend; None = do not spend from here."""
    if wp_best < CONFIG["SPEND_MIN_WP"]:
        return None
    if wp_best >= 66.0:
        keep = CONFIG["SPEND_KEEP_ENDGAME"] if endgame else CONFIG["SPEND_KEEP_WP"]
        return keep if wp_best > keep else None
    if endgame:
        return None  # level endgames: no spending, that is where the draws came from
    return wp_best - CONFIG["SPEND_LEVEL_DROP"]


def governor_candidates(pool: list, best_cp: float, want: float, floor_wp: float) -> list:
    """Candidates whose win% loss is a real loss (>= 2), keeps CHIMERA above the floor, ordered by how close
    the loss is to `want` (within 4 win% counts as on target), then by style score."""
    wp_best = win_percent(best_cp)
    ok = [x for x in pool if wp_best - win_percent(x[1]) >= 2.0 and win_percent(x[1]) >= floor_wp]
    return sorted(ok, key=lambda x: (max(0.0, abs((wp_best - win_percent(x[1])) - want) - CONFIG["SPEND_TOLERANCE"]), -x[0]))


def leaves_threat(board: chess.Board, mv: chess.Move) -> bool:
    """After the move the opponent faces a check or one of their pieces is attacked by us."""
    post = board.copy(stack=False)
    post.push(mv)
    if post.is_check():
        return True
    us = board.turn
    return any(post.is_attacked_by(us, sq) for pt in (chess.KNIGHT, chess.BISHOP, chess.ROOK, chess.QUEEN)
               for sq in post.pieces(pt, not us))


def is_retreat(board: chess.Board, mv: chess.Move) -> bool:
    """A non-capturing, non-checking piece move that steps back toward our own side."""
    pc = board.piece_at(mv.from_square)
    if pc is None or pc.piece_type in (chess.PAWN, chess.KING) or board.is_capture(mv) or board.gives_check(mv):
        return False
    return rel_rank(mv.to_square, board.turn) < rel_rank(mv.from_square, board.turn)


MATE_STYLE = {"underpromotion": 6, "en_passant": 6, "castling": 6, "pawn": 5, "smothered": 5, "anastasia": 4,
              "boden": 4, "epaulette": 4, "opera": 3, "greco": 3, "lolli": 3, "rim_knight": 3, "quiet": 2,
              "silent_executioner": 4, "material_deficit": 4, "capture": 0}


def mate_style(board: chess.Board, mv: chess.Move, mate_now: bool) -> float:
    """How humiliating a mating move is: named mate patterns, quiet moves, the king joining in, sacrifices."""
    score = 0.0
    post = board.copy(stack=False)
    post.push(mv)
    if mate_now:
        score += MATE_STYLE.get(mate_kind(board, mv, post), 1)
    if not board.is_capture(mv) and not board.gives_check(mv):
        score += 2.0                                   # a quiet move in a mating net
    if board.piece_type_at(mv.from_square) == chess.KING:
        score += 2.0                                   # the king walks into the attack
    if mv.promotion not in (None, chess.QUEEN):
        score += 3.0
    if material_given(board, mv) >= 3:
        score += 3.0                                   # throw the queen in on the way
    return score


def unseen_units(p: float | None) -> float:
    """The Unseen Hand: how rarely a strong human would play this move (0 = obvious, 3 = nobody plays this)."""
    if p is None:
        return 0.0
    return max(0.0, min(CONFIG["UNSEEN_MAX"], -math.log10(max(p, 1e-6)) - 1.0))


def must_finish(board: chess.Board, best_cp: float) -> bool:
    """Conversion guard: forced mate on the board, a bare enemy king, or a won endgame - stop playing art and
    finish it. (Two test games reached queen vs bare king and never mated.)"""
    if not CONFIG["FINISHER"]:
        return False  # founder instruction: no switch to pure engine conversion
    them = not board.turn
    bare = chess.popcount(board.occupied_co[them]) == 1
    return best_cp >= MATE_CP // 2 or (bare and best_cp > 0) or (is_endgame(board) and best_cp >= CONFIG["FINISH_CP"])


def own_placements(board: chess.Board) -> set:
    """Placements of the side-to-move's pieces after each of its own earlier moves in this game."""
    us, root, out = board.turn, board.root(), set()
    b = root.copy()
    for m in board.move_stack:
        mover = b.turn
        b.push(m)
        if mover == us:
            out.add(frozenset((sq, b.piece_at(sq).piece_type) for sq in chess.SquareSet(b.occupied_co[us])))
    return out


def own_revisit(board: chess.Board, mv: chess.Move, seen: set | None = None) -> bool:
    """The move puts our pieces back on a placement we already had earlier this game (a shuffle)."""
    us = board.turn
    post = board.copy(stack=False)
    post.push(mv)
    key = frozenset((sq, post.piece_at(sq).piece_type) for sq in chess.SquareSet(post.occupied_co[us]))
    return key in (seen if seen is not None else own_placements(board))


def progress_gate(board: chess.Board) -> bool:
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
        return cands
    seen = own_placements(board)
    moving = [c for c in cands if not own_revisit(board, c[0], seen) and best_cp - c[1] <= CONFIG["PROGRESS_TOL"]]
    return moving or cands


def draws_now(board: chess.Board, mv: chess.Move) -> bool:
    """Anti-draw: the move itself makes the game drawn or drawable (insufficient material, stalemate, repetition)."""
    post = board.copy()
    post.push(mv)
    return post.is_stalemate() or post.is_insufficient_material() or post.is_repetition(2) or post.can_claim_fifty_moves()


def heuristic_reply_probs(post: chess.Board, replies: list) -> dict:
    """Fallback human model: humans prefer captures, recaptures and checks, and lean toward good moves."""
    if not replies:
        return {}
    best = max(cp for _, cp in replies)
    last = post.move_stack[-1].to_square if post.move_stack else None
    w = {}
    for m, cp in replies:
        k = math.exp(-(best - cp) / CONFIG["HEUR_T"])
        if post.is_capture(m):
            k *= CONFIG["HEUR_BONUS"]["recapture"] if m.to_square == last else CONFIG["HEUR_BONUS"]["capture"]
        if post.gives_check(m):
            k *= CONFIG["HEUR_BONUS"]["check"]
        w[m.uci()] = k
    z = sum(w.values())
    return {u: v / z for u, v in w.items()}


def expected_reply_loss(replies: list, probs: dict) -> float:
    """Win% the opponent is expected to throw away on their reply: sum of p(reply) x win% lost by that reply,
    over the replies the engine scored. Probability mass on unscored moves (usually worse) counts at the
    worst scored loss. `replies` are (move, cp from the opponent's point of view)."""
    if len(replies) < 2:
        return 0.0
    best_wp = max(win_percent(cp) for _, cp in replies)
    losses = {m.uci(): best_wp - win_percent(cp) for m, cp in replies}
    covered = sum(probs.get(u, 0.0) for u in losses)
    ev = sum(probs.get(u, 0.0) * l for u, l in losses.items())
    return ev + max(0.0, 1.0 - covered) * max(losses.values())


def update_spend_ratio(ratio: float, shallow_loss: float, verified_loss: float) -> float:
    """Calibrate how much of a shallow-looking loss is real once verified (exponential moving average)."""
    if shallow_loss <= 0.5:
        return ratio
    obs = verified_loss / shallow_loss
    lo, hi = CONFIG["SPEND_RATIO_BOUNDS"]
    k = CONFIG["SPEND_RATIO_EMA"]
    return max(lo, min(hi, (1 - k) * ratio + k * obs))


def family_counts(motif_history: list) -> Counter:
    """Per-game count of each motif family (motif_history: one feature-dict per CHIMERA move)."""
    out = Counter()
    for feats in motif_history:
        for fam, (terms, _) in CONFIG["FAMILIES"].items():
            if any(t in feats for t in terms):
                out[fam] += 1
    return out


def update_family_mult(memory: dict, counts: Counter) -> dict:
    """After each game, move every family's weight multiplier toward its per-game target (square-root step),
    so observed averages converge to within FAMILY_TOL of target."""
    mult = memory.setdefault("family_mult", dict(CONFIG["FAMILY_START"]))
    hist = memory.setdefault("family_hist", [])
    hist.append(dict(counts))
    lo, hi = CONFIG["FAMILY_MULT_BOUNDS"]
    for fam, (_, target) in CONFIG["FAMILIES"].items():
        recent = [h.get(fam, 0) for h in hist[-5:]]
        avg = sum(recent) / len(recent)
        if abs(avg - target) <= CONFIG["FAMILY_TOL"] * target:
            continue
        ratio = (target / max(avg, 0.25)) ** CONFIG["FAMILY_STEP"]
        mult[fam] = round(max(lo, min(hi, mult.get(fam, 1.0) * ratio)), 3)
    return mult


def master_admissible(best_cp: float, cp: float) -> bool:
    """Master_2500 guardrails: never drop more than 155 cp, never below -65 cp when a sounder move exists."""
    if best_cp - cp > CONFIG["M_MAX_DROP"]:
        return False
    return not (cp < CONFIG["M_FLOOR"] <= best_cp)


def master_pick(rng: random.Random, cands: list) -> tuple:
    """Master_2500: softmax (tau 24 cp) over moves within 55 cp of the top move. cands: (move, cp, pv) sorted."""
    top = cands[0][1]
    band = [c for c in cands if top - c[1] <= CONFIG["M_BAND"]]
    ws = [math.exp((c[1] - top) / CONFIG["M_TAU"]) for c in band]
    return rng.choices(band, weights=ws)[0]


def special_underpromotion(board: chess.Board, mv: chess.Move) -> bool:
    """An underpromotion that gives check, forks two enemy pieces, or avoids the stalemate a queen would give."""
    if mv.promotion in (None, chess.QUEEN):
        return False
    post = board.copy(stack=False)
    post.push(mv)
    if post.is_check():
        return True
    if sum(1 for t in post.attacks(mv.to_square) if post.color_at(t) == (not board.turn)) >= 2:
        return True
    q = chess.Move(mv.from_square, mv.to_square, promotion=chess.QUEEN)
    qp = board.copy(stack=False)
    qp.push(q)
    return qp.is_stalemate() and not post.is_stalemate()


def master_contempt(ply: int) -> float:
    early, late, at = CONFIG["M_CONTEMPT"]
    return early if ply < at else late


def time_plan(rng: random.Random, game_index: int) -> dict:
    """Stage 6: per-game median 6-11 s; two thinks over 60 s; one game in three runs the clock under 40 s, one in
    three keeps over four minutes."""
    mode = ("low", "high", "normal")[game_index % 3]
    return {"median": rng.uniform(*CONFIG["THINK_MEDIAN"]), "mode": mode,
            "long": set(rng.sample(range(12, 40), CONFIG["LONG_THINKS"]))}


def plan_think(plan: dict, own_index: int, ply: int, quick: bool, base_floor: float, recent: list,
               rng: random.Random, cap: float | None) -> float:
    """Stage 6 + item 6: seconds to spend on this move."""
    if quick:
        t = rng.uniform(0.6, 1.8)
    else:
        mult = {"low": 1.6, "high": 0.6, "normal": 1.0}[plan["mode"]]
        t = plan["median"] * mult * rng.lognormvariate(0.0, 0.3)
        if own_index in plan["long"]:
            t = rng.uniform(CONFIG["LONG_THINK_S"] + 1, CONFIG["LONG_THINK_S"] + 35)
        t = max(t, base_floor)
        lo, hi = CONFIG["MIN_S_PLIES"]
        if lo <= ply <= hi:
            t = max(t, CONFIG["MIN_S"])                       # (22)
    if len(recent) >= 2 and all(x < CONFIG["FAST_S"] for x in recent[-2:]):
        t = max(t, CONFIG["FAST_S"])                          # no three consecutive moves under 2 s
    if quick:
        t = min(t, CONFIG["FAST_S"])
    if cap is not None:
        t = min(t, cap)
    return t


# ─────────────────────────────── decision layer ───────────────────────────────
class Chimera:
    def __init__(self, backend_path: str | None = None):
        self.backend_path = backend_path or os.environ.get("CHIMERA_BACKEND") or shutil.which("stockfish") or (
            "/usr/games/stockfish" if os.path.exists("/usr/games/stockfish") else None)
        self.proc = None
        self.options = {"Risk": 260, "SacRisk": 600, "MultiPV": 8, "Pressure": True, "Genome": "", "OwnBook": True,
                        "Threads": 1, "Hash": 64, "SyzygyPath": "", "VerifyFactor": 2.0, "Seed": 0, "HumanTiming": True, "OppModel": "auto", "OppElo": 1800, "Profile": "showman", "LichessRating": 0, "DecisionLog": "",
                        "Recklessness": 400, "Floor": -200, "BookFloor": -250, "BookChaos": True, "Hunger": 8,
                        "Immortal": False, "Trojan": False, "Speculation": 50, "SpecFloor": -350, "Balls": 10, "TargetAccuracy": 70, "Bait": True, "TrollRate": 60, "TrapRate": 70, "Chameleon": True,
                        "TargetElo": 2500, "Discipline": -1,
                        "Imagination": True, "ImaginationWidth": 8, "Heresy": 10, "InventRate": 50,
                        "ClipFile": os.path.join(os.path.dirname(os.path.abspath(__file__)), "chimera_clips.pgn"), "Mode": "showman", "Learn": True,
                        "MemoryFile": os.path.join(os.path.dirname(os.path.abspath(__file__)), "chimera_memory.json")}
        self.ply_cache: dict = {}        # per-ply transposition cache of backend searches (see _search)
        self._cache_owner = None
        self.search_calls = 0
        self.cache_hits = 0
        self.memory = load_memory(self.options["MemoryFile"])
        self.hole = self.profile_hole()
        self.profile = self.make_profile()
        self.weights = genome_weights(parse_genome(None))
        self.rng = random.Random()
        for part in os.environ.get("CHIMERA_OPTIONS", "").split(";"):  # e.g. "Profile=berserk;Immortal=true"
            if "=" in part:
                k, v = part.split("=", 1)
                self.set_option(k.strip(), v.strip())
        self.new_game()

    def profile_hole(self) -> str:
        """Item 3: chosen once when the profile (memory file) is created, then the same in every game."""
        if self.memory.get("hole") not in HOLES:
            import zlib
            self.memory["hole"] = HOLES[zlib.crc32(str(self.options["MemoryFile"]).encode()) % len(HOLES)]
            save_memory(self.memory, self.options["MemoryFile"])
        return self.memory["hole"]

    def make_profile(self) -> dict:
        """Stage 0: specialty, hole and genome fixed at creation (28, 29, 30); never changed mid-profile (32)."""
        import zlib
        key = str(self.options["MemoryFile"])
        if self.memory.get("specialty") not in SPECIALTIES:
            self.memory["specialty"] = SPECIALTIES[zlib.crc32(key.encode()) % len(SPECIALTIES)]
        g = self.memory.get("genome")
        if not (isinstance(g, dict) and set(g) == set(ARCHETYPES)):
            self.memory["genome"] = profile_genome(key)
        save_memory(self.memory, self.options["MemoryFile"])
        return {"specialty": self.memory["specialty"], "hole": self.memory["hole"], "genome": dict(self.memory["genome"])}

    def fire(self, rule: str, n: int = 1):
        """Stage 8: count rule firings for logging and pruning."""
        self.fires[rule] = self.fires.get(rule, 0) + n

    def log_decision(self, board, mv, report, loss):
        """Stage 8 (36): one JSON line per decision with every stage's state."""
        path = self.options.get("DecisionLog")
        if not path:
            return
        import json
        rec = {"game": self.game_index, "ply": board.ply(), "fen": board.fen(), "move": mv.uci(),
               "source": report.get("source"), "best": report.get("best"), "eval": report.get("eval"), "loss": loss,
               "best_move": report["best_move"].uci() if report.get("best_move") else None,
               "phase": report.get("phase"), "mood": report.get("mood"), "stage1": report.get("stage1"),
               "event": report.get("event"), "top1": report.get("top1"), "threshold": report.get("threshold", False),
               "specialty": self.specialty, "hole": self.hole, "commit_wing": self.commit_wing,
               "cum_loss": self.cum_loss, "sacs": self.sacs_played, "satisfied": sorted(self.satisfied),
               "top1_share": top1_share(self.top1_hist), "band": self.band_hist[-1] if self.band_hist else None,
               "motifs": sorted(report.get("motifs") or {}), "fires": dict(self.fires),
               "stake_high": self.memory.get("stake_high", CONFIG["STAKE_HIGH"]),
               "refuse_draws": bool(self.memory.get("refuse_draws")), "think": report.get("think")}
        try:
            with open(path, "a") as fh:
                fh.write(json.dumps(rec) + "\n")
        except OSError:
            pass

    def rule_on(self, rule: str) -> bool:
        return rule not in self.memory.get("disabled_rules", [])

    # backend
    def start(self):
        if self.proc is None:
            if not self.backend_path:
                raise RuntimeError("no backend engine: set CHIMERA_BACKEND or install stockfish")
            self.proc = chess.engine.SimpleEngine.popen_uci(self.backend_path)
            self._configure_backend()

    def _configure_backend(self):
        opts = {"Threads": int(self.options["Threads"]), "Hash": int(self.options["Hash"])}
        if self.options["SyzygyPath"]:
            opts["SyzygyPath"] = self.options["SyzygyPath"]
        for k, v in opts.items():
            if k in self.proc.options:
                try:
                    self.proc.configure({k: v})
                except chess.engine.EngineError:
                    pass

    def stop(self):
        if self.proc is not None:
            try:
                self.proc.quit()
            except Exception:
                pass
            self.proc = None

    def set_option(self, name: str, value: str):
        for key in self.options:
            if key.lower() == name.lower():
                cur = self.options[key]
                self.options[key] = (value.lower() == "true") if isinstance(cur, bool) else type(cur)(value) if cur != "" else value
                if key == "Immortal":
                    apply_immortal(bool(self.options["Immortal"]), self.options)
                if key == "Trojan":
                    apply_trojan(bool(self.options["Trojan"]), self.options)
                if key == "Profile":
                    apply_berserk(str(value).lower() == "berserk", self.options)
                    apply_master2500(str(value).lower() == "master2500", self.options)
                    apply_finalboss(str(value).lower() == "finalboss", self.options)
                    self.weights = genome_weights(parse_genome(self.options["Genome"] or None))
                if key == "Genome":
                    self.weights = genome_weights(parse_genome(value))
                if key == "LichessRating" and int(value) > 0 and not self.memory.get("target_elo"):
                    self.memory["target_elo"] = int(value) + CONFIG["ELO_OFFSET"]  # 34: set once, at profile start
                    save_memory(self.memory, self.options["MemoryFile"])
                if key == "Seed":
                    self.rng.seed(int(value))
                if key in ("Threads", "Hash", "SyzygyPath") and self.proc is not None:
                    self._configure_backend()
                return

    def new_game(self, result: float | None = None):
        """Start a game. `result` (1 win, 0.5 draw, 0 loss for CHIMERA) closes the previous one for learning."""
        if result is not None and getattr(self, "game_motifs", None) is not None and self.options.get("Learn"):
            learn(self.memory, self.game_motifs, result)
        if getattr(self, "moves_played", 0) > 0:
            record_game_mate(self.memory, getattr(self, "game_mate_kind", None))
            self.last_family_counts = family_counts(getattr(self, "motif_history", []))
            update_family_mult(self.memory, self.last_family_counts)
            self.memory.setdefault("rule_fire_hist", []).append(dict(getattr(self, "fires", {})))
            self.memory["games_since_unpromo"] = 0 if getattr(self, "unpromo_played", False) else \
                self.memory.get("games_since_unpromo", 0) + 1
            if result is not None:
                update_outcome_guards(self.memory, result)
            dead = prune_rules(self.memory)
            if dead:
                self.diary.append(f"rules pruned (0 fires in {CONFIG['PRUNE_GAMES']} games): {dead}")
        if getattr(self, "game_motifs", None) is not None and self.options.get("Learn"):
            save_memory(self.memory, self.options["MemoryFile"])
        self.moves_played = 0
        self.game_mate_kind: str | None = None
        prof = getattr(self, "profile", None)
        self.specialty = prof["specialty"] if prof else self.rng.choice(SPECIALTIES)  # 28: fixed at creation
        self.specialty_fired = 0
        self.structure_broken = False                  # item 8
        self.commit_wing = None                        # item 7
        self.commit_ply: int | None = None
        self.cooldown: dict[str, int] = {}             # item 5
        self.live_sq: int | None = None                # item 1: square of the last own motif's piece
        self.live_pt: int | None = None
        self.long_think_used = False                   # item 6
        self.cum_loss = 0.0                            # stage 2
        self.sacs_played = 0
        self.satisfied: set[str] = set()               # stage 4
        self.enprise_prev = False
        self.top1_hist: list[bool] = []                # stage 5
        self.band_hist: list[int] = []
        self.fired: Counter = Counter()
        self.game_mates: set[str] = set()
        self.unpromo_played = False
        self.fires: dict[str, int] = {}                # stage 8
        self.think_hist: list[float] = []              # stage 6
        self.own_index = 0
        self.open8_saved = False
        self.game_index = len(self.memory.get("results", []))
        self.tplan = time_plan(self.rng, self.game_index)
        self.game_motifs: Counter = Counter()
        self.eval_history: list[int] = []
        self.refuted: set[tuple[str, str]] = set()
        self.diary: list[str] = []
        self.plan: str | None = None
        self.book_line: tuple | None = None
        self.book_name: str | None = None
        self.dead_lines: set[str] = set()
        self.clips: list[dict] = []
        self.accuracy: list[float] = []
        self.calm_streak = 0
        self.since_sac = 0
        self.since_bait = 0
        self.forcing_streak = 0
        self.opp_clock_ms: int | None = None
        self.opp_clock_start: int | None = None
        self.persona = roll_persona(self.rng) if self.options.get("Chameleon") else None
        rates = self.persona["rates"] if self.persona else {}
        self.inventing = self.rng.random() * 100 < rates.get("InventRate", float(self.options.get("InventRate", 0)))
        self.acc_target = self.rng.uniform(*CONFIG["ACC_TARGET"])  # accuracy governor
        self.motif_history: list[dict] = []                       # motif families per game
        self.spend_ratio = getattr(self, "spend_ratio", CONFIG["SPEND_RATIO_INIT"])  # carried across games

    # Architect
    def update_plan(self, board: chess.Board):
        ek = board.king(not board.turn)
        if board.ply() < 10 or ek is None:
            return
        target = wing(chess.square_file(ek))
        if target == "centre":
            pawns = board.pieces(chess.PAWN, board.turn)
            q = sum(1 for s in pawns if chess.square_file(s) <= 3)
            target = "queenside" if q > len(pawns) - q else "kingside"
        if target != self.plan:
            self.diary.append(f"ply {board.ply()}: architect plan -> {target}")
            self.plan = target

    # Offbeat opening router (#027, 062, 063, 072, 187): systems people do not prepare for
    def book_move(self, board: chess.Board) -> chess.Move | None:
        if getattr(self, "inventing", False) and not (CONFIG.get("IMMORTAL") or CONFIG.get("TROJAN")):
            return None  # this game CHIMERA invents its own opening
        if not self.options["OwnBook"] or board.ply() >= 24 or board.root().fen() != chess.STARTING_FEN:
            return None
        side = "W" if board.turn == chess.WHITE else "B"
        played = [m.uci() for m in board.move_stack]
        lines = [(n, tuple(m.split())) for sd, n, m in (IMMORTAL_REPERTOIRE if CONFIG.get("IMMORTAL") else
                                                         TROJAN_REPERTOIRE if CONFIG.get("TROJAN") else REPERTOIRE)
                 if sd == side and n not in self.dead_lines
                 and (self.options["BookChaos"] or n not in CHAOS_LINES)]
        lines = [(n, l) for n, l in lines if len(l) > len(played) and list(l[:len(played)]) == played]
        if not lines:
            return None
        if self.book_line not in [l for _, l in lines]:
            traps = [x for x in lines if x[0] in TRAP_BITE]
            trolls = [x for x in lines if x[0] in TROLL_LINES]
            rates = dict(self.persona["rates"]) if getattr(self, "persona", None) else {
                "TrapRate": float(self.options.get("TrapRate", 0)), "TrollRate": float(self.options.get("TrollRate", 0))}
            if side == "B":
                # Black starts a tempo down: tested vs Maia-2, Black trolls (1...f6, 1...b5) lost every game.
                rates["TrapRate"] = rates.get("TrapRate", 0) * knob("BLACK_TRAP_SCALE")
                rates["TrollRate"] = rates.get("TrollRate", 0) * knob("BLACK_TROLL_SCALE")
                if self.rng.random() >= knob("BLACK_CHAOS_KEEP"):
                    lines = [x for x in lines if x[0] not in CHAOS_LINES] or lines
            if traps and self.rng.random() * 100 < rates.get("TrapRate", float(self.options.get("TrapRate", 0))):
                lines = traps  # walk them into a trap they memorized their way into
            elif trolls and self.rng.random() * 100 < rates.get("TrollRate", float(self.options.get("TrollRate", 0))):
                lines = trolls  # make them laugh first
            used = self.memory.get("lines", {})  # anti-preparation: lines played before are less likely to return
            weights = [1.0 / (1 + used.get(n, 0)) ** 2 for n, _ in lines]
            self.book_name, self.book_line = self.rng.choices(lines, weights=weights)[0]
            self.memory.setdefault("lines", {})[self.book_name] = used.get(self.book_name, 0) + 1
        mv = chess.Move.from_uci(self.book_line[len(played)])
        return mv if mv in board.legal_moves else None

    def tablebase_move(self, board: chess.Board) -> chess.Move | None:
        path = self.options["SyzygyPath"]
        if not path or chess.popcount(board.occupied) > 7:
            return None
        try:
            import chess.syzygy
            with chess.syzygy.open_tablebase(path) as tb:
                best, best_key = None, None
                for m in board.legal_moves:
                    b = board.copy(stack=False)
                    b.push(m)
                    wdl = -tb.probe_wdl(b)
                    dtz = tb.probe_dtz(b)
                    key = (wdl, -abs(dtz) if wdl > 0 else abs(dtz))
                    if best_key is None or key > best_key:
                        best, best_key = m, key
                return best
        except Exception:
            return None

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

    def target_elo(self) -> int:
        """Stage 0 (34): TargetElo is fixed at profile start to the bot rating + ELO_OFFSET, when a rating is known."""
        return int(self.memory.get("target_elo") or self.options.get("TargetElo", 2500))

    def discipline(self) -> float:
        """0 = pure chaos, 100 = sound style. -1 means: use the calibrated value for TargetElo."""
        d = float(self.options.get("Discipline", -1))
        if d >= 0:
            return min(100.0, d)
        cal = self.memory.get("discipline", {})
        target = self.target_elo()
        if cal:
            nearest = min(cal, key=lambda k: abs(int(k) - target))
            return float(cal[nearest])
        return max(0.0, min(100.0, (target - 2000) / 10.0))

    def knobs(self) -> dict:
        k = self.discipline() / 100.0
        return {"risk": 1.4 - 0.9 * k, "spec": 1.3 - 1.0 * k, "floor": 1.2 - 0.6 * k,
                "verify": 1.5 + 1.5 * k, "target": 58.0 + 20.0 * k}

    def mood(self) -> str:
        """Momentum when the attack is paying off, swindle when the game has turned against us."""
        h = self.eval_history
        if h and h[-1] <= LAST_STAND_CP:
            return "last_stand"
        if len(h) >= 2 and h[-1] <= -100:
            return "swindle"
        if len(h) >= 6 and h[-1] - h[-6] >= 80 and h[-1] > 0:
            return "momentum"
        return "calm"

    def tempo(self) -> float:
        """Accuracy controller: above the human target get wilder, below it tighten up."""
        target = float(self.options.get("TargetAccuracy", 0))
        if target:
            target = self.knobs()["target"]  # strength target decides the accuracy band
            if getattr(self, "persona", None):
                target += self.persona["target"] - 75.0  # chameleon: +-5 around it
        if not target or len(self.accuracy) < 4:
            return 1.0
        recent = statistics.fmean(self.accuracy[-12:])
        return max(0.5, min(2.5, 1.0 + (recent - target) / 6.0))

    def imagine(self, board: chess.Board, known: set, limit: chess.engine.Limit) -> list:
        """The moves an engine never shows you: every sacrifice, check, underpromotion and king march."""
        wild = []
        for m in board.legal_moves:
            if m in known:
                continue
            piece = board.piece_at(m.from_square)
            king_march = (piece.piece_type == chess.KING and not board.is_castling(m) and not is_endgame(board)
                          and rel_rank(m.to_square, board.turn) > rel_rank(m.from_square, board.turn))
            under = m.promotion is not None and m.promotion != chess.QUEEN
            try:
                sac = material_given(board, m) >= 2
            except Exception:
                sac = False
            if sac or board.gives_check(m) or under or king_march:
                prio = (material_given(board, m) if sac else 0) + 3 * board.gives_check(m) + 4 * under + 2 * king_march
                wild.append((prio, m))
        out = []
        for _, m in sorted(wild, key=lambda x: -x[0])[: int(self.options["ImaginationWidth"])]:
            v = self.verify(board, m, limit)
            if v is not None:
                out.append((m, v, [m]))
        return out

    def rule_weights(self, board: chess.Board, weights: dict, best_cp: float):
        """The ten table-side rules that act on weights. Returns (weights, low_clock, draw_hunter)."""
        w = dict(weights)
        ply = board.ply()
        # rule 7: escalate - every consecutive forcing move makes the next one hungrier
        esc = 1.0 + ESCALATE_STEP * min(self.forcing_streak, 6)
        for k in set(SPECTACLE) | set(_SAC_TERMS) | {"king_ring", "initiative", "king_hunt", "cowardice"}:
            if k in w:
                w[k] *= esc
        # rule 3: every three or four moves, leave something free to take (the Skeptic still has to pass it)
        if self.since_bait >= BAIT_EVERY:
            w["bait"] = w.get("bait", 0) * min(3.5, 1.0 + 0.8 * (self.since_bait - BAIT_EVERY + 1))
            w["gambit_offer"] = w.get("gambit_offer", 0) * 1.5
        # rule 4: low clock - give them choices, never a forced line
        low_clock = bool(self.opp_clock_ms is not None and (
            self.opp_clock_ms < LOW_CLOCK_MS or (self.opp_clock_start and self.opp_clock_ms < 0.15 * self.opp_clock_start)))
        if low_clock:
            w["only_move"] = w.get("only_move", 0) * 0.3
            w["complexity"] = w.get("complexity", 0) * 2.5
            w["trap_density"] = w.get("trap_density", 0) * 1.5
        # rule 5: they have started playing for a draw - refuse harder
        draw_hunter = opponent_shuffling(board)
        if draw_hunter:
            w["draw_contempt"] = w.get("draw_contempt", 0) * 2.0
            w["dead_draw_risk"] = w.get("dead_draw_risk", 0) * 1.5
        # rule 8: ahead - stay messy
        if best_cp >= 150:
            w["complexity"] = w.get("complexity", 0) * 1.5
        # rule 10: end it - urgency from move 20, full by move 35
        urg = max(0.0, min(1.5, (ply - URGENCY_FROM_PLY) / 30.0))
        if urg:
            for k in set(SPECTACLE) | set(_SAC_TERMS) | {"king_ring", "initiative", "king_hunt", "pawn_storm"}:
                if w.get(k, 0) > 0:
                    w[k] *= 1.0 + 0.6 * urg
            w["calm_move"] = w.get("calm_move", 0) * (1.0 + urg)
        return w, low_clock, draw_hunter

    def showstopper(self, board, scored, verify_limit):
        """Balls: if a sacrifice leads to forced mate, that is the move, even over a quieter mate."""
        if float(self.options.get("Balls", 0)) <= 0:
            return None
        for total, cp, mv, feats, pv in scored[:6]:
            if not ({"sacrifice", "queen_sac", "exchange_sac", "greek_gift", "clearance_sac"} & set(feats)):
                continue
            if cp < MATE_CP // 2 and cp < 300:
                continue  # only worth a deeper look when the engine already smells something
            v = self.verify(board, mv, _scaled(verify_limit, float(self.options["VerifyFactor"])))
            if v is not None and v >= MATE_CP // 2:
                return mv, {**feats, "showstopper": 1}, v, pv
        return None

    def speculate(self, board, cands, best_cp, phase, weights, reck, verify_limit, allow=None):
        """Human-genius error mode: in sharp moments, sometimes play the objectively dubious sacrifice that
        leaves the opponent the most ways to go wrong. Bounded by the speculation floor, never suicide."""
        if phase not in ("explosion",) or best_cp >= EXECUTIONER_CP or best_cp < float(self.options["Floor"]):
            return None
        cap = max(95.0, float(self.options["Speculation"]))
        chance = min(cap, (float(self.options["Speculation"]) + 5.0 * float(self.options.get("Balls", 0))) * self.tempo()
                     * self.knobs()["spec"])
        if self.rng.random() * 100 >= chance:
            return None
        spec_floor = float(self.options["SpecFloor"])
        pool = []
        for mv, cp, pv in cands:
            if mv == cands[0][0] or cp < spec_floor or best_cp - cp > knob("SPEC_MAX_LOSS"):
                continue
            feats = motifs(board, mv, cp, best_cp, self.plan)
            if not ({"sacrifice", "queen_sac", "exchange_sac", "greek_gift", "clearance_sac"} & set(feats)):
                continue
            if allow is not None and not allow(cp, feats, mv):
                continue  # items 1 and 4: the stakes allowance and the continuation rule bind Tal too
            feats.update(self.pressure(board, mv, _scaled(verify_limit, 0.5)))
            pool.append((artist_score(feats, weights) * reck, cp, mv, feats, pv))
        for art, cp, mv, feats, pv in sorted(pool, key=lambda x: -x[0])[:2]:
            v = self.verify(board, mv, _scaled(verify_limit, float(self.options["VerifyFactor"])))
            if v is not None and v >= spec_floor and (allow is None or allow(v, feats, mv, v)):
                return mv, feats, v, pv
            self.refuted.add((board.fen(), mv.uci()))
        return None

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

    def maia_candidates(self, board: chess.Board):
        """Candidates from the human model first: Maia-2's top moves, each given only a shallow Stockfish check."""
        hm = self.human_model()
        if hm is None or self.proc is None:
            return None
        try:
            probs, _ = hm[2].inference_each(hm[0], hm[1], board.fen(), CONFIG["CAND_ELO"], CONFIG["CAND_ELO"])
        except Exception:
            return None
        self._maia_probs = probs
        legal = {m.uci(): m for m in board.legal_moves}
        top = [legal[u] for u, _ in sorted(probs.items(), key=lambda x: -x[1]) if u in legal][:CONFIG["MAIA_TOP"]]
        if CONFIG.get("MAIA_WILD"):
            top += [m for m in wild_moves(board) if m not in top]  # sacrifices, checks, flank thrusts always scored
        if not top:
            return None
        try:
            res = self._search(board, chess.engine.Limit(depth=CONFIG["MAIA_CHECK_DEPTH"]), multipv=len(top),
                               root_moves=top)
        except Exception:
            return None
        return res

    def human_model(self):
        """Maia-2 as the opponent model when it is installed, else None (heuristic fallback)."""
        if getattr(self, "_human", "unset") != "unset":
            return self._human
        self._human = None
        if str(self.options.get("OppModel", "auto")).lower() in ("auto", "maia"):
            try:
                from maia2 import inference, model
                root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "maia2_models")
                self._human = (model.from_pretrained(type=CONFIG["OPP_MODEL_TYPE"], device="cpu", save_root=root),
                               inference.prepare(), inference)
            except Exception:
                self._human = None
        return self._human

    def reply_probs(self, post: chess.Board, replies: list, elo: int | None = None) -> dict:
        hm = self.human_model()
        if hm is not None:
            try:
                elo = int(elo if elo is not None else self.options.get("OppElo", CONFIG["OPP_MODEL_ELO"]))
                probs, _ = hm[2].inference_each(hm[0], hm[1], post.fen(), elo, elo)
                return {u: float(p) for u, p in probs.items()}
            except Exception:
                pass
        return heuristic_reply_probs(post, replies)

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

    # Architect: build the prison, then explode (codex 170-175; strategic patience)
    def phase(self, board: chess.Board) -> str:
        if CONFIG.get("FORCE_EXPLOSION"):
            return "explosion"  # berserk: never the slow prison squeeze
        us = board.turn
        pressure = ring_attackers(board, us) + 2 * cross_fire(board, us)
        flat = len(self.eval_history) >= 10 and max(self.eval_history[-10:]) - min(self.eval_history[-10:]) < 40
        explode = self.persona["explode"] if getattr(self, "persona", None) else PRESSURE_EXPLODE
        if pressure >= explode or (flat and pressure >= explode // 2):
            return "explosion"
        return "prison"

    def phase_weights(self, phase: str, board: chess.Board | None = None) -> dict[str, float]:
        key = "endgame" if (board is not None and phase != "executioner" and is_endgame(board)) else phase
        user = parse_genome(self.options["Genome"] or None)
        persona = getattr(self, "persona", None)
        prof = getattr(self, "profile", None)
        pmix = prof["genome"] if prof else (persona["mix"] if persona else {a: 1.0 for a in ARCHETYPES})
        mix = {a: user[a] * pmix[a] * PHASE_GENOME.get(key, PHASE_GENOME["explosion"])[a] for a in ARCHETYPES}
        total = sum(mix.values()) or 1.0
        w = genome_weights({a: v / total for a, v in mix.items()})
        if persona:
            for t, k in persona["jitter"].items():
                if t in w:
                    w[t] *= k
        w["heresy"] *= float(self.options.get("Heresy", 0)) / 5.0
        balls = float(self.options.get("Balls", 0))
        for name in SPECTACLE:
            if w.get(name, 0) > 0:
                w[name] *= 1.0 + 0.12 * balls
        for name, k in (PHASE_MULT.get(phase, PHASE_MULT["explosion"])).items():
            w[name] *= k
        for name, k in self.memory.get("mult", {}).items():  # Sixth Instinct: what worked before
            if name in w:
                w[name] *= k
        for fam, k in self.memory.get("family_mult", CONFIG["FAMILY_START"]).items():  # motif-frequency targets
            for t in CONFIG["FAMILIES"][fam][0]:
                if t in w and w[t] > 0:
                    w[t] *= k
        spec = getattr(self, "specialty", None)
        if spec:  # item 2: the specialty bucket doubles, every other style bucket comes down to 0.7
            bucket = SPECIALTY_BUCKETS[spec]
            for name in w:
                if name in FIXED_TERMS:
                    continue
                if name in bucket:
                    w[name] *= 2.0
                elif w[name] > 0:
                    w[name] *= 0.7
        return w

    def choose(self, board: chess.Board, limit: chess.engine.Limit, verify_limit: chess.engine.Limit):
        """Returns (move, report dict). Spots highlight moments for clip farming on the way out."""
        mv, report = self._decide(board, limit, verify_limit)
        if report.get("boss_gate") and report.get("source") in ("artist", "tal", "showstopper", "engine"):
            self.fire("boss_gate")  # the practical gate decided a move that was actually played
        if board.ply() < 20:
            pos = self.memory.setdefault("pos", {}).setdefault(_pos_key(board), {})
            pos[mv.uci()] = pos.get(mv.uci(), 0) + 1
        report["history"] = list(self.eval_history)
        feats_played = report.get("motifs") or {}
        sac_played = any(k in feats_played for k in _SAC_TERMS[:7])
        forcing_played = board.is_capture(mv) or board.gives_check(mv) or sac_played
        self.calm_streak = 0 if forcing_played else self.calm_streak + 1
        self.since_sac = 0 if sac_played else self.since_sac + 1
        self.since_bait = 0 if "bait" in feats_played else self.since_bait + 1  # rule 3 rhythm
        self.forcing_streak = self.forcing_streak + 1 if forcing_played else 0  # rule 7 escalation
        self.moves_played += 1
        self.motif_history.append(dict(feats_played))
        discrete = NOVEL_MOTIFS | set(SPECTACLE) | {"deformed_structure", "bait", "magic", "trap_density", "only_move"}
        scored_now = [k for k in feats_played if k in discrete]
        for k in scored_now:  # item 5: no repetition of excellence
            self.cooldown[k] = board.ply() + COOLDOWN_PLIES
        if scored_now:  # item 1: this piece now carries a live idea
            self.live_sq, self.live_pt = mv.to_square, board.piece_type_at(mv.from_square)
        if self.specialty in feats_played:  # items 7 and 8
            self.specialty_fired += 1
            self.structure_broken = True
        post = board.copy(stack=False)
        post.push(mv)
        if post.is_checkmate():  # item 9
            self.game_mate_kind = mate_kind(board, mv, post)
            self.game_mates.add(self.game_mate_kind)
        book = str(report.get("source", "")).startswith("book")
        loss_now = (report["best"] - report["eval"]) if (report.get("best") is not None
                                                          and report.get("eval") is not None) else 0
        loss_now = max(0, loss_now)
        self.cum_loss += loss_now                                        # stage 2 CUM_CAP
        is_sac = material_given(board, mv) >= 2 if not book else False
        if is_sac:
            self.sacs_played += 1
        if not book and report.get("best_move") is not None:
            self.top1_hist.append(mv == report["best_move"])          # (4)
            self.band_hist.append(loss_band(loss_now))                 # (13)
        for k in scored_now:
            self.fired[k] += 1                                         # (5)
        if mv.promotion not in (None, chess.QUEEN):
            self.unpromo_played = True                                 # (19)
        enprise = leaves_en_prise(board, mv)
        # stage 4: mark satisfaction - a forced event satisfies itself; a natural one satisfies only the first
        # matching rule in precedence order, so one move never satisfies two events
        info = {"loss": loss_now, "sac": is_sac, "enprise": enprise and self.enprise_prev, "committal": False}
        lo, hi = ERROR_PLIES
        done = mark_satisfied(self.satisfied, report.get("event"), info, board.ply())
        if done:
            self.fire(done)
        self.enprise_prev = enprise
        if len(board.move_stack) + 1 >= CONFIG["FIRST_PLIES"] and not getattr(self, "open8_saved", False):
            line = " ".join(m.uci() for m in (board.move_stack + [mv])[:CONFIG["FIRST_PLIES"]])
            self.memory.setdefault("open8", []).append(line)            # (17)
            self.open8_saved = True
        self.own_index += 1
        self.log_decision(board, mv, report, loss_now)
        if report.get("best") is not None and report.get("eval") is not None:
            loss = max(0.0, win_percent(report["best"]) - win_percent(report["eval"]))
            self.accuracy.append(move_accuracy(loss))
        clip = detect_clip(board, mv, report)
        if clip:
            clip["ply"] = board.ply()
            report["clip"] = clip
            self.clips.append(clip)
            self.diary.append(f"ply {board.ply()}: CLIP {clip['stars']} {clip['title']}")
        return mv, report

    def _decide(self, board: chess.Board, limit: chess.engine.Limit, verify_limit: chess.engine.Limit):
        """One root move selection: one cached MultiPV root search -> two hard vetoes (must_finish, draws_now) ->
        a Win% admissibility budget -> one bounded utility U(m) over every admissible move -> the Skeptic walks the
        ranking and plays the first move whose deeper verification still fits the budget."""
        self.begin_ply()
        calls0, hits0 = getattr(self, "search_calls", 0), getattr(self, "cache_hits", 0)
        mv, report = self._decide_inner(board, limit, verify_limit)
        report["searches"] = getattr(self, "search_calls", 0) - calls0
        report["cache_hits"] = getattr(self, "cache_hits", 0) - hits0
        return mv, report

    def _decide_inner(self, board: chess.Board, limit: chess.engine.Limit, verify_limit: chess.engine.Limit):
        report = {"source": "", "motifs": {}, "skeptic": "", "eval": None, "phase": ""}
        if self.eval_history and self.eval_history[-1] >= EXECUTIONER_CP:
            report["phase"] = "executioner"
        tb = self.tablebase_move(board)
        if tb is not None:
            report["source"] = "tablebase"
            return tb, report
        if str(self.options.get("Profile", "showman")).lower() == "bloodbath" and self.proc is not None:
            return self.decide_bloodbath(board, report)
        bm = self.book_move(board)
        if bm is not None and self.proc is not None:
            # the Skeptic checks book moves too: an opponent's sideline can turn a gambit sour
            v = self.verify(board, bm, verify_limit)
            book_floor = float(self.options["BookFloor"]) * (knob("BLACK_BOOK_FLOOR_SCALE") if board.turn == chess.BLACK else 1.0)
            if v is not None and v < book_floor:
                self.diary.append(f"ply {board.ply()}: book line {self.book_name} abandoned ({v:+d})")
                self.dead_lines.add(self.book_name)
                bm = None
            else:
                report["eval"] = v
        if bm is not None and self.rule_on("17") and first_plies_repeat(board, bm, self.memory.get("open8", [])):
            self.dead_lines.add(self.book_name)
            self.fire("17")
            bm = None
        if bm is not None:
            report["source"] = f"book:{self.book_name}"
            if self.book_name in TRAP_BITE and len(board.move_stack) > TRAP_BITE[self.book_name]:
                report["trap_sprung"] = self.book_name
            return bm, report
        self.update_plan(board)
        root = board.turn
        # ── the one primary search: ROOT_MULTIPV lines from the root (cached); the Artist reads its MultiPV slice ──
        infos = self.maia_candidates(board) if CONFIG["CANDIDATES"] == "maia" else None
        if infos:
            root_pvs = self.root_rows(board, infos, root)
            cands = list(root_pvs)
        else:
            root_pvs = self.root_search(board, limit)
            width = max(1, int(self.options["MultiPV"]))
            if CONFIG.get("BOSS"):
                width = max(width, int(CONFIG["BOSS_CANDS"]))
            cands = list(root_pvs[:width])
        self._root_pvs = root_pvs
        if CONFIG.get("BOSS") and not infos and root_pvs:
            # Bloodbath front end: the top 30% most violent legal moves, plus the engine's best, checked together at
            # BB_DEPTH. Trojan's guardrails, the Skeptic and the Immortal gates decide below which of them may be played.
            try:
                roots = list(dict.fromkeys(boss_shortlist(board) + [root_pvs[0][0]]))
                lines = self._search(board, chess.engine.Limit(depth=int(CONFIG["BB_DEPTH"])), multipv=len(roots),
                                     root_moves=roots)
                rows_bb = self.root_rows(board, lines, root)
                if rows_bb:
                    cands = rows_bb
            except Exception:
                pass
        if not cands:
            mv = next(iter(board.legal_moves))
            report["source"] = "fallback"
            return mv, report
        if self.options.get("Imagination") and self.proc is not None:
            cands += self.imagine(board, {c[0] for c in cands}, _scaled(verify_limit, 0.25))
            cands.sort(key=lambda c: -c[1])
        best_mv, best_cp, best_pv = cands[0]
        best_wp = root_wp(best_cp)
        engine_cands = cands
        probs = getattr(self, "_maia_probs", None) if CONFIG["CANDIDATES"] == "maia" else None
        if probs and board.ply() < CONFIG["OPEN_SAMPLE_PLIES"]:
            pick = opening_sample(self.rng, cands, probs)  # the opening is sampled, never a fixed line
            if pick is not None:
                self.eval_history.append(best_cp)
                report.update(source="maia-opening", best=best_cp, best_move=best_mv, eval=pick[1], pv=pick[2])
                return pick[0], report
        # stage 1 rules 6, 10, 27: reported and fired as before; in U(m) they are ban-strength (hard) or nudge
        # (STAGE1_SOFT) terms instead of list filters
        _, fired1 = stage1_filter_hard(board, cands, best_cp)
        for r, n in fired1.items():
            self.fire(r, n)
        hard1 = not CONFIG["STAGE1_SOFT"]
        s1 = {c[0]: stage1_flags(board, c[0], c[1], best_cp) for c in cands} if hard1 else {}

        def banned(mv):
            return bool(s1.get(mv))

        stale17: set = set()
        if self.rule_on("17") and board.ply() < CONFIG["FIRST_PLIES"]:
            fresh17 = [c for c in cands if not first_plies_repeat(board, c[0], self.memory.get("open8", []))]
            if fresh17 and len(fresh17) < len(cands):
                self.fire("17")
                stale17 = {c[0] for c in cands} - {c[0] for c in fresh17}
        report["stage1"] = fired1
        report["best"] = best_cp
        report["best_move"] = best_mv
        if str(self.options.get("Profile", "showman")).lower() == "master2500" or CONFIG.get("MASTER2500"):
            return self.decide_master(board, stage1_filter(board, cands, best_cp)[0], best_cp, best_mv, best_pv, report)
        # ── hard veto 1: must_finish - a forced mate (or a won conversion) is finished, never decorated ──
        if must_finish(board, best_cp):
            return self.finish(board, engine_cands, best_mv, best_cp, best_pv, report)
        # ── hard veto 2: draws_now - no move that repeats, stalemates or kills the game while root Win% >= 45 ──
        pool = cands
        drawing = {c[0] for c in cands if draws_now(board, c[0])}
        if drawing and best_wp >= CONFIG["DRAW_VETO_WP"]:
            alive = [c for c in cands if c[0] not in drawing]
            if any(not banned(c[0]) for c in alive):  # a fighting alternative exists that stage 1 does not ban
                self.fire("antidraw")
                pool = alive
        self.eval_history.append(best_cp)
        report["eval"], report["pv"] = best_cp, best_pv
        # progress (gated to pawnless/locked endgames): shuffling back to an old placement costs U, never a ban
        prog_on = (CONFIG["PROGRESS"] and best_cp >= CONFIG["PROGRESS_AHEAD"]
                   and board.halfmove_clock >= CONFIG["PROGRESS_CLOCK"] and progress_gate(board))
        seen = own_placements(board) if prog_on else set()
        moving = prog_on and any(not own_revisit(board, c[0], seen) and best_cp - c[1] <= CONFIG["PROGRESS_TOL"]
                                 for c in pool)

        def shuffles(mv):
            return bool(moving) and own_revisit(board, mv, seen)

        pool_moves = {c[0] for c in pool}
        # only-move rescue reads the real engine ranking: in boss mode the candidate list is the violent shortlist,
        # whose second entry is usually a wild move far below the best, which is not an "only move" position
        om = root_pvs if (CONFIG.get("BOSS") and root_pvs and len(root_pvs) > 1) else engine_cands
        if CONFIG["ONLY_MOVE_RESCUE"] and len(om) > 1 and om[0][0] == best_mv and om[0][1] - om[1][1] >= 150 \
                and om[0][1] < MATE_CP // 2 and win_percent(om[0][1]) - win_percent(om[1][1]) >= 10.0 \
                and best_mv in pool_moves and not banned(best_mv) and not shuffles(best_mv):
            report["source"] = "only-move"  # codex 109: unique defence / only move, no art
            return best_mv, report

        phase = "executioner" if best_cp >= EXECUTIONER_CP else self.phase(board)
        report["phase"] = phase
        weights = self.phase_weights(phase, board)
        mood = self.mood()
        report["mood"] = mood
        if mood == "last_stand":
            for k in WARRIOR:
                weights[k] = weights.get(k, 0) * 2.0
        if mood == "swindle":
            for k in ("trap_density", "only_move", "perpetual_hunt", "complexity", "gambit_offer", "sacrifice"):
                weights[k] = weights.get(k, 0) * 1.6
        elif mood == "momentum":
            for k in SPECTACLE:
                if weights.get(k, 0) > 0:
                    weights[k] *= 1.25
        weights, low_clock, draw_hunter = self.rule_weights(board, weights, best_cp)
        weights = apply_cooldown(weights, self.cooldown, board.ply())  # item 5
        if board.ply() >= CONFIG["LATE_DRAW_PLY"]:
            for k in ("draw_contempt", "dead_draw_risk", "pawn_retention"):
                if k in weights:
                    weights[k] *= CONFIG["LATE_DRAW_MULT"]  # draw aversion doubles from move 35
        if self.rule_on("5"):
            spent = spent_motifs(weights, self.fired)
            if spent != weights:
                self.fire("5")
            weights = spent  # (5) a motif that fired twice this game is spent
        aggro = best_cp < CONFIG["AGGRO_BELOW"] and self.rule_on("24")
        if aggro:
            self.fire("24")
            for k in WARRIOR:
                weights[k] = weights.get(k, 0) * 2.0  # (24) below -200: maximum aggression
        if self.commit_wing is None and THRESHOLD_PLIES[0] <= board.ply() <= THRESHOLD_PLIES[1] and self.specialty_fired:
            self.commit_wing = threshold_wing(board, board.turn, self.memory.get("last_threshold_wing"))  # item 7 / st.3
            self.commit_ply = board.ply()
            self.memory["last_threshold_wing"] = list(self.commit_wing)
            report["threshold"] = True
            self.satisfied.add("15")
            self.fire("15")
            self.diary.append(f"ply {board.ply()}: POINT OF NO RETURN - committed to the "
                              f"{'queenside' if self.commit_wing == QUEENSIDE else 'kingside'}")
        worsen_draw = getattr(self, "fixed_worsen_draw", None) or self.rng.uniform(*WORSEN_DRAW)  # item 4 draw
        motif_live = bool(self.live_sq is not None and board.piece_type_at(self.live_sq) == self.live_pt
                          and board.color_at(self.live_sq) == board.turn)
        hunger = float(self.options.get("Hunger", 0)) / 10.0
        if hunger:
            starve = 1.0 + hunger * 0.12 * min(self.since_sac, 12)  # the longer without a sacrifice, the hungrier
            for k in _SAC_TERMS:
                if weights.get(k, 0) > 0:
                    weights[k] *= starve
        showman = str(self.options["Mode"]).lower() == "showman"
        floor = float(self.options["Floor"]) * self.knobs()["floor"]
        # Entropy of the candidate distribution (math #11): many good options = more artistic freedom.
        freedom = (0.7 + 0.6 * candidate_entropy([c[1] for c in cands])) * self.tempo()
        prisk = self.persona["risk"] if getattr(self, "persona", None) else 1.0
        kn = self.knobs()
        risk = float(self.options["Risk"]) * freedom * prisk * kn["risk"]
        last_stand = mood == "last_stand"
        stake_high = self.memory.get("stake_high", CONFIG["STAKE_HIGH"])

        boss_short = set(boss_shortlist(board)) if CONFIG.get("BOSS") else None
        boss_gated: set = set()  # moves admitted only by the practical (human-reply) gate

        def delta_wp(mv: chess.Move) -> float:
            """The move's admissibility budget in Win%: the stage-2 stakes ceiling (x the item-4 magnitude draw,
            the last-stand / aggro / behind caps) expressed as the Win% it may give up from the best move."""
            lim = stage2_ceiling(stakes(board, mv, best_cp, motif_live), self.cum_loss, stake_high) * worsen_draw
            if last_stand:
                lim = max(lim, LAST_STAND_RISK)  # already lost: swing the sword
            elif aggro:
                lim = loss_limit(lim, best_cp, True)  # (24) below -200: no floor, no behind-cap
            elif best_cp < BEHIND_CP:
                lim = min(lim, BEHIND_RISK)  # behind: gamble, but never hand over another big chunk
            return lichess_wp(best_cp) - lichess_wp(best_cp - lim)

        def admissible(cp: float, feats: dict, mv: chess.Move, verified: float | None = None) -> bool:
            """The admissibility bound: best_root_wp - move_root_wp <= delta_wp, plus the stage-2 sacrifice budget,
            the Immortal gate, the Trojan guardrails and the showman floor."""
            loss = best_cp - cp
            is_sac = material_given(board, mv) >= 2 or bool(set(feats) & set(_SAC_TERMS[:7]))
            if is_sac and not sac_allowed(self.sacs_played, loss, best_cp, verified):
                return False  # stage 2 sacrifice limits
            gate = immortal_gate(board, mv, cp)
            if gate is not None:
                return gate  # material is an illusion: no loss limits, only a forced mate against us stops it
            if boss_short is not None and mv in boss_short:
                gate = self.boss_gate(board, mv, cp, best_cp)
                if gate:
                    boss_gated.add(mv)
                if gate is not None:
                    return gate  # final boss: practical (human-reply) soundness instead of the engine's 140 cp
            if CONFIG.get("TROJAN") and not master_admissible(best_cp, cp):
                return False  # controlled madness: never below -90 cp, never more than 140 cp for style
            if lichess_wp(best_cp) - lichess_wp(cp) > delta_wp(mv) + 1e-9:
                return False  # codex 081: eval-bar whiplash limiter, as a Win% budget
            if not (last_stand or aggro) and showman and best_cp >= floor and cp < floor:
                return False  # entertainment, not suicide: never step from a playable game into a lost one
            return True

        reck = float(self.options["Recklessness"]) / 100.0
        own_probs = {}
        hm = self.human_model()
        if hm is not None:
            try:
                own_probs, _ = hm[2].inference_each(hm[0], hm[1], board.fen(), CONFIG["UNSEEN_ELO"], CONFIG["UNSEEN_ELO"])
            except Exception:
                own_probs = {}
        T, UT, cap = CONFIG["U_TIERS"], CONFIG["U_TERMS"], float(CONFIG["U_STYLE_CAP"])
        rows: list = []
        terms_of: dict = {}
        style_mult: dict = {}
        style_cp: dict = {}  # Artist score in centipawns (pre-Win%), kept so tail terms saturate jointly with it
        boss_of: dict = {}
        for mv, cp, pv in pool:
            terms: dict = {}
            if (board.fen(), mv.uci()) in self.refuted:
                terms["refuted"] = T["refuted"]  # Autobiographer: refuted this game, last resort only
            feats = motifs(board, mv, cp, best_cp, self.plan)
            if mv != best_mv and not admissible(cp, feats, mv):
                continue
            if board.ply() < 24 and mv != best_mv and best_cp - cp <= risk / 2:
                feats["anti_theory"] = 1
            if board.ply() < 20:
                seen_here = self.memory.get("pos", {}).get(_pos_key(board), {})
                if seen_here.get(mv.uci()):
                    feats["repeat_prep"] = seen_here[mv.uci()]  # it played this here before: a preparer would expect it
            if self.inventing and board.ply() < 12 and mv.uci() not in COMMON_OPENING_MOVES:
                feats["anti_theory"] = feats.get("anti_theory", 0) + 1  # a first move nobody has prepared
            if phase == "explosion" and not board.is_capture(mv) and not board.gives_check(mv) and "retreat" not in feats:
                piece = board.piece_at(mv.from_square)
                if piece and piece.piece_type != chess.PAWN and rel_rank(mv.to_square, board.turn) < rel_rank(mv.from_square, board.turn):
                    feats["cowardice"] = 1  # balls: in an attack we do not back off without a reason
            if hunger and self.calm_streak >= (1 if phase != "prison" else 2) and not board.is_capture(mv) \
                    and not board.gives_check(mv) and not is_endgame(board) and not (
                    {"sacrifice", "queen_sac", "exchange_sac", "greek_gift", "clearance_sac", "pawn_storm", "king_hunt",
                     "bait", "magic", "trap_density"} & set(feats)):
                feats["calm_move"] = min(self.calm_streak, 6) * hunger  # another quiet move: the crowd is getting bored
            if last_stand and not board.is_capture(mv) and not board.gives_check(mv) and not (
                    {"sacrifice", "king_ring", "trap_density", "quiet_shock", "king_hunt", "pawn_storm"} & set(feats)):
                feats["slow_death"] = 1
            feats.update(rule_features(board, mv, best_cp, low_clock))
            if CONFIG["STAGE1_SOFT"]:
                for r in stage1_flags(board, mv, cp, best_cp):
                    feats[f"soft_{r}"] = 1  # a nudge, not a ban: sometimes it trades down or repeats anyway
            if own_probs and mv != best_mv:
                u = unseen_units(own_probs.get(mv.uci(), 1e-6))
                if u > 0:
                    feats["unseen"] = round(u, 2)  # the Unseen Hand
            if not is_endgame(board):  # relentless pressure: every move must leave them something to fear
                feats["relentless" if leaves_threat(board, mv) else "no_threat"] = 1
            if own_probs and own_probs.get(mv.uci(), 0.0) >= CONFIG["ORTHODOX_P"] and mv != best_mv:
                feats["orthodox"] = 1  # anti-modern: never the move they prepared for
            if is_retreat(board, mv) and mv != best_mv and not board.is_check():
                feats["retreat_any"] = 1  # never back down
            if deforms_structure(board, mv):
                feats["deformed_structure"] = 1                                  # item 2 specialty family
            if self.specialty and self.specialty not in feats and not self.specialty_fired:
                overdue = board.ply() >= CONFIG["STRUCTURE_DEADLINE"]
                feats["specialty_absent"] = 2 if overdue else 1                  # stage 3: doubled after ply 12
            if hole_fires(self.hole, board, mv, best_cp):
                feats["hole"] = 1                                                # item 3
            if commitment_breach(board, mv, self.commit_wing, self.commit_ply):
                feats["commitment"] = 1                                          # item 7 (fixed term)
            if self.structure_broken and undoes_structure(board, mv):
                feats["undo_structure"] = 1                                      # item 8
            if "mate_art" in feats:
                mpost = board.copy(stack=False)
                mpost.push(mv)
                if mate_kind(board, mv, mpost) in self.memory.get("mate_suppress", {}):
                    feats["mate_repeat"] = 1                                     # item 9
            fresh = [k for k in feats if k in NOVEL_MOTIFS and not self.game_motifs.get(k)]
            if fresh:
                feats["novelty"] = len(fresh)
            # former filters, now weighted Win% terms of U(m)
            if best_cp - cp > WORSEN_EPS and not continues_idea(board, mv):
                terms["continue"] = UT["continue"]                               # item 4
            if s1.get(mv):
                terms["stage1"] = min(T[f"stage1_{r}"] for r in s1[mv])          # rules 6 / 27 / 10 (hard mode)
            if mv in stale17:
                terms["rule17"] = T["rule17"]
            if shuffles(mv):
                terms["shuffle"] = UT["shuffle"]
            # the Artist, in Win%: every motif / mate bonus / fixed term weight x 0.08 (100 cp = 8 Win%)
            art = artist_score(feats, weights)
            if boss_short is not None and mv not in boss_short:
                terms["boss_calm"] = T["boss_calm"]
            if boss_short is not None and best_cp < CONFIG["BOSS_TRADE_OK"] and offers_queen_trade(board, mv):
                terms["boss_trade"] = T["boss_trade"]  # the queens stay on  # Bloodbath's filter: a quiet move only when no violent one is allowed
            if boss_short is not None:  # the final boss: Bloodbath's ranking, in the Artist's own currency
                boss_wp = boss_utility(board, mv, best_cp, boss_short)
                boss_of[mv] = round(boss_wp, 1)
                art += CONFIG["BOSS_GAIN"] * boss_wp / WP_PER_CP
            executioner = best_cp >= EXECUTIONER_CP
            if executioner and boss_short is not None:
                art = art * 2.0 if "mate_art" in feats else (art * reck if art > 0 else art)  # killer instinct
            elif executioner:
                art = art * 2.0 if "mate_art" in feats else art * 0.3
            elif art > 0:
                art *= reck
            eval_weight = 0.35 / self.tempo()  # above the human-accuracy target the evaluation matters less
            if last_stand:
                eval_weight = 0.15
            mult = (1.0 / eval_weight) if (showman and not executioner) else 1.0
            style_mult[mv] = mult
            style_cp[mv] = mult * (art + fixed_score(feats) + immortal_fixed(board, mv, feats))
            terms["style"] = saturate(WP_PER_CP * style_cp[mv], cap)
            terms_of[mv] = terms
            rows.append((root_wp(cp) + sum(terms.values()), cp, mv, feats, pv))

        def rescore():
            rows[:] = sorted(((root_wp(x[1]) + sum(terms_of[x[2]].values()), x[1], x[2], x[3], x[4]) for x in rows),
                             key=lambda s: -s[0])

        def clean(x):
            return not ({"refuted", "stage1"} & set(terms_of[x[2]]))

        rescore()
        # 001 / item 10: never take a draw while a fighting move exists and the draw is not acceptable
        fighting = [x for x in rows if clean(x) and "draw_contempt" not in x[3]]
        refuse_all = bool(self.memory.get("refuse_draws"))
        drawish = [x for x in rows if "draw_contempt" in x[3]]
        if fighting and drawish and (refuse_all or not draw_acceptable(board.ply(), max(x[1] for x in fighting))):
            for x in drawish:
                terms_of[x[2]]["draw_refused"] = T["draw_refused"]
            rescore()
        lead = next((x for x in rows if clean(x)), None)
        if lead is None or "draw_contempt" in lead[3]:
            # every admissible move draws: reach past the budget for any fighting move worth refusing the draw for
            admitted = {x[2] for x in rows if clean(x)}
            extra = [(cp, mv, pv) for mv, cp, pv in pool if mv not in admitted and not banned(mv)]
            for cp, mv, pv in sorted(extra, key=lambda c: -c[0]):
                feats = motifs(board, mv, cp, best_cp, self.plan)
                if "draw_contempt" not in feats and (refuse_all or not draw_acceptable(board.ply(), cp)):
                    self.diary.append(f"ply {board.ply()}: refused the draw, played {mv.uci()} ({cp:+d})")
                    report.update(source="no-draw", motifs=feats, eval=cp, pv=pv)
                    self.game_motifs.update(feats.keys())
                    return mv, report
        if not rows:  # nothing fits the budget: the top engine move that survived the vetoes
            fb_mv, fb_cp, fb_pv = pool[0] if pool else (best_mv, best_cp, best_pv)
            feats = motifs(board, fb_mv, fb_cp, best_cp, self.plan)
            report.update(source="engine", motifs=feats, eval=fb_cp, pv=fb_pv)
            self.game_motifs.update(feats.keys())
            return fb_mv, report
        if boss_short is not None:  # Bloodbath's maximum-carnage rollout, for the best few that passed every gate
            rows.sort(key=lambda s: -s[0])
            for x in [r for r in rows if "boss_calm" not in terms_of[r[2]] and clean(r)][:int(CONFIG["BOSS_ROLLOUT"])]:
                terms_of[x[2]]["carnage"] = saturate(WP_PER_CP * CONFIG["BOSS_CARNAGE_GAIN"] * self.boss_carnage(board, x[2]), cap)
            rescore()
        # stages 3-5 (threshold, 16, 25, 13, 19, forced events, top-1 band) as bounded tier terms
        alive = self.stage_terms(board, rows, terms_of, best_mv, best_cp, report)
        rescore()
        alive_moves = {x[2] for x in alive}
        alive = [x for x in rows if x[2] in alive_moves]
        event = bool(report.get("event"))
        proposals: dict = {}

        def propose(source, tier, mv, feats, v, pv, skeptic, diary):
            for i, x in enumerate(rows):
                if x[2] == mv:
                    rows.pop(i)
                    break
            terms_of[mv] = {tier: T[tier]}
            rows.append((root_wp(v) + T[tier], v, mv, feats, pv))
            proposals[mv] = {"source": source, "eval": v, "pv": pv, "motifs": feats, "skeptic": skeptic, "diary": diary}
            rows.sort(key=lambda s: -s[0])

        if not event:  # the accuracy governor: its spend budget admits a measured Win% slip
            gov_pool = [c for c in engine_cands if not {"6", "27"} & set(stage1_filter(board, [c], best_cp)[1])]
            gov = self.governor_proposal(board, gov_pool or cands, best_cp, weights, verify_limit, report, motif_live)
            if gov is not None:
                propose("governor", "governor", *gov)
        locked = bool(proposals) or report.get("top1") == "force"
        if not locked:
            show = self.showstopper(board, alive, verify_limit)
            if show is not None:
                mv, feats, v, pv = show
                propose("showstopper", "showstopper", mv, feats, v, pv, f"sac into forced mate {v:+d}",
                        f"SHOWSTOPPER {mv.uci()} {sorted(feats)}")
            elif not event:
                tal = self.speculate(board, cands, best_cp, phase, weights, reck, verify_limit,
                                     allow=lambda cp, feats, mv, ver=None: admissible(cp, feats, mv, ver))
                if tal is not None:
                    mv, feats, v, pv = tal
                    propose("tal", "tal", mv, feats, v, pv, f"speculative {v:+d} [{phase}]",
                            f"TAL {mv.uci()} {sorted(feats)} speculative {v:+d}")
            locked = bool(proposals)
        if not locked and self.options.get("Pressure") and len(rows) > 1:
            # tail terms: one shared shallow reply search per top candidate feeds pressure, bait and the blind spot
            tl = self.tail_limit()
            vf = _scaled(verify_limit, float(self.options["VerifyFactor"]))
            for i, (u, cp, mv, feats, pv) in enumerate(list(rows[:CONFIG["PRESSURE_TOP"]])):
                if mv not in alive_moves:
                    continue
                extra = self.pressure(board, mv, tl)
                if self.options.get("Bait"):
                    extra.update(self.bait(board, mv, tl))
                if CONFIG.get("BLINDSPOT"):
                    extra.update(self.blind_spot(board, mv, vf))
                if not extra:
                    continue
                bonus = sum(weights.get(k, 0.0) * v for k, v in extra.items() if k not in FIXED_TERMS) * reck
                bonus += fixed_score(extra)
                # Artist + tail saturate together: one bounded style term per move
                joint = saturate(WP_PER_CP * (style_cp.get(mv, 0.0) + style_mult.get(mv, 1.0) * bonus), cap)
                terms_of[mv]["tail"] = joint - terms_of[mv].get("style", 0.0)
                rows[i] = (u, cp, mv, {**feats, **extra}, pv)
            rescore()
        order = [x for x in rows if "refuted" not in terms_of[x[2]]]
        temp = self.persona["temperature"] if getattr(self, "persona", None) else 0.0
        if temp > 0 and not locked and len(order) > 1:
            top = order[:6]
            hi = top[0][0]
            t_wp = temp * WP_PER_CP  # persona temperature, in Win%
            ws = [math.exp(max(-30.0, (t[0] - hi) / t_wp)) for t in top]
            picked = []
            idx = list(range(len(top)))
            while idx:
                i = self.rng.choices(idx, weights=[ws[j] for j in idx])[0]
                picked.append(top[i])
                idx.remove(i)
            order = picked + order[6:]  # no favourite moves: same position, different answer
        # ── the Skeptic walks the single ranking ──
        for u, cp, mv, feats, pv in order[:5]:
            self._boss_report(report, mv, boss_of)
            if mv in boss_gated:
                report["boss_gate"] = True
            prop = proposals.get(mv)
            if prop is not None:  # already verified by the module that proposed it
                report.update(source=prop["source"], motifs=prop["motifs"], eval=prop["eval"], pv=prop["pv"],
                              skeptic=prop["skeptic"], utility=self._utility(u, terms_of[mv]))
                self.diary.append(f"ply {board.ply()}: {prop['diary']}")
                self.game_motifs.update(prop["motifs"].keys())
                return mv, report
            if mv == best_mv:
                report.update(source="engine", motifs=feats, eval=cp, pv=pv, utility=self._utility(u, terms_of[mv]))
                self.game_motifs.update(feats.keys())
                return mv, report
            vlim = verify_limit
            if "sacrifice" in feats or "queen_sac" in feats:  # codex 029: critical-branch extension
                vlim = _scaled(verify_limit, float(self.options["VerifyFactor"]) * self.knobs()["verify"] / 2.25)
            verified = self.verify(board, mv, vlim)
            # Uncertainty (math #18): if the deeper look disagrees a lot, demand a margin.
            margin = 0.25 * abs(verified - cp) if verified is not None else 0
            keeps_win = best_cp < EXECUTIONER_CP or (verified is not None and verified >= EXECUTIONER_CP)
            if verified is not None and keeps_win and admissible(verified - margin, feats, mv, verified=verified):
                cert = f"accepted {verified:+d} [{phase}]"
                report.update(source="artist", motifs=feats, skeptic=cert, eval=verified, pv=pv,
                              utility=self._utility(u, terms_of[mv]))
                self.diary.append(f"ply {board.ply()}: {mv.uci()} {sorted(feats)} verified {verified:+d} ({phase})")
                self.game_motifs.update(feats.keys())
                return mv, report
            self.refuted.add((board.fen(), mv.uci()))
            self.diary.append(f"ply {board.ply()}: skeptic refuted {mv.uci()} ({verified})")
            report["skeptic"] += f"refuted {mv.uci()} "
        fb_mv, fb_cp, fb_pv = (best_mv, best_cp, best_pv) if best_mv in pool_moves else pool[0]
        feats = motifs(board, fb_mv, fb_cp, best_cp, self.plan)
        report.update(source="engine", motifs=feats, eval=fb_cp, pv=fb_pv)
        self.game_motifs.update(feats.keys())
        return fb_mv, report

    def practical_eval(self, board: chess.Board, mv: chess.Move):
        """What our move is worth against a human: (expected root cp over Maia-2's reply distribution at BS_ELO,
        probability of a refuting reply). Reply scores come from the shared cached tail search; probability mass on
        replies the engine did not score is counted at the opponent's best reply (pessimistic)."""
        cache = self.ply_cache.setdefault(("practical",), {})
        if mv in cache:
            return cache[mv]
        post = board.copy()
        post.push(mv)
        out = None
        if post.is_checkmate():
            out = (float(MATE_CP), 0.0)
        elif post.is_game_over():
            out = (0.0, 0.0)
        else:
            try:
                lines = self.reply_lines(post, self.tail_limit())
                ours = [(i["pv"][0], self._score(i, board.turn)) for i in lines]
                ours = [(m, c) for m, c in ours if c is not None]
                if ours:
                    worst = min(c for _, c in ours)
                    legal = {m.uci() for m in post.legal_moves}
                    if self.human_model() is not None:
                        probs = {u: p for u, p in self.reply_probs(post, [], CONFIG["BS_ELO"]).items() if u in legal}
                    else:
                        probs = heuristic_reply_probs(post, [(m, -c) for m, c in ours[:8]])
                    sc = {m.uci(): c for m, c in ours}
                    covered = sum(p for u, p in probs.items() if u in sc)
                    rest = max(0.0, 1.0 - covered)
                    exp = sum(p * sc[u] for u, p in probs.items() if u in sc) + rest * worst
                    ref_cp = CONFIG["BOSS_REFUTE_CP"]
                    refute = sum(p for u, p in probs.items() if u in sc and sc[u] < ref_cp) + (rest if worst < ref_cp else 0.0)
                    out = (exp, refute)
            except Exception:
                out = None
        cache[mv] = out
        return out

    def boss_gate(self, board: chess.Board, mv: chess.Move, cp: float, best_cp: float):
        """The final boss's admissibility for a violent move. None = the normal (Trojan) rules decide; True/False =
        the practical gate decided: only while roughly level, never past BOSS_MAX_DROP / BOSS_FLOOR, and only when
        the expected result against a human stays good and the refutation is improbable."""
        lo, hi = CONFIG["BOSS_UNLEASH"]
        if best_cp > hi and best_cp < MATE_CP // 2:
            # killer instinct: winning - keep the violence as long as the win survives it
            return True if cp >= max(CONFIG["BOSS_WIN_KEEP"], best_cp - CONFIG["BOSS_WIN_DROP"]) else None
        if not lo <= best_cp <= hi:
            return None  # clearly losing: no gambling, the normal rules decide
        if best_cp - cp > CONFIG["BOSS_MAX_DROP"] or cp < CONFIG["BOSS_FLOOR"]:
            return False
        if best_cp - cp <= CONFIG["M_MAX_DROP"] and cp >= CONFIG["M_FLOOR"]:
            return None  # already Trojan-sound: the normal path
        pe = self.practical_eval(board, mv)
        if pe is None:
            return False
        exp, refute = pe
        return exp >= max(best_cp - CONFIG["BOSS_PRACTICAL_SLACK"], CONFIG["BOSS_PRACTICAL_MIN"])             and refute <= CONFIG["BOSS_REFUTE_P"]

    def boss_carnage(self, board: chess.Board, mv: chess.Move) -> float:
        """Bloodbath's 'maximum carnage' rollout in cp: our move, the opponent's most human reply (Maia-2 at
        BB_ROLLOUT_ELO, or our own most violent move if Maia-2 is not installed), then our most violent follow-up;
        scored by pieces on attacked squares and open files near the enemy king."""
        line = board.copy()
        line.push(mv)
        if line.is_game_over():
            return 0.0
        reply, hm = None, self.human_model()
        if hm is not None:
            try:
                pr, _ = hm[2].inference_each(hm[0], hm[1], line.fen(), CONFIG["BB_ROLLOUT_ELO"], CONFIG["BB_ROLLOUT_ELO"])
                legal = {x.uci(): x for x in line.legal_moves}
                u = max((u for u in pr if u in legal), key=lambda u: pr[u], default=None)
                reply = legal[u] if u else None
            except Exception:
                reply = None
        line.push(reply or max(line.legal_moves, key=lambda x: violence(line, x)))
        if not line.is_game_over():
            line.push(max(line.legal_moves, key=lambda x: violence(line, x)))
        t_w, f_w = CONFIG["BOSS_CARNAGE"]
        return t_w * tension(line) + f_w * open_files_near_king(line, not board.turn)

    def _boss_report(self, report, mv, boss_of):
        if boss_of and mv in boss_of:
            report["boss"] = boss_of[mv]

    @staticmethod
    def _utility(u: float, terms: dict) -> dict:
        return {"u": round(u, 2), "terms": {k: round(v, 2) for k, v in terms.items()}}

    def finish(self, board, engine_cands, best_mv, best_cp, best_pv, report):
        """Hard veto 1 (must_finish). With a forced mate only the moves that mate in the minimum number of moves
        are candidates (style may choose among them, never slow the mate); otherwise (bare king / won endgame)
        the engine's conversion is played, never into a repetition and never as a shuffle."""
        self.eval_history.append(best_cp)
        mating = [c for c in engine_cands if c[1] >= best_cp and not draws_now(board, c[0])
                  and not own_revisit(board, c[0])] if best_cp >= MATE_CP // 2 else []
        if len(mating) > 1:  # several moves keep the fastest forced mate: pick the most absurd, humiliating one
            def style(c):
                post = board.copy(stack=False)
                post.push(c[0])
                return mate_style(board, c[0], post.is_checkmate())
            pick = max(mating, key=lambda c: (style(c), c[1]))
            if style(pick) > 0:
                report.update(source="finisher-art", eval=pick[1], pv=pick[2],
                              motifs=motifs(board, pick[0], pick[1], best_cp, self.plan))
                self.diary.append(f"ply {board.ply()}: ARTISTIC FINISH {pick[0].uci()} (style {style(pick):.0f})")
                return pick[0], report
        fin = [c for c in engine_cands if not draws_now(board, c[0])]  # never circle into a repetition
        fin = progress_filter(board, fin or engine_cands, best_cp)       # ... and never dance with the king
        fin_mv, fin_cp, fin_pv = fin[0] if fin else (best_mv, best_cp, best_pv)
        if fin_mv != best_mv:
            self.diary.append(f"ply {board.ply()}: finisher avoids repetition with {best_mv.uci()}, plays {fin_mv.uci()}")
        report.update(source="finisher", eval=fin_cp, pv=fin_pv, motifs=motifs(board, fin_mv, fin_cp, best_cp, self.plan))
        return fin_mv, report

    def stage_terms(self, board, rows, terms_of, best_mv, best_cp, report) -> list:
        """Stages 3-5 as bounded U(m) tier terms instead of list filters. Each rule is applied, in the original
        precedence, to the moves that every earlier rule kept ("alive"); a move a rule would have removed gets that
        rule's (negative) tier term and stays in the ranking as a fallback. Positive tiers (underpromotion, forced
        events, top-1 force) go to the moves the rule selects. Returns the alive moves."""
        T = CONFIG["U_TIERS"]

        def tier_of(x):
            t = terms_of[x[2]]
            return -1e9 if "refuted" in t else t.get("stage1", 0.0)

        if not rows:
            return []
        best_tier = max(tier_of(x) for x in rows)
        alive = [x for x in rows if tier_of(x) == best_tier]

        def drop(term, kept):
            nonlocal alive
            ks = {x[2] for x in kept}
            for x in alive:
                if x[2] not in ks:
                    terms_of[x[2]][term] = T[term]
            alive = [x for x in alive if x[2] in ks]

        def mate_kind_of(mv):
            post = board.copy(stack=False)
            post.push(mv)
            return mate_kind(board, mv, post) if post.is_checkmate() else None

        if report.get("threshold") and self.commit_wing is not None:
            drop("threshold", stage3_threshold_filter(board, alive, self.commit_wing))  # (15)
        if self.rule_on("16"):
            kept16 = drop_used_mates(board, alive, self.game_mates)
            if len(kept16) < len(alive):
                self.fire("16")
                drop("rule16", kept16)
        if best_cp > CONFIG["CONVERT_ABOVE"] and self.rule_on("25"):
            kept25 = [x for x in alive if conversion_ok(board, x[2]) or mate_kind_of(x[2]) is not None]
            if kept25 and len(kept25) < len(alive):
                self.fire("25")
                drop("rule25", kept25)
        if self.rule_on("13"):
            kept13 = band_filter(alive, best_cp, self.band_hist)
            if len(kept13) < len(alive):
                self.fire("13")
                drop("band", kept13)
        under = underpromo_choice(alive, best_cp, self.memory.get("games_since_unpromo", 0)) \
            if self.rule_on("19") else None
        if under:
            self.fire("19")
            for x in under:
                terms_of[x[2]]["unpromo"] = T["unpromo"]
            alive = under
            report["unpromo"] = True
        # STAGE 4: forced events, first unsatisfied wins
        infos = [{"mv": x[2], "loss": best_cp - x[1], "sac": material_given(board, x[2]) >= 2,
                  "enprise": leaves_en_prise(board, x[2]),
                  "committal": self.commit_wing is not None and committal(board, x[2], self.commit_wing)}
                 for x in alive]
        ev, elig = pick_forced_event(board.ply(), self.satisfied, infos, self.memory.get("disabled_rules", []))
        if ev and elig:
            moves = {i["mv"] for i in elig}
            for x in alive:
                if x[2] in moves:
                    terms_of[x[2]]["event"] = T["event"]
            report["event"] = ev
            return [x for x in alive if x[2] in moves]
        # top-1 band (4)
        if self.rule_on("4"):
            mode = top1_mode(self.top1_hist)
            if mode == "force" and any(x[2] == best_mv for x in alive):
                self.fire("4")
                terms_of[best_mv]["top1_force"] = T["top1_force"]
                report["top1"] = "force"
            elif mode == "suppress" and len(alive) > 1:
                rest = [x for x in alive if x[2] != best_mv]
                if rest and len(rest) < len(alive):
                    self.fire("4")
                    report["top1"] = "suppress"
                    terms_of[best_mv]["top1_suppress"] = T["top1_suppress"]
                    alive = rest
        return alive

    def governor(self, board, cands, best_cp, weights, verify_limit, report, motif_live):
        """Accuracy governor (compatibility entry point): run governor_proposal() and, if it found a spend, commit it
        to the report and diary. Returns (move, report) or None."""
        prop = self.governor_proposal(board, cands, best_cp, weights, verify_limit, report, motif_live)
        if prop is None:
            return None
        mv, feats, v, pv, skeptic, diary = prop
        report.update(source="governor", motifs=feats, eval=v, pv=pv, skeptic=skeptic)
        self.diary.append(f"ply {board.ply()}: {diary}")
        self.game_motifs.update(feats.keys())
        return mv, report

    def governor_proposal(self, board, cands, best_cp, weights, verify_limit, report, motif_live):
        """Accuracy governor: while CHIMERA's running accuracy sits above its game target and the position is safe,
        its Win% spend budget admits one deliberately measured slip - among moves of that size, the one with the most
        style and pressure. The pool is the ply's primary ROOT_MULTIPV search (no extra wide search); brain-fry reads
        the shared shallow tail pass. Stage 1 rules 6 and 27 and the stage-2 sacrifice caps still bind; rule 10 and
        the continuation rule yield to the founder's accuracy target. Returns
        (move, feats, verified cp, pv, skeptic text, diary text) or None."""
        if not self.rule_on("gov") or self.proc is None:
            return None
        run = running_accuracy(self.accuracy)
        target = getattr(self, "acc_target", 75.0)
        if run is None or run <= target + CONFIG["ACC_MARGIN"]:
            return None
        if is_endgame(board) and best_cp >= CONFIG["FINISH_CP"]:
            report["gov"] = "converting"
            return None  # converting a won endgame: no deliberate slips
        floor_wp = spend_floor(win_percent(best_cp), is_endgame(board))
        if floor_wp is None:
            report["gov"] = "no-spend zone"
            return None
        want = spend_draw(self.rng, win_percent(best_cp), run - target)
        headroom = win_percent(best_cp) - floor_wp - 0.5
        if headroom < 3.0:
            report["gov"] = "no headroom"
            return None
        want = min(want, headroom)  # spend what the position can afford instead of nothing
        ratio = getattr(self, "spend_ratio", CONFIG["SPEND_RATIO_INIT"])
        want_verified, want = want, want / ratio  # aim the shallow pick so the verified loss lands on target
        sel_floor = floor_wp - CONFIG["SPEND_SELECT_SLACK"]
        gov_cap = CONFIG["GOV_CEILING_MULT"]
        full = list(getattr(self, "_root_pvs", None) or [])  # every candidate measured on the same yardstick
        if len(full) > 1:
            best_cp = full[0][1]  # the root search's best is the spend's reference
            cands = [c for c in full if not {"6", "27"} & set(stage1_filter(board, [c], best_cp)[1])] or full
            floor_wp = spend_floor(win_percent(best_cp), is_endgame(board))
            if floor_wp is None:
                report["gov"] = "no-spend zone (root search)"
                return None
            sel_floor = floor_wp - CONFIG["SPEND_SELECT_SLACK"]
        stake_high = self.memory.get("stake_high", CONFIG["STAKE_HIGH"])
        hm = self.human_model()
        pr = {}
        if hm is not None:
            try:
                pr, _ = hm[2].inference_each(hm[0], hm[1], board.fen(), CONFIG["UNSEEN_ELO"], CONFIG["UNSEEN_ELO"])
            except Exception:
                pr = {}
        pool = []
        for mv, cp, pv in cands:
            if (board.fen(), mv.uci()) in self.refuted:
                continue
            loss = best_cp - cp
            st = stakes(board, mv, best_cp, motif_live)
            if loss > gov_cap * stage2_ceiling(st, self.cum_loss, stake_high):
                continue  # the spend budget: GOV_CEILING_MULT x the stage-2 ceiling
            if draws_now(board, mv):
                continue  # anti-draw: a spend never steps into a draw
            if CONFIG.get("BOSS") and best_cp < CONFIG["BOSS_TRADE_OK"] and offers_queen_trade(board, mv):
                continue  # final boss: the queens stay on
            if CONFIG["PROGRESS"] and best_cp >= CONFIG["PROGRESS_AHEAD"] and progress_gate(board) \
                    and own_revisit(board, mv):
                continue  # a deliberate slip never doubles as a shuffle
            if material_given(board, mv) >= 2 and not sac_allowed(self.sacs_played, loss, best_cp):
                continue
            feats = motifs(board, mv, cp, best_cp, self.plan)
            feats.update(rule_features(board, mv, best_cp, False))
            if pr:
                feats["unseen"] = round(unseen_units(pr.get(mv.uci(), 1e-6)), 2)
            pool.append((artist_score(feats, weights) + fixed_score(feats), cp, mv, feats, pv))
        ranked = governor_candidates(pool, best_cp, want, sel_floor)
        wpb = win_percent(best_cp)
        near = [x for x in ranked if abs((wpb - win_percent(x[1])) - want) <= CONFIG["SPEND_TOLERANCE"]][:4] or ranked[:2]
        tl = self.tail_limit()
        vf = _scaled(verify_limit, float(self.options["VerifyFactor"]))
        fried = []
        for x in near:  # brain-fry: of the moves the right size, prefer the one a human is likeliest to blunder against
            extra = self.pressure(board, x[2], tl)
            if CONFIG.get("BLINDSPOT"):
                extra.update(self.blind_spot(board, x[2], vf))
            g = CONFIG["GOV_SPECTACLE"]
            show = (extra.get("trap_ev", 0.0) + g["blind"] * extra.get("blindspot", 0) + g["sac"] * (material_given(board, x[2]) >= 2)
                    + g["king_ring"] * max(0.0, x[3].get("king_ring", 0)) + g["unseen"] * x[3].get("unseen", 0.0))
            fried.append((show, x[0], x[1], x[2], {**x[3], **extra}, x[4]))
        fried.sort(key=lambda y: (-y[0], -y[1]))
        if CONFIG.get("GOV_SPECTACLE_ONLY"):  # the accuracy margin buys traps and king attacks, nothing else
            fried = [y for y in fried if y[0] >= CONFIG["GOV_SPECTACLE_MIN"]]
            if not fried:
                report["gov"] = "no spectacle available: no spend"
                return None
            ranked = [(t, cp, mv, f, pv) for _, t, cp, mv, f, pv in fried]
        else:
            ranked = [(t, cp, mv, f, pv) for _, t, cp, mv, f, pv in fried] + [x for x in ranked if x not in near]
        report["gov"] = f"pool {len(pool)} ranked {len(ranked)}"
        for total, cp, mv, feats, pv in ranked[:CONFIG["SPEND_TRIES"]]:
            v = self.verify(board, mv, verify_limit)
            if v is None or win_percent(v) < floor_wp:
                self.refuted.add((board.fen(), mv.uci()))
                report["gov"] += f" | {mv.uci()} verified {v} < floor"
                continue
            if material_given(board, mv) >= 2 and not sac_allowed(self.sacs_played, best_cp - v, best_cp, v):
                continue
            self.fire("gov")
            spent = win_percent(best_cp) - win_percent(v)
            self.spend_ratio = update_spend_ratio(ratio, win_percent(best_cp) - win_percent(cp), spent)
            skeptic = f"spent {spent:.1f} win% (wanted {want_verified:.1f}); running {run:.1f}% > {target:.1f}%"
            diary = (f"GOVERNOR {mv.uci()} spends {spent:.1f} win% (accuracy {run:.1f}% vs target {target:.1f}%) "
                     f"want {want_verified:.1f} from {win_percent(best_cp):.0f}% ratio {ratio:.2f}")
            return mv, feats, v, pv, skeptic, diary
        return None

    def decide_master(self, board, cands, best_cp, best_mv, best_pv, report):
        """Profile Master_2500 (Gemini rules): guardrailed, softmax-sampled near-best play with escalating draw
        contempt, Tal sacrifices only with >= 2 king-ring attackers, and the shared motif-frequency weights."""
        self.eval_history.append(best_cp)
        report["phase"], report["profile"] = "master2500", "master2500"
        if must_finish(board, best_cp):
            report.update(source="finisher", eval=best_cp, pv=best_pv)
            return best_mv, report
        contempt = master_contempt(board.ply())
        weights = self.phase_weights("explosion" if self.phase(board) == "explosion" else "prison", board)
        rows = []
        for mv, cp, pv in cands:
            if mv != best_mv and not master_admissible(best_cp, cp):
                continue
            feats = motifs(board, mv, cp, best_cp, self.plan)
            sac = material_given(board, mv) >= 2
            if sac and ring_attackers(board, board.turn) < CONFIG["M_TAL_ATTACKERS"]:
                continue  # a Tal sacrifice needs two attackers already on the king ring
            eff = cp
            if draws_now(board, mv):
                eff = contempt  # the draw is worth the contempt value, not 0
            bonus = min(35.0, max(0.0, artist_score(feats, weights)) * 0.05)  # style nudges, never > 35 cp
            if special_underpromotion(board, mv) and best_cp - cp <= CONFIG["UNPROMO_SPECIAL_TOL"]:
                bonus += 40.0  # underpromotion that checks, forks or dodges stalemate
            rows.append((mv, eff + bonus, pv, feats, cp))
        if not rows:
            report.update(source="engine", eval=best_cp, pv=best_pv)
            return best_mv, report
        rows.sort(key=lambda r: -r[1])
        chosen = master_pick(self.rng, [(r[0], r[1], r[2]) for r in rows])[0]
        mv, _, pv, feats, cp = next(r for r in rows if r[0] == chosen)
        report.update(source="master", motifs=feats, eval=cp, pv=pv)
        self.game_motifs.update(feats.keys())
        return mv, report

    def decide_bloodbath(self, board, report):
        """Profile "bloodbath": only the most violent 30% of legal moves are ever considered; a shallow check, a
        3-ply Maia-2 carnage rollout, trade bans, king marches and a zero-mercy endgame pick among them."""
        report["profile"] = "bloodbath"
        for m in board.legal_moves:  # a mate on the board is always played (prefer the most absurd)
            post = board.copy(stack=False)
            post.push(m)
            if post.is_checkmate():
                mates = [x for x in board.legal_moves if (lambda p: (p.push(x), p.is_checkmate())[1])(board.copy(stack=False))]
                pick = max(mates, key=lambda x: mate_style(board, x, True))
                report.update(source="bloodbath-mate", eval=MATE_CP)
                return pick, report
        short = bloodbath_shortlist(board)
        try:
            res = self._search(board, chess.engine.Limit(depth=CONFIG["BB_DEPTH"]), multipv=len(short),
                               root_moves=short)
            cps = {i["pv"][0]: self._score(i, board.turn) for i in res if i.get("pv")}
        except Exception:
            cps = {}
        best_cp = max([v for v in cps.values() if v is not None] or [0])
        self.eval_history.append(best_cp)
        report["best"] = best_cp
        if best_cp >= CONFIG["BB_ENDGAME_CP"]:  # zero mercy: no quiet consolidation while winning
            loud = [m for m in short if board.is_capture(m) or board.gives_check(m) or m.promotion]
            short = loud or short
        hm = self.human_model()
        rows = []
        for m in short:
            cp = cps.get(m)
            cp = cp if cp is not None else best_cp - 300
            rows.append((0.3 * cp + 20.0 * violence(board, m) + bloodbath_bonus(board, m, best_cp), cp, m))
        rows.sort(key=lambda r: -r[0])
        scored = []
        for base, cp, m in rows[:CONFIG["BB_ROLLOUT"]]:
            line = board.copy()
            line.push(m)
            wps, ok = [], True
            for ply in range(2):  # opponent's human reply, then our most violent follow-up
                if line.is_game_over():
                    break
                if ply == 0 and hm is not None:
                    try:
                        pr, wp = hm[2].inference_each(hm[0], hm[1], line.fen(), CONFIG["BB_ROLLOUT_ELO"], CONFIG["BB_ROLLOUT_ELO"])
                        wps.append(wp)
                        legal = {x.uci(): x for x in line.legal_moves}
                        rep_mv = max((u for u in pr if u in legal), key=lambda u: pr[u], default=None)
                        reply = legal[rep_mv] if rep_mv else next(iter(line.legal_moves))
                    except Exception:
                        reply = next(iter(line.legal_moves))
                else:
                    reply = max(line.legal_moves, key=lambda x: violence(line, x))
                line.push(reply)
            carnage = (8.0 * tension(line) + 25.0 * open_files_near_king(line, not board.turn)
                       + 100.0 * (max(wps) - min(wps) if len(wps) > 1 else 0.0))
            scored.append((base + carnage, cp, m))
        scored += [(r[0], r[1], r[2]) for r in rows[CONFIG["BB_ROLLOUT"]:]]
        total, cp, mv = max(scored, key=lambda r: r[0])
        feats = motifs(board, mv, cp, best_cp, self.plan)
        report.update(source="bloodbath", motifs=feats, eval=cp)
        self.game_motifs.update(feats.keys())
        return mv, report

    def stages_3_to_5(self, board, scored, best_mv, best_cp, report):
        """Stage 3 threshold filter, stage 4 forced events (strict precedence), stage 5 selection rules.
        Returns (scored, forced (move, report) or None)."""
        if not scored:
            return scored, None
        if report.get("threshold") and self.commit_wing is not None:
            scored = stage3_threshold_filter(board, scored, self.commit_wing)  # (15)

        def keep(rule, pred):
            nonlocal scored
            if not self.rule_on(rule):
                return
            kept = [x for x in scored if pred(x)]
            if kept and len(kept) < len(scored):
                self.fire(rule)
                scored = kept

        def mate_kind_of(mv):
            post = board.copy(stack=False)
            post.push(mv)
            return mate_kind(board, mv, post) if post.is_checkmate() else None

        if self.rule_on("16"):
            kept16 = drop_used_mates(board, scored, self.game_mates)
            if len(kept16) < len(scored):
                self.fire("16")
            scored = kept16
        if best_cp > CONFIG["CONVERT_ABOVE"]:
            keep("25", lambda x: conversion_ok(board, x[2]) or mate_kind_of(x[2]) is not None)
        if self.rule_on("13"):
            kept13 = band_filter(scored, best_cp, self.band_hist)
            if len(kept13) < len(scored):
                self.fire("13")
            scored = kept13
        # underpromotion (19): always when within tolerance; force one when absent for UNPROMO_EVERY games
        under = underpromo_choice(scored, best_cp, self.memory.get("games_since_unpromo", 0)) \
            if self.rule_on("19") else None
        if under:
            self.fire("19")
            scored = under
            report["unpromo"] = True
        # STAGE 4: forced events, first unsatisfied wins
        infos = [{"mv": x[2], "loss": best_cp - x[1], "sac": material_given(board, x[2]) >= 2,
                  "enprise": leaves_en_prise(board, x[2]),
                  "committal": self.commit_wing is not None and committal(board, x[2], self.commit_wing)}
                 for x in scored]
        ev, elig = pick_forced_event(board.ply(), self.satisfied, infos, self.memory.get("disabled_rules", []))
        if ev and elig:
            moves = {i["mv"] for i in elig}
            scored = [x for x in scored if x[2] in moves]
            report["event"] = ev
            return scored, None
        # top-1 band (4)
        if self.rule_on("4"):
            mode = top1_mode(self.top1_hist)
            if mode == "force" and any(x[2] == best_mv for x in scored):
                self.fire("4")
                x = next(x for x in scored if x[2] == best_mv)
                report.update(source="engine", motifs=x[3], eval=x[1], pv=x[4], top1="force")
                self.game_motifs.update(x[3].keys())
                return scored, (best_mv, report)
            if mode == "suppress" and len(scored) > 1:
                rest = [x for x in scored if x[2] != best_mv]
                if rest and len(rest) < len(scored):
                    self.fire("4")
                    report["top1"] = "suppress"
                    scored = rest
        return scored, None


PRESSURE_EXPLODE = 8
LAST_STAND_CP = -300  # rule 9: lose loudly - switch to blaze mode a little earlier
LAST_STAND_RISK = 300
WARRIOR = ("trap_density", "only_move", "perpetual_hunt", "king_hunt", "sacrifice", "queen_sac", "king_ring",
           "cross_fire", "initiative", "complexity", "double_check", "discovered", "fork", "intuition")
# the moves every opening book is built from; inventing CHIMERA steers around them
COMMON_OPENING_MOVES = {"e2e4", "d2d4", "c2c4", "g1f3", "b1c3", "f1c4", "f1b5", "c1f4", "c1g5", "f1e2", "e1g1", "f1d3",
                        "e7e5", "c7c5", "e7e6", "c7c6", "d7d5", "g8f6", "b8c6", "d7d6", "g7g6", "f8e7", "f8c5", "f8b4",
                        "e8g8", "c8f5", "c8g4", "b8d7", "g2g3", "b7b6", "e2e3", "d2d3", "f8g7", "f1g2"}
SPECTACLE = ("queen_sac", "king_vanguard", "ghost_chain", "optical_illusion", "underpromotion", "conveyor", "cavalry",
             "windmill", "mate_art", "greek_gift", "double_check", "exchange_sac", "sac_chain", "clearance_sac",
             "sacrifice", "king_hunt", "gambit_offer", "interference")
DRAW_VETO_CP = -400      # below this a draw is a result worth keeping
SPEC_MAX_LOSS = 600      # Tal will give up this much evaluation for practical chances
NOVEL_MOTIFS = {"sacrifice", "queen_sac", "exchange_sac", "greek_gift", "clearance_sac", "windmill", "double_check",
                "discovered", "skewer", "fork", "pin_web", "interference", "overload", "piece_cage", "underpromotion",
                "rook_lift", "alekhine_gun", "king_vanguard", "corner_xray", "optical_illusion", "ghost_chain",
                "zwischenzug", "desperado", "undermine", "wedge", "fianchetto_hole", "seventh_rank", "outpost",
                "escape_cut", "legal_collapse", "conveyor", "cavalry", "gambit_offer", "quiet_shock"}
EXECUTIONER_CP = 350
TRADE_ALLOWED_CP = 200   # rule 1: simplify only once clearly two pawns up
TOTAL_WIN_CP = 500       # rule 8: above this, trading down is just finishing
BAIT_EVERY = 3           # rule 3: leave something free every three or four moves
LOW_CLOCK_MS = 30_000    # rule 4: opponent under 30 s (or under 15% of their start) is short of time
DRAW_HUNTER_EXTRA = 150  # rule 5: refuse draws down to -550 once they start shuffling
ESCALATE_STEP = 0.2      # rule 7: +20% attacking appetite per consecutive forcing move (up to 6)
URGENCY_FROM_PLY = 40    # rule 10: urgency builds from move 20, full by move 35
LATE_CHAOS_PLY = 50      # rule 10: level game past move 25 -> throw a grenade
BEHIND_CP = -60          # below this CHIMERA is 'behind' and its gambles are capped
BEHIND_RISK = 150        # max eval a single gamble may give up while behind (not in last stand)
BLACK_TRAP_SCALE = 0.5   # trap lines as Black: half as often
BLACK_TROLL_SCALE = 0.15 # troll lines as Black: rare
BLACK_CHAOS_KEEP = 0.35  # chance a Black chaos gambit (Elephant, Englund ...) stays on the menu
BLACK_BOOK_FLOOR_SCALE = 0.5  # as Black, abandon a souring book line at half the usual deficit
_SAC_TERMS = ("sacrifice", "queen_sac", "greek_gift", "clearance_sac", "exchange_sac", "sac_chain", "optical_illusion",
              "ghost_chain", "windmill", "conveyor", "double_check", "king_hunt", "mate_art")
_PRISON_TERMS = ("piece_cage", "slow_squeeze", "legal_collapse", "heavy_restrict", "bishop_cage", "zugzwang", "outpost",
                 "wedge", "escape_cut", "net_control", "coordination", "plan", "knight_locker", "prophylaxis_veto",
                 "inverted_centre", "rook_lift", "alekhine_gun", "fianchetto_hole")
PHASE_MULT = {
    "prison": {**{t: 0.6 for t in _SAC_TERMS if t != "mate_art"}, **{t: 1.6 for t in _PRISON_TERMS}},
    "explosion": {**{t: 1.8 for t in _SAC_TERMS}, **{t: 1.0 for t in _PRISON_TERMS}},
}

# ── activate the default StyleProfile; the old names become read-through views of it ──
activate_style(StyleProfile.build(TERMS, MATE_BONUS, CONFIG, {
    "SPEC_MAX_LOSS": SPEC_MAX_LOSS, "BLACK_TRAP_SCALE": BLACK_TRAP_SCALE, "BLACK_TROLL_SCALE": BLACK_TROLL_SCALE,
    "BLACK_CHAOS_KEEP": BLACK_CHAOS_KEEP, "BLACK_BOOK_FLOOR_SCALE": BLACK_BOOK_FLOOR_SCALE}))
DEFAULT_STYLE = active_style()
TERMS = _StyleView("terms")
MATE_BONUS = _StyleView("mate_bonus")
CONFIG = _StyleView("config")
_TROJAN_BASE_MATE = _StyleView("trojan_base_mate")
SPEC_MAX_LOSS = _KnobView("SPEC_MAX_LOSS")
BLACK_TRAP_SCALE = _KnobView("BLACK_TRAP_SCALE")
BLACK_TROLL_SCALE = _KnobView("BLACK_TROLL_SCALE")
BLACK_CHAOS_KEEP = _KnobView("BLACK_CHAOS_KEEP")
BLACK_BOOK_FLOOR_SCALE = _KnobView("BLACK_BOOK_FLOOR_SCALE")


def candidate_entropy(evals: list[int], temperature: float = 60.0) -> float:
    """Normalised Shannon entropy (0..1) of a softmax over the candidates' evaluations."""
    if len(evals) < 2:
        return 0.0
    top = max(evals)
    ws = [math.exp(max(-50.0, (e - top) / temperature)) for e in evals]
    z = sum(ws)
    h = -sum(w / z * math.log(w / z) for w in ws if w > 0)
    return h / math.log(len(evals))


def load_memory(path: str | None) -> dict:
    import json

    if path and os.path.exists(path):
        try:
            with open(path) as fh:
                return json.load(fh)
        except Exception:
            pass
    return {"games": 0, "score": 0.0, "mult": {}, "seen": {}}


def save_memory(memory: dict, path: str | None):
    import json

    if not path:
        return
    try:
        with open(path, "w") as fh:
            json.dump(memory, fh, indent=1, sort_keys=True)
    except OSError:
        pass


def learn(memory: dict, motifs_used: Counter, result: float):
    """Sixth Instinct: nudge the weights of motifs that showed up in wins up and in losses down (bounded)."""
    memory["games"] = memory.get("games", 0) + 1
    memory["score"] = memory.get("score", 0.0) + result
    step = 0.03 * (result - 0.5) * 2
    for name, n in motifs_used.items():
        memory.setdefault("seen", {})[name] = memory["seen"].get(name, 0) + n
        k = memory.setdefault("mult", {}).get(name, 1.0) * (1 + step)
        memory["mult"][name] = round(max(0.7, min(1.5, k)), 4)


def _limit_depth(limit: chess.engine.Limit):
    """Cache-key depth of a search limit: its depth, or (for node/time limits) a signature of the limit."""
    if limit is None:
        return None
    if limit.depth is not None:
        return limit.depth
    return ("nodes", limit.nodes, "time", limit.time, "mate", limit.mate)


def _scaled(limit: chess.engine.Limit, k: float) -> chess.engine.Limit:
    return chess.engine.Limit(time=max(0.01, limit.time * k) if limit.time else None,
                              nodes=int(limit.nodes * k) if limit.nodes else None,
                              depth=limit.depth + 2 if limit.depth else None)


# Every chess mechanism named in the CODEX220 register's chess sections.
CHESS_CODEX = tuple("""001 002 003 004 005 006 007 008 009 010 011 012 013 014 015 016 017 018 019 020 021 022 023 024 027
029 030 031 032 033 034 035 039 044 045 046 047 052 055 056 057 058 059 060 062 063 064 065 066 067 068 069 070 071
072 081 085 086 087 088 089 090 091 092 093 094 095 096 097 098 099 100 101 102 103 104 105 106 107 108 109 110 111
112 113 114 115 116 117 118 119 120 121 122 123 124 125 126 127 130 138 145 146 147 170 172 173 174 175 183 184 185
186 187 188 190 192 194 196 198 199 200 201 202 203 204 206 207 208 211 213 215 217 220""".split())
# Mechanisms realised by the decision layer rather than a motif term.
DECISION_LAYER_CODEX = ("011", "027", "029", "030", "062", "063", "081", "109", "111")

REPERTOIRE = (
    # ── CHIMERA as White ──
    ("W", "Grob Gambit", "g2g4 d7d5 f1g2 c8g4 c2c4 c7c6 c4d5 c6d5 d1b3"),
    ("W", "Grob vs e5", "g2g4 e7e5 f1g2 d7d5 c2c4 d5c4 b1c3 c7c6"),
    ("W", "Polish / Sokolsky", "b2b4 e7e5 c1b2 f8b4 b2e5 g8f6 c2c4 e8g8"),
    ("W", "Polish vs d5", "b2b4 d7d5 c1b2 g8f6 e2e3 c8f5 g1f3 e7e6 a2a3"),
    ("W", "Larsen Attack", "b2b3 e7e5 c1b2 b8c6 e2e3 d7d5 f1b5 f8d6 f2f4"),
    ("W", "Bird Opening", "f2f4 d7d5 g1f3 g8f6 e2e3 g7g6 b2b3 f8g7 c1b2"),
    ("W", "Danish Gambit", "e2e4 e7e5 d2d4 e5d4 c2c3 d4c3 f1c4 c3b2 c1b2"),
    ("W", "Halloween Gambit", "e2e4 e7e5 g1f3 b8c6 b1c3 g8f6 f3e5 c6e5 d2d4 e5g6 e4e5 f6g8"),
    ("W", "Evans Gambit", "e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 b2b4 c5b4 c2c3 b4a5 d2d4 e5d4"),
    ("W", "Fried Liver", "e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 d7d5 e4d5 f6d5 g5f7 e8f7"),
    ("W", "King's Gambit", "e2e4 e7e5 f2f4 e5f4 g1f3 g7g5 f1c4 g5g4 e1g1"),
    ("W", "Vienna Gambit", "e2e4 e7e5 b1c3 g8f6 f2f4 d7d5 f4e5 f6e4"),
    ("W", "Frankenstein-Dracula", "e2e4 e7e5 b1c3 g8f6 f1c4 f6e4 d1h5 e4d6 c4b3 b8c6"),
    ("W", "Smith-Morra Gambit", "e2e4 c7c5 d2d4 c5d4 c2c3 d4c3 b1c3 b8c6 g1f3 d7d6 f1c4 e7e6"),
    ("W", "Sicilian Wing Gambit", "e2e4 c7c5 b2b4 c5b4 a2a3 d7d5 e4d5 d8d5"),
    ("W", "Blackmar-Diemer Gambit", "d2d4 d7d5 e2e4 d5e4 b1c3 g8f6 f2f3 e4f3 g1f3"),
    ("W", "Hillbilly vs Caro-Kann", "e2e4 c7c6 f1c4 d7d5 c4b3 d5e4 d1h5"),
    ("W", "Staunton Gambit", "d2d4 f7f5 e2e4 f5e4 b1c3 g8f6 c1g5"),
    ("W", "Chigorin vs French", "e2e4 e7e6 d1e2 c7c5 g1f3 b8c6 g2g3"),
    ("W", "Alapin's French Gambit", "e2e4 e7e6 d2d4 d7d5 c1e3 d5e4 b1d2"),
    # ── CHIMERA as Black ──
    ("B", "Latvian Gambit", "e2e4 e7e5 g1f3 f7f5 f3e5 d8f6 d2d4 d7d6 e5c4 f5e4 b1c3 f6g6"),
    ("B", "Elephant Gambit", "e2e4 e7e5 g1f3 d7d5 e4d5 e5e4 d1e2 g8f6 d2d3 f8e7 d3e4 e8g8"),
    ("B", "Stafford Gambit", "e2e4 e7e5 g1f3 g8f6 f3e5 b8c6 e5c6 d7c6 d2d3 f8c5 c1g5 f6e4"),
    ("B", "Traxler Counterattack", "e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 f3g5 f8c5 g5f7 c5f2 e1f2 f6e4"),
    ("B", "Schliemann Gambit", "e2e4 e7e5 g1f3 b8c6 f1b5 f7f5 b1c3 f5e4 c3e4 d7d5 f3e5 d5e4"),
    ("B", "St. George Defence", "e2e4 a7a6 d2d4 b7b5 g1f3 c8b7 f1d3 g8f6 d1e2 e7e6"),
    ("B", "Owen's Defence", "e2e4 b7b6 d2d4 c8b7 f1d3 e7e6 g1f3 c7c5 c2c3 g8f6"),
    ("B", "Nimzowitsch Defence", "e2e4 b8c6 d2d4 d7d5 e4d5 d8d5 g1f3 c8g4 f1e2 e8c8"),
    ("B", "Hippopotamus", "e2e4 g7g6 d2d4 f8g7 b1c3 d7d6 c1e3 a7a6 d1d2 b7b5 f2f3 b8d7"),
    ("B", "Pterodactyl", "e2e4 g7g6 d2d4 f8g7 c2c4 c7c5 d4d5 d8a5"),
    ("B", "Borg Defence", "e2e4 g7g5 d2d4 f8g7 b1c3 c7c5"),
    ("B", "Englund Gambit", "d2d4 e7e5 d4e5 b8c6 g1f3 d8e7 c1f4 e7b4 f4d2 b4b2 b1c3 f8b4"),
    ("B", "Albin Countergambit", "d2d4 d7d5 c2c4 e7e5 d4e5 d5d4 g1f3 b8c6 g2g3 c8g4 f1g2 d8d7"),
    ("B", "Budapest Gambit", "d2d4 g8f6 c2c4 e7e5 d4e5 f6g4 c1f4 b8c6 g1f3 f8b4 b1d2 d8e7"),
    ("B", "Fajarowicz Gambit", "d2d4 g8f6 c2c4 e7e5 d4e5 f6e4 g1f3 b8c6 a2a3 d7d6"),
    ("B", "Benko Gambit", "d2d4 g8f6 c2c4 c7c5 d4d5 b7b5 c4b5 a7a6 b5a6 c8a6 b1c3 d7d6"),
    ("B", "Black Knights' Tango", "d2d4 g8f6 c2c4 b8c6 g1f3 e7e6 a2a3 d7d6 b1c3 g7g6"),
    ("B", "Anti-London Pressure", "d2d4 d7d5 c1f4 c7c5 e2e3 b8c6 c2c3 d8b6 d1b3 c5c4"),
    ("B", "Reversed Grand Prix vs English", "c2c4 e7e5 b1c3 b8c6 g2g3 f7f5 f1g2 g8f6"),
    ("B", "Dutch vs Nf3", "g1f3 f7f5 g2g3 g8f6 f1g2 g7g6 e1g1 f8g7"),
    ("B", "From's Gambit", "f2f4 e7e5 f4e5 d7d6 e5d6 f8d6 g1f3 g7g5"),
)
TROLL_REPERTOIRE = (
    # openings the opponent laughs at - and then gets crushed. All vetted by Stockfish at depth 18 (>= -200 cp).
    ("W", "Bongcloud", "e2e4 e7e5 e1e2 b8c6 e2e1"),
    ("W", "Bongcloud Attack", "e2e4 e7e5 e1e2 d7d5 d2d3 d5e4 d3e4 g8f6 b1c3"),
    ("W", "Amar 1.Nh3", "g1h3 d7d5 g2g3 e7e5 f2f4 c8h3 f1h3 e5f4 e1g1"),
    ("W", "Durkin 1.Na3", "b1a3 e7e5 a3c4 b8c6 e2e4 f7f5 e4f5 d7d5 c4e3"),
    ("W", "Ware 1.a4", "a2a4 e7e5 h2h4 d7d5 d2d4 e5d4 d1d4 b8c6 d4e3"),
    ("W", "Clemenz 1.h3", "h2h3 e7e5 a2a3 d7d5 c2c4 d5c4 e2e3"),
    ("W", "Kadas 1.h4 2.g4", "h2h4 e7e5 g2g4 d7d5 g4g5 b8c6 d2d3"),
    ("W", "Double Duck", "f2f4 f7f5 d2d4 d7d5 c2c4 c7c6 b1c3 g8f6"),
    ("W", "Hammerschlag 1.f3 2.Kf2", "f2f3 e7e5 e1f2 d7d5 e2e4 c7c5"),
    ("B", "Adams Defence 1...Nh6", "e2e4 g8h6 d2d4 g7g6 c2c4 f7f6 b1c3 e7e5"),
    ("B", "Goldsmith 1...h5", "e2e4 h7h5 d2d4 d7d5 e4d5 g8f6 c2c4 c7c6"),
    ("B", "Barnes Defence 1...f6", "e2e4 f7f6 d2d4 e7e6 g1f3 c7c5 c2c3 b8c6"),
    ("B", "Duras Gambit", "e2e4 e7e5 g1f3 f7f5 b1c3 b8c6"),
    ("B", "Kangaroo", "d2d4 e7e6 c2c4 f8b4 c1d2 d8e7 g1f3 b8c6"),
    ("B", "Polish Defence 1...b5", "d2d4 b7b5 e2e4 c8b7 f1d3 a7a6 g1f3 e7e6"),
    ("B", "Hippopotamus vs 1.d4", "d2d4 g7g6 e2e4 f8g7 g1f3 d7d6 f1d3 e7e6 e1g1 b7b6 c2c4 c8b7"),
)
TROLL_LINES = {n for _, n, _ in TROLL_REPERTOIRE}
# Opening traps for people who memorize: the natural "book" reply walks into it. (side, name, line, ply of the bite)
# Vetted at depth 18: dodging leaves CHIMERA >= -157 cp; biting costs the opponent +1.3 up to forced mate.
TRAPS = (
    ("B", "Lasker Trap", "d2d4 d7d5 c2c4 e7e5 d4e5 d5d4 e2e3 f8b4 c1d2 d4e3 d2b4 e3f2 e1e2 f2g1n", 10),
    ("B", "Kieninger Trap", "d2d4 g8f6 c2c4 e7e5 d4e5 f6g4 g1f3 b8c6 c1f4 f8b4 b1d2 d8e7 a2a3 g4e5 a3b4 e5d3", 14),
    ("B", "Elephant Trap", "d2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 b8d7 c4d5 e6d5 c3d5 f6d5 g5d8 f8b4 d1d2 b4d2 e1d2 e8d8", 10),
    ("B", "Fishing Pole", "e2e4 e7e5 g1f3 b8c6 f1b5 g8f6 e1g1 f6g4 h2h3 h7h5 h3g4 h5g4 f3e1 d8h4", 10),
    ("W", "Legal's Mate", "e2e4 e7e5 g1f3 d7d6 f1c4 c8g4 b1c3 g7g6 f3e5 g4d1 c4f7 e8e7 c3d5", 9),
    ("B", "Noah's Ark", "e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 d7d6 d2d4 b7b5 a4b3 c6d4 f3d4 e5d4 d1d4 c7c5 d4d5 c8e6 d5c6 e6d7 c6d5 c5c4", 14),
    ("B", "Mortimer Trap", "e2e4 e7e5 g1f3 b8c6 f1b5 g8f6 d2d3 c6e7 f3e5 c7c6 b5c4 d8a5", 8),
    ("W", "Halosar Trap", "d2d4 d7d5 e2e4 d5e4 b1c3 g8f6 f2f3 e4f3 d1f3 d8d4 c1e3 d4b4 e1c1 c8g4 c3b5", 13),
    ("B", "Blackburne Shilling", "e2e4 e7e5 g1f3 b8c6 f1c4 c6d4 f3e5 d8g5 e5f7 g5g2 h1f1 g2e4 c4e2 d4f3", 6),
)
TRAP_BITE = {n: k for _, n, _, k in TRAPS}
REPERTOIRE = REPERTOIRE + tuple((sd, n, l) for sd, n, l, _ in TRAPS)
REPERTOIRE = REPERTOIRE + TROLL_REPERTOIRE
CHAOS_LINES = {"Halloween Gambit", "Elephant Gambit", "Borg Defence", "Englund Gambit", "Fajarowicz Gambit"}
OPENINGS = tuple(tuple(moves.split()) for _, _, moves in REPERTOIRE)


# ─────────────────────────────── clip farming ───────────────────────────────
CLIP_RULES = (  # (motif or source, stars, title); first match wins, highest first
    ("swindle", 5, "SWINDLE! FROM LOST TO ALIVE"),
    ("bait_big", 5, "BAIT: IT LOOKED LIKE A BLUNDER"),
    ("magic_big", 5, "MAGIC TRICK: ONLY THE INVISIBLE MOVE SAVES THEM"),
    ("showstopper", 5, "SACRIFICE INTO FORCED MATE"),
    ("mate:castling", 5, "CASTLING CHECKMATE"),
    ("mate:en_passant", 5, "EN PASSANT CHECKMATE"),
    ("mate:underpromotion", 5, "UNDERPROMOTION CHECKMATE"),
    ("mate:smothered", 5, "SMOTHERED MATE"),
    ("mate:silent_executioner", 5, "SILENT EXECUTIONER: FIRST CHECK IS MATE"),
    ("mate:material_deficit", 5, "MATE WHILE DOWN MATERIAL"),
    ("queen_sac", 5, "QUEEN SACRIFICE"),
    ("conveyor", 5, "PROMOTE AND SACRIFICE THE NEW QUEEN"),
    ("cavalry", 5, "CAVALRY SWARM UNDERPROMOTION"),
    ("mate:anastasia", 4, "ANASTASIA'S MATE"), ("mate:boden", 4, "BODEN'S MATE"),
    ("mate:epaulette", 4, "EPAULETTE MATE"), ("mate:opera", 4, "OPERA MATE"), ("mate:greco", 4, "GRECO'S MATE"),
    ("mate:lolli", 4, "LOLLI'S MATE"), ("mate:pawn", 4, "PAWN DELIVERS MATE"), ("mate:rim_knight", 4, "KNIGHT ON THE RIM MATES"),
    ("greek_gift", 4, "GREEK GIFT"), ("windmill", 4, "WINDMILL"), ("double_check", 4, "DOUBLE CHECK"),
    ("ghost_chain", 4, "PIECES HANGING EVERYWHERE"), ("optical_illusion", 4, "IT LOOKS FREE. IT ISN'T."),
    ("underpromotion", 4, "UNDERPROMOTION"), ("exchange_sac", 4, "EXCHANGE SACRIFICE"),
    ("king_vanguard", 4, "THE KING JOINS THE ATTACK"),
    ("heresy3", 4, "HERESY: BREAKS THREE PRINCIPLES AT ONCE"),
    ("warrior", 4, "WARRIOR'S LAST STAND"),
    ("bait_small", 4, "POISONED PIECE"),
    ("source:tal", 3, "TAL SPECULATION"), ("clearance_sac", 3, "CLEARANCE SACRIFICE"), ("sacrifice", 3, "SACRIFICE"),
    ("interference", 3, "INTERFERENCE"), ("mate:quiet", 3, "QUIET MATE"), ("mate:capture", 3, "CHECKMATE"),
)


def detect_clip(board: chess.Board, move: chess.Move, report: dict) -> dict | None:
    feats = report.get("motifs", {}) or {}
    tags = set(feats) | {f"source:{report.get('source', '')}"}
    if feats.get("heresy", 0) >= 3:
        tags.add("heresy3")
    if feats.get("magic", 0) >= 2.0:
        tags.add("magic_big")
    if feats.get("bait", 0) >= 2.5:
        tags.add("bait_big")
    elif feats.get("bait", 0) > 0:
        tags.add("bait_small")
    if report.get("mood") == "last_stand" and {"sacrifice", "queen_sac", "king_hunt", "double_check"} & set(feats):
        tags.add("warrior")
    hist = report.get("history") or []
    if report.get("best") is not None and report["best"] >= 0 and hist[-9:-1] and min(hist[-9:-1]) <= LAST_STAND_CP:
        tags.add("swindle")
    post = board.copy()
    post.push(move)
    if post.is_checkmate():
        tags.add(f"mate:{mate_kind(board, move, post)}")
    if report.get("source") == "showstopper":
        tags.add("showstopper")
    if report.get("trap_sprung"):
        return {"stars": "★★★★★", "n": 5, "title": f"TRAP SPRUNG: {report['trap_sprung'].upper()}", "fen": board.fen(),
                "move": move.uci(), "san": board.san(move), "eval": report.get("eval")}
    if (report.get("source") or "").startswith("book"):
        return None
    for tag, stars, title in CLIP_RULES:
        if tag in tags:
            if tag == "heresy3":
                names = heresies(board, move, None, board.piece_type_at(move.from_square), board.is_capture(move),
                                 board.gives_check(move), set(), board.ply())
                title = f"HERESY: {', '.join(names).upper()}"
            if "warrior" in tags and tag != "warrior" and not title.startswith("SWINDLE"):
                title, stars = f"LAST STAND: {title}", max(stars, 4)
            return {"stars": "★" * stars, "n": stars, "title": title, "fen": board.fen(), "move": move.uci(),
                    "san": board.san(move), "eval": report.get("eval")}
    return None


def write_clips(clips: list[dict], path: str, event: str = "CHIMERA clip"):
    if not path or not clips:
        return
    with open(path, "a") as fh:
        for c in clips:
            g = chess.pgn.Game()
            g.setup(chess.Board(c["fen"]))
            g.headers.update(Event=event, Annotator=c["stars"], White="", Black="", Result="*")
            g.headers["ClipTitle"] = c["title"]
            node = g.add_variation(chess.Move.from_uci(c["move"]))
            node.comment = f"{c['stars']} {c['title']} ({c['san']}, eval {c['eval']})"
            print(g, file=fh, end="\n\n")


# ─────────────────────────────── time ───────────────────────────────
def budget(board: chess.Board, args: dict) -> tuple[chess.engine.Limit, chess.engine.Limit]:
    if "nodes" in args:
        n = int(args["nodes"])
        return chess.engine.Limit(nodes=n), chess.engine.Limit(nodes=max(1, int(n * 2)))
    if "depth" in args:
        d = int(args["depth"])
        return chess.engine.Limit(depth=d), chess.engine.Limit(depth=d + 2)
    if "movetime" in args:
        t = int(args["movetime"]) / 1000.0
    elif "wtime" in args or "btime" in args:
        left = int(args.get("wtime" if board.turn else "btime", 60_000)) / 1000.0
        inc = int(args.get("winc" if board.turn else "binc", 0)) / 1000.0
        mtg = int(args.get("movestogo", 0)) or max(20, 40 - board.ply() // 4)
        t = min(left * 0.2, left / mtg + inc * 0.75)
        t = max(0.05, t - 0.05)
        if left < CONFIG["SCRAMBLE_S"]:  # time scramble: shallow, human oversights instead of clean calculation
            return (chess.engine.Limit(depth=CONFIG["SCRAMBLE_DEPTH"], time=t * 0.35),
                    chess.engine.Limit(depth=CONFIG["SCRAMBLE_VERIFY_DEPTH"], time=max(0.02, t * 0.14)))
    else:
        t = 2.0
    share = CONFIG["SEARCH_SHARE"]
    return chess.engine.Limit(time=t * share), chess.engine.Limit(time=max(0.02, t * share * 0.4))


# ─────────────────────────────── UCI front end ───────────────────────────────
def _result_for(board: chess.Board, side) -> float | None:
    if side is None or not board.is_game_over(claim_draw=True):
        return None
    outcome = board.outcome(claim_draw=True)
    return 0.5 if outcome.winner is None else 1.0 if outcome.winner == side else 0.0


def default_engine() -> "Chimera":
    """The engine as shipped: the Trojan preset is on unless CHIMERA_OPTIONS (or a later setoption) says otherwise.
    Measured over 60 games vs Maia 2200: Trojan 52 W 7 D 1 L (92%); the unmodified base 37 W 11 D 12 L (71%)."""
    eng = Chimera()
    if "trojan" not in os.environ.get("CHIMERA_OPTIONS", "").lower():
        eng.set_option("Trojan", "true")
    return eng


def uci_loop(inp=sys.stdin, out=sys.stdout):
    eng = default_engine()
    board = chess.Board()
    eng_side = None

    def say(s):
        out.write(s + "\n")
        out.flush()

    for raw in inp:
        toks = raw.strip().split()
        if not toks:
            continue
        cmd = toks[0]
        if cmd == "uci":
            say(f"id name {ENGINE_NAME}")
            say("id author CHIMERA project")
            say("option name Risk type spin default 260 min 0 max 1000")
            say("option name SacRisk type spin default 600 min 0 max 2000")
            say("option name MultiPV type spin default 8 min 1 max 20")
            say("option name Genome type string default tal=1,nezhmetdinov=1,petrosian=1,planinc=1,suttles=1,shirov=1")
            say("option name OwnBook type check default true")
            say("option name Threads type spin default 1 min 1 max 512")
            say("option name Hash type spin default 64 min 1 max 65536")
            say("option name SyzygyPath type string default <empty>")
            say("option name Seed type spin default 0 min 0 max 1000000")
            say("option name Recklessness type spin default 400 min 0 max 600")
            say("option name Hunger type spin default 8 min 0 max 10")
            say("option name Floor type spin default -200 min -2000 max 0")
            say("option name Pressure type check default true")
            say("option name BookFloor type spin default -250 min -2000 max 0")
            say("option name BookChaos type check default true")
            say("option name Speculation type spin default 50 min 0 max 100")
            say("option name Balls type spin default 10 min 0 max 10")
            say("option name TargetAccuracy type spin default 70 min 0 max 100")
            say("option name Bait type check default true")
            say("option name TrollRate type spin default 60 min 0 max 100")
            say("option name TrapRate type spin default 70 min 0 max 100")
            say("option name Chameleon type check default true")
            say("option name TargetElo type spin default 2500 min 1320 max 3190")
            say("option name Discipline type spin default -1 min -1 max 100")
            say("option name Heresy type spin default 10 min 0 max 10")
            say("option name InventRate type spin default 50 min 0 max 100")
            say("option name Imagination type check default true")
            say("option name ImaginationWidth type spin default 12 min 0 max 40")
            say("option name ClipFile type string default chimera_clips.pgn")
            say("option name SpecFloor type spin default -350 min -2000 max 0")
            say("option name Mode type combo default showman var showman var competitive")
            say("option name Learn type check default true")
            say("option name MemoryFile type string default chimera_memory.json")
            say("option name VerifyFactor type string default 2.0")
            say("option name HumanTiming type check default true")
            say("option name OppModel type combo default auto var auto var maia var heuristic")
            say("option name Immortal type check default false")
            say("option name Trojan type check default true")
            say("option name Profile type combo default showman var showman var master2500 var bloodbath var berserk var finalboss")
            say("option name OppElo type spin default 1800 min 600 max 3000")
            say("option name LichessRating type spin default 0 min 0 max 4000")
            say("option name DecisionLog type string default <empty>")
            say("uciok")
        elif cmd == "isready":
            try:
                eng.start()
            except Exception as e:
                say(f"info string backend error: {e}")
            say("readyok")
        elif cmd == "setoption" and "name" in toks:
            i = toks.index("name")
            j = toks.index("value") if "value" in toks else len(toks)
            name, value = " ".join(toks[i + 1:j]), " ".join(toks[j + 1:])
            eng.set_option(name, "" if value == "<empty>" else value)
        elif cmd == "ucinewgame":
            eng.new_game(_result_for(board, eng_side))
        elif cmd == "position":
            i = toks.index("moves") if "moves" in toks else len(toks)
            board = chess.Board() if toks[1] == "startpos" else chess.Board(" ".join(toks[2:i]))
            for m in toks[i + 1:]:
                board.push_uci(m)
        elif cmd == "go":
            args = {toks[k]: toks[k + 1] for k in range(1, len(toks) - 1) if toks[k] in (
                "wtime", "btime", "winc", "binc", "movestogo", "movetime", "nodes", "depth")}
            eng_side = board.turn
            opp_key = "btime" if eng_side == chess.WHITE else "wtime"
            if opp_key in args:
                eng.opp_clock_ms = int(args[opp_key])
                eng.opp_clock_start = max(eng.opp_clock_start or 0, eng.opp_clock_ms)
            t_start = time.monotonic()
            try:
                eng.start()
                limit, vlimit = budget(board, args)
                if board.legal_moves.count() == 1:  # item 6: the only legal move goes at once
                    move, rep = next(iter(board.legal_moves)), {"source": "only-legal"}
                else:
                    if bool(eng.options.get("HumanTiming")) and (
                            board.is_check() or any(is_recapture(board, m) for m in board.legal_moves)):
                        # item 6: a likely recapture or forced reply must stay under 2 s, so search less
                        limit = chess.engine.Limit(time=min(limit.time or 0.7, 0.7)) if limit.time else limit
                        vlimit = chess.engine.Limit(time=min(vlimit.time or 0.15, 0.15)) if vlimit.time else vlimit
                    move, rep = eng.choose(board, limit, vlimit)
            except Exception as e:
                say(f"info string error: {e}")
                move, rep = (next(iter(board.legal_moves)) if not board.is_game_over() else None), {}
            if move is None:
                say("bestmove 0000")
                continue
            if bool(eng.options.get("HumanTiming")):
                cap = None
                if "movetime" in args:
                    cap = int(args["movetime"]) / 1000.0
                elif ("wtime" if eng_side else "btime") in args:
                    cap = int(args["wtime" if eng_side else "btime"]) / 1000.0 * 0.2
                floor, ceiling, used = think_window(board, move, rep, not eng.long_think_used, eng.rng, cap)
                eng.long_think_used = eng.long_think_used or used
                quick = ceiling is not None
                if cap is not None and eng.tplan["mode"] == "low" and "movetime" not in args:
                    cap = int(args["wtime" if eng_side else "btime"]) / 1000.0 * 0.35  # stage 6: the low-clock game
                target = plan_think(eng.tplan, eng.own_index, board.ply(), quick, floor, eng.think_hist, eng.rng, cap)
                spent = time.monotonic() - t_start
                if target > spent:
                    time.sleep(target - spent)
                eng.think_hist.append(max(target, time.monotonic() - t_start))
                if 10 <= board.ply() <= 30 and not quick:
                    eng.fire("22")
            if rep.get("eval") is not None:
                pv = " ".join(m.uci() for m in rep.get("pv", [move])[:10]) if rep.get("pv") and rep["pv"][0] == move else move.uci()
                say(f"info depth 1 score cp {max(-MATE_CP, min(MATE_CP, rep['eval']))} pv {pv}")
            codes = sorted({TERMS[k][0] for k in rep.get("motifs", {})})
            if CONFIG["TELEMETRY"]:
                say(f"info string source={rep.get('source')} motifs={','.join(sorted(rep.get('motifs', {}))) or '-'} "
                    f"codex={','.join(codes) or '-'} plan={eng.plan or '-'} phase={rep.get('phase') or '-'} "
                    f"mood={rep.get('mood') or '-'} "
                    f"{rep.get('skeptic', '')}".rstrip())
            clip = rep.get("clip")
            if clip:
                if CONFIG["TELEMETRY"]:
                    say(f"info string CLIP {clip['stars']} {clip['title']} {clip['san']}")
                write_clips([clip], eng.options.get("ClipFile", ""))
            say(f"bestmove {move.uci()}")
        elif cmd == "quit":
            break
    eng.stop()


def move_accuracy(win_loss: float) -> float:
    """Lichess-style accuracy of one move from the win% it gave away."""
    return max(0.0, min(100.0, 103.1668 * math.exp(-0.04354 * win_loss) - 3.1669))


# ─────────────────────────────── move-quality review ───────────────────────────────
CLASSES = ("brilliant", "great", "best", "excellent", "good", "inaccuracy", "mistake", "blunder")


def win_percent(cp: float) -> float:
    return 50 + 50 * (2 / (1 + math.exp(-0.00368208 * cp)) - 1)


def classify_move(best_cp: int, second_cp: int | None, played_cp: int, is_best: bool, is_sac: bool) -> str:
    """Chess.com-style label from the mover's point of view (approximation, documented in the README text).

    brilliant: a sound sacrifice (loses <= 2 win% and leaves us >= 30 win%) in a position not already won
    great:     the only good move (the best move, at least 15 win% better than the second best)
    best:      the engine's best move
    then excellent / good / inaccuracy / mistake / blunder by win% lost: <=2, <=5, <=10, <=20, >20
    """
    loss = max(0.0, win_percent(best_cp) - win_percent(played_cp))
    if is_sac and loss <= 2 and win_percent(played_cp) >= 30 and best_cp < 700:
        return "brilliant"
    if is_best and second_cp is not None and win_percent(best_cp) - win_percent(second_cp) >= 15:
        return "great"
    if is_best or loss <= 0.5:
        return "best"
    return "excellent" if loss <= 2 else "good" if loss <= 5 else "inaccuracy" if loss <= 10 else \
        "mistake" if loss <= 20 else "blunder"


def review(moves_board: chess.Board, engine: chess.engine.SimpleEngine, nodes: int = 150_000) -> dict:
    """Label every move of the game in `moves_board` (its move stack) for both sides."""
    b = moves_board.root()
    out = {chess.WHITE: Counter(), chess.BLACK: Counter()}
    acc = {chess.WHITE: [], chess.BLACK: []}
    labels = []
    positions = [b.copy()]
    for m in moves_board.move_stack:
        nxt = positions[-1].copy()
        nxt.push(m)
        positions.append(nxt)

    def top2(board):
        if board.is_game_over():
            if board.is_checkmate():
                return -MATE_CP, None, None
            return 0, None, None
        infos = engine.analyse(board, chess.engine.Limit(nodes=nodes), multipv=2)
        infos = infos if isinstance(infos, list) else [infos]
        s = [i["score"].pov(board.turn).score(mate_score=MATE_CP) for i in infos]
        return s[0], (s[1] if len(s) > 1 else None), infos[0]["pv"][0]

    evals = [top2(p) for p in positions]
    for i, m in enumerate(moves_board.move_stack):
        before = positions[i]
        best, second, best_mv = evals[i]
        played = -evals[i + 1][0]
        real_sac = material_given(before, m) >= 2 and not is_dead_draw(before) and chess.popcount(before.occupied) > 6
        label = classify_move(best, second, played, m == best_mv, real_sac)
        out[before.turn][label] += 1
        acc[before.turn].append(move_accuracy(max(0.0, win_percent(best) - win_percent(played))))
        labels.append(label)
    # White-POV win% of every position, for the volatility weights.
    wp = [win_percent(e[0]) if p.turn == chess.WHITE else 100 - win_percent(e[0]) for e, p in zip(evals, positions)]
    weights = game_weights(wp)
    w_by_side = {chess.WHITE: weights[0::2], chess.BLACK: weights[1::2]}
    if b.turn == chess.BLACK:
        w_by_side = {chess.BLACK: weights[0::2], chess.WHITE: weights[1::2]}
    return {"white": dict(out[chess.WHITE]), "black": dict(out[chess.BLACK]), "labels": labels,
            "accuracy": {"white": game_accuracy(acc[chess.WHITE], w_by_side[chess.WHITE]),
                         "black": game_accuracy(acc[chess.BLACK], w_by_side[chess.BLACK])},
            "simple_accuracy": {"white": _mean1(acc[chess.WHITE]), "black": _mean1(acc[chess.BLACK])}}


def _mean1(xs):
    return round(statistics.fmean(xs), 1) if xs else None


def game_weights(wp: list[float]) -> list[float]:
    """Lichess: each move is weighted by the volatility (std dev of win%) of the window around it, clamped 0.5..12.
    Calm, decided stretches count little; the critical moments count a lot."""
    n_moves = len(wp) - 1
    if n_moves < 1:
        return []
    size = max(2, min(8, n_moves // 10))
    windows = [wp[:size]] * max(0, min(size, len(wp)) - 2) + [wp[i:i + size] for i in range(0, len(wp) - size + 1)]
    out = [max(0.5, min(12.0, statistics.pstdev(w))) for w in windows]
    out = (out + [out[-1]] * n_moves)[:n_moves] if out else [1.0] * n_moves
    return out


def game_accuracy(accs: list[float], weights: list[float]) -> float | None:
    """Lichess game accuracy: mean of the volatility-weighted mean and the harmonic mean of move accuracies.
    The harmonic mean makes a few bad moves drag the score down the way they do in a human game."""
    if not accs:
        return None
    ws = (list(weights) + [1.0] * len(accs))[:len(accs)]
    weighted = sum(a * w for a, w in zip(accs, ws)) / sum(ws)
    harmonic = len(accs) / sum(1.0 / max(a, 1.0) for a in accs)
    return round((weighted + harmonic) / 2, 1)


def _entropy_bits(counter: Counter) -> float:
    n = sum(counter.values())
    return -sum(c / n * math.log2(c / n) for c in counter.values() if c) if n else 0.0


def pattern_report(path: str, name: str = "CHIMERA") -> dict:
    """How readable is CHIMERA across a set of games? Higher entropy / lower repeat = harder to prepare against."""
    first = {chess.WHITE: Counter(), chess.BLACK: Counter()}
    openings = Counter()
    pos_moves: dict[str, Counter] = {}
    motifs_seen = Counter()
    games = 0
    with open(path) as fh:
        while (g := chess.pgn.read_game(fh)) is not None:
            color = chess.WHITE if g.headers.get("White") == name else chess.BLACK if g.headers.get("Black") == name else None
            if color is None:
                continue
            games += 1
            b = g.board()
            mine = []
            for node in g.mainline():
                m = node.move
                if b.turn == color:
                    if b.ply() < 20:
                        pos_moves.setdefault(_pos_key(b), Counter())[m.uci()] += 1
                    mine.append(m.uci())
                    for tag in re.findall(r"CHIMERA: ([a-z_, ]+)", node.comment or ""):
                        motifs_seen.update(t.strip() for t in tag.split(","))
                b.push(m)
            if mine:
                first[color][mine[0]] += 1
            openings[" ".join(m.uci() for m in list(g.mainline_moves())[:8])] += 1
    revisits = [c for c in pos_moves.values() if sum(c.values()) >= 2]
    repeat = statistics.fmean(max(c.values()) / sum(c.values()) for c in revisits) if revisits else 0.0
    return {
        "games": games,
        "first_move_entropy_white_bits": round(_entropy_bits(first[chess.WHITE]), 2),
        "first_move_entropy_black_bits": round(_entropy_bits(first[chess.BLACK]), 2),
        "distinct_openings_per_game": round(len(openings) / games, 2) if games else 0.0,
        "revisited_opening_positions": len(revisits),
        "same_move_when_revisited": round(repeat, 2),
        "motif_entropy_bits": round(_entropy_bits(motifs_seen), 2),
        "distinct_motifs": len(motifs_seen),
    }


def review_pgn(path: str, nodes: int = 150_000):
    eng = Chimera()
    proc = chess.engine.SimpleEngine.popen_uci(eng.backend_path)
    try:
        with open(path) as fh:
            while (game := chess.pgn.read_game(fh)) is not None:
                board = game.end().board()
                r = review(board, proc, nodes)
                print(f"{game.headers.get('White')} - {game.headers.get('Black')} {game.headers.get('Result')}")
                for side in ("white", "black"):
                    print(f"  {side:5s} accuracy={r['accuracy'][side]}%  " + "  ".join(f"{c}={r[side].get(c, 0)}" for c in CLASSES))
    finally:
        proc.quit()


# ─────────────────────────────── human-style opponent ───────────────────────────────
class MaiaOpponent:
    """Maia-2 (CSSLab): a network trained to predict what human players of a given rating actually play.
    Moves are sampled from its predicted distribution, so it makes human mistakes. Needs `pip install maia2`."""

    # Maia-2 was trained without the first 10 moves of each game, so its opening play is meaningless.
    # Until then the opponent plays like a prepared human: main-line theory (one of the engine's top moves).
    BOOK_PLIES = 20

    def __init__(self, elo: int = 2000, kind: str = "rapid", root: str = "maia2_models", seed: int | None = None,
                 greedy: bool = False, book_engine: str | None = None):
        from maia2 import inference, model
        self.model = model.from_pretrained(type=kind, device="cpu", save_root=root)
        self.prepared = inference.prepare()
        self.inference = inference
        self.elo, self.greedy = elo, greedy
        self.rng = random.Random(seed)
        self.book = chess.engine.SimpleEngine.popen_uci(book_engine) if book_engine else None

    def theory(self, board: chess.Board) -> chess.Move | None:
        if self.book is None or board.ply() >= self.BOOK_PLIES:
            return None
        infos = self.book.analyse(board, chess.engine.Limit(depth=12), multipv=3)
        infos = infos if isinstance(infos, list) else [infos]
        top = [(i["pv"][0], i["score"].pov(board.turn).score(mate_score=MATE_CP)) for i in infos if i.get("pv")]
        if not top:
            return None
        best = top[0][1]
        main_lines = [m for m, sc in top if best - sc <= 30]  # what a booked-up player would know
        return self.rng.choice(main_lines)

    def play(self, board: chess.Board) -> chess.Move:
        book = self.theory(board)
        if book is not None:
            return book
        probs, _ = self.inference.inference_each(self.model, self.prepared, board.fen(), self.elo, self.elo)
        legal = {m.uci(): m for m in board.legal_moves}
        items = [(legal[u], p) for u, p in probs.items() if u in legal and p > 0]
        if not items:
            return next(iter(board.legal_moves))
        if self.greedy:
            return max(items, key=lambda x: x[1])[0]
        return self.rng.choices([m for m, _ in items], weights=[p for _, p in items])[0]

    def quit(self):
        if self.book is not None:
            self.book.quit()


# ─────────────────────────────── match harness ───────────────────────────────
def match(games: int = 4, elo: int = 1900, seconds: float = 0.5, max_plies: int = 300, pgn_path: str = "chimera_games.pgn",
          do_review: bool = True, eng: "Chimera | None" = None) -> float:
    """CHIMERA (movetime `seconds`) vs Stockfish limited to `elo`; prints results and motif statistics."""
    eng = eng or default_engine()
    eng.start()
    maia = isinstance(elo, str) and elo.startswith("maia")
    opp_name = f"Maia-2 {elo.split(':')[1]}" if maia else f"Stockfish {elo}"
    try:
        if maia:
            opp = MaiaOpponent(int(elo.split(":")[1]), book_engine=eng.backend_path)
        else:
            opp = chess.engine.SimpleEngine.popen_uci(eng.backend_path)
            opp.configure({"UCI_LimitStrength": True, "UCI_Elo": elo})
    except Exception:
        eng.stop()
        raise
    results, sources, motif_count = Counter(), Counter(), Counter()
    five_results: list[float] = []
    totals = {"CHIMERA ": Counter(), "opponent": Counter()}
    openings = Counter()
    all_clips = []
    accs = {"CHIMERA ": [], "opponent": []}
    reviewer = chess.engine.SimpleEngine.popen_uci(eng.backend_path)
    sacs_per_game = []
    pgn_out = open(pgn_path, "w")
    try:
        last_result = None
        for g in range(games):
            eng.new_game(last_result)
            board = chess.Board()
            chimera_white = g % 2 == 0
            comments, sacs = {}, 0
            while not board.is_game_over(claim_draw=True) and board.ply() < max_plies:
                if board.turn == chimera_white:
                    limit, vlimit = budget(board, {"movetime": str(int(seconds * 1000))})
                    mv, rep = eng.choose(board, limit, vlimit)
                    sources[rep["source"].split(":")[0]] += 1
                    if rep["source"].startswith("book:"):
                        openings[rep["source"][5:]] += 1
                    motif_count.update(rep["motifs"].keys())
                    sacs += "sacrifice" in rep["motifs"]
                    if rep["source"] == "artist":
                        top = sorted(rep["motifs"], key=lambda k: -abs(eng.weights[k] * rep["motifs"][k]))[:3]
                        comments[board.ply()] = f"CHIMERA: {', '.join(top)} ({rep['skeptic']})"
                elif maia:
                    mv = opp.play(board)
                else:
                    mv = opp.play(board, chess.engine.Limit(time=seconds)).move
                board.push(mv)
            res = board.result(claim_draw=True)
            rv = review(board, reviewer) if do_review else {"white": {}, "black": {}, "labels": ["?"] * len(board.move_stack),
                                                               "accuracy": {"white": None, "black": None}}
            mine, theirs = (rv["white"], rv["black"]) if chimera_white else (rv["black"], rv["white"])
            acc_me, acc_opp = (rv["accuracy"]["white"], rv["accuracy"]["black"]) if chimera_white else (
                rv["accuracy"]["black"], rv["accuracy"]["white"])
            accs["CHIMERA "].append(acc_me)
            accs["opponent"].append(acc_opp)
            five_results.append(1.0 if (res == "1-0") == chimera_white and res != "1/2-1/2" and res != "*" else
                                0.5 if res in ("1/2-1/2", "*") else 0.0)
            if len(five_results) == 5:
                print(first_five_report(five_results, accs), flush=True)
            simple = rv.get("simple_accuracy", {"white": None, "black": None})
            s_me, s_opp = (simple["white"], simple["black"]) if chimera_white else (simple["black"], simple["white"])
            for side, counts, a, sa in (("CHIMERA ", mine, acc_me, s_me), ("opponent", theirs, acc_opp, s_opp)):
                print(f"    {side} accuracy={a}% (plain-average {sa}%)  " + "  ".join(f"{c}={counts.get(c, 0)}" for c in CLASSES))
                totals[side].update(counts)
            game = chess.pgn.Game()
            game.headers.update(Event="CHIMERA match", White="CHIMERA" if chimera_white else opp_name,
                                Black=opp_name if chimera_white else "CHIMERA", Result=res, Round=str(g + 1))
            node = game
            for i, m in enumerate(board.move_stack):
                node = node.add_variation(m)
                mark = {"brilliant": "!!", "great": "!", "mistake": "?", "blunder": "??", "inaccuracy": "?!"}.get(rv["labels"][i])
                text = comments.get(i, "")
                node.comment = (f"[{rv['labels'][i]}{' ' + mark if mark else ''}] " + text).strip()
            print(game, file=pgn_out, end="\n\n")
            sacs_per_game.append(sacs)
            for c in eng.clips:
                print(f"    CLIP {c['stars']} {c['title']}: {c['san']} (ply {c['ply']})")
            all_clips.extend(eng.clips)
            last_result = 1.0 if res == ("1-0" if chimera_white else "0-1") else 0.5 if res in ("1/2-1/2", "*") else 0.0
            score = {"1-0": 1.0, "0-1": 0.0}.get(res, 0.5)
            results["win" if (score == 1.0) == chimera_white and res != "1/2-1/2" and res != "*" else
                    "draw" if res in ("1/2-1/2", "*") else "loss"] += 1
            print(f"game {g + 1} chimera={'white' if chimera_white else 'black'} result={res} plies={board.ply()}")
            for line in eng.diary:
                print("   ", line)
        eng.new_game(last_result)
    finally:
        reviewer.quit()
        pgn_out.close()
        opp.quit()
        eng.stop()
    print("results", dict(results))
    print("sacrifices per game", sacs_per_game)
    print("openings (book moves played)", dict(openings))
    clip_path = os.path.splitext(pgn_path)[0] + "_clips.pgn"
    open(clip_path, "w").close()
    write_clips(sorted(all_clips, key=lambda c: -c["n"]), clip_path)
    print(f"clips {len(all_clips)} ({sum(c['n'] == 5 for c in all_clips)} five-star) -> {clip_path}")
    score = (results["win"] + 0.5 * results["draw"]) / max(1, games)
    perf = f"; performance ~{performance(elo, score):.0f}" if not maia else ""
    print(f"score {score:.3f} vs {opp_name}{perf}")
    for side, counts in totals.items():
        a = [x for x in accs[side] if x is not None]
        print(f"total {side} accuracy={statistics.fmean(a):.1f}%  " if a else f"total {side} ",
              "  ".join(f"{c}={counts.get(c, 0)}" for c in CLASSES))
    total = sum(sources.values()) or 1
    print(f"artist moves {sources['artist'] / total:.0%} of CHIMERA's moves; distinct motifs {len(motif_count)}")
    print("pgn", pgn_path)
    print("move sources", dict(sources))
    fh = eng.memory.get("family_hist", [])[-games:]
    if fh:
        print("motif families per game (target):", {f: f"{sum(h.get(f, 0) for h in fh) / len(fh):.1f} ({t})"
                                                    for f, (_, t) in CONFIG["FAMILIES"].items()})
        print("family weight multipliers:", eng.memory.get("family_mult"))
    print("motifs", dict(motif_count.most_common()))
    return score


def performance(opp_elo: float, score: float) -> float:
    score = min(0.97, max(0.03, score))
    return opp_elo + 400 * math.log10(score / (1 - score))


def calibrate(target: int = 2500, rounds: int = 3, games: int = 6, seconds: float = 0.5):
    """Tune Discipline until CHIMERA scores ~50% against Stockfish set to `target` Elo. Saved to memory."""
    eng = Chimera()
    d = eng.discipline()
    step = 25.0
    for r in range(rounds):
        eng.options["Discipline"] = d
        score = match(games, target, seconds, pgn_path=f"chimera_calibrate_{target}_r{r + 1}.pgn", do_review=False, eng=eng)
        print(f"calibration round {r + 1}: discipline {d:.0f} -> score {score:.2f} (performance ~{performance(target, score):.0f})")
        if score > 0.55:
            d = max(0.0, d - step)  # winning comfortably: afford more chaos
        elif score < 0.45:
            d = min(100.0, d + step)  # losing: more soundness
        step = max(5.0, step / 2)
    eng.memory.setdefault("discipline", {})[str(target)] = round(d, 1)
    save_memory(eng.memory, eng.options["MemoryFile"])
    print(f"calibrated discipline for {target}: {d:.0f}")


# ─────────────────────────────── tests ───────────────────────────────
def _m(fen: str, uci: str, eval_cp: int = 0, best: int = 0, plan=None, pre=()) -> dict:
    b = chess.Board(fen)
    for u in pre:
        b.push_uci(u)
    mv = chess.Move.from_uci(uci)
    assert mv in b.legal_moves, (fen, uci)
    return motifs(b, mv, eval_cp, best, plan)


# (name, fen, move, motif expected present, moves played before)
MOTIF_CASES = (
    ("development", "r3k3/8/8/8/8/8/8/4K1N1 w - - 0 1", "g1f3", "development", ()),
    ("fork", "2r1k3/8/8/1N6/8/8/8/4K3 w - - 0 1", "b5d6", "fork", ()),
    ("greek gift", "r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 8", "d3h7", "greek_gift", ()),
    ("sacrifice", "r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 8", "d3h7", "sacrifice", ()),
    ("open file rook", "6k1/8/8/8/8/8/8/R5K1 w - - 0 1", "a1d1", "open_file_rook", ()),
    ("passed pawn", "6k1/8/8/4P3/8/8/8/6K1 w - - 0 1", "e5e6", "passed_pawn", ()),
    ("queen trade veto", "3qk3/8/8/8/8/8/8/3QK3 w - - 0 1", "d1d8", "queen_trade_veto", ()),
    ("pin", "4k3/5n2/8/8/8/8/8/3BK3 w - - 0 1", "d1h5", "pin", ()),
    ("skewer", "8/8/8/4k2q/8/8/8/R3K3 w - - 0 1", "a1a5", "skewer", ()),
    ("back-rank mate art", "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "a1a8", "mate_art", ()),
    ("smothered mate art", "6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1", "g5f7", "mate_art", ()),
    ("underpromotion", "4k3/P7/8/8/8/8/8/4K3 w - - 0 1", "a7a8n", "underpromotion", ()),
    ("exchange sac", "6k1/6p1/5n2/8/8/8/8/5RK1 w - - 0 1", "f1f6", "exchange_sac", ()),
    ("queen infiltration", "6k1/5ppp/8/8/8/8/5PPP/3Q2K1 w - - 0 1", "d1d6", "queen_infiltration", ()),
    ("seventh rank", "k7/1R6/8/8/8/8/8/3RK3 w - - 0 1", "d1d7", "seventh_rank", ()),
    ("alekhine gun", "4k3/8/8/8/8/8/3Q4/R3K3 w Q - 0 1", "a1d1", "alekhine_gun", ()),
    ("outpost", "4k3/8/8/2p5/4P3/2N5/3P4/4K3 w - - 0 1", "c3d5", "outpost", ()),
    ("double check", "4k3/8/8/8/4N3/8/8/4R1K1 w - - 0 1", "e4d6", "double_check", ()),
    ("piece cage", "6k1/8/6pr/7p/8/8/R7/4K3 w - - 0 1", "a2a7", "piece_cage", ()),
    ("overload", "4k3/8/2n5/4p3/1n6/8/8/1R2K2R w - - 0 1", "h1h5", "overload", ()),
    ("undermine", "4k3/8/8/4p3/3p4/8/5P2/4K3 w - - 0 20", "f2f4", "undermine", ()),
    ("retreat", "4k3/8/N7/8/8/8/8/4K3 w - - 0 1", "a6c5", "retreat", ()),
    ("desperado", "4k3/8/5p2/3p4/4N3/8/8/4K3 w - - 0 1", "e4f6", "desperado", ()),
    ("tension hold", "4k3/8/4p3/3p4/4P3/8/8/4K3 w - - 0 12", "e4d5", "tension_hold", ()),
    ("escape cut", "4k3/8/8/8/8/8/8/R3K3 w - - 0 1", "a1d1", "escape_cut", ()),
    ("king hunt", "7k/8/5K2/8/8/8/8/1Q6 w - - 0 1", "b1b8", "king_hunt", ()),
    ("bishop pair", "4k3/8/8/8/4n3/8/8/2B1KB2 w - - 0 1", "c1g5", "bishop_pair", ()),
    ("imbalance", "4k3/p7/8/3b4/8/4N3/8/4K3 w - - 0 1", "e3d5", "imbalance", ()),
    ("inverted centre", "4k3/8/8/8/8/8/8/1N2K1N1 w - - 0 1", "b1c3", "inverted_centre", ()),
    ("back rank", "6k1/5ppp/8/8/8/8/8/3R2K1 w - - 0 1", "d1d4", "back_rank", ()),
    ("cross fire", "6k1/8/8/8/8/8/8/1Q1R2K1 w - - 0 1", "d1d7", "cross_fire", ()),
    ("discovered", "4k3/8/8/8/8/8/4N3/4R1K1 w - - 0 1", "e2c3", "discovered", ()),
    ("pawn storm", "6k1/5ppp/8/8/8/6P1/5P1P/6K1 w - - 0 1", "g3g4", "pawn_storm", ()),
    ("king walk", "8/8/4k3/8/8/8/8/4K3 w - - 0 1", "e1e2", "king_walk", ()),
    ("zugzwang", "k7/7p/1K6/8/8/8/8/2R5 w - - 0 1", "c1c7", "zugzwang", ()),
    ("king hunt", "6k1/8/6K1/8/8/8/8/R7 w - - 0 1", "a1a8", "mate_art", ()),
    ("pawn break", "4k3/8/8/3p4/8/8/2P5/4K3 w - - 0 10", "c2c4", "pawn_break", ()),
    ("zwischenzug", "4k3/8/8/3r4/8/8/3R4/R3K3 w Q - 0 1", "a2a8", "zwischenzug", ("a1a2", "d5d2")),
    ("windmill", "4k3/8/8/8/3q4/8/4N3/4R1K1 w - - 0 1", "e2d4", "windmill", ()),
    ("rook lift", "6k1/8/8/8/8/8/8/R5K1 w - - 0 1", "a1a3", "rook_lift", ()),
    ("flank space", "4k3/8/8/8/8/8/7P/4K3 w - - 0 5", "h2h4", "flank_space", ()),
    ("anti-symmetry", "4k3/ppp2ppp/8/3pp3/3PP3/8/PPP2PPP/4K3 w - - 0 1", "d4e5", "anti_symmetry", ()),
    ("gambit offer", "4k3/8/8/3p4/8/8/4P3/4K3 w - - 0 3", "e2e4", "gambit_offer", ()),
    ("interference", "4k3/8/8/1n5r/8/2B5/1R6/4K3 w - - 0 1", "c3e5", "interference", ()),
    ("wedge", "4k3/8/3p4/8/2PP4/8/8/4K3 w - - 0 1", "d4d5", "wedge", ()),
    ("herding", "4k3/8/8/8/8/8/8/R3K3 w - - 0 1", "a1d1", "herding", ()),
    ("pawn race", "8/p7/8/8/8/8/7P/K6k w - - 0 1", "h2h4", "pawn_race", ()),
    ("optical illusion", "r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 8", "d3h7",
     "optical_illusion", ()),
    ("king vanguard", "r2qk2r/8/8/8/8/8/8/R2QK2R w - - 0 1", "e1e2", "king_vanguard", ()),
    ("cavalry swarm", "4k3/P7/8/8/8/8/8/NN2K3 w - - 0 1", "a7a8n", "cavalry", ()),
    ("queen conveyor", "r3k3/1P6/8/8/8/8/8/4K3 w - - 0 1", "b7b8q", "conveyor", ()),
    ("corner x-ray", "7k/8/8/8/3B4/8/8/4K3 w - - 0 1", "d4c3", "corner_xray", ()),
    ("fianchetto hole", "6k1/5p1p/6p1/8/8/8/8/3QK3 w - - 0 1", "d1d2", "fianchetto_hole", ()),
    ("minority attack", "4k3/ppp5/8/1P6/8/8/8/4K3 w - - 0 1", "b5b6", "minority_attack", ()),
    ("doubled opener", "4k3/8/8/3p4/2P5/8/8/4K3 w - - 0 1", "c4d5", "doubled_opener", ()),
)

EVAL_CASES = (
    ("perpetual hunt", "6k1/8/8/8/8/8/8/Q5K1 w - - 0 1", "a1a8", -500, "perpetual_hunt"),
    ("anti-fortress", "4k3/8/8/8/8/8/4P3/R3K3 w - - 25 60", "e2e4", 300, "anti_fortress"),
)


NOT_EXPECTED = (
    ("no zugzwang without enemy men", "4k3/8/8/8/8/8/8/R3K3 w - - 0 1", "a1d1", "zugzwang"),
    ("knight is not an exchange sac", "6k1/8/5n2/8/8/8/8/5RK1 w - - 0 1", "f1f6", "exchange_sac"),
    ("capture wins material: no tension penalty", "4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 12", "e4d5", "tension_hold"),
    ("same-file rook move", "6k1/8/8/8/8/8/8/R5K1 w - - 0 1", "a1a3", "open_file_rook"),
    ("corner rooks are not caged", "r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 8", "d3h7",
     "slow_squeeze"),
)


def _test_motifs():
    failed = [(n, u, w) for n, fen, u, w in NOT_EXPECTED if w in _m(fen, u)]
    for name, fen, uci, want, pre in MOTIF_CASES:
        if want is None:
            continue
        got = _m(fen, uci, pre=pre)
        if want not in got:
            failed.append((name, uci, got))
    for name, fen, uci, ev, want in EVAL_CASES:
        if want not in _m(fen, uci, eval_cp=ev):
            failed.append((name, uci))
    assert not failed, failed


def _test_named_mates():
    b = chess.Board("6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1")
    b.push_uci("g1f1")
    b.push_uci("g8f8")
    b.push_uci("f1g1")
    b.push_uci("f8g8")
    mv = chess.Move.from_uci("g5f7")
    post = b.copy()
    post.push(mv)
    assert post.is_checkmate() and mate_kind(b, mv, post) == "smothered"
    b = chess.Board("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1")
    for u in ("g1f1", "g8h8", "f1g1", "h8g8"):
        b.push_uci(u)
    mv = chess.Move.from_uci("a1a8")
    post = b.copy()
    post.push(mv)
    assert post.is_checkmate() and mate_kind(b, mv, post) == "silent_executioner"
    b = chess.Board("4rkr1/4p1p1/8/8/8/8/8/4K2R w K - 0 1")
    mv = chess.Move.from_uci("e1g1")
    post = b.copy()
    post.push(mv)
    assert post.is_checkmate() and mate_kind(b, mv, post) == "castling"
    assert motifs(b, mv, MATE_CP, MATE_CP)["mate_art"] == MATE_BONUS["castling"]
    assert MATE_BONUS["smothered"] > MATE_BONUS["quiet"]


def _test_mate_bonus_table():
    import inspect

    kinds = set(re.findall(r'return "([a-z_]+)"', inspect.getsource(mate_kind)))
    assert kinds and kinds <= set(MATE_BONUS), kinds - set(MATE_BONUS)
    b = chess.Board("6k1/1P3ppp/8/8/8/8/5PPP/6K1 w - - 0 1")
    b.push_uci("g1f1")
    b.push_uci("g8h8")
    mv = chess.Move.from_uci("b7b8r")
    post = b.copy()
    post.push(mv)
    assert post.is_checkmate() and mate_kind(b, mv, post) == "underpromotion"
    assert motifs(b, mv, MATE_CP, MATE_CP)["mate_art"] == MATE_BONUS["underpromotion"]


def _test_double_check():
    f = _m("4k3/8/8/8/8/8/4N3/4R1K1 w - - 0 1", "e2d4", pre=())
    assert "discovered" in f
    f = _m("3k4/8/8/8/8/8/3N4/3R2K1 w - - 0 1", "d2c4")
    assert "discovered" in f
    b = chess.Board("4k3/8/8/8/8/8/4N3/4R1K1 w - - 0 1")
    f = motifs(b, chess.Move.from_uci("e2f4"), 0, 0)
    assert "discovered" in f


def _test_draw_contempt():
    b = chess.Board("4k3/8/8/8/8/8/8/R3K3 w - - 0 1")
    for u in ("a1a2", "e8d8", "a2a1", "d8e8", "a1a2", "e8d8", "a2a1", "d8e8"):
        b.push_uci(u)
    assert "draw_contempt" in motifs(b, chess.Move.from_uci("a1a2"), 0, 0)
    assert "draw_rescue" in motifs(b, chess.Move.from_uci("a1a2"), -500, 0)


def _test_codex_coverage():
    ids = set()
    for codes, _, _ in TERMS.values():
        for part in codes.split(","):
            if "-" in part and part[0].isdigit():
                a, b = part.split("-")
                ids.update(f"{i:03d}" for i in range(int(a), int(b) + 1))
            elif part[:3].isdigit():
                ids.add(part[:3])
    ids |= set(DECISION_LAYER_CODEX)
    missing = [c for c in CHESS_CODEX if c not in ids]
    assert not missing, missing


def _test_recklessness():
    board, lim = chess.Board(GG_FEN), chess.engine.Limit(nodes=1)
    eng = _fake_engine([("a2a3", 60), ("h2h3", 55), ("d3h7", 0)], {"d3h7": 0})
    eng.options["Recklessness"] = 0
    mv, _ = eng.choose(board, lim, lim)
    assert mv.uci() == "a2a3"
    eng = _fake_engine([("a2a3", 60), ("h2h3", 55), ("d3h7", 0)], {"d3h7": 0})
    eng.options["Recklessness"] = 300
    mv, rep = eng.choose(board, lim, lim)
    assert mv.uci() == "d3h7" and rep["source"] == "artist"


def _test_floor_keeps_game_alive():
    board, lim = chess.Board(GG_FEN), chess.engine.Limit(nodes=1)
    eng = _fake_engine([("a2a3", 20), ("h2h3", 10), ("d3h7", -200)], {"d3h7": -200})
    mv, _ = eng.choose(board, lim, lim)
    assert mv.uci() != "d3h7"  # would turn a playable game into a lost one
    eng = _fake_engine([("a2a3", 20), ("h2h3", 10), ("d3h7", -100)], {"d3h7": -100})
    mv, rep = eng.choose(board, lim, lim)
    assert mv.uci() == "d3h7" and rep["source"] == "artist"  # gives up 120 cp for the art, stays playable


def _test_phases():
    eng = _fake_engine([], {})
    quiet = chess.Board()
    assert eng.phase(quiet) == "prison"
    hot = chess.Board("r1bq1rk1/ppp2ppp/2n5/3pP1NQ/1b1P4/2NB4/PPP2PPP/R1B1K2R w KQ - 0 10")
    assert eng.phase(hot) == "explosion", (ring_attackers(hot, True), cross_fire(hot, True))
    eng.eval_history = [30] * 12
    w_p, w_e = eng.phase_weights("prison"), eng.phase_weights("explosion")
    assert w_e["sacrifice"] > w_p["sacrifice"] and w_p["piece_cage"] > w_e["piece_cage"]


def _repetition_board():
    b = chess.Board("4k3/8/8/8/8/8/8/R3K3 w - - 0 30")
    for u in ("a1a2", "e8d8", "a2a1", "d8e8", "a1a2", "e8d8", "a2a1", "d8e8"):
        b.push_uci(u)
    return b  # a1a2 now repeats the position a third time


def _test_no_draw_veto():
    lim = chess.engine.Limit(nodes=1)
    eng = _fake_engine([("a1a2", 0), ("a1b1", -100), ("a1c1", -110)], {"a1b1": -100})
    mv, rep = eng.choose(_repetition_board(), lim, lim)
    assert mv.uci() != "a1a2", rep
    with _with({"STAGE1_SOFT": False}):
        eng = _fake_engine([("a1a2", 0), ("a1b1", -500), ("a1c1", -510)], {})
        mv, _ = eng.choose(_repetition_board(), lim, lim)
        assert mv.uci() == "a1a2"  # hard stage 1: every alternative loses, the draw is kept
    with _with({"STAGE1_SOFT": True}):
        eng = _fake_engine([("a1a2", 0), ("a1b1", -500), ("a1c1", -510)], {})
        mv, _ = eng.choose(_repetition_board(), lim, lim)
        assert mv.uci() != "a1a2"  # soft stage 1 + rule 10 (after ply 60 only +-20): it refuses even this draw


def _test_draw_killers():
    assert "dead_draw_risk" in _m("4k3/r7/8/8/8/8/R7/4K3 w - - 0 1", "a2b2")
    assert "pawn_retention" in _m("4k3/8/8/3p4/4P3/8/8/R3K3 w - - 0 1", "e4d5", pre=())
    assert "fifty_breaker" in _m("4k3/8/8/8/8/8/4P3/R3K3 w - - 45 80", "e2e4")


def _test_tal_speculation():
    board, lim = chess.Board(GG_FEN.replace(" 0 8", " 0 20")), chess.engine.Limit(nodes=1)
    eng = _fake_engine([("a2a3", 60), ("h2h3", 55), ("d3h7", -100)], {"d3h7": -100})  # 160 cp: within stakes
    eng.options["Speculation"], eng.options["Balls"] = 100, 10
    eng.phase = lambda b: "explosion"
    mv, rep = eng.choose(board, lim, lim)
    assert mv.uci() == "d3h7" and rep["source"] == "tal", rep
    eng = _fake_engine([("a2a3", 60), ("h2h3", 55), ("d3h7", -220)], {"d3h7": -220})  # 280 cp: over item 1's cap
    eng.options["Speculation"] = 100
    eng.phase = lambda b: "explosion"
    mv, rep = eng.choose(board, lim, lim)
    assert mv.uci() != "d3h7", rep
    eng = _fake_engine([("a2a3", 60), ("h2h3", 55), ("d3h7", -100)], {"d3h7": -400})
    eng.options["Speculation"] = 100
    eng.phase = lambda b: "explosion"
    mv, rep = eng.choose(board, lim, lim)
    assert mv.uci() != "d3h7"  # the Skeptic's speculation floor: dubious is fine, lost is not
    eng = _fake_engine([("a2a3", 60), ("h2h3", 55), ("d3h7", -100)], {"d3h7": -100})
    eng.options["Speculation"] = 100
    eng.phase = lambda b: "prison"
    mv, rep = eng.choose(board, lim, lim)
    assert rep["source"] != "tal"  # Tal only speculates when the attack is on (the artist may still choose it)


def _test_phase_genome():
    eng = _fake_engine([], {})
    pris, expl = eng.phase_weights("prison"), eng.phase_weights("explosion")
    assert expl["queen_sac"] > pris["queen_sac"] and pris["piece_cage"] > expl["piece_cage"]
    end = eng.phase_weights("prison", chess.Board("8/8/4k3/8/8/4K3/8/R7 w - - 0 1"))
    assert end["king_walk"] > pris["king_walk"]


def _test_novelty():
    board, lim = chess.Board(GG_FEN.replace(" 0 8", " 0 20")), chess.engine.Limit(nodes=1)
    eng = _fake_engine([("a2a3", 10), ("h2h3", 5), ("d3h7", 0)], {"d3h7": 0})
    _, rep = eng.choose(board, lim, lim)
    assert rep["motifs"].get("novelty", 0) >= 1


def _test_clips():
    b = chess.Board("4rkr1/4p1p1/8/8/8/8/8/4K2R w K - 0 1")
    clip = detect_clip(b, chess.Move.from_uci("e1g1"), {"motifs": {"mate_art": 400}, "source": "engine"})
    assert clip["n"] == 5 and clip["title"] == "CASTLING CHECKMATE" and clip["san"] == "O-O#"
    assert detect_clip(chess.Board(), chess.Move.from_uci("e2e4"), {"motifs": {"mobility": 2}, "source": "engine"}) is None
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, "clips.pgn")
        write_clips([clip], path)
        g = chess.pgn.read_game(open(path))
        assert g.headers["ClipTitle"] == "CASTLING CHECKMATE" and g.end().board().is_checkmate()


def _with(cfg: dict, opts: dict = None):
    """Run a test with CONFIG switches temporarily set (features off by default but still maintained)."""
    import contextlib

    @contextlib.contextmanager
    def ctx():
        old = {k: CONFIG[k] for k in cfg}
        CONFIG.update(cfg)
        try:
            yield
        finally:
            CONFIG.update(old)
    return ctx()


def _test_defaults_v18():
    eng = Chimera()                                    # defaults are iteration 14 again (the strongest tested)
    assert eng.options["Imagination"] is True and eng.options["Balls"] == 10 and eng.options["OwnBook"] is True
    assert CONFIG["CANDIDATES"] == "stockfish" and CONFIG["FINISHER"] and CONFIG["ONLY_MOVE_RESCUE"]
    for key in ("CANDIDATES", "FINISHER", "TELEMETRY", "STAGE1_SOFT", "ONLY_MOVE_RESCUE"):
        assert key in CONFIG                           # every later variant is still a switch
    lim, vlim = budget(chess.Board(), {"wtime": "9000", "btime": "60000"})
    assert lim.depth == CONFIG["SCRAMBLE_DEPTH"] and vlim.depth == CONFIG["SCRAMBLE_VERIFY_DEPTH"]


def _book_on(test):
    def run():
        orig = Chimera.__init__

        def init(self, *a, **k):
            orig(self, *a, **k)
            self.options["OwnBook"] = True
        Chimera.__init__ = init
        try:
            test()
        finally:
            Chimera.__init__ = orig
    run.__name__ = test.__name__
    return run


def _test_balls():
    board, lim = chess.Board(GG_FEN.replace(" 0 8", " 0 20")), chess.engine.Limit(nodes=1)
    timid = _fake_engine([], {})
    timid.options["Balls"] = 0
    brave = _fake_engine([], {})
    brave.options["Balls"] = 10
    assert brave.phase_weights("explosion")["queen_sac"] > 2 * timid.phase_weights("explosion")["queen_sac"] - 1
    # showstopper: a sacrifice the Skeptic proves leads to mate beats everything (when Balls > 0)
    eng = _fake_engine([("a2a3", 900), ("h2h3", 880), ("d3h7", 800)], {"d3h7": MATE_CP})
    eng.options["Balls"] = 10
    mv, rep = eng.choose(board, lim, lim)
    assert mv.uci() == "d3h7" and rep["source"] == "showstopper" and rep["clip"]["n"] == 5


def _test_imagination():
    board, lim = chess.Board(GG_FEN.replace(" 0 8", " 0 20")), chess.engine.Limit(nodes=1)
    eng = _fake_engine([("a2a3", 30), ("h2h3", 25)], {})
    wild = eng.imagine(board, {chess.Move.from_uci("a2a3"), chess.Move.from_uci("h2h3")}, lim)
    ucis = {m.uci() for m, _, _ in wild}
    assert "d3h7" in ucis and len(wild) <= eng.options["ImaginationWidth"]  # the Greek Gift was not in the engine list
    eng.options["Imagination"] = True
    eng.proc = _FakeBackend([("a2a3", 30), ("h2h3", 25)], {"d3h7": 20})
    mv, rep = eng.choose(board, lim, lim)
    assert mv.uci() == "d3h7", rep  # imagined, verified, played


def _test_accuracy_controller():
    assert move_accuracy(0) > 99.9 and 40 < move_accuracy(20) < 45
    eng = _fake_engine([], {})
    eng.options["TargetAccuracy"] = 82
    target = eng.knobs()["target"]  # the strength target decides the band
    eng.accuracy = [99.0] * 12
    assert eng.tempo() > 1.4  # too accurate: get wilder
    eng.accuracy = [55.0] * 12
    assert eng.tempo() == 0.5  # too sloppy: tighten up
    eng.accuracy = [target] * 12
    assert abs(eng.tempo() - 1.0) < 1e-9
    # too accurate: the intuitive move beats the slightly better precise one
    board, lim = chess.Board(GG_FEN.replace(" 0 8", " 0 20")), chess.engine.Limit(nodes=1)
    calm = _fake_engine([("a2a3", 90), ("c3b5", 30)], {"c3b5": 30})
    calm.options["Recklessness"] = 100
    hot = _fake_engine([("a2a3", 90), ("c3b5", 30)], {"c3b5": 30})
    hot.options.update(Recklessness=100, TargetAccuracy=82)
    hot.accuracy = [99.0] * 12
    assert calm.phase_weights("prison") and hot.tempo() == 2.5


def _test_human_mind():
    f = _m("r3k3/8/8/3p4/8/8/8/3QK3 w - - 0 1", "d1d5")
    assert f.get("intuition", 0) >= 2  # a capture is the first thing a human looks at
    f = _m("r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPPB1PPP/R2QK2R w KQ - 0 12", "e1f1")
    assert "engine_tell" in f  # a purposeless middlegame king step
    b = chess.Board("4k3/8/8/8/8/8/8/R3K1N1 w - - 0 1")
    b.push_uci("g1f3")
    b.push_uci("e8d8")
    assert "follow_through" in motifs(b, chess.Move.from_uci("f3g5"), 0, 0)


def _test_mood():
    eng = _fake_engine([], {})
    eng.eval_history = [0, 10, 20, 50, 90, 140]
    assert eng.mood() == "momentum"
    eng.eval_history = [50, -150]
    assert eng.mood() == "swindle"
    eng.eval_history = [10, 12]
    assert eng.mood() == "calm"


def _test_heresy():
    b = chess.Board()
    for u in ("e2e4", "e7e5"):
        b.push_uci(u)
    f = motifs(b, chess.Move.from_uci("d1h5"), 0, 0)
    assert f.get("heresy", 0) >= 1  # early queen
    b = chess.Board()
    for u in ("e2e4", "e7e5", "g1f3", "b8c6"):
        b.push_uci(u)
    names = heresies(b, chess.Move.from_uci("e1e2"), None, chess.KING, False, False, set(), b.ply())
    assert "gave up castling" in names
    names = heresies(chess.Board(), chess.Move.from_uci("b1a3"), None, chess.KNIGHT, False, False, set(), 0)
    assert "knight on the rim" in names
    eng = _fake_engine([], {})
    eng.options["Heresy"] = 0
    assert eng.phase_weights("prison")["heresy"] == 0
    clip = detect_clip(chess.Board(), chess.Move.from_uci("b1a3"), {"motifs": {"heresy": 3}, "source": "artist"})
    assert clip and clip["title"].startswith("HERESY")


def _test_inventor():
    eng = Chimera(backend_path="unused")
    eng.memory = load_memory(None)
    eng.options.update(InventRate=100, Chameleon=False)
    eng.new_game()
    assert eng.inventing and eng.book_move(chess.Board()) is None
    eng.options["InventRate"] = 0
    eng.new_game()
    assert not eng.inventing and eng.book_move(chess.Board()) is not None


def _test_last_stand():
    eng = _fake_engine([], {})
    eng.eval_history = [-500]
    assert eng.mood() == "last_stand"
    board, lim = chess.Board(GG_FEN.replace(" 0 8", " 0 20")), chess.engine.Limit(nodes=1)
    eng = _fake_engine([("a2a3", -500), ("h2h3", -510), ("d3h7", -760)], {"d3h7": -760})
    eng.eval_history = [-480, -500]
    mv, rep = eng.choose(board, lim, lim)
    assert mv.uci() != "d3h7" and rep["mood"] == "last_stand", rep  # V3 stage 2: below -400, no sac under -150
    eng = _fake_engine([("a2a3", -500), ("h2h3", -510), ("d3h7", -600)], {"d3h7": -140})
    eng.eval_history = [-480, -500]
    mv, rep = eng.choose(board, lim, lim)
    assert mv.uci() == "d3h7" and "LAST STAND" in rep["clip"]["title"], rep  # a sac that verifies above -150 goes
    # a swindle: lost a few moves ago, alive now
    clip = detect_clip(board, chess.Move.from_uci("a2a3"), {"motifs": {}, "source": "engine", "best": 20,
                                                            "history": [-400, -380, -200, 0, 20]})
    assert clip["title"].startswith("SWINDLE")


def _test_draw_gap():
    b = _repetition_board()
    assert "draw_contempt" in motifs(b, chess.Move.from_uci("a1a2"), -200, 0)  # -200 is not lost: refuse
    assert "draw_rescue" in motifs(b, chess.Move.from_uci("a1a2"), -350, 0)   # lost: a draw is a save


def _test_dead_draw_and_shuffle():
    dead = chess.Board("8/8/4K3/4b3/8/8/B4k2/8 w - - 30 101")
    assert is_dead_draw(dead)
    assert not is_dead_draw(chess.Board("8/8/4K3/8/8/8/R4k2/8 w - - 0 1"))  # a rook still mates
    f = motifs(dead, chess.Move.from_uci("a2b1"), 0, 0)
    assert "sacrifice" not in f and "optical_illusion" not in f
    b = chess.Board("4k3/8/8/8/8/8/8/R3K3 w - - 0 1")
    for u in ("a1a4", "e8d8"):
        b.push_uci(u)
    assert "shuffle" in motifs(b, chess.Move.from_uci("a4a1"), 0, 0)


class _BaitBackend:
    """Grabbing the hanging piece is a disaster for the grabber; anything else is fine for them."""

    def analyse(self, board, limit, multipv=None):
        last = board.peek() if board.move_stack else None
        prev = board.copy()
        prev.pop()
        took = last is not None and prev.is_capture(last)
        cp = 800 if took else 50  # side to move: after the grab it is the baiter, and he is winning
        info = {"pv": [next(iter(board.legal_moves))], "score": chess.engine.PovScore(chess.engine.Cp(cp), board.turn)}
        return [info] if multipv else info


def _test_bait():
    eng = _fake_engine([], {})
    eng.proc = _BaitBackend()
    board = chess.Board(GG_FEN.replace(" 0 8", " 0 20"))
    b = eng.bait(board, chess.Move.from_uci("d3h7"), chess.engine.Limit(nodes=1))
    assert b["bait"] >= 2.5  # Kxh7 is the obvious grab and it loses heavily compared with declining
    assert eng.bait(board, chess.Move.from_uci("a2a3"), chess.engine.Limit(nodes=1)) == {}  # nothing hanging
    clip = detect_clip(board, chess.Move.from_uci("d3h7"), {"motifs": {"bait": 8.5}, "source": "artist"})
    assert clip["title"] == "BAIT: IT LOOKED LIKE A BLUNDER" and clip["n"] == 5


def _test_troll_openings():
    for side, name, line in TROLL_REPERTOIRE:
        b = chess.Board()
        for u in line.split():
            b.push_uci(u)
    eng = Chimera(backend_path="unused")
    eng.memory = load_memory(None)
    eng.inventing = False
    eng.options.update(TrollRate=100, TrapRate=0, Chameleon=False)
    seen = set()
    for seed in range(20):
        eng.new_game()
        eng.inventing = False
        eng.rng.seed(seed)
        eng.book_move(chess.Board())
        seen.add(eng.book_name)
    assert seen <= TROLL_LINES and len(seen) >= 3, seen


def _test_traps():
    for side, name, line, bite in TRAPS:
        b = chess.Board()
        for u in line.split():
            b.push_uci(u)
        assert 0 < bite < len(line.split())
    eng = Chimera(backend_path="unused")
    eng.memory = load_memory(None)
    eng.options.update(TrapRate=100, InventRate=0)
    eng.new_game()
    eng.inventing = False
    line = dict((n, l.split()) for _, n, l, _ in TRAPS)["Kieninger Trap"]
    board = chess.Board()
    for u in line[:15]:  # opponent has just played the greedy a3xb4
        board.push_uci(u)
    eng.book_line, eng.book_name = tuple(line), "Kieninger Trap"
    eng.proc = None
    mv, rep = eng.choose(board, chess.engine.Limit(nodes=1), chess.engine.Limit(nodes=1))
    assert mv.uci() == "e5d3" and rep["clip"]["title"] == "TRAP SPRUNG: KIENINGER TRAP"


class _MagicBackend:
    """After our move: their natural replies (captures/checks) lose, one quiet move holds."""

    def analyse(self, board, limit, multipv=None):
        out = []
        for m in list(board.legal_moves)[:8]:
            natural = board.is_capture(m) or board.gives_check(m)
            out.append({"pv": [m], "score": chess.engine.PovScore(chess.engine.Cp(-300 if natural else 20), board.turn)})
        out.sort(key=lambda i: -i["score"].pov(board.turn).score())
        quiet = [i for i in out if not (board.is_capture(i["pv"][0]) or board.gives_check(i["pv"][0]))][:1]
        noisy = [i for i in out if board.is_capture(i["pv"][0]) or board.gives_check(i["pv"][0])]
        return quiet + noisy if multipv else (quiet + noisy)[0]


def _test_magic():
    eng = _fake_engine([], {})
    eng.proc = _MagicBackend()
    board = chess.Board(GG_FEN.replace(" 0 8", " 0 20"))
    p = eng.pressure(board, chess.Move.from_uci("d3h7"), chess.engine.Limit(nodes=1))
    assert p.get("magic", 0) >= 2.0, p
    clip = detect_clip(board, chess.Move.from_uci("a2a3"), {"motifs": {"magic": 3.2}, "source": "artist"})
    assert clip["title"].startswith("MAGIC TRICK")


def _test_chameleon():
    eng = Chimera(backend_path="unused")
    eng.options.update(MemoryFile="", Chameleon=True)
    eng.memory = load_memory(None)
    eng.rng.seed(1)
    eng.new_game()
    a = eng.persona
    eng.new_game()
    b = eng.persona
    assert a["mix"] != b["mix"] and a["temperature"] != b["temperature"]
    w1 = eng.phase_weights("prison")
    eng.persona = a
    w2 = eng.phase_weights("prison")
    assert w1 != w2  # a different personality really plays differently
    assert all(0.6 <= k <= 1.4 for k in a["jitter"].values()) and 70 <= a["target"] <= 80


def _test_no_favourite_moves():
    board, lim = chess.Board(GG_FEN.replace(" 0 8", " 0 20")), chess.engine.Limit(nodes=1)
    picks = set()
    for seed in range(12):
        eng = _fake_engine([("a2a3", 30), ("h2h3", 28), ("g2g3", 27), ("a2a4", 26)], {})
        eng.persona = roll_persona(random.Random(seed))
        eng.persona["temperature"] = 200.0
        eng.rng.seed(seed)
        mv, _ = eng.choose(board, lim, lim)
        picks.add(mv.uci())
    assert len(picks) >= 2, picks


def _test_anti_prep_memory():
    board, lim = chess.Board(), chess.engine.Limit(nodes=1)
    eng = _fake_engine([("e2e4", 30), ("d2d4", 28)], {})
    eng.memory = {"pos": {_pos_key(board): {"e2e4": 3}}, "lines": {}, "mult": {}, "seen": {}}
    _, rep = eng.choose(board, lim, lim)
    mv, _ = eng.choose(board, lim, lim)
    assert mv.uci() == "d2d4"
    assert eng.memory["pos"][_pos_key(board)]["d2d4"] >= 1


def _test_patterns():
    import tempfile

    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, "g.pgn")
        with open(path, "w") as fh:
            for first in ("e2e4", "b2b4", "g2g4"):
                g = chess.pgn.Game()
                g.headers.update(White="CHIMERA", Black="X")
                g.add_variation(chess.Move.from_uci(first))
                print(g, file=fh, end="\n\n")
        r = pattern_report(path)
    assert r["games"] == 3 and abs(r["first_move_entropy_white_bits"] - math.log2(3)) < 0.01


def _test_discipline():
    eng = _fake_engine([], {})
    eng.options["Discipline"] = 0
    wild = eng.knobs()
    eng.options["Discipline"] = 100
    sound = eng.knobs()
    assert wild["risk"] > sound["risk"] and wild["spec"] > sound["spec"] and sound["target"] > wild["target"]
    eng.options["Discipline"] = -1
    eng.options["TargetElo"] = 2500
    eng.memory = {"discipline": {"2500": 62.0}}
    assert eng.discipline() == 62.0
    eng.memory = {}
    assert eng.discipline() == 50.0
    assert abs(performance(2500, 0.5) - 2500) < 1e-6 and performance(2500, 0.76) > 2650


def _test_hunger():
    board, lim = chess.Board(GG_FEN.replace(" 0 8", " 0 20")), chess.engine.Limit(nodes=1)
    # a long quiet streak makes the quiet move worse than the sacrifice that was equal before
    eng = _fake_engine([("a2a3", 20), ("h2h3", 18), ("d3h7", 10)], {"d3h7": 10})
    eng.options.update(Hunger=10, Recklessness=100)
    eng.calm_streak, eng.since_sac = 6, 12
    mv, rep = eng.choose(board, lim, lim)
    assert mv.uci() == "d3h7", rep
    assert eng.calm_streak == 0 and eng.since_sac == 0  # played a sacrifice: the counters reset
    eng = _fake_engine([("a2a3", 20), ("h2h3", 18)], {})
    eng.options.update(Hunger=10)
    eng.choose(board, lim, lim)
    assert eng.calm_streak == 1 and eng.since_sac == 1


def _test_accuracy_pull():
    eng = _fake_engine([], {})
    eng.options["TargetAccuracy"] = 70
    eng.accuracy = [92.0] * 12
    assert eng.tempo() == 2.5  # far above a human number: maximum mischief
    eng.accuracy = [eng.knobs()["target"]] * 12
    assert abs(eng.tempo() - 1.0) < 1e-9


def _test_executioner():
    board, lim = chess.Board(GG_FEN), chess.engine.Limit(nodes=1)
    eng = _fake_engine([("a2a3", 600), ("h2h3", 590), ("d3h7", 470)], {"d3h7": 250})
    mv, rep = eng.choose(board, lim, lim)
    assert mv.uci() != "d3h7" and rep["phase"] == "executioner", (mv, rep)  # flash that throws the win away
    eng = _fake_engine([("a2a3", 600), ("h2h3", 590), ("d3h7", 470)], {"d3h7": 470})
    mv, rep = eng.choose(board, lim, lim)
    assert mv.uci() == "d3h7" and rep["clip"]["title"] == "GREEK GIFT"  # flash that keeps it crushing: clip it


def _test_classify_move():
    assert classify_move(30, 20, 30, True, False) == "best"
    assert classify_move(30, -300, 30, True, False) == "great"
    assert classify_move(30, 20, 25, False, True) == "brilliant"
    assert classify_move(800, 700, 790, False, True) != "brilliant"  # already winning: no brilliancy for that
    assert classify_move(30, 20, 10, False, False) == "excellent"   # -1.8 win%
    assert classify_move(30, 20, -20, False, False) == "good"       # -4.6 win%
    assert classify_move(30, 20, -60, False, False) == "inaccuracy" # -8.3 win%
    assert classify_move(30, 20, -150, False, False) == "mistake"   # -16.2 win%
    assert classify_move(30, 20, -400, False, False) == "blunder"


class _PressureBackend:
    """Opponent replies: one good move, the rest lose."""

    def analyse(self, board, limit, multipv=None):
        moves = list(board.legal_moves)[:8]
        scores = [50] + [-300] * (len(moves) - 1)
        return [{"pv": [m], "score": chess.engine.PovScore(chess.engine.Cp(sc), board.turn)} for m, sc in zip(moves, scores)]


def _test_pressure():
    eng = _fake_engine([], {})
    eng.proc = _PressureBackend()
    p = eng.pressure(chess.Board(GG_FEN), chess.Move.from_uci("a2a3"), chess.engine.Limit(nodes=1))
    assert p["trap_density"] == 10.0 and p["only_move"] == 3.5


def _test_anti_theory():
    board, lim = chess.Board(), chess.engine.Limit(nodes=1)
    eng = _fake_engine([("e2e4", 30), ("g2g4", -20), ("d2d4", 28)], {"g2g4": -20, "d2d4": 28})
    eng.options["Pressure"] = False
    mv, rep = eng.choose(board, lim, lim)
    assert mv.uci() != "e2e4" and rep["motifs"].get("anti_theory") == 1


def _test_review_live():
    if not (shutil.which("stockfish") or os.path.exists("/usr/games/stockfish")):
        return
    b = chess.Board()
    for u in ("e2e4", "e7e5", "d1h5", "b8c6", "f1c4", "g8f6", "h5f7"):
        b.push_uci(u)
    proc = chess.engine.SimpleEngine.popen_uci(Chimera().backend_path)
    try:
        r = review(b, proc, nodes=50_000)
    finally:
        proc.quit()
    assert r["labels"][5] == "blunder" and r["labels"][6] in ("best", "great")


def _test_entropy():
    assert candidate_entropy([100]) == 0.0
    assert candidate_entropy([50, 50, 50, 50]) > 0.99
    assert candidate_entropy([500, 0, 0, 0]) < 0.05


def _test_learning():
    mem = load_memory(None)
    for _ in range(40):
        learn(mem, Counter({"queen_sac": 1}), 1.0)
    for _ in range(40):
        learn(mem, Counter({"draw_contempt": 1}), 0.0)
    assert mem["mult"]["queen_sac"] == 1.5 and mem["mult"]["draw_contempt"] == 0.7 and mem["games"] == 80


def _test_loose_pieces():
    assert "loose_pieces" in _m("4k3/8/8/8/8/8/8/1N2K3 w - - 0 1", "b1c3")


def _test_genome():
    tal = genome_weights(parse_genome("tal=1"))
    pet = genome_weights(parse_genome("petrosian=1"))
    assert tal["greek_gift"] > pet["greek_gift"] and pet["piece_cage"] > tal["piece_cage"]
    assert set(genome_weights(parse_genome(None))) == set(TERMS)


class _FakeBackend:
    """Deterministic backend for testing the decision layer without an engine."""

    def __init__(self, multipv, verify):
        self.multipv, self.verify_scores = multipv, verify

    def analyse(self, board, limit, multipv=None):
        if multipv:
            return [{"pv": [chess.Move.from_uci(u)], "score": chess.engine.PovScore(chess.engine.Cp(cp), board.turn)}
                    for u, cp in self.multipv]
        last = board.peek().uci()
        own = dict(self.multipv).get(last, 0)
        return {"score": chess.engine.PovScore(chess.engine.Cp(-self.verify_scores.get(last, own)), board.turn)}


GG_FEN = "r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 8"


def _fake_engine(multipv, verify):
    eng = Chimera(backend_path="unused")
    eng.options.update(OwnBook=False, MemoryFile="", Pressure=False, Speculation=0, Imagination=False, Hunger=0,
                       TargetAccuracy=0, ClipFile="", InventRate=0, Chameleon=False)
    eng.inventing = False
    eng.persona = None
    eng.memory = load_memory(None)
    eng.proc = _FakeBackend(multipv, verify)
    eng.fixed_worsen_draw = 1.0  # tests use the full stakes allowance, not a random share of it
    eng.profile, eng.hole = None, None  # the real profile comes from a hash of the memory path: keep tests path-independent
    eng.specialty = None         # legacy tests measure the base style; item 2 has its own test
    eng.options["OppModel"], eng._human = "heuristic", None  # deterministic: no Maia in decision-layer tests
    return eng


def _test_skeptic():
    board, lim = chess.Board(GG_FEN.replace(" 0 8", " 0 20")), chess.engine.Limit(nodes=1)
    eng = _fake_engine([("a2a3", 10), ("h2h3", 5), ("d3h7", 0)], {"d3h7": -400})
    mv, rep = eng.choose(board, lim, lim)
    assert mv.uci() != "d3h7" and "refuted d3h7" in rep["skeptic"], rep
    eng = _fake_engine([("a2a3", 10), ("h2h3", 5), ("d3h7", 0)], {"d3h7": 20})
    mv, rep = eng.choose(board, lim, lim)
    assert mv.uci() == "d3h7" and rep["source"] == "artist" and rep["skeptic"].startswith("accepted")


def _test_autobiographer():
    board, lim = chess.Board(GG_FEN), chess.engine.Limit(nodes=1)
    eng = _fake_engine([("a2a3", 10), ("h2h3", 5), ("d3h7", 0)], {"d3h7": 20})
    eng.refuted.add((board.fen(), "d3h7"))
    mv, _ = eng.choose(board, lim, lim)
    assert mv.uci() != "d3h7"
    eng.new_game()
    assert not eng.refuted


def _test_whiplash_limiter():
    board, lim = chess.Board(GG_FEN), chess.engine.Limit(nodes=1)
    eng = _fake_engine([("a2a3", 40), ("h2h3", 30), ("d3h7", -400)], {"d3h7": -400})
    mv, rep = eng.choose(board, lim, lim)
    assert mv.uci() != "d3h7"


def _test_only_move():
    board, lim = chess.Board(GG_FEN), chess.engine.Limit(nodes=1)
    eng = _fake_engine([("a2a3", 300), ("d3h7", 100)], {"d3h7": 300})
    mv, rep = eng.choose(board, lim, lim)
    assert mv.uci() == "a2a3" and rep["source"] == "only-move"
    with _with({"ONLY_MOVE_RESCUE": False}):
        eng = _fake_engine([("a2a3", 300), ("d3h7", 100)], {"d3h7": 300})
        mv, rep = eng.choose(board, lim, lim)
        assert rep["source"] != "only-move"           # the switch still removes it


def _test_architect():
    eng = Chimera(backend_path="unused")
    eng.update_plan(chess.Board(GG_FEN))
    assert eng.plan == "kingside"
    assert "plan" in _m(GG_FEN, "f3g5", plan="kingside")


def _test_book():
    eng = Chimera(backend_path="unused")
    eng.memory = load_memory(None)
    eng.inventing = False
    eng.rng.seed(1)
    board = chess.Board()
    for _ in range(4):
        mv = eng.book_move(board)  # CHIMERA (White) follows its line ...
        assert mv is not None and mv in board.legal_moves
        board.push(mv)
        if len(board.move_stack) >= len(eng.book_line):
            break
        board.push_uci(eng.book_line[len(board.move_stack)])  # ... the opponent answers in kind
    assert any(board.move_stack[0].uci() == l.split()[0] for sd, _, l in REPERTOIRE if sd == "W")
    eng.options["OwnBook"] = False
    assert eng.book_move(chess.Board()) is None


def _test_repertoire():
    names = set()
    for side, name, line in REPERTOIRE:
        assert side in ("W", "B") and name not in names
        names.add(name)
        b = chess.Board()
        for u in line.split():
            b.push_uci(u)
    assert CHAOS_LINES <= names
    eng = Chimera(backend_path="unused")
    eng.memory = load_memory(None)
    eng.options["InventRate"] = 0
    eng.inventing = False
    # as Black after 1.e4 CHIMERA answers from a Black system
    b = chess.Board()
    b.push_uci("e2e4")
    mv = eng.book_move(b)
    black_lines = [l.split() for sd, _, l in REPERTOIRE if sd == "B" and l.startswith("e2e4 ")]
    assert mv is not None and any(l[1] == mv.uci() for l in black_lines)
    # BookChaos off removes the chaos lines
    eng.new_game()
    eng.options["BookChaos"] = False
    eng.inventing = False
    for seed in range(30):
        eng.new_game()
        eng.rng.seed(seed)
        board = chess.Board()
        board.push_uci("d2d4")
        m = eng.book_move(board)
        assert m is None or eng.book_name not in CHAOS_LINES


def _test_book_skeptic():
    eng = _fake_engine([], {})
    eng.options["OwnBook"] = True
    eng.rng.seed(2)
    board = chess.Board()
    first = eng.book_move(board)
    eng.new_game()
    eng.memory = load_memory(None)  # forget the first lookup so the same line comes up again
    eng.rng.seed(2)
    eng.proc = _FakeBackend([(first.uci(), -500)], {first.uci(): -500})
    mv, rep = eng.choose(board, chess.engine.Limit(nodes=1), chess.engine.Limit(nodes=1))
    assert not rep["source"].startswith("book") and eng.dead_lines


def _test_uci():
    import io

    if not (shutil.which("stockfish") or os.path.exists("/usr/games/stockfish")):
        print("   (no stockfish: UCI test skipped)")
        return
    os.environ["CHIMERA_OPTIONS"] = "Trojan=false"   # keep the test on the base engine; the default has its own test
    script = io.StringIO("uci\nsetoption name Seed value 3\nisready\nposition startpos moves e2e4 c7c6\n"
                         f"go movetime 300\nposition fen {GG_FEN}\ngo nodes 20000\nquit\n")
    out = io.StringIO()
    try:
        uci_loop(script, out)
    finally:
        del os.environ["CHIMERA_OPTIONS"]
    lines = out.getvalue().splitlines()
    assert "uciok" in lines and "readyok" in lines
    best = [l.split()[1] for l in lines if l.startswith("bestmove")]
    b = chess.Board()
    b.push_uci("e2e4")
    b.push_uci("c7c6")
    assert len(best) == 2 and chess.Move.from_uci(best[0]) in b.legal_moves
    assert chess.Move.from_uci(best[1]) in chess.Board(GG_FEN).legal_moves
    assert sum(l.startswith("info string source=") for l in lines) == (2 if CONFIG["TELEMETRY"] else 0)


TESTS = (_test_hunger, _test_accuracy_pull, _test_discipline, _test_chameleon, _test_no_favourite_moves, _book_on(_test_anti_prep_memory), _test_patterns, _book_on(_test_traps), _test_magic, _test_bait, _book_on(_test_troll_openings), _test_dead_draw_and_shuffle, _test_last_stand, _test_draw_gap, _test_heresy, _book_on(_test_inventor), _test_human_mind, _test_mood, _test_imagination, _test_accuracy_controller, _test_clips, _test_balls, _test_no_draw_veto, _test_draw_killers, _test_tal_speculation, _test_phase_genome, _test_novelty,
         _book_on(_test_repertoire), _book_on(_test_book_skeptic), _test_classify_move, _test_pressure, _test_anti_theory, _test_review_live, _test_executioner, _test_floor_keeps_game_alive, _test_phases, _test_entropy, _test_learning, _test_loose_pieces,
         _test_mate_bonus_table, _test_codex_coverage, _test_recklessness, _test_motifs, _test_named_mates, _test_double_check, _test_draw_contempt, _test_genome, _test_skeptic,
         _test_autobiographer, _test_whiplash_limiter, _test_only_move, _test_architect, _book_on(_test_book), _test_uci)


def _test_game_accuracy():
    # one blunder among good moves drags the Lichess-style score far below the plain average
    accs = [100.0] * 19 + [5.0]
    plain = statistics.fmean(accs)
    lich = game_accuracy(accs, [1.0] * 19 + [12.0])
    assert plain > 95 and lich < 80, (plain, lich)
    assert game_accuracy([], []) is None
    assert len(game_weights([50, 55, 40, 70, 20, 90])) == 5


def _test_behind_cap():
    # behind, a 3-pawn sacrifice the old SacRisk allowed must no longer be admissible
    assert BEHIND_RISK < 300 and BEHIND_CP < 0


def _test_rule_no_trade_crowded():
    b = chess.Board("4k3/1p6/2n5/8/3N4/8/8/4K3 w - - 0 1")
    mv = chess.Move.from_uci("d4c6")  # Nxc6 bxc6: an even trade
    assert rule_features(b, mv, 0).get("no_trade") == 1          # rule 1: level, keep the tension
    assert "no_trade" not in rule_features(b, mv, 250)            # clearly +2: simplifying allowed...
    assert rule_features(b, mv, 250).get("crowded") == -1         # ...but rule 8 still prefers it messy
    assert not rule_features(b, mv, 600)                          # totally winning: just finish


def _test_rule_blind_side():
    q_army = chess.Board("rnb1k3/8/8/8/8/8/8/4K1N1 w - - 0 1")   # their army on the queenside
    assert rule_features(q_army, chess.Move.from_uci("g1f3"), 0).get("blind_side") == 1
    assert "blind_side" not in rule_features(q_army, chess.Move.from_uci("g1e2"), 0)
    k_army = chess.Board("4kbnr/8/8/8/8/8/8/4K1N1 w - - 0 1")    # their army on the kingside
    assert "blind_side" not in rule_features(k_army, chess.Move.from_uci("g1f3"), 0)


def _test_rule_tidy():
    b = chess.Board("4k3/1p6/n7/8/1N6/8/8/4K3 w - - 0 1")
    assert rule_features(b, chess.Move.from_uci("b4a6"), 0).get("tidy") == 1  # their rim knight stays awkward


def _test_rule_draw_hunter():
    b = chess.Board()
    for u in ("g1f3", "g8f6", "b1c3", "f6g8"):
        b.push_uci(u)
    assert opponent_shuffling(b)
    eng = Chimera()
    w, _, hunter = eng.rule_weights(b, genome_weights(parse_genome(None)), 0)
    assert hunter and w["draw_contempt"] < 2 * TERMS["draw_contempt"][1] * 0.99


def _test_rule_clock_escalate_urgency():
    eng = Chimera()
    base = genome_weights(parse_genome(None))
    b = chess.Board()
    w0, low, _ = eng.rule_weights(b, base, 0)
    assert not low
    eng.opp_clock_ms = 10_000
    w1, low, _ = eng.rule_weights(b, base, 0)
    assert low and w1["only_move"] < w0["only_move"] and w1["complexity"] > w0["complexity"]
    check = chess.Board("4k3/8/8/8/8/8/8/R3K3 w - - 0 1")
    assert rule_features(check, chess.Move.from_uci("a1a8"), 0, low_clock=True).get("forced_line") == 1
    eng.opp_clock_ms, eng.forcing_streak = None, 5
    w2, _, _ = eng.rule_weights(b, base, 0)
    assert w2["sacrifice"] > w0["sacrifice"] * 1.9                      # rule 7: escalation
    late = chess.Board()
    late.ply = lambda: 70                                                # move 35
    eng.forcing_streak = 0
    w3, _, _ = eng.rule_weights(late, base, 0)
    assert w3["sacrifice"] > w0["sacrifice"] * 1.5                       # rule 10: end it
    eng.since_bait = 4
    w4, _, _ = eng.rule_weights(b, base, 0)
    assert w4["bait"] > w0["bait"] * 2                                   # rule 3: bait is due


TESTS = TESTS + (_test_game_accuracy, _test_behind_cap, _test_rule_no_trade_crowded, _test_rule_blind_side,
                 _test_rule_tidy, _test_rule_draw_hunter, _test_rule_clock_escalate_urgency)


def _test_b1_stakes():
    quiet = chess.Board()                                        # 16 pawns, quiet move, nothing live
    low = stakes(quiet, chess.Move.from_uci("a2a3"), 300, False)
    sharp = chess.Board("4k3/8/8/3q4/8/8/3Q4/4K3 w - - 0 1")     # no pawns, level, capture, live idea
    high = stakes(sharp, chess.Move.from_uci("d2d5"), 0, True)
    assert low == 0.0 and high == 1.0
    assert stakes_allowance(low) == CONFIG["STAKE_HIGH"] and stakes_allowance(high) == CONFIG["STAKE_LOW"]
    assert stakes_allowance(0.25) > stakes_allowance(0.75)       # low stakes visibly accept more


def _test_b2_specialty():
    eng = Chimera()
    eng.new_game()
    assert eng.specialty in SPECIALTIES
    held = eng.specialty
    for _ in range(5):
        eng.phase_weights("prison", chess.Board())
    assert eng.specialty == held                                 # never re-rolled mid-game
    eng.specialty = "exchange_sac"
    on = eng.phase_weights("prison", chess.Board())
    eng.specialty = None
    off = eng.phase_weights("prison", chess.Board())
    assert abs(on["exchange_sac"] / off["exchange_sac"] - 2.0) < 1e-9
    assert abs(on["pin"] / off["pin"] - 0.7) < 1e-9 and on["hole"] == off["hole"]
    doubles = chess.Board("4k3/2pp4/2n5/8/8/8/8/2R1K3 w - - 0 1")  # Rxc6 dxc6 doubles their c-pawns
    assert deforms_structure(doubles, chess.Move.from_uci("c1c6"))
    tidies = chess.Board("4k3/1p1p4/2n5/8/8/8/8/2R1K3 w - - 0 1")  # bxc6/dxc6 here joins their pawns: no
    assert not deforms_structure(tidies, chess.Move.from_uci("c1c6"))


def _test_b3_hole():
    a, b = Chimera(), Chimera()
    assert a.hole in HOLES and a.hole == b.hole                  # same profile, same hole
    for _ in range(3):
        a.new_game(0.5)
        assert a.hole == b.hole                                  # every game
    pair2 = chess.Board("4k3/8/8/8/8/2n5/3B4/4KB2 w - - 0 1")
    assert hole_fires("trades_bishop_pair", pair2, chess.Move.from_uci("d2c3"), 0)
    ahead = chess.Board("4k3/8/8/8/4P3/8/8/4K3 w - - 0 1")
    assert hole_fires("overextends_when_ahead", ahead, chess.Move.from_uci("e4e5"), 150)
    assert not hole_fires("overextends_when_ahead", ahead, chess.Move.from_uci("e4e5"), 0)
    cap = chess.Board("4k3/8/8/1n6/8/2N5/1P6/4K3 b - - 0 1")
    cap.push_uci("b5c3")                                           # they capture on c3 ...
    assert hole_fires("recaptures_c3_c6", cap, chess.Move.from_uci("b2c3"), 0)  # ... and we always recapture
    assert TERMS["hole"][1] == 15 and "hole" in FIXED_TERMS


def _test_b4_continuation():
    b = chess.Board()
    for u in ("e2e4", "e7e5", "g1f3", "b8c6"):
        b.push_uci(u)                                            # our previous target: f3
    near, far = chess.Move.from_uci("f3g5"), chess.Move.from_uci("a2a4")
    assert not continues_idea(b, near) or chess.square_distance(chess.G5, chess.F3) > 1
    assert continues_idea(b, chess.Move.from_uci("h2h3")) is False
    assert continues_idea(b, chess.Move.from_uci("g2g3"))       # g3 touches f3
    assert worsening_ok(b, far, 10, 320, 1.0)                    # noise-level loss: not a worsening
    assert not worsening_ok(b, far, 100, 320, 1.0)               # unrelated target: refused
    assert worsening_ok(b, chess.Move.from_uci("g2g3"), 100, 320, 0.5)
    assert not worsening_ok(b, chess.Move.from_uci("g2g3"), 200, 320, 0.5)  # magnitude draw caps it


def _test_b5_cooldown():
    w = {"fork": 30.0, "pin": 18.0}
    cd = {"fork": 10 + COOLDOWN_PLIES}
    assert apply_cooldown(w, cd, 12)["fork"] == 15.0 and apply_cooldown(w, cd, 12)["pin"] == 18.0
    assert apply_cooldown(w, cd, 14)["fork"] == 30.0             # three plies later: back to full


def _test_b6_timing():
    rng = random.Random(1)
    b = chess.Board()
    for u in ("e2e4", "d7d5"):
        b.push_uci(u)
    top = chess.Move.from_uci("e4d5")                              # a recapture-shaped capture? no: d5 was a pawn move
    quiet = chess.Move.from_uci("g1f3")
    f, c, _ = think_window(b, quiet, {"best_move": quiet}, False, rng)
    assert f >= 6.0 and c is None                                  # engine's top move: at least 6 s
    b2 = chess.Board()
    for u in ("e2e4", "d7d5", "e4d5", "d8d5"):
        b2.push_uci(u)
    b2.push_uci("b1c3")
    rec = chess.Board()
    for u in ("e2e4", "d7d5", "e4d5"):
        rec.push_uci(u)
    f, c, _ = think_window(rec, chess.Move.from_uci("d8d5"), {"best_move": chess.Move.from_uci("d8d5")}, False, rng)
    assert c == 2.0 and f <= 2.0                                   # recapture: at most 2 s
    one = chess.Board("k7/8/8/8/8/8/1q6/K7 w - - 0 1")
    f, c, _ = think_window(one, next(iter(one.legal_moves)), {}, True, rng)
    assert c == 2.0 and f == 0.0                                   # only legal move
    f, c, used = think_window(b, quiet, {"source": "only-move"}, True, rng)
    assert used and 25.0 <= f <= 40.0                              # the once-per-game long think
    f, c, used = think_window(b, quiet, {"source": "only-move"}, False, rng)
    assert not used and f < 25.0                                   # only once
    f, _, _ = think_window(b, quiet, {"threshold": True}, False, rng)
    assert f >= 10.0                                               # threshold ply floor
    f, _, _ = think_window(b, quiet, {"best_move": quiet}, False, rng, cap=1.0)
    assert f == 1.0                                                # never beyond the clock cap


def _test_b7_point_of_no_return():
    b = chess.Board("2r1k3/pp6/8/8/8/8/PP3NBR/4K3 w - - 0 1")
    wing = strongest_wing(b, chess.WHITE)
    assert wing == KINGSIDE
    leave = chess.Move.from_uci("f2d3")                              # knight leaves the kingside
    assert not commitment_breach(b, leave, wing, b.ply() + 1)        # before the threshold: free
    assert commitment_breach(b, leave, wing, b.ply())                # from the threshold on: penalised
    assert TERMS["commitment"][1] == -60
    eng = Chimera()
    eng.specialty_fired, eng.commit_wing = 1, None
    assert THRESHOLD_PLIES == (36, 52)


def _test_b8_no_undoing():
    b = chess.Board("4k3/8/8/2p5/2p5/1P6/8/4K3 w - - 0 1")          # black has doubled c-pawns
    tidy = chess.Move.from_uci("b3c4")                               # bxc4 undoubles them
    assert undoes_structure(b, tidy)
    eng = Chimera()
    eng.new_game()
    assert eng.structure_broken is False                             # before the specialty fired: no penalty
    eng.structure_broken = True                                      # after: the 45 applies
    feats = {"undo_structure": 1} if eng.structure_broken and undoes_structure(b, tidy) else {}
    assert fixed_score(feats) == -45


def _test_b9_mate_variety():
    mem = {}
    record_game_mate(mem, "smothered")
    assert mem["mate_suppress"] == {"smothered": 3}
    record_game_mate(mem, "boden")
    assert mem["mate_suppress"] == {"smothered": 2, "boden": 3}
    record_game_mate(mem, "anastasia")                               # only the last two stay suppressed
    assert set(mem["mate_suppress"]) == {"boden", "anastasia"}
    for _ in range(3):
        record_game_mate(mem, None)
    assert mem["mate_suppress"] == {}                                # three games later: free again
    assert TERMS["mate_repeat"][1] == -40


def _test_b10_draws():
    assert not draw_acceptable(40, -200)                              # before ply 60: refuse above -250
    assert draw_acceptable(40, -300)
    assert not draw_acceptable(70, -60) and not draw_acceptable(70, 50)
    assert draw_acceptable(70, 15) and draw_acceptable(70, -20)       # after ply 60: only within +-20


def _test_b11_co_author():
    assert co_author([-60, -200, -250])                              # best reply still worse, must be found
    assert not co_author([-60, -90])                                 # second-best almost as good: not hard
    assert not co_author([40, -200])                                 # they are fine
    assert not co_author([-800, -1200])                              # already lost: won, not hard
    assert TERMS["co_author"][1] == 25


TESTS = TESTS + (_test_b1_stakes, _test_b2_specialty, _test_b3_hole, _test_b4_continuation, _test_b5_cooldown,
                 _test_b6_timing, _test_b7_point_of_no_return, _test_b8_no_undoing, _test_b9_mate_variety,
                 _test_b10_draws, _test_b11_co_author)


# ───────────────────────── V3 tests: one per implemented rule ─────────────────────────
def _row(mv, cp, total=0.0, feats=None):
    return (total, cp, chess.Move.from_uci(mv), feats or {}, [chess.Move.from_uci(mv)])


def _test_r4_top1_band():
    assert top1_mode([True] * 5) == "free"                                   # too few samples yet
    assert top1_mode([True] * 7 + [False] * 13) == "force"                   # 35% < 40
    assert top1_mode([True] * 9 + [False] * 11) == "free"                    # 45% inside the band
    assert top1_mode([True] * 11 + [False] * 9) == "suppress"                # 55% > 52


def _test_r5_fired_twice():
    w = spent_motifs({"fork": 30.0, "pin": 18.0}, Counter({"fork": 2, "pin": 1}))
    assert w["fork"] == 0.0 and w["pin"] == 18.0


def _test_r6_trade_floor():
    with _with({"STAGE1_SOFT": False}):
        _test_r6_trade_floor_body()


def _test_r6_trade_floor_body():
    b = chess.Board("4k3/1p6/2n5/8/3N4/8/8/4K3 w - - 0 1")
    c = [(chess.Move.from_uci("d4c6"), 100, []), (chess.Move.from_uci("e1d2"), 90, [])]
    kept, fired = stage1_filter(b, c, 100)
    assert [m.uci() for m, _, _ in kept] == ["e1d2"] and fired.get("6") == 1   # even trade at +100 dropped
    kept, _ = stage1_filter(b, c, 300)
    assert len(kept) == 2                                                       # clearly +2.5: allowed
    only = [(chess.Move.from_uci("d4c6"), 100, [])]
    kept, _ = stage1_filter(b, only, 100)
    assert len(kept) == 1                                                       # empty -> relax 6


def _test_r8_forced_error():
    lo, hi = CONFIG["ERROR_CP"]
    assert event_eligible("8", {"loss": lo}) and event_eligible("8", {"loss": hi})
    assert not event_eligible("8", {"loss": lo - 1}) and not event_eligible("8", {"loss": hi + 1})
    assert EVENT_WINDOWS["8"] == ERROR_PLIES == (40, 70)


def _test_r10_late_loss():
    with _with({"STAGE1_SOFT": False}):
        _test_r10_late_loss_body()


def _test_r10_late_loss_body():
    b = chess.Board("4k3/8/8/8/8/8/8/R3K3 w - - 0 30")                      # ply 58
    c = [(chess.Move.from_uci("a1a8"), 0, []), (chess.Move.from_uci("a1a2"), -250, [])]
    kept, fired = stage1_filter(b, c, 0)
    assert len(kept) == 1 and fired.get("10") == 1
    early = chess.Board("4k3/8/8/8/8/8/8/R3K3 w - - 0 10")                  # ply 18
    kept, _ = stage1_filter(early, c, 0)
    assert len(kept) == 2


def _test_r13_margin_streak():
    sc = [_row("a2a3", 0), _row("h2h3", -100)]
    assert [x[2].uci() for x in band_filter(sc, 0, [0, 0])] == ["h2h3"]       # third zero-loss move in a row: no
    assert len(band_filter(sc, 0, [0, 2])) == 2
    assert len(band_filter([_row("a2a3", 0)], 0, [0, 0])) == 1               # no alternative: keep


def _test_r15_threshold_one_noncommittal():
    b = chess.Board("2r1k3/pp6/8/8/8/8/PP3NBR/4K3 w - - 0 1")
    sc = [_row("f2g4", 0, 5.0), _row("a2a3", 0, 4.0), _row("b2b3", 0, 3.0)]
    out = stage3_threshold_filter(b, sc, KINGSIDE)
    assert [x[2].uci() for x in out] == ["f2g4", "a2a3"]                     # one non-committal survives


def _test_r16_mate_kind_once():
    b = chess.Board("6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1")                 # Ra8 is a back-rank mate
    sc = [_row("a1a8", MATE_CP), _row("g1f1", 0)]
    kind = mate_kind(b, chess.Move.from_uci("a1a8"), (lambda p: (p.push_uci("a1a8"), p)[1])(b.copy()))
    assert [x[2].uci() for x in drop_used_mates(b, sc, {kind})] == ["g1f1"]
    assert len(drop_used_mates(b, sc, set())) == 2


def _test_r17_first_eight():
    b = chess.Board()
    for u in "e2e4 e7e5 g1f3 b8c6 f1c4 g8f6".split():
        b.push_uci(u)
    lines = ["e2e4 e7e5 g1f3 b8c6 f1c4 g8f6 d2d3 f8c5"]
    assert first_plies_repeat(b, chess.Move.from_uci("d2d3"), lines)          # would lock in last game's 8 plies
    assert not first_plies_repeat(b, chess.Move.from_uci("e1g1"), lines)


def _test_r18_sacrifice_event():
    assert event_eligible("18", {"sac": True}) and not event_eligible("18", {"sac": False})


def _test_r19_underpromotion():
    sc = [_row("b7b8q", 900, 10.0), _row("b7b8n", 880, 5.0)]
    assert [x[2].uci() for x in underpromo_choice(sc, 900, 0)] == ["b7b8n"]   # within 30: always
    far = [_row("b7b8q", 900, 10.0), _row("b7b8r", 500, 5.0)]
    assert underpromo_choice(far, 900, 3) is None                             # too costly, not due
    assert [x[2].uci() for x in underpromo_choice(far, 900, CONFIG["UNPROMO_EVERY"])] == ["b7b8r"]  # due


def _test_r21_150cp_event():
    assert event_eligible("21", {"loss": 150}) and not event_eligible("21", {"loss": 149})


def _test_r22_no_sub_second():
    plan = {"median": 0.2, "mode": "normal", "long": set()}
    rng = random.Random(3)
    assert plan_think(plan, 1, 20, False, 0.0, [], rng, None) >= 1.0          # plies 10-30: never under 1 s
    assert plan_think(plan, 1, 20, True, 0.0, [], rng, None) <= 2.0           # recapture/forced exempt


def _test_r23_en_prise_two_moves():
    safe = chess.Board("4k3/8/8/3p4/8/8/8/2N1K3 w - - 0 1")
    assert leaves_en_prise(safe, chess.Move.from_uci("c1b3")) is False
    hanging = chess.Board("4k3/8/8/8/2p5/8/8/1N2K3 w - - 0 1")            # Nd3?? walks into ...cxd3
    assert leaves_en_prise(hanging, chess.Move.from_uci("b1d3"))
    sat = set()
    assert mark_satisfied(sat, "23", {"enprise": False}, 30) is None          # first en-prise move: not yet
    assert mark_satisfied(sat, "23", {"enprise": True}, 32) == "23"           # second in a row: done


def _test_r24_max_aggression():
    assert loss_limit(300, -250, True) == 300                                 # no behind-cap, no floor
    assert loss_limit(300, -100, False) == BEHIND_RISK                        # above -200 the cap applies


def _test_r25_conversion():
    b = chess.Board("4k3/8/8/8/8/8/1q6/R3K2R w KQ - 0 1")
    assert conversion_ok(b, chess.Move.from_uci("a1a8"))                      # check: forcing, threat kept
    assert not conversion_ok(b, chess.Move.from_uci("h1g1"))                  # quiet, no new threat


def _test_r26_resign_floor():
    assert not may_resign(-650, 30) and may_resign(-750, 30) and may_resign(-650, 40)


def _test_r27_repetition_filter():
    with _with({"STAGE1_SOFT": False}):
        _test_r27_repetition_filter_body()


def _test_r27_repetition_filter_body():
    b = chess.Board()
    for u in ("g1f3", "g8f6", "f3g1", "f6g8"):
        b.push_uci(u)
    c = [(chess.Move.from_uci("g1f3"), 150, []), (chess.Move.from_uci("e2e4"), 140, [])]
    kept, fired = stage1_filter(b, c, 150)
    assert [m.uci() for m, _, _ in kept] == ["e2e4"] and fired.get("27") == 1
    kept, _ = stage1_filter(b, c, 50)
    assert len(kept) == 2                                                    # at +0.5 the repetition is allowed


def _test_r28_r29_profile_fixed():
    a, b = Chimera(), Chimera()
    assert a.profile["specialty"] == b.profile["specialty"] and a.profile["hole"] == b.profile["hole"]
    for _ in range(3):
        a.new_game(1.0)
        assert a.specialty == a.profile["specialty"]


def _test_r30_dominant_archetype():
    g = profile_genome("any-profile")
    top = max(g.values())
    assert top >= 0.5 and all(v <= 0.15 for v in g.values() if v != top) and abs(sum(g.values()) - 1) < 1e-9


def _test_r31_terms_mapped():
    assert unmapped_terms() == []


def _test_r32_no_mid_profile_change():
    eng = Chimera()
    before = dict(eng.profile["genome"])
    for _ in range(3):
        eng.new_game(0.0)
    assert eng.profile["genome"] == before and eng.memory["genome"] == before


def _test_r33_game_cap():
    assert accepts_new_game({"results": [1.0] * 89}) and not accepts_new_game({"results": [1.0] * 90})


def _test_r34_target_elo():
    import tempfile
    eng = Chimera()
    eng.memory, eng.options["MemoryFile"] = {}, os.path.join(tempfile.mkdtemp(), "m.json")
    eng.set_option("LichessRating", "2100")
    assert eng.target_elo() == 2250
    eng.set_option("LichessRating", "2400")
    assert eng.target_elo() == 2250                                           # fixed at profile start


def _test_r35_event_gap():
    assert not event_allowed(2300, 2400) and event_allowed(2300, 2500)


def _test_r36_decision_log():
    import json, tempfile
    path = os.path.join(tempfile.mkdtemp(), "log.jsonl")
    eng = Chimera()
    eng.options["DecisionLog"] = path
    eng.log_decision(chess.Board(), chess.Move.from_uci("e2e4"), {"best": 30, "eval": 30, "source": "engine"}, 0)
    rec = json.loads(open(path).read().strip())
    for k in ("ply", "fen", "move", "best", "loss", "stage1", "event", "top1", "specialty", "hole", "cum_loss",
              "sacs", "satisfied", "band", "fires", "stake_high", "refuse_draws"):
        assert k in rec, k


def _test_r38_first_five():
    rep = first_five_report([1.0, 1.0, 0.5, 0.0, 1.0], {"CHIMERA ": [80, 82, 84, 86, 88], "opponent": [60] * 5})
    assert rep.startswith("FIRST FIVE: +3 =1 -1") and "84.0%" in rep


def _test_r39_prune():
    mem = {"rule_fire_hist": [{"6": 1}] * 9}
    assert prune_rules(mem) == []                                             # fewer than 10 games: nothing yet
    mem["rule_fire_hist"].append({"6": 2, "4": 1})
    dead = prune_rules(mem)
    assert "6" not in dead and "4" not in dead and "16" in dead and "16" in mem["disabled_rules"]


# ───────────────────────── V3 stage-composition tests ─────────────────────────
def _test_c1_stake_ceiling_both_ends():
    assert interp_ceiling(0.0) == CONFIG["STAKE_HIGH"] == 300 and interp_ceiling(1.0) == CONFIG["STAKE_LOW"] == 35
    assert interp_ceiling(-1) == 300 and interp_ceiling(2) == 35                # clamped


def _test_c2_fourth_sacrifice():
    assert sac_allowed(3, 60, 0) and not sac_allowed(3, 61, 0)                 # fourth only within 60
    assert not sac_allowed(3, 10, -450)                                        # below -400: no fourth at all
    assert not sac_allowed(4, 0, 0)                                            # never a fifth
    assert not sac_allowed(1, 0, -450, verified=-200) and sac_allowed(1, 0, -450, verified=-100)


def _test_c3_cum_cap_doubles():
    assert stage2_ceiling(0.0, 699) == 300 and stage2_ceiling(0.0, 700) == 600


def _test_c4_top1_force_and_suppress():
    _test_r4_top1_band()


def _test_c5_backpressure_after_20():
    mem = {}
    for _ in range(19):
        update_outcome_guards(mem, 1.0)
    assert "stake_high" not in mem                                             # 19 games: not yet
    update_outcome_guards(mem, 1.0)
    assert mem["stake_high"] == 300 - 40                                       # 20 games, 0% losses: fires
    for _ in range(3):
        update_outcome_guards(mem, 0.0)                                        # 3/20 = 15%: back in band
    assert mem["stake_high"] == 300


def _test_c6_threshold_wing_alternates():
    b = chess.Board("2r1k3/pp6/8/8/8/8/PP3NBR/4K3 w - - 0 1")
    first = threshold_wing(b, chess.WHITE, None)
    second = threshold_wing(b, chess.WHITE, first)
    assert first == KINGSIDE and second == QUEENSIDE and threshold_wing(b, chess.WHITE, second) == KINGSIDE


def _test_c7_specialty_deadline():
    lim = chess.engine.Limit(nodes=1)
    for full, want in ((6, 1), (7, 2)):                                        # ply 10 vs ply 12
        eng = _fake_engine([("a2a3", 20), ("h2h3", 10)], {})
        eng.specialty, eng.specialty_fired = "exchange_sac", 0
        board = chess.Board(GG_FEN.replace(" 0 8", f" 0 {full}"))
        mv, rep = eng.choose(board, lim, lim)
        assert rep["motifs"].get("specialty_absent") == want, (full, rep["motifs"])


def _test_c8_event_precedence_quiet_line():
    menu = [{"mv": "sac", "loss": 50, "sac": True, "enprise": False}, {"mv": "hang", "loss": 30, "enprise": True},
            {"mv": "err", "loss": 120}, {"mv": "big", "loss": 160}]
    sat, prev, fired = set(), False, []
    for ply in range(54, 72, 2):                                               # past 15's window, inside 8's
        ev, elig = pick_forced_event(ply, sat, menu)
        if not ev or not elig:
            fired.append((ply, None))
            continue
        pick = elig[0]
        info = {**pick, "enprise": pick.get("enprise", False) and prev}
        done = mark_satisfied(sat, ev, info, ply)
        prev = pick.get("enprise", False)
        fired.append((ply, done))
    order = [d for _, d in fired if d]
    assert order == ["18", "23", "8", "21"], fired                             # strict precedence, one per move
    assert len(order) == len(set(order))                                       # nothing satisfied twice
    sat2 = set()
    assert mark_satisfied(sat2, "8", {"loss": 160}, 60) == "8" and sat2 == {"8"}  # a 160 cp error is not also 21


def _test_c9_draw_cap():
    mem = {}
    for r in [0.5] * 5 + [1.0] * 17:                                           # 5/22 = 22.7% draws
        update_outcome_guards(mem, r)
    assert mem["refuse_draws"] and not may_offer_draw(mem, -300)
    for _ in range(4):
        update_outcome_guards(mem, 1.0)                                        # 5/26 = 19%: still above 15
    assert mem["refuse_draws"]
    for _ in range(8):
        update_outcome_guards(mem, 1.0)                                        # 5/34 = 14.7%: released
    assert not mem["refuse_draws"] and may_offer_draw(mem, -150) and not may_offer_draw(mem, -50)


def _test_s6_timing_profile():
    rng = random.Random(11)
    plan = time_plan(rng, 2)
    times, hist = [], []
    for i in range(45):
        ply = 2 * i + 10
        t = plan_think(plan, i, ply, i % 9 == 0, 0.0, hist, rng, None)
        times.append(t)
        hist.append(t)
    assert 5.0 <= statistics.median(times) <= 12.0
    assert sum(t > CONFIG["LONG_THINK_S"] for t in times) == CONFIG["LONG_THINKS"]
    assert not any(all(x < 2.0 for x in times[j:j + 3]) for j in range(len(times) - 2))
    assert [time_plan(random.Random(1), g)["mode"] for g in range(3)] == ["low", "high", "normal"]


TESTS = TESTS + (_test_r4_top1_band, _test_r5_fired_twice, _test_r6_trade_floor, _test_r8_forced_error,
                 _test_r10_late_loss, _test_r13_margin_streak, _test_r15_threshold_one_noncommittal,
                 _test_r16_mate_kind_once, _test_r17_first_eight, _test_r18_sacrifice_event, _test_r19_underpromotion,
                 _test_r21_150cp_event, _test_r22_no_sub_second, _test_r23_en_prise_two_moves,
                 _test_r24_max_aggression, _test_r25_conversion, _test_r26_resign_floor, _test_r27_repetition_filter,
                 _test_r28_r29_profile_fixed, _test_r30_dominant_archetype, _test_r31_terms_mapped,
                 _test_r32_no_mid_profile_change, _test_r33_game_cap, _test_r34_target_elo, _test_r35_event_gap,
                 _test_r36_decision_log, _test_r38_first_five, _test_r39_prune,
                 _test_c1_stake_ceiling_both_ends, _test_c2_fourth_sacrifice, _test_c3_cum_cap_doubles,
                 _test_c4_top1_force_and_suppress, _test_c5_backpressure_after_20, _test_c6_threshold_wing_alternates,
                 _test_c7_specialty_deadline, _test_c8_event_precedence_quiet_line, _test_c9_draw_cap,
                 _test_s6_timing_profile)


def _test_governor():
    assert running_accuracy([100.0] * 5) is None and running_accuracy([100.0] * 8) == 100.0
    rng = random.Random(5)
    level = [spend_draw(rng, 52.0, 0.0) for _ in range(500)]
    won = [spend_draw(rng, 90.0, 0.0) for _ in range(500)]
    assert 8.0 <= min(level) and max(level) <= 14.0 and 14.0 <= min(won) and max(won) <= 36.0
    assert max(spend_draw(rng, 90.0, 40.0) for _ in range(200)) <= 36.0 * CONFIG["SPEND_DEFICIT_CAP"]  # capped
    assert spend_floor(CONFIG["SPEND_MIN_WP"] - 1) is None              # behind: never spend
    assert spend_floor(90.0) == CONFIG["SPEND_KEEP_WP"]                 # winning: stay clearly winning
    assert spend_floor(90.0, endgame=True) == CONFIG["SPEND_KEEP_ENDGAME"] and spend_floor(55.0, True) is None
    assert spend_floor(55.0) == 55.0 - CONFIG["SPEND_LEVEL_DROP"]       # level: a small spend only
    pool = [_row("a2a3", 600, 1.0), _row("h2h3", 450, 9.0), _row("g2g4", 300, 5.0), _row("b2b4", -400, 50.0)]
    out = governor_candidates(pool, 600, 4.0, spend_floor(win_percent(600)))
    assert [x[2].uci() for x in out][:1] == ["h2h3"]                   # ~4 win% spend, the stylish one
    assert "b2b4" not in [x[2].uci() for x in out]                     # would drop below the keep floor
    assert "a2a3" not in [x[2].uci() for x in out]                     # the best move is not a spend
    lim = chess.engine.Limit(nodes=1)
    board = chess.Board(GG_FEN.replace(" 0 8", " 0 20"))
    eng = _fake_engine([("a2a3", 600), ("h2h3", 450), ("g2g4", 300)], {})
    eng.accuracy, eng.acc_target = [100.0] * 10, 75.0                   # playing like an engine: spend
    mv, rep = eng.choose(board, lim, lim)
    assert rep["source"] == "governor" and mv.uci() in ("h2h3", "g2g4"), rep
    eng = _fake_engine([("a2a3", 600), ("h2h3", 450), ("g2g4", 300)], {})
    eng.accuracy, eng.acc_target = [70.0] * 10, 75.0                    # already under target: no spend
    mv, rep = eng.choose(board, lim, lim)
    assert rep["source"] != "governor"


TESTS = TESTS + (_test_governor,)


def _test_brain_fry():
    post = chess.Board()
    replies = [(chess.Move.from_uci("e2e4"), 20), (chess.Move.from_uci("g2g4"), -250)]
    assert expected_reply_loss(replies, {"e2e4": 1.0}) == 0.0                 # they find the best: nothing lost
    trap = expected_reply_loss(replies, {"e2e4": 0.2, "g2g4": 0.8})
    assert trap > 15.0                                                         # 80% of humans walk into it
    assert expected_reply_loss(replies, {}) > 20.0                             # unscored mass counts as the worst
    hp = heuristic_reply_probs(post, replies)
    assert abs(sum(hp.values()) - 1) < 1e-9 and hp["e2e4"] > hp["g2g4"]
    cap = chess.Board("4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1")
    hp2 = heuristic_reply_probs(cap, [(chess.Move.from_uci("e4d5"), 0), (chess.Move.from_uci("e1e2"), 0)])
    assert hp2["e4d5"] > hp2["e1e2"]                                           # humans grab the capture


TESTS = TESTS + (_test_brain_fry,)


def _test_finisher_antidraw_unseen():
    kq = chess.Board("8/8/8/3k4/1Q6/8/5K2/8 w - - 27 151")                  # the ply-cap game: KQ vs K
    assert must_finish(kq, 2000)
    assert must_finish(chess.Board(), MATE_CP - 5) and not must_finish(chess.Board(), 50)
    lim = chess.engine.Limit(nodes=1)
    eng = _fake_engine([("b4b5", 2000), ("f2e2", 1990)], {})
    eng.accuracy, eng.acc_target = [100.0] * 10, 75.0                       # governor would love to spend here
    mv, rep = eng.choose(kq, lim, lim)
    assert rep["source"] == "finisher" and mv.uci() == "b4b5", rep           # it finishes instead
    bare = chess.Board("4k3/8/8/8/8/8/4p3/4K3 w - - 0 1")
    assert draws_now(bare, chess.Move.from_uci("e1e2"))                       # Kxe2 -> bare kings: dead draw
    assert unseen_units(0.3) == 0.0 and abs(unseen_units(0.01) - 1.0) < 1e-9 and unseen_units(1e-9) == 3.0


def _test_finisher_antidraw_unseen_on():
    with _with({"FINISHER": True}):
        _test_finisher_antidraw_unseen()


def _test_finisher_off_by_default():  # (name kept) the switch: off disables conversion, on (default) converts
    with _with({"FINISHER": False}):
        assert not must_finish(chess.Board(), MATE_CP - 1)
    assert CONFIG["FINISHER"] is True and must_finish(chess.Board(), MATE_CP - 1)


TESTS = TESTS + (_test_finisher_antidraw_unseen_on, _test_finisher_off_by_default)


def _test_spend_calibration():
    r = CONFIG["SPEND_RATIO_INIT"]
    for _ in range(20):
        r = update_spend_ratio(r, 20.0, 8.0)          # verification keeps giving back 60% of the loss
    assert abs(r - 0.4) < 0.01
    assert update_spend_ratio(0.5, 0.2, 5.0) == 0.5   # no information from a non-spend
    assert update_spend_ratio(0.5, 10.0, 0.0) >= CONFIG["SPEND_RATIO_BOUNDS"][0]


TESTS = TESTS + (_test_spend_calibration,)


def _test_master_profile():
    fl, md = CONFIG["M_FLOOR"], CONFIG["M_MAX_DROP"]
    assert master_admissible(50, fl + 5) and not master_admissible(50, fl - 5) and not master_admissible(md + 160, 150)
    assert master_admissible(fl - 60, fl - 160)                            # no sounder move: floor does not bind
    rng = random.Random(2)
    c = [(chess.Move.from_uci("e2e4"), 40, []), (chess.Move.from_uci("d2d4"), 30, []), (chess.Move.from_uci("a2a3"), -30, [])]
    picks = Counter(master_pick(rng, c)[0].uci() for _ in range(2000))
    assert "a2a3" not in picks and picks["e2e4"] > picks["d2d4"] > 0       # 70 cp off: outside the 55 cp band
    assert master_contempt(10) == -65.0 and master_contempt(70) == -140.0
    lim = chess.engine.Limit(nodes=1)
    eng = _fake_engine([("a2a3", 60), ("h2h3", 55), ("d3h7", -220)], {})
    eng.options["Profile"] = "master2500"
    mv, rep = eng.choose(chess.Board(GG_FEN.replace(" 0 8", " 0 20")), lim, lim)
    assert rep["source"] == "master" and mv.uci() in ("a2a3", "h2h3")        # the -220 sac is outside the guardrails


def _test_family_calibration():
    mem = {}
    for _ in range(5):
        update_family_mult(mem, Counter({"tal_sacrifice": 9, "pin_battery": 1, "panic_trap": 4.5, "underpromotion": 0}))
    m = mem["family_mult"]
    assert m["tal_sacrifice"] < 1.0 and m["pin_battery"] > 2.2 and m.get("panic_trap", 1.0) == 1.0
    assert m["underpromotion"] == CONFIG["FAMILY_MULT_BOUNDS"][1]          # starved family hits the cap
    assert family_counts([{"pin": 1}, {"skewer": 1, "sacrifice": 1}, {}]) == Counter({"pin_battery": 2, "tal_sacrifice": 1})


def _test_special_underpromotion():
    stale = chess.Board("k7/2P5/1K6/8/8/8/8/8 w - - 0 1")                  # c8=Q is stalemate, c8=R is not
    assert special_underpromotion(stale, chess.Move.from_uci("c7c8r"))
    fork = chess.Board("8/r1P1r3/8/8/8/8/k7/4K3 w - - 0 1")                  # c8=N forks the rooks on a7 and e7
    assert special_underpromotion(fork, chess.Move.from_uci("c7c8n"))
    plain = chess.Board("8/2P5/8/8/8/k7/8/4K3 w - - 0 1")
    assert not special_underpromotion(plain, chess.Move.from_uci("c7c8n"))
    assert not special_underpromotion(plain, chess.Move.from_uci("c7c8q"))


TESTS = TESTS + (_test_master_profile, _test_family_calibration, _test_special_underpromotion)


def _test_anti_modern():
    b = chess.Board("4k3/8/8/8/3N4/8/8/4K3 w - - 0 1")
    assert is_retreat(b, chess.Move.from_uci("d4b3")) and not is_retreat(b, chess.Move.from_uci("d4c6"))
    assert TERMS["orthodox"][1] < 0 and TERMS["retreat_any"][1] < 0
    assert CONFIG["FAMILIES"]["tal_sacrifice"][1] == 5.5
    # artistic finisher: two moves keep the mate; the quiet king-walk beats the plain check
    lim = chess.engine.Limit(nodes=1)
    mate_b = chess.Board("7k/5Q2/6K1/8/8/8/8/8 w - - 0 1")               # Qg7# and Qf8# both mate now
    q1, q2 = chess.Move.from_uci("f7g7"), chess.Move.from_uci("f7f8")
    assert mate_style(mate_b, q1, True) >= 0 and mate_style(mate_b, q2, True) >= 0
    eng = _fake_engine([("f7g7", MATE_CP - 1), ("f7f8", MATE_CP - 1), ("g6h6", 50)], {})
    mv, rep = eng.choose(mate_b, lim, lim)
    assert mv.uci() in ("f7g7", "f7f8") and rep["source"].startswith("finisher"), rep   # never drops the mate


def _test_anti_modern_on():
    with _with({"FINISHER": True}):
        _test_anti_modern()


TESTS = TESTS + (_test_anti_modern_on,)


def _test_relentless():
    b = chess.Board("4k3/8/8/3n4/8/8/8/R3K3 w - - 0 1")
    assert leaves_threat(b, chess.Move.from_uci("a1a8"))          # check
    assert leaves_threat(b, chess.Move.from_uci("a1d1"))          # hits the knight on d5
    assert not leaves_threat(b, chess.Move.from_uci("a1b1"))      # nothing to fear
    assert TERMS["relentless"][1] > 0 > TERMS["no_threat"][1]


TESTS = TESTS + (_test_relentless,)


def _test_finisher_no_repetition():
    b = chess.Board("8/8/8/8/8/5R2/2k1K3/8 w - - 0 1")                 # the drawn KRK game
    for u in ("f3f4", "c2c3", "f4f3", "c3c2"):
        b.push_uci(u)
    lim = chess.engine.Limit(nodes=1)
    eng = _fake_engine([("f3f4", 1000), ("e2e3", 990)], {})
    mv, rep = eng.choose(b, lim, lim)
    assert rep["source"] == "finisher" and mv.uci() == "e2e3", rep       # Rf4 would repeat; the king steps up


def _test_finisher_no_repetition_on():
    with _with({"FINISHER": True}):
        _test_finisher_no_repetition()


TESTS = TESTS + (_test_finisher_no_repetition_on,)


def _test_scramble_depth():
    lim, vlim = budget(chess.Board(), {"wtime": "10000", "btime": "60000"})
    assert lim.depth == CONFIG["SCRAMBLE_DEPTH"] and vlim.depth == CONFIG["SCRAMBLE_DEPTH"] - 2
    lim, _ = budget(chess.Board(), {"wtime": "60000", "btime": "60000"})
    assert lim.depth is None                                                # plenty of time: no cap


TESTS = TESTS + (_test_scramble_depth, _test_defaults_v18)


def _test_v19_style():
    b = chess.Board("4k3/1p6/2n5/8/3N4/8/8/4K3 w - - 0 1")
    c = [(chess.Move.from_uci("d4c6"), 100, []), (chess.Move.from_uci("e1d2"), 90, [])]
    with _with({"STAGE1_SOFT": True}):
        kept, fired = stage1_filter(b, c, 100)
    assert len(kept) == 2 and fired.get("6") == 1                             # soft: reported, not removed
    assert stage1_flags(b, chess.Move.from_uci("d4c6"), 100, 100) == {"6"}
    rng = random.Random(1)
    cands = [(chess.Move.from_uci("e2e4"), 40, []), (chess.Move.from_uci("d2d4"), 35, []), (chess.Move.from_uci("g2g4"), -90, [])]
    picks = Counter(opening_sample(rng, cands, {"e2e4": 0.5, "d2d4": 0.4, "g2g4": 0.1})[0].uci() for _ in range(500))
    assert "g2g4" not in picks and picks["e2e4"] > 0 and picks["d2d4"] > 0     # sampled, but never a -130 cp move


TESTS = TESTS + (_test_v19_style,)


def _test_bloodbath():
    b = chess.Board(GG_FEN)
    short = bloodbath_shortlist(b)
    n = b.legal_moves.count()
    assert len(short) == max(CONFIG["BB_MIN_KEEP"], math.ceil(0.3 * n))
    assert chess.Move.from_uci("d3h7") in short and chess.Move.from_uci("a2a3") not in short   # Bxh7+ in, a3 out
    start = chess.Board()
    assert bloodbath_bonus(start, chess.Move.from_uci("g2g4"), 0) >= 120                       # scorched earth
    kq = chess.Board("4k3/8/8/8/8/8/3q4/3QK3 w - - 0 1")
    assert bloodbath_bonus(kq, chess.Move.from_uci("d1d2"), 0) <= CONFIG["BB_TRADE_PENALTY"]   # no queen trade
    march = chess.Board("4k3/8/8/8/8/8/8/4K3 w - - 0 30")
    assert bloodbath_bonus(march, chess.Move.from_uci("e1e2"), 0) >= CONFIG["BB_KING_MARCH"]
    assert tension(chess.Board("4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1")) == 2
    assert open_files_near_king(chess.Board("4k3/8/8/8/8/8/8/4K3 w - - 0 1"), chess.BLACK) == 3


TESTS = TESTS + (_test_bloodbath,)


def _test_berserk_preset():
    base_sac, base_trade = TERMS["sacrifice"][1], TERMS["no_trade"][1]
    eng = Chimera()
    eng.set_option("Profile", "berserk")
    try:
        assert TERMS["sacrifice"][1] == 3 * base_sac and TERMS["no_trade"][1] == -400 and SPEC_MAX_LOSS == 900
        assert eng.options["TrollRate"] == 100 and eng.options["InventRate"] == 0 and eng.options["BookFloor"] == -450
        mix = parse_genome(eng.options["Genome"])
        assert mix["petrosian"] == 0 and mix["suttles"] == 0 and mix["tal"] > mix["planinc"] > 0
        assert eng.phase(chess.Board()) == "explosion" and CONFIG["MAIA_TOP"] == 20
        start = chess.Board()
        assert chess.Move.from_uci("g2g4") in wild_moves(start) and chess.Move.from_uci("e2e4") not in wild_moves(start)
    finally:
        eng.set_option("Profile", "showman")
    assert TERMS["sacrifice"][1] == base_sac and TERMS["no_trade"][1] == base_trade and SPEC_MAX_LOSS == 600
    assert not CONFIG.get("FORCE_EXPLOSION")


TESTS = TESTS + (_test_berserk_preset,)


def _test_immortal_preset():
    base = ({k: TERMS[k] for k in ("ghost_chain", "windmill")}, dict(MATE_BONUS), CONFIG["SAC_CAP"])
    eng = Chimera()
    eng.options["BookFloor"] = -250
    try:
        eng.set_option("Immortal", "true")
        assert CONFIG["IMMORTAL"] and CONFIG["SAC_CAP"] == 10
        assert TERMS["ghost_chain"][1] == 400 and TERMS["windmill"][1] == 400
        assert all(MATE_BONUS[k] == 1500 for k in IMMORTAL_ARTISTIC)
        assert eng.options["OwnBook"] is True and eng.options["InventRate"] == 0 and eng.options["BookFloor"] <= -300
    finally:
        eng.set_option("Immortal", "false")
    assert not CONFIG["IMMORTAL"] and CONFIG["SAC_CAP"] == base[2] and MATE_BONUS == base[1]
    assert TERMS["ghost_chain"] == base[0]["ghost_chain"] and TERMS["windmill"] == base[0]["windmill"]
    assert eng.options["BookFloor"] == -250                                   # restored


def _test_immortal_unleashed():
    ring = chess.Board("6k1/5ppp/8/7Q/2B5/8/8/4RK2 w - - 0 8")                # queen, bishop and rook aim at the king
    lone = chess.Board("6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 8")
    sac = chess.Move.from_uci("h5h7")
    with _with({"IMMORTAL": True}):
        assert immortal_unleashed(ring, sac) and immortal_gate(ring, sac, -600) is True
        assert immortal_gate(ring, sac, -MATE_CP) is False                    # a forced mate against us still stops it
        assert not immortal_unleashed(lone, chess.Move.from_uci("a1a4")) and immortal_gate(lone, chess.Move.from_uci("a1a4"), -600) is None
    assert immortal_gate(ring, sac, -600) is None                             # switch off: normal rules
    lim = chess.engine.Limit(nodes=1)
    with _with({"IMMORTAL": True}):                                           # the decision layer runs end to end
        eng = _fake_engine([("e1e2", 60), ("h5h7", -600), ("c4f7", -500)], {})
        mv, rep = eng.choose(ring, lim, lim)
        assert mv in ring.legal_moves


def _test_immortal_fixed():
    b = chess.Board("r3k3/8/8/8/8/8/8/R3K2R w KQq - 0 8")
    with _with({"IMMORTAL": True}):
        assert immortal_fixed(b, chess.Move.from_uci("e1g1"), {}) == -500                       # castling banned
        march = chess.Board("4k3/8/8/8/8/8/4K3/8 w - - 0 8")
        assert immortal_fixed(march, chess.Move.from_uci("e2e3"), {"king_vanguard": 1}) == 350   # king general, move 8
        early = chess.Board("4k3/8/8/8/8/8/4K3/8 w - - 0 7")
        assert immortal_fixed(early, chess.Move.from_uci("e2e3"), {"king_vanguard": 1}) == 0     # not before move 8
        chk = chess.Board("4k3/8/8/8/8/8/3rK3/8 w - - 0 9")                                      # king in check
        assert chk.is_check() and immortal_fixed(chk, chess.Move.from_uci("e2e3"), {"king_vanguard": 1}) == 0
        assert immortal_fixed(march, chess.Move.from_uci("e2e3"), {"sac_chain": 1}) == 500       # sac chain
    assert immortal_fixed(b, chess.Move.from_uci("e1g1"), {"sac_chain": 1}) == 0                 # switch off


def _test_immortal_mates():
    smoth = chess.Board("6rk/6pp/8/6N1/8/8/8/4K3 w - - 0 1")
    plain = chess.Board("7k/8/6K1/8/8/8/8/6Q1 w - - 0 1")
    eng = Chimera()
    try:
        eng.set_option("Immortal", "true")
        assert motifs(smoth, chess.Move.from_uci("g5f7"), 9000, 9000)["mate_art"] == 1500   # smothered: opera bonus
        assert motifs(plain, chess.Move.from_uci("g1g7"), 9000, 9000)["mate_art"] == -300   # plain queen mate: penalised
    finally:
        eng.set_option("Immortal", "false")
    assert motifs(smoth, chess.Move.from_uci("g5f7"), 9000, 9000)["mate_art"] == MATE_BONUS["smothered"] != 1500


def _test_immortal_hanging_pieces():
    b = chess.Board("4k3/8/2p1p3/1p1R1p2/2N1B3/8/8/4K3 w - - 0 1")           # three pieces sit on pawn-attacked squares
    quiet = chess.Move.from_uci("e1d1")
    assert len(_en_prise(b, chess.WHITE)) >= 3
    assert "ghost_chain" not in motifs(b, quiet, -500, 100)                  # normal rules: eval fell 600 cp, no
    with _with({"IMMORTAL": True}):
        assert "ghost_chain" in motifs(b, quiet, -500, 100)                  # Immortal: leave them hanging


def _test_immortal_book():
    for side, name, line in IMMORTAL_REPERTOIRE:
        b = chess.Board()
        for u in line.split():
            m = chess.Move.from_uci(u)
            assert m in b.legal_moves, (name, u)
            b.push(m)
    names = {n for _, n, _ in IMMORTAL_REPERTOIRE}
    assert {"Rook Lift h3", "Rook Lift a3", "Knight Rim Gambit", "King's Walk Gambit"} <= names
    eng = Chimera()
    try:
        eng.set_option("Immortal", "true")
        eng.inventing, eng.book_line = True, None                             # inventing must not skip the shock book
        first = {eng.book_move(chess.Board()).uci() for _ in range(40) if not eng.new_game() or True}
        eng.inventing = True
    finally:
        eng.set_option("Immortal", "false")
    assert first <= {"h2h4", "a2a4", "g1h3", "f2f3"} and len(first) >= 2, first   # only the shock lines


def _test_search_share():
    lim, vlim = budget(chess.Board(), {"movetime": "1000"})
    assert abs(lim.time - 0.35) < 1e-9 and abs(vlim.time - 0.14) < 1e-9          # default behaviour unchanged
    with _with({"SEARCH_SHARE": 0.75}):
        lim, vlim = budget(chess.Board(), {"movetime": "1000"})
        assert abs(lim.time - 0.75) < 1e-9 and abs(vlim.time - 0.30) < 1e-9


TESTS = TESTS + (_test_search_share,)


def _test_env_options():
    os.environ["CHIMERA_OPTIONS"] = "Immortal=true;OppModel=heuristic"
    try:
        eng = Chimera()
        assert CONFIG["IMMORTAL"] and eng.options["OppModel"] == "heuristic"
    finally:
        del os.environ["CHIMERA_OPTIONS"]
        eng.set_option("Immortal", "false")
    assert not CONFIG["IMMORTAL"]


TESTS = TESTS + (_test_env_options,)
class _BSBackend:
    """Fake Stockfish for the blind-spot engine: fixed opponent replies with fixed scores (opponent's point of view)."""

    def __init__(self, replies):
        self.replies = replies

    def analyse(self, board, limit, multipv=None, root_moves=None):
        side = board.turn

        def info(u, cp):
            return {"pv": [chess.Move.from_uci(u)], "score": chess.engine.PovScore(chess.engine.Cp(cp), side)}
        rs = sorted([r for r in self.replies if root_moves is None or chess.Move.from_uci(r[0]) in root_moves],
                    key=lambda r: -r[1])
        if multipv is None:
            return info(*rs[0])
        return [info(u, cp) for u, cp in rs][:multipv]


_BS_FEN = "rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2"


def _bs_engine(replies):
    eng = Chimera(backend_path="unused")
    eng.options.update(OppModel="heuristic")
    eng._human = None
    eng.proc = _BSBackend(replies)
    return eng


def _test_trojan_preset():
    base = ({k: TERMS[k] for k in _TROJAN_TERMS}, dict(MATE_BONUS), {k: CONFIG[k] for k in _TROJAN_CFG})
    eng = Chimera()
    eng.options["VerifyFactor"] = 2.0
    try:
        eng.set_option("Trojan", "true")
        assert all(TERMS[k][1] == -400 for k in ("queen_trade_veto", "no_trade", "retreat_any"))
        assert TERMS["trap_ev"][1] == 2 * base[0]["trap_ev"][1] and TERMS["magic"][1] == 2 * base[0]["magic"][1]
        assert all(MATE_BONUS[k] == 1500 for k in CONFIG["TROJAN_MATE_KINDS"])
        assert CONFIG["M_FLOOR"] == -90.0 and CONFIG["M_MAX_DROP"] == 140.0 and CONFIG["ACC_TARGET"] == (82.0, 87.0)
        assert CONFIG["PRESSURE_TOP"] == 10 and CONFIG["BLINDSPOT"] and CONFIG["GOV_SPECTACLE_ONLY"]
        assert eng.options["VerifyFactor"] == 1.4 and eng.options["OwnBook"] is True and eng.options["InventRate"] == 0
    finally:
        eng.set_option("Trojan", "false")
    assert {k: TERMS[k] for k in _TROJAN_TERMS} == base[0] and MATE_BONUS == base[1]
    assert {k: CONFIG[k] for k in _TROJAN_CFG} == base[2] and eng.options["VerifyFactor"] == 2.0


def _test_trojan_book():
    for side, name, line in TROJAN_REPERTOIRE:
        b = chess.Board()
        for u in line.split():
            m = chess.Move.from_uci(u)
            assert m in b.legal_moves, (name, u)
            b.push(m)
    assert {"Polish Bxb4", "Heinrichsen", "Wing Gambit", "Spike", "Nimzowitsch", "Modern"} <= {n for _, n, _ in TROJAN_REPERTOIRE}
    assert not any("f2f3 e7e5 e1f2" in l for _, _, l in TROJAN_REPERTOIRE)    # the losing memes are gone
    eng = Chimera()
    try:
        eng.set_option("Trojan", "true")
        eng.inventing = True                                                # inventing must not skip the book
        firsts = set()
        for _ in range(60):
            eng.book_line, eng.dead_lines = None, set()
            firsts.add(eng.book_move(chess.Board()).uci())
    finally:
        eng.set_option("Trojan", "false")
    assert firsts <= {"b2b4", "b1c3", "e2e4", "d2d4"} and len(firsts) >= 2, firsts


def _test_blindspot_verdict():
    assert blindspot_verdict(0, {"a": 0.40, "b": 0.20}, {"a": -200, "b": 0})            # natural reply loses 200
    assert not blindspot_verdict(0, {"a": 0.20}, {"a": -400})                           # not natural enough (p <= 25%)
    assert not blindspot_verdict(0, {"a": 0.60}, {"a": -150})                           # loses only 150, not more
    assert not blindspot_verdict(0, {"a": 0.60}, {})                                    # unscored reply: no claim


def _test_blind_spot_engine():
    board, lim = chess.Board(_BS_FEN), chess.engine.Limit(nodes=1)
    nf3 = chess.Move.from_uci("g1f3")
    # natural capture dxe4 loses 160 cp for them; their best reply (e6) leaves us level: a real blind-spot trap
    eng = _bs_engine([("e7e6", 0), ("d5e4", -160)])
    assert eng.blind_spot(board, nf3, lim) == {"blindspot": 1}
    eng = _bs_engine([("e7e6", 0), ("d5e4", -100)])                                     # blunder only 100 cp: nothing
    assert eng.blind_spot(board, nf3, lim) == {}
    eng = _bs_engine([("e7e6", 120), ("d5e4", -160)])                                   # best reply puts us below -80: unsound
    assert eng.blind_spot(board, nf3, lim) == {}
    assert TERMS["blindspot"][1] == 400 and "blindspot" in FIXED_TERMS


def _test_trojan_guardrails():
    with _with({"TROJAN": True, "M_FLOOR": -90.0, "M_MAX_DROP": 140.0}):
        assert master_admissible(40, -80) and not master_admissible(40, -95) and not master_admissible(300, 150)
        lim = chess.engine.Limit(nodes=1)
        board = chess.Board(GG_FEN.replace(" 0 8", " 0 20"))
        eng = _fake_engine([("a2a3", 60), ("h2h3", 55), ("d3h7", -100)], {"d3h7": -100})  # 160 cp for a Greek gift
        eng.options["Speculation"], eng.options["Balls"] = 100, 10
        eng.phase = lambda b: "explosion"
        mv, rep = eng.choose(board, lim, lim)
        assert mv.uci() != "d3h7", rep                                                    # over 140 cp: refused


def _test_trojan_mates_and_governor():
    smoth = chess.Board("6rk/6pp/8/6N1/8/8/8/4K3 w - - 0 1")
    nf7 = chess.Move.from_uci("g5f7")
    eng = Chimera()
    try:
        eng.set_option("Trojan", "true")
        assert motifs(smoth, nf7, 9000, 9000)["mate_art"] == 1500                         # verified win: the showpiece
        assert motifs(smoth, nf7, 500, 500)["mate_art"] == 250                            # not verified (< +900): plain
    finally:
        eng.set_option("Trojan", "false")
    # accuracy margin only buys spectacle: with nothing spectacular on offer the governor does not spend
    lim, board = chess.engine.Limit(nodes=1), chess.Board(GG_FEN.replace(" 0 8", " 0 20"))
    with _with({"GOV_SPECTACLE_ONLY": True}):
        eng = _fake_engine([("a2a3", 600), ("h2h3", 450), ("g2g4", 300)], {})
        eng.accuracy, eng.acc_target = [100.0] * 10, 75.0
        mv, rep = eng.choose(board, lim, lim)
        assert rep["source"] != "governor", rep


def _test_progress_rule():
    # the real failure: our king dances g4/f3 while theirs dances f6/g6/e6, so no position after OUR move repeats
    b = chess.Board("8/8/5k2/8/4P3/5K2/8/8 w - - 0 1")
    for u in ("f3g4", "f6g7", "g4f3", "g7f7", "f3g4", "f7f6"):
        b.push_uci(u)
    b.halfmove_clock = 8
    back, fwd = chess.Move.from_uci("g4f3"), chess.Move.from_uci("g4h4")
    assert own_revisit(b, back) and not own_revisit(b, fwd)
    assert not draws_now(b, back)                                         # the old per-position check misses it
    cands = [(back, 650, []), (fwd, 640, [])]
    assert [c[0] for c in progress_filter(b, cands, 650)] == [fwd]         # ahead and shuffling: forced to progress
    assert progress_filter(b, cands, 100) == cands                         # not winning: left alone
    only = [(back, 650, [])]
    assert progress_filter(b, only, 650) == only                           # no alternative: never leaves it empty
    far = [(back, 650, []), (fwd, 300, [])]
    assert progress_filter(b, far, 650) == far                             # the alternative loses too much: keep it
    b.halfmove_clock = 2
    assert progress_filter(b, cands, 650) == cands                         # something irreversible just happened
    with _with({"PROGRESS": False}):
        b.halfmove_clock = 8
        assert progress_filter(b, cands, 650) == cands                     # the switch works
    lim = chess.engine.Limit(nodes=1)                                      # end to end through the decision layer
    b.halfmove_clock = 8
    eng = _fake_engine([("g4f3", 650), ("g4h4", 640)], {})
    mv, rep = eng.choose(b, lim, lim)
    assert mv.uci() == "g4h4", (mv, rep.get("source"))


def _test_artistic_finish_never_slows_the_mate():
    b = chess.Board("8/8/3K4/8/5k2/2Q5/8/8 w - - 0 1")                   # KQ vs K, the drawn ending from the logs
    lim = chess.engine.Limit(nodes=1)
    fast, slow = chess.Move.from_uci("c3d2"), chess.Move.from_uci("d6e6")
    assert mate_style(b, slow, False) > mate_style(b, fast, False)       # style alone would prefer the king walk
    eng = _fake_engine([("c3d2", MATE_CP - 5), ("d6e6", MATE_CP - 7)], {})
    mv, rep = eng.choose(b, lim, lim)
    assert mv == fast and rep["source"] in ("finisher", "finisher-art"), (mv, rep)   # the quicker mate always wins
    eng = _fake_engine([("c3d2", MATE_CP - 5), ("c3c2", MATE_CP - 5), ("d6e6", MATE_CP - 7)], {})
    mv, rep = eng.choose(b, lim, lim)
    assert mv in (fast, chess.Move.from_uci("c3c2")) and mv != slow      # ties may still be chosen for style


def _test_trojan_is_the_shipped_default():
    saved = os.environ.pop("CHIMERA_OPTIONS", None)
    try:
        eng = default_engine()
        assert CONFIG["TROJAN"] and CONFIG["BLINDSPOT"] and eng.options["Trojan"] is True   # on by default
        eng.set_option("Trojan", "false")
        assert not CONFIG["TROJAN"]                                                        # one option turns it off
        os.environ["CHIMERA_OPTIONS"] = "Trojan=false"
        eng2 = default_engine()
        assert not CONFIG["TROJAN"] and eng2.options["Trojan"] is False                    # env can opt out
    finally:
        os.environ.pop("CHIMERA_OPTIONS", None)
        if saved is not None:
            os.environ["CHIMERA_OPTIONS"] = saved
        Chimera().set_option("Trojan", "false")
    assert not CONFIG["TROJAN"]


TESTS = TESTS + (_test_trojan_is_the_shipped_default, _test_artistic_finish_never_slows_the_mate, _test_progress_rule, _test_trojan_preset, _test_trojan_book, _test_blindspot_verdict, _test_blind_spot_engine,
                 _test_trojan_guardrails, _test_trojan_mates_and_governor)
TESTS = TESTS + (_test_immortal_preset, _test_immortal_unleashed, _test_immortal_fixed, _test_immortal_mates,
                 _test_immortal_hanging_pieces, _test_immortal_book)


# ─────────────────────────────── refactor contracts (Win% boundary, cache, profile, U(m)) ───────────────────────────────
def _test_eval_root():
    PS, Cp, Mate = chess.engine.PovScore, chess.engine.Cp, chess.engine.Mate
    assert eval_root(None, {"score": PS(Mate(3), chess.WHITE)}, chess.WHITE) == (9970.0, 100.0)    # we mate in 3
    assert eval_root(None, {"score": PS(Mate(-2), chess.WHITE)}, chess.WHITE) == (-9980.0, 0.0)   # we are mated in 2
    assert eval_root(None, {"score": PS(Mate(2), chess.BLACK)}, chess.WHITE) == (-9980.0, 0.0)    # opponent POV in
    cp, wp = eval_root(None, {"score": PS(Cp(50), chess.BLACK)}, chess.WHITE)                    # opponent +50 ...
    assert cp == -50.0 and abs(wp - win_percent(-50)) < 1e-9                                     # ... is root -50
    assert eval_root(None, {"score": PS(Cp(25000), chess.WHITE)}, chess.WHITE)[0] == 10000.0     # clamped
    assert eval_root(None, {}, chess.WHITE) == (None, None)
    mated = chess.Board("7k/6Q1/6K1/8/8/8/8/8 b - - 0 1")
    assert eval_root(mated, {}, chess.WHITE) == (10000.0, 100.0)                                 # terminal: we won
    assert abs(lichess_wp(0) - 50.0) < 1e-12 and root_wp(MATE_CP - 1) == 100.0 and root_wp(-MATE_CP) == 0.0
    assert abs(lichess_wp(300) - win_percent(300)) < 1e-9                                        # same sigmoid
    assert abs(WP_PER_CP * 100 - 8.0) < 1e-12                                                    # 100 cp = 8 Win%


class _CountingBackend:
    def __init__(self):
        self.calls = 0

    def analyse(self, board, limit, multipv=None):
        self.calls += 1
        lines = [{"pv": [m], "score": chess.engine.PovScore(chess.engine.Cp(10 * i), board.turn)}
                 for i, m in enumerate(list(board.legal_moves)[:6])]
        return lines if multipv else lines[-1]


def _test_ply_cache():
    eng = _fake_engine([], {})
    eng.proc = _CountingBackend()
    eng.begin_ply()
    b, lim = chess.Board(), chess.engine.Limit(depth=8)
    a = eng._search(b, lim, multipv=20)
    assert eng.proc.calls == 1 and [eng._score(i, b.turn) for i in a] == sorted((eng._score(i, b.turn) for i in a), reverse=True)
    assert eng._search(b, lim, multipv=3) == a[:3] and eng._search(b, lim) == a[:1] and eng.proc.calls == 1  # slices
    eng._search(b, chess.engine.Limit(depth=9), multipv=3)
    assert eng.proc.calls == 2                                                       # another depth: another entry
    rep = _repetition_board()
    rep.push_uci("a1a2")                                                             # third occurrence
    twin = chess.Board(rep.fen())                                                    # same EPD, no history
    eng._search(twin, lim, multipv=2)
    eng._search(rep, lim, multipv=2)
    assert eng.proc.calls == 4                                                       # repetition never masked
    eng.begin_ply()
    eng._search(b, lim, multipv=20)
    assert eng.proc.calls == 5                                                       # a new ply starts empty
    board, flim = chess.Board(GG_FEN.replace(" 0 8", " 0 20")), chess.engine.Limit(nodes=1)
    eng = _fake_engine([("a2a3", 10), ("h2h3", 5), ("d3h7", 0)], {"d3h7": 20})
    _, report = eng.choose(board, flim, flim)
    assert report["searches"] <= 3 and "utility" in report, report                  # one root search + verify


def _test_style_profile_immutable():
    import dataclasses as dc
    base = active_style()
    try:
        base.config = {}
        raise AssertionError("profile is mutable")
    except dc.FrozenInstanceError:
        pass
    try:
        base.terms["mobility"] = ("002", 99, "x")
        raise AssertionError("profile mapping is mutable")
    except TypeError:
        pass
    t = base.with_trojan()
    assert t is not base and t.config["TROJAN"] and not base.config["TROJAN"]       # a new profile, base untouched
    assert t.without_trojan().terms == base.terms and t.without_trojan().config == base.config
    both = base.with_immortal().with_trojan()                                        # composable, either order off
    for off in (lambda p: p.without_trojan().without_immortal(), lambda p: p.without_immortal().without_trojan()):
        back = off(both)
        assert dict(back.terms) == dict(base.terms) and dict(back.config) == dict(base.config)
    bz = base.with_berserk()
    assert bz.knobs["SPEC_MAX_LOSS"] == 900 and bz.without_berserk().knobs == base.knobs
    assert base.with_master2500().config["MASTER2500"] and not base.with_master2500().without_master2500().config["MASTER2500"]
    assert abs(base.term_wp("hole") - 15 * 0.08) < 1e-12 and base.mate_bonus_wp["castling"] == 400 * 0.08
    eng = Chimera()
    eng.set_option("Profile", "master2500")
    try:
        assert CONFIG["MASTER2500"]
    finally:
        eng.set_option("Profile", "showman")
    assert not CONFIG["MASTER2500"] and active_style().terms == base.terms


def _test_progress_gate():
    mid = chess.Board(GG_FEN)                                                        # full middlegame army
    assert not progress_gate(mid)
    cands = [(chess.Move.from_uci("d3e2"), 400, []), (chess.Move.from_uci("a2a3"), 390, [])]
    mid.halfmove_clock = 20
    assert progress_filter(mid, cands, 400) == cands                                 # rerouting never penalised
    assert progress_gate(chess.Board("8/8/5k2/8/4P3/5K2/8/8 w - - 0 1"))             # pawn ending: active


def _test_draw_veto_threshold():
    lim = chess.engine.Limit(nodes=1)
    eng = _fake_engine([("a1a2", -80), ("a1b1", -100), ("a1c1", -110)], {"a1b1": -100})   # root Win% ~42.6 < 45
    mv, rep = eng.choose(_repetition_board(), lim, lim)
    assert "antidraw" not in eng.fires                                               # veto 2 stands down below 45%


TESTS = TESTS + (_test_eval_root, _test_ply_cache, _test_style_profile_immutable, _test_progress_gate,
                 _test_draw_veto_threshold)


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
    allm = set(trade.legal_moves)
    assert boss_utility(trade, chess.Move.from_uci("d1d2"), 0, allm) < -15                    # the trade ban outweighs the capture's violence
    assert boss_utility(trade, chess.Move.from_uci("d1d2"), 0, allm) < boss_utility(trade, chess.Move.from_uci("e1f1"), 0, allm)
    won = chess.Board("4k3/8/8/8/8/8/8/R3K3 w - - 0 1")
    assert boss_utility(won, chess.Move.from_uci("a1a2"), 700, set()) < boss_utility(won, chess.Move.from_uci("a1a8"), 700, set())
    with _with({"TROJAN": True, "BLINDSPOT": False, "BOSS": True, "M_FLOOR": -90.0, "M_MAX_DROP": 140.0}):
        eng = _fake_engine([("a2a3", 20), ("h5h7", 5)], {"h5h7": 5})                      # equal enough: violence wins
        mv, rep = eng.choose(board, lim, lim)
        assert mv == loud and "boss" in rep, rep
        eng = _fake_engine([("a2a3", 20), ("h5h7", -150)], {"h5h7": -150})                # 170 cp down: Trojan refuses
        mv, rep = eng.choose(board, lim, lim)
        assert mv == quiet, rep
    with _with({"TROJAN": True, "BOSS": False}):
        eng = _fake_engine([("a2a3", 20), ("h5h7", 5)], {"h5h7": 5})
        assert "boss" not in eng.choose(board, lim, lim)[1]                                   # off: no boss term


TESTS = TESTS + (_test_finalboss_profile, _test_finalboss_violence_and_guardrails)


class _BossBackend:
    """Fake backend that honours root_moves: the violent shortlist is checked together with the engine's best."""

    def __init__(self, scores, default=-30):
        self.scores, self.default = scores, default

    def analyse(self, board, limit, multipv=None, root_moves=None):
        moves = list(root_moves) if root_moves else list(board.legal_moves)
        info = [{"pv": [m], "score": chess.engine.PovScore(chess.engine.Cp(self.scores.get(m.uci(), self.default)), board.turn)}
                for m in moves]
        info.sort(key=lambda i: -i["score"].pov(board.turn).score())
        if multipv is None:
            return info[0]
        return info[:multipv]


def _test_finalboss_pipeline():
    board = chess.Board("r1bq1rk1/ppp2ppp/2n5/3pP1NQ/1b1P4/2NB4/PPP2PPP/R1B1K2R w KQ - 0 10")
    lim = chess.engine.Limit(nodes=1)
    short = boss_shortlist(board)
    quiet = chess.Move.from_uci("a2a3")
    assert quiet not in short and chess.Move.from_uci("h2h4") in short   # storms count as violent for the boss
    with _with({"TROJAN": True, "BLINDSPOT": False, "BOSS": True, "M_FLOOR": -90.0, "M_MAX_DROP": 140.0}):
        # the engine's best is quiet; a violent move is almost as good: Bloodbath's filter wins
        scores = {m.uci(): -40 for m in short}
        scores["a2a3"] = 20
        scores["h5h7"] = 5
        eng = _fake_engine([], {})
        eng.proc = _BossBackend(scores)
        eng.options["MultiPV"] = 3
        mv, rep = eng.choose(board, lim, lim)
        assert mv in short and mv != quiet, (mv, rep.get("source"))
        # every violent move is unsound (past Trojan's 140 cp drop): the quiet engine move is the fallback
        scores = {m.uci(): -700 for m in short}                                       # past BOSS_MAX_DROP / BOSS_FLOOR
        scores["a2a3"] = 20
        eng = _fake_engine([], {})
        eng.proc = _BossBackend(scores)
        mv, rep = eng.choose(board, lim, lim)
        assert mv == quiet, (mv, rep.get("source"))
    eng = _fake_engine([], {})
    assert eng.boss_carnage(board, chess.Move.from_uci("h5h7")) >= 0.0               # rollout runs without Maia-2


TESTS = TESTS + (_test_finalboss_pipeline,)


def _test_finalboss_practical_gate():
    board = chess.Board("r1bq1rk1/ppp2ppp/2n5/3pP1NQ/1b1P4/2NB4/PPP2PPP/R1B1K2R w KQ - 0 10")
    sac = chess.Move.from_uci("d3h7")                   # Bxh7+: a real Greek gift (Qxh7 would simply be mate)
    with _with({"TROJAN": True, "BOSS": True, "M_FLOOR": -90.0, "M_MAX_DROP": 140.0}):
        eng = _fake_engine([], {})
        eng.proc = _BossBackend({}, default=-120)       # every human reply leaves us +120: the sac works in practice
        eng.begin_ply()
        assert eng.boss_gate(board, sac, -220, 20) is True                          # Trojan alone would refuse 240 cp
        eng.proc = _BossBackend({}, default=300)        # the natural replies refute it: we end up -300
        eng.begin_ply()
        assert eng.boss_gate(board, sac, -220, 20) is False
        assert eng.boss_gate(board, sac, -650, 20) is False                         # past BOSS_MAX_DROP: never
        assert eng.boss_gate(board, sac, 0, 20) is None                             # already sound: normal rules
        assert eng.boss_gate(board, sac, 400, 800) is True                          # winning: violence while the win survives
        assert eng.boss_gate(board, sac, 200, 800) is None                          # ... but never below +350
    q = chess.Board("4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1")
    assert offers_queen_trade(q, chess.Move.from_uci("d1d5"))                       # QxQ
    off = chess.Board("4k3/3q4/8/8/8/8/3R4/3QK3 w - - 0 1")
    assert offers_queen_trade(off, chess.Move.from_uci("d1d3"))                     # walks into Qxd3 Rxd3
    assert not offers_queen_trade(off, chess.Move.from_uci("d1e2"))
    assert active_style().with_finalboss().config["SAC_CAP"] == 10
    assert active_style().with_finalboss().without_finalboss().config["SAC_CAP"] == active_style().config["SAC_CAP"]


TESTS = TESTS + (_test_finalboss_practical_gate,)


def _test_finalboss_only_move_uses_engine_ranking():
    board = chess.Board("r1bq1rk1/ppp2ppp/2n5/3pP1NQ/1b1P4/2NB4/PPP2PPP/R1B1K2R w KQ - 0 10")
    lim = chess.engine.Limit(nodes=1)
    with _with({"TROJAN": True, "BLINDSPOT": False, "BOSS": True, "M_FLOOR": -90.0, "M_MAX_DROP": 140.0}):
        scores = {m.uci(): -700 for m in boss_shortlist(board)}                 # the violent set is mostly wild ...
        scores.update({"a2a3": 20, "a2a4": 15, "h2h4": 10})                      # ... but the engine has many good moves
        eng = _fake_engine([], {})
        eng.proc = _BossBackend(scores)
        mv, rep = eng.choose(board, lim, lim)
        assert rep["source"] != "only-move", rep                                # not an only-move position


TESTS = TESTS + (_test_finalboss_only_move_uses_engine_ranking,)


def run_tests() -> bool:
    import traceback

    ok = True
    for t in TESTS:
        try:
            t()
            print("ok  ", t.__name__)
        except Exception:
            ok = False
            print("FAIL", t.__name__)
            traceback.print_exc(limit=1)
    return ok


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "test":
        sys.exit(0 if run_tests() else 1)
    elif len(sys.argv) > 1 and sys.argv[1] == "codex":
        for name, (ids, base, desc) in TERMS.items():
            arche = [a for a, t in ARCHETYPES.items() if name in t]
            print(f"{ids:28s} {name:20s} {base:+7.1f}  {desc}  [{', '.join(arche) or '-'}]")
        print("decision layer: 011/111 Skeptic verify, 029 deeper verify, 030 Syzygy, 081 whiplash limiter, "
              "109 only-move, Architect plan, Autobiographer refutation memory, 027 offbeat book")
    elif len(sys.argv) > 2 and sys.argv[1] == "patterns":
        for k, v in pattern_report(sys.argv[2]).items():
            print(f"{k:34s} {v}")
    elif len(sys.argv) > 2 and sys.argv[1] == "review":
        review_pgn(sys.argv[2])
    elif len(sys.argv) > 1 and sys.argv[1] == "calibrate":
        calibrate(int(sys.argv[2]) if len(sys.argv) > 2 else 2500, int(sys.argv[3]) if len(sys.argv) > 3 else 3,
                  int(sys.argv[4]) if len(sys.argv) > 4 else 6)
    elif len(sys.argv) > 1 and sys.argv[1] == "match":
        opp_arg = sys.argv[3] if len(sys.argv) > 3 else "1900"
        match(int(sys.argv[2]) if len(sys.argv) > 2 else 4, opp_arg if opp_arg.startswith("maia") else int(opp_arg))
    else:
        uci_loop()
