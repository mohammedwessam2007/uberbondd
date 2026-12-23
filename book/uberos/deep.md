# UBER/OS, read from the source

Read on 2026-12-23.

Read in part: the README in `uberos/`, the first lines of every exported function in `src/uberos/` (long lines cut). The build and boot scripts were not read line by line.
Tested: `scripts/uberos-doctor.mjs` was run. It compiled the sample machine description.

## The short truth

**It is a plan and a set of checkers, not an operating system yet.** The smallest version would be a tiny Linux built with an outside tool (Buildroot). I found no saved build or boot result, and its own README says it has not replaced Linux or booted on the founder's hardware.

## The pieces

- `authority.mjs`: a root permission, smaller permissions given from it, and removal.
- `package-provenance.mjs`: for each package, its source, fingerprint, license and permissions. An update that asks for more is flagged.
- `state-engine.mjs`: a change to the system is promoted only if every check passed and there is a way back.
- `kernel-adapter.mjs`: any core (Linux first) that offers the needed abilities.
- `unknown-unknown-lab.mjs`: ten assumptions to break on purpose, such as "power stays on while saving".
- `system-compiler.mjs`: joins all of the above into one checked description.

## Numbers and rules worth knowing

- Six planned generations, from a bootable small Linux to an own kernel only if measurements demand it.
- Buildroot version 2026.08, checked by fingerprint before unpacking.

## Watch out

- "Usable" permission needs the caller to say whether a parent was removed (`ancestorRevoked`). The function does not walk the chain itself.
- The build downloads from the internet and takes long. Not tested.

## What is worth keeping

The list of assumptions to break. It is a good test list for any system that saves data: clock jumps, false "saved" answers, lost power.

## If you want to change something

- The assumptions: `defaultOsAssumptionPortfolio` in `src/uberos/unknown-unknown-lab.mjs`.
- The image: `uberos/buildroot/`.
