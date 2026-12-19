"""Fernverkehr über Linz an einem Tag: Zeiten an den Knoten der Weststrecke je Zug.

Aufruf: python3 -I west.py <entpacktes Bahn-GTFS der Mobilitätsverbünde> 2027-10-12
"""
import csv, sys, datetime, collections
g = sys.argv[1]; day = datetime.date.fromisoformat(sys.argv[2] if len(sys.argv)>2 else "2027-03-09")
ds = day.strftime("%Y%m%d"); wd = day.strftime("%A").lower()
def rd(f): return csv.DictReader(open(f"{g}/{f}", encoding="utf-8-sig"))
act=set()
for r in rd("calendar.txt"):
    if r["start_date"]<=ds<=r["end_date"] and r[wd]=="1": act.add(r["service_id"])
for r in rd("calendar_dates.txt"):
    if r["date"]==ds: (act.add if r["exception_type"]=="1" else act.discard)(r["service_id"])
name={}
for r in rd("stops.txt"):
    name[r["stop_id"]] = r["stop_name"].replace(" Bahnhof","").replace(" (U)","")
KEY = ["Flughafen Wien","Wien Hauptbahnhof","Wien Meidling","Wien Westbahnhof","Wien Hütteldorf","Tullnerfeld","St.Pölten Hauptbahnhof","Melk","Pöchlarn","Ybbs/Donau","Amstetten","St.Valentin","Enns","Linz/Donau Hauptbahnhof","Wels Hauptbahnhof","Lambach OÖ","Attnang-Puchheim","Vöcklabruck","Neumarkt-Köstendorf","Salzburg Hauptbahnhof"]
trips={}
for r in rd("trips.txt"):
    if r["service_id"] in act: trips[r["trip_id"]]=(r["trip_short_name"], r["trip_headsign"])
st=collections.defaultdict(list)
for r in rd("stop_times.txt"):
    if r["trip_id"] in trips: st[r["trip_id"]].append((int(r["stop_sequence"]), name.get(r["stop_id"],r["stop_id"]), r["arrival_time"], r["departure_time"], r["pickup_type"] if "pickup_type" in r else ""))
def norm(n):
    return n.replace("St. ","St.").replace("Sankt ","St.")
allnames=set()
rows=[]
for tid,s in st.items():
    s.sort(); names=[norm(x[1]) for x in s]
    allnames.update(names)
    ok = ("Linz/Donau Hauptbahnhof" in names) and (("St.Pölten Hauptbahnhof" in names) or ("Salzburg Hauptbahnhof" in names) or ("Wels Hauptbahnhof" in names and "Amstetten" in names))
    cat=trips[tid][0].split(" ")[0]
    if not ok or cat in ("R","S","REX","CJX"): 
        if not ok: continue
    t={norm(x[1]):(x[2][:5],x[3][:5]) for x in s}
    rows.append((cat, trips[tid][0], names[0], names[-1], len(s), t))
if "--names" in sys.argv:
    print(sorted(n for n in allnames if any(k.split()[0] in n for k in KEY))); sys.exit()
def key(r):
    for k in ["St.Pölten Hauptbahnhof","Linz/Donau Hauptbahnhof"]:
        if k in r[5]: return (r[5][k][1] if r[5][k][1] else "99")
    return "99"
rows.sort(key=lambda r:(r[0],key(r)))
for cat,nr,a,b,n,t in rows:
    cells=[]
    for k in KEY:
        if k in t: cells.append(f"{k.split()[0][:6]}={t[k][1] if t[k][1]!=t[k][0] and k!=KEY[-1] else t[k][0]}")
    print(f"{nr:10} {a[:16]:16}>{b[:16]:16} n={n:2} "+" ".join(cells))
