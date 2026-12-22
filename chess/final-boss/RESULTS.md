# CHIMERA — every version and its results

All numbers below were parsed from the logs and PGNs in [`results/`](results/) with
`python tools/report.py <tag> ...`. Nothing here is estimated.

## Test conditions (identical for every Maia-2 row)

| Setting | Value |
|---|---|
| Opponent | **Maia-2** (CSSLab), *rapid* model, rating 2400 or 2600, moves **sampled** from its predicted human distribution (`MaiaOpponent`, `greedy=False`) |
| Opponent opening | Stockfish main-line theory for the first 20 plies (Maia-2 was not trained on moves 1–10) |
| CHIMERA time | 1.0 s per move, `SEARCH_SHARE` 0.35 of it for the main search |
| CHIMERA human model | Maia-2 *blitz* (its own brain-fry / blind-spot opponent model) |
| Games per run | 12 (sweeps: 10), colours alternate, engine seed 21 |
| Max game length | 200 plies |
| Move review | Stockfish 16, 150 000 nodes per position (accuracy = Lichess formula) |
| Hardware | 4 CPU cores, Stockfish `Threads=1`, torch `OMP_NUM_THREADS=1–2` |

**Sample size warning:** 12 games gives a standard error of roughly ±0.1 on the score. A one- or two-game
difference between two rows is noise. Treat the style metrics the same way.

## Column definitions

- **W-D-L / score**: from CHIMERA's side.
- **acc / opp**: mean per-game Lichess accuracy of CHIMERA / the opponent.
- **sacs**: sacrifices per game, as counted by `match()` (the `"sacrifice"` motif on a played move).
- **checks, king, flank**: share of CHIMERA's own moves that give check, move the king (not castling), or move an a/b/g/h-file pawn.
- **qtrade**: games containing any queen-for-queen capture, **by either side**.
- **gate**: played moves that only the final boss's practical / killer-instinct gate admitted (`-` = not instrumented in that version).
- **bl/oppbl**: blunders by CHIMERA / by the opponent (Stockfish review).

## Main table — vs Maia-2 (human-like)

