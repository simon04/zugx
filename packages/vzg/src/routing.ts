/**
 * Routing data for the Buchfahrplan (data/routing.toml): per line its stations (km, UIC number,
 * position) and the junctions with other lines, small enough to load whole in the browser and
 * route a train's stops over the network before loading the line files it runs on.
 */
import type { VzgLine } from "./types.ts";

export interface RoutingLine {
  id: string;
  ref?: string;
  name?: string;
  /** stations and halts of the first track: [km, lat, lon, UIC (if known)] */
  stations: [number, number, number, string?][];
  /** other lines meeting this one: [km here, other line, km there] */
  junctions: [number, string, number][];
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

export function routingData(lines: VzgLine[]): RoutingLine[] {
  const byId = new Map(lines.map((l) => [l.id, l]));
  return lines.flatMap((l) => {
    const seen = new Set<string>();
    const stations: RoutingLine["stations"] = [];
    for (const p of l.tracks[0]?.points ?? []) {
      if ((p.kind !== "station" && p.kind !== "halt") || !p.pos) continue;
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
    return [
      {
        id: l.id,
        ...(l.ref ? { ref: l.ref } : {}),
        ...(l.name ? { name: l.name } : {}),
        stations,
        junctions,
      },
    ];
  });
}
