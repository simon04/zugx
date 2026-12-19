// The stations with a departure plan, for links: their ids only (virtual:departure-ids, listed at
// build time), not the per-country maps of departure file loaders (departure-files.ts) that loading
// one needs.
import ids from "virtual:departure-ids";
import { countryOfPath, usable } from "./country.ts";

/** HAFAS ids of the stations with a departure plan, of the countries whose data may be shown */
export const posterStations = new Set(
  Object.entries(ids)
    .filter(([dir]) => usable(countryOfPath(dir)))
    .flatMap(([, list]) => list),
);
