"""Zillertalbahn: crossings, waits and train sets per interval for a vehicle.

    python3 -I plan.py [vehicle] [vmax]

Symmetric interval timetable on a single track: two consecutive crossings of a train are one
interval H apart in (uphill + downhill) running time. Crossings happen in a station with a
passing loop (BUF minutes for entry and release) or anywhere on a double-track section (flying
crossing, no extra time). The first and last block (to the terminals) are at most H; waits fill
up blocks that are shorter than H.

Environment: ZB_DT="km-km|…" adds double-track sections, ZB_LOOPS="Rotholz|…" adds stations."""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from run import VEHICLES, DWELL, section_times

RES = 1.05  # running-time reserve on the technical minimum
BUF = 1.0   # min per crossing in a station
TURN = 5    # min turnaround at each terminal (assumption)
STEP = 0.1  # min, resolution on double-track sections
# stations with a passing loop (Bahnhof in the route diagram; Rotholz: no crossings since 2021)
LOOPS = {"Strass", "Schlitters-Bruck", "Gagering", "Fügen-Hart", "Uderns", "Kaltenbach-Stumm",
         "Aschau", "Zell", "Ramsau-Hippach"}
LOOPS |= set(filter(None, os.environ.get("ZB_LOOPS", "").split("|")))
# double-track sections (km): Schlitters – Gagering (2025), Kaltenbach – Aschau (2010),
# Zell – Ramsau-Hippach (2008)
DT = [(6.443, 8.2), (16.506, 20.33), (24.369, 27.592)]
DT += [tuple(map(float, x.split("-"))) for x in filter(None, os.environ.get("ZB_DT", "").split("|"))]

def minutes(veh, vmax=None):
    st, out, back = section_times(veh, vmax)
    o = [(t * RES + DWELL) / 60 for t in out]
    b = [(t * RES + DWELL) / 60 for t in back]
    return st, o, b

def candidates(st, s):
    """crossing points: (s position, buffer, label)"""
    kms = [k for k, _ in st]
    def s_at(km):
        for i in range(len(kms) - 1):
            if kms[i] <= km <= kms[i + 1]:
                return s[i] + (km - kms[i]) / (kms[i + 1] - kms[i]) * (s[i + 1] - s[i])
        return s[-1]
    def km_at(x):
        for i in range(len(s) - 1):
            if s[i] <= x <= s[i + 1]:
                return kms[i] + (x - s[i]) / (s[i + 1] - s[i]) * (kms[i + 1] - kms[i])
        return kms[-1]
    c = [(s[i], BUF, nm) for i, (_, nm) in enumerate(st) if nm in LOOPS]
    for a, b in DT:
        x = s_at(a)
        while x <= s_at(b):
            c.append((x, 0.0, f"zweigleisig km {km_at(x):.1f}"))
            x += STEP
    return sorted(c)

def best(st, s, H):
    """→ (wait, [labels]) or None"""
    end = s[-1]
    if end <= H:
        return 0.0, []
    c = candidates(st, s)
    dp = {}
    for i, (x, buf, _) in enumerate(c):
        if x + buf <= H:
            dp[i] = (0.0, [i])
    for i in range(len(c)):  # c is sorted, so one pass in order suffices
        if i not in dp:
            continue
        w, path = dp[i]
        for k in range(i + 1, len(c)):
            blk = c[k][0] - c[i][0] + c[k][1]
            if blk > H:
                break
            w2 = w + H - blk
            if k not in dp or dp[k][0] > w2 + 1e-9:
                dp[k] = (w2, path + [k])
    res = None
    for i, (w, path) in dp.items():
        if end - c[i][0] <= H and (res is None or w < res[0]):
            res = (w, [c[j][2] for j in path])
    return res

def report(label, st, o, b, intervals=(60, 30, 20, 15)):
    s = [0.0]
    for x, y in zip(o, b):
        s.append(s[-1] + x + y)
    up, down = sum(o), sum(b)
    print(f"\n## {label}: Jenbach → Mayrhofen {up:.1f} min, zurück {down:.1f} min (Mindestfahrzeit + {RES - 1:.0%})")
    out = {}
    for H in intervals:
        r = best(st, s, H)
        if r is None:
            print(f"   {H:2} min: keine Kreuzungsfolge möglich")
            continue
        w, path = r
        cyc = up + down + 2 * TURN + w
        sets = math.ceil(cyc / H - 1e-9)
        out[H] = (sets, w, path)
        print(f"   {H:2} min: Kreuzungen {', '.join(path) or '–'}; Wartezeit {w:.1f} min/Umlauf; "
              f"Umlauf ≥ {cyc:.0f} min → {sets} Garnituren")
    return out

if __name__ == "__main__":
    name = sys.argv[1] if len(sys.argv) > 1 else "heute"
    vmax = int(sys.argv[2]) if len(sys.argv) > 2 else None
    report(f"{name}, V_max {vmax or 'heute'}", *minutes(VEHICLES[name], vmax))
