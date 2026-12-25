# Train run (Zuglauf)

`/train/<journey-id>` (from boards/journeys) or the friendly `/train/RJX-162?d=2026-11-13`.

## Data

- Friendly URLs: HAFAS `JourneyMatch` finds the train by category + number for the date; if several match, a list is shown.
- HAFAS `JourneyDetails` (live): all stops with planned/realtime times and platforms, remarks, running days text, route geometry (polyline). Refreshed every 30 s.

## How it is shown

- **Stop list**: arrival and departure times with delays, platform; cancelled stops struck through, additional stops marked `+`. Stops already passed are faded; the current position is the filled dot (pulsing while the train stands at a station) — computed from realtime times vs. now.
- **Delay profile**: delay per stop (departure delay, else arrival delay) as a line; dots in the same delay colours.
- **Punctuality** (trains in Austria): share of runs less than 5:30 min late (as ÖBB counts), median delay, the delay 9 of 10 runs stay within, and cancelled runs, per train number and timetable year. Below it the **cumulative distribution** of the delays: the share of runs (y) less than so many minutes late (x), with all trains in Austria in grey and the 5:30 limit marked; pointer or arrow keys read the values off. The axis ends where 95 % of the runs are in. Measured by ÖBB-Infrastruktur at the train's **last point in Austria**: usually a signal or yard just before or after the final station; for a train going abroad it is the border, not the destination. Only trains with at least 20 measured runs; a day in a new timetable without statistics shows the previous timetable's, with its period. Built by `vp run trains:punctuality`.
- **Map**: HAFAS route polyline (falls back to straight lines between stops); stops as markers coloured by their delay with the same scale as the radar (7 classes from green (or dark blue) to red: on time / 1–2′ / 3–5′ / 6–9′ / 10–19′ / 20–59′ / ≥ 60′ (finer than vonatinfo in the low range), grey = no realtime data), stops still ahead slightly larger; tooltip with time and delay.
- **Running days**: HAFAS' own text (e.g. "not every day: 13 Nov until 12 Dec 2026").
- **Operator**: see [station-board.md](station-board.md) for the "Nahreisezug" placeholder.
- ‹ › moves to the previous/next day by train number.

## Vehicle workings

Below the stops: **comes from** / **continues as** — the train whose vehicle this one takes over at its first stop and the one it works next at its last stop, with the station and the turnaround time. From `packages/netz/data[/<country>]/workings-<year>/<nn>.toml` (`netz:build`, `src/workings.ts`): trips with the same GTFS `block_id` on a day are linked in time order; elsewhere a train ending at a station is matched to a train of the same category starting there in the opposite direction (its second stop = the arriving train's second-to-last) after 4–60 min, first in first out, on the same days — marked "inferred" (dashed in the Bildfahrplan). Same-direction links (one train continuing under another number) are not drawn as turnarounds.
