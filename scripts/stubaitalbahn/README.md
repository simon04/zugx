# Stubaitalbahn timetable analysis

Scripts behind [docs/stubaitalbahn-takt.md](../../docs/stubaitalbahn-takt.md). Python 3.11+, no
dependencies. They read `packages/vzg/data/` (speed limits, curves, elevation) and, for `now.py`,
the local `.cache/zugx.sqlite` (read-only). Run from anywhere with `python3 -I`:

| Script                      | Does                                                                                                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------- |
| `now.py [yyyymmdd]`         | lists the day's STB trips from the timetable database                                                     |
| `run.py`                    | running-time model: vehicle, gradients, per-section minimum times                                         |
| `cmp.py`                    | timetable vs model, per section                                                                           |
| `plan.py`                   | crossing loops, waits and trams for 60/30/20/15 min, today and raised to curve speed                      |
| `pattern.py P UP… -- DOWN…` | mixed patterns, termini: any station with a passing loop, e.g. `40 0@Fulpmes 20@Kreith -- Fulpmes Kreith` |
| `upgrade.py a_q vmax`       | metres of track to raise per tram saved                                                                   |

`upgrade.py 0.65 60 -v` lists the raised stretches; `--gain` prints minutes saved against metres
raised for the whole line. Model assumptions are in the doc.

Environment variables (all scripts): `STB_ALL_STOPS=1` stops at every halt instead of passing the
Bahnhaltestellen at 25 km/h; `STB_BF_V=30,20` sets the speed in stations and over their switches
(default `20,15`); `STB_EXTRA_BF="Mu Raitis"` turns halts into stations with a passing loop; `STB_CAP=40` (`pattern.py` only) raises the open line to curve speed, capped at 40 km/h.

`scan.py [min max]` scans every interval and every terminus with a passing loop (trams and buffer
time per round trip, today, 30/20 and 40/30 km/h in stations, 40 km/h on the open line);
`STB_MINBUF=2` only counts results with at least 2 min buffer, `-v` lists all.

`plan.py`, `scan.py` and `upgrade.py` share the crossing rule `plan.best`: inner blocks exactly one
interval, and the turnarounds fixed by the outer crossings (last block plus turnaround in Fulpmes,
first block plus city section and Hbf stand, each a whole number of intervals). It is exact for a
single pattern.

`pattern.py` searches mixed patterns by brute force over the downhill departures. Each candidate is
laid out twice: by a first-come-first-served simulation over several periods (counted only when the
next period runs the same, i.e. the timetable is periodic) and, for up to 5 trip types, by placing
the trips one after another in every priority order, each at its earliest free time modulo the
period. Both give feasible timetables, not necessarily the best one: the trams are an upper bound.
For a single pattern they match `plan.best` wherever they find a timetable.

The search runs in the Rust binary `pattern-search` (`crates/zugx/src/bin/pattern-search.rs`) when
it is built: `cargo build --release --bin pattern-search`. It runs in parallel and stops a
simulation once its waits alone need more trams than the best result so far; results are identical
to the Python search, which runs without the binary or with `STB_PY=1` (several hundred times
slower). `STB_CHECK=1` runs both and compares (use a coarse `STB_STEP`). `STB_STEP=1` coarsens the
search grid for long periods, `STB_SLACK` sets the allowed deviation of the downhill trips from a
regular interval (default 2 min), `STB_ORDERS=1` tries every priority order also above 5 trip types
(slow), `STB_HORIZON` the simulated periods (default: enough for a round
trip twice over).
