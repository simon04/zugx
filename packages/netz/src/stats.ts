/**
 * Timetable statistics: per train its length, running time and running days, per station the
 * trains stopping there; the web app sums them up per line, operator and category for a day or the
 * whole timetable year (stats-<year>.toml).
 */
import { haversineKm, type Shape, type Station, type Trip } from "./gtfs.ts";
import {
  regionLookup,
  regionSplitter,
  type RegionArea,
  type RegionSplit,
} from "./stats-regions.ts";

/** [category, number, length in 0.1 km, running time in minutes, calendar index] */
export type StatsTrain = [cat: string, nr: string, km10: number, min: number, cal: number];
/**
 * [station id, name, …the train rows stopping there]: sorted row indexes, delta-encoded (first
 * index, then the differences)
 */
export type StatsStation = [id: string, name: string, ...rows: number[]];

export interface StatsFile {
  /** first day of the calendars (day 0) */
  begin: string;
  end: string;
  /** running days, base64 bitsets (MSB first, bit i = day begin + i) */
  calendars: string[];
  trains: StatsTrain[];
  stations: StatsStation[];
  /** the federal states (regions, provinces …) the region file splits the trains by: [code, name] */
  regions?: [code: string, name: string][];
  /** attribution of the timetable data */
  source?: string;
}

/**
 * region-stats-<year>.toml: the statistics per federal state, loaded only when one is chosen. Its
 * rows are those of the StatsFile, states as indexes of its `regions` (−1: abroad).
 */
export interface StatsRegions {
  /** per train: its state if it stays in one, else [state, 0.1 km, minutes, state, …] */
  trains: RegionSplit[];
  /** per station */
  stations: number[];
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

/** train numbers in numeric order (as localeCompare with these options, without a collator each) */
const byNumber = new Intl.Collator("en", { numeric: true }).compare;

/**
 * The statistics of a timetable year: trips with the same train, length, running time and stops
 * are merged (their days united).
 */
export function buildStats(
  trips: Trip[],
  days: Map<string, Set<number>>,
  stations: Map<string, Station>,
  period: { begin: string; end: string },
  encode: (days: Iterable<number>, n: number) => string,
  stationName: (id: string) => string,
  shapes?: Map<string, Shape>,
  areas: RegionArea[] = [],
): { stats: StatsFile; regions?: StatsRegions } {
  const at = regionLookup(areas);
  const split = regionSplitter(stations, shapes, at);
  const n = Temporal.PlainDate.from(period.begin).until(period.end).days + 1;
  const rows = new Map<
    string,
    { row: [string, string, number, number]; stops: string[]; days: Set<number>; trip: Trip }
  >();
  for (const t of trips) {
    const ds = days.get(t.service);
    if (!ds?.size) continue;
    const km10 = Math.round(tripKm(t, stations, shapes) * 10);
    const min = Math.round(tripMinutes(t));
    const stops = t.stops.filter((s) => !s.pass).map((s) => s.st);
    const k = `${t.cat}|${t.nr}|${km10}|${min}|${stops.join(",")}`;
    let e = rows.get(k);
    if (!e) rows.set(k, (e = { row: [t.cat, t.nr, km10, min], stops, days: new Set(), trip: t }));
    for (const d of ds) e.days.add(d);
  }
  const calendars: string[] = [];
  const calIdx = new Map<string, number>();
  const cal = (ds: Iterable<number>) => {
    const c = encode(ds, n);
    let i = calIdx.get(c);
    if (i === undefined) calIdx.set(c, (i = calendars.push(c) - 1));
    return i;
  };
  const list = [...rows.values()].sort(
    (a, b) =>
      a.row[0].localeCompare(b.row[0]) ||
      byNumber(a.row[1], b.row[1]) ||
      a.row[2] - b.row[2] ||
      a.row[3] - b.row[3],
  );
  const out: StatsTrain[] = list.map(({ row, days: ds }) => [...row, cal(ds)]);
  const stopping = new Map<string, number[]>();
  list.forEach(({ stops }, i) => {
    for (const st of stops) {
      let a = stopping.get(st);
      if (!a) stopping.set(st, (a = []));
      a.push(i);
    }
  });
  const st: StatsStation[] = [...stopping].map(([id, idx]) => [
    id,
    stationName(id),
    ...idx.map((x, k) => x - (idx[k - 1] ?? 0)),
  ]);
  st.sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
  const stats: StatsFile = { ...period, calendars, trains: out, stations: st };
  if (!areas.length) return { stats };
  return {
    stats: { ...stats, regions: areas.map((a) => [a.code, a.name]) },
    regions: {
      trains: list.map(({ row, trip }) => split(trip, row[2], row[3])),
      stations: st.map(([id]) => {
        const s = stations.get(id);
        return s ? at(s.lat, s.lon) : -1;
      }),
    },
  };
}

/** the train rows of a station (undoes the delta encoding of {@link StatsStation}) */
export function stationRows(s: StatsStation): number[] {
  const out: number[] = [];
  let x = 0;
  for (let k = 2; k < s.length; k++) out.push((x += s[k] as number));
  return out;
}
