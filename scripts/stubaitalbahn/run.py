"""Stubaitalbahn running times: technical minimum from the VzG speed limits, curves and gradients;
crossings, waits and trams per interval. Python 3.11+ (tomllib)."""
import math, os, sys, tomllib, json

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../packages/vzg/data")
vzg = tomllib.load(open(f"{ROOT}/stubaitalbahn.toml", "rb"))
ele = tomllib.load(open(f"{ROOT}/elevation/stubaitalbahn.toml", "rb"))
tr = vzg["tracks"][0]

# --- vehicle (Flexity Outlook, assumptions) ---
A_MAX = 1.0     # m/s² starting acceleration
P_M = 9.0       # W/kg: power per mass (≈ 400 kW / 45 t) → a = P_M / v above the starting range
B = 0.9         # m/s² service braking
V_VEH = 70 / 3.6
DWELL = 20      # s per stop
G = 9.81
DX = 5.0        # m step

KM0, KM1 = tr["kmFrom"], tr["kmTo"]
n = int((KM1 - KM0) * 1000 / DX) + 1
xs = [KM0 + i * DX / 1000 for i in range(n)]

# gradient from the terrain (every 100 m), smoothed over 400 m, clipped to ±55 ‰ (viaducts, cuttings)
g0, gs = ele["tracks"][0]["from"], ele["tracks"][0]["step"]
ground = ele["tracks"][0]["ground"]
def height(km):
    i = (km - g0) / gs
    i = min(max(i, 0), len(ground) - 1.001)
    k = int(i)
    return ground[k] + (i - k) * (ground[k + 1] - ground[k])
def grade(km):
    h = 0.2
    return max(-0.055, min(0.055, (height(km + h) - height(km - h)) / (2 * h * 1000)))

def limit_at(km, d):
    for a, b, f, r in tr["speeds"]:
        if a <= km < b:
            v = f if d > 0 else r
            return v if v != "" else None
    return None
curves = tr["curves"]
def radius_at(km):
    for a, b, r in curves:
        if a <= km <= b:
            return r
    return None

def curve_speed(r, aq):
    return math.sqrt(r * aq) * 3.6  # km/h, no cant

def profile(d, mode, aq=0.65, cap=60, raised=None):
    """speed limit (km/h) per point for direction d (+1 to Fulpmes, -1 back).
    mode 'now': signed limits; 'curve': limits raised to the curve speed (capped) where the
    curve allows more; raised: set of point indexes to raise (None = all)"""
    lim = []
    last = 30
    for i, km in enumerate(xs):
        v = limit_at(km, d)
        if v is None:
            v = last  # gaps (stations, crossings): the neighbouring limit
        last = v
        if mode == "curve" and (raised is None or i in raised):
            r = radius_at(km)
            c = min(cap, curve_speed(r, aq)) if r else cap
            c = 5 * math.floor(c / 5)  # signed limits come in steps of 5 km/h
            v = max(v, c)
        lim.append(min(v, V_VEH * 3.6))
    return lim

STOPS = [p for p in tr["points"] if p["kind"] in ("station", "halt", "stop")]
# one stop per place (Sonnenburgerhof twice in OSM)
seen, stops = set(), []
for p in sorted(STOPS, key=lambda p: p["km"]):
    key = p.get("uic") or p["label"]
    if key in seen:
        continue
    seen.add(key)
    stops.append((p["km"], p["label"].replace("Innsbruck ", "").replace("Telfes ", "").replace("Mutters ", "Mu ").replace("Natters ", "Na ")))
LOOPS = {"Stubaitalbf", "Sonnenburgerhof", "Na Hölltal", "Mutters", "Mu Nockhofweg/Muttereralmbahn", "Mu Feldeler", "Mu Kreith", "Telfer Wiesen", "Luimes", "Ort", "Fulpmes"}

def run(lim_kmh, d, a_from, a_to):
    """minimum time (s) from km a_from to km a_to (stop to stop) in direction d"""
    i0 = round((a_from - KM0) * 1000 / DX)
    i1 = round((a_to - KM0) * 1000 / DX)
    idx = range(i0, i1 + 1) if d > 0 else range(i0, i1 - 1, -1)
    idx = list(idx)
    vl = [lim_kmh[i] / 3.6 for i in idx]
    m = len(idx)
    v = [0.0] * m
    # forward: accelerate
    for k in range(1, m):
        gr = grade(xs[idx[k - 1]]) * d  # uphill positive in travel direction
        vp = v[k - 1]
        a = min(A_MAX, P_M / max(vp, 0.1)) - G * gr
        v[k] = min(vl[k], math.sqrt(max(0.01, vp * vp + 2 * a * DX)))
    v[-1] = 0.0
    # backward: brake
    for k in range(m - 2, -1, -1):
        km = xs[idx[k]]
        gr = grade(km) * d
        b = B + G * gr  # uphill helps braking
        b = max(b, 0.3)
        v[k] = min(v[k], math.sqrt(v[k + 1] ** 2 + 2 * b * DX))
    t = 0.0
    for k in range(1, m):
        vm = (v[k] + v[k - 1]) / 2
        t += DX / max(vm, 0.3)
    return t

def section_times(lim_out, lim_back):
    out, back = [], []
    for (ka, na), (kb, nb) in zip(stops, stops[1:]):
        out.append(run(lim_out, +1, ka, kb))
        back.append(run(lim_back, -1, kb, ka))
    return out, back

if __name__ == "__main__":
    print(json.dumps([s[1] for s in stops], ensure_ascii=False))
