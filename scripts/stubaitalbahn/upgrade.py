import os, sys, math, itertools, heapq
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from run import *
from plan import times, CITY_OUT, CITY_BACK, HBF_MIN, FUL_MIN, RES, BUF, names, loops

# optional 3rd argument: extra passing loops, e.g. "Mu Raitis|Mu Brandeck"
EXTRA = [a for a in sys.argv[3:] if not a.startswith("-")]
if EXTRA:
    loops = sorted(set(loops) | {i for i, n in enumerate(names) if n in EXTRA[0].split("|")})

AQ, CAP = float(sys.argv[1]), float(sys.argv[2])
now_o, now_b = profile(+1, "now"), profile(-1, "now")
up_o, up_b = profile(+1, "curve", AQ, CAP), profile(-1, "curve", AQ, CAP)
bounds = [round((k - KM0) * 1000 / DX) for k, _ in stops]
NS = len(stops) - 1
def section(i):
    for s in range(NS):
        if bounds[s] <= i < bounds[s + 1]: return s
    return NS - 1
def sec_t(lo, lb, s):
    (ka, _), (kb, _) = stops[s], stops[s + 1]
    return ((run(lo, +1, ka, kb) + run(lb, -1, kb, ka)) * RES + 2 * DWELL) / 60

stretches, cur = [], None
for i in range(len(xs)):
    gain = up_o[i] > now_o[i] + 0.1 or up_b[i] > now_b[i] + 0.1
    key = (section(i), now_o[i], now_b[i], round(up_o[i]), round(up_b[i])) if gain else None
    if cur and key == cur[2] and i == cur[1] + 1: cur[1] = i
    else:
        if cur: stretches.append(cur)
        cur = [i, i, key] if gain else None
if cur: stretches.append(cur)

# per section: greedy steps (metres, saving, stretch), best actual saving per metre first
steps, base = [], []
for s in range(NS):
    lo, lb = list(now_o), list(now_b)
    t = sec_t(lo, lb, s); base.append(t)
    cand = [st for st in stretches if st[2][0] == s]
    out = []
    while cand:
        bestc = None
        for st in cand:
            l2, b2 = list(lo), list(lb)
            for x in range(st[0], st[1] + 1): l2[x], b2[x] = up_o[x], up_b[x]
            t2 = sec_t(l2, b2, s); m = (st[1] - st[0] + 1) * DX
            if bestc is None or (t - t2) / m > bestc[0]: bestc = ((t - t2) / m, st, l2, b2, t2, m)
        _, st, lo, lb, t2, m = bestc
        out.append((m, t - t2, st)); t = t2; cand.remove(st)
    # merge zero-gain steps into the next gaining one so the curve stays monotone
    merged, acc_m, acc_st = [], 0, []
    for m, dt, st in out:
        acc_m += m; acc_st.append(st)
        if dt > 1e-6: merged.append((acc_m, dt, acc_st)); acc_m, acc_st = 0, []
    steps.append(merged)

def curve(i, j):
    """block i..j: [(metres, o+b, [stretches])] cheapest first"""
    t = sum(base[i:j]); m = 0; ch = []
    res = [(0, t, [])]
    ptr = {s: 0 for s in range(i, j)}
    heap = [(-steps[s][0][1] / steps[s][0][0], s) for s in range(i, j) if steps[s]]
    heapq.heapify(heap)
    while heap:
        _, s = heapq.heappop(heap)
        mm, dt, sts = steps[s][ptr[s]]
        m += mm; t -= dt; ch = ch + sts
        res.append((m, t, ch))
        ptr[s] += 1
        if ptr[s] < len(steps[s]):
            mm, dt, _ = steps[s][ptr[s]]
            heapq.heappush(heap, (-dt / mm, s))
    return res
