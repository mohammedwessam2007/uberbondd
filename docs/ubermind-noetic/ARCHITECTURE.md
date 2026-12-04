# Noetic architecture

## Data flow

```
UberMind pack (sources, 890 ideas, 52 cards, 81 Greene slots, 50 EQ lenses, 109 works)
  └─ scripts/ubermind-vault.mjs build ──► vault/ (Markdown, ROUTER.json, brain.json, old "UberMind Brain.html")
                                          └─ buildNoeticApp ──► vault/Noetic/
                                                ├─ index.html, noetic.css, noetic.js    (app, copied from public/noetic)
                                                ├─ lib/meaning.js, lib/executor.js      (the real router/auditor, export-stripped)
                                                ├─ data/core.js                          (knowledge records, works, links, layouts)
                                                ├─ data/p/<work>.js × 109                (passage shards)
                                                ├─ data/build-report.json                (counts, shard SHA-256)
                                                └─ docs/                                 (this folder)
```

`node scripts/ubermind-noetic.mjs --vault <dir>` rebuilds only the Noetic folder from an existing `brain.json` in about 2 seconds.

## Why script files instead of JSON

Browsers block `fetch()` from `file://`. Every data file is therefore a script that calls `NOETIC_LOAD(kind, key, payload)`, so the app opens with a double-click and no server. `asLoader` escapes `</script` so passage text cannot end its own tag (tested).

## Loading strategy

1. `core.js` (5.6 MB): all 1,185 knowledge records, the 109 work descriptors, 4,930 links, and three layouts as base64 Float32 arrays. Boot shows the full universe in about 1 s.
2. Passage shards (65 MB in total; largest 2.9 MB) load on demand: when you open a work, select a passage, or Reason or Research needs them. With the balanced and cinematic profiles, a background prefetch also loads them four at a time. The light profile disables prefetch.
3. As each shard arrives, it is indexed incrementally (BM25 over the executor's stemmed tokens), so routing never rebuilds a full index.

## Modules (all in `noetic.js`, one IIFE, no dependencies)

| Area | What it does |
|---|---|
| Data model | `rec(i)`, `indexOfId(id)` (knowledge IDs and passage IDs such as `PG1232·120`), class/kind arrays |
| Search | KIX: TF-IDF over knowledge records. PIX: incremental BM25 over passages. Stem cache: same tokens as the executor's `words()`, about 6× faster |
| Camera | orbit/pan/zoom, `flyTo` with easing, reduced-motion aware |
| Renderer | WebGL2: point program (six class shapes), line program, Core billboard shader |
| Lens | `computeRelevance` (links to depth 2 + lexical) → `recomputeGoal` (shell placement) |
| Labels | semantic-level labels with rectangle collision; clipped to the viewport; header zone reserved |
| Modes | Explore, Research, Reason (timeline + audit), Invent (collider), Adversarial (tomography + falsification prism), Read, Contemplate, Control |
| Core | state machine; every state is entered by a named application event |
| Sound | optional, off by default; pitch encodes event kind |

## Reasoning integration

Reason mode calls the same functions Claude Code's hook uses: `understandQuestion`, `maskNegatedEmotions`, `detectSituations`, `routeExecution`, `buildProtocol`, `auditAnswer`, `quoteVerifier`, `repairInstruction`. The timeline renders each real step: question → language and concepts → situations → Ω layers → doctrine, Greene and EQ lenses → founder ideas → source passages → counter-lenses → protocol → boundary. The boundary step states the limit plainly: UberMind does not write the answer. The answer comes from an external AI and is pasted back for the auditor. Selection, application, correctness and PASS are displayed as different things.

## Idea collider

A deterministic record, not AI output. It contains:
- shared and distinctive stemmed terms;
- shared neighbours;
- registered contradictions and tensions;
- the falsifiers carried over verbatim;
- template research questions (labelled TEMPLATE);
- a prompt for an external AI, whose result must be labelled AI-GENERATED SYNTHESIS.

Records are kept in `localStorage` (`noetic.synthesis.v1`) and can be exported as JSON. If storage is blocked, the collision still runs and the app says it was not saved.

## Source files changed for this release

- `src/ubermind-vault.mjs`: work-scoped passage IDs (`PG1232·120`), migration list, START HERE points to Noetic.
- `scripts/ubermind-vault.mjs`: writes `15 Validation/passage-id-migration.tsv`; builds Noetic.
- `src/ubermind-meaning.mjs`: layered Arabic stemming, negation masking, Arabizi sense tie-break.
- `src/ubermind-executor.mjs`: compact lens catalogue (protocol −25%).
- `scripts/ubermind-hook.mjs`: `needsProtocol` gate (greetings and trivia get no protocol).
- New: `src/ubermind-noetic-build.mjs`, `scripts/ubermind-noetic.mjs`, `public/noetic/*`, `tests/ubermind-noetic.test.mjs`.
