# ToothLink: what the checking programs really do

Written on 22 December 2026 after reading the source. Read in full: `docs/research/toothlink/check.py`, `check_viewer.py`, `fit_e.py`, `search.cpp`, `search-results.txt` (first 12 of 38 lines by eye, all 38 by program), `ToothLink_E.scad`, `README.md`, `final/REPORT_TEXT.md` (first 60 lines), and the script and text of `final/ToothLink_Final_Gate.html`. Not read: the PDF drawings and the 3D viewer's drawing code. I did not open the sound file; `check.py` did. [Back to the chapter](README.md).

## The short truth

ToothLink is a paper study for a very small unit that plays sound through bone, worn against a tooth. There is no electronics code and no device. The four programs only do arithmetic on box sizes in millimetres: "do these parts fit in this box, with gaps between them". They cannot say anything about sound, heat, battery safety, or what is safe in a mouth. The study says this itself ("no human use", "bench only", "no body contact") and I found nothing that contradicts that.

I ran all four programs unchanged. All of them passed, and the C++ search, rebuilt with the README's flags, reproduced its saved results byte for byte in 13.8 seconds. That shows the saved file is honest for this compiler. It does not show the layout is good.

## What happens, step by step

1. `search.cpp` is a random packing search. It has a list of parts as rectangles (USB board 26 by 17, battery pack 29 by 10, switch 14 by 10, speaker 20 by 20, and so on). It shuffles them, places each one in the first free corner, randomly turns some by 90 degrees, and keeps the smallest outer box where every part can be reached from an edge where it must be (USB, Bluetooth board and switch must touch a side). It uses a fixed random seed 13, so it gives the same answer every time with the same compiler library.
2. It writes 38 lines, in three groups: 60,000 trials per case (15 lines), 300,000 trials (15 lines), 200,000 trials with a changed part list (8 lines). That is `search-results.txt`.
3. `check.py` reads those 38 lines and checks each one again by simple geometry: area equals width times height, all parts inside the border of 2 mm, gaps at least 1 mm (or the stated gap) between every pair, and the edge access rule. It then re-checks the hand-made "D" layout (72 by 32 mm), tries two wrong layouts and requires that they are rejected, checks two volume thresholds, and checks the test sound file (hash, stereo, 48,000 samples per second, which channel is silent in which seconds).
4. `fit_e.py` builds layout "E" from rules (`layout`), checks it (`validate`), and runs the stress cases. Thickness is the highest part top plus 1 mm. For gaps of 1, 1.5 and 2 mm it gives boxes of 62 by 34, 62.5 by 34.5 and 64 by 35 mm, all 9.0 mm thick, which is 18.97, 19.41 and 20.16 cubic cm. These match the README table. `export_scad` writes a 3D clearance model.
5. `check_viewer.py` opens the 3D viewer page and checks that it loads nothing from the internet and that the part sizes inside it equal those of `fit_e.py`. It says nothing about what the picture looks like.

## Numbers and rules worth knowing

- Each part is a clearance box, not a catalog size. The 3 mm charger height, 8 mm port depth and 5 mm socket are called "acceptance budgets" in the README, not measured parts.
- Thickness stress cases that I ran through the real code: a 3.5 mm charger gives 9.5 mm, a 5 mm speaker 9.4 mm, a 10 mm switch 12 mm, an 8 mm socket 10 mm. Gap 2.5 mm, and a socket longer than 8 mm, are refused.
- Reference for "smaller": the old drawing, 72 by 27 by 10.5 mm, is 20.41 cubic cm. E at 1.5 mm gaps is 19.41, D (72 by 32 by 8.4) is 19.35. The differences are about 5 percent and rest on those budgets.
- Only one fact about the real unit is confirmed: it played audio at about 20 mm thickness. All numbers below that come from the model.

## Watch out

- The folder `final/` (decision of 14 December, a "shutter" over the switch and USB input, and a dry interactive gate page) is newer than the README text, which talks about E and D only. No program checks the `final/` files, and the README's "Layouts E and D are the candidates" does not say which one the final decision chose. I did not read the PDF, so I cannot tell.
- `search.cpp` is a random search. It is not proof of the smallest layout, and the README says so. A different compiler can give a different file, so a mismatch from `cmp` would not mean the study is wrong.
- All programs use fixed, hand-copied numbers. Nothing reads the real parts. The chapter's remaining work is a person measuring with calipers.
- `check_viewer.py` fails with "No module named fit_e" if started with Python's isolated flag (`-I`). Run it as the README does.
- No program checks battery, heat, charging or the mouth. Do not read a pass as safety.

## If you want to change something

- A measured part: change the numbers in `layout()` in `fit_e.py`, run it, then rerun `check_viewer.py` (the viewer's numbers must be updated by hand to match).
- A new search: edit `inventory()` in `search.cpp`, rebuild, and replace `search-results.txt`. `check.py` expects exactly 38 lines, and requires line 31 to be the 73 by 33 mm layout with gap 1.
