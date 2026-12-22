"""Unpowered bench envelope study, millimetres. Run with Python 3.9+."""
from itertools import combinations
from math import isclose

REFERENCE = 72 * 27 * 10.5


def layout(gap=1.5, low=3.0, speaker=4.0, socket=5.0, depth=8.0,
           receiver=2.4, amp=3.4, switch=6.0, pack=5.0):
    """x,y start at top left. z starts at the open driver face."""
    if not 1 <= gap <= 2 or not 0 < depth <= 8:
        raise ValueError("Outside checked gap range or socket intrudes over amplifier")
    width = max(58 + gap, 55 + 3*gap) + 3
    height = 33 + gap
    right = width - 1.5
    x = right - 29
    y = 13.5 + gap
    # Each item is x, y, z, length, width, height.
    parts = {
        "speaker": (7.5, 1.5, 0, 20, 20, speaker),
        "receiver": (1.5, 3.5, speaker+1.0, 23, 16, receiver),
        "switch": (27.5+gap, 1.5, 1, 14, 10, switch),
        "piezo": (41.5+2*gap, 1.5, 0, 12, 12, 2),
        "resistor": (53.5+3*gap, 3.5, 1, 3, 8, 3),
        "protected pack": (1.5, 21.5+gap, 1, 29, 10, pack),
        "amplifier": (x, y, 1, 21, 18, amp),
        "charger": (width-26, y+0.5, 1+amp+0.6, 26-depth, 17, low),
        # Clearance envelope for the tall port end, not a connector footprint.
        "port": (width-depth, y+0.5, 1, depth, 17, socket),
    }
    # Tall port and low board share a rear datum. A short port can also
    # extend up to this datum. A taller one sets overall stack height.
    datum = max(1+amp+0.6+low, 1+socket)
    for key in ("charger", "port"):
        a, b, _, l, w, h = parts[key]
        parts[key] = (a, b, datum-h, l, w, h)
    thickness = max(p[2]+p[5] for p in parts.values()) + 1
    return (width, height, thickness), parts


def validate(size, parts, gap):
    width, height, thickness = size
    for key, (x, y, z, l, w, h) in parts.items():
        if (min(l, w, h) <= 0 or min(x, y, width-x-l+(1.5 if key=="port" else 0), height-y-w) < 1.5
                or z < (0 if key in ("speaker", "piezo") else 1)
                or z+h > thickness-1+1e-8):
            raise ValueError(key)
    for (ka, a), (kb, b) in combinations(parts.items(), 2):
        clear = [max(a[i]-b[i]-b[i+3], b[i]-a[i]-a[i+3]) for i in range(3)]
        # The port and the charger are two zones of one PCB.
        if {ka, kb} == {"charger", "port"}:
            continue
        if {ka, kb} == {"amplifier", "port"} and clear[0] >= 1.5:
            continue  # fixed socket clearance even in the wider layout
        if max(clear[:2]) < gap-1e-8 and clear[2] < 0.6-1e-8:
            raise ValueError((ka, kb))


def run():
    for gap in (1, 1.5, 2):
        size, parts = layout(gap)
        validate(size, parts, gap)
        w, h, t = size
        print(f"{w} x {h} x {t} mm | {w*h*t/1000:.3f} cm3 | tie {REFERENCE/(w*h):.4f} mm")
    for changes, expected in [({"low":3.5}, 9.5), ({"speaker":5}, 9.4),
                              ({"switch":10}, 12), ({"socket":8}, 10)]:
        size, parts = layout(**changes)
        validate(size, parts, 1.5)
        if not isclose(size[2], expected):
            raise RuntimeError(changes)
    for fault in ("depth", "overlap", "edge"):
        try:
            if fault == "depth":
                layout(depth=9)
                raise RuntimeError("accepted long socket")
            size, parts = layout()
            parts["switch"] = (10 if fault == "overlap" else 0, 2, 1, 14, 10, 6)
            validate(size, parts, 1.5)
        except ValueError:
            continue
        raise RuntimeError(fault)
    print("Height sensitivities and negative controls passed")


if __name__ == "__main__":
    run()


def export_scad(filename, gap=1.5, **measured):
    """Write an editable clearance model, not a fabrication solid."""
    size, parts = layout(gap, **measured)
    validate(size, parts, gap)
    colors = ["#24455d", "#4581B8", "#596270", "#DC9A32", "#A15436",
              "#A4ADBA", "#007E72", "#6B54AD", "#BC96E5"]
    with open(filename, "w", encoding="utf8") as out:
        print("// ToothLink E | external bench envelopes in mm. Set explode=0 for fit.", file=out)
        print("explode = 10;", file=out)
        print(f"%cube({list(size)});", file=out)
        for (key, (x, y, z, l, w, h)), color in zip(parts.items(), colors):
            lift = "+explode" if key in ("receiver", "charger", "port") else ""
            print(f'// {key}\ncolor("{color}") translate([{x},{y},{z}{lift}])', file=out)
            if key in ("speaker", "piezo"):
                print(f"    translate([{l/2},{w/2},0]) cylinder(d={l},h={h},$fn=80);", file=out)
            else:
                print(f"    cube([{l},{w},{h}]);", file=out)
