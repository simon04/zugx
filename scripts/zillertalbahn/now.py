"""Zillertalbahn trips of one day from the zugx timetable database (read-only).
Usage: python3 -I now.py [yyyymmdd] [-v]"""
import os, sqlite3, sys, datetime
db = sqlite3.connect("file:" + os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../.cache/zugx.sqlite") + "?mode=ro", uri=True)
args = [a for a in sys.argv[1:] if not a.startswith("-")]
day = int(args[0]) if args else 20270309
VERB = "-v" in sys.argv
d = datetime.date(day // 10000, day // 100 % 100, day % 100)
wd = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"][d.weekday()]
def runs(s):
    e = db.execute("select exception_type from calendar_dates where service_id=? and date=?", (s, day)).fetchone()
    if e: return e[0] == 1
    c = db.execute(f"select {wd}, start_date, end_date from calendar where service_id=?", (s,)).fetchone()
    return bool(c) and c[0] == 1 and c[1] <= day <= c[2]
ids = db.execute("""select distinct t.trip_id, t.trip_short_name, t.service_id from trips t
  join stop_times st using(trip_id) join stops s using(stop_id) where s.stop_name like 'Mayrhofen%'""").fetchall()
def secs(t): h, m, s = map(int, t.split(":")); return h * 3600 + m * 60 + s
def hm(x): return f"{x // 3600:02d}:{x % 3600 // 60:02d}"
out = []
for tid, nr, sid in ids:
    if not runs(sid): continue
    st = db.execute("""select s.stop_name, st.arrival_time, st.departure_time from stop_times st join stops s using(stop_id)
      where trip_id=? order by stop_sequence""", (tid,)).fetchall()
    st = [(n.replace(" im Zillertal", "").replace(" am Ziller", ""), secs(a), secs(b)) for n, a, b in st]
    out.append((st[0][2], nr, st))
out.sort()
for t0, nr, st in out:
    print(f"{nr or '':8} {hm(st[0][2])} {st[0][0][:24]:24} → {hm(st[-1][1])} {st[-1][0][:24]:24} {(st[-1][1] - st[0][2]) // 60:3} min {len(st):2} Halte")
    if VERB:
        print("   " + ", ".join(f"{n[:14]} {hm(a)}/{hm(b)[3:]}" if a != b else f"{n[:14]} {hm(a)}" for n, a, b in st))
