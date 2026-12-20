# Live model lineup for the farm agent — 2026-12-20

Source: OpenRouter public model list `https://openrouter.ai/api/v1/models`, pulled 2026-12-20 (448 models). Prices are OpenRouter list prices per 1M tokens (input/output). Quality on Egyptian Arabic and on our orchard photos is UNTESTED for every model below; the farm exam decides.

## Newest relevant releases (last ~3 weeks)
| Released | Model | $ in/out | Inputs |
|---|---|---|---|
| 2026-12-19 | prime-intellect/intellect-4 (also :free) | 0.10/0.40 | text |
| 2026-12-18 | google/gemini-helium (batch 0.75/3.75) | 1.50/7.50 | audio, image, video, text |
| 2026-12-17 | mistralai/mistral-5-flash | 0.105/0.30 | text, image |
| 2026-12-17 | mistralai/mistral-5-nano | 0.052/0.15 | text, image |
| 2026-12-14 | deepseek/deepseek-v4.1-flash-1214 | 0.034/0.60 | text, image |
| 2026-12-11 | openai/gpt-6.3-astra (batch 4/20) | 8/40 | text, image, audio |
| 2026-12-08 | meta/muse-ember-1.1 | 0.07/0.35 | text, image, video, audio |
| 2026-12-04 | qwen/qwen4-35b-a3b | 0.02/0.15 | text, image, video |

## Candidates per job (top 2–3 go into the farm exam)
| Job | Candidates | Notes |
|---|---|---|
| Routine Egyptian Arabic chat/logging | qwen4-35b-a3b, deepseek-v4.1-flash-1214, mistral-5-flash, claude-haiku-5.5 (0.10/0.50) | cheapest that passes wins |
| Voice notes in (audio) | meta/muse-ember-1.1, qwen3.8-omni-flash (0.15/0.47), xiaomi/mimo-v2.6-flash (0.14/0.28), gemini-3.5-flash-lite (0.30/2.50), Gemini Transcribe 1 direct (~$0.0019/min, see 04) | dialect accuracy is the gate |
| Photos/video frames | qwen4-35b-a3b, mistral-5-nano, thinkingmachines/inkling-2-mini (0.025/0.099), muse-ember-1.1 | batch overnight |
| Daily decisions | claude-sonnet-5.5 (2/10, batch 1/5), openai/gpt-6.2-sol (2/10, batch 1/5), google/gemini-helium (1.5/7.5, batch 0.75/3.75) | |
| Weekly deep review | claude-opus-5.5 (4/20, batch 2/10) | |
| Rare season strategy | claude-fable-5.2 (8/40), openai/gpt-6.3-astra (8/40), google/gemini-4-neon (3/15) | a few times a year |

## Estimated monthly model cost with this lineup
Routine ~$0.10–0.60 · audio ~$0.20–0.50 · vision ~$0.05–0.25 · decisions ~$1.5–3 (batch) · weekly review ~$1.5 · rare strategy ~$0.5 → **~$4–6/month**, plus server $0–7.

Caveats: OpenRouter charges a fee on credit purchases (amount to check). Provider data-retention/training policies differ; pick providers that do not train on inputs. Free (:free) models are rate-limited and are background-only.
