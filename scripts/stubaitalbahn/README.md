# Stubaitalbahn timetable analysis

Scripts behind [docs/stubaitalbahn-takt.md](../../docs/stubaitalbahn-takt.md). Python 3.11+, no
dependencies. They read `packages/vzg/data/` (speed limits, curves, elevation) and, for `now.py`,
the local `.cache/zugx.sqlite` (read-only). Run from anywhere with `python3 -I`:

| Script                      | Does                                                                                   |
| --------------------------- | -------------------------------------------------------------------------------------- |
| `now.py [yyyymmdd]`         | lists the day's STB trips from the timetable database                                  |
| `run.py`                    | running-time model: vehicle, gradients, per-section minimum times                      |
| `cmp.py`                    | timetable vs model, per section                                                        |
| `plan.py`                   | crossing loops, waits and trams for 60/30/20/15 min, today and raised to curve speed   |
| `pattern.py P UP… -- DOWN…` | periodic simulation of mixed patterns, e.g. `40 0@Fulpmes 20@Kreith -- Fulpmes Kreith` |
| `upgrade.py a_q vmax`       | metres of track to raise per tram saved                                                |

`upgrade.py 0.65 60 -v` lists the raised stretches; `--gain` prints minutes saved against metres
raised for the whole line. Model assumptions are in the doc.

Environment variables (all scripts): `STB_ALL_STOPS=1` stops at every halt instead of passing the
Bahnhaltestellen at 25 km/h; `STB_BF_V=30,20` sets the speed in stations and over their switches
(default `20,15`); `STB_EXTRA_BF="Mu Raitis"` turns halts into stations with a passing loop; `STB_CAP=40` (`pattern.py` only) raises the open line to curve speed, capped at 40 km/h.

`scan.py [min max]` scans every interval and every terminus with a passing loop (trams and buffer
time per round trip, today, 30/20 and 40/30 km/h in stations, 40 km/h on the open line);
`STB_MINBUF=2` only counts results with at least 2 min buffer, `-v` lists all.

`pattern.py` hands its brute-force search to the Rust binary `stb-pattern`
(`crates/zugx/src/bin/stb-pattern.rs`, parallel, same algorithm and results) when it is built:
`cargo build --release --bin stb-pattern`. Without it, or with `STB_PY=1`, the search runs in
Python (about 100 times slower). `STB_STEP=1` coarsens the search grid for long periods.
