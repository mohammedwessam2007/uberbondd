# HYPER-NOUS Ω∞ execution loop (Claude Code)

Status: installed engine and hook wiring. This is a working method for coding missions in this repository. It does not override `AGENTS.md`, the North Star files, owner authority, the $0-new-spend rule, or any consequence gate.

Leave the main session on **Sonnet**. The hooks and the three subagents in `.claude/agents/` route work to Opus only where it pays for itself.

## What runs automatically

| Hook | Command | Effect |
|---|---|---|
| `UserPromptSubmit` | `causal_kernel.py replay` | Zero-token reflex matches for files the prompt names. Silent when none. |
| `UserPromptSubmit` | `causal_kernel.py slice \| oracle.py radar` | Adds a ≤1,000-token causal cone plus the radar's route, hazards and typed-hole DAG to the prompt. |
| `PostToolUse` (`Edit\|Write\|MultiEdit`) | `gauntlet.py --anti-lazy` | Exit 2 blocks the edit's result back to the model on any deferred-work marker, truncation, swallowed error, type escape or open `?H` hole in the *added* text. |
| `Stop` | `causal_kernel.py distill --quiet` | Learns rewrite reflexes from new commits and writes the 3-line `.nous/NOUS.lock`. |

## The loop

1. **[0] Read the cone and radar** injected above the prompt. `REFLEX` lines mean a stored transform already applies: `python3 .nous/causal_kernel.py replay --apply <file>`.
2. **[1] Route** on `route=`:
   - `ZERO_ENTROPY_HOLE`: implement directly (or delegate to `@builder`), then step 6.
   - `SINGULARITY_DAG`: continue to step 3.
3. **[2] `@architect`** with the cone + radar packet. It returns `P1..P3`, `LAW:`, `KILL:` and `?H` lines (≤280 tokens). Save them to a scratch file.
4. **[3] Arena**: `python3 .nous/oracle.py arena --input <file>` scores the three paradigms across 400 failure universes and records the tightened constraints as active invariants.
5. **[4]+[5] Holes**: put the winning paradigm's `?H` lines (and `LAW:` lines) in a DAG file, `python3 .nous/hole_compiler.py compile --dag <file> --module <path>`, then `@builder` collapses one hole per micro-turn. Holes the radar marks `SINGULARITY` go through `worktree_dialectic.py` (thesis vs antithesis → synthesis).
6. **[6] Gauntlet**: `python3 .nous/gauntlet.py` (anti-lazy, e-graph, Z3 contracts, native checks + related tests, sandboxed chaos fuzzing, mutation killing in an isolated worktree). Fix every failure it prints.
7. **[7] Sieve**: `python3 .nous/oracle.py sieve`. Sealed hunks are done. Quarantined hunks (≤220 tokens each) go to **[8] `@grandmaster`** with the law and counterexample.
8. **[9]** The Stop hook distills reflexes and refreshes `NOUS.lock`. Commit through the normal git rules.

## Truth labels you must keep

- `engine=deterministic-fallback` means no Gemini call happened. The fallback's 1,000 "probes" are deterministic feature checks with evidence-calibrated confidence, not 1,000 independent judgements.
- The live path uses the Gemini Decisions API: `genai.Client(api_key=..., http_options={"api_version": "v1beta"}).decisions.create(model="gemini-decision-2", input=<prompt + cone>, questions={id: {type: noul|choice|score, instructions, criteria}})`. There is no `client.models.decide`; `google-genai` 3.12.0 exposes `client.decisions.create`. Probes are batched (`NOUS_ORACLE_BATCH`, default 250). A blocked prompt, transport error or unparseable reply falls back to the deterministic engine and is reported in `engine_note`; a missing or UNKNOWN answer becomes zero confidence, which routes to SINGULARITY / quarantine. The live path is unit-tested against a fake client only; it has not been called against Google from this repository.
- **OpenRouter (preferred when available):** with `OPENROUTER_API_KEY` set, or `NOUS_ORACLE_PROVIDER=openrouter` when the key is a network secret the proxy injects for `openrouter.ai`, the oracle POSTs `{model: "google/gemini-decision-2", state, questions}` to `https://openrouter.ai/api/v1/decisions` using only the Python standard library. Output shows `engine=openrouter:google/gemini-decision-2`, and `engine_note` reports tokens and the cost OpenRouter returns. HTTP errors (401 key, 402 credits, 429, 5xx) fall back to the offline engine. `NOUS_ORACLE_PROVIDER=gemini|openrouter|offline` forces a provider.
- **Cost controls (radar):** prompts with no coding intent and no code-shaped text (paths, identifiers, backticks) never call the live model ($0; force with `NOUS_ORACLE_LIVE_ALWAYS=1`). Coding prompts send only the `NOUS_ORACLE_LIVE_PROBES` (default 250) least-confident probes, at least one per family; the deterministic engine keeps the rest, and the engine shows `...+deterministic`. Measured 2026-12-18 on OpenRouter: 0.002319 credits per coding prompt (was 0.009360 for all 1000), 0 for chat.
- When `GEMINI_API_KEY` or `OPENROUTER_API_KEY` is set, the prompt and causal cone are sent to Google and billed to that key (published price about $0.10 per 1M input tokens, output free). Set `NOUS_ORACLE_OFFLINE=1` to forbid any call.
- Contracts: `PROVED` (Z3) is a proof over the parsed straight-line body. `NO_COUNTEREXAMPLE_IN_BOUNDED_SEARCH` (no Z3) is not a proof. Bodies the symbolic executor cannot parse are checked for contract consistency only.
- Fuzzing reports the inputs it actually ran (`inputs/requested_inputs`); the 100,000 default is a budget, bounded by `--fuzz-seconds`. Network, child processes and file writes are denied to the fuzzed code.
- Slicing resolves call edges by name, not by type. It is ranking context, not a proof of the dependency set.

## Commands

```
python3 .nous/causal_kernel.py slice "<prompt>" --text      # cone
python3 .nous/oracle.py radar "<prompt>"                     # route + holes
python3 .nous/oracle.py arena --input paradigms.txt          # 400-universe arena
python3 .nous/hole_compiler.py compile --dag dag.txt --module src/x.mjs
python3 .nous/hole_compiler.py next | status | check
python3 .nous/gauntlet.py [--files ...] [--skip-mutation] [--fuzz-seconds 20]
python3 .nous/oracle.py sieve
python3 .nous/worktree_dialectic.py start|judge|merge|cleanup --hole H3
python3 -m unittest discover -s .nous/tests            # self-test
```

Optional accelerators: `pip install -r .nous/requirements.txt` (Z3, Hypothesis, google-genai). Every layer runs without them.
