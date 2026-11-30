"""Summarise match runs: score, accuracy, sacrifices and style metrics.

usage: python tools/report.py maia_k2400 maia_new ...   (tags = file names without .log/.pgn, searched under results/)
Style metrics are shares of CHIMERA's own moves. "qtrade" counts games with any queen-for-queen capture (either side).
"gate" = moves actually played that only the final boss's practical / killer-instinct gate admitted.
"""
import glob
import os
import re
import statistics as st
import sys

import chess
import chess.pgn

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "results")


def find(tag, ext):
    hits = glob.glob(os.path.join(ROOT, "**", f"{tag}{ext}"), recursive=True)
    return hits[0] if hits else None


def acc(tag):
    t = open(find(tag, ".log")).read()
    res = re.findall(r"chimera=(\w+) result=(\S+)", t)
    pts = [1 if ((c == "white") == (r == "1-0") and r != "1/2-1/2") else .5 if r in ("1/2-1/2", "*") else 0 for c, r in res]
    n = len(res)
    me = [float(x) for x in re.findall(r"CHIMERA +accuracy=([\d.]+)%", t)][:n]
    op = [float(x) for x in re.findall(r"opponent accuracy=([\d.]+)%", t)][:n]
    sac = re.search(r"sacrifices per game \[(.*?)\]", t)
    sac = [int(x) for x in sac.group(1).split(",")] if sac else [0]
    gate = re.search(r"BOSS_GATE played moves: (\d+)", t)
    bl = re.search(r"total CHIMERA .*blunder=(\d+)", t)
    obl = re.search(r"total opponent .*blunder=(\d+)", t)
    return dict(w=pts.count(1), d=pts.count(.5), l=pts.count(0), score=sum(pts) / max(1, n),
                acc=st.mean(me) if me else 0, opp=st.mean(op) if op else 0, sacs=st.mean(sac),
                gate=gate.group(1) if gate else "-", bl=bl.group(1) if bl else "-", obl=obl.group(1) if obl else "-")


def style(tag):
    rows = []
    with open(find(tag, ".pgn")) as fh:
        while (g := chess.pgn.read_game(fh)):
            col = chess.WHITE if g.headers["White"] == "CHIMERA" else chess.BLACK
            b, n, chk, kmv, flank, q, plies = g.board(), 0, 0, 0, 0, False, 0
            for mv in g.mainline_moves():
                plies += 1
                if b.turn == col:
                    n += 1
                    chk += b.gives_check(mv)
                    p = b.piece_type_at(mv.from_square)
                    kmv += p == chess.KING and not b.is_castling(mv)
                    flank += p == chess.PAWN and chess.square_file(mv.from_square) in (0, 1, 6, 7)
                if b.is_capture(mv) and b.piece_type_at(mv.from_square) == chess.QUEEN \
                        and b.piece_type_at(mv.to_square) == chess.QUEEN:
                    q = True
                b.push(mv)
            rows.append((n, chk, kmv, flank, q, plies))
    N = sum(r[0] for r in rows)
    f = lambda i: 100 * sum(r[i] for r in rows) / N
    return dict(chk=f(1), king=f(2), flank=f(3), qt=sum(r[4] for r in rows), games=len(rows),
                plies=st.mean(r[5] for r in rows))


print(f"{'run':18s} W-D-L     score  acc   opp   sacs  checks king  flank  qtrade  plies  gate  bl/oppbl")
for tag in sys.argv[1:]:
    a, s = acc(tag), style(tag)
    print(f"{tag:18s} {a['w']}-{a['d']}-{a['l']:<5d} {a['score']:.3f}  {a['acc']:.1f}  {a['opp']:.1f}  {a['sacs']:.1f}   "
          f"{s['chk']:.1f}  {s['king']:.1f}  {s['flank']:.1f}   {s['qt']}/{s['games']}    {s['plies']:.0f}    "
          f"{a['gate']:>4}  {a['bl']}/{a['obl']}")
