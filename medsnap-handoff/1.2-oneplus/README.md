# MedSnap 1.2-oneplus — handoff

Builds on 1.1-final (`../final/`), same architecture. Source commit in the MedSnap repo: `a666708` on branch `final`
(parent `2212d21` = 1.1-final, root `31cd7eb` = canonical original v9).

Files (APK 286 MB, source 43 MB) are in the founder's private Google Drive folder **MedSnap-1.2-oneplus**
(inside the MedSnap delivery folder), split into ≤ 6.5 MB parts because the upload tool caps files at ~7 MB.
See `REASSEMBLE.txt`, `SHA256SUMS.txt`, `PARTS-SHA256SUMS.txt`. The APK and the source are not stored in this
public repository.

- What changed and how each item was verified (DOC / HOST / EMU / PHONE): `VERIFICATION.md`
- Install (side by side, keeps the old app and its data): `INSTALL.md`
- Code diff vs 1.1-final: `MedSnap-1.2-vs-1.1-final.patch`
- Bench results (host, real inference): `ocr_score.txt`, `voice_score.txt`

Open: in-place upgrade needs the original signing key; nothing was run on the physical OnePlus 15; the shipped
DeepSeek model's answer quality was not evaluated (paid, needs approval).
