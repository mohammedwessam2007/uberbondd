# Jev and UberLit, read from the source

Read on 2026-12-23. Read in full or nearly: the governed Jev service and adapter, both canary scripts, the triage script, the UberLit install and activation shell scripts, the key file module, the liveness and doctor modules. Read in part: the server boot block, `infinite-opus-typingmind-live.mjs`, `uberlit-runtime.mjs`, the tensor, preflight, reuse, ledger and promotion modules. The tensor and scaled preflight logic itself was not read closely. No model was called.

## The short truth

There are two separate Jev paths, and it helps to keep them apart.

| Path | Where | Provider | Model name |
|---|---|---|---|
| A | the normal web server | OpenRouter | `typesafe/jev-1.13` |
| B | an UberLit host | TypeSafe directly | `jev-latest` |

Path A is wired into the live server. Path B needs a Linux host that the repository does not show was ever installed.

Jev never decides an external action. It never removes the strong model's review.

## Does path A run?

It can. When `server.mjs` starts, it runs a block of checks. If an OpenRouter key and a paid authorization are set, the block can make paid test calls: one Haiku test, one Jev test, one combined Jev test, then triage of unsolved tasks. The two Jev tests store a marker so they happen once per database. `render.yaml` asks for both settings. The repository cannot show whether they are filled in.

## What Jev really decides

In the TypingMind chat route, after a free check of whether going straight to Opus is cheaper, Jev is asked how hard the request is. Its answers choose which cheaper model writes a draft, and how much effort Sol uses. Opus then reviews the draft. If Jev fails, a strong writer is used.

**Note:** the question sent to Jev includes your latest message, up to 16,000 bytes (`buildJevEnvelope` in `src/infinite-opus-typingmind-live.mjs`). So a second company's model sees your text.

Each result is saved without text: did Opus accept, patch or rewrite the draft. A promotion search looks for question types with 100 or more good outcomes. Nothing in it can give Jev authority.

The worker also reads public GitHub issues every six hours and prepares Jev questions from them. That step calls no model.

## UberLit

`uberlit-runtime.mjs` copies one git commit into its own folder, builds it, starts it, checks health and can return to the old one. A switch stops the old release before starting the new one, so there is a short outage. `install-uberlit.sh` needs root and systemd. It writes settings with autopilot **on**, outbound and discovery off.

The activation script for path B needs a fresh Oracle server record, a stored TypeSafe key and the words `--authorize-max-usd 0.001`. Without them it refuses.

## Tried here

The shadow canary without `--execute` ran and reported "plan only" with no key. The two startup doctors reported their made-up examples ready. These show the code runs. They say nothing about Jev's quality or savings.

## Watch out

- The "200 questions become 1" and "512 become 1" results use identical made-up questions. Real questions differ.
- `open router/51_...mjs` is a second copy of the adapter. Edit `src/openrouter-jev-governed-adapter.mjs`.
- `jev-latest` can change under you. Path A pins version 1.13.

## If you want to change something

Before spending on Jev, look at the calibration summary route (`/api/admin/infinite-opus/jev-calibration`). If there are few outcomes, turn path A off by removing the paid authorization. Do not install path B until path A has shown a real saving.
