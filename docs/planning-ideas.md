# Planning ideas

Further functions from timetable-planning practice, collected after the six features in [planning-features.md](planning-features.md). Part 1 lists what such tools do; part 2 picks what zugx should build.

## Part 1: Findings

### Path search and train formation

- **Route choice:** from / to / via. Where two routes exist, a picker shows both with their line numbers and lengths. A time–distance diagram can be opened along a sample train's route, or part of it.
- **Train formation:** train parts (loco, coaches, multiple units) with mass and length. The load is the maximum by default; min, mean, ⅔ of max or a typed value are options. Load excludes the loco; length includes it.
- **Push–pull and reversal:** the leading or trailing part decides pulling vs. pushing. Reversing swaps the order of the parts.
- **Battery trains:** switch to battery mode by section, depending on electrification.
- **Minimum cruise time:** default 30 s between the end of accelerating and the start of braking. Dropping it saves about 5 % running time but costs about two thirds more energy on a regional line.
- **Diagram tools:**
  - scale presets: 6 or 12 cm per hour, 2 or 4 mm per km;
  - filters by train group, operating day and track, while the path search still counts hidden trains;
  - "N / M trains shown" in the status bar;
  - train lines coloured by train part, as a quick vehicle-working view.
- **Editing:**
  - shift departure or arrival;
  - add a stop and search forward from it;
  - copy a path with a time offset (only if the stopping patterns are identical);
  - copy dwells and supplements from another train;
  - add a lumped supplement between two points.
- **Copying across days:** copying can split the operating days, e.g. daily into Mon–Fri and Sat + Sun.

### Conflict symbols

One warning symbol per problem, coloured by severity:

| Colour | Meaning                                                                            |
| ------ | ---------------------------------------------------------------------------------- |
| red    | path conflict, entry into an occupied platform track, duplicate train number       |
| yellow | drawn time differs from the calculated running time, standard supplement below 2 % |
| grey   | no usable track or route                                                           |
| cyan   | undefined start or end of a blocking frame or supplement                           |

**Sensitivity**, in three steps:

- **High:** any deviation from 0.001 min at every timing point, and early running up to 0.5 min.
- **Medium:** deviations of 0.1 min or more at stops only.
- **Low:** no running-time check; only trains more than 0.5 min early at stops.

**Supplements:** they may build up across stops, by up to +2 or −5 min.

**Platform occupancy defaults:**

- set-up time before a starting train: 3.5 min;
- clearing time after a terminating train: 3.5 min;
- time between two trains using the same route: 3.0 min.

Each of these can be changed per station.

**Vehicle-working checks:**

- trips not assigned to a working;
- workings that don't balance at the end of the day, so empty runs are needed;
- empty runs that are too tight;
- turnarounds that are too short;
- forced connections that aren't kept.

### Station tracks and routes

Each route through a station has:

- an ID, the operational track, the public platform number;
- the start and end km of its speed restriction;
- a speed per direction: 0 means no entry (dead end), empty means line speed;
- a default route per direction;
- flags for entry from the opposite track and for short entry.

Without station data, every route is assumed to allow line speed. Routes that aren't allowed are greyed out in the menu, which shows speeds such as "(60/60)".

### Layers

Scenarios are layers on the same infrastructure. Trains of different layers don't conflict with each other.

### Braking

**Model:** a constant mean deceleration derived from the braking percentage λ = braked mass ÷ total mass.

**Typical braking percentages when unknown:**

| Train                       | Braking % |
| --------------------------- | --------- |
| high-speed multiple unit    | 195–225   |
| other trains above 160 km/h | 165–195   |
| modern multiple unit        | 140–160   |
| loco-hauled, 160 km/h       | 140–165   |
| loco-hauled, up to 140 km/h | 130       |
| light engine                | 100       |
| block freight train         | 80        |
| mixed freight               | ≤ 100     |

**Minimum braking percentage:** each section needs one, based on its top speed, the distance to the distant signal (400 / 700 / 1000 m) and the steepest down-gradient over that distance. For example, a 34 ‰ section needs about 94 %. A train below the minimum either gets more braked mass or a lower top speed on that section, saved as an extra speed profile.

