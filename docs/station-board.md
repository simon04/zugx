# Station board (departures / arrivals)

`/station/<hafas-id>` — query: `arr` (arrivals), `t=YYYY-MM-DDTHH:MM` (time), `p=<bitmask>` (products).

## Data

HAFAS `StationBoard` (live): the next 90 minutes, up to 60 trains, from the given time (default: now).

## How it is shown

- **Time**: planned time; superscript delay in minutes (`+3`, `±0`), coloured green / amber (1–4′) / red (≥ 5′). If delayed, the expected time follows. No superscript = no realtime data for that train.
- **Cancelled** trains are struck through and marked.
- **Platform**: realtime platform; amber + bold if it differs from the planned one (tooltip shows both).
- **Products**: by default only rail (RJX/RJ/ICE, EC/IC/IR, D/NJ/WB, regional, S-Bahn, rail replacement). Big stations like Wien Hbf are "meta stations" in HAFAS that also list trams and buses — enable them with the chips.
- HAFAS product classes: 1 RJX/RJ/ICE, 2 rail replacement bus, 4 EC/IC/IR, 8 D/NJ/EN, 16 regional, 32 S-Bahn, 64 bus, 256 U-Bahn, 512 tram, 4096 WESTbahn & other long distance. Night trains have no own class; they are recognised by category (NJ, EN).
- **Operator**: shown when not ÖBB. HAFAS returns an id-less placeholder "Nahreisezug" for trains ÖBB runs itself; zugx replaces it with the operator from the train's UIC company code (81 → ÖBB, 80 → DB, 55 → MÁV …).
- **Access and facilities** (Austria, collapsible, closed by default on phones): wheelchair access, lifts, ticket office etc., platforms, the range of minimum change times, park and ride and the operating-point code, from ÖBB-Infrastruktur's NeTEx data (`packages/stations/data/facilities.toml`, `change-times.toml`, built by `vp run stations:infra`, see [data-flow.md](data-flow.md#öbb-infrastruktur-data)). Only what the source lists is shown; for Wien Hbf, for example, it has no ticket office.
- Clicking a row shows remarks (accessibility, bikes, disruptions); the direction links to the train run.
- **Auto-refresh** every 30 s when showing "now" and the tab is visible.
- **Earlier / Later** (keys `h` / `l`) load the previous / next departures and add them above / below the shown ones (nothing is removed). Only the initial window auto-refreshes; the time input jumps to another time and starts a new list.

## Departure poster

`/station/<id>/plan?d=YYYY-MM-DD` (link "Abfahrtsplan" on the station board): every train leaving the station on the chosen day, from the timetable (GTFS) instead of live data — grouped by hour in columns like the posters in the stations, in zugx's own style: per departure the time, the train badge (linked to its run on that day), destination and following stops ("über", up to 8; each linked to that station's plan on the same day, or its live board) and platform. Date like the Bildfahrplan (←/→, date picker, today).

Data: `packages/trains/data/departures/<HAFAS id>.toml`, built by `vp run departures:build` (`packages/trains/src/departures.ts`, after `stations:build`; also in the weekly data workflow): per station all rail departures of the timetable year — `[minutes after midnight of the service day, category, number, destination id, following stop ids, running-days index, platform]`, one per line; identical departures merged over the year, their running days as base64 bitsets stored once per file (`days`). 1,104 stations, ~108,000 rows, 14 MB in total (Wien Hbf 188 KB / 19 KB gzip); one file per station, loaded on demand (`dep-*` chunks, not precached). Platforms: GTFS `platform_code`. Names in the app from the station index (as in the search).

## Node clock (Knotenuhr)

`/station/<id>/clock?d=&h=` (linked from the station board, the departure poster and the track occupancy): the station's trains on a clock face, one turn = one hour, from the departure plans. A train is an arc from its arrival (○) to its departure (●), a lone ○ ends here, a lone ● starts here; its line stands beside the minute it leaves (in brackets: ends). Arcs that would touch are on different lanes, short stops outside.

- **Regular pattern** (default): the same line, direction, minute and standing time at least 3 times that day, drawn the stronger the more often, listed with the number of trains.
- **One hour** (`h=8`; chosen from the small clocks: arrivals inside, departures outside the ring): the trains departing (or ending) in it, linked to their runs. Hours after midnight of the same service day are marked ⁺¹.
- **Clock-face node**: the check of the Bildfahrplan's planning panel (arriving at most 10′ before a quarter hour, departing at most 10′ after), shown only if at least half of the regular lines meet.

Code: `lib/node-clock.ts`, `components/NodeClock.vue`.

## Track occupancy

`/station/<id>/tracks?d=` (linked from the station board and the departure poster): one row per platform, every train of the day as a bar from its arrival to its departure, labelled with category and number, from the departure plan (`departures:build`: platform from the GTFS stops' `platform_code`, dwell time per stop, and the trains ending at the station). A train starting or ending here gets an assumed 5 min at the platform before its departure / after its arrival (pale). Two trains on one platform at the same time are marked as a conflict — except coupled trains with identical times. Zoom 1×/2×/4×/8×, date with ←/→. Stations whose data has no platforms show a note. Limits: planned times only, platform as in the timetable data (not changed at short notice), no turnarounds joined yet.
