"""Periodic single-track simulation of mixed patterns, e.g. 20 min to Kreith with every second
tram on to Fulpmes ("20/40"). Usage:

    python3 -I pattern.py PERIOD UP [UP ...] -- DOWN [DOWN ...]

UP = offset@terminus (departure at Stubaitalbahnhof, e.g. 0@Fulpmes 20@Kreith), DOWN = terminus
only (Kreith, Fulpmes); the departure offsets of the down trips are searched. Trams enter a block
between two passing loops only when no opposing tram is in it (plus BUF); they wait in the loop
otherwise. Reports the best regular timetable: trams needed, waits, departure minutes.
Speeds and stations as in run.py (STB_BF_V etc. apply)."""
import itertools, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from run import *
from plan import times, CITY_OUT, CITY_BACK, HBF_MIN, FUL_MIN, BUF, names

KREITH_MIN = 3  # min turnaround in Kreith (change of driving cab)
STEP = float(os.environ.get("STB_STEP", "0.5"))  # min, search grid for downhill departures
SLACK = float(os.environ.get("STB_SLACK", "2"))  # min deviation from the regular interval for downhill trips at Stubaitalbf

args = sys.argv[1:]
P = float(args[0])
sep = args.index("--")
UPS = [(float(a.split("@")[0]), a.split("@")[1]) for a in args[1:sep]]
DOWNS = args[sep + 1:]
# termini: every station with a passing loop (short names); turnaround 3 min, Fulpmes 4
TERM = {"Sonnenburgerhof": "Sonnenburgerhof", "Hölltal": "Na Hölltal", "Mutters": "Mutters",
        "Nockhofweg": "Mu Nockhofweg/Muttereralmbahn", "Feldeler": "Mu Feldeler", "Kreith": "Mu Kreith",
        "Telfer Wiesen": "Telfer Wiesen", "Luimes": "Luimes", "Telfes": "Ort", "Fulpmes": "Fulpmes"}
TURN_MIN = {t: FUL_MIN if t == "Fulpmes" else KREITH_MIN for t in TERM}

CAP = os.environ.get("STB_CAP")  # e.g. 40: open line raised to curve speed, capped
if CAP:
    o, b = times(profile(+1, "curve", 0.65, int(CAP)), profile(-1, "curve", 0.65, int(CAP)))
else:
    o, b = times(profile(+1, "now"), profile(-1, "now"))
idx = {n: i for i, n in enumerate(names)}
loop_idx = [i for i, n in enumerate(names) if n in LOOPS]
# blocks between consecutive passing loops: up time, down time
blocks = []
for i, j in zip(loop_idx, loop_idx[1:]):
    blocks.append((i, j, sum(o[i:j]), sum(b[i:j])))

# simulated periods, the middle one is evaluated: enough that every tram it meets is in steady state
TRIP = CITY_OUT + CITY_BACK + sum(u + d for _, _, u, d in blocks)
HORIZON = int(os.environ.get("STB_HORIZON", max(8, 2 * math.ceil(TRIP / P) + 4)))

def simulate(down_offsets, horizon=HORIZON):
    """trams released periodically; returns per trip type the steady-state run time
    (Stubaitalbf → terminus or back) and the time it passes its first/last point."""
    trains = []  # dicts: dir, path of block indexes, release time, type
    for k in range(horizon):
        for t, (off, term) in enumerate(UPS):
            last = idx[TERM[term]]
            path = [n for n, (i, j, _, _) in enumerate(blocks) if j <= last]
            trains.append({"d": +1, "path": path, "t": off + k * P, "type": ("U", t), "k": k})
        for t, term in enumerate(DOWNS):
            last = idx[TERM[term]]
            path = [n for n, (i, j, _, _) in enumerate(blocks) if j <= last][::-1]
            trains.append({"d": -1, "path": path, "t": down_offsets[t] + k * P, "type": ("D", t), "k": k})
    occ = {n: [] for n in range(len(blocks))}  # (enter, exit, dir)
    # event loop: always advance the train with the earliest possible next move
    state = [{"pos": 0, "time": tr["t"], "start": tr["t"], "wait": 0.0, "log": []} for tr in trains]
    active = set(range(len(trains)))
    while active:
        best = None
        for n in active:
            tr, st = trains[n], state[n]
            blk = tr["path"][st["pos"]]
            dur = blocks[blk][2] if tr["d"] > 0 else blocks[blk][3]
            enter = st["time"]
            # wait until no opposing train occupies the block at any time during our passage
            changed = True
            while changed:
                changed = False
                for (e, x, d) in occ[blk]:
                    if e < enter + dur + BUF and x + BUF > enter:
                        enter = x + BUF
                        changed = True
            if best is None or enter < best[0]:
                best = (enter, n, blk, dur)
        enter, n, blk, dur = best
        tr, st = trains[n], state[n]
        st["wait"] += enter - st["time"]
        here = blocks[blk][0] if tr["d"] > 0 else blocks[blk][1]
        st["log"].append((names[here], st["time"], enter))
        occ[blk].append((enter, enter + dur, tr["d"]))
        st["time"] = enter + dur
        st["pos"] += 1
        if st["pos"] == len(tr["path"]):
            active.discard(n)
            st["end"] = st["time"]
            st["log"].append((names[blocks[blk][1] if tr["d"] > 0 else blocks[blk][0]], st["time"], st["time"]))
    # steady state: take period k = horizon // 2
    k = horizon // 2
    res, nxt = {}, {}
    for tr, st in zip(trains, state):
        if tr["k"] == k:
            res[tr["type"]] = (st["start"] - k * P, st["end"] - k * P, st["wait"])
            LOG[tr["type"]] = [(n, a - k * P, b - k * P) for n, a, b in st["log"]]
        elif tr["k"] == k + 1:
            nxt[tr["type"]] = st["end"] - st["start"]
    # the next period must run the same, else dispatching has not settled into a periodic timetable
    PERIODIC[0] = all(abs(res[t][1] - res[t][0] - nxt[t]) <= 1e-6 for t in res)
    return res