**Direct input:** a mean deceleration such as 0.85 m/s² can be entered instead of a percentage.

**ETCS:** braking curves have stages: reaction time, rising deceleration, constant deceleration, release. National rule sets give very different equivalents for the same train, e.g. 208 % vs. 141 %.

### Infrastructure studies

**Curve speeds from radii:**

- lateral acceleration 0.85 or 1.0 m/s², cant deficiency 130 or 150 mm;
- cant of 60 mm is almost always possible, 100 mm is a good average, 150 mm is the upper normal value, and 160 mm is an exception on open line only;
- tilting trains run about 40 % faster.

**Rounding and smoothing:**

- speeds to 5 or 10 km/h, positions to 10 or 100 m;
- each change goes on the side that keeps the speed lower;
- changes less than about 30 s of running apart are merged.

**Speed-cap scenarios:** the same line is run at several top speeds and compared by running time and energy. On a 70 km branch line:

| Top speed | Running time | Energy  |
| --------- | ------------ | ------- |
| as today  | 67 min       | 195 kWh |
| 80 km/h   | 54 min       | 208 kWh |
| 120 km/h  | 43 min       | 291 kWh |
| 160 km/h  | 40 min       | 339 kWh |

**Generated block signals:** add N evenly spaced block signals until the spacing reaches a target:

- 1000–1500 m for conventional signalling;
- about 400 m for dense ETCS;
- about 50 m for driving on sight.

Then fine-tune so block length grows with speed. Headways stop improving at about 90–120 s.

### Possessions (blocking frames)

A **blocking frame** is a hatched time × section box: one track, both tracks, or information only.

- It is fixed in time, or tied to "after train X" / "before train Y".
- It recurs on chosen days.
- Its label can contain placeholders.

**Automatic adaptation:**

1. List every train that touches the frame.
2. Split each train at a chosen station on both edges of the frame, and renumber the parts.
3. Turn the part inside the frame into a bus replacement, with running times from a bus table and left out of the vehicle workings.
4. Split the operating days when the frame covers only some of them.
5. Write a change log.

**Side use:** a frame also works as a lasso to select trains for bulk edits.

### Vehicle-working modes

- **Automatic:** filter by layer, group, category, line or a custom field. New trips join automatically.
- **Filter:** a list of train numbers and days, included or excluded.
- **Manual:** new trips don't join.

Further tools: a per-train "not in workings" flag, a sync dialog listing new, changed and removed trips, and moving a trip to another working.

### Other topics

- planning for construction-heavy years;
- reconciling infrastructure data between network versions;
- railML / RailDAX exchange;
- capacity effects of ETCS;
- battery and hybrid traction with energy figures;
- running resistance at high speed, including tunnels.

## Part 2: What zugx should build

zugx shows published timetables and open data. It doesn't edit or order paths. So the useful ideas are the ones that:

- explain capacity and running times;
- run on data zugx already has (GTFS, VzG from OSM, elevation, curve radii);
- fit the planning view (`/planung`) and the Bildfahrplan without breaking them.

Already there: curve speeds with rounding and smoothing, test trains, path search, the conflict boxes in the Bildfahrplan and platform overlaps in the track occupancy.

### Build, in this order

| #   | Idea                           | Where                   | Why                                                                                                                                                                                                                           | Effort       |
| --- | ------------------------------ | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| A   | Energy and speed-cap scenarios | planning view           | Answers "what does 120 instead of 100 km/h buy?" in minutes and kWh. Needs only an energy integral in the existing simulation.                                                                                                | small        |
| B   | Minimum cruise time            | dynamics, planning view | 30 s default, switchable. Gives more realistic times and shows the time–energy trade-off together with A.                                                                                                                     | small        |
| C   | Generated blocks and headway   | planning view           | Evenly spaced virtual blocks (1000–1500 / 400 m). Gives the test trains blocking times and a minimum headway per pair. This is the open "blocking times and conflicts" item of the planning view, with no signal data needed. | small–medium |
| D   | Possessions                    | Bildfahrplan            | Draw a time × section box (one or both tracks, day). List the trains it hits, and let the path search avoid it. Without automatic splitting or buses.                                                                         | medium       |
| E   | Conflict list with severity    | Bildfahrplan            | One list of what is already detected (block conflicts, crossings, platform overlaps), plus "timetable faster than calculated". Each entry is coloured and clickable, with "N / M trains".                                     | small–medium |

