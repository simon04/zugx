/**
 * Routing data for the Buchfahrplan (data/routing.toml): per line its stations (km, UIC number,
 * position) and the junctions with other lines, small enough to load whole in the browser and
 * route a train's stops over the network before loading the line files it runs on.
 */
import { decodePolyline } from "./geo.ts";
import type { VzgLine } from "./types.ts";

export interface RoutingLine {
  id: string;
  ref?: string;
  name?: string;
  /** track gauge in mm, if not standard gauge (1435) */
  gauge?: string;
  /** not of the national numbering (private railways, trams, U-Bahn): only if no other way */
  minor?: boolean;
  /** stations, halts and stops of the first track: [km, lat, lon, UIC (if known)] */
  stations: [number, number, number, string?][];
  /** other lines meeting this one: [km here, other line, km there] */
  junctions: [number, string, number][];
  /** permitted speeds of the first track (the higher direction): [km from, km to, km/h] */
  speeds?: [number, number, number][];
}

export interface Routing {
  created: string;
  lines: RoutingLine[];
}

const round = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;

/** position of the station-like point nearest a km (first track) */
function posAt(l: VzgLine, km: number): [number, number] | undefined {
  let best: { pos: [number, number]; d: number } | undefined;
  for (const p of l.tracks[0]?.points ?? []) {
    const d = Math.abs(p.km - km);
    if (p.pos && (!best || d < best.d)) best = { pos: p.pos, d };
  }
  return best && best.d < 0.5 ? best.pos : undefined;
}
const distKm = (a: [number, number], b: [number, number]) =>
  Math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 111.2 * Math.cos((a[0] * Math.PI) / 180));

/** the first track's two ends: [km, position] (from the map geometry and its km posts) */
function ends(l: VzgLine): [number, [number, number]][] {
  const tr = l.tracks[0];
  const segs = tr?.geo?.segments ?? [];
  const posts = tr?.geo?.posts ?? [];
  if (!tr || !segs.length || !posts.length) return [];
  const a = decodePolyline(segs[0]!.line)[0];
  const b = decodePolyline(segs.at(-1)!.line).at(-1);
  if (!a || !b) return [];
  const low = posts.reduce((m, p) => (p[0] < m[0] ? p : m));
  const aLow = distKm(a, [low[1], low[2]]) <= distKm(b, [low[1], low[2]]);
  return [
    [tr.kmFrom, aLow ? a : b],
    [tr.kmTo, aLow ? b : a],
  ];
}

/**
 * junctions where a line ends next to another line's station without sharing it (101 05 begins
 * west of Innsbruck Hbf, which only 302 02 has): line end within 1.5 km of the station
 */
function endJunctions(lines: VzgLine[]): Map<string, [number, string, number][]> {
  const out = new Map<string, [number, string, number][]>();
  const add = (id: string, j: [number, string, number]) => out.set(id, [...(out.get(id) ?? []), j]);
  for (const l of lines) {
    if (l.gauge && l.gauge !== "1435") continue;
    for (const [km, pos] of ends(l))
      for (const o of lines) {
        if (o === l || (o.gauge && o.gauge !== "1435")) continue;
        let best: { km: number; d: number } | undefined;
        for (const p of o.tracks[0]?.points ?? []) {
          if ((p.kind !== "station" && p.kind !== "halt") || !p.pos) continue;
          const d = distKm(pos, p.pos);
          if (d < 1.5 && (!best || d < best.d)) best = { km: p.km, d };
        }
        if (!best) continue;
        add(l.id, [round(km, 3), o.id, round(best.km, 3)]);
        add(o.id, [round(best.km, 3), l.id, round(km, 3)]);
      }
  }
  return out;
}

export function routingData(lines: VzgLine[], national: (l: VzgLine) => boolean): RoutingLine[] {
  const byId = new Map(lines.map((l) => [l.id, l]));
  const extra = endJunctions(lines);
  return lines.flatMap((l) => {
    const seen = new Set<string>();
    const stations: RoutingLine["stations"] = [];
    for (const p of l.tracks[0]?.points ?? []) {
      if (!["station", "halt", "stop"].includes(p.kind) || !p.pos) continue;
      const key = p.uic ?? p.label ?? `${p.km}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const st: RoutingLine["stations"][number] = [
        round(p.km, 3),
        round(p.pos[0], 5),
        round(p.pos[1], 5),
      ];
      if (p.uic) st.push(p.uic);
      stations.push(st);
    }
    if (!stations.length) return [];
    // only junctions where both lines really are at the same place (connections are matched by
    // station name, and a name can repeat far apart)
    const junctions: RoutingLine["junctions"] = (l.connections ?? []).flatMap((c) =>
      c.lines.flatMap((o) => {
        const here = posAt(l, c.km);
        const other = byId.get(o.id);
        const there = other && posAt(other, o.km);
        return here && there && distKm(here, there) < 1.5
          ? [[round(c.km, 3), o.id, round(o.km, 3)] as [number, string, number]]
          : [];
      }),
    );
    // line ends next to another line: unless the lines already meet there
    for (const j of extra.get(l.id) ?? [])
      if (!junctions.some((x) => x[1] === j[1] && Math.abs(x[0] - j[0]) < 2)) junctions.push(j);
    // permitted speeds of the first track, the higher direction
    const speeds: [number, number, number][] = [];
    for (const [a, b, up, down] of l.tracks[0]?.speeds ?? []) {
      const vs = [up, down].filter((v): v is number => typeof v === "number");
      if (!vs.length) continue;
      const v = Math.max(...vs);
      const last = speeds.at(-1);
      if (last && last[2] === v && Math.abs(a - last[1]) < 0.05) last[1] = b;
      else speeds.push([a, b, v]);
    }
    return [
      {
        id: l.id,
        ...(l.ref ? { ref: l.ref } : {}),
        ...(l.name ? { name: l.name } : {}),
        ...(l.gauge && l.gauge !== "1435" ? { gauge: l.gauge } : {}),
        ...(national(l) ? {} : { minor: true }),
        stations,
        junctions,
        ...(speeds.length
          ? {
              speeds: speeds.map(
                ([a, b, v]) => [round(a, 3), round(b, 3), v] as [number, number, number],
              ),
            }
          : {}),
      },
    ];
  });
}
