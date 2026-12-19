"""Pünktlichkeit 2026 je Produkt auf der Weststrecke (ÖBB-Infrastruktur-Istdaten, am letzten Punkt in
Österreich). Ohne WESTbahn: deren Züge fehlen im ÖBB-Zugindex 2026.

Aufruf: python3 -I punctuality.py packages/trains/data/punctuality-2026.toml packages/trains/data/trains-2026.full.toml
"""

import collections
import statistics
import sys
import tomllib

P = tomllib.load(open(sys.argv[1], "rb"))["trains"]
T = tomllib.load(open(sys.argv[2], "rb"))
S = T["stations"]


def ids(sub):
    return {k for k, v in S.items() if sub in v}


LINZ, SBG, STP = ids("Linz/Donau Hbf") | ids("Linz Hbf"), ids("Salzburg Hbf"), ids("Pölten Hbf")
INTL = ("Budapest", "München", "Hegyeshalom", "Freilassing")
grp = collections.defaultdict(list)
for t in T["trains"]:
    st = {t["from"][0], t["to"][0], *[s if isinstance(s, str) else s[0] for s in t.get("stops", []) + t.get("via", [])]}
    if not (st & LINZ and (st & SBG or st & STP)) or t["cat"] not in ("RJX", "RJ", "WB", "IC", "ICE", "EC"):
        continue
    p = P.get(t["nr"])
    if not p:
        continue
    key = t["cat"]
    if key == "RJX":
        key += " intl" if any(x in S.get(t["from"][0], "") + S.get(t["to"][0], "") for x in INTL) else " national"
    grp[key].append(p)
for k, v in sorted(grp.items()):
    runs = sum(x[0] for x in v)
    share = sum(x[0] * x[1] for x in v) / runs
    print(
        f"{k:14} Züge {len(v):3}  Fahrten {runs:6}  pünktlich (< 5:30) {share:5.1f} %"
        f"  Median {statistics.median(x[2] for x in v)}  p90 {statistics.median(x[3] for x in v)}"
    )
