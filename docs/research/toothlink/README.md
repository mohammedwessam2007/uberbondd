# ToothLink external bench study · 2026-12-13

**Try D on paper first. Keep B as the lower-risk fallback.** The only confirmed starting point is the owner's report of working audio and approximately 20 mm thickness before a final case. No physical changes, procurement, human use or acoustic validation. This research checkpoint is independent of the UberBond runtime.

## What improves on V2?

The historical V2 drawing scales to 72 × 27 × 10.5 mm. Its separate 9 mm rear and 5 mm front estimates do not establish an enclosure volume. D swaps the boards above the drivers compared with C. The thinner Bluetooth receiver sits over the deeper speaker. The amplifier shares its footprint with the thin piezo and its series resistor on a separate level. The charger, switch and intact protected-pack allowance occupy their own columns. No new electrical interface is needed if existing leads reach.

| Outside envelope (mm) | Box cm³ | Interpretation |
|---|---:|---|
| Historical V2 illustration 72 × 27 × 10.5 | 20.412 | Omits switch and separate charging hardware |
| Original flat study 61 × 55 × 9 | 30.195 | Prior budget |
| A 61 × 53 × 9 | 29.097 | Flat control |
| B 56 × 52 × 9 | 26.208 | One shared zone |
| C 55 × 44 × 11.6 | 28.072 | Smaller area, thicker stack |
| D search envelope 73 × 33 × 8.4 | 20.236 | Standard 2 mm perimeter |
| **D paper target 72 × 32 × 8.4** | **19.354** | **5.2% below the illustrated box, 5 mm wider** |
| D with 0.5 mm extra height | 20.506 | Loses volume advantage |
| Asymmetric edge trial 73 × 31 × 9 | 20.367 | Only 0.045 cm³ to spare |

Volume = product of dimensions / 1,000. The 8.4 mm estimate assumes a flush speaker opening, a 4 mm reference driver, 2.4 mm receiver, 1 mm combined separation and joint allowance and 1 mm back cover. The other zones must fit that height too. At 72 × 32 the break-even is 8.859375 mm. The asymmetric trial keeps 2 mm at the ends and 1 mm along each long side, leaving only 0.020 mm height margin at 9 mm. Reject it as a production target. None proves a smaller physical unit than V2. At 20 mm current thickness D reduces unfinished box volume only if the original footprint exceeds 968 mm².

## Inspection order

1. Print [D](ToothLink_D.pdf) at 100% and check the 50 mm scale. Compare unpowered installed outlines, lead reach, strain relief, actual wall thickness, port access, antenna clearance and switch travel. The 6 mm antenna-end reserve is a hypothesis. No component may press on the pouch or a moving driver. Include insulation, supports and protrusions. No cutting, heating, compression, exposed pouch, bypass or live rework.
2. If the speaker stack, wiring or antenna fails, use [B or A](ToothLink_Fit_Trials.pdf) or retain V1. The [Arabic job sheet](ToothLink_Bench_AR.pdf) describes the conservative B/A fallback. The [baseline decision](ToothLink_Decision.pdf) preserves the inventory, earlier scoring, Egyptian product links and electrical release gates. D supersedes the earlier thickness target for paper testing only. Do not extrapolate flat-layout labor estimates to D.
3. Before any powered comparison, verify cell identity, current and temperature limits, charger configuration, protection path and receiver supply. Keep bridged outputs independent. The fitted piezo resistor is unknown. No changes to audio, battery protection, software or guard. No charging during playback. No testing on people.
4. After electrical clearance, compare identical low-level stereo playback before and after using the [test WAV](toothlink_wiring_test.wav). Disable mono and effects. Cues play on both channels. Require right speaker only at 1.2–5.7 s, left piezo only at 8.5–13 s, then four alternating pairs at 16.4–21.2 s. Check three reconnects, ten minutes without new noise, dropouts or movement and temperatures at start, five and ten minutes. Stop on abnormal heat or any fault. Retain V1 if performance regresses.

**Parts spend proposed now: EGP 0.** The [Makers SK12D07VG3](https://makerselectronics.com/ar/product/sk12d07vg3-slide-switch-right-angle/) was listed in stock at EGP 3.50 with a 500 mA rating. A [same-code datasheet](https://datasheet.lcsc.com/datasheet/pdf/a6c7058a1128e5bef978d377dd232af8.pdf?productCode=C431547) gives 300 mA. Do not substitute without identifying the stocked variant and actual load. Shop labor and housing costs are unknown.

## Reproduce the computational evidence

Run in this directory with Python 3 and GCC 14.2 / libstdc++. Different shuffle implementations can change the search results.

```sh
python3 check.py
g++ -std=c++17 -O3 -Wall -Wextra -Werror search.cpp -o /tmp/toothlink-search
/tmp/toothlink-search > /tmp/toothlink-replay.txt
cmp search-results.txt /tmp/toothlink-replay.txt
```

The first two runs use 60,000 then 300,000 trials per combination of five arrangements and three gaps. The third uses 200,000 trials for four receiver/speaker and switch slot combinations at two gaps. Total 7 million attempts including repeats and rejects. Seed 13 restarts per run. Each line contains mode, gap, area, outside dimensions, then slot name and x,y,width,height in mm. Rows 1–15 and 16–30 use the fit-trial table order. Rows 31–38 test the revised pairing. Trial 31's saved winner uses 26 × 20 and 14 × 10 slots. The printed D variant reduces the perimeter by 0.5 mm per side. B was manually refined from 57 × 52 to 56 × 52 by shifting boards, rotating the switch and sharing the piezo level with the resistor.

The checker covers saved bounds, gaps, edge access, D layer geometry, negative controls, arithmetic, WAV identity and channel windows. It cannot prove a global optimum, wire routing, driver motion, case strength, electrical safety, radio performance or measured thickness.

Provenance: scoped master prompt, handoff, bench pictures, technician PDF, illustrative scene and stereo calibration signal. Input archive SHA-256 is recorded in the baseline PDF. Public copies omit private access identifiers and personal names. No private source archive or photos included. Rollback is removal of this isolated directory.
