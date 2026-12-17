// Possessions (planning panel "Sperre"): a section closed for a time, e.g. for construction work —
// a hatched box in the Bildfahrplan, the trains it hits, and (all tracks closed) a block for the
// path search. Kept in the browser per sheet. See docs/planning-ideas.md.
import type { CorridorTrain } from "@zugx/netz";
import type { BlockBox } from "./bf-capacity.ts";

export interface Possession {
  id: string;
  /** station ids of the sheet: the closed stretch lies between them */
  from: string;
  to: string;
  /** minutes after midnight */
  start: number;
  end: number;
  /** "all": no train passes; "one": one of two tracks, trains run single-track (information) */
  tracks: "all" | "one";
  /** only on this day (YYYY-MM-DD), null: every day */
  date: string | null;
  label: string;
}

/** category of the stand-in "trains" that carry a possession's blocking times */
export const POSSESSION_CAT = "⛔";

/** the closed km range of a possession on the sheet (undefined: a station is not on it) */
export function possessionKm(
  p: Pick<Possession, "from" | "to">,
  stations: { id: string; km: number }[],
): [number, number] | undefined {
  const a = stations.find((s) => s.id === p.from)?.km;
  const b = stations.find((s) => s.id === p.to)?.km;
  if (a === undefined || b === undefined || a === b) return undefined;
  return [Math.min(a, b), Math.max(a, b)];
}

/** the possession applies on `date` */
export const appliesOn = (p: Possession, date: string) => p.date === null || p.date === date;

/**
 * Does the train run through the closed box (km lo–hi, minutes start–end)? Per stretch between two
 * of its points, the part inside lo–hi with its interpolated times; a stop strictly inside counts
 * with its dwell. Touching only the boundary station is no hit.
 */
export function hits(
  t: CorridorTrain,
  stationKm: number[],
  lo: number,
  hi: number,
  start: number,
  end: number,
): boolean {
  const pts = t.pts.flatMap(([i, a, d]) => {
    const km = stationKm[i];
    return km === undefined || (a === null && d === null) ? [] : [[km, a ?? d!, d ?? a!] as const];
  });
  const overlaps = (t0: number, t1: number) =>
    Math.min(t0, t1) < end - 1e-9 && Math.max(t0, t1) > start + 1e-9;
  for (let k = 0; k < pts.length; k++) {
    const [km, a, d] = pts[k]!;
    if (km > lo + 0.01 && km < hi - 0.01 && overlaps(a, d + 1e-6)) return true;
    const next = pts[k + 1];
    if (!next) break;
    const [km2, a2] = next;
    const s0 = Math.max(lo, Math.min(km, km2));
    const s1 = Math.min(hi, Math.max(km, km2));
    if (s1 - s0 < 0.01) continue;
    const at = (x: number) => (km2 === km ? d : d + ((a2 - d) * (x - km)) / (km2 - km));
    if (overlaps(at(s0), at(s1))) return true;
  }
  return false;
}

/**
 * Blocking times standing in for a full closure: every block of either direction that reaches
 * into the closed range is blocked from start to end (for the path search's conflict check).
 */
export function possessionBoxes(
  p: Possession,
  lo: number,
  hi: number,
  bounds: Record<1 | -1, number[]>,
): BlockBox[] {
  const out: BlockBox[] = [];
  for (const dir of [1, -1] as const) {
    const b = bounds[dir];
    const t: CorridorTrain = {
      cat: POSSESSION_CAT,
      nr: p.id,
      dir,
      origin: "",
      headsign: "",
      pts: [],
      days: "",
    };
    for (let j = 0; j + 1 < b.length; j++) {
      const from = Math.min(b[j]!, b[j + 1]!);
      const to = Math.max(b[j]!, b[j + 1]!);
      if (to <= lo + 0.01 || from >= hi - 0.01) continue;
      out.push({ t, dir, block: j, from, to, start: p.start, end: p.end });
    }
  }
  return out;
}
