// The timetable's trains in the planning diagram: from the Bildfahrplan sheets (netz build, GTFS)
// whose stations lie on the planning profile's lines, every train running on the day with at least
// two of its stations matched to the profile's stations (UIC number = HAFAS id, else the name), as
// a path of [km, minute] points. A train on several sheets is taken from the one matching most.
import type { Corridor, CorridorIndexEntry, CorridorTrain } from "@zugx/netz";
import { stationKey } from "@zugx/vzg/connections";
import { daysBetween } from "./format.ts";
import type { PlanStation } from "./plan.ts";

export interface TimetablePath {
  /** category and number, e.g. "REX 1517" */
  name: string;
  cat: string;
  /** [km on the profile, minutes since midnight] */
  path: [number, number][];
}

/** the sheets through any of the lines */
export const sheetsOn = (index: Pick<CorridorIndexEntry, "id" | "lines">[], lines: string[]) =>
  index.filter((c) => c.lines?.some((l) => lines.includes(l.id))).map((c) => c.id);

function runsOn(t: CorridorTrain, day: number): boolean {
  if (!t.days) return true;
  if (day < 0) return false;
  const b = Uint8Array.from(atob(t.days), (ch) => ch.charCodeAt(0));
  return ((b[day >> 3] ?? 0) >> (7 - (day & 7))) % 2 === 1;
}

export function timetablePaths(
  sheets: Corridor[],
  stations: PlanStation[],
  date: string,
): TimetablePath[] {
  const byUic = new Map(stations.filter((s) => s.uic).map((s) => [s.uic!, s.km]));
  const byName = new Map(stations.map((s) => [stationKey(s.name), s.km]));
  const best = new Map<string, TimetablePath>();
  for (const c of sheets) {
    const kmOf = c.stations.map(
      (s) => (s.hafasId ? byUic.get(s.hafasId) : undefined) ?? byName.get(stationKey(s.name)),
    );
    if (kmOf.filter((k) => k !== undefined).length < 2) continue;
    const day = c.begin ? daysBetween(c.begin, date) : 0;
    for (const t of c.trains) {
      if (!runsOn(t, day)) continue;
      const path: [number, number][] = [];
      for (const [i, arr, dep] of t.pts) {
        const km = kmOf[i];
        if (km === undefined) continue;
        if (arr !== null) path.push([km, arr]);
        if (dep !== null && dep !== arr) path.push([km, dep]);
      }
      if (new Set(path.map(([k]) => k)).size < 2) continue;
      const name = `${t.cat} ${t.nr}`;
      const had = best.get(name);
      if (!had || had.path.length < path.length) best.set(name, { name, cat: t.cat, path });
    }
  }
  return [...best.values()];
}
