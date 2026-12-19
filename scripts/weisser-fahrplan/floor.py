"""Untergrenzen der Zug-km pro Tag aus dem Takt je 1-km-Abschnitt (density.toml von netz:build).

Aufruf: python3 -I floor.py packages/netz/data/density.toml
"""

import sys
import tomllib

D = tomllib.load(open(sys.argv[1], "rb"))
km = 0
actual = 0
basic = 0.0
hourly = 0.0
for line in D["lines"]:
    for i, _ in enumerate(line["km"]):
        if line["n"][i] == 0:
            continue
        km += 1
        actual += line["n"][i]
        t = line["takt"][i] or 120  # unregelmäßig wie 120'
        basic += 2 * 18 * 60 / t
        hourly += 2 * 18 * 60 / max(t, 60)
print("Streckenkilometer mit Personenverkehr", km)
print("Zug-km heute auf diesen Abschnitten (Summe Züge je km)", actual)
print("Stundentakt überall, 5-23 Uhr, beide Richtungen", km * 36)
print("heutiger Grundtakt, 18 h, beide Richtungen", round(basic))
print("heutiger Grundtakt, aber höchstens Stundentakt", round(hourly))
