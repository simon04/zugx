"""Streckenkilometer je Grundtakt und je Züge pro Tag (density.toml von netz:build).

Aufruf: python3 -I takt.py packages/netz/data/density.toml
"""

import tomllib, sys, collections
D = tomllib.load(open(sys.argv[1],"rb"))
c = collections.Counter(); ntr = collections.Counter()
for l in D["lines"]:
    for i,k in enumerate(l["km"]):
        t = l["takt"][i]; n = l["n"][i]
        c[t]+=1
        ntr["0" if n==0 else "<16" if n<16 else "16-31" if n<32 else "32-63" if n<64 else "64-127" if n<128 else ">=128"]+=1
print("keys", list(D.keys()), "line keys", list(D["lines"][0].keys()))
print("km by takt (0=irregular):", sorted(c.items()))
print("km by trains/day:", dict(ntr))
