"""Verify saved packing bounds, the D drawing and test audio without external packages."""
from pathlib import Path
from itertools import combinations
import hashlib
import wave

root = Path(__file__).resolve().parent


def check(condition, label):
    if not condition:
        raise ValueError(label)


def fit(rectangles, width, height, edge, gap):
    for x, y, w, h in rectangles:
        check(w > 0 and h > 0 and min(x, y, width-x-w, height-y-h) >= edge, "bounds")
    for (x, y, w, h), (a, b, c, d) in combinations(rectangles, 2):
        check(max(a-x-w, b-y-h, x-a-c, y-b-d) >= gap, "overlap or short gap")


rows = (root / "search-results.txt").read_text().splitlines()
check(len(rows) == 38, "missing search records")
for index, line in enumerate(rows):
    mode, gap, area, extent, *items = line.split()
    w, h = map(int, extent.split("x"))
    check(w*h == int(area), "area")
    rect = {key: tuple(map(int, value.split(",")))
            for key, value in (item.split(":") for item in items)}
    check(len(rect) == len(items), "duplicate name")
    fit(list(rect.values()), w, h, 2, int(gap))
    for key in ("USB", "SW", next(k for k in rect if k.startswith("BT"))):
        x, y, a, b = rect[key]
        horizontal = (a > b) != (key == "SW")
        check((x == 2 or x+a == w-2) if horizontal else
              (y == 2 or y+b == h-2), "edge access")
    if index == 30:
        check((w, h, mode, gap) == (73, 33, "0", "1"), "D precursor")

# D shifts the large search rectangles by half a millimetre on each axis.
common = [(1.5, 1.5, 26, 17), (1.5, 20.5, 29, 10), (31.5, 20.5, 14, 10)]
boards = [(28.5, 1.5, 21, 18), (52.5, 1.5, 16, 23)]
drivers = [(29.5, 4.5, 12, 12), (43.5, 6.5, 3, 8), (50.5, 7.5, 20, 20)]
for layer in (boards, drivers):
    fit(common + layer, 72, 32, 1.5, 1)
for invalid in (common + [(2, 2, 9, 9)], common + [(71, 21, 2, 2)]):
    try:
        fit(invalid, 72, 32, 1.5, 1)
    except ValueError:
        continue
    raise RuntimeError("invalid fit accepted")

reference = 72 * 27 * 10.5
check(72*32*8.4 < reference < 72*32*8.9, "height sensitivity")
check(73*31*9 < reference < 73*31*9.1, "edge sensitivity")
audio = root / "toothlink_wiring_test.wav"
check(hashlib.sha256(audio.read_bytes()).hexdigest() ==
      "78d6d5d6a2bdb9bfef9a13168acfa6de031435504310cf3e767cb84157c5d7cb", "WAV digest")
with wave.open(str(audio)) as stream:
    check(stream.getparams()[:4] == (2, 2, 48000, 1017600), "PCM format")
    for start, end, active in [(1.2, 5.7, 1), (8.5, 13, 0)] + [
            (16.4+i*.6, 17+i*.6, 1-i%2) for i in range(8)]:
        stream.setpos(round(start*48000))
        data = stream.readframes(round((end-start)*48000))
        for channel in range(2):
            signal = any(data[2*channel::4]) or any(data[2*channel+1::4])
            check(signal == (active == channel), "channel window")
print("38 layouts, D layers, negative controls, volume thresholds and WAV windows passed")
