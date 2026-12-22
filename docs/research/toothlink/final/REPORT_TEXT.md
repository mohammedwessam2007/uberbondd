# Astra final external bench engineering report

Text extraction from the accompanying original PDF; formatting may differ. Not a validated product or authorization for human contact.

TOOTHLINK    /    EXTERNAL BENCH     +     14 DEC 2026 01 / 04

Keep the protected power path intact

BENCH ONLY    /    No body contact. No modification of the guard, battery or protection path.

Decision • external bench only   Keep the original speaker in its frame. Support the receiver, amplifier
and battery separately. Keep the TP board electrically in place, away from the pouch. Use one short
crosswise shutter over the original switch and USB input. Build and test that interface on an isolated
dummy first. No new electrical connection is required by the design.

What changed
Trim the two stationary ends of the shutter housing. Keep the same plug and actuator coordinates. End
guides occupy the remaining edge strips. The 28 mm face saves 7 mm of guide length versus the full 35
mm face. It also leaves less room for guide retention. Reject if either end peels or twists. The power hub
itself is still 35 mm wide.

Use the speaker rim support as a repeatable stop for a removable grille. First compare an open ring against
V1, then change only the grille. Keep the back vent, frame and listening distance fixed. This separates
mounting loss from grille loss. The cover is a dry handling screen. It cannot establish waterproofing.

Equivalent reservation model Playback cm³ Kit cm³

Claude M5.2 normalized to identical supports, wiring and
TP

11.579 + C 15.170 + C + D

Previous distributed design 16.010 16.010

Selected distributed design 15.842 15.842

C is any incremental carried port, protection or lead space. D covers added dock connector, wiring and
mount beyond the TP reservation. All rows count the same protected pack, power switch, speaker,
amplifier, receiver and common harness once. External USB cord and workbench excluded equally. M5.2
must first demonstrate independent pack protection. The actual C and D are unknown.

Break-even   Only if C + D exceeds 0.672 cm³ does this design win on kit volume. Claude retains the likely
carried-volume advantage. His printed 11.104 cm³ excludes dock and links. Our 1.05% contoured saving
over the previous design vanishes with rectangular local boxes, which total 19.371 cm³ for both.

Why choose it
The deciding constraint is keeping the known working circuit recoverable while the protection location
remains uncertain. The design removes the proposed battery-voltage dock interface. It adds mechanical
dependence on a compatible switch. No candidate dominates on every criterion. A smaller protected player
has yet to be demonstrated.
Reference boundary • existing estimate of approximately 20 mm thickness. The 8 mm maximum local target implies 60% less thickness
if achieved. No measured result, whole-device outer box, human fit or charging approval is claimed.



TOOTHLINK    /    EXTERNAL BENCH     +     14 DEC 2026 02 / 04

External fixture    /    fit and motion

BENCH ONLY    /    No body contact. No modification of the guard, battery or protection path.

2:1     LOCAL SUPPORTS     /     All dimensions assumed in mm. Free spans shown separately.

PAM8403

23 x 20 x 5

JDY-62A

25 x 18 x 4

D23 x 7.05

28 x 3 x 8   /   gate

Protected TP

19 x 27 x 7

Switch

16 x 11 x 8

Loose pocket

31 x 12 x 7.2

Free leads   /   length x width x depth

Speaker 25 x 4 x 1.2    Audio 12 x 3 x 1.2

Supply 55 x 4 x 1.2     Pack 15 x 2 x 1.2

No inferred wiring or body placement.

Keep the original strain-free harness.

2.4:1     FRONT VIEW    /    Brown tab moves right to OFF before the green plate lifts.

PLAY   /   USB blocked OFF   /   USB accessible on dummy

Bottom-left datum. Gate x 3 to 31, height 6, lift 2. Notch x 5 to 14 rises 3.5 from plate bottom.
Slot x 25.3 to 27.7 at y 1.05 to 4.95, plus x 23.3 to 25.3 at y 3.05 to 4.95. Pin 2 x 1.5.
These are model coordinates. Actual pin, plug, overmold, guide stiffness and travel govern.

ACTUAL SIZE   /   Print A4 at 100%. Check bar. Use only for unpowered comparison.

50 mm

Amber is plug clearance. Blue is fixed structure. The white L slot constrains the tab.



TOOTHLINK    /    EXTERNAL BENCH     +     14 DEC 2026 03 / 04

Twenty decisions    /    evidence scorecard

BENCH ONLY    /    No body contact. No modification of the guard, battery or protection path.

Keep means retain for the external trial. Gate means the claimed benefit is conditional. Open means the
evidence cannot support a performance rating. V1 sound is owner-reported. No successor hardware has been
tested.

Sector Design judgment Calculation or evidence Physical status and limit

01 Architecture Keep distributed
supports

No extra battery connector Pending harness fit

02
Compactness

Gate short face 0.168 cm³ saved, no box gain Measure populated maxima

