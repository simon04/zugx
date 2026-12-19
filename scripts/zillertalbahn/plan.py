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
from run import VEHICLES, DWELL, LOOP_NAMES, section_times

RES = 1.05  # running-time reserve on the technical minimum
BUF = 1.0   # min per crossing in a station
TURN = 5    # min turnaround at each terminal (assumption)
STEP = 0.1  # min, resolution on double-track sections
LOOPS = set(LOOP_NAMES)
LOOPS |= set(filter(None, os.environ.get("ZB_LOOPS", "").split("|")))
# double-track sections (km): Schlitters – Gagering (2025), Kaltenbach – Aschau (2010),
# Zell – Ramsau-Hippach (2008)
DT = [(6.443, 8.2), (16.506, 20.33), (24.369, 27.592)]
DT += [tuple(map(float, x.split("-"))) for x in filter(None, os.environ.get("ZB_DT", "").split("|"))]

def minutes(veh, vmax=None, skip=()):
    """stops, minutes per section uphill and downhill (reserve and dwell included); stops in
    `skip` are passed without a halt"""
    st, out, back = section_times(veh, vmax, skip)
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

def best(st, s, H, turn_a=None):
    """→ (train sets, wait, [labels], round trip with minimum turnarounds) or None.

    With crossings c1 … cm, the turnaround in Jenbach is fixed by the first block s1 (o + b up to
    c1): the train that arrives there leaves on the next departure of the interval, so block plus
    turnaround take ceil((s1 + TURN) / H) intervals; likewise in Mayrhofen. Sets =
    (m - 1) + ceil((s1 + TURN) / H) + ceil((s_end + TURN) / H). turn_a: minimum turnaround in
    Jenbach instead of TURN (31 = today's node: arrival :08, departure :09 of the next train)."""
    ta = TURN if turn_a is None else turn_a
    end = s[-1]
    ivs = lambda x: math.ceil((x + TURN) / H - 1e-9)
    if end <= H:
        return math.ceil((end + TURN + ta) / H - 1e-9), 0.0, [], end + TURN + ta
    c = candidates(st, s)
    dp = {}
    for i, (x, buf, _) in enumerate(c):
        if x + buf <= H:
            dp[i] = ((ivs(x + buf + ta - TURN), 0.0), [i])
    for i in range(len(c)):  # c is sorted, so one pass in order suffices
        if i not in dp:
            continue
        (n, w), path = dp[i]
        for k in range(i + 1, len(c)):
            blk = c[k][0] - c[i][0] + c[k][1]
            if blk > H:
                break
            key = (n + 1, w + H - blk)
            if k not in dp or key < (dp[k][0][0], dp[k][0][1] - 1e-9):
                dp[k] = (key, path + [k])
    res = None
    for i, ((n, w), path) in dp.items():
        if end - c[i][0] <= H:
            key = (n + ivs(end - c[i][0]), w)
            if res is None or key < res[:2]:
                res = (*key, [c[j][2] for j in path], end + TURN + ta + key[1])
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
        sets, w, path, _ = r
        out[H] = (sets, w, path)
        print(f"   {H:2} min: Kreuzungen {', '.join(path) or '–'}; Kreuzungsaufenthalte {w:.1f} min/Umlauf; "
              f"Umlauf {sets * H} min → {sets} Garnituren")
    return out

if __name__ == "__main__":
    name = sys.argv[1] if len(sys.argv) > 1 else "heute"
    vmax = int(sys.argv[2]) if len(sys.argv) > 2 else None
    report(f"{name}, V_max {vmax or 'heute'}", *minutes(VEHICLES[name], vmax))
