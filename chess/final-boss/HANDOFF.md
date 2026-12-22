# HANDOFF — CHIMERA "Final Boss" (for the next Claude agent)

You are picking up a chess style-engine project. This folder is **self-contained**: it does not depend on the rest of
the UberBond repository, and the repository's long startup ritual is not needed to work on it.

## 1. Goal (the owner's words, distilled)

Build the **"Final Boss"**: a hybrid of CHIMERA's two presets that keeps
- **Trojan's results**: sound, human-trap play that wins about 90% or more against human-like opponents; and
- **Bloodbath's chaos**: many sacrifices, flank pawn storms, king walks, no queen trades, scorched-earth openings.

The owner explicitly said: maximum chaos, but keep Trojan's win rate, keep the killer instinct, don't lose. Stockfish
results do **not** matter to the owner; the benchmark is **Maia-2** (human-like) at 2400 and 2600.

## 2. Current state (verified)

| Item | State |
|---|---|
| Engine | [`engine/chimera.py`](engine/chimera.py), 7,669 lines. Select with UCI `Profile=finalboss` or env `CHIMERA_OPTIONS="Profile=finalboss"`. Default (no profile) is Trojan. |
| Tests | `python engine/chimera.py test` → **153/153 ok** (143 original tests unchanged, plus 10 new). |
| Win rate | **Met.** v7 went 11-1-0 against Maia-2 2400 and 11-1-0 against 2600. |
| Chaos | **Not met.** 2.2–2.5 sacrifices per game (target ≥ 4), flank pawns 12.8% (target ≥ 18%), queen-trade games 7–8/12 (target ≤ 2). |
| Full results | [`RESULTS.md`](RESULTS.md). Every version, every run, with folder names. |

Rules the owner set for this file (keep them):
- Never modify an existing unit test. If a test fails, fix the code or the compatibility shim.
- Don't change public function signatures. Adding a keyword with a default is fine.
- Keep every preset working: Trojan, Immortal, berserk, master2500, bloodbath, finalboss.

## 3. Architecture you need to know

The original (`engine/chimera_original.py`) was refactored in five steps the owner specified, then the final boss was
built on top. Line numbers below refer to `engine/chimera.py`.

| Concept | Where | What it does |
|---|---|---|
| Root-POV Win% boundary | `eval_root` ~L89 | Every engine score becomes `(root_cp, root_wp)` from the side to move. Mates map to ±(10000 − 10·n) with Win% 100/0. Style weights convert at **100 cp = 8 Win%** (`WP_PER_CP`). |
| Search + per-ply cache | `Chimera._search` ~L3051 | All backend calls go through here. Cache key: `(epd, is_repetition(2), depth, root_moves)`. Real Stockfish is always asked for MultiPV 20 (`ROOT_MULTIPV`), sliced in Python. |
| Immutable style | `class StyleProfile` ~L1569 | A frozen dataclass. Presets are `.with_trojan()` / `.with_immortal()` / `.with_berserk()` / `.with_master2500()` / `.with_finalboss()` and matching `.without_*()`. `TERMS`, `CONFIG`, `MATE_BONUS` and `SPEC_MAX_LOSS` are read-through views; writing to a view activates a new profile (copy-on-write). |
| Decision layer U(m) | `_decide_inner` ~L3556 | Two hard vetoes (`must_finish`, `draws_now` at Win% ≥ 45), then an admissibility budget, then **one** utility: `U = root_wp + style + terms + tiers`. Old stage filters are bounded tier terms in `CONFIG["U_TIERS"]` ~L1490. The Skeptic walks the ranking and verifies. |
| Stage rules as tiers | `stage_terms` ~L4158 | Threshold, rules 16/25/13/19, forced events and top-1 band, as tier terms instead of list filters. |
| Governor | `governor_proposal` ~L4253 | Accuracy governor, using the root 20-PV search (no extra wide search). |
| Bloodbath (parent) | `decide_bloodbath` ~L4398, `bloodbath_bonus` ~L2051 | Untouched separate pipeline (`Profile=bloodbath`). |

### The final boss pipeline (`CONFIG["BOSS"]`)

1. **Bloodbath front end.** `boss_shortlist` (~L2013) is the 30% most violent legal moves (`bloodbath_shortlist`) plus every pawn storm and king march (`is_storm`). These moves plus the engine's best are checked together by one root-restricted search at `BB_DEPTH`.
2. **Trojan's gate.** A move must pass `admissible()`: Trojan's −90 cp floor and 140 cp max drop, or one of the two boss gates in `boss_gate` (~L4081):
   - **Practical gate** (root eval in `BOSS_UNLEASH` = −250…+350): a violent move up to `BOSS_MAX_DROP` cp below the best (and above `BOSS_FLOOR`) is allowed if `practical_eval` (~L4043) finds it good enough over Maia-2's reply distribution, with refutation probability ≤ `BOSS_REFUTE_P`.
   - **Killer instinct** (root eval > +350): any violent move that keeps us ≥ `BOSS_WIN_KEEP` (+350) and loses ≤ `BOSS_WIN_DROP`.
