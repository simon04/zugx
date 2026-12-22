# Planning features

Functions that timetable planners work with, added to zugx in this order (all six built; each section ends with what was built and what is left). Already there: Bildfahrplan with blocking times and conflicts, crossings next to single track, running-time reserve, punctuality, Buchfahrplan, Kursbuch, departure posters, Netzgrafik and VzG.

| #   | Feature                    | Where in zugx                                                                                       | Data                                                                                                      | Effort       |
| --- | -------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------ |
| 1   | Vehicle workings (Umläufe) | Bildfahrplan: turnaround links; train run: from / continues as                                      | GTFS `block_id` (MVO: 22 % of the trips), else matched at the terminus (same station, minimum turnaround) | medium       |
| 2   | Track occupancy            | station page: new tab, tracks × time                                                                | platforms from the GTFS stops (`platform_code`) and the departure plans                                   | medium       |
| 3   | Running-time calculation   | Buchfahrplan: speed–distance diagram; Bildfahrplan reserve and blocking times                       | VzG speeds, gradients (elevation), typical values per train category                                      | medium–large |
| 4   | Interval map (Taktkarte)   | Netz: lines coloured by interval and symmetry minute                                                | timetable                                                                                                 | small–medium |
| 5   | Statistics                 | train index / VzG: train-km, trains, operating days per line, operator, category; stops per station | timetable                                                                                                 | small        |
| 6   | Path search (Trassensuche) | Bildfahrplan: place an extra train, find the next conflict-free path                                | blocking times                                                                                            | large        |

## 1. Vehicle workings

Which trip a train set works next. Two sources:

- **GTFS `block_id`**: trips with the same block id on a day are run by the same vehicle, in time order.
- **Matched at the terminus** where there is no block id: a train arriving at its last stop and a train of the same line (route, category) leaving the same station in the opposite direction after at least the minimum turnaround time (default 4 min, at most 60 min) on the same days. Greedy in time order, first-in first-out; a train is used once. Marked as inferred.

Shown as:

- **Bildfahrplan**: a thin connector between the end of a run and the start of the next one at the sheet's end station (or where the train turns within the sheet).
- **Train run**: "comes from" / "continues as" with the linked train numbers.

**Built:** netz:build matches the workings (block_id first, else at the terminus) and writes the turnarounds into the sheets and `workings-<year>/<nn>.toml` per train; Bildfahrplan hooks at the turning station (dashed when inferred), train page "comes from / continues as".

## 2. Track occupancy

Per station and day: one row per track (platform), the trains as bars from arrival to departure (a run-through as a short bar), labelled with the train number; overlapping bars on one track are marked as a conflict. Tracks from the stops' `platform_code` in the GTFS; stations without platforms show nothing. Turnarounds (feature 1) join the arrival and departure bar.

**Built:** `/station/<id>/tracks` (linked from the station board and the departure poster), from the departure plans (departures:build: platform, dwell, trains ending at the station). Start and end of a run get an assumed 5 min standing time (pale). Coupled trains with identical times are not conflicts. **Left:** joining the arrival and departure bar of a turnaround (feature 1).

## 3. Running-time calculation

Per train category a vehicle model (top speed, acceleration, braking deceleration, mass-specific running resistance); along the VzG line the speed limits and the gradient from the elevation profile. Calculation: the speed profile under the limits (accelerate with the tractive effort minus resistance and gradient, brake ahead of every lower limit and every stop), integrated over time. Results:

- **Speed–distance diagram** in the Buchfahrplan (the limits as steps, the calculated speed as a curve).
- **Technical running time** between stops, replacing the simple estimate behind the running-time reserve and the blocking times.

**Built:** `@zugx/vzg/dynamics` (vehicle per category, forward/backward pass in 50 m steps); in the Buchfahrplan the calculated speed curve and a table of calculated vs. scheduled running time and reserve per section. **Left:** the Bildfahrplan's running-time reserve and blocking times still use the simpler estimate (permitted speed plus constant acceleration and braking).

## 4. Interval map

Per line on a regional map: the basic interval on a reference day (60′, 30′, 120′, irregular), as line width or colour, and the symmetry minute where it is close to the usual minute 0 / 30. Complements the Netzgrafik, which shows the nodes and edges but not the overall offer.

