# CHIMERA — Final Boss ♟️

A chess **style engine** speaking UCI: Stockfish supplies candidates and evaluations, and CHIMERA's own decision layer
chooses the move. **Final Boss** is its newest profile, a hybrid of the two strongest presets:

- **Trojan**: sound, hyper-weird, human-trap play (guardrails, blind-spot traps, an offbeat book);
- **Bloodbath**: violence first (the most violent moves, a carnage rollout, trade bans, king marches, pawn storms).

## Headline results vs Maia-2 (human-like), 12 games each

| | vs Maia-2 2400 | vs Maia-2 2600 | Sacrifices / game | Accuracy |
|---|---|---|---|---|
| Bloodbath | 0-0-12 (0.000) | — | 6.8 | 78.7% |
| Trojan | 10-1-1 (0.875) | 12-0-0 (1.000) | 1.8–2.4 | 84.7–84.8% |
| **Final Boss** | **11-1-0 (0.958)** | **11-1-0 (0.958)** | 2.2–2.5 | 83.2–85.5% |

Final Boss matches Trojan's win rate. It does **not** yet reach Bloodbath's chaos (target ≥ 4 sacrifices per game).
All versions and full metrics: [`RESULTS.md`](RESULTS.md). To continue the work: [`HANDOFF.md`](HANDOFF.md).

## Quick start

```bash
cd chess/final-boss
pip install chess                        # + Stockfish on PATH; Maia-2 optional (see HANDOFF.md §4)
python engine/chimera.py test            # 153/153
python engine/chimera.py                 # UCI engine for any chess GUI; then: setoption name Profile value finalboss
CHIMERA_OPTIONS="Profile=finalboss" python engine/chimera.py match 12 maia:2400
```

| Folder | Contents |
|---|---|
| `engine/` | `chimera.py` (final) and `chimera_original.py` (as received) |
| `results/` | logs + PGNs for every version: v0 original → v7 FINAL BOSS, plus Bloodbath |
| `tools/` | match runner, report generator, diagnostics |
| `history/` | the patch scripts that built each stage |

---

## بالعربي

**CHIMERA** إنجن شطرنج بأسلوب لعب خاص، و**Final Boss** هو البروفايل الجديد. بيجمع بين:
- **Trojan**: لعب سليم وفخاخ للبشر، وده اللي بيكسب.
- **Bloodbath**: هجوم وعنف وتضحيات، بس لوحده بيخسر كل الماتشات.

**النتيجة** ضد Maia-2، اللي بيلعب زي البشر:
- قدام 2400: كسب 11، تعادل 1، خسر 0.
- قدام 2600: نفس النتيجة، 11 كسب وتعادل واحد ومفيش خسارة.

ده نفس مستوى Trojan في الكسب. **لسه مش واصل** لعدد التضحيات اللي بيعملها Bloodbath: بيضحي حوالي 2.4 مرة في الماتش، والهدف 4 أو أكتر.

- كل النسخ ونتايجها في [`RESULTS.md`](RESULTS.md).
- لأي إيجنت هيكمل الشغل: [`HANDOFF.md`](HANDOFF.md)، وفيه اللي اتعمل واللي فشل وليه، والخطوات الجاية بالترتيب.
