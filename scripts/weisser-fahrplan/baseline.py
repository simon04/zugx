"""Ist-Kennzahlen eines Verkehrstags: Zug-km, Zugstunden und Züge je Gattung (stats-<year>.toml),
gleichzeitig fahrende Züge je Gattung und Betreiber sowie Halte je Station (Bahn-GTFS der
Mobilitätsverbünde).

Aufruf: python3 -I baseline.py <entpacktes GTFS-Verzeichnis> packages/netz/data/stats-2027.toml
"""

import csv, sys, tomllib, base64, datetime, collections
gtfs, stats = sys.argv[1], sys.argv[2]
day = datetime.date(2027,3,9); ds = day.strftime("%Y%m%d"); wd = day.strftime("%A").lower()
# stats
S = tomllib.load(open(stats,"rb"))
off = (day - datetime.date.fromisoformat(S["begin"])).days
cals = [base64.b64decode(c) for c in S["calendars"]]
def runs(ci):
    b = cals[ci]; return (b[off>>3] >> (7-(off&7))) & 1
km = collections.Counter(); h = collections.Counter(); n = collections.Counter()
for cat, nr, km10, mn, ci in S["trains"]:
    if runs(ci): km[cat]+=km10/10; h[cat]+=mn/60; n[cat]+=1
print("== stats", day)
for c,_ in km.most_common(): print(f"{c:6} trains {n[c]:5}  km {km[c]:9.0f}  h {h[c]:7.0f}")
print("TOTAL", sum(n.values()), round(sum(km.values())), round(sum(h.values())))
# gtfs: active services
act=set()
for r in csv.DictReader(open(f"{gtfs}/calendar.txt",encoding="utf-8-sig")):
    if r["start_date"]<=ds<=r["end_date"] and r[wd]=="1": act.add(r["service_id"])
for r in csv.DictReader(open(f"{gtfs}/calendar_dates.txt",encoding="utf-8-sig")):
    if r["date"]==ds: (act.add if r["exception_type"]=="1" else act.discard)(r["service_id"])
ag = {r["route_id"]:r["agency_id"] for r in csv.DictReader(open(f"{gtfs}/routes.txt",encoding="utf-8-sig"))}
agn = {r["agency_id"]:r["agency_name"] for r in csv.DictReader(open(f"{gtfs}/agency.txt",encoding="utf-8-sig"))}
trips={}
for r in csv.DictReader(open(f"{gtfs}/trips.txt",encoding="utf-8-sig")):
    if r["service_id"] in act: trips[r["trip_id"]]=(r["trip_short_name"].split(" ")[0], ag[r["route_id"]])
def t(s): a,b,c=map(int,s.split(":")); return a*60+b+c/60
span={}; stopdeps=collections.Counter(); stopname={}
for r in csv.DictReader(open(f"{gtfs}/stop_times.txt",encoding="utf-8-sig")):
    tid=r["trip_id"]
    if tid not in trips: continue
    x=t(r["departure_time"] or r["arrival_time"])
    a,b=span.get(tid,(x,x)); span[tid]=(min(a,x),max(b,x))
    st=r["stop_id"].split(":")
    stopdeps[":".join(st[:3])]+=1
for r in csv.DictReader(open(f"{gtfs}/stops.txt",encoding="utf-8-sig")):
    k=":".join(r["stop_id"].split(":")[:3]); stopname.setdefault(k,r["stop_name"])
# peak concurrency per category (+5 min turnaround buffer each end)
def peak(filt, buf=0):
    ev=[]
    for tid,(a,b) in span.items():
        if filt(trips[tid]): ev+= [(a-buf,1),(b+buf,-1)]
    ev.sort(); cur=m=0; at=0
    for x,d in ev:
        cur+=d
        if cur>m: m=cur; at=x
    return m, f"{int(at//60):02}:{int(at%60):02}"
print("== GTFS", len(trips), "trips")
print("peak all trains running:", peak(lambda _:True), "with 10' turnaround:", peak(lambda _:True,5))
cats=collections.Counter(c for c,_ in trips.values())
for c,_ in cats.most_common(12): print(" ",c, cats[c], peak(lambda x,c=c:x[0]==c), peak(lambda x,c=c:x[0]==c,5))
ags=collections.Counter(a for _,a in trips.values())
for a,k in ags.most_common(): print("  agency", agn.get(a,a), k, peak(lambda x,a=a:x[1]==a,5))
# station service levels (calls per day, both directions)
lv=collections.Counter()
for s,k in stopdeps.items():
    lv["<8" if k<8 else "8-15" if k<16 else "16-31" if k<32 else "32-63" if k<64 else ">=64"]+=1
print("stations by calls/day:", dict(lv), "total", len(stopdeps))
