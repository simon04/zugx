"""
Italy's official timetable tables from Trenitalia's "In Treno – Orario Tutt'Italia" (the PDF
timetable book on trenitalia.com) → packages/netz/kbs/it-intreno.toml: per table its number,
title and stations in line order (facts only; the trains come from the NAP timetable). Read by
packages/netz/scripts/it-wiki.ts (--tables), which turns them into Bildfahrplan sheets.

  python3 -m venv /tmp/pdfenv && /tmp/pdfenv/bin/pip install pypdf
  /tmp/pdfenv/bin/python -I packages/netz/scripts/it-intreno.py <In_Treno_Orario_TuttItalia.pdf> \\
      packages/netz/kbs/it-intreno.toml

A table's first outward page ("<nr> +") lists the title, then the stations with their km glued
to the name ("Chivasso29 a": km 29, "a" arrival; then references to other tables, "M1", "125-150").
The line is read along growing km: a branch starts again at 0 (Susa0 inside table 10) and is
skipped, stations without km (trains coming from other lines, "Provenienza") too. Tables 1–9
(long-distance relations) and A–D (international) have no km and several branches: left out.
A branch inside a table (km starting again at 0) becomes a table of its own, "<nr>-<k>".
"""

import re
import sys

import pypdf

src, out = sys.argv[1], sys.argv[2]
reader = pypdf.PdfReader(src)

HEAD = re.compile(r"^(M?\d{1,3})\s*([+,])\s*(.*)$")
# "Novara FS101 a", "Treviglio34 185-190-M10", "Ventimiglia0 7", "Milano Centrale-"
# the km is glued to the name: a number after a space is a reference to another table
STATION = re.compile(
    r"^(?P<name>.*?[^\d\s\-])(?P<km>\d+|-)(?:\s+[\dM][\dM\- ]*)?(?:\s+[ad])?$"
)

tables = {}
# each table's first outward page ("+"), else its first return page (","; 204, 348: read
# backwards and reversed)
outward, back = {}, {}
for i, page in enumerate(reader.pages):
    text = page.extract_text() or ""
    lines = [l.strip() for l in text.split("\n") if l.strip()]
    if not lines:
        continue
    m = HEAD.match(lines[0])
    if not m:
        continue
    nr = m.group(1)
    if not nr.startswith("M") and int(nr) < 10:
        continue
    pages = outward if m.group(2) == "+" else back
    pages.setdefault(nr, (i, [m.group(3)] + lines[1:]))