3. **Bloodbath ranking.** `boss_utility` (~L2025) covers violence, the Bloodbath bonuses, carnage, `BOSS_SAC_CP` and `BOSS_STORM_CP`. It enters the Artist's own currency (× `BOSS_GAIN`, then × Recklessness × the showman weighting). `boss_carnage` (~L4101) is a 2-ply rollout for the top `BOSS_ROLLOUT` moves.
4. **Fallbacks and bans.** Moves outside the violent set get the `boss_calm` tier and are only played if nothing violent is admissible. `offers_queen_trade` (~L1985) adds the `boss_trade` tier unless we're ≥ `BOSS_TRADE_OK`.
5. **Trojan extras stay on.** Book, blind-spot traps, the spectacle-only governor, and `SAC_CAP` 10.

All boss knobs are `BOSS_*` keys in `CONFIG` (~L1495). You can override them per run without editing code:
`BOSS_OVERRIDES='{"BOSS_REFUTE_P":0.6}'`.

## 4. How to run

```bash
cd chess/final-boss
pip install chess                       # python-chess
# Stockfish on PATH (or CHIMERA_BACKEND=/path/to/stockfish)
pip install torch --index-url https://download.pytorch.org/whl/cpu   # CPU torch first ...
pip install numpy einops gdown pandas pyyaml pyzstd requests tqdm
pip install --no-deps maia2             # ... maia2's own pins drag in GBs of CUDA wheels
python engine/chimera.py test           # 153/153; downloads Maia-2 weights (~560 MB) to engine/maia2_models on first use

# a 12-game match of the final boss vs Maia-2 2400 (about 25 min on 4 cores)
OMP_NUM_THREADS=1 CHIMERA_OPTIONS="Profile=finalboss" python tools/run_match.py engine/chimera.py my_run 12 maia:2400
python tools/report.py my_run maia_k2400        # compare with the v7 baseline
```

Gotchas that cost real time:
- **Limit torch threads.** Without `OMP_NUM_THREADS=1–2`, parallel matches oversubscribe the CPU, and one run did 0 games in 10 minutes.
- **Register the module when loading by path.** `run_match.py` adds `sys.modules[name]` before `exec_module`; `@dataclass` requires it.
- **Old match logs have no summary.** `match()` used to `return score` before printing it; that's fixed, so older logs (e.g. `v0-original`) lack those lines.

## 5. What was tried, and what it taught

| Version | Idea | Outcome / lesson |
|---|---|---|
| v2 | Bloodbath as a small soft Win% term on top of Trojan | **Inaudible.** Style terms are hundreds of Win% (Recklessness × showman weighting). A 5–25 Win% term changes nothing; boss terms must enter the Artist's currency. |
| v2 (gain 4) | Same, at a much higher gain | Bloodbath's 300 cp king-march bonus dominated, and the engine walked its king instead of attacking. Fixed with `BOSS_KING_MIDDLEGAME`. |
| v3 | Real Bloodbath front end (violent shortlist → check → rank) behind Trojan's gate | Good results (11-1-0 at 2400), but still Trojan-like in style. The guardrails reject almost every violent move. |
| v4 | Practical gate (Maia-2 replies), queen-trade ban, sac cap 10 | 12-0 and 9-3-0, but the gate barely fired. |
| v5 | Sweep of sacrifice/storm bonuses and gate limits | **Invalid.** `ONLY_MOVE_RESCUE` compared the best move with the 2nd *violent* candidate, so it fired on about 1/3 of moves and skipped all boss logic. Fixed: only-move reads the real root ranking. |
| v6 | Same sweep after the fix | More risk did **not** raise sacrifices (1.6–2.1 per game); it caused losses (hot: 5-2-3). In level positions, sound-in-practice sacrifices are rare against a 2400 human model. |
| v7 | Killer instinct: stay violent while winning, as long as the win survives | 11-1-0 at both ratings; the gate decided 38–44 played moves per 12 games (vs ~4 before). Sacrifices are still only ~2.4 per game. |

## 6. Open problems, ranked by expected value

1. **Find what limits sacrifices.** Instrument which gate rejects violent candidates, and how often the Skeptic refutes them. Suspects: the Skeptic's `keeps_win` check and verification margin, `sac_allowed`, and the finisher (`must_finish`) taking over in won endgames. Use `tools/diag_violence.py` / `tools/gain_sweep.py` as templates. Don't loosen the knobs blindly; v6 shows that only buys losses.
2. **Queen trades (7–8/12).** Measure who initiates them first. If it's mostly the opponent, the fix is avoidance: keep the queen off squares where it can be traded, e.g. a `boss_trade` penalty on moves that allow `QxQ` next ply.
3. **Flank storms are stuck at ~13%.** Check whether storm moves are reaching admissibility at all, or dying in the `continue` / `shuffle` terms.
4. **More games.** 12-game runs can't separate versions. Run ≥ 40 games per version before claiming one beats another.
5. **Optional: verification depth.** On a real engine every call uses MultiPV 20, so Skeptic verifications are shallower at the same time budget. Consider letting `verify` use 1 line if strength matters.

## 7. Files in this folder

- `engine/chimera.py`: the final engine (Final Boss + refactor). `engine/chimera_original.py`: the version received at the start.
- `results/<version>/`: raw match logs, game PGNs and highlight-clip PGNs per run; see [`RESULTS.md`](RESULTS.md).
- `tools/`: `run_match.py`, `report.py`, `bench_calls.py` (backend calls per move), `diag_violence.py` and `gain_sweep.py` (position-level boss diagnostics).
- `history/`: the patch scripts that built each stage, in order. See [`history/README.md`](history/README.md).
