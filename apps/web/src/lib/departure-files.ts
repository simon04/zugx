// The departure plans per station (packages/trains/data[/<country>]/departures/<id>.toml,
// departures:build), loaded only when opened. The ids come from virtual:departure-ids; the loaders
// from one map chunk per country (virtual:departure-files), loaded only for the countries that have
// the station.
import maps from "virtual:departure-files";
import ids from "virtual:departure-ids";
import { countryOfPath, usable } from "./country.ts";

/**
 * a station's departure plans, of the countries whose data may be shown: [path of the plan file
 * ("/data/si/departures/<id>.toml"), loader], ordered by path
 */
export async function departurePlans<T>(
  sid: string,
): Promise<[path: string, load: () => Promise<{ default: T }>][]> {
  const dirs = Object.entries(ids)
    .filter(([dir, list]) => usable(countryOfPath(dir)) && list.includes(sid))
    .map(([dir]) => `${dir}departures/`)
    .sort();
  return Promise.all(
    dirs.map(async (dir) => {
      const map = (await maps[dir.slice(0, -"departures/".length)]!()).default;
      return [`${dir}${sid}.toml`, map[sid] as () => Promise<{ default: T }>] as const;
    }),
  ) as Promise<[string, () => Promise<{ default: T }>][]>;
}
