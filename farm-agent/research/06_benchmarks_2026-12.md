# Benchmark scout, 2026-12-20

Read on 2026-12-20. Tags: **DIRECT** = page read with WebFetch (page itself undated unless stated); **SNIPPET** = taken from search-result text only; **UNVERIFIED** = could not read the primary page or the figure is self-reported.

## 1. Caveats that matter

- **Index version conflict.** The Artificial Analysis (AA) leaderboard page (DIRECT, undated) shows Claude Opus 5.5 at 55 and GPT-6.2 Sol at 54. The AA v5 article of 2026-10-27 (DIRECT) shows Opus 5.5 at 58 and GPT-6 Astra at 57. Do not mix these two sets of numbers.
- **Name mapping is mine, not verified.** OpenRouter slugs were matched to AA display names by inference. Rows marked "no AA match" were not found on the page.
- **AA gives cost per task, not per-token price.** Per-token prices were not read. Speed is "first answer token (s)" and "time per task (min)" as labelled on the page.
- **arena.ai returned HTTP 403.** LMArena figures are SNIPPET only.

## 2. Artificial Analysis Intelligence Index (AA leaderboard, DIRECT, undated)

| OpenRouter name | AA row | Index | Cost/task USD | Time/task min | First answer token s |
|---|---|---|---|---|---|
| claude-fable-5.2 | Claude Fable 5.2 Max | 62 | 32.63 | 50.8 | 258.6 |
| gpt-6.3-astra | GPT-6.3 Astra Max | 61 | 8.06 | 16.4 | 170.5 |
| gemini-4-neon | Gemini 4 Neon Xhigh | 59 | 7.52 | 20.3 | 57.0 |
| claude-opus-5.5 | Claude Opus 5.5 Max | 55 | 12.22 | 28.6 | 371.5 |
| gemini-helium | Gemini Helium Xhigh | 55 | 3.80 | 11.3 | 27.7 |
| gpt-6.2-sol | GPT-6.2 Sol Max | 54 | 1.14 | 11.4 | 108.3 |
| claude-sonnet-5.5 | Claude Sonnet 5.5 Max | 52 | 12.25 | 38.0 | 259.1 |
| gemini-4-hydrogen | Gemini 4 Hydrogen Xhigh | 50 | 3.61 | 14.1 | 38.9 |
| claude-haiku-5.5 | Claude Haiku 5.5 Max | 34 | 2.28 | 18.1 | 166.2 |
| kimi (K3.1 Pro) | Kimi K3.1 Pro | 43 | 4.59 | 38.0 | 156.2 |
| minimax-m4 | MiniMax-M4 Max | 43 | 1.91 | 37.2 | 123.5 |
| qwen4-max | Qwen4 Max | 39 | 3.72 | 23.8 | 76.4 |
| deepseek-v4.1-flash | DeepSeek V4.1 Flash 1214 Max | 38 | 0.97 | 16.4 | 28.6 |
| glm-5.4 | GLM-5.4 Max | 37 | 6.62 | 14.8 | 40.2 |
| mistral-5-flash | Mistral 5 Flash Max | 37 | 0.99 | 12.0 | 45.9 |
| muse-ember-1.1 | Muse Ember 1.1 Max | 37 | 0.088 | 6.6 | 12.4 |
| mistral-5-nano | Mistral 5 Nano Max | 33 | 0.56 | 6.8 | 25.5 |
| muse-glimmer-1.5 | Muse Glimmer 1.5 Xhigh | 31 | -- | -- | -- |
| qwen4-35b-a3b | Qwen4 35B A3B Xhigh | 24 | 0.71 | 46.4 | 43.8 |
| xiaomi mimo-v2.6-flash | only MiMo-V2.6-Pro row (27, $0.32) | -- | -- | -- | -- |
| gemini-3.5-flash-lite, qwen3.8-omni-flash, prime-intellect intellect-4 | no AA match found | -- | -- | -- | -- |

Coding and agentic composites were not on the page. AA v5 article (DIRECT, 2026-10-27) gives benchmark-level results only: FrontierCode 2.0 coding: Opus 5.5 46%; GPT-6 Astra, GPT-6.1 Terra, Sonnet 5.5 42%; DeepSeek V4.1 Flash 1017 28%. Terminal-Bench 4.0: Kimi K3.1 Pro 67%.

v5 index scores (DIRECT, article 2026-10-27): Opus 5.5 58; GPT-6 Astra 57; GPT-6.1 Sol 55; Gemini 4 Argon 50; Kimi K3.1 Pro 46; Haiku 5.5 36; DeepSeek V4.1 Flash 1017 32; GLM-5.3 32.

## 3. LMArena (SNIPPET, arena.ai, Dec 2026)