| Version | Folder | Run | vs | W-D-L | Score | acc | opp | sacs | checks | king | flank | qtrade | plies | gate | bl / opp bl |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| v0 original (as received, Trojan default) | `v0-original` | maia_orig | 2400 | 12-0-0 | 1.000 | 84.5 | 75.3 | 1.8 | 10.0 | 11.9 | 14.0 | 7/12 | 86 | - | - |
| v1 refactor, Trojan (default profile) | `v1-refactor-trojan` | maia_new | 2400 | 10-1-1 | 0.875 | 84.7 | 71.6 | 1.8 | 13.4 | 15.6 | 12.8 | 5/12 | 84 | - | 7 / 21 |
| v1 refactor, Trojan | `v1-refactor-trojan` | maia_troj2600 | 2600 | 12-0-0 | 1.000 | 84.8 | 75.1 | 2.4 | 14.7 | 7.7 | 13.9 | 6/12 | 82 | - | 6 / 24 |
| **Bloodbath** (`Profile=bloodbath`) | `bloodbath` | maia_bloodbath2400 | 2400 | **0-0-12** | **0.000** | 78.7 | 98.7 | **6.8** | 8.3 | **29.3** | **23.3** | 0/12 | 45 | - | 0 / 0 |
| v2 boss: soft terms, gain 0.5 | `v2-boss-soft-terms` | maia_boss2400 | 2400 | 9-0-3 | 0.750 | 85.7 | 80.6 | 1.3 | 14.7 | 15.4 | 11.6 | 9/12 | 97 | - | 4 / 17 |
| v2 boss: soft terms, gain 0.5 | `v2-boss-soft-terms` | maia_boss2600 | 2600 | 9-1-2 | 0.792 | 84.5 | 78.0 | 2.1 | 10.7 | 17.5 | 11.6 | 9/12 | 110 | - | 15 / 23 |
| v2 boss: soft terms, gain 4.0 | `v2-boss-soft-terms` | maia_boss4_2400 | 2400 | 10-0-2 | 0.833 | 87.1 | 79.4 | 2.4 | 11.5 | 19.7 | 13.1 | 6/12 | 91 | - | 7 / 21 |
| v2 boss: soft terms, gain 4.0 | `v2-boss-soft-terms` | maia_boss4_2600 | 2600 | 9-3-0 | 0.875 | 85.2 | 76.6 | 2.0 | 13.9 | 15.4 | 10.6 | 6/12 | 91 | - | 11 / 26 |
| v3 boss: Bloodbath front end + Trojan gate | `v3-boss-bloodbath-frontend` | maia_hyb2400 | 2400 | 11-1-0 | 0.958 | 86.8 | 80.2 | 1.4 | 17.4 | 13.3 | 11.1 | 8/12 | 98 | - | 11 / 24 |
| v3 boss: Bloodbath front end + Trojan gate | `v3-boss-bloodbath-frontend` | maia_hyb2600 | 2600 | 9-0-3 | 0.750 | 86.5 | 77.9 | 2.3 | 15.0 | 11.9 | 10.5 | 8/12 | 81 | - | 8 / 15 |
| v4 boss: unleashed (practical gate, trade ban, sac cap 10) | `v4-boss-unleashed` | maia_unl2400 | 2400 | 12-0-0 | 1.000 | 84.2 | 72.8 | 1.9 | 18.8 | 11.6 | 11.2 | 3/12 | 88 | - | 15 / 24 |
| v4 boss: unleashed | `v4-boss-unleashed` | maia_unl2600 | 2600 | 9-3-0 | 0.875 | 86.3 | 78.6 | 2.8 | 16.1 | 15.8 | 9.5 | 3/12 | 105 | - | 14 / 22 |
| v5 sweep "mid" (only-move bug present) | `v5-sweep-onlymove-bug` | maia_sw_mid | 2400 | 8-2-0 | 0.900 | 85.1 | 75.8 | 1.2 | 13.1 | 14.0 | 13.3 | 4/10 | 84 | 4 | 7 / 15 |
| v5 sweep "hot" (only-move bug present) | `v5-sweep-onlymove-bug` | maia_sw_hot | 2400 | 10-0-0 | 1.000 | 85.3 | 71.4 | 2.2 | 18.4 | 15.8 | 12.7 | 7/10 | 91 | 3 | 7 / 20 |
| v5 sweep "max" (only-move bug present) | `v5-sweep-onlymove-bug` | maia_sw_max | 2400 | 8-0-2 | 0.800 | 85.7 | 81.5 | 1.7 | 13.1 | 24.0 | 12.8 | 5/10 | 105 | 4 | 10 / 18 |
| v6 sweep "mid" (bug fixed) | `v6-sweep-onlymove-fixed` | maia_f_mid | 2400 | 8-2-0 | 0.900 | 84.6 | 77.6 | 1.6 | 13.6 | 22.4 | 8.5 | 6/10 | 89 | 7 | 7 / 20 |
| v6 sweep "hot" (bug fixed) | `v6-sweep-onlymove-fixed` | maia_f_hot | 2400 | 5-2-3 | 0.600 | 83.1 | 81.2 | 2.0 | 12.1 | 21.6 | 10.4 | 5/10 | 92 | 4 | 9 / 16 |
| v6 sweep "max" (bug fixed) | `v6-sweep-onlymove-fixed` | maia_f_max | 2400 | 10-0-0 | 1.000 | 84.7 | 72.4 | 2.1 | 16.2 | 13.7 | 15.6 | 7/10 | 87 | 10 | 8 / 17 |
| **v7 FINAL BOSS (killer instinct)** | `v7-FINAL-BOSS` | maia_k2400 | 2400 | **11-1-0** | **0.958** | 85.5 | 77.3 | 2.2 | 13.4 | 18.1 | 12.8 | 8/12 | 92 | **44** | 10 / 24 |
| **v7 FINAL BOSS (killer instinct)** | `v7-FINAL-BOSS` | maia_k2600 | 2600 | **11-1-0** | **0.958** | 83.2 | 68.9 | 2.5 | 13.6 | 15.7 | 12.9 | 7/12 | 93 | **38** | 12 / 24 |

