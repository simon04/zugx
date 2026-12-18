// Planning over a route (start, via points, end) instead of one VzG line: the stations are routed
// over the lines (lib/buchfahrplan-route.ts), the legs laid out as one strip (lib/buchfahrplan-
// sheet.ts) and turned into a virtual track whose km is the distance along the route. The rest of
// the planning view (speed profile, test trains, blocks, diagram) works on it unchanged.
// Speeds, signals and gradients are those of the direction of travel start → end; trains the
// other way use the same speeds and signals (gradients reversed).
import type { VzgTrack } from "@zugx/vzg";
import type { Sheet } from "./buchfahrplan-sheet.ts";

export interface RouteLeg {
  line: string;
  ref?: string;
  name?: string;
  from: number;
  to: number;
  /** km along the route where the leg starts / ends */
  s0: number;
  s1: number;
}

export interface RouteTrack extends VzgTrack {
  legs: RouteLeg[];
  /** gradient sections along the route [s, s, ‰] (direction start → end) */
  grades: [number, number, number][];
  /** every line of the route has a single track */
  single: boolean;
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** the route's sheet as a virtual track (km = distance along the route) */
export function routeTrack(sheet: Sheet): RouteTrack {
  const curves: [number, number, number][] = [];
  for (const L of sheet.legs) {
    const lo = Math.min(L.from, L.to);
    const hi = Math.max(L.from, L.to);
    const at = (km: number) => L.s0 + L.dir * (km - L.from);
    for (const [a, b, r] of L.track.curves) {
      if (b <= lo || a >= hi) continue;
      const sa = at(Math.max(a, lo));
      const sb = at(Math.min(b, hi));
      curves.push([r3(Math.min(sa, sb)), r3(Math.max(sa, sb)), r]);
    }
  }
  curves.sort((a, b) => a[0] - b[0]);
  const points = sheet.rows.flatMap((r): VzgTrack["points"] =>
    r.kind === "signal"
      ? [1, -1].map((dir) => ({
          km: r3(r.s),
          kind: "signal",
          label: r.label,
          signal: "main",
          dir: dir as 1 | -1,
        }))
      : [{ km: r3(r.s), kind: r.kind, label: r.label, ...(r.uic ? { uic: r.uic } : {}) }],
  );
  return {
    track: "1",
    kmFrom: 0,
    kmTo: r3(sheet.length),
    length: r3(sheet.length),
    speeds: sheet.speeds.map(([a, b, v]) => [r3(a), r3(b), v, v]),
    curves,
    points,
    grades: sheet.grades,
    legs: sheet.legs.map((L) => ({
      line: L.line.id,
      ref: L.line.ref,
      name: L.line.name,
      from: L.from,
      to: L.to,
      s0: L.s0,
      s1: L.s1,
    })),
    single: sheet.legs.every((L) => L.line.tracks.length < 2),
  };
}
