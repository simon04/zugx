import os, sys, math, itertools
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from run import *

RES = 1.05      # running-time reserve on the technical minimum (today's plan: ≈ 5 %)
BUF = 0.5       # min per crossing (both trains in the loop, release by the train control)
CITY_OUT, CITY_BACK = 15, 17   # Hbf → Stubaitalbf (incl. 2 min there), Stubaitalbf → Hbf
HBF_MIN, FUL_MIN = 5, 4        # minimum stand at the Hbf (terminal A), turnaround in Fulpmes
names = [s[1] for s in stops]
loops = [i for i, nme in enumerate(names) if nme in LOOPS]

def times(lo, lb):
    out, back = section_times(lo, lb)
    o = [(t * RES + DWELL) / 60 for t in out]
    b = [(t * RES + DWELL) / 60 for t in back]
    return o, b

def S(o, b):
    """o+b from Stubaitalbf to each stop (sum of both directions' minutes)"""
    acc, res = 0.0, [0.0]
    for x, y in zip(o, b):
        acc += x + y
        res.append(acc)
    return res

def best(s, H):
    """crossing loops for interval H: first block (from the double track at Stubaitalbf) ≤ H, inner
    blocks exactly H (waits fill up), last block (to the 3 tracks of Fulpmes) ≤ H.
    → (total wait min, crossing loops) or None"""
    end = len(s) - 1
    total = s[end]
    if total <= H:
        return 0.0, []
    bestv = None
    # DP over loops: state = last crossing loop, value = waits so far
    dp = {}
    for j in loops[1:-1]:
        if s[j] + BUF <= H:
            dp[j] = (0.0, [j])
    # the cumulative time with waits: after crossing at loop j with waits w, position = s[j] + w
    for _ in range(len(loops)):
        new = dict(dp)
        for j, (w, path) in dp.items():
            for k in loops:
                if k <= j or k == end:
                    continue
                blk = s[k] - s[j] + BUF
                if blk <= H:
                    w2 = w + (H - blk)
                    if k not in new or new[k][0] > w2:
                        new[k] = (w2, path + [k])
        if new == dp:
            break
        dp = new
    for j, (w, path) in dp.items():
        if s[end] - s[j] + BUF <= H:
            if bestv is None or w < bestv[0]:
                bestv = (w, path)
    return bestv

def report(label, o, b):
    s = S(o, b)
    up, down = sum(o), sum(b)
    print(f"\n## {label}: Berg {up:.1f} min, Tal {down:.1f} min (Stubaitalbf – Fulpmes)")
    print("   o+b an den Ausweichen: " + ", ".join(f"{names[i]} {s[i]:.0f}" for i in loops))
    for H in (60, 30, 20, 15):
        r = best(s, H)
        if r is None:
            print(f"   {H:2} min: keine Kreuzungsfolge möglich")
            continue
        w, path = r
        cyc = CITY_OUT + up + FUL_MIN + down + CITY_BACK + HBF_MIN + w
        veh = math.ceil(cyc / H - 1e-9)
        print(f"   {H:2} min: Kreuzungen {', '.join(names[i] for i in path) or '–'}; Wartezeit {w:.1f} min/Umlauf; Umlauf ≥ {cyc:.0f} min → {veh} Fahrzeuge")
    return s

if __name__ == "__main__":
    # timetable minutes per section between all stops (all_stops), summed up to the modelled stops
    tt_all_o = [6,1,3,3,2,2,2,2,2,2,2,2,2,3,5,3,2,4]
    tt_all_b = [6,1,2,3,2,2,2,2,2,2,2,2,2,2,5,4,3,2]
    keep = {k for k, _ in stops}
    tt_o, tt_b, ao, ab = [], [], 0, 0
    for (k, _), x, y in zip(all_stops[1:], tt_all_o, tt_all_b):
        ao += x; ab += y
        if k in keep:
            tt_o.append(ao); tt_b.append(ab); ao = ab = 0
    report("Fahrplan heute (Minuten)", tt_o, tt_b)
    lo, lb = profile(+1, "now"), profile(-1, "now")
    report("heutige Höchstgeschwindigkeiten, Mindestfahrzeit + 5 %", *times(lo, lb))
    for aq, cap in ((0.65, 40), (0.65, 50), (0.65, 60), (1.0, 70)):
        report(f"auf Bogengeschwindigkeit angehoben (a_q {aq} m/s², max. {cap} km/h)", *times(profile(+1, "curve", aq, cap), profile(-1, "curve", aq, cap)))