Sweep settings (passed via `BOSS_OVERRIDES`; each log's first line shows them):

| Sweep | BOSS_SAC_CP | BOSS_STORM_CP | BOSS_REFUTE_P | BOSS_MAX_DROP | BOSS_UNLEASH | BOSS_FLOOR |
|---|---|---|---|---|---|---|
| mid | 150 | 100 | 0.35 | 350 | (-150, 300) default | -300 default |
| hot | 300 | 200 | 0.45 | 450 | (-200, 400) | -300 default |
| max | 500 | 300 | 0.55 | 600 | (-250, 450) | -400 |

The final boss (v7) ships with the "max" values as defaults, `BOSS_UNLEASH = (-250, 350)`, plus the killer-instinct
gate (`BOSS_WIN_KEEP` 350, `BOSS_WIN_DROP` 500).

## Secondary table — vs Stockfish limited to 2400 Elo (not human-like)

12 games, 0.4 s per move, review as above. Kept for completeness; the founder's target opponent is human-like.

| Version | Folder | W-D-L | Score | Performance |
|---|---|---|---|---|
| v0 original | `v0-original` (`orig.log`) | 2-1-9 | 0.208 | ~2168 |
| v1 refactor (Trojan) | `v1-refactor-trojan` (`new.log`) | 0-2-10 | 0.083 | ~1983 |

At 12 games this difference is inside the noise. The plausible cause, if real, is that the refactor asks Stockfish for 20
lines on every call (MultiPV fixed at 20), so verifications at the same time budget search less deeply.

## Final boss vs its two parents (Maia-2 2400 unless noted)

| | Bloodbath | Trojan | **Final boss** | Founder target |
|---|---|---|---|---|
| Score vs 2400 | 0.000 | 0.875 | **0.958** | ≥ 0.875 — met |
| Score vs 2600 | — | 1.000 | **0.958** | ≥ 0.875 — met |
| Sacrifices / game | 6.8 | 1.8–2.4 | 2.2–2.5 | ≥ 4 — **not met** |
| Flank pawn moves | 23.3% | 12.8–13.9% | 12.8–12.9% | ≥ 18% — **not met** |
| King moves | 29.3% | 7.7–15.6% | 15.7–18.1% | more — partly |
| Queen-trade games | 0/12 | 5–6/12 | 7–8/12 | ≤ 2/12 — **not met** |
| CHIMERA accuracy | 78.7% | 84.7–84.8% | 83.2–85.5% | — |

## What the data says

1. **Trojan-level winning is achieved.** v7 went 22-2-0 over 24 games against Maia-2 2400 and 2600.
2. **Bloodbath-level chaos is not.** Across every variant, sacrifices stayed at 1.2–2.8 per game. Raising the risk knobs
   (v6 sweep) did not raise sacrifices; it produced losses (the "hot" setting went 5-2-3). Against a 2400-level human
   model, nearly every sacrifice from a level position is either refuted or declined.
3. **Bloodbath alone is chaos without results**: 0-12, and Maia-2 played at 98.7% accuracy against it (zero blunders).
4. **Queen trades went up, not down.** The ban covers only our own trade offers; the opponent can still trade queens
   itself. Who initiates the trades has not been measured.
5. **v5 was invalid as a boss test.** An only-move rule fired on ~1/3 of moves and bypassed all boss logic; fixed in v6.
