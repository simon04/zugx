"""Übersicht der Reisezeitsuche je Bundesland aus den Ausgaben von run.sh
(docs/weisser-fahrplan/at-*/travel.md und travel.log) als Markdown-Tabelle.

Aufruf: python3 -I scripts/weisser-fahrplan/regionen.py docs/weisser-fahrplan > docs/weisser-fahrplan/regionen.md
"""

import re, sys, pathlib

root = pathlib.Path(sys.argv[1])
names = {"at-1": "Burgenland", "at-2": "Kärnten", "at-3": "Niederösterreich", "at-4": "Oberösterreich",
         "at-5": "Salzburg", "at-6": "Steiermark", "at-7": "Tirol", "at-8": "Vorarlberg", "at-9": "Wien"}


def num(s):
    return float(s.strip().rstrip("′").replace(",", "."))


print("| Land | mittlere Reisezeit heute | Reisezeitoptimum | Änderung | Fahrzeuge heute → Optimum | Knotenanteil heute → Optimum | Konfliktminuten |")
print("| --- | ---: | ---: | ---: | ---: | ---: | ---: |")
for code, name in names.items():
    md, log = root / code / "travel.md", root / code / "travel.log"
    if not md.exists() or not md.read_text().strip():
        print(f"| {name} | – | – | – | – | – | – |")
        continue
    rows = {}
    for line in md.read_text().splitlines():
        c = [x.strip() for x in line.strip("|").split("|")]
        if len(c) == 6 and c[1] and c[1][0].isdigit():
            rows[c[0]] = (num(c[1]), num(c[2]), int(c[3]), int(c[4]))
    today = rows["heute"]
    # fewest conflict minutes first (Wien never reaches 0), then travel time
    _, best = min(((k, v) for k, v in rows.items() if k.startswith("Reisezeitsuche")),
                  key=lambda kv: (kv[1][3], kv[1][1]))
    knots = re.search(r"Knotenanteil heute (\d+) %, Reisezeitoptimum (\d+) %", log.read_text())
    k = f"{knots[1]} % → {knots[2]} %" if knots else "–"
    d = best[1] - today[1]
    print(f"| {name} | {today[1]:.1f}′ | {best[1]:.1f}′ | {d:+.1f}′ ({100 * d / today[1]:+.1f} %) | {today[2]} → {best[2]} | {k} | {best[3]} |")
