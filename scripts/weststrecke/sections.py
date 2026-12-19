"""Züge je Stunde und Richtung auf den Abschnitten der Weststrecke (alle Personenzüge).

Aufruf: python3 -I sections.py <entpacktes Bahn-GTFS der Mobilitätsverbünde> 2027-10-12
"""
import csv, sys, datetime, collections
g=sys.argv[1]; day=datetime.date.fromisoformat(sys.argv[2])
ds=day.strftime("%Y%m%d"); wd=day.strftime("%A").lower()
def rd(f): return csv.DictReader(open(f"{g}/{f}", encoding="utf-8-sig"))
act=set()
for r in rd("calendar.txt"):
    if r["start_date"]<=ds<=r["end_date"] and r[wd]=="1": act.add(r["service_id"])
for r in rd("calendar_dates.txt"):
    if r["date"]==ds: (act.add if r["exception_type"]=="1" else act.discard)(r["service_id"])
COR=["Wien Hütteldorf","St.Pölten Hauptbahnhof","Melk","Ybbs/Donau","Amstetten","St.Valentin","Enns","Linz/Donau Hauptbahnhof","Wels Hauptbahnhof","Lambach OÖ","Attnang-Puchheim","Vöcklabruck","Neumarkt-Köstendorf","Seekirchen am Wallersee","Salzburg Hauptbahnhof"]
ALIAS={"Wien Westbahnhof":0,"Wien Meidling":0,"Wien Hauptbahnhof":0,"Tullnerfeld":0,"Wien Penzing":0}
idx={n:i for i,n in enumerate(COR)}
name={r["stop_id"]:r["stop_name"].replace(" Bahnhof","").replace("St. ","St.") for r in rd("stops.txt")}
trips={r["trip_id"]:r["trip_short_name"].split(" ")[0] or "?" for r in rd("trips.txt") if r["service_id"] in act}
st=collections.defaultdict(list)
for r in rd("stop_times.txt"):
    if r["trip_id"] in trips:
        n=name.get(r["stop_id"],"")
        i=idx.get(n, ALIAS.get(n))
        if i is not None:
            h,m,_=map(int,(r["departure_time"] or r["arrival_time"]).split(":"))
            st[r["trip_id"]].append((int(r["stop_sequence"]),i,h*60+m))
cnt=collections.defaultdict(collections.Counter)  # (section, dir, hour) -> cat counter
for tid,s in st.items():
    s.sort(); 
    # dedupe consecutive same index (Wien aliases)
    seq=[]
    for x in s:
        if seq and seq[-1][1]==x[1]: seq[-1]=x
        else: seq.append(x)
    for (a,ia,ta),(b,ib,tb) in zip(seq,seq[1:]):
        d=1 if ib>ia else -1
        for k in range(min(ia,ib),max(ia,ib)):
            cnt[(k,d,ta//60)][trips[tid]]+=1
cats=["RJX","RJ","WB","IC","ICE","EC","CJX","REX","R","S"]
for d,lab in [(1,"West"),(-1,"Ost")]:
    print("== Richtung",lab,": Züge je Stunde, max über 6-20 Uhr bzw. 10-14 Uhr (FV | Nah)")
    for k in range(len(COR)-1):
        def tot(h,sel): return sum(v for c,v in cnt[(k,d,h)].items() if sel(c))
        fv=lambda c:c in("RJX","RJ","WB","IC","ICE","EC","EN","NJ","D")
        nv=lambda c:not fv(c)
        mid=[(tot(h,fv),tot(h,nv)) for h in range(10,14)]
        pk=[(tot(h,fv),tot(h,nv)) for h in range(6,20)]
        mixc=collections.Counter()
        for h in range(10,14): mixc.update(cnt[(k,d,h)])
        mix=" ".join(f"{c}{v/4:g}" for c,v in mixc.most_common())
        print(f"  {COR[k][:14]:14}-{COR[k+1][:14]:14} max {max(a+b for a,b in pk):2}  mittags/h: {mix}")
