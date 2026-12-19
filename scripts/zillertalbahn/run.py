"""Zillertalbahn running times: technical minimum from the VzG speed limits and gradients for a
given vehicle. Python 3.11+ (tomllib).

    python3 -I run.py [vehicle] [vmax]      vehicle: see VEHICLES, vmax caps the line speed (km/h)

vmax: every signed limit of 70 km/h is raised to vmax (line upgrade, e.g. 80)."""
import math, os, sys, tomllib

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../packages/vzg/data")
vzg = tomllib.load(open(f"{ROOT}/zillertalbahn.toml", "rb"))
ele = tomllib.load(open(f"{ROOT}/elevation/zillertalbahn.toml", "rb"))
tr = vzg["tracks"][0]

# --- vehicles: acceleration curves of the TU Wien study (2024), see docs/zillertalbahn.md ---
# a0: acceleration (m/s²) up to the speed where it starts to fall with a = pm / v,
# pm: W/kg (net: a · v of the study's curves), b: service braking (m/s²), v: top speed (km/h),
# len: train length (m)
VEHICLES = {
    # Gmeinder D75 + 3 cars: 0.65 m/s² up to 30 km/h, falling to 0.225 m/s² at 80 km/h, 0.8 m/s²
    "heute": {"a0": 0.65, "pm": 5.0, "b": 0.8, "v": 80, "len": 69},
    # battery-hybrid train: 1.0 m/s² up to 28 km/h, falling to 0.275 m/s² at 100 km/h, 1.0 m/s²
    "neu": {"a0": 1.0, "pm": 7.7, "b": 1.0, "v": 100, "len": 76},
    # upper variant: 1.0 m/s² up to 40 km/h (as RhB Capricorn: 142 kN up to 41 km/h)
    "neu-stark": {"a0": 1.0, "pm": 11.1, "b": 1.0, "v": 100, "len": 76},
    # the same on battery (0.9 m/s²)
    "neu-akku": {"a0": 0.9, "pm": 7.7, "b": 1.0, "v": 100, "len": 76},
}
G = 9.81
DX = 5.0  # m step
DWELL = 30  # s per stop

KM0, KM1 = tr["kmFrom"], tr["kmTo"]
n = int((KM1 - KM0) * 1000 / DX) + 1
xs = [KM0 + i * DX / 1000 for i in range(n)]

g0, gs = ele["tracks"][0]["from"], ele["tracks"][0]["step"]
ground = ele["tracks"][0]["ground"]
def height(km):
    i = min(max((km - g0) / gs, 0), len(ground) - 1.001)
    k = int(i)
    return ground[k] + (i - k) * (ground[k + 1] - ground[k])
def grade(km):
    h = 0.2  # smoothed over 400 m, clipped to ±30 ‰
    return max(-0.03, min(0.03, (height(km + h) - height(km - h)) / (2 * h * 1000)))

# stations with a passing loop (Rotholz: no crossings since 2021)
LOOP_NAMES = {"Strass", "Schlitters-Bruck", "Gagering", "Fügen-Hart", "Uderns", "Kaltenbach-Stumm",
              "Aschau", "Zell", "Ramsau-Hippach"}
# ZB_BF_V=40: speed limits below 40 km/h within 0.35 km of a station with a passing loop or a
# terminus are raised to 40 km/h (faster turnouts / station layout)
BF_V = int(os.environ.get("ZB_BF_V", "0"))
_nm = lambda p: p.get("label", "").replace(" im Zillertal", "").replace(" am Ziller", "")
_st = [p["km"] for p in tr["points"] if _nm(p) in LOOP_NAMES | {"Jenbach", "Mayrhofen"}]

def limit_at(km, d):
    for a, b, f, r in tr["speeds"]:
        if a <= km < b:
            v = f if d > 0 else r
            if v < BF_V and any(a - 0.35 <= s <= b + 0.35 for s in _st):
                v = BF_V
            return v
    return 25

def profile(d, veh, vmax=None):
    """speed limit (km/h) at the train front for direction d (+1 to Mayrhofen), held until the
    whole train has left a lower limit"""
    lim = []
    for km in xs:
        v = limit_at(km, d)
        if vmax and v >= 70:
            v = vmax
        lim.append(min(v, veh["v"]))
    k = int(veh["len"] / DX)
    if d > 0:  # the tail is behind (lower km)
        return [min(lim[max(0, i - k):i + 1]) for i in range(n)]
    return [min(lim[i:i + k + 1]) for i in range(n)]

def resist(v):
    return 0.0  # the study's acceleration curves are taken as net values

def run(lim_kmh, veh, d, a_from, a_to):
    """minimum time (s) from km a_from to km a_to (stop to stop) in direction d"""
    i0 = round((a_from - KM0) * 1000 / DX)
    i1 = round((a_to - KM0) * 1000 / DX)
    idx = list(range(i0, i1 + 1) if d > 0 else range(i0, i1 - 1, -1))
    vl = [lim_kmh[i] / 3.6 for i in idx]
    m = len(idx)
    v = [0.0] * m
    for k in range(1, m):
        gr = grade(xs[idx[k - 1]]) * d
        vp = v[k - 1]
        a = min(veh["a0"], veh["pm"] / max(vp, 0.1)) - G * gr - resist(vp)
        v[k] = min(vl[k], math.sqrt(max(0.01, vp * vp + 2 * a * DX)))
    v[-1] = 0.0
    for k in range(m - 2, -1, -1):
        b = max(veh["b"] + G * grade(xs[idx[k]]) * d, 0.3)
        v[k] = min(v[k], math.sqrt(v[k + 1] ** 2 + 2 * b * DX))
    return sum(DX / max((v[k] + v[k - 1]) / 2, 0.3) for k in range(1, m))

# stops in km order (one per place)
seen, stops = set(), []
for p in sorted(tr["points"], key=lambda p: p["km"]):
    if p["kind"] not in ("station", "halt", "stop") or p["label"].startswith("Jenbach "):
        continue
    stops.append((p["km"], p["label"].replace(" im Zillertal", "").replace(" am Ziller", "")))
stops[-1] = (min(stops[-1][0], KM1 - 0.05), stops[-1][1])  # Mayrhofen: stop inside the data

def section_times(veh, vmax=None, skip=()):
    """minimum running time per section (s) without dwell; stops in `skip` are passed"""
    lo, lb = profile(+1, veh, vmax), profile(-1, veh, vmax)
    st = [s for s in stops if s[1] not in skip]
    out = [run(lo, veh, +1, a, b) for (a, _), (b, _) in zip(st, st[1:])]
    back = [run(lb, veh, -1, b, a) for (a, _), (b, _) in zip(st, st[1:])]
    return st, out, back

if __name__ == "__main__":
    name = sys.argv[1] if len(sys.argv) > 1 else "heute"
    vmax = int(sys.argv[2]) if len(sys.argv) > 2 else None
    veh = VEHICLES[name]
    st, out, back = section_times(veh, vmax)
    dw = DWELL * (len(st) - 2)
    print(f"{name} {veh} vmax {vmax}: Jenbach → Mayrhofen {(sum(out) + dw) / 60:.1f} min, "
          f"zurück {(sum(back) + dw) / 60:.1f} min (Mindestfahrzeit, {DWELL} s je Halt)")
    for (k, nm), o, b in zip(st[1:], out, back):
        print(f"  bis {nm[:24]:24} km {k:6.3f}  {o / 60:4.1f} / {b / 60:4.1f} min")
