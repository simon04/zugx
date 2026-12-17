// Path search (planning panel "Trasse"): an extra train between two stations of the sheet, at
// the earliest departure from which its blocking times don't conflict with the existing trains.
// On single track it may wait at a station for an opposite train (crossing); conflicts with
// trains of its own direction (following too close) move the departure instead. A sketch only:
// minimum running times from the sheet (permitted speed per station pair, minRun) with starting
// and braking of the category's typical vehicle (@zugx/vzg/dynamics), plus a running-time
// supplement. See docs/planning-features.md.
import type { Corridor, CorridorTrain } from "@zugx/netz";
import { vehicleFor } from "@zugx/vzg/dynamics";
import { BLOCK_DEFAULTS, blockingTimes, type BlockBox, type BlockParams } from "./bf-capacity.ts";
import { singleTrack, type TrackRuns } from "./bf-plan.ts";

export interface PathRequest {
  /** station indexes of the sheet: start and end (direction from their order) */
  from: number;
  to: number;
  cat: string;
  /** earliest departure, minutes after midnight */
  dep: number;
  /** stop at every station of the sheet, else only at start and end */
  allStops: boolean;
  /** minutes at intermediate stops */
  dwell: number;
  /** running-time supplement, % of the minimum */
  supplement: number;
  /** search the departure up to this many minutes later */
  maxShift: number;
  /** wait at most this long at one station for a crossing */
  maxWait: number;
}

export const PATH_DEFAULTS = { dwell: 1, supplement: 7, maxShift: 120, maxWait: 20 };

export interface PathContext {
  corridor: Pick<Corridor, "stations" | "minRun" | "blocks" | "tracks">;
  /**
   * blocking times of the existing trains (from trainBlocks; where there's no signal data the
   * stations are the block boundaries — coarse, but no conflict goes unseen)
   */
  boxes: BlockBox[];
  /** block boundaries per direction (blockBounds of the shown section) */
  bounds: Record<1 | -1, number[]>;
  /** stations and passing loops: opposite trains there cross on separate tracks */
  crossingKm: number[];
  /** may two trains of one direction share a block (overtaking at a station) */
  overtake?: (a: BlockBox, b: BlockBox) => boolean;
  params?: BlockParams;
}

export interface PathResult {
  train: CorridorTrain;
  /** minutes after the requested departure */
  shift: number;
  /** crossing stops: station index, minutes waited */
  waits: [number, number][];
  boxes: BlockBox[];
  /** minutes from departure to arrival */
  runTime: number;
}

/** minimum running time (minutes, at permitted speed) between neighbouring stations k, k + dir */
export function pairRun(
  c: Pick<Corridor, "stations" | "minRun">,
  cat: string,
  k: number,
  dir: 1 | -1,
): number {
  const lo = Math.min(k, k + dir);
  const side = dir === 1 ? 0 : 1;
  const km = Math.abs((c.stations[k + dir]?.km ?? 0) - (c.stations[k]?.km ?? 0));
  const of = (x: string) => c.minRun?.[x]?.[lo]?.[side] ?? undefined;
  const own = of(cat);
  if (own != null && own > 0) return own;
  // another category with the closest top speed, else 80 % of the top speed
  const vmax = vehicleFor(cat).vmax;
  const other = Object.keys(c.minRun ?? {})
    .filter((x) => (of(x) ?? 0) > 0)
    .sort((a, b) => Math.abs(vehicleFor(a).vmax - vmax) - Math.abs(vehicleFor(b).vmax - vmax))[0];
  if (other) return Math.max(of(other)!, (km / vmax) * 60);
  return (km / (vmax * 0.8)) * 60;
}

