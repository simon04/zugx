// A train's route over the VzG lines (data/routing.toml): its stops matched to the lines' stations
// (UIC number, else within 400 m), between consecutive stops the fastest way (at the permitted
// speeds) along the lines and over their junctions. Stops outside the data (abroad) break the route
// into separate chains, as does a way the train could not run in its timetable time (Salzburg –
// Kufstein through Germany, not the Giselabahn).
import type { RoutingLine } from "@zugx/vzg/routing";

export interface StopRef {
  id: string;
  lat?: number;
  lon?: number;
  /** planned arrival / departure (epoch ms), to rule out ways too long for the timetable */
  arr?: number;
  dep?: number;
}
export interface Leg {
  line: string;
  /** km on the line where the train enters / leaves it */
  from: number;
  to: number;
}
export interface Chain {
  legs: Leg[];
  /** the chain's stops: index in the train's stop list, leg, km on that leg's line */
  stops: { i: number; leg: number; km: number }[];
}

type Cand = { line: string; km: number };
const MATCH_KM = 0.4;
const CHANGE = 0.5; // minutes, cost of a line change (prefer staying on a line)
const V_UNKNOWN = 100; // km/h where a line has no permitted speed, for the cost
const V_MAX = 250; // km/h: no train is faster (the lower bound of the running time)

function distKm(a: [number, number], b: [number, number]) {
  const dy = (a[0] - b[0]) * 111.2;
  const dx = (a[1] - b[1]) * 111.2 * Math.cos((a[0] * Math.PI) / 180);
  return Math.hypot(dx, dy);
}

/** the lines (and km) a stop lies on */
export function candidates(lines: RoutingLine[], s: StopRef): Cand[] {
  const out: Cand[] = [];
  for (const l of lines) {
    let best: { km: number; d: number } | undefined;
    for (const [km, lat, lon, uic] of l.stations) {
      const d =
        uic === s.id
          ? 0
          : s.lat !== undefined && s.lon !== undefined
            ? distKm([lat, lon], [s.lat, s.lon])
            : Infinity;
      if (d < MATCH_KM && (!best || d < best.d)) best = { km, d };
    }
    if (best) out.push({ line: l.id, km: best.km });
  }
  return out;
}

/** position of the station nearest a km on a line */
function posAt(l: RoutingLine | undefined, km: number): [number, number] | undefined {
  let best: { pos: [number, number]; d: number } | undefined;
  for (const [k, lat, lon] of l?.stations ?? []) {
    const d = Math.abs(k - km);
    if (!best || d < best.d) best = { pos: [lat, lon], d };
  }
  return best?.pos;
}

/** running time (minutes) from km a to b of a line at its permitted speeds */
function minutes(l: RoutingLine | undefined, a: number, b: number, vDefault: number): number {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  let t = 0;
  let covered = 0;
  for (const [x, y, v] of l?.speeds ?? []) {
    const d = Math.min(hi, y) - Math.max(lo, x);
    if (d <= 0) continue;
    t += (d / Math.min(v, V_MAX)) * 60;
    covered += d;
  }
  return t + (Math.max(0, hi - lo - covered) / vDefault) * 60;
}

export interface Way {
  legs: Leg[];
  km: number;
  /** the shortest possible running time (minutes): at the permitted speeds, unknown ones V_MAX */
  minMinutes: number;
}