03 Sound Keep speaker and frame Owner likes V1 only Pending equal-level A/B

04 Speech Keep paired scoring Same 20 clips verified ×3 Score lost phrases and real cues

05 Acoustics Gate removable grille 69.34% open vs 43.75% earlier cover Loss and rattle unknown

06 Bluetooth Open rail and range 4.2–5 V supplier default [01] Revision, resets, range unknown

07 Efficiency Open, no added load
intended

No new active electronics Compare idle and matched cues

08 Runtime Open usable charge At 100 mAh, 80% usable, 30–60 mA gives
1.33–2.67 h

Capacity, cutoff and actual load
unknown

09 Protection Keep TP path No new cell taps [45] Trace actual protective output

10 Charging Gate crosswise plate 90 exclude, 54 allow overlap No charging. Check earliest
contact

11 Mechanics Gate shorter guides 2 and 3.3 mm edge lands Check flex, removal and reach

12 Durability Open failure life 20 cycles screen only Check wear, common wire bend

13 Materials Keep dry scrap only 0.76 mm local card reference Stock, stiffness unverified

14 Repair Keep independent
supports

No potting or guard cuts Rollback depends on slack

15 Reuse Keep existing circuit Zero planned electrical edits Soldered piezo may prevent fit

16 Egypt Keep existing stock Local alternatives in Sources.txt No pickup relied on

17 Cost Gate scrap availability 0 EGP new parts conditional Labor quote unknown

18 Effort Gate one visit 90–120 min estimated No measured labor

19 Speed Keep two-day window Paper then supervised trial No cure or shipping dependency

20 Integrity Keep reproducible tests Logs, source hashes, failure cases Independent physical results
absent

These judgments have no composite score. A protection or acoustic failure overrides the geometric result. Numbers in brackets refer to
Sources.txt.



TOOTHLINK    /    EXTERNAL BENCH     +     14 DEC 2026 04 / 04

Release conditions    /    one visit

BENCH ONLY    /    No body contact. No modification of the guard, battery or protection path.

Day 1 • 15 minutes   Print the template, prepare dummy parts and the original cue tracks. Day 2 • 75–
105 minutes   Allow 15–20 minutes for identification, 25–35 for the dead mechanism, 20–30 for sound
and 15–20 for power, handling and the ten-minute run. No owner research or shopping.

01 Fit and isolation
Photograph the intact harness. Identify protection location, battery limits, populated peaks, wiring slack and
actual switch type. Never unwrap or compress the pouch. Keep the guard separate. Use independent rigid
supports, route forces around an empty dummy pocket and anchor insulated leads away from pads. Stop if
repositioning needs a cut, a short wire or disturbed speaker mounting.

On isolated replicas check both switch directions. The earliest plug access must exceed the last lift allowing
ON, including uncertainty. The smallest conducting switch displacement from OFF must exceed all
movement permitted with a plug present. At 0.30 mm errors and 1.25 mm contact travel the example
margins are 0.90 and 0.75 mm. A direct blade with 0.40 clearance and two 0.30 errors allows only 0.25 mm.
At 0.65 travel the blade fails and the crosswise design has 0.15 mm left. Reject flex, a jam or any possible
concurrent contact. No forced insertion.

02 Audio and power
Use a confirmed safe isolated audio setup only. Leave USB disconnected. No charging, diode changes,
switch rewiring or grounding of amplifier outputs. LR.wav with phone mono must deliver both cues at low
volume. Hold the source, level, orientation and listening point fixed. Score A, B and Return without showing
the listener the key. Require zero new lost phrases, B at least equal to both controls and controls within
one. Require no buzz, level loss, missed actual cues or resets. Record interruptions at the intended
distance for ten minutes.

Check idle and matched-program load at an already isolated input where available. Never parallel supplies.
Log cue-onset sag. Reject abnormal heat, odor, swelling, noise or exposed conductors. Stop at unidentified
power paths. No new charge rate or runtime follows from the label. With power isolated inspect after 20
gentle carrier cycles. No play, pinching or common sharp bend.

03 Egyptian bill of materials
Reuse V1 electronics, existing insulation, tools and leads. Retain piezo and resistor as spares if already
separate. Use workshop paper, smooth nonconductive offcut and folded guide strips. No adhesive on the
driver or pack. Unavailable scrap means paper trial only. Local PVC reference 85.6 × 54 × 0.76 mm, 43
EGP before VAT, variable minimum, stock unknown. No order. Total at hourly rate R is 1.5R–2R EGP plus
agreed callout. No verified quote.

https://www.tepee-x.com/product-page/id-card-white-standard-white-standard
https://www.tepee-x.com/product-page/id-card-white-standard-white-standard
https://www.tepee-x.com/product-page/id-card-white-standard-white-standard
https://www.tepee-x.com/product-page/id-card-white-standard-white-standard
https://www.tepee-x.com/product-page/id-card-white-standard-white-standard