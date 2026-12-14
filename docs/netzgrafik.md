# Netzgrafik (integrated interval timetable)

`/netz`

## Data

Built by `vp run netz:build` from the **ÖBB GTFS** for three **day types**, each from a reference day of the same regular week: Mon–Fri (Tue 2026-03-10), Saturday (2026-03-14), Sunday/holiday (2026-03-15) → `netz.toml`, `netz-saturday.toml`, `netz-sunday.toml` (+ matching NGE exports). Categories: long-distance and regional-express categories (RJX, RJ, ICE, EC, IC, D, IR, CJX, REX). Full description of the model and algorithm: [packages/netz/README.md](../packages/netz/README.md).

- **Nodes (Knoten)**: a curated list of ~45 hubs, junctions and border points.
- **Lines**: trips grouped by category and the sequence of nodes they serve; shorter runs that fit into a longer pattern are merged.
- **Takt detection**: for each line, departures at its best-served node between 06:00 and 20:00 are tested against 15/30/60/120-minute intervals (±3′); the smallest interval with ≥ 75 % of the expected slots filled wins, otherwise the line is "irregular" (–). A second regular family becomes its own line.
- **Minutes** at each node come from the most typical train of the line, so arrival + travel time = next arrival.
- **Symmetry**: deviation of a paired line's symmetry axis from the standard :00/:30.
- **Knotenzeiten**: per node, all arrival/departure minutes of the Takt lines (expanded over the hour); the knot is the minute (:00, :30, :15/:45) explaining most of them.

## Federal states (`?region=AT-7`)

The select next to the day types switches from all of Austria to one Bundesland (`data/regions/<code>/`, same files per day type). A regional Netzgrafik takes **all categories except night trains** (also R, S and foreign RB/RE) and only trains that stop at one of its nodes inside the state; trains leaving it run to the next node outside (Tirol: München, Salzburg, Brennero, Schwarzach-St. Veit).

- **Nodes**: curated for Tirol (`REGIONS` in `packages/netz/src/regions.ts`, after the hand-drawn "Schienenverkehr Nordtirol" plan); for the other states picked from the data: junctions, line ends, turning points (≥ 6 trips start or end), long-distance hubs (≥ 20 stops), and for every line leaving the state the next such station outside (≤ 60 km). Codes are the station's operating-point abbreviation from OSM (`I` Innsbruck Hbf, `Wt` Westbahnhof), else letters of the name (`GarP`).
- **Trains split into pieces** (feeds cut trains at borders and category changes: R 5403 Scharnitz – Innsbruck Westbf, S 5403 on to the Hbf) are joined by train number; the category is that of the piece with most stops in the state.
- **Tirol adds DELFI trains** (Germany's GTFS) where the ÖBB feed stops at the border: München – Garmisch-Partenkirchen – Scharnitz (Mittenwaldbahn) and Garmisch – Reutte – Pfronten-Steinach (Außerfernbahn). DELFI's trains come from the nearest whole week its feed covers (named in the source line) until both feeds share the reference week. Not in either feed: Stubaitalbahn (Fulpmes) and Zillertalbahn (Mayrhofen).
- **Tirol also has the Stubaitalbahn (Fulpmes) and the Zillertalbahn (Mayrhofen)**, from MVO's VVT feed.
- **Intermediate stops** between two nodes are counted per section (the NGE's circled numbers).
- **Layout for the export**: `packages/netz/layouts/<code>.toml` (node id = `[x, y]` in NGE pixels) keeps nodes where they were placed by hand; Tirol's follows the 2018 plan. To keep a layout arranged in the editor, export it from NGE and save it as `layouts/<code>.json` (nodes matched by code): the next build refreshes the times and keeps the positions. The page itself still places nodes geographically.

Rebuild just the Netzgrafiks (≈ 10 s): `vpx packages/netz/src/build.ts --netz-only` (`--regions=AT-7` for one state). Tirol needs Germany's database (`COUNTRY=de vp run db:build`); without it Tirol is built from the ÖBB feed alone, with a warning.

## How it is shown

- Day type switch (Mon–Fri / Sat / Sun/holiday, `?day=saturday|sunday`). An interval timetable is defined per day type, so arbitrary dates are not offered here (see the Bildfahrplan for that).

- Nodes are placed geographically; colour = knot type (red :00 Vollknoten, amber :30 Halbknoten, blue :15/:45, white none).
- Each line is a coloured section between consecutive nodes; width/dash = interval (30′ thick, 60′ normal, 120′ / irregular dashed). Parallel lines are offset.
- Minute labels near each end: `departure/arrival` at that node (departure dark, arrival grey), travel time in the middle — shown when a line is selected (or the graph is sparse).
- Click a node: its knot minutes, arrival/departure histogram over the hour, and lines. Click a line: interval, symmetry, trips, train numbers and the stop list per direction.
- **Download NGE JSON** exports the model of the selected day type for SBB's open-source [Netzgrafik-Editor](https://github.com/OpenRailAssociation/netzgrafik-editor-frontend) (import "Netzgrafik as JSON"). Stations are laid out schematically (near their geographic position, on a grid, connections horizontal or vertical) so the network is readable in the editor without manual work.
- **Netzgrafik-Editor ↗** opens the selected day type's network directly in the public editor: the JSON goes along in the link's `#netzgrafik=` fragment (deflate-raw, base64url), which never reaches a server.