/** running time of one station pair, with starting / braking where the train stops */
export function segmentTime(
  base: number,
  km: number,
  cat: string,
  startStop: boolean,
  endStop: boolean,
) {
  const veh = vehicleFor(cat);
  const L = km * 1000;
  if (L <= 0 || base <= 0) return base;
  const v = L / (base * 60);
  const up = startStop ? (v * v) / (2 * veh.a0) : 0;
  const down = endStop ? (v * v) / (2 * veh.brake) : 0;
  // too short to reach the speed: accelerate and brake right away
  if (L < up + down)
    return Math.sqrt(2 * L * ((startStop ? 1 / veh.a0 : 0) + (endStop ? 1 / veh.brake : 0))) / 60;
  return (L / v + (startStop ? v / (2 * veh.a0) : 0) + (endStop ? v / (2 * veh.brake) : 0)) / 60;
}

/** the extra train departing at `dep`, waiting `waits` minutes at the given stations */
export function buildTrain(
  c: PathContext["corridor"],
  r: PathRequest,
  dep: number,
  waits: Map<number, number>,
): CorridorTrain {
  const dir: 1 | -1 = r.to > r.from ? 1 : -1;
  const stops = (i: number) => i === r.from || i === r.to || r.allStops || waits.has(i);
  const f = 1 + r.supplement / 100;
  const pts: CorridorTrain["pts"] = [[r.from, null, dep]];
  let t = dep;
  for (let k = r.from; k !== r.to; k += dir) {
    const n = k + dir;
    const km = Math.abs(c.stations[n]!.km - c.stations[k]!.km);
    t += segmentTime(pairRun(c, r.cat, k, dir), km, r.cat, stops(k), stops(n)) * f;
    if (n === r.to) pts.push([n, t, null]);
    else if (stops(n)) {
      const d = t + Math.max(r.allStops ? r.dwell : 0, 0) + (waits.get(n) ?? 0);
      pts.push([n, t, Math.max(d, t + 0.5)]);
      t = Math.max(d, t + 0.5);
    } else pts.push([n, t, t]);
  }
  return {
    cat: r.cat,
    nr: "",
    dir,
    origin: c.stations[r.from]?.name ?? "",
    headsign: c.stations[r.to]?.name ?? "",
    pts,
    days: "",
  };
}

interface Conflict {
  box: BlockBox;
  /** with a train of the opposite direction on single track */
  opposite: boolean;
}

/** time (minutes) at which the train's head is at `x` km, undefined outside its run */
export function timeAt(t: CorridorTrain, km: number[], x: number): number | undefined {
  const pts = t.pts.filter(([i]) => km[i] !== undefined);
  for (let q = 1; q < pts.length; q++) {
    const [i, , d] = pts[q - 1]!;
    const [j, a] = pts[q]!;
    const k0 = km[i]!;
    const k1 = km[j]!;
    const t0 = d ?? pts[q - 1]![1];
    const t1 = a ?? pts[q]![2];
    if (t0 === null || t1 === null || k0 === k1) continue;
    const f = (x - k0) / (k1 - k0);
    if (f >= -1e-9 && f <= 1 + 1e-9) return t0 + f * (t1 - t0);
  }
  return undefined;
}

/**
 * When a train runs on the stretch [a, b] (between stations, outside their limits): from its
 * head entering to leaving, undefined if it doesn't run there.
 */
function onStretch(
  t: CorridorTrain,
  km: number[],
  a: number,
  b: number,
): [number, number] | undefined {
  const ta = timeAt(t, km, a);
  const tb = timeAt(t, km, b);
  if (ta === undefined || tb === undefined) return undefined;
  return ta < tb ? [ta, tb] : [tb, ta];
}

/**
 * The candidate's conflicts with the existing trains: in the same block with a train of its
 * direction (as markConflicts), and on single track between two stations at the same time as an
 * opposite train (outside the stations' limits, where they could cross).
 */
