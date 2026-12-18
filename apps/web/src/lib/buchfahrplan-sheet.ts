// The Buchfahrplan sheet: a train's route (lib/buchfahrplan-route.ts) laid out as one continuous
// strip. `s` is the distance along the route (km from the sheet's top); every leg keeps its line's
// own km for the labels. Speeds, stations, main signals, bridges and tunnels of each leg are taken
// from the track in the direction of travel (Regelgleis 1 towards increasing km, 2 towards
// decreasing) and mapped to `s`.
import type { VzgElevation, VzgLine, VzgStructure, VzgTrack } from "@zugx/vzg";
import type { Chain } from "./buchfahrplan-route.ts";

export interface SheetLeg {
  line: VzgLine;
  track: VzgTrack;
  from: number;
  to: number;
  dir: 1 | -1;
  s0: number;
  s1: number;
}
export interface SheetRow {
  s: number;
  /** km on the leg's line */
  km: number;
  leg: number;
  label: string;
  kind: "station" | "halt" | "signal";
  /** UIC number of the station (OSM uic_ref), if known */
  uic?: string;
  /** the train stops here: index in its stop list */
  stop?: number;
}
export interface SheetChain {
  s0: number;
  s1: number;
  stops: { i: number; s: number }[];
}
export interface Sheet {
  legs: SheetLeg[];
  /** [sFrom, sTo, km/h, km/h]: permitted speed in the direction of travel (twice, see runProfile) */
  speeds: [number, number, number | null, number | null][];
  /** [sFrom, sTo, ‰]: gradient in the direction of travel (positive uphill), where known */
  grades: [number, number, number][];
  rows: SheetRow[];
  structures: (VzgStructure & { a: number; b: number })[];
  /** whole km of the lines */
  ticks: { s: number; km: number }[];
  chains: SheetChain[];
  length: number;
}

/** blank km between chains (where the route leaves the data, e.g. abroad) */
export const GAP = 3;

export function buildSheet(
  chains: Chain[],
  lines: Map<string, VzgLine>,
  names: string[],
  /** elevation profiles of the lines (scripts/elevation.ts), for the gradients */
  elevations: Map<string, VzgElevation> = new Map(),
): Sheet {
  const sheet: Sheet = {
    legs: [],
    speeds: [],
    grades: [],
    rows: [],
    structures: [],
    ticks: [],
    chains: [],
    length: 0,
  };
  let s = 0;
  for (const chain of chains) {
    const c0 = s;
    const legIdx: number[] = [];
    for (const leg of chain.legs) {
      const line = lines.get(leg.line);
      const dir = leg.to >= leg.from ? 1 : -1;
      const track = line?.tracks.find((t) => t.track === (dir > 0 ? "1" : "2")) ?? line?.tracks[0];
      legIdx.push(line && track ? sheet.legs.length : -1);
      if (!line || !track) continue;
      const len = Math.abs(leg.to - leg.from);
      const L: SheetLeg = { line, track, from: leg.from, to: leg.to, dir, s0: s, s1: s + len };
      const li = sheet.legs.length;
      sheet.legs.push(L);
      const lo = Math.min(leg.from, leg.to);
      const hi = Math.max(leg.from, leg.to);
      const at = (km: number) => s + dir * (km - leg.from);

      for (const [a, b, up, down] of track.speeds) {
        if (b <= lo || a >= hi) continue;
        const sa = at(Math.max(a, lo));
        const sb = at(Math.min(b, hi));
        const v = dir > 0 ? up : down;
        sheet.speeds.push([Math.min(sa, sb), Math.max(sa, sb), v, v]);
      }
      // gradient sections of the track's elevation profile, in the direction of travel
      const rail = elevations.get(line.id)?.tracks.find((t) => t.track === track.track)?.rail;
      for (let q = 1; q < (rail?.length ?? 0); q++) {
        const [k0, e0] = rail![q - 1]!;
        const [k1, e1] = rail![q]!;
        if (k1 <= lo || k0 >= hi || k1 <= k0) continue;
        const sa = at(Math.max(k0, lo));
        const sb = at(Math.min(k1, hi));
        const g = ((e1 - e0) / (k1 - k0)) * dir; // m per km = ‰
        sheet.grades.push([Math.min(sa, sb), Math.max(sa, sb), Math.round(g * 10) / 10]);
      }
      const seen = new Set<string>();
      const last = sheet.rows.findLast((r) => r.kind !== "signal");
      for (const p of track.points) {
        if (p.km < lo - 0.05 || p.km > hi + 0.05 || !p.label) continue;
        if (p.kind === "station" || p.kind === "halt") {
          // the junction station ends one leg and starts the next: once
          if (seen.has(p.label) || (last?.label === p.label && Math.abs(last.s - at(p.km)) < 1))
            continue;
          seen.add(p.label);
          sheet.rows.push({
            s: at(p.km),
            km: p.km,
            leg: li,
            label: p.label,
            kind: p.kind,
            ...(p.uic ? { uic: p.uic } : {}),
          });
        } else if (
          p.kind === "signal" &&
          /(^|,)main/.test(p.signal ?? "") &&
          (p.dir === undefined || p.dir === dir)
        )
          sheet.rows.push({ s: at(p.km), km: p.km, leg: li, label: p.label, kind: "signal" });
      }
      for (const st of track.structures ?? []) {
        if (st.kmTo < lo || st.kmFrom > hi) continue;
        const a = at(Math.max(st.kmFrom, lo));
        const b = at(Math.min(st.kmTo, hi));
        sheet.structures.push({ ...st, a: Math.min(a, b), b: Math.max(a, b) });
      }
      for (let k = Math.ceil(lo); k <= hi; k++) sheet.ticks.push({ s: at(k), km: k });
      s += len;
    }
    // the stops: on their leg, attached to the station row there (else a row of their own)
    const stops = chain.stops.flatMap(({ i, leg, km }) => {
      const L = sheet.legs[legIdx[leg]!];
      if (!L) return [];
      const at = L.s0 + L.dir * (km - L.from);
      let row: SheetRow | undefined;
      for (const r of sheet.rows)
        if (
          r.kind !== "signal" &&
          r.stop === undefined &&
          Math.abs(r.s - at) < 0.6 &&
          (!row || Math.abs(r.s - at) < Math.abs(row.s - at))
        )
          row = r;
      if (row) row.stop = i;
      else
        sheet.rows.push({
          s: at,
          km,
          leg: legIdx[leg]!,
          label: names[i]!,
          kind: "station",
          stop: i,
        });
      return [{ i, s: row?.s ?? at }];
    });
    sheet.chains.push({ s0: c0, s1: s, stops });
    s += GAP;
  }
  sheet.length = Math.max(0, s - GAP);
  sheet.rows.sort((a, b) => a.s - b.s);
  sheet.speeds.sort((a, b) => a[0] - b[0]);
  sheet.grades.sort((a, b) => a[0] - b[0]);
  return sheet;
}

/** the leg at a sheet position, and the line km there */
export function legAt(sheet: Sheet, s: number): { leg: SheetLeg; km: number } | undefined {
  const leg = sheet.legs.find((l) => s >= l.s0 - 1e-9 && s <= l.s1 + 1e-9);
  return leg && { leg, km: leg.from + leg.dir * (s - leg.s0) };
}
