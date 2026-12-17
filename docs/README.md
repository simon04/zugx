# zugx feature docs

One page per feature: where the data comes from and how it is shown or computed.

| Feature          | URL                                                       | Data                                                                                                   | Doc                                                   |
| ---------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| Station search   | `/`, `/s?q=`                                              | local station index (ÖBB GTFS → HAFAS ids), HAFAS fallback                                             | [stations.md](stations.md)                            |
| Station board    | `/station/<id>`                                           | HAFAS `StationBoard` (live)                                                                            | [station-board.md](station-board.md)                  |
| Departure poster | `/station/<id>/plan?d=`                                   | ÖBB GTFS (static, any day of the timetable year)                                                       | [station-board.md](station-board.md#departure-poster) |
| Journey search   | `/j/<from>/<to>`, `/trip/<token>`                         | HAFAS `TripSearch`, `Reconstruction` (live)                                                            | [journeys.md](journeys.md)                            |
| Train run        | `/train/<id>`, `/train/RJX-162`                           | HAFAS `JourneyMatch`, `JourneyDetails` (live)                                                          | [train-run.md](train-run.md)                          |
| Live radar       | `/radar`                                                  | HAFAS `JourneyGeoPos` (live)                                                                           | [radar.md](radar.md)                                  |
| Disruptions      | `/him`                                                    | HAFAS `HimSearch` (live)                                                                               | [disruptions.md](disruptions.md)                      |
| Train index      | `/trains`                                                 | ÖBB GTFS (static) + HAFAS train names                                                                  | [train-index.md](train-index.md)                      |
| Statistics       | `/stats?d=&scope=&by=`                                    | timetable GTFS (static, `stats-<year>.toml` of netz:build)                                             | [train-index.md](train-index.md#statistics)           |
| Track occupancy  | `/station/<id>/tracks?d=`                                 | timetable GTFS (static, departure plans with platforms)                                                | [station-board.md](station-board.md#track-occupancy)  |
| Bildfahrplan     | `/bf`, `/bf/<corridor>?d=&plan=`                          | ÖBB GTFS (static, any day of the timetable year), OSM tracks/speeds, HAFAS (live overlay, node boards) | [bildfahrplan.md](bildfahrplan.md)                    |
| Netzgrafik       | `/netz?day=&region=`                                      | ÖBB GTFS (static, per day type: Mon–Fri, Sat, Sun; per Bundesland, Tirol + DELFI)                      | [netzgrafik.md](netzgrafik.md)                        |
| VzG-Grafik       | `/vzg`, `/vzg/101-01?t=2`, `/vzg/101-01/map`, `/vzg/netz` | OpenStreetMap (static, Geofabrik extract, ODbL), ÖBB GTFS (trains per day)                             | [vzg.md](vzg.md)                                      |
| Add to calendar  | journey details                                           | the journey shown                                                                                      | [calendar.md](calendar.md)                            |
| Raw API view     | `{}` button / `d`                                         | the app's own HAFAS requests                                                                           | [raw-api.md](raw-api.md)                              |

## Data sources

- **ÖBB HAFAS** (`fahrplan.oebb.at/bin/mgate.exe`) — the unofficial JSON API behind ÖBB Scotty. Everything _live_ (realtime delays, platforms, routing, positions, disruptions). The browser talks to it through the same-origin proxy `/api/mgate` (Caddy in the container, Vite in dev); the request/response handling is in `packages/hafas`. Identical requests are cached in the browser for 30 s.
- **ÖBB open data GTFS** ([data.oebb.at](https://data.oebb.at/de/datensaetze~soll-fahrplan-gtfs~), CC BY 4.0) — the planned timetable of the timetable year. Everything _static_ (station index, train index, Bildfahrplan, Netzgrafik) is built from it in CI (`vp run stations:build`, `trains:build`, `netz:build`), committed as TOML and refreshed weekly by a pull request. Coverage: ÖBB-Personenverkehr, CAT, Montafonerbahn — **not** WESTbahn, GKB, Raaberbahn etc.
- **ÖBB-Infrastruktur open data** ([data.oebb.at](https://data.oebb.at/de/datensaetze~datenbereitstellung_delegierte_verordnung_eu_2024-490~), CC BY 3.0 AT) — actual times of all passenger trains at their first and last point in Austria (`vp run trains:punctuality`), and the stations' access, facilities and minimum change times (`vp run stations:infra`). Downloaded by hand, see [data-flow.md](data-flow.md#öbb-infrastruktur-data).
- **OpenStreetMap** ([Geofabrik](https://download.geofabrik.de/europe/austria.html) Austria extract, ODbL) — railway lines, tracks, speed limits, km positions, signals for the VzG-Grafik (`vp run vzg:extract`, `vzg:build`; manual for now). Also the map tiles (OpenFreeMap, OSM, OpenRailwayMap), loaded live.
- **Mapterhorn** ([mapterhorn.com](https://mapterhorn.com/attribution); in Austria BEV, geoland.at and Länder terrain models, CC BY 4.0) — terrain for the VzG elevation profiles (`vp run vzg:elevation`, after `vzg:build`; manual, tiles cached in `.cache/mapterhorn`).
- **Wikidata** (CC0) — ids of the VzG lines, from the OSM relations' `wikidata` tag (no query at build time); the Bildfahrplan sheets' railway lines come from the VzG data.

Timetable formats offered by Austrian open-data portals (DINO, GTFS, NeTEx) compared: [timetable-formats.md](timetable-formats.md). Planning features (vehicle workings, track occupancy, running-time calculation, interval map, statistics, path search) — what each does and what is left: [planning-features.md](planning-features.md). Further ideas from planning practice and which to build next (energy and speed caps, generated blocks, possessions, conflict list): [planning-ideas.md](planning-ideas.md). UI components (plan to adopt shadcn-vue for controls, menus and dialogs): [ui-components.md](ui-components.md). Planning tools used by experts in the DACH region (FBS, TPS, Viriato, RailSys …): [expert-tools.md](expert-tools.md).

How every committed TOML file is built from which GTFS files, OSM keys/tags and HAFAS lookups (Mermaid diagram): [data-flow.md](data-flow.md).

Licences and fetch dates of all sources: [README → Data & licences](../README.md#data--licences).

Times: HAFAS returns local times (`HHMMSS`, optionally with a day offset) plus a UTC offset; zugx keeps them as ISO strings with offset (`2026-11-13T12:24:00+01:00`), always in Europe/Vienna.
