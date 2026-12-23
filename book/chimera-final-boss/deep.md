# CHIMERA Final Boss: how it really works

Written on 23 December 2026 after reading the source. Read in full: `engine/chimera.py`, `README.md`, `RESULTS.md`, `HANDOFF.md`, `history/README.md`, the five scripts in `tools/`. Read in part: `engine/chimera_original.py` (compared with the new file by program), the other history scripts, the logs and games in `results/`. No code was run, because the chess library is not installed here: **not tested**. [Back to the chapter](README.md).

## The short truth

**Style decides only about one move in four.** In the last 24 games, the style layer chose 24% and 25% of CHIMERA's moves (`results/v7-FINAL-BOSS`, the "move sources" line). The rest came from Stockfish's best move, from "only one good move", from the mate finisher, from deliberate accuracy spending, or from the opening book.

The score of 0.958 is real in the logs: 11 wins and 1 draw at each rating. It is much weaker evidence than it looks:

- There are only 12 games per rating. `RESULTS.md` itself says the error is about 0.1.
- The older Trojan setting scored 1.000 and 0.875 against 2400, and 1.000 against 2600. So Final Boss is **not** shown to be stronger than its parent.
- The only opponent is Maia-2, a program that imitates people. CHIMERA also uses Maia-2 to guess the opponent's replies (another variant of it). So it is partly built to beat this exact kind of player.
- Against Stockfish limited to 2400, early versions scored 0.208 and 0.083. The final version was **not tested** there.
- No human and no public server game is recorded.

## How one move is chosen

A **centipawn** is one hundredth of a pawn. **Win%** is the same judgement as a chance from 0 to 100.

1. `uci_loop` receives the position and the clock. `budget` gives the main search 35% of the move time and each check 14%.
2. `choose` calls `_decide_inner`. A tablebase (solved endgame) move or a book move wins at once, if a check does not reject the book move.
3. `root_search` asks Stockfish once for up to 20 moves with scores.
4. In Final Boss, `boss_shortlist` keeps the most violent 30% of legal moves, plus flank pawn pushes and king marches. Stockfish checks them at depth 8.
5. `imagine` adds unusual sacrifices, checks and king walks that Stockfish did not list.
6. Early exits: finish a won game (`must_finish`), refuse an immediate draw when Win% is at least 45, or play the only good move (150 centipawns better than the next).
7. `admissible` removes moves that lose too much.
8. Each remaining move gets one number: its Win%, plus points for style (`_utility`), plus larger bonuses or penalties from the founder's rules (`stage_terms`).
9. Some other modules may take over the choice: accuracy spending, a forced mate, a speculative sacrifice.
10. The "Skeptic" walks the top five and checks each one deeper. The first that passes is played. If all fail, it falls back to a safe engine move.

## How it decides to sacrifice

A move counts as a sacrifice when it gives up at least two pawns of material by a simple count (`material_given`, line 414). Sacrifices get extra points: the style weight, more after a long quiet stretch, and in Final Boss a bonus of 500.

Then it must pass a gate:

- Normally (the Trojan rule): never below −90 centipawns when a safer move exists, and never more than 140 worse than the best move.
- While the game is roughly level (−250 to +350), `boss_gate` may accept a move up to 600 worse. `practical_eval` must show that likely human replies keep the result good, and the chance of a refuting reply must be at most 0.55.
- While winning (above +350), any violent move is allowed if it stays at least at +350 and loses at most 500.
- At most 10 sacrifices a game.

The reported "2.3 sacrifices a game" (2.17 and 2.50) is the engine counting its own label. Nobody checked whether each one is a true sacrifice.

## How it pretends to be human

- A move that a strong human would rarely choose earns points ("unseen").
- It rewards traps where the natural reply is bad (`blind_spot`, `bait`, `pressure`).
- `governor_proposal` gives away some winning chance on purpose when its play is too accurate.
- A random "personality" per game, and odd openings.
- Through a chess program, it waits before answering: often 6 to 11 seconds (`think_window`, `plan_think`). The match tool does not wait.

If Maia-2 is missing, it silently uses a simple guess instead (`human_model`).

## What the history patches changed

The scripts in `history/` turned the received file into the final one. In order: fixed style profiles that switch cleanly; one Win% scale and a search cache; one single scoring step instead of many filters; then five tries at Final Boss. One serious bug appeared on the way: the "only move" test compared against violent moves only, so it fired far too often. It was fixed, and that test run (v5) is invalid.

## Watch out

All lines are in `engine/chimera.py` unless said.

- Line 4915 tells the chess program that `ImaginationWidth` starts at 12. It really starts at 8 (line 2781).
- Line 4889 offers a `SacRisk` setting. Nothing reads it.
- `DRAW_VETO_CP` (line 4542) and `DRAW_HUNTER_EXTRA` (line 4554) are defined and never used.
- Lines 4976 to 4993: the deliberate waiting can use up to 20% of the remaining clock in one move. In fast games this is risky. Not tested.
- Line 4864 claims 60 games against Maia 2200. I found no logs for them in `results/`.
- Starting the engine writes a memory file beside it (lines 2799 to 2816). It learns across games, so the same position may get a different move later. Its fixed "weakness" and favourite idea depend on that file or its folder path.
- `tools/run_match.py` fixes the engine's random seed, but the Maia opponent gets none (line 5238). A run cannot be repeated exactly.
- One second per move is the stated setting, but real time per move, with all extra checks, was not recorded.
- The goals are far from met: 12.8% flank pawn moves (goal 18%), and queens traded in 7 to 8 games of 12 (goal 2).
- The family targets fail badly: about 2.2 sacrifice-type patterns a game against a target of 5.5.

## If you want to change something

| Wish | Open |
|---|---|
| More or fewer sacrifices | `BOSS_*` values near line 1495, `boss_gate`, `sac_allowed` |
| Less queen trading | `offers_queen_trade`, `boss_utility` |
| Different style points | the `TERMS` table and `motifs` |
| Different openings | the repertoire lists and `book_move` |
| Time and waiting | `budget`, `think_window`, `plan_think`, the `HumanTiming` setting |
| Run a comparison | `tools/run_match.py`, then `tools/report.py`; use at least 40 games |