### Built

- **A — Energy and speed caps:** `@zugx/vzg/dynamics` integrates the traction work at the wheel (speed change with the rotating masses, running resistance, gradient; nothing while braking, no recovery). From the overhead line: ÷ 0.85 efficiency, without heating or other auxiliary power. Typical masses per category (multiple unit 150 t, loco-hauled 450 t), settable per test train. The planning view shows kWh per train and a table "Speed caps": each train's running time and energy with the line top speed set to 80 / 100 / 120 / 160 km/h (editable). With the curve limit as source a cap raises speeds where the curves allow it; with the OSM speeds it only lowers them.

- **B — Minimum cruise time:** an option of the simulation: every speed peak (a sample or a level stretch above both neighbours) is lowered until the train holds that speed for the minimum time (planning view: default 30 s, 0 = off; the Buchfahrplan keeps the fastest run). On the Westbahn S-Bahn (all stops, Hütteldorf – Pottenbrunn) it costs 1.7 min and saves about a fifth of the energy.

- **C — Generated blocks and headway:** in the planning view's time–distance diagram, blocks with stations as boundaries and evenly spaced signals in between (≤ 3000 … 400 m, default 1500 m) or the OSM main signals; blocking times of the test trains as boxes (same model and defaults as the Bildfahrplan's capacity panel, train length per test train), conflicts red: same block at the same time, and on single track (switchable, default from the line's track count) opposite trains between two crossing stations. A headway table per consecutive pair of the same direction: the gap now, the minimum without conflict, and the minimum for each other block length, which shows how little shorter blocks still gain.

- **D — Possessions:** planning panel "Possessions" in the Bildfahrplan (`?plan=sperre`, `lib/bf-possession.ts`): a closed stretch between two stations of the sheet, from–until, all tracks or one track, on the shown day or every day, with a label; hatched in the chart (one track: dashed and paler). Lists the trains of the day that would run through it (touching only an end station is no hit). A full closure blocks every block it reaches into for the path search, so a searched path waits until after it. Kept per sheet in the browser (`zugx:bf-possessions`). Not done: splitting the hit trains, bus replacement, a closure tied to a train ("after train X").

- **E — Conflict list:** planning panel "Conflicts" in the Bildfahrplan (`?plan=konflikte`, `lib/bf-conflicts.ts`): in the time window, red — two trains of a direction in one block, opposite trains on single track (both from the capacity model, merged per train pair with the largest overlap and the number of blocks), a train number twice on the day with different times; yellow — scheduled faster than the calculated minimum (reserve model), and at high sensitivity reserves below 2 %. Sensitivity high / medium / low: block overlaps above 0 / 0.5 / 1 min, running times more than 0.05 / 1 min below the minimum / not checked (medium tolerates the rounding of timetable minutes). Triangles in the chart where and when, the list red first then by time, "n of m trains", hovering highlights the train. Platform overlaps stay on the station's track occupancy page (the sheet has no platforms).

### Later

- **Braking presets** by braking percentage per train type, with a deceleration input in the planning view. These are small, but the presets in `@zugx/vzg/dynamics` already give a deceleration. It only matters together with C, where braking distance sets the block length.
- **Platform occupancy defaults** of 3.5 / 3.5 / 3.0 min for the track occupancy conflicts. These are small. The fixed 5 min standing time today is close enough.
- **Copy a path with a time offset** in the planning view (an extra test train with the same stops, shifted). This is small. "Copy" already exists, so only the offset is missing.

### Not now

- **Station routes with diverging speeds:** there are no turnout speeds or through tracks in open data.
- **Train formation, battery switching, ETCS braking stages:** too much detail for the data zugx has.
- **Editable vehicle workings and sync dialogs:** zugx doesn't edit timetables.
- **Automatic train splitting and bus replacement:** this needs a timetable-editing model.
- **railML / RailDAX export:** no demand yet.
