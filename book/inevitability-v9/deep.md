# Inevitability Engine V9 carrier, read from the source

Read on 2026-12-23.

Read fully: `scripts/materialize-inevitability-v9.py`, the carrier `README.md`, `CLAUDE_START_V9.md`. The V9 text itself was not read, because it cannot be built.
Tested: the program was run on a copy of the carrier in a temporary folder.

## The short truth

**The 146 MB file cannot be rebuilt.** The program checked 16 pieces of the version 7 seed. 15 are correct. Piece 16 has 6,500 characters instead of 12,933, so about 4,800 bytes of compressed text are missing. The program answers `CARRIER_INCOMPLETE` and does not pretend. The same short piece is the only version in this repository's history.

`CLAUDE_START_V9.md` still tells an assistant to build it and require success. That cannot happen today.

## How it should work

1. The 16 pieces are joined, unpacked and checked against a fingerprint.
2. A generator program (2 pieces) is unpacked and run. It writes the 146,566,257-byte version 9.
3. Size, line count and fingerprint must all match.

The generator pieces were not reached in my run.

## What is worth keeping

The honest failure: check every piece, say which is broken and what would fix it, never lower the fingerprint.

## If you want to change something

The only real repair is the original version 7 file: 1,916,551 bytes, with the fingerprint written in `artifacts/inevitability-v9-carrier/MANIFEST.json`. Look for it on the owner's own devices.
