# Planning features: plan

Functions that timetable planners work with and zugx doesn't have yet, in the order they are built. Already there: Bildfahrplan with blocking times and conflicts, crossings next to single track, running-time reserve, punctuality, Buchfahrplan, Kursbuch, departure posters, Netzgrafik and VzG.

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

## 2. Track occupancy

Per station and day: one row per track (platform), the trains as bars from arrival to departure (a run-through as a short bar), labelled with the train number; overlapping bars on one track are marked as a conflict. Tracks from the stops' `platform_code` in the GTFS; stations without platforms show nothing. Turnarounds (feature 1) join the arrival and departure bar.

## 3. Running-time calculation

Per train category a vehicle model (top speed, acceleration, braking deceleration, mass-specific running resistance); along the VzG line the speed limits and the gradient from the elevation profile. Calculation: the speed profile under the limits (accelerate with the tractive effort minus resistance and gradient, brake ahead of every lower limit and every stop), integrated over time. Results:

- **Speed–distance diagram** in the Buchfahrplan (the limits as steps, the calculated speed as a curve).
- **Technical running time** between stops, replacing the simple estimate behind the running-time reserve and the blocking times.

## 4. Interval map

Per line on a regional map: the basic interval on a reference day (60′, 30′, 120′, irregular), as line width or colour, and the symmetry minute where it is close to the usual minute 0 / 30. Complements the Netzgrafik, which shows the nodes and edges but not the overall offer.

## 5. Statistics

From the timetable of a day or the timetable year: train-km, train-hours, trains and operating days per line, operator and category; scheduled stops per station. Shown as sortable tables with totals, CSV download.

## 6. Path search

In the Bildfahrplan: choose a start and end station, a category (running time from feature 3) and an earliest departure; zugx searches the next departure whose blocking times don't conflict with the existing trains (stops for crossings allowed on single track) and draws it as a dashed train. Purely a sketch, not a path order.
