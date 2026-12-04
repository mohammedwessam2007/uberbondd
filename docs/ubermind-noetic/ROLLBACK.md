# Rollback

The previous release is kept byte-for-byte as `previous/UberMind-Vault_PREVIOUS_2026-12-03.zip` inside the release package.

## Roll back the vault
1. Close the browser tab.
2. Move the current `UberMind-Vault` folder aside (do not delete it until you are sure).
3. Unzip `previous/UberMind-Vault_PREVIOUS_2026-12-03.zip` in its place.
4. If you use Claude Code's hook, copy the restored vault to `~/.ubermind/vault` and delete `~/.ubermind/passages.idx.json` so the passage index rebuilds.

## Roll back only the visual app
Delete `UberMind-Vault/Noetic/`. Nothing else depends on it: the Markdown vault, `ROUTER.json`, `brain.json` and the original `UberMind Brain.html` are unaffected.

## Roll back the code
The code changes are one commit on branch `ccr-958f3bc2-b1awpo`. Run `git revert <commit>`, then rebuild the vault with the build command in STARTUP_OFFLINE_MOBILE.md.

## Passage IDs after rollback
The previous release uses title-based passage IDs. Notes written against the new IDs can be mapped back with `15 Validation/passage-id-migration.tsv` (columns: old_id, occurrence, new_id).

## Integrity check
`PRESERVATION_MANIFEST.txt` lists SHA-256 for every vault file. Run `sha256sum -c PRESERVATION_MANIFEST.txt` from inside the vault folder (Linux/macOS) to confirm a restore is intact.
