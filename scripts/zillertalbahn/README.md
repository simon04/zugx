# Zillertalbahn timetable analysis

Scripts behind [docs/zillertalbahn.md](../../docs/zillertalbahn.md). Python 3.11+, no
dependencies. They read `packages/vzg/data/` (speed limits, elevation) and, for `now.py`, the local
`.cache/zugx.sqlite` (read-only). Run from anywhere with `python3 -I`:

| Script                     | Does                                                                    |
| -------------------------- | ----------------------------------------------------------------------- |
| `now.py [yyyymmdd] [-v]`   | lists the day's trips from the timetable database                       |
| `run.py [vehicle] [vmax]`  | minimum running times; vehicles `heute`, `neu`, `neu-akku`, `neu-stark` |
| `cmp.py [vehicle]`         | timetable vs model between the crossing stations                        |
| `plan.py [vehicle] [vmax]` | crossings, waits and train sets for 60/30/20/15 min                     |

`vmax` raises every 70 km/h limit (e.g. `80`). `plan.py` also reads `ZB_LOOPS="Kapfing|…"` (extra
stations with a passing loop) and `ZB_DT="11.693-12.528|…"` (extra double-track sections, km).
