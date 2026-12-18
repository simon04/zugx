// The departure plans per station (packages/trains/data[/<country>]/departures/<id>.toml,
// departures:build), loaded only when opened. One glob for every page: its map of ~15,000 files
// (~1.8 MB) is then one shared chunk instead of a copy in each page's.
import { usableFiles } from "./country.ts";

const files = usableFiles(
  import.meta.glob<{ default: unknown }>("../../../../packages/trains/data/**/departures/*.toml"),
);

/** the departure plan files (path → loader), of the countries whose data may be shown */
export const departureFiles = <T>() => files as Record<string, () => Promise<{ default: T }>>;

/** HAFAS ids of the stations with a departure plan */
export const posterStations = new Set(Object.keys(files).map((p) => /([^/]+)\.toml$/.exec(p)?.[1]));
