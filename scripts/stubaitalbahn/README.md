# Stubaitalbahn timetable analysis

Scripts behind [docs/stubaitalbahn-takt.md](../../docs/stubaitalbahn-takt.md). Python 3.11+, no
dependencies. They read `packages/vzg/data/` (speed limits, curves, elevation) and, for `now.py`,
the local `.cache/zugx.sqlite` (read-only). Run from anywhere with `python3 -I`:

| Script                        | Does                                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------ |
| `now.py [yyyymmdd]`           | lists the day's STB trips from the timetable database                                |
| `run.py`                      | running-time model: vehicle, gradients, per-section minimum times                    |
| `cmp.py`                      | timetable vs model, per section                                                      |
| `plan.py`                     | crossing loops, waits and trams for 60/30/20/15 min, today and raised to curve speed |
| `upgrade.py a_q vmax [loops]` | metres of track to raise per tram saved; `loops` adds passing loops (`"Mu Raitis"`)  |

`upgrade.py 0.65 60 -v` lists the raised stretches; `--gain` prints minutes saved against metres
raised for the whole line. Model assumptions are in the doc.
