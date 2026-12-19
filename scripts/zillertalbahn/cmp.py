"""timetable (R 133 / R 134, Tuesday 2027-03-09) vs model, per section between the crossing
stations; python3 -I cmp.py [vehicle]"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from run import VEHICLES, DWELL, section_times
# timetable minutes from Jenbach (dep) resp. Mayrhofen (dep): arrival, departure per stop
UP = [(0, 0), (2, 2), (5, 6), (9, 9), (11, 11), (14, 15), (17, 17), (18, 19), (22, 22), (25, 26), (28, 28),
      (31, 32), (34, 34), (38, 39), (40, 40), (43, 44), (46, 46), (50, 50)]
DN = [(0, 0), (3, 3), (5, 6), (8, 8), (10, 12), (14, 14), (17, 17), (20, 20), (23, 24), (26, 26), (29, 30),
      (31, 31), (34, 36), (39, 39), (41, 41), (45, 46), (48, 48), (51, 51)]  # from Mayrhofen
veh = VEHICLES[sys.argv[1] if len(sys.argv) > 1 else "heute"]
st, out, back = section_times(veh)
names = [nm for _, nm in st]
cross = [0, 2, 5, 7, 9, 11, 13, 15, 17]
print(f"{'Abschnitt':40} Fahrplan  Modell (Berg / Tal, Mindestfahrzeit + {DWELL} s je Zwischenhalt)")
for a, b in zip(cross, cross[1:]):
    tt_o = UP[b][0] - UP[a][1]
    tt_b = DN[17 - a][0] - DN[17 - b][1]
    mo = (sum(out[a:b]) + DWELL * (b - a - 1)) / 60
    mb = (sum(back[a:b]) + DWELL * (b - a - 1)) / 60
    print(f"{names[a][:18]:18} – {names[b][:18]:18} {tt_o:3} / {tt_b:3}   {mo:5.1f} / {mb:5.1f}")
tot_o = (sum(out) + DWELL * 16) / 60; tot_b = (sum(back) + DWELL * 16) / 60
print(f"{'gesamt':40} {UP[-1][0]:3} / {DN[-1][0]:3}   {tot_o:5.1f} / {tot_b:5.1f}")
