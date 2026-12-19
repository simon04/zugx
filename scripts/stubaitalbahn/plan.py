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

def best(s, H, end=None, turn=FUL_MIN):
    """crossing loops for interval H up to stop index end (default Fulpmes): first block (from the
    double track at Stubaitalbf) ≤ H, inner blocks exactly H (waits fill up), last block ≤ H.

    The turnarounds are not free: the tram that crossed at the last loop c_m must, after its
    turnaround, meet the next uphill tram there again, so the last block plus turnaround take
    ceil((last block + turn) / H) intervals; likewise the first block plus city section and Hbf
    stand. Trams = (m - 1) + both. → (trams, total wait, crossing loops, round trip) or None"""
    end = len(s) - 1 if end is None else end
    lp = [i for i in loops if i <= end]
    city = CITY_OUT + CITY_BACK + HBF_MIN
    ivs = lambda x: math.ceil(x / H - 1e-9)
    if s[end] <= H:
        k = ivs(city + s[end] + turn)
        return k, 0.0, [], city + s[end] + turn
    # DP over loops in km order: state = last crossing loop, value = (intervals so far, waits)
    dp = {}
    for j in lp[1:]:
        if j != end and s[j] + BUF <= H:
            dp[j] = ((ivs(city + s[j] + BUF), 0.0), [j])
    for j in lp:
        if j not in dp:
            continue
        (n, w), path = dp[j]
        for k in lp:
            if k <= j or k == end:
                continue
            blk = s[k] - s[j] + BUF
            if blk <= H:
                key = (n + 1, w + H - blk)
                if k not in dp or key < (dp[k][0][0], dp[k][0][1] - 1e-9):
                    dp[k] = (key, path + [k])
    res = None
    for j, ((n, w), path) in dp.items():  # the crossing at j is already counted in its block
        if s[end] - s[j] <= H:
            key = (n + ivs(s[end] - s[j] + turn), w)
            if res is None or key < res[:2]:
                res = (*key, path, city + s[end] + turn + w)
    return res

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
        veh, w, path, cyc = r
        print(f"   {H:2} min: Kreuzungen {', '.join(names[i] for i in path) or '–'}; Wartezeit {w:.1f} min/Umlauf; Umlauf ≥ {cyc:.0f} min → {veh} Fahrzeuge, Puffer {veh * H - cyc:.1f} min")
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
