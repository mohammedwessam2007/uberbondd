# Noetic visual-semantic grammar

Every visual variable in the Noetic view encodes one stored property. Nothing is decorative unless this page says it is.

## Points: one point = one stored record

| Variable | Encodes | Values |
|---|---|---|
| **Shape** | Epistemic class (what kind of knowledge it is) | filled disc = primary source text · ring = founder original · diamond = doctrine card · hollow diamond = Greene topic router (derived) · cross = secondary method lens (EQ) · dashed ring = reference only |
| **Colour** | Same epistemic class (redundant with shape, so colour-blind users lose nothing) | parchment `#efe6d2` primary · ember `#ff6b3d` founder · jade `#9fd6b8` doctrine · steel `#8aa4c8` router · rose `#e7a0b4` secondary · grey `#8f8b94` reference |
| **Size** | Record kind | doctrine and books largest; passages smallest |
| **Brightness** | Relevance to the current focus or route | dim = not involved; bright + halo = selected or strongly related |
| **Passage opacity** | Camera distance (level of detail) | far passages fade so the structure reads; near passages become legible beads |

The six classes come from `EPISTEMIC` in `src/ubermind-noetic-build.mjs`. Doctrine cards mix two classes of text: the founder passage is exact; method and falsifier are **derived analysis**, and the inspector labels them that way.

## Position: three spatial structures, each with its own meaning

| Layout | Position means | Does **not** mean |
|---|---|---|
| **Orrery** (default) | Doctrine cards sit on six concentric shells, one per Ω layer (Ω46 innermost). The Ω46 sources form a small ring, the 81 Greene topic slots an equatorial ring (r 21), and the 50 EQ lenses a tilted ring (r 24). Each of the 109 works is a great-circle arc of an armillary sphere; its passages are beads **in reading order**, and the arc's length grows with the square root of its passage count. The 890 founder ideas form the Genesis nebula behind, numbered outward. | Arc angle, tilt and radius are assignments (golden-angle spacing), not similarity. |
| **Genesis** | The 890 founder ideas on a golden-angle spiral: distance from the centre = idea number (provenance order). | Not date, quality or importance. |
| **Manifold** | Lexical PCA of 1,079 records' vocabulary. The caption states the variance actually explained: **5.6%** across three axes on the current vault. | Proximity is shared vocabulary only, not shared meaning or causation. Passages and books have no manifold coordinates and stay as a faint backdrop. |

## Lines: one line = one stored link, coloured by link type

Link types are `contradicts` (red), `complements`, `applies-to`, `depends-on`, `source-of` and `part-of`. Each type has an **origin**, shown in the inspector next to every related record:

- **CURATED**: registered by hand (the 25 card-to-card contradictions, the 8 book-to-doctrine source links).
- **STRUCTURAL**: follows from the archive's layout (Greene slots route through C02; consecutive cards of one layer).
- **LEXICAL**: TF-IDF cosine computed at build time. These links show vocabulary overlap, not proof.

Lexical links are hidden when the camera is far away (levels L0–L2) unless they belong to the focus or the active route; at that scale they would only draw a hairball.

## The Noetic Core (centre)

The core has six rings, one per Ω layer in order Ω46 → Ω52. A ring lights up when a doctrine from that layer is part of the current route. Core states:

| State | Entered when |
|---|---|
| rest | nothing running |
| retrieving | library shards are loading, or passages are being retrieved |
| searching | a question entered the router |
| selecting | lenses were chosen (rings show which Ω layers) |
| awaiting | the protocol is built; the answer must come from an external AI |
| receiving | a pasted answer is being read |
| auditing | auditor scan line |
| missing | the auditor found missing required parts (gaps in the rings) |
| contradiction | the auditor found problems, or Adversarial tomography shows registered contradictions (the core tears) |
| verified | auditor PASS. A PASS is a structural check, not proof the answer is true. |

**Artistic, not data:** the slow ring wobble at rest, and the orbit in Contemplate mode, where an on-screen note says so.

## Semantic levels (zoom)

| Level | Camera distance | What reads |
|---|---|---|
| L0 Universe | > 230 | cluster labels: library, Ω shells, rings, nebula |
| L1 Domains | > 150 | same, finer |
| L2 Regions & Ω layers | > 80 | doctrine and book labels |
| L3 Concepts | > 40 | lexical links appear |
| L4 Concepts · works | ≤ 40 | neighbouring passages of a selected passage |
| L5 Passages | near a passage | passage text labels |

The level indicator at the top always shows the current level. L6–L7 (sentence/word) are reached in Read mode as text, not as geometry.

## Lens (gravitational focus)

Selecting a record pulls related records onto shells around it. Radius = 5 + 26 × (1 − relevance). Each record keeps its own direction, so neighbourhoods stay recognisable. Relevance = explicit links (to depth 2, with weights) plus lexical cosine for knowledge records. The inspector lists each pulled record with its relevance value and where that value came from. You can switch the lens off with the "pull related records" checkbox.

## Typography and tokens

Serif (system serif stack) for titles and source text, sans for interface, mono for IDs and references. All fonts are system fonts, so the app works offline. Colour tokens live in `noetic.css` (`--primary`, `--founder`, `--doctrine`, `--router`, `--secondary`, `--reference`). The app is dark-only by design: the universe metaphor needs a dark field, and `color-scheme: dark` is declared.
