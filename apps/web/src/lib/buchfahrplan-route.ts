// A train's route over the VzG lines (data/routing.toml): its stops matched to the lines' stations
// (UIC number, else within 400 m), between consecutive stops the shortest way along the lines and
// over their junctions. Stops outside the data (abroad) break the route into separate chains.
import type { RoutingLine } from "@zugx/vzg/routing";

export interface StopRef {
  id: string;
  lat?: number;
  lon?: number;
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
const CHANGE = 0.3; // km-equivalent cost of a line change (prefer staying on a line)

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

/** shortest way from any of `from` to any of `to` (Dijkstra over the junctions), as legs */
export function path(
  byId: Map<string, RoutingLine>,
  from: Cand[],
  to: Cand[],
  maxKm: number,
): Leg[] | undefined {
  type Node = { line: string; km: number; cost: number; prev?: Node; target?: boolean };
  const open: Node[] = from.map((c) => ({ ...c, cost: 0 }));
  const done = new Set<string>();
  // along a line: the km difference, but never less than as the crow flies (km glitches in the
  // data, e.g. a station with another section's km, must not make shortcuts)
  const along = (line: string, a: number, b: number) => {
    const l = byId.get(line);
    const pa = posAt(l, a);
    const pb = posAt(l, b);
    return Math.max(Math.abs(b - a), pa && pb ? distKm(pa, pb) : 0);
  };
  const targets = new Map<string, number[]>();
  for (const c of to) targets.set(c.line, [...(targets.get(c.line) ?? []), c.km]);
  while (open.length) {
    open.sort((a, b) => a.cost - b.cost);
    const n = open.shift()!;
    if (n.cost > maxKm) return undefined;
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
      return legs;
    }
    const key = `${n.line}@${n.km}`;
    if (done.has(key)) continue;
    done.add(key);
    for (const km of targets.get(n.line) ?? [])
      open.push({
        line: n.line,
        km,
        cost: n.cost + along(n.line, n.km, km),
        prev: n,
        target: true,
      });
    for (const [kmHere, other, kmThere] of byId.get(n.line)?.junctions ?? []) {
      if (!byId.has(other)) continue;
      const via = { line: n.line, km: kmHere, cost: n.cost + along(n.line, n.km, kmHere), prev: n };
      open.push({ line: other, km: kmThere, cost: via.cost + CHANGE, prev: via });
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
  const way = (ca: Cand[], cb: Cand[], max: number) => {
    for (const t of tiers) {
      const legs = path(
        t,
        ca.filter((x) => t.has(x.line)),
        cb.filter((x) => t.has(x.line)),
        max,
      );
      if (legs) return legs;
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
    const ca = cands[i]!;
    const cb = cands[i + 1]!;
    const legs = ca.length && cb.length ? way(ca, cb, max) : undefined;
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