C = {(i, j): curve(i, j) for i in range(NS + 1) for j in range(i + 1, NS + 1) if (i in loops or i == 0) and (j in loops or j == NS)}
def fix(i, j, lim):
    for m, t, ch in C[(i, j)]:
        if t <= lim + 1e-9: return m, t, ch
    return None

end = NS
inner = [l for l in loops if 0 < l < end]
FIX = CITY_OUT + CITY_BACK + HBF_MIN + FUL_MIN
print(f"a_q={AQ} max {CAP}: o+b heute {sum(base):.1f}, alles angehoben {C[(0, end)][-1][1]:.1f} min, {sum(st[1]-st[0]+1 for st in stretches)*DX:.0f} m")
if "--gain" in sys.argv:
    # minutes saved (uphill + downhill) against metres raised, best stretches first, whole line
    print("   Meter   spart (Berg+Tal)   Stellen")
    marks = iter([250, 500, 1000, 1500, 2000, 3000, 4000, 6000, 8000, 10000, 15000, 20000])
    mark, prev = next(marks), 0
    full = C[(0, NS)]
    for k, (m, t, ch) in enumerate(full):
        if m >= mark or k == len(full) - 1:
            print(f"  {m:6.0f}   {sum(base) - t:5.1f} min")
            if "-v" in sys.argv:
                for st in sorted(ch[prev:], key=lambda e: e[0]):
                    a, b, key = st; s = key[0]
                    print(f"        km {xs[a]:6.3f}–{xs[b]+DX/1000:6.3f} ({(b-a+1)*DX:4.0f} m) {key[1]:.0f}/{key[2]:.0f} → {key[3]}/{key[4]} km/h ({names[s]}–{names[s+1]})")
                prev = len(ch)
            while m >= mark:
                mark = next(marks, math.inf)
    sys.exit()

for H in (60, 30, 20, 15):
    res = {}
    for n in range(0, len(inner) + 1):
        for combo in itertools.combinations(inner, n):
            pts = [0, *combo, end]
            if n == 0:
                for v in range(1, 15):
                    r = fix(0, end, min(H, v * H - FIX))
                    if r and (v not in res or res[v][0] > r[0]): res[v] = (r[0], FIX + r[1], combo, r[2])
                continue
            m, ch, ok = 0, [], True
            for i, j in zip(pts[1:-1], pts[2:-1]):
                r = fix(i, j, H - BUF)
                if r is None: ok = False; break
                m += r[0]; ch += r[2]
            if not ok: continue
            a, z = pts[1], pts[-2]
            inner_t = (n - 1) * (H - BUF)
            fa, fz = C[(0, a)], C[(z, end)]
            for v in range(1, 15):
                R = v * H - FIX - inner_t
                bestm = None
                for m1, t1, c1 in fa:
                    if t1 > H - BUF: continue
                    r2 = fix(z, end, min(H - BUF, R - t1))
                    if r2 and (bestm is None or m1 + r2[0] < bestm[0]): bestm = (m1 + r2[0], t1 + r2[1], c1 + r2[2])
                if bestm is None: continue
                if v not in res or res[v][0] > m + bestm[0]:
                    res[v] = (m + bestm[0], FIX + inner_t + bestm[1], combo, ch + bestm[2])
    print(f"\nH={H}")
    for v in sorted(res):
        m, cyc, combo, ch = res[v]
        if any(res[u][0] <= m for u in res if u < v): continue
        print(f"  {v:2} Fz: {m:5.0f} m anheben; Umlauf {cyc:5.1f}; Kreuzungen {', '.join(names[c] for c in combo) or '–'}")
        if "-v" in sys.argv:
            for st in sorted(ch, key=lambda e: e[0]):
                a, b, key = st; s = key[0]
                print(f"        km {xs[a]:6.3f}–{xs[b]+DX/1000:6.3f} ({(b-a+1)*DX:4.0f} m) {key[1]:.0f}/{key[2]:.0f} → {key[3]}/{key[4]} km/h ({names[s]}–{names[s+1]})")
