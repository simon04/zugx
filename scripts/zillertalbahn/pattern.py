"""Zillertalbahn: periodic simulation of mixed timetable patterns with short-turn trips, e.g. every
15 min Jenbach – Uderns with every second train on to Mayrhofen. Usage:

    python3 -I pattern.py PERIOD UP [UP ...] -- DOWN [DOWN ...]

UP = offset@terminus (departure in Jenbach, e.g. 0@Mayrhofen 15@Uderns), DOWN = terminus only;
the departure offsets of the down trips are searched (brute force in Rust, `pattern-search`, build
with `cargo build --release --bin pattern-search`). Trains enter a block between two crossing
points only when no opposing train is in it (plus BUF); on the double-track sections opposing trains
do not conflict. Termini: stations with a passing loop and Mayrhofen.

Environment: ZB_VEH (vehicle of run.py, default heute), ZB_VMAX (raises the 70 km/h limits),
ZB_STEP (search grid, default 0.5 min), ZB_SLACK (deviation of the down trips from a regular
interval at Jenbach, default 2 min), ZB_TURN (min turnaround, default 5), ZB_LOOPS / ZB_DT as in
plan.py."""
import json, math, os, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from run import VEHICLES
from plan import minutes, LOOPS, DT, BUF

EXE = os.environ.get("ZB_EXE") or os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                               "../../target/release/pattern-search")
TURN = float(os.environ.get("ZB_TURN", "5"))
STEP = float(os.environ.get("ZB_STEP", "0.5"))
SLACK = float(os.environ.get("ZB_SLACK", "2"))
SHORT = {"Fügen": "Fügen-Hart", "Kaltenbach": "Kaltenbach-Stumm", "Ramsau": "Ramsau-Hippach"}

def line(veh="heute", vmax=None, skip=()):
    """→ (stop names, crossing points as stop indexes, blocks [(up, down)], double flags)"""
    st, o, b = minutes(VEHICLES[veh], vmax) if not skip else minutes_skip(veh, vmax, skip)
    names = [n for _, n in st]
    kms = [k for k, _ in st]
    pts = [0] + [i for i, n in enumerate(names) if n in LOOPS] + [len(names) - 1]
    blocks, double = [], []
    for i, j in zip(pts, pts[1:]):
        blocks.append((sum(o[i:j]), sum(b[i:j])))
        double.append(any(a - 0.01 <= kms[i] and kms[j] <= z + 0.01 for a, z in DT))
    return names, pts, blocks, double

def minutes_skip(veh, vmax, skip):
    from run import section_times, DWELL
    from plan import RES
    st, out, back = section_times(VEHICLES[veh], vmax, skip)
    return st, [(t * RES + DWELL) / 60 for t in out], [(t * RES + DWELL) / 60 for t in back]

def solve(P, ups, downs, veh="heute", vmax=None, skip=(), turn=None, hbf=None, step=STEP):
    """ups [(offset, terminus)], downs [terminus] → dict or None (no regular timetable)"""
    names, pts, blocks, double = line(veh, vmax, skip)
    term = sorted({t for _, t in ups} | set(downs))
    tid = {t: n for n, t in enumerate(term)}
    nblk = {t: pts.index(names.index(SHORT.get(t, t))) for t in term}
    one = max(sum(x for x, _ in blocks), sum(y for _, y in blocks))
    horizon = max(8, 2 * math.ceil(one / P) + 4)
    t_min = turn if turn is not None else TURN
    prob = {"period": P, "blocks": blocks, "double": double,
            "ups": [[o, nblk[t], tid[t]] for o, t in ups], "downs": [[nblk[t], tid[t]] for t in downs],
            "turn_min": [t_min] * len(term), "buf": BUF, "step": step, "slack": SLACK,
            "city_out": 0, "city_back": 0, "hbf_min": hbf if hbf is not None else TURN,
            "horizon": horizon}
    run = lambda p: json.loads(subprocess.run([EXE], input=json.dumps(p), capture_output=True,
                                              text=True, check=True).stdout)
    best = run(prob)
    if best is None:
        return None
    trips = run({**prob, "eval": best["offsets"], "order": best["order"]})
    drive = sum(e - s - w for s, e, w, _ in trips)
    floor = drive + len(ups) * (t_min + prob["hbf_min"])
    waits = sum(w for _, _, w, _ in trips)
    return {"order": best["order"], "trains": best["trams"], "waits": waits, "offsets": best["offsets"], "trips": trips,
            "floor": floor, "floor_trains": math.ceil(floor / P - 1e-9), "names": names, "pts": pts,
            "ups": ups, "downs": downs, "P": P}

def show(r):
    P, names, pts = r["P"], r["names"], r["pts"]
    print(f"Takt {P:g} min, Bergfahrten {r['ups']}, Talfahrten {r['downs']}")
    print(f"  {r['trains']} Garnituren, Kreuzungsaufenthalte {r['waits']:.1f} min je {P:g} min; ohne sie "
          f"{r['floor']:.1f} min → ≥ {r['floor_trains']} Garnituren")
    labels = [("Berg", t) for _, t in r["ups"]] + [("Tal ", t) for t in r["downs"]]
    for (kind, t), (s, e, w, bw) in zip(labels, r["trips"]):
        nu = len(r["ups"])
        at = [f"{names[pts[b if kind == 'Berg' else b + 1]]} {x:.1f}" for b, x in bw if x > 0.05]
        print(f"  {kind} {t:10} ab {s % P:5.1f} an {e % P:5.1f}  Fahrzeit {e - s:5.1f}  "
              f"Warten {w:4.1f}  {', '.join(at)}")

if __name__ == "__main__":
    args = sys.argv[1:]
    sep = args.index("--")
    ups = [(float(a.split("@")[0]), a.split("@")[1]) for a in args[1:sep]]
    vmax = os.environ.get("ZB_VMAX")
    r = solve(float(args[0]), ups, args[sep + 1:], os.environ.get("ZB_VEH", "heute"),
              int(vmax) if vmax else None)
    if r is None:
        sys.exit("kein regelmäßiger Fahrplan gefunden")
    show(r)
