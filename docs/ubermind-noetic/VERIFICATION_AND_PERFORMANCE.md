# Verification and performance (measured 2026-12-04)

Environment: cloud Linux container, Node 22, headless Chromium + SwiftShader (software WebGL). Raw results ship as `verification/*.json`, with screenshots in `screenshots/`.

## Automated tests
- `tests/ubermind-noetic.test.mjs`: 7 tests, all pass, including an integration test against the real vault. It recounts 52 cards, 890 ideas, 81 Greene slots and 50 EQ lenses; checks #0625 and #0683 have distinct bodies; checks all 109 shards against their SHA-256; finds 0 duplicate IDs among 106,842 records; and confirms passage totals match.
- Full UberMind suite (`tests/ubermind-*.test.mjs` + thought-ocean): 421 / 424 pass. The 3 failures are pre-existing startup-context audit tests over CLAUDE.md imports and fail identically with this release's changes removed.
- A test found a real bug in lexical PCA: explained variance summed to 122% on low-rank input, due to Gram-Schmidt cancellation. It is fixed with re-orthogonalisation plus a zero-residual stop. The real vault's 5.6% figure was unaffected.

## Functional flow (desktop 1440×900 and mobile 390×844 touch, 0 page errors in both)
| Step | Result |
|---|---|
| Egyptian Arabic question "شريكي بيضحك عليا وعايز نسبة أكبر…" | situations: Partner or cofounder conflict + Emotion and manipulation + Long-term strategy; 19 primary lenses; 6 passages; counters C28, C46 |
| Audit of a thin answer | FAIL 0/100 with findings; core shows gaps and tear |
| Adversarial tomography | registered contradictions drawn in red; core tears |
| Invent: collide C28 × FM0001 | synthesis record with distinctive terms, verbatim falsifier, TEMPLATE questions |
| Read | exact passage PG1232·120 with file and line range |
| Control | live recount 52/890/81/50/6, 109 works, 105,657 / 105,657 passages, 4,930 links, 0 duplicate IDs, #0625 ≠ #0683 |
| Research "betrayal by a partner" | 60 results in 1 ms across 1,185 records and all 109 works |

## Performance
| Measure | Value | Note |
|---|---|---|
| Boot to interactive | 1.08 s | old single-page brain: 13–62 s |
| JS heap after boot | 25–38 MB | |
| JS heap, all 105,657 passages loaded and indexed | 233 MB | |
| Heap after 40 reason/select/layout cycles | 233.6 MB (+0.4) | no leak observed over the soak |
| Routing a question (all shards loaded) | 17–24 ms | was 6,105 ms before incremental BM25 |
| First Reason from cold (loads + indexes all shards) | 12–14 s software-rendered | was 47 s before the stem cache; the stem cache gives a ~6× faster tokenizer |
| Frame rate | 6–14 fps | **SwiftShader only; not representative of a GPU** |
| Noetic build | ~2.2 s | |
| Sizes | core 5.6 MB; 109 shards 65 MB (largest 2.9 MB); app code 94 KB | |

## Adversarial results
| Attack | Result |
|---|---|
| Bad indices (99999999, −5, "x") and unknown IDs | ignored, no crash |
| Empty or whitespace-only question | ignored (whitespace previously ran the pipeline: fixed) |
| 100 KB question | handled (13 events) |
| `<img onerror>` injection in a question | not executed; all text is escaped |
| Arabizi "ana mt5ane2 m3 shereki 3ashan el flos" | Partner conflict + Investing and risk |
| Greeting "sabah el 5eer" | General only (no false situations); the hook gives it no protocol |
| Collide with 0 records, or one record twice | refused with a message (previously threw: fixed) |
| Camera distance 1e9, 1e-9, NaN | clamped, recovers |
| WebGL2 unavailable | clear message pointing to Markdown vault and original page |
| One shard blocked | 108/109 loaded, no crash, visible in Control |
| `localStorage` throwing | collision still runs, with a "not saved" notice |
| Two Reason runs overlapping, or leaving mid-run | older timeline cancelled (previously interleaved and could leave the core in a stale state: fixed) |

## Honesty checks on visuals
- Every core state is triggered by a named event. Artistic motion is listed in Control → Motion honesty.
- Manifold caption prints its real explained variance.
- Lens relevance values and their origin are listed in the inspector.
- Passages have no position in Genesis or Manifold and are dimmed to 7% there instead of pretending.
