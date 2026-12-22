# Ergo expert-weight structure: is there hidden redundancy to compress?

Date: 2026-12-02. Truth class: MEASURED (weight-space only, 3 of 63 MoE layers, 32 of 256 experts each).
Source: real MXFP4 weights from `Amazon-FMR/Ergo` (shards 7, 33, 60), fetched by HTTP range requests
(`fetch.py`) and dequantized in NumPy (`analyze.py`). No model was run; no spend.

## Question
If Ergo's 256 experts per layer were "one shared core + small low-rank deltas", the 1.1T model could
shrink by 10-50x and stream fast on a 16 GB phone. Is that true?

## Results (energy = squared Frobenius norm captured)

| Layer | Matrix | Mean-expert energy | Pairwise cosine | Own rank-1024 energy | Rank-2048 | Shared 2048-dim subspace |
|---|---|---|---|---|---|---|
| 5  | up   | 4.5% | 0.014 | 77% | 95% | 64% |
| 5  | down | 3.2% | 0.001 | 77% | 95% | 59% |
| 31 | up   | 4.1% | 0.010 | 57% | 83% | 44% |
| 31 | down | 3.2% | 0.001 | 56% | 82% | 43% |
| 58 | up   | 3.8% | 0.007 | 55% | 81% | 39% |
| 58 | down | 3.2% | 0.001 | 57% | 82% | 47% |
| random Gaussian 4096x8192 | - | - | ~0 | 51% | 79% | - |

Other observation: every expert in a layer has an identical weight norm (coefficient of variation 0.000),
so expert weights appear norm-constrained by design.

## Conclusion
- Experts are nearly orthogonal; there is no shared core (mean expert holds 3-4.5% of energy).
  Expert merging would discard most of the information.
- Middle and late layers are only slightly more compressible than random matrices. Only early layers
  show useful low-rank structure, and even there rank 2048 (half the parameters) is needed for 95%.
- Verdict: `FALSIFIED` — Ergo has no large hidden weight redundancy that would let full intelligence fit
  and run fast in 16 GB. Remaining paths are cloud Ergo, distillation into a small model, or the best
  native small model.

## Limits
Weight energy is not functional loss. Activation-aware (data-weighted) SVD can do better than these
numbers, and router statistics on real prompts could show some experts are rarely used. Both need
forward passes on a large machine and were not run.
