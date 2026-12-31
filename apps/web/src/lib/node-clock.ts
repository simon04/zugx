// Knotenuhr (/station/<id>/clock): the trains of a station on the face of a clock, one turn = one
// hour: which trains stand there together, i.e. where one can change. A train is an arc from its
// arrival to its departure.
import { linesAtNode, nodeVerdict, type NodeVerdict, type Stop } from "./bf-plan.ts";
import type { Departures } from "./departure-plan.ts";

export interface ClockTrain {
  cat: string;
  nr: string;
  /** "S 1", else the category */
  line: string;
  /** minutes of the service day; null: starts (arr) or ends (dep) here */
  arr: number | null;
  dep: number | null;
  /** destination; of a train ending here its origin */
  other: string;
  platform: string;
  /** how many trains of the day (regular pattern), else 1 */
  n: number;
}

/** a line, direction and minute counts as regular from this many trains a day */
export const REGULAR = 3;

const mod60 = (m: number) => ((m % 60) + 60) % 60;
/** the minute a train is sorted by: its departure, else its arrival */
export const minuteOf = (t: ClockTrain) => t.dep ?? t.arr!;
export const hourOf = (t: ClockTrain) => Math.floor(minuteOf(t) / 60);

/** the day's trains, by departure */
export function clockTrains(
  d: Pick<Departures, "deps" | "arrs">,
  runs: (days: number) => boolean,
  lineOf: (cat: string, nr: string) => string | undefined,
): ClockTrain[] {
  const out: ClockTrain[] = [];
  for (const [min, cat, nr, other, , di, platform, dwell] of d.deps)
    if (runs(di))
      out.push({
        ...{ cat, nr, other, platform, n: 1, line: lineOf(cat, nr) ?? cat },
        arr: dwell === undefined ? null : min - dwell,
        dep: min,
      });
  for (const [min, cat, nr, other, di, platform] of d.arrs ?? [])
    if (runs(di))
      out.push({
        ...{ cat, nr, other, platform, n: 1, line: lineOf(cat, nr) ?? cat },
        arr: min,
        dep: null,
      });
  return out.sort((a, b) => minuteOf(a) - minuteOf(b));
}

/**
 * the regular pattern: trains of the same line and direction at the same minute (and as long at
 * the platform) in at least `min` hours, as one with their number; minutes within the hour
 */
export function regularTrains(trains: ClockTrain[], min = REGULAR): ClockTrain[] {
  const groups = Map.groupBy(trains, (t) =>
    [
      t.line,
      t.other,
      t.dep === null ? "" : mod60(t.dep),
      t.arr === null ? "" : (t.dep ?? t.arr) - t.arr,
      mod60(minuteOf(t)),
    ].join("|"),
  );
  return [...groups.values()]
    .filter((g) => g.length >= min)
    .map((g) => {
      const t = g[0]!;
      const shift = mod60(minuteOf(t)) - minuteOf(t);
      const at = (m: number | null) => (m === null ? null : m + shift);
      return { ...t, arr: at(t.arr), dep: at(t.dep), n: g.length };
    })
    .sort((a, b) => minuteOf(a) - minuteOf(b));
}

/**
 * a lane (0 = outermost) per train so that arcs don't touch, round the clock; short stops outside.
 * A train standing an hour or more goes all the way round.
 */
export function lanes(trains: ClockTrain[]): number[] {
  const length = (t: ClockTrain) =>
    t.arr === null || t.dep === null ? 0 : Math.min(59, t.dep - t.arr);
  const order = trains.map((_, i) => i).sort((a, b) => length(trains[a]!) - length(trains[b]!));
  const taken: boolean[][] = [];
  const out: number[] = [];
  for (const i of order) {
    const t = trains[i]!;
    const len = length(t);
    // the minutes it needs, with one free on each side
    const need = Array.from({ length: Math.min(60, len + 2) }, (_, k) =>
      Math.floor(mod60(minuteOf(t) - len + k)),
    );
    let lane = 0;
    while (need.some((m) => taken[lane]?.[m])) lane++;
    taken[lane] ??= [];
    for (const m of need) taken[lane]![m] = true;
    out[i] = lane;
  }
  return out;
}

/** the node check of the Bildfahrplan's planning panel for the day's trains */
export function clockVerdict(trains: ClockTrain[]): NodeVerdict {
  const stops = trains.map(
    (t) =>
      ({
        t: { cat: t.line, headsign: t.other, origin: t.other },
        a: t.arr,
        d: t.dep,
        ext: true,
      }) as unknown as Stop,
  );
  return nodeVerdict(linesAtNode([], -1, stops));
}
