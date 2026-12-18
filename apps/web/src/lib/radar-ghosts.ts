// Cancelled trains on the radar ("ghosts"): HAFAS JourneyGeoPos leaves cancelled trains out, so
// the long-distance trains that should be in view by the timetable (the routing data of the
// timetable journey search, public/route) are compared with the live ones; a missing train is
// looked up (JourneyMatch, JourneyDetails) and shown at its planned position only if HAFAS reports
// its stops there cancelled. Long-distance trains calling in Austria only: they are cancelled more
// often, are few enough to check one by one, and the ÖBB data reports on them.
import type { Trip } from "@zugx/hafas";
import { isLongDistance } from "@zugx/trains";
import { loadBase, loadDay } from "./timetable-routing.ts";

interface PlannedStop {
  /** HAFAS station id, if known */
  id?: string;
  name: string;
  lat: number;
  lon: number;
  /** minutes since midnight of the service day */
  arr: number;
  dep: number;
}
export interface PlannedTrip {
  /** "IC 756" */
  name: string;
  cat: string;
  nr: string;
  stops: PlannedStop[];
}
export interface PlannedPosition {
  trip: PlannedTrip;
  lat: number;
  lon: number;
  /** the stops before and after the position (the same while standing) */
  prev: number;
  next: number;
}

const days = new Map<string, Promise<PlannedTrip[]>>();

/** the day's long-distance trips with their stop times and positions (cached per day) */
export function plannedTrips(day: string): Promise<PlannedTrip[]> {
  let p = days.get(day);
  if (!p) {
    p = (async () => {
      const b = await loadBase();
      const tt = await loadDay(b.m, day);
      if (!tt) return [];
      const stopCache = new Map<number, Omit<PlannedStop, "arr" | "dep"> | null>();
      const stopOf = (id: number) => {
        let s = stopCache.get(id);
        if (s === undefined) {
          const st = b.stops.findStopById(id);
          const parent = st?.parent !== undefined ? b.stops.findStopById(st.parent) : undefined;
          const x = parent ?? st;
          const hafas = x?.sourceStopId ? b.hafasOf.get(x.sourceStopId) : undefined;
          s =
            x && x.lat !== undefined && x.lon !== undefined
              ? { ...(hafas ? { id: hafas } : {}), name: x.name, lat: x.lat, lon: x.lon }
              : null;
          stopCache.set(id, s);
        }
        return s;
      };
      const out: PlannedTrip[] = [];
      for (let id = 0; ; id++) {
        const route = tt.getRoute(id);
        if (!route) break;
        const info = tt.getServiceRouteInfo(route);
        const [cat = "", ...rest] = info.name.split(" ");
        if (!isLongDistance({ cat }) || !rest.length) continue;
        const n = route.getNbStops();
        for (let trip = 0; trip < route.getNbTrips(); trip++) {
          const stops: PlannedStop[] = [];
          for (let i = 0; i < n; i++) {
            const s = stopOf(route.stopId(i));
            if (s)
              stops.push({
                ...s,
                arr: route.arrivalAt(i, trip),
                dep: route.departureFrom(i, trip),
              });
          }
          // trains calling in Austria (UIC 81…): what the ÖBB data reports on
          if (stops.length >= 2 && stops.some((s) => s.id?.startsWith("81")))
            out.push({ name: info.name, cat, nr: rest.join(" "), stops });
        }
      }
      return out;
    })();
    days.set(day, p);
  }
  return p;
}

/** where the trip is at `min` (minutes since midnight) by the timetable, if under way */
export function plannedPosition(trip: PlannedTrip, min: number): PlannedPosition | undefined {
  const s = trip.stops;
  if (min < s[0]!.dep || min > s.at(-1)!.arr) return undefined;
  for (let i = 0; i < s.length; i++) {
    const a = s[i]!;
    if (min >= a.arr && min <= a.dep) return { trip, lat: a.lat, lon: a.lon, prev: i, next: i };
    const b = s[i + 1];
    if (b && min > a.dep && min < b.arr) {
      const f = (min - a.dep) / (b.arr - a.dep);
      return {
        trip,
        lat: a.lat + (b.lat - a.lat) * f,
        lon: a.lon + (b.lon - a.lon) * f,
        prev: i,
        next: i + 1,
      };
    }
  }
  return undefined;
}

export interface Bbox {
  north: number;
  south: number;
  west: number;
  east: number;
}

/** the planned long-distance trains in the box at `min`, not among the live ones ("IC 351") */
export function missingTrains(
  trips: PlannedTrip[],
  min: number,
  box: Bbox,
  live: Set<string>,
): PlannedPosition[] {
  const seen = new Set<string>();
  const out: PlannedPosition[] = [];
  for (const trip of trips) {
    if (live.has(`${trip.cat} ${trip.nr}`) || seen.has(trip.name)) continue;
    const p = plannedPosition(trip, min);
    if (!p || p.lat > box.north || p.lat < box.south || p.lon < box.west || p.lon > box.east)
      continue;
    seen.add(trip.name);
    out.push(p);
  }
  return out;
}

const nameKey = (n: string) =>
  n
    .toLowerCase()
    .replace(/hauptbahnhof/g, "hbf")
    .replace(/\bbahnhof\b|\([^)]*\)/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Is the train cancelled where it should be now? Cancelled as a whole (every stop), or in the HAFAS
 * train run the departure from the stop before the planned position or the arrival at the one
 * after it is cancelled (standing at a stop: that stop). Stops matched by id, else by name.
 */
export function cancelledAt(trip: Trip, pos: PlannedPosition): boolean {
  const st = trip.stopovers;
  if (st.length && st.every((s) => s.cancelled)) return true;
  const find = (i: number) => {
    const p = pos.trip.stops[i]!;
    return (
      (p.id ? st.find((s) => s.stop.id === p.id) : undefined) ??
      st.find((s) => nameKey(s.stop.name) === nameKey(p.name))
    );
  };
  const a = find(pos.prev);
  const b = find(pos.next);
  if (pos.prev === pos.next) return !!a?.cancelled;
  return !!(a?.dep?.cancelled || b?.arr?.cancelled);
}

/** a train looked up: its journey id, cancelled at the position `at` (stop indices) or not */
export interface GhostCheck {
  t: number;
  jid?: string;
  cancelled: boolean;
  at: string;
}
/** how long a lookup holds: a cancelled train rarely runs again, a running one may be cancelled */
export const CHECK_TTL = { cancelled: 10 * 60_000, running: 5 * 60_000 };
export const isFresh = (c: GhostCheck, now: number) =>
  now - c.t < (c.cancelled ? CHECK_TTL.cancelled : CHECK_TTL.running);

/** the lookups still valid at `now` */
export const freshChecks = (checks: Record<string, GhostCheck>, now: number) =>
  Object.fromEntries(Object.entries(checks).filter(([, c]) => isFresh(c, now)));
