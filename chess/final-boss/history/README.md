# Development history

These scripts are the patches that transformed `engine/chimera_original.py` into `engine/chimera.py`, in order. They are
kept as a record of how each stage was built, not as a reproducible build: they expect a `work/chimera.py` next to them,
and a few small inline edits made between them are not captured here. The final file in `engine/` is the source of truth.

| Script(s) | Stage |
|---|---|
| `patch1.py` + `p1_profile.py`, `p1_shims.py` | Immutable `StyleProfile`, read-through views, preset shims |
| `patch2.py` + `p2_winpct.py`, `p2_methods.py`, `p2_tail.py`, `p2_blind.py` | `eval_root` Win% boundary; cached `_search`; pressure, bait and blind-spot on a shared tail search |
| `patch3.py` + `p3_decide.py`, `p3_gov.py` | Single-stage U(m) decision layer; governor from root PVs; progress gate |
| *(inline)* | tanh style saturation and tier spacing; `match()` return fix; refactor contract tests |
| `patch5.py` | v2 final boss: `StyleProfile.with_finalboss()`, `boss_utility` as a soft term |
| `patch6.py`, `patch7.py` | v2: boss score moved into the Artist's currency; middlegame king-march scaling |
| `patch8.py` | v3: Bloodbath front end (violent shortlist + root-restricted check) and the carnage rollout |
| `patch9.py` | v4: practical gate (`practical_eval`, `boss_gate`), queen-trade ban, sac cap 10 |
| `patch10.py` | storms and king marches join the violent set; `BOSS_SAC_CP` / `BOSS_STORM_CP` knobs; gate counter |
| *(inline)* | only-move rescue reads the real engine ranking (v5 bug fix) |
| `patch12.py` | v7: killer-instinct gate and final defaults |
