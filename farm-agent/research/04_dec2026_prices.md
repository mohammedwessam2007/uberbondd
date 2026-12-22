# Price scout: late-2026 prices for the farm agent (seen 2026-12-20)

Legend: **OFFICIAL** = fetched from the vendor's own page today. **SNIPPET** = search-result text only, not fetched. **UNVERIFIED** = conflicting or secondary sources; check before budgeting. Prices are USD. Nothing was signed up for or purchased.

## 1. LLMs (per 1M tokens: input / output)

| Model | Input | Output | Cache hit | Batch in / out | Image / audio input | Source (date seen) |
|---|---|---|---|---|---|---|
| Claude Haiku 5.5 (prompts up to 100K) | $0.10 | $0.50 | $0.01 | $0.05 / $0.25 | Not stated on pricing page: UNVERIFIED | [platform.claude.com/docs/en/about-claude/pricing](https://platform.claude.com/docs/en/about-claude/pricing) (OFFICIAL, 2026-12-20; page has no date) |
| Claude Sonnet 5.5 | $2.00 | $10.00 | $0.10 | $1 / $5 | UNVERIFIED | same |
| Claude Opus 5.5 | $4.00 | $20.00 | $0.20 | $2 / $10 | UNVERIFIED | same |
| Claude Fable 5.2 | $8.00 | $40.00 | $0.20 | $4 / $20 | UNVERIFIED | same |
| Gemini 3.1 Flash-Lite | $0.25 text/image/video; $0.50 audio | $1.50 | $0.025 (audio $0.05) | $0.125 / $0.75 | Yes (audio, image, video) | [aistudio.google.com/docs/pricing](https://aistudio.google.com/docs/pricing) (OFFICIAL, 2026-12-20; redirect from ai.google.dev) |
| Gemini 3.5 Flash-Lite | $0.30 | $2.50 | $0.03 | $0.15 / $1.25 | Yes (incl. audio) | same |
| Gemini 3.8 Flash | $0.75 to 2026-12-31, then $1.50 | $3.75, then $7.50 | $0.075 | $0.375 / $1.875 | Yes | same |
| GPT-5.4 nano | $0.20 | $1.25 | $0.02 | $0.10 / $0.625 | UNVERIFIED | [developers.openai.com/api/docs/pricing](https://developers.openai.com/api/docs/pricing) (OFFICIAL, 2026-12-20; no effective date on mini/nano) |
| GPT-5.4 mini | $0.75 | $4.50 | $0.075 | $0.375 / $2.25 | UNVERIFIED | same |
| DeepSeek V4-Flash | $0.14 miss (reports of rises to $0.22 off-peak / $0.44 peak) | $0.28 | $0.0028 | not listed | Text only | SNIPPET/UNVERIFIED: [api-docs.deepseek.com/quick_start/pricing](https://api-docs.deepseek.com/quick_start/pricing); sources conflict |
| Qwen (qwen-max / Qwen3.7-Plus) | $1.60 (max); $0.40 (3.7-Plus, secondary) | $6.40 (max); $1.60 (3.7-Plus) | n/a | 50% batch (max) | Check model | SNIPPET/UNVERIFIED: [alibabacloud model-pricing](https://www.alibabacloud.com/help/en/model-studio/model-pricing); regional snippets disagree |

**Cheapest capable option:** Gemini 3.1 Flash-Lite or Claude Haiku 5.5 (both about $0.10 to $0.25 input). Haiku 5.5 is cheapest for cache-heavy prompts. Gemini Flash-Lite is the only one above with explicit audio input pricing.

Cost note: Haiku 5.5 price doubles above 100K prompt tokens. Claude 4.7+ tokenizers produce about 30% more tokens for the same text (official page).

## 2. Speech-to-text (Egyptian Arabic)

| Option | Price | Source (date seen) | Egyptian dialect |
|---|---|---|---|
| Gemini Transcribe 1 | ~$0.0019 per audio minute (input $1.25 per 1M audio tokens) | [aistudio.google.com/docs/pricing](https://aistudio.google.com/docs/pricing) (OFFICIAL, 2026-12-20) | Not verified |
| OpenAI gpt-4o-mini-transcribe | $0.003 per minute | [developers.openai.com/api/docs/pricing](https://developers.openai.com/api/docs/pricing) (OFFICIAL, 2026-12-20) | Not verified; retirement reported Feb 2027 (UNVERIFIED) |
| OpenAI gpt-transcribe | $0.0045 per minute | same (OFFICIAL) | Not verified |
| ElevenLabs Scribe v2 / v3 (batch) | $0.20 per hour (~$0.0033/min); 4.5 h free | [elevenlabs.io/pricing/api](https://elevenlabs.io/pricing/api) (OFFICIAL, 2026-12-20) | Arabic support not confirmed on page |
| Deepgram Nova-3 monolingual (Arabic model launched Jan 2026) | $0.0043 to $0.0077 per minute (sources disagree) | SNIPPET/UNVERIFIED: [deepgram.com/pricing](https://deepgram.com/pricing) (rate table not indexed) | Arabic monolingual model covers 17 regional variants (blog, UNVERIFIED pricing) |
| Azure AI Speech | Per-hour rates not extracted (prices hidden in search) | SNIPPET: [azure.microsoft.com/pricing/details/speech](https://azure.microsoft.com/pricing/details/speech) | ar-EG support not confirmed; 5 free audio hours/month (snippet) |

**Cheapest viable:** Gemini Transcribe 1 (about $0.11/hour) or gpt-4o-mini-transcribe ($0.18/hour). Test both on real Egyptian recordings; neither dialect accuracy is verified here.

## 3. Text-to-speech (Egyptian Arabic voices)

| Option | Price | Source (date seen) |
|---|---|---|
| ElevenLabs Turbo / Flash | $0.04 per 1K characters | [elevenlabs.io/pricing/api](https://elevenlabs.io/pricing/api) (OFFICIAL, 2026-12-20) |
| ElevenLabs v3 / v4 / Multilingual v2 | $0.08 per 1K characters | same (OFFICIAL) |
| ElevenLabs free allowance | 10K chars (v4/v3), 20K chars (Turbo) | same (OFFICIAL) |
| OpenAI gpt-4o-mini-tts | $0.60 per 1M text input tokens; $12.00 per 1M audio output tokens | [developers.openai.com/api/docs/pricing](https://developers.openai.com/api/docs/pricing) (OFFICIAL). Retirement Jan 6 2027 reported (UNVERIFIED) |
| Gemini 3.8 Flash-Lite TTS | text $0.50 then $1.00 per 1M; audio out $6.00 then $12.00 per 1M | [aistudio.google.com/docs/pricing](https://aistudio.google.com/docs/pricing) (OFFICIAL) |
| Azure ar-EG neural voices | Per-character billing; rates hidden in search; 0.5M chars/month free (snippet) | SNIPPET: [azure.microsoft.com/pricing/details/speech](https://azure.microsoft.com/pricing/details/speech) |

Egyptian Arabic voice quality is not verified for any vendor. ElevenLabs and Azure have the most Arabic voice options; Gemini and OpenAI TTS need listening tests.

## 4. WhatsApp Business Platform (Egypt)

| Item | Rate / rule | Source (date seen) |
|---|---|---|
| Billing model | Per delivered business-initiated message since 2025-07-01; user-initiated messages are free | [developers.facebook.com/docs/whatsapp/pricing](https://developers.facebook.com/docs/whatsapp/pricing) (OFFICIAL, 2026-12-20) |
| Service messages (24-hour window) | Free for first 1,000 per business number per month; charged beyond that from 2026-10-01 | same (OFFICIAL) |
| Utility templates inside 24-hour window | Free until 2026-09-30; charged from 2026-10-01 per the page | same (OFFICIAL) |
| Click-to-WhatsApp entry window | Marketing, utility, auth, service free for up to 7 days | same (OFFICIAL) |
| Egypt marketing / utility / auth (USD) | Marketing $0.0644; utility $0.0036; authentication $0.0036; +14% VAT; auth-international $0.0650 | SNIPPET/UNVERIFIED reseller: [chatmaxima.com/whatsapp-api-pricing/egypt](https://chatmaxima.com/whatsapp-api-pricing/egypt/). Meta's page confirms Egypt rates were cut (marketing 2026-01-01, utility/auth 2025-10-01) but the numbers are in the rate-card file, not the page text. |
| Meta Cloud API direct | No BSP fee: you pay Meta's rate card only (inferred from Meta's pricing structure; confirm in your Business Manager) | OFFICIAL structure only |

**Cheapest viable:** Meta Cloud API direct, with utility templates for transactions and service replies inside the 24-hour window. Keep free service messages under 1,000 per number per month. Use authentication templates only for OTP.

## 5. Free tiers and hosting

| Service | Free / cheapest tier | Source (date seen) |
|---|---|---|
| Neon Postgres Free | 100 projects; 1 GB storage per project (20 GB total); 100 CU-hours per project per month; 5 GB egress; suspends when idle | [neon.com/pricing](https://neon.com/pricing) (OFFICIAL, page updated 2026-12-14). Launch paid: $0.106/CU-hour, $0.35/GB-month |
| Render Free web service | $0 per month, 512 MB RAM, 0.1 CPU; spins down after idle (snippet) | [render.com/pricing](https://render.com/pricing) (OFFICIAL, no date) |
| Render Starter-class web service | $7 per month, 512 MB RAM, 0.5 CPU, always on | same (OFFICIAL, plan listed as "Less than 1 CPU") |
| Render workspace | Hobby $0 plus compute; Pro $25 per month plus compute | same (OFFICIAL) |
| Cloudflare R2 | Free: 10 GB-month Standard storage, 1M Class A ops, 10M Class B ops; $0.015/GB-month beyond; egress free | SNIPPET: [developers.cloudflare.com/r2/pricing](https://developers.cloudflare.com/r2/pricing) (not fetched; date unknown) |
| Oracle Cloud Always Free, Ampere A1 | Historically 4 OCPU / 24 GB; reports (InfoQ, Linuxiac, 2026-07) of a cut to 2 OCPU / 12 GB with conflicting enforcement and PAYG rules | UNVERIFIED: [docs.oracle.com/iaas/Content/FreeTier/resourceref.htm](https://docs.oracle.com/iaas/Content/FreeTier/resourceref.htm). Check the live page and your account type before relying on it. |
| Open-Meteo | Free API is non-commercial only; commercial use needs a paid plan. Data CC BY 4.0 (attribution required); code AGPLv3. Free caps stated as under 10,000 calls/day (UNVERIFIED exact number) | SNIPPET: [open-meteo.com/en/terms](https://open-meteo.com/en/terms), [open-meteo.com/en/pricing](https://open-meteo.com/en/pricing) |

**Open-Meteo caveat:** if the farm product is commercial, the free tier does not cover it. Budget for a paid plan or use another weather source.

## 6. Ten-line summary: cheapest viable option per category

1. LLM: Gemini 3.1 Flash-Lite ($0.25 in / $1.50 out, audio input accepted) or Claude Haiku 5.5 ($0.10 / $0.50; $0.01 cache hit).
2. Premium LLM: Claude Sonnet 5.5 ($2 / $10; cache $0.10). Opus 5.5 is $4 / $20.
3. Speech-to-text: Gemini Transcribe 1 (~$0.0019/min) or gpt-4o-mini-transcribe ($0.003/min). Test Egyptian accuracy first.
4. Speech-to-text fallback: ElevenLabs Scribe ($0.20/hour, 4.5 free hours). Arabic support to confirm.
5. Text-to-speech: ElevenLabs Turbo ($0.04/1K chars; 20K free chars). Premium v4 is $0.08/1K.
6. WhatsApp: Meta Cloud API direct; service replies free within 1,000/month per number; Egypt marketing about $0.064/msg (reseller figure, UNVERIFIED).
7. Database: Neon Free (1 GB, 100 CU-hours per project), upgrade at $0.106/CU-hour.
8. Hosting: Render Free ($0, sleeps) or Starter ($7/month, always on).
9. Object storage: Cloudflare R2 free tier (10 GB-month, free egress; snippet only).
10. Weather: Open-Meteo free tier is non-commercial only; use a paid plan for commercial use.

## Gaps and cautions

- Anthropic image/audio input and Egypt WhatsApp rate-card numbers were not confirmed on official pages.
- DeepSeek, Qwen, Deepgram, Azure, Oracle, Cloudflare and Open-Meteo figures come from search snippets or secondary sources. Mark them UNVERIFIED in any budget.
- Several vendors change prices on 2027-01-01 (Gemini Flash, OpenAI TTS retirement, Meta rate changes). Re-check before a launch.
