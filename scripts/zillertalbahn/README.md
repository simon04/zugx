# Zillertalbahn timetable analysis

Scripts behind [docs/zillertalbahn.md](../../docs/zillertalbahn.md). Python 3.11+, no
dependencies. They read `packages/vzg/data/` (speed limits, elevation) and, for `now.py`, the local
`.cache/zugx.sqlite` (read-only). Run from anywhere with `python3 -I`:

| Script                      | Does                                                                       |
| --------------------------- | -------------------------------------------------------------------------- |
| `now.py [yyyymmdd] [-v]`    | lists the day's trips from the timetable database                          |
| `run.py [vehicle] [vmax]`   | minimum running times; vehicles `heute`, `neu`, `neu-akku`, `neu-stark`    |
| `cmp.py [vehicle]`          | timetable vs model between the crossing stations                           |
| `plan.py [vehicle] [vmax]`  | crossings, waits and train sets for 60/30/20/15 min                        |
| `scan.py [min max] [-v]`    | every interval × every terminus with a passing loop: train sets and buffer |
| `pattern.py P UP… -- DOWN…` | mixed patterns, e.g. `30 0@Mayrhofen 15@Uderns -- Mayrhofen Uderns`        |

`vmax` raises every 70 km/h limit (e.g. `80`). Environment: `ZB_LOOPS="Kapfing|…"` (extra stations
with a passing loop), `ZB_DT="11.693-12.528|…"` (extra double-track sections, km), `ZB_BF_V=40`
(speed limits below 40 km/h within 0.35 km of a station with a passing loop or a terminus raised to
40 km/h). `scan.py` reads `ZB_MINBUF` (default 2 min).

`plan.best` is exact for a single pattern: inner blocks exactly one interval, and the turnarounds
fixed by the outer crossings (last block plus turnaround, each end a whole number of intervals);
`turn_a=31` keeps today's Jenbach node (arrival :08, departure :09).

`pattern.py` needs the Rust search (`cargo build --release --bin pattern-search`, see
[the Stubaitalbahn README](../stubaitalbahn/README.md)); the double-track sections are blocks where
opposite directions do not conflict. `ZB_VEH`, `ZB_VMAX`, `ZB_STEP`, `ZB_SLACK`, `ZB_TURN` set
vehicle, line speed, search grid, regularity of the down trips in Jenbach and the turnaround.