LOG = {}
PERIODIC = [True]

def place(down_offsets, order):
    """exact periodic placement in a priority order, as place() in pattern-search.rs: each trip
    takes in every block the earliest time free of the trips placed before it, modulo P.
    order: indexes into UPS, then DOWNS. → result like simulate() or None"""
    occ = {n: [] for n in range(len(blocks))}
    res, nu = {}, len(UPS)
    for kind in order:
        if kind < nu:
            up, (start, term), key = True, UPS[kind], ("U", kind)
        else:
            up, term, key = False, DOWNS[kind - nu], ("D", kind - nu)
            start = down_offsets[kind - nu]
        last = idx[TERM[term]]
        path = [n for n, (i, j, _, _) in enumerate(blocks) if j <= last]
        path = path if up else path[::-1]
        t, wait, log = start, 0.0, []
        for blk in path:
            dur = blocks[blk][2] if up else blocks[blk][3]
            e = t
            changed = True
            while changed:
                changed = False
                for s, d2, _ in occ[blk]:
                    s3 = s + math.floor((e + dur + BUF - s) / P) * P
                    while s3 + d2 + BUF > e:
                        if s3 < e + dur + BUF:
                            e, changed = s3 + d2 + BUF, True
                            break
                        s3 -= P
                if e - t > P:
                    return None
            here = blocks[blk][0] if up else blocks[blk][1]
            log.append((names[here], t, e))
            wait += e - t
            occ[blk].append((e, dur, up))
            t = e + dur
        log.append((names[blocks[path[-1]][1] if up else blocks[path[-1]][0]], t, t))
        res[key] = (start, t, wait)
        LOG[key] = log
    return res

def evaluate(down_offsets, order=None):
    if order is None:
        r = simulate(down_offsets)
    else:
        PERIODIC[0] = True
        r = place(down_offsets, order)
        if r is None:
            return math.inf, math.inf, {}
    total, waits = 0.0, 0.0
    if not PERIODIC[0]:
        return math.inf, sum(w for _, _, w in r.values()), r
    arr_hbf, dep_hbf = [], []
    for t, (off, term) in enumerate(UPS):
        s, e, w = r[("U", t)]
        total += (e - s) + CITY_OUT; waits += w
        dep_hbf.append(off - CITY_OUT)
    for t, term in enumerate(DOWNS):
        s, e, w = r[("D", t)]
        total += (e - s) + CITY_BACK; waits += w
        arr_hbf.append(e + CITY_BACK)
    # turnarounds at the outer termini: each up trip turns into the down trip of its terminus
    for t, (off, term) in enumerate(UPS):
        _, e, _ = r[("U", t)]
        cands = [r[("D", u)][0] for u, tm in enumerate(DOWNS) if tm == term]
        mn = TURN_MIN[term]
        total += min((c - e - mn) % P + mn for c in cands)
    # Hbf: best assignment of arrivals to departures
    best = math.inf
    for perm in itertools.permutations(range(len(dep_hbf))):
        s = sum((dep_hbf[p] - arr_hbf[i] - HBF_MIN) % P + HBF_MIN for i, p in enumerate(perm))
        best = min(best, s)
    total += best
    # downhill trips must keep the interval at Stubaitalbf too (±SLACK)
    arr = sorted(r[("D", u)][1] % P for u in range(len(DOWNS)))
    gaps = [(arr[(i + 1) % len(arr)] - arr[i]) % P or P for i in range(len(arr))]
    if len(arr) > 1 and min(gaps) < P / len(arr) - SLACK - 1e-6:  # tolerance: same verdict as Rust
        return math.inf, waits, r
    return total, waits, r

