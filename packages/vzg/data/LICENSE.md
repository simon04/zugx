# Licence of the VzG data

The files in this directory (`*.toml`) are derived from OpenStreetMap data and are made available
under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

© OpenStreetMap contributors — https://www.openstreetmap.org/copyright

They are _not_ covered by the AGPL-3.0 of the zugx source code. Derived databases must again be
shared under the ODbL; works produced from them (e.g. rendered VzG-Grafiken) need the attribution
above.

Built by `crates/zugx/src/bin/vzg-extract.rs` (OSM PBF → `.cache/osm-rail.json`) and
`crates/zugx/src/bin/vzg-build.rs` (→ one file per ÖBB line number, e.g. `101-01.toml`).

## Elevation profiles (`elevation/*.toml`)

Built by `packages/vzg/scripts/elevation.ts` from the [Mapterhorn](https://mapterhorn.com/)
terrain tiles, sampled along the OSM track geometry above (so also a derived database under the
ODbL). The terrain in Austria comes from BEV (ALS-DGM), geoland.at and the Länder Burgenland,
Kärnten, Oberösterreich and Salzburg under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/);
elsewhere from Copernicus GLO-30 (© DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH
2014–2018 provided under COPERNICUS by the European Union and ESA). Full list of sources:
https://mapterhorn.com/attribution
