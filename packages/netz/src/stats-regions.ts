/**
 * The timetable statistics per federal state (or region, province …): which part of each train's
 * length and running time lies in which state, for the filter of /stats. Along the train's route
 * (GTFS shape) where the feed has one, else straight between its stops.
 */
import { haversineKm, type Shape, type Station, type Trip } from "./gtfs.ts";
import { inRings } from "./regions.ts";

export interface RegionArea {
  code: string;
  name: string;
  rings: [number, number][][];
}

/** the index of the state a place is in, −1 abroad; looked up once per cell of about 500 m */
export function regionLookup(areas: RegionArea[]): (lat: number, lon: number) => number {
  const boxes = areas.map((a) => {
    const box = [90, -90, 180, -180] as [number, number, number, number];
    for (const r of a.rings)
      for (const [lat, lon] of r) {
        box[0] = Math.min(box[0], lat);
        box[1] = Math.max(box[1], lat);
        box[2] = Math.min(box[2], lon);
        box[3] = Math.max(box[3], lon);
      }
    return box;
  });
  // the smallest first: Lower Austria's border has no hole for Vienna, Brandenburg's for Berlin
  const size = (k: number) => (boxes[k]![1] - boxes[k]![0]) * (boxes[k]![3] - boxes[k]![2]);
  const order = areas.map((_, k) => k).sort((a, b) => size(a) - size(b));
  const cells = new Map<number, number>();
  return (lat, lon) => {
    const key = Math.round((lat + 90) * 200) * 100_000 + Math.round((lon + 180) * 200);
    let i = cells.get(key);
    if (i === undefined) {
      i =
        order.find((k) => {
          const [s, n, w, e] = boxes[k]!;
          return lat >= s && lat <= n && lon >= w && lon <= e && inRings(areas[k]!.rings, lat, lon);
        }) ?? -1;
      cells.set(key, i);
    }
    return i;
  };
}

/** state index → share of a stretch (0..1); what is abroad is missing */
type Shares = Map<number, number>;

/** how a path is shared among the states, by length; sampled every km at most */
function sharesOf(
  path: { lat: number; lon: number }[],
  at: (lat: number, lon: number) => number,
): { km: number; shares: Shares } {
  const shares: Shares = new Map();
  let total = 0;
  for (let k = 1; k < path.length; k++) {
    const [a, b] = [path[k - 1]!, path[k]!];
    const km = haversineKm(a, b);
    if (!km) continue;
    total += km;
    const n = Math.ceil(km);
    for (let s = 0; s < n; s++) {
      const f = (s + 0.5) / n;
      const r = at(a.lat + f * (b.lat - a.lat), a.lon + f * (b.lon - a.lon));
      if (r >= 0) shares.set(r, (shares.get(r) ?? 0) + km / n);
    }
  }
  for (const [r, km] of shares) shares.set(r, km / total);
  return { km: total, shares };
}

/** the vertex of the shape at each stop: by its distance, else the nearest one within 1 km */
function stopVertices(trip: Trip, shape: Shape, stations: Map<string, Station>): number[] {
  const n = shape.lat.length;
  let from = 0;
  return trip.stops.map((s) => {
    if (Number.isFinite(s.dist) && Number.isFinite(shape.dist[n - 1])) {
      while (from < n - 1 && shape.dist[from]! < s.dist) from++;
      return from;
    }
    const st = stations.get(s.st);
    if (!st) return -1;
    let [at, best] = [-1, 1];
    for (let i = from; i < n; i++) {
      const d = haversineKm(st, { lat: shape.lat[i]!, lon: shape.lon[i]! });
      if (d < best) [at, best] = [i, d];
      // past the stop: a route coming by again later isn't meant
      else if (at >= 0 && d > 5) break;
    }
    if (at >= 0) from = at;
    return at;
  });
}

/** per train: its state if it stays in one, else [state, 0.1 km, minutes, state, …] */
export type RegionSplit = number | number[];

/**
 * splits trips among the states: `km10` and `min` are the train's whole length (0.1 km) and running
 * time, shared out per stretch between two stops; standing time counts where the train stands
 */
export function regionSplitter(
  stations: Map<string, Station>,
  shapes: Map<string, Shape> | undefined,
  at: (lat: number, lon: number) => number,
): (trip: Trip, km10: number, min: number) => RegionSplit {
  const cache = new Map<string, { km: number; shares: Shares }[]>();
  const stretches = (trip: Trip) => {
    const key = `${trip.shape ?? ""}|${trip.stops.map((s) => s.st).join(",")}`;
    let out = cache.get(key);
    if (out) return out;
    const shape = trip.shape ? shapes?.get(trip.shape) : undefined;
    const idx = shape && shape.lat.length > 1 ? stopVertices(trip, shape, stations) : [];
    out = trip.stops.slice(1).map((s, k) => {
      const [i, j] = [idx[k] ?? -1, idx[k + 1] ?? -1];
      if (i >= 0 && j > i)
        return sharesOf(
          Array.from({ length: j - i + 1 }, (_, v) => ({
            lat: shape!.lat[i + v]!,
            lon: shape!.lon[i + v]!,
          })),
          at,
        );
      const [a, b] = [stations.get(trip.stops[k]!.st), stations.get(s.st)];
      return a && b ? sharesOf([a, b], at) : { km: 0, shares: new Map() };
    });
    cache.set(key, out);
    return out;
  };
  return (trip, km10, min) => {
    const parts = stretches(trip);
    const sumKm = parts.reduce((x, p) => x + p.km, 0);
    const km = new Map<number, number>();
    const time = new Map<number, number>();
    const add = (m: Map<number, number>, r: number, v: number) => m.set(r, (m.get(r) ?? 0) + v);
    parts.forEach((p, k) => {
      const [a, b] = [trip.stops[k]!, trip.stops[k + 1]!];
      const run = Math.max(0, b.arr - (Number.isFinite(a.dep) ? a.dep : a.arr)) || 0;
      for (const [r, share] of p.shares) {
        add(km, r, sumKm ? (share * p.km) / sumKm : 0);
        add(time, r, share * run);
      }
      const st = stations.get(a.st);
      const stand = k && st ? a.dep - a.arr : 0;
      if (st && stand > 0) {
        const r = at(st.lat, st.lon);
        if (r >= 0) add(time, r, stand);
      }
    });
    const list = [...km].sort((x, y) => x[0] - y[0]);
    if (list.length === 1 && list[0]![1] > 0.999) return list[0]![0];
    return list.flatMap(([r, share]) => {
      const row = [r, Math.round(share * km10), Math.min(min, Math.round(time.get(r) ?? 0))];
      return row[1] || row[2] ? row : [];
    });
  };
}