def parse(nr, i, body, sign):
    """a table's title, stations and branches from its page; sign -1: a return page (km falling)"""
    title, stations, last = [], [], -(10**9)
    started = False
    skipping = False  # inside a skipped branch: its stations without km too
    branches = []  # the branches (km starting again at 0): sheets of their own
    branch = None
    pieces = []
    for line in body:
        if line in ("+", ",") or line.startswith("Destinazione"):
            break
        line = line.replace("ProvenienzaKm", "").replace("Provenienza", "").strip()
        # an operator ahead of the first station ("(Trenitalia - TPER) Modena0"); two columns run
        # together ("ParmaBrescia0 S. Zeno-Folzano": Parma from another line, Brescia km 0, then the
        # next station)
        line = re.sub(r"^\([^)]*\)\s*", "", line)
        line = re.sub(r"([a-zàèéìòù])([A-Z])", r"\1\n\2", line)
        line = re.sub(r"(?<=[\d-])\s+(?=[A-Z(])", "\n", line)
        # two columns with a wide gap ("S. Candido Innichen  Fortezza Franzensfeste")
        line = re.sub(r"\s{2,}", "\n", line)
        pieces += [x.strip() for x in line.split("\n") if x.strip()]
    for line in pieces:
        # a reference to a suburban table ("M45", split off "Busalla24 M45")
        if re.match(r"^M\d", line):
            continue
        # a station of another line with its table ("Albenga 25"): not part of the title
        if re.match(r"^\D*[^\d\s-]\s+[\dM][\dM\- ]*$", line):
            started = started or bool(title)
            continue
        s = STATION.match(line)
        if s and s.group("km") == "-" and started and not skipping:
            # a station without km on the line (Firenze's: Rifredi-, S.M.Novella-, C. di Marte-)
            name = s.group("name").strip().replace("`", "'").strip()
            if not re.search(r"\d", name) and (not stations or stations[-1][0] != name):
                stations.append((name, stations[-1][1] if stations else 0))
            continue
        if not s or s.group("km") == "-":
            # the title: its first line, and lines joined to it by a dash ("Milano -Treviglio",
            # "-Brescia -Verona"); not stations without km before the first one (Brig, Bellinzona)
            joined = (
                not title
                or title[-1].endswith(("-", "/"))
                or line.startswith(("-", "("))
                # an open bracket goes on ("Venezia - Trieste (Villa" / "Opicina - Ljubljana)")
                or " ".join(title).count("(") > " ".join(title).count(")")
            )
            if not started and joined:
                title.append(line)
            elif not started:
                started = None  # the title is complete
            continue
        started = True
        km = int(s.group("km"))
        name = s.group("name").strip().replace("`", "'").strip()
        if re.search(r"\d", name):
            continue
        # the title's last part wrapped onto the first station ("-Sulmona Terni0"; "Gemona del
        # Friuli-Pinzano-" then "Sacile Meduno35")
        if name.startswith("-") and " " in name:
            part, name = name.split(" ", 1)
            title.append(part)
        elif not stations and title and title[-1].endswith("-") and " " in name:
            part, name = name.split(" ", 1)
            title.append(part)
        if sign * km < last:
            # a branch (starting again at 0: Arquata Scrivia0 – Tortona25 in Genova–Milano) or a
            # station of another line; the branch's stations, with km, become a table of their own
            skipping = True
            if km == 0 and sign > 0:
                branch = [(name, 0)]
                branches.append(branch)
            elif branch is not None and km > branch[-1][1]:
                branch.append((name, km))
            continue
        skipping = False
        branch = None
        if stations and stations[-1][0] == name:
            continue
        stations.append((name, km))
        last = sign * km
    # the line starts at its first station named like the title's first place ("Bologna-Ancona":
    # Bologna Centrale-); the stations before it are those the trains come from (Provenienza:
    # Torino Porta Nuova0, Milano Centrale0)
    if sign < 0:
        # a return page: the line backwards, km from its far end
        top = max(km for _, km in stations) if stations else 0
        stations = [(n, top - km) for n, km in reversed(stations)]
    first = re.split(r"\s*[-–(/]\s*", " ".join(title))[0].strip().lower()
    head = [s for s, _ in stations]
    if first and sign > 0:
        at = next((k for k, n in enumerate(head) if n.lower().startswith(first)), 0)
        stations = stations[at:]
    for k, b in enumerate([b for b in branches if len(b) >= 2]):
        tables[f"{nr}-{k + 1}"] = {
            "page": i + 1,
            "title": f"{b[0][0]} – {b[-1][0]}",
            "stations": b,
        }
    if len(stations) >= 2:
        tables[nr] = {
            "page": i + 1,
            "title": re.sub(r"\s*-\s*", " – ", " ".join(title).replace("`", "'")).strip(" –"),
            "stations": stations,
        }


for nr, (i, body) in outward.items():
    parse(nr, i, body, 1)
for nr, (i, body) in back.items():
    if nr not in tables:
        parse(nr, i, body, -1)


def key(nr):
    base, _, sub = nr.partition("-")
    return (base.startswith("M"), int(base.lstrip("M")), int(sub or 0))


def q(s):
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


with open(out, "w") as f:
    f.write(
        "# Italy's timetable tables (quadri orario) from Trenitalia's \"In Treno – Orario Tutt'Italia\"\n"
        "# (summer edition 14 June – 12 December 2026): number, title, stations with km in line order.\n"
        "# Generated by packages/netz/scripts/it-intreno.py; read by it-wiki.ts --tables.\n\n"
    )
    f.write(
        'source = "Trenitalia, In Treno – Orario Tutt\'Italia (summer 2026): table numbers, titles '
        'and station order; trains: Trenitalia, Italo (NAP CCISS)"\n'
    )
    for nr in sorted(tables, key=key):
        t = tables[nr]
        f.write(f"\n[[tables]]\nnr = {q(nr)}\ntitle = {q(t['title'])}\npage = {t['page']}\n")
        f.write("stations = [\n")
        for name, km in t["stations"]:
            f.write(f"  [{q(name)}, {km}],\n")
        f.write("]\n")
print(f"{len(tables)} tables → {out}")
