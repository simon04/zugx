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

/**
 * a train's workings in the per-train files: 1 = continues as, -1 = comes from; the other train,
 * the station, the arrival there and the departure of the next train (minutes of the service
 * day), the days (index into `calendars`, days of the arriving train), 1 = matched at the terminus
 */
export type WorkingRow = [
  kind: 1 | -1,
  train: string,
  station: string,
  arr: number,
  dep: number,
  days: number,
  inferred: 0 | 1,
];

/** workings-<year>/<nn>.toml: the trains whose number ends in nn */
export interface WorkingsFile {
  begin: string;
  calendars: string[];
  trains: Record<string, WorkingRow[]>;
}

/** the per-train files, keyed by bucket (last two digits of the number, as the runs files) */
export function workingsFiles(
  links: Working[],
  begin: string,
  n: number,
  stationName: (id: string) => string,
  encode: (days: Iterable<number>, n: number) => string,
  bucket: (nr: string) => string,
): Map<string, WorkingsFile> {
  // one row per train, other train, station and times: the days of all trip pairs merged (a
  // train has several trips over the year, one per period)
  const rows = new Map<string, { b: string; key: string; row: WorkingRow; days: Set<number> }>();
  const add = (t: Trip, kind: 1 | -1, other: Trip, w: Working) => {
    const key = `${t.cat} ${t.nr}`;
    const st = stationName(last(w.from).st);
    const arr = Math.round(last(w.from).arr);
    const dep = Math.round(first(w.to).dep);
    const row: WorkingRow = [kind, `${other.cat} ${other.nr}`, st, arr, dep, 0, w.inferred ? 1 : 0];
    const k = `${key}|${JSON.stringify(row)}`;
    let e = rows.get(k);
    if (!e) rows.set(k, (e = { b: bucket(t.nr), key, row, days: new Set() }));
    for (const d of w.days) e.days.add(d);
  };
  for (const w of links) {
    add(w.from, 1, w.to, w);
    add(w.to, -1, w.from, w);
  }
  const files = new Map<string, WorkingsFile & { calIdx: Map<string, number> }>();
  for (const { b, key, row, days } of rows.values()) {
    let f = files.get(b);
    if (!f) files.set(b, (f = { begin, calendars: [], trains: {}, calIdx: new Map() }));
    const cal = encode(days, n);
    let ci = f.calIdx.get(cal);
    if (ci === undefined) f.calIdx.set(cal, (ci = f.calendars.push(cal) - 1));
    (f.trains[key] ??= []).push([row[0], row[1], row[2], row[3], row[4], ci, row[6]]);
  }
  const out = new Map<string, WorkingsFile>();
  for (const [b, { calIdx: _, ...f }] of [...files].sort(([a], [c]) => a.localeCompare(c))) {
    for (const r of Object.values(f.trains)) r.sort((x, y) => x[0] - y[0] || x[3] - y[3]);
    out.set(b, {
      ...f,
      trains: Object.fromEntries(Object.entries(f.trains).sort(([x], [y]) => x.localeCompare(y))),
    });
  }
  return out;
}
