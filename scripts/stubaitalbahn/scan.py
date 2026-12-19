"""Scan every interval (whole minutes) and every terminus with a passing loop: trams needed and
buffer time, for several speed scenarios.

    python3 -I scan.py [min max]        interval range, default 15 60

Buffer = trams × interval − (running time + minimum turnarounds + crossing waits): extra time
per round trip that can absorb delays (spread over the turnarounds). Crossing rule as in
plan.py; the terminus is a station with a passing loop where the tram turns."""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import run
from plan import times, S, best, FUL_MIN, names

TURN = {"Fulpmes": FUL_MIN}  # elsewhere: KREITH_MIN
MINBUF = float(os.environ.get("STB_MINBUF", "0"))  # min buffer per round trip to count a result
TURN_OTHER = 3  # min turnaround at an intermediate terminus (change of cab, assumption)
TERMINI = ["Na Hölltal", "Mutters", "Mu Nockhofweg/Muttereralmbahn", "Mu Feldeler", "Mu Kreith", "Telfer Wiesen", "Luimes",
           "Ort", "Fulpmes"]
LABEL = {"Na Hölltal": "Hölltal", "Mu Nockhofweg/Muttereralmbahn": "Nockhofweg", "Mu Feldeler": "Feldeler",
         "Mu Kreith": "Kreith", "Ort": "Telfes"}

def scenarios():
    yield "heute", times(run.profile(+1, "now"), run.profile(-1, "now"))
    for bf, sw, lbl in ((30, 20, "Bf 30/20"), (40, 30, "Bf 40/30")):
        run.BF_V, run.SW_V = bf, sw
        yield lbl, times(run.profile(+1, "now"), run.profile(-1, "now"))
    run.BF_V, run.SW_V = 20, 15
    yield "40 km/h", times(run.profile(+1, "curve", 0.65, 40), run.profile(-1, "curve", 0.65, 40))

def scan(o, b, t0, t1):
    s = S(o, b)
    out = {}
    for term in TERMINI:
        end = names.index(term)
        up, down = sum(o[:end]), sum(b[:end])
        for H in range(t0, t1 + 1):
            r = best(s, H, end, TURN.get(term, TURN_OTHER))
            if r is None:
                continue
            k, w, path, cyc = r
            out[term, H] = (k, k * H - cyc, w, [names[i] for i in path])
    return out

if __name__ == "__main__":
    t0, t1 = (int(sys.argv[1]), int(sys.argv[2])) if len(sys.argv) > 2 else (15, 60)
    for lbl, (o, b) in scenarios():
        res = scan(o, b, t0, t1)
        print(f"\n## {lbl}")
        print(f"   kürzeste Taktzeit je Kurszahl (Puffer je Umlauf, mindestens {MINBUF:g} min), Endstelle →")
        print("   Kurse " + "".join(f"{LABEL.get(t, t):>18}" for t in TERMINI))
        for k in range(2, 11):
            row = []
            for term in TERMINI:
                cand = [(H, buf) for (t, H), (kk, buf, w, p) in res.items() if t == term and kk <= k and buf >= MINBUF]
                if cand:
                    H, buf = min(cand)
                    row.append(f"{H:3} min ({buf:4.1f})")
                else:
                    row.append("–")
            print(f"   {k:5} " + "".join(f"{c:>18}" for c in row))
        if "-v" in sys.argv:
            for (t, H), (k, buf, w, p) in sorted(res.items()):
                print(f"   {LABEL.get(t, t):14} {H:3} min: {k} Kurse, Puffer {buf:4.1f}, Kreuzungsaufenthalt {w:4.1f}, {', '.join(p)}")