**Built:** attribute "Interval" on the network map (`/vzg/netz?attr=takt`), per km section of the VzG lines: the basic interval (15/30/60/120′, else irregular) of the busier direction between 06 and 20 h on the reference day, the symmetry minute in the tooltip where both directions run at that interval (netz:build, density.toml). Countries without VzG lines (Croatia, Switzerland) have none.

## 5. Statistics

From the timetable of a day or the timetable year: train-km, train-hours, trains and operating days per line, operator and category; scheduled stops per station. Shown as sortable tables with totals, CSV download.

**Built:** `/stats` (linked from the train list), from stats-<year>.toml of netz:build: per train its length (shape_dist_traveled, else the shape, else the beeline), running time and days; per station the train rows stopping there. Grouped by category, operator (train index), line (lines file) or station, for one day or the timetable year; sortable, total row, CSV.

## 6. Path search

In the Bildfahrplan: choose a start and end station, a category (running time from feature 3) and an earliest departure; zugx searches the next departure whose blocking times don't conflict with the existing trains (stops for crossings allowed on single track) and draws it as a dashed train. Purely a sketch, not a path order.

**Built:** planning panel "Path search" in the Bildfahrplan (lib/bf-path.ts). Running times from the sheet's minimum running times per station pair with starting and braking of the category's vehicle (not the full simulation of feature 3) plus a supplement. Same-direction conflicts move the departure (up to 2 h), opposite trains on single track between two stations make it wait at the station before. Where there's no signal data the stations are the block boundaries. No overtaking stops.

## Curve-limited speed

**Built:** "Curve limit" in the VzG chart (`?kurve=1`, `lib/curve-speed.ts`): from the curve radii estimated from OSM, v = √(R · (u + u_f) / 11.8) (standard gauge; cant u default 160 mm, cant deficiency u_f default 130 mm, settable also as the uncompensated lateral acceleration a_q = g · u_f / 1500 mm, 130 mm ≙ 0.85 m/s²), rounded down to 5 km/h and capped at an adjustable line top speed (default: the track's highest permitted speed), drawn as a dashed line next to the permitted speed. Smoothed: a rise counts only if the higher section lasts 200 m per 5 km/h (a 20 km/h rise needs 800 m; shorter rises are cut to what their length allows, adjustable, 0 = off); the curve tooltip shows the limit. Shows where the curves are not what limits the speed. **Left:** OSM `railway:cant` (where mapped) is not read yet; the radius estimate from OSM geometry limits the accuracy (v grows with √R).

## Planning view (first try)

`/planung` (linked from the VzG chart; `lib/plan.ts`, `pages/Planung.vue`): a route (start, via points, end: routed over the VzG lines and their junctions as in the Buchfahrplan, `lib/plan-route.ts` joins the legs into one virtual track with km = distance from the start; speeds, main signals and gradients of the direction start → end, trains the other way use the same speeds and signals) or one VzG line and track; speed profile from the VzG (OSM), the curve limit (settings as in the VzG chart) or per section the lower of both, plus manual overrides (km range → km/h, both directions); test trains with a vehicle type (`VEHICLE_TYPES` of `@zugx/vzg/dynamics`: Talent, Cityjet, 4020, KISS, Desiro and 5047 diesel units, Railjet, CityShuttle, Nightjet, freight trains of 1200 and 2000 t; or the typical vehicle of a category) whose top speed, starting acceleration, power per mass and braking can be changed, start and end station, departure, the stops picked per station (checkboxes, or all/none), dwell and supplement; a minimum cruise time (default 30 s) between accelerating and braking. Shown: the profile with the trains' calculated speed over km, running time and traction energy per train, a speed-cap table (running time and energy per line top speed, see [planning-ideas.md](planning-ideas.md)), a time–distance diagram of the test trains and their timetables. Stored only in the browser (`localStorage` `zugx:planung`); the plan can be named and downloaded / uploaded as JSON (an upload replaces the current plan). Blocks generated or from OSM main signals, the test trains' blocking times and conflicts, headway per pair. Optionally the timetable's trains in grey (`lib/plan-timetable.ts`): from the Bildfahrplan sheets through the profile's lines, every train running on the chosen day with at least two stations matched to the profile (UIC number, else the name). **Left:** blocking times and conflicts against the timetable trains, editing in the chart. Known data issue: on some lines the VzG build attaches underground stops (e.g. U4 stations along the Westbahn in Vienna), which "every stop" then serves too.
