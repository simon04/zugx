import os, sqlite3, sys, collections
db = sqlite3.connect("file:" + os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../.cache/zugx.sqlite") + "?mode=ro", uri=True)
day = int(sys.argv[1]) if len(sys.argv) > 1 else 20270309
import datetime
d = datetime.date(day // 10000, day // 100 % 100, day % 100)
wd = ["monday","tuesday","wednesday","thursday","friday","saturday","sunday"][d.weekday()]
def runs(s):
    e = db.execute("select exception_type from calendar_dates where service_id=? and date=?", (s, day)).fetchone()
    if e: return e[0] == 1
    c = db.execute(f"select {wd}, start_date, end_date from calendar where service_id=?", (s,)).fetchone()
    return bool(c) and c[0] == 1 and c[1] <= day <= c[2]
trips = [r for r in db.execute("select trip_id, trip_short_name, service_id, trip_headsign from trips where trip_short_name like 'STB %'") if runs(r[2])]
def hm(sec): return f"{sec//3600:02d}:{sec%3600//60:02d}"
def secs(t): h, m, s = map(int, t.split(":")); return h*3600+m*60+s
out = []
for tid, nr, sid, hs in trips:
    st = db.execute("select s.stop_name, st.arrival_time, st.departure_time from stop_times st join stops s using(stop_id) where trip_id=? order by stop_sequence", (tid,)).fetchall()
    out.append((secs(st[0][2]), nr, [(n.replace("Innsbruck ", "Ibk ").replace(" Bahnhof", ""), secs(a), secs(dd)) for n, a, dd in st]))
out.sort()
for t0, nr, st in out:
    print(f"{nr:9} {hm(st[0][2])} {st[0][0]:22} → {hm(st[-1][1])} {st[-1][0]:22} {(st[-1][1]-st[0][2])//60:3} min  {len(st)} stops")
