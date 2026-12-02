#!/usr/bin/env python3
"""Sustained random-read test of the phone's storage, the make-or-break number for Pocket-Ergo.

Writes a test file once (default 8 GB), then for duration_s reads random 16 MB chunks,
dropping the page cache so RAM can't fake the result. Prints GB/s per window plus battery
temperature, and with --save writes the sustained speed into pocket.config.json.

Run in Termux:  python bench_flash.py            (full 10 min test)
                python bench_flash.py --quick    (1 GB file, 60 s, smoke test)
                python bench_flash.py --save     (store result in config)
Delete the test file afterwards with --clean.
"""
import json, os, random, statistics, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
CFG = os.path.join(HERE, "pocket.config.json")
BATT = "/sys/class/power_supply/battery/temp"


def batt_c():
    try:
        with open(BATT) as f:
            return int(f.read().strip()) / 10
    except Exception:
        return None


def drop_cache(fd):
    try:
        os.posix_fadvise(fd, 0, 0, os.POSIX_FADV_DONTNEED)
    except (AttributeError, OSError):
        pass


def ensure_file(path, size_gb):
    size = int(size_gb * 1e9)
    if os.path.exists(path) and os.path.getsize(path) >= size:
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    block = bytearray(os.urandom(64 * 1024 * 1024))
    print(f"Writing {size_gb} GB test file (one time)...", flush=True)
    with open(path, "wb") as f:
        written, i = 0, 0
        while written < size:
            block[0:8] = i.to_bytes(8, "little")  # make every block different
            n = min(len(block), size - written)
            f.write(block[:n])
            written += n
            i += 1
        f.flush()
        os.fsync(f.fileno())


def run(bench, quick=False):
    file_gb = 1 if quick else bench["file_gb"]
    duration = 60 if quick else bench["duration_s"]
    window = 10 if quick else bench["window_s"]
    chunk = bench["chunk_mb"] * 1024 * 1024
    path = os.path.join(os.path.expanduser(bench["dir"]), "flash-test.bin")
    ensure_file(path, file_gb)
    size = os.path.getsize(path)
    slots = size // chunk
    buf = bytearray(chunk)
    fd = os.open(path, os.O_RDONLY)
    windows, start = [], time.time()
    w_start, w_bytes = start, 0
    print(f"Reading random {bench['chunk_mb']} MB chunks for {duration}s...", flush=True)
    try:
        while time.time() - start < duration:
            drop_cache(fd)
            off = random.randrange(slots) * chunk
            os.lseek(fd, off, os.SEEK_SET)
            got = os.readv(fd, [buf])
            w_bytes += got
            now = time.time()
            if now - w_start >= window:
                gbps = w_bytes / (now - w_start) / 1e9
                t = batt_c()
                windows.append(gbps)
                print(f"  t={now - start:5.0f}s  {gbps:5.2f} GB/s  battery {t if t is not None else '?'} C", flush=True)
                w_start, w_bytes = now, 0
    finally:
        os.close(fd)
    if not windows:
        raise SystemExit("Test too short to measure.")
    late = windows[len(windows) // 2:]
    return {"peak_gbps": max(windows), "sustained_gbps": statistics.median(late), "windows": windows}


def main(argv):
    cfg = json.load(open(CFG))
    bench = cfg["bench"]
    if "--clean" in argv:
        p = os.path.join(os.path.expanduser(bench["dir"]), "flash-test.bin")
        if os.path.exists(p):
            os.remove(p)
        print("Test file removed.")
        return
    r = run(bench, quick="--quick" in argv)
    print(f"\nPeak {r['peak_gbps']:.2f} GB/s, sustained (2nd half median) {r['sustained_gbps']:.2f} GB/s")
    verdict = "PROMISING" if r["sustained_gbps"] >= 2.5 else "MARGINAL" if r["sustained_gbps"] >= 1.2 else "TOO SLOW"
    print(f"Pocket-Ergo storage verdict: {verdict}")
    if "--save" in argv:
        cfg["device"]["flash_read_gbps"] = round(r["sustained_gbps"], 2)
        with open(CFG, "w") as f:
            json.dump(cfg, f, indent=2)
            f.write("\n")
        print("Saved to pocket.config.json -> now run: python budget.py")


if __name__ == "__main__":
    main(sys.argv[1:])
