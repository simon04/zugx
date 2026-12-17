/**
 * Timetable statistics: per train its length, running time and running days, per station its
 * scheduled stops; the web app sums them up per line, operator and category for a day or the
 * whole timetable year (stats-<year>.toml).
 */
import { haversineKm, type Shape, type Station, type Trip } from "./gtfs.ts";

/** [category, number, length in 0.1 km, running time in minutes, calendar index] */
export type StatsTrain = [cat: string, nr: string, km10: number, min: number, cal: number];
/** [station id, name, calendar index, stops, calendar index, stops, …] */
export type StatsStation = [id: string, name: string, ...calStops: number[]];

export interface StatsFile {
  /** first day of the calendars (day 0) */
  begin: string;
  end: string;
  /** running days, base64 bitsets (MSB first, bit i = day begin + i) */
  calendars: string[];
  trains: StatsTrain[];
  stations: StatsStation[];
}

/** Track length of a trip in km: shape_dist_traveled, else its shape, else the stations' beeline. */
export function tripKm(
  trip: Trip,
  stations: Map<string, Station>,
  shapes?: Map<string, Shape>,
): number {
  const a = trip.stops[0];
  const b = trip.stops.at(-1);
  if (!a || !b) return 0;
  if (Number.isFinite(a.dist) && Number.isFinite(b.dist) && b.dist > a.dist)
    return (b.dist - a.dist) / 1000;
  const sh = trip.shape ? shapes?.get(trip.shape) : undefined;
  if (sh && sh.lat.length > 1) {
    const n = sh.lat.length;
    if (Number.isFinite(sh.dist[n - 1]) && sh.dist[n - 1]! > 0) return sh.dist[n - 1]! / 1000;
    let km = 0;
    for (let i = 1; i < n; i++)
      km += haversineKm(
        { lat: sh.lat[i - 1]!, lon: sh.lon[i - 1]! },
        { lat: sh.lat[i]!, lon: sh.lon[i]! },
      );
    return km;
  }
  let km = 0;
  for (let i = 1; i < trip.stops.length; i++) {
    const p = stations.get(trip.stops[i - 1]!.st);
    const q = stations.get(trip.stops[i]!.st);
    if (p && q) km += haversineKm(p, q);
  }
  return km;
}

/** Running time in minutes: first departure to last arrival. */
export function tripMinutes(trip: Trip): number {
  const a = trip.stops[0];
  const b = trip.stops.at(-1);
  if (!a || !b) return 0;
  const dep = Number.isFinite(a.dep) ? a.dep : a.arr;
  const arr = Number.isFinite(b.arr) ? b.arr : b.dep;
  return Number.isFinite(dep) && Number.isFinite(arr) && arr > dep ? arr - dep : 0;
}

/**
 * The statistics of a timetable year: trips with the same train, length and running time are
 * merged (their days united), stops counted per station and calendar.
 */
export function buildStats(
  trips: Trip[],
  days: Map<string, Set<number>>,
  stations: Map<string, Station>,
  period: { begin: string; end: string },
  encode: (days: Iterable<number>, n: number) => string,
  stationName: (id: string) => string,
  shapes?: Map<string, Shape>,
): StatsFile {
  const n = Temporal.PlainDate.from(period.begin).until(period.end).days + 1;
  const rows = new Map<string, { row: [string, string, number, number]; days: Set<number> }>();
  // per station, per service: stops (several trips of a service may stop)
  const stops = new Map<string, Map<string, number>>();
  for (const t of trips) {
    const ds = days.get(t.service);
    if (!ds?.size) continue;
    const km10 = Math.round(tripKm(t, stations, shapes) * 10);
    const min = Math.round(tripMinutes(t));
    const k = `${t.cat}|${t.nr}|${km10}|${min}`;
    let e = rows.get(k);
    if (!e) rows.set(k, (e = { row: [t.cat, t.nr, km10, min], days: new Set() }));
    for (const d of ds) e.days.add(d);
    for (const s of t.stops) {
      if (s.pass) continue;
      let m = stops.get(s.st);
      if (!m) stops.set(s.st, (m = new Map()));
      m.set(t.service, (m.get(t.service) ?? 0) + 1);
    }
  }
  const calendars: string[] = [];
  const calIdx = new Map<string, number>();
  const cal = (ds: Iterable<number>) => {
    const c = encode(ds, n);
    let i = calIdx.get(c);
    if (i === undefined) calIdx.set(c, (i = calendars.push(c) - 1));
    return i;
  };
  const out: StatsTrain[] = [...rows.values()]
    .map(({ row, days: ds }) => [row[0], row[1], row[2], row[3], cal(ds)] as StatsTrain)
    .sort(
      (a, b) =>
        a[0].localeCompare(b[0]) ||
        a[1].localeCompare(b[1], "en", { numeric: true }) ||
        a[2] - b[2] ||
        a[3] - b[3],
    );
  const st: StatsStation[] = [];
  for (const [id, per] of stops) {
    // services with the same days → one calendar
    const byCal = new Map<number, number>();
    for (const [svc, c] of per) {
      const ds = days.get(svc)!;
      const i = cal(ds);
      byCal.set(i, (byCal.get(i) ?? 0) + c);
    }
    st.push([id, stationName(id), ...[...byCal].sort(([a], [b]) => a - b).flat()]);
  }
  st.sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
  return { ...period, calendars, trains: out, stations: st };
}