- Math board, dated 2026-12-15: Gemini 4 Argon (High) 1532; Claude Fable 5.1 (Max) 1528.
- Longer-query board: Gemini 4 Carbon (High) 1550; Gemini 4 Argon (High) 1545; GPT-6.3 Astra (Max) 1531.
- Overall text and vision ranks: not retrieved. Vision: UNVERIFIED for all candidates.

## 4. Arabic

- **Arabic LLMs.** AA Multilingual Arabic page (SNIPPET, undated, shows older models): Gemini 3.1 Pro 93; Opus 4.6 92. Stale; not used for ranking.
- QIMMA Arabic leaderboard, April 2026 (SNIPPET): Qwen3.5-397B-A17B 68.06, rank 1. No named candidate in its top 10 was seen.
- HELM Arabic Enterprise, May 2026 (SNIPPET): Arabic.AI LLM-X 0.826, top. Tested models did not include the named candidates.
- OALL current table, AraGen and BALSAM: **not retrieved** (UNVERIFIED).

- **Arabic STT.** Open Universal Arabic ASR leaderboard via Cohere post, 2026-07-07 (DIRECT):
  - Cohere Transcribe Arabic: average WER 25.87; Egyptian (Cohere internal, Table 2) 19.16.
  - OmniASR-LLM-7B: average 28.32; Egyptian 21.38.
  - Cohere Transcribe: average 30.67; Egyptian 24.64.
  - Whisper v3 Large: average 36.86; Egyptian 28.25.
- Sada-ASR arXiv 2611.19512 (SNIPPET): Egyptian WER 9.48 for an unnamed top entry. Audar-ASR-V1-Turbo named as leaderboard best on 2026-10-10 (UNVERIFIED).
- QwenCleo-ASR, PyPI (self-reported, UNVERIFIED): Egyptian plus code-switch WER 19.85 on its own test set.
- AA Speech-to-Text (DIRECT, undated): top English-set WER about 1.7–2.4%. No Arabic figure.
- **Arabic TTS.** No independent 2026 ranking found. Habibi arXiv 2601.13802 (self-reported) reports beating ElevenLabs Eleven v3 (alpha) on six dialect sets. NileTTS arXiv 2602.15675 is an Egyptian XTTS v2 fine-tune (SNIPPET).

## 5. Implications for the farm agent

Price basis: AA cost per task. Quality ranks are not Egyptian-specific. Every candidate must be tested on Egyptian Arabic before live use.

| Job | Shortlist (evidence) | Cheapest reasonable option | Notes |
|---|---|---|---|
| Egyptian Arabic chat | GPT-6.2 Sol (54, $1.14); Gemini Helium Xhigh (55, $3.80) | DeepSeek V4.1 Flash (38, $0.97); Mistral 5 Flash (37, $0.99) | No Egyptian score for any named model. Run a 50-prompt Egyptian eval before choosing. |
| Voice transcription | Cohere Transcribe Arabic (WER 25.87 avg, Egyptian 19.16, DIRECT via Cohere post) | Whisper v3 Large is the older baseline (Egyptian 28.25) | Speech-to-text is not in the LLM list above. Audar-ASR-V1-Turbo is unverified. |
| Photo / vision | Gemini Helium Xhigh (vision not verified) | Gemini 4 Hydrogen (50, $3.61) | Vision evidence is SNIPPET only (Gemini 4 leads Arena boards). Test on farm photos. |
| Daily decisions | GPT-6.2 Sol (54, $1.14/task) | Muse Ember 1.1 (37, $0.088/task) | Best top-tier value on AA. Muse Ember is very cheap but weaker. |
| Weekly deep review | Gemini 4 Neon Xhigh (59, $7.52) | GPT-6.3 Astra Max (61, $8.06) | Fable 5.2 (62) costs $32.63/task. Poor value for a weekly job. |

Recommended first test set: GPT-6.2 Sol and DeepSeek V4.1 Flash for chat; Gemini Helium for vision; Cohere Transcribe Arabic for speech; Gemini 4 Neon for the weekly review. Each choice is an evidence-backed shortlist, not a validated pick.

Sources: https://artificialanalysis.ai/leaderboards/models (DIRECT, undated, read 2026-12-20); https://artificialanalysis.ai/articles/artificial-analysis-intelligence-index-v5 (2026-10-27); https://artificialanalysis.ai/speech-to-text (DIRECT, undated); https://huggingface.co/blog/CohereLabs/cohere-transcribe-arabic-07-2026-release (2026-07-07); https://arena.ai/leaderboard (403, not read); arena math and longer-query boards (SNIPPET, 2026-12-15 per snippet); https://arxiv.org/pdf/2611.19512 (SNIPPET); https://arxiv.org/abs/2601.13802 (SNIPPET); https://arxiv.org/abs/2602.15675 (SNIPPET); https://huggingface.co/blog/tiiuae/qimma-arabic-leaderboard (SNIPPET, Apr 2026); https://crfm.stanford.edu/2026/05/26/helm-arabic-enterprise.html (SNIPPET, May 2026).