/** fastest way from any of `from` to any of `to` (Dijkstra over the junctions), as legs */
export function path(
  byId: Map<string, RoutingLine>,
  from: Cand[],
  to: Cand[],
  maxKm: number,
): Way | undefined {
  type Node = {
    line: string;
    km: number;
    /** minutes at the permitted speeds (unknown: V_UNKNOWN), plus line changes */
    cost: number;
    dist: number;
    fast: number;
    prev?: Node;
    target?: boolean;
  };
  const open: Node[] = from.map((c) => ({ ...c, cost: 0, dist: 0, fast: 0 }));
  const done = new Set<string>();
  // along a line: the km difference and the running time, but never less than as the crow flies
  // (km glitches in the data, e.g. a station with another section's km, must not make shortcuts)
  const along = (n: Node, line: string, b: number) => {
    const l = byId.get(line);
    const pa = posAt(l, n.km);
    const pb = posAt(l, b);
    const crow = pa && pb ? distKm(pa, pb) : 0;
    const floor = (crow / V_MAX) * 60;
    return {
      cost: n.cost + Math.max(minutes(l, n.km, b, V_UNKNOWN), floor),
      dist: n.dist + Math.max(Math.abs(b - n.km), crow),
      fast: n.fast + Math.max(minutes(l, n.km, b, V_MAX), floor),
    };
  };
  const targets = new Map<string, number[]>();
  for (const c of to) targets.set(c.line, [...(targets.get(c.line) ?? []), c.km]);
  while (open.length) {
    open.sort((a, b) => a.cost - b.cost);
    const n = open.shift()!;
    if (n.dist > maxKm) continue;
    if (n.target) {
      // back to the start: one leg per line
      const nodes: Node[] = [];
      for (let x: Node | undefined = n; x; x = x.prev) nodes.unshift(x);
      const legs: Leg[] = [];
      for (let i = 0; i + 1 < nodes.length; i++) {
        const a = nodes[i]!;
        const b = nodes[i + 1]!;
        if (a.line === b.line && a.km !== b.km) legs.push({ line: a.line, from: a.km, to: b.km });
      }
      if (!legs.length) legs.push({ line: n.line, from: n.km, to: n.km });
      return { legs, km: n.dist, minMinutes: n.fast };
    }
    const key = `${n.line}@${n.km}`;
    if (done.has(key)) continue;
    done.add(key);
    for (const km of targets.get(n.line) ?? [])
      open.push({ line: n.line, km, ...along(n, n.line, km), prev: n, target: true });
    for (const [kmHere, other, kmThere] of byId.get(n.line)?.junctions ?? []) {
      if (!byId.has(other)) continue;
      const via: Node = { line: n.line, km: kmHere, ...along(n, n.line, kmHere), prev: n };
      open.push({ ...via, line: other, km: kmThere, cost: via.cost + CHANGE, prev: via });
    }
  }
  return undefined;
}

/** the train's stops → chains of legs over the lines */
export function routeStops(lines: RoutingLine[], stops: StopRef[]): Chain[] {
  // the national lines first, then the other standard-gauge ones: narrow-gauge lines, trams and
  // U-Bahn meeting a main line twice are no shortcuts (only between stops with no other way, e.g.
  // a Pinzgauer Lokalbahn train)
  const tiers = [
    lines.filter((l) => !l.gauge && !l.minor),
    lines.filter((l) => !l.gauge),
    lines,
  ].map((ls) => new Map(ls.map((l) => [l.id, l])));
  // a way the train can run in its time (2 minutes' slack for rounded times and data gaps)
  const way = (ca: Cand[], cb: Cand[], max: number, time: number) => {
    for (const t of tiers) {
      const w = path(
        t,
        ca.filter((x) => t.has(x.line)),
        cb.filter((x) => t.has(x.line)),
        max,
      );
      if (w && w.minMinutes <= time + 2) return w.legs;
    }
    return undefined;
  };
  const cands = stops.map((s) => candidates(lines, s));
  const chains: Chain[] = [];
  let cur: Chain | undefined;
  for (let i = 0; i + 1 < stops.length; i++) {
    const a = stops[i]!;
    const b = stops[i + 1]!;
    const crow =
      a.lat !== undefined && b.lat !== undefined ? distKm([a.lat, a.lon!], [b.lat, b.lon!]) : 50;
    const max = crow * 3 + 30;
    const leave = a.dep ?? a.arr;
    const reach = b.arr ?? b.dep;
    const time = leave !== undefined && reach !== undefined ? (reach - leave) / 60000 : Infinity;
    const ca = cands[i]!;
    const cb = cands[i + 1]!;
    const legs = ca.length && cb.length ? way(ca, cb, max, time) : undefined;
    if (!legs) {
      cur = undefined;
      continue;
    }
    if (!cur) {
      cur = { legs: [], stops: [{ i, leg: 0, km: legs[0]!.from }] };
      chains.push(cur);
    }
    for (const l of legs) {
      const last = cur.legs.at(-1);
      // the same line on in the same direction: one leg
      if (
        last &&
        last.line === l.line &&
        Math.abs(last.to - l.from) < 1e-6 &&
        Math.sign(last.to - last.from) * Math.sign(l.to - l.from) >= 0
      )
        last.to = l.to;
      else cur.legs.push({ ...l });
    }
    cur.stops.push({ i: i + 1, leg: cur.legs.length - 1, km: legs.at(-1)!.to });
  }
  return chains;
}
