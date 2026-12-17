// Vehicle workings (Umläufe): which trip the train set of a trip works next. From the GTFS
// block_id where the feed has one (trips of a block in time order), else matched at the terminus:
// a trip ending at a station and one of the same category starting there in the opposite
// direction (its second stop is the arriving trip's last-but-one) within a turnaround time, on
// the same day, first in first out. See docs/planning-features.md.
import type { Trip } from "./gtfs.ts";

export interface Working {
  from: Trip;
  to: Trip;
  /** day indexes (from the period's begin) of the arriving trip on which the link holds */
  days: Set<number>;
  /** matched at the terminus (no block_id) */
  inferred: boolean;
}

export interface WorkingOptions {
  /** minimum and maximum turnaround time, minutes */
  minTurn?: number;
  maxTurn?: number;
}

const last = (t: Trip) => t.stops.at(-1)!;
const first = (t: Trip) => t.stops[0]!;

/**
 * the workings between the trips (each with its running days `days.get(trip.service)`); only
 * links where the next trip starts at the station the previous one ends, on the same service day
 */
export function workings(
  trips: Trip[],
  days: Map<string, Set<number>>,
  opts: WorkingOptions = {},
): Working[] {
  const minTurn = opts.minTurn ?? 4;
  const maxTurn = opts.maxTurn ?? 60;
  const links = new Map<string, Working>();
  const link = (a: Trip, b: Trip, d: number, inferred: boolean) => {
    const k = `${a.id}>${b.id}`;
    let w = links.get(k);
    if (!w) links.set(k, (w = { from: a, to: b, days: new Set(), inferred }));
    w.days.add(d);
  };
  /** trip id → days on which its successor is known (from the block) */
  const taken = new Map<string, Set<number>>();
  const mark = (m: Map<string, Set<number>>, t: Trip, d: number) => {
    let s = m.get(t.id);
    if (!s) m.set(t.id, (s = new Set()));
    s.add(d);
  };
  const startTaken = new Map<string, Set<number>>();

  // 1. blocks: per block and day the trips in time order
  const blocks = new Map<string, Trip[]>();
  for (const t of trips) {
    if (!t.block) continue;
    let b = blocks.get(t.block);
    if (!b) blocks.set(t.block, (b = []));
    b.push(t);
  }
  for (const b of blocks.values()) {
    if (b.length < 2) continue;
    const perDay = new Map<number, Trip[]>();
    for (const t of b)
      for (const d of days.get(t.service) ?? []) {
        let l = perDay.get(d);
        if (!l) perDay.set(d, (l = []));
        l.push(t);
      }
    for (const [d, l] of perDay) {
      l.sort((x, y) => first(x).dep - first(y).dep);
      for (let k = 1; k < l.length; k++) {
        const a = l[k - 1]!;
        const c = l[k]!;
        if (last(a).st !== first(c).st || first(c).dep < last(a).arr) continue;
        link(a, c, d, false);
        mark(taken, a, d);
        mark(startTaken, c, d);
      }
    }
  }

  // 2. the rest: matched at the terminus, per station and day, first in first out
  type Ev = { t: Trip; d: number; at: number };
  const arrivals = new Map<string, Ev[]>();
  const departures = new Map<string, Ev[]>();
  const push = (m: Map<string, Ev[]>, st: string, e: Ev) => {
    let l = m.get(st);
    if (!l) m.set(st, (l = []));
    l.push(e);
  };
  for (const t of trips) {
    if (t.stops.length < 2) continue;
    for (const d of days.get(t.service) ?? []) {
      if (!taken.get(t.id)?.has(d)) push(arrivals, last(t).st, { t, d, at: last(t).arr });
      if (!startTaken.get(t.id)?.has(d)) push(departures, first(t).st, { t, d, at: first(t).dep });
    }
  }
  for (const [st, deps] of departures) {
    const arrs = arrivals.get(st);
    if (!arrs) continue;
    const byKey = (e: Ev) => `${e.d}|${e.t.cat}`;
    const waiting = new Map<string, Ev[]>();
    for (const a of arrs) {
      const k = byKey(a);
      let l = waiting.get(k);
      if (!l) waiting.set(k, (l = []));
      l.push(a);
    }
    for (const l of waiting.values()) l.sort((x, y) => x.at - y.at);
    deps.sort((x, y) => x.at - y.at);
    for (const dep of deps) {
      const l = waiting.get(byKey(dep));
      if (!l) continue;
      const back = dep.t.stops[1]!.st;
      const k = l.findIndex(
        (a) =>
          a.t !== dep.t &&
          dep.at - a.at >= minTurn &&
          dep.at - a.at <= maxTurn &&
          a.t.stops.at(-2)!.st === back,
      );
      if (k < 0) continue;
      const [a] = l.splice(k, 1);
      link(a!.t, dep.t, dep.d, true);
    }
  }
  return [...links.values()];
}