export function conflictsOf(cand: BlockBox[], ctx: PathContext, tolerance: number): Conflict[] {
  const out: Conflict[] = [];
  const tracks: TrackRuns = ctx.corridor.tracks ?? [];
  const km = ctx.corridor.stations.map((st) => st.km);
  const places = [...new Set(ctx.crossingKm)].sort((x, y) => x - y);
  const p = ctx.params ?? BLOCK_DEFAULTS;
  const seen = new Set<string>();
  for (const x of cand) {
    for (const y of ctx.boxes) {
      if ((y.res ?? "") !== (x.res ?? "")) continue;
      if (y.dir === x.dir) {
        if (y.end - x.start <= tolerance || x.end - y.start <= tolerance) continue;
        if (y.block === x.block && !ctx.overtake?.(y, x)) out.push({ box: x, opposite: false });
        continue;
      }
      if (!tracks.length || y.res) continue;
      const a = Math.max(x.from, y.from);
      const b = Math.min(x.to, y.to);
      if (b - a < 0.05) continue;
      // the stretches between neighbouring crossing places within the overlap
      for (let k = 0; k + 1 < places.length; k++) {
        const s0 = Math.max(a, places[k]! + 1);
        const s1 = Math.min(b, places[k + 1]! - 1);
        if (s1 - s0 < 0.05 || !singleTrack(tracks, s0, s1)) continue;
        const key = `${y.t.cat}${y.t.nr}|${k}`;
        if (seen.has(key)) continue;
        const u = onStretch(x.t, km, s0, s1);
        const v = onStretch(y.t, km, s0, s1);
        if (!u || !v) continue;
        if (Math.min(u[1], v[1]) - Math.max(u[0], v[0]) + p.setup + p.release > tolerance) {
          seen.add(key);
          out.push({ box: { ...x, from: s0, to: s1 }, opposite: true });
        }
      }
    }
  }
  return out;
}

/**
 * The first conflict-free path at or after the requested departure (minute steps), or undefined
 * if there's none within `maxShift`.
 */
export function findPath(ctx: PathContext, r: PathRequest): PathResult | undefined {
  const c = ctx.corridor;
  const p = ctx.params ?? BLOCK_DEFAULTS;
  const km = c.stations.map((st) => st.km);
  const dir: 1 | -1 = r.to > r.from ? 1 : -1;
  if (r.from === r.to || !c.stations[r.from] || !c.stations[r.to]) return undefined;
  // the station before a conflict (travel order): where the train waits for the crossing
  const stationBefore = (b: BlockBox) => {
    const entry = dir === 1 ? b.from : b.to;
    let best = r.from;
    for (let k = r.from; k !== r.to; k += dir) if ((entry - km[k]!) * dir >= -0.05) best = k;
    return best;
  };
  // only the existing trains in the section and time the search can reach
  const [lo, hi] = [Math.min(km[r.from]!, km[r.to]!), Math.max(km[r.from]!, km[r.to]!)];
  const est = buildTrain(c, r, r.dep, new Map()).pts.at(-1)![1]! - r.dep;
  const until = r.dep + r.maxShift + est + r.maxWait * Math.abs(r.to - r.from) + 30;
  const near = {
    ...ctx,
    boxes: ctx.boxes.filter(
      (b) => b.to > lo - 2 && b.from < hi + 2 && b.end > r.dep - 30 && b.start < until,
    ),
  };
  for (let shift = 0; shift <= r.maxShift; shift++) {
    const waits = new Map<number, number>();
    for (let guard = 0; guard < 500; guard++) {
      const train = buildTrain(c, r, r.dep + shift, waits);
      const boxes = blockingTimes(train, km, ctx.bounds[dir], p);
      const conflicts = conflictsOf(boxes, near, p.tolerance);
      if (!conflicts.length) {
        const last = train.pts.at(-1)![1]!;
        return {
          train,
          shift,
          waits: [...waits].sort((a, b) => (a[0] - b[0]) * dir),
          boxes,
          runTime: last - (r.dep + shift),
        };
      }
      // the first conflict along the way decides
      const first = conflicts.reduce((a, b) =>
        (dir === 1 ? b.box.from < a.box.from : b.box.to > a.box.to) ? b : a,
      );
      const k = stationBefore(first.box);
      if (!first.opposite || k === r.from) break; // move the departure
      const w = (waits.get(k) ?? 0) + 1;
      if (w > r.maxWait) break;
      waits.set(k, w);
    }
  }
  return undefined;
}