def search_rust():
    """the same search in Rust (crates/zugx/src/bin/pattern-search.rs), parallel; None if not built"""
    import json, subprocess
    exe = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../target/release/pattern-search")
    if not os.path.exists(exe) or os.environ.get("STB_PY") == "1":
        return None
    tid = {t: n for n, t in enumerate(TERM)}
    nblk = {t: sum(1 for (i, j, _, _) in blocks if j <= idx[TERM[t]]) for t in TERM}
    prob = {"period": P, "blocks": [[u, d] for (_, _, u, d) in blocks],
            "ups": [[off, nblk[t], tid[t]] for off, t in UPS], "downs": [[nblk[t], tid[t]] for t in DOWNS],
            "turn_min": [TURN_MIN[t] for t in TERM], "buf": BUF, "step": STEP, "slack": SLACK,
            "city_out": CITY_OUT, "city_back": CITY_BACK, "hbf_min": HBF_MIN, "horizon": HORIZON}
    if os.environ.get("STB_ORDERS"):  # placement in every priority order also above 5 trip types
        prob["orders"] = os.environ["STB_ORDERS"] == "1"
    out = json.loads(subprocess.run([exe], input=json.dumps(prob), capture_output=True, text=True, check=True).stdout)
    if out is None:
        sys.exit("keine Lösung")
    offs, order = tuple(out["offsets"]), out["order"]
    total, waits, r = evaluate(offs, order)
    return ((math.ceil(total / P - 1e-9), waits), total, offs, r, order)

def perms(n):
    """permutations in the order of permutations() in pattern-search.rs"""
    if n == 0:
        return [[]]
    return [r[:i] + [n - 1] + r[i:] for r in perms(n - 1) for i in range(len(r) + 1)]

def search_py():
    best = None
    grid = [x * STEP for x in range(int(P / STEP))]
    n = len(UPS) + len(DOWNS)
    orders = [None] + (perms(n) if n <= 5 else [])
    for offs in itertools.product(grid, repeat=len(DOWNS)):
        cur = None
        for order in orders:  # same order and tie-breaking as the Rust search
            total, waits, r = evaluate(offs, order)
            if total == math.inf:
                continue
            key = (math.ceil(total / P - 1e-9), waits)
            if cur is None or key < cur[0]:
                cur = (key, total, offs, r, order and list(order))
        if cur and (best is None or cur[0] < best[0]):
            best = cur
    return best

if os.environ.get("STB_CHECK") == "1":  # Rust and Python must choose the same offsets
    a, b = search_rust(), search_py()
    print("Rust", a[2], a[0], a[4], "\nPython", b[2], b[0], b[4])
    sys.exit(0 if a[2] == b[2] and a[0][0] == b[0][0] and abs(a[0][1] - b[0][1]) < 1e-6 else "UNTERSCHIED")
best = search_rust() or search_py()
(kurse, waits), total, offs, r, order = best
print(f"Takt {P:g} min, Bergfahrten {UPS}, Talfahrten {DOWNS}")
print(f"  {kurse} Kurse (Umlaufzeit gesamt {total:.1f} min je {P:g} min), Kreuzungsaufenthalte {waits:.1f} min je {P:g} min")
for (kind, t), (s, e, w) in sorted(r.items()):
    term = UPS[t][1] if kind == "U" else DOWNS[t]
    print(f"  {'Berg' if kind == 'U' else 'Tal '} {term:8} ab {s % P:5.1f} an {e % P:5.1f}  Fahrzeit {e - s:5.1f}  Warten {w:4.1f}")

run_min = sum(e - s - w for s, e, w in r.values())
floor = run_min + len(UPS) * CITY_OUT + len(DOWNS) * CITY_BACK + len(UPS) * HBF_MIN + sum(
    TURN_MIN[t] for _, t in UPS)
print(f"  Fahrzeit + Mindestwendezeiten ohne Kreuzungsaufenthalte: {floor:.1f} min je {P:g} min → ≥ {math.ceil(floor / P - 1e-9)} Kurse")
evaluate(offs, order)  # refill LOG for the chosen timetable
for key, log in sorted(LOG.items()):
    kind, t = key
    term = UPS[t][1] if kind == "U" else DOWNS[t]
    ws = [f"{n} {b - a:.1f}" for n, a, b in log if b - a > 0.05]
    print(f"  {'Berg' if kind == 'U' else 'Tal '} {term:8} Kreuzungsaufenthalte: {', '.join(ws) or '–'}")
# occupancy of each loop: passing trams (arrive → depart) plus trams turning short of Fulpmes
occ = {}
for key, log in LOG.items():
    for n, a, b in log[1:-1]:
        occ.setdefault(n, []).append((a, b + BUF, key))
for t, (off, term) in enumerate(UPS):
    if term != "Fulpmes":
        a = LOG[("U", t)][-1][1]
        mn = TURN_MIN[term]
        d = min((LOG[("D", u)][0][2] - a - mn) % P + mn + a for u, tm in enumerate(DOWNS) if tm == term)
        occ.setdefault(TERM[term], []).append((a, d, "Wende"))
for n, iv in occ.items():
    pts = [x % P for a, _, _ in iv for x in (a,)]
    most = 0
    for x in pts:
        c = sum(1 for a, b, _ in iv for s in (-P, 0, P) if a + s <= x < b + s)
        most = max(most, c)
    if most > 1:
        print(f"  {n}: bis zu {most} Fahrzeuge gleichzeitig im Bahnhof")
