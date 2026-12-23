# UberWatt, read from the source

Read on 2026-12-23.

Read in part: the first lines of every function in `src/uberwatt.mjs` (long lines cut) and lines of `docs/UBERWATT_V0.md`. The Windows scripts and tests were not read.
Tested: nothing.

## The short truth

**It can turn two electricity meter readings into an honest number. I found no saved readings.** It refuses to call anything "saved" until there is a normal period to compare with.

## The steps

1. Read the meter before sleep and in the morning (`compileEnergyInterval`).
2. After at least 3 similar nights, the middle value becomes the baseline (`compileComparableBaseline`).
3. Saved energy is baseline minus the new night (`compileVerifiedSavings`).
4. It can then say how many model words that energy equals. This is physics only, not free credit.
5. Real local speed must be measured with counters and a meter (`compileMeasuredLocalInference`).
6. A plan keeps a reserve and stops computing if temperature or power data is old or too high.

## Numbers and rules worth knowing

- At least 3 nights, same kind of period and same number of people.
- Energy reserve: 20% by default.
- Data older than 120 seconds stops the run.
- It never switches the mains power. It only sends a signal.

## Watch out

- A meter shows the whole house. It cannot say which machine used the energy, and weather changes the result.
- The words-per-energy values are default assumptions until you measure your own machine.

## What is worth keeping

The two-reading habit and the refusal to claim savings without a baseline. Before buying hardware, measure.

## If you want to change something

- Defaults and limits: `src/uberwatt.mjs`.
