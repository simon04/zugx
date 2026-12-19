"""Zillertalbahn: every interval (whole minutes) and every terminus with a passing loop, train sets
needed and buffer time, for several vehicle and speed scenarios.

    python3 -I scan.py [min max] [-v]        interval range, default 15 60

Buffer = sets × interval − (running time + minimum turnarounds + crossing waits): extra time per
round trip that can absorb delays. Crossing rule as in plan.py (Jenbach – terminus)."""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import run
from plan import minutes, best

MINBUF = float(os.environ.get("ZB_MINBUF", "2"))  # min buffer per round trip to count a result
TERMINI = ["Fügen-Hart", "Uderns", "Kaltenbach-Stumm", "Aschau", "Zell", "Mayrhofen"]
SCEN = [("heute", "heute", None, 0), ("neu", "neu", None, 0), ("neu, 80 km/h", "neu", 80, 0),
        ("heute, Bahnhöfe 40 km/h", "heute", None, 40), ("neu, 80 km/h, Bahnhöfe 40 km/h", "neu", 80, 40)]

def scan(veh, vmax, bf, t0, t1):
    run.BF_V = bf
    st, o, b = minutes(run.VEHICLES[veh], vmax)
    names = [n for _, n in st]
    out = {}
    for term in TERMINI:
        e = names.index(term)
        s = [0.0]
        for x, y in zip(o[:e], b[:e]):
            s.append(s[-1] + x + y)
        for H in range(t0, t1 + 1):
            r = best(st[:e + 1], s, H)
            if r:
                k, w, path, cyc = r
                out[term, H] = (k, k * H - cyc, w, path, sum(o[:e]))
    return out

if __name__ == "__main__":
    nums = [int(a) for a in sys.argv[1:] if a.isdigit()]
    t0, t1 = nums if len(nums) == 2 else (15, 60)
    for lbl, veh, vmax, bf in SCEN:
        res = scan(veh, vmax, bf, t0, t1)
        print(f"\n## {lbl}: Fahrzeit Jenbach → " + ", ".join(
            f"{t} {res[t, t1][4]:.1f}" for t in TERMINI if (t, t1) in res))
        print(f"   kürzeste Taktzeit je Garniturenzahl (Puffer je Umlauf ≥ {MINBUF:g} min), Endstelle →")
        print("   Garn. " + "".join(f"{t[:14]:>16}" for t in TERMINI))
        for k in range(1, 13):
            row = []
            for term in TERMINI:
                c = [(H, buf) for (t, H), (kk, buf, *_) in res.items() if t == term and kk <= k and buf >= MINBUF - 1e-9]
                row.append(f"{min(c)[0]:3} min ({min(c)[1]:4.1f})" if c else "–")
            print(f"   {k:5} " + "".join(f"{c:>16}" for c in row))
        if "-v" in sys.argv:
            for (t, H), (k, buf, w, p, _) in sorted(res.items()):
                print(f"   {t:16} {H:3} min: {k} Garnituren, Puffer {buf:4.1f}, Kreuzungsaufenthalt {w:4.1f}, {', '.join(p)}")
