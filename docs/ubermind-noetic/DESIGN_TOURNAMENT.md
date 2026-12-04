# Noetic Singularity — design tournament

Twelve visual systems were written against the actual data in the vault (106,842 nodes of
7 kinds, 119 regions, 4,930 typed links, 4 curated tensions), scored 1–5 on twelve criteria,
and the top three were built as switchable layouts inside the same renderer so they could be
compared on real screenshots rather than on description. Scores are the author's judgement
before prototyping, then revised after the screenshots (revisions marked →). They are a
recorded decision, not an independent evaluation.

Criteria: O originality · B beauty · I visual identity · M intellectual meaning · C cognitive
accessibility · N navigation clarity · E emotional impact · T source traceability · F engineering
feasibility (single offline HTML, WebGL2, 107k items) · P performance · X extensibility · L long-term usability.

| # | Concept | What carries meaning | O | B | I | M | C | N | E | T | F | P | X | L | Σ |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | **Noetic Orrery** — nested Ω shells around a core; 109 works as radial filaments whose beads are their passages in reading order; founder ideas as a phyllotaxis nebula | radius = layer of the hierarchy; filament length = real passage count; bead order = text order | 4 | 4 | 5 | 5 | 4 | 4 | 4 | 5 | 4 | 4 | 5 | 4 | **52** |
| 2 | **Lexical Manifold** — every doctrine, lens and idea placed by PCA of its TF-IDF vector | proximity = shared vocabulary (stated as such) | 3 | 3 | 3 | 4 | 3 | 3 | 3 | 4 | 5 | 5 | 4 | 3 | 43 → 44 |
| 3 | **Genesis Nebula** — the 890 ideas alone, golden-angle spiral by number, lexical links lit on focus | spiral position = idea number (provenance order, not time) | 3 | 4 | 4 | 4 | 4 | 4 | 4 | 5 | 5 | 5 | 4 | 4 | 50 |
| 4 | Geological strata — works as sediment layers by publication date | depth = age | 4 | 3 | 4 | 4 | 4 | 3 | 3 | 3 | 3 | 4 | 3 | 3 | 41 (no dated sources in the vault: would require invented chronology) |
| 5 | Cathedral of reading rooms — architectural halls per domain | room = domain | 3 | 4 | 4 | 3 | 3 | 3 | 4 | 3 | 2 | 2 | 3 | 3 | 37 |
| 6 | Mycelial growth — L-system that grows with each query | growth = query history | 4 | 4 | 4 | 2 | 2 | 2 | 4 | 2 | 3 | 3 | 3 | 2 | 35 (growth would imply learning that does not occur) |
| 7 | Typographic city — words as extruded buildings | height = term frequency | 4 | 3 | 4 | 3 | 2 | 2 | 3 | 3 | 3 | 2 | 3 | 2 | 34 |
| 8 | Optical bench — question as a beam refracted through lens prisms | prism = selected lens | 5 | 4 | 4 | 4 | 3 | 3 | 4 | 3 | 3 | 4 | 3 | 3 | 43 (kept as the Reasoning mode's grammar) |
| 9 | Hyperbolic disc — Poincaré map of the hierarchy | focus+context | 3 | 3 | 3 | 4 | 3 | 4 | 2 | 4 | 4 | 4 | 3 | 4 | 41 |
| 10 | 4-D polytope projection of the 12-domain ontology | rotation in w | 4 | 4 | 3 | 1 | 1 | 1 | 3 | 1 | 4 | 5 | 2 | 1 | 30 (no 4-D data: decorative) |
| 11 | Persistent-homology barcodes of the link graph | topological features | 4 | 2 | 3 | 3 | 1 | 2 | 1 | 3 | 3 | 4 | 3 | 2 | 31 |
| 12 | Sound-first instrument — sonified graph, minimal visuals | pitch = kind, rhythm = links | 4 | 2 | 3 | 2 | 2 | 1 | 3 | 2 | 4 | 5 | 2 | 1 | 31 (kept only as the optional event sonification) |

## Decision

**Synthesis of 1 + 3 + 8, with 2 as an analytic alternate view.**
The Orrery is the home world because every geometric quantity in it is a real quantity: layer, passage
count, reading order, explicit link. The Genesis Nebula becomes a lobe of the same space rather
than a separate app. The optical-bench grammar from #8 drives the Reasoning mode (question → lenses
actually selected → passages actually retrieved → audit checks). The Lexical Manifold ships as a layout
switch with a permanent caption that proximity is shared vocabulary, not meaning or causation.

Rejected for truthfulness, not taste: #4 (no dated data), #6 (implies learning), #10 (decorative 4-D).

## Challenge (adversarial review of the winner)

* *Radial filaments read as a "galaxy".* Mitigation: filaments are straight, unequal, and labelled by
  title on approach; no spiral arms, no random stars. Any point on screen is a real record.
* *Colour-only epistemic coding fails for colour-blind users.* Mitigation: every epistemic class also has
  its own sprite shape (disc, ring, diamond, dashed ring, cross) — see VISUAL_GRAMMAR.md.
* *Lensing could look like semantic understanding.* Mitigation: the inspector shows the relevance
  number and its origin (explicit link weight vs. lexical cosine).
* *107k sprites may be unreadable.* Mitigation: passages are dim beads until the camera is near their
  work; labels exist only for the few objects nearest the camera's focus.
