"""Scan every interval (whole minutes) and every terminus with a passing loop: trams needed and
buffer time, for several speed scenarios.

    python3 -I scan.py [min max]        interval range, default 15 60

Buffer = trams × interval − (running time + minimum turnarounds + crossing waits): extra time
per round trip that can absorb delays (spread over the turnarounds). Crossing rule as in
plan.py; the terminus is a station with a passing loop where the tram turns."""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import run
from plan import times, S, BUF, CITY_OUT, CITY_BACK, HBF_MIN, FUL_MIN, names, loops

TURN = {"Fulpmes": FUL_MIN}  # elsewhere: KREITH_MIN
MINBUF = float(os.environ.get("STB_MINBUF", "0"))  # min buffer per round trip to count a result
TURN_OTHER = 3  # min turnaround at an intermediate terminus (change of cab, assumption)
TERMINI = ["Mutters", "Mu Kreith", "Telfer Wiesen", "Luimes", "Ort", "Fulpmes"]
LABEL = {"Mu Kreith": "Kreith", "Ort": "Telfes"}

def best(s, end, H):
    """crossing loops up to stop index end; → (wait, path) or None"""
    lp = [i for i in loops if i <= end]
    if s[end] <= H:
        return 0.0, []
    dp = {j: (0.0, [j]) for j in lp[1:] if j != end and s[j] + BUF <= H}
    changed = True
    while changed:
        changed = False
        for j, (w, path) in list(dp.items()):
            for k in lp:
                if k <= j or k == end:
                    continue
                blk = s[k] - s[j] + BUF
                if blk <= H:
                    w2 = w + H - blk
                    if k not in dp or dp[k][0] > w2 + 1e-9:
                        dp[k] = (w2, path + [k])
                        changed = True
    res = None
    for j, (w, path) in dp.items():
        if s[end] - s[j] + BUF <= H and (res is None or w < res[0]):
            res = (w, path)
    return res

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
            r = best(s, end, H)
            if r is None:
                continue
            w, path = r
            cyc = CITY_OUT + up + TURN.get(term, TURN_OTHER) + down + CITY_BACK + HBF_MIN + w
            k = math.ceil(cyc / H - 1e-9)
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
